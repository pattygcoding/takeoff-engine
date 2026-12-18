import { describe, it, expect } from 'vitest';
import { buildMappingModalDataFromItems } from '@/product/lib/csv';
import type { ColumnDefinition, TakeoffItem } from '@/types/models';

/**
 * The review modal can be opened straight from the items in state, with no raw file. The derived
 * column schema and the row values must survive that path, or re-reading the sheet would silently
 * drop the data the estimator imported.
 */
describe('buildMappingModalDataFromItems', () => {
  const t = (key: string) => key;

  const items: TakeoffItem[] = [
    {
      id: 'row-1',
      system: 'Sanitary',
      description: 'Pipe',
      sizeSpec: '6" PVC',
      quantity: 10,
      unit: 'LF',
      customFields: { col_po_number: 'PO-1', col_area: 12 },
    },
    {
      id: 'row-2',
      system: 'Storm',
      description: 'Basin',
      quantity: 2,
      unit: 'EA',
    },
  ];

  it('derives a column per legacy field and per dynamic key present on the rows', () => {
    const data = buildMappingModalDataFromItems(items, t);

    expect(data.headers).toEqual(['System', 'Description', 'Size / Spec', 'Qty', 'Unit', 'Po Number', 'Area']);
    expect(data.columns?.every((column) => column.source === 'imported')).toBe(true);
  });

  it('carries the row values into the preview rows, keeping empty cells', () => {
    const data = buildMappingModalDataFromItems(items, t);
    const [first, second] = data.rawRows ?? [];

    expect(first.Description).toBe('Pipe');
    expect(first.Qty).toBe('10');
    expect(first['Po Number']).toBe('PO-1');
    expect(first.Area).toBe('12');
    // A row without the column keeps an empty cell rather than dropping the column.
    expect(second['Po Number']).toBe('');
    expect(second.Area).toBe('');
  });

  it('infers the value kind of each derived column', () => {
    const data = buildMappingModalDataFromItems(items, t);
    const byLabel = Object.fromEntries((data.columns ?? []).map((column) => [column.label, column]));

    expect(byLabel['Po Number'].type).toBe('text');
    expect(byLabel.Area.type).toBe('number');
    expect(byLabel.Qty.type).toBe('number');
  });

  it('prefers an explicit schema, so a user rename and document flag are preserved', () => {
    const columns: ColumnDefinition[] = [
      { key: 'col_po_number', label: 'Purchase Order', type: 'text', field: null, source: 'user', includeInDocuments: true },
    ];

    const data = buildMappingModalDataFromItems(items, t, columns);

    expect(data.headers).toEqual(['Purchase Order']);
    expect((data.rawRows ?? [])[0]['Purchase Order']).toBe('PO-1');
    expect(data.columns).toHaveLength(1);
    expect(data.columns?.[0].includeInDocuments).toBe(true);
  });

  it('derives no columns for an item with no values at all', () => {
    const data = buildMappingModalDataFromItems([{ id: 'a', description: 'Pipe' }], t);

    expect(data.headers).toEqual(['Description']);
    expect(data.columns).toHaveLength(1);
  });
});
