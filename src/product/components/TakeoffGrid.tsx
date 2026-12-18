import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChangeEvent, FormEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, LayoutTemplate, Plus, Search, Trash2, X } from 'lucide-react';
import { createBlankItem } from '@/product/lib/csv';
import {
  COLUMN_TYPES,
  COLUMN_WIDTH_PRESETS,
  MAX_COLUMN_WIDTH,
  MAX_CUSTOM_COLUMNS,
  MIN_COLUMN_WIDTH,
  addColumn,
  clampColumnWidth,
  clearColumnValues,
  coerceCustomFieldValue,
  getColumnCellValue,
  hiddenColumns,
  isNumericColumnType,
  mergeColumns,
  moveColumn,
  removeColumn,
  renameColumn,
  restoreColumn,
  setColumnCellValue,
  setColumnIncludeInDocuments,
  setColumnType,
  setColumnWidth,
  visibleColumns,
} from '@/product/lib/takeoffColumns';
import { applyColumnPreset, columnPresetsApi, presetColumns } from '@/product/lib/columnPresets';
import { useTranslation } from '@/core/components/context/I18nContext';
import type { ColumnDefinition, ColumnPreset, ColumnType, Rates, TakeoffItem } from '@/types/models';

/** Width a drag-resize starts from when the column has no width and the header cannot be measured. */
const FALLBACK_COLUMN_WIDTH = 160;

/** Viewport box of the header button an open column menu hangs off. */
interface ColumnMenuAnchor {
  key: string;
  top: number;
  bottom: number;
  left: number;
}

/** Width budget of the column menu, and how tall it may grow before it scrolls. */
const COLUMN_MENU_WIDTH = 224;
const COLUMN_MENU_MAX_HEIGHT = 360;
/** The preset menu needs room for a name plus its delete affordance. */
const PRESETS_MENU_WIDTH = 268;

/**
 * Fixed-position style for a header menu.
 *
 * The grid scrolls horizontally, so a menu positioned inside a header cell is clipped by that scroll
 * container. The menu is portalled to the body instead, then flipped up (and pulled left) as needed
 * so it always lands inside the viewport.
 */
function columnMenuStyle(anchor: ColumnMenuAnchor, width: number = COLUMN_MENU_WIDTH) {
  const gap = 6;
  const viewportWidth = window.innerWidth || width + gap * 2;
  const viewportHeight = window.innerHeight || COLUMN_MENU_MAX_HEIGHT + gap * 2;
  const spaceBelow = viewportHeight - anchor.bottom - gap;
  const openUpwards = spaceBelow < COLUMN_MENU_MAX_HEIGHT && anchor.top > spaceBelow;

  return {
    left: Math.max(gap, Math.min(anchor.left, viewportWidth - width - gap)),
    width,
    maxHeight: Math.max(120, Math.min(COLUMN_MENU_MAX_HEIGHT, openUpwards ? anchor.top - gap : spaceBelow)),
    ...(openUpwards ? { bottom: viewportHeight - anchor.top + gap } : { top: anchor.bottom + gap }),
  };
}

/** Identifier of a takeoff row (optional on imported items). */
type ItemId = string | number | undefined;

/**
 * The takeoff grid: one dynamic table.
 *
 * There are no hard-coded columns. The grid renders exactly the column schema it is given — the
 * columns the AI read out of an uploaded sheet, plus any columns the user added — and every cell is
 * edited by its column's declared value type. Legacy rows from saved projects read their values
 * through the column's `field` binding.
 */
