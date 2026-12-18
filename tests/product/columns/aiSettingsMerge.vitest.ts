import { describe, expect, it } from 'vitest';
import { DEFAULT_RATES } from '@/product/constants/calculations.constants';
import { mergeAiRatesOverrides } from '@/product/lib/aiSettingsMerge';
import type { Rates } from '@/types/models';

describe('mergeAiRatesOverrides', () => {
  it('applies full-authority markups, mobilization zeroing, misc items, labor rate sync, roles, the calculation plan and scope', () => {
    const calculation = {
      amountMode: 'quantity_x_rate' as const,
      quantityColumn: 'col_qty',
      rateColumn: 'col_unit_cost',
      descriptionColumn: 'col_description',
    };
    const markupSteps = [
      { id: 'materialSalesTax', label: 'Material Sales Tax', pct: 7, base: 'taxableMaterial' as const },
      { id: 'overhead', label: 'Overhead', pct: 8, base: 'subtotal' as const },
      { id: 'profit', label: 'Profit Margin', pct: 5, base: 'subtotal' as const },
    ];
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
        miscItems: [
          { id: 'misc_permit', title: 'Permit & Office Logistics Fee', amount: 1500 },
          { id: 'misc_bond', title: 'Performance Bond', amount: 450 },
        ],
        markupSteps,
        calculation,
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
    expect(merged.calculation).toEqual(calculation);
    expect(merged.markupSteps).toEqual(markupSteps);

    // Existing roles preserved while Foreman updated and Master Plumber added
    expect(merged.laborRoles?.find((r) => r.id === 'foreman')?.hourlyRate).toBe(110);
    expect(merged.laborRoles?.find((r) => r.id === 'foreman')?.dailyRate).toBe(1100);
    expect(merged.laborRoles?.find((r) => r.id === 'master_plumber')?.hourlyRate).toBe(95);
    expect(merged.laborRoles?.find((r) => r.id === 'apprentice')?.hourlyRate).toBe(45);

    expect(merged.scopeItems).toHaveLength(1);
    expect(merged.scopeItems?.[0]?.costImpact).toBe(3200);
  });

  it('clears stale itemized misc fees when a flat misc fee is applied', () => {
    // Workspace defaults: a flat $4,800 fee with leftover itemized fees from an earlier project.
    const stale = {
      ...(DEFAULT_RATES as unknown as Rates),
      miscCost: 2150,
      miscType: 'fixed',
      miscItems: [{ id: 'old', title: 'Old itemized fee', amount: 2150 }],
    } as Rates;

    const merged = mergeAiRatesOverrides(stale, {
      ratesOverrides: { miscCost: 4800, miscType: 'fixed' },
    });

    // The applied misc fee is the flat amount the Q&A modal showed — no stale $2,150 list survives.
    expect(merged.miscCost).toBe(4800);
    expect(merged.miscItems).toEqual([]);
  });

  it('returns the original rates object when nothing was overridden', () => {
    const base = DEFAULT_RATES as unknown as Rates;
    expect(mergeAiRatesOverrides(base, {})).toBe(base);
  });
});
