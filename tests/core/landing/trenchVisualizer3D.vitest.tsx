import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  computeTrenchCutawayLayout,
  FACE_EPSILON,
  formatDimensionValue,
  sanitizeTrenchInputs,
} from '@/core/components/landing/trenchVisualizerGeometry';
import { getTranslation } from '@/core/lib/shared/i18n';

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number | undefined>) => getTranslation(key, params, 'en'),
    language: 'en',
    setLanguage: () => {},
  }),
}));

// Capture props passed to Canvas and TrenchVisualizerScene so we can verify
// WebGL context-lost, reduced-motion, explode toggle, reset view, and keyboard safety in jsdom.
let lastCreatedCallback: ((state: { gl: { domElement: HTMLCanvasElement } }) => void) | null = null;
let lastSceneProps: {
  exploded: boolean;
  reducedMotion: boolean;
  resetToken: number;
} | null = null;

vi.mock('@react-three/fiber', () => ({
  Canvas: ({
    children,
    onCreated,
  }: {
    children: React.ReactNode;
    onCreated?: (state: { gl: { domElement: HTMLCanvasElement } }) => void;
  }) => {
    const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
    React.useEffect(() => {
      if (canvasRef.current && onCreated) {
        lastCreatedCallback = onCreated;
        onCreated({ gl: { domElement: canvasRef.current } });
      }
    }, [onCreated]);
    return (
      <div data-testid="r3f-canvas-mock">
        <canvas ref={canvasRef} data-testid="mock-webgl-canvas" />
        {children}
      </div>
    );
  },
}));

vi.mock('@/core/components/landing/TrenchVisualizerScene', () => ({
  default: (props: { exploded: boolean; reducedMotion: boolean; resetToken: number }) => {
    lastSceneProps = props;
    return (
      <div
        data-testid="mock-trench-scene"
        data-exploded={String(props.exploded)}
        data-reduced-motion={String(props.reducedMotion)}
        data-reset-token={String(props.resetToken)}
      />
    );
  },
}));

import TrenchVisualizer3D from '@/core/components/landing/TrenchVisualizer3D';
import TrenchVisualizerSection from '@/core/components/landing/TrenchVisualizerSection';

