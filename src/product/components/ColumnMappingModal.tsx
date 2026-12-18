import { useCallback, useEffect, useRef, useState } from 'react';
import { Shuffle, X, Sparkles, Loader2, FileSpreadsheet, CircleCheck, CircleQuestionMark } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';
import { formatCurrency } from '@/product/lib/calculations';
import { getColumnCellValue, isNumericColumnType } from '@/product/lib/takeoffColumns';
import type {
  AiAssistResult,
  AiAssistUsage,
  AiCalculationSummary,
  AiClarificationAnswer,
  AiClarificationQuestion,
  AiProjectMeta,
  ColumnDefinition,
  QuoteMetadata,
  QuoteSections,
  Rates,
  ScopeItem,
  SpreadsheetParseResult,
  TakeoffItem,
} from '@/types/models';

/** Which parser produced (or is producing) the result shown in this review modal. */
export type ReviewParserKind = 'ai' | 'standard';

/** A sheet/tab or side-by-side table choice the user can switch between. */
export interface ModalTargetOption {
  id: string;
  label: string;
}

/** How many dynamic columns the preview table shows before it scrolls horizontally. */
const PREVIEW_COLUMN_LIMIT = 12;
/** How many parsed rows the preview table shows. */
const PREVIEW_ROW_LIMIT = 8;

/** Stages listed by the progress indicator while the AI parser runs. */
const AI_PROGRESS_STEPS: ReadonlyArray<readonly [key: string, fallback: string]> = [
  ['product.aiAssist.stepRead', 'Read the sheet'],
  ['product.aiAssist.stepAnalyze', 'Ask the AI for columns, rows and the calculation'],
  ['product.aiAssist.stepVerify', 'Verify the totals'],
];

/** Stages listed by the progress indicator while the deterministic parser runs. */
const STANDARD_PROGRESS_STEPS: ReadonlyArray<readonly [key: string, fallback: string]> = [
  ['product.standardParser.stepRead', 'Read the sheet'],
  ['product.standardParser.stepDetect', 'Detect columns and line items'],
  ['product.standardParser.stepTotals', 'Add up the totals'],
];

/** Human-readable description of the calculation plan (which columns produced each row's amount). */
function calculationModeLabel(
  calculation: AiCalculationSummary | undefined,
  t: (key: string, fallback?: string) => string,
) {
  switch (calculation?.amountMode) {
    case 'column':
      return t('product.columnMappingModal.modeColumn', 'From the sheet\u2019s amount column');
    case 'quantity_x_rate':
      return t('product.columnMappingModal.modeQuantityRate', 'Quantity \u00d7 unit price');
    case 'sum':
      return t('product.columnMappingModal.modeSum', 'Sum of the sheet\u2019s money columns');
    default:
      return t('product.columnMappingModal.modeNone', 'No prices on this sheet');
  }
}

/**
 * Spreadsheet parse review modal.
 *
 * Both spreadsheet parsers (AI and the deterministic non-AI parser) answer with the same dynamic
 * contract, so this modal is a review screen rather than a manual mapping editor: it shows the
 * parse result (dynamic columns, parsed line items, how the final total was calculated, applied
 * settings), lets the user switch worksheet tab / table area to re-parse that target, and confirms
 * the import. When the deterministic parser produced the result the AI parser stays one click away.
 */
