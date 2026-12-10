/**
 * CSV / Takeoff Client Adapter
 * Thin adapter calling server-side /api/takeoffs parser endpoints.
 */
import Papa from 'papaparse';
import { getTranslation } from '@/core/lib/shared/i18n';
import { takeoffsApi } from '@/product/lib/takeoffs';
import {
  canonicalColumnDefinitions,
  customColumnsOf,
  getCustomFieldValue,
  inferTypeFromValues,
} from '@/product/lib/takeoffColumns';
import type { ColumnDefinition, TakeoffFileLike, TakeoffItem } from '@/types/models';
import {
  CSV_COLUMNS,
  EXCEL_EXTENSIONS,
  PRESETS_STORAGE_KEY,
  MAX_FILE_SIZE_BYTES,
} from '@/product/constants/csv.constants';

/** Translate function shape accepted by the CSV helpers (defaults to `getTranslation`). */
type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

/** File shapes accepted by the Excel upload parser. */
type ExcelUploadSource = TakeoffFileLike | string | null;

// `TakeoffFileLike` is defined alongside the shared domain types; re-exported here
// so the upload/parse helpers keep their long-standing import path.
export type { TakeoffFileLike } from '@/types/models';

export { CSV_COLUMNS, EXCEL_EXTENSIONS, PRESETS_STORAGE_KEY, MAX_FILE_SIZE_BYTES };
export { TARGET_FIELDS, MAX_FILE_SIZE_LABEL } from '@/product/constants/csv.constants';

let idCounter = 0;
export function nextId() {
  idCounter += 1;
  return `item-${Date.now()}-${idCounter}`;
}

export function getTargetFields(customT: TranslateFn | null = null) {
  const t = customT || getTranslation;
  return [
    { key: 'system', label: t('product.csvParser.targetFields.systemLabel'), required: true, description: t('product.csvParser.targetFields.systemDesc') },
    { key: 'item_description', label: t('product.csvParser.targetFields.itemDescriptionLabel'), required: true, description: t('product.csvParser.targetFields.itemDescriptionDesc') },
    { key: 'size_spec', label: t('product.csvParser.targetFields.sizeSpecLabel'), required: false, description: t('product.csvParser.targetFields.sizeSpecDesc') },
    { key: 'quantity', label: t('product.csvParser.targetFields.quantityLabel'), required: true, description: t('product.csvParser.targetFields.quantityDesc') },
    { key: 'unit', label: t('product.csvParser.targetFields.unitLabel'), required: true, description: t('product.csvParser.targetFields.unitDesc') },
    { key: 'avg_depth_ft', label: t('product.csvParser.targetFields.avgDepthFtLabel'), required: false, description: t('product.csvParser.targetFields.avgDepthFtDesc') },
    { key: 'material_cost_per_unit', label: t('product.csvParser.targetFields.materialCostPerUnitLabel'), required: false, description: t('product.csvParser.targetFields.materialCostPerUnitDesc') },
    { key: 'labor_hours_per_unit', label: t('product.csvParser.targetFields.laborHoursPerUnitLabel'), required: false, description: t('product.csvParser.targetFields.laborHoursPerUnitDesc') },
    { key: 'labor_unit_cost', label: t('product.csvParser.targetFields.laborUnitCostLabel'), required: false, description: t('product.csvParser.targetFields.laborUnitCostDesc') },
  ];
}

export function isExcelFile(file: TakeoffFileLike | null | undefined): boolean {
  const name = (file?.name || '').toLowerCase();
  return EXCEL_EXTENSIONS.some((ext) => name.endsWith(ext));
}

/**
 * Saved Vendor / Subcontractor Presets Management (LocalStorage)
 */
export function getSavedVendorPresets(): Record<string, Record<string, string | undefined>> {
  try {
    const saved = localStorage.getItem(PRESETS_STORAGE_KEY);
    return saved ? (JSON.parse(saved) as Record<string, Record<string, string | undefined>>) : {};
  } catch {
    return {};
  }
}

export function saveVendorPreset(presetName: string, mapping: Record<string, string | undefined>) {
  if (!presetName || !mapping) return;
  try {
    const current = getSavedVendorPresets();
    current[presetName.trim()] = mapping;
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(current));
  } catch (err) {
    console.warn('Could not save vendor preset:', err);
  }
}

export function deleteVendorPreset(presetName: string) {
  if (!presetName) return;
  try {
    const current = getSavedVendorPresets();
    delete current[presetName.trim()];
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(current));
  } catch (err) {
    console.warn('Could not delete vendor preset:', err);
  }
}

/** Reads an Excel upload as base64, which is the shape the parser API expects. */
async function readExcelAsBase64(file: ExcelUploadSource): Promise<string | null> {
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (const byte of bytes) binary += String.fromCodePoint(byte);
  return btoa(binary);
}

