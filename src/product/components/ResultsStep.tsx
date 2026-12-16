import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, CopyPlus, FileDown, Link2, Lock, X, Mail, Sparkles, Truck } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { calculationsApi, formatCurrency, formatNumber } from '@/product/lib/calculations';
import { formatMarkupBasisNote, formatMarkupLine } from '@/product/lib/markupFormatting';
import { triggerDownload } from '@/product/lib/csv';
import { exportNodeToPdf, pdfFileName } from '@/product/lib/pdfExport';
import { CLIENT_VIEW_DOCUMENTS } from '@/product/templates/ClientViewDocuments';
import { projectsApi } from '@/product/lib/projects';
import { proposalsApi } from '@/product/lib/proposals';
import { buildEstimateSummary } from '@/product/lib/estimateSummary';
import { authApi } from '@/core/lib/auth/auth';
import { useAuth } from '@/core/components/context/AuthContext';
import { useModal } from '@/core/components/context/ModalContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import UpgradeModal from '@/core/components/billing/UpgradeModal';
import AccessibleDialog from '@/core/components/shared/AccessibleDialog';
import ScopeSummaryDisplay from './ScopeSummaryDisplay';
import SaveStatusChip from './SaveStatusChip';
import { useSingleFlight } from '@/core/lib/shared/useSingleFlight';
import type { ProjectAutosave } from '@/product/lib/useProjectAutosave';
import {
  CLIENT_VIEWS,
  defaultInvoiceNumber,
  ClientViewTabs,
  InvoiceView,
  GeneralBidView,
  ProposalPackageHeader,
  ProposalPackageFooter,
  ChangeOrdersView,
  WarrantyView,
} from './ClientModeViews';
import Papa from 'papaparse';
import type { ReactNode } from 'react';
import {
  customColumnsOf,
  documentColumns,
  formatColumnValue,
  getCustomFieldValue,
} from '@/product/lib/takeoffColumns';
import type {
  Branding,
  ChangeOrder,
  ColumnDefinition,
  Estimate,
  ImportContext,
  Project,
  QuoteMetadata,
  Rates,
  TakeoffItem,
  WarrantyItem,
} from '@/types/models';
import QuoteContactPanel from './QuoteContactPanel';

/** Payload of a generated public proposal link. */
interface ShareProposalData {
  project_id?: string | number;
  client_status?: string;
  [key: string]: unknown;
}

// Invoice and proposal PDFs are available on every plan; the rest require Pro/Enterprise.
const FREE_PDF_VIEWS = new Set(['invoice', 'proposal']);

// Must match ids in the backend serverTemplateRegistry so record-export can enforce the tier.
const CLIENT_PDF_FORMAT_IDS: Record<string, string> = {
  invoice: 'client_invoice',
  proposal: 'client_proposal_package',
  bid: 'client_general_bid',
  changeOrders: 'client_change_orders',
  warranty: 'client_warranty_log',
};

/** Persists the estimate as a cloud project, preferring an update once the project exists. */
async function persistEstimate(
  currentProject: Project | null,
  fields: { name: string; clientName: string; location: string; quoteMeta?: QuoteMetadata | null },
  summary: Record<string, unknown>,
  items: TakeoffItem[],
  rates: Rates,
  columns: ColumnDefinition[] = [],
  onSaved?: (project: Project) => void,
  refresh?: () => Promise<unknown>,
): Promise<Project | null> {
  const payload = { ...fields, items, rates, summary, columns };

  if (currentProject?.id) {
    const updated = await projectsApi.update(String(currentProject.id), payload);
    if (onSaved) onSaved(updated);
    return updated;
  }

  const created = await projectsApi.create({ ...payload, status: 'draft' });
  if (onSaved) onSaved(created);
  if (refresh) void refresh();
  return created;
}

type AuthUser = ReturnType<typeof useAuth>['user'];
type TranslateFn = ReturnType<typeof useTranslation>['t'];

/** First matching (condition, value) pair, else the fallback. */
function pick<T>(cases: Array<[boolean, T]>, fallback: T): T {
  for (const [condition, value] of cases) {
    if (condition) return value;
  }
  return fallback;
}

/** Whether the account holds one of the given paid tiers (or bypasses billing). */
function hasTierAccess(user: AuthUser, tiers: string[]): boolean {
  if (user?.role === 'admin') return true;
  if (user?.role === 'payment_exempt') return true;
  if (user?.has_unlimited_bypass === true) return true;
  return user?.subscription_status === 'active' && tiers.includes(user?.subscription_tier ?? '');
}

/** Branding block for the estimate, cleared when the plan does not include custom branding. */
function brandingFor(user: AuthUser, enabled: boolean): Branding | null {
  if (!enabled) return null;
  return {
    companyName: user?.company_name || '',
    companyLogoUrl: user?.company_logo_url || '',
    companyAddress: user?.company_address || '',
    companyPhone: user?.phone_number || '',
    licenseNumber: user?.license_number || '',
    brandColor: user?.brand_color || '#0284c7',
  };
}

/** '#0284c7' is the DB column default, so treat it as "no brand color chosen" and let each PDF use its own accent. */
function docBrandingFor(branding: Branding | null): Branding | null {
  if (!branding) return null;
  if (branding.brandColor?.toLowerCase() !== '#0284c7') return branding;
  return { ...branding, brandColor: '' };
}

/** What the estimator chose to do with a quote's contractor contact details. */
export type QuoteContactChoice = 'project' | 'account' | 'saved';

/**
 * Layers a quote's own contractor address/phone over the account branding.
 *
 * The values apply to the project whose documents are being produced; the account settings are only
 * changed when the estimator explicitly chooses to, so importing a sub's quote can never silently
 * rewrite someone else's company address.
 */
export function brandingWithQuoteContact(
  branding: Branding | null,
  quoteMeta?: QuoteMetadata | null,
): Branding | null {
  if (!branding || !quoteMeta) return branding;

  const next: Branding = { ...branding };
  if (quoteMeta.contractorAddress) next.companyAddress = quoteMeta.contractorAddress;
  if (quoteMeta.contactPhone) next.companyPhone = quoteMeta.contactPhone;
  return next;
}

/** True when a quote's contact details differ from the account's saved ones. */
export function quoteContactConflicts(quoteMeta: QuoteMetadata | undefined, user: AuthUser): boolean {
  if (!quoteMeta) return false;
  const savedAddress = (user?.company_address || '').trim().toLowerCase();
  const savedPhone = (user?.phone_number || '').replace(/\D/g, '');
  const sheetAddress = (quoteMeta.contractorAddress || '').trim().toLowerCase();
  const sheetPhone = (quoteMeta.contactPhone || '').replace(/\D/g, '');

  const addressDiffers = Boolean(sheetAddress) && sheetAddress !== savedAddress;
  const phoneDiffers = Boolean(sheetPhone) && sheetPhone !== savedPhone;
  return addressDiffers || phoneDiffers;
}

