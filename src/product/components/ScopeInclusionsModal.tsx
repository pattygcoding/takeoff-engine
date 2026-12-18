import React, { useState, useEffect } from 'react';
import { Check, X, Save, Info, Bath, Truck, ClipboardList, Package, Trash2, Scale, Pencil } from 'lucide-react';
import {
  SCOPE_STATUS,
  getSavedScopePresets,
  saveScopePreset,
  deleteScopePreset,
} from '@/product/lib/scope';
import { newId } from '@/core/lib/shared/ids';
import { useTranslation } from '@/core/components/context/I18nContext';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';
import type { TranslateFunction } from '@/core/components/context/I18nContext';
import type { ScopeItem, ScopePreset } from '@/types/models';

/** Row tint for a scope item, by status. */
/** Identifier of a scope item (optional on imported items). */
type ScopeItemId = string | number | undefined;

function statusRowClass(status: string): string {
  if (status === SCOPE_STATUS.INCLUDED) return 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/80 dark:border-emerald-800/60';
  if (status === SCOPE_STATUS.EXCLUDED) return 'bg-rose-50/40 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-800/60';
  if (status === SCOPE_STATUS.OPTIONAL_ADDON) return 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-200/80 dark:border-blue-800/60';
  return 'bg-slate-100/50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 opacity-80';
}

/** Category chip tint for a scope item. */
function categoryChipClass(category: string): string {
  if (category === 'fixtures') return 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300';
  if (category === 'site') return 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300';
  if (category === 'admin') return 'bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300';
  return 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
}

