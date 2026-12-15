/**
 * The Takeoff Engine brand mark.
 *
 * A tower crane drawn as a "T" on a 32-unit grid: the cap beam is the jib, the column is the
 * mast, a tower head with cable stays sits on top, a trolley cable drops into a hook off the
 * jib, and the footing carries the brand accent. It reads as the T monogram first and as the
 * crane second, and stays sharp from a 16px tab icon to the 1200px OpenGraph card.
 *
 * The exact geometry is mirrored in `public/logo.svg`, `public/favicon.svg` and the OpenGraph
 * preview source (`public/og-preview.svg`); keep all four in sync when the mark changes.
 *
 * It is decorative: every call site renders the wordmark as translated text next to it.
 */
interface BrandMarkProps {
  className?: string;
  /** `on-dark` swaps the footing to the light accent for ink/dark panels. */
  variant?: 'default' | 'on-dark';
}

export default function BrandMark({ className = 'h-[26px] w-[26px]', variant = 'default' }: Readonly<BrandMarkProps>) {
  // Full class strings so Tailwind's scanner picks both accent utilities up.
  const accentClass = variant === 'on-dark' ? 'text-[#60a5fa]' : 'text-[var(--lp-accent)]';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      {/* Tower head, cap beam (jib) and column (mast). */}
      <path fill="currentColor" d="M13.5 5L16 0L18.5 5ZM0 5h32v5H0zM13 10h6v14h-6z" />
      {/* Cable stays from the tower head down to the jib tips. */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 1L1 5M16 1L31 5"
      />
      {/* Trolley cable dropping into the hook. */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M28 10V14A3 3 0 1 1 25 17"
      />
      {/* Footing — the one accent element. */}
      <path className={accentClass} fill="currentColor" d="M8 24h16v6H8z" />
    </svg>
  );
}
