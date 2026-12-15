import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/core/components/context/I18nContext';
import { formatDimensionValue, sanitizeTrenchInputs, type TrenchVisualizerInput } from './trenchVisualizerGeometry';

const TrenchVisualizer3D = lazy(() => import('./TrenchVisualizer3D'));

export interface TrenchVisualizerSectionProps extends TrenchVisualizerInput {
  /** Margin before viewport intersection to start loading the 3D bundle. */
  rootMargin?: string;
}

/**
 * Viewport-gated lazy host for `TrenchVisualizer3D`.
 *
 * Defers downloading and mounting Three.js / React Three Fiber until the calculator section
 * approaches the viewport so initial hero load time and prerendered HTML stay light.
 */
export default function TrenchVisualizerSection({
  pipeRunLength,
  cutDepth,
  trenchWidth,
  pipeDiameter,
  rootMargin = '280px 0px',
}: Readonly<TrenchVisualizerSectionProps>) {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [shouldMount, setShouldMount] = useState(false);

  useEffect(() => {
    if (shouldMount) return undefined;
    const node = hostRef.current;
    if (!node) return undefined;

    if (typeof IntersectionObserver === 'undefined') {
      setShouldMount(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldMount(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [rootMargin, shouldMount]);

  const sanitized = sanitizeTrenchInputs({
    pipeRunLength,
    cutDepth,
    trenchWidth,
    pipeDiameter,
  });

  const placeholder = (
    <div
      data-testid="trench-visualizer-placeholder"
      className="border-t-2 border-[var(--lp-ink)] bg-[#0B0F19] text-[#E5E7EB]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#2A3446] bg-[#111827] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="inline-block h-2.5 w-2.5 shrink-0 bg-[#2563EB]" aria-hidden="true" />
          <p className="font-mono text-xs font-bold uppercase tracking-[0.07em] text-[#F3F4F6]">
            {t('core.landing.calculator.visualizer.title')}
          </p>
        </div>
        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#CBD5E1]">
          {t('core.landing.calculator.visualizer.loadingLabel')}
        </span>
      </div>

      <div className="flex h-[320px] sm:h-[380px] lg:h-[420px] flex-col items-center justify-center gap-2 px-4 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.07em] text-[#93C5FD]">
          {t('core.landing.calculator.visualizer.loadingMessage')}
        </p>
      </div>

      <div className="border-t border-[#2A3446] bg-[#111827] px-4 py-3 sm:px-6">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="border border-[#2A3446] bg-[#0B0F19] px-3 py-2">
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#CBD5E1]">
              {t('core.landing.calculator.visualizer.dimCutDepth')}
            </dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {`${formatDimensionValue(sanitized.cutDepthFt, 1)} FT`}
            </dd>
          </div>
          <div className="border border-[#2A3446] bg-[#0B0F19] px-3 py-2">
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#CBD5E1]">
              {t('core.landing.calculator.visualizer.dimTrenchWidth')}
            </dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {`${formatDimensionValue(sanitized.trenchWidthFt, 1)} FT`}
            </dd>
          </div>
          <div className="border border-[#2A3446] bg-[#0B0F19] px-3 py-2">
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#CBD5E1]">
              {t('core.landing.calculator.visualizer.dimPipeDiameter')}
            </dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {`${formatDimensionValue(sanitized.pipeDiameterIn, 1)}"`}
            </dd>
          </div>
          <div className="border border-[#2A3446] bg-[#0B0F19] px-3 py-2">
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#CBD5E1]">
              {t('core.landing.calculator.visualizer.dimPipeRun')}
            </dt>
            <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
              {`${formatDimensionValue(sanitized.pipeRunLengthFt, 0)} LF`}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );

  return (
    <div ref={hostRef}>
      {shouldMount ? (
        <Suspense fallback={placeholder}>
          <TrenchVisualizer3D
            pipeRunLength={pipeRunLength}
            cutDepth={cutDepth}
            trenchWidth={trenchWidth}
            pipeDiameter={pipeDiameter}
          />
        </Suspense>
      ) : (
        placeholder
      )}
    </div>
  );
}
