import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { eq, and, gt, isNotNull } from 'drizzle-orm';

import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import {
  jobProfiles,
  shifts,
  sickLeavePeriods,
  userTaxSettings,
  users,
  type User,
} from '../../db/schema.js';
import { AppError } from '../../middleware/error.middleware.js';
import type {
  DeleteAccountInput,
  ForgotPasswordInput,
  LoginInput,
  PasswordConfirmInput,
  RegisterInput,
  ResetPasswordInput,
} from './auth.schema.js';
import { cancelScheduledMarketingEmails, enqueueOnboardingEmails } from '../../lib/email/send.js';
import { sendPasswordResetEmail } from '../../lib/email/send.js';
import { verifyMarketingUnsubscribeToken } from '../../lib/email/unsubscribe-token.js';
import { CURRENT_TERMS_VERSION } from '../../lib/legal/terms.js';
import type { DataExportPayload } from '../../lib/pdf/monthly-report.js';
import { resolvePremiumAccess, type PremiumSource } from '../../lib/premium/premium.js';
import { getStripe } from '../../lib/stripe.js';

interface JWTPayload {
  userId: string;
  email: string;
  sessionVersion: number;
}

interface PublicUser {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string;
  isPremium: boolean;
  premiumSource: PremiumSource;
  premiumBetaEndsAt: string | null;
  hasStripeCustomer: boolean;
  monthlySalaryGoal: number | null;
  healthConsentAt: string | null;
  marketingEmailsOptedOut: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface AuthResponse {
  token: string;
  user: PublicUser;
}

const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 timme
const SALT_ROUNDS = 12;

function toPublicUser(user: User): PublicUser {
  const access = resolvePremiumAccess(user);
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName ?? null,
    email: user.email,
    isPremium: access.isPremium,
    premiumSource: access.source,
    premiumBetaEndsAt: access.betaEndsAt,
    hasStripeCustomer: Boolean(user.stripeCustomerId),
    // Lönemål är Premium — maska för free/downgrade (DB behåller värdet).
    monthlySalaryGoal: access.isPremium ? (user.monthlySalaryGoal ?? null) : null,
    healthConsentAt: user.healthConsentAt ? user.healthConsentAt.toISOString() : null,
    marketingEmailsOptedOut: user.marketingEmailsOptOutAt != null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function signToken(payload: JWTPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN_SECONDS,
  });
}

function hashResetToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export async function registerUser(input: RegisterInput): Promise<AuthResponse> {
  const existingUsers = await db.select().from(users).where(eq(users.email, input.email)).limit(1);

  const existingUser = existingUsers[0];

  if (existingUser) throw new AppError(409, 'E-postadressen används redan');

  if (input.acceptedTerms !== true) {
    throw new AppError(400, 'Du måste godkänna villkoren och ha tagit del av integritetspolicyn');
  }

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

  const insertedUsers = await db
    .insert(users)
    .values({
      firstName: input.firstName,
      lastName: input.lastName ?? null,
      email: input.email,
      passwordHash,
      isPremium: false,
      monthlySalaryGoal: null,
      acceptedTermsAt: new Date(),
      termsVersion: CURRENT_TERMS_VERSION,
    })
    .returning();

  const createdUser = insertedUsers[0];

  if (!createdUser) throw new AppError(500, 'Kunde inte skapa användaren');

  enqueueOnboardingEmails({
    userId: createdUser.id,
    email: createdUser.email,
    firstName: createdUser.firstName,
  });

  const token = signToken({
    userId: createdUser.id,
    email: createdUser.email,
    sessionVersion: createdUser.sessionVersion,
  });

  return {
    token,
    user: toPublicUser(createdUser),
  };
}

export async function loginUser(input: LoginInput): Promise<AuthResponse> {
  const matchedUsers = await db.select().from(users).where(eq(users.email, input.email)).limit(1);

  const user = matchedUsers[0];

  if (!user) throw new AppError(401, 'ogiltig e-post eller lösenord');

  const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);

  if (!isPasswordValid) throw new AppError(401, 'ogiltig e-post eller lösenord');

  const token = signToken({
    userId: user.id,
    email: user.email,
    sessionVersion: user.sessionVersion,
  });

  return {
    token,
    user: toPublicUser(user),
  };
}

