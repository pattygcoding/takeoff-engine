import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';

interface InteractiveHoverButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
}

/**
 * Primary call to action whose dot grows to fill the button while the label slides out and an arrow
 * slides in. Adapted from Magic UI's `interactive-hover-button` for this codebase (Tailwind v4, no
 * `cn` helper) and re-coloured with the shared --lp-* palette so it matches the landing page CTAs
 * and the 36px controls beside it in the app header.
 *
 * Every current caller navigates programmatically, so this stays a plain `button`.
 */
export default function InteractiveHoverButton({
  children,
  className = '',
  ...props
}: Readonly<InteractiveHoverButtonProps>) {
  return (
    <button
      type="button"
      className={`group relative inline-flex h-9 shrink-0 cursor-pointer items-center justify-center overflow-hidden border border-[var(--lp-ink)] bg-[var(--lp-ink)] px-3 text-[13px] font-semibold text-[var(--lp-paper)] transition-colors duration-300 hover:border-[var(--lp-accent)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-4 ${className}`}
      {...props}
    >
      <span className="flex items-center justify-center gap-2">
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 bg-[var(--lp-accent)] transition-transform duration-300 ease-out group-hover:scale-[60] group-disabled:scale-100"
        />
        <span className="whitespace-nowrap transition-all duration-300 ease-out group-hover:translate-x-10 group-hover:opacity-0 group-disabled:translate-x-0 group-disabled:opacity-100">
          {children}
        </span>
      </span>

      <span
        aria-hidden="true"
        className="absolute inset-0 z-10 flex translate-x-10 items-center justify-center gap-1.5 whitespace-nowrap text-white opacity-0 transition-all duration-300 ease-out group-hover:translate-x-0 group-hover:opacity-100 group-disabled:translate-x-10 group-disabled:opacity-0"
      >
        {children}
        <ArrowRight aria-hidden="true" className="h-4 w-4" />
      </span>
    </button>
  );
}
