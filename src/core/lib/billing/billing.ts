import { getTranslation } from '@/core/lib/shared/i18n';
import { ApiError } from '@/types/api';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

/**
 * Parse a `Retry-After` header (delta-seconds or HTTP-date) into a delay in milliseconds. Returns
 * null when the server did not say, or said something unusable, so callers fall back to their own
 * backoff instead of stalling on a bad header.
 */
function parseRetryAfterMs(header: string | null | undefined): number | null {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
  }
  const date = Date.parse(value);
  if (!Number.isFinite(date)) return null;
  const delay = date - Date.now();
  return delay > 0 ? delay : null;
}

const getAuthHeaders = () => {
  return {
    'Content-Type': 'application/json',
  };
};

/**
 * The backend sleeps when idle, so the first request after a lull waits for the container to boot
 * before the server's own eight-second catalog lookup even starts. Ten seconds (the previous value)
 * could not cover that, so the request was aborted and pricing rendered as unavailable until the
 * visitor retried. This window fits a cold start plus the lookup.
 */
const PRICING_TIMEOUT_MS = 30_000;

export const billingApi = {
  async getPricing() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PRICING_TIMEOUT_MS);
    try {
      const res = await fetch(`${API_BASE_URL}/billing/pricing`, {
        method: 'GET',
        // Deliberately no `Content-Type`: it is meaningless on a body-less GET and makes the request
        // non-simple, which forces a CORS preflight round trip to the same sleeping host.
        signal: controller.signal,
      });
      if (!res.ok) {
        // Carry the status and the server's `Retry-After` so callers can tell a transient
        // "not now" (the backend's failure cooldown, a gateway while the host boots) from a real
        // outage, and wait out the window the server asked for before asking again.
        throw new ApiError(getTranslation('core.catalogPricing.unavailable'), {
          status: res.status,
          retryAfterMs: parseRetryAfterMs(res.headers?.get('retry-after')) ?? undefined,
        });
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  },

  /**
   * Get billing configuration
   */
  async getConfig() {
    const res = await fetch(`${API_BASE_URL}/billing/config`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    return res.json();
  },

  /**
   * Get current user's subscription details and renewal date
   */
  async getSubscriptionDetails() {
    const res = await fetch(`${API_BASE_URL}/billing/subscription-details`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.fetchSubscriptionDetailsFailed'));
    }
    return data;
  },

  /**
   * Create Paddle checkout parameters
   */
  async createCheckout(plan = 'pro', interval = 'monthly', additionalSeats = 0) {
    const res = await fetch(`${API_BASE_URL}/billing/create-checkout`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ plan, interval, additionalSeats }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.createCheckoutSessionFailed'));
    }
    return data;
  },

  /**
   * Move an existing paid subscription to another plan (upgrade now, downgrade at renewal)
   */
  async changePlan(plan: string) {
    const res = await fetch(`${API_BASE_URL}/billing/change-plan`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ plan }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.changePlanFailed'));
    }
    return data;
  },

  /**
   * Mock upgrade in non-prod sandbox mode
   */
  async mockActivate(plan = 'pro', interval = 'monthly', additionalSeats = 0) {
    const res = await fetch(`${API_BASE_URL}/billing/mock-activate`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ plan, interval, additionalSeats }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.mockActivationFailed'));
    }
    return data;
  },

  /**
   * Dynamically adjust additional seats on active Pro / Enterprise subscription (US-037)
   */
  async updateSeats(additionalSeats: number, orgId: string | undefined) {
    const res = await fetch(`${API_BASE_URL}/billing/update-seats`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ additionalSeats, orgId }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.updateSeatsFailed'));
    }
    return data;
  },

  /**
   * Redeem a promo code (VIP bypass or credit grant)
   */
  async redeemPromoCode(code: string) {
    const res = await fetch(`${API_BASE_URL}/billing/redeem-code`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.redeemPromoCodeFailed'));
    }
    return data;
  },

  /**
   * Get Paddle customer management portal URL
   */
  async getCustomerPortal() {
    const res = await fetch(`${API_BASE_URL}/billing/customer-portal`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.getCustomerPortalFailed'));
    }
    return data;
  },

  /**
   * Cancel subscription at end of billing period (US-021)
   */
  async cancelSubscription(reason: string) {
    const res = await fetch(`${API_BASE_URL}/billing/cancel-subscription`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.cancelSubscriptionFailed'));
    }
    return data;
  },

  /**
   * Restore/Resume subscription scheduled for cancellation
   */
  async restoreSubscription() {
    const res = await fetch(`${API_BASE_URL}/billing/restore-subscription`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to restore subscription.');
    }
    return data;
  },

  /**
   * Preview seat conversions and constraints when downgrading subscription tier (US-035)
   */
  async previewDowngrade(targetPlan: string) {
    const res = await fetch(`${API_BASE_URL}/billing/downgrade-preview`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ targetPlan }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.downgradePreviewFailed'));
    }
    return data;
  },
};

export const adminApi = {
  /**
   * Fetch all users
   */
  async getUsers() {
    const res = await fetch(`${API_BASE_URL}/admin/users`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.fetchUsersFailed'));
    }
    return data.users;
  },

  /**
   * Grant or revoke VIP unlimited bypass for a user
   */
  async grantBypass(userId: string, { hasUnlimitedBypass = true, bypassReason = 'Admin Granted VIP Access', role = 'payment_exempt', tier = 'pro' }) {
    const res = await fetch(`${API_BASE_URL}/admin/users/${userId}/grant-bypass`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ hasUnlimitedBypass, bypassReason, role, tier }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.updateUserBypassFailed'));
    }
    return data;
  },

  /**
   * List all promo codes
   */
  async getPromoCodes() {
    const res = await fetch(`${API_BASE_URL}/admin/promo-codes`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.fetchPromoCodesFailed'));
    }
    return data.promoCodes;
  },

  /**
   * Create a new promo code
   */
  async createPromoCode(promoData: Record<string, unknown>) {
    const res = await fetch(`${API_BASE_URL}/admin/promo-codes`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(promoData),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || getTranslation('core.apiErrors.createPromoCodeFailed'));
    }
    return data;
  },
};
