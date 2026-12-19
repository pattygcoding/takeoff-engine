/**
 * CSV / Takeoff Client Adapter
 * Thin adapter calling the server-side spreadsheet parser endpoints (AI and deterministic) plus the
 * sample-file helpers.
 */
import Papa from 'papaparse';
import { getTranslation } from '@/core/lib/shared/i18n';
import { takeoffsApi } from '@/product/lib/takeoffs';
import {
  defaultColumnsForItems,
  getColumnCellValue,
  mergeColumns,
} from '@/product/lib/takeoffColumns';
import type {
  AiClarificationAnswer,
  ColumnDefinition,
  DeterministicParseResult,
  TakeoffFileLike,
  TakeoffItem,
} from '@/types/models';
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
export { MAX_FILE_SIZE_LABEL } from '@/product/constants/csv.constants';

let idCounter = 0;
export function nextId() {
  idCounter += 1;
  return `item-${Date.now()}-${idCounter}`;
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

/**
 * AI spreadsheet parser entrypoint.
 *
 * Sends the file bytes to the server. Excel workbooks are converted to one CSV there — every
 * worksheet stacked behind a `## Sheet: <name>` marker row — before the model reads the sheet, then
 * the model returns the complete parse result (dynamic columns, line rows, calculation plan, quote
 * facts, settings).
 *
 * From Step 2 there is usually no `File` any more, so the caller can pass the `matrix` it already
 * holds (`mappingData.rawMatrix`) instead — the server validates it exactly the same way.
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
    /** Answers to a previous AI clarification-question round. */
    clarifications?: AiClarificationAnswer[] | null;
    /** The user's selected UI language; the AI writes its questions and notes in it. */
    language?: string | null;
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
 * Deterministic (non-AI) spreadsheet parser entrypoint.
 *
 * Sends CSV text to `POST /api/takeoffs/parse`, which reads the sheet with the rule-based pipeline
 * and returns the same dynamic contract as the AI parser (columns, items, calculation).
 *
 * CSV files only: an Excel workbook is refused here and by the server (`UNSUPPORTED_FILE_TYPE`) —
 * Excel uploads belong to the AI import, which converts the workbook to a stacked CSV first.
 * Sheet/table switches pass an explicit selection so the server parses exactly that target.
 */
export async function requestStandardParse(
  file: TakeoffFileLike | string | null,
  sheetName: string | null = null,
  tableId: string | null = null,
): Promise<DeterministicParseResult> {
  if (typeof file !== 'string' && file?.size && file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(getTranslation('product.uploadStep.fileTooLarge'));
  }

  if (typeof file !== 'string' && isExcelFile(file)) {
    throw new Error(getTranslation('product.uploadStep.standardCsvOnly'));
  }

  const fileContent = await readCsvContent(file);

  return takeoffsApi.parseSpreadsheet({
    fileContent,
    fileName: (typeof file === 'string' ? null : file?.name) || 'takeoff.csv',
    sheetName,
    tableId,
  });
}

/** Current AI parsing allowance for the signed-in user (per seat, UTC calendar month). */
export async function getAiAssistUsage() {
  return takeoffsApi.getAiAssistUsage();
}

/** Sample takeoff rows for the downloadable CSV/Excel template (headers in {@link CSV_COLUMNS}). */
export function getSampleCsvRows(_customT: TranslateFn | null = null) {
  return [
    { Trade: 'Sanitary', Item: '1', Description: '6" PVC SDR-35 pipe', Quantity: 275, Unit: 'LF', 'Unit Price': 18.5, Amount: 5087.5 },
    { Trade: 'Sanitary', Item: '2', Description: '6" PVC elbows', Quantity: 6, Unit: 'EA', 'Unit Price': 45, Amount: 270 },
    { Trade: 'Storm', Item: '3', Description: '12" HDPE storm pipe', Quantity: 320, Unit: 'LF', 'Unit Price': 28, Amount: 8960 },
    { Trade: 'Domestic Water', Item: '4', Description: '6" C900 water main', Quantity: 410, Unit: 'LF', 'Unit Price': 32, Amount: 13120 },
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

/** A blank row for manually built takeoffs (the grid's columns are added by the user). */
export function createBlankItem(): TakeoffItem {
  return {
    id: nextId(),
    description: '',
    lineAmount: 0,
    customFields: {},
  };
}

/**
 * Builds review-modal data directly from the takeoff items in state.
 *
 * The schema comes from the explicit `columns` when the caller has one, otherwise from the items'
 * dynamic values (legacy fields included), so re-opening the modal never drops imported data.
 */
export function buildMappingModalDataFromItems(
  items: TakeoffItem[] = [],
  customT: TranslateFn | null = null,
  columns: ColumnDefinition[] | null = null,
) {
  void customT;
  const schema =
    Array.isArray(columns) && columns.length > 0 ? mergeColumns(columns) : defaultColumnsForItems(items);
  const headers = schema.map((column) => column.label);

  const rawRows = (items || []).map((item) => {
    const row: Record<string, string> = {};
    schema.forEach((column, index) => {
      const value = getColumnCellValue(item, column);
      row[headers[index]] = value === null || value === undefined ? '' : String(value);
    });
    return row;
  });

  const sampleMatrix = [headers, ...rawRows.map((r) => headers.map((h) => r[h]))];

  return {
    requiresMappingModal: true,
    headers,
    rawRows,
    columns: schema,
    sampleMatrix,
    headerRowIndex: 0,
    sheetNames: [],
    activeSheetName: '',
    subTables: [],
    activeTableId: null,
  };
}