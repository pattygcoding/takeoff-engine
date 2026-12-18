/**
 * Dynamic takeoff column helpers.
 *
 * Every column of the grid is dynamic: it comes from a sheet column the AI read (`imported`) or a
 * column the user added (`user`). There are no hard-coded canonical columns — the schema is whatever
 * the column list says, and the grid renders and edits every column by its declared value type.
 * Columns migrated from projects saved before the dynamic grid keep a `field` binding to their
 * legacy item property so their values stay readable and editable.
 */
import type { ColumnDefinition, ColumnRole, ColumnType, CustomFieldValues, TakeoffItem } from '@/types/models';

/** Cap on the number of columns in one takeoff grid, mirroring the backend's `MAX_CUSTOM_COLUMNS`. */
export const MAX_CUSTOM_COLUMNS = 50;
/** Cap on a column header, mirroring the backend's `MAX_COLUMN_LABEL_LENGTH`. */
export const MAX_COLUMN_LABEL_LENGTH = 120;

/** Narrowest and widest a column may be sized to, in px. */
export const MIN_COLUMN_WIDTH = 64;
export const MAX_COLUMN_WIDTH = 640;

/** Width presets offered from a column's menu, so a truncated column can be read at a glance. */
export const COLUMN_WIDTH_PRESETS: Array<{
  key: 'small' | 'medium' | 'large';
  labelKey: string;
  width: number;
}> = [
  { key: 'small', labelKey: 'product.takeoffGrid.columns.widthSmall', width: 96 },
  { key: 'medium', labelKey: 'product.takeoffGrid.columns.widthMedium', width: 176 },
  { key: 'large', labelKey: 'product.takeoffGrid.columns.widthLarge', width: 320 },
];

/** Every value kind a column may declare, in menu order. */
export const COLUMN_TYPES: ColumnType[] = ['text', 'number', 'currency', 'percent', 'date', 'boolean'];

/** Label resolver shape kept for preset callers. */
export type ColumnLabelResolver = (labelKey: string, fallback: string) => string;

/** Legacy column key -> the takeoff item property it displays (saved projects only). */
export const LEGACY_COLUMN_FIELDS: Record<string, string> = {
  system: 'system',
  item_description: 'description',
  size_spec: 'sizeSpec',
  quantity: 'quantity',
  unit: 'unit',
  avg_depth_ft: 'avgDepthFt',
  material_cost_per_unit: 'materialCostPerUnit',
  labor_hours_per_unit: 'laborHoursPerUnit',
  labor_unit_cost: 'laborUnitCost',
  labor: 'laborHoursPerUnit',
};

/** Default label / type for each legacy column when a saved project has no schema stored. */
const LEGACY_COLUMN_DEFAULTS: Record<string, { label: string; type: ColumnType }> = {
  system: { label: 'System', type: 'text' },
  item_description: { label: 'Description', type: 'text' },
  size_spec: { label: 'Size / Spec', type: 'text' },
  quantity: { label: 'Qty', type: 'number' },
  unit: { label: 'Unit', type: 'text' },
  avg_depth_ft: { label: 'Avg Depth', type: 'number' },
  material_cost_per_unit: { label: 'Material $/Unit', type: 'currency' },
  labor_hours_per_unit: { label: 'Labor Hrs/Unit', type: 'number' },
  labor_unit_cost: { label: 'Labor $/Unit', type: 'currency' },
  labor: { label: 'Labor Hrs/Unit', type: 'number' },
};

const VALID_ROLES: ColumnRole[] = ['description', 'group', 'quantity', 'unit', 'rate', 'amount'];

/** True when a value is one of the supported column types. */
export function isColumnType(value: unknown): value is ColumnType {
  return COLUMN_TYPES.includes(value as ColumnType);
}

/** True when a value is one of the supported calculation roles. */
function isColumnRole(value: unknown): value is ColumnRole {
  return VALID_ROLES.includes(value as ColumnRole);
}

/** Clamps a px width into the resizeable range. */
export function clampColumnWidth(width: number): number {
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, Math.round(width)));
}

/** A usable px width, or null when the column should keep sizing itself to its content. */
export function normalizeColumnWidth(value: unknown): number | null {
  const width = Number(value);
  if (!Number.isFinite(width) || width <= 0) return null;
  return clampColumnWidth(width);
}

/** True when a value kind holds a numeric figure (so cells render right-aligned and format as numbers). */
export function isNumericColumnType(type: ColumnType): boolean {
  return type === 'number' || type === 'currency' || type === 'percent';
}

