import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { billingApi } from '@/core/lib/billing/billing';
import { getTranslation } from '@/core/lib/shared/i18n';
import { PricingProvider } from '@/core/components/context/PricingContext';
import { createCatalogFixture } from '../../helpers/paddleCatalogFixture.ts';

/**
 * The plan picker at `/onboarding` is the one place a returning subscriber can land on while
 * Paddle is still billing them. Choosing a plan there must move that subscription
 * (`/billing/change-plan`) — opening checkout would start a second one, which the API refuses with
 * `409 SUBSCRIPTION_EXISTS`. Only an account with nothing live starts a checkout.
 */

const mocks = vi.hoisted(() => ({
  user: null as Record<string, unknown> | null,
  refreshProfile: vi.fn(),
  openCheckout: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    t: (key: string, params: Record<string, string | number> = {}) => getTranslation(key, params, 'en'),
    language: 'en',
  }),
}));
vi.mock('@/core/components/context/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user, refreshProfile: mocks.refreshProfile }),
}));
vi.mock('@/core/lib/billing/paddle', () => ({
  openPaddleCheckout: (...args: unknown[]) => mocks.openCheckout(...args),
}));
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => mocks.navigate };
});

import PlanOnboardingPage from '@/core/components/billing/PlanOnboardingPage';

function catalog() {
  return {
    ...createCatalogFixture().catalog,
    fetchedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
  };
}

const subscribers = {
  proActive: { id: 'usr_1', username: 'estimator', email: 'estimator@example.test', subscription_tier: 'pro', subscription_status: 'active', paddle_subscription_id: 'sub_live' },
  proTrialing: { id: 'usr_2', username: 'trial', email: 'trial@example.test', subscription_tier: 'pro', subscription_status: 'trialing', paddle_subscription_id: 'sub_trial' },
  free: { id: 'usr_3', username: 'newbie', email: 'newbie@example.test', subscription_tier: 'free', subscription_status: 'none' },
  canceled: { id: 'usr_4', username: 'lapsed', email: 'lapsed@example.test', subscription_tier: 'free', subscription_status: 'canceled', paddle_subscription_id: 'sub_old' },
};

const cta = (plan: 'starter' | 'pro' | 'enterprise') =>
  screen.getByRole('button', { name: getTranslation(`core.landing.pricing.${plan}.cta`, {}, 'en') }) as HTMLButtonElement;

async function renderPage(user: Record<string, unknown> | null) {
  mocks.user = user;
  render(
    <PricingProvider>
      <MemoryRouter initialEntries={['/onboarding']}>
        <PlanOnboardingPage />
      </MemoryRouter>
    </PricingProvider>,
  );
  // The CTA stays disabled until the pricing catalog has loaded.
  await waitFor(() => expect(cta('enterprise').disabled).toBe(false));
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(billingApi, 'getPricing').mockResolvedValue(catalog() as never);
  vi.spyOn(billingApi, 'changePlan').mockResolvedValue({ changeType: 'upgrade', message: 'ok', user: {} } as never);
  vi.spyOn(billingApi, 'createCheckout').mockResolvedValue({
    priceId: 'pri_ent_m',
    items: [{ priceId: 'pri_ent_m', quantity: 1 }],
    customData: { userId: 'usr_3' },
  } as never);
  vi.spyOn(billingApi, 'mockActivate').mockResolvedValue({ user: {} } as never);
  mocks.openCheckout.mockResolvedValue(true);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  mocks.refreshProfile.mockReset();
  mocks.openCheckout.mockReset();
  mocks.navigate.mockReset();
  mocks.user = null;
});

describe('plan onboarding picker billing actions', () => {
  it('moves an active subscriber to another plan instead of opening a checkout', async () => {
    await renderPage(subscribers.proActive);

    fireEvent.click(cta('enterprise'));

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/estimator', { replace: true }));
    expect(billingApi.changePlan).toHaveBeenCalledWith('enterprise');
    expect(billingApi.createCheckout).not.toHaveBeenCalled();
    expect(mocks.openCheckout).not.toHaveBeenCalled();
    expect(mocks.refreshProfile).toHaveBeenCalled();
  });

  it('keeps the plan already on the subscription disabled and moves the rest', async () => {
    await renderPage(subscribers.proActive);

    // Pro is the current plan: its card shows the current-plan badge instead of a CTA.
    expect(screen.queryByRole('button', { name: getTranslation('core.landing.pricing.pro.cta', {}, 'en') })).toBeNull();
    expect(screen.getAllByText(getTranslation('core.upgradeModal.currentPlanBadge', {}, 'en')).length).toBeGreaterThan(0);

    fireEvent.click(cta('starter'));
    await waitFor(() => expect(billingApi.changePlan).toHaveBeenCalledWith('starter'));
    expect(billingApi.createCheckout).not.toHaveBeenCalled();
  });

  it('treats a trialing subscriber as being on their plan', async () => {
    await renderPage(subscribers.proTrialing);

    expect(screen.queryByRole('button', { name: getTranslation('core.landing.pricing.pro.cta', {}, 'en') })).toBeNull();

    fireEvent.click(cta('enterprise'));
    await waitFor(() => expect(billingApi.changePlan).toHaveBeenCalledWith('enterprise'));
    expect(billingApi.createCheckout).not.toHaveBeenCalled();
  });

  it('starts a checkout for an account with nothing live, including one that bought before', async () => {
    await renderPage(subscribers.free);

    fireEvent.click(cta('enterprise'));

    await waitFor(() => expect(mocks.openCheckout).toHaveBeenCalledTimes(1));
    expect(billingApi.createCheckout).toHaveBeenCalledWith('enterprise', 'monthly', 0);
    expect(billingApi.changePlan).not.toHaveBeenCalled();

    // A fully ended subscription is not live: the customer buys again through checkout.
    cleanup();
    mocks.openCheckout.mockClear();
    (billingApi.createCheckout as unknown as ReturnType<typeof vi.fn>).mockClear();
    await renderPage(subscribers.canceled);
    fireEvent.click(cta('pro'));
    await waitFor(() => expect(mocks.openCheckout).toHaveBeenCalledTimes(1));
    expect(billingApi.createCheckout).toHaveBeenCalledWith('pro', 'monthly', 0);
    expect(billingApi.changePlan).not.toHaveBeenCalled();
  });

  it('shows the API error when a plan change is refused', async () => {
    vi.spyOn(billingApi, 'changePlan').mockRejectedValue(new Error('You are already on the ENTERPRISE plan.'));
    await renderPage(subscribers.proActive);

    fireEvent.click(cta('enterprise'));

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('already on the ENTERPRISE plan'));
    expect(mocks.navigate).not.toHaveBeenCalled();
  });
});

