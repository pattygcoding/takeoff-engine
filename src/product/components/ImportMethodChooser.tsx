import type { ReactNode } from 'react';
import { Check, Lock, PenLine, Sparkles, Table2 } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';
import ShineBorder from '@/core/components/shared/ShineBorder';

/** How the user wants to get line items onto the Step 2 grid. */
export type ImportMode = 'parser' | 'ai' | 'manual';

/** The three promises the AI panel makes, in display order. */
const AI_FEATURES: ReadonlyArray<readonly [key: string, fallback: string]> = [
  ['product.uploadStep.aiFeatureMapping', 'Finds the header row and maps every column'],
  ['product.uploadStep.aiFeatureSettings', 'Pulls in rates, markups, and scope from the sheet'],
  ['product.uploadStep.aiFeatureReview', 'Nothing imports until you review and confirm'],
];

/**
 * Step 1's "how do you want to start?" selector.
 *
 * The AI import is the default route and owns the top of the page: it gets the gradient panel, the
 * animated shine border, an allowance chip and the dropzone. The deterministic parser and manual
 * entry still exist, but as a deliberately quiet row of secondary options underneath — AI-first is
 * the obvious path while opting out stays one click away.
 *
 * The AI option stays visible even when it cannot run (no deployment key, plan excludes it, or the
 * monthly allowance is spent) and is disabled with the reason shown as its description, matching
 * how Step 2's "Remap Using AI" behaves.
 */
export default function ImportMethodChooser({
  mode,
  onChange,
  aiAvailable,
  aiReason,
  aiAllowanceLabel,
  dropzone,
}: Readonly<{
  mode: ImportMode;
  onChange: (mode: ImportMode) => void;
  /** False when the deployment has no AI key, the plan excludes it, or the allowance is spent. */
  aiAvailable: boolean;
  /** Why the AI option cannot run; replaces its description so the reason is always readable. */
  aiReason: string | null;
  /** e.g. "4 of 10 AI imports left this month"; null when unlimited or not yet known. */
  aiAllowanceLabel: string | null;
  /** The upload target; rendered inside whichever file-based route is active. */
  dropzone?: ReactNode;
}>) {
  const { t } = useTranslation();
  const aiSelected = mode === 'ai';

  const secondaryBase =
    'flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition';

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
                {aiAvailable && (
                  <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-xs">
                    {t('product.uploadStep.aiHeroBadge', 'Recommended')}
                  </span>
                )}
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
                    'The AI maps columns, rescues rows, and configures rates, markups, and scope settings from your sheet.',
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

          {aiSelected && dropzone ? <div className="relative mt-3.5">{dropzone}</div> : null}
        </div>
      </div>


      {/* Opting out of the AI: two compact routes, no cards, no badges. */}
      <div className="rounded-2xl border border-dashed border-slate-200 bg-white/60 p-3 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-0.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
            {t('product.uploadStep.otherWaysLabel', 'Prefer not to use the AI?')}
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t('product.uploadStep.otherWaysHint', 'Both routes skip the AI and hand you the sheet as-is.')}
          </span>
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            aria-pressed={mode === 'parser'}
            onClick={() => onChange('parser')}
            className={`${secondaryBase} ${
              mode === 'parser'
                ? 'border-blue-400 bg-blue-50/80 ring-1 ring-blue-300/70 dark:border-blue-500/60 dark:bg-blue-950/30 dark:ring-blue-900/50'
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-600'
            }`}
          >
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                mode === 'parser'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                {t('product.uploadStep.modeParserTitle', 'Upload spreadsheet')}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                {t(
                  'product.uploadStep.modeParserDesc',
                  'Automatic column detection with a review step before anything is imported.',
                )}
              </span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={mode === 'manual'}
            onClick={() => onChange('manual')}
            className={`${secondaryBase} ${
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

        {mode === 'parser' && dropzone ? <div className="mt-3">{dropzone}</div> : null}
      </div>
    </div>
  );
}

