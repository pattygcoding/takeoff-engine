import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('@/core/components/context/I18nContext', () => ({
  useTranslation: () => ({
    language: 'en',
    t: (key: string, params?: Record<string, string | number> | string) => {
      if (!params || typeof params === 'string') return key;
      return `${key}:${Object.values(params).join(',')}`;
    },
  }),
}));

const drawerSpy = vi.hoisted(() => vi.fn());

vi.mock('@/product/components/RatesDrawer', () => ({
  default: (props: { open: boolean; initialSection?: string }) => {
    drawerSpy(props);
    return props.open ? <div data-testid="rates-drawer" data-section={props.initialSection} /> : null;
  },
}));

vi.mock('@/product/lib/calculations', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/product/lib/calculations')>();
  return {
    ...actual,
    calculationsApi: {
      ...actual.calculationsApi,
      computeEstimate: vi.fn(async () => ({ totals: {}, bySystem: [], items: [] })),
    },
  };
});

vi.mock('@/product/lib/csv', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/product/lib/csv')>();
  return {
    ...actual,
    getAiAssistUsage: vi.fn(async () => ({ enabled: false, model: null, usage: null })),
  };
});

vi.mock('@/core/components/context/ModalContext', () => ({
  useModal: () => ({
    showAlert: vi.fn(async () => true),
    showConfirm: vi.fn(async () => true),
    showPrompt: vi.fn(async () => null),
  }),
}));

import Stepper from '@/product/components/Stepper';
import EditStep from '@/product/components/EditStep';
import TakeoffGrid from '@/product/components/TakeoffGrid';
import ScopeInclusionsModal from '@/product/components/ScopeInclusionsModal';
import UploadStep from '@/product/components/UploadStep';
import { DEFAULT_RATES } from '@/product/constants/calculations.constants';
import type { ColumnDefinition, Rates, TakeoffItem } from '@/types/models';

const MULTI_SYSTEM_ITEMS: TakeoffItem[] = [
  { id: '1', system: 'Sanitary', description: 'PVC Sewer Pipe', sizeSpec: '8"', quantity: 120, unit: 'LF' },
  { id: '2', system: 'Storm', description: 'RCP Storm Drain', sizeSpec: '15"', quantity: 80, unit: 'LF' },
  { id: '3', system: 'Sanitary', description: 'Precast Manhole', sizeSpec: '48"', quantity: 2, unit: 'EA' },
  { id: '4', system: 'Domestic Water', description: 'Gate Valve', sizeSpec: '6"', quantity: 4, unit: 'EA' },
];

