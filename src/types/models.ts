/**
 * Product domain types.
 *
 * The backend owns the authoritative row shapes; the client models them
 * permissively (an open index signature) so extra/legacy fields never break the
 * build while still documenting the fields the UI relies on.
 */

/** The value kind of a grid column, which picks its cell editor and export format. */
export type ColumnType = 'text' | 'number' | 'currency' | 'percent' | 'date' | 'boolean';

/** Where a column came from: the imported sheet, or a manual user action. */
export type ColumnSource = 'imported' | 'user';

/**
 * Semantic hint the AI assigns when a column drives the calculation. Roles never force a column to
 * exist — a sheet without a quantity column simply has no `quantity` role.
 */
export type ColumnRole = 'description' | 'group' | 'quantity' | 'unit' | 'rate' | 'amount';

/**
 * How the final calculation is made from the dynamic columns.
 *
 * - `column`: one sheet column already holds each row's extended amount.
 * - `quantity_x_rate`: each row's amount is quantity column x unit-price column.
 * - `sum`: each row's amount is the sum of several money columns.
 * - `none`: the sheet carries no prices (scope-only import).
 */
export type LineAmountMode = 'column' | 'quantity_x_rate' | 'sum' | 'build_up' | 'crew_daily' | 'none';

/** The base a markup waterfall step applies to. */
export type MarkupBase = 'direct' | 'material' | 'taxableMaterial' | 'subtotal';

/** One ordered step in an estimate's markup waterfall. */
export interface MarkupStep {
  id: string;
  label?: string;
  pct: number;
  base: MarkupBase;
}

/** The AI's calculation plan: which dynamic columns produce each row's amount and the totals. */
export interface CalculationPlan {
  amountMode: LineAmountMode;
  /** Column key holding the extended line amount (`amountMode: 'column'`). */
  amountColumn?: string;
  /** Column key holding the quantity (`amountMode: 'quantity_x_rate'`). */
  quantityColumn?: string;
  /** Column key holding the unit price (`amountMode: 'quantity_x_rate'`). */
  rateColumn?: string;
  /** Column keys summed into the row amount (`amountMode: 'sum'`). */
  columns?: string[];
  /** Column key holding the unit material cost (`build_up`, `crew_daily`). */
  materialUnitCostColumn?: string;
  /** Column key holding a waste factor or waste percentage (`build_up`, `crew_daily`). */
  wasteFactorColumn?: string;
  /** Scale of `wasteFactorColumn`: fraction (`0.05`) or percent (`5` = 5%). */
  wasteScale?: 'fraction' | 'percent';
  /** Column key holding labor hours per unit (`build_up`). */
  laborHoursPerUnitColumn?: string;
  /** Column key holding a per-row hourly labor rate (`build_up`). */
  laborRatePerHourColumn?: string;
  /** Column key holding a labor role title/id looked up in the workspace laborRoles (`build_up`). */
  laborRoleColumn?: string;
  /**
   * Column key holding the line's total crew days when the sheet bills labor by day (`build_up`):
   * labor = days x the labor role's daily rate and hours = days x the role's workday hours.
   */
  laborDaysColumn?: string;
  /** Column key holding a unit equipment cost (`build_up`). */
  equipmentUnitCostColumn?: string;
  /** Column key holding a unit subcontractor cost (`build_up`). */
  subcontractorUnitCostColumn?: string;
  /** Column key whose truthy value marks the row's material as taxable. */
  taxableMaterialColumn?: string;
  /** Column key holding units of production per day (`crew_daily`). */
  productionUnitsPerDayColumn?: string;
  /** Column key holding the crew's daily rate (`crew_daily`). */
  crewDailyRateColumn?: string;
  /** Column key holding a flat per-line subcontractor lump sum (`crew_daily`). */
  subcontractorLumpSumColumn?: string;
  /** Column key holding the row's label (for results, exports and documents). */
  descriptionColumn?: string;
  /** Column key whose value groups subtotals (trade, division, area, ...). */
  groupColumn?: string;
  /** Grand total printed on the sheet, when there is one. */
  listedTotal?: number;
}

/** The AI's calculation plan plus the totals the backend computed from it at import time. */
export interface AiCalculationSummary extends CalculationPlan {
  computedTotal: number;
  listedTotal: number;
  matches: boolean;
  lineCount: number;
}

