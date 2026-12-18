import { useMemo } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';
import sampleCsv from '@/product/samples/apex_plumbing_clinic_takeoff.csv?raw';
import {
  buildSpreadsheetPreview,
  columnLetter,
  findPreviewHighlight,
} from '@/product/lib/sampleSpreadsheet';
import type {
  PreviewCell,
  PreviewHighlight,
  PreviewRow,
} from '@/product/lib/sampleSpreadsheet';

/**
 * Step 1's sample spreadsheet preview: the bundled Apex Medical Clinic takeoff CSV rendered the way
 * it sits in a spreadsheet application (see the component at the bottom of this file).
 */

/** Base file name shown in the spreadsheet window chrome. */
const SAMPLE_FILE_NAME = 'apex_plumbing_clinic_takeoff.csv';

/** Row-number gutter width and per-column widths (px); the table is laid out fixed at this size. */
const GUTTER_WIDTH = 34;
const COLUMN_WIDTHS = [112, 96, 216, 70, 58, 92, 100, 118, 80, 170];

interface SectionTheme {
  /** Full-width `# SECTION:` band. */
  band: string;
  /** The section's header row. */
  header: string;
}

/** One band color per `# SECTION:` block, cycled when a sheet has more sections than colors. */
const SECTION_THEMES: SectionTheme[] = [
  {
    band: 'bg-violet-700 text-white',
    header: 'bg-violet-100 text-violet-950 dark:bg-violet-950/70 dark:text-violet-100',
  },
  {
    band: 'bg-sky-700 text-white',
    header: 'bg-sky-100 text-sky-950 dark:bg-sky-950/70 dark:text-sky-100',
  },
  {
    band: 'bg-emerald-700 text-white',
    header: 'bg-emerald-100 text-emerald-950 dark:bg-emerald-950/70 dark:text-emerald-100',
  },
  {
    band: 'bg-amber-800 text-white',
    header: 'bg-amber-100 text-amber-950 dark:bg-amber-950/70 dark:text-amber-100',
  },
  {
    band: 'bg-rose-700 text-white',
    header: 'bg-rose-100 text-rose-950 dark:bg-rose-950/70 dark:text-rose-100',
  },
];

const themeFor = (sectionIndex: number) => SECTION_THEMES[sectionIndex % SECTION_THEMES.length];

/**
 * One spreadsheet cell. The grid uses `border-separate` (see the table) because a collapsed border
 * table lets scrolled rows ghost through sticky headers in Chromium; with separate borders each
 * cell draws only its right and bottom edge so gridlines stay a single hairline.
 */
const GRID_CELL =
  'border-b border-r border-slate-200 px-1.5 py-[3px] align-middle whitespace-nowrap dark:border-slate-700/70';

/** Parses a plain numeric cell ("14.5", "3500.0") or returns null for anything else. */
function numericValue(text: string): number | null {
  const trimmed = text.trim();
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  return Number(trimmed);
}

/** Text/background tint for a data cell, by the kind of column it sits in. */
function cellTintClass(cell: PreviewCell): string {
  switch (cell.kind) {
    case 'key':
      return 'font-semibold text-slate-900 dark:text-white';
    case 'qty':
      return 'text-right font-mono tabular-nums text-slate-800 dark:text-slate-100';
    case 'depth': {
      const value = numericValue(cell.text);
      return value !== null && value > 0
        ? 'text-right font-mono tabular-nums bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-200'
        : 'text-right font-mono tabular-nums text-slate-500 dark:text-slate-400';
    }
    case 'hours': {
      const value = numericValue(cell.text);
      return value !== null && value > 0
        ? 'text-right font-mono tabular-nums bg-violet-50 text-violet-800 dark:bg-violet-950/60 dark:text-violet-200'
        : 'text-right font-mono tabular-nums text-slate-500 dark:text-slate-400';
    }
    case 'currency':
      return numericValue(cell.text) !== null
        ? 'text-right font-mono tabular-nums bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
        : 'truncate text-slate-600 dark:text-slate-300';
    case 'notes':
      return 'truncate italic text-slate-500 dark:text-slate-400';
    case 'unit':
    case 'status':
    case 'role':
      return 'text-slate-700 dark:text-slate-200';
    default:
      return 'truncate text-slate-700 dark:text-slate-200';
  }
}

