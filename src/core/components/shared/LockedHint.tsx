import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { useModalDialog } from '@/core/lib/shared/useModalDialog';

interface LockedHintProps {
  /** When false the wrapped control renders untouched — no overlay, tooltip or dialog. */
  active: boolean;
  /** Heading for the hover card and the tap dialog. */
  title: string;
  /** The concrete reason the control is unavailable. */
  reason: string;
  /** Label for the dialog's dismiss button, so this component stays translation-agnostic. */
  closeLabel: string;
  children: ReactNode;
}

/**
 * Explains a disabled control instead of leaving it silently greyed out.
 *
 * A disabled `<button>` swallows clicks and cannot be focused, so this wraps it in a transparent,
 * focusable catcher: hovering (or keyboard focus) shows the reason as a tooltip, and clicking or
 * tapping opens the same explanation in a small dialog — the only way a touch user could ever learn
 * why the action is off. Pointer events are filtered so touch taps do not leave a hover card behind.
 *
 * The wrapped control keeps its own `disabled` and `title` attributes, so screen readers and tests
 * still see the original semantics.
 */
export default function LockedHint({
  active,
  title,
  reason,
  closeLabel,
  children,
}: Readonly<LockedHintProps>) {
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLSpanElement>(null);
  const id = useId();

  // Esc closes the dialog, matching every other modal in the app. useModalDialog traps focus inside
  // the explanation, takes focus on open, locks background scroll and restores the trigger on close.
  useEffect(() => {
    if (!dialogOpen) return undefined;
    closeRef.current?.focus();
    return undefined;
  }, [dialogOpen]);
  useModalDialog(dialogOpen, dialogRef, () => setDialogOpen(false));

  if (!active) return <>{children}</>;

  const openDialog = () => {
    setTooltipOpen(false);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  };

  return (
    <span className="relative inline-flex">
      {children}

      <span
        ref={triggerRef}
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        aria-label={`${title}. ${reason}`}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'touch') setTooltipOpen(true);
        }}
        onPointerLeave={() => setTooltipOpen(false)}
        onFocus={() => setTooltipOpen(true)}
        onBlur={() => setTooltipOpen(false)}
        onClick={openDialog}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openDialog();
          }
        }}
        className="absolute inset-0 z-10 cursor-not-allowed rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-50 dark:focus-visible:ring-offset-slate-900"
      />

      {tooltipOpen && !dialogOpen && (
        <span
          role="tooltip"
          className="pointer-events-none absolute left-1/2 top-full z-30 mt-2 w-72 -translate-x-1/2 animate-fade-in rounded-xl border border-violet-200 bg-white p-3 text-left shadow-xl dark:border-violet-800 dark:bg-slate-900"
        >
          <span
            aria-hidden="true"
            className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 border-t border-l border-violet-200 bg-white dark:border-violet-800 dark:bg-slate-900"
          />
          <span className="flex items-start gap-2">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-bold text-slate-900 dark:text-white">{title}</span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                {reason}
              </span>
            </span>
          </span>
        </span>
      )}

      {dialogOpen && (
        <span className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <span
            aria-hidden="true"
            className="absolute inset-0 animate-fade-in bg-slate-900/60 backdrop-blur-sm"
            onClick={closeDialog}
          />
          <span
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-reason`}
            className="relative w-full max-w-sm animate-fade-in rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <span className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span
                  id={`${id}-title`}
                  className="block text-sm font-bold text-slate-900 dark:text-white"
                >
                  {title}
                </span>
                <span
                  id={`${id}-reason`}
                  className="mt-1 block text-xs leading-relaxed text-slate-600 dark:text-slate-300"
                >
                  {reason}
                </span>
              </span>
            </span>

            <span className="mt-5 flex justify-end">
              <button
                ref={closeRef}
                type="button"
                onClick={closeDialog}
                className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-violet-700"
              >
                {closeLabel}
              </button>
            </span>
          </span>
        </span>
      )}
    </span>
  );
}