/**
 * One column of the takeoff grid. Every column is dynamic: it comes from a sheet column the AI read
 * (or a column the user added). `field` is only set on legacy columns migrated from saved projects.
 */
export interface ColumnDefinition {
  /** Stable identifier: a generated `col_<slug>` (or the legacy key of a migrated project). */
  key: string;
  /** Display header. Defaults to the source column name. */
  label: string;
  type: ColumnType;
  /** Legacy item field this column is bound to, or null for a regular dynamic column. */
  field?: string | null;
  source: ColumnSource;
  /** Semantic hint when the column drives the calculation. */
  role?: ColumnRole;
  /** When true, the column also renders in client-facing PDF/Word documents. */
  includeInDocuments?: boolean;
  /** Rendered width in px, or null/absent to let the column size itself to its content. */
  width?: number | null;
  /** True when the user removed the column from the grid view. */
  hidden?: boolean;
}

/** Dynamic column values carried by one takeoff row, keyed by {@link ColumnDefinition.key}. */
export type CustomFieldValues = Record<string, string | number | boolean | null>;

/** A single takeoff line item (spreadsheet row → estimate line). */
export interface TakeoffItem {
  id?: string | number;
  title?: string;
  name?: string;
  description?: string;
  category?: string;
  trade?: string;
  status?: string;
  /** Legacy display fields, kept for saved projects created before the dynamic grid. */
  quantity?: number | string;
  unit?: string;
  amount?: number | string;
  costImpact?: number | string;
  costImpactType?: string;
  originalStatus?: string;
  originalAmount?: number | string;
  system?: string;
  sizeSpec?: string;
  avgDepthFt?: number | string;
  materialCostPerUnit?: number | string;
  laborHoursPerUnit?: number | string;
  laborUnitCost?: number | string;
  laborRoleId?: string | null;
  /** Row amount computed by the calculation plan (the row's direct cost). */
  lineAmount?: number | string;
  baseAmount?: number | string;
  calculatedBaseAmount?: number | string;
  originalCostImpactType?: string;
  isStandard?: boolean;
  /** Values of the dynamic (imported/user) columns, keyed by {@link ColumnDefinition.key}. */
  customFields?: CustomFieldValues;
  [key: string]: unknown;
}

/** Rates / pricing configuration blob (labor roles, markups, calculation plan, etc.). */
export interface Rates {
  laborRoles?: LaborRole[];
  crew?: CrewMember[];
  scopeItems?: ScopeItem[];
  miscItems?: MiscItem[];
  contingencyPct?: number;
  contingencyPercent?: number;
  contingencyType?: string;
  excavatorHourlyRate?: number;
  equipmentLumpSum?: number | string;
  equipmentType?: string;
  laborDailyRate?: number | string;
  laborHourlyRate?: number | string;
  laborMode?: string;
  laborRateBasis?: string;
  miscCost?: number | string;
  overheadPct?: number | string;
  overheadType?: string;
  profitPct?: number | string;
  profitType?: string;
  standardWorkdayHours?: number | string;
  trenchWidthFt?: number | string;
  workdayHours?: number | string;
  workdayHoursMode?: string;
  crewComposition?: Array<{ roleId?: string; count?: number | string }>;
  /** The AI's calculation plan for the dynamic rows (persisted with the project's rates). */
  calculation?: CalculationPlan;
  /** Ordered markup waterfall used in place of the legacy overhead/contingency/profit fields. */
  markupSteps?: MarkupStep[];
  [key: string]: unknown;
}

/** A scope inclusion / exclusion / add-on entry. */
export interface ScopeItem {
  id?: string | number;
  title?: string;
  name?: string;
  category?: string;
  status?: string;
  amount?: number | string;
  costImpact?: number | string;
  costImpactType?: string;
  originalStatus?: string;
  originalAmount?: number | string;
  description?: string;
  originalCostImpactType?: string;
  [key: string]: unknown;
}

/** A user-saved scope preset (persisted to localStorage). */
export interface ScopePreset {
  id: string;
  name: string;
  createdAt: string;
  items: ScopeItem[];
  [key: string]: unknown;
}

/**
 * A saved takeoff column layout (`public.column_presets`).
 *
 * A preset holds the grid's ordered column schema, so an estimator can re-apply a house layout
 * (renamed columns, value kinds, widths, visibility and client-document flags) to another project.
 */