describe('trenchVisualizerGeometry', () => {
  it('builds a disjoint U-shaped earth cutaway and stacked internal layers with zero coplanar overlap', () => {
    const layout = computeTrenchCutawayLayout({
      pipeRunLength: 500,
      cutDepth: 5,
      trenchWidth: 3,
      pipeDiameter: 8,
    });

    // Earth floor top sits strictly below left/right earth wall bottoms by FACE_EPSILON
    const floorTop = layout.earthFloor.position[1] + layout.earthFloor.scale[1] / 2;
    const leftWallBottom = layout.earthLeftWall.position[1] - layout.earthLeftWall.scale[1] / 2;
    const rightWallBottom = layout.earthRightWall.position[1] - layout.earthRightWall.scale[1] / 2;
    expect(leftWallBottom - floorTop).toBeGreaterThanOrEqual(FACE_EPSILON - 1e-6);
    expect(rightWallBottom - floorTop).toBeGreaterThanOrEqual(FACE_EPSILON - 1e-6);

    // Bedding, pipe, and backfill stack strictly upward without touching/z-fighting
    const beddingTop = layout.bedding.position[1] + layout.bedding.scale[1] / 2;
    const pipeBottom = layout.pipe.position[1] - layout.pipe.radius;
    const pipeTop = layout.pipe.position[1] + layout.pipe.radius;
    const backfillBottom = layout.backfill.position[1] - layout.backfill.scale[1] / 2;
    const backfillTop = layout.backfill.position[1] + layout.backfill.scale[1] / 2;

    expect(pipeBottom - beddingTop).toBeGreaterThanOrEqual(FACE_EPSILON - 1e-6);
    expect(backfillBottom - pipeTop).toBeGreaterThanOrEqual(FACE_EPSILON - 1e-6);
    expect(layout.anchors.topY - backfillTop).toBeGreaterThanOrEqual(FACE_EPSILON - 1e-6);

    // Bedding & backfill sit strictly inside the cavity walls
    expect(layout.bedding.scale[0]).toBeLessThan(layout.cavityWidth);
    expect(layout.backfill.scale[0]).toBeLessThan(layout.cavityWidth);
    expect(layout.pipe.radius * 2).toBeLessThan(layout.cavityWidth);

    // Explode offsets separate all three layers strictly monotonically upward
    expect(layout.explodeOffsets.beddingY).toBeGreaterThan(0);
    expect(layout.explodeOffsets.pipeY).toBeGreaterThan(layout.explodeOffsets.beddingY);
    expect(layout.explodeOffsets.backfillY).toBeGreaterThan(layout.explodeOffsets.pipeY);
  });

  it('normalizes extreme longitudinal runs (5,000 LF) without stretching the cutaway mesh', () => {
    const shortRun = computeTrenchCutawayLayout({
      pipeRunLength: 50,
      cutDepth: 5,
      trenchWidth: 3,
      pipeDiameter: 8,
    });
    const hugeRun = computeTrenchCutawayLayout({
      pipeRunLength: 5000,
      cutDepth: 5,
      trenchWidth: 3,
      pipeDiameter: 8,
    });

    expect(hugeRun.sliceLength).toBeLessThanOrEqual(5.5);
    expect(hugeRun.sliceLength).toBeGreaterThan(shortRun.sliceLength);
    expect(hugeRun.sanitized.pipeRunLengthFt).toBe(5000);
  });

  it('gracefully clamps oversized pipes (36" pipe in a 2 ft trench) and handles 0 / NaN / negative inputs', () => {
    const oversized = computeTrenchCutawayLayout({
      pipeRunLength: 500,
      cutDepth: 2,
      trenchWidth: 2,
      pipeDiameter: 36,
    });
    expect(oversized.sanitized.proportionClamped).toBe(true);
    expect(oversized.pipe.radius * 2).toBeLessThan(oversized.cavityWidth);
    expect(oversized.pipe.position[1] + oversized.pipe.radius).toBeLessThan(oversized.anchors.topY);

    const broken = computeTrenchCutawayLayout({
      pipeRunLength: Number.NaN,
      cutDepth: -5,
      trenchWidth: 0,
      pipeDiameter: Number.POSITIVE_INFINITY,
    });
    expect(Number.isFinite(broken.cavityWidth)).toBe(true);
    expect(Number.isFinite(broken.cavityDepth)).toBe(true);
    expect(Number.isFinite(broken.pipe.radius)).toBe(true);
    expect(broken.bedding.visible).toBe(false);
    expect(broken.pipe.visible).toBe(false);
    expect(broken.backfill.visible).toBe(false);
    expect(sanitizeTrenchInputs({ pipeRunLength: 0, cutDepth: 0, trenchWidth: 0, pipeDiameter: 0 }).proportionClamped).toBe(true);
    expect(formatDimensionValue(Number.NaN)).toBe('0');
  });
});