/** Chip styling for unit, status and role cells; null when the cell is plain text. */
function chipClass(cell: PreviewCell): string | null {
  if (cell.kind === 'unit') {
    return 'inline-block rounded border border-slate-300 bg-slate-100 px-1 text-[10px] font-semibold tracking-wide text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200';
  }
  if (cell.kind === 'status') {
    if (/^included$/i.test(cell.text)) {
      return 'inline-block rounded border border-emerald-300 bg-emerald-100 px-1.5 text-[10px] font-bold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200';
    }
    if (/^excluded$/i.test(cell.text)) {
      return 'inline-block rounded border border-rose-300 bg-rose-100 px-1.5 text-[10px] font-bold text-rose-900 dark:border-rose-700 dark:bg-rose-950/70 dark:text-rose-200';
    }
    return null;
  }
  if (cell.kind === 'role') {
    if (!cell.text.trim()) return null;
    if (/^custom$/i.test(cell.text)) {
      return 'inline-block rounded border border-amber-300 bg-amber-100 px-1.5 text-[10px] font-bold text-amber-900 dark:border-amber-700 dark:bg-amber-950/70 dark:text-amber-200';
    }
    if (/^standard$/i.test(cell.text)) {
      return 'inline-block rounded border border-slate-300 bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200';
    }
    return 'inline-block rounded border border-violet-200 bg-violet-50 px-1.5 text-[10px] font-medium text-violet-800 dark:border-violet-800/70 dark:bg-violet-950/60 dark:text-violet-200';
  }
  return null;
}

/** Inner content of one cell: a chip for tagged columns, the raw text otherwise. */
function cellContent(cell: PreviewCell) {
  const chip = chipClass(cell);
  if (chip) return <span className={chip}>{cell.text}</span>;
  return cell.text;
}

/** One `<tr>` of the preview grid: a section band, a header row, a data row or a blank spacer. */
function previewRowElement(
  row: PreviewRow,
  columnCount: number,
  highlight: PreviewHighlight | null,
) {
  const theme = themeFor(row.sectionIndex);
  const gutter = (
    <th
      scope="row"
      className="sticky left-0 z-10 border-b border-r border-slate-200 bg-slate-100 px-1 text-right text-[9.5px] font-medium text-slate-500 dark:border-slate-700/70 dark:bg-slate-800 dark:text-slate-400"
    >
      {row.rowNumber}
    </th>
  );

  if (row.type === 'section') {
    return (
      <tr key={row.rowNumber} className="h-[22px]">
        {gutter}
        <td
          colSpan={columnCount}
          className={`${GRID_CELL} px-2 text-[10px] font-bold uppercase tracking-[0.08em] ${theme.band}`}
        >
          {row.cells[0]?.text}
        </td>
      </tr>
    );
  }

  if (row.type === 'blank') {
    return (
      <tr key={row.rowNumber}>
        {gutter}
        {Array.from({ length: columnCount }, (_, index) => (
          <td
            key={`blank-${index}`}
            className={`${GRID_CELL} px-0 py-[2px] dark:bg-slate-900`}
          />
        ))}
      </tr>
    );
  }

  const isHeader = row.type === 'header';
  return (
    <tr key={row.rowNumber}>
      {gutter}
      {row.cells.map((cell, columnIndex) => {
        const selected = highlight?.rowNumber === row.rowNumber && highlight.columnIndex === columnIndex;
        const classes = [
          GRID_CELL,
          isHeader ? `border-b-2 font-bold ${theme.header}` : cellTintClass(cell),
          selected ? 'relative outline outline-2 -outline-offset-1 outline-emerald-600' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <td
            key={`${row.rowNumber}-${columnIndex}`}
            {...(selected ? { 'data-selected-cell': highlight.address } : {})}
            className={classes}
          >
            {isHeader ? cell.text : cellContent(cell)}
            {selected ? (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-[3px] -right-[3px] h-[6px] w-[6px] border border-white bg-emerald-600 dark:border-slate-900"
              />
            ) : null}
          </td>
        );
      })}
      {Array.from({ length: Math.max(0, columnCount - row.cells.length) }, (_, index) => (
        <td
          key={`pad-${index}`}
          className={`${GRID_CELL} bg-white dark:bg-slate-900`}
        />
      ))}
    </tr>
  );
}

const HEADER_CELL =
  'sticky border-b border-r border-slate-200 bg-slate-100 py-[2px] text-center text-[9.5px] font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400';

/**
 * Color-coded spreadsheet preview of the bundled Apex Medical Clinic takeoff sample.
 *
 * Rendered inside the AI import panel on Step 1, before any file is picked: the viewer sees the
 * sample sheet the way it would sit in a spreadsheet application — column letters, row numbers, a
 * name box and formula bar, gridlines, colored `# SECTION:` bands, shaded header rows, currency
 * and quantity tints and Included/Excluded scope chips — so it is obvious what the AI reads.
 * The sheet is a static preview (no editing); its rows come from the bundled CSV import.
 */
