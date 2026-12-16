import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Keyboard and focus behaviour for a modal rendered with the ARIA dialog pattern instead of the
 * native `<dialog>` element (`AccessibleDialog` covers every other dialog in the app).
 *
 * It exists only for the billing upgrade modal: Paddle opens its checkout as a sibling overlay
 * outside the dialog, and a native modal `<dialog>` would make that third-party overlay inert.
 * This hook keeps the modal's own focus trap, Escape-to-close, background scroll lock and focus
 * restoration without taking the rest of the document out of the top layer.
 */
export function useModalDialog(
  active: boolean,
  containerRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return undefined;
    const container = containerRef.current;
    const previousFocus = document.activeElement as HTMLElement | null;

    const focusableItems = (): HTMLElement[] => {
      if (!container) return [];
      return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.tabIndex !== -1 && element.getClientRects().length > 0,
      );
    };

    const first = focusableItems()[0];
    if (first) first.focus({ preventScroll: true });
    else container?.focus({ preventScroll: true });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !container) return;
      const items = focusableItems();
      if (items.length === 0) {
        event.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;
      const inside = Boolean(current && container.contains(current));
      if (event.shiftKey && (!inside || current === firstItem)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && (!inside || current === lastItem)) {
        event.preventDefault();
        firstItem.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [active, containerRef]);
}
