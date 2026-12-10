/**
 * Merges full-authority AI rate, crew, equipment, misc, markup, and scope overrides into the
 * workspace's current `Rates` object without dropping unrelated catalog/role entries.
 */
import {
  DEFAULT_EQUIPMENT_CATALOG,
  DEFAULT_LABOR_ROLES,
  DEFAULT_WORKDAY_HOURS,
} from '@/product/constants/calculations.constants';
import type { EquipmentCatalogItem, LaborRole, Rates, ScopeItem } from '@/types/models';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normName(value: string | undefined): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function mergeLaborRoles(baseRoles: LaborRole[], incomingRoles: LaborRole[], workdayHours: number): LaborRole[] {
  const merged: LaborRole[] = baseRoles.map((r) => ({ ...r }));
  for (const incoming of incomingRoles) {
    const incomingId = incoming.id?.trim();
    const incomingTitleKey = normName(incoming.title);
    const idx = merged.findIndex(
      (r) =>
        (incomingId && r.id === incomingId) ||
        (incomingTitleKey && normName(r.title) === incomingTitleKey),
    );
    const hours = Number(incoming.workdayHours) > 0 ? Number(incoming.workdayHours) : workdayHours;
    const hourly =
      Number(incoming.hourlyRate) > 0
        ? round2(Number(incoming.hourlyRate))
        : Number(incoming.dailyRate) > 0
          ? round2(Number(incoming.dailyRate) / hours)
          : 65;
    const daily =
      Number(incoming.dailyRate) > 0 ? round2(Number(incoming.dailyRate)) : round2(hourly * hours);
    const normalized: LaborRole = {
      ...incoming,
      id: incomingId || `role-${incomingTitleKey || merged.length + 1}`,
      title: incoming.title || 'Trade Role',
      hourlyRate: hourly,
      dailyRate: daily,
      ...(Number(incoming.workdayHours) > 0 ? { workdayHours: Number(incoming.workdayHours) } : {}),
    };
    if (idx >= 0) {
      merged[idx] = { ...merged[idx], ...normalized, id: merged[idx].id || normalized.id };
    } else {
      merged.push(normalized);
    }
  }
  return merged;
}

function mergeEquipmentCatalog(
  baseCatalog: EquipmentCatalogItem[],
  incomingCatalog: EquipmentCatalogItem[],
): EquipmentCatalogItem[] {
  const merged: EquipmentCatalogItem[] = baseCatalog.map((eq) => ({ ...eq }));
  for (const incoming of incomingCatalog) {
    const incomingId = incoming.id?.trim();
    const incomingTitleKey = normName(incoming.title);
    const idx = merged.findIndex(
      (eq) =>
        (incomingId && eq.id === incomingId) ||
        (incomingTitleKey && normName(eq.title) === incomingTitleKey),
    );
    if (idx >= 0) {
      merged[idx] = { ...merged[idx], ...incoming, id: merged[idx].id };
    } else {
      merged.push({
        dailyRate: 150,
        weeklyRate: 500,
        monthlyRate: 1500,
        deliveryFee: 100,
        fuelSurchargePct: 0,
        damageWaiverPct: 0,
        minimumRentalDays: 1,
        standbyRatePct: 50,
        equipmentOwnership: 'rented',
        defaultOperatorIncluded: false,
        ...incoming,
        id: incomingId || `eq-${incomingTitleKey || merged.length + 1}`,
      });
    }
  }
  return merged;
}

/**
 * Applies AI `ratesOverrides`, `detectedLaborMode`, and `scopeItems` onto `prevRates`.
 * Returns `prevRates` unchanged if nothing was overridden.
 */
