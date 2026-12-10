import type { CSSProperties, HTMLAttributes } from 'react';

interface ShineBorderProps extends HTMLAttributes<HTMLDivElement> {
  /** Thickness of the animated ring, in pixels. */
  borderWidth?: number;
  /** Seconds for one full sweep. */
  duration?: number;
  /** One colour or a colour list; the radial highlight fades between them. */
  shineColor?: string | string[];
}

/**
 * Animated border highlight, adapted from Magic UI's `shine-border` for this codebase (Tailwind v4,
 * no `cn` helper, no `motion` dependency).
 *
 * Renders an absolutely-positioned ring inside a `rounded-[inherit]` box, so the host element only
 * has to be `relative overflow-hidden`. The `motion-safe` prefix means a visitor who prefers reduced
 * motion sees a static border instead of the sweep.
 */
export default function ShineBorder({
  borderWidth = 1,
  duration = 14,
  shineColor = '#000000',
  className = '',
  style,
  ...props
}: Readonly<ShineBorderProps>) {
  const colors = Array.isArray(shineColor) ? shineColor.join(',') : shineColor;

  return (
    <div
      aria-hidden="true"
      style={
        {
          '--shine-duration': `${duration}s`,
          backgroundImage: `radial-gradient(transparent, transparent, ${colors}, transparent, transparent)`,
          backgroundSize: '300% 300%',
          mask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMask: 'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
          WebkitMaskComposite: 'xor',
          maskComposite: 'exclude',
          padding: `${borderWidth}px`,
          ...style,
        } as CSSProperties
      }
      className={`motion-safe:animate-shine pointer-events-none absolute inset-0 size-full rounded-[inherit] will-change-[background-position] ${className}`}
      {...props}
    />
  );
}
