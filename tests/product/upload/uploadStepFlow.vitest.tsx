import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

/**
 * Step 1 offers three starts: the AI parser, the deterministic "Import without AI" parser for
 * spreadsheets, and manual entry. These tests pin that choice, the AI gating copy, and the hand-off
 * to the review modal bound to the selected parser.
 */
const TRANSLATIONS: Record<string, string> = {
  'product.uploadStep.title': 'Import Your Takeoff',
  'product.uploadStep.subtitle': 'Choose how you would like to start.',
  'product.uploadStep.chooseMethodLabel': 'How would you like to start?',
  'product.uploadStep.modeAiTitle': 'Import with AI',
  'product.uploadStep.modeAiDesc': 'The AI reads the whole sheet.',
  'product.uploadStep.modeStandardTitle': 'Import without AI',
  'product.uploadStep.modeStandardDesc': 'The built-in parser reads the sheet.',
  'product.uploadStep.aiFeatureMapping': 'Reads the sheet and extracts every line item',
  'product.uploadStep.aiFeatureSettings': 'Pulls in rates, markups, and scope from the sheet',
  'product.uploadStep.aiFeatureReview': 'Nothing imports until you review and confirm',
  'product.uploadStep.otherWaysLabel': 'Start from scratch',
  'product.uploadStep.otherWaysHint': 'Skip the spreadsheet and type your line items.',
  'product.uploadStep.templatesSamplesSummary': 'Templates & sample takeoffs',
  'product.uploadStep.modeManualTitle': 'Enter manually',
  'product.uploadStep.modeManualDesc': 'Skip the file and type your line items straight into the grid.',
  'product.uploadStep.modeManualCta': 'Start with a blank grid',
  'product.uploadStep.modeManualHint': 'You will land on the item grid with one empty row.',
  'product.uploadStep.dropzoneAiHint': 'The AI reads it and shows you the review screen.',
  'product.uploadStep.dropzoneStandardHint': 'The built-in parser reads it and shows you the review screen.',
  'product.uploadStep.standardCsvOnly': 'The built-in parser reads CSV files only. Convert this Excel file to CSV, or switch to Import with AI.',
  'product.uploadStep.dragDropMessage': 'Drag & drop your CSV or Excel file here, or',
  'product.uploadStep.browseLink': 'browse',
  'product.uploadStep.parsingMessage': 'The AI is reading your spreadsheet…',
  'product.uploadStep.aiAllowance': '{{remaining}} of {{max}} AI imports left this month',
  'product.uploadStep.aiAllowanceUnlimited': 'Unlimited AI imports',
  'product.aiAssist.disabledOnDeployment': 'AI parsing is not enabled on this deployment.',
  'product.aiAssist.upgradeHint': 'AI parsing is available on the Starter, Pro and Enterprise plans.',
  'product.aiAssist.quotaHint': 'You have used all {{max}} AI parses for this month.',
  'product.aiAssist.appliedBody': '{{count}} line items ready',
  'product.aiAssist.failedFallback': 'The AI could not parse this sheet.',
};

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    // Mirrors the real helper: a second argument that is a string is a legacy fallback and ignored.
    t: (key: string, params?: Record<string, string | number> | string) => {
      const template = TRANSLATIONS[key] ?? key;
      if (!params || typeof params === 'string') return template;
      return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(params[name] ?? ''));
    },
  }),
}));

const mocks = vi.hoisted(() => ({
  requestAiMapping: vi.fn(),
  requestStandardParse: vi.fn(),
  getAiAssistUsage: vi.fn(),
  createBlankItem: vi.fn(),
}));

vi.mock('@/product/lib/csv', () => ({
  requestAiMapping: mocks.requestAiMapping,
  requestStandardParse: mocks.requestStandardParse,
  getAiAssistUsage: mocks.getAiAssistUsage,
  createBlankItem: mocks.createBlankItem,
  downloadSampleCsv: vi.fn(),
  downloadSampleExcel: vi.fn(),
  isExcelFile: (file: { name?: string } | null | undefined) =>
    /\.(xlsx?|xlsm|xlsb)$/i.test(file?.name || ''),
}));

// The modal has its own suite; here it exposes the handlers UploadStep handed it.
vi.mock('@/product/components/ColumnMappingModal', () => ({
  default: (props: Record<string, unknown>) =>
    React.createElement(
      'div',
      {
        'data-testid': 'mapping-modal',
        'data-autorun': String(props.aiAutoRun ?? false),
        'data-ai-available': String(props.aiAvailable ?? false),
        'data-parser-kind': String(props.parserKind ?? 'ai'),
      },
      React.createElement(
        'button',
        {
          type: 'button',
          onClick: async () => {
            const result = await (props.onAiAssist as (() => Promise<unknown>) | undefined)?.();
            if (result) {
              (props.onConfirm as (data: Record<string, unknown>) => void)({
                items: (result as { items?: unknown[] }).items,
                aiMappingData: result,
              });
            }
          },
        },
        'mock-run-ai',
      ),
    ),
}));

