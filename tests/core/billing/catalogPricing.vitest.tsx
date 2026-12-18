import React, { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { billingApi } from '@/core/lib/billing/billing';
import { ApiError } from '@/types/api';
import { PRICE_FIELDS, translateCatalogPrice, validateCatalogPricing } from '@/core/lib/billing/catalogPricing';
import { getTranslation } from '@/core/lib/shared/i18n';
import { PricingProvider, PricingStatus, usePricingDisplay } from '@/core/components/context/PricingContext';
import { createCatalogFixture, formatMoney } from '../../helpers/paddleCatalogFixture.ts';

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({ t: (key: string, params: Record<string, string | number> = {}) => getTranslation(key, params, 'en'), language: 'en' }),
}));

// Prices come from a mocked Paddle catalog generated per run; expectations are derived from it.
const fixture = createCatalogFixture();
const { prices } = fixture.catalog;

function catalog(overrides = {}) {
  return {
    ...fixture.catalog,
    prices: { ...prices },
    fetchedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    ...overrides,
  };
}

function PricingHarness() {
  const { prices, t, ready, formatPrice } = usePricingDisplay();
  return (
    <>
      <p>Unrelated workspace</p>
      <PricingStatus />
      <div data-testid="translated">{t('core.landing.pricing.starter.price', { price: prices.STARTER_MONTHLY_PRICE })}</div>
      <div data-testid="seat-total">{formatPrice(prices.PRO_MONTHLY_PRICE + 2 * prices.EXTRA_SEAT_MONTHLY_PRICE)}</div>
      <button disabled={!ready}>Paid checkout</button>
      <button>Free access</button>
    </>
  );
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('catalog response validation', () => {
  it('accepts all configured numeric prices and their currency', () => {
    const data = catalog();
    expect(validateCatalogPricing(data)).toBe(data);
  });

  it.each(PRICE_FIELDS)('rejects missing %s', (key) => {
    const data = catalog();
    delete data.prices[key];
    expect(() => validateCatalogPricing(data)).toThrow();
  });

  it.each([Number.NaN, Infinity, -1, String(prices.STARTER_MONTHLY_PRICE), null, undefined])('rejects invalid amount %s', (amount: unknown) => {
    const data = catalog();
    data.prices.STARTER_MONTHLY_PRICE = amount as number;
    expect(() => validateCatalogPricing(data)).toThrow();
  });

  it('rejects missing currency and expired responses', () => {
    expect(() => validateCatalogPricing(catalog({ currencyCode: '' }))).toThrow();
    expect(() => validateCatalogPricing(catalog({ expiresAt: new Date(Date.now() - 1).toISOString() }))).toThrow();
  });
});

describe('currency interpolation without modifying locale files', () => {
  const formatPrice = (value?: number) => formatMoney(Number(value));
  const price = prices.STARTER_MONTHLY_PRICE;
  const yearly = prices.STARTER_YEARLY_PRICE;

  it.each([
    ['${{price}}', () => formatMoney(price)],
    ['{{price}} €', () => formatMoney(price)],
    ['R$ {{price}}', () => formatMoney(price)],
    ['+{{price}} €/mo', () => `+${formatMoney(price)}/mo`],
    ['or ${{yearly}}/yr', () => `or ${formatMoney(yearly)}/yr`],
  ])('uses catalog currency in %s', (template, expected) => {
    const t = (_key: string, params: Record<string, string | number> = {}) =>
      template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(params[name]));
    expect(translateCatalogPrice(t, 'key', { price, yearly }, formatPrice)).toBe(expected());
  });

  it('keeps seat billing interval suffixes and HTML markup', () => {
    const seatYearly = prices.EXTRA_SEAT_YEARLY_PRICE;
    const seatMonthly = prices.EXTRA_SEAT_MONTHLY_PRICE;
    expect(translateCatalogPrice(getTranslation, 'core.upgradeModal.addExtraSeats', { price: `${seatYearly}/yr` }, formatPrice))
      .toContain(`${formatMoney(seatYearly)}/yr`);
    expect(translateCatalogPrice(getTranslation, 'core.teamWorkspaceManager.seatModalDescription', { price: seatMonthly }, formatPrice))
      .toContain(`<strong>+${formatMoney(seatMonthly)}/mo each (+ tax)</strong>`);
  });
});

