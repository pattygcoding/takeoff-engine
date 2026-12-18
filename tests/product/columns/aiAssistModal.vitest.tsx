import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * The review modal is where the AI parser's result is inspected and confirmed. Opening the modal can
 * itself be the parse request (upload flow and Step 2 remap), and the user still confirms the import.
 */
const TRANSLATIONS: Record<string, string> = {
  'product.columnMappingModal.title': 'Match Spreadsheet Columns',
  'product.columnMappingModal.confirmImportTakeoff': 'Confirm & Import Takeoff',
  'product.columnMappingModal.livePreviewHeader': 'Live Data Preview (first 5 rows)',
  'product.columnMappingModal.clarificationTitle': 'A few questions before the estimate is finalized',
  'product.columnMappingModal.clarificationHint': 'Pick the intended answer for each question, then continue.',
  'product.columnMappingModal.clarificationCustomLabel': 'Additional details',
  'product.columnMappingModal.clarificationCustomLabelOptional': 'Additional details (optional)',
  'product.columnMappingModal.clarificationProgress': '{{answered}} of {{total}} answered',
  'product.columnMappingModal.clarificationQuestionLabel': 'Question {{n}} of {{total}}',
  'product.columnMappingModal.clarificationReady': 'Ready to continue',
  'product.columnMappingModal.clarificationAnswered': 'Answered',
  'product.columnMappingModal.clarificationCustomPlaceholder': 'e.g. rates, percentages, column names or calculation notes',
  'product.columnMappingModal.clarificationSubmit': 'Continue with answers',
  'product.columnMappingModal.tableHeaderSystem': 'System',
  'product.columnMappingModal.tableHeaderDescription': 'Description',
  'product.columnMappingModal.tableHeaderSizeSpec': 'Size/Spec',
  'product.columnMappingModal.tableHeaderQuantity': 'Qty',
  'product.columnMappingModal.tableHeaderUnit': 'Unit',
  'product.columnMappingModal.tableHeaderDepth': 'Depth',
  'product.columnMappingModal.tableHeaderMaterialCost': 'Mat $/Unit',
  'product.columnMappingModal.sheetTab': 'Sheet',
  'product.columnMappingModal.subTableSelect': 'Table Area:',
  'core.common.cancel': 'Cancel',
  'core.common.close': 'Close',
  'product.aiAssist.runningTitle': 'Asking the AI to parse this takeoff',
  'product.aiAssist.runningBody': 'Analyzing the sheet…',
  'product.aiAssist.runningChip': 'AI is configuring…',
  'product.aiAssist.stepRead': 'Read the sheet',
  'product.aiAssist.stepAnalyze': 'Ask the AI for columns, rows and the calculation',
  'product.aiAssist.stepVerify': 'Verify the totals',
  'product.aiAssist.appliedTitle': 'AI configuration ready',
  'product.aiAssist.appliedBody': '{{count}} line items ready',
  'product.aiAssist.reviewHint': 'Check the parsed items and applied settings above, then confirm the import.',
  'product.aiAssist.failedTitle': 'The AI could not parse this sheet',
  'product.aiAssist.failedFallback': 'The AI could not parse this sheet.',
  'product.aiAssist.button': 'Fix with AI',
  'product.aiAssist.buttonHint': 'Let the AI parse this sheet.',
  'product.aiAssist.disabledOnDeployment': 'AI parsing is not enabled on this deployment.',
  'product.aiAssist.upgradeHint': 'AI parsing is available on the Starter, Pro and Enterprise plans.',
  'product.aiAssist.quotaHint': 'You have used all {{max}} AI parses for this month.',
  'product.standardParser.runningChip': 'Parsing…',
  'product.standardParser.runningTitle': 'Parsing the sheet',
  'product.standardParser.runningBody': 'Reading the sheet with the built-in parser…',
  'product.standardParser.stepRead': 'Read the sheet',
  'product.standardParser.stepDetect': 'Detect columns and line items',
  'product.standardParser.stepTotals': 'Add up the totals',
  'product.standardParser.appliedTitle': 'Standard parse ready',
  'product.standardParser.failedTitle': 'The sheet could not be parsed',
  'product.standardParser.failedFallback': 'The sheet could not be parsed.',
  'product.standardParser.retry': 'Try again',
};

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number>) => {
      const template = TRANSLATIONS[key] ?? key;
      if (!params) return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(params[name] ?? ''));
    },
  }),
}));

import ColumnMappingModal from '@/product/components/ColumnMappingModal';
import type { AiAssistResult, AiAssistUsage, DeterministicParseResult } from '@/types/models';

const STARTER_USAGE: AiAssistUsage = {
  used: 1,
  max: 30,
  remaining: 29,
  periodStart: '2026-11-01',
  resetsAt: '2026-12-01',
  unlimited: false,
};

