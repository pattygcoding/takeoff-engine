import { describe, expect, it } from 'vitest';
import { hasFullAccess, hasLiveSubscription } from '@/core/lib/billing/entitlements';
import type { UserProfile } from '@/types/models';

const subscriber = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  id: 'user-1',
  role: 'user',
  subscription_tier: 'pro',
  subscription_status: 'active',
  paddle_subscription_id: 'sub_live',
  ...overrides,
});

/**
 * The plan picker must send every account Paddle is still billing through a plan change
 * (`/billing/change-plan`); opening checkout for one of them would start a second subscription
 * and bill the customer for two plans. These mirror the API's own live-subscription statuses.
 */
describe('hasLiveSubscription', () => {
  it('is true for every status Paddle still bills', () => {
    for (const status of ['active', 'trialing', 'past_due', 'paused']) {
      expect(hasLiveSubscription(subscriber({ subscription_status: status })), status).toBe(true);
    }
  });

  it('is false once the subscription has ended or was never started', () => {
    expect(hasLiveSubscription(subscriber({ subscription_status: 'canceled' }))).toBe(false);
    expect(hasLiveSubscription(subscriber({ subscription_status: 'none' }))).toBe(false);
    expect(hasLiveSubscription(subscriber({ subscription_status: undefined }))).toBe(false);
  });

  it('needs the Paddle subscription link, so a free or comped account checks out normally', () => {
    expect(hasLiveSubscription(subscriber({ paddle_subscription_id: undefined }))).toBe(false);
    expect(hasLiveSubscription(subscriber({ paddle_subscription_id: '' }))).toBe(false);
    expect(hasLiveSubscription({ role: 'admin', subscription_status: 'active', subscription_tier: 'pro' })).toBe(false);
    expect(hasLiveSubscription({ role: 'payment_exempt', has_unlimited_bypass: true, subscription_status: 'active' })).toBe(false);
    expect(hasLiveSubscription(null)).toBe(false);
    expect(hasLiveSubscription(undefined)).toBe(false);
  });

  it('keeps full-access and live-subscription checks independent', () => {
    // A canceled subscriber has no paid access, and a trialing one is still being billed.
    expect(hasFullAccess(subscriber({ subscription_status: 'canceled' }))).toBe(false);
    expect(hasFullAccess(subscriber({ subscription_status: 'active' }))).toBe(true);
    expect(hasLiveSubscription(subscriber({ subscription_status: 'trialing', subscription_tier: 'free' }))).toBe(true);
  });
});
