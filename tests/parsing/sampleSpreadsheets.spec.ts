import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { parseTakeoffDeterministically } from '../../../takeoff-engine-backend/src/product/services/csvParser.service.ts';
import type { DeterministicParseResult } from '../../../takeoff-engine-backend/src/product/services/csvParser.service.ts';
import { convertWorkbookToStackedCsv } from '../../../takeoff-engine-backend/src/product/services/sheetReader.service.ts';
import type { ParsedTakeoffItem } from '../../../takeoff-engine-backend/src/product/types/ingestion.types.ts';

/**
 * Parses the spreadsheet files shipped in `public/product/samples` with the real backend
 * deterministic (non-AI) parser — the exact function reached by `POST /api/takeoffs/parse` — and
 * asserts that every CSV sample imports its line items and computes the right numbers.
 *
 * The deterministic parser accepts CSV files only: the shipped Excel workbook sample must be
 * refused with `UNSUPPORTED_FILE_TYPE`, and the CSV the AI import converts it to (the same
 * workbook → stacked CSV conversion) must parse with the right numbers.
 *
 * Run with: `npm run test:parsing`
 */

const SAMPLES_DIR = path.resolve(import.meta.dirname, '../../public/product/samples');
const EXCEL_EXTENSIONS = /\.(xlsx?|xlsm|xlsb)$/i;

/** A representative line item a correct parse must contain. */
interface ExpectedItem {
  /** Trade/group as it should appear on the parsed item. */
  system: string;
  /** Substring matched against the parsed description; omit to accept any description. */
  descriptionIncludes?: string;
  quantity?: number;
  unit?: string;
  /** The row amount the calculation plan must produce for this row. */
  lineAmount?: number;
}

interface SampleSheet {
  file: string;
  /** Worksheet to parse; only used for Excel samples. */
  sheet?: string;
  /** Total line items expected once every table in the sheet is imported. */
  expectedItemCount: number;
  /** Calculation mode the parser must choose for this sheet. */
  expectedAmountMode: 'column' | 'quantity_x_rate' | 'sum' | 'none';
  /** Sum of every line item amount. */
  expectedTotal: number;
  /** Grand total printed on the sheet, when it prints one (`TOTAL QUOTE`, ...). */
  expectedListedTotal?: number;
  /** True when the printed total must reconcile against the imported rows. */
  expectsVerifiedChecksum?: boolean;
  /** Representative items covering each logical table in the sheet. */
  expectedItems: ExpectedItem[];
}

// Appended to the vendor samples as a second, stacked table (with its own header block): the parser
// imports those rows as ordinary line items (zero-priced) alongside the vendor rows above them.
const EQUIPMENT_ITEMS: ExpectedItem[] = [
  { system: 'Equipment & Mobilization', descriptionIncludes: 'Mini-Excavator Rental', quantity: 1, unit: 'WK' },
  { system: 'Equipment & Mobilization', descriptionIncludes: 'Skid Steer Loader Rental', quantity: 1, unit: 'WK' },
  { system: 'Equipment & Mobilization', descriptionIncludes: 'Generator & Light Tower Rental', quantity: 1, unit: 'WK' },
];

