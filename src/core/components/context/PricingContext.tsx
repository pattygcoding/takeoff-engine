import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { billingApi } from '@/core/lib/billing/billing';
import { translateCatalogPrice, validateCatalogPricing } from '@/core/lib/billing/catalogPricing';
import { useTranslation } from '@/core/components/context/I18nContext';
import { readPrerenderPricing, type PrerenderPricingCatalog } from '@/core/lib/shared/prerender';
import { ApiError } from '@/types/api';
import type { TranslationParamsInput } from '@/core/lib/shared/i18n';

interface PricingCatalog {
  currencyCode: string;
  prices: Record<string, number>;
  expiresAt: string;
}

interface PricingState {
  catalog: PricingCatalog | null;
  loading: boolean;
  error: boolean;
}

interface PricingContextValue extends PricingState {
  retry: () => void;
}

const PricingContext = createContext<PricingContextValue | null>(null);

/** Catalog inlined by the prerender script; null on client-rendered (non-prerendered) pages. */
const prerenderedCatalog = readPrerenderPricing();

/** setTimeout delays above the 32-bit ceiling fire immediately, so clamp before scheduling. */
const MAX_TIMEOUT_MS = 2_147_483_647;

function refreshDelayMs(expiresAt: string): number {
  return Math.min(Math.max(0, Date.parse(expiresAt) - Date.now()), MAX_TIMEOUT_MS);
}

/**
 * An inlined build-time catalog is normally already past its expiry when the page loads, which would
 * schedule its refresh at 0 ms and re-fetch synchronously with the rest of boot on every visit. Let
 * the seeded prices stand for a moment first instead.
 */
const SEEDED_REFRESH_DELAY_MS = 1_500;

/** How long to wait before re-asking after a request that never reached the server. */
const TRANSIENT_RETRY_DELAY_MS = 2_000;

/** Wait before re-asking on its own after pricing could not be refreshed. */
const AUTO_RETRY_DELAY_MS = 30_000;

/** Cap on any client-side wait, so a bogus `Retry-After` cannot stall the catalog forever. */
const MAX_RETRY_DELAY_MS = 60_000;

/** Answers that mean "not now" rather than "no": the backend's cooldown and booting gateways. */
const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

/**
 * A sleeping host can stall or drop the first request instead of answering it, which says nothing
 * about the catalog itself, so that attempt is worth repeating once.
 */
function isUnansweredRequest(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === 'AbortError' || error.name === 'TimeoutError' || error instanceof TypeError;
}

/**
 * A failure that says "not now" rather than "no": the request was never answered, or the server
 * answered 502/503/504/429 — the backend's 30-second failure cooldown, or a gateway while the
 * container is still booting. None of that says anything about the catalog, so prices already on
 * screen stay there and the provider re-asks after the window the server asked for.
 */
function isTransientFailure(error: unknown): boolean {
  if (isUnansweredRequest(error)) return true;
  return error instanceof ApiError && typeof error.status === 'number' && RETRYABLE_HTTP_STATUSES.has(error.status);
}

/** How long to wait before the next automatic attempt: the server's `Retry-After`, if it said. */
function retryWaitMs(error: unknown): number {
  if (error instanceof ApiError && typeof error.retryAfterMs === 'number' && error.retryAfterMs > 0) {
    return Math.min(error.retryAfterMs, MAX_RETRY_DELAY_MS);
  }
  return AUTO_RETRY_DELAY_MS;
}

/** Fetch the catalog, repeating once when the first attempt never got an answer. */
async function fetchPricingCatalog(): Promise<PricingCatalog> {
  try {
    return validateCatalogPricing(await billingApi.getPricing());
  } catch (error) {
    if (!isUnansweredRequest(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, TRANSIENT_RETRY_DELAY_MS));
    return validateCatalogPricing(await billingApi.getPricing());
  }
}