const FREE_USAGE: AiAssistUsage = { ...STARTER_USAGE, used: 0, max: 0, remaining: 0 };

const PREVIEW_COLUMNS = [
  { key: 'col_description', label: 'Description', type: 'text' as const, field: null, source: 'imported' as const },
  { key: 'col_amount', label: 'Amount', type: 'currency' as const, field: null, source: 'imported' as const },
];

const PREVIEW_CALCULATION = {
  amountMode: 'column' as const,
  amountColumn: 'col_amount',
  descriptionColumn: 'col_description',
  listedTotal: 1450,
  computedTotal: 1450,
  matches: true,
  lineCount: 1,
};

const RESCUED_ITEMS = [
  {
    id: 'rescued-1',
    system: '22 - Plumbing',
    description: 'Sanitary sewer tap',
    lineAmount: 1450,
    customFields: { col_description: 'Sanitary sewer tap', col_amount: 1450 },
  },
];

function aiResult(overrides: Partial<AiAssistResult> = {}): AiAssistResult {
  return {
    aiApplied: true,
    headerRowIndex: 1,
    headers: ['Trade', 'Description', 'Qty', 'UOM'],
    rawRows: [{ Trade: 'Water', Description: 'PVC', Qty: '275', UOM: 'LF' }],
    columns: PREVIEW_COLUMNS,
    calculation: PREVIEW_CALCULATION,
    confidence: 0.94,
    notes: 'Headers are on the second row.',
    itemCount: 12,
    items: RESCUED_ITEMS,
    model: 'anthropic/claude-haiku-5.5',
    usage: { ...STARTER_USAGE, used: 2, remaining: 28 },
    ...overrides,
  } as AiAssistResult;
}

function deterministicResult(overrides: Partial<DeterministicParseResult> = {}): DeterministicParseResult {
  return {
    aiApplied: false,
    parser: 'deterministic',
    headerRowIndex: 1,
    headers: ['Trade', 'Description', 'Qty', 'UOM'],
    rawRows: [{ Trade: 'Water', Description: 'PVC', Qty: '275', UOM: 'LF' }],
    columns: PREVIEW_COLUMNS,
    calculation: PREVIEW_CALCULATION,
    confidence: 0.94,
    notes: 'Deterministic parse: header row 2, 2 columns, 1 line items.',
    itemCount: 12,
    items: RESCUED_ITEMS,
    model: 'deterministic',
    ...overrides,
  } as DeterministicParseResult;
}

function renderModal(overrides: Record<string, unknown> = {}) {
  const onAiAssist = vi.fn(async () => aiResult());
  const utils = render(
    <ColumnMappingModal
      aiAvailable
      aiUsage={STARTER_USAGE}
      onAiAssist={onAiAssist}
      onConfirm={vi.fn()}
      onCancel={vi.fn()}
      {...overrides}
    />,
  );
  return { ...utils, onAiAssist };
}