// The sample sheet preview has its own suite (sampleSpreadsheetPreview.vitest.tsx); here it is just
// a probe that reports whether Step 1 offered it to the chooser at all.
vi.mock('@/product/components/SampleSpreadsheetPreview', () => ({
  default: () => React.createElement('div', { 'data-testid': 'sample-sheet-preview-stub' }),
}));

import UploadStep from '@/product/components/UploadStep';
import { DEMO_RECORDING_STORAGE_KEY } from '@/core/lib/shared/publicShareLink';
import type { AiAssistUsage } from '@/types/models';

const STARTER_USAGE: AiAssistUsage = {
  used: 1,
  max: 30,
  remaining: 29,
  periodStart: '2026-11-01',
  resetsAt: '2026-12-01',
  unlimited: false,
};

const BLANK_ITEM = {
  id: 'blank-1',
  system: 'Sanitary',
  description: '',
  sizeSpec: '',
  quantity: 0,
  unit: 'LF',
  avgDepthFt: 0,
  materialCostPerUnit: 0,
  laborHoursPerUnit: 0,
};

function csvFile(name = 'quote.csv') {
  return new File(['trade,qty\nWater,10'], name, { type: 'text/csv' });
}

function renderUploadStep() {
  const onItemsParsed = vi.fn();
  render(
    <MemoryRouter>
      <UploadStep onItemsParsed={onItemsParsed} />
    </MemoryRouter>,
  );
  return { onItemsParsed };
}

function fileInput(): HTMLInputElement {
  const input = document.querySelector('input[type="file"]');
  if (!input) throw new Error('file input not rendered');
  return input as HTMLInputElement;
}

function chooseFile(input: HTMLInputElement, file = csvFile()) {
  fireEvent.change(input, { target: { files: [file] } });
}