export default function ScopeInclusionsModal({
  scopeItems = [],
  onSave,
  onClose,
  readOnly = false,
  // 'modal' (default, centered overlay dialog) or 'panel' (inline collapsible strip)
  variant = 'modal',
  expanded = false,
  onToggleExpanded,
}: Readonly<{
  scopeItems?: ScopeItem[];
  onSave?: (items: ScopeItem[]) => void;
  onClose?: () => void;
  readOnly?: boolean;
  variant?: string;
  expanded?: boolean;
  onToggleExpanded?: () => void;
}>) {
  const { t } = useTranslation();
  const isPanel = variant === 'panel';
  const [items, setItems] = useState<ScopeItem[]>(() => structuredClone(scopeItems));

  const [activeCategory, setActiveCategory] = useState('all'); // 'all' | 'fixtures' | 'site' | 'admin'
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState('fixtures');

  // Inline title/description editing of an existing scope item (one row at a time).
  const [editingId, setEditingId] = useState<ScopeItemId>(undefined);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');

  // Preset management state
  const [presets, setPresets] = useState<ScopePreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [showSavePresetInput, setShowSavePresetInput] = useState(false);
  const [presetNameInput, setPresetNameInput] = useState('');
  const [presetFeedback, setPresetFeedback] = useState('');

  useEffect(() => {
    setPresets(getSavedScopePresets());
  }, []);

  // Keep local items in sync if parent-provided scope data changes externally (panel stays mounted)
  useEffect(() => {
    if (isPanel) {
      setItems(Array.isArray(scopeItems) ? structuredClone(scopeItems) : []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeItems]);

  const applyItemChanges = (updater: (currentItems: ScopeItem[]) => ScopeItem[]) => {
    const nextItems = updater(items);
    setItems(nextItems);
    onSave?.(nextItems);
  };

  const handleStatusChange = (id: ScopeItemId, newStatus: string) => {
    if (readOnly) return;
    applyItemChanges((currentItems) =>
      currentItems.map((it) => (it.id === id ? { ...it, status: newStatus } : it))
    );
  };

  const cancelEditingItem = () => {
    setEditingId(undefined);
    setDraftTitle('');
    setDraftDescription('');
  };

  const handleRemoveItem = (id: ScopeItemId) => {
    if (readOnly) return;
    applyItemChanges((currentItems) => currentItems.filter((it) => it.id !== id));
    if (editingId === id) cancelEditingItem();
  };

  const startEditingItem = (item: ScopeItem) => {
    if (readOnly) return;
    setEditingId(item.id);
    setDraftTitle(String(item.title ?? ''));
    setDraftDescription(String(item.description ?? ''));
  };

  const handleSaveItemEdit = (e: React.FormEvent, id: ScopeItemId) => {
    e.preventDefault();
    if (readOnly) return;
    const title = draftTitle.trim();
    if (!title) return;
    applyItemChanges((currentItems) =>
      currentItems.map((it) =>
        it.id === id ? { ...it, title, description: draftDescription.trim() } : it
      )
    );
    cancelEditingItem();
  };

  // Add-on pricing stays negotiable even when the rest of the project is locked/submitted.
  const handleCostImpactChange = (id: string | number | undefined, rawValue: string) => {
    const parsed = rawValue === '' ? 0 : Number(rawValue);
    applyItemChanges((currentItems) =>
      currentItems.map((it) => (it.id === id ? { ...it, costImpact: Number.isFinite(parsed) ? parsed : 0 } : it))
    );
  };

  const handleCostImpactTypeChange = (id: string | number | undefined, costImpactType: string) => {
    applyItemChanges((currentItems) =>
      currentItems.map((it) => (it.id === id ? { ...it, costImpactType } : it))
    );
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly || !newTitle.trim()) return;

    const newItem = {
      id: newId('custom_'),
      category: newCategory,
      title: newTitle.trim(),
      description: newDesc.trim() || 'Custom trade item',
      status: SCOPE_STATUS.INCLUDED,
      costImpact: 0,
      costImpactType: 'flat',
      isStandard: false,
    };

    applyItemChanges((currentItems) => [...currentItems, newItem]);
    setNewTitle('');
    setNewDesc('');
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetNameInput.trim()) return;
    const created = saveScopePreset(presetNameInput.trim(), items);
    if (created) {
      const updatedList = getSavedScopePresets();
      setPresets(updatedList);
      setSelectedPresetId(created.id);
      setShowSavePresetInput(false);
      setPresetNameInput('');
      setPresetFeedback(t('product.scopeModal.presetSaved', 'Preset saved successfully!'));
      setTimeout(() => setPresetFeedback(''), 3000);
    }
  };

  const handleApplyPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    if (!presetId) return;
    const found = presets.find((p) => p.id === presetId);
    if (found && Array.isArray(found.items)) {
      cancelEditingItem();
      applyItemChanges(() => structuredClone(found.items));
      setPresetFeedback(t('product.scopeModal.presetLoaded', 'Preset applied!'));
      setTimeout(() => setPresetFeedback(''), 3000);
    }
  };

  const handleDeletePreset = (presetId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = deleteScopePreset(presetId);
    setPresets(updated);
    if (selectedPresetId === presetId) {
      setSelectedPresetId('');
    }
    setPresetFeedback(t('product.scopeModal.presetDeleted', 'Preset removed.'));
    setTimeout(() => setPresetFeedback(''), 3000);
  };

  const filteredItems = activeCategory === 'all'
    ? items
    : items.filter((it) => it.category === activeCategory);

  const includedCount = items.filter((it) => it.status === SCOPE_STATUS.INCLUDED).length;
  const excludedCount = items.filter((it) => it.status === SCOPE_STATUS.EXCLUDED).length;
  const addonsCount = items.filter((it) => it.status === SCOPE_STATUS.OPTIONAL_ADDON).length;
  const naCount = items.filter((it) => it.status === SCOPE_STATUS.NOT_APPLICABLE).length;

  const metricsBadges = (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1">
        <Check className="w-3 h-3" /> {includedCount} {t('product.scopeModal.included', 'Included')}
      </span>
      <span className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-bold border border-rose-200 dark:border-rose-800 inline-flex items-center gap-1">
        <X className="w-3 h-3" /> {excludedCount} {t('product.scopeModal.excluded', 'Excluded')}
      </span>
      {addonsCount > 0 && (
        <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold border border-blue-200 dark:border-blue-800">
          + {addonsCount} {t('product.scopeModal.alternate', 'Alternates')}
        </span>
      )}
      {naCount > 0 && (
        <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-bold border border-slate-200 dark:border-slate-700">
          — {naCount} {t('product.scopeModal.na', 'N/A')}
        </span>
      )}
    </div>
  );

  const body = (
    <>
      {/* Preset Management Toolbar */}
      {!readOnly && (
          <div className="py-2.5 px-3.5 my-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                <Save className="w-3.5 h-3.5" /> {t('product.scopeModal.presetsLabel', 'Presets')}:
              </span>
              <select
                value={selectedPresetId}
                onChange={(e) => handleApplyPreset(e.target.value)}
                aria-label={t('product.scopeModal.presetsLabel', 'Presets')}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-xl focus:ring-2 focus:ring-amber-500 font-medium cursor-pointer"
              >
                <option value="">{t('product.scopeModal.selectPreset', '-- Select Preset Template --')}</option>
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.items?.length || 0} items)
                  </option>
                ))}
              </select>

              {selectedPresetId && (
                <button
                  type="button"
                  onClick={(e) => handleDeletePreset(selectedPresetId, e)}
                  className="px-2 py-1 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition cursor-pointer font-bold"
                  title={t('product.scopeModal.deletePresetTooltip', 'Delete this preset')}
                >
                  <X className="w-3 h-3 inline mr-1 -mt-0.5" />{t('core.common.delete')}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {!showSavePresetInput ? (
                <button
                  type="button"
                  onClick={() => setShowSavePresetInput(true)}
                  className="px-3 py-1.5 bg-amber-400 dark:bg-amber-500 hover:bg-amber-500 dark:hover:bg-amber-600 text-slate-950 font-bold rounded-xl shadow-xs transition cursor-pointer"
                >
                  + {t('product.scopeModal.btnSaveAsPreset', 'Save as Preset')}
                </button>
              ) : (
                <form onSubmit={handleSavePreset} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder={t('product.scopeModal.presetNamePlaceholder', 'Preset name (e.g. Turnkey Civil Scope)...')}
                    value={presetNameInput}
                    onChange={(e) => setPresetNameInput(e.target.value)}
                    aria-label={t('product.scopeModal.presetNameLabel', 'Preset name')}
                    className="px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-xl text-slate-900 dark:text-slate-100 text-xs focus:ring-2 focus:ring-amber-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!presetNameInput.trim()}
                    className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-xl transition cursor-pointer"
                  >
                    <Check className="w-3 h-3 inline mr-1 -mt-0.5" />{t('core.common.save')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSavePresetInput(false);
                      setPresetNameInput('');
                    }}
                    aria-label={t('core.common.cancel', 'Cancel')}
                    className="px-2 py-1.5 text-slate-500 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {presetFeedback && (
          <div className="px-3 py-1.5 mb-2 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 rounded-xl text-xs font-semibold animate-fade-in flex items-center gap-1.5">
            <span><Info className="w-3.5 h-3.5" /></span>
            <span>{presetFeedback}</span>
          </div>
        )}

        {/* Trade Category Tabs */}
        <div className="pt-1 pb-2 flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
              activeCategory === 'all'
                ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {t('product.scopeModal.catAll', 'All Items')} ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('fixtures')}
            className={`px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
              activeCategory === 'fixtures'
                ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Bath className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.scopeModal.catFixtures', 'Fixtures (Toilets, Sinks, Faucets)')}
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('site')}
            className={`px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
              activeCategory === 'site'
                ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Truck className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.scopeModal.catSite', 'Site & Trench Earthwork')}
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('admin')}
            className={`px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
              activeCategory === 'admin'
                ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.scopeModal.catAdmin', 'Permits & Testing')}
          </button>
          <button
            type="button"
            onClick={() => setActiveCategory('misc')}
            className={`px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 ${
              activeCategory === 'misc'
                ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Package className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />{t('product.scopeModal.catMisc', 'Miscellaneous & Other')}
          </button>
        </div>

        {/* Scrollable Item List */}
        <div className={`space-y-2.5 my-2.5 pr-1 ${isPanel ? 'max-h-[26rem] overflow-y-auto' : 'flex-1 overflow-y-auto'}`}>
          {filteredItems.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-8 text-center dark:border-slate-700 dark:bg-slate-800/40">
              <Scale className="mx-auto h-6 w-6 text-slate-500 dark:text-slate-500" aria-hidden="true" />
              <p className="mt-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                {items.length === 0
                  ? t('product.scopeModal.emptyTitle', 'No inclusions or exclusions yet')
                  : t('product.scopeModal.emptyCategory', 'No items in this category')}
              </p>
              {items.length === 0 && (
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {t(
                    'product.scopeModal.emptyHint',
                    'Add one below, or let an AI import fill the scope boundaries from your sheet.',
                  )}
                </p>
              )}
            </div>
          )}
          {filteredItems.map((item) => {
            const isIncluded = item.status === SCOPE_STATUS.INCLUDED;
            const isExcluded = item.status === SCOPE_STATUS.EXCLUDED;
            const isAddon = item.status === SCOPE_STATUS.OPTIONAL_ADDON;
            const isNA = item.status === SCOPE_STATUS.NOT_APPLICABLE;
            const isEditing = !readOnly && editingId === item.id;

            return (
              <div
                key={item.id}
                className={`p-3 rounded-2xl border transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${statusRowClass(item.status ?? '')}`}
              >
                <div className="space-y-0.5 max-w-lg min-w-0 flex-1">
                  {isEditing ? (
                    <form
                      onSubmit={(e) => handleSaveItemEdit(e, item.id)}
                      className="space-y-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 p-2.5"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') cancelEditingItem();
                          }}
                          autoFocus
                          aria-label={t('product.scopeModal.editTitleLabel', 'Scope item title')}
                          placeholder={t(
                            'product.scopeModal.editTitlePlaceholder',
                            'Scope item title (e.g., ADA Sink Carriers)',
                          )}
                          className="flex-1 min-w-[10rem] text-xs font-bold px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-amber-500 focus:outline-none"
                        />
                        <span className={`text-[10px] uppercase font-bold px-1.5 py-0.2 rounded-md ${categoryChipClass(item.category ?? '')}`}>
                          {item.category}
                        </span>
                      </div>
                      <textarea
                        value={draftDescription}
                        onChange={(e) => setDraftDescription(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') cancelEditingItem();
                        }}
                        rows={2}
                        aria-label={t('product.scopeModal.editDescriptionLabel', 'Scope item description')}
                        placeholder={t(
                          'product.scopeModal.editDescriptionPlaceholder',
                          'Describe what is included, excluded, or provided by others...',
                        )}
                        className="w-full text-xs px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg leading-relaxed resize-y focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="submit"
                          disabled={!draftTitle.trim()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-lg bg-amber-400 dark:bg-amber-500 hover:bg-amber-500 dark:hover:bg-amber-600 text-slate-950 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Check className="w-3 h-3" aria-hidden="true" />
                          {t('core.common.save', 'Save')}
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditingItem}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                        >
                          <X className="w-3 h-3" aria-hidden="true" />
                          {t('core.common.cancel', 'Cancel')}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{item.title}</span>
                        <span className={`text-[10px] uppercase font-bold px-1.5 py-0.2 rounded-md ${categoryChipClass(item.category ?? '')}`}>
                          {item.category}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed break-words">{item.description}</p>
                    </>
                  )}

                  {isAddon && !isEditing && (
                    <div className="pt-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 uppercase tracking-wide">
                          {t('product.scopeModal.addonPriceLabel', 'Add-on price')}
                        </span>
                        <div className="inline-flex rounded-lg border border-blue-200 dark:border-blue-800 overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCostImpactTypeChange(item.id, 'flat')}
                            className={`px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                              item.costImpactType === 'percent'
                                ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300'
                                : 'bg-blue-600 text-white'
                            }`}
                          >
                            $
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCostImpactTypeChange(item.id, 'percent')}
                            className={`px-2 py-1 text-[11px] font-bold transition cursor-pointer ${
                              item.costImpactType === 'percent'
                                ? 'bg-blue-600 text-white'
                                : 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300'
                            }`}
                          >
                            %
                          </button>
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.costImpact ?? 0}
                          onChange={(e) => handleCostImpactChange(item.id, e.target.value)}
                          aria-label={`${t('product.scopeModal.costImpactAmount', 'Cost impact amount')}: ${item.title}`}
                          className="w-24 px-2 py-1 text-xs bg-white dark:bg-slate-800 border border-blue-200 dark:border-blue-800 text-slate-900 dark:text-slate-100 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-none"
                        />
                      </div>
                      {item.costImpactType === 'percent' && (
                        <p className="mt-1 text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {t('product.counterOfferModal.percentAmountBasis', 'Percentage add-ons are calculated from the initial direct cost before contingency and profit are applied.')}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Status Switcher Buttons */}
                <div className="flex flex-wrap items-center gap-1 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => handleStatusChange(item.id, SCOPE_STATUS.INCLUDED)}
                    className={`px-2 py-1 text-[11px] font-bold rounded-xl transition cursor-pointer ${
                      isIncluded
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Check className="w-3 h-3 inline mr-1 -mt-0.5" />{t('product.scopeModal.btnIncluded', 'Include')}
                  </button>

                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => handleStatusChange(item.id, SCOPE_STATUS.EXCLUDED)}
                    className={`px-2 py-1 text-[11px] font-bold rounded-xl transition cursor-pointer ${
                      isExcluded
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    <X className="w-3 h-3 inline mr-1 -mt-0.5" />{t('product.scopeModal.btnExcluded', 'Exclude')}
                  </button>

                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => handleStatusChange(item.id, SCOPE_STATUS.OPTIONAL_ADDON)}
                    className={`px-2 py-1 text-[11px] font-bold rounded-xl transition cursor-pointer ${
                      isAddon
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    + {t('product.scopeModal.btnAddon', 'Add-On')}
                  </button>

                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => handleStatusChange(item.id, SCOPE_STATUS.NOT_APPLICABLE)}
                    className={`px-2 py-1 text-[11px] font-bold rounded-xl transition cursor-pointer ${
                      isNA
                        ? 'bg-slate-600 dark:bg-slate-500 text-white shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    }`}
                  >
                    — {t('product.scopeModal.btnNA', 'N/A')}
                  </button>

                  {!readOnly && !isEditing && (
                    <button
                      type="button"
                      onClick={() => startEditingItem(item)}
                      className="p-1 text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 rounded-lg transition ml-0.5 cursor-pointer"
                      title={t('product.scopeModal.editItemTooltip', 'Edit title and description')}
                      aria-label={t('product.scopeModal.editItemTooltip', 'Edit title and description')}
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}

                  {!item.isStandard && !readOnly && (
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="p-1 text-slate-500 hover:text-red-500 rounded-lg transition ml-0.5 cursor-pointer"
                      title={t('core.common.delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Custom Scope Item Form with Title, Category, and Description */}
        {!readOnly && (
          <form onSubmit={handleAddItem} className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder={t('product.scopeModal.customTitlePlaceholder', 'Item title (e.g., ADA Sink Carriers, Trench Dewatering)')}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                aria-label={t('product.scopeModal.customTitleLabel', 'New scope item title')}
                className="flex-1 text-xs px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                aria-label={t('product.scopeModal.categoryLabel', 'Category')}
                className="text-xs px-2.5 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <option value="fixtures">Fixtures</option>
                <option value="site">Site & Utilities</option>
                <option value="admin">Admin & Permits</option>
                <option value="misc">Misc & Other</option>
              </select>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder={t('product.scopeModal.customDescPlaceholder', 'Item description / spec notes (e.g., Owner furnishes, contractor installs per drawing P-102)...')}
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                aria-label={t('product.scopeModal.customDescLabel', 'New scope item description')}
                className="flex-1 text-xs px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-xl focus:ring-2 focus:ring-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newTitle.trim()}
                className="px-4 py-2 bg-slate-800 dark:bg-slate-700 hover:bg-slate-900 dark:hover:bg-slate-600 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition cursor-pointer shrink-0"
              >
                + {t('product.scopeModal.addCustomBtn', 'Add Item')}
              </button>
            </div>
          </form>
        )}

        {/* Action Buttons */}
        <div className="pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          {isPanel ? (
            <span className="text-[11px] text-slate-500 dark:text-slate-500">
              {t('product.scopeModal.autoAppliedHint', 'Changes apply to this project\u2019s proposal.')}
            </span>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition cursor-pointer"
            >
              {t('core.common.close', 'Close')}
            </button>
          )}
        </div>
    </>
  );

  if (isPanel) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0 border border-amber-300 dark:border-amber-700">
              <Scale className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white leading-snug truncate">
                {t('product.scopeModal.title', 'Scope Inclusions & Exclusions')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate hidden sm:block">
                {t('product.scopeModal.subtitle', 'Configure trade boundaries, fixture provisions, add-ons, and exclusions.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {metricsBadges}
            <span className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center shrink-0">
              <svg aria-hidden="true"
                className={`w-4 h-4 transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </span>
          </div>
        </button>

        <div
          className="grid transition-[grid-template-rows] duration-300 ease-in-out"
          style={{ gridTemplateRows: expanded ? '1fr' : '0fr' }}
        >
          <div className="overflow-hidden">
            <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-0 border-t border-slate-100 dark:border-slate-800">
              {body}
            </div>
          </div>
        </div>

      </div>
    );
  }

  return (
    <AccessibleDialog
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in overflow-y-auto"
      aria-labelledby="scope-inclusions-modal-title"
      onClose={onClose ?? (() => {})}
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-4xl w-full p-5 sm:p-7 border border-slate-200 dark:border-slate-800 max-h-[92vh] flex flex-col my-auto text-slate-900 dark:text-slate-100">
        {/* Modal Header with Yellow/Amber Accent */}
        <div className="pb-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0 border border-amber-300 dark:border-amber-700">
              <Scale className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="scope-inclusions-modal-title" className="text-lg font-bold text-slate-900 dark:text-white leading-snug">
                {t('product.scopeModal.title', 'Scope Inclusions & Exclusions')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('product.scopeModal.subtitle', 'Configure trade boundaries, fixture provisions, add-ons, and exclusions.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {metricsBadges}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={t('core.common.close', 'Close')}
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {body}
      </div>

    </AccessibleDialog>
  );
}

function SavedConfirmModal({ t, onDismiss }: Readonly<{ t: TranslateFunction; onDismiss: () => void }>) {
  return (
    <AccessibleDialog
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs animate-fade-in"
      aria-labelledby="scope-saved-title"
      onClose={onDismiss}
    >
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-slate-200 dark:border-slate-800 text-center">
        <div className="w-14 h-14 mx-auto rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-300 dark:border-emerald-700">
          <Check className="w-6 h-6" aria-hidden="true" />
        </div>
        <h2 id="scope-saved-title" className="text-base font-bold text-slate-900 dark:text-white mt-4">
          {t('product.scopeModal.savedConfirmTitle', 'Saved Successfully')}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
          {t('product.scopeModal.savedConfirmDesc', 'Your scope inclusions and exclusions have been saved and applied to this project.')}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          className="mt-5 w-full px-4 py-2 text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-xs transition cursor-pointer"
        >
          {t('core.common.ok', 'OK')}
        </button>
      </div>
    </AccessibleDialog>
  );
}


