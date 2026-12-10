import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/**
 * Step 2 offers "Remap Using AI" as a *second chance* when the first parse disappointed. The button
 * is always present and disabled with a reason (never hidden), and opening it runs the model instead
 * of asking the user to re-map by hand.
 */
const TRANSLATIONS: Record<string, string> = {
  'product.aiAssist.remapBtn': 'Remap Using AI',
  'product.aiAssist.remapHint': 'Let the AI re-read the original spreadsheet and remap the columns.',
  'product.aiAssist.remapNeedsUpload': 'Re-upload the spreadsheet to remap it with AI.',
  'product.aiAssist.lockedTitle': 'AI remapping is unavailable',
  'core.common.close': 'Close',
  'product.aiAssist.disabledOnDeployment': 'AI remapping is not enabled on this deployment.',
  'product.aiAssist.upgradeHint': 'Available on the Starter, Pro and Enterprise plans.',
  'product.aiAssist.quotaHint': 'You have used all {{max}} AI mapping assists this month.',
  'product.aiAssist.button': 'Fix with AI',
  'product.aiAssist.buttonHint': 'Let the AI choose the header row and columns.',
  'product.aiAssist.runningChip': 'AI is mapping…',
  'product.aiAssist.runningTitle': 'Asking the AI to map this sheet',
  'product.aiAssist.runningBody': 'Only the first rows are sent.',
  'product.aiAssist.appliedTitle': 'AI mapping applied',
  'product.aiAssist.appliedBody': '{{count}} line items ready · {{confidence}}% confidence',
  'product.aiAssist.reviewHint': 'Check the headers and preview below.',
  'product.aiAssist.failedTitle': 'The AI could not map this sheet',
  'product.aiAssist.failedFallback': 'The AI could not map this sheet.',
};

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    language: 'en',
    t: (key: string, params?: Record<string, string | number>) => {
      const template = TRANSLATIONS[key] ?? key;
      if (!params) return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(params[name] ?? ''));
    },
  }),
}));

vi.mock('@/product/components/RatesDrawer', () => ({ default: () => null }));

// Step 2's live totals call the estimate endpoint; these tests are about the AI remap only.
vi.mock('@/product/lib/calculations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/product/lib/calculations')>();
  return {
    ...actual,
    calculationsApi: {
      ...actual.calculationsApi,
      computeEstimate: vi.fn(async () => ({ totals: {}, bySystem: [], items: [] })),
    },
  };
});

vi.mock('@/core/components/context/ModalContext', () => ({
  useModal: () => ({
    showAlert: vi.fn(async () => true),
    showConfirm: vi.fn(async () => true),
    showPrompt: vi.fn(async () => null),
  }),
}));

// The transport layer only: the real hook, the real button policy and the real modal all run.
vi.mock('@/product/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/product/lib/csv')>();
  return {
    ...actual,
    getAiAssistUsage: vi.fn(),
    parseTakeoffFile: vi.fn(),
    requestAiMapping: vi.fn(),
  };
});

import EditStep from '@/product/components/EditStep';
import { getAiAssistUsage, parseTakeoffFile, requestAiMapping } from '@/product/lib/csv';
import { DEFAULT_RATES } from '@/product/constants/calculations.constants';
import type { AiAssistResult, AiAssistUsage, MappingModalData, Rates, TakeoffItem } from '@/types/models';

const STARTER: AiAssistUsage = {
  used: 3,
  max: 30,
  remaining: 27,
  periodStart: '2026-11-01',
  resetsAt: '2026-12-01',
  unlimited: false,
};

const FREE: AiAssistUsage = { ...STARTER, used: 0, max: 0, remaining: 0 };

const ITEMS: TakeoffItem[] = [
  { id: 'row-1', system: 'Sanitary', description: 'PVC pipe', quantity: 10, unit: 'LF' },
];

/** The payload a parse leaves behind, including the raw matrix Step 2 remaps from. */
const MAPPING_DATA: MappingModalData = {
  headers: ['Trade', 'Description', 'Qty', 'UOM'],
  rawRows: [{ Trade: 'Sanitary', Description: 'PVC pipe', Qty: '10', UOM: 'LF' }],
  mapping: { system: 'Trade', item_description: 'Description', quantity: 'Qty', unit: 'UOM' },
  matchConfidences: {},
  overallConfidence: 0.5,
  sampleMatrix: [['Trade', 'Description', 'Qty', 'UOM']],
  rawMatrix: [
    ['Trade', 'Description', 'Qty', 'UOM'],
    ['Sanitary', 'PVC pipe', '10', 'LF'],
  ],
  headerRowIndex: 0,
  sheetNames: ['CSV Upload'],
  activeSheetName: 'CSV Upload',
  subTables: [],
  activeTableId: null,
};

