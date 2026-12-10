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

  describe('TakeoffGrid system filtering & safe inline editing', () => {
    it('filters visible rows by system while preserving unfiltered items on edit and addRow', () => {
      const onChange = vi.fn();
      render(
        <TakeoffGrid
          items={MULTI_SYSTEM_ITEMS}
          onChange={onChange}
          rates={DEFAULT_RATES as unknown as Rates}
        />,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Storm (1)' }));
      expect(screen.getByDisplayValue('RCP Storm Drain')).toBeTruthy();
      expect(screen.queryByDisplayValue('PVC Sewer Pipe')).toBeNull();

      fireEvent.change(screen.getByDisplayValue('RCP Storm Drain'), {
        target: { value: 'Updated Storm Drain' },
      });
      const afterEdit = onChange.mock.calls[0][0] as TakeoffItem[];
      expect(afterEdit).toHaveLength(4);
      expect(afterEdit.find((i) => i.id === '2')?.description).toBe('Updated Storm Drain');

      fireEvent.click(screen.getByRole('button', { name: /product\.takeoffGrid\.addRow/ }));
      const afterAdd = onChange.mock.calls[1][0] as TakeoffItem[];
      expect(afterAdd).toHaveLength(5);
      expect(afterAdd[4].system).toBe('Storm');
    });

    it('offers the full system catalog and turns typed text into a new category', () => {
      const onChange = vi.fn();
      render(
        <TakeoffGrid
          items={MULTI_SYSTEM_ITEMS}
          onChange={onChange}
          rates={DEFAULT_RATES as unknown as Rates}
        />,
      );

      // Rows 1 and 3 both start as Sanitary; the first one is the editor under test.
      const systemInput = screen.getAllByDisplayValue('Sanitary')[0];
      fireEvent.click(systemInput);

      // The picker is no longer limited to the four historical defaults.
      expect(screen.getByRole('option', { name: 'Earthwork' })).toBeTruthy();
      expect(screen.getByRole('option', { name: 'Fire Protection' })).toBeTruthy();
      expect(screen.getByRole('option', { name: 'Irrigation' })).toBeTruthy();
      // Systems already on the takeoff stay selectable.
      expect(screen.getByRole('option', { name: 'Storm' })).toBeTruthy();

      fireEvent.change(systemInput, { target: { value: 'Marine Works' } });
      expect(
        screen.getByRole('option', { name: /product\.takeoffGrid\.systemCreateOption:Marine Works/ }),
      ).toBeTruthy();
      fireEvent.keyDown(systemInput, { key: 'Enter' });

      const updated = onChange.mock.calls.at(-1)?.[0] as TakeoffItem[];
      expect(updated.find((item) => item.id === '1')?.system).toBe('Marine Works');
    });

    it('lists AI-assigned systems that are not in the common catalog', () => {
      render(
        <TakeoffGrid
          items={[{ id: 'ai-1', system: 'Site Electrical', description: 'Temp power', quantity: 1, unit: 'EA' }]}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
        />,
      );

      fireEvent.click(screen.getByDisplayValue('Site Electrical'));

      expect(screen.getByRole('option', { name: 'Site Electrical' })).toBeTruthy();
    });

    it('renders equipment rentals in their own grid below the takeoff rows', () => {
      const equipmentItem = {
        id: 'eq-1',
        system: 'Equipment & Mobilization',
        description: 'Mini-Excavator Rental',
        quantity: 1,
        unit: 'WK',
        isEquipment: true,
      } as TakeoffItem;

      render(
        <TakeoffGrid
          items={[...MULTI_SYSTEM_ITEMS, equipmentItem]}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
        />,
      );

      const tables = document.querySelectorAll('table');
      expect(tables).toHaveLength(2);
      // The takeoff grid keeps only the takeoff rows; the rental lives in the second grid.
      expect(tables[0].textContent).not.toContain('Mini-Excavator Rental');
      expect(screen.getByDisplayValue('Mini-Excavator Rental').closest('table')).toBe(tables[1]);
      expect(screen.getByText('product.takeoffGrid.equipmentGridTitle')).toBeTruthy();
    });

    it('keeps the equipment grid visible with an empty state when no rentals exist', () => {
      render(
        <TakeoffGrid
          items={MULTI_SYSTEM_ITEMS}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
        />,
      );

      expect(document.querySelectorAll('table')).toHaveLength(2);
      expect(screen.getByText('product.takeoffGrid.equipmentGridEmpty')).toBeTruthy();
    });

    it('keeps rental-only columns out of the takeoff grid (including parser col_-prefixed keys)', () => {
      const equipmentItem = {
        id: 'eq-1',
        system: 'Equipment & Mobilization',
        description: 'Mini-Excavator Rental',
        quantity: 1,
        unit: 'WK',
        isEquipment: true,
      } as TakeoffItem;
      // Covers every rental-only column using the `col_<slug>` keys produced by the backend parser
      // for sample_edge_cases_takeoff.csv (plus a bare key and a collision-suffixed key).
      const rentalColumns = [
        { key: 'col_associated_scope', label: 'associated_scope', type: 'text', source: 'imported' },
        { key: 'col_equipment_ownership', label: 'equipment_ownership', type: 'text', source: 'imported' },
        { key: 'col_equipment_operator_included', label: 'equipment_operator_included', type: 'boolean', source: 'imported' },
        { key: 'col_equipment_damage_waiver_pct', label: 'equipment_damage_waiver_pct', type: 'number', source: 'imported' },
        { key: 'col_equipment_minimum_rental_days', label: 'equipment_minimum_rental_days', type: 'number', source: 'imported' },
        { key: 'col_equipment_standby_days', label: 'equipment_standby_days', type: 'number', source: 'imported' },
        { key: 'col_equipment_standby_rate_pct', label: 'equipment_standby_rate_pct', type: 'number', source: 'imported' },
        { key: 'col_equipment_production_rate_qty_day', label: 'equipment_production_rate_qty_day', type: 'number', source: 'imported' },
        { key: 'col_equipment_contingency_days_2', label: 'equipment_contingency_days', type: 'number', source: 'imported' },
        { key: 'equipment_ownership', label: 'Equipment Ownership', type: 'text', source: 'imported' },
        { key: 'col_po_number', label: 'PO Number', type: 'text', source: 'imported' },
      ] as ColumnDefinition[];

      render(
        <TakeoffGrid
          items={[...MULTI_SYSTEM_ITEMS, equipmentItem]}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
          columns={rentalColumns}
          onColumnsChange={vi.fn()}
        />,
      );

      const [takeoffTable, equipmentTable] = document.querySelectorAll('table');
      const rentalLabels = [
        'associated_scope',
        'equipment_ownership',
        'equipment_operator_included',
        'equipment_damage_waiver_pct',
        'equipment_minimum_rental_days',
        'equipment_standby_days',
        'equipment_standby_rate_pct',
        'equipment_production_rate_qty_day',
        'equipment_contingency_days',
        'Equipment Ownership',
      ];
      for (const label of rentalLabels) {
        expect(takeoffTable.textContent).not.toContain(label);
        expect(equipmentTable.textContent).toContain(label);
      }
      // Non-rental passthrough columns still show up in the takeoff grid.
      expect(takeoffTable.textContent).toContain('PO Number');
      expect(equipmentTable.textContent).toContain('PO Number');
    });

    it('moves an imported rental into the equipment grid even without the explicit flag', () => {
      // The edge-case import never sets `isEquipment`; the system bucket + weekly unit identify it.
      const importedRental = {
        id: 'imp-1',
        system: 'Equipment & Mobilization',
        description: 'Mini-Excavator Rental',
        sizeSpec: '3-5 Ton',
        quantity: 1,
        unit: 'WK',
        materialCostPerUnit: 0,
      } as TakeoffItem;

      render(
        <TakeoffGrid
          items={[...MULTI_SYSTEM_ITEMS, importedRental]}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
        />,
      );

      const [takeoffTable, equipmentTable] = document.querySelectorAll('table');
      expect(screen.getByDisplayValue('Mini-Excavator Rental').closest('table')).toBe(equipmentTable);
      expect(takeoffTable.textContent).not.toContain('Mini-Excavator Rental');
    });

    it('keeps a priced fee filed under the equipment bucket in the takeoff grid', () => {
      const mobilizationFee = {
        id: 'fee-1',
        system: 'Equipment & Mobilization',
        description: 'Mobilization Fee',
        quantity: 1,
        unit: 'EA',
        materialCostPerUnit: 5000,
      } as TakeoffItem;

      render(
        <TakeoffGrid
          items={[...MULTI_SYSTEM_ITEMS, mobilizationFee]}
          onChange={vi.fn()}
          rates={DEFAULT_RATES as unknown as Rates}
        />,
      );

      const [takeoffTable, equipmentTable] = document.querySelectorAll('table');
      expect(screen.getByDisplayValue('Mobilization Fee').closest('table')).toBe(takeoffTable);
      expect(equipmentTable.textContent).not.toContain('Mobilization Fee');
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
  });
});
