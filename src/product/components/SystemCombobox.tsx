import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, KeyboardEvent } from 'react';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { useTranslation } from '@/core/components/context/I18nContext';

interface SystemComboboxProps {
  /** Current system value on the row. */
  value: string;
  /** Every selectable system: the common catalog plus anything imported or typed before. */
  options: readonly string[];
  /** Systems already present on this takeoff, listed in their own group first. */
  usedOptions?: readonly string[];
  onChange: (value: string) => void;
  disabled?: boolean;
  /** Optional DOM id so a `<label htmlFor>` in a modal can target the field. */
  id?: string;
  ariaLabel: string;
  /** `cell` sits borderless inside the grid; `field` matches the modal inputs. */
  variant?: 'cell' | 'field';
}

/** One row in the menu: an existing system, or the typed value offered as a new category. */
interface MenuEntry {
  kind: 'option' | 'create';
  value: string;
  used: boolean;
}

const EDGE_GAP = 8;
const MENU_WIDTH = 288;
const MENU_MAX_HEIGHT = 300;

/**
 * A searchable, free-text replacement for the system `<select>`.
 *
 * The old picker only listed four defaults plus whatever the file already contained, so an
 * estimator could not categorise a row into a trade the import did not carry. This control always
 * offers the full common catalog, lists systems already used on the takeoff first (which is how
 * AI-imported categories surface), and turns any typed text into a new category on Enter.
 *
 * The menu is portalled and fixed-positioned because the grid scrolls horizontally; a menu rendered
 * inside a cell would be clipped by that scroll container.
 */
