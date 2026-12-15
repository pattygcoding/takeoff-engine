import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { getTranslation } from '@/core/lib/shared/i18n';

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, string | number | undefined>) => getTranslation(key, params, 'en'),
    language: 'en',
    setLanguage: () => {},
  }),
}));

import DemoVideo from '@/core/components/landing/DemoVideo';

/** jsdom has no media stack; stub the two methods the component calls. */
function stubMediaElement() {
  const playSpy = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(() => Promise.resolve());
  const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  return { playSpy, pauseSpy };
}

function stubMatchMedia(reducedMotion: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: reducedMotion && query.includes('prefers-reduced-motion: reduce'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe('DemoVideo', () => {
  afterEach(() => {
    cleanup();
    delete (document as { hidden?: boolean }).hidden;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders a muted, looping 16:9 video with WebM first, the MP4 fallback and the poster', () => {
    stubMatchMedia(false);
    stubMediaElement();
    const { container } = render(<DemoVideo />);

    const video = container.querySelector('video');
    expect(video).toBeTruthy();
    expect(video?.getAttribute('poster')).toBe('/product/demo/takeoff-engine-demo-poster.webp');
    expect(video?.muted).toBe(true);
    expect(video?.loop).toBe(true);
    expect(video?.autoplay).toBe(true);
    expect(video?.controls).toBe(false);
    expect(video?.getAttribute('preload')).toBe('metadata');
    expect(video?.hasAttribute('playsinline') || video?.playsInline).toBe(true);
    expect(video?.getAttribute('aria-label')).toBe(
      'Recorded product demo: uploading a takeoff spreadsheet through to exporting a proposal.',
    );

    const sources = Array.from(video?.querySelectorAll('source') ?? []);
    expect(sources.map((source) => source.getAttribute('type'))).toEqual(['video/webm', 'video/mp4']);
    expect(sources.map((source) => source.getAttribute('src'))).toEqual([
      '/product/demo/takeoff-engine-demo.webm',
      '/product/demo/takeoff-engine-demo.mp4',
    ]);
    expect(video?.querySelectorAll('track')).toHaveLength(0);
  });

  it('does not autoplay under prefers-reduced-motion and exposes play/pause controls instead', () => {
    stubMatchMedia(true);
    const { playSpy, pauseSpy } = stubMediaElement();
    const { container } = render(<DemoVideo />);

    const video = container.querySelector('video');
    expect(video?.autoplay).toBe(false);
    expect(video?.controls).toBe(true);
    expect(pauseSpy).toHaveBeenCalled();
    expect(playSpy).not.toHaveBeenCalled();
  });

  it('pauses while the tab is hidden and resumes when it becomes visible', () => {
    stubMatchMedia(false);
    const { playSpy, pauseSpy } = stubMediaElement();
    render(<DemoVideo />);
    playSpy.mockClear();
    pauseSpy.mockClear();

    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(playSpy).toHaveBeenCalledTimes(1);
  });
});
