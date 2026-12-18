import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, Download, FileSpreadsheet, PenLine, Sparkles, Table2 } from 'lucide-react';
import {
  createBlankItem,
  downloadSampleCsv,
  downloadSampleExcel,
  isExcelFile,
  requestAiMapping,
  requestStandardParse,
} from '@/product/lib/csv';
import { useTranslation } from '@/core/components/context/I18nContext';
import ColumnMappingModal from './ColumnMappingModal';
import ImportMethodChooser from './ImportMethodChooser';
import SampleSpreadsheetPreview from './SampleSpreadsheetPreview';
import { isDemoRecording } from '@/core/lib/shared/publicShareLink';
import { useAiAssist } from '@/product/lib/useAiAssist';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';
import type { ImportMode } from './ImportMethodChooser';
import type { ReviewParserKind } from './ColumnMappingModal';
import type { TakeoffFileLike } from '@/product/lib/csv';
import type {
  AiAssistResult,
  AiClarificationAnswer,
  AiProjectMeta,
  ColumnDefinition,
  DeterministicParseResult,
  ImportContext,
  QuoteMetadata,
  QuoteSections,
  Rates,
  ScopeItem,
  SpreadsheetParseResult,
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
  // Spreadsheets arrive through the AI parser or the deterministic "Import without AI" parser;
  // manual entry stays as the from-scratch route. Selecting a file opens the review modal, which
  // runs the parser bound to the selected mode on mount.
  const [mode, setMode] = useState<ImportMode>('ai');
  const [modalOpen, setModalOpen] = useState(false);
  // Opening the review modal *as* the parse request, so it runs the parser on mount.
  const [aiAutoRun, setAiAutoRun] = useState(false);
  // Which parser the open modal is bound to (chosen by the selected import mode).
  const [modalParser, setModalParser] = useState<ReviewParserKind>('ai');
  const [currentUploadedFile, setCurrentUploadedFile] = useState<TakeoffFileLike | null>(null);
  // Shown under the dropzone when the selected file cannot be parsed by the chosen importer.
  const [uploadError, setUploadError] = useState('');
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
    clarifications = null,
  }: {
    sheetName?: string | null;
    tableId?: string | null;
    explicitSheet?: boolean;
    explicitTable?: boolean;
    clarifications?: AiClarificationAnswer[] | null;
  } = {}): Promise<AiAssistResult | null> => {
    const file = currentUploadedFile;
    if (!file) return null;
    try {
      const contextPayload =
        explicitSheet || explicitTable || currentRates || clarifications
          ? {
              ...(explicitSheet ? { explicitSheetSelection: true } : {}),
              ...(explicitTable ? { explicitTableSelection: true } : {}),
              ...(currentRates ? { currentRates } : {}),
              ...(clarifications ? { clarifications } : {}),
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

  /**
   * Runs the deterministic (non-AI) parser for the uploaded file and returns its result. Like the AI
   * parser it accepts an explicit sheet/table selection for revisiting a tab or side-by-side table.
   */
  const fetchStandardMapping = async ({
    sheetName = null,
    tableId = null,
    explicitSheet = false,
    explicitTable = false,
  }: {
    sheetName?: string | null;
    tableId?: string | null;
    explicitSheet?: boolean;
    explicitTable?: boolean;
  } = {}): Promise<DeterministicParseResult | null> => {
    const file = currentUploadedFile;
    if (!file) return null;
    return requestStandardParse(file, explicitSheet ? sheetName : null, explicitTable ? tableId : null);
  };

  const guard = useSingleFlight();
  const handleFile = guard('parse', async (file: TakeoffFileLike | null) => {
    if (!file || mode === 'manual') return;
    setFileName(file.name || '');
    // The AI-less parser reads CSV files only: an Excel workbook has to go through the AI import,
    // which converts it to a (stacked) CSV before the model reads it.
    if (mode === 'standard' && isExcelFile(file)) {
      setCurrentUploadedFile(null);
      setUploadError(
        t(
          'product.uploadStep.standardCsvOnly',
          'The built-in parser reads CSV files only. Convert this Excel file to CSV, or switch to Import with AI.',
        ),
      );
      return;
    }
    setUploadError('');
    setCurrentUploadedFile(file);
    // Opening the review modal *is* the parse request; the modal runs the selected parser on mount.
    setModalParser(mode === 'standard' ? 'standard' : 'ai');
    setModalOpen(true);
    setAiAutoRun(true);
  });

  /** Re-runs the active parser on a different worksheet tab (explicit selection). */
  const handleSheetChange = (sheetName: string): Promise<SpreadsheetParseResult | null> =>
    modalParser === 'standard'
      ? fetchStandardMapping({ sheetName, explicitSheet: true })
      : fetchAiMapping({ sheetName, explicitSheet: true });

  /** Re-runs the active parser on a different side-by-side table area. */
  const handleTableChange = (tableId: string): Promise<SpreadsheetParseResult | null> =>
    modalParser === 'standard'
      ? fetchStandardMapping({ tableId, explicitTable: true })
      : fetchAiMapping({ tableId, explicitTable: true });

  const handleMappingConfirm = ({
    items,
    columns,
    quoteMeta,
    quoteSections,
    scopeItems,
    ratesOverrides,
    projectMeta,
    settingsApplied,
    aiMappingData,
  }: {
    items?: TakeoffItem[];
    columns?: ColumnDefinition[];
    quoteMeta?: QuoteMetadata;
    quoteSections?: QuoteSections;
    scopeItems?: ScopeItem[];
    ratesOverrides?: Partial<Rates>;
    projectMeta?: AiProjectMeta;
    settingsApplied?: string[];
    aiMappingData?: SpreadsheetParseResult;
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
        file: currentUploadedFile,
        mappingData: {
          ...(aiMappingData ?? {}),
          ...(resolvedQuoteMeta ? { quoteMeta: resolvedQuoteMeta } : {}),
          ...(resolvedQuoteSections ? { quoteSections: resolvedQuoteSections } : {}),
          ...(resolvedScopeItems ? { scopeItems: resolvedScopeItems } : {}),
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
   * The upload target. It is handed to ImportMethodChooser and renders inside the selected parser's
   * panel; the selected file is parsed with that parser (AI or the deterministic "Import without
   * AI" parser).
   */
  const standardMode = mode === 'standard';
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
          : standardMode
            ? 'border-sky-300/90 bg-white/70 hover:border-sky-400 hover:bg-white dark:border-sky-700/70 dark:bg-slate-950/50 dark:hover:border-sky-500'
            : 'border-violet-300/90 bg-white/70 hover:border-violet-400 hover:bg-white dark:border-violet-700/70 dark:bg-slate-950/50 dark:hover:border-violet-500'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        aria-label={t('product.uploadStep.browseLink')}
        accept={
          standardMode
            ? '.csv,text/csv'
            : '.csv,text/csv,.xlsx,.xls,.xlsm,.xlsb,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel'
        }
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0] || null)}
      />
      <span
        className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full text-white shadow-md ${
          standardMode
            ? 'bg-gradient-to-br from-sky-600 to-blue-600 shadow-blue-600/30'
            : 'bg-gradient-to-br from-violet-600 to-indigo-600 shadow-violet-600/30'
        }`}
      >
        {standardMode ? (
          <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        )}
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-700 sm:text-base dark:text-slate-200">
        {t('product.uploadStep.dragDropMessage')}{' '}
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer underline dark:text-opacity-90 ${
            standardMode ? 'text-sky-600 dark:text-sky-400' : 'text-violet-600 dark:text-violet-400'
          }`}
        >
          {t('product.uploadStep.browseLink')}
        </button>
      </p>
      <p className="mt-1 text-xs text-slate-500 sm:text-sm dark:text-slate-500">
        {fileName ||
          (standardMode
            ? t(
                'product.uploadStep.dropzoneStandardHint',
                'The built-in parser reads it and shows you the review screen.',
              )
            : t(
                'product.uploadStep.dropzoneAiHint',
                'The AI maps it, configures your estimate settings, and shows you the review screen.',
              ))}
      </p>
      {uploadError && (
        <p role="alert" className="mt-2 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {uploadError}
        </p>
      )}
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
        onChange={(nextMode) => {
          setMode(nextMode);
          setUploadError('');
        }}
        aiAvailable={aiAvailable}
        aiReason={aiReason}
        aiAllowanceLabel={aiAllowanceLabel}
        dropzone={mode === 'ai' ? dropzone : undefined}
        // The sample sheet preview is a prop for recorded demo videos only; ordinary users get the
        // dropzone and the AI feature list without a walkthrough of a sample file.
        aiPreview={isDemoRecording() ? <SampleSpreadsheetPreview /> : null}
        standardDropzone={mode === 'standard' ? dropzone : undefined}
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
          <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
        </summary>
        <div className="px-5 pb-5 pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
          <p className="font-bold text-slate-800 dark:text-slate-100 text-xs">{t('product.uploadStep.ingestionTitle')}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {t('product.uploadStep.ingestionDescription')}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {t('product.uploadStep.dynamicColumnsNote', 'The AI reads whatever columns your file has — no fixed template is required. Common examples are Trade, Item, Description, Size, Quantity, Unit, Unit Price and Amount; every column it finds becomes an editable column in the grid, and the AI chooses how the row amounts and final total are calculated from them.')}
          </p>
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

      {/* Parse review modal — opening it runs the selected parser, then the user confirms the import */}
      {modalOpen && (
        <ColumnMappingModal
          parserKind={modalParser}
          aiAvailable={ai.enabled}
          aiUsage={ai.usage}
          aiAutoRun={aiAutoRun}
          onAiAssist={(clarifications) =>
            modalParser === 'standard' ? fetchStandardMapping() : fetchAiMapping({ clarifications })
          }
          onFixWithAi={modalParser === 'standard' && aiAvailable ? () => fetchAiMapping() : undefined}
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
