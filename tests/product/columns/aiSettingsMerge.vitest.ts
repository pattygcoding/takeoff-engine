import { describe, expect, it } from 'vitest';
import { DEFAULT_RATES } from '@/product/constants/calculations.constants';
import { mergeAiRatesOverrides } from '@/product/lib/aiSettingsMerge';
import type { Rates } from '@/types/models';

describe('mergeAiRatesOverrides', () => {
  it('applies full-authority markups, mobilization zeroing, misc items, labor rate sync, roles, catalog, and scope', () => {
    const merged = mergeAiRatesOverrides(DEFAULT_RATES as unknown as Rates, {
      ratesOverrides: {
        laborMode: 'cost',
        laborHourlyRate: 85,
        workdayHours: 10,
        overheadPct: 8,
        contingencyPct: 0,
        profitPct: 12,
        equipmentLumpSum: 0,
        trenchWidthFt: 3,
        laborRoles: [
          { id: 'foreman', title: 'Foreman / Supervisor', hourlyRate: 110 },
          { id: 'master_plumber', title: 'Master Plumber', hourlyRate: 95 },
        ],
        equipmentCatalog: [
          { id: 'mini-excavator', title: 'Mini-Excavator (3–5 Ton)', weeklyRate: 2850, deliveryFee: 250 },
        ],
        miscItems: [
          { id: 'misc_permit', title: 'Permit & Office Logistics Fee', amount: 1500 },
          { id: 'misc_bond', title: 'Performance Bond', amount: 450 },
        ],
      },
      scopeItems: [
        { id: 'sc_1', title: 'Tankless Upgrade', status: 'optional_addon', category: 'fixtures', costImpact: 3200 },
      ],
    });

    expect(merged.laborMode).toBe('cost');
    expect(merged.laborHourlyRate).toBe(85);
    expect(merged.laborDailyRate).toBe(850);
    expect(merged.workdayHours).toBe(10);
    expect(merged.standardWorkdayHours).toBe(10);
    expect(merged.overheadPct).toBe(8);
    expect(merged.contingencyPct).toBe(0);
    expect(merged.profitPct).toBe(12);
    expect(merged.equipmentLumpSum).toBe(0);
    expect(merged.trenchWidthFt).toBe(3);
    expect(merged.miscCost).toBe(1950);
    expect(merged.miscItems).toHaveLength(2);

    // Existing roles preserved while Foreman updated and Master Plumber added
    expect(merged.laborRoles?.find((r) => r.id === 'foreman')?.hourlyRate).toBe(110);
    expect(merged.laborRoles?.find((r) => r.id === 'foreman')?.dailyRate).toBe(1100);
    expect(merged.laborRoles?.find((r) => r.id === 'master_plumber')?.hourlyRate).toBe(95);
    expect(merged.laborRoles?.find((r) => r.id === 'apprentice')?.hourlyRate).toBe(45);

    // Equipment catalog entry updated without dropping other machines
    expect(merged.equipmentCatalog?.find((e) => e.id === 'mini-excavator')?.weeklyRate).toBe(2850);
    expect(merged.equipmentCatalog?.find((e) => e.id === 'backhoe')?.weeklyRate).toBe(1550);

    expect(merged.scopeItems).toHaveLength(1);
    expect(merged.scopeItems?.[0]?.costImpact).toBe(3200);
  });

  it('returns the original rates object when nothing was overridden', () => {
    const base = DEFAULT_RATES as unknown as Rates;
    expect(mergeAiRatesOverrides(base, {})).toBe(base);
  });
});