/** Reads a CSV upload, or returns an already-loaded CSV string unchanged. */
async function readCsvContent(file: TakeoffFileLike | string | null): Promise<string | null> {
  if (typeof file === 'string') return file;
  if (file && typeof file.text === 'function') return file.text();
  return null;
}

/** The saved vendor preset whose name is contained in the uploaded file name, if any. */
function matchVendorPreset(
  fileName: string | undefined,
  presets: Record<string, Record<string, string | undefined>>,
): Record<string, string | undefined> | null {
  if (!fileName) return null;
  const lowerName = fileName.toLowerCase();
  for (const [name, presetMap] of Object.entries(presets)) {
    if (lowerName.includes(name.toLowerCase())) return presetMap;
  }
  return null;
}

/**
 * High-level Parser Entrypoint:
 * Reads CSV / Excel bytes and dispatches directly to server-side parser engine.
 */
export async function parseTakeoffFile(
  file: TakeoffFileLike | string | null,
  sheetName: string | null = null,
  tableId: string | null = null,
  customPreset: Record<string, string | undefined> | null = null,
  customColumns: ColumnDefinition[] | null = null,
) {
  if (typeof file !== 'string' && file?.size && file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(getTranslation('product.uploadStep.fileTooLarge'));
  }

  let fileContent: string | null = null;
  let fileBase64: string | null = null;
  const isExcel = isExcelFile(typeof file === 'string' ? null : file);

  if (isExcel) {
    fileBase64 = await readExcelAsBase64(file);
  } else {
    fileContent = await readCsvContent(file);
  }

  // Check saved vendor presets matching filename
  const appliedPreset = customPreset
    || matchVendorPreset(typeof file === 'string' ? undefined : file?.name, getSavedVendorPresets());

  return takeoffsApi.parseTakeoffPayload({
    fileContent,
    fileBase64,
    fileName: (typeof file === 'string' ? null : file?.name) || (isExcel ? 'takeoff.xlsx' : 'takeoff.csv'),
    sheetName,
    tableId,
    customPreset: appliedPreset,
    customColumns,
  });
}

/**
 * AI mapping fallback entrypoint.
 *
 * Sends the same bytes the parser receives, so the server ingests the sheet itself and asks the model
 * only *where* the data is (header row + column mapping). Kept beside `parseTakeoffFile` because both
 * are the only two ways a spreadsheet enters the app.
 *
 * From Step 2 there is usually no `File` any more, so the caller can pass the `matrix` it already
 * holds (`mappingData.rawMatrix`) instead — the server samples and validates it exactly the same way.
 */
export async function requestAiMapping(
  file: TakeoffFileLike | string | null,
  sheetName: string | null = null,
  tableId: string | null = null,
  matrixContext: {
    matrix?: string[][] | null;
    sheetNames?: string[];
    activeSheetName?: string;
    headerRowIndex?: number;
    explicitSheetSelection?: boolean;
    explicitTableSelection?: boolean;
    currentRates?: Record<string, unknown> | null;
  } | null = null,
) {
  if (typeof file !== 'string' && file?.size && file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(getTranslation('product.uploadStep.fileTooLarge'));
  }

  const isExcel = isExcelFile(typeof file === 'string' ? null : file);
  const fileContent = isExcel ? null : await readCsvContent(file);
  const fileBase64 = isExcel ? await readExcelAsBase64(file) : null;

  return takeoffsApi.aiAssist({
    fileContent,
    fileBase64,
    fileName: (typeof file === 'string' ? null : file?.name) || (isExcel ? 'takeoff.xlsx' : 'takeoff.csv'),
    sheetName,
    tableId,
    ...(matrixContext ?? {}),
  });
}

/**
 * Current AI mapping allowance for the signed-in user (per seat, UTC calendar month).
 */
export async function getAiAssistUsage() {
  return takeoffsApi.getAiAssistUsage();
}

/**
 * Server-side row normalization with user mapping
 */
export async function normalizeRowsWithMapping(
  rawRows: unknown[] = [],
  mapping: Record<string, unknown> = {},
  defaultLaborRate: number | null = null,
  headers: string[] | null = null,
  customColumns: ColumnDefinition[] | null = null,
  options: {
    defaultSystem?: string | null;
    pricedColumnBasis?: 'unit' | 'line_total' | null;
    listedQuoteTotal?: number | null;
  } = {},
) {
  return takeoffsApi.normalizeMapping({
    rawRows,
    mapping,
    defaultLaborRate,
    headers: headers ?? undefined,
    customColumns,
    defaultSystem: options.defaultSystem ?? undefined,
    pricedColumnBasis: options.pricedColumnBasis ?? undefined,
    listedQuoteTotal: options.listedQuoteTotal ?? undefined,
  });
}