describe('shared frontend pricing state', () => {
  it('shows loading, disables paid actions, and preserves free access', async () => {
    let resolve!: (value?: unknown) => void;
    vi.spyOn(billingApi, 'getPricing').mockImplementation(() => new Promise((done) => { resolve = done; }));
    render(<StrictMode><PricingProvider><PricingHarness /></PricingProvider></StrictMode>);
    expect(screen.getByRole('status').textContent).toContain('Loading pricing');
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Free access' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText('Unrelated workspace')).toBeTruthy();
    expect(billingApi.getPricing).toHaveBeenCalledTimes(1);
    await act(() => resolve(catalog()));
    expect(screen.getByTestId('translated').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId('seat-total').textContent)
      .toBe(formatMoney(prices.PRO_MONTHLY_PRICE + 2 * prices.EXTRA_SEAT_MONTHLY_PRICE));
  });

  it('shows an explicit error and retries successfully without stale defaults', async () => {
    vi.spyOn(billingApi, 'getPricing')
      .mockRejectedValueOnce(new Error('upstream unavailable'))
      .mockResolvedValueOnce(catalog());
    render(<PricingProvider><PricingHarness /></PricingProvider>);
    expect((await screen.findByRole('alert')).textContent).toContain('Pricing is temporarily unavailable');
    expect(screen.getByTestId('translated').textContent).toBe('Pricing unavailable');
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Retry pricing' }));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(false));
    expect(billingApi.getPricing).toHaveBeenCalledTimes(2);
  });

  it('treats a malformed successful response as an error', async () => {
    vi.spyOn(billingApi, 'getPricing').mockResolvedValue({ prices: {} });
    render(<PricingProvider><PricingHarness /></PricingProvider>);
    await screen.findByRole('alert');
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('refreshes at expiry and drops expired prices when refresh fails', async () => {
    vi.useFakeTimers();
    vi.spyOn(billingApi, 'getPricing')
      .mockResolvedValueOnce(catalog())
      .mockRejectedValueOnce(new Error('refresh failed'));
    await act(() => render(<PricingProvider><PricingHarness /></PricingProvider>));
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('translated').textContent).toBe('Pricing unavailable');
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the prices on screen while a refresh is in flight', async () => {
    vi.useFakeTimers();
    let resolveRefresh!: (value?: unknown) => void;
    vi.spyOn(billingApi, 'getPricing')
      .mockResolvedValueOnce(catalog())
      .mockImplementationOnce(() => new Promise((done) => { resolveRefresh = done; }));
    await act(() => render(<PricingProvider><PricingHarness /></PricingProvider>));
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });

    // The refresh is running: prices stay put instead of flashing loading (and then unavailable).
    expect(billingApi.getPricing).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('translated').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(false);

    await act(() => resolveRefresh(catalog()));
    expect(billingApi.getPricing).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('repeats an unanswered request instead of failing the first paint', async () => {
    vi.useFakeTimers();
    const stalled = Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
    vi.spyOn(billingApi, 'getPricing')
      .mockRejectedValueOnce(stalled)
      .mockResolvedValueOnce(catalog());
    await act(() => render(<PricingProvider><PricingHarness /></PricingProvider>));
    expect(billingApi.getPricing).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(billingApi.getPricing).toHaveBeenCalledTimes(2);
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId('translated').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
  });

  it('keeps prices on screen through a temporary failure and refreshes after Retry-After', async () => {
    vi.useFakeTimers();
    vi.spyOn(billingApi, 'getPricing')
      .mockImplementationOnce(async () => catalog())
      .mockRejectedValueOnce(new ApiError('Pricing is temporarily unavailable', { status: 503, retryAfterMs: 30_000 }))
      .mockImplementation(async () => catalog());
    await act(() => render(<PricingProvider><PricingHarness /></PricingProvider>));
    expect(screen.getByTestId('translated').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));

    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    // The refresh hit the backend's failure cooldown: prices stay, nothing is shown as unavailable.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('translated').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
    expect((screen.getByRole('button', { name: 'Paid checkout' }) as HTMLButtonElement).disabled).toBe(false);

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(billingApi.getPricing).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('translated').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
  });

  it('re-asks on its own after a failed refresh instead of staying unavailable', async () => {
    vi.useFakeTimers();
    vi.spyOn(billingApi, 'getPricing')
      .mockImplementationOnce(async () => catalog())
      .mockRejectedValueOnce(new Error('refresh failed'))
      .mockImplementation(async () => catalog());
    await act(() => render(<PricingProvider><PricingHarness /></PricingProvider>));

    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('translated').textContent).toBe('Pricing unavailable');

    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(billingApi.getPricing).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('translated').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
  });
});