export default function SystemCombobox({
  value,
  options,
  usedOptions = [],
  onChange,
  disabled = false,
  id,
  ariaLabel,
  variant = 'cell',
}: Readonly<SystemComboboxProps>) {
  const { t } = useTranslation();
  const listId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [query, setQuery] = useState('');
  const [highlighted, setHighlighted] = useState(0);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});

  // The field mirrors the row except while the user is typing into an open menu.
  useEffect(() => {
    if (!open) setDraft(value);
  }, [value, open]);

  // A fixed menu cannot follow the grid or the window, so dismiss it instead of letting it drift.
  // Scrolls produced by the menu's own list must not count, or the list could never be scrolled.
  useEffect(() => {
    if (!open) return undefined;
    const close = (event: Event) => {
      if (menuRef.current && event.target instanceof Node && menuRef.current.contains(event.target)) {
        return;
      }
      setOpen(false);
      setQuery('');
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  // A click outside dismisses without committing the unsubmitted draft.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (wrapperRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      setQuery('');
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const openMenu = (nextQuery = '') => {
    if (disabled) return;
    const rect = wrapperRef.current?.getBoundingClientRect();
    const viewportWidth = window.innerWidth || MENU_WIDTH + EDGE_GAP * 2;
    const viewportHeight = window.innerHeight || MENU_MAX_HEIGHT + EDGE_GAP * 2;
    const width = Math.max(rect?.width ?? 0, MENU_WIDTH);
    const top = rect?.top ?? 0;
    const bottom = rect?.bottom ?? 0;
    const spaceBelow = viewportHeight - bottom - EDGE_GAP;
    const openUpwards = spaceBelow < 220 && top > spaceBelow;

    setMenuStyle({
      position: 'fixed',
      width,
      left: Math.max(EDGE_GAP, Math.min(rect?.left ?? EDGE_GAP, viewportWidth - width - EDGE_GAP)),
      maxHeight: Math.min(MENU_MAX_HEIGHT, Math.max(160, openUpwards ? top - EDGE_GAP * 2 : spaceBelow)),
      ...(openUpwards
        ? { bottom: viewportHeight - top + 6 }
        : { top: bottom + 6 }),
    });
    setQuery(nextQuery);
    setHighlighted(0);
    setOpen(true);
  };

  /** Cancels an open edit: the row keeps its value and the typed text is thrown away. */
  const closeMenu = () => {
    setOpen(false);
    setQuery('');
    setDraft(value);
  };

  const choose = (next: string) => {
    const trimmed = next.trim();
    onChange(trimmed);
    setDraft(trimmed);
    setOpen(false);
    setQuery('');
    inputRef.current?.focus();
  };

  /** Used-in-takeoff entries first, then the catalog, prefixed by a create row for new text. */
  const entries = useMemo<MenuEntry[]>(() => {
    if (!open) return [];
    const needle = query.trim().toLowerCase();
    const matches = (candidate: string) => !needle || candidate.toLowerCase().includes(needle);
    const used = Array.from(new Set(usedOptions.map((s) => s.trim()).filter(Boolean)));
    const usedLower = new Set(used.map((s) => s.toLowerCase()));
    const all = Array.from(new Set(options.map((s) => s.trim()).filter(Boolean)));
    const typed = query.trim();
    const hasExact = [...used, ...all].some((s) => s.toLowerCase() === typed.toLowerCase());

    return [
      ...(typed && !hasExact ? [{ kind: 'create' as const, value: typed, used: false }] : []),
      ...used.filter(matches).map((s) => ({ kind: 'option' as const, value: s, used: true })),
      ...all
        .filter((s) => !usedLower.has(s.toLowerCase()) && matches(s))
        .map((s) => ({ kind: 'option' as const, value: s, used: false })),
    ];
  }, [open, options, usedOptions, query]);

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      if (entries.length > 0) {
        const delta = event.key === 'ArrowDown' ? 1 : -1;
        setHighlighted((previous) => (previous + delta + entries.length) % entries.length);
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      // Enter only commits once the user has narrowed the list, so opening and pressing Enter
      // cannot silently rewrite the row with whichever option happens to be first.
      if (!query.trim()) {
        closeMenu();
        return;
      }
      const entry = entries[highlighted];
      if (entry) choose(entry.value);
      return;
    }
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      closeMenu();
      return;
    }
    if (event.key === 'Tab' && open) {
      setOpen(false);
      setQuery('');
    }
  };

  const wrapperClass =
    variant === 'field'
      ? 'flex w-full items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 focus-within:ring-2 focus-within:ring-blue-500 dark:border-slate-700 dark:bg-slate-800'
      : 'flex w-full items-center gap-1 rounded-md px-1 py-0.5 hover:bg-slate-100/70 focus-within:bg-white focus-within:ring-1 focus-within:ring-blue-400 dark:hover:bg-slate-800/60 dark:focus-within:bg-slate-900';

  const inputClass =
    variant === 'field'
      ? 'min-w-0 flex-1 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed disabled:opacity-80 dark:text-slate-100'
      : 'min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-700 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed disabled:opacity-80 dark:text-slate-300';


  return (
    <div ref={wrapperRef} className="relative min-w-0">
      <div className={wrapperClass}>
        <input
          ref={inputRef}
          type="text"
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && entries[highlighted] ? `${listId}-opt-${highlighted}` : undefined
          }
          aria-label={ariaLabel}
          value={draft}
          disabled={disabled}
          placeholder={value ? undefined : t('product.takeoffGrid.systemSearchPlaceholder')}
          onClick={() => {
            if (!open) openMenu();
          }}
          onChange={(event) => {
            const next = event.target.value;
            setDraft(next);
            setHighlighted(0);
            if (open) setQuery(next);
            else openMenu(next);
          }}
          onKeyDown={handleKeyDown}
          className={inputClass}
        />
        {!disabled && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={t('product.takeoffGrid.systemShowOptions', 'Show system options')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => (open ? closeMenu() : openMenu())}
            className="shrink-0 cursor-pointer rounded p-0.5 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        )}
      </div>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            style={menuStyle}
            className="z-[80] flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div
              id={listId}
              role="listbox"
              aria-label={ariaLabel}
              className="min-h-0 flex-1 overflow-y-auto p-1"
            >
              {entries.length === 0 ? (
                <p className="px-2 py-3 text-center text-[11px] text-slate-400">
                  {t('product.takeoffGrid.systemNoMatches', 'No matching systems')}
                </p>
              ) : (
                entries.map((entry, index) => {
                  const previous = entries[index - 1];
                  const showUsedHeader = entry.used && !previous?.used;
                  const showCommonHeader =
                    !entry.used &&
                    entry.kind === 'option' &&
                    (!previous || previous.used || previous.kind === 'create');
                  const isSelected =
                    entry.kind === 'option' &&
                    entry.value.toLowerCase() === value.trim().toLowerCase();
                  const isHighlighted = index === highlighted;

                  return (
                    <Fragment key={`${entry.kind}-${entry.value}`}>
                      {showUsedHeader && (
                        <p className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 dark:text-slate-500">
                          {t('product.takeoffGrid.systemUsedLabel', 'Used in this takeoff')}
                        </p>
                      )}
                      {showCommonHeader && (
                        <p className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-400 dark:text-slate-500">
                          {t('product.takeoffGrid.systemCommonLabel', 'Common systems')}
                        </p>
                      )}
                      <button
                        type="button"
                        role="option"
                        id={`${listId}-opt-${index}`}
                        aria-selected={isSelected}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseEnter={() => setHighlighted(index)}
                        onClick={() => choose(entry.value)}
                        className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                          isHighlighted
                            ? 'bg-blue-50 text-blue-900 dark:bg-blue-950/60 dark:text-blue-100'
                            : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {entry.kind === 'create' ? (
                          <>
                            <Plus
                              className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {t('product.takeoffGrid.systemCreateOption', { value: entry.value })}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="truncate">{entry.value}</span>
                            {isSelected && (
                              <Check className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            )}
                          </>
                        )}
                      </button>
                    </Fragment>
                  );
                })
              )}
            </div>
            <p className="border-t border-slate-100 px-2.5 py-1.5 text-[10px] leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
              {t(
                'product.takeoffGrid.systemHint',
                'Type to create your own. AI-imported systems appear here too.',
              )}
            </p>
          </div>,
          document.body,
        )}
    </div>
  );
}