/**
 * Builds the rows for the takeoff CSV export.
 *
 * The canonical columns always appear. Any passthrough (imported/user) column of the takeoff schema is
 * appended, in schema order, so an export carries the same extra data the grid shows.
 */
export function buildTakeoffExportRows(
  bySystem: Estimate['bySystem'] = [],
  proposalMode: boolean,
  columns: ColumnDefinition[] = [],
): Array<Record<string, unknown>> {
  const customExportColumns = customColumnsOf(columns);

  return bySystem.flatMap((sys) =>
    (sys.items ?? []).map((item) => ({
      System: item.system,
      Description: item.description,
      'Size/Spec': item.sizeSpec,
      Quantity: item.quantity,
      Unit: item.unit,
      ...Object.fromEntries(
        customExportColumns.map((column) => [
          column.label,
          formatColumnValue(column.type, getCustomFieldValue(item as unknown as TakeoffItem, column.key)),
        ]),
      ),
      ...(proposalMode
        ? { 'Line Total': (item.directCost ?? 0).toFixed(2) }
        : {
            'Material Cost': (item.materialCost ?? 0).toFixed(2),
            'Labor Hours': (item.laborHours ?? 0).toFixed(2),
            'Labor Cost': (item.laborCost ?? 0).toFixed(2),
            'Direct Cost': (item.directCost ?? 0).toFixed(2),
          }),
    })),
  );
}

/** Locked client views: everything outside the free formats, for accounts without Pro entitlements. */
function lockedPdfViewsFor(isProOrExempt: boolean): string[] {
  if (isProOrExempt) return [];
  return CLIENT_VIEWS.filter((view) => !FREE_PDF_VIEWS.has(view));
}

/** The off-screen PDF document component for the requested view. */
function pdfDocumentFor(pdfView: string | null) {
  if (!pdfView) return null;
  return CLIENT_VIEW_DOCUMENTS[pdfView];
}

/** Whether the itemised internal breakdown tables should render. */
function showsInternalBreakdown(proposalMode: boolean, clientView: string): boolean {
  return !proposalMode || clientView === 'proposal';
}

/** Headline label for the project status banner. */
function statusLabelFor(status: string, t: TranslateFn): string {
  return pick([
    [status === 'submitted', t('product.resultsStep.statusSubmitted')],
    [status === 'archived', t('product.resultsStep.statusArchived')],
    [status === 'declined', t('product.resultsStep.statusDeclined')],
  ], t('product.resultsStep.statusAwarded'));
}

/** Explanatory line for the project status banner. */
function statusDescriptionFor(status: string, t: TranslateFn): string {
  return pick([
    [status === 'submitted', t('product.resultsStep.statusDescSubmitted')],
    [status === 'archived', t('product.resultsStep.statusDescArchived')],
    [status === 'declined', t('product.resultsStep.statusDescDeclined')],
  ], t('product.resultsStep.statusDescAwarded'));
}

/** Combined equipment line-item cost plus lump sum. */
function equipmentLineTotal(totals: Estimate['totals']): number {
  return (totals.totalEquipmentLineItemCost ?? 0) + (totals.equipmentLumpSum ?? 0);
}

/** Sub-label noting the equipment mobilisation portion, when present. */
function equipmentMobNote(totals: Estimate['totals']): string | undefined {
  if ((totals.equipmentLumpSum ?? 0) <= 0) return undefined;
  return `Incl. ${formatCurrency(totals.equipmentLumpSum)} mob`;
}

/** Label for the save-to-cloud action button. */
function saveButtonLabel(t: TranslateFn, saving: boolean, hasProject: boolean): string {
  if (saving) return t('product.resultsStep.saving');
  if (hasProject) return t('product.resultsStep.updateCloudEstimate');
  return t('product.resultsStep.saveToProjects');
}

/** Label for the share-link action button. */
function shareButtonLabel(t: TranslateFn, generating: boolean): string {
  if (generating) return t('product.resultsStep.generatingLink');
  return t('product.resultsStep.shareClientLink');
}

/** Label for the download-PDF button. */
function pdfButtonLabel(t: TranslateFn, generating: boolean): string {
  if (generating) return t('product.exportHub.generatingPdf');
  return t('product.clientViews.downloadPdf');
}

/** Class for the download-PDF button. */
function pdfButtonClass(isPdfLocked: boolean): string {
  if (isPdfLocked) return 'border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40';
  return 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900';
}

/** Title of the save-project modal. */
function saveModalTitle(t: TranslateFn, hasProject: boolean): string {
  if (hasProject) return t('product.resultsStep.updateProjectDetails');
  return t('product.resultsStep.saveProjectToCloud');
}

/** Label for the modal's save submit button. */
function saveSubmitLabel(t: TranslateFn, saving: boolean): string {
  if (saving) return t('product.resultsStep.saving');
  return t('product.resultsStep.saveEstimate');
}

/** Label for the copy-public-link button. */
function copyLinkLabel(t: TranslateFn, copied: boolean): string {
  if (copied) return t('product.resultsStep.copied');
  return t('product.resultsStep.copyLink');
}

/** Headline for the results page, depending on proposal mode. */
function resultsTitle(t: TranslateFn, proposalMode: boolean): string {
  if (proposalMode) return t('product.resultsStep.clientProposalTitle');
  return t('product.resultsStep.internalCostBreakdownTitle');
}

/** Subtitle for the results page, depending on proposal mode. */
function resultsSubtitle(t: TranslateFn, proposalMode: boolean): string {
  if (proposalMode) return t('product.resultsStep.clientProposalSubtitle');
  return t('product.resultsStep.internalCostBreakdownSubtitle');
}

/** Styling for the Internal vs. Client-Facing segmented mode switcher. */
function modeSegmentClass(active: boolean): string {
  if (active) {
    return 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-xs font-bold';
  }
  return 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 font-semibold';
}

/** Lock / download glyph for the PDF button. */
function PdfButtonIcon({ locked }: Readonly<{ locked: boolean }>) {
  if (locked) return <Lock className="w-4 h-4" aria-hidden="true" />;
  return <FileDown className="w-4 h-4" aria-hidden="true" />;
}

/** Content of the send-proposal submit button. */
function SendProposalButtonContent({ sending, t }: Readonly<{ sending: boolean; t: TranslateFn }>) {
  if (sending) {
    return (
      <>
        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
        <span>{t('product.resultsStep.sendingEmail')}</span>
      </>
    );
  }
  return (
    <>
      <svg aria-hidden="true" className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
      </svg>
      <span>{t('product.resultsStep.sendProposalAndLock')}</span>
    </>
  );
}

