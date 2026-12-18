import type { ReactNode } from 'react';
import { Check, FileSpreadsheet, Lock, PenLine, Sparkles } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';
import ShineBorder from '@/core/components/shared/ShineBorder';

/**
 * How the user wants to get line items onto the Step 2 grid: the AI parser, the deterministic
 * (non-AI) parser, or manual entry.
 */
export type ImportMode = 'ai' | 'standard' | 'manual';

/** The three promises the AI panel makes, in display order. */
const AI_FEATURES: ReadonlyArray<readonly [key: string, fallback: string]> = [
  ['product.uploadStep.aiFeatureMapping', 'Reads the sheet and extracts every line item'],
  ['product.uploadStep.aiFeatureSettings', 'Pulls in rates, markups, and scope from the sheet'],
  ['product.uploadStep.aiFeatureReview', 'Nothing imports until you review and confirm'],
];

/**
 * Step 1's "how do you want to start?" selector.
 *
 * Two spreadsheet parsers are offered — the AI parser (the primary path) and the deterministic
 * "Import without AI" parser, which never touches the AI allowance — plus a quiet manual-entry
 * opt-out for anyone building a takeoff from scratch. The AI option stays visible even when it
 * cannot run (no deployment key, plan excludes it, or the monthly allowance is spent) and is
 * disabled with the reason shown as its description.
 */
