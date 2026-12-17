import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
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
      'Recorded product demo: AI spreadsheet import, estimate editing, document layouts and proposal sending.',
    );

    const sources = Array.from(video?.querySelectorAll('source') ?? []);
    expect(sources.map((source) => source.getAttribute('type'))).toEqual(['video/webm', 'video/mp4']);
    expect(sources.map((source) => source.getAttribute('src'))).toEqual([
      '/product/demo/takeoff-engine-demo.webm',
      '/product/demo/takeoff-engine-demo.mp4',
    ]);
    expect(video?.querySelectorAll('track')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Go back to start' })).toBeTruthy();
  });

  it('does not autoplay under prefers-reduced-motion and still exposes the custom controls', () => {
    stubMatchMedia(true);
    const { playSpy, pauseSpy } = stubMediaElement();
    const { container } = render(<DemoVideo />);

    expect(container.querySelector('video')?.autoplay).toBe(false);
    expect(container.querySelector('video')?.controls).toBe(false);
    expect(screen.getByRole('button', { name: 'Play demo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go back to start' })).toBeTruthy();
    expect(pauseSpy).toHaveBeenCalled();
    expect(playSpy).not.toHaveBeenCalled();
  });

  it('plays, pauses and goes back to the beginning on request', async () => {
    stubMatchMedia(false);
    const { playSpy, pauseSpy } = stubMediaElement();
    const { container } = render(<DemoVideo />);

    fireEvent.click(await screen.findByRole('button', { name: 'Pause demo' }));
    expect(pauseSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Play demo' })).toBeTruthy();

    playSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Play demo' }));
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));

    const video = container.querySelector('video')!;
    video.currentTime = 19;
    playSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Go back to start' }));
    expect(video.currentTime).toBe(0);
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
  });

  it('pauses while the tab is hidden and resumes when it becomes visible', async () => {
    stubMatchMedia(false);
    const { playSpy, pauseSpy } = stubMediaElement();
    render(<DemoVideo />);
    await screen.findByRole('button', { name: 'Pause demo' });
    playSpy.mockClear();
    pauseSpy.mockClear();

    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pauseSpy).toHaveBeenCalledTimes(1);

    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(playSpy).toHaveBeenCalledTimes(1));
  });

  it('does not resume a manually paused video when the tab becomes visible', async () => {
    stubMatchMedia(false);
    const { playSpy } = stubMediaElement();
    render(<DemoVideo />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pause demo' }));
    playSpy.mockClear();

    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(playSpy).not.toHaveBeenCalled();
  });

  it('renders a plain frame with a high-priority poster and an expand control', () => {
    stubMatchMedia(false);
    stubMediaElement();
    const { container } = render(<DemoVideo />);

    // A plain centered URL sits above the recording; it is display only, not a link.
    const figure = container.querySelector('figure')!;
    const urlBanner = figure.firstElementChild as HTMLElement;
    expect(urlBanner.tagName).toBe('DIV');
    expect(urlBanner.textContent).toBe('takeoffengine.com/demo');
    expect(screen.queryByRole('link', { name: 'takeoffengine.com/demo' })).toBeNull();
    expect(urlBanner.nextElementSibling?.className).toContain('lp-demo-stage');
    expect(screen.queryByText('app.takeoffengine.com/takeoff')).toBeNull();
    const poster = container.querySelector('img');
    expect(poster?.getAttribute('src')).toBe('/product/demo/takeoff-engine-demo-poster.webp');
    expect(poster?.getAttribute('alt')).toBe('');
    expect(poster?.getAttribute('fetchpriority')).toBe('high');

    const expand = screen.getByRole('button', { name: 'View demo full screen' });
    expect(expand.getAttribute('aria-controls')).toBe('product-demo-video');
    expect(expand.getAttribute('aria-pressed')).toBe('false');
  });

  it('expands the frame into browser fullscreen and labels the exit control', async () => {
    stubMatchMedia(true);
    stubMediaElement();
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    const exitFullscreen = vi.fn().mockResolvedValue(undefined);
    const originalRequest = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'requestFullscreen');
    const originalExit = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', { configurable: true, value: requestFullscreen });
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exitFullscreen });
    try {
      const { container } = render(<DemoVideo />);
      const frame = container.querySelector('figure')!;

      fireEvent.click(screen.getByRole('button', { name: 'View demo full screen' }));
      await waitFor(() => expect(requestFullscreen).toHaveBeenCalledTimes(1));
      expect(requestFullscreen.mock.instances[0]).toBe(frame);

      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => frame });
      document.dispatchEvent(new Event('fullscreenchange'));
      const exit = await screen.findByRole('button', { name: 'Exit full screen' });
      expect(exit.getAttribute('aria-pressed')).toBe('true');

      fireEvent.click(exit);
      await waitFor(() => expect(exitFullscreen).toHaveBeenCalledTimes(1));

      Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
      document.dispatchEvent(new Event('fullscreenchange'));
      expect(await screen.findByRole('button', { name: 'View demo full screen' })).toBeTruthy();
    } finally {
      if (originalRequest) Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', originalRequest);
      else Reflect.deleteProperty(HTMLElement.prototype, 'requestFullscreen');
      if (originalExit) Object.defineProperty(document, 'exitFullscreen', originalExit);
      else Reflect.deleteProperty(document, 'exitFullscreen');
      Reflect.deleteProperty(document, 'fullscreenElement');
    }
  });
});