async function getUserRow(userId: string): Promise<User> {
  const matched = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const user = matched[0];
  if (!user) throw new AppError(404, 'Användaren hittades inte');
  return user;
}

export async function getCurrentUserById(userId: string): Promise<PublicUser> {
  return toPublicUser(await getUserRow(userId));
}

export function verifyToken(token: string): JWTPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);

    if (typeof decoded !== 'object' || decoded === null) throw new AppError(401, 'Ogiltig token');

    const userId = 'userId' in decoded ? decoded.userId : undefined;
    const email = 'email' in decoded ? decoded.email : undefined;
    const rawSv = 'sessionVersion' in decoded ? decoded.sessionVersion : 0;
    const sessionVersion = typeof rawSv === 'number' && Number.isInteger(rawSv) ? rawSv : 0;

    if (typeof userId !== 'string' || typeof email !== 'string') {
      throw new AppError(401, 'Ogiltig token');
    }

    return { userId, email, sessionVersion };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(401, 'Ogiltigt eller utgången token');
  }
}

/** Verifierar JWT och att sessionVersion fortfarande matchar DB (efter lösenordsbyte). */
export async function verifySessionToken(token: string): Promise<JWTPayload> {
  const payload = verifyToken(token);
  const matched = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
  const user = matched[0];
  if (!user || user.sessionVersion !== payload.sessionVersion) {
    throw new AppError(401, 'Ogiltigt eller utgången token');
  }
  return payload;
}