/**
 * Server-side header extraction from matrix
 */
export async function extractHeadersAndRowsAtHeaderRow(matrix: unknown[] = [], headerRowIndex: number = 0) {
  return takeoffsApi.sniffHeaders({
    matrix,
    headerRowIndex,
  });
}

export function getSampleCsvRows(customT: TranslateFn | null = null) {
  const t = customT || getTranslation;
  return [
    { system: t('product.csvParser.sampleRows.sanitary'), item_description: t('product.csvParser.sampleRows.pipe'), size_spec: '6" PVC SDR-35', quantity: 275, unit: 'LF', avg_depth_ft: 4, material_cost_per_unit: 18.50, labor_hours_per_unit: 0.15, associated_scope: 'Sanitary', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 150, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.sanitary'), item_description: t('product.csvParser.sampleRows.pipe'), size_spec: '8" PVC SDR-35', quantity: 140, unit: 'LF', avg_depth_ft: 6, material_cost_per_unit: 24.00, labor_hours_per_unit: 0.22, associated_scope: 'Sanitary', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 150, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.sanitary'), item_description: t('product.csvParser.sampleRows.elbow'), size_spec: '6" PVC', quantity: 6, unit: 'EA', avg_depth_ft: '', material_cost_per_unit: 45.00, labor_hours_per_unit: 0.75, associated_scope: 'Sanitary', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 150, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.sanitary'), item_description: t('product.csvParser.sampleRows.cleanout'), size_spec: '6" PVC', quantity: 4, unit: 'EA', avg_depth_ft: '', material_cost_per_unit: 120.00, labor_hours_per_unit: 1.20, associated_scope: 'Sanitary', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 150, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.sanitary'), item_description: t('product.csvParser.sampleRows.manhole'), size_spec: '48" Precast', quantity: 3, unit: 'EA', avg_depth_ft: '', material_cost_per_unit: 1850.00, labor_hours_per_unit: 6.50, associated_scope: 'Sanitary', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 150, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.storm'), item_description: t('product.csvParser.sampleRows.pipe'), size_spec: '12" HDPE', quantity: 320, unit: 'LF', avg_depth_ft: 3, material_cost_per_unit: 28.00, labor_hours_per_unit: 0.18, associated_scope: 'Storm', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 180, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.storm'), item_description: t('product.csvParser.sampleRows.pipe'), size_spec: '18" RCP', quantity: 95, unit: 'LF', avg_depth_ft: 5, material_cost_per_unit: 52.00, labor_hours_per_unit: 0.35, associated_scope: 'Storm', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 180, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.storm'), item_description: t('product.csvParser.sampleRows.catchBasin'), size_spec: '24" x 24"', quantity: 5, unit: 'EA', avg_depth_ft: '', material_cost_per_unit: 850.00, labor_hours_per_unit: 3.00, associated_scope: 'Storm', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 180, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.storm'), item_description: t('product.csvParser.sampleRows.flaredEndSection'), size_spec: '18" RCP', quantity: 2, unit: 'EA', avg_depth_ft: '', material_cost_per_unit: 420.00, labor_hours_per_unit: 1.50, associated_scope: 'Storm', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 180, equipment_contingency_days: 1 },
    { system: t('product.csvParser.sampleRows.domesticWater'), item_description: t('product.csvParser.sampleRows.pipe'), size_spec: '6" C900', quantity: 410, unit: 'LF', avg_depth_ft: 3.5, material_cost_per_unit: 32.00, labor_hours_per_unit: 0.20, associated_scope: 'Domestic Water', equipment_ownership: 'rented', equipment_operator_included: 'No', equipment_damage_waiver_pct: 10, equipment_minimum_rental_days: 7, equipment_standby_days: 0, equipment_standby_rate_pct: 50, equipment_production_rate_qty_day: 180, equipment_contingency_days: 1 },
  ];
}

export function buildSampleCsv(customT: TranslateFn | null = null) {
  const rows = getSampleCsvRows(customT);
  return Papa.unparse(rows, { columns: CSV_COLUMNS });
}

export function downloadSampleCsv(
  filename: string = 'takeoff_sample_template.csv',
  customT: TranslateFn | null = null,
) {
  const csv = buildSampleCsv(customT);
  triggerDownload(csv, filename, 'text/csv');
}

export async function downloadSampleExcel(
  filename: string = 'takeoff_sample_template.xlsx',
  customT: TranslateFn | null = null,
) {
  const t = customT || getTranslation;
  const XLSX = await import('xlsx');
  const rows = getSampleCsvRows(customT);
  const worksheet = XLSX.utils.json_to_sheet(rows, { header: CSV_COLUMNS });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, t('product.csvParser.errors.takeoffSheet') || 'Takeoff Estimate');
  XLSX.writeFile(workbook, filename);
}

