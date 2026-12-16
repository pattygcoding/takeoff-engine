import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Shuffle, X, Sparkles, Loader2, Lock } from 'lucide-react';
import {
  getTargetFields,
  normalizeRowsWithMapping,
  saveVendorPreset,
  deleteVendorPreset,
  getSavedVendorPresets,
  extractHeadersAndRowsAtHeaderRow,
} from '@/product/lib/csv';
import { customColumnsOf } from '@/product/lib/takeoffColumns';
import { useTranslation } from '@/core/components/context/I18nContext';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';
import type {
  AiAssistResult,
  AiAssistUsage,
  AiProjectMeta,
  ColumnDefinition,
  QuoteMetadata,
  QuoteSections,
  Rates,
  ScopeItem,
  TakeoffItem,
} from '@/types/models';
import { useModal } from '@/core/components/context/ModalContext';

/** Badge styling for a mapping-confidence score. */
function confidenceBadgeClass(confidence: number): string {
  if (confidence >= 0.95) return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800';
  if (confidence >= 0.8) return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800';
  return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800';
}

/** Select styling for a mapping field: already mapped, required but unmapped, or optional. */
function columnSelectClass(isMapped: boolean, isRequired: boolean): string {
  if (isMapped) return 'border-blue-300 dark:border-blue-600 font-semibold text-blue-900 dark:text-blue-200';
  if (isRequired) return 'border-amber-300 dark:border-amber-600 text-amber-900 dark:text-amber-300';
  return 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400';
}