export interface ColumnPreset {
  id: string;
  name: string;
  columns_json: ColumnDefinition[];
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

/**
 * Label/value block found above the table header of a client quote spreadsheet
 * (quote date, builder, job address, contractor address, estimator, phone).
 */
export interface QuoteMetadata {
  documentTitle?: string;
  quoteDate?: string;
  builder?: string;
  projectAddress?: string;
  contractorAddress?: string;
  contactName?: string;
  contactPhone?: string;
  [key: string]: unknown;
}

/** One entry of a quote sheet's fixture list, e.g. `{ name: 'Toilets (floor-mount)', quantity: 8 }`. */
export interface QuoteFixtureRow {
  name: string;
  quantity: number;
  [key: string]: unknown;
}

/** One numbered entry of a quote sheet's terms & conditions block. */
export interface QuoteTerm {
  number: string;
  text: string;
  [key: string]: unknown;
}

/** Tables stacked below the priced table of a quote sheet. */
export interface QuoteSections {
  fixtureSchedule?: QuoteFixtureRow[];
  terms?: QuoteTerm[];
  notes?: string[];
  [key: string]: unknown;
}

/** Parsed takeoff payload returned by the AI parser (permissive: review-modal payloads omit some fields). */
export interface TakeoffParseResult {
  requiresMappingModal?: boolean;
  items?: TakeoffItem[];
  errors?: string[];
  checksum?: Record<string, unknown>;
  /** The AI's calculation plan plus the totals the backend computed from it. */
  calculation?: AiCalculationSummary;
  headers?: string[];
  /** Dynamic column schema (sheet columns the AI defined) for the grid. */
  columns?: ColumnDefinition[];
  confidence?: number;
  sheetNames?: string[];
  activeSheetName?: string;
  activeTableId?: string | null;
  headerRowIndex?: number;
  /** Row preview for the review modal (cell values are surfaced as text). */
  rawRows?: Array<Record<string, string>>;
  rawMatrix?: string[][];
  sampleMatrix?: string[][];
  unlabeledColumns?: number[];
  /** Whether this deployment has the AI parser enabled for the uploaded sheet. */
  aiAssist?: { enabled: boolean };
  /** Cover block of a quote sheet, when one was detected. */
  quoteMeta?: QuoteMetadata;
  /** Fixture list / terms / notes stacked below the priced table. */
  quoteSections?: QuoteSections;
  /** Inclusions & exclusions read from the sheet itself (replaces the generic defaults). */
  scopeItems?: ScopeItem[];
  [key: string]: unknown;
}

/** Monthly AI mapping allowance for the signed-in user (per seat, UTC calendar month). */
export interface AiAssistUsage {
  used: number;
  max: number;
  /** Uses left this period; `null` for unlimited (admin / bypass) accounts. */
  remaining: number | null;
  /** First day of the current period, `YYYY-MM-01`. */
  periodStart: string;
  /** First day of the next period, when the counters reset. */
  resetsAt: string;
  unlimited: boolean;
}

/** Project/client details extracted or inferred by the AI from the spreadsheet. */
export interface AiProjectMeta {
  projectName?: string;
  clientName?: string;
  location?: string;
}

/**
 * Result of `POST /api/takeoffs/ai-assist`.
 *
 * The AI reads the sheet, defines the dynamic grid columns, picks the line-item rows and chooses the
 * calculation plan that produces the final total — plus the pricing/rate settings, scope boundaries,
 * column settings and project metadata from the sheet.
 */
/** One selectable option in an AI clarification question. */
export interface AiClarificationOption {
  id: string;
  label: string;
  description?: string;
}

/** A question the AI asks the user before it can finish the parse. */
export interface AiClarificationQuestion {
  id: string;
  topic?: string;
  question: string;
  options: AiClarificationOption[];
  allowCustom: boolean;
}

/** One answer the user selected/typed for an AI clarification question. */
export interface AiClarificationAnswer {
  questionId: string;
  question?: string;
  topic?: string;
  optionId?: string;
  optionLabel?: string;
  answer?: string;
}

export interface AiAssistResult extends TakeoffParseResult {
  aiApplied: boolean;
  /** True when the body carries selectable questions instead of a parse result. */
  needsClarification?: boolean;
  /** Questions the user must answer before the parse can finish. */
  questions?: AiClarificationQuestion[];
  headerRowIndex: number;
  headers: string[];
  rawRows: Array<Record<string, string>>;
  columns: ColumnDefinition[];
  items: TakeoffItem[];
  /** The AI's calculation plan plus the totals the backend computed from it. */
  calculation: AiCalculationSummary;
  /** The model's own confidence in its layout and settings decision (0-1). */
  confidence: number;
  notes: string;
  itemCount: number;
  model: string;
  usage: AiAssistUsage;
  rawMatrix?: string[][];
  sampleMatrix?: string[][];
  sheetNames?: string[];
  activeSheetName?: string;
  subTables?: Array<{ id: string; label: string }>;
  activeTableId?: string | null;
  /** Full-authority workspace pricing/rate overrides derived from the spreadsheet. */
  ratesOverrides?: Partial<Rates>;
  /** Project name / client / location derived from the spreadsheet. */
  projectMeta?: AiProjectMeta;
  /** Human-readable audit chips of every setting the AI configured. */
  settingsApplied?: string[];
}

/**
 * Result of `POST /api/takeoffs/parse` — the deterministic (non-AI) parser.
 *
 * Same dynamic contract as {@link AiAssistResult}: the sheet's own columns, the line items and the
 * calculation plan that computes row amounts and the total. No AI allowance is used, so `usage` is
 * never set; the optional settings fields exist only so review-modal consumers can read either
 * result uniformly.
 */
export interface DeterministicParseResult extends TakeoffParseResult {
  aiApplied: false;
  parser: 'deterministic';
  headerRowIndex: number;
  headers: string[];
  rawRows: Array<Record<string, string>>;
  columns: ColumnDefinition[];
  items: TakeoffItem[];
  calculation: AiCalculationSummary;
  confidence: number;
  notes: string;
  itemCount: number;
  model: string;
  rawMatrix?: string[][];
  sampleMatrix?: string[][];
  sheetNames?: string[];
  activeSheetName?: string;
  subTables?: Array<{ id: string; label: string }>;
  activeTableId?: string | null;
  /** Never set by the deterministic parser; present for parity with the AI result. */
  usage?: AiAssistUsage;
  ratesOverrides?: Partial<Rates>;
  projectMeta?: AiProjectMeta;
  settingsApplied?: string[];
}

/** The parse result either spreadsheet parser returns to the review modal. */
export type SpreadsheetParseResult = AiAssistResult | DeterministicParseResult;

/** A user row shown in the super-admin portal. */
export interface AdminUser {
  id: string;
  username?: string;
  email?: string;
  role?: string;
  status?: string;
  is_disabled?: boolean;
  is_test_user?: boolean;
  subscription_tier?: string;
  subscription_status?: string;
  has_unlimited_bypass?: boolean;
  trial_uses_remaining?: number;
  created_at?: string;
  first_name?: string;
  last_name?: string;
  company_name?: string;
  locked_until?: string;
  [key: string]: unknown;
}

/** Super-admin metrics payload. */
export interface AdminStats {
  totalUsers?: number;
  newSignupsWeek?: number;
  estimatedMRR?: number;
  activeSubscriptionsCount?: number;
  totalProjects?: number;
  totalEstimates?: number;
  totalProposals?: number;
  signedProposals?: number;
  [key: string]: unknown;
}

/** A promo code row shown in the super-admin portal. */
export interface PromoCode {
  id?: string | number;
  code?: string;
  grant_tier?: string;
  grant_unlimited?: boolean;
  grant_credits?: number;
  max_uses?: number;
  times_used?: number;
  created_at?: string;
  [key: string]: unknown;
}

/** An immutable admin audit log row. */
export interface AuditLog {
  id?: string | number;
  action?: string;
  admin_id?: string;
  target_user_id?: string;
  admin?: { email?: string; username?: string };
  target_user?: { email?: string; username?: string };
  details?: { reason?: string; [key: string]: unknown };
  ip_address?: string;
  created_at?: string;
  [key: string]: unknown;
}

/** A team workspace / organization. */
export interface Organization {
  id: string;
  name?: string;
  owner_id?: string;
  owner_email?: string;
  active_member_count?: number;
  max_seats?: number;
  [key: string]: unknown;
}

/** A member of an organization workspace. */
export interface OrganizationMember {
  id: string;
  user_id?: string;
  role?: string;
  status?: string;
  user_email?: string;
  invited_email?: string;
  first_name?: string;
  last_name?: string;
  invite_token?: string;
  [key: string]: unknown;
}

/** Props shared by every exported document template. */
export interface DocumentTemplateProps {
  estimate: Estimate;
  branding?: Branding | null;
  currentProject?: Project | null;
  rates?: Rates;
}

/** Column-mapping modal payload produced by the parser/normalizer. */
export interface MappingModalData {
  headers?: string[];
  rawRows?: Array<Record<string, string>>;
  mapping?: Record<string, string | number>;
  currentMapping?: Record<string, string | number>;
  /** Column schema (canonical + imported passthrough columns) behind this parse. */
  columns?: ColumnDefinition[];
  matchConfidences?: Record<string, number>;
  overallConfidence?: number;
  rawMatrix?: string[][];
  sampleMatrix?: string[][];
  headerRowIndex?: number;
  sheetNames?: string[];
  activeSheetName?: string;
  activeTableId?: string | null;
  subTables?: Array<{ id: string; label: string }>;
  /** Cover block of a quote sheet, when one was detected. */
  quoteMeta?: QuoteMetadata;
  /** Fixture list / terms / notes stacked below the priced table. */
  quoteSections?: QuoteSections;
  /** Inclusions & exclusions read from the sheet itself. */
  scopeItems?: ScopeItem[];
  [key: string]: unknown;
}

/** A File (browser) or plain descriptor accepted by the upload/parse helpers. */
export interface TakeoffFileLike {
  name?: string;
  size?: number;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  text?: () => Promise<string>;
}

/** Upload/import context threaded from the upload step into the editors. */
export interface ImportContext {
  file?: TakeoffFileLike | null;
  mappingData?: MappingModalData | null;
  detectedLaborMode?: string;
  /** Column schema (canonical + imported passthrough columns) carried from the parse. */
  columns?: ColumnDefinition[];
  /** Cover block read from an imported client quote, e.g. builder and job address. */
  quoteMeta?: QuoteMetadata;
  /** Fixture list / terms / notes read from a stacked section of an imported quote. */
  quoteSections?: QuoteSections;
  /** Inclusions & exclusions read from the imported sheet. */
  scopeItems?: ScopeItem[];
  /** Pricing/rate overrides applied by AI full-authority import. */
  ratesOverrides?: Partial<Rates>;
  /** Project/client/location details derived by AI from the imported sheet. */
  projectMeta?: AiProjectMeta;
  /** Human-readable summary of workspace settings configured by AI. */
  settingsApplied?: string[];
  [key: string]: unknown;
}

/** The authenticated user profile (shape returned by `GET /api/auth/me`). */
export interface UserProfile {
  id?: string;
  username?: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  role?: string;
  subscription_tier?: string;
  subscription_status?: string;
  has_unlimited_bypass?: boolean;
  bypass_reason?: string | null;
  trial_uses_remaining?: number;
  seat_limit?: number;
  additional_seats?: number;
  organization_id?: string | null;
  created_at?: string;
  company_name?: string;
  company_logo_url?: string;
  company_address?: string;
  license_number?: string;
  brand_color?: string;
  paddle_subscription_id?: string;
  /** Paddle customer id (`ctm_...`); passed to Paddle.js as `pwCustomer` for Paddle Retain. */
  paddle_customer_id?: string;
  [key: string]: unknown;
}

/** A saved project / estimate. */
export interface Project {
  id?: string | number;
  name?: string;
  client_name?: string;
  location?: string;
  status?: string;
  items?: TakeoffItem[];
  rates?: Rates;
  /** Ordered takeoff column schema stored with the project's latest estimate. */
  columns?: ColumnDefinition[];
  summary?: Record<string, unknown>;
  latestEstimate?: EstimateRecord | null;
  change_orders_json?: ChangeOrder[];
  warranty_items_json?: WarrantyItem[];
  /** Cover block of the quote this project was imported from (builder, addresses, estimator, phone). */
  quote_meta_json?: QuoteMetadata;
  created_at?: string;
  updated_at?: string;
  [key: string]: unknown;
}

/** A crew composition entry (role + headcount) used for blended-rate math. */
export interface CrewMember {
  role?: string;
  count?: number | string;
  [key: string]: unknown;
}

/** A labor role definition with its hourly rate. */
export interface LaborRole {
  id?: string;
  name?: string;
  label?: string;
  hourlyRate?: number | string;
  title?: string;
  dailyRate?: number | string;
  workdayHours?: number | string;
  [key: string]: unknown;
}

/** A single computed estimate line (result of the backend calculation engine). */
export interface EstimateLineItem {
  id?: string | number;
  system?: string;
  description?: string;
  sizeSpec?: string;
  quantity?: number;
  unit?: string;
  materialCost?: number;
  laborHours?: number;
  laborCost?: number;
  directCost?: number;
  factoredPrice?: number;
  factoredBid?: number;
  payItemNo?: number;
  [key: string]: unknown;
}

/** One system/trade group within an estimate. */
export interface EstimateSystem {
  system?: string;
  items: EstimateLineItem[];
  directCost?: number;
  factoredBid?: number;
  materialCost?: number;
  [key: string]: unknown;
}

/** Rolled-up estimate totals. */
export interface EstimateTotals {
  totalMaterialCost?: number;
  totalLaborCost?: number;
  totalLaborHours?: number;
  /** Sum of every dynamic row's computed amount (the parsed line items). */
  totalLineItemAmount?: number;
  equipmentLumpSum?: number;
  miscCost?: number;
  totalDirectCost?: number;
  overheadType?: string;
  overheadAmount?: number;
  overheadPct?: number;
  contingencyType?: string;
  contingencyAmount?: number;
  contingencyPct?: number;
  profitType?: string;
  profitAmount?: number;
  profitPct?: number;
  finalBidAmount?: number;
  directCost?: number;
  contingencyCost?: number;
  scopeAddonsCost?: number;
  totalEquipmentLineItemCost?: number;
  laborByRole?: LaborByRoleEntry[];
  [key: string]: unknown;
}

/** Full estimate payload passed to the exporters. */
export interface Estimate {
  totals: EstimateTotals;
  bySystem: EstimateSystem[];
  rates?: Rates;
  /** Passthrough columns the estimator flagged for client-facing documents. */
  documentColumns?: ColumnDefinition[];
  [key: string]: unknown;
}

/** Contractor branding/company details used in exported documents. */
export interface Branding {
  companyName?: string;
  companyLogoUrl?: string;
  brandColor?: string;
  companyAddress?: string;
  companyPhone?: string;
  licenseNumber?: string;
  [key: string]: unknown;
}

/** A saved rate template (rate library). */
export interface RateTemplate {
  id?: string | number;
  name?: string;
  description?: string;
  isDefault?: boolean;
  ratesJson?: Rates;
  [key: string]: unknown;
}

/** Rolled-up summary numbers stored on an estimate row (JSONB). */
export interface EstimateSummary {
  finalBidAmount?: number;
  [key: string]: unknown;
}

/** A saved estimate row as returned to the client (with the JSON columns read back on load). */
export interface EstimateRecord extends Estimate {
  items_json?: TakeoffItem[];
  rates_json?: Rates;
  summary_json?: EstimateSummary;
  /** Ordered takeoff column schema stored beside the items. */
  columns_json?: ColumnDefinition[];
  [key: string]: unknown;
}

/** A client change-order record. */
export interface ChangeOrder {
  id?: string | number;
  number?: string;
  title?: string;
  description?: string;
  amount?: number | string;
  scheduleDays?: number | string;
  status?: string;
  date?: string;
  [key: string]: unknown;
}

/** A warranty / punch-list item. */
export interface WarrantyItem {
  id?: string | number;
  dateReported?: string;
  location?: string;
  issue?: string;
  resolution?: string;
  covered?: boolean;
  status?: string;
  cost?: number | string;
  [key: string]: unknown;
}

/** Aggregated labor hours/cost for one role within an estimate. */
export interface LaborByRoleEntry {
  roleId?: string;
  roleTitle?: string;
  laborHours: number;
  laborCost?: number;
  hourlyRate?: number;
  [key: string]: unknown;
}

/** A miscellaneous cost line item. */
export interface MiscItem {
  id: string;
  title?: string;
  amount?: number | string;
  [key: string]: unknown;
}