export function mergeAiRatesOverrides(
  prevRates: Rates,
  {
    ratesOverrides,
    detectedLaborMode,
    scopeItems,
  }: {
    ratesOverrides?: Partial<Rates> | null;
    detectedLaborMode?: string | null;
    scopeItems?: ScopeItem[] | null;
  },
): Rates {
  const hasOverrides = Boolean(ratesOverrides && Object.keys(ratesOverrides).length > 0);
  const hasScope = Array.isArray(scopeItems) && scopeItems.length > 0;
  if (!hasOverrides && !detectedLaborMode && !hasScope) return prevRates;

  const ov = ratesOverrides ?? {};
  const next: Rates = { ...prevRates };

  if (ov.laborMode === 'hours' || ov.laborMode === 'cost') next.laborMode = ov.laborMode;
  else if (detectedLaborMode) next.laborMode = detectedLaborMode;

  const resolvedWorkdayHours =
    Number(ov.standardWorkdayHours ?? ov.workdayHours) > 0
      ? Number(ov.standardWorkdayHours ?? ov.workdayHours)
      : Number(prevRates.standardWorkdayHours ?? prevRates.workdayHours) || DEFAULT_WORKDAY_HOURS;

  if (ov.workdayHours !== undefined || ov.standardWorkdayHours !== undefined) {
    next.workdayHours = resolvedWorkdayHours;
    next.standardWorkdayHours = resolvedWorkdayHours;
  }
  if (ov.workdayHoursMode === 'standard' || ov.workdayHoursMode === 'perRole') {
    next.workdayHoursMode = ov.workdayHoursMode;
  }
  if (ov.laborRateBasis === 'hourly' || ov.laborRateBasis === 'daily') {
    next.laborRateBasis = ov.laborRateBasis;
  }

  if (ov.laborHourlyRate !== undefined && Number(ov.laborHourlyRate) > 0) {
    const hourly = round2(Number(ov.laborHourlyRate));
    next.laborHourlyRate = hourly;
    next.laborDailyRate =
      ov.laborDailyRate !== undefined && Number(ov.laborDailyRate) > 0
        ? round2(Number(ov.laborDailyRate))
        : round2(hourly * resolvedWorkdayHours);
  } else if (ov.laborDailyRate !== undefined && Number(ov.laborDailyRate) > 0) {
    const daily = round2(Number(ov.laborDailyRate));
    next.laborDailyRate = daily;
    next.laborHourlyRate = round2(daily / resolvedWorkdayHours);
  } else if (ov.workdayHours !== undefined || ov.standardWorkdayHours !== undefined) {
    next.laborDailyRate = round2((Number(prevRates.laborHourlyRate) || 65) * resolvedWorkdayHours);
  }

  if (Array.isArray(ov.laborRoles) && ov.laborRoles.length > 0) {
    const baseRoles =
      Array.isArray(prevRates.laborRoles) && prevRates.laborRoles.length > 0
        ? prevRates.laborRoles
        : DEFAULT_LABOR_ROLES;
    next.laborRoles = mergeLaborRoles(baseRoles, ov.laborRoles, resolvedWorkdayHours);
  }
  if (typeof ov.defaultLaborRoleId === 'string' && ov.defaultLaborRoleId.trim()) {
    next.defaultLaborRoleId = ov.defaultLaborRoleId.trim();
  }
  if (Array.isArray(ov.equipmentCatalog) && ov.equipmentCatalog.length > 0) {
    const baseCatalog =
      Array.isArray(prevRates.equipmentCatalog) && prevRates.equipmentCatalog.length > 0
        ? prevRates.equipmentCatalog
        : (DEFAULT_EQUIPMENT_CATALOG as EquipmentCatalogItem[]);
    next.equipmentCatalog = mergeEquipmentCatalog(baseCatalog, ov.equipmentCatalog);
  }

  if (ov.overheadPct !== undefined) next.overheadPct = ov.overheadPct;
  if (ov.overheadType) next.overheadType = ov.overheadType;
  if (ov.contingencyPct !== undefined) next.contingencyPct = ov.contingencyPct;
  if (ov.contingencyType) next.contingencyType = ov.contingencyType;
  if (ov.profitPct !== undefined) next.profitPct = ov.profitPct;
  if (ov.profitType) next.profitType = ov.profitType;
  if (ov.equipmentLumpSum !== undefined) next.equipmentLumpSum = ov.equipmentLumpSum;
  if (ov.equipmentType) next.equipmentType = ov.equipmentType;

  if (Array.isArray(ov.miscItems) && ov.miscItems.length > 0) {
    next.miscItems = ov.miscItems;
    next.miscCost = round2(ov.miscItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
    next.miscType = ov.miscType || 'fixed';
  } else if (ov.miscCost !== undefined) {
    next.miscCost = ov.miscCost;
    if (ov.miscType) next.miscType = ov.miscType;
  }

  if (ov.trenchWidthFt !== undefined) next.trenchWidthFt = ov.trenchWidthFt;
  if (hasScope) next.scopeItems = scopeItems!;

  return next;
}
