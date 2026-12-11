import { useCallback, useRef } from 'react';
import { flushSync } from 'react-dom';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/core/components/context/ThemeContext';

/** The subset of the View Transitions API this component uses. */
type ViewTransitionHandle = {
  ready: Promise<void>;
  finished: Promise<void>;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => ViewTransitionHandle;
};

const DEFAULT_DURATION = 480;

/**
 * Theme toggle with a circular View Transitions reveal, adapted from Magic UI's
 * `animated-theme-toggler` for this codebase (Tailwind v4, no `cn` helper, and the app's own
 * `ThemeProvider` instead of next-themes).
 *
 * The new theme is painted inside `document.startViewTransition` and then revealed by an animated
 * `clip-path` that grows from the button. Browsers without the API — and visitors who prefer
 * reduced motion — get the instant class swap the rest of the app already uses.
 *
 * The matching `::view-transition-old/new(root)` reset lives in `src/index.css`.
 */
export default function AnimatedThemeToggler({
  className = '',
  duration = DEFAULT_DURATION,
  title,
  label,
}: Readonly<{ className?: string; duration?: number; title?: string; label?: string }>) {
  const { isDark, toggleTheme } = useTheme();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isTransitioningRef = useRef(false);

  const handleToggle = useCallback(() => {
    const button = buttonRef.current;
    const viewTransitionDocument = document as ViewTransitionDocument;
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (
      !button ||
      isTransitioningRef.current ||
      prefersReducedMotion ||
      document.visibilityState !== 'visible' ||
      typeof viewTransitionDocument.startViewTransition !== 'function'
    ) {
      toggleTheme();
      return;
    }

    // innerWidth/innerHeight (not visualViewport) so the percentages resolve against the snapshot
    // reference box, which includes classic scrollbars.
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const { top, left, width, height } = button.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const radius = Math.hypot(
      Math.max(x, viewportWidth - x),
      Math.max(y, viewportHeight - y),
    );

    // Percentages (not px) keep the clip aligned at fractional display scales, which is why Magic UI
    // moved away from pixel coordinates (#989).
    const toX = (value: number) => `${(value / viewportWidth) * 100}%`;
    const toY = (value: number) => `${(value / viewportHeight) * 100}%`;
    const origin = `${toX(x)} ${toY(y)}`;
    const radiusPercent = `${(radius / (Math.hypot(viewportWidth, viewportHeight) / Math.SQRT2)) * 100}%`;
    const clipPath = [`circle(0% at ${origin})`, `circle(${radiusPercent} at ${origin})`];

    const root = document.documentElement;
    root.dataset.magicuiThemeVt = 'active';
    root.style.setProperty('--magicui-theme-toggle-vt-duration', `${duration}ms`);
    // Pin the collapsed clip-path so Firefox does not paint the new theme unclipped before the
    // animation starts.
    root.style.setProperty('--magicui-theme-vt-clip-from', clipPath[0]);

    // An occluded window can leave the transition waiting for its first frame forever. The theme
    // still has to change, so the watchdog falls back to the instant swap it never got.
    let settled = false;
    let watchdog = 0;

    const cleanup = () => {
      window.clearTimeout(watchdog);
      isTransitioningRef.current = false;
      delete root.dataset.magicuiThemeVt;
      root.style.removeProperty('--magicui-theme-toggle-vt-duration');
      root.style.removeProperty('--magicui-theme-vt-clip-from');
    };

    isTransitioningRef.current = true;
    // Called as a method of `document`: the native API throws "Illegal invocation" when detached
    // from it. `flushSync` commits the theme class inside the transition, so the new snapshot is
    // taken with the updated colours.
    const transition = viewTransitionDocument.startViewTransition?.(() => {
      if (settled) return;
      settled = true;
      flushSync(toggleTheme);
    });

    if (!transition) {
      settled = true;
      cleanup();
      toggleTheme();
      return;
    }

    watchdog = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        toggleTheme();
      }
      cleanup();
    }, duration + 800);

    void transition.finished.then(cleanup, cleanup);

    void transition.ready
      .then(() => {
        root.animate(
          { clipPath },
          {
            duration,
            easing: 'ease-in-out',
            fill: 'forwards',
            pseudoElement: '::view-transition-new(root)',
          },
        );
      })
      .catch(() => {});
  }, [duration, toggleTheme]);

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleToggle}
      className={className}
      title={title}
      aria-label={label ?? title}
    >
      {isDark ? <Sun aria-hidden="true" className="h-4 w-4" /> : <Moon aria-hidden="true" className="h-4 w-4" />}
    </button>
  );
}