export function triggerDownload(content: BlobPart, filename: string, mimeType: string = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function createBlankItem(customT: TranslateFn | null = null) {
  const t = customT || getTranslation;
  return {
    id: nextId(),
    system: t('product.csvParser.sampleRows.sanitary') || 'Sanitary',
    description: '',
    sizeSpec: '',
    quantity: 0,
    unit: 'LF',
    avgDepthFt: 0,
    materialCostPerUnit: 0,
    laborHoursPerUnit: 0,
  };
}

/**
 * Builds ColumnMappingModal data directly from existing takeoff items in state.
 *
 * Passthrough columns are reconstructed from the items' `customFields` (or taken from an explicit
 * `columns` schema) so re-opening the modal never drops imported extra data.
 */
export function buildMappingModalDataFromItems(
  items: TakeoffItem[] = [],
  customT: TranslateFn | null = null,
  columns: ColumnDefinition[] | null = null,
) {
  const t = customT || getTranslation;
  const targetFields = getTargetFields(t);
  const headers = targetFields.map((f) => f.label);

  const keyToHeader: Record<string, string> = {};
  const currentMapping: Record<string, string> = {};
  const matchConfidences: Record<string, number> = {};

  targetFields.forEach((f) => {
    keyToHeader[f.key] = f.label;
    currentMapping[f.key] = f.label;
    matchConfidences[f.key] = 1.0;
  });

  const customColumns = resolveCustomColumnsForModal(items, columns);
  const headerForCustomKey: Record<string, string> = {};
  customColumns.forEach((column) => {
    const header = column.label;
    headerForCustomKey[column.key] = header;
    headers.push(header);
  });

  const rawRows = (items || []).map((it) => {
    const row: Record<string, string> = {};
    row[keyToHeader['system']] = it.system || '';
    row[keyToHeader['item_description']] = it.description || '';
    row[keyToHeader['size_spec']] = it.sizeSpec || '';
    row[keyToHeader['quantity']] = it.quantity !== undefined && it.quantity !== null ? String(it.quantity) : '';
    row[keyToHeader['unit']] = it.unit || 'LF';
    row[keyToHeader['avg_depth_ft']] = it.avgDepthFt !== undefined && it.avgDepthFt !== null ? String(it.avgDepthFt) : '';
    row[keyToHeader['material_cost_per_unit']] = it.materialCostPerUnit !== undefined && it.materialCostPerUnit !== null ? String(it.materialCostPerUnit) : '';
    row[keyToHeader['labor_hours_per_unit']] = it.laborHoursPerUnit !== undefined && it.laborHoursPerUnit !== null ? String(it.laborHoursPerUnit) : '';
    row[keyToHeader['labor_unit_cost']] = it.laborUnitCost !== undefined && it.laborUnitCost !== null ? String(it.laborUnitCost) : '';
    customColumns.forEach((column) => {
      const value = getCustomFieldValue(it, column.key);
      row[headerForCustomKey[column.key]] = value === null ? '' : String(value);
    });
    return row;
  });

  const sampleMatrix = [
    headers,
    ...rawRows.map((r) => headers.map((h) => r[h])),
  ];

  return {
    requiresMappingModal: true,
    headers,
    rawRows,
    columns: [...canonicalColumnDefinitions((key, fallback) => t(key) || fallback), ...customColumns],
    mapping: currentMapping,
    currentMapping,
    matchConfidences,
    overallConfidence: 1.0,
    sampleMatrix,
    headerRowIndex: 0,
    sheetNames: [],
    activeSheetName: '',
    subTables: [],
    activeTableId: null,
  };
}

/** Prettifies a generated `col_*` key into a readable header label. */
function prettifyColumnKey(key: string): string {
  const stripped = key.replace(/^col_/, '').replace(/_\d+$/, '').replace(/[_-]+/g, ' ').trim();
  if (!stripped) return key;
  return stripped.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

/**
 * The passthrough columns to carry into the mapping modal: an explicit schema when the caller has
 * one, otherwise the keys actually present in the items' `customFields`.
 */
function resolveCustomColumnsForModal(
  items: TakeoffItem[],
  columns: ColumnDefinition[] | null,
): ColumnDefinition[] {
  if (Array.isArray(columns) && columns.length > 0) {
    return customColumnsOf(columns);
  }

  const keys = new Set<string>();
  for (const item of items || []) {
    for (const key of Object.keys(item.customFields ?? {})) keys.add(key);
  }

  return [...keys].map((key) => ({
    key,
    label: prettifyColumnKey(key),
    type: inferTypeFromValues((items || []).map((item) => getCustomFieldValue(item, key))),
    field: null,
    source: 'user' as const,
    includeInDocuments: false,
  }));
}
