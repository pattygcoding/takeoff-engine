import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '@/core/components/context/I18nContext';

const POSTER = '/product/demo/takeoff-engine-demo-poster.webp';
const WEBM = '/product/demo/takeoff-engine-demo.webm';
const MP4 = '/product/demo/takeoff-engine-demo.mp4';

/**
 * The recorded end-to-end product demo on the public landing page.
 *
 * The clip is silent by design: neither encode contains an audio stream, the
 * element is always muted, and no volume UI ships with it. WebM is listed first
 * because it is the smaller file served to Chrome/Firefox; Safari falls back to
 * the MP4. `preload="metadata"` keeps both files off the critical path.
 *
 * Reduced motion: the video does not autoplay; the poster stays visible and the
 * native controls provide a play/pause toggle. The OS setting is also watched
 * live so toggling it updates the component without a reload.
 */
export default function DemoVideo() {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    query.addEventListener?.('change', onChange);
    return () => query.removeEventListener?.('change', onChange);
  }, []);

  // Muted autoplay while motion is allowed; poster + paused when it is not.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (reducedMotion) {
      video.pause();
      return;
    }
    const attempt = video.play();
    if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {});
  }, [reducedMotion]);

  // Never keep the demo playing in a hidden tab.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const resume = () => {
      if (reducedMotion) return;
      const attempt = video.play();
      if (attempt && typeof attempt.catch === 'function') attempt.catch(() => {});
    };
    const onVisibility = () => {
      if (document.hidden) video.pause();
      else resume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [reducedMotion]);

  return (
    <figure className="border border-[var(--lp-ink)]/15 shadow-[0_24px_60px_-32px_rgba(15,23,42,0.45)] bg-[var(--lp-paper)]">
      <video
        ref={videoRef}
        className="block w-full aspect-video"
        poster={POSTER}
        autoPlay={!reducedMotion}
        loop
        muted
        playsInline
        preload="metadata"
        controls={reducedMotion}
        aria-label={t('core.landing.demo.videoLabel')}
      >
        <source src={WEBM} type="video/webm" />
        <source src={MP4} type="video/mp4" />
      </video>
    </figure>
  );
}