function aiResult(overrides: Partial<AiAssistResult> = {}): AiAssistResult {
  return {
    aiApplied: true,
    headerRowIndex: 0,
    headers: ['Trade', 'Description', 'Qty', 'UOM'],
    rawRows: [{ Trade: 'Sanitary', Description: 'PVC pipe', Qty: '10', UOM: 'LF' }],
    mapping: { system: 'Trade', item_description: 'Description', quantity: 'Qty', unit: 'UOM' },
    matchConfidences: { system: 1, item_description: 1, quantity: 1, unit: 1 },
    confidence: 0.9,
    notes: 'Headers are on the first row.',
    itemCount: 1,
    model: 'anthropic/claude-haiku-5.5',
    usage: { ...STARTER, used: 4, remaining: 26 },
    ...overrides,
  } as AiAssistResult;
}

function renderStep(overrides: Record<string, unknown> = {}) {
  const onItemsChange = vi.fn();
  render(
    <EditStep
      items={ITEMS}
      onItemsChange={onItemsChange}
      rates={DEFAULT_RATES as unknown as Rates}
      onRatesChange={vi.fn()}
      onCalculate={vi.fn()}
      columns={[]}
      {...overrides}
    />,
  );
  return { onItemsChange };
}

const remapButton = () => screen.getByText('Remap Using AI').closest('button') as HTMLButtonElement;

