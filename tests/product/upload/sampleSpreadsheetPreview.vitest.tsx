import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

/**
 * The Step 1 sample spreadsheet preview: the bundled Apex Medical Clinic CSV is parsed into
 * gutter-numbered rows, each `# SECTION:` marker becomes a band, cells are tinted by the column
 * they sit under, and the preview highlights the P-08 unit-cost cell (G29) in the name box and
 * formula bar so it reads like a spreadsheet application.
 */
vi.mock('@/core/components/context/I18nContext', () => {
  const TRANSLATIONS: Record<string, string> = {
    'product.uploadStep.samplePreview.title': 'Sample spreadsheet preview',
    'product.uploadStep.samplePreview.description': 'A real sectioned takeoff sheet.',
    'product.uploadStep.samplePreview.stats': '{{rows}} rows · {{sections}} sections',
    'product.uploadStep.samplePreview.gridLabel': 'Sample takeoff spreadsheet preview ({{file}})',
    'product.uploadStep.samplePreview.rowColumn': 'Row',
    'product.uploadStep.samplePreview.ready': 'Ready',
  };
  return {
    useTranslation: () => ({
      t: (key: string, params?: Record<string, string | number> | string) => {
        const template = TRANSLATIONS[key] ?? key;
        if (!params || typeof params === 'string') return template;
        return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(params[name] ?? ''));
      },
      language: 'en',
      setLanguage: () => {},
    }),
  };
});

import SampleSpreadsheetPreview from '@/product/components/SampleSpreadsheetPreview';
import {
  buildSpreadsheetPreview,
  columnLetter,
  findPreviewHighlight,
  previewCellKind,
} from '@/product/lib/sampleSpreadsheet';

const SAMPLE_PATH = path.resolve(process.cwd(), 'src/product/samples/apex_plumbing_clinic_takeoff.csv');
// Present in the local monorepo layout; a frontend-only checkout skips the sync assertion.
const BACKEND_FIXTURE_PATH = path.resolve(
  process.cwd(),
  '../takeoff-engine-backend/tests/product/ai/fixtures/apex_plumbing_clinic_takeoff.csv',
);
const SAMPLE_CSV = fs.readFileSync(SAMPLE_PATH, 'utf8');

afterEach(() => {
  cleanup();
});

describe('sample spreadsheet preview model', () => {
  const model = buildSpreadsheetPreview(SAMPLE_CSV);

  it('reads every CSV line as a gutter-numbered row and every section marker as a band', () => {
    expect(model.rows).toHaveLength(51);
    expect(model.sections).toEqual([
      'PROJECT_SETTINGS',
      'LABOR_ROLES',
      'TAKEOFF_ITEMS',
      'MISC_COSTS',
      'BID_BOUNDARIES',
    ]);
    expect(model.columnCount).toBe(10);

    const firstRow = model.rows[0];
    expect(firstRow.rowNumber).toBe(1);
    expect(firstRow.type).toBe('section');
    expect(firstRow.cells[0].text).toBe('# SECTION: PROJECT_SETTINGS');

    const headerRow = model.rows.find(
      (row) => row.type === 'header' && row.sectionName === 'TAKEOFF_ITEMS',
    );
    expect(headerRow?.rowNumber).toBe(21);
    expect(headerRow?.cells.map((cell) => cell.text)).toContain('Unit_Mat_Cost');

    const blankRow = model.rows.find((row) => row.type === 'blank');
    expect(blankRow?.rowNumber).toBe(10);
  });

  it('tints cells by the column they sit under', () => {
    expect(previewCellKind('Unit_Mat_Cost')).toBe('currency');
    expect(previewCellKind('Hourly_Rate')).toBe('currency');
    expect(previewCellKind('UOM')).toBe('unit');
    expect(previewCellKind('Status')).toBe('status');
    expect(previewCellKind('Labor_Role')).toBe('role');
    expect(previewCellKind('Role_Type')).toBe('role');
    expect(previewCellKind('Notes')).toBe('notes');
    expect(previewCellKind('Qty')).toBe('qty');
    expect(previewCellKind('Avg_Depth_FT')).toBe('depth');
    expect(previewCellKind('Hrs_Per_Unit')).toBe('hours');
    expect(previewCellKind('Line_No')).toBe('key');
    expect(previewCellKind('Description')).toBe('text');
    expect(previewCellKind('Description_Spec_Notes')).toBe('text');
    expect(previewCellKind('Unit_Or_Type')).toBe('text');
  });

  it('addresses columns with spreadsheet letters', () => {
    expect(columnLetter(0)).toBe('A');
    expect(columnLetter(6)).toBe('G');
    expect(columnLetter(25)).toBe('Z');
    expect(columnLetter(26)).toBe('AA');
  });

  it('highlights the P-08 medical-gas unit cost (G29)', () => {
    expect(findPreviewHighlight(model)).toEqual({
      address: 'G29',
      rowNumber: 29,
      columnIndex: 6,
      value: '14.5',
    });
    expect(findPreviewHighlight(model, { keyValue: 'P-99' })).toBeNull();
  });
});

describe('SampleSpreadsheetPreview', () => {
  it('renders the sheet as a color-coded spreadsheet grid', () => {
    render(<SampleSpreadsheetPreview />);

    const preview = screen.getByTestId('sample-spreadsheet-preview');
    expect(within(preview).getByRole('heading', { name: 'Sample spreadsheet preview' })).toBeTruthy();
    expect(within(preview).getByText('51 rows · 5 sections')).toBeTruthy();

    const table = within(preview).getByRole('table', {
      name: 'Sample takeoff spreadsheet preview (apex_plumbing_clinic_takeoff.csv)',
    });
    // Header row (column letters) + 51 sheet rows.
    expect(within(table).getAllByRole('row')).toHaveLength(52);

    for (const section of [
      'PROJECT_SETTINGS',
      'LABOR_ROLES',
      'TAKEOFF_ITEMS',
      'MISC_COSTS',
      'BID_BOUNDARIES',
    ]) {
      expect(within(table).getByText(`# SECTION: ${section}`)).toBeTruthy();
    }

    const columnHeaders = within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent?.trim());
    expect(columnHeaders).toContain('A');
    expect(columnHeaders).toContain('J');

    // The selected cell is ringed and repeated in the name box chrome.
    const selected = table.querySelector('[data-selected-cell="G29"]');
    expect(selected?.textContent).toBe('14.5');
    expect(selected?.className).toContain('outline-emerald-600');
    expect(within(preview).getByText('G29')).toBeTruthy();
  });

  it('colors included and excluded bid boundaries differently', () => {
    render(<SampleSpreadsheetPreview />);
    const table = screen.getByRole('table');

    const included = within(table).getAllByText('Included')[0];
    const excluded = within(table).getAllByText('Excluded')[0];
    expect(included.className).toContain('bg-emerald-100');
    expect(excluded.className).toContain('bg-rose-100');
  });

  it('keeps the bundled sample in sync with the backend AI fixture', () => {
    if (!fs.existsSync(BACKEND_FIXTURE_PATH)) return;
    expect(SAMPLE_CSV).toBe(fs.readFileSync(BACKEND_FIXTURE_PATH, 'utf8'));
  });
});
