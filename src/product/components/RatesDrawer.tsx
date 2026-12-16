import React, { useState, useEffect, useId } from 'react';
import { Settings, Globe, Library, HardHat, Truck, Ruler, Coins, Check, X, Trash2, Users } from 'lucide-react';
import { ratesApi } from '@/product/lib/rates';
import { useAuth } from '@/core/components/context/AuthContext';
import { useModal } from '@/core/components/context/ModalContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import { newId } from '@/core/lib/shared/ids';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';
import {
  DEFAULT_WORKDAY_HOURS,
  DEFAULT_LABOR_ROLES,
  DEFAULT_EQUIPMENT_CATALOG,
} from '@/product/constants/calculations.constants';
import { calculationsApi } from '@/product/lib/calculations';
import ScopeInclusionsModal from '@/product/components/ScopeInclusionsModal';
import UpgradeModal from '@/core/components/billing/UpgradeModal';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';
import type { ReactNode } from 'react';
import type { CrewMember, EquipmentCatalogItem, LaborRole, MiscItem, RateTemplate, Rates } from '@/types/models';

/** Rounds to cents, matching the drawer's inline rate math. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Accessible name for a repeating inline editor: the field label plus the row it belongs to, so a
 * screen reader distinguishes `Hourly rate: Foreman` from `Hourly rate: Helper`.
 */
function fieldLabel(label: string, name?: string | number | null): string {
  const suffix = String(name ?? '').trim();
  return suffix ? `${label}: ${suffix}` : label;
}

/** A role's effective hours per workday: its own override when enabled, else the drawer default. */
function roleHoursFor(role: LaborRole, mode: string, defaultHours: number): number {
  if (mode === 'perRole' && Number(role.workdayHours) > 0) return Number(role.workdayHours);
  return defaultHours;
}

/** Applies one inline edit to a labour role, keeping the hourly/daily pair consistent. */
function roleWithField(
  role: LaborRole,
  field: string,
  val: string | number,
  mode: string,
  defaultHours: number,
): LaborRole {
  const hours = roleHoursFor(role, mode, defaultHours);
  if (field === 'title') return { ...role, title: String(val) };
  if (field === 'hourlyRate') return roleWithHourlyRate(role, val, hours);
  if (field === 'dailyRate') return roleWithDailyRate(role, val, hours);
  if (field === 'workdayHours') return roleWithWorkdayHours(role, val);
  return role;
}

/** A numeric field value, or `''` when the field was cleared. */
function rateOrBlank(val: string | number): '' | number {
  return val === '' ? '' : Number(val);
}

/** Applies an hourly-rate edit and derives the daily rate from it. */
function roleWithHourlyRate(role: LaborRole, val: string | number, hours: number): LaborRole {
  const hourly = rateOrBlank(val);
  return { ...role, hourlyRate: hourly, dailyRate: hourly === '' ? '' : round2(hourly * hours) };
}

/** Applies a daily-rate edit and derives the hourly rate from it. */
function roleWithDailyRate(role: LaborRole, val: string | number, hours: number): LaborRole {
  const daily = rateOrBlank(val);
  if (daily === '') return { ...role, dailyRate: daily, hourlyRate: '' };
  return { ...role, dailyRate: daily, hourlyRate: hours > 0 ? round2(daily / hours) : 0 };
}

/** Applies a workday-hours edit and re-derives the daily rate when the hourly rate is usable. */
function roleWithWorkdayHours(role: LaborRole, val: string | number): LaborRole {
  const hours = rateOrBlank(val);
  if (hours === '') return { ...role, workdayHours: hours, dailyRate: '' };
  const hourly = Number(role.hourlyRate);
  return { ...role, workdayHours: hours, dailyRate: Number.isFinite(hourly) ? round2(hourly * hours) : role.dailyRate };
}

/** Whether the coarse section filter should render a given section. */
function isSectionVisible(activeSection: string, section: string): boolean {
  return activeSection === 'all' || activeSection === section;
}

/** Class for the sticky section filter pills. */
function sectionTabClass(selected: boolean): string {
  const tone = selected
    ? 'bg-blue-600 text-white shadow-xs font-bold'
    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700';
  return `px-2.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 ${tone}`;
}

/** Class for the workday-hours mode toggle. */
function workdayModeClass(selected: boolean): string {
  const tone = selected ? 'bg-blue-600 text-white shadow-xs font-semibold' : 'text-slate-500 dark:text-slate-400';
  return `px-2.5 py-1 rounded-md ${tone}`;
}

/** Class for the labour-basis toggle. */
function laborBasisClass(selected: boolean): string {
  const tone = selected
    ? 'bg-blue-600 text-white shadow-xs font-semibold'
    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200';
  return `px-2.5 py-1 rounded-md transition-colors cursor-pointer ${tone}`;
}

/** The drawer's resolved labour basis, workday hours and derived rate defaults. */
function resolveLaborSettings(rates: Rates): {
  laborBasis: string;
  workdayHours: number;
  workdayHoursMode: string;
  currentHourlyRate: number;
  currentDailyRate: number;
} {
  const laborBasis = rates.laborRateBasis === 'daily' ? 'daily' : 'hourly';
  let workdayHours = DEFAULT_WORKDAY_HOURS;
  if (Number(rates.standardWorkdayHours) > 0) workdayHours = Number(rates.standardWorkdayHours);
  else if (Number(rates.workdayHours) > 0) workdayHours = Number(rates.workdayHours);
  const workdayHoursMode = rates.workdayHoursMode === 'perRole' ? 'perRole' : 'standard';
  const currentHourlyRate = Number(rates.laborHourlyRate)
    || (laborBasis === 'daily' && Number(rates.laborDailyRate) > 0 ? Number(rates.laborDailyRate) / workdayHours : 65.0);
  const currentDailyRate = Number(rates.laborDailyRate)
    || (Number(rates.laborHourlyRate) > 0 ? Number(rates.laborHourlyRate) * workdayHours : 520.0);
  return { laborBasis, workdayHours, workdayHoursMode, currentHourlyRate, currentDailyRate };
}

/** The rate row's labour roles, falling back to the shipped defaults. */
function laborRolesOf(rates: Rates): LaborRole[] {
  if (Array.isArray(rates.laborRoles) && rates.laborRoles.length > 0) return rates.laborRoles;
  return DEFAULT_LABOR_ROLES;
}