describe('Step 2 "Remap Using AI"', () => {
  beforeEach(() => {
    vi.mocked(requestAiMapping).mockResolvedValue(aiResult());
    vi.mocked(parseTakeoffFile).mockResolvedValue(MAPPING_DATA as never);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('is disabled, not hidden, when the plan has no AI mapping', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: FREE });
    renderStep({ importContext: { file: { name: 'vendor.csv' }, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(true));
    expect(remapButton().getAttribute('title')).toBe('Available on the Starter, Pro and Enterprise plans.');
  });

  it('is disabled with a clear reason once the allowance is spent', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({
      enabled: true,
      model: 'anthropic/claude-haiku-5.5',
      usage: { ...STARTER, used: 30, remaining: 0 },
    });
    renderStep({ importContext: { file: { name: 'vendor.csv' }, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(true));
    expect(remapButton().getAttribute('title')).toBe('You have used all 30 AI mapping assists this month.');
  });

  it('is disabled when the deployment has no key, with the deployment reason', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({
      enabled: false,
      model: 'anthropic/claude-haiku-5.5',
      usage: STARTER,
    });
    renderStep({ importContext: { file: { name: 'vendor.csv' }, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(true));
    expect(remapButton().getAttribute('title')).toBe('AI remapping is not enabled on this deployment.');
  });

  it('asks for a re-upload when the original sheet is no longer in memory', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: STARTER });
    renderStep({ importContext: { file: null, mappingData: null } });

    await waitFor(() => expect(remapButton().disabled).toBe(true));
    expect(remapButton().getAttribute('title')).toBe('Re-upload the spreadsheet to remap it with AI.');
  });

  it('explains why it is locked when the disabled control is pressed', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: FREE });
    renderStep({ importContext: { file: { name: 'vendor.csv' }, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(true));

    // A disabled button swallows the click, so LockedHint's transparent catcher takes it instead.
    fireEvent.click(screen.getByRole('button', { name: /AI remapping is unavailable/ }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('AI remapping is unavailable');
    expect(dialog.textContent).toContain('Available on the Starter, Pro and Enterprise plans.');
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('shows the same reason in a tooltip when the catcher takes keyboard focus', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: FREE });
    renderStep({ importContext: { file: { name: 'vendor.csv' }, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(true));

    fireEvent.focus(screen.getByRole('button', { name: /AI remapping is unavailable/ }));

    const tooltip = await screen.findByRole('tooltip');
    expect(tooltip.textContent).toContain('AI remapping is unavailable');
    expect(tooltip.textContent).toContain('Available on the Starter, Pro and Enterprise plans.');
  });

  it('does not add a locked explanation once the AI remap is available', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: STARTER });
    renderStep({ importContext: { file: { name: 'vendor.csv' }, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(false));
    expect(screen.queryByRole('button', { name: /AI remapping is unavailable/ })).toBeNull();
  });

  it('runs the model as soon as the modal opens, without asking the user to map by hand', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: STARTER });
    renderStep({ importContext: { file: { name: 'vendor.csv' }, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(false));
    expect(screen.getByText('3/30')).toBeTruthy();

    fireEvent.click(remapButton());

    await waitFor(() => expect(requestAiMapping).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('AI mapping applied')).toBeTruthy());
    expect(screen.getByText('1 line items ready · 90% confidence')).toBeTruthy();
  });

  it('remaps from the matrix already in memory when the file is gone', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: STARTER });
    renderStep({ importContext: { file: null, mappingData: MAPPING_DATA } });

    await waitFor(() => expect(remapButton().disabled).toBe(false));
    fireEvent.click(remapButton());

    await waitFor(() => expect(requestAiMapping).toHaveBeenCalledTimes(1));
    const [, , , matrixContext] = vi.mocked(requestAiMapping).mock.calls[0];
    expect(matrixContext).toMatchObject({ matrix: MAPPING_DATA.rawMatrix });
  });

  it('updates items, columns, scope items, and importContext when an AI rescue is confirmed on Step 2', async () => {
    vi.mocked(getAiAssistUsage).mockResolvedValue({ enabled: true, model: 'anthropic/claude-haiku-5.5', usage: STARTER });
    const rescuedItems: TakeoffItem[] = [
      { id: 'r-1', system: '22 - Plumbing', description: 'Water service', quantity: 1, unit: 'EA', materialCostPerUnit: 3950 },
    ];
    const rescuedScope = [{ id: 'sc-1', title: 'Fixtures excluded', status: 'excluded', category: 'fixtures' }];
    vi.mocked(requestAiMapping).mockResolvedValue(
      aiResult({
        items: rescuedItems,
        itemCount: 1,
        columns: [{ key: 'system', label: 'System', type: 'text', field: 'system', source: 'canonical' }],
        quoteMeta: { documentTitle: 'PLUMBING QUOTE', builder: 'Hillcrest' },
        scopeItems: rescuedScope,
        ratesOverrides: { overheadPct: 8, profitPct: 12, equipmentLumpSum: 0, laborHourlyRate: 90 },
        projectMeta: { projectName: 'Hillcrest Site', clientName: 'Hillcrest' },
      }),
    );

    const onItemsChange = vi.fn();
    const onColumnsChange = vi.fn();
    const onRatesChange = vi.fn();
    const onImportContextChange = vi.fn();

    render(
      <EditStep
        items={[{ id: 'old-1', system: 'General Scope', description: 'Bad parse', quantity: 1, unit: 'LF' }]}
        onItemsChange={onItemsChange}
        rates={DEFAULT_RATES as unknown as Rates}
        onRatesChange={onRatesChange}
        onCalculate={vi.fn()}
        importContext={{ file: { name: 'quote.csv' }, mappingData: MAPPING_DATA }}
        onImportContextChange={onImportContextChange}
        columns={[]}
        onColumnsChange={onColumnsChange}
      />,
    );

    await waitFor(() => expect(remapButton().disabled).toBe(false));
    fireEvent.click(remapButton());

    await waitFor(() => expect(screen.getByText('AI mapping applied')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /confirmImportTakeoff/i }));

    await waitFor(() => expect(onItemsChange).toHaveBeenCalledWith(rescuedItems));
    expect(onColumnsChange).toHaveBeenCalledTimes(1);
    expect(onRatesChange).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeItems: rescuedScope,
        overheadPct: 8,
        profitPct: 12,
        equipmentLumpSum: 0,
        laborHourlyRate: 90,
      }),
    );
    expect(onImportContextChange).toHaveBeenCalledWith(
      expect.objectContaining({
        quoteMeta: { documentTitle: 'PLUMBING QUOTE', builder: 'Hillcrest' },
        scopeItems: rescuedScope,
        projectMeta: { projectName: 'Hillcrest Site', clientName: 'Hillcrest' },
      }),
    );
  });
});