export default function TakeoffGrid({
  items,
  onChange,
  readOnly = false,
  columns = [],
  onColumnsChange,
}: Readonly<{
  items: TakeoffItem[];
  onChange: (items: TakeoffItem[]) => void;
  readOnly?: boolean;
  rates?: Rates;
  onRatesChange?: (rates: Rates) => void;
  /** Ordered dynamic column schema (sheet columns + user columns). */
  columns?: ColumnDefinition[];
  /** Applies a column schema change (add/rename/retype/delete/flag) from the header menus. */
  onColumnsChange?: (columns: ColumnDefinition[]) => void;
}>) {
  const { t } = useTranslation();

  const orderedColumns = useMemo(() => mergeColumns(columns), [columns]);
  const shownColumns = useMemo(() => visibleColumns(orderedColumns), [orderedColumns]);
  const hiddenColumnList = useMemo(() => hiddenColumns(orderedColumns), [orderedColumns]);

  const [searchQuery, setSearchQuery] = useState('');
  const [openColumnMenu, setOpenColumnMenu] = useState<ColumnMenuAnchor | null>(null);
  const [openPresetsMenu, setOpenPresetsMenu] = useState<ColumnMenuAnchor | null>(null);
  const [columnEditor, setColumnEditor] = useState<{ key: string | null; label: string } | null>(null);
  const [pendingDeleteKey, setPendingDeleteKey] = useState<string | null>(null);
  const [resizingColumn, setResizingColumn] = useState<{
    key: string;
    startX: number;
    startWidth: number;
    preview: number;
  } | null>(null);
  const [presets, setPresets] = useState<ColumnPreset[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [presetsError, setPresetsError] = useState('');
  const [presetFeedback, setPresetFeedback] = useState('');
  const [showPresetSaveForm, setShowPresetSaveForm] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [presetSaving, setPresetSaving] = useState(false);
  const [pendingDeletePresetId, setPendingDeletePresetId] = useState<string | null>(null);

  /** Closes every open header menu on outside pointerdown, Escape or viewport change. */
  useEffect(() => {
    if (!openColumnMenu && !openPresetsMenu) return;
    const closeMenus = () => {
      setOpenColumnMenu(null);
      setOpenPresetsMenu(null);
      setPendingDeleteKey(null);
    };
    const closeOnOutsidePointerDown = (event: Event) => {
      const target = event.target as Element | null;
      if (target?.closest('[data-column-menu]')) return;
      closeMenus();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenus();
    };
    const closeOnViewportMove = () => closeMenus();

    document.addEventListener('pointerdown', closeOnOutsidePointerDown);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', closeOnViewportMove);
    window.addEventListener('scroll', closeOnViewportMove, true);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointerDown);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', closeOnViewportMove);
      window.removeEventListener('scroll', closeOnViewportMove, true);
    };
  }, [openColumnMenu, openPresetsMenu]);

  /** Clears the transient "layout loaded" message after a moment. */
  useEffect(() => {
    if (!presetFeedback) return;
    const timer = setTimeout(() => setPresetFeedback(''), 4000);
    return () => clearTimeout(timer);
  }, [presetFeedback]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => {
      if (String(item.description ?? '').toLowerCase().includes(query)) return true;
      return shownColumns.some((column) => {
        const value = getColumnCellValue(item, column);
        return value !== null && String(value).toLowerCase().includes(query);
      });
    });
  }, [items, searchQuery, shownColumns]);

  const isFiltered = searchQuery.trim().length > 0;

  const removeItem = (id: ItemId) => {
    if (readOnly) return;
    onChange(items.filter((it) => it.id !== id));
  };

  const addRow = () => {
    if (readOnly) return;
    if (searchQuery.trim()) setSearchQuery('');
    onChange([...items, createBlankItem()]);
  };

  /** Writes one dynamic cell, coercing the raw input to the column's declared value kind. */
  const cellHandler =
    (item: TakeoffItem, column: ColumnDefinition) => (e: ChangeEvent<HTMLInputElement>) => {
      if (readOnly) return;
      const value = column.type === 'boolean' ? e.target.checked : coerceCustomFieldValue(e.target.value, column.type);
      onChange(setColumnCellValue(items, item.id, column, value));
    };

  const applyColumns = (next: ColumnDefinition[], { keepMenuOpen = false }: { keepMenuOpen?: boolean } = {}) => {
    if (!onColumnsChange) return;
    onColumnsChange(next);
    if (!keepMenuOpen) setOpenColumnMenu(null);
    setPendingDeleteKey(null);
  };

  /** Opens the inline editor for a new column, or for renaming an existing one. */
  const openColumnEditor = (column: ColumnDefinition | null) => {
    if (readOnly || !onColumnsChange) return;
    if (!column && orderedColumns.length >= MAX_CUSTOM_COLUMNS) return;
    setOpenColumnMenu(null);
    setPendingDeleteKey(null);
    setColumnEditor({ key: column ? column.key : null, label: column ? column.label : '' });
  };

  /** Applies the pending column name from the inline editor. */
  const commitColumnEditor = () => {
    if (!columnEditor || !onColumnsChange) return;
    const label = columnEditor.label.trim();
    if (!label) {
      setColumnEditor(null);
      return;
    }
    applyColumns(columnEditor.key ? renameColumn(orderedColumns, columnEditor.key, label) : addColumn(orderedColumns, { label }));
    setColumnEditor(null);
  };

  const handleSetColumnType = (column: ColumnDefinition, type: ColumnType) => {
    if (readOnly || !onColumnsChange) return;
    applyColumns(setColumnType(orderedColumns, column.key, type));
  };

  const handleToggleIncludeInDocuments = (column: ColumnDefinition) => {
    if (readOnly || !onColumnsChange) return;
    applyColumns(setColumnIncludeInDocuments(orderedColumns, column.key, !column.includeInDocuments));
  };

  /** Moves a column one step; the menu closes so the result is visible immediately. */
  const handleMoveColumn = (column: ColumnDefinition, direction: -1 | 1) => {
    if (readOnly || !onColumnsChange) return;
    applyColumns(moveColumn(orderedColumns, column.key, direction));
  };

  /** Applies a width preset, keeping the menu open so the sizes can be compared. */
  const handleSetColumnWidth = (column: ColumnDefinition, width: number | null) => {
    if (readOnly || !onColumnsChange) return;
    applyColumns(setColumnWidth(orderedColumns, column.key, width), { keepMenuOpen: true });
  };

  const handleRestoreColumn = (column: ColumnDefinition) => {
    if (readOnly || !onColumnsChange) return;
    applyColumns(restoreColumn(orderedColumns, column.key));
  };

  /** Opens (or closes) the saved-presets menu, refreshing the list from the API each time. */
  const togglePresetsMenu = async (event: MouseEvent<HTMLButtonElement>) => {
    if (readOnly || !onColumnsChange) return;
    if (openPresetsMenu) {
      setOpenPresetsMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setOpenPresetsMenu({ key: 'presets', top: rect.top, bottom: rect.bottom, left: rect.left });
    setPresetFeedback('');
    setPresetsError('');
    setPendingDeletePresetId(null);
    setShowPresetSaveForm(false);
    setPresetsLoading(true);
    try {
      setPresets(await columnPresetsApi.list());
    } catch (err) {
      setPresetsError(
        (err as Error)?.message ||
          t('product.takeoffGrid.columns.presets.loadFailed', 'Could not load your column presets.'),
      );
    } finally {
      setPresetsLoading(false);
    }
  };

  /** Applies a saved layout, keeping any columns this project already holds. */
  const handleLoadPreset = (preset: ColumnPreset) => {
    if (readOnly || !onColumnsChange) return;
    applyColumns(applyColumnPreset(orderedColumns, presetColumns(preset)));
    setOpenPresetsMenu(null);
    setPresetFeedback(t('product.takeoffGrid.columns.presets.loaded', { name: preset.name }));
  };

  /** Saves the current layout; a name the user already uses replaces that preset. */
  const handleSavePreset = async (event: FormEvent) => {
    event.preventDefault();
    if (readOnly || !onColumnsChange) return;
    const name = presetNameInput.trim();
    if (!name || presetSaving) return;

    setPresetSaving(true);
    setPresetsError('');
    try {
      const saved = await columnPresetsApi.create({ name, columns: orderedColumns });
      setPresets((prev) => [saved, ...prev.filter((preset) => preset.id !== saved.id)]);
      setShowPresetSaveForm(false);
      setPresetNameInput('');
      setOpenPresetsMenu(null);
      setPresetFeedback(t('product.takeoffGrid.columns.presets.saved', { name }));
    } catch (err) {
      setPresetsError(
        (err as Error)?.message ||
          t('product.takeoffGrid.columns.presets.saveFailed', 'Could not save the preset.'),
      );
    } finally {
      setPresetSaving(false);
    }
  };

  /** Deletes a preset on the second click, so a single mis-click cannot drop a saved layout. */
  const handleDeletePreset = async (preset: ColumnPreset) => {
    if (pendingDeletePresetId !== preset.id) {
      setPendingDeletePresetId(preset.id);
      return;
    }
    setPendingDeletePresetId(null);
    setPresetsError('');
    try {
      await columnPresetsApi.delete(preset.id);
      setPresets((prev) => prev.filter((entry) => entry.id !== preset.id));
    } catch (err) {
      setPresetsError(
        (err as Error)?.message ||
          t('product.takeoffGrid.columns.presets.deleteFailed', 'Could not delete the preset.'),
      );
    }
  };

  /** Opens a column's menu under its header button, or closes it when that column's menu is open. */
  const toggleColumnMenu = (event: MouseEvent<HTMLButtonElement>, column: ColumnDefinition) => {
    if (openColumnMenu?.key === column.key) {
      setOpenColumnMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    setOpenColumnMenu({ key: column.key, top: rect.top, bottom: rect.bottom, left: rect.left });
  };

  /** Starts a drag-resize from the column's right edge. */
  const startColumnResize = (event: PointerEvent<HTMLElement>, column: ColumnDefinition) => {
    if (readOnly || !onColumnsChange) return;
    const measured = Math.round(event.currentTarget.closest('th')?.getBoundingClientRect().width ?? 0);
    const startWidth = column.width ?? (measured > 0 ? measured : FALLBACK_COLUMN_WIDTH);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setResizingColumn({ key: column.key, startX: event.clientX, startWidth, preview: startWidth });
  };

  const updateColumnResize = (event: PointerEvent<HTMLElement>) => {
    if (!resizingColumn) return;
    setResizingColumn({
      ...resizingColumn,
      preview: clampColumnWidth(resizingColumn.startWidth + (event.clientX - resizingColumn.startX)),
    });
  };

  const commitColumnResize = () => {
    if (!resizingColumn) return;
    const { key, preview } = resizingColumn;
    setResizingColumn(null);
    applyColumns(setColumnWidth(orderedColumns, key, preview));
  };

  /**
   * Keyboard equivalent for the pointer drag-resize on a column's handle (WCAG 2.5.7 Dragging
   * Movements): arrow keys nudge the width, Home/End jump to the minimum/maximum.
   */
  const resizeColumnByKey = (column: ColumnDefinition, nextWidth: number) => {
    if (readOnly || !onColumnsChange) return;
    const current = column.width ?? FALLBACK_COLUMN_WIDTH;
    const target = nextWidth === Number.NEGATIVE_INFINITY ? MIN_COLUMN_WIDTH
      : nextWidth === Number.POSITIVE_INFINITY ? MAX_COLUMN_WIDTH
        : current + nextWidth;
    applyColumns(setColumnWidth(orderedColumns, column.key, clampColumnWidth(target)));
  };

  /**
   * Deletes a column on the second click, so a destructive action is never a single mis-click.
   * Deleting a column also strips its values from every row so no orphaned data is saved.
   */
  const handleDeleteColumn = (column: ColumnDefinition) => {
    if (readOnly || !onColumnsChange) return;
    if (pendingDeleteKey !== column.key) {
      setPendingDeleteKey(column.key);
      return;
    }
    onChange(clearColumnValues(items, column));
    applyColumns(removeColumn(orderedColumns, column.key));
  };

  /**
   * Screen-reader name for an inline cell editor. The grid renders editors in `<td>`s with no
   * visible label of their own, so the column name plus the row it belongs to is announced.
   */
  const cellAriaLabel = (label: string, item: TakeoffItem) =>
    `${label}: ${item.description || t('product.takeoffGrid.lineItem', 'line item')}`;

  /**
   * The cell editor for one visible column, chosen by the column's declared value kind. Every
   * column is dynamic: legacy-bound columns read/write their legacy item field, the rest their
   * `customFields` entry.
   */
  const cellFor = (item: TakeoffItem, column: ColumnDefinition): ReactNode => {
    const value = getColumnCellValue(item, column);
    if (column.type === 'boolean') {
      return (
        <input
          type="checkbox"
          checked={value === true || /^(y|yes|true|t|1)$/i.test(String(value ?? ''))}
          onChange={cellHandler(item, column)}
          disabled={readOnly}
          className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
          aria-label={cellAriaLabel(column.label, item)}
        />
      );
    }
    const numeric = isNumericColumnType(column.type);
    return (
      <input
        type={numeric ? 'number' : 'text'}
        step={numeric ? 'any' : undefined}
        value={value === null || value === undefined ? '' : String(value)}
        onChange={cellHandler(item, column)}
        disabled={readOnly}
        aria-label={cellAriaLabel(column.label, item)}
        className={`bg-transparent outline-none disabled:opacity-80 disabled:cursor-not-allowed dark:text-white ${
          numeric ? 'w-24 text-right font-mono text-xs' : 'w-full min-w-[100px] text-xs'
        }`}
      />
    );
  };

  /** One body row. */
  const renderRow = (item: TakeoffItem): ReactNode => (
    <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
      {shownColumns.map((column) => (
        <Td
          key={column.key}
          align={isNumericColumnType(column.type) ? 'right' : 'left'}
          width={column.width ?? null}
        >
          {cellFor(item, column)}
        </Td>
      ))}
      <Td>
        {!readOnly && (
          <button
            type="button"
            onClick={() => removeItem(item.id)}
            className="text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
            title={t('product.takeoffGrid.deleteRow')}
            aria-label={t('product.takeoffGrid.deleteRow')}
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
      </Td>
    </tr>
  );

  /** The saved-presets menu (portalled to the body so the grid's scroll container cannot clip it). */
  const presetsMenu = openPresetsMenu ? (
    <div
      data-column-menu=""
      style={columnMenuStyle(openPresetsMenu, PRESETS_MENU_WIDTH)}
      className="fixed z-50 overflow-y-auto p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl text-left normal-case tracking-normal font-normal"
    >
      <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-500">
        {t('product.takeoffGrid.columns.presets.title', 'Column presets')}
      </div>
      {presetsLoading && (
        <p className="px-2.5 py-2 text-xs text-slate-500 dark:text-slate-400">
          {t('product.takeoffGrid.columns.presets.loading', 'Loading presets…')}
        </p>
      )}
      {!presetsLoading && presets.length === 0 && (
        <p className="px-2.5 py-2 text-xs text-slate-500 dark:text-slate-400">
          {t('product.takeoffGrid.columns.presets.empty', 'No saved presets yet. Save this layout to reuse it later.')}
        </p>
      )}
      {!presetsLoading &&
        presets.map((preset) => (
          <div key={preset.id} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleLoadPreset(preset)}
              title={t('product.takeoffGrid.columns.presets.loadHint', 'Apply this layout to the grid')}
              className="min-w-0 flex-1 text-left px-2.5 py-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span className="block truncate text-xs font-semibold">{preset.name}</span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-500">
                {t('product.takeoffGrid.columns.presets.columnCount', {
                  count: presetColumns(preset).length,
                })}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleDeletePreset(preset)}
              aria-label={`${t('product.takeoffGrid.columns.presets.delete', 'Delete preset')}: ${preset.name}`}
              title={
                pendingDeletePresetId === preset.id
                  ? t('product.takeoffGrid.columns.presets.deleteConfirm', 'Click again to delete this preset')
                  : t('product.takeoffGrid.columns.presets.delete', 'Delete preset')
              }
              className={`shrink-0 px-2 py-1.5 text-[10px] font-semibold rounded-lg cursor-pointer ${
                pendingDeletePresetId === preset.id
                  ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
                  : 'text-slate-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {pendingDeletePresetId === preset.id ? (
                t('product.takeoffGrid.columns.presets.deleteConfirmShort', 'Sure?')
              ) : (
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        ))}
      {presetsError && (
        <p className="px-2.5 py-1.5 text-[11px] font-semibold text-red-600 dark:text-red-400">{presetsError}</p>
      )}
      <div className="mt-1 pt-1 border-t border-slate-100 dark:border-slate-800">
        {showPresetSaveForm ? (
          <form onSubmit={(event) => void handleSavePreset(event)} className="px-1.5 py-1 space-y-1.5">
            <input
              autoFocus
              value={presetNameInput}
              onChange={(event) => setPresetNameInput(event.target.value)}
              maxLength={150}
              placeholder={t('product.takeoffGrid.columns.presets.namePlaceholder', 'e.g. Standard utilities')}
              aria-label={t('product.takeoffGrid.columns.presets.namePlaceholder', 'e.g. Standard utilities')}
              className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
            <div className="flex items-center gap-1">
              <button
                type="submit"
                disabled={presetSaving || !presetNameInput.trim()}
                className="flex-1 px-2 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {presetSaving
                  ? t('product.takeoffGrid.columns.presets.saving', 'Saving…')
                  : t('product.takeoffGrid.columns.presets.saveConfirm', 'Save preset')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPresetSaveForm(false);
                  setPresetNameInput('');
                }}
                className="px-2 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                {t('core.common.cancel', 'Cancel')}
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setShowPresetSaveForm(true);
              setPresetNameInput('');
              setPresetsError('');
            }}
            className="w-full px-2.5 py-1.5 text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            {t('product.takeoffGrid.columns.presets.saveAction', 'Save current layout as preset…')}
          </button>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div className="space-y-3">
      {columnEditor && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitColumnEditor();
          }}
          className="flex flex-wrap items-center gap-2 p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl"
        >
          <label className="text-xs font-semibold text-blue-900 dark:text-blue-200" htmlFor="takeoff-column-name">
            {columnEditor.key
              ? t('product.takeoffGrid.columns.renameTitle', 'Rename column')
              : t('product.takeoffGrid.columns.addTitle', 'Add column')}
          </label>
          <input
            id="takeoff-column-name"
            autoFocus
            value={columnEditor.label}
            onChange={(e) => setColumnEditor({ ...columnEditor, label: e.target.value })}
            placeholder={t('product.takeoffGrid.columns.namePlaceholder', 'e.g. PO Number')}
            maxLength={120}
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer"
          >
            {columnEditor.key
              ? t('product.takeoffGrid.columns.renameConfirm', 'Rename')
              : t('product.takeoffGrid.columns.addConfirm', 'Add')}
          </button>
          <button
            type="button"
            onClick={() => setColumnEditor(null)}
            className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            {t('core.common.cancel')}
          </button>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden transition-colors">
        {(items.length > 0 || (!readOnly && onColumnsChange)) && (
          <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {items.length > 3 && (
                <div className="relative flex items-center">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('product.takeoffGrid.searchPlaceholder')}
                    aria-label={t('product.takeoffGrid.searchLabel')}
                    className="pl-7 pr-7 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 w-40 sm:w-48"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label={t('product.takeoffGrid.clearSearch')}
                      className="absolute right-2 text-slate-500 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
            {!readOnly && onColumnsChange && (
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                {hiddenColumnList.map((column) => (
                  <button
                    key={column.key}
                    type="button"
                    onClick={() => handleRestoreColumn(column)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-300 hover:text-blue-700 dark:hover:text-blue-300 transition cursor-pointer"
                    title={t('product.takeoffGrid.columns.showColumn', 'Show column')}
                    aria-label={`${t('product.takeoffGrid.columns.showColumn', 'Show column')}: ${column.label}`}
                  >
                    {t('product.takeoffGrid.columns.hiddenHeading', 'Hidden column')}: {column.label}
                  </button>
                ))}
                <button
                  type="button"
                  data-column-menu=""
                  onClick={(event) => void togglePresetsMenu(event)}
                  aria-haspopup="menu"
                  aria-expanded={Boolean(openPresetsMenu)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-600 hover:text-blue-700 dark:hover:text-blue-300 transition cursor-pointer"
                  title={t(
                    'product.takeoffGrid.columns.presets.hint',
                    'Save this column layout and reuse it on another project',
                  )}
                >
                  <LayoutTemplate className="w-3.5 h-3.5" aria-hidden="true" />
                  {t('product.takeoffGrid.columns.presets.button', 'Column presets')}
                </button>
                {presetFeedback && (
                  <span role="status" className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    {presetFeedback}
                  </span>
                )}
                {orderedColumns.length < MAX_CUSTOM_COLUMNS && (
                  <button
                    type="button"
                    onClick={() => openColumnEditor(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-600 hover:text-blue-700 dark:hover:text-blue-300 transition cursor-pointer"
                    title={t('product.takeoffGrid.columns.addHint', 'Add a column to the grid')}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('product.takeoffGrid.columns.addButton', 'Add column')}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div tabIndex={0} className="overflow-x-auto">
          <table aria-label={t('product.takeoffGrid.gridLabel', 'Takeoff line items')} className="min-w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/80">
              <tr>
                {shownColumns.map((column) => {
                  const width = resizingColumn?.key === column.key ? resizingColumn.preview : column.width ?? null;
                  const menuOpen = openColumnMenu?.key === column.key;
                  return (
                    <Th
                      key={column.key}
                      align={isNumericColumnType(column.type) ? 'right' : 'left'}
                      width={width}
                    >
                      <div className="flex items-center gap-1">
                        <span className="truncate">{column.label}</span>
                        {!readOnly && onColumnsChange && (
                          <button
                            type="button"
                            data-column-menu=""
                            onClick={(event) => toggleColumnMenu(event, column)}
                            aria-haspopup="menu"
                            aria-expanded={menuOpen}
                            aria-label={`${column.label}: ${t('product.takeoffGrid.columns.options', 'Column options')}`}
                            title={t('product.takeoffGrid.columns.options', 'Column options')}
                            className="ml-auto inline-flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded text-slate-500 hover:bg-slate-200 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                          >
                            <ChevronDown
                              className={`h-3 w-3 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </div>
                      {menuOpen &&
                        onColumnsChange &&
                        openColumnMenu &&
                        createPortal(
                          <ColumnMenu
                            column={column}
                            anchor={openColumnMenu}
                            pendingDelete={pendingDeleteKey === column.key}
                            onRename={() => openColumnEditor(column)}
                            onType={(type) => handleSetColumnType(column, type)}
                            onToggleDocuments={() => handleToggleIncludeInDocuments(column)}
                            onMove={(direction) => handleMoveColumn(column, direction)}
                            onWidth={(preset) => handleSetColumnWidth(column, preset)}
                            onDelete={() => handleDeleteColumn(column)}
                          />,
                          document.body,
                        )}
                      {!readOnly && onColumnsChange && (
                        <span
                          role="separator"
                          tabIndex={0}
                          aria-orientation="vertical"
                          aria-label={`${t('product.takeoffGrid.columns.resize', 'Resize column')}: ${column.label}`}
                          aria-valuenow={column.width ?? FALLBACK_COLUMN_WIDTH}
                          aria-valuemin={MIN_COLUMN_WIDTH}
                          aria-valuemax={MAX_COLUMN_WIDTH}
                          title={t('product.takeoffGrid.columns.resizeHint', 'Drag or use the arrow keys to resize this column')}
                          onPointerDown={(event) => startColumnResize(event, column)}
                          onPointerMove={updateColumnResize}
                          onPointerUp={commitColumnResize}
                          onPointerCancel={commitColumnResize}
                          onKeyDown={(event) => {
                            if (event.key === 'ArrowLeft') {
                              event.preventDefault();
                              resizeColumnByKey(column, event.shiftKey ? -64 : -16);
                            } else if (event.key === 'ArrowRight') {
                              event.preventDefault();
                              resizeColumnByKey(column, event.shiftKey ? 64 : 16);
                            } else if (event.key === 'Home') {
                              event.preventDefault();
                              resizeColumnByKey(column, Number.NEGATIVE_INFINITY);
                            } else if (event.key === 'End') {
                              event.preventDefault();
                              resizeColumnByKey(column, Number.POSITIVE_INFINITY);
                            }
                          }}
                          className="absolute right-0 top-0 h-full w-2 cursor-col-resize touch-none select-none hover:bg-blue-400/50 focus-visible:bg-blue-500/60"
                        />
                      )}
                    </Th>
                  );
                })}
                <Th>
                  <span className="sr-only">{t('product.takeoffGrid.rowActions', 'Row actions')}</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
              {shownColumns.length === 0 && (
                <tr>
                  <td colSpan={2} className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {t(
                      'product.takeoffGrid.noColumns',
                      'No columns yet. Add a column above and its values become editable here.',
                    )}
                  </td>
                </tr>
              )}
              {shownColumns.length > 0 && isFiltered && filteredItems.length === 0 && (
                <tr>
                  <td
                    colSpan={shownColumns.length + 1}
                    className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    <span>{t('product.takeoffGrid.noMatchingItems')}</span>{' '}
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {t('product.takeoffGrid.resetFilters')}
                    </button>
                  </td>
                </tr>
              )}
              {shownColumns.length > 0 && filteredItems.map((item) => renderRow(item))}
            </tbody>
          </table>
        </div>

        {!readOnly && (
          <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 border border-blue-200 dark:border-blue-800 rounded-lg transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {t('product.takeoffGrid.addRow')}
              </button>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-500">
              {isFiltered
                ? t('product.takeoffGrid.showingFilteredCount', {
                    shown: filteredItems.length,
                    total: items.length,
                  })
                : t('product.takeoffGrid.totalItemsCount', { count: items.length })}
            </span>
          </div>
        )}
      </div>

      {openPresetsMenu && onColumnsChange && createPortal(presetsMenu, document.body)}
    </div>
  );
}

/** The header menu of one dynamic column: rename, type, ordering, documents flag, width and delete. */
function ColumnMenu({
  column,
  anchor,
  pendingDelete,
  onRename,
  onType,
  onToggleDocuments,
  onMove,
  onWidth,
  onDelete,
}: Readonly<{
  column: ColumnDefinition;
  anchor: ColumnMenuAnchor;
  pendingDelete: boolean;
  onRename: () => void;
  onType: (type: ColumnType) => void;
  onToggleDocuments: () => void;
  onMove: (direction: -1 | 1) => void;
  onWidth: (width: number | null) => void;
  onDelete: () => void;
}>) {
  const { t } = useTranslation();
  return (
    <div
      data-column-menu=""
      style={columnMenuStyle(anchor)}
      className="fixed z-50 overflow-y-auto p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl text-left normal-case tracking-normal font-normal"
    >
      <button
        type="button"
        onClick={onRename}
        className="w-full px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
      >
        {t('product.takeoffGrid.columns.renameTitle', 'Rename column')}
      </button>
      <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-500">
        {t('product.takeoffGrid.columns.typeLabel', 'Type')}
      </div>
      <div className="flex flex-wrap gap-1 px-1.5 pb-1.5">
        {COLUMN_TYPES.map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => onType(type)}
            aria-pressed={column.type === type}
            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
              column.type === type
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {type}
          </button>
        ))}
      </div>
      <div className="px-1.5 pt-1 flex items-center gap-1">
        <button
          type="button"
          onClick={() => onMove(-1)}
          aria-label={t('product.takeoffGrid.columns.moveLeft', 'Move column left')}
          title={t('product.takeoffGrid.columns.moveLeft', 'Move column left')}
          className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-300 cursor-pointer"
        >
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onMove(1)}
          aria-label={t('product.takeoffGrid.columns.moveRight', 'Move column right')}
          title={t('product.takeoffGrid.columns.moveRight', 'Move column right')}
          className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-300 cursor-pointer"
        >
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleDocuments}
          aria-pressed={column.includeInDocuments === true}
          className={`ml-auto px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
            column.includeInDocuments
              ? 'bg-emerald-600 text-white'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          {t('product.takeoffGrid.columns.inDocuments', 'In documents')}
        </button>
      </div>
      <div className="px-1.5 pt-2 flex flex-wrap gap-1">
        {COLUMN_WIDTH_PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={() => onWidth(preset.width)}
            className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
          >
            {t(
              `product.takeoffGrid.columns.width${preset.key[0].toUpperCase()}${preset.key.slice(1)}`,
              preset.key,
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onWidth(null)}
          className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
        >
          {t('product.takeoffGrid.columns.widthAuto', 'Auto')}
        </button>
      </div>
      <div className="mt-1.5 pt-1.5 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={onDelete}
          className={`w-full px-2.5 py-1.5 text-left text-xs font-semibold rounded-lg cursor-pointer ${
            pendingDelete
              ? 'bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300'
              : 'text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300'
          }`}
        >
          {pendingDelete
            ? t('product.takeoffGrid.columns.deleteConfirm', 'Click again to delete this column')
            : t('product.takeoffGrid.columns.delete', 'Delete column')}
        </button>
      </div>
    </div>
  );
}

/** A header cell, sized to the column's stored width when it has one. `relative` hosts the resize handle. */
function Th({
  children,
  align = 'left',
  width = null,
}: Readonly<{ children?: ReactNode; align?: string; width?: number | null }>) {
  return (
    <th scope="col"
      className={`relative px-3 py-2 font-semibold text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wide ${align === 'right' ? 'text-right' : 'text-left'}`}
      style={width ? { width, minWidth: width } : undefined}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  align = 'left',
  width = null,
}: Readonly<{ children?: ReactNode; align?: string; width?: number | null }>) {
  return (
    <td
      className={`px-3 py-2 ${align === 'right' ? 'text-right' : 'text-left'}`}
      style={width ? { width, minWidth: width } : undefined}
    >
      {children}
    </td>
  );
}