/** The equipment catalog, falling back to the shipped defaults. */
function equipmentCatalogOf(rates: Rates): EquipmentCatalogItem[] {
  if (Array.isArray(rates?.equipmentCatalog) && rates.equipmentCatalog.length > 0) return rates.equipmentCatalog;
  return DEFAULT_EQUIPMENT_CATALOG;
}

/** The miscellaneous cost items, defaulting to none. */
function miscItemsOf(rates: Rates): MiscItem[] {
  if (Array.isArray(rates?.miscItems)) return rates.miscItems;
  return [];
}

type Translate = ReturnType<typeof useTranslation>['t'];

/** Label for the save-template submit button. */
function saveTemplateLabel(t: Translate, loading: boolean): string {
  if (loading) return t('product.ratesDrawer.saving');
  return t('product.ratesDrawer.saveTemplate');
}

export default function RatesDrawer({
  open,
  onClose,
  rates,
  onChange,
  readOnly = false,
  initialSection = 'all',
}: Readonly<{
  open: boolean;
  onClose: () => void;
  rates: Rates;
  onChange: (rates: Rates) => void;
  readOnly?: boolean;
  initialSection?: string;
}>) {
  const { user } = useAuth();
  const { showAlert, showConfirm } = useModal();
  const { t } = useTranslation();
  const [libraries, setLibraries] = useState<{ systemDefaults: RateTemplate[]; userLibraries: RateTemplate[] }>({
    systemDefaults: [],
    userLibraries: [],
  });
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [templateNameInput, setTemplateNameInput] = useState('');
  const [templateDescInput, setTemplateDescInput] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showScopeModal, setShowScopeModal] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [activeSection, setActiveSection] = useState(initialSection); // 'all' | 'templates' | 'labor' | 'equipment' | 'trenching' | 'markups'

  const guard = useSingleFlight();
  useEffect(() => {
    if (open) {
      setActiveSection(initialSection || 'all');
      if (user) void loadRates();
    }
  }, [open, user, initialSection]);

  const loadRates = async () => {
    try {
      setErrorMsg('');
      const data = await ratesApi.list();
      setLibraries(data);
    } catch (err) {
      console.warn('Could not load rate templates:', (err as Error).message);
    }
  };

  const handleApplyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;

    const all = [...(libraries.systemDefaults || []), ...(libraries.userLibraries || [])];
    const match = all.find((t) => t.id === templateId);
    if (match?.rates_json) {
      onChange({
        ...rates,
        ...match.rates_json,
      });
      setSuccessMsg(t('product.ratesDrawer.appliedTemplate', { name: match.name }));
      setTimeout(() => setSuccessMsg(''), 3000);
    }
  };

  const handleSaveCurrentAsTemplate = guard('save-rate-template', async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateNameInput.trim()) return;

    setSaveLoading(true);
    setErrorMsg('');
    try {
      await ratesApi.create({
        name: templateNameInput.trim(),
        description: templateDescInput.trim(),
        isDefault: false,
        ratesJson: rates,
      });
      setTemplateNameInput('');
      setTemplateDescInput('');
      setShowSaveModal(false);
      setSuccessMsg(t('product.ratesDrawer.savedNewLibrary'));
      setTimeout(() => setSuccessMsg(''), 3500);
      await loadRates();
    } catch (err) {
      if ((err as { code?: string }).code === 'RATE_LIMIT_EXCEEDED') {
        setShowSaveModal(false);
        setShowUpgradeModal(true);
      } else {
        setErrorMsg((err as Error).message || t('product.ratesDrawer.failedSaveTemplate'));
      }
    } finally {
      setSaveLoading(false);
    }
  });

  const handleDeleteTemplate = guard<[string, React.MouseEvent], void>((templateId) => `delete-template:${templateId}`, async (templateId, e) => {
    e.stopPropagation();
    const confirmed = await showConfirm({
      title: t('product.ratesDrawer.deleteTitle'),
      message: t('product.ratesDrawer.deleteMessage'),
      confirmText: t('product.ratesDrawer.deleteConfirmText'),
      confirmVariant: 'danger',
    });
    if (!confirmed) return;

    try {
      await ratesApi.delete(templateId);
      await loadRates();
      if (selectedTemplateId === templateId) setSelectedTemplateId('');
    } catch (err) {
      await showAlert({
        title: t('product.ratesDrawer.deleteErrorTitle'),
        message: (err as Error).message || t('product.ratesDrawer.deleteErrorMessage'),
        variant: 'error',
      });
    }
  });

  const update = (field: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    onChange({ ...rates, [field]: value === '' ? '' : Number(value) });
  };

  const updateType = (field: string, type: string) => {
    onChange({ ...rates, [field]: type });
  };

  const { laborBasis, workdayHours, workdayHoursMode, currentHourlyRate, currentDailyRate } = resolveLaborSettings(rates);

  const handleLaborBasisChange = (newBasis: string) => {
    if (readOnly) return;
    const currentHourly = Number(rates.laborHourlyRate) || currentHourlyRate;
    const currentDaily = Number(rates.laborDailyRate) || currentDailyRate;
    const currentHours = workdayHours;

    if (newBasis === 'daily') {
      const derivedDaily = currentDaily > 0 ? currentDaily : Math.round(currentHourly * currentHours * 100) / 100;
      onChange({
        ...rates,
        laborRateBasis: 'daily',
        laborDailyRate: derivedDaily,
        laborHourlyRate: currentHours > 0 ? Math.round((derivedDaily / currentHours) * 100) / 100 : currentHourly,
        workdayHours: currentHours,
        standardWorkdayHours: currentHours,
      });
    } else {
      let derivedHourly = 65.0;
      if (currentHourly > 0) derivedHourly = currentHourly;
      else if (currentHours > 0) derivedHourly = Math.round((currentDaily / currentHours) * 100) / 100;
      onChange({
        ...rates,
        laborRateBasis: 'hourly',
        laborHourlyRate: derivedHourly,
        laborDailyRate: Math.round(derivedHourly * currentHours * 100) / 100,
        workdayHours: currentHours,
        standardWorkdayHours: currentHours,
      });
    }
  };

  const handleHourlyRateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const val = e.target.value;
    if (val === '') {
      onChange({ ...rates, laborHourlyRate: '', laborDailyRate: '' });
      return;
    }
    const hourly = Number(val);
    const daily = Math.round(hourly * workdayHours * 100) / 100;
    onChange({
      ...rates,
      laborHourlyRate: hourly,
      laborDailyRate: daily,
    });
  };

  const handleDailyRateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const val = e.target.value;
    if (val === '') {
      onChange({ ...rates, laborDailyRate: '', laborHourlyRate: '' });
      return;
    }
    const daily = Number(val);
    const hourly = workdayHours > 0 ? Math.round((daily / workdayHours) * 100) / 100 : 0;
    onChange({
      ...rates,
      laborDailyRate: daily,
      laborHourlyRate: hourly,
    });
  };

  const handleWorkdayHoursChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const val = e.target.value;
    if (val === '') {
      onChange({ ...rates, workdayHours: '', standardWorkdayHours: '' });
      return;
    }
    const hours = Number(val);
    if (laborBasis === 'daily') {
      const daily = Number(rates.laborDailyRate) || currentDailyRate;
      const hourly = hours > 0 ? Math.round((daily / hours) * 100) / 100 : 0;
      onChange({
        ...rates,
        workdayHours: hours,
        standardWorkdayHours: hours,
        laborHourlyRate: hourly,
      });
    } else {
      const hourly = Number(rates.laborHourlyRate) || currentHourlyRate;
      const daily = Math.round(hourly * hours * 100) / 100;
      onChange({
        ...rates,
        workdayHours: hours,
        standardWorkdayHours: hours,
        laborDailyRate: daily,
      });
    }
  };

  const laborRoles: LaborRole[] = laborRolesOf(rates);

  const [showCrewCalculator, setShowCrewCalculator] = useState(false);
  const [crewComposition, setCrewComposition] = useState<CrewMember[]>(() =>
    laborRoles.map((r) => {
      let count = 0;
      if (r.id === 'journeyman') count = 2;
      else if (r.id === 'foreman' || r.id === 'apprentice') count = 1;
      return { roleId: r.id, title: r.title, hourlyRate: r.hourlyRate, count };
    })
  );

  const [blendedResult, setBlendedResult] = useState({
    blendedHourlyRate: 0,
    totalCrewMembers: 0,
    totalCrewCostPerHour: 0,
  });

  useEffect(() => {
    let active = true;
    const computeCrew = async () => {
      try {
        const res = await calculationsApi.calculateBlendedCrewRate(crewComposition, laborRoles);
        if (active && res) {
          setBlendedResult(res);
        }
      } catch (err) {
        console.error('Failed to compute blended crew rate:', err);
      }
    };
    void computeCrew();
    return () => {
      active = false;
    };
  }, [crewComposition, laborRoles]);

  const handleApplyBlendedRate = () => {
    if (readOnly || blendedResult.blendedHourlyRate <= 0) return;
    const blendedHourly = blendedResult.blendedHourlyRate;
    const blendedDaily = Math.round(blendedHourly * workdayHours * 100) / 100;

    onChange({
      ...rates,
      laborHourlyRate: blendedHourly,
      laborDailyRate: blendedDaily,
    });
    setShowCrewCalculator(false);
    setSuccessMsg(t('product.ratesDrawer.appliedBlendedCrewRate', { rate: blendedHourly.toFixed(2) }));
    setTimeout(() => setSuccessMsg(''), 3500);
  };

  const handleUpdateRole = (roleId: string, field: string, val: string | number) => {
    if (readOnly) return;
    const updated = laborRoles.map((r) => (r.id === roleId ? roleWithField(r, field, val, workdayHoursMode, workdayHours) : r));

    onChange({
      ...rates,
      laborRoles: updated,
    });
  };

  const handleAddCustomRole = () => {
    if (readOnly) return;
    const newId = `role-${Date.now()}`;
    const newRole = {
      id: newId,
      title: t('product.ratesDrawer.newRolePlaceholder', 'Specialty Trade Role'),
      hourlyRate: 65.0,
      dailyRate: Math.round(65.0 * workdayHours * 100) / 100,
    };
    onChange({
      ...rates,
      laborRoles: [...laborRoles, newRole],
    });
  };

  const handleRemoveRole = (roleId: string) => {
    if (readOnly) return;
    if (laborRoles.length <= 1) return;
    const filtered = laborRoles.filter((r) => r.id !== roleId);
    onChange({
      ...rates,
      laborRoles: filtered,
    });
  };

  const equipmentCatalog: EquipmentCatalogItem[] = equipmentCatalogOf(rates);

  const handleUpdateEquipmentCatalogItem = (eqId: string, field: string, val: string | number) => {
    if (readOnly) return;
    const updated = equipmentCatalog.map((eq) => {
      if (eq.id !== eqId) return eq;
      if (field === 'title') {
        return { ...eq, title: String(val) };
      }
      return {
        ...eq,
        [field]: val === '' ? '' : Number(val),
      };
    });
    onChange({
      ...rates,
      equipmentCatalog: updated,
    });
  };

  const handleAddCustomEquipment = () => {
    if (readOnly) return;
    const newId = `eq-${Date.now()}`;
    const newEq = {
      id: newId,
      title: t('product.ratesDrawer.newEquipmentPlaceholder', 'Custom Equipment / Tool'),
      dailyRate: 150.0,
      weeklyRate: 500.0,
      monthlyRate: 1500.0,
      deliveryFee: 100.0,
      fuelSurchargePct: 0,
    };
    onChange({
      ...rates,
      equipmentCatalog: [...equipmentCatalog, newEq],
    });
  };

  const handleRemoveEquipmentCatalogItem = (eqId: string) => {
    if (readOnly) return;
    if (equipmentCatalog.length <= 1) return;
    const filtered = equipmentCatalog.filter((eq) => eq.id !== eqId);
    onChange({
      ...rates,
      equipmentCatalog: filtered,
    });
  };

  const miscItems: MiscItem[] = miscItemsOf(rates);

  const handleAddMiscItem = () => {
    const newItem = {
      id: newId('misc_'),
      title: '',
      amount: '',
    };
    const updated = [...miscItems, newItem];
    const totalAmount = updated.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
    onChange({
      ...rates,
      miscItems: updated,
      miscCost: totalAmount,
    });
  };

  const handleUpdateMiscItem = (id: string, field: string, val: string | number) => {
    const updated = miscItems.map((item) => {
      if (item.id === id) {
        return {
          ...item,
          [field]: field === 'amount' && val !== '' ? Number(val) : val,
        };
      }
      return item;
    });
    const totalAmount = updated.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
    onChange({
      ...rates,
      miscItems: updated,
      miscCost: totalAmount,
    });
  };

  const handleRemoveMiscItem = (id: string) => {
    const updated = miscItems.filter((item) => item.id !== id);
    const totalAmount = updated.reduce((sum, it) => sum + (Number(it.amount) || 0), 0);
    onChange({
      ...rates,
      miscItems: updated,
      miscCost: totalAmount,
    });
  };

  if (!open) return null;

  return (
    <>
      <AccessibleDialog
        className="accessible-dialog--drawer fixed inset-0 z-30 bg-black/40 backdrop-blur-xs"
        aria-labelledby="rates-drawer-title"
        onClose={onClose}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
      <aside
        className="h-full w-full sm:w-[440px] max-w-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col text-slate-900 dark:text-slate-100"
      >
        {/* Fixed / Sticky Header with Title and Section Filter Pills */}
        <div className="shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 z-10">
          <div className="flex items-center justify-between p-4 sm:p-5 pb-3">
            <div className="flex items-center gap-2">
              <span className="text-xl"><Settings className="w-5 h-5" aria-hidden="true" /></span>
              <div>
                <h2 id="rates-drawer-title" className="text-lg font-bold text-slate-900 dark:text-white leading-tight">{t('product.ratesDrawer.title')}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t('product.ratesDrawer.subtitle')}</p>
              </div>
            </div>
            <button onClick={onClose} className="inline-flex h-9 w-9 items-center justify-center text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition" type="button" aria-label={t('core.common.close', 'Close')}>
              <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Section Filter Pills */}
          <div className="px-4 sm:px-5 pb-3 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveSection('all')}
              className={sectionTabClass(activeSection === 'all')}
            >
              <Globe className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.ratesDrawer.sectionAll', 'All Settings')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('templates')}
              className={sectionTabClass(activeSection === 'templates')}
            >
              <Library className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.ratesDrawer.sectionTemplates', 'Templates')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('labor')}
              className={sectionTabClass(activeSection === 'labor')}
            >
              <HardHat className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.ratesDrawer.sectionLabor', 'Labor & Crew')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('equipment')}
              className={sectionTabClass(activeSection === 'equipment')}
            >
              <Truck className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.ratesDrawer.sectionEquipment', 'Equipment')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('trenching')}
              className={sectionTabClass(activeSection === 'trenching')}
            >
              <Ruler className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.ratesDrawer.sectionTrenching', 'Trenching')}
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('markups')}
              className={sectionTabClass(activeSection === 'markups')}
            >
              <Coins className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.ratesDrawer.sectionMarkups', 'Markups & Misc')}
            </button>
          </div>
        </div>

        {/* Scrollable Body Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-6">
          {readOnly && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-medium flex items-center gap-2">
              <svg aria-hidden="true" className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <span>{t('product.ratesDrawer.ratesLocked')}</span>
            </div>
          )}

          {/* Rate Template Switcher */}
          {isSectionVisible(activeSection, 'templates') && (
            <div className="relative overflow-hidden bg-gradient-to-br from-blue-50/90 via-blue-50/40 to-slate-50 dark:from-blue-950/40 dark:via-slate-800/80 dark:to-slate-800/60 border-2 border-blue-200/80 dark:border-blue-800/80 rounded-2xl p-4 shadow-xs">
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="p-1 bg-blue-600 text-white rounded-lg"><Library className="w-3 h-3" /></span>
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-950 dark:text-blue-200 block">
                      {t('product.ratesDrawer.rateLibraryTemplate')}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block -mt-0.5">
                      {t('product.ratesDrawer.subtitle')}
                    </span>
                  </div>
                </div>
                {user && !readOnly && (
                  <button
                    type="button"
                    onClick={() => setShowSaveModal(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition cursor-pointer"
                  >
                    {t('product.ratesDrawer.saveCurrentAsNew')}
                  </button>
                )}
              </div>

              {successMsg && (
                <div className="mb-3 p-2 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs rounded-lg font-medium flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 shrink-0" /> {successMsg}
                </div>
              )}

              <select
                value={selectedTemplateId}
                onChange={(e) => handleApplyTemplate(e.target.value)}
                disabled={readOnly}
                aria-label={t('product.ratesDrawer.chooseRateTemplate')}
                className="w-full px-3 py-2 text-sm border border-blue-300/80 dark:border-blue-700/80 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-medium focus:ring-2 focus:ring-blue-500 focus:outline-none disabled:opacity-80 disabled:cursor-not-allowed cursor-pointer"
              >
                <option value="">{t('product.ratesDrawer.chooseRateTemplate')}</option>
                {libraries.userLibraries?.length > 0 && (
                  <optgroup label={t('product.ratesDrawer.yourCustomLibraries')}>
                    {libraries.userLibraries.map((lib) => (
                      <option key={lib.id} value={lib.id}>
                        {lib.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label={t('product.ratesDrawer.systemDefaultLibraries')}>
                  {libraries.systemDefaults?.map((sys) => (
                    <option key={sys.id} value={sys.id}>
                      {sys.name}
                    </option>
                  ))}
                </optgroup>
              </select>

              {/* Custom Libraries manager pill */}
              {libraries.userLibraries?.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-blue-100 dark:border-blue-900/60 pt-2.5">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">{t('product.ratesDrawer.savedLibraries')}</p>
                  {libraries.userLibraries.map((lib) => (
                    <div key={lib.id} className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-white dark:bg-slate-900 border border-blue-100 dark:border-blue-900/60 shadow-2xs">
                      <span className="truncate font-medium text-slate-700 dark:text-slate-200 max-w-[220px]">{lib.name}</span>
                      {!readOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTemplate(String(lib.id), e);
                          }}
                          className="text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition ml-2 cursor-pointer"
                          title={t('product.ratesDrawer.deleteLibrary')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Base Labor & Labor Roles Section */}
          {isSectionVisible(activeSection, 'labor') && (
            <div className="space-y-4">
              <section className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">{t('product.ratesDrawer.workdayHoursMode')}</h3>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs font-medium">
                    <button type="button" disabled={readOnly} onClick={() => onChange({ ...rates, workdayHoursMode: 'standard' })} className={`${workdayModeClass(workdayHoursMode === 'standard')} disabled:cursor-not-allowed`}>{t('product.ratesDrawer.standardHours')}</button>
                    <button type="button" disabled={readOnly} onClick={() => onChange({ ...rates, workdayHoursMode: 'perRole' })} className={`${workdayModeClass(workdayHoursMode === 'perRole')} disabled:cursor-not-allowed`}>{t('product.ratesDrawer.customHoursPerRole')}</button>
                  </div>
                </div>
                <Field
                  label={t('product.ratesDrawer.workdayHours')}
                  value={rates.standardWorkdayHours ?? rates.workdayHours ?? DEFAULT_WORKDAY_HOURS}
                  onChange={handleWorkdayHoursChange}
                  disabled={readOnly}
                  suffix="hrs"
                />
              </section>

              <section className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">{t('product.ratesDrawer.baseLaborRate')}</h3>
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5 text-xs font-medium">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => handleLaborBasisChange('hourly')}
                      className={`${laborBasisClass(laborBasis === 'hourly')} disabled:cursor-not-allowed`}
                    >
                      {t('product.ratesDrawer.hourlyBasis', 'Hourly ($/hr)')}
                    </button>
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => handleLaborBasisChange('daily')}
                      className={`${laborBasisClass(laborBasis === 'daily')} disabled:cursor-not-allowed`}
                    >
                      {t('product.ratesDrawer.dailyBasis', 'Daily ($/day)')}
                    </button>
                  </div>
                </div>

                {laborBasis === 'hourly' ? (
                  <>
                    <Field
                      label={t('product.ratesDrawer.baseLaborHourlyRate')}
                      value={rates.laborHourlyRate}
                      onChange={handleHourlyRateChange}
                      disabled={readOnly}
                      prefix="$"
                      suffix="/ hr"
                    />
                    <div className="flex items-center justify-between px-2.5 py-1.5 -mt-2 mb-3 bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100/80 dark:border-blue-900/60 rounded-lg text-xs text-blue-700 dark:text-blue-300">
                      <span className="font-medium">
                        {t('product.ratesDrawer.effectiveDailyRateBadge', {
                          rate: currentDailyRate.toFixed(2),
                          hours: workdayHours,
                        })}
                      </span>
                      <span className="text-[11px] text-blue-700 dark:text-blue-300">
                        ({workdayHours} hrs/day)
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <Field
                      label={t('product.ratesDrawer.baseLaborDailyRate', 'Base Labor Daily Rate ($/day)')}
                      value={rates.laborDailyRate}
                      onChange={handleDailyRateChange}
                      disabled={readOnly}
                      prefix="$"
                      suffix="/ day"
                    />
                    <div className="flex items-center justify-between px-2.5 py-1.5 -mt-2 mb-3 bg-blue-50/60 dark:bg-blue-950/40 border border-blue-100/80 dark:border-blue-900/60 rounded-lg text-xs text-blue-700 dark:text-blue-300">
                      <span className="font-medium">
                        {t('product.ratesDrawer.effectiveHourlyRateBadge', {
                          rate: currentHourlyRate.toFixed(2),
                        })}
                      </span>
                      <span className="text-[11px] text-blue-700 dark:text-blue-300">
                        ({workdayHours} hrs/day)
                      </span>
                    </div>
                  </>
                )}

              </section>

              {/* US-045: Labor Roles & Crew Rankings */}
              <section className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      {t('product.ratesDrawer.laborRolesHeader', 'Labor Roles & Crew Rankings')}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-500 mt-0.5">
                      {t('product.ratesDrawer.laborRolesDesc', 'Set trade tier billing rates and assign them to individual line items.')}
                    </p>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => setShowCrewCalculator(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors border border-blue-100 dark:border-blue-900 cursor-pointer"
                      title={t('product.ratesDrawer.blendedCrewTooltip', 'Calculate composite blended hourly rate based on crew composition')}
                    >
                      <Users className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.ratesDrawer.blendedCrewBtn', 'Crew Blend')}
                    </button>
                  )}
                </div>

                <div className="mt-3 space-y-2">
                  {laborRoles.map((role) => (
                    <div
                      key={role.id}
                      className="p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={role.title}
                          disabled={readOnly}
                          onChange={(e) => handleUpdateRole(role.id!, 'title', e.target.value)}
                          aria-label={t('product.ratesDrawer.roleNameLabel', 'Labor role name')}
                          className="flex-1 min-w-0 font-semibold text-xs text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none"
                        />
                        {!readOnly && laborRoles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRole(role.id!)}
                            className="text-slate-500 hover:text-red-500 dark:hover:text-red-400 text-xs p-1 cursor-pointer"
                            title={t('product.ratesDrawer.removeRole', 'Remove Role')}
                            aria-label={fieldLabel(t('product.ratesDrawer.removeRole', 'Remove Role'), role.title)}
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <div className={`grid ${workdayHoursMode === 'perRole' ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-xs`}>
                        {workdayHoursMode === 'perRole' && (
                          <div className="flex items-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                            <input type="number" min="0.1" step="any" value={role.workdayHours ?? ''} disabled={readOnly} onChange={(e) => handleUpdateRole(role.id!, 'workdayHours', e.target.value)} aria-label={fieldLabel(t('product.ratesDrawer.roleHoursPerDay'), role.title)} className="w-full bg-transparent text-right outline-none text-slate-900 dark:text-slate-100" placeholder={String(workdayHours)} />
                            <span className="text-[10px] text-slate-500 dark:text-slate-500 ml-1">{t('product.ratesDrawer.roleHoursPerDay')}</span>
                          </div>
                        )}
                        <div className="flex items-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                          <span className="text-slate-500 dark:text-slate-500 mr-1">$</span>
                          <input
                            type="number"
                            step="any"
                            value={role.hourlyRate}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateRole(role.id!, 'hourlyRate', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.roleHourlyRate', 'Hourly rate'), role.title)}
                            className="w-full bg-transparent text-right outline-none text-slate-900 dark:text-slate-100"
                            placeholder="0.00"
                          />
                          <span className="text-[10px] text-slate-500 dark:text-slate-500 ml-1">/hr</span>
                        </div>
                        <div className="flex items-center bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                          <span className="text-slate-500 dark:text-slate-500 mr-1">$</span>
                          <input
                            type="number"
                            step="any"
                            value={role.dailyRate}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateRole(role.id!, 'dailyRate', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.roleDailyRate', 'Daily rate'), role.title)}
                            className="w-full bg-transparent text-right outline-none text-slate-900 dark:text-slate-100"
                            placeholder="0.00"
                          />
                          <span className="text-[10px] text-slate-500 dark:text-slate-500 ml-1">/day</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {!readOnly && (
                  <button
                    type="button"
                    onClick={handleAddCustomRole}
                    className="mt-3 w-full py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-white dark:bg-slate-800 border border-dashed border-blue-200 dark:border-blue-800/80 rounded-xl transition cursor-pointer"
                  >
                    + {t('product.ratesDrawer.addCustomRole', 'Add Custom Labor Role')}
                  </button>
                )}
              </section>
            </div>
          )}

          {/* US-046: Equipment & Machinery Rentals Catalog */}
          {isSectionVisible(activeSection, 'equipment') && (
            <section className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    {t('product.ratesDrawer.equipmentCatalogHeader', 'Equipment & Machinery Rentals')}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-500 mt-0.5">
                    {t('product.ratesDrawer.equipmentCatalogDesc', 'Standard machinery rental rates (day/wk/mo), mobilization fees, and fuel surcharges.')}
                  </p>
                </div>
              </div>

              <div className="mt-3 space-y-2.5">
                {equipmentCatalog.map((eq) => (
                  <div
                    key={eq.id}
                    className="p-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm"><Truck className="w-4 h-4" /></span>
                      <input
                        type="text"
                        value={eq.title}
                        disabled={readOnly}
                        onChange={(e) => handleUpdateEquipmentCatalogItem(eq.id, 'title', e.target.value)}
                        aria-label={t('product.ratesDrawer.equipmentNameLabel', 'Equipment name')}
                        className="flex-1 min-w-0 font-semibold text-xs text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-blue-500 focus:outline-none"
                      />
                      {!readOnly && equipmentCatalog.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveEquipmentCatalogItem(eq.id)}
                          className="text-slate-500 hover:text-red-500 dark:hover:text-red-400 text-xs p-1 cursor-pointer"
                          title={t('product.ratesDrawer.removeEquipment', 'Remove Equipment')}
                          aria-label={fieldLabel(t('product.ratesDrawer.removeEquipment', 'Remove Equipment'), eq.title)}
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-xs">
                      <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1 text-center">
                        <span className="text-[10px] text-slate-500 dark:text-slate-500 block">{t('product.ratesDrawer.daily', 'Day')}</span>
                        <div className="flex items-center justify-center">
                          <span className="text-slate-500 dark:text-slate-500 text-[11px] mr-0.5">$</span>
                          <input
                            type="number"
                            step="any"
                            value={eq.dailyRate}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateEquipmentCatalogItem(eq.id, 'dailyRate', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.equipmentDailyRate', 'Daily rate'), eq.title)}
                            className="w-full bg-transparent text-center outline-none text-slate-900 dark:text-slate-100 text-xs"
                          />
                        </div>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1 text-center">
                        <span className="text-[10px] text-slate-500 dark:text-slate-500 block">{t('product.ratesDrawer.weekly', 'Wk')}</span>
                        <div className="flex items-center justify-center">
                          <span className="text-slate-500 dark:text-slate-500 text-[11px] mr-0.5">$</span>
                          <input
                            type="number"
                            step="any"
                            value={eq.weeklyRate}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateEquipmentCatalogItem(eq.id, 'weeklyRate', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.equipmentWeeklyRate', 'Weekly rate'), eq.title)}
                            className="w-full bg-transparent text-center outline-none text-slate-900 dark:text-slate-100 text-xs"
                          />
                        </div>
                      </div>
                      <div className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg p-1 text-center">
                        <span className="text-[10px] text-slate-500 dark:text-slate-500 block">{t('product.ratesDrawer.monthly', 'Mo')}</span>
                        <div className="flex items-center justify-center">
                          <span className="text-slate-500 dark:text-slate-500 text-[11px] mr-0.5">$</span>
                          <input
                            type="number"
                            step="any"
                            value={eq.monthlyRate}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateEquipmentCatalogItem(eq.id, 'monthlyRate', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.equipmentMonthlyRate', 'Monthly rate'), eq.title)}
                            className="w-full bg-transparent text-center outline-none text-slate-900 dark:text-slate-100 text-xs"
                          />
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100 dark:border-slate-700/60">
                      <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                        <span className="text-[10px] text-slate-500 dark:text-slate-500">{t('product.ratesDrawer.deliveryFee', 'Delivery:')}</span>
                        <div className="flex items-center">
                          <span className="text-slate-500 dark:text-slate-500 text-[11px] mr-0.5">$</span>
                          <input
                            type="number"
                            step="any"
                            value={eq.deliveryFee}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateEquipmentCatalogItem(eq.id, 'deliveryFee', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.equipmentDeliveryFee', 'Delivery fee'), eq.title)}
                            className="w-14 bg-transparent text-right outline-none text-slate-900 dark:text-slate-100 text-xs"
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
                        <span className="text-[10px] text-slate-500 dark:text-slate-500">{t('product.ratesDrawer.fuelSurcharge', 'Fuel %:')}</span>
                        <div className="flex items-center">
                          <input
                            type="number"
                            step="any"
                            value={eq.fuelSurchargePct}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateEquipmentCatalogItem(eq.id, 'fuelSurchargePct', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.equipmentFuelSurcharge', 'Fuel surcharge %'), eq.title)}
                            className="w-10 bg-transparent text-right outline-none text-slate-900 dark:text-slate-100 text-xs"
                          />
                          <span className="text-slate-500 dark:text-slate-500 text-[11px] ml-0.5">%</span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {!readOnly && (
                <button
                  type="button"
                  onClick={handleAddCustomEquipment}
                  className="mt-3 w-full py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-white dark:bg-slate-800 border border-dashed border-blue-200 dark:border-blue-800/80 rounded-xl transition cursor-pointer"
                >
                  + {t('product.ratesDrawer.addCustomEquipment', 'Add Custom Equipment Preset')}
                </button>
              )}
            </section>
          )}

          {/* Trenching & Earthwork */}
          {isSectionVisible(activeSection, 'trenching') && (
            <section className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-3">{t('product.ratesDrawer.trenchingEarthwork')}</h3>
              <Field label={t('product.ratesDrawer.trenchWidth')} value={rates.trenchWidthFt} onChange={update('trenchWidthFt')} disabled={readOnly} />
              <p className="text-xs text-slate-500 dark:text-slate-500 mt-1">
                {t('product.ratesDrawer.trenchVolumeFormula')}
              </p>
            </section>
          )}

          {/* Markups & Business Constants */}
          {isSectionVisible(activeSection, 'markups') && (
            <section className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-3">{t('product.ratesDrawer.markupBusinessConstants')}</h3>
              <DualModeField
                label={t('product.ratesDrawer.overhead')}
                value={rates.overheadPct}
                onChange={update('overheadPct')}
                type={rates.overheadType || 'percent'}
                onTypeChange={(t) => updateType('overheadType', t)}
                disabled={readOnly}
              />
              <DualModeField
                label={t('product.ratesDrawer.contingency')}
                value={rates.contingencyPct}
                onChange={update('contingencyPct')}
                type={rates.contingencyType || 'percent'}
                onTypeChange={(t) => updateType('contingencyType', t)}
                disabled={readOnly}
              />
              <DualModeField
                label={t('product.ratesDrawer.profitMargin')}
                value={rates.profitPct}
                onChange={update('profitPct')}
                type={rates.profitType || 'percent'}
                onTypeChange={(t) => updateType('profitType', t)}
                disabled={readOnly}
              />
              <DualModeField
                label={t('product.ratesDrawer.mobilizationEquipment')}
                value={rates.equipmentLumpSum}
                onChange={update('equipmentLumpSum')}
                type={rates.equipmentType || 'fixed'}
                onTypeChange={(t) => updateType('equipmentType', t)}
                disabled={readOnly}
              />

              {/* Itemized Miscellaneous Costs Section */}
              <div className="mb-2 pt-3 border-t border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                      {t('product.ratesDrawer.miscellaneousCosts')}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-500">
                      {t('product.ratesDrawer.miscTotal')} ${(rates.miscCost ?? 0).toLocaleString()}
                    </span>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={handleAddMiscItem}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 rounded-lg transition-colors border border-blue-100 dark:border-blue-900 cursor-pointer"
                    >
                      {t('product.ratesDrawer.addMiscItem')}
                    </button>
                  )}
                </div>

                {miscItems.length === 0 ? (
                  <div className="p-3 text-center bg-white dark:bg-slate-900 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-500 dark:text-slate-500">
                    {t('product.ratesDrawer.noMiscItems')}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {miscItems.map((item, idx) => (
                      <div
                        key={item.id || idx}
                        className="flex items-center gap-2 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl"
                      >
                        <input
                          type="text"
                          placeholder={t('product.ratesDrawer.miscItemTitlePlaceholder')}
                          value={item.title || ''}
                          disabled={readOnly}
                          onChange={(e) => handleUpdateMiscItem(item.id, 'title', e.target.value)}
                          aria-label={t('product.ratesDrawer.miscItemTitleLabel', 'Misc item title')}
                          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-blue-500 focus:outline-none"
                        />
                        <div className="flex items-center bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden w-28 shrink-0 focus-within:ring-1 focus-within:ring-blue-500">
                          <span className="pl-2 text-xs text-slate-500 dark:text-slate-500">$</span>
                          <input
                            type="number"
                            placeholder={t('product.ratesDrawer.miscItemAmountPlaceholder')}
                            value={item.amount === 0 ? 0 : item.amount || ''}
                            disabled={readOnly}
                            onChange={(e) => handleUpdateMiscItem(item.id, 'amount', e.target.value)}
                            aria-label={fieldLabel(t('product.ratesDrawer.miscItemAmountLabel', 'Misc item amount'), item.title)}
                            className="w-full px-2 py-1.5 text-xs text-right outline-none bg-transparent text-slate-900 dark:text-slate-100"
                            step="any"
                          />
                        </div>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMiscItem(item.id)}
                            aria-label="Remove item"
                            className="p-1 text-slate-500 hover:text-red-500 dark:hover:text-red-400 rounded-md transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Save Template Modal */}
        {showSaveModal && (
          <AccessibleDialog
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
            aria-labelledby="rates-save-template-title"
            onClose={() => setShowSaveModal(false)}
          >
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-sm w-full p-5 text-slate-900 dark:text-slate-100">
              <h3 id="rates-save-template-title" className="text-base font-bold text-slate-900 dark:text-white mb-1">{t('product.ratesDrawer.saveModalTitle')}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                {t('product.ratesDrawer.saveModalSubtitle')}
              </p>

              {errorMsg && (
                <div role="alert" className="mb-3 p-2 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs rounded-lg flex items-center gap-1.5">
                  <X className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {errorMsg}
                </div>
              )}

              <form onSubmit={handleSaveCurrentAsTemplate} className="space-y-3">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    htmlFor="rates-template-name"
                  >
                    {t('product.ratesDrawer.templateName')}
                  </label>
                  <input
                    id="rates-template-name"
                    type="text"
                    required
                    placeholder={t('product.ratesDrawer.templateNamePlaceholder')}
                    value={templateNameInput}
                    onChange={(e) => setTemplateNameInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    htmlFor="rates-template-description"
                  >
                    {t('product.ratesDrawer.templateDescription')}
                  </label>
                  <input
                    id="rates-template-description"
                    type="text"
                    placeholder={t('product.ratesDrawer.templateDescriptionPlaceholder')}
                    value={templateDescInput}
                    onChange={(e) => setTemplateDescInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowSaveModal(false)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                  >
                    {t('core.common.cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={saveLoading}
                    className="px-4 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                  >
                    {saveTemplateLabel(t, saveLoading)}
                  </button>
                </div>
              </form>
            </div>
          </AccessibleDialog>
        )}

        {/* Blended Crew Rate Calculator Modal */}
        {showCrewCalculator && (
          <AccessibleDialog
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
            aria-labelledby="crew-calc-title"
            onClose={() => setShowCrewCalculator(false)}
          >
            <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-5 text-slate-900 dark:text-slate-100 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="text-xl"><Users className="w-5 h-5" aria-hidden="true" /></span>
                  <div>
                    <h3 id="crew-calc-title" className="text-base font-bold text-slate-900 dark:text-white">
                      {t('product.ratesDrawer.crewCalcTitle', 'Blended Crew Rate Calculator')}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('product.ratesDrawer.crewCalcSubtitle', 'Compose your standard jobsite crew to compute an accurate weighted average billing rate.')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCrewCalculator(false)}
                  aria-label={t('core.common.close', 'Close')}
                  className="text-slate-500 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-1"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="py-4 space-y-3 max-h-[60vh] overflow-y-auto">
                <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400 tracking-wide">
                  {t('product.ratesDrawer.crewHeadcount', 'Crew Headcount by Role')}
                </p>
                {laborRoles.map((role) => {
                  const compItem = crewComposition.find((c) => c.roleId === role.id) || { count: 0 };
                  const countVal = Number(compItem.count ?? 0);

                  return (
                    <div
                      key={role.id}
                      className="flex items-center justify-between gap-3 p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">{role.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          ${role.hourlyRate}/hr (${role.dailyRate}/day)
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const newCount = Math.max(0, countVal - 1);
                            setCrewComposition((prev) =>
                              prev.some((c) => c.roleId === role.id)
                                ? prev.map((c) => (c.roleId === role.id ? { ...c, count: newCount } : c))
                                : [...prev, { roleId: role.id, title: role.title, hourlyRate: role.hourlyRate, count: newCount }]
                            );
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 font-bold text-sm flex items-center justify-center transition cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-6 text-center font-bold text-sm text-slate-900 dark:text-white">
                          {countVal}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const newCount = countVal + 1;
                            setCrewComposition((prev) =>
                              prev.some((c) => c.roleId === role.id)
                                ? prev.map((c) => (c.roleId === role.id ? { ...c, count: newCount } : c))
                                : [...prev, { roleId: role.id, title: role.title, hourlyRate: role.hourlyRate, count: newCount }]
                            );
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 font-bold text-sm flex items-center justify-center transition cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}

                {/* Live Composite Calculation Result */}
                <div className="p-3.5 bg-blue-50/80 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-blue-800 dark:text-blue-300 font-medium">{t('product.ratesDrawer.totalCrewHeadcount', 'Total Crew Size:')}</span>
                    <span className="font-bold text-blue-950 dark:text-blue-100">{blendedResult.totalCrewMembers} {t('product.ratesDrawer.workers', 'workers')}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-blue-800 dark:text-blue-300 font-medium">{t('product.ratesDrawer.totalCrewCostHour', 'Total Crew Cost / Hour:')}</span>
                    <span className="font-bold text-blue-950 dark:text-blue-100">${blendedResult.totalCrewCostPerHour.toFixed(2)}/hr</span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-blue-200/60 dark:border-blue-800/60">
                    <span className="text-sm font-bold text-blue-900 dark:text-blue-200">{t('product.ratesDrawer.blendedHourlyRate', 'Blended Hourly Rate:')}</span>
                    <span className="text-base font-extrabold text-blue-600 dark:text-blue-400">${blendedResult.blendedHourlyRate.toFixed(2)}/hr</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCrewCalculator(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  {t('core.common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={handleApplyBlendedRate}
                  disabled={blendedResult.blendedHourlyRate <= 0}
                  className="px-4 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {t('product.ratesDrawer.applyAsBaseRate', 'Apply as Base Labor Rate')}
                </button>
              </div>
            </div>
          </AccessibleDialog>
        )}

        <UpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
        />

        {showScopeModal && (
          <ScopeInclusionsModal
            scopeItems={rates?.scopeItems ?? []}
            readOnly={readOnly}
            onSave={(newScopeItems) => onChange({ ...rates, scopeItems: newScopeItems })}
            onClose={() => setShowScopeModal(false)}
          />
        )}
      </aside>
      </AccessibleDialog>
    </>
  );
}

function Field({
  label,
  value,
  onChange,
  prefix,
  suffix,
  disabled = false,
}: Readonly<{
  label: ReactNode;
  value: string | number | undefined;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  prefix?: ReactNode;
  suffix?: ReactNode;
  disabled?: boolean;
}>) {
  return (
    <label className="block mb-4">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
      <div className={`mt-1 flex items-center rounded-md border border-slate-300 dark:border-slate-700 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 overflow-hidden bg-white dark:bg-slate-800 ${disabled ? 'bg-slate-50 dark:bg-slate-800/50 opacity-80' : ''}`}>
        {prefix && <span className="pl-3 text-slate-500 dark:text-slate-500 text-sm">{prefix}</span>}
        <input
          type="number"
          value={value}
          onChange={onChange}
          disabled={disabled}
          className="w-full px-3 py-2 text-sm outline-none bg-transparent text-slate-900 dark:text-slate-100 disabled:cursor-not-allowed"
          step="any"
        />
        {suffix && <span className="pr-3 text-slate-500 dark:text-slate-500 text-sm">{suffix}</span>}
      </div>
    </label>
  );
}

function DualModeField({
  label,
  value,
  onChange,
  type = 'percent',
  onTypeChange,
  disabled = false,
}: Readonly<{
  label: ReactNode;
  value: string | number | undefined;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  type?: string;
  onTypeChange: (type: string) => void;
  disabled?: boolean;
}>) {
  const isPercent = type === 'percent';
  // The visible field name is rendered in a <span>, so it is wired up as the input's label.
  const labelId = `${useId()}-label`;
  return (
    <div className="mb-4">
      <div className="flex items-center justify-between mb-1">
        <span id={labelId} className="text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onTypeChange('percent')}
            className={`px-2 py-0.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              isPercent
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            } disabled:cursor-not-allowed`}
          >
            %
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onTypeChange('fixed')}
            className={`px-2 py-0.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              !isPercent
                ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
            } disabled:cursor-not-allowed`}
          >
            $
          </button>
        </div>
      </div>
      <div className={`flex items-center rounded-md border border-slate-300 dark:border-slate-700 focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-blue-500 overflow-hidden bg-white dark:bg-slate-800 ${disabled ? 'bg-slate-50 dark:bg-slate-800/50 opacity-80' : ''}`}>
        {!isPercent && <span className="pl-3 text-slate-500 dark:text-slate-500 text-sm">$</span>}
        <input
          type="number"
          value={value}
          onChange={onChange}
          disabled={disabled}
          aria-labelledby={labelId}
          className="w-full px-3 py-2 text-sm outline-none bg-transparent text-slate-900 dark:text-slate-100 disabled:cursor-not-allowed"
          step="any"
        />
        {isPercent && <span className="pr-3 text-slate-500 dark:text-slate-500 text-sm">%</span>}
      </div>
    </div>
  );
}