export default function SampleSpreadsheetPreview() {
  const { t } = useTranslation();
  const model = useMemo(() => buildSpreadsheetPreview(sampleCsv), []);
  const highlight = useMemo(() => findPreviewHighlight(model), [model]);
  const letters = useMemo(
    () => Array.from({ length: model.columnCount }, (_, index) => columnLetter(index)),
    [model.columnCount],
  );
  const columnWidths = COLUMN_WIDTHS.slice(0, model.columnCount);
  const tableWidth = GUTTER_WIDTH + columnWidths.reduce((total, width) => total + width, 0);
  const sheetName = SAMPLE_FILE_NAME.replace(/\.csv$/i, '');

  return (
    <section
      aria-labelledby="sample-spreadsheet-preview-title"
      data-testid="sample-spreadsheet-preview"
      className="min-w-0"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0.5">
        <h2
          id="sample-spreadsheet-preview-title"
          className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-600 dark:text-slate-300"
        >
          {t('product.uploadStep.samplePreview.title', 'Sample spreadsheet preview')}
        </h2>
        <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
          {SAMPLE_FILE_NAME}
        </span>
      </div>
      <p className="mt-1 px-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
        {t(
          'product.uploadStep.samplePreview.description',
          'A real sectioned takeoff sheet, color-coded the way it sits in a spreadsheet: settings, labor roles, line items, misc costs and bid boundaries.',
        )}
      </p>

      <div className="mt-2 overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        {/* Spreadsheet window bar */}
        <div className="flex items-center gap-2 border-b border-slate-700 bg-slate-800 px-2.5 py-1.5 text-white dark:bg-slate-950">
          <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
          <span className="min-w-0 truncate font-mono text-[10.5px]">{SAMPLE_FILE_NAME}</span>
          <span className="ml-auto shrink-0 font-mono text-[10px] text-slate-400">
            {t('product.uploadStep.samplePreview.stats', {
              rows: model.rows.length,
              sections: model.sections.length,
            })}
          </span>
        </div>

        {/* Name box + formula bar (decorative spreadsheet chrome) */}
        <div
          aria-hidden="true"
          className="flex items-stretch border-b border-slate-200 bg-slate-50 text-[10.5px] dark:border-slate-700 dark:bg-slate-800/70"
        >
          <span className="flex w-12 shrink-0 items-center justify-center border-r border-slate-200 bg-white font-mono font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            {highlight?.address ?? ''}
          </span>
          <span className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-[3px]">
            <span className="shrink-0 font-serif text-[11px] italic text-slate-500 dark:text-slate-400">
              fx
            </span>
            <span className="min-w-0 truncate font-mono text-slate-700 dark:text-slate-200">
              {highlight?.value ?? ''}
            </span>
          </span>
        </div>

        {/* The grid: column letters, row numbers, sticky header row and sticky row gutter */}
        <div
          data-testid="sample-spreadsheet-scroller"
          className="max-h-[300px] overflow-auto overscroll-contain"
        >
          <table
            aria-label={t('product.uploadStep.samplePreview.gridLabel', { file: SAMPLE_FILE_NAME })}
            className="table-fixed border-separate border-spacing-0 border-l border-t border-slate-200 text-left text-[10.5px] leading-tight dark:border-slate-700/70"
            style={{ width: tableWidth }}
          >
            <colgroup>
              <col style={{ width: GUTTER_WIDTH }} />
              {columnWidths.map((width, index) => (
                <col key={`width-${index}`} style={{ width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={`${HEADER_CELL} left-0 top-0 z-30`}>
                  <span aria-hidden="true">#</span>
                  <span className="sr-only">
                    {t('product.uploadStep.samplePreview.rowColumn', 'Row')}
                  </span>
                </th>
                {letters.map((letter) => (
                  <th key={letter} scope="col" className={`${HEADER_CELL} top-0 z-20`}>
                    {letter}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {model.rows.map((row) => previewRowElement(row, model.columnCount, highlight))}
            </tbody>
          </table>
        </div>

        {/* Sheet tab + status bar */}
        <div className="flex items-center gap-2 border-t border-slate-200 bg-slate-100 px-2 py-1 text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
          <span className="truncate rounded-t border-x border-t border-slate-300 bg-white px-2 py-[2px] font-semibold text-emerald-800 dark:border-slate-600 dark:bg-slate-900 dark:text-emerald-300">
            {sheetName}
          </span>
          <span aria-hidden="true" className="text-slate-400">
            +
          </span>
          <span className="ml-auto shrink-0">
            {t('product.uploadStep.samplePreview.ready', 'Ready')}
          </span>
          <span className="shrink-0 font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
            100%
          </span>
        </div>
      </div>
    </section>
  );
}
