import type { UserProfile } from '@/types/models';

/** Paid tiers that grant full access while the subscription is in good standing (`team` = legacy Enterprise). */
const PAID_TIERS = new Set(['starter', 'pro', 'enterprise', 'team']);

/** Tiers that include the Pro feature set (templates, branding, shareable proposals). */
const PRO_TIERS = new Set(['pro', 'enterprise']);

/**
 * Subscription statuses that entitle the account to its paid plan. Mirrors the API's
 * `isInGoodStanding` (`active`, or `trialing` — Paddle still bills it).
 */
const GOOD_STANDING_STATUSES = new Set(['active', 'trialing']);

/**
 * Subscription statuses that still bill. Mirrors the API's `hasLiveSubscription`, so every account
 * Paddle is charging is sent through a plan change instead of a second checkout.
 */
const LIVE_SUBSCRIPTION_STATUSES = new Set(['active', 'trialing', 'past_due', 'paused']);

/** Admin, payment-exempt, or an unlimited-bypass account: billing never applies. */
export function isComplimentary(user: UserProfile | null | undefined): boolean {
  return (
    user?.role === 'admin' ||
    user?.role === 'payment_exempt' ||
    user?.has_unlimited_bypass === true
  );
}

/**
 * True when the account holds a paid plan it is entitled to right now (`active` or `trialing`).
 * A lapsed subscription (`past_due`, `paused`, `canceled`) is not, even while its tier column still
 * shows the old plan.
 */
export function hasPaidPlan(user: UserProfile | null | undefined): boolean {
  return GOOD_STANDING_STATUSES.has(user?.subscription_status ?? '')
    && PAID_TIERS.has(user?.subscription_tier ?? '');
}

/** The plan the account is on right now, or `'free'` when nothing paid is in good standing. */
export function paidTierOf(user: UserProfile | null | undefined): string {
  return hasPaidPlan(user) ? (user?.subscription_tier ?? 'free') : 'free';
}

/**
 * True when the account may use every feature without spending trial credits: admins,
 * payment-exempt accounts, unlimited-bypass accounts, or a paid plan in good standing.
 */
export function hasFullAccess(user: UserProfile | null | undefined): boolean {
  return isComplimentary(user) || hasPaidPlan(user);
}

/**
 * True when the account may use one of `tiers` (or has complimentary access). Mirrors the backend
 * gates so a trial subscriber is not shown the upgrade wall and a lapsed one does not keep the plan.
 */
export function hasTierAccess(user: UserProfile | null | undefined, tiers: readonly string[]): boolean {
  return isComplimentary(user) || (hasPaidPlan(user) && tiers.includes(user?.subscription_tier ?? ''));
}

/** True when the account has the Pro feature set (Pro/Enterprise in good standing, or comped). */
export function hasProFeatures(user: UserProfile | null | undefined): boolean {
  return hasTierAccess(user, [...PRO_TIERS]);
}

/**
 * True when the account may create a team workspace. Mirrors the API's `canCreateOrganization`:
 * a paid team plan (`pro`, `enterprise`, or the legacy `team` alias) in good standing, or comped.
 */
export function canCreateTeamWorkspace(user: UserProfile | null | undefined): boolean {
  return isComplimentary(user) || (hasPaidPlan(user) && ['pro', 'enterprise', 'team'].includes(user?.subscription_tier ?? ''));
}

/**
 * True when the account already holds a subscription Paddle is billing. Changing plan must move
 * that subscription (`/billing/change-plan`); opening checkout would start a second one.
 */
export function hasLiveSubscription(user: UserProfile | null | undefined): boolean {
  return Boolean(user?.paddle_subscription_id)
    && LIVE_SUBSCRIPTION_STATUSES.has(user?.subscription_status ?? '');
}

/** Which billing call a plan choice needs: nothing, a plan change, or a fresh checkout. */
export type PlanAction = 'noop' | 'change-plan' | 'checkout';

/**
 * The billing action for choosing `plan`: the plan already held is a no-op, a live subscription is
 * always moved (never a second purchase), and everything else starts a checkout.
 */
export function planActionFor(user: UserProfile | null | undefined, plan: string): PlanAction {
  if (paidTierOf(user) === plan) return 'noop';
  return hasLiveSubscription(user) ? 'change-plan' : 'checkout';
}

/** Trial credits left before the upgrade prompt appears; profiles without a count default to 5. */
export function remainingTrialCredits(user: UserProfile | null | undefined): number {
  return typeof user?.trial_uses_remaining === 'number' ? user.trial_uses_remaining : 5;
}