const CSV_SAMPLES: SampleSheet[] = [
  {
    file: 'sample_takeoff.csv',
    expectedItemCount: 16, // 13 vendor rows + 3 equipment rows
    expectedAmountMode: 'quantity_x_rate',
    expectedTotal: 55147.5,
    expectedItems: [
      { system: 'Sanitary', descriptionIncludes: 'Pipe', quantity: 275, unit: 'LF', lineAmount: 5087.5 },
      { system: 'Sanitary', descriptionIncludes: 'Manhole', quantity: 3, unit: 'EA', lineAmount: 5550 },
      { system: 'Storm', descriptionIncludes: 'Catch Basin', quantity: 5, unit: 'EA', lineAmount: 4250 },
      { system: 'Domestic Water', descriptionIncludes: 'Fire Hydrant Assembly', quantity: 2, unit: 'EA', lineAmount: 4800 },
      ...EQUIPMENT_ITEMS,
    ],
  },
  {
    file: 'sample_bluebeam_takeoff.csv',
    expectedItemCount: 14, // 11 vendor rows + 3 equipment rows
    expectedAmountMode: 'quantity_x_rate',
    expectedTotal: 59417.5,
    expectedItems: [
      { system: 'Sanitary Sewer', descriptionIncludes: '6-Inch PVC Gravity Pipe', quantity: 275, unit: 'LF', lineAmount: 5087.5 },
      { system: 'Storm Drainage', descriptionIncludes: 'Precast Catch Basin', quantity: 5, unit: 'EA', lineAmount: 4250 },
      { system: 'Water Distribution', descriptionIncludes: 'Ductile Iron Restrained Pipe', quantity: 410, unit: 'LF', lineAmount: 19680 },
      ...EQUIPMENT_ITEMS,
    ],
  },
  {
    file: 'sample_planswift_takeoff.csv',
    expectedItemCount: 12, // 9 vendor rows + 3 equipment rows
    expectedAmountMode: 'quantity_x_rate',
    expectedTotal: 85025,
    expectedItems: [
      { system: 'Sanitary Utilities', descriptionIncludes: 'PVC SDR-26 Gravity Mainline', quantity: 1250, unit: 'LF', lineAmount: 33125 },
      { system: 'Storm Utilities', descriptionIncludes: 'Curb Inlet Structure', quantity: 4, unit: 'EA', lineAmount: 4400 },
      { system: 'Water Utilities', descriptionIncludes: 'C900 DR18', quantity: 540, unit: 'LF', lineAmount: 20520 },
      ...EQUIPMENT_ITEMS,
    ],
  },
  {
    file: 'sample_trimble_agtek_takeoff.csv',
    expectedItemCount: 8, // 5 vendor rows + 3 equipment rows
    expectedAmountMode: 'quantity_x_rate',
    expectedTotal: 103035,
    expectedItems: [
      { system: 'Site Earthwork & Trenching', descriptionIncludes: 'Rock Trenching', quantity: 350, unit: 'LF', lineAmount: 15750 },
      { system: 'Paving & Restoration', descriptionIncludes: 'Concrete Curb and Gutter', quantity: 640, unit: 'LF', lineAmount: 17920 },
      ...EQUIPMENT_ITEMS,
    ],
  },
  {
    // Client quote sheet: cover block, `Includes:`/`Excludes:` text beside the priced columns and
    // stacked fixture/terms tables. Its trade comes from the sheet title, `Cost` holds the line
    // amount for the whole row, so the printed TOTAL QUOTE ($22,914.00) reconciles with the rows;
    // the `$75/hr` rate row is carried as a line item but left out of the printed total.
    file: 'client-sample-1.csv',
    expectedItemCount: 11,
    expectedAmountMode: 'column',
    expectedTotal: 22989,
    expectedListedTotal: 22914,
    expectsVerifiedChecksum: true,
    expectedItems: [
      { system: '22 - Plumbing', descriptionIncludes: 'Refrigerator ice maker water line', quantity: 1, lineAmount: 400 },
      { system: '22 - Plumbing', descriptionIncludes: 'Bathroom fixture installation', quantity: 1, lineAmount: 10987.5 },
      { system: '22 - Plumbing', descriptionIncludes: 'Fixture shutoff valves', quantity: 33, lineAmount: 1980 },
      { system: '22 - Plumbing', descriptionIncludes: 'Bath vent', quantity: 1, lineAmount: 75 },
    ],
  },
];

// The workbook ships the takeoff layout without price columns, so the rows import with zero
// amounts and the plan reports `none`. It is an Excel upload: the deterministic parser refuses it
// (CSV files only) and the CSV the AI import converts it to is what gets parsed.
const EXCEL_SAMPLE: SampleSheet = {
  file: 'sample_takeoff.xlsx',
  sheet: 'Takeoff',
  expectedItemCount: 13,
  expectedAmountMode: 'none',
  expectedTotal: 0,
  expectedItems: [
    { system: 'Sanitary', descriptionIncludes: 'Pipe', quantity: 275, unit: 'LF', lineAmount: 0 },
    { system: 'Storm', descriptionIncludes: 'Pipe', quantity: 320, unit: 'LF', lineAmount: 0 },
    { system: 'Domestic Water', descriptionIncludes: 'Pipe', quantity: 410, unit: 'LF', lineAmount: 0 },
  ],
};

async function parseSample(fileName: string): Promise<DeterministicParseResult> {
  const fullPath = path.join(SAMPLES_DIR, fileName);
  return parseTakeoffDeterministically({
    fileContent: fs.readFileSync(fullPath, 'utf8'),
    fileName,
    sheetName: null,
  });
}

const normalize = (value: unknown): string => String(value ?? '').trim().toLowerCase();

/** Reads the row cell whose column carries the given role (quantity, unit, ...). */
function roleValue(
  parsed: DeterministicParseResult,
  item: ParsedTakeoffItem,
  role: 'quantity' | 'unit' | 'rate' | 'amount',
): unknown {
  const column = parsed.columns.find((candidate) => candidate.role === role);
  return column ? item.customFields?.[column.key] : undefined;
}

function matches(parsed: DeterministicParseResult, item: ParsedTakeoffItem, expected: ExpectedItem): boolean {
  if (normalize(item.system) !== normalize(expected.system)) return false;
  if (expected.descriptionIncludes && !normalize(item.description).includes(normalize(expected.descriptionIncludes))) {
    return false;
  }
  if (expected.quantity !== undefined && Math.abs(Number(roleValue(parsed, item, 'quantity')) - expected.quantity) > 1e-6) {
    return false;
  }
  if (expected.unit !== undefined && normalize(roleValue(parsed, item, 'unit')) !== normalize(expected.unit)) return false;
  if (expected.lineAmount !== undefined && Math.abs(Number(item.lineAmount) - expected.lineAmount) > 1e-6) return false;
  return true;
}

