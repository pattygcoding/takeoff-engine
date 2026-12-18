import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en' }),
}));

import TakeoffGrid from '@/product/components/TakeoffGrid';
import { DEFAULT_RATES } from '@/product/constants/calculations.constants';
import { mergeColumns } from '@/product/lib/takeoffColumns';
import type { ColumnDefinition, Rates, TakeoffItem } from '@/types/models';

/** The accessible name of a column's options button, which is scoped to the column's own label. */
const columnMenu = (label: string) => `${label}: product.takeoffGrid.columns.options`;

const DESCRIPTION_COLUMN: ColumnDefinition = {
  key: 'col_description',
  label: 'Description',
  type: 'text',
  field: null,
  source: 'imported',
};

/** The imported column every grid test works with. */
const PO_COLUMN: ColumnDefinition = {
  key: 'col_po_number',
  label: 'PO Number',
  type: 'text',
  field: null,
  source: 'imported',
};

const columnsWithPoNumber = (): ColumnDefinition[] => mergeColumns([DESCRIPTION_COLUMN, PO_COLUMN]);

const ITEMS: TakeoffItem[] = [
  { id: 'row-1', system: 'Sanitary', description: 'Pipe', quantity: 10, customFields: { col_description: 'Pipe', col_po_number: 'PO-1' } },
];