describe('TrenchVisualizer3D component & WCAG compliance', () => {
  afterEach(() => {
    cleanup();
    lastCreatedCallback = null;
    lastSceneProps = null;
    vi.restoreAllMocks();
  });

  it('renders clean 2D fallback UI with synchronized dimensions when WebGL is unavailable', () => {
    render(
      <TrenchVisualizer3D
        pipeRunLength={750}
        cutDepth={6.5}
        trenchWidth={4}
        pipeDiameter={12}
        webglSupportedOverride={false}
      />,
    );

    expect(screen.getByText('WebGL 3D View Unavailable')).toBeTruthy();
    expect(screen.getByText('6.5 FT')).toBeTruthy();
    expect(screen.getByText('4 FT')).toBeTruthy();
    expect(screen.getByText('12"')).toBeTruthy();
    expect(screen.getByText('750 LF')).toBeTruthy();
    const img = screen.getByRole('img');
    expect(img.getAttribute('aria-label')).toContain('6.5 FT');
    expect(img.getAttribute('aria-label')).toContain('750 LF');
  });

  it('exposes native Explode Layers (aria-pressed) and Reset View buttons, keeps canvas non-focusable, and updates aria-label', () => {
    render(
      <TrenchVisualizer3D
        pipeRunLength={500}
        cutDepth={5}
        trenchWidth={3}
        pipeDiameter={8}
        webglSupportedOverride={true}
      />,
    );

    const canvas = screen.getByTestId('mock-webgl-canvas');
    expect(canvas.getAttribute('tabindex')).toBe('-1');
    expect(canvas.getAttribute('aria-hidden')).toBe('true');

    const explodeBtn = screen.getByRole('button', { name: 'Explode Layers' });
    const resetBtn = screen.getByRole('button', { name: 'Reset View' });
    expect(explodeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(lastSceneProps?.exploded).toBe(false);

    const visual = screen.getByRole('img');
    expect(visual.getAttribute('aria-label')).toContain('assembled');

    fireEvent.click(explodeBtn);
    expect(explodeBtn.getAttribute('aria-pressed')).toBe('true');
    expect(lastSceneProps?.exploded).toBe(true);
    expect(visual.getAttribute('aria-label')).toContain('exploded vertically by layer');

    const beforeReset = lastSceneProps?.resetToken ?? 0;
    fireEvent.click(resetBtn);
    expect(lastSceneProps?.resetToken).toBe(beforeReset + 1);
  });

  it('switches to fallback UI on webglcontextlost and allows retry', () => {
    render(
      <TrenchVisualizer3D
        pipeRunLength={500}
        cutDepth={5}
        trenchWidth={3}
        pipeDiameter={8}
        webglSupportedOverride={true}
      />,
    );

    const canvas = screen.getByTestId('mock-webgl-canvas');
    expect(lastCreatedCallback).not.toBeNull();

    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    fireEvent(canvas, lostEvent);
    expect(lostEvent.defaultPrevented).toBe(true);
    expect(screen.getByText('WebGL 3D View Unavailable')).toBeTruthy();

    const retryBtn = screen.getByRole('button', { name: 'Retry 3D View' });
    fireEvent.click(retryBtn);
    expect(screen.getByTestId('r3f-canvas-mock')).toBeTruthy();
  });

  it('propagates prefers-reduced-motion: reduce to the 3D scene', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion: reduce'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

    render(
      <TrenchVisualizer3D
        pipeRunLength={500}
        cutDepth={5}
        trenchWidth={3}
        pipeDiameter={8}
        webglSupportedOverride={true}
      />,
    );

    expect(lastSceneProps?.reducedMotion).toBe(true);
    vi.unstubAllGlobals();
  });

  it('defers mounting TrenchVisualizer3D until IntersectionObserver fires', async () => {
    const observerCallbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void> = [];
    const disconnect = vi.fn();
    class FakeIntersectionObserver {
      constructor(cb: (entries: Array<{ isIntersecting: boolean }>) => void) {
        observerCallbacks.push(cb);
      }
      observe = vi.fn();
      disconnect = disconnect;
    }

    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);

    render(
      <TrenchVisualizerSection
        pipeRunLength={500}
        cutDepth={5}
        trenchWidth={3}
        pipeDiameter={8}
      />,
    );

    expect(screen.getByTestId('trench-visualizer-placeholder')).toBeTruthy();
    expect(screen.queryByTestId('trench-visualizer-3d')).toBeNull();

    // Trigger viewport intersection
    observerCallbacks[0]?.([{ isIntersecting: true }]);

    const mounted = await screen.findByTestId('trench-visualizer-3d');
    expect(mounted).toBeTruthy();
    expect(disconnect).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
