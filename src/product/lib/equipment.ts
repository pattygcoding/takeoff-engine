import type { TakeoffItem } from '@/types/models';

/** Systems the app has historically used as the machinery bucket. */
function isEquipmentBucket(system: string): boolean {
  return system.startsWith('equipment') || system === 'machinery' || system.includes('mobilization');
}

/** Billing units that only equipment rentals use. */
const RENTAL_UNITS = new Set(['WK', 'WKS', 'WEEK', 'WEEKS', 'MO', 'MONTH', 'MONTHS', 'DAY', 'DAYS']);

function normalize(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}

/**
 * True when a row describes machinery rather than takeoff work.
 *
 * Imports only set `isEquipment` when the AI flagged the row, so the grids also recognise rows filed
 * under the equipment bucket that carry rental signals (weekly/monthly duration units, equipment
 * fields, or a "Rental" description). This is a display classification: pricing keeps using the
 * explicit `isEquipment` flag, so an unflagged fee line is never silently re-priced.
 */
export function isEquipmentItem(item: TakeoffItem | null | undefined): boolean {
  if (!item) return false;
  if (item.isEquipment) return true;

  if (
    Number(item.equipmentCost) > 0 ||
    hasValue(item.equipmentDurationQty) ||
    hasValue(item.equipmentDurationUnit) ||
    hasValue(item.equipmentOwnership)
  ) {
    return true;
  }

  if (!isEquipmentBucket(normalize(item.system))) return false;

  if (RENTAL_UNITS.has(String(item.unit ?? '').trim().toUpperCase())) return true;
  if (/\b(rental|rent|lease)\b/.test(normalize(item.description))) return true;

  // A row filed under the equipment bucket with no takeoff cost is a rental that never got flagged.
  return (Number(item.materialCostPerUnit) || 0) === 0 && (Number(item.laborHoursPerUnit) || 0) === 0;
}