export function PricingProvider({ children }: Readonly<{ children: ReactNode }>) {
  // Trusting the inlined catalog keeps the first client render identical to the prerendered HTML.
  // Refetching on mount would flip to a loading state and break hydration, so a refresh is
  // scheduled for the catalog's expiry instead.
  const [state, setState] = useState<PricingState>(() =>
    prerenderedCatalog
      ? { catalog: prerenderedCatalog, loading: false, error: false }
      : { catalog: null, loading: true, error: false }
  );
  const [revision, setRevision] = useState(0);
  const pending = useRef<Promise<PricingCatalog> | null>(null);
  const seededCatalog = useRef<PrerenderPricingCatalog | null>(prerenderedCatalog);
  const retry = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;

    const seeded = seededCatalog.current;
    if (seeded) {
      seededCatalog.current = null;
      // An inlined build-time catalog is normally already past its expiry, so this would otherwise
      // fire at 0 ms and re-fetch on every page load, racing the rest of boot.
      refreshTimer = setTimeout(retry, Math.max(refreshDelayMs(seeded.expiresAt), SEEDED_REFRESH_DELAY_MS));
      return () => {
        active = false;
        clearTimeout(refreshTimer);
      };
    }

    // Keep whatever catalog is already on screen: blanking it here would flash the loading state
    // over prices we already have. Only a first load — when there is nothing to show — enters the
    // loading state. An authoritative failure still drops the catalog in the handler below, so no
    // wrong or expired price is served on a real outage.
    setState((previous) => ({ catalog: previous.catalog, loading: !previous.catalog, error: false }));
    if (!pending.current) {
      const request = fetchPricingCatalog();
      pending.current = request;
      request.then(
        () => { if (pending.current === request) pending.current = null; },
        () => { if (pending.current === request) pending.current = null; },
      );
    }
    pending.current!.then(
      (catalog) => {
        if (!active) return;
        setState({ catalog, loading: false, error: false });
        refreshTimer = setTimeout(retry, refreshDelayMs(catalog.expiresAt));
      },
      (error) => {
        if (!active) return;
        console.error('[Pricing catalog]', error instanceof Error ? error.message : error);
        // A transient failure — a sleeping host, the backend's failure cooldown, a gateway while
        // the container boots — says nothing about the catalog, so keep the prices already on
        // screen instead of replacing them with "pricing unavailable". Only an authoritative
        // failure (a wrong or unexpected answer) drops the expired catalog. Either way, re-ask on
        // our own after the server's retry window so the page heals without a reload or click.
        const transient = isTransientFailure(error);
        setState((previous) => (
          transient && previous.catalog
            ? { catalog: previous.catalog, loading: false, error: false }
            : { catalog: null, loading: false, error: true }
        ));
        refreshTimer = setTimeout(retry, retryWaitMs(error));
      },
    );
    return () => {
      active = false;
      clearTimeout(refreshTimer);
    };
  }, [revision, retry]);

  const value = useMemo(() => ({ ...state, retry }), [state, retry]);

  return <PricingContext.Provider value={value}>{children}</PricingContext.Provider>;
}

export function usePricing(): PricingContextValue {
  const context = useContext(PricingContext);
  if (!context) throw new Error('PricingProvider is required.');
  return context;
}

export function usePricingDisplay() {
  const { catalog, loading, error } = usePricing();
  const { t, language } = useTranslation();
  const formatPrice = (amount?: number): string => {
    if (!catalog || typeof amount !== 'number' || !Number.isFinite(amount)) {
      return t(loading ? 'core.catalogPricing.loading' : 'core.catalogPricing.unavailableShort');
    }
    return new Intl.NumberFormat(language, {
      style: 'currency', currency: catalog.currencyCode, currencyDisplay: 'symbol',
    }).format(amount);
  };
  return {
    prices: catalog?.prices || {},
    ready: Boolean(catalog) && !error && !loading,
    formatPrice,
    t: (key: string, params?: TranslationParamsInput) =>
      translateCatalogPrice(t, key, typeof params === 'object' ? params : undefined, formatPrice),
  };
}

export function PricingStatus() {
  const { catalog, loading, error, retry } = usePricing();
  const { t } = useTranslation();
  if (loading) return <output className="p-3 text-sm block">{t('core.catalogPricing.loading')}</output>;
  if (error) {
    return (
      <div role="alert" className="p-3 text-sm border border-red-500 rounded-lg">
        <p>{t('core.catalogPricing.unavailable')}</p>
        <button type="button" onClick={retry} className="mt-2 underline cursor-pointer">
          {t('core.catalogPricing.retry')}
        </button>
      </div>
    );
  }
  return <p className="p-3 text-xs">{t('core.catalogPricing.catalogNotice', { currency: catalog?.currencyCode ?? '' })}</p>;
}

/** Sign-up stays closed while the catalog is unavailable; the backend enforces the same rule. */
export function useAccountCreationDisabled() {
  const { loading, error } = usePricing();
  return Boolean(error) && !loading;
}

export function AccountCreationDisabledNotice({ className = '' }: Readonly<{ className?: string }>) {
  const { retry } = usePricing();
  const disabled = useAccountCreationDisabled();
  const { t } = useTranslation();
  if (!disabled) return null;
  return (
    <div role="alert" className={`p-3 text-sm border border-red-500 rounded-lg ${className}`}>
      <p>{t('core.catalogPricing.accountCreationDisabled')}</p>
      <button type="button" onClick={retry} className="mt-2 underline cursor-pointer">
        {t('core.catalogPricing.retry')}
      </button>
    </div>
  );
}
