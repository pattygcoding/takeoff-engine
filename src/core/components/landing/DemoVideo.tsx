import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';

const POSTER = '/product/demo/takeoff-engine-demo-poster.webp';
const WEBM = '/product/demo/takeoff-engine-demo.webm';
const MP4 = '/product/demo/takeoff-engine-demo.mp4';

/** Autoplay can be rejected; only show Pause after playback really starts. */
async function startPlayback(video: HTMLVideoElement): Promise<boolean> {
  try {
    await video.play();
    return true;
  } catch {
    return false;
  }
}

/** Silent landing-page demo with accessible playback controls in every motion mode. */
export default function DemoVideo() {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const playingRef = useRef(false);
  const manuallyPausedRef = useRef(false);
  const resumeAfterVisibilityRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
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
  const controlClass =
    'inline-flex min-h-9 cursor-pointer items-center gap-2 border border-[var(--lp-ink)]/20 px-3 py-1.5 text-xs font-bold text-[var(--lp-ink)] transition hover:bg-[var(--lp-tint)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--lp-ink)]';

  return (
    <figure className="border border-[var(--lp-ink)]/15 shadow-[0_24px_60px_-32px_rgba(15,23,42,0.45)] bg-[var(--lp-paper)]">
      <video
        id="product-demo-video"
        ref={videoRef}
        className="block w-full aspect-video"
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
      <figcaption className="flex flex-wrap items-center gap-2 border-t border-[var(--lp-ink)]/15 px-3 py-2.5">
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
      </figcaption>
    </figure>
  );
}
