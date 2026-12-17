import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, Download, FileSpreadsheet, PenLine, Sparkles, Table2 } from 'lucide-react';
import {
  createBlankItem,
  downloadSampleCsv,
  downloadSampleExcel,
  requestAiMapping,
} from '@/product/lib/csv';
import { useTranslation } from '@/core/components/context/I18nContext';
import ColumnMappingModal from './ColumnMappingModal';
import ImportMethodChooser from './ImportMethodChooser';
import { useAiAssist } from '@/product/lib/useAiAssist';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';
import type { ImportMode } from './ImportMethodChooser';
import type { TakeoffFileLike } from '@/product/lib/csv';
import type {
  AiAssistResult,
  AiProjectMeta,
  ColumnDefinition,
  ImportContext,
  QuoteMetadata,
  QuoteSections,
  Rates,
  ScopeItem,
  TakeoffItem,
} from '@/types/models';

export default function UploadStep({
  onItemsParsed,
  currentRates,
}: Readonly<{
  onItemsParsed: (items: TakeoffItem[], options: ImportContext) => void;
  /** Active workspace pricing/rate settings so the AI can audit & override them from the sheet. */
  currentRates?: Rates;
}>) {
  const { t } = useTranslation();
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  // There is no deterministic parser: spreadsheets arrive through the AI parser only (plus manual
  // entry). Selecting a file opens the review modal as the AI request.
  const [mode, setMode] = useState<ImportMode>('ai');
  const [modalOpen, setModalOpen] = useState(false);
  // Opening the review modal *as* the AI request, so it runs the parse on mount.
  const [aiAutoRun, setAiAutoRun] = useState(false);
  const [currentUploadedFile, setCurrentUploadedFile] = useState<TakeoffFileLike | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const ai = useAiAssist();

  const aiPlanMissing = Boolean(ai.usage) && !ai.usage?.unlimited && (ai.usage?.max ?? 0) <= 0;
  const aiSpent = Boolean(ai.usage) && !ai.usage?.unlimited && (ai.usage?.remaining ?? 0) <= 0;
  /** Why the AI import cannot run, most specific reason first; null when it is usable. */
  const aiReason = !ai.enabled && ai.loaded
    ? t('product.aiAssist.disabledOnDeployment')
    : aiPlanMissing
      ? t('product.aiAssist.upgradeHint')
      : aiSpent
        ? t('product.aiAssist.quotaHint', { max: ai.usage?.max ?? 0 })
        : null;
  const aiAvailable = aiReason === null;
  const aiAllowanceLabel = ai.usage
    ? ai.usage.unlimited
      ? t('product.uploadStep.aiAllowanceUnlimited', 'Unlimited AI imports')
      : t('product.uploadStep.aiAllowance', {
          remaining: ai.usage.remaining ?? 0,
          max: ai.usage.max,
        })
    : null;

  /**
   * Runs the AI parser for the uploaded file and returns its result. Sheet/table switches pass an
   * explicit selection so the server focuses on that target and skips auto tab-switching.
   */
  const fetchAiMapping = async ({
    sheetName = null,
    tableId = null,
    explicitSheet = false,
    explicitTable = false,
  }: {
    sheetName?: string | null;
    tableId?: string | null;
    explicitSheet?: boolean;
    explicitTable?: boolean;
  } = {}): Promise<AiAssistResult | null> => {
    const file = currentUploadedFile;
    if (!file) return null;
    try {
      const contextPayload =
        explicitSheet || explicitTable || currentRates
          ? {
              ...(explicitSheet ? { explicitSheetSelection: true } : {}),
              ...(explicitTable ? { explicitTableSelection: true } : {}),
              ...(currentRates ? { currentRates } : {}),
            }
          : null;
      const result = await requestAiMapping(
        file,
        explicitSheet ? sheetName : null,
        explicitTable ? tableId : null,
        contextPayload,
      );
      ai.recordUsage(result.usage);
      return result;
    } catch (err) {
      void ai.refresh();
      throw err;
    }
  };

  const guard = useSingleFlight();
  const handleFile = guard('parse', async (file: TakeoffFileLike | null) => {
    if (!file || mode === 'manual') return;
    setFileName(file.name || '');
    setCurrentUploadedFile(file);
    // Opening the review modal *is* the AI request; the modal runs the parse on mount.
    setModalOpen(true);
    setAiAutoRun(true);
  });

  /** Re-runs the AI parse on a different worksheet tab (explicit selection). */
  const handleSheetChange = (sheetName: string): Promise<AiAssistResult | null> =>
    fetchAiMapping({ sheetName, explicitSheet: true });

  /** Re-runs the AI parse on a different side-by-side table area. */
  const handleTableChange = (tableId: string): Promise<AiAssistResult | null> =>
    fetchAiMapping({ tableId, explicitTable: true });

  const handleMappingConfirm = ({
    items,
    detectedLaborMode,
    columns,
    quoteMeta,
    quoteSections,
    scopeItems,
    listedQuoteTotal,
    pricedColumnBasis,
    ratesOverrides,
    projectMeta,
    settingsApplied,
    aiMappingData,
  }: {
    items?: TakeoffItem[];
    detectedLaborMode?: string;
    columns?: ColumnDefinition[];
    quoteMeta?: QuoteMetadata;
    quoteSections?: QuoteSections;
    scopeItems?: ScopeItem[];
    listedQuoteTotal?: number;
    pricedColumnBasis?: 'unit' | 'line_total';
    ratesOverrides?: Partial<Rates>;
    projectMeta?: AiProjectMeta;
    settingsApplied?: string[];
    aiMappingData?: AiAssistResult;
  }) => {
    setModalOpen(false);
    setAiAutoRun(false);
    const resolvedQuoteMeta = quoteMeta ?? aiMappingData?.quoteMeta;
    const resolvedQuoteSections = quoteSections ?? aiMappingData?.quoteSections;
    const resolvedScopeItems = scopeItems ?? aiMappingData?.scopeItems;
    const resolvedRatesOverrides = ratesOverrides ?? aiMappingData?.ratesOverrides;
    const resolvedProjectMeta = projectMeta ?? aiMappingData?.projectMeta;
    const resolvedSettingsApplied = settingsApplied ?? aiMappingData?.settingsApplied;
    if (items && items.length > 0) {
      onItemsParsed(items, {
        detectedLaborMode,
        file: currentUploadedFile,
        mappingData: {
          ...(aiMappingData ?? {}),
          ...(resolvedQuoteMeta ? { quoteMeta: resolvedQuoteMeta } : {}),
          ...(resolvedQuoteSections ? { quoteSections: resolvedQuoteSections } : {}),
          ...(resolvedScopeItems ? { scopeItems: resolvedScopeItems } : {}),
          ...(listedQuoteTotal !== undefined ? { listedQuoteTotal } : {}),
          ...(pricedColumnBasis ? { pricedColumnBasis } : {}),
        },
        columns: columns ?? aiMappingData?.columns,
        quoteMeta: resolvedQuoteMeta,
        quoteSections: resolvedQuoteSections,
        scopeItems: resolvedScopeItems,
        ...(resolvedRatesOverrides ? { ratesOverrides: resolvedRatesOverrides } : {}),
        ...(resolvedProjectMeta ? { projectMeta: resolvedProjectMeta } : {}),
        ...(resolvedSettingsApplied ? { settingsApplied: resolvedSettingsApplied } : {}),
      });
    }
  };

  /** Manual entry: skip the file entirely and land on step 2 with one empty row to type into. */
  const handleStartManual = () => {
    onItemsParsed([createBlankItem()], {});
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleFile(file);
  };

  /**
   * The upload target. It is handed to ImportMethodChooser and renders inside the AI panel; the
   * selected file is parsed with the AI parser (the only spreadsheet parser).
   */
  const dropzone = mode === 'manual' ? null : (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={onDrop}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        inputRef.current?.click();
      }}
      className={`cursor-pointer rounded-xl border-2 border-dashed px-4 py-7 text-center transition duration-200 ${
        isDragging
          ? 'border-violet-500 bg-violet-100/70 dark:border-violet-400 dark:bg-violet-900/40'
          : 'border-violet-300/90 bg-white/70 hover:border-violet-400 hover:bg-white dark:border-violet-700/70 dark:bg-slate-950/50 dark:hover:border-violet-500'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        aria-label={t('product.uploadStep.browseLink')}
        accept=".csv,text/csv,.xlsx,.xls,.xlsm,.xlsb,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0] || null)}
      />
      <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-600/30">
        <Sparkles className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-700 sm:text-base dark:text-slate-200">
        {t('product.uploadStep.dragDropMessage')}{' '}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="cursor-pointer underline text-violet-600 dark:text-violet-400"
        >
          {t('product.uploadStep.browseLink')}
        </button>
      </p>
      <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-slate-500">
        {fileName ||
          t(
            'product.uploadStep.dropzoneAiHint',
            'The AI maps it, configures your estimate settings, and shows you the review screen.',
          )}
      </p>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl px-5 sm:px-7 py-8 sm:py-10">
      <div className="mb-6 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
          {t('product.uploadStep.title')}
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 sm:text-base dark:text-slate-400">
          {t('product.uploadStep.subtitle')}
        </p>
      </div>

      <ImportMethodChooser
        mode={mode}
        onChange={setMode}
        aiAvailable={aiAvailable}
        aiReason={aiReason}
        aiAllowanceLabel={aiAllowanceLabel}
        dropzone={dropzone}
      />

      {mode === 'manual' && (
        <div className="mt-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <PenLine className="mx-auto h-9 w-9 text-slate-500 dark:text-slate-500" aria-hidden="true" />
          <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">
            {t('product.uploadStep.modeManualDesc', 'Skip the file and type your line items straight into the grid.')}
          </p>
          <button
            type="button"
            onClick={handleStartManual}
            className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
          >
            {t('product.uploadStep.modeManualCta', 'Start with a blank grid')}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-500">
            {t(
              'product.uploadStep.modeManualHint',
              "You'll land on the item grid with one empty row. Add as many as you need.",
            )}
          </p>
        </div>
      )}

      {/* Templates, samples and the column reference stay available but sit quietly at the bottom:
          the AI import is the intended route, these are for anyone building a file by hand. */}
      <details className="group mt-4 rounded-xl border border-slate-200/80 bg-white/60 text-xs text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/40 dark:text-slate-400">
        <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
          <span className="flex items-center gap-1.5 font-semibold">
            <FileSpreadsheet className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            {t('product.uploadStep.templatesSamplesSummary', 'Templates & sample takeoffs')}
          </span>
          <ChevronDown
            className="h-3.5 w-3.5 transition-transform duration-200 group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="border-t border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t('product.uploadStep.needStartingPoint')}
            </span>
            <button
              type="button"
              onClick={() => downloadSampleCsv()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              {t('product.uploadStep.csvTemplate')}
            </button>
            <button
              type="button"
              onClick={() => downloadSampleExcel()}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
            >
              <Download className="h-3 w-3" aria-hidden="true" />
              {t('product.uploadStep.excelTemplate')}
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t('product.uploadStep.sampleFilesLabel')}
            </span>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <a
                href={`${import.meta.env.BASE_URL}product/samples/sample_bluebeam_takeoff.csv`}
                download="sample_bluebeam_takeoff.csv"
                className="text-[11px] text-slate-500 underline-offset-2 transition hover:text-blue-600 hover:underline dark:text-slate-400 dark:hover:text-blue-400"
              >
                {t('product.uploadStep.bluebeamSample')}
              </a>
              <a
                href={`${import.meta.env.BASE_URL}product/samples/sample_planswift_takeoff.csv`}
                download="sample_planswift_takeoff.csv"
                className="text-[11px] text-slate-500 underline-offset-2 transition hover:text-blue-600 hover:underline dark:text-slate-400 dark:hover:text-blue-400"
              >
                {t('product.uploadStep.planswiftSample')}
              </a>
              <a
                href={`${import.meta.env.BASE_URL}product/samples/sample_trimble_agtek_takeoff.csv`}
                download="sample_trimble_agtek_takeoff.csv"
                className="text-[11px] text-slate-500 underline-offset-2 transition hover:text-blue-600 hover:underline dark:text-slate-400 dark:hover:text-blue-400"
              >
                {t('product.uploadStep.trimbleSample')}
              </a>
              <a
                href={`${import.meta.env.BASE_URL}product/samples/sample_edge_cases_takeoff.csv`}
                download="sample_edge_cases_takeoff.csv"
                className="text-[11px] text-slate-500 underline-offset-2 transition hover:text-blue-600 hover:underline dark:text-slate-400 dark:hover:text-blue-400"
              >
                {t('product.uploadStep.edgeCasesSample', 'Edge Cases Mega Sample')}
              </a>
            </div>
          </div>
        </div>
      </details>

      <details className="group mt-3 rounded-xl border border-slate-200/80 bg-white/60 text-xs text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/40 dark:text-slate-400">
        <summary className="flex cursor-pointer select-none list-none items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="flex items-center gap-1.5 font-semibold">
              <Table2 className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              {t('product.uploadStep.supportedColumnsSummary')}
            </span>
            <span className="hidden text-[11px] text-slate-500 sm:inline dark:text-slate-400">
              {t('product.uploadStep.supportedColumnsHint')}
            </span>
          </span>
          <ChevronDown
            className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>

        <div className="px-5 pb-5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
          <p className="font-bold text-slate-800 dark:text-slate-100 mb-1 text-xs">{t('product.uploadStep.ingestionTitle')}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-3 leading-relaxed">
            {t('product.uploadStep.ingestionDescription')}
          </p>

        <div className="space-y-4 my-3">
          <div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t('product.uploadStep.standardFieldsTitle', 'Standard Fields:')}
            </div>
            <code className="text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 block overflow-x-auto text-slate-800 dark:text-slate-200 font-mono">
              {t('product.uploadStep.standardFieldsList', 'system, item_description, size_spec, quantity, unit, avg_depth_ft')}
            </code>
          </div>

          <div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
              {t('product.uploadStep.optionalFieldsTitle', 'Optional Fields:')}
            </div>
            <code className="text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 block overflow-x-auto text-slate-800 dark:text-slate-200 font-mono">
              {t('product.uploadStep.optionalFieldsList', 'material_cost_per_unit, labor_hours_per_unit, labor_unit_cost')}
            </code>
          </div>

          <div>
            <div className="text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
              {t('product.uploadStep.fieldExamplesTitle', 'Supported Column Names & Value Examples:')}
            </div>
            <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-3 text-xs">
              <div className="space-y-2.5">
                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">system</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleSystemHeaders', 'System, Trade, Phase, Division, Div, Category')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleSystem', 'Plumbing, 02-31-00, Earthwork, Div 22, Site Utilities')}
                  </div>
                </div>

                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">item_description</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleItemDescriptionHeaders', 'Description, Item Description, Scope, Name, Line Item, Item')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleItemDescription', '4" PVC Sanitary Sewer Pipe, Trench Excavation, Water Main')}
                  </div>
                </div>

                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">size_spec</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleSizeSpecHeaders', 'Size, Spec, Size/Spec, Pipe Size, Dimension, Material')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleSizeSpec', '4" SCH-40, 6" SDR-35, 1/2" Type L, 8" C900')}
                  </div>
                </div>

                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">quantity</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleQuantityHeaders', 'Qty, Quantity, Takeoff Qty, Amount, Est Qty, Count')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleQuantity', '150, 2,450.50, 12, 500')}
                  </div>
                </div>

                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">unit</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleUnitHeaders', 'Unit, UOM, Units, Unit of Measure, Measure')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleUnit', 'LF, FT, EA, CY, SY, SQ FT, TONS, M, LBS')}
                  </div>
                </div>

                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">avg_depth_ft</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleAvgDepthFtHeaders', 'Depth, Avg Depth, Depth (ft), Average Depth, Trench Depth')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleAvgDepthFt', '4.5, 6.0, 8, 3.5\'')}
                  </div>
                </div>

                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">material_cost_per_unit</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleMaterialCostHeaders', 'Material $/Unit, Material Unit Cost, Mat Rate, Material Price')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleMaterialCostPerUnit', '$18.50, 42.00, $1,250.00')}
                  </div>
                </div>

                <div className="border-b border-slate-100 dark:border-slate-700/60 pb-2.5">
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">labor_hours_per_unit</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleLaborHoursHeaders', 'Labor Hrs/Unit, Labor Hours, Crew Hrs/Unit, Manhours/Unit')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleLaborHoursPerUnit', '0.25, 1.5, 0.08 hrs/unit')}
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-bold text-blue-600 dark:text-blue-400">labor_unit_cost</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">({t('product.uploadStep.headersLabel', 'Header aliases')}: <span className="font-mono text-slate-700 dark:text-slate-300">{t('product.uploadStep.exampleLaborUnitCostHeaders', 'Labor $/Unit, Labor Unit Rate, Labor Rate/Unit, Labor Cost/Unit')}</span>)</span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 font-mono text-[11px] mt-0.5 pl-2">
                    <span className="text-slate-500 dark:text-slate-500">{t('product.uploadStep.valuesLabel', 'Sample values')}:</span> {t('product.uploadStep.exampleLaborUnitCost', '$15.00/LF, $65.00/EA, 25.00')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>

      </details>

      <p className="mt-4 text-center text-[11px] text-slate-500 dark:text-slate-500">
        {t('product.uploadStep.needMoreDetail')}{' '}
        <Link
          to="/guide"
          className="font-medium text-slate-500 underline underline-offset-2 transition hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
        >
          {t('product.uploadStep.readFullGuide')}
        </Link>
      </p>

      {/* AI parse review modal — opening it runs the AI parser, then the user confirms the import */}
      {modalOpen && (
        <ColumnMappingModal
          aiAvailable={ai.enabled}
          aiUsage={ai.usage}
          aiAutoRun={aiAutoRun}
          onAiAssist={() => fetchAiMapping()}
          onSheetChange={handleSheetChange}
          onTableChange={handleTableChange}
          onConfirm={handleMappingConfirm}
          onCancel={() => {
            setModalOpen(false);
            setAiAutoRun(false);
          }}
        />
      )}
    </div>
  );
}