describe('Steps 1–3 workflow UX improvements', () => {
  afterEach(() => {
    cleanup();
    drawerSpy.mockClear();
  });

  describe('Stepper bidirectional navigation', () => {
    it('disables Step 3 when on Step 2 with an empty takeoff', () => {
      render(<Stepper step={2} hasItems={false} onStepClick={vi.fn()} />);
      const step3 = screen.getByRole('button', { name: /product\.stepper\.step3Label/ });
      expect((step3 as HTMLButtonElement).disabled).toBe(true);
    });

    it('lets the user jump straight from Step 2 to Step 3 when line items exist', () => {
      const onStepClick = vi.fn();
      render(<Stepper step={2} hasItems onStepClick={onStepClick} />);
      const step3 = screen.getByRole('button', { name: /product\.stepper\.step3Label/ });
      expect((step3 as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(step3);
      expect(onStepClick).toHaveBeenCalledWith(3);
    });

    it('keeps Steps 1 and 2 locked when the project is awarded even if items exist', () => {
      const onStepClick = vi.fn();
      render(<Stepper step={3} isAwarded hasItems onStepClick={onStepClick} />);
      const step1 = screen.getByRole('button', { name: /product\.stepper\.step1Label/ });
      const step2 = screen.getByRole('button', { name: /product\.stepper\.step2Label/ });
      expect((step1 as HTMLButtonElement).disabled).toBe(true);
      expect((step2 as HTMLButtonElement).disabled).toBe(true);
    });
  });

  describe('UploadStep (Step 1) progressive disclosure', () => {
    it('collapses the technical column-mapping reference by default', () => {
      render(
        <MemoryRouter>
          <UploadStep onItemsParsed={vi.fn()} />
        </MemoryRouter>,
      );

      const summary = screen.getByText('product.uploadStep.supportedColumnsSummary');
      const details = summary.closest('details');
      expect(details).not.toBeNull();
      expect(details?.open).toBe(false);
    });
  });

  describe('EditStep (Step 2) zones, pricing deep-links, and sticky CTA', () => {
    it('anchors the primary Step 3 CTA in the sticky totals bar and disables it when empty', () => {
      const onCalculate = vi.fn();
      const { rerender } = render(
        <EditStep
          items={[]}
          onItemsChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
          onRatesChange={vi.fn()}
          onCalculate={onCalculate}
        />,
      );

      const ctaEmpty = screen.getByRole('button', { name: /product\.editStep\.calculateBtn/ }) as HTMLButtonElement;
      expect(ctaEmpty.disabled).toBe(true);

      rerender(
        <EditStep
          items={MULTI_SYSTEM_ITEMS}
          onItemsChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
          onRatesChange={vi.fn()}
          onCalculate={onCalculate}
        />,
      );

      const ctaReady = screen.getByRole('button', { name: /product\.editStep\.calculateBtn/ }) as HTMLButtonElement;
      expect(ctaReady.disabled).toBe(false);
      fireEvent.click(ctaReady);
      expect(onCalculate).toHaveBeenCalledTimes(1);
    });

    it('opens RatesDrawer directly to labor from the summary strip badge', () => {
      render(
        <EditStep
          items={MULTI_SYSTEM_ITEMS}
          onItemsChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
          onRatesChange={vi.fn()}
          onCalculate={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: /product\.editStep\.baseLaborBadge/ }));
      expect(screen.getByTestId('rates-drawer').getAttribute('data-section')).toBe('labor');
    });
  });

  describe('TakeoffGrid dynamic columns & safe inline editing', () => {
    const GRID_COLUMNS: ColumnDefinition[] = [
      { key: 'col_description', label: 'Description', type: 'text', field: null, source: 'imported' },
      { key: 'col_po_number', label: 'PO Number', type: 'text', field: null, source: 'imported' },
    ];

    const GRID_ITEMS: TakeoffItem[] = [
      { id: '1', system: 'Sanitary', description: 'PVC Sewer Pipe', customFields: { col_description: 'PVC Sewer Pipe', col_po_number: 'PO-1' } },
      { id: '2', system: 'Storm', description: 'RCP Storm Drain', customFields: { col_description: 'RCP Storm Drain', col_po_number: 'PO-2' } },
      { id: '3', system: 'Sanitary', description: 'Precast Manhole', customFields: { col_description: 'Precast Manhole', col_po_number: 'PO-3' } },
      { id: '4', system: 'Domestic Water', description: 'Gate Valve', customFields: { col_description: 'Gate Valve', col_po_number: 'PO-4' } },
    ];

    it('renders one grid with the dynamic columns in schema order', () => {
      render(
        <TakeoffGrid
          items={GRID_ITEMS}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
          columns={GRID_COLUMNS}
          onColumnsChange={vi.fn()}
        />,
      );

      const tables = document.querySelectorAll('table');
      expect(tables).toHaveLength(1);
      const headers = Array.from(tables[0].querySelectorAll('thead th')).map((th) => th.textContent ?? '');
      expect(headers.some((text) => text.includes('Description'))).toBe(true);
      expect(headers.some((text) => text.includes('PO Number'))).toBe(true);
      expect(headers.findIndex((text) => text.includes('Description'))).toBeLessThan(
        headers.findIndex((text) => text.includes('PO Number')),
      );
    });

    it('filters visible rows with the search box while preserving the full list on edit and addRow', () => {
      const onChange = vi.fn();
      render(
        <TakeoffGrid
          items={GRID_ITEMS}
          onChange={onChange}
          rates={DEFAULT_RATES as unknown as Rates}
          columns={GRID_COLUMNS}
          onColumnsChange={vi.fn()}
        />,
      );

      fireEvent.change(screen.getByLabelText('product.takeoffGrid.searchLabel'), {
        target: { value: 'Storm' },
      });
      expect(screen.getByLabelText('Description: RCP Storm Drain')).toBeTruthy();
      expect(screen.queryByLabelText('Description: PVC Sewer Pipe')).toBeNull();

      fireEvent.change(screen.getByLabelText('Description: RCP Storm Drain'), {
        target: { value: 'Updated Storm Drain' },
      });
      const afterEdit = onChange.mock.calls[0][0] as TakeoffItem[];
      expect(afterEdit).toHaveLength(4);
      expect(afterEdit.find((i) => i.id === '2')?.customFields?.col_description).toBe('Updated Storm Drain');

      fireEvent.click(screen.getByRole('button', { name: /product\.takeoffGrid\.addRow/ }));
      const afterAdd = onChange.mock.calls[1][0] as TakeoffItem[];
      expect(afterAdd).toHaveLength(5);
      expect(afterAdd[4].customFields).toEqual({});
    });

    it('writes a dynamic cell edit without touching the legacy item fields', () => {
      const onChange = vi.fn();
      render(
        <TakeoffGrid
          items={GRID_ITEMS}
          onChange={onChange}
          rates={DEFAULT_RATES as unknown as Rates}
          columns={GRID_COLUMNS}
          onColumnsChange={vi.fn()}
        />,
      );

      fireEvent.change(screen.getByLabelText('PO Number: PVC Sewer Pipe'), {
        target: { value: 'PO-77' },
      });

      const updated = onChange.mock.calls[0][0] as TakeoffItem[];
      expect(updated[0].customFields?.col_po_number).toBe('PO-77');
      expect(updated[0].system).toBe('Sanitary');
      expect(updated[0].customFields?.col_description).toBe('PVC Sewer Pipe');
    });

    it('shows an empty-state hint when the grid has no columns yet', () => {
      render(
        <TakeoffGrid
          items={[{ id: 'blank', description: '', customFields: {} }]}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
          columns={[]}
          onColumnsChange={vi.fn()}
        />,
      );

      expect(screen.getByText('product.takeoffGrid.noColumns')).toBeTruthy();
    });
  });


  describe('Scope boundaries start empty', () => {
    function renderEdit(rates: Rates) {
      render(
        <EditStep
          items={[]}
          onItemsChange={vi.fn()}
          rates={rates}
          onRatesChange={vi.fn()}
          onCalculate={vi.fn()}
        />,
      );
    }

    it('shows no inclusions or exclusions on a fresh takeoff and points at AI imports', () => {
      renderEdit(DEFAULT_RATES as unknown as Rates);

      expect(screen.getByText('product.editStep.scopeEmptyHint')).toBeTruthy();
      expect(screen.queryByText(/product\.scopeModal\.includedCount/)).toBeNull();
      expect(screen.queryByText(/product\.scopeModal\.excludedCount/)).toBeNull();
    });

    it('shows the counts once scope items arrive from an import', () => {
      renderEdit({
        ...DEFAULT_RATES,
        scopeItems: [
          { id: 'sc-1', title: 'Water service', status: 'included', category: 'site' },
          { id: 'sc-2', title: 'Fixtures', status: 'excluded', category: 'fixtures' },
        ],
      } as unknown as Rates);

      expect(screen.getByText('product.scopeModal.includedCount:1')).toBeTruthy();
      expect(screen.getByText('product.scopeModal.excludedCount:1')).toBeTruthy();
    });

    it('opens the scope editor empty instead of seeding default trade boundaries', () => {
      render(<ScopeInclusionsModal scopeItems={[]} onSave={vi.fn()} onClose={vi.fn()} />);

      expect(screen.getByText('product.scopeModal.emptyTitle')).toBeTruthy();
      expect(screen.getByText('product.scopeModal.emptyHint')).toBeTruthy();
    });

    it('edits an inclusion/exclusion title and description from its row', () => {
      const onSave = vi.fn();
      render(
        <ScopeInclusionsModal
          scopeItems={[
            {
              id: 'sc-1',
              title: 'Water service',
              description: 'Original description',
              status: 'included',
              category: 'site',
            },
          ]}
          onSave={onSave}
          onClose={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'product.scopeModal.editItemTooltip' }));

      const titleInput = screen.getByLabelText('product.scopeModal.editTitleLabel') as HTMLInputElement;
      const descriptionInput = screen.getByLabelText(
        'product.scopeModal.editDescriptionLabel',
      ) as HTMLTextAreaElement;
      expect(titleInput.value).toBe('Water service');
      expect(descriptionInput.value).toBe('Original description');

      fireEvent.change(titleInput, { target: { value: 'Water service & meter' } });
      fireEvent.change(descriptionInput, { target: { value: 'Includes tap and meter set.' } });
      fireEvent.click(screen.getByRole('button', { name: 'core.common.save' }));

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave.mock.calls[0][0][0]).toMatchObject({
        id: 'sc-1',
        title: 'Water service & meter',
        description: 'Includes tap and meter set.',
        status: 'included',
      });
      // The row returns to its read-only display showing the saved values.
      expect(screen.queryByLabelText('product.scopeModal.editTitleLabel')).toBeNull();
      expect(screen.getByText('Water service & meter')).toBeTruthy();
    });

    it('cancels an inline scope edit without saving', () => {
      const onSave = vi.fn();
      render(
        <ScopeInclusionsModal
          scopeItems={[
            { id: 'sc-1', title: 'Water service', description: 'Original description', status: 'included', category: 'site' },
          ]}
          onSave={onSave}
          onClose={vi.fn()}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'product.scopeModal.editItemTooltip' }));
      fireEvent.change(screen.getByLabelText('product.scopeModal.editTitleLabel'), { target: { value: 'Changed' } });
      fireEvent.click(screen.getByRole('button', { name: 'core.common.cancel' }));

      expect(onSave).not.toHaveBeenCalled();
      expect(screen.getByText('Water service')).toBeTruthy();
      expect(screen.queryByLabelText('product.scopeModal.editTitleLabel')).toBeNull();
    });
  });
});
