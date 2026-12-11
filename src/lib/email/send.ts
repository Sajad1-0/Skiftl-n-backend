import { eq } from 'drizzle-orm';
import { Resend } from 'resend';

import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { getPremiumBetaEndsAt } from '../premium/premium.js';
import {
  formatBetaEndsLabel,
  paywallReminderScheduledAt,
  premiumBetaScheduledAt,
} from './schedule.js';
import {
  passwordResetEmailHtml,
  passwordResetEmailSubject,
  paywallReminderEmailHtml,
  paywallReminderEmailSubject,
  premiumBetaEmailHtml,
  premiumBetaEmailSubject,
  welcomeEmailHtml,
  welcomeEmailSubject,
} from './templates.js';
import { signMarketingUnsubscribeToken } from './unsubscribe-token.js';

export interface OnboardingEmailRecipient {
  userId: string;
  email: string;
  firstName: string;
}

let resendClient: Resend | null = null;

function getResend(): Resend | null {
  if (!env.RESEND_API_KEY) return null;
  if (!resendClient) {
    resendClient = new Resend(env.RESEND_API_KEY);
  }
  return resendClient;
}

async function sendOrSchedule(params: {
  to: string;
  subject: string;
  html: string;
  scheduledAt?: Date;
  headers?: Record<string, string>;
}): Promise<string | null> {
  const client = getResend();
  if (!client) {
    console.info('[email] skipped (RESEND_API_KEY saknas)', {
      to: params.to,
      subject: params.subject,
    });
    return null;
  }

  const { data, error } = await client.emails.send({
    from: env.EMAIL_FROM,
    to: params.to,
    subject: params.subject,
    html: params.html,
    ...(params.headers ? { headers: params.headers } : {}),
    ...(params.scheduledAt ? { scheduledAt: params.scheduledAt.toISOString() } : {}),
  });

  if (error) {
    throw new Error(error.message);
  }

  return data?.id ?? null;
}

export async function cancelScheduledMarketingEmails(emailIds: string[]): Promise<void> {
  const client = getResend();
  if (!client || emailIds.length === 0) return;

  for (const id of emailIds) {
    try {
      const { error } = await client.emails.cancel(id);
      if (error) {
        console.warn('[email] cancel scheduled failed', { id, message: error.message });
      }
    } catch (error) {
      console.warn('[email] cancel scheduled threw', {
        id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * Välkomstmejl direkt + schemalägger Premium-beta och paywall-påminnelse (marknadsmejl).
 * Anropa fire-and-forget från register så auth aldrig blockeras.
 */
export async function sendOnboardingEmails(
  recipient: OnboardingEmailRecipient,
  now: Date = new Date(),
): Promise<void> {
  const appUrl = env.FRONTEND_URL.replace(/\/$/, '');
  const firstName = recipient.firstName.trim() || 'där';

  await sendOrSchedule({
    to: recipient.email,
    subject: welcomeEmailSubject(),
    html: welcomeEmailHtml({ firstName, appUrl }),
  });

  const userRows = await db
    .select({
      marketingEmailsOptOutAt: users.marketingEmailsOptOutAt,
    })
    .from(users)
    .where(eq(users.id, recipient.userId))
    .limit(1);
  if (userRows[0]?.marketingEmailsOptOutAt) {
    return;
  }

  const betaEndsAt = getPremiumBetaEndsAt();
  if (!betaEndsAt || betaEndsAt.getTime() <= now.getTime()) {
    return;
  }

  const unsubscribeToken = signMarketingUnsubscribeToken(recipient.userId);
  const unsubscribeUrl = `${appUrl}/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}`;
  const listUnsubscribe = `<${unsubscribeUrl}>`;

  const betaEndsLabel = formatBetaEndsLabel(betaEndsAt);
  const scheduledIds: string[] = [];

  const betaAt = premiumBetaScheduledAt(now);
  if (betaAt) {
    const id = await sendOrSchedule({
      to: recipient.email,
      subject: premiumBetaEmailSubject(),
      html: premiumBetaEmailHtml({ firstName, appUrl, betaEndsLabel, unsubscribeUrl }),
      scheduledAt: betaAt,
      headers: {
        'List-Unsubscribe': listUnsubscribe,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    if (id) scheduledIds.push(id);
  }

  const reminderAt = paywallReminderScheduledAt(betaEndsAt, now);
  if (reminderAt) {
    const id = await sendOrSchedule({
      to: recipient.email,
      subject: paywallReminderEmailSubject(),
      html: paywallReminderEmailHtml({ firstName, appUrl, betaEndsLabel, unsubscribeUrl }),
      scheduledAt: reminderAt,
      headers: {
        'List-Unsubscribe': listUnsubscribe,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    if (id) scheduledIds.push(id);
  }

  if (scheduledIds.length > 0) {
    await db
      .update(users)
      .set({ scheduledMarketingEmailIds: scheduledIds })
      .where(eq(users.id, recipient.userId));
  }
}

/** Fire-and-forget: loggar fel, kastar aldrig till anroparen. */
export function enqueueOnboardingEmails(recipient: OnboardingEmailRecipient): void {
  sendOnboardingEmails(recipient).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[email] onboarding failed', {
      email: recipient.email,
      message,
    });
  });
}

export async function sendPasswordResetEmail(params: {
  email: string;
  firstName: string;
  resetUrl: string;
}): Promise<void> {
  if (!getResend()) {
    throw new Error('RESEND_API_KEY saknas — kan inte skicka återställningsmejl');
  }
  const firstName = params.firstName.trim() || 'där';
  const emailId = await sendOrSchedule({
    to: params.email,
    subject: passwordResetEmailSubject(),
    html: passwordResetEmailHtml({ firstName, resetUrl: params.resetUrl }),
  });
  if (!emailId) {
    throw new Error('Återställningsmejl skickades inte');
  }
}
