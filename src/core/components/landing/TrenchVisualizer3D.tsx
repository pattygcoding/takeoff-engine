import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { Layers, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';
import {
  computeTrenchCutawayLayout,
  DEFAULT_CAMERA_POSITION,
  formatDimensionValue,
  isWebGLAvailable,
  type TrenchVisualizerInput,
} from './trenchVisualizerGeometry';
import TrenchVisualizerFallback from './TrenchVisualizerFallback';
import TrenchVisualizerScene from './TrenchVisualizerScene';

export interface TrenchVisualizer3DProps extends TrenchVisualizerInput {
  /** Optional override for tests to inject WebGL availability without mutating DOM globals. */
  webglSupportedOverride?: boolean;
}

interface CanvasErrorBoundaryProps {
  children: ReactNode;
  onError: () => void;
  fallback: ReactNode;
}

interface CanvasErrorBoundaryState {
  hasError: boolean;
}

class CanvasErrorBoundary extends React.Component<CanvasErrorBoundaryProps, CanvasErrorBoundaryState> {
  constructor(props: CanvasErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): CanvasErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    this.props.onError();
  }

  render(): ReactNode {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    setReduced(query.matches);
    query.addEventListener('change', handleChange);
    return () => query.removeEventListener('change', handleChange);
  }, []);

  return reduced;
}


/**
 * Interactive 3D X-Ray Trench Cutaway component styled to match the landing page's
 * sharp-cornered industrial dark CAD aesthetic with cobalt blue (#2563EB) accents.
 */