const describeItem = (expected: ExpectedItem): string =>
  [
    expected.system,
    expected.descriptionIncludes && `"${expected.descriptionIncludes}"`,
    expected.quantity,
    expected.unit,
    expected.lineAmount !== undefined && `$${expected.lineAmount}`,
  ]
    .filter((part) => part !== undefined && part !== '')
    .join(' / ');

/** Asserts a single parsed sample imported every row and computed the expected amounts. */
function assertSheetParsed(parsed: DeterministicParseResult, sample: SampleSheet): void {
  const items = parsed.items ?? [];
  const label = `${sample.file}${sample.sheet ? ` [${sample.sheet}]` : ''}`;
  const summary = [
    `${label} parsed ${items.length} item(s).`,
    `amount mode: ${parsed.calculation?.amountMode ?? 'n/a'}; computed total: ${parsed.calculation?.computedTotal ?? 'n/a'}.`,
    `warnings/errors: ${JSON.stringify(parsed.errors ?? [])}`,
    `systems imported: ${JSON.stringify([...new Set(items.map((item) => item.system))])}`,
  ].join('\n  ');

  expect(parsed.aiApplied, `${summary}\nThe deterministic parser must answer with aiApplied: false.`).toBe(false);
  expect(parsed.calculation?.amountMode, `${summary}\nWrong calculation plan for this sheet.`).toBe(
    sample.expectedAmountMode,
  );
  // The plan the client stores on the project's rates (same shape the AI parser returns) must be
  // published too — without it the estimate falls back to a stale plan or the stored row amounts.
  expect(
    parsed.ratesOverrides?.calculation?.amountMode,
    `${summary}\nThe parser must publish its calculation plan in ratesOverrides so the client stores it.`,
  ).toBe(sample.expectedAmountMode);

  const missing = sample.expectedItems.filter((expected) => !items.some((item) => matches(parsed, item, expected)));
  expect(
    missing.map(describeItem),
    `${summary}\nMissing expected line items (or wrong quantities/amounts).`,
  ).toEqual([]);

  expect(
    items.length,
    `${summary}\nExpected ${sample.expectedItemCount} line items across every table in the sheet.`,
  ).toBe(sample.expectedItemCount);

  expect(Number(parsed.calculation?.computedTotal), `${summary}\nWrong computed total.`).toBeCloseTo(
    sample.expectedTotal,
    2,
  );

  // The plan's total must equal the sum of the row amounts the engine will price with.
  const rowSum = Math.round(items.reduce((sum, item) => sum + Number(item.lineAmount || 0), 0) * 100) / 100;
  expect(rowSum, `${summary}\nThe row amounts must add up to the computed total.`).toBeCloseTo(sample.expectedTotal, 2);

  if (sample.expectedListedTotal !== undefined) {
    expect(Number(parsed.calculation?.listedTotal), `${summary}\nWrong printed total.`).toBeCloseTo(
      sample.expectedListedTotal,
      2,
    );
  }

  if (sample.expectsVerifiedChecksum) {
    expect(Boolean(parsed.checksum?.matches), `${summary}\nRows must reconcile with the printed total.`).toBe(true);
  }
}

test.describe('CSV takeoff samples (deterministic parser, no AI)', () => {
  for (const sample of CSV_SAMPLES) {
    test(`${sample.file} imports its line items with the right numbers`, async () => {
      assertSheetParsed(await parseSample(sample.file), sample);
    });
  }
});

test.describe('Excel takeoff sample (CSV-only deterministic parser)', () => {
  test('the deterministic parser refuses the Excel workbook — CSV files only', async () => {
    const fullPath = path.join(SAMPLES_DIR, EXCEL_SAMPLE.file);
    await expect(
      parseTakeoffDeterministically({ fileBuffer: fs.readFileSync(fullPath), fileName: EXCEL_SAMPLE.file }),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE' });
  });

  test('the CSV converted from the workbook parses with the right numbers', async () => {
    const fullPath = path.join(SAMPLES_DIR, EXCEL_SAMPLE.file);
    const { csv, sheetNames } = convertWorkbookToStackedCsv(fs.readFileSync(fullPath));
    expect(sheetNames.length, 'Expected the workbook to expose at least one worksheet.').toBeGreaterThan(0);

    const parsed = await parseTakeoffDeterministically({ fileContent: csv, fileName: 'sample_takeoff.csv' });
    assertSheetParsed(parsed, EXCEL_SAMPLE);
  });
});

test.describe('Sample coverage', () => {
  test('every sample spreadsheet has a parsing expectation', () => {
    const sampleFiles = fs
      .readdirSync(SAMPLES_DIR)
      .filter((file) => EXCEL_EXTENSIONS.test(file) || file.toLowerCase().endsWith('.csv'));
    const covered = new Set([...CSV_SAMPLES.map((sample) => sample.file), EXCEL_SAMPLE.file]);
    const uncovered = sampleFiles.filter((file) => !covered.has(file));
    expect(
      uncovered,
      `Add the new sample file(s) to CSV_SAMPLES/EXCEL_SAMPLE so they are covered: ${uncovered.join(', ')}`,
    ).toEqual([]);
  });
});