export async function requestPasswordReset(input: ForgotPasswordInput): Promise<void> {
  const matched = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
  const user = matched[0];
  // Samma utfall utåt oavsett om kontot finns (anti-enumerering).
  if (!user) return;

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);

  await db
    .update(users)
    .set({ passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt })
    .where(eq(users.id, user.id));

  const appUrl = env.FRONTEND_URL.replace(/\/$/, '');
  const resetUrl = `${appUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  try {
    await sendPasswordResetEmail({
      email: user.email,
      firstName: user.firstName,
      resetUrl,
    });
  } catch (error) {
    console.error('[auth] password reset email failed', {
      userId: user.id,
      message: error instanceof Error ? error.message : String(error),
    });

    // Rensa endast den token som misslyckades (skyddar samtidiga forgot-requests)
    await db
      .update(users)
      .set({ passwordResetTokenHash: null, passwordResetExpiresAt: null })
      .where(and(eq(users.id, user.id), eq(users.passwordResetTokenHash, tokenHash)));
    // Kasta inte — klienten ska alltid få samma generiska 200-svar.
  }
}

export async function resetPasswordWithToken(input: ResetPasswordInput): Promise<void> {
  const tokenHash = hashResetToken(input.token);
  const now = new Date();

  const matched = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.passwordResetTokenHash, tokenHash),
        isNotNull(users.passwordResetExpiresAt),
        gt(users.passwordResetExpiresAt, now),
      ),
    )
    .limit(1);
  const user = matched[0];
  if (!user) throw new AppError(400, 'Ogiltigt eller utgången återställningslänk');

  const passwordHash = await bcrypt.hash(input.password, SALT_ROUNDS);

  await db
    .update(users)
    .set({
      passwordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      sessionVersion: user.sessionVersion + 1,
    })
    .where(eq(users.id, user.id));
}

export async function grantHealthConsent(userId: string): Promise<PublicUser> {
  const updated = await db
    .update(users)
    .set({ healthConsentAt: new Date() })
    .where(eq(users.id, userId))
    .returning();
  const user = updated[0];
  if (!user) throw new AppError(404, 'Användaren hittades inte');
  return toPublicUser(user);
}

async function assertPassword(user: User, password: string): Promise<void> {
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) throw new AppError(401, 'Fel lösenord');
}

/** Återkallar samtycke och raderar alla sjukperioder (atomärt). */
export async function revokeHealthConsent(
  userId: string,
  input: PasswordConfirmInput,
): Promise<PublicUser> {
  const existing = await getUserRow(userId);
  await assertPassword(existing, input.password);

  const user = await db.transaction(async (tx) => {
    await tx.delete(sickLeavePeriods).where(eq(sickLeavePeriods.userId, userId));
    const updated = await tx
      .update(users)
      .set({ healthConsentAt: null })
      .where(eq(users.id, userId))
      .returning();
    return updated[0];
  });

  if (!user) throw new AppError(404, 'Användaren hittades inte');
  return toPublicUser(user);
}

export async function setMarketingEmailsOptOut(
  userId: string,
  optedOut: boolean,
): Promise<PublicUser> {
  const user = await getUserRow(userId);

  if (optedOut) {
    const ids = user.scheduledMarketingEmailIds ?? [];
    await cancelScheduledMarketingEmails(ids);
    const updated = await db
      .update(users)
      .set({
        marketingEmailsOptOutAt: user.marketingEmailsOptOutAt ?? new Date(),
        scheduledMarketingEmailIds: null,
      })
      .where(eq(users.id, userId))
      .returning();
    if (!updated[0]) throw new AppError(404, 'Användaren hittades inte');
    return toPublicUser(updated[0]);
  }

  const updated = await db
    .update(users)
    .set({ marketingEmailsOptOutAt: null })
    .where(eq(users.id, userId))
    .returning();
  if (!updated[0]) throw new AppError(404, 'Användaren hittades inte');
  return toPublicUser(updated[0]);
}

/** Publik avregistrering via signerad länk i marknadsmejl. */
export async function unsubscribeMarketingEmailsByToken(token: string): Promise<void> {
  const userId = verifyMarketingUnsubscribeToken(token);
  await setMarketingEmailsOptOut(userId, true);
}

export async function exportMyData(
  userId: string,
  input: PasswordConfirmInput,
): Promise<DataExportPayload> {
  const user = await getUserRow(userId);
  await assertPassword(user, input.password);

  const [profiles, shiftRows, sickRows, taxRows] = await Promise.all([
    db.select().from(jobProfiles).where(eq(jobProfiles.userId, userId)),
    db.select().from(shifts).where(eq(shifts.userId, userId)),
    db.select().from(sickLeavePeriods).where(eq(sickLeavePeriods.userId, userId)),
    db.select().from(userTaxSettings).where(eq(userTaxSettings.userId, userId)),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      isPremium: user.isPremium,
      monthlySalaryGoal: user.monthlySalaryGoal,
      healthConsentAt: user.healthConsentAt?.toISOString() ?? null,
      acceptedTermsAt: user.acceptedTermsAt?.toISOString() ?? null,
      termsVersion: user.termsVersion,
      marketingEmailsOptOutAt: user.marketingEmailsOptOutAt?.toISOString() ?? null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    },
    jobProfiles: profiles,
    shifts: shiftRows,
    sickLeavePeriods: sickRows,
    taxSettings: taxRows[0] ?? null,
  };
}

async function cancelStripeForUser(user: User): Promise<void> {
  if (!user.stripeSubscriptionId && !user.stripeCustomerId) return;
  if (!env.STRIPE_SECRET_KEY) {
    throw new AppError(503, 'Kan inte avsluta abonnemang: Stripe är inte konfigurerat');
  }

  const stripe = getStripe();

  try {
    if (user.stripeSubscriptionId) {
      await stripe.subscriptions.cancel(user.stripeSubscriptionId);
      return;
    }

    if (user.stripeCustomerId) {
      const active = await stripe.subscriptions.list({
        customer: user.stripeCustomerId,
        status: 'active',
        limit: 10,
      });
      const trialing = await stripe.subscriptions.list({
        customer: user.stripeCustomerId,
        status: 'trialing',
        limit: 10,
      });
      for (const sub of [...active.data, ...trialing.data]) {
        await stripe.subscriptions.cancel(sub.id);
      }
    }
  } catch (error) {
    console.error('[auth] stripe cancel on delete failed', {
      userId: user.id,
      message: error instanceof Error ? error.message : String(error),
    });
    throw new AppError(502, 'Kunde inte avsluta Stripe-abonnemang. Kontot raderades inte.');
  }
}

export async function deleteAccount(userId: string, input: DeleteAccountInput): Promise<void> {
  const user = await getUserRow(userId);
  await assertPassword(user, input.password);
  await cancelStripeForUser(user);
  await db.delete(users).where(eq(users.id, userId));
}