export default function ResultsStep({
  items,
  rates,
  currentProject,
  onProjectSaved,
  onBack,
  readOnly = false,
  projectStatus = 'awarded',
  onDuplicate,
  importContext,
  columns = [],
  saveState,
}: Readonly<{
  items: TakeoffItem[];
  rates: Rates;
  currentProject: Project | null;
  onProjectSaved?: (project: Project) => void;
  onBack?: () => void;
  readOnly?: boolean;
  projectStatus?: string;
  onDuplicate?: () => void;
  /** Import context of the current takeoff, carrying a client quote's cover block. */
  importContext?: ImportContext;
  /** Ordered column schema (canonical + passthrough columns) used by the CSV export. */
  columns?: ColumnDefinition[];
  /** Draft autosave owned by the workspace; flushed before the proposal is sent. */
  saveState?: ProjectAutosave;
}>) {
  const { username, projectId } = useParams();
  const navigate = useNavigate();
  const { user, setUser, refreshProfile } = useAuth();
  const { showAlert } = useModal();
  const { t } = useTranslation();
  const [proposalMode, setProposalMode] = useState(false);
  const [clientView, setClientView] = useState('proposal');
  const [changeOrders, setChangeOrders] = useState<ChangeOrder[]>(currentProject?.change_orders_json || []);
  const [warrantyItems, setWarrantyItems] = useState<WarrantyItem[]>(currentProject?.warranty_items_json || []);
  const [isSavingRecords, setIsSavingRecords] = useState(false);
  const [invoiceNumber, setInvoiceNumber] = useState(() => defaultInvoiceNumber(currentProject));
  const [netDays, setNetDays] = useState<number | string>(30);
  const [pdfView, setPdfView] = useState<string | null>(null);
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  // Cover block / AI project metadata: prefills the project details and the documents below.
  const quoteMeta = importContext?.quoteMeta;
  const projectMeta = importContext?.projectMeta;
  const [projectNameInput, setProjectNameInput] = useState(
    currentProject?.name || projectMeta?.projectName || quoteMeta?.projectAddress || quoteMeta?.documentTitle || '',
  );
  const [clientNameInput, setClientNameInput] = useState(
    currentProject?.client_name || projectMeta?.clientName || quoteMeta?.builder || '',
  );
  const [locationInput, setLocationInput] = useState(
    currentProject?.location || projectMeta?.location || quoteMeta?.projectAddress || '',
  );

  // Proposal Portal Sharing States
  const [isGeneratingShareLink, setIsGeneratingShareLink] = useState(false);
  const [shareProposalModalOpen, setShareProposalModalOpen] = useState(false);
  const [publicShareUrl, setPublicShareUrl] = useState('');
  const [shareCopied, setShareCopied] = useState(false);
  const [shareProposalData, setShareProposalData] = useState<ShareProposalData | null>(null);
  const [clientRecipientEmail, setClientRecipientEmail] = useState('');
  const [clientRecipientName, setClientRecipientName] = useState(currentProject?.client_name || '');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const [emailSentSuccess, setEmailSentSuccess] = useState('');

  const guard = useSingleFlight();
  const isProOrExempt = hasTierAccess(user, ['pro', 'enterprise']);

  // A quote's own contractor contact details are used for this project only; account settings are
  // rewritten only when the estimator explicitly opts in from the contact panel.
  const storedQuoteMeta = currentProject?.quote_meta_json;
  const projectQuoteMeta: QuoteMetadata | undefined = storedQuoteMeta || importContext?.quoteMeta;
  const [quoteContactChoice, setQuoteContactChoice] = useState<QuoteContactChoice>('project');
  const [isApplyingContactChoice, setIsApplyingContactChoice] = useState(false);

  const branding = brandingFor(user, isProOrExempt);
  const docBranding = docBrandingFor(
    brandingWithQuoteContact(branding, quoteContactChoice === 'saved' ? undefined : projectQuoteMeta),
  );

  const [quoteContactDismissed, setQuoteContactDismissed] = useState(false);
  const showQuoteContactAsk =
    Boolean(projectQuoteMeta) && !quoteContactDismissed && quoteContactConflicts(projectQuoteMeta, user);

  /** Opt-in path: also write the quote's contact details into the account settings. */
  const handleApplyQuoteContactToAccount = guard<[], void>('apply-quote-contact', async () => {
    setIsApplyingContactChoice(true);
    try {
      await authApi.updateProfile({
        companyAddress: projectQuoteMeta?.contractorAddress,
        phoneNumber: projectQuoteMeta?.contactPhone,
      });
      setQuoteContactChoice('account');
      setQuoteContactDismissed(true);
      if (refreshProfile) void refreshProfile();
    } catch (err) {
      await showAlert({
        title: t('product.quoteContact.title'),
        message: (err as Error).message || t('product.quoteContact.updateFailed'),
      });
    } finally {
      setIsApplyingContactChoice(false);
    }
  });

  const lockedPdfViews = lockedPdfViewsFor(isProOrExempt);
  const isPdfLocked = lockedPdfViews.includes(clientView);

  const [estimate, setEstimate] = useState<Estimate>({ totals: {}, bySystem: [], items: [] });
  const [isCalculating, setIsCalculating] = useState(false);

  useEffect(() => {
    let active = true;
    const fetchEstimate = async () => {
      try {
        setIsCalculating(true);
        const res = await calculationsApi.computeEstimate(items, rates);
        if (active && res) {
          setEstimate(res);
        }
      } catch (err) {
        console.error('Failed to compute estimate on backend:', err);
      } finally {
        if (active) setIsCalculating(false);
      }
    };
    void fetchEstimate();
    return () => {
      active = false;
    };
  }, [items, rates]);

  const { totals = {}, bySystem = [] } = estimate;

  useEffect(() => {
    setChangeOrders(currentProject?.change_orders_json || []);
    setWarrantyItems(currentProject?.warranty_items_json || []);
  }, [currentProject?.change_orders_json, currentProject?.warranty_items_json]);

  const saveClientRecords = async (patch: Record<string, unknown>) => {
    if (!currentProject?.id) return false;
    try {
      setIsSavingRecords(true);
      const saved = await projectsApi.update(String(currentProject.id), patch);
      if (onProjectSaved) {
        onProjectSaved({ ...currentProject, ...saved, latestEstimate: saved?.latestEstimate || currentProject.latestEstimate });
      }
      return true;
    } catch (err) {
      await showAlert({
        title: t('product.resultsStep.saveFailed'),
        message: (err as Error).message || t('product.clientViews.saveRecordsFailed'),
        variant: 'error',
      });
      return false;
    } finally {
      setIsSavingRecords(false);
    }
  };

  const saveChangeOrders = guard<[ChangeOrder[]], boolean>('save-change-orders', async (next) => {
    const ok = await saveClientRecords({ changeOrders: next });
    if (ok) setChangeOrders(next);
    return ok;
  });

  const saveWarrantyItems = guard<[WarrantyItem[]], boolean>('save-warranty-items', async (next) => {
    const ok = await saveClientRecords({ warrantyItems: next });
    if (ok) setWarrantyItems(next);
    return ok;
  });

  const handleSaveToCloud = guard<[React.FormEvent | undefined], void>('save-project', async (e) => {
    e?.preventDefault();
    if (!projectNameInput.trim()) {
      setShowSaveModal(true);
      return;
    }

    try {
      setIsSavingProject(true);
      setSaveSuccessMsg('');

      const summaryPayload = buildEstimateSummary(totals, items.length);

      await persistEstimate(
        currentProject,
        {
          name: projectNameInput.trim(),
          clientName: clientNameInput.trim(),
          location: locationInput.trim(),
          // Kept with the project so its documents keep the quote's own contact details.
          quoteMeta: projectQuoteMeta ?? null,
        },
        summaryPayload,
        items,
        rates,
        columns,
        onProjectSaved,
        refreshProfile,
      );

      // The estimate is already in the cloud, so the autosave must not repeat it.
      saveState?.markSaved();
      setShowSaveModal(false);
      setSaveSuccessMsg(t('product.resultsStep.estimateSavedSuccess'));
      setTimeout(() => setSaveSuccessMsg(''), 4000);
      return;
    } catch (err) {
      if ((err as { code?: string }).code === 'TRIAL_EXHAUSTED') {
        setShowSaveModal(false);
        if (refreshProfile) void refreshProfile();
        setShowUpgradeModal(true);
        return;
      }
      await showAlert({
        title: t('product.resultsStep.saveFailed'),
        message: (err as Error).message || t('product.resultsStep.savingProject'),
        variant: 'error',
      });
      return;
    } finally {
      setIsSavingProject(false);
    }
  });

  const handleGenerateShareableProposal = guard('share-proposal', async () => {
    if (!user) {
      await showAlert({
        title: t('product.resultsStep.authRequired'),
        message: t('product.resultsStep.authRequiredMessage'),
        variant: 'warning',
      });
      return;
    }

    try {
      setIsGeneratingShareLink(true);

      const summaryPayload = buildEstimateSummary(totals, items.length);

      const res = await proposalsApi.generateProposal({
        projectId: currentProject?.id ? String(currentProject.id) : undefined,
        projectName: currentProject?.name || projectNameInput.trim() || 'Utility Takeoff Proposal',
        clientName: currentProject?.client_name || clientNameInput.trim() || '',
        location: currentProject?.location || locationInput.trim() || '',
        items,
        rates,
        summary: summaryPayload,
      });

      // The backend creates the parent project when there wasn't one yet; adopt it so a later
      // save updates that project instead of creating a duplicate draft.
      if (res.project && onProjectSaved) onProjectSaved(res.project);

      const shareBase = (import.meta.env.VITE_PUBLIC_PROPOSAL_BASE_URL || window.location.origin).replace(/(?<!\/)\/+$/, '');
      const url = `${shareBase}/p/${res.proposal.public_token}`;
      setPublicShareUrl(url);
      setShareProposalData(res.proposal);
      setClientRecipientName(currentProject?.client_name || clientNameInput || '');
      setEmailSentSuccess('');
      setShareProposalModalOpen(true);
    } catch (err) {
      await showAlert({
        title: t('product.resultsStep.proposalLinkError'),
        message: (err as Error).message || t('product.resultsStep.proposalLinkErrorMessage'),
        variant: 'error',
      });
    } finally {
      setIsGeneratingShareLink(false);
    }
  });

  const handleSendProposalEmail = guard('send-proposal-email', async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientRecipientEmail?.trim()) {
      await showAlert({
        title: t('product.resultsStep.missingRecipientEmail'),
        message: t('product.resultsStep.missingRecipientEmailMessage'),
        variant: 'warning',
      });
      return;
    }

    try {
      setIsSendingEmail(true);
      setEmailSentSuccess('');
      // Submitting snapshots the SAVED estimate and locks the project, so push the draft first.
      await saveState?.flush();
      const res = await proposalsApi.sendProposalEmail({
        projectId: String(currentProject?.id ?? shareProposalData?.project_id ?? ''),
        recipientEmail: clientRecipientEmail.trim(),
        recipientName: clientRecipientName.trim(),
      });

      setEmailSentSuccess(t('product.resultsStep.proposalSentSuccess', { email: clientRecipientEmail.trim() }));
      if (res.trial_uses_remaining !== undefined) {
        if (setUser) {
          setUser((prev) => (prev ? { ...prev, trial_uses_remaining: res.trial_uses_remaining } : prev));
        }
      }
      if (refreshProfile) await refreshProfile();
      if (res.project && onProjectSaved) {
        onProjectSaved(res.project);
      }
    } catch (err) {
      await showAlert({
        title: t('product.resultsStep.emailDeliveryError'),
        message: (err as Error).message || t('product.resultsStep.emailDeliveryErrorMessage'),
        variant: 'error',
      });
    } finally {
      setIsSendingEmail(false);
    }
  });

  /**
   * Records export and decrements credit count before completing file download
   */
  const processExportWithCreditCheck = async (exportFn: () => unknown) => {
    try {
      const recordResult = await authApi.recordExport();
      if (recordResult?.trial_uses_remaining !== undefined) {
        if (setUser) {
          setUser((prev) => (prev ? { ...prev, trial_uses_remaining: recordResult.trial_uses_remaining } : prev));
        }
      }
      if (refreshProfile) await refreshProfile();
      await exportFn();
    } catch (err) {
      if ((err as { code?: string; status?: number }).code === 'TRIAL_EXHAUSTED' || (err as { status?: number }).status === 403) {
        setShowUpgradeModal(true);
      } else {
        console.error('[Export Metering Error]', err);
        await exportFn();
      }
    }
  };

  const handleDownloadClientPdf = guard('record-export', async () => {
    if (isPdfLocked) {
      setShowUpgradeModal(true);
      return;
    }
    const view = clientView;
    try {
      const recordResult = await authApi.recordExport(CLIENT_PDF_FORMAT_IDS[view]);
      if (recordResult?.trial_uses_remaining !== undefined && setUser) {
        setUser((prev) => (prev ? { ...prev, trial_uses_remaining: recordResult.trial_uses_remaining } : prev));
      }
      if (refreshProfile) await refreshProfile();
    } catch (err) {
      const apiErr = err as { code?: string; status?: number };
      if (apiErr.code === 'TRIAL_EXHAUSTED' || apiErr.code === 'FORBIDDEN_TIER_FEATURE' || apiErr.status === 403) {
        setShowUpgradeModal(true);
        return;
      }
      console.error('[Export Metering Error]', err);
    }
    setPdfView(view);
  });

  // Runs once the off-screen PDF document for pdfView has mounted.
  useEffect(() => {
    if (!pdfView) return;
    const generate = async () => {
      const node = document.getElementById('client-pdf-canvas');
      try {
        await Promise.all(
          Array.from(node?.querySelectorAll('img') || [])
            .filter((img) => !img.complete)
            .map((img) => new Promise((resolve) => {
              img.addEventListener('load', resolve);
              img.addEventListener('error', resolve);
            }))
        );
        await exportNodeToPdf(node!, pdfFileName(currentProject?.name, CLIENT_PDF_FORMAT_IDS[pdfView]), {
          pageLabel: (page, total) => t('product.clientViews.pdf.pageLabel', { page, total }),
        });
      } catch (err) {
        console.error('PDF export failed:', err);
        await showAlert({
          title: t('product.exportHub.exportFailedTitle'),
          message: t('product.exportHub.pdfExportFailedMsg'),
          variant: 'error',
        });
      } finally {
        setPdfView(null);
      }
    };
    void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfView]);

  const PdfDocument = pdfDocumentFor(pdfView);

  const exportCsv = guard('record-export', async () => {
    await processExportWithCreditCheck(() => {
      const rows = buildTakeoffExportRows(bySystem, proposalMode, columns);
      const csv = Papa.unparse(rows);
      triggerDownload(csv, proposalMode ? 'proposal_summary.csv' : 'internal_cost_breakdown.csv', 'text/csv');
    });
  });

  const navigateToExportHub = () => {
    if (projectId || currentProject?.id) {
      const activeId = projectId || currentProject?.id;
      navigate(`/${username}/takeoff/${activeId}/export`);
    } else {
      navigate(`/${username}/export`);
    }
  };

  const activeStatus = currentProject?.status || projectStatus;
  const statusLabel = statusLabelFor(activeStatus, t);
  const statusDescription = statusDescriptionFor(activeStatus, t);

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 text-slate-900 dark:text-slate-100">
      {readOnly && (
        <div className="no-print mb-6 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <svg aria-hidden="true" className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <div>
              <h2 className="text-sm font-bold text-amber-900 dark:text-amber-200">{statusLabel} Project ({t('product.resultsStep.lockedReadOnly')})</h2>
              <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                {statusDescription}
              </p>
            </div>
          </div>
          {onDuplicate && (
            <button
              type="button"
              onClick={onDuplicate}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-600 text-white text-xs font-semibold rounded-lg shadow-xs transition shrink-0 cursor-pointer"
            >
              <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
              {t('product.resultsStep.duplicateAsNewRevision')}
            </button>
          )}
        </div>
      )}

      <div className="no-print flex flex-wrap items-start justify-between gap-4 mb-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            {resultsTitle(t, proposalMode)}
          </h1>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-0.5">
            {resultsSubtitle(t, proposalMode)}
          </p>
        </div>

        <div
          role="group"
          aria-label={t('product.resultsStep.clientFacingProposalMode')}
          className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-1 text-xs sm:text-sm"
        >
          <button
            type="button"
            aria-pressed={!proposalMode}
            onClick={() => setProposalMode(false)}
            className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${modeSegmentClass(!proposalMode)}`}
          >
            {t('product.resultsStep.internalCostBreakdownTitle')}
          </button>
          <button
            type="button"
            aria-pressed={proposalMode}
            onClick={() => setProposalMode(true)}
            className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${modeSegmentClass(proposalMode)}`}
          >
            {t('product.resultsStep.clientProposalTitle')}
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3 mb-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs transition-colors">
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              {t('product.resultsStep.backToEdit')}
            </button>
          )}

          {saveState && <SaveStatusChip state={saveState} />}

          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setProjectNameInput(currentProject?.name || '');
                setClientNameInput(currentProject?.client_name || '');
                setLocationInput(currentProject?.location || '');
                setShowSaveModal(true);
              }}
              disabled={isSavingProject}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                currentProject?.id
                  ? 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
              }`}
            >
              <svg aria-hidden="true" className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
              </svg>
              {currentProject?.id && !isSavingProject
                ? t('product.resultsStep.editProjectDetailsBtn')
                : saveButtonLabel(t, isSavingProject, Boolean(currentProject?.id))}
            </button>
          )}

          {!readOnly && onDuplicate && (
            <button
              type="button"
              onClick={onDuplicate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
            >
              <CopyPlus className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              {t('product.resultsStep.duplicateDraftBtn')}
            </button>
          )}

          {saveSuccessMsg && (
            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" aria-hidden="true" /> {saveSuccessMsg}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
          >
            {t('product.resultsStep.exportCsvExcel')}
          </button>

          <button
            type="button"
            onClick={navigateToExportHub}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
            <span>{t('product.resultsStep.printExportFormats')}</span>
          </button>

          <button
            type="button"
            onClick={handleGenerateShareableProposal}
            disabled={isGeneratingShareLink}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            <Link2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {shareButtonLabel(t, isGeneratingShareLink)}
          </button>
        </div>
      </div>

      {showQuoteContactAsk && projectQuoteMeta && (
        <QuoteContactPanel
          quoteMeta={projectQuoteMeta}
          savedAddress={user?.company_address || ''}
          savedPhone={user?.phone_number || ''}
          choice={quoteContactChoice}
          busy={isApplyingContactChoice}
          onSelect={setQuoteContactChoice}
          onApplyToAccount={handleApplyQuoteContactToAccount}
          onDismiss={() => {
            setQuoteContactChoice('saved');
            setQuoteContactDismissed(true);
          }}
        />
      )}

      {proposalMode && (
        <div className="no-print flex flex-wrap items-start justify-between gap-x-3">
          <ClientViewTabs value={clientView} onChange={setClientView} lockedViews={lockedPdfViews} />
          <button
            type="button"
            onClick={handleDownloadClientPdf}
            disabled={Boolean(pdfView) || isCalculating}
            className={`mb-6 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold shadow-xs transition disabled:opacity-60 cursor-pointer ${pdfButtonClass(isPdfLocked)}`}
          >
            <PdfButtonIcon locked={isPdfLocked} />
            {pdfButtonLabel(t, Boolean(pdfView))}
            {isPdfLocked && (
              <span className="ml-1 px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold uppercase tracking-wide">
                {t('product.clientViews.proBadge')}
              </span>
            )}
          </button>
        </div>
      )}

      {proposalMode && isPdfLocked && (
        <div className="no-print -mt-3 mb-6 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" aria-hidden="true" />
            </div>
            <p className="text-xs text-amber-900 dark:text-amber-200">
              {t('product.clientViews.pdfLockedNotice', { name: t(`product.clientViews.tab_${clientView}`) })}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowUpgradeModal(true)}
            className="shrink-0 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg shadow-xs transition cursor-pointer"
          >
            {t('product.exportHub.upgradeToUnlockBtn')}
          </button>
        </div>
      )}

      {PdfDocument &&
        createPortal(
          <div aria-hidden="true" className="no-print" style={{ position: 'fixed', top: 0, left: '-10000px', width: '720px', pointerEvents: 'none' }}>
            <div id="client-pdf-canvas" style={{ width: '720px', background: '#ffffff', colorScheme: 'light' }}>
              <PdfDocument
                estimate={{
        totals,
        bySystem,
        // Columns the estimator flagged for client documents ride along into PDF/Word exports.
        documentColumns: documentColumns(columns),
      }}
                branding={docBranding}
                currentProject={currentProject}
                rates={rates}
                changeOrders={changeOrders}
                warrantyItems={warrantyItems}
                invoiceNumber={invoiceNumber}
                netDays={netDays}
              />
            </div>
          </div>,
          document.body
        )}

      {showSaveModal && (
        <AccessibleDialog
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          aria-labelledby="results-save-modal-title"
          onClose={() => setShowSaveModal(false)}
        >
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-xl max-w-md w-full p-6 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <h2 id="results-save-modal-title" className="text-lg font-bold text-slate-900 dark:text-white mb-1">
              {saveModalTitle(t, Boolean(currentProject?.id))}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {t('product.resultsStep.modalSaveDescription')}
            </p>
            <form onSubmit={handleSaveToCloud}>
              <div className="space-y-3 mb-5">
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    htmlFor="results-project-name"
                  >
                    {t('product.resultsStep.projectNameLabel')}
                  </label>
                  <input
                    id="results-project-name"
                    type="text"
                    required
                    value={projectNameInput}
                    onChange={(e) => setProjectNameInput(e.target.value)}
                    placeholder={t('product.resultsStep.projectNamePlaceholder')}
                    className="w-full px-3.5 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    htmlFor="results-client-name"
                  >
                    {t('product.resultsStep.clientNameLabel')}
                  </label>
                  <input
                    id="results-client-name"
                    type="text"
                    value={clientNameInput}
                    onChange={(e) => setClientNameInput(e.target.value)}
                    placeholder={t('product.resultsStep.clientNamePlaceholder')}
                    className="w-full px-3.5 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    htmlFor="results-location"
                  >
                    {t('product.resultsStep.locationLabel')}
                  </label>
                  <input
                    id="results-location"
                    type="text"
                    value={locationInput}
                    onChange={(e) => setLocationInput(e.target.value)}
                    placeholder={t('product.resultsStep.locationPlaceholder')}
                    className="w-full px-3.5 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSaveModal(false)}
                  className="px-4 py-2 text-sm font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
                >
                  {t('product.resultsStep.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSavingProject}
                  className="px-5 py-2 text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {saveSubmitLabel(t, isSavingProject)}
                </button>
              </div>
            </form>
          </div>
        </AccessibleDialog>
      )}

      {/* Share Proposal & E-Sign Modal */}
      {shareProposalModalOpen && (
        <AccessibleDialog
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fade-in"
          aria-labelledby="share-proposal-modal-title"
          onClose={() => setShareProposalModalOpen(false)}
        >
          <div className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl max-w-lg w-full p-6 sm:p-8 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                  <Link2 className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 id="share-proposal-modal-title" className="text-lg font-bold text-slate-900 dark:text-white">{t('product.resultsStep.portalLinkModalTitle')}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t('product.resultsStep.portalLinkModalSubtitle')}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShareProposalModalOpen(false)}
                aria-label={t('core.common.close', 'Close')}
                className="text-slate-500 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 my-6">
              {/* Direct Email Submission Section */}
              <form onSubmit={handleSendProposalEmail} className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-sm font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5"><Mail className="w-4 h-4" /> {t('product.resultsStep.emailDirectlyToClient')}</span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                  {t('product.resultsStep.emailDirectlyDescription')}
                </p>

                {emailSentSuccess && (
                  <div role="status" className="mb-3 p-2.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {emailSentSuccess}
                  </div>
                )}

                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                        htmlFor="results-client-attention"
                      >
                        {t('product.resultsStep.clientAttentionLabel')}
                      </label>
                      <input
                        id="results-client-attention"
                        type="text"
                        value={clientRecipientName}
                        onChange={(e) => setClientRecipientName(e.target.value)}
                        placeholder={t('product.resultsStep.clientAttentionPlaceholder')}
                        className="w-full bg-white dark:bg-slate-800 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                        htmlFor="results-client-email"
                      >
                        {t('product.resultsStep.clientEmailLabel')}
                      </label>
                      <input
                        id="results-client-email"
                        type="email"
                        required
                        value={clientRecipientEmail}
                        onChange={(e) => setClientRecipientEmail(e.target.value)}
                        placeholder={t('product.resultsStep.clientEmailPlaceholder')}
                        className="w-full bg-white dark:bg-slate-800 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-xl text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSendingEmail}
                    aria-label={t('product.resultsStep.sendProposalAndLock')}
                    className="w-full mt-2 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition shadow-xs flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <SendProposalButtonContent sending={isSendingEmail} t={t} />
                  </button>
                </div>
              </form>

              <div className="bg-slate-50 dark:bg-slate-800/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{t('product.resultsStep.orCopyPublicLink')}</span>
                  <span className="text-[10px] bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold px-2 py-0.5 rounded-full">
                    {t('product.resultsStep.statusTag', { status: shareProposalData?.client_status || 'sent' })}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={publicShareUrl}
                    aria-label={t('product.resultsStep.publicShareLinkLabel', 'Public proposal link')}
                    className="w-full bg-white dark:bg-slate-800 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none"
                    onClick={(e) => (e.target as HTMLInputElement).select()}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(publicShareUrl);
                      setShareCopied(true);
                      setTimeout(() => setShareCopied(false), 3000);
                    }}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-xl text-xs font-bold whitespace-nowrap shadow-xs transition cursor-pointer"
                  >
                    {copyLinkLabel(t, shareCopied)}
                  </button>
                </div>
              </div>

              <div className="bg-blue-50/60 dark:bg-blue-950/40 p-4 rounded-2xl text-xs text-blue-900 dark:text-blue-300 space-y-1.5 border border-blue-100 dark:border-blue-900">
                <p className="font-bold flex items-center gap-1.5">
                  <span><Sparkles className="w-3.5 h-3.5" /></span> {t('product.resultsStep.whatClientSees')}
                </p>
                <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                  <li>{t('product.resultsStep.benefitBranding')}</li>
                  <li>{t('product.resultsStep.benefitScope')}</li>
                  <li>{t('product.resultsStep.benefitSignature')}</li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <a
                href={publicShareUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 underline"
              >
                {t('product.resultsStep.previewClientPortal')}
              </a>

              <button
                type="button"
                onClick={() => setShareProposalModalOpen(false)}
                className="px-5 py-2 text-sm font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-xl shadow-xs transition cursor-pointer"
              >
                {t('product.resultsStep.done')}
              </button>
            </div>
          </div>
        </AccessibleDialog>
      )}

      <div id="print-area" className="print-area bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 relative overflow-hidden shadow-sm transition-colors text-slate-900 dark:text-slate-100">
        {/* Custom Company Header for Pro / Paid Users */}
        {branding && (branding.companyName || branding.companyLogoUrl) ? (
          <div className="flex flex-wrap items-center justify-between border-b-2 pb-4 mb-6" style={{ borderColor: branding.brandColor || '#0284c7' }}>
            <div className="flex items-center gap-4">
              {branding.companyLogoUrl && (
                <img
                  src={branding.companyLogoUrl}
                  alt={branding.companyName || 'Company Logo'}
                  decoding="async"
                  className="h-16 max-w-[180px] object-contain rounded"
                  crossOrigin="anonymous"
                />
              )}
              <div>
                {branding.companyName && (
                  <h2 className="text-xl font-bold tracking-tight" style={{ color: branding.brandColor || '#0284c7' }}>
                    {branding.companyName}
                  </h2>
                )}
                {branding.companyAddress && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{branding.companyAddress}</p>
                )}
                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {branding.companyPhone && <span>{t('product.resultsStep.phoneLabel', { phone: branding.companyPhone })}</span>}
                  {branding.licenseNumber && <span>{t('product.resultsStep.licLabel', { license: branding.licenseNumber })}</span>}
                </div>
              </div>
            </div>

            <div className="text-right text-xs text-slate-500 dark:text-slate-400 mt-2 sm:mt-0">
              <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">
                {currentProject?.name || t('product.resultsStep.defaultProposalTitle')}
              </p>
              {currentProject?.client_name && (
                <p>{t('product.resultsStep.preparedFor', { client: currentProject.client_name })}</p>
              )}
              <p>{t('product.resultsStep.dateLabel', { date: new Date().toLocaleDateString() })}</p>
            </div>
          </div>
        ) : (
          /* Default Watermark/Header for Free Users */
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 mb-6">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
                T
              </div>
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('product.resultsStep.appWatermark')}</span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-500">{t('product.resultsStep.appWatermarkGenerated')}</span>
          </div>
        )}

        {proposalMode && clientView === 'invoice' && (
          <InvoiceView
            project={currentProject}
            bySystem={bySystem}
            totals={totals}
            changeOrders={changeOrders}
            warrantyItems={warrantyItems}
            invoiceNumber={invoiceNumber}
            setInvoiceNumber={setInvoiceNumber}
            netDays={netDays}
            setNetDays={setNetDays}
          />
        )}

        {proposalMode && clientView === 'bid' && (
          <GeneralBidView project={currentProject} bySystem={bySystem} totals={totals}>
            <ScopeSummaryDisplay scopeItems={rates?.scopeItems} baseAmount={totals.totalDirectCost} className="mt-8" />
          </GeneralBidView>
        )}

        {proposalMode && clientView === 'changeOrders' && (
          <ChangeOrdersView
            project={currentProject}
            totals={totals}
            changeOrders={changeOrders}
            onSave={saveChangeOrders}
            canEdit={Boolean(currentProject?.id)}
            saving={isSavingRecords}
          />
        )}

        {proposalMode && clientView === 'warranty' && (
          <WarrantyView
            project={currentProject}
            warrantyItems={warrantyItems}
            onSave={saveWarrantyItems}
            canEdit={Boolean(currentProject?.id)}
            saving={isSavingRecords}
          />
        )}

        {showsInternalBreakdown(proposalMode, clientView) && (
        <>
        {proposalMode && <ProposalPackageHeader project={currentProject} />}

        {!proposalMode && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 mb-8">
            <SummaryCard label={t('product.resultsStep.totalMaterialCost')} value={formatCurrency(totals.totalMaterialCost)} />
            <SummaryCard
              label={t('product.resultsStep.totalLabor')}
              value={formatCurrency(totals.totalLaborCost)}
              sub={t('product.resultsStep.laborHrs', { count: formatNumber(totals.totalLaborHours) })}
            />
            {(totals.totalEquipmentLineItemCost ?? 0) > 0 ? (
              <SummaryCard
                label={t('product.resultsStep.equipmentLineItems', 'Equipment & Machinery')}
                value={formatCurrency(equipmentLineTotal(totals))}
                sub={equipmentMobNote(totals)}
              />
            ) : (
              <SummaryCard label={t('product.resultsStep.equipmentMobilization')} value={formatCurrency(totals.equipmentLumpSum)} />
            )}
            {(totals.miscCost ?? 0) > 0 && (
              <SummaryCard label={t('product.resultsStep.miscellaneousCosts')} value={formatCurrency(totals.miscCost)} />
            )}
            {(totals.scopeAddonsCost ?? 0) > 0 && (
              <SummaryCard
                label={t('product.resultsStep.scopeAddonsCost', 'Scope Add-Ons')}
                value={formatCurrency(totals.scopeAddonsCost)}
                sub={t('product.resultsStep.scopeAddonsExcludedSub', 'Not included in total')}
              />
            )}
            <SummaryCard label={t('product.resultsStep.totalDirectCost')} value={formatCurrency(totals.totalDirectCost)} />
            <SummaryCard
              label={t('product.resultsStep.overheadFixed')}
              value={formatCurrency(totals.overheadAmount)}
              sub={formatMarkupLine(t('product.resultsStep.overheadFixed'), totals.overheadAmount, totals.overheadPct, t)}
            />
            <SummaryCard
              label={t('product.resultsStep.contingencyFixed')}
              value={formatCurrency(totals.contingencyAmount)}
              sub={formatMarkupLine(t('product.resultsStep.contingencyFixed'), totals.contingencyAmount, totals.contingencyPct, t)}
            />
            <SummaryCard
              label={t('product.resultsStep.profitFixed')}
              value={formatCurrency(totals.profitAmount)}
              sub={formatMarkupLine(t('product.resultsStep.profitFixed'), totals.profitAmount, totals.profitPct, t)}
            />
            <SummaryCard label={t('product.resultsStep.finalBidAmount')} value={formatCurrency(totals.finalBidAmount)} highlight />
          </div>
        )}

        {proposalMode && (
          <div className="mb-8 text-center">
            <p className="text-sm uppercase tracking-wide text-slate-500 dark:text-slate-500 font-medium">{t('product.resultsStep.totalProjectInvestment')}</p>
            <p className="text-4xl font-bold text-slate-900 dark:text-white mt-1">{formatCurrency(totals.finalBidAmount)}</p>
          </div>
        )}

        <div className="space-y-8">
          {bySystem.map((sys) => (
            <div key={sys.system}>
              <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-2 mb-3">
                {sys.system}
              </h2>
              <table aria-label={sys.system} className="min-w-full text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wide text-slate-500 dark:text-slate-500">
                    <th scope="col" className="py-1 pr-3">{t('product.resultsStep.colDescription')}</th>
                    <th scope="col" className="py-1 pr-3">{t('product.resultsStep.colSizeSpec')}</th>
                    <th scope="col" className="py-1 pr-3 text-right">{t('product.resultsStep.colQty')}</th>
                    <th scope="col" className="py-1 pr-3">{t('product.resultsStep.colUnit')}</th>
                    {!proposalMode && <th scope="col" className="py-1 pr-3 text-right">{t('product.resultsStep.colMaterial')}</th>}
                    {!proposalMode && <th scope="col" className="py-1 pr-3 text-right">{t('product.resultsStep.colLaborHrs')}</th>}
                    {!proposalMode && <th scope="col" className="py-1 pr-3 text-right">{t('product.resultsStep.colLaborCost')}</th>}
                    <th scope="col" className="py-1 pr-3 text-right">{proposalMode ? t('product.resultsStep.colLineTotal') : t('product.resultsStep.colDirectCost')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sys.items.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition">
                      <td className="py-1.5 pr-3 text-slate-800 dark:text-slate-200">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {item.isEquipment && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                              <Truck className="w-2.5 h-2.5" /> {t('product.takeoffGrid.equipmentBadge', 'Equipment Rental')}
                            </span>
                          )}
                          <span>{item.description}</span>
                        </div>
                      </td>
                      <td className="py-1.5 pr-3 text-slate-500 dark:text-slate-400">{item.sizeSpec}</td>
                      <td className="py-1.5 pr-3 text-right text-slate-800 dark:text-slate-200 font-mono">{formatNumber(item.quantity, 0)}</td>
                      <td className="py-1.5 pr-3 text-slate-600 dark:text-slate-400">{item.unit}</td>
                      {!proposalMode && (
                        <td className="py-1.5 pr-3 text-right text-slate-700 dark:text-slate-300 font-mono">
                          {item.isEquipment ? (
                            <span className="text-xs text-slate-500 dark:text-slate-500 italic">—</span>
                          ) : (
                            formatCurrency(item.materialCost)
                          )}
                        </td>
                      )}
                      {!proposalMode && (
                        <td className="py-1.5 pr-3 text-right text-slate-700 dark:text-slate-300 font-mono">
                          {item.isEquipment ? (
                            <span className="text-xs text-slate-500 dark:text-slate-500 italic">—</span>
                          ) : (
                            formatNumber(item.laborHours)
                          )}
                        </td>
                      )}
                      {!proposalMode && (
                        <td className="py-1.5 pr-3 text-right text-slate-700 dark:text-slate-300 font-mono">
                          {item.isEquipment ? (
                            <span className="text-xs text-slate-500 dark:text-slate-500 italic">—</span>
                          ) : (
                            formatCurrency(item.laborCost)
                          )}
                        </td>
                      )}
                      <td className="py-1.5 pr-3 text-right font-medium text-slate-900 dark:text-slate-100 font-mono">{formatCurrency(item.directCost)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold border-t border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                    <td className="py-2 pr-3" colSpan={proposalMode ? 4 : 7}>
                      {t('product.resultsStep.subtotal')}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{formatCurrency(sys.directCost)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ))}
        </div>

        {proposalMode && (
          <div className="mt-8 pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
            <div className="w-full sm:w-80 text-right">
              <div className="flex justify-between text-slate-600 dark:text-slate-400 text-sm py-1">
                <span>{t('product.resultsStep.subtotal')}</span>
                <span className="font-mono">{formatCurrency(totals.totalDirectCost)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400 text-sm py-1 gap-3">
                <span>{formatMarkupLine(t('product.resultsStep.overheadFixed'), totals.overheadAmount, totals.overheadPct, t)}</span>
                <span className="font-mono whitespace-nowrap">{formatCurrency(totals.overheadAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400 text-sm py-1 gap-3">
                <span>{formatMarkupLine(t('product.resultsStep.contingencyFixed'), totals.contingencyAmount, totals.contingencyPct, t)}</span>
                <span className="font-mono whitespace-nowrap">{formatCurrency(totals.contingencyAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-slate-400 text-sm py-1 gap-3">
                <span>{formatMarkupLine(t('product.resultsStep.profitFixed'), totals.profitAmount, totals.profitPct, t)}</span>
                <span className="font-mono whitespace-nowrap">{formatCurrency(totals.profitAmount)}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-3">{formatMarkupBasisNote(t)}</p>
              <div className="flex justify-between text-xl font-bold text-slate-900 dark:text-white pt-2 border-t border-slate-200 dark:border-slate-800 mt-2">
                <span>{t('product.resultsStep.totalBid')}</span>
                <span className="font-mono">{formatCurrency(totals.finalBidAmount)}</span>
              </div>
              {(totals.scopeAddonsCost ?? 0) > 0 && (
                <p className="text-[11px] text-blue-600 dark:text-blue-400 mt-2">
                  {t('product.resultsStep.scopeAddonsNote', { amount: formatCurrency(totals.scopeAddonsCost) })}
                </p>
              )}
            </div>
          </div>
        )}

        <ScopeSummaryDisplay scopeItems={rates?.scopeItems} baseAmount={totals.totalDirectCost} className="mt-8" />

        {proposalMode && <ProposalPackageFooter />}
        </>
        )}
      </div>

      <UpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  sub,
  highlight,
}: Readonly<{
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  highlight?: boolean;
}>) {
  return (
    <div
      className={`rounded-2xl border p-4 transition-colors ${
        highlight
          ? 'border-blue-300 dark:border-blue-700 bg-blue-50/80 dark:bg-blue-950/60 shadow-xs'
          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60'
      }`}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
      <p className={`mt-1 text-xl font-bold font-mono tracking-tight ${highlight ? 'text-blue-700 dark:text-blue-300' : 'text-slate-900 dark:text-white'}`}>{value}</p>
      {sub && <p className="text-xs text-slate-500 dark:text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}
