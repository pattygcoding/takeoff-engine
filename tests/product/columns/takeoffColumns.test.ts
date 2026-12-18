import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_COLUMN_WIDTH,
  MAX_CUSTOM_COLUMNS,
  MIN_COLUMN_WIDTH,
  addColumn,
  clearColumnValues,
  clearCustomColumnValues,
  coerceCustomFieldValue,
  columnKeyFromLabel,
  customColumnsOf,
  defaultColumnsForItems,
  documentColumns,
  formatColumnValue,
  getColumnCellValue,
  getCustomFieldValue,
  hiddenColumns,
  inferTypeFromValues,
  isNumericColumnType,
  mergeColumns,
  moveColumn,
  normalizeColumnWidth,
  normalizeCustomColumn,
  removeColumn,
  renameColumn,
  restoreColumn,
  setColumnCellValue,
  setColumnIncludeInDocuments,
  setColumnType,
  setColumnWidth,
  setCustomFieldValue,
  visibleColumns,
} from '../../../src/product/lib/takeoffColumns.ts';
import type { ColumnDefinition, TakeoffItem } from '../../../src/types/models.ts';

const PO_COLUMN: ColumnDefinition = {
  key: 'col_po_number',
  label: 'PO Number',
  type: 'text',
  field: null,
  source: 'imported',
};