describe('AI parse review modal', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('runs the parse on open when the caller asked for an automatic request', async () => {
    const { onAiAssist } = renderModal({ aiAutoRun: true });

    await waitFor(() => expect(onAiAssist).toHaveBeenCalledTimes(1));
    expect(screen.getByText('AI configuration ready')).toBeTruthy();
    expect(screen.getByText('12 line items ready')).toBeTruthy();
    expect(screen.getByText('Headers are on the second row.')).toBeTruthy();
  });

  it('shows a progress indicator while the AI parser is running', async () => {
    let resolveParse: ((value: AiAssistResult) => void) | undefined;
    const onAiAssist = vi.fn(
      () =>
        new Promise<AiAssistResult>((resolve) => {
          resolveParse = resolve;
        }),
    );
    renderModal({ aiAutoRun: true, onAiAssist });

    await waitFor(() => expect(onAiAssist).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('progressbar')).toBeTruthy();
    expect(screen.getByText('Ask the AI for columns, rows and the calculation')).toBeTruthy();

    resolveParse?.(aiResult());
    await waitFor(() => expect(screen.getByText('AI configuration ready')).toBeTruthy());
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('shows the standard-parser progress indicator while it is running', async () => {
    let resolveParse: ((value: DeterministicParseResult) => void) | undefined;
    const onAiAssist = vi.fn(
      () =>
        new Promise<DeterministicParseResult>((resolve) => {
          resolveParse = resolve;
        }),
    );
    renderModal({ parserKind: 'standard', aiAutoRun: true, onAiAssist });

    await waitFor(() => expect(onAiAssist).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('progressbar').getAttribute('aria-label')).toBe('Parsing the sheet');
    expect(screen.getByText('Detect columns and line items')).toBeTruthy();
    expect(screen.getByText('Add up the totals')).toBeTruthy();

    resolveParse?.(deterministicResult());
    await waitFor(() => expect(screen.getByText('Standard parse ready')).toBeTruthy());
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('never shows a confidence percentage', async () => {
    renderModal({ initialAiResult: aiResult() });

    expect(screen.queryByText(/confidence/i)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it('never auto-runs on a deployment without AI configured', async () => {
    const onAiAssist = vi.fn(async () => aiResult());
    renderModal({ aiAutoRun: true, aiAvailable: false, onAiAssist });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onAiAssist).not.toHaveBeenCalled();
  });

  it('runs the deterministic parser on open even without an AI key', async () => {
    const onAiAssist = vi.fn(async () => deterministicResult());
    renderModal({ parserKind: 'standard', aiAutoRun: true, aiAvailable: false, onAiAssist });

    await waitFor(() => expect(onAiAssist).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Standard parse ready')).toBeTruthy();
    expect(screen.getByText('Sanitary sewer tap')).toBeTruthy();
  });

  it('offers Fix with AI after a deterministic result and applies the AI parse', async () => {
    const onFixWithAi = vi.fn(async () => aiResult({ notes: 'AI rescue.' }));
    renderModal({ parserKind: 'standard', initialAiResult: deterministicResult(), onFixWithAi });

    expect(screen.getByText('Standard parse ready')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Fix with AI/ }));

    await waitFor(() => expect(onFixWithAi).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('AI configuration ready')).toBeTruthy());
  });

  it('shows an already-fetched result immediately without running the AI again', async () => {
    const onAiAssist = vi.fn(async () => aiResult());
    renderModal({ initialAiResult: aiResult(), onAiAssist });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onAiAssist).not.toHaveBeenCalled();
    expect(screen.getByText('AI configuration ready')).toBeTruthy();
    expect(screen.getByText('Sanitary sewer tap')).toBeTruthy();
  });

  it('surfaces why the AI could not parse and lets the user retry', async () => {
    const onAiAssist = vi
      .fn()
      .mockRejectedValueOnce(new Error('You have used all 30 AI parses for this month.'))
      .mockResolvedValueOnce(aiResult());
    renderModal({ aiAutoRun: true, onAiAssist });

    await waitFor(() => expect(screen.getByText('The AI could not parse this sheet')).toBeTruthy());
    expect(screen.getByText('You have used all 30 AI parses for this month.')).toBeTruthy();

    // Nothing to confirm until a parse succeeds.
    const confirm = screen.getByRole('button', { name: 'Confirm & Import Takeoff' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Fix with AI/ }));

    await waitFor(() => expect(onAiAssist).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText('AI configuration ready')).toBeTruthy());
  });

  it('locks the retry when the plan does not include AI parsing', async () => {
    const onAiAssist = vi.fn(async () => {
      throw new Error('Plan does not include AI parsing.');
    });
    renderModal({ aiAutoRun: true, aiUsage: FREE_USAGE, onAiAssist });

    await waitFor(() => expect(screen.getByText('The AI could not parse this sheet')).toBeTruthy());
    const retry = screen.getByRole('button', { name: /Fix with AI/ }) as HTMLButtonElement;
    expect(retry.disabled).toBe(true);
    expect(retry.getAttribute('title')).toBe('AI parsing is available on the Starter, Pro and Enterprise plans.');
  });

  it('switches to another worksheet tab and applies the new parse result', async () => {
    const onSheetChange = vi.fn(async (sheetName: string) =>
      aiResult({
        activeSheetName: sheetName,
        itemCount: 5,
        items: [
          {
            id: 'it-5',
            system: 'HVAC',
            description: 'Duct run',
            lineAmount: 60,
            customFields: { col_description: 'Duct run', col_amount: 60 },
          },
        ],
      }),
    );
    renderModal({
      initialAiResult: aiResult({ sheetNames: ['Cover', 'Takeoff'], activeSheetName: 'Cover' }),
      onSheetChange,
    });

    const select = screen.getByLabelText('Sheet') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'Takeoff' } });

    await waitFor(() => expect(onSheetChange).toHaveBeenCalledWith('Takeoff'));
    await waitFor(() => expect(screen.getByText('5 line items ready')).toBeTruthy());
    expect(screen.getByText('Duct run')).toBeTruthy();
  });

  it('switches to another side-by-side table area and applies the new parse result', async () => {
    const onTableChange = vi.fn(async () =>
      aiResult({
        itemCount: 3,
        items: [
          {
            id: 't-3',
            system: 'HVAC',
            description: 'RTU-1 rigging',
            lineAmount: 4250,
            customFields: { col_description: 'RTU-1 rigging', col_amount: 4250 },
          },
        ],
      }),
    );
    renderModal({
      initialAiResult: aiResult({
        subTables: [
          { id: 'table_1', label: 'Table 1 (A–C)' },
          { id: 'table_2', label: 'Table 2 (E–G)' },
        ],
        activeTableId: 'table_1',
      }),
      onTableChange,
    });

    const select = screen.getByLabelText('Table Area:') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'table_2' } });

    await waitFor(() => expect(onTableChange).toHaveBeenCalledWith('table_2'));
    await waitFor(() => expect(screen.getByText('RTU-1 rigging')).toBeTruthy());
  });

  it('passes rescued AI items, columns, calculation and metadata directly on confirm without clobbering them', async () => {
    const rescuedColumns = [
      { key: 'col_description', label: 'Description', type: 'text' as const, field: null, source: 'imported' as const },
    ];
    const rescuedCalculation = {
      amountMode: 'column' as const,
      amountColumn: 'col_amount',
      descriptionColumn: 'col_description',
      listedTotal: 1450,
      computedTotal: 1450,
      matches: true,
      lineCount: 2,
    };
    const onConfirm = vi.fn();
    renderModal({
      initialAiResult: aiResult({
        items: RESCUED_ITEMS,
        columns: rescuedColumns,
        calculation: rescuedCalculation,
        quoteMeta: { documentTitle: 'PLUMBING QUOTE', builder: 'Glenmore Homes' },
        ratesOverrides: { overheadPct: 0, equipmentLumpSum: 0, laborHourlyRate: 85 },
        projectMeta: { projectName: 'Glenmore Plumbing', clientName: 'Glenmore Homes' },
        settingsApplied: ['Base labor -> $85/hr', 'Overhead -> 0%', 'Mobilization -> $0'],
      }),
      onConfirm,
    });

    expect(screen.getByText('Base labor -> $85/hr')).toBeTruthy();
    expect(screen.getByText('Mobilization -> $0')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm & Import Takeoff' }));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      items: RESCUED_ITEMS,
      columns: rescuedColumns,
      calculation: rescuedCalculation,
      quoteMeta: { documentTitle: 'PLUMBING QUOTE', builder: 'Glenmore Homes' },
      ratesOverrides: { overheadPct: 0, equipmentLumpSum: 0, laborHourlyRate: 85 },
      projectMeta: { projectName: 'Glenmore Plumbing', clientName: 'Glenmore Homes' },
      settingsApplied: ['Base labor -> $85/hr', 'Overhead -> 0%', 'Mobilization -> $0'],
    });
  });

  it('asks selectable clarification questions and re-runs the AI with the chosen answers', async () => {
    const clarification = aiResult({
      aiApplied: false,
      needsClarification: true,
      columns: [],
      items: [],
      itemCount: 0,
      questions: [
        {
          id: 'markup_structure',
          topic: 'markup_structure',
          question: 'Which markup structure applies?',
          options: [
            { id: 'custom_rates', label: 'I will supply the rates' },
            { id: 'workspace_defaults', label: 'Use workspace defaults' },
          ],
          allowCustom: true,
        },
      ],
    });
    const onAiAssist = vi
      .fn()
      .mockResolvedValueOnce(clarification)
      .mockResolvedValueOnce(aiResult({ notes: 'Applied the supplied markup rates.' }));
    renderModal({ aiAutoRun: true, onAiAssist });

    await waitFor(() => expect(screen.getByText('Which markup structure applies?')).toBeTruthy());
    expect(screen.getByTestId('ai-clarification-panel')).toBeTruthy();
    expect(screen.queryByText('AI configuration ready')).toBeNull();
    // The import cannot be confirmed until the questions are answered: the only primary action is
    // the answer submit in the always-visible footer.
    expect(screen.queryByRole('button', { name: 'Confirm & Import Takeoff' })).toBeNull();

    const submit = screen.getByRole('button', { name: 'Continue with answers' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.click(screen.getByLabelText(/I will supply the rates/));
    // Once an option is chosen the free-text details become optional.
    expect(screen.getByText('Additional details (optional)')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('e.g. rates, percentages, column names or calculation notes'), {
      target: { value: 'Use 7% sales tax and 6% overhead' },
    });
    expect(submit.disabled).toBe(false);

    fireEvent.click(submit);

    await waitFor(() => expect(onAiAssist).toHaveBeenCalledTimes(2));
    expect(onAiAssist.mock.calls[1][0]).toEqual([
      {
        questionId: 'markup_structure',
        question: 'Which markup structure applies?',
        topic: 'markup_structure',
        optionId: 'custom_rates',
        optionLabel: 'I will supply the rates',
        answer: 'Use 7% sales tax and 6% overhead',
      },
    ]);
    await waitFor(() => expect(screen.getByText('AI configuration ready')).toBeTruthy());
    expect(
      (screen.getByRole('button', { name: 'Confirm & Import Takeoff' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});

