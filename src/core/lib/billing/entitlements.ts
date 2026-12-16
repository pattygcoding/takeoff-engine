import type { UserProfile } from '@/types/models';

/** Paid tiers that grant full access while the subscription is active. */
const PAID_TIERS = new Set(['starter', 'pro', 'enterprise']);

/**
 * Subscription statuses that still bill. Mirrors the API's `hasLiveSubscription`, so every account
 * Paddle is charging is sent through a plan change instead of a second checkout.
 */
const LIVE_SUBSCRIPTION_STATUSES = new Set(['active', 'trialing', 'past_due', 'paused']);

/**
 * True when the account may use every feature without spending trial credits: admins,
 * payment-exempt accounts, anyone flagged with an unlimited bypass, or an active paid plan.
 */
export function hasFullAccess(user: UserProfile | null | undefined): boolean {
  return (
    user?.role === 'admin' ||
    user?.role === 'payment_exempt' ||
    user?.has_unlimited_bypass === true ||
    (user?.subscription_status === 'active' && PAID_TIERS.has(user?.subscription_tier ?? ''))
  );
}

/**
 * True when the account already holds a subscription Paddle is billing. Changing plan must move
 * that subscription (`/billing/change-plan`); opening checkout would start a second one.
 */
export function hasLiveSubscription(user: UserProfile | null | undefined): boolean {
  return Boolean(user?.paddle_subscription_id)
    && LIVE_SUBSCRIPTION_STATUSES.has(user?.subscription_status ?? '');
}

/** Trial credits left before the upgrade prompt appears; profiles without a count default to 5. */
export function remainingTrialCredits(user: UserProfile | null | undefined): number {
  return typeof user?.trial_uses_remaining === 'number' ? user.trial_uses_remaining : 5;
}