/** Normalises one persisted/incoming column into a well-formed definition, or null. */
export function normalizeCustomColumn(column: ColumnDefinition | null | undefined): ColumnDefinition | null {
  if (!column || typeof column.key !== 'string' || column.key.trim() === '') return null;
  const key = column.key.trim().slice(0, MAX_COLUMN_LABEL_LENGTH);
  const label = String(column.label ?? key).trim().slice(0, MAX_COLUMN_LABEL_LENGTH) || key;
  const width = normalizeColumnWidth(column.width);
  // A legacy canonical column carries no field binding once re-imported, so bind it to its legacy
  // item property to keep saved values visible.
  const legacyField = LEGACY_COLUMN_FIELDS[key] ?? null;
  const field =
    typeof column.field === 'string' && column.field.trim() ? column.field.trim() : legacyField;
  return {
    key,
    label,
    type: isColumnType(column.type) ? column.type : 'text',
    field,
    source: column.source === 'user' ? 'user' : 'imported',
    ...(isColumnRole(column.role) ? { role: column.role } : {}),
    includeInDocuments: column.includeInDocuments === true,
    ...(width === null ? {} : { width }),
    ...(column.hidden === true ? { hidden: true } : {}),
  };
}

/**
 * Normalises an incoming column schema (persisted, preset or AI-produced): drops duplicate/blank
 * entries, normalises each column, migrates legacy canonical columns onto their item fields and
 * caps the column count. The incoming order is authoritative.
 */
export function mergeColumns(incoming: ColumnDefinition[] | null | undefined): ColumnDefinition[] {
  const seen = new Set<string>();
  const ordered: ColumnDefinition[] = [];

  for (const candidate of incoming ?? []) {
    if (ordered.length >= MAX_CUSTOM_COLUMNS) break;
    const key = String(candidate?.key ?? '').trim();
    if (!key || seen.has(key)) continue;
    const column = normalizeCustomColumn(candidate);
    if (!column) continue;
    seen.add(column.key);
    ordered.push(column);
  }

  return ordered;
}

