/**
 * Preview model for the sample takeoff spreadsheet shown on Step 1.
 *
 * The preview renders the bundled Apex Medical Clinic sample CSV the way the file sits in a
 * spreadsheet application: one row per CSV line (gutter row numbers match the file's lines), each
 * `# SECTION: NAME` marker as a full-width band and each section's header row styled like a
 * spreadsheet header. The module is pure so its parsing rules can be unit-tested without React.
 */
import Papa from 'papaparse';

/** How a cell is tinted in the preview (derived from the column header it sits under). */
export type PreviewCellKind =
  | 'key'
  | 'text'
  | 'qty'
  | 'depth'
  | 'hours'
  | 'currency'
  | 'unit'
  | 'status'
  | 'role'
  | 'notes';

export interface PreviewCell {
  /** Cell text exactly as it sits in the file (empty string for a padding cell). */
  text: string;
  kind: PreviewCellKind;
}

export interface PreviewRow {
  /** 1-based row number shown in the gutter; equals the line in the CSV file. */
  rowNumber: number;
  type: 'section' | 'header' | 'data' | 'blank';
  /** 0-based index of the `# SECTION:` block the row belongs to. */
  sectionIndex: number;
  /** Section name from the marker row (`PROJECT_SETTINGS`, `TAKEOFF_ITEMS`, ...). */
  sectionName: string;
  /** The row's cells in column order (unpadded; the renderer pads to `columnCount`). */
  cells: PreviewCell[];
}

export interface SpreadsheetPreviewModel {
  /** Section names in file order. */
  sections: string[];
  rows: PreviewRow[];
  /** Most columns any row in the file has; drives the A, B, C … column letters. */
  columnCount: number;
}

/** The highlighted cell the preview shows in its name box and formula bar. */
export interface PreviewHighlight {
  /** Spreadsheet address, e.g. `G29`. */
  address: string;
  rowNumber: number;
  columnIndex: number;
  value: string;
}

/** A `# SECTION: NAME` marker line (the sectioned-CSV convention used by the AI sample). */
const SECTION_MARKER = /^#\s*SECTION:\s*(.+?)\s*$/i;

/** Sections whose header decides the cell tint. Unknown columns render as plain text. */
const COLUMN_KINDS: Array<readonly [RegExp, PreviewCellKind]> = [
  [/^status$/i, 'status'],
  [/^(uom|unit)$/i, 'unit'],
  [/^(role_type|labor_role|role_name)$/i, 'role'],
  [/^description/i, 'text'],
  [/notes?$/i, 'notes'],
  [/^qty$|^quantity$/i, 'qty'],
  [/^avg_depth_ft$/i, 'depth'],
  [/^hrs_per_unit$/i, 'hours'],
  [/(cost|rate|value|price|usd)/i, 'currency'],
  [/^(line_no|item_id|misc_id|setting_key)$/i, 'key'],
];

/** The tint a cell under the given header receives. */
export function previewCellKind(header: string): PreviewCellKind {
  const label = header.trim();
  if (!label) return 'text';
  for (const [pattern, kind] of COLUMN_KINDS) {
    if (pattern.test(label)) return kind;
  }
  return 'text';
}

/** Spreadsheet column letter for a 0-based index (`0 → A`, `25 → Z`, `26 → AA`). */
export function columnLetter(columnIndex: number): string {
  let index = columnIndex;
  let letters = '';
  while (index >= 0) {
    letters = String.fromCharCode(65 + (index % 26)) + letters;
    index = Math.floor(index / 26) - 1;
  }
  return letters;
}

/** Parses the sample CSV text into gutter-numbered rows the preview can render. */
export function buildSpreadsheetPreview(csv: string): SpreadsheetPreviewModel {
  const parsed = Papa.parse<string[]>(csv, { skipEmptyLines: false });
  const rawRows = (parsed.data ?? []).map((row) =>
    (Array.isArray(row) ? row : []).map((cell) => String(cell ?? '')),
  );
  // A trailing newline yields one all-empty row; drop trailing blanks so the last row is data.
  while (rawRows.length > 0 && rawRows[rawRows.length - 1].every((cell) => cell.trim() === '')) {
    rawRows.pop();
  }

  const sections: string[] = [];
  const rows: PreviewRow[] = [];
  let sectionIndex = -1;
  let sectionName = '';
  let expectHeader = false;
  let headers: string[] = [];
  let columnCount = 0;

  rawRows.forEach((cells, index) => {
    columnCount = Math.max(columnCount, cells.length);
    const rowNumber = index + 1;
    const blank = cells.every((cell) => cell.trim() === '');
    if (blank) {
      rows.push({ rowNumber, type: 'blank', sectionIndex: Math.max(sectionIndex, 0), sectionName, cells: [] });
      return;
    }

    const first = (cells[0] ?? '').trim();
    const marker = SECTION_MARKER.exec(first);
    if (marker && cells.slice(1).every((cell) => cell.trim() === '')) {
      sectionIndex += 1;
      sectionName = marker[1].trim().toUpperCase();
      sections.push(sectionName);
      expectHeader = true;
      headers = [];
      rows.push({
        rowNumber,
        type: 'section',
        sectionIndex,
        sectionName,
        cells: [{ text: first, kind: 'text' }],
      });
      return;
    }

    if (expectHeader) {
      expectHeader = false;
      headers = cells.map((cell) => cell.trim());
      rows.push({
        rowNumber,
        type: 'header',
        sectionIndex,
        sectionName,
        cells: headers.map((text) => ({ text, kind: 'text' })),
      });
      return;
    }

    rows.push({
      rowNumber,
      type: 'data',
      sectionIndex,
      sectionName,
      cells: cells.map((text, column) => ({
        text: text.trim(),
        kind: previewCellKind(headers[column] ?? ''),
      })),
    });
  });

  return { sections, rows, columnCount };
}

/**
 * Locates the cell the preview highlights in its name box / formula bar: the medical-gas copper
 * line (P-08) in the TAKEOFF_ITEMS section, on its material unit-cost column. Returns null when
 * the sheet has no such row, in which case the preview simply shows an empty name box.
 */
export function findPreviewHighlight(
  model: SpreadsheetPreviewModel,
  target: { sectionName?: string; keyValue?: string; columnHeader?: string } = {},
): PreviewHighlight | null {
  const sectionName = (target.sectionName ?? 'TAKEOFF_ITEMS').toUpperCase();
  const keyValue = (target.keyValue ?? 'P-08').toLowerCase();
  const columnHeader = (target.columnHeader ?? 'Unit_Mat_Cost').toLowerCase();

  const headerIndex = model.rows.findIndex(
    (row) =>
      row.type === 'header' &&
      row.sectionName === sectionName &&
      row.cells.some((cell) => cell.text.toLowerCase() === columnHeader),
  );
  if (headerIndex < 0) return null;

  const headerRow = model.rows[headerIndex];
  const columnIndex = headerRow.cells.findIndex((cell) => cell.text.toLowerCase() === columnHeader);
  for (let index = headerIndex + 1; index < model.rows.length; index += 1) {
    const row = model.rows[index];
    if (row.sectionIndex !== headerRow.sectionIndex) break;
    if (row.type !== 'data') continue;
    if ((row.cells[0]?.text ?? '').toLowerCase() !== keyValue) continue;
    return {
      address: `${columnLetter(columnIndex)}${row.rowNumber}`,
      rowNumber: row.rowNumber,
      columnIndex,
      value: (row.cells[columnIndex]?.text ?? '').trim(),
    };
  }
  return null;
}