export default function ColumnMappingModal({
  sheetNames = [],
  activeSheetName = '',
  subTables = [],
  activeTableId = null,
  parserKind = 'ai',
  aiAvailable = true,
  aiUsage = null,
  aiAutoRun = false,
  initialAiResult = null,
  onAiAssist,
  onFixWithAi,
  onSheetChange,
  onTableChange,
  onConfirm,
  onCancel,
}: Readonly<{
  sheetNames?: string[];
  activeSheetName?: string;
  subTables?: ModalTargetOption[];
  activeTableId?: string | null;
  /** Which parser runs when `aiAutoRun` fires (and which copy the status block shows). */
  parserKind?: ReviewParserKind;
  /** False when this deployment has no AI key configured. */
  aiAvailable?: boolean;
  /** The signed-in user's monthly allowance; `max: 0` means their plan does not include the feature. */
  aiUsage?: AiAssistUsage | null;
  /** Runs the parse as soon as the modal opens (upload flow and Step 2 remap). */
  aiAutoRun?: boolean;
  /** A parse result the caller already fetched, shown immediately for review. */
  initialAiResult?: SpreadsheetParseResult | null;
  /** Runs the active parser for the current file/matrix. Omit to hide the retry action. */
  onAiAssist?: (clarifications?: AiClarificationAnswer[]) => Promise<SpreadsheetParseResult | null>;
  /** Re-runs the parse on a different worksheet tab; resolves with the new result. */
  onSheetChange?: (sheetName: string) => Promise<SpreadsheetParseResult | null>;
  /** Re-runs the parse on a different table area; resolves with the new result. */
  onTableChange?: (tableId: string) => Promise<SpreadsheetParseResult | null>;
  /** Re-parses the sheet with the AI parser ("Fix with AI"); offered for deterministic results. */
  onFixWithAi?: () => Promise<AiAssistResult | null>;
  onConfirm: (data: {
    items?: TakeoffItem[];
    errors?: string[];
    checksum?: Record<string, unknown>;
    calculation?: AiCalculationSummary;
    columns?: ColumnDefinition[];
    quoteMeta?: QuoteMetadata;
    quoteSections?: QuoteSections;
    scopeItems?: ScopeItem[];
    ratesOverrides?: Partial<Rates>;
    projectMeta?: AiProjectMeta;
    settingsApplied?: string[];
    aiMappingData?: SpreadsheetParseResult;
  }) => void;
  onCancel: () => void;
}>) {
  const { t } = useTranslation();

  const seeded = initialAiResult;
  const [aiRunning, setAiRunning] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<SpreadsheetParseResult | null>(seeded);
  const [sheets, setSheets] = useState<string[]>(seeded?.sheetNames?.length ? seeded.sheetNames : sheetNames);
  const [activeSheet, setActiveSheet] = useState(seeded?.activeSheetName || activeSheetName);
  const [tables, setTables] = useState<ModalTargetOption[]>(seeded?.subTables ?? subTables);
  const [activeTable, setActiveTable] = useState<string | null>(seeded?.activeTableId ?? activeTableId);
  const [aiUsageState, setAiUsageState] = useState<AiAssistUsage | null>(aiUsage ?? null);
  const usage = aiUsageState ?? aiUsage;
  const [clarificationAnswers, setClarificationAnswers] = useState<
    Record<string, { optionId?: string; answer?: string }>
  >({});

  /** Applies one parse result to the review state. */
  const applyResult = useCallback((result: SpreadsheetParseResult | null) => {
    if (!result) return;
    setAiResult(result);
    setClarificationAnswers({});
    setAiError('');
    if (result.sheetNames?.length) setSheets(result.sheetNames);
    if (typeof result.activeSheetName === 'string' && result.activeSheetName) setActiveSheet(result.activeSheetName);
    if (Array.isArray(result.subTables)) setTables(result.subTables);
    setActiveTable(result.activeTableId ?? null);
    if (result.usage) setAiUsageState(result.usage);
  }, []);

  /** Runs the active parser once and applies its result (or shows the backend's error reason). */
  const runAi = useCallback(async () => {
    if (!onAiAssist || aiRunning) return;
    setAiError('');
    setAiRunning(true);
    try {
      applyResult(await onAiAssist());
    } catch (err) {
      setAiError(
        (err as Error)?.message ||
          t(
            parserKind === 'standard' ? 'product.standardParser.failedFallback' : 'product.aiAssist.failedFallback',
            parserKind === 'standard' ? 'The sheet could not be parsed.' : 'The AI could not parse this sheet.',
          ),
      );
    } finally {
      setAiRunning(false);
    }
  }, [onAiAssist, aiRunning, applyResult, t, parserKind]);

  /** Re-parses the sheet with the AI parser (offered when a deterministic parse is on screen). */
  const runFixWithAi = useCallback(async () => {
    if (!onFixWithAi || aiRunning) return;
    setAiError('');
    setAiRunning(true);
    try {
      applyResult(await onFixWithAi());
    } catch (err) {
      setAiError(
        (err as Error)?.message ||
          t('product.aiAssist.failedFallback', 'The AI could not parse this sheet.'),
      );
    } finally {
      setAiRunning(false);
    }
  }, [onFixWithAi, aiRunning, applyResult, t]);

  const clarificationQuestions: AiClarificationQuestion[] =
    aiResult && aiResult.needsClarification && Array.isArray(aiResult.questions)
      ? (aiResult.questions as AiClarificationQuestion[])
      : [];
  const needsClarification = clarificationQuestions.length > 0;

  const handleClarificationChange = (questionId: string, patch: { optionId?: string; answer?: string }) => {
    setClarificationAnswers((previous) => ({
      ...previous,
      [questionId]: { ...previous[questionId], ...patch },
    }));
  };

  const canSubmitClarifications =
    clarificationQuestions.length > 0 &&
    clarificationQuestions.every((question) => {
      const current = clarificationAnswers[question.id];
      return Boolean(current?.optionId || current?.answer?.trim());
    });
  const answeredQuestionCount = clarificationQuestions.filter((question) => {
    const current = clarificationAnswers[question.id];
    return Boolean(current?.optionId || current?.answer?.trim());
  }).length;

  const submitClarifications = async () => {
    if (!onAiAssist || !canSubmitClarifications || aiRunning) return;
    setAiError('');
    setAiRunning(true);
    try {
      const answers: AiClarificationAnswer[] = clarificationQuestions.map((question) => {
        const current = clarificationAnswers[question.id] ?? {};
        const option = current.optionId
          ? question.options.find((candidate) => candidate.id === current.optionId)
          : undefined;
        return {
          questionId: question.id,
          question: question.question,
          ...(question.topic ? { topic: question.topic } : {}),
          ...(option ? { optionId: option.id, optionLabel: option.label } : {}),
          ...(current.answer?.trim() ? { answer: current.answer.trim() } : {}),
        };
      });
      applyResult(await onAiAssist(answers));
    } catch (err) {
      setAiError(
        (err as Error)?.message || t('product.aiAssist.failedFallback', 'The AI could not parse this sheet.'),
      );
    } finally {
      setAiRunning(false);
    }
  };

  // Opening the modal can itself be the parse request. The ref guard keeps React 19's development
  // double-invoke from spending two assists.
  const autoRan = useRef(false);
  const runAiRef = useRef(runAi);
  runAiRef.current = runAi;

  useEffect(() => {
    // The deterministic parser never needs an AI key, so only the AI parser is gated on availability.
    const parserReady = parserKind === 'standard' || aiAvailable;
    if (!aiAutoRun || autoRan.current || !onAiAssist || !parserReady) return;
    autoRan.current = true;
    void runAiRef.current();
  }, [aiAutoRun, aiAvailable, onAiAssist, parserKind]);

  /** Re-runs the parse for a different worksheet tab / table area. */
  const switchTarget = async (loader: (() => Promise<SpreadsheetParseResult | null>) | undefined) => {
    if (!loader || aiRunning) return;
    setAiError('');
    setAiRunning(true);
    try {
      applyResult(await loader());
    } catch (err) {
      setAiError((err as Error)?.message || t('product.aiAssist.failedFallback'));
    } finally {
      setAiRunning(false);
    }
  };

  const handleSheetSelect = (name: string) => {
    setActiveSheet(name);
    void switchTarget(onSheetChange ? () => onSheetChange(name) : undefined);
  };

  const handleTableSelect = (id: string) => {
    setActiveTable(id);
    void switchTarget(onTableChange ? () => onTableChange(id) : undefined);
  };

  const handleConfirm = () => {
    if (!aiResult) return;
    onConfirm({
      items: Array.isArray(aiResult.items) ? aiResult.items : [],
      errors: aiResult.errors || [],
      checksum: aiResult.checksum,
      calculation: aiResult.calculation,
      columns: aiResult.columns,
      quoteMeta: aiResult.quoteMeta,
      quoteSections: aiResult.quoteSections,
      scopeItems: aiResult.scopeItems,
      ratesOverrides: aiResult.ratesOverrides,
      projectMeta: aiResult.projectMeta,
      settingsApplied: aiResult.settingsApplied,
      aiMappingData: aiResult,
    });
  };

  const hasMultipleSheets = sheets.length > 1 && Boolean(onSheetChange);
  /** True while the screen shows the deterministic parser's result (or is running it). */
  const deterministic = aiResult
    ? !needsClarification && aiResult.aiApplied === false
    : parserKind === 'standard';
  const hasSubTables = tables.length > 1 && Boolean(onTableChange);
  const previewColumns = (aiResult?.columns ?? []).slice(0, PREVIEW_COLUMN_LIMIT);
  const previewItems = (aiResult?.items ?? []).slice(0, PREVIEW_ROW_LIMIT);
  const calculation = aiResult?.calculation;
  const settingsApplied = Array.isArray(aiResult?.settingsApplied) ? aiResult.settingsApplied : [];
  const canConfirm = Boolean(aiResult) && !aiRunning && !needsClarification && (aiResult?.items?.length ?? 0) > 0;
  const aiLockedByPlan = Boolean(usage) && !usage?.unlimited && (usage?.max ?? 0) <= 0;
  const aiExhausted = Boolean(usage) && !usage?.unlimited && (usage?.remaining ?? 0) <= 0;
  const lockedReason = !aiAvailable
    ? t('product.aiAssist.disabledOnDeployment')
    : aiLockedByPlan
      ? t('product.aiAssist.upgradeHint')
      : aiExhausted
        ? t('product.aiAssist.quotaHint', { max: usage?.max ?? 0 })
        : null;
  const listedTotal = calculation?.listedTotal ?? 0;
  const computedTotal = calculation?.computedTotal ?? 0;
  const hasListedTotal = listedTotal > 0;

  return (
    <AccessibleDialog
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in overflow-y-auto"
      aria-labelledby="column-mapping-title"
      onClose={onCancel}
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-4xl w-full p-6 sm:p-7 border border-slate-200 dark:border-slate-800 max-h-[90vh] flex flex-col my-auto text-slate-900 dark:text-slate-100">
        {/* Modal Header */}
        <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Shuffle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="column-mapping-title" className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
                  {t('product.columnMappingModal.title')}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label={t('core.common.close', 'Close')}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Sheet tab / side-by-side table selectors */}
          {(hasMultipleSheets || hasSubTables) && (
            <div className="mt-4 pt-3.5 border-t border-slate-100/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {hasSubTables && (
                <div className="p-2.5 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-blue-900 dark:text-blue-300 uppercase tracking-wide">
                    {t('product.columnMappingModal.subTableSelect', 'Table Area:')}
                  </span>
                  <select
                    value={activeTable || tables[0]?.id}
                    onChange={(e) => handleTableSelect(e.target.value)}
                    disabled={aiRunning}
                    aria-label={t('product.columnMappingModal.subTableSelect', 'Table Area:')}
                    className="w-full text-xs bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 rounded-xl px-2.5 py-1.5 font-bold text-blue-950 dark:text-blue-200 shadow-xs focus:ring-2 focus:ring-blue-500 focus:outline-none truncate disabled:opacity-60"
                  >
                    {tables.map((table) => (
                      <option key={table.id} value={table.id}>
                        {table.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {hasMultipleSheets && (
                <div className="p-2.5 bg-sky-50/60 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-2xl flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-sky-900 dark:text-sky-300 uppercase tracking-wide">
                    {t('product.columnMappingModal.sheetTab')}
                  </span>
                  <select
                    value={activeSheet}
                    onChange={(e) => handleSheetSelect(e.target.value)}
                    disabled={aiRunning}
                    aria-label={t('product.columnMappingModal.sheetTab')}
                    className="w-full text-xs bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 rounded-xl px-2.5 py-1.5 font-semibold text-sky-950 dark:text-sky-200 shadow-xs focus:ring-2 focus:ring-sky-500 focus:outline-none disabled:opacity-60"
                  >
                    {sheets.map((sheet) => (
                      <option key={sheet} value={sheet}>
                        {sheet}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {/* AI parse status: running, applied, or why it failed */}
        {(aiRunning || aiResult || aiError) && (
          <div
            className={`mt-4 p-3 rounded-xl border text-xs flex items-start gap-2 ${
              aiError
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : aiResult
                  ? needsClarification
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-100'
                    : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-900/60 text-violet-800 dark:text-violet-200'
            }`}
            role="status"
            aria-live="polite"
          >
            {aiRunning ? (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : aiResult ? (
              deterministic ? (
                <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : needsClarification ? (
                <CircleQuestionMark className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              )
            ) : (
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <div className="space-y-0.5 min-w-0">
              <p className="font-semibold">
                {aiRunning
                  ? deterministic
                    ? t('product.standardParser.runningTitle', 'Parsing the sheet')
                    : t('product.aiAssist.runningTitle')
                  : aiResult
                    ? needsClarification
                      ? t('product.columnMappingModal.clarificationTitle', 'A few questions before the estimate is finalized')
                      : deterministic
                        ? t('product.standardParser.appliedTitle', 'Standard parse ready')
                        : t('product.aiAssist.appliedTitle')
                    : deterministic
                      ? t('product.standardParser.failedTitle', 'The sheet could not be parsed')
                      : t('product.aiAssist.failedTitle')}
              </p>
              <p>
                {aiRunning
                  ? deterministic
                    ? t(
                        'product.standardParser.runningBody',
                        'Reading the header row, the sheet\u2019s columns, the line items and the totals with the built-in parser.',
                      )
                    : t('product.aiAssist.runningBody')
                  : aiResult
                    ? needsClarification
                      ? t(
                          'product.columnMappingModal.clarificationHint',
                          'Pick the intended answer for each question, then continue. Your answers are applied to the calculation and pricing settings.',
                        )
                      : t('product.aiAssist.appliedBody', {
                          count: aiResult.itemCount ?? aiResult.items?.length ?? 0,
                        })
                    : aiError}
              </p>
              {aiRunning && (
                <div className="pt-2 space-y-2" data-testid="parse-progress">
                  <div
                    role="progressbar"
                    aria-busy="true"
                    aria-label={
                      deterministic
                        ? t('product.standardParser.runningTitle', 'Parsing the sheet')
                        : t('product.aiAssist.runningTitle')
                    }
                    className="relative h-1.5 w-full overflow-hidden rounded-full bg-current/15"
                  >
                    <span className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-current opacity-70 motion-safe:animate-progress-sweep" />
                  </div>
                  <ol className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {(deterministic ? STANDARD_PROGRESS_STEPS : AI_PROGRESS_STEPS).map(([key, fallback], index) => (
                      <li
                        key={key}
                        className="inline-flex items-center gap-1 text-[11px] font-medium opacity-90 motion-safe:animate-pulse"
                        style={{ animationDelay: `${index * 200}ms` }}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                        {t(key, fallback)}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              {aiResult?.notes && <p className="italic opacity-80">{aiResult.notes}</p>}
              {settingsApplied.length > 0 && (
                <div className="pt-1 flex flex-wrap gap-1">
                  {settingsApplied.map((change) => (
                    <span
                      key={change}
                      className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100/90 dark:bg-emerald-900/60 border border-emerald-300/70 dark:border-emerald-700/70 text-[11px] font-medium text-emerald-900 dark:text-emerald-100"
                    >
                      {change}
                    </span>
                  ))}
                </div>
              )}
              {aiResult && !needsClarification && (
                <p className="font-medium">{t('product.aiAssist.reviewHint')}</p>
              )}
            </div>
          </div>
        )}

        <div className="overflow-y-auto flex-1 my-4 pr-1 space-y-5">
          {lockedReason && !aiResult && (
            <p className="text-xs text-slate-500 dark:text-slate-400">{lockedReason}</p>
          )}

          {/* Selectable clarification questions the AI needs answered before it can finalize */}
          {needsClarification && (
            <div className="space-y-3" data-testid="ai-clarification-panel">
              {clarificationQuestions.length > 1 && (
                <div className="flex items-center justify-between gap-3 px-0.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {t('product.columnMappingModal.clarificationProgress', {
                      answered: answeredQuestionCount,
                      total: clarificationQuestions.length,
                    })}
                  </p>
                  {canSubmitClarifications && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      {t('product.columnMappingModal.clarificationReady', 'Ready to continue')}
                    </span>
                  )}
                </div>
              )}
              {clarificationQuestions.map((question, questionIndex) => {
                const current = clarificationAnswers[question.id] ?? {};
                const questionLabelId = `clarification-question-${question.id}`;
                const answered = Boolean(current.optionId || current.answer?.trim());
                return (
                  <fieldset
                    key={question.id}
                    aria-labelledby={questionLabelId}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-4 sm:p-5 space-y-3 shadow-xs"
                  >
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-600/10 dark:bg-blue-500/20 text-xs font-black text-blue-700 dark:text-blue-300"
                      >
                        {questionIndex + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        {clarificationQuestions.length > 1 && (
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                            {t('product.columnMappingModal.clarificationQuestionLabel', {
                              n: questionIndex + 1,
                              total: clarificationQuestions.length,
                            })}
                          </p>
                        )}
                        <p
                          id={questionLabelId}
                          className="text-sm font-semibold leading-relaxed text-slate-900 dark:text-white"
                        >
                          {question.question}
                        </p>
                      </div>
                      {answered && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
                          <CircleCheck className="h-3 w-3" aria-hidden="true" />
                          {t('product.columnMappingModal.clarificationAnswered', 'Answered')}
                        </span>
                      )}
                    </div>
                    {question.options.length > 0 && (
                      <div className="space-y-2" role="radiogroup" aria-labelledby={questionLabelId}>
                        {question.options.map((option) => {
                          const selected = current.optionId === option.id;
                          return (
                            <label
                              key={option.id}
                              className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs transition ${
                                selected
                                  ? 'border-blue-500 bg-blue-50/80 ring-1 ring-blue-500/40 dark:border-blue-500 dark:bg-blue-950/40'
                                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-800/40 dark:hover:border-slate-600 dark:hover:bg-slate-800/70'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`clarification-${question.id}`}
                                checked={selected}
                                onChange={() =>
                                  handleClarificationChange(question.id, { optionId: option.id })
                                }
                                disabled={aiRunning}
                                className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600"
                              />
                              <span className="min-w-0">
                                <span
                                  className={`block font-semibold ${
                                    selected
                                      ? 'text-blue-950 dark:text-blue-100'
                                      : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {option.label}
                                </span>
                                {option.description && (
                                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                                    {option.description}
                                  </span>
                                )}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                    {question.allowCustom && (
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                        {current.optionId
                          ? t(
                              'product.columnMappingModal.clarificationCustomLabelOptional',
                              'Additional details (optional)',
                            )
                          : t(
                              'product.columnMappingModal.clarificationCustomLabel',
                              'Additional details (required when no option states the intended values)',
                            )}
                        <textarea
                          value={current.answer ?? ''}
                          onChange={(event) =>
                            handleClarificationChange(question.id, { answer: event.target.value })
                          }
                          rows={2}
                          disabled={aiRunning}
                          placeholder={t(
                            'product.columnMappingModal.clarificationCustomPlaceholder',
                            'e.g. rates, percentages, column names or calculation notes',
                          )}
                          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        />
                      </label>
                    )}
                  </fieldset>
                );
              })}
            </div>
          )}

          {/* How the final total was calculated from the sheet's own columns */}
          {!needsClarification && calculation && (
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                {t('product.columnMappingModal.calculationTitle', 'Calculation')}
              </h3>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-3 text-xs flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {calculationModeLabel(calculation, t)}
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  {t('product.columnMappingModal.calculationRows', { count: calculation.lineCount })}
                </span>
                <span className="text-slate-600 dark:text-slate-300">
                  {t('product.columnMappingModal.calculationComputed', 'Computed total')}:{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">{formatCurrency(computedTotal)}</strong>
                </span>
                {hasListedTotal && (
                  <span className="text-slate-600 dark:text-slate-300">
                    {t('product.columnMappingModal.calculationListed', 'Printed total')}:{' '}
                    <strong className="font-mono text-slate-900 dark:text-white">{formatCurrency(listedTotal)}</strong>
                  </span>
                )}
                {hasListedTotal && (
                  <span
                    className={`font-semibold ${
                      calculation.matches
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {calculation.matches
                      ? t('product.columnMappingModal.calculationMatches', 'Matches the printed total')
                      : t('product.columnMappingModal.calculationMismatch', 'Does not match the printed total')}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Preview of the AI's dynamic columns and parsed line items */}
          {previewColumns.length > 0 && previewItems.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
                {t('product.columnMappingModal.livePreviewHeader')}
              </h3>
              <div
                tabIndex={0}
                className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto bg-slate-50 dark:bg-slate-800/40 text-xs"
              >
                <table
                  aria-label={t('product.columnMappingModal.livePreviewHeader')}
                  className="w-full text-left border-collapse"
                >
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800">
                      {previewColumns.map((column) => (
                        <th
                          key={column.key}
                          scope="col"
                          className={`p-2 text-slate-600 dark:text-slate-300 font-semibold whitespace-nowrap ${
                            isNumericColumnType(column.type) ? 'text-right' : 'text-left'
                          }`}
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {previewItems.map((item, index) => (
                      <tr key={String(item.id ?? index)} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        {previewColumns.map((column) => {
                          const value = getColumnCellValue(item, column);
                          const empty = value === null || value === undefined || value === '';
                          return (
                            <td
                              key={column.key}
                              className={`p-2 text-slate-700 dark:text-slate-300 ${
                                isNumericColumnType(column.type)
                                  ? 'text-right font-mono whitespace-nowrap'
                                  : 'truncate max-w-[220px]'
                              }`}
                            >
                              {empty ? '-' : String(value)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
            >
              {t('core.common.cancel')}
            </button>

            {onAiAssist && aiError && !aiRunning && (
              <button
                type="button"
                onClick={() => void runAi()}
                disabled={!deterministic && Boolean(lockedReason)}
                title={!deterministic ? (lockedReason ?? t('product.aiAssist.buttonHint')) : undefined}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/40 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                {deterministic ? (
                  <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {deterministic ? t('product.standardParser.retry', 'Try again') : t('product.aiAssist.button')}
              </button>
            )}

            {onFixWithAi && deterministic && !aiRunning && (aiResult || aiError) && (
              <button
                type="button"
                onClick={() => void runFixWithAi()}
                disabled={Boolean(lockedReason)}
                title={lockedReason ?? t('product.aiAssist.buttonHint')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/40 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {t('product.aiAssist.button')}
              </button>
            )}

            {aiRunning && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                {deterministic
                  ? t('product.standardParser.runningChip', 'Parsing\u2026')
                  : t('product.aiAssist.runningChip')}
              </span>
            )}
          </div>

          {needsClarification ? (
            <button
              type="button"
              onClick={() => void submitClarifications()}
              disabled={!canSubmitClarifications || aiRunning}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
            >
              {aiRunning && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              {t('product.columnMappingModal.clarificationSubmit', 'Continue with answers')}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!canConfirm}
              className="px-6 py-2.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('product.columnMappingModal.confirmImportTakeoff')}
            </button>
          )}
        </div>
      </div>
    </AccessibleDialog>
  );
}