export default function TrenchVisualizer3D({
  pipeRunLength,
  cutDepth,
  trenchWidth,
  pipeDiameter,
  webglSupportedOverride,
}: Readonly<TrenchVisualizer3DProps>) {
  const { t } = useTranslation();
  const reducedMotion = usePrefersReducedMotion();

  const [exploded, setExploded] = useState(false);
  const [resetToken, setResetToken] = useState(0);
  const [canvasAttempt, setCanvasAttempt] = useState(0);
  const [webglStatus, setWebglStatus] = useState<'ready' | 'unsupported' | 'error' | 'context-lost'>(() => {
    const supported = webglSupportedOverride ?? isWebGLAvailable();
    return supported ? 'ready' : 'unsupported';
  });

  const layout = useMemo(
    () =>
      computeTrenchCutawayLayout({
        pipeRunLength,
        cutDepth,
        trenchWidth,
        pipeDiameter,
      }),
    [pipeRunLength, cutDepth, trenchWidth, pipeDiameter],
  );

  const cleanupListenersRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    return () => {
      cleanupListenersRef.current?.();
      cleanupListenersRef.current = null;
    };
  }, []);

  const handleCanvasCreated = useCallback(
    ({ gl }: { gl: { domElement: HTMLCanvasElement } }) => {
      cleanupListenersRef.current?.();
      const canvas = gl.domElement;
      // Ensure the WebGL canvas never becomes a keyboard trap (WCAG 2.1.2).
      canvas.setAttribute('tabindex', '-1');
      canvas.setAttribute('aria-hidden', 'true');

      const handleContextLost = (event: Event) => {
        event.preventDefault();
        setWebglStatus('context-lost');
      };
      const handleContextRestored = () => {
        setWebglStatus('ready');
      };

      canvas.addEventListener('webglcontextlost', handleContextLost, false);
      canvas.addEventListener('webglcontextrestored', handleContextRestored, false);
      cleanupListenersRef.current = () => {
        canvas.removeEventListener('webglcontextlost', handleContextLost, false);
        canvas.removeEventListener('webglcontextrestored', handleContextRestored, false);
      };
    },
    [],
  );

  const handleRetry = useCallback(() => {
    const supported = webglSupportedOverride ?? isWebGLAvailable();
    if (!supported) {
      setWebglStatus('unsupported');
      return;
    }
    setWebglStatus('ready');
    setCanvasAttempt((count) => count + 1);
  }, [webglSupportedOverride]);

  const depthText = `${formatDimensionValue(layout.sanitized.cutDepthFt, 1)} FT`;
  const widthText = `${formatDimensionValue(layout.sanitized.trenchWidthFt, 1)} FT`;
  const diameterText = `${formatDimensionValue(layout.sanitized.pipeDiameterIn, 1)}"`;
  const runText = `${formatDimensionValue(layout.sanitized.pipeRunLengthFt, 0)} LF`;

  const viewStateLabel = exploded
    ? t('core.landing.calculator.visualizer.stateExploded')
    : t('core.landing.calculator.visualizer.stateAssembled');

  const canvasAriaLabel = t('core.landing.calculator.visualizer.canvasAriaLabel', {
    depth: depthText,
    width: widthText,
    diameter: diameterText,
    length: runText,
    state: viewStateLabel,
  });

  const fallbackLabels = useMemo(
    () => ({
      fallbackBadge: t('core.landing.calculator.visualizer.fallbackBadge'),
      fallbackHeading: t('core.landing.calculator.visualizer.fallbackHeading'),
      fallbackNotice: t('core.landing.calculator.visualizer.fallbackNotice'),
      contextLostNotice: t('core.landing.calculator.visualizer.contextLostNotice'),
      retryLabel: t('core.landing.calculator.visualizer.retryWebgl'),
      cutDepth: t('core.landing.calculator.visualizer.dimCutDepth'),
      trenchWidth: t('core.landing.calculator.visualizer.dimTrenchWidth'),
      pipeDiameter: t('core.landing.calculator.visualizer.dimPipeDiameter'),
      pipeRunLength: t('core.landing.calculator.visualizer.dimPipeRun'),
      bedding: t('core.landing.calculator.visualizer.layerBedding'),
      pvcPipe: t('core.landing.calculator.visualizer.layerPvcPipe'),
      netBackfill: t('core.landing.calculator.visualizer.layerBackfill'),
      nativeEarth: t('core.landing.calculator.visualizer.layerEarth'),
    }),
    [t],
  );

  const fallbackNode = (
    <TrenchVisualizerFallback
      dimensions={layout.sanitized}
      reason={webglStatus === 'ready' ? 'error' : webglStatus}
      onRetry={webglStatus === 'unsupported' ? undefined : handleRetry}
      labels={fallbackLabels}
    />
  );

  const dimensionItems = [
    { key: 'depth', code: 'D', codeColor: 'text-[#60A5FA]', label: fallbackLabels.cutDepth, value: depthText },
    { key: 'width', code: 'W', codeColor: 'text-[#60A5FA]', label: fallbackLabels.trenchWidth, value: widthText },
    { key: 'diameter', code: 'Ø', codeColor: 'text-[#93C5FD]', label: fallbackLabels.pipeDiameter, value: diameterText },
    { key: 'run', code: 'L', codeColor: 'text-[#CBD5E1]', label: fallbackLabels.pipeRunLength, value: runText },
  ];

  const layerItems = [
    { key: 'backfill', label: fallbackLabels.netBackfill, swatch: 'bg-[#4B5B72] border-[#94A3B8]' },
    { key: 'pipe', label: fallbackLabels.pvcPipe, swatch: 'bg-[#DCE4EE] border-[#2563EB]' },
    { key: 'bedding', label: fallbackLabels.bedding, swatch: 'bg-[#8D7B61] border-[#C7B89E]' },
    { key: 'earth', label: fallbackLabels.nativeEarth, swatch: 'bg-[#1E293B] border-[#2563EB]' },
  ];


  const controlBtnBase =
    'inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-2 border px-3 py-2 font-mono text-xs font-semibold uppercase tracking-[0.05em] transition-colors focus-visible:outline-3 focus-visible:outline-white focus-visible:outline-offset-2';

  return (
    <div
      data-testid="trench-visualizer-3d"
      className="border-t-2 border-[var(--lp-ink)] bg-[#0B0F19] text-[#E5E7EB]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A3446] bg-[#111827] px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="inline-block h-2.5 w-2.5 shrink-0 bg-[#2563EB]" aria-hidden="true" />
          <p className="font-mono text-xs font-bold uppercase tracking-[0.07em] text-[#F3F4F6]">
            {t('core.landing.calculator.visualizer.title')}
          </p>
          <span className="hidden sm:inline font-mono text-[11px] text-[#CBD5E1]">
            {t('core.landing.calculator.visualizer.interactionHint')}
          </span>
        </div>

        {webglStatus === 'ready' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={exploded}
              onClick={() => setExploded((prev) => !prev)}
              className={`${controlBtnBase} ${
                exploded
                  ? 'border-[#93C5FD] bg-[#2563EB] text-white'
                  : 'border-[#64748B] bg-[#0B0F19] text-[#F3F4F6] hover:border-[#93C5FD] hover:bg-[#14213D]'
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('core.landing.calculator.visualizer.explodeLayers')}</span>
            </button>
            <button
              type="button"
              onClick={() => setResetToken((count) => count + 1)}
              className={`${controlBtnBase} border-[#64748B] bg-[#0B0F19] text-[#F3F4F6] hover:border-[#93C5FD] hover:bg-[#14213D]`}
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t('core.landing.calculator.visualizer.resetView')}</span>
            </button>
          </div>
        )}
      </div>

      {webglStatus !== 'ready' ? (
        <div role="img" aria-label={canvasAriaLabel}>
          {fallbackNode}
        </div>
      ) : (
        <div className="relative">
          <div
            role="img"
            aria-label={canvasAriaLabel}
            className="relative h-[320px] sm:h-[380px] lg:h-[420px] w-full bg-[#0B0F19]"
          >
            <CanvasErrorBoundary
              key={canvasAttempt}
              onError={() => setWebglStatus('error')}
              fallback={fallbackNode}
            >
              <Canvas
                dpr={[1, 2]}
                camera={{ position: DEFAULT_CAMERA_POSITION, fov: 38, near: 0.1, far: 100 }}
                gl={{ antialias: true, powerPreference: 'high-performance' }}
                onCreated={handleCanvasCreated}
              >
                <TrenchVisualizerScene
                  layout={layout}
                  exploded={exploded}
                  reducedMotion={reducedMotion}
                  resetToken={resetToken}
                />
              </Canvas>
            </CanvasErrorBoundary>

            <div
              aria-hidden="true"
              className="pointer-events-none hidden sm:block absolute left-3 top-3 border border-[#3B475C] bg-[#0B0F19] px-2.5 py-2"
            >
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.07em] text-[#93C5FD] mb-1.5">
                {t('core.landing.calculator.visualizer.legendTitle')}
              </p>
              <ul className="grid gap-1">
                {layerItems.map((layer) => (
                  <li key={layer.key} className="flex items-center gap-2 font-mono text-[11px] text-[#E5E7EB]">
                    <span className={`inline-block h-2.5 w-2.5 shrink-0 border ${layer.swatch}`} />
                    <span>{layer.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none hidden md:block absolute right-3 top-3 border border-[#3B475C] bg-[#0B0F19] px-2.5 py-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#CBD5E1]"
            >
              {layout.sanitized.proportionClamped
                ? t('core.landing.calculator.visualizer.clampedNote')
                : t('core.landing.calculator.visualizer.sectionNote')}
            </div>
          </div>

          <div className="border-t border-[#2A3446] bg-[#111827] px-4 py-3 sm:px-6">
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {dimensionItems.map((item) => (
                <div key={item.key} className="border border-[#3B475C] bg-[#0B0F19] px-3 py-2">
                  <dt className="flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#CBD5E1]">
                    <span>{item.label}</span>
                    <span aria-hidden="true" className={`font-bold ${item.codeColor}`}>
                      {item.code}
                    </span>
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-white">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
            <ul
              aria-hidden="true"
              className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 sm:hidden font-mono text-[11px] text-[#E5E7EB]"
            >
              {layerItems.map((layer) => (
                <li key={layer.key} className="flex items-center gap-1.5">
                  <span className={`inline-block h-2.5 w-2.5 shrink-0 border ${layer.swatch}`} />
                  <span>{layer.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
