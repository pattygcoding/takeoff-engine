/**
 * Scope Inclusions, Exclusions & Counter-Offer Data Utilities (US-044)
 * Provides standard trade categories (Fixtures, Site, Admin), status definitions,
 * and scope calculation/normalization functions.
 */

import { newId } from '@/core/lib/shared/ids';
import defaultScopeItemsJson from '@/product/data/inclusions/defaultScopeItems.json';
import type { ScopeItem, ScopePreset } from '@/types/models';

/** A scope item that has changed from its original state (see `getScopeChangeDiff`). */
export interface ScopeChange extends ScopeItem {
  originalStatus: string;
  originalAmount: number;
  status: string;
  amount: number;
}

export const SCOPE_STATUS = {
  INCLUDED: 'included',
  EXCLUDED: 'excluded',
  OPTIONAL_ADDON: 'optional_addon',
  NOT_APPLICABLE: 'not_applicable',
};

export const SCOPE_PRESETS_STORAGE_KEY = 'takeoff_engine_scope_presets';

export function getNextScopeStatus(currentStatus: string): string {
  const order = [
    SCOPE_STATUS.INCLUDED,
    SCOPE_STATUS.EXCLUDED,
    SCOPE_STATUS.OPTIONAL_ADDON,
    SCOPE_STATUS.NOT_APPLICABLE,
  ];
  const index = order.indexOf(currentStatus);
  return order[(index + 1) % order.length];
}

export function formatScopeStatusLabel(status: string): string {
  switch (status) {
    case SCOPE_STATUS.INCLUDED:
      return 'Included';
    case SCOPE_STATUS.EXCLUDED:
      return 'Excluded';
    case SCOPE_STATUS.OPTIONAL_ADDON:
      return 'Optional Add-On';
    case SCOPE_STATUS.NOT_APPLICABLE:
      return 'N/A';
    default:
      return 'Included';
  }
}

export function getScopeChangeDiff(items: ScopeItem[] = []): ScopeChange[] {
  const safeItems = Array.isArray(items) ? items : [];

  return safeItems
    .map((item): ScopeChange | null => {
      const originalStatus = item?.originalStatus ?? item?.status ?? SCOPE_STATUS.INCLUDED;
      const requestedStatus = item?.status ?? originalStatus;
      const originalAmount = Number(item?.originalAmount ?? item?.costImpact ?? item?.amount ?? 0) || 0;
      const requestedAmount = Number(item?.amount ?? item?.costImpact ?? 0) || 0;
      const changed = originalStatus !== requestedStatus || originalAmount !== requestedAmount;

      if (!changed) return null;

      return {
        ...item,
        id: item?.id ?? item?.title ?? 'unknown',
        title: item?.title ?? item?.name ?? 'Scope Item',
        category: item?.category ?? '',
        originalStatus,
        originalAmount,
        status: requestedStatus,
        amount: requestedAmount,
      };
    })
    .filter((change): change is ScopeChange => change !== null);
}

/**
 * Curated scope template library (standard trade boundaries).
 *
 * Reference data only: a new takeoff starts with **no** inclusions or exclusions. The import — AI
 * or spreadsheet — is what adds scope boundaries, and the estimator can add their own. The list is
 * kept for explicitly applied presets/templates, never auto-seeded into a project.
 */
export const DEFAULT_SCOPE_ITEMS = defaultScopeItemsJson;

/**
 * Categorizes a scope array into included, excluded, optional add-ons, and not applicable
 */
export function categorizeScope(items: ScopeItem[] = []) {
  const safeItems = Array.isArray(items) ? items : [];
  return {
    included: safeItems.filter((it) => it.status === SCOPE_STATUS.INCLUDED),
    excluded: safeItems.filter((it) => it.status === SCOPE_STATUS.EXCLUDED),
    optionalAddons: safeItems.filter((it) => it.status === SCOPE_STATUS.OPTIONAL_ADDON),
    notApplicable: safeItems.filter((it) => it.status === SCOPE_STATUS.NOT_APPLICABLE),
  };
}

/**
 * Returns summary count and status highlights
 */
export function summarizeScope(items: ScopeItem[] = []) {
  const { included, excluded, optionalAddons, notApplicable } = categorizeScope(items);
  return {
    totalCount: items.length,
    includedCount: included.length,
    excludedCount: excluded.length,
    addonsCount: optionalAddons.length,
    naCount: notApplicable.length,
    fixturesExcluded: excluded.some((it) => it.category === 'fixtures'),
  };
}

/**
 * Loads user saved scope presets from localStorage
 */
export function getSavedScopePresets(): ScopePreset[] {
  try {
    const raw = localStorage.getItem(SCOPE_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ScopePreset[]) : [];
  } catch (e) {
    console.error('Failed to load scope presets:', e);
    return [];
  }
}

/**
 * Saves a new scope preset to localStorage
 */
export function saveScopePreset(presetName: string, scopeItems: ScopeItem[]): ScopePreset | null {
  if (!presetName?.trim()) return null;
  const currentPresets = getSavedScopePresets();
  const newPreset = {
    id: newId('preset_'),
    name: presetName.trim(),
    createdAt: new Date().toISOString(),
    items: structuredClone(scopeItems),
  };

  const updated = [newPreset, ...currentPresets.filter((p) => p.name.toLowerCase() !== presetName.trim().toLowerCase())];
  try {
    localStorage.setItem(SCOPE_PRESETS_STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save scope preset:', e);
  }
  return newPreset;
}

/**
 * Deletes a saved scope preset by ID
 */
export function deleteScopePreset(presetId: string): ScopePreset[] {
  const currentPresets = getSavedScopePresets();
  const filtered = currentPresets.filter((p) => p.id !== presetId);
  try {
    localStorage.setItem(SCOPE_PRESETS_STORAGE_KEY, JSON.stringify(filtered));
  } catch (e) {
    console.error('Failed to delete scope preset:', e);
  }
  return filtered;
}

/**
 * Formats an optional add-on's price impact as a short dollar label.
 * Percentage-based impacts are only shown when a dollar equivalent can be calculated.
 */
export function formatScopeAddonImpact(item: ScopeItem, baseAmount: number = 0): string | null {
  const raw = Number(item?.costImpact) || 0;
  if (!raw) return null;
  if (item?.costImpactType === 'percent') {
    const calculatedAmount = Number(baseAmount) > 0 ? Number(baseAmount) * (raw / 100) : 0;
    if (calculatedAmount > 0) {
      return `+$${calculatedAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    return null;
  }
  return `+$${raw.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
