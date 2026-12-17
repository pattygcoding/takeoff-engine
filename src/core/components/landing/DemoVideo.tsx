import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';

const POSTER = '/product/demo/takeoff-engine-demo-poster.webp';
const WEBM = '/product/demo/takeoff-engine-demo.webm';
const MP4 = '/product/demo/takeoff-engine-demo.mp4';

/** iOS Safari exposes fullscreen only on the video element itself (`webkitEnterFullscreen`). */
type FullscreenVideoElement = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/** Autoplay can be rejected; only show Pause after playback really starts. */
async function startPlayback(video: HTMLVideoElement): Promise<boolean> {
  try {
    await video.play();
    return true;
  } catch {
    return false;
  }
}

/**
 * Silent landing-page demo with accessible playback controls in every motion mode, set in a plain
 * bordered frame (no window-chrome banner, so the recording gets the whole frame). The expand
 * control asks the browser to put the frame in its top layer so the recorded spreadsheet numbers
 * can be inspected at full screen size.
 */
export default function DemoVideo() {
  const { t } = useTranslation();
  const frameRef = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playingRef = useRef(false);
  const manuallyPausedRef = useRef(false);
  const resumeAfterVisibilityRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  const updatePlaying = (playing: boolean) => {
    playingRef.current = playing;
    setIsPlaying(playing);
  };

  const play = async () => {
    const video = videoRef.current;
    if (!video) return;
    updatePlaying(await startPlayback(video));
  };

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);

  // Autoplay while motion is allowed; keep the poster paused when it is not.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (reducedMotion) {
      video.pause();
      updatePlaying(false);
      return;
    }
    void play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  // Pause in a hidden tab without ever overriding a manual pause.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onVisibility = () => {
      if (document.hidden) {
        resumeAfterVisibilityRef.current = playingRef.current && !manuallyPausedRef.current;
        video.pause();
        updatePlaying(false);
      } else if (resumeAfterVisibilityRef.current && !reducedMotion) {
        resumeAfterVisibilityRef.current = false;
        void play();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  // Track the browser's fullscreen element so the expand control stays labelled correctly however
  // fullscreen is left (button, Escape, or the browser chrome).
  useEffect(() => {
    const onFullscreenChange = () => {
      const frame = frameRef.current;
      setIsFullscreen(Boolean(frame && document.fullscreenElement === frame));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleFullscreen = async () => {
    const frame = frameRef.current;
    if (!frame) return;
    try {
      if (document.fullscreenElement) {
        if (typeof document.exitFullscreen === 'function') await document.exitFullscreen();
        return;
      }
      if (typeof frame.requestFullscreen === 'function') {
        await frame.requestFullscreen();
        return;
      }
      (videoRef.current as FullscreenVideoElement | null)?.webkitEnterFullscreen?.();
    } catch {
      // A refused fullscreen request (permissions, embedded frame policy) leaves the inline
      // player exactly as it was.
    }
  };

  const togglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      manuallyPausedRef.current = true;
      resumeAfterVisibilityRef.current = false;
      video.pause();
      updatePlaying(false);
      return;
    }
    manuallyPausedRef.current = false;
    void play();
  };

  const restart = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    manuallyPausedRef.current = false;
    void play();
  };

  const playbackLabel = isPlaying ? t('core.landing.demo.pause') : t('core.landing.demo.play');
  const fullscreenLabel = isFullscreen ? t('core.landing.demo.exitFullscreen') : t('core.landing.demo.fullscreen');
  const controlClass =
    'inline-flex min-h-9 cursor-pointer items-center gap-2 border border-[var(--lp-ink)]/20 px-3 py-1.5 text-xs font-bold text-[var(--lp-ink)] transition hover:bg-[var(--lp-tint)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lp-ink)]';

  return (
    <figure
      ref={frameRef}
      className="lp-demo-frame overflow-hidden border-2 border-[var(--lp-ink)] bg-[var(--lp-card)] shadow-[var(--lp-shadow-frame)]"
    >
      {/* Short URL shown above the recording; display only, not a link. */}
      <div className="border-b border-[var(--lp-rule)] bg-[var(--lp-card)] px-3 py-2 text-center font-mono text-[11.5px] tracking-[0.02em] text-[var(--lp-muted)]">
        takeoffengine.com/demo
      </div>

      <div className="lp-demo-stage relative aspect-video w-full overflow-hidden bg-[var(--lp-inverse)]">
        <video
          id="product-demo-video"
          ref={videoRef}
          className="block h-full w-full object-cover"
          poster={POSTER}
          autoPlay={!reducedMotion}
          loop
          muted
          playsInline
          preload="metadata"
          aria-label={t('core.landing.demo.videoLabel')}
          onPlay={() => updatePlaying(true)}
          onPause={() => updatePlaying(false)}
        >
          <source src={WEBM} type="video/webm" />
          <source src={MP4} type="video/mp4" />
        </video>
        {/* High-priority poster layer: the hero's first meaningful paint, so the browser fetches
            it ahead of the video metadata and it stays visible while motion is reduced. */}
        <img
          src={POSTER}
          alt=""
          aria-hidden="true"
          fetchPriority="high"
          decoding="async"
          className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
            isPlaying ? 'opacity-0' : 'opacity-100'
          }`}
        />
      </div>

      <figcaption className="flex flex-wrap items-center gap-2 border-t border-[var(--lp-rule)] bg-[var(--lp-card)] px-3 py-2.5">
        <button
          type="button"
          aria-controls="product-demo-video"
          aria-label={playbackLabel}
          onClick={togglePlayback}
          className={controlClass}
        >
          {isPlaying ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          {playbackLabel}
        </button>
        <button
          type="button"
          aria-controls="product-demo-video"
          aria-label={t('core.landing.demo.restart')}
          onClick={restart}
          className={controlClass}
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t('core.landing.demo.restart')}
        </button>
        <button
          type="button"
          aria-controls="product-demo-video"
          aria-label={fullscreenLabel}
          aria-pressed={isFullscreen}
          onClick={() => void toggleFullscreen()}
          className={`${controlClass} sm:ml-auto`}
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          )}
          {fullscreenLabel}
        </button>
      </figcaption>
    </figure>
  );
}