export default function ColumnMappingModal({
  headers: initialHeaders,
  rawRows: initialRawRows,
  columns: initialColumns = [],
  initialMapping,
  matchConfidences: initialMatchConfidences = {},
  overallConfidence: initialOverallConfidence = 0,
  sampleMatrix = [],
  initialHeaderRowIndex = 0,
  sheetNames = [],
  activeSheetName = '',
  subTables = [],
  activeTableId = null,
  aiAvailable = false,
  aiUsage = null,
  aiAutoRun = false,
  onAiAssist,
  onSheetChange,
  onTableChange,
  onConfirm,
  onCancel,
}: Readonly<{
  headers?: string[];
  rawRows?: Array<Record<string, string>>;
  /** Passthrough column schema carried from the parse, so renames/types survive a confirm. */
  columns?: ColumnDefinition[];
  initialMapping?: Record<string, string | number>;
  matchConfidences?: Record<string, number>;
  overallConfidence?: number;
  sampleMatrix?: string[][];
  initialHeaderRowIndex?: number;
  sheetNames?: string[];
  activeSheetName?: string;
  subTables?: Array<{ id: string; label: string }>;
  activeTableId?: string | null;
  /** True when this deployment can offer the AI fallback at all (an OpenRouter key is configured). */
  aiAvailable?: boolean;
  /** The signed-in user's monthly allowance; `max: 0` means their plan does not include the feature. */
  aiUsage?: AiAssistUsage | null;
  /**
   * Runs the assist as soon as the modal opens. Used by Step 2's "Remap Using AI", where opening the
   * modal *is* the request to remap.
   */
  aiAutoRun?: boolean;
  /** Runs the AI mapping for the uploaded file. Omit to hide the fallback entirely. */
  onAiAssist?: () => Promise<AiAssistResult | null>;
  onSheetChange?: (name: string) => void;
  onTableChange?: (tableId: string) => void;
  onConfirm: (data: {
    items?: TakeoffItem[];
    errors?: string[];
    checksum?: Record<string, unknown>;
    detectedLaborMode?: string;
    /** Refreshed column schema (canonical + passthrough) for the confirmed mapping. */
    columns?: ColumnDefinition[];
    /**
     * Quote metadata the AI assist read from the sheet. The confirm step re-normalizes the rows, which
     * cannot rediscover the cover block or the stacked sections, so they are carried through from the
     * assist result when one ran.
     */
    quoteMeta?: QuoteMetadata;
    quoteSections?: QuoteSections;
    scopeItems?: ScopeItem[];
    listedQuoteTotal?: number;
    pricedColumnBasis?: 'unit' | 'line_total';
    ratesOverrides?: Partial<Rates>;
    projectMeta?: AiProjectMeta;
    settingsApplied?: string[];
    aiMappingData?: AiAssistResult;
  }) => void;
  onCancel: () => void;
}>) {
  const { t } = useTranslation();
  const { showConfirm } = useModal();
  const targetFields = useMemo(() => getTargetFields(t), [t]);

  const [headerRowIndex, setHeaderRowIndex] = useState(initialHeaderRowIndex);
  const [currentHeaders, setCurrentHeaders] = useState<string[]>(initialHeaders || []);
  const [currentRawRows, setCurrentRawRows] = useState<Array<Record<string, string>>>(initialRawRows || []);
  const [currentSampleMatrix, setCurrentSampleMatrix] = useState<string[][]>(sampleMatrix || []);
  const [mapping, setMapping] = useState<Record<string, string | undefined>>(
    { ...initialMapping } as Record<string, string | undefined>,
  );
  const [matchConfidences, setMatchConfidences] = useState<Record<string, number>>({ ...initialMatchConfidences });
  const [overallConfidence, setOverallConfidence] = useState(initialOverallConfidence);
  const [validationError, setValidationError] = useState('');
  const [presetName, setPresetName] = useState('');
  const [showPresetSaved, setShowPresetSaved] = useState(false);
  const [savedPresets, setSavedPresets] = useState(() => getSavedVendorPresets());

  // AI fallback: rescues columns, rows, and full workspace settings, and a human still confirms.
  const [aiRunning, setAiRunning] = useState(false);
  const [aiApplied, setAiApplied] = useState<{
    confidence: number;
    notes: string;
    itemCount: number;
    settingsApplied: string[];
  } | null>(null);
  /** The full assist payload, kept so rescued items, columns, and quote metadata survive confirm. */
  const [aiResult, setAiResult] = useState<AiAssistResult | null>(null);
  /** Tracks whether the user manually altered any column select or preset after AI rescue ran. */
  const [userEditedAfterAi, setUserEditedAfterAi] = useState(false);
  const [aiError, setAiError] = useState('');
  // Seeded from the prop, then replaced by whatever the backend returns for the assist we just spent.
  // The prop is re-read too: UploadStep fetches the allowance when it opens this modal, which lands
  // after the first render.
  const [aiUsageState, setAiUsageState] = useState<AiAssistUsage | null>(aiUsage ?? null);
  const usage = aiUsageState ?? aiUsage;

  /** Only lock when we positively know the plan excludes the feature or the allowance is spent. */
  const aiBlockedByPlan = Boolean(usage) && !usage?.unlimited && (usage?.max ?? 0) <= 0;
  const aiExhausted = Boolean(usage) && !usage?.unlimited && (usage?.remaining ?? 0) <= 0;
  const aiLocked = aiBlockedByPlan || aiExhausted || !aiAvailable;
  const showAiButton = Boolean(onAiAssist) && !aiRunning;

  /** Why the fallback cannot run, most specific reason first. */
  const aiDisabledHint = !aiAvailable
    ? t('product.aiAssist.disabledOnDeployment')
    : aiBlockedByPlan
      ? t('product.aiAssist.upgradeHint')
      : aiExhausted
        ? t('product.aiAssist.quotaHint', { max: usage?.max ?? 0 })
        : t('product.aiAssist.buttonHint');

  const handleAiAssist = async () => {
    if (!onAiAssist || aiRunning) return;
    setAiError('');
    setAiApplied(null);
    setValidationError('');
    setAiRunning(true);

    try {
      const result = await onAiAssist();
      if (!result) return;

      // One batched update, so the header row, preview grid and selects never disagree.
      setHeaderRowIndex(result.headerRowIndex);
      setCurrentHeaders(result.headers || []);
      setCurrentRawRows(result.rawRows || []);
      if (result.sampleMatrix || result.rawMatrix) {
        setCurrentSampleMatrix(result.sampleMatrix || result.rawMatrix || []);
      }
      setMapping(result.mapping || {});
      setMatchConfidences(result.matchConfidences || {});
      setOverallConfidence(result.confidence ?? 0);
      setUserEditedAfterAi(false);
      setAiApplied({
        confidence: result.confidence ?? 0,
        notes: result.notes || '',
        itemCount: result.itemCount ?? 0,
        settingsApplied: Array.isArray(result.settingsApplied) ? result.settingsApplied : [],
      });
      setAiResult(result);
      if (result.usage) setAiUsageState(result.usage);
    } catch (err) {
      setAiError((err as Error)?.message || t('product.aiAssist.failedFallback'));
    } finally {
      setAiRunning(false);
    }
  };

  // Step 2's "Remap Using AI" opens the modal *as* the request, so run once on open. The ref guard
  // keeps React 19's development double-invoke from spending two assists.
  const aiAutoRan = useRef(false);
  const runAiAssist = useRef(handleAiAssist);
  runAiAssist.current = handleAiAssist;

  useEffect(() => {
    if (!aiAutoRun || aiAutoRan.current || !onAiAssist) return;
    if (!aiAvailable) return;
    aiAutoRan.current = true;
    void runAiAssist.current();
  }, [aiAutoRun, aiAvailable, onAiAssist]);

  // Allow choosing header row among available matrix rows (up to 30 rows)
  const activeMatrix = currentSampleMatrix.length > 0 ? currentSampleMatrix : sampleMatrix;
  const maxHeaderOptions = Math.min(activeMatrix?.length || 1, 30);
  const headerRowOptions = Array.from({ length: maxHeaderOptions }, (_, i) => i);

  const handleHeaderRowChange = async (newRowIndex: string | number) => {
    const rIdx = Number(newRowIndex);
    setHeaderRowIndex(rIdx);
    // A different header row invalidates the assist's cover block and stacked sections.
    setAiApplied(null);
    setAiResult(null);
    setUserEditedAfterAi(true);

    if (activeMatrix && activeMatrix.length > 0) {
      const { headers: newHeaders, rows: newRows, mapping: newAutoMapping, matchConfidences: newConfidences, confidence: newOverallConf } =
        await extractHeadersAndRowsAtHeaderRow(activeMatrix, rIdx);
      setCurrentHeaders(newHeaders || []);
      setCurrentRawRows(newRows || []);

      if (newAutoMapping) {
        setMapping(newAutoMapping);
      }
      if (newConfidences) {
        setMatchConfidences(newConfidences);
      }
      if (newOverallConf !== undefined) {
        setOverallConfidence(newOverallConf);
      }
    }
  };

  const handleChange = (targetKey: string, selectedCol: string) => {
    setUserEditedAfterAi(true);
    setMapping((prev) => ({
      ...prev,
      [targetKey]: selectedCol || undefined,
    }));
  };

  const handleApplyPreset = (name: string) => {
    if (savedPresets[name]) {
      setUserEditedAfterAi(true);
      setMapping((prev) => ({ ...prev, ...savedPresets[name] }));
    }
  };

  const handleDeletePreset = async (name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const confirmed = await showConfirm({
      title: t('product.columnMappingModal.deletePresetTitle', 'Delete Preset'),
      message: t('product.columnMappingModal.deletePresetMessage', 'Are you sure you want to delete this preset?'),
      confirmText: t('product.columnMappingModal.deletePresetConfirm', 'Delete'),
      confirmVariant: 'danger',
    });
    if (!confirmed) return;
    deleteVendorPreset(name);
    setSavedPresets(getSavedVendorPresets());
  };

  const handleSavePreset = () => {
    if (!presetName.trim()) return;
    saveVendorPreset(presetName.trim(), mapping);
    setSavedPresets(getSavedVendorPresets());
    setShowPresetSaved(true);
    setTimeout(() => setShowPresetSaved(false), 2500);
  };

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    // Verify all required fields have a selection
    const missing = targetFields.filter((f) => f.required && !mapping[f.key]);
    if (missing.length > 0) {
      setValidationError(
        t('product.columnMappingModal.validationErrorRequired', { fields: missing.map((m) => m.label).join(', ') })
      );
      return;
    }

    // When the user confirms an unmodified AI rescue directly, preserve the backend's exact rescued
    // items, columns, checksum, multi-region rows, and quote metadata without clobbering them.
    if (aiResult && !userEditedAfterAi && Array.isArray(aiResult.items) && aiResult.items.length > 0) {
      onConfirm({
        items: aiResult.items,
        errors: aiResult.errors || [],
        checksum: aiResult.checksum,
        detectedLaborMode: aiResult.detectedLaborMode,
        columns:
          Array.isArray(aiResult.columns) && aiResult.columns.length > 0 ? aiResult.columns : initialColumns,
        quoteMeta: aiResult.quoteMeta,
        quoteSections: aiResult.quoteSections,
        scopeItems: aiResult.scopeItems,
        listedQuoteTotal: aiResult.listedQuoteTotal,
        pricedColumnBasis: aiResult.pricedColumnBasis,
        ratesOverrides: aiResult.ratesOverrides,
        projectMeta: aiResult.projectMeta,
        settingsApplied: aiResult.settingsApplied,
        aiMappingData: aiResult,
      });
      return;
    }

    const baseColumns =
      Array.isArray(aiResult?.columns) && aiResult.columns.length > 0 ? aiResult.columns : initialColumns;

    const {
      items = [],
      errors = [],
      checksum,
      detectedLaborMode,
      columns: normalizedColumns,
    } = await normalizeRowsWithMapping(
      currentRawRows,
      mapping,
      null,
      currentHeaders,
      customColumnsOf(baseColumns),
      {
        defaultSystem: aiResult?.defaultSystem ?? null,
        pricedColumnBasis: aiResult?.pricedColumnBasis ?? null,
        listedQuoteTotal: aiResult?.listedQuoteTotal ?? null,
      },
    );
    if (items.length === 0 && errors.length > 0) {
      setValidationError(t('product.columnMappingModal.validationErrorParsing', { error: errors[0] }));
      return;
    }

    onConfirm({
      items,
      errors,
      checksum,
      detectedLaborMode,
      columns: Array.isArray(normalizedColumns) && normalizedColumns.length > 0 ? normalizedColumns : baseColumns,
      quoteMeta: aiResult?.quoteMeta,
      quoteSections: aiResult?.quoteSections,
      scopeItems: aiResult?.scopeItems,
      listedQuoteTotal: aiResult?.listedQuoteTotal,
      pricedColumnBasis: aiResult?.pricedColumnBasis,
      ratesOverrides: aiResult?.ratesOverrides,
      projectMeta: aiResult?.projectMeta,
      settingsApplied: aiResult?.settingsApplied,
      ...(aiResult ? { aiMappingData: { ...aiResult, headers: currentHeaders, rawRows: currentRawRows, mapping: mapping as Record<string, string> } } : {}),
    });
  };

  // Compute live 5-row preview with current mapping
  const previewRows = (currentRawRows || []).slice(0, 5);

  const hasRowSelector = activeMatrix && activeMatrix.length > 1;
  const hasSubTables = subTables.length > 1 && onTableChange;
  const hasMultipleSheets = sheetNames.length > 1 && onSheetChange;
  const hasConfigurationBar = hasRowSelector || hasSubTables || hasMultipleSheets;

  return (
    <AccessibleDialog
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in overflow-y-auto"
      aria-labelledby="column-mapping-title"
      onClose={onCancel}
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-3xl w-full p-6 sm:p-7 border border-slate-200 dark:border-slate-800 max-h-[90vh] flex flex-col my-auto text-slate-900 dark:text-slate-100">
        {/* Modal Header */}
        <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Shuffle className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="column-mapping-title" className="text-lg font-bold text-slate-900 dark:text-white leading-snug">{t('product.columnMappingModal.title')}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('product.columnMappingModal.confidenceLabel')} <strong className="text-blue-600 dark:text-blue-400 font-semibold">{Math.round(overallConfidence * 100)}%</strong>. {t('product.columnMappingModal.confirmOrRemap')}
                </p>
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

          {/* Configuration Controls Below Title: Distinct styling for Header Row vs Table Area vs Sheet Tab */}
          {hasConfigurationBar && (
            <div className="mt-4 pt-3.5 border-t border-slate-100/80 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. Header Row Selector (Clean Neutral Slate card) */}
              {hasRowSelector && (
                <div className={`p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl flex flex-col gap-1.5 ${!hasSubTables ? 'sm:col-span-2' : ''}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wide flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                      {t('product.columnMappingModal.headerRowLabel', 'Headers start on Row:')}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-500 font-medium">Row selection</span>
                  </div>
                  <select
                    value={headerRowIndex}
                    onChange={(e) => handleHeaderRowChange(e.target.value)}
                    aria-label={t('product.columnMappingModal.headerRowLabel', 'Headers start on Row:')}
                    className="w-full text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-200 shadow-xs focus:ring-2 focus:ring-slate-400 focus:outline-none"
                  >
                    {headerRowOptions.map((r) => {
                      const previewText = (activeMatrix[r] || [])
                        .filter(Boolean)
                        .slice(0, 3)
                        .join(', ');
                      return (
                        <option key={r} value={r}>
                          {t('product.columnMappingModal.headerRowOption', { row: r + 1 })} {previewText ? `(${previewText.slice(0, 24)}...)` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              {/* 2. Side-by-Side Table Area Selector (Distinct Vibrant Indigo Theme) */}
              {hasSubTables && (
                <div className="p-2.5 bg-blue-50/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-2xl flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-blue-900 dark:text-blue-300 uppercase tracking-wide flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                      {t('product.columnMappingModal.subTableSelect', 'Table Area:')}
                    </span>
                    <span className="text-[10px] text-blue-500 dark:text-blue-400 font-semibold bg-blue-100/80 dark:bg-blue-900/60 px-1.5 py-0.2 rounded-md">
                      Multi-table detected
                    </span>
                  </div>
                  <select
                    value={activeTableId || subTables[0]?.id}
                    onChange={(e) => onTableChange(e.target.value)}
                    aria-label={t('product.columnMappingModal.subTableSelect', 'Table Area:')}
                    className="w-full text-xs bg-white dark:bg-slate-800 border border-blue-300 dark:border-blue-700 rounded-xl px-2.5 py-1.5 font-bold text-blue-950 dark:text-blue-200 shadow-xs focus:ring-2 focus:ring-blue-500 focus:outline-none truncate"
                  >
                    {subTables.map((tb) => (
                      <option key={tb.id} value={tb.id}>
                        {tb.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* 3. Multi-sheet Workbook Tab (if present) */}
              {hasMultipleSheets && (
                <div className="p-2.5 bg-sky-50/60 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-2xl flex flex-col gap-1.5 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-sky-900 dark:text-sky-300 uppercase tracking-wide flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-sky-500"></span>
                      {t('product.columnMappingModal.sheetTab')}
                    </span>
                  </div>
                  <select
                    value={activeSheetName}
                    onChange={(e) => onSheetChange(e.target.value)}
                    aria-label={t('product.columnMappingModal.sheetTab')}
                    className="w-full text-xs bg-white dark:bg-slate-800 border border-sky-300 dark:border-sky-700 rounded-xl px-2.5 py-1.5 font-semibold text-sky-950 dark:text-sky-200 shadow-xs focus:ring-2 focus:ring-sky-500 focus:outline-none"
                  >
                    {sheetNames.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>

        {validationError && (
          <div className="mt-4 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs rounded-xl flex items-center gap-1.5">
            <X className="w-3.5 h-3.5 shrink-0" /> {validationError}
          </div>
        )}

        {/* AI fallback status: running, applied, or why it could not run */}
        {(aiRunning || aiApplied || aiError) && (
          <div
            className={`mt-4 p-3 rounded-xl border text-xs flex items-start gap-2 ${
              aiError
                ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                : aiApplied
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-200'
                  : 'bg-violet-50 dark:bg-violet-950/40 border-violet-200 dark:border-violet-900/60 text-violet-800 dark:text-violet-200'
            }`}
            role="status"
            aria-live="polite"
          >
            {aiRunning ? (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : aiApplied ? (
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <X className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <div className="space-y-0.5">
              <p className="font-semibold">
                {aiRunning
                  ? t('product.aiAssist.runningTitle')
                  : aiApplied
                    ? t('product.aiAssist.appliedTitle')
                    : t('product.aiAssist.failedTitle')}
              </p>
              <p>
                {aiRunning
                  ? t('product.aiAssist.runningBody')
                  : aiApplied
                    ? t('product.aiAssist.appliedBody', {
                        count: aiApplied.itemCount,
                        confidence: Math.round(aiApplied.confidence * 100),
                      })
                    : aiError}
              </p>
              {aiApplied?.notes && <p className="italic opacity-80">{aiApplied.notes}</p>}
              {aiApplied && aiApplied.settingsApplied.length > 0 && (
                <div className="pt-1 flex flex-wrap gap-1">
                  {aiApplied.settingsApplied.map((change) => (
                    <span
                      key={change}
                      className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100/90 dark:bg-emerald-900/60 border border-emerald-300/70 dark:border-emerald-700/70 text-[11px] font-medium text-emerald-900 dark:text-emerald-100"
                    >
                      {change}
                    </span>
                  ))}
                </div>
              )}
              {aiApplied && (
                <p className="font-medium">{t('product.aiAssist.reviewHint')}</p>
              )}
            </div>
          </div>
        )}

        <div className="overflow-y-auto flex-1 my-4 pr-1 space-y-6">
          {/* Presets Bar */}
          {Object.keys(savedPresets).length > 0 && (
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl flex items-center gap-2 flex-wrap text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-300 mr-1">{t('product.columnMappingModal.savedPresets')}</span>
              {Object.keys(savedPresets).map((presetKey) => (
                <div
                  key={presetKey}
                  className="inline-flex items-center rounded-xl bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 shadow-2xs hover:border-blue-300 dark:hover:border-blue-600 transition-colors group overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(presetKey)}
                    className="pl-2.5 pr-1.5 py-1 text-slate-700 dark:text-slate-200 group-hover:text-blue-700 dark:group-hover:text-blue-400 font-medium text-[11px] transition-colors cursor-pointer"
                  >
                    {presetKey}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeletePreset(presetKey, e)}
                    title={t('product.columnMappingModal.deletePreset', 'Delete preset')}
                    aria-label={`Delete preset ${presetKey}`}
                    className="pr-2 pl-1 py-1 text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors text-xs font-bold leading-none border-l border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Column Mapping Selectors */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {targetFields.map((field) => {
              const confidence = matchConfidences[field.key];
              return (
                <div
                  key={field.key}
                  className="p-3 bg-slate-50/50 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition"
                >
                  <div className="flex-1 min-w-[200px]">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                        {field.label} {field.required && <span className="text-red-500">*</span>}
                      </span>
                      {confidence !== undefined && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-mono font-medium ${confidenceBadgeClass(confidence)}`}
                        >
                          {t('product.columnMappingModal.matchConfidence', { confidence: Math.round(confidence * 100) })}
                        </span>
                      )}
                    </div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-500">
                      {field.description || (field.required ? 'Required column' : 'Optional')}
                    </span>
                  </div>

                  <div className="w-64">
                    <select
                      value={mapping[field.key] || ''}
                      onChange={(e) => handleChange(field.key, e.target.value)}
                      aria-label={field.label}
                      className={`w-full px-3 py-1.5 text-xs bg-white dark:bg-slate-800 border rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none cursor-pointer ${columnSelectClass(Boolean(mapping[field.key]), Boolean(field.required))}`}
                    >
                      <option value="">{t('product.columnMappingModal.selectFileColumn')}</option>
                      {currentHeaders.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live Data Preview Table (5 rows) */}
          {previewRows.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">{t('product.columnMappingModal.livePreviewHeader')}</h3>
              <div tabIndex={0} className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto bg-slate-50 dark:bg-slate-800/40 text-xs">
                <table aria-label={t('product.columnMappingModal.livePreviewHeader')} className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-800">
                      <th scope="col" className="p-2 text-slate-600 dark:text-slate-300 font-semibold">{t('product.columnMappingModal.tableHeaderSystem')}</th>
                      <th scope="col" className="p-2 text-slate-600 dark:text-slate-300 font-semibold">{t('product.columnMappingModal.tableHeaderDescription')}</th>
                      <th scope="col" className="p-2 text-slate-600 dark:text-slate-300 font-semibold">{t('product.columnMappingModal.tableHeaderSizeSpec')}</th>
                      <th scope="col" className="p-2 text-slate-600 dark:text-slate-300 font-semibold">{t('product.columnMappingModal.tableHeaderQuantity')}</th>
                      <th scope="col" className="p-2 text-slate-600 dark:text-slate-300 font-semibold">{t('product.columnMappingModal.tableHeaderUnit')}</th>
                      <th scope="col" className="p-2 text-slate-600 dark:text-slate-300 font-semibold">{t('product.columnMappingModal.tableHeaderDepth')}</th>
                      <th scope="col" className="p-2 text-slate-600 dark:text-slate-300 font-semibold">{t('product.columnMappingModal.tableHeaderMaterialCost', 'Mat $/Unit')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800 bg-white dark:bg-slate-900">
                    {previewRows.map((row) => (
                      <tr key={Object.values(row).join('|')} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50">
                        <td className="p-2 text-slate-700 dark:text-slate-300 font-mono text-[11px] truncate max-w-[120px]">
                          {mapping.system ? String(row[mapping.system] ?? '-') : '-'}
                        </td>
                        <td className="p-2 text-slate-700 dark:text-slate-300 font-medium truncate max-w-[180px]">
                          {mapping.item_description ? String(row[mapping.item_description] ?? '-') : '-'}
                        </td>
                        <td className="p-2 text-slate-600 dark:text-slate-400 text-[11px] truncate max-w-[120px]">
                          {mapping.size_spec ? String(row[mapping.size_spec] ?? '-') : '-'}
                        </td>
                        <td className="p-2 text-slate-900 dark:text-white font-bold font-mono">
                          {mapping.quantity ? String(row[mapping.quantity] ?? '-') : '-'}
                        </td>
                        <td className="p-2 text-slate-600 dark:text-slate-400 text-[11px]">
                          {mapping.unit ? String(row[mapping.unit] ?? '-') : '-'}
                        </td>
                        <td className="p-2 text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                          {mapping.avg_depth_ft ? String(row[mapping.avg_depth_ft] ?? '0') : '0'}
                        </td>
                        <td className="p-2 text-slate-700 dark:text-slate-300 font-mono text-[11px]">
                          {mapping.material_cost_per_unit ? String(row[mapping.material_cost_per_unit] ?? '$0.00') : '$0.00'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Preset Save Section */}
          <div className="flex items-center gap-2 pt-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-medium">{t('product.columnMappingModal.saveAsVendorPreset')}</span>
            <input
              type="text"
              placeholder={t('product.columnMappingModal.presetPlaceholder')}
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              aria-label={t('product.columnMappingModal.saveAsVendorPreset')}
              className="px-2.5 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-1 focus:ring-blue-500 outline-none w-44"
            />
            <button
              type="button"
              onClick={handleSavePreset}
              className="px-2.5 py-1 text-xs bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold rounded-lg transition cursor-pointer"
            >
              {t('product.columnMappingModal.savePreset')}
            </button>
            {showPresetSaved && (
              <span role="status" className="text-emerald-600 dark:text-emerald-400 font-medium text-[11px]">{t('product.columnMappingModal.presetSaved')}</span>
            )}
          </div>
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

            {showAiButton && (
              <button
                type="button"
                onClick={handleAiAssist}
                disabled={aiLocked}
                title={aiDisabledHint}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border border-violet-300 dark:border-violet-700 text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/40 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
              >
                {aiLocked ? (
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                {t('product.aiAssist.button')}
                {usage && !usage.unlimited && (
                  <span className="font-mono text-[10px] opacity-75">
                    {usage.used}/{usage.max}
                  </span>
                )}
              </button>
            )}

            {aiRunning && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-violet-700 dark:text-violet-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                {t('product.aiAssist.runningChip')}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleApply}
            className="px-6 py-2.5 text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs transition cursor-pointer"
          >
            {t('product.columnMappingModal.confirmImportTakeoff')}
          </button>
        </div>
      </div>
    </AccessibleDialog>
  );
}