export default function ImportMethodChooser({
  mode,
  onChange,
  aiAvailable,
  aiReason,
  aiAllowanceLabel,
  dropzone,
  aiPreview,
  standardDropzone,
}: Readonly<{
  mode: ImportMode;
  onChange: (mode: ImportMode) => void;
  /** False when the deployment has no AI key, the plan excludes it, or the allowance is spent. */
  aiAvailable: boolean;
  /** Why the AI option cannot run; replaces its description so the reason is always readable. */
  aiReason: string | null;
  /** e.g. "4 of 10 AI imports left this month"; null when unlimited or not yet known. */
  aiAllowanceLabel: string | null;
  /** The upload target; rendered inside the AI panel. */
  dropzone?: ReactNode;
  /** Extra content rendered inside the AI panel below the dropzone (e.g. the sample sheet preview). */
  aiPreview?: ReactNode;
  /** The upload target; rendered inside the standard-parser panel. */
  standardDropzone?: ReactNode;
}>) {
  const { t } = useTranslation();
  const aiSelected = mode === 'ai';
  const standardSelected = mode === 'standard';

  return (
    <div
      role="group"
      aria-label={t('product.uploadStep.chooseMethodLabel', 'How would you like to start?')}
      className="space-y-3"
    >
      <div
        className={`relative overflow-hidden rounded-2xl p-[1.5px] transition-shadow duration-300 ${
          aiSelected
            ? 'bg-[linear-gradient(135deg,#8b5cf6_0%,#d946ef_45%,#6366f1_100%)] shadow-[0_16px_36px_-28px_rgba(109,40,217,0.55)]'
            : 'bg-slate-200 dark:bg-slate-800'
        }`}
      >
        {aiSelected && <ShineBorder duration={9} shineColor={['#a78bfa', '#f0abfc', '#818cf8']} />}

        <div
          className={`relative rounded-[15px] px-4 pt-4 sm:px-5 sm:pt-5 ${
            aiSelected ? 'pb-4 sm:pb-5' : 'pb-4'
          } ${
            aiSelected
              ? 'bg-gradient-to-br from-violet-50 via-white to-indigo-50 dark:from-violet-950/40 dark:via-slate-950 dark:to-indigo-950/30'
              : 'bg-white dark:bg-slate-900'
          }`}
        >

          {/* Faint dot texture, masked to the top-left so the copy stays legible. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 text-violet-500 opacity-[0.14] dark:text-violet-400 dark:opacity-20"
            style={{
              backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)',
              backgroundSize: '14px 14px',
              maskImage: 'radial-gradient(120% 90% at 12% 0%, #000 0%, transparent 72%)',
              WebkitMaskImage: 'radial-gradient(120% 90% at 12% 0%, #000 0%, transparent 72%)',
            }}
          />

          <button
            type="button"
            aria-pressed={aiSelected}
            disabled={!aiAvailable}
            title={aiReason ?? undefined}
            onClick={() => onChange('ai')}
            className={`relative flex w-full items-start gap-3 rounded-xl text-left transition ${
              aiAvailable ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
            }`}
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
                aiSelected
                  ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-md shadow-violet-600/30 ring-1 ring-white/40'
                  : 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
              }`}
            >
              {aiAvailable ? (
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                  {t('product.uploadStep.modeAiTitle', 'Import with AI')}
                </span>
                {aiAvailable && aiAllowanceLabel && (
                  <span className="rounded-full border border-violet-200 bg-white/70 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-700 sm:ml-auto dark:border-violet-800/70 dark:bg-violet-950/50 dark:text-violet-300">
                    {aiAllowanceLabel}
                  </span>
                )}
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-600 sm:text-[13px] dark:text-slate-300">
                {aiReason ??
                  t(
                    'product.uploadStep.modeAiDesc',
                    'The AI reads the whole sheet, extracts every line item, and configures rates, markups, and scope settings.',
                  )}
              </span>
            </span>
          </button>

          {aiSelected && aiAvailable && (
            <ul className="relative mt-3 grid gap-1.5 sm:grid-cols-3">
              {AI_FEATURES.map(([key, fallback]) => (
                <li
                  key={key}
                  className="flex items-start gap-1.5 rounded-lg bg-white/60 px-2 py-1.5 text-[11px] leading-snug text-slate-600 ring-1 ring-violet-200/70 dark:bg-white/5 dark:text-slate-300 dark:ring-violet-900/60"
                >
                  <Check
                    className="mt-px h-3 w-3 shrink-0 text-violet-600 dark:text-violet-400"
                    aria-hidden="true"
                  />
                  <span>{t(key, fallback)}</span>
                </li>
              ))}
            </ul>
          )}

          {aiSelected && aiAvailable && dropzone ? <div className="relative mt-3.5">{dropzone}</div> : null}
          {aiSelected && aiAvailable && aiPreview ? <div className="relative mt-3">{aiPreview}</div> : null}
        </div>
      </div>

      {/* Deterministic (non-AI) parser: the same review screen, no AI allowance involved. */}
      <div
        className={`relative overflow-hidden rounded-2xl p-[1.5px] transition-shadow duration-300 ${
          standardSelected
            ? 'bg-[linear-gradient(135deg,#0ea5e9_0%,#2563eb_60%,#4f46e5_100%)] shadow-[0_16px_36px_-28px_rgba(37,99,235,0.55)]'
            : 'bg-slate-200 dark:bg-slate-800'
        }`}
      >
        <div
          className={`relative rounded-[15px] px-4 pt-4 sm:px-5 sm:pt-4 ${
            standardSelected ? 'pb-4 sm:pb-5' : 'pb-4'
          } ${standardSelected ? 'bg-sky-50/70 dark:bg-sky-950/30' : 'bg-white dark:bg-slate-900'}`}
        >
          <button
            type="button"
            aria-pressed={standardSelected}
            onClick={() => onChange('standard')}
            className="relative flex w-full cursor-pointer items-start gap-3 rounded-xl text-left transition"
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition ${
                standardSelected
                  ? 'bg-gradient-to-br from-sky-600 to-blue-600 text-white shadow-md shadow-blue-600/30 ring-1 ring-white/40'
                  : 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
              }`}
            >
              <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                  {t('product.uploadStep.modeStandardTitle', 'Import without AI')}
                </span>
              </span>
              <span className="mt-1 block text-xs leading-relaxed text-slate-600 sm:text-[13px] dark:text-slate-300">
                {t(
                  'product.uploadStep.modeStandardDesc',
                  'The built-in parser reads the sheet\u2019s headers, columns, line items and totals. No AI allowance is used.',
                )}
              </span>
            </span>
          </button>

          {standardSelected && standardDropzone ? <div className="relative mt-3.5">{standardDropzone}</div> : null}
        </div>
      </div>

      {/* Opting out of the spreadsheet: a single quiet manual-entry route. */}
      <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 p-3 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
            {t('product.uploadStep.otherWaysLabel', 'Start from scratch')}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t('product.uploadStep.otherWaysHint', 'Skip the spreadsheet and type your line items.')}
          </span>
        </div>

        <button
          type="button"
          aria-pressed={mode === 'manual'}
          onClick={() => onChange('manual')}
          className={`mt-2 flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition sm:w-auto ${
            mode === 'manual'
              ? 'border-slate-400 bg-slate-100 ring-1 ring-slate-300 dark:border-slate-500/70 dark:bg-slate-800/70 dark:ring-slate-700'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
          }`}
        >
          <span
            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
              mode === 'manual'
                ? 'bg-slate-700 text-white dark:bg-slate-200 dark:text-slate-900'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
              {t('product.uploadStep.modeManualTitle', 'Enter manually')}
            </span>
            <span className="mt-0.5 block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              {t(
                'product.uploadStep.modeManualDesc',
                'Skip the file and type your line items straight into the grid.',
              )}
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}