describe('Dynamic takeoff column helpers', () => {
  describe('mergeColumns', () => {
    it('normalises an incoming schema and keeps its order', () => {
      const merged = mergeColumns([
        PO_COLUMN,
        { key: 'col_area', label: 'Area', type: 'number', field: null, source: 'imported', width: 300 },
      ]);

      assert.deepEqual(merged.map((column) => column.key), ['col_po_number', 'col_area']);
      assert.equal(merged[1].width, 300);
    });

    it('returns an empty schema when nothing is stored', () => {
      assert.deepEqual(mergeColumns(null), []);
      assert.deepEqual(mergeColumns(undefined), []);
    });

    it('drops duplicate and malformed entries', () => {
      const merged = mergeColumns([
        PO_COLUMN,
        { ...PO_COLUMN, label: 'PO (duplicate)' },
        { key: '', label: 'No key', type: 'text', source: 'imported' },
      ] as ColumnDefinition[]);

      assert.equal(merged.length, 1);
      assert.equal(merged[0].label, 'PO Number');
    });

    it('caps the number of columns', () => {
      const many = Array.from({ length: MAX_CUSTOM_COLUMNS + 5 }, (_, index) => ({
        key: `col_extra_${index}`,
        label: `Extra ${index}`,
        type: 'text' as const,
        field: null,
        source: 'imported' as const,
      }));

      assert.equal(customColumnsOf(mergeColumns(many)).length, MAX_CUSTOM_COLUMNS);
    });

    it('migrates legacy canonical columns onto their legacy item fields', () => {
      const merged = mergeColumns([
        { key: 'quantity', label: 'Qty', type: 'number', source: 'imported' },
        { key: 'size_spec', label: 'Size', type: 'text', source: 'imported' },
      ]);

      assert.equal(merged[0].field, 'quantity');
      assert.equal(merged[1].field, 'sizeSpec');
      assert.equal(merged[0].source, 'imported');
      assert.equal(merged[1].label, 'Size');
    });

    it('keeps a valid calculation role and drops an unknown one', () => {
      const merged = mergeColumns([
        { key: 'col_amount', label: 'Amount', type: 'currency', source: 'imported', role: 'amount' },
        { key: 'col_notes', label: 'Notes', type: 'text', source: 'imported', role: 'nonsense' as never },
      ]);

      assert.equal(merged[0].role, 'amount');
      assert.equal(merged[1].role, undefined);
    });
  });

  describe('normalizeCustomColumn', () => {
    it('rejects a blank key and defaults an unknown value kind to text', () => {
      assert.equal(normalizeCustomColumn({ key: '', label: 'x', type: 'text', source: 'imported' }), null);
      const column = normalizeCustomColumn({ key: 'col_x', label: 'X', type: 'nope' as never, source: 'imported' });
      assert.equal(column?.type, 'text');
      assert.equal(column?.field, null);
    });
  });

  describe('defaultColumnsForItems', () => {
    it('derives a column per legacy field and per dynamic key present on the rows', () => {
      const items: TakeoffItem[] = [
        {
          id: 'a',
          system: 'Sanitary',
          description: 'Pipe',
          quantity: 10,
          unit: 'LF',
          customFields: { col_po_number: 'PO-1', col_area: 12 },
        },
        { id: 'b', description: 'Basin' },
      ];

      const columns = defaultColumnsForItems(items);

      assert.deepEqual(
        columns.map((column) => [column.key, column.label]),
        [
          ['system', 'System'],
          ['item_description', 'Description'],
          ['quantity', 'Qty'],
          ['unit', 'Unit'],
          ['col_po_number', 'Po Number'],
          ['col_area', 'Area'],
        ],
      );
      assert.equal(columns.find((column) => column.key === 'quantity')?.type, 'number');
      assert.equal(columns.find((column) => column.key === 'col_area')?.source, 'imported');
    });

    it('returns no columns for items with no values', () => {
      assert.deepEqual(defaultColumnsForItems([{ id: 'a' }]), []);
    });
  });

  describe('add / rename / retype / delete', () => {
    const base = mergeColumns([PO_COLUMN]);

    it('adds a user column with a stable, collision-proof key', () => {
      const last = addColumn(base, { label: 'Vendor Ref' }).at(-1);
      assert.equal(last?.key, 'col_vendor_ref');
      assert.equal(last?.label, 'Vendor Ref');
      assert.equal(last?.source, 'user');
      assert.equal(last?.includeInDocuments, false);
    });

    it('suffixes a new column whose slug collides', () => {
      assert.equal(addColumn(base, { label: 'PO Number' }).at(-1)?.key, 'col_po_number_2');
    });

    it('removes, renames and retypes any column', () => {
      assert.equal(removeColumn(base, 'col_po_number').length, 0);
      assert.equal(renameColumn(base, 'col_po_number', 'Purchase Order')[0].label, 'Purchase Order');
      assert.equal(setColumnType(base, 'col_po_number', 'number')[0].type, 'number');
    });

    it('flags a column for client documents, and lists it separately', () => {
      const flagged = setColumnIncludeInDocuments(base, 'col_po_number', true);
      assert.deepEqual(documentColumns(flagged).map((column) => column.key), ['col_po_number']);
      assert.equal(documentColumns(base).length, 0);
    });

    it('treats numeric value kinds as right-aligned figures', () => {
      assert.ok(isNumericColumnType('number'));
      assert.ok(isNumericColumnType('currency'));
      assert.ok(isNumericColumnType('percent'));
      assert.ok(!isNumericColumnType('text'));
      assert.ok(!isNumericColumnType('date'));
    });
  });

  describe('move, width and visibility', () => {
    const base = mergeColumns([
      { key: 'col_system', label: 'System', type: 'text', field: null, source: 'imported' },
      { key: 'col_size', label: 'Size', type: 'text', field: null, source: 'imported' },
      { key: 'col_a', label: 'A', type: 'text', field: null, source: 'imported' },
      { key: 'col_b', label: 'B', type: 'text', field: null, source: 'imported' },
    ]);

    it('moves a column one step, and stops at either end', () => {
      assert.deepEqual(moveColumn(base, 'col_b', -1).map((column) => column.key), ['col_system', 'col_size', 'col_b', 'col_a']);
      assert.deepEqual(moveColumn(base, 'col_b', 1), base);
      assert.deepEqual(moveColumn(base, 'col_system', -1), base);
      assert.deepEqual(moveColumn(base, 'col_missing', 1), base);
    });

    it('steps over a hidden column so a single click always has a visible effect', () => {
      const schema = mergeColumns([
        { key: 'col_system', label: 'System', type: 'text', field: null, source: 'imported' },
        { key: 'col_size', label: 'Size', type: 'text', field: null, source: 'imported', hidden: true },
        { key: 'col_qty', label: 'Qty', type: 'number', field: null, source: 'imported' },
      ]);

      assert.deepEqual(moveColumn(schema, 'col_qty', -1).slice(0, 2).map((column) => column.key), ['col_qty', 'col_system']);
    });

    it('clamps a width into the resizeable range, and clears it with null', () => {
      assert.equal(normalizeColumnWidth(undefined), null);
      assert.equal(normalizeColumnWidth(0), null);
      assert.equal(normalizeColumnWidth(10), MIN_COLUMN_WIDTH);
      assert.equal(normalizeColumnWidth(5000), MAX_COLUMN_WIDTH);
      assert.equal(normalizeColumnWidth(240), 240);

      assert.equal(setColumnWidth(base, 'col_a', 240).find((column) => column.key === 'col_a')?.width, 240);
      assert.equal(setColumnWidth(base, 'col_a', 10).find((column) => column.key === 'col_a')?.width, MIN_COLUMN_WIDTH);
      assert.equal(setColumnWidth(base, 'col_a', null).find((column) => column.key === 'col_a')?.width, null);
    });

    it('lists what is shown and what is hidden, and restores a hidden column', () => {
      const schema = mergeColumns([
        { key: 'col_system', label: 'System', type: 'text', field: null, source: 'imported' },
        { key: 'col_size', label: 'Size', type: 'text', field: null, source: 'imported', hidden: true },
      ]);

      assert.equal(visibleColumns(schema).some((column) => column.key === 'col_size'), false);
      assert.deepEqual(hiddenColumns(schema).map((column) => column.key), ['col_size']);
      assert.equal(restoreColumn(schema, 'col_size').find((column) => column.key === 'col_size')?.hidden, false);
    });
  });

  describe('columnKeyFromLabel', () => {
    it('slugifies labels and avoids collisions', () => {
      assert.equal(columnKeyFromLabel('PO Number'), 'col_po_number');
      assert.equal(columnKeyFromLabel('PO Number', ['col_po_number']), 'col_po_number_2');
      assert.equal(columnKeyFromLabel('PO Number', ['col_po_number', 'col_po_number_2']), 'col_po_number_3');
    });
  });

  describe('inferTypeFromValues', () => {
    it('infers the value kind from sample values', () => {
      assert.equal(inferTypeFromValues(['$12.50', '$1,250.00']), 'currency');
      assert.equal(inferTypeFromValues([12, 40]), 'number');
      assert.equal(inferTypeFromValues(['10%', '2.5%']), 'percent');
      assert.equal(inferTypeFromValues(['yes', 'no']), 'boolean');
      assert.equal(inferTypeFromValues(['2024-05-01']), 'date');
      assert.equal(inferTypeFromValues(['SDR-35', 'PVC']), 'text');
      assert.equal(inferTypeFromValues([]), 'text');
    });
  });

  describe('coerceCustomFieldValue', () => {
    it('coerces raw cell input to the column value kind', () => {
      assert.equal(coerceCustomFieldValue('', 'text'), null);
      assert.equal(coerceCustomFieldValue('  PO-1 ', 'text'), 'PO-1');
      assert.equal(coerceCustomFieldValue('$1,250.50', 'currency'), 1250.5);
      assert.equal(coerceCustomFieldValue('12%', 'percent'), 12);
      assert.equal(coerceCustomFieldValue('yes', 'boolean'), true);
      assert.equal(coerceCustomFieldValue('no', 'boolean'), false);
      assert.equal(coerceCustomFieldValue('abc', 'number'), 'abc');
    });
  });

  describe('custom cell values', () => {
    const items: TakeoffItem[] = [
      { id: 'a', description: 'Pipe', customFields: { col_po_number: 'PO-1', col_area: 12 } },
      { id: 'b', description: 'Basin' },
    ];

    it('reads a dynamic cell, null when absent', () => {
      assert.equal(getCustomFieldValue(items[0], 'col_po_number'), 'PO-1');
      assert.equal(getCustomFieldValue(items[1], 'col_po_number'), null);
    });

    it('writes a dynamic cell without touching other rows', () => {
      const updated = setCustomFieldValue(items, 'b', 'col_po_number', 'PO-2');
      assert.equal(getCustomFieldValue(updated[1], 'col_po_number'), 'PO-2');
      assert.equal(getCustomFieldValue(updated[0], 'col_po_number'), 'PO-1');
    });

    it('clears a cell when the value is emptied', () => {
      const updated = setCustomFieldValue(items, 'a', 'col_po_number', null);
      assert.deepEqual(updated[0].customFields, { col_area: 12 });
    });

    it('strips a deleted column from every row', () => {
      const cleared = clearCustomColumnValues(items, 'col_po_number');
      assert.deepEqual(cleared[0].customFields, { col_area: 12 });
      assert.equal(cleared[1].customFields, undefined);
    });
  });

  describe('column cell accessors (legacy-bound and dynamic columns)', () => {
    const legacyColumn: ColumnDefinition = {
      key: 'quantity',
      label: 'Qty',
      type: 'number',
      field: 'quantity',
      source: 'imported',
    };
    const dynamicColumn: ColumnDefinition = PO_COLUMN;

    const items: TakeoffItem[] = [
      { id: 'a', description: 'Pipe', quantity: 10, customFields: { col_po_number: 'PO-1' } },
    ];

    it('reads a legacy-bound column from the legacy item field and a dynamic one from customFields', () => {
      assert.equal(getColumnCellValue(items[0], legacyColumn), 10);
      assert.equal(getColumnCellValue(items[0], dynamicColumn), 'PO-1');
    });

    it('writes a legacy-bound column onto the legacy item field', () => {
      const updated = setColumnCellValue(items, 'a', legacyColumn, 25);
      assert.equal(updated[0].quantity, 25);
      assert.equal(updated[0].customFields?.col_po_number, 'PO-1');
    });

    it('writes a dynamic column into customFields', () => {
      const updated = setColumnCellValue(items, 'a', dynamicColumn, 'PO-9');
      assert.deepEqual(updated[0].customFields, { col_po_number: 'PO-9' });
      assert.equal(updated[0].quantity, 10);
    });

    it('strips the legacy value when a legacy-bound column is deleted', () => {
      const cleared = clearColumnValues(items, legacyColumn);
      assert.equal('quantity' in cleared[0], false);
      assert.deepEqual(cleared[0].customFields, { col_po_number: 'PO-1' });
    });
  });

  describe('formatColumnValue', () => {
    it('formats each value kind for export', () => {
      assert.equal(formatColumnValue('text', 'PO-1'), 'PO-1');
      assert.equal(formatColumnValue('currency', 1250.5), '1250.50');
      assert.equal(formatColumnValue('percent', 12), '12%');
      assert.equal(formatColumnValue('number', '1,250'), '1250');
      assert.equal(formatColumnValue('boolean', true), 'Yes');
      assert.equal(formatColumnValue('boolean', false), 'No');
      assert.equal(formatColumnValue('text', null), '');
    });
  });

  describe('persistence round trip', () => {
    it('keeps keys, labels, types and flags through a JSON round trip', () => {
      const schema = setColumnIncludeInDocuments(
        renameColumn(
          setColumnType(
            mergeColumns([
              { key: 'col_po_number', label: 'PO Number', type: 'text', field: null, source: 'imported' },
              { key: 'col_area', label: 'Area', type: 'number', field: null, source: 'imported' },
            ]),
            'col_area',
            'currency',
          ),
          'col_po_number',
          'Purchase Order',
        ),
        'col_area',
        true,
      );

      const restored = mergeColumns(JSON.parse(JSON.stringify(schema)) as ColumnDefinition[]);

      assert.deepEqual(restored, [
        {
          key: 'col_po_number',
          label: 'Purchase Order',
          type: 'text',
          field: null,
          source: 'imported',
          includeInDocuments: false,
        },
        {
          key: 'col_area',
          label: 'Area',
          type: 'currency',
          field: null,
          source: 'imported',
          includeInDocuments: true,
        },
      ]);
    });

    it('keeps a user-added column marked as a user column across the round trip', () => {
      const schema = addColumn(mergeColumns(null), { label: 'Vendor Ref', type: 'text' });
      const restored = mergeColumns(JSON.parse(JSON.stringify(schema)) as ColumnDefinition[]);

      assert.equal(restored.length, 1);
      assert.equal(restored[0].source, 'user');
    });
  });

  describe('documentColumns', () => {
    it('returns only the flagged columns, in schema order, and unflags them again', () => {
      let schema = mergeColumns([
        { key: 'col_a', label: 'A', type: 'text', field: null, source: 'imported' },
        { key: 'col_b', label: 'B', type: 'text', field: null, source: 'imported' },
        { key: 'col_c', label: 'C', type: 'text', field: null, source: 'imported' },
      ]);
      schema = setColumnIncludeInDocuments(schema, 'col_c', true);
      schema = setColumnIncludeInDocuments(schema, 'col_a', true);

      assert.deepEqual(documentColumns(schema).map((column) => column.key), ['col_a', 'col_c']);
      assert.deepEqual(
        documentColumns(setColumnIncludeInDocuments(schema, 'col_a', false)).map((column) => column.key),
        ['col_c'],
      );
    });
  });
});