beforeEach(() => {
  mocks.getAiAssistUsage.mockResolvedValue({ enabled: true, model: 'test', usage: STARTER_USAGE });
  mocks.createBlankItem.mockReturnValue({ ...BLANK_ITEM });
  mocks.requestAiMapping.mockResolvedValue({
    aiApplied: true,
    items: [{ id: 'ai-1', system: 'Water', description: 'PVC', quantity: 10, unit: 'LF' }],
    itemCount: 1,
    confidence: 0.9,
    usage: STARTER_USAGE,
    columns: [],
  });
  mocks.requestStandardParse.mockResolvedValue({
    aiApplied: false,
    parser: 'deterministic',
    items: [{ id: 'std-1', system: 'Water', description: 'PVC', lineAmount: 50, customFields: {} }],
    itemCount: 1,
    confidence: 0.9,
    columns: [],
    calculation: { amountMode: 'none', computedTotal: 0, listedTotal: 0, matches: false, lineCount: 1 },
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Step 1 import method chooser', () => {
  it('offers the AI import, the standard parser and manual entry, with the AI import selected by default', () => {
    renderUploadStep();

    const ai = screen.getByRole('button', { name: /Import with AI/ });
    const standard = screen.getByRole('button', { name: /Import without AI/ });
    const manual = screen.getByRole('button', { name: /Enter manually/ });

    expect(ai.getAttribute('aria-pressed')).toBe('true');
    expect(standard.getAttribute('aria-pressed')).toBe('false');
    expect(manual.getAttribute('aria-pressed')).toBe('false');
    // No bare "Upload spreadsheet" parser: the AI parser is the default spreadsheet route, and the
    // deterministic parser is the opt-in "Import without AI" alternative below it.
    expect(screen.queryByRole('button', { name: /Upload spreadsheet/ })).toBeNull();
  });

  it('starts a blank grid when manual entry is chosen', () => {
    const { onItemsParsed } = renderUploadStep();

    fireEvent.click(screen.getByRole('button', { name: /Enter manually/ }));
    fireEvent.click(screen.getByRole('button', { name: /Start with a blank grid/ }));

    expect(mocks.createBlankItem).toHaveBeenCalledTimes(1);
    expect(onItemsParsed).toHaveBeenCalledTimes(1);
    const [items, options] = onItemsParsed.mock.calls[0];
    expect(items).toHaveLength(1);
    expect(items[0].id).toBe('blank-1');
    expect(options).toEqual({});
  });

  it('opens the AI review modal armed when a file is selected, without calling the parser itself', async () => {
    renderUploadStep();

    chooseFile(fileInput());

    const modal = await screen.findByTestId('mapping-modal');
    expect(modal.getAttribute('data-autorun')).toBe('true');
    expect(modal.getAttribute('data-ai-available')).toBe('true');
    // The modal runs the AI parse on mount; UploadStep has not called it yet.
    expect(mocks.requestAiMapping).not.toHaveBeenCalled();
  });

  it('runs the AI parser from the modal and imports the confirmed items', async () => {
    const { onItemsParsed } = renderUploadStep();

    chooseFile(fileInput());
    const modal = await screen.findByTestId('mapping-modal');
    fireEvent.click(screen.getByText('mock-run-ai'));

    await waitFor(() => expect(mocks.requestAiMapping).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onItemsParsed).toHaveBeenCalledTimes(1));
    expect(onItemsParsed.mock.calls[0][0][0].id).toBe('ai-1');
    expect(modal).toBeTruthy();
  });

  it('opens the review modal bound to the standard parser when Import without AI is chosen', async () => {
    renderUploadStep();

    fireEvent.click(screen.getByRole('button', { name: /Import without AI/ }));
    chooseFile(fileInput());

    const modal = await screen.findByTestId('mapping-modal');
    expect(modal.getAttribute('data-parser-kind')).toBe('standard');
    expect(modal.getAttribute('data-autorun')).toBe('true');
    expect(mocks.requestStandardParse).not.toHaveBeenCalled();
  });

  it('refuses an Excel workbook in Import without AI and points to the AI import', async () => {
    renderUploadStep();

    fireEvent.click(screen.getByRole('button', { name: /Import without AI/ }));
    chooseFile(
      fileInput(),
      new File(['xlsx-bytes'], 'takeoff.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('CSV files only');
    expect(screen.queryByTestId('mapping-modal')).toBeNull();
    expect(mocks.requestStandardParse).not.toHaveBeenCalled();
  });

  it('runs the standard parser from the modal and imports the confirmed items', async () => {
    const { onItemsParsed } = renderUploadStep();

    fireEvent.click(screen.getByRole('button', { name: /Import without AI/ }));
    chooseFile(fileInput());
    await screen.findByTestId('mapping-modal');
    fireEvent.click(screen.getByText('mock-run-ai'));

    await waitFor(() => expect(mocks.requestStandardParse).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onItemsParsed).toHaveBeenCalledTimes(1));
    expect(mocks.requestAiMapping).not.toHaveBeenCalled();
    expect(onItemsParsed.mock.calls[0][0][0].id).toBe('std-1');
  });

  it('disables the AI option with the reason when the plan does not include it', async () => {
    mocks.getAiAssistUsage.mockResolvedValue({
      enabled: true,
      model: 'test',
      usage: { ...STARTER_USAGE, used: 0, max: 0, remaining: 0 },
    });
    renderUploadStep();

    await waitFor(() => {
      const ai = screen.getByRole('button', { name: /Import with AI/ }) as HTMLButtonElement;
      expect(ai.disabled).toBe(true);
      expect(ai.getAttribute('title')).toBe(
        'AI parsing is available on the Starter, Pro and Enterprise plans.',
      );
    });
  });

  it('disables the AI option once the monthly allowance is spent', async () => {
    mocks.getAiAssistUsage.mockResolvedValue({
      enabled: true,
      model: 'test',
      usage: { ...STARTER_USAGE, used: 30, remaining: 0 },
    });
    renderUploadStep();

    await waitFor(() => {
      const ai = screen.getByRole('button', { name: /Import with AI/ }) as HTMLButtonElement;
      expect(ai.disabled).toBe(true);
      expect(ai.getAttribute('title')).toBe('You have used all 30 AI parses for this month.');
    });
  });

  it('disables the AI option when the deployment has no AI key', async () => {
    mocks.getAiAssistUsage.mockResolvedValue({ enabled: false, model: 'test', usage: STARTER_USAGE });
    renderUploadStep();

    await waitFor(() => {
      const ai = screen.getByRole('button', { name: /Import with AI/ }) as HTMLButtonElement;
      expect(ai.disabled).toBe(true);
      expect(ai.getAttribute('title')).toBe('AI parsing is not enabled on this deployment.');
    });
  });

  it('shows the remaining allowance while uses remain', async () => {
    renderUploadStep();

    await waitFor(() => expect(screen.getByText('29 of 30 AI imports left this month')).toBeTruthy());
  });

  it('shows the unlimited allowance for exempt accounts', async () => {
    mocks.getAiAssistUsage.mockResolvedValue({
      enabled: true,
      model: 'test',
      usage: { ...STARTER_USAGE, unlimited: true, remaining: null },
    });
    renderUploadStep();

    await waitFor(() => expect(screen.getByText('Unlimited AI imports')).toBeTruthy());
  });
});

describe('Step 1 sample spreadsheet preview', () => {
  it('is not offered to ordinary users, even though the AI import is selected', () => {
    window.localStorage.removeItem(DEMO_RECORDING_STORAGE_KEY);
    renderUploadStep();

    expect(screen.getByRole('button', { name: /Import with AI/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('sample-sheet-preview-stub')).toBeNull();
  });

  it('is offered while the demo recorder has flagged the session', () => {
    window.localStorage.setItem(DEMO_RECORDING_STORAGE_KEY, '1');
    try {
      renderUploadStep();
      expect(screen.getByTestId('sample-sheet-preview-stub')).toBeTruthy();
    } finally {
      window.localStorage.removeItem(DEMO_RECORDING_STORAGE_KEY);
    }
  });
});