describe('prerendered landing page pricing', () => {
  it('keeps the inlined catalog on screen through a failed refresh and never flashes unavailable', async () => {
    vi.useFakeTimers();
    // A prerendered page inlines the build-time catalog, which is normally already past its
    // expiry by the time a visitor loads the page — exactly the state that used to flash
    // "pricing unavailable" when the first refresh met a waking host.
    window.__PRERENDER_PRICING__ = {
      currencyCode: 'USD',
      prices: { ...prices },
      expiresAt: new Date(Date.now() - 300_000).toISOString(),
    };
    vi.resetModules();
    const fetch = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503, headers: { get: () => '45' } })
      .mockResolvedValueOnce({ ok: true, status: 200, headers: { get: () => null }, json: async () => catalog() });
    vi.stubGlobal('fetch', fetch);
    const { PricingProvider, PricingStatus, usePricingDisplay } = await import('@/core/components/context/PricingContext');
    function SeededHarness() {
      const { t, prices: current } = usePricingDisplay();
      return (
        <>
          <PricingStatus />
          <div data-testid="seeded-price">{t('core.landing.pricing.starter.price', { price: current.STARTER_MONTHLY_PRICE })}</div>
        </>
      );
    }

    const { unmount } = render(<PricingProvider><SeededHarness /></PricingProvider>);
    try {
      expect(screen.getByTestId('seeded-price').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
      expect(screen.queryByRole('alert')).toBeNull();

      await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByTestId('seeded-price').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));

      await act(async () => { await vi.advanceTimersByTimeAsync(45_000); });
      await act(async () => {});
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByTestId('seeded-price').textContent).toBe(formatMoney(prices.STARTER_MONTHLY_PRICE));
    } finally {
      unmount();
      delete window.__PRERENDER_PRICING__;
    }
  });
});

describe('pricing API client', () => {
  it('uses the public pricing endpoint and returns its response', async () => {
    const data = catalog();
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(data) });
    vi.stubGlobal('fetch', fetch);
    expect(await billingApi.getPricing()).toEqual(data);
    expect(fetch.mock.calls[0][0]).toMatch(/\/billing\/pricing$/);
    expect(fetch.mock.calls[0][1].method).toBe('GET');
  });

  it('rejects non-success responses and does not return fallback amounts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(billingApi.getPricing()).rejects.toThrow('Pricing is temporarily unavailable');
  });

  it('carries the status and the server Retry-After window on a non-success response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false, status: 503,
      headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? '30' : null) },
    }));
    const error = await billingApi.getPricing().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(503);
    expect((error as ApiError).retryAfterMs).toBe(30_000);
  });

  it('ignores an unusable Retry-After header instead of stalling on it', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false, status: 503,
      headers: { get: () => 'whenever' },
    }));
    const error = await billingApi.getPricing().catch((err: unknown) => err);
    expect((error as ApiError).retryAfterMs).toBeUndefined();
  });

  it('aborts an unresponsive pricing request after thirty seconds', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    })));
    const result = expect(billingApi.getPricing()).rejects.toThrow('aborted');
    await vi.advanceTimersByTimeAsync(30_000);
    await result;
  });
});