/** Prettifies a generated `col_*` key into a readable header label. */
export function prettifyColumnKey(key: string): string {
  const stripped = key.replace(/^col_/, '').replace(/_\d+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!stripped) return key;
  return stripped.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/**
 * Derives a column schema from items when a project has none stored (a saved project from before
 * the column schema existed, or a manual takeoff). Legacy item fields with values come first, then
 * every dynamic `customFields` key present on the rows.
 */
export function defaultColumnsForItems(items: TakeoffItem[] = []): ColumnDefinition[] {
  const columns: ColumnDefinition[] = [];
  const hasValue = (value: unknown) => value !== undefined && value !== null && String(value).trim() !== '';

  for (const [key, field] of Object.entries(LEGACY_COLUMN_FIELDS)) {
    if (key === 'labor') continue; // `labor` is the grid alias of laborHoursPerUnit
    const defaults = LEGACY_COLUMN_DEFAULTS[key];
    if (!defaults) continue;
    if (!items.some((item) => hasValue((item as Record<string, unknown>)[field]))) continue;
    columns.push({
      key,
      label: defaults.label,
      type: defaults.type,
      field,
      source: 'imported',
      includeInDocuments: false,
    });
  }

  const customKeys = new Set<string>();
  for (const item of items) {
    for (const key of Object.keys(item.customFields ?? {})) customKeys.add(key);
  }
  for (const key of customKeys) {
    if (columns.length >= MAX_CUSTOM_COLUMNS) break;
    columns.push({
      key,
      label: prettifyColumnKey(key),
      type: inferTypeFromValues(items.map((item) => getCustomFieldValue(item, key))),
      field: null,
      source: 'imported',
      includeInDocuments: false,
    });
  }

  return columns;
}

/**
 * A stable `col_<slug>` key for a new/renamed column, guaranteed unique against `existingKeys`.
 * Falls back to a timestamped key when the label has no usable slug.
 */
export function columnKeyFromLabel(label: string, existingKeys: Iterable<string> = []): string {
  const used = new Set(existingKeys);
  const slug = String(label ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const base = slug ? `col_${slug}` : `col_${Date.now().toString(36)}`;
  if (!used.has(base)) return base;

  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

/** The imported/user columns of a schema, in order (every column is dynamic, so all of them). */
export function customColumnsOf(columns: ColumnDefinition[] = []): ColumnDefinition[] {
  return [...columns];
}

/** Appends a new user column; returns the same schema when the cap is reached. */
export function addColumn(
  columns: ColumnDefinition[],
  { label, type = 'text', includeInDocuments = false }: { label: string; type?: ColumnType; includeInDocuments?: boolean },
): ColumnDefinition[] {
  if (columns.length >= MAX_CUSTOM_COLUMNS) return columns;
  const cleanLabel = String(label ?? '').trim().slice(0, MAX_COLUMN_LABEL_LENGTH);
  if (!cleanLabel) return columns;
  const key = columnKeyFromLabel(cleanLabel, columns.map((column) => column.key));
  return [
    ...columns,
    { key, label: cleanLabel, type, field: null, source: 'user', includeInDocuments },
  ];
}

/** Removes a column from the grid schema. Every column is dynamic and removable. */
export function removeColumn(columns: ColumnDefinition[], key: string): ColumnDefinition[] {
  return columns.filter((column) => column.key !== key);
}

/** Brings a hidden column back into the grid view. */
export function restoreColumn(columns: ColumnDefinition[], key: string): ColumnDefinition[] {
  return columns.map((column) => (column.key === key ? { ...column, hidden: false } : column));
}

/**
 * Moves a column one step left or right, stepping over hidden columns so a single click always has a
 * visible effect. Returns the schema unchanged at either end of the grid.
 */
export function moveColumn(columns: ColumnDefinition[], key: string, direction: -1 | 1): ColumnDefinition[] {
  const index = columns.findIndex((column) => column.key === key);
  if (index < 0) return columns;

  let target = index + direction;
  while (target >= 0 && target < columns.length && columns[target].hidden === true) target += direction;
  if (target < 0 || target >= columns.length) return columns;

  const next = [...columns];
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

/** Sizes a column in px (clamped). A null width hands the column back to content sizing. */
export function setColumnWidth(
  columns: ColumnDefinition[],
  key: string,
  width: number | null,
): ColumnDefinition[] {
  return columns.map((column) =>
    column.key === key ? { ...column, width: width === null ? null : clampColumnWidth(width) } : column,
  );
}

/** The columns the grid renders, in schema order. */
export function visibleColumns(columns: ColumnDefinition[] = []): ColumnDefinition[] {
  return columns.filter((column) => column.hidden !== true);
}

/** The columns the user removed from the view, which can be brought back. */
export function hiddenColumns(columns: ColumnDefinition[] = []): ColumnDefinition[] {
  return columns.filter((column) => column.hidden === true);
}

/** Renames a column. */
export function renameColumn(columns: ColumnDefinition[], key: string, label: string): ColumnDefinition[] {
  const cleanLabel = String(label ?? '').trim().slice(0, MAX_COLUMN_LABEL_LENGTH);
  if (!cleanLabel) return columns;
  return columns.map((column) => (column.key === key ? { ...column, label: cleanLabel } : column));
}

/** Changes a column's value kind. */
export function setColumnType(columns: ColumnDefinition[], key: string, type: ColumnType): ColumnDefinition[] {
  if (!isColumnType(type)) return columns;
  return columns.map((column) => (column.key === key ? { ...column, type } : column));
}

/** Flags whether a column also renders in client-facing PDF/Word documents. */
export function setColumnIncludeInDocuments(
  columns: ColumnDefinition[],
  key: string,
  includeInDocuments: boolean,
): ColumnDefinition[] {
  return columns.map((column) => (column.key === key ? { ...column, includeInDocuments } : column));
}

/** Columns the user asked to surface in client-facing documents. */
export function documentColumns(columns: ColumnDefinition[] = []): ColumnDefinition[] {
  return customColumnsOf(columns).filter((column) => column.includeInDocuments === true);
}

/** Cell shape tests used by {@link inferTypeFromValues}, mirroring the backend's inference. */
const BOOLEAN_CELL_PATTERN = /^(y|yes|n|no|true|false|t|f)$/i;
const PERCENT_CELL_PATTERN = /^-?\d+(?:\.\d+)?\s*%$/;
const NUMERIC_CELL_PATTERN = /^-?[$€£¥]?\s*\d[\d,\s]*(?:\.\d+)?$/;
const CURRENCY_MARKER_PATTERN = /[$€£¥]|\/\s*(?:hr|hrs|hour|hours|lf|ft|ea|each|unit|cy|sf|sy|ton|m|km)\b/i;
const MONEY_CELL_PATTERN =
  /^[$€£¥]\s*-?[\d,]+(?:\.\d+)?|^-?\d[\d,]*\.\d{2}$|\/\s*(hr|hrs|hour|hours|lf|ft|ea|each|unit)\b/i;
const DATE_CELL_PATTERN =
  /^\d{4}[-/]\d{1,2}[-/]\d{1,2}|^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$|^\d{1,2}-[a-z]{3,}-\d{2,4}$|^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s*\d{2,4}$/i;

/**
 * Infers a column's value kind from sample values, so a newly added column can default to something
 * sensible. Anything ambiguous falls back to `text`.
 */
export function inferTypeFromValues(values: Array<unknown> = []): ColumnType {
  const texts = (values || [])
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== '')
    .map((value) => String(value).trim());
  if (texts.length === 0) return 'text';

  if (texts.every((text) => BOOLEAN_CELL_PATTERN.test(text))) return 'boolean';
  if (texts.every((text) => PERCENT_CELL_PATTERN.test(text))) return 'percent';
  if (texts.every((text) => DATE_CELL_PATTERN.test(text))) return 'date';
  if (texts.every((text) => MONEY_CELL_PATTERN.test(text)) && texts.some((text) => CURRENCY_MARKER_PATTERN.test(text))) {
    return 'currency';
  }
  if (texts.every((text) => NUMERIC_CELL_PATTERN.test(text))) return 'number';
  return 'text';
}

/** Coerces a raw cell string into the storage shape for a column's value kind. */
export function coerceCustomFieldValue(raw: string, type: ColumnType): string | number | boolean | null {
  const text = String(raw ?? '').trim();
  if (text === '') return null;
  if (type === 'boolean') {
    if (/^(y|yes|true|t|1)$/i.test(text)) return true;
    if (/^(n|no|false|f|0)$/i.test(text)) return false;
    return text;
  }
  if (isNumericColumnType(type)) {
    const numeric = Number(text.replace(/[$€£¥,%\s]/g, ''));
    return Number.isNaN(numeric) ? text : numeric;
  }
  return text;
}

/** Reads one dynamic cell of a row. */
export function getCustomFieldValue(item: TakeoffItem, key: string): string | number | boolean | null {
  const fields = item.customFields as CustomFieldValues | undefined;
  const value = fields?.[key];
  return value === undefined ? null : value;
}

/** Writes one dynamic cell of a row, returning a new items array. */
export function setCustomFieldValue(
  items: TakeoffItem[],
  id: string | number | undefined,
  key: string,
  value: string | number | boolean | null,
): TakeoffItem[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    const fields: CustomFieldValues = { ...(item.customFields ?? {}) };
    if (value === null || value === '') {
      delete fields[key];
    } else {
      fields[key] = value;
    }
    return { ...item, customFields: fields };
  });
}

/** Strips a deleted dynamic column's values from every row, so no orphaned data is saved. */
export function clearCustomColumnValues(items: TakeoffItem[], key: string): TakeoffItem[] {
  return items.map((item) => {
    const fields = item.customFields as CustomFieldValues | undefined;
    if (!fields || fields[key] === undefined) return item;
    const next: CustomFieldValues = { ...fields };
    delete next[key];
    return { ...item, customFields: next };
  });
}

/** Reads one cell of a row for a column (legacy-bound fields first, then dynamic values). */
export function getColumnCellValue(item: TakeoffItem, column: ColumnDefinition): string | number | boolean | null {
  if (column.field) {
    const value = (item as Record<string, unknown>)[column.field];
    if (value === undefined || value === null) return null;
    return value as string | number | boolean;
  }
  return getCustomFieldValue(item, column.key);
}

/** Writes one cell of a row for a column, returning a new items array. */
export function setColumnCellValue(
  items: TakeoffItem[],
  id: string | number | undefined,
  column: ColumnDefinition,
  value: string | number | boolean | null,
): TakeoffItem[] {
  if (column.field) {
    return items.map((item) =>
      item.id === id ? { ...item, [column.field as string]: value === null ? '' : value } : item,
    );
  }
  return setCustomFieldValue(items, id, column.key, value);
}

/** Strips a deleted column's values from every row (legacy-bound fields included). */
export function clearColumnValues(items: TakeoffItem[], column: ColumnDefinition): TakeoffItem[] {
  if (!column.field) return clearCustomColumnValues(items, column.key);
  const field = column.field;
  return items.map((item) => {
    if (!(field in item)) return item;
    const next = { ...item } as Record<string, unknown>;
    delete next[field];
    return next as TakeoffItem;
  });
}

/** Formats a dynamic value for exports/CSV, null-safe. */
export function formatColumnValue(type: ColumnType, value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  if (type === 'boolean') return value === true || /^(y|yes|true|t|1)$/i.test(String(value)) ? 'Yes' : 'No';
  if (type === 'currency') {
    const numeric = Number(String(value).replace(/[$€£¥,%\s]/g, ''));
    return Number.isNaN(numeric) ? String(value) : numeric.toFixed(2);
  }
  if (type === 'percent') {
    const numeric = Number(String(value).replace(/[%,\s]/g, ''));
    return Number.isNaN(numeric) ? String(value) : `${numeric}%`;
  }
  if (type === 'number') {
    const numeric = Number(String(value).replace(/[,\s]/g, ''));
    return Number.isNaN(numeric) ? String(value) : String(numeric);
  }
  return String(value);
}