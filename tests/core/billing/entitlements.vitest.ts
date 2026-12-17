import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  canCreateTeamWorkspace,
  hasFullAccess,
  hasPaidPlan,
  hasProFeatures,
  hasTierAccess,
  isComplimentary,
  paidTierOf,
  planActionFor,
} from '@/core/lib/billing/entitlements';
import type { UserProfile } from '@/types/models';

const account = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  id: 'user-1',
  role: 'user',
  subscription_tier: 'pro',
  subscription_status: 'active',
  paddle_subscription_id: 'sub_live',
  ...overrides,
});

/**
 * What the API grants, the UI must show. The API treats a paid tier in good standing (`active`, or
 * `trialing`) as a paid plan and a lapsed one (`past_due`, `paused`, `canceled`) as not; these
 * helpers are the UI's single definition of the same rule.
 */
describe('paid-plan entitlements', () => {
  it('is a paid plan for every paid tier while active or trialing', () => {
    for (const tier of ['starter', 'pro', 'enterprise']) {
      for (const status of ['active', 'trialing']) {
        const user = account({ subscription_tier: tier, subscription_status: status });
        expect(hasPaidPlan(user), `${tier}/${status}`).toBe(true);
        expect(paidTierOf(user)).toBe(tier);
        expect(hasFullAccess(user)).toBe(true);
      }
    }
  });

  it('is not a paid plan once the subscription lapses, even with the old tier still shown', () => {
    for (const status of ['past_due', 'paused', 'canceled', 'none', undefined]) {
      const user = account({ subscription_tier: 'enterprise', subscription_status: status });
      expect(hasPaidPlan(user), String(status)).toBe(false);
      expect(paidTierOf(user)).toBe('free');
      expect(hasFullAccess(user), String(status)).toBe(false);
      expect(hasProFeatures(user), String(status)).toBe(false);
    }
  });

  it('never treats an active Free plan as paid', () => {
    const user = account({ subscription_tier: 'free', subscription_status: 'active' });
    expect(hasPaidPlan(user)).toBe(false);
    expect(paidTierOf(user)).toBe('free');
    expect(hasFullAccess(user)).toBe(false);
  });

  it('keeps complimentary access unlimited regardless of tier or status', () => {
    for (const comp of [
      account({ role: 'admin', subscription_tier: 'free', subscription_status: 'none' }),
      account({ role: 'payment_exempt', subscription_tier: 'free', subscription_status: 'none' }),
      account({ has_unlimited_bypass: true, subscription_tier: 'free', subscription_status: 'canceled' }),
    ]) {
      expect(isComplimentary(comp)).toBe(true);
      expect(hasFullAccess(comp)).toBe(true);
      expect(hasProFeatures(comp)).toBe(true);
      expect(hasTierAccess(comp, ['starter'])).toBe(true);
      expect(canCreateTeamWorkspace(comp)).toBe(true);
    }
    expect(isComplimentary(account())).toBe(false);
    expect(hasFullAccess(null)).toBe(false);
  });
});

describe('feature tiers', () => {
  it('gives the Pro feature set to Pro and Enterprise in good standing only', () => {
    expect(hasProFeatures(account({ subscription_tier: 'pro' }))).toBe(true);
    expect(hasProFeatures(account({ subscription_tier: 'enterprise', subscription_status: 'trialing' }))).toBe(true);
    expect(hasProFeatures(account({ subscription_tier: 'starter' }))).toBe(false);
    expect(hasProFeatures(account({ subscription_tier: 'free', subscription_status: 'none' }))).toBe(false);
    expect(hasTierAccess(account({ subscription_tier: 'starter' }), ['starter', 'pro', 'enterprise'])).toBe(true);
    expect(hasTierAccess(account({ subscription_tier: 'starter' }), ['pro', 'enterprise'])).toBe(false);
  });

  it('opens team workspaces only for a team plan in good standing (or comped)', () => {
    expect(canCreateTeamWorkspace(account({ subscription_tier: 'pro' }))).toBe(true);
    expect(canCreateTeamWorkspace(account({ subscription_tier: 'enterprise', subscription_status: 'trialing' }))).toBe(true);
    expect(canCreateTeamWorkspace(account({ subscription_tier: 'team' }))).toBe(true);
    expect(canCreateTeamWorkspace(account({ subscription_tier: 'starter' }))).toBe(false);
    expect(canCreateTeamWorkspace(account({ subscription_tier: 'enterprise', subscription_status: 'past_due' }))).toBe(false);
    expect(canCreateTeamWorkspace(account({ subscription_tier: 'free', subscription_status: 'active' }))).toBe(false);
  });
});

describe('planActionFor', () => {
  it('never re-buys a plan the account is already on', () => {
    expect(planActionFor(account({ subscription_tier: 'pro' }), 'pro')).toBe('noop');
    expect(planActionFor(account({ subscription_tier: 'enterprise', subscription_status: 'trialing' }), 'enterprise')).toBe('noop');
  });

  it('moves a live subscription instead of starting a second one', () => {
    for (const status of ['active', 'trialing', 'past_due', 'paused']) {
      expect(planActionFor(account({ subscription_status: status }), 'enterprise'), status).toBe('change-plan');
    }
    // A scheduled cancellation is still a live subscription Paddle keeps billing.
    expect(planActionFor(account({ cancels_at_period_end: true }), 'starter')).toBe('change-plan');
  });

  it('starts a checkout only when nothing is live', () => {
    expect(planActionFor(account({ paddle_subscription_id: undefined, subscription_status: 'none', subscription_tier: 'free' }), 'pro')).toBe('checkout');
    // A fully ended subscription can buy again.
    expect(planActionFor(account({ subscription_status: 'canceled', subscription_tier: 'free' }), 'pro')).toBe('checkout');
    expect(planActionFor(null, 'pro')).toBe('checkout');
  });
});

describe('the UI gates use the shared helpers', () => {
  const sources = [
    'src/core/components/billing/UpgradeModal.tsx',
    'src/core/components/billing/PlanOnboardingPage.tsx',
    'src/core/components/auth/AccountSettings.tsx',
    'src/core/components/auth/TeamWorkspaceManager.tsx',
    'src/product/components/ResultsStep.tsx',
    'src/product/components/ExportHubPage.tsx',
  ];
  const root = path.resolve(import.meta.dirname, '../../..');

  it('no component hand-rolls its own paid-state check', () => {
    for (const file of sources) {
      const source = readFileSync(path.join(root, file), 'utf8');
      expect(source, `${file} must not hand-roll subscription_status === 'active'`).not.toMatch(/subscription_status === 'active'/);
      expect(source, `${file} must import the shared entitlements`).toMatch(/@\/core\/lib\/billing\/entitlements/);
    }
  });
});