describe('TakeoffGrid dynamic columns', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const renderGrid = (overrides: Partial<Parameters<typeof TakeoffGrid>[0]> = {}) => {
    const onChange = vi.fn();
    const onColumnsChange = vi.fn();
    render(
      <TakeoffGrid
        items={ITEMS}
        onChange={onChange}
        rates={DEFAULT_RATES as unknown as Rates}
        columns={columnsWithPoNumber()}
        onColumnsChange={onColumnsChange}
        {...overrides}
      />,
    );
    return { onChange, onColumnsChange };
  };

  it('renders a dynamic column header and its stored value', () => {
    renderGrid();
    const takeoffTable = document.querySelectorAll('table')[0];
    expect(within(takeoffTable as HTMLElement).getByText('PO Number')).toBeTruthy();
    expect((screen.getByLabelText('PO Number: Pipe') as HTMLInputElement).value).toBe('PO-1');
  });

  it('writes an edited cell into the row customFields', () => {
    const { onChange } = renderGrid();
    fireEvent.change(screen.getByLabelText('PO Number: Pipe'), { target: { value: 'PO-99' } });

    expect(onChange).toHaveBeenCalledTimes(1);
    const updated = onChange.mock.calls[0][0] as TakeoffItem[];
    expect(updated[0].customFields).toEqual({ col_description: 'Pipe', col_po_number: 'PO-99' });
    // Legacy item fields are untouched by a dynamic edit.
    expect(updated[0].quantity).toBe(10);
  });

  it('adds a user column through the inline editor', () => {
    const { onColumnsChange } = renderGrid();

    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.addButton' }));
    const input = screen.getByLabelText('product.takeoffGrid.columns.addTitle') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Vendor Ref' } });
    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.addConfirm' }));

    expect(onColumnsChange).toHaveBeenCalledTimes(1);
    const next = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    const added = next.filter((column) => column.source === 'user');
    expect(added).toHaveLength(1);
    expect(added[0].label).toBe('Vendor Ref');
    expect(added[0].key).toBe('col_vendor_ref');
  });

  it('renames a column from its header menu', () => {
    const { onColumnsChange } = renderGrid();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.renameTitle' }));

    const input = screen.getByLabelText('product.takeoffGrid.columns.renameTitle') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Purchase Order' } });
    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.renameConfirm' }));

    const next = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    const renamed = next.find((column) => column.key === 'col_po_number');
    expect(renamed?.label).toBe('Purchase Order');
  });

  it('switches a column value kind from its header menu', () => {
    const { onColumnsChange } = renderGrid();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    fireEvent.click(screen.getByRole('button', { name: 'currency' }));

    const next = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    expect(next.find((column) => column.key === 'col_po_number')?.type).toBe('currency');
  });

  it('deletes a column only after an explicit confirmation and strips its values', () => {
    const { onChange, onColumnsChange } = renderGrid();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.delete' }));
    // First click only arms the confirmation.
    expect(onColumnsChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.deleteConfirm' }));

    const nextColumns = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    expect(nextColumns.some((column) => column.key === 'col_po_number')).toBe(false);
    // The column's stored values are stripped from every row at the same time.
    const nextItems = onChange.mock.calls[0][0] as TakeoffItem[];
    expect(nextItems[0].customFields).toEqual({ col_description: 'Pipe' });
  });

  it('hides column authoring when the grid is read-only', () => {
    renderGrid({ readOnly: true });
    expect(screen.queryByRole('button', { name: 'product.takeoffGrid.columns.addButton' })).toBeNull();
    expect(screen.queryByLabelText(columnMenu('PO Number'))).toBeNull();
    expect(screen.queryByLabelText('product.takeoffGrid.columns.resize: PO Number')).toBeNull();
  });

  it('commits a drag-resize when the handle is released', () => {
    const { onColumnsChange } = renderGrid();
    const handle = screen.getByLabelText('product.takeoffGrid.columns.resize: PO Number');

    // The column has no width yet, so the drag starts from the fallback and follows the pointer.
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 180, pointerId: 1 });
    // Nothing is committed mid-drag: the preview is local to the header.
    expect(onColumnsChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { clientX: 180, pointerId: 1 });

    const next = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    expect(next.find((column) => column.key === 'col_po_number')?.width).toBe(240);
  });

  it('portals the column menu onto the body so the scrolling grid cannot clip it', () => {
    renderGrid();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    const menu = document.querySelector('div[data-column-menu]') as HTMLElement;

    expect(menu).toBeTruthy();
    // Outside the grid's horizontal scroll container, which used to clip the menu.
    expect(menu.closest('.overflow-x-auto')).toBeNull();
    expect(menu.parentElement).toBe(document.body);
    // Fixed-positioned against the viewport, with the coordinates taken from the header button.
    expect(menu.className).toContain('fixed');
    expect(menu.style.left).not.toBe('');
    expect(menu.style.maxHeight).not.toBe('');
  });

  it('closes the column menu on Escape and when the grid scrolls under it', () => {
    renderGrid();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    expect(document.querySelector('div[data-column-menu]')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.querySelector('div[data-column-menu]')).toBeNull();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    expect(document.querySelector('div[data-column-menu]')).toBeTruthy();
    fireEvent.scroll(window);
    expect(document.querySelector('div[data-column-menu]')).toBeNull();
  });

  it('moves a column one step left', () => {
    const { onColumnsChange } = renderGrid();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    fireEvent.click(screen.getByLabelText('product.takeoffGrid.columns.moveLeft'));

    const next = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    expect(next.map((column) => column.key)).toEqual(['col_po_number', 'col_description']);
  });

  it('sizes a column from the width presets and hands it back to content sizing', () => {
    const { onColumnsChange } = renderGrid();

    fireEvent.click(screen.getByLabelText(columnMenu('PO Number')));
    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.widthLarge' }));

    const next = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    expect(next.find((column) => column.key === 'col_po_number')?.width).toBe(320);
    // The menu stays open so the sizes can be compared.
    expect(screen.getByRole('button', { name: 'product.takeoffGrid.columns.widthSmall' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'product.takeoffGrid.columns.widthAuto' }));
    const cleared = onColumnsChange.mock.calls[1][0] as ColumnDefinition[];
    expect(cleared.find((column) => column.key === 'col_po_number')?.width).toBeNull();
  });

  it('brings a hidden column back from the grid toolbar', () => {
    const { onColumnsChange } = renderGrid({
      columns: mergeColumns([
        DESCRIPTION_COLUMN,
        { ...PO_COLUMN, hidden: true },
      ]),
    });

    fireEvent.click(screen.getByLabelText('product.takeoffGrid.columns.showColumn: PO Number'));

    const next = onColumnsChange.mock.calls[0][0] as ColumnDefinition[];
    expect(next.find((column) => column.key === 'col_po_number')?.hidden).toBe(false);
  });
});