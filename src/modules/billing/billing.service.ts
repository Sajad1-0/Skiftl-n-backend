import { eq } from 'drizzle-orm';
import type Stripe from 'stripe';

import { env } from '../../config/env.js';
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import {
  emailHasPremiumBypass,
  subscriptionStatusGrantsPremium,
} from '../../lib/premium/premium.js';
import { getStripe, requireStripePriceId, subscriptionHasPremiumPrice } from '../../lib/stripe.js';
import { AppError } from '../../middleware/error.middleware.js';
import { forceArchiveExtrasOnDowngrade } from '../job-profiles/job-profiles.service.js';
import { stripExactBreaksOnDowngrade } from '../shifts/shifts.service.js';

function customerIdOf(subscription: Stripe.Subscription): string {
  return typeof subscription.customer === 'string'
    ? subscription.customer
    : subscription.customer.id;
}

async function getUserOrThrow(userId: string) {
  const matched = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const user = matched[0];
  if (!user) throw new AppError(404, 'Användaren hittades inte');
  return user;
}

async function ensureStripeCustomer(userId: string): Promise<string> {
  const user = await getUserOrThrow(userId);
  if (user.stripeCustomerId) return user.stripeCustomerId;

  const stripe = getStripe();
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ');
  const customer = await stripe.customers.create({
    email: user.email,
    ...(displayName ? { name: displayName } : {}),
    metadata: { userId: user.id },
  });

  await db.update(users).set({ stripeCustomerId: customer.id }).where(eq(users.id, userId));

  return customer.id;
}

const CHECKOUT_RETURN_PATHS = new Set([
  '/premium?success=1',
  '/premium?canceled=1',
  '/onboarding?step=tax',
  '/onboarding?step=premium',
]);

function resolveCheckoutReturnPath(path: string | undefined, fallback: string): string {
  if (!path) return fallback;
  if (!CHECKOUT_RETURN_PATHS.has(path)) {
    throw new AppError(400, 'Ogiltig return-URL för checkout');
  }
  return path;
}

export async function createCheckoutSessionUrl(
  userId: string,
  options?: { successPath?: string; cancelPath?: string },
): Promise<{ url: string }> {
  const user = await getUserOrThrow(userId);

  if (emailHasPremiumBypass(user.email)) {
    throw new AppError(400, 'Ditt konto har redan Premium (bypass)');
  }
  // Blockera tidigt — även om webhook ännu inte satt isPremium
  if (user.isPremium || user.stripeSubscriptionId) {
    throw new AppError(400, 'Du har redan ett Premium-abonnemang');
  }

  const customerId = await ensureStripeCustomer(userId);
  const stripe = getStripe();
  const priceId = requireStripePriceId();

  // Skydda mot dubbel checkout under webhook-latency (incomplete/active m.m.)
  const existingSubs = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: 20,
  });
  const blockingStatuses = new Set([
    'active',
    'trialing',
    'incomplete',
    'past_due',
    'unpaid',
  ]);
  const hasBlockingSub = existingSubs.data.some(
    (sub) => blockingStatuses.has(sub.status) && subscriptionHasPremiumPrice(sub),
  );
  if (hasBlockingSub) {
    throw new AppError(
      400,
      'Du har redan en pågående Premium-prenumeration. Vänta tills den aktiveras eller öppna kundportalen.',
    );
  }

  const appUrl = env.FRONTEND_URL.replace(/\/$/, '');
  const successPath = resolveCheckoutReturnPath(options?.successPath, '/premium?success=1');
  const cancelPath = resolveCheckoutReturnPath(options?.cancelPath, '/premium?canceled=1');

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${appUrl}${successPath}`,
    cancel_url: `${appUrl}${cancelPath}`,
    client_reference_id: userId,
    metadata: { userId },
    subscription_data: { metadata: { userId } },
    // Shiftkit säljer egen SaaS-prenumeration — inte Stripe Managed Payments (kräver product tax_code).
    managed_payments: { enabled: false },
  });

  if (!session.url) throw new AppError(500, 'Kunde inte skapa Stripe Checkout');

  return { url: session.url };
}

export async function createBillingPortalUrl(userId: string): Promise<{ url: string }> {
  const user = await getUserOrThrow(userId);

  if (emailHasPremiumBypass(user.email)) {
    throw new AppError(400, 'Bypass-konto behöver ingen Stripe-portal');
  }
  if (!user.stripeCustomerId) {
    throw new AppError(400, 'Inget Stripe-konto — starta en prenumeration först');
  }

  const stripe = getStripe();
  const portal = await stripe.billingPortal.sessions.create({
    customer: user.stripeCustomerId,
    return_url: `${env.FRONTEND_URL}/premium`,
  });

  return { url: portal.url };
}

async function setPremiumFromSubscription(
  userId: string,
  subscription: Stripe.Subscription,
): Promise<void> {
  // Endast vår Premium-price får ge entitlement
  if (!subscriptionHasPremiumPrice(subscription)) {
    console.error('Stripe subscription saknar Premium-price', {
      userId,
      subscriptionId: subscription.id,
    });
    return;
  }

  const status = subscription.status;
  const isPremium = subscriptionStatusGrantsPremium(status);

  await db
    .update(users)
    .set({
      isPremium,
      stripeSubscriptionId: subscription.id,
      stripeSubscriptionStatus: status,
      stripeCustomerId: customerIdOf(subscription),
    })
    .where(eq(users.id, userId));

  if (!isPremium) {
    await forceArchiveExtrasOnDowngrade(userId);
    await stripExactBreaksOnDowngrade(userId);
  }
}

async function findUserIdForSubscription(
  subscription: Stripe.Subscription,
): Promise<string | null> {
  const customerId = customerIdOf(subscription);

  const byCustomer = await db
    .select()
    .from(users)
    .where(eq(users.stripeCustomerId, customerId))
    .limit(1);

  const user = byCustomer[0];
  if (!user) return null;

  const metaUserId = subscription.metadata?.userId;
  if (metaUserId && metaUserId !== user.id) {
    console.error('Stripe subscription metadata.userId matchar inte customer', {
      metaUserId,
      userId: user.id,
      customerId,
    });
    return null;
  }

  return user.id;
}

export async function handleStripeWebhookEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== 'subscription') return;

      const sessionUserId = session.metadata?.userId ?? session.client_reference_id;
      if (!sessionUserId || !session.subscription) return;

      const sessionCustomerId =
        typeof session.customer === 'string' ? session.customer : (session.customer?.id ?? null);

      const user = await getUserOrThrow(sessionUserId);
      if (
        sessionCustomerId &&
        user.stripeCustomerId &&
        user.stripeCustomerId !== sessionCustomerId
      ) {
        console.error('Checkout customer matchar inte user.stripeCustomerId', {
          userId: sessionUserId,
          sessionCustomerId,
          stored: user.stripeCustomerId,
        });
        return;
      }

      const stripe = getStripe();
      const subId =
        typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
      const subscription = await stripe.subscriptions.retrieve(subId);

      // Om customer saknades i DB: spara från session innan status-update
      if (!user.stripeCustomerId && sessionCustomerId) {
        await db
          .update(users)
          .set({ stripeCustomerId: sessionCustomerId })
          .where(eq(users.id, sessionUserId));
      }

      await setPremiumFromSubscription(sessionUserId, subscription);
      return;
    }

    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = await findUserIdForSubscription(subscription);
      if (!userId) return;

      if (event.type === 'customer.subscription.deleted') {
        await db
          .update(users)
          .set({
            isPremium: false,
            stripeSubscriptionStatus: 'canceled',
            stripeSubscriptionId: subscription.id,
          })
          .where(eq(users.id, userId));
        await forceArchiveExtrasOnDowngrade(userId);
        await stripExactBreaksOnDowngrade(userId);
        return;
      }

      await setPremiumFromSubscription(userId, subscription);
      return;
    }

    default:
      return;
  }
}
