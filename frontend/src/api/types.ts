/** Mirrors docs/04-api.md exactly. Money/kg/percent are strings (CLAUDE.md R3). */

export type Role = 'ADMIN' | 'STAFF' | 'VIEWER'
export type Direction = 'EXPORT' | 'IMPORT'
export type FreightTerm = 'PP' | 'FC' | 'IFC'
export type Service = 'DTD' | 'DTA' | 'ATD' | 'ATA'
export type WonType = 'LOCAL' | 'NOMINATED'
export type InquiryStatus = 'INQUIRY' | 'PIPELINE' | 'WON' | 'LOST'

export interface ApiErrorBody {
  error: { code: string; message: string; field: string | null }
}

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface Warning {
  code: string
  message: string
  hawb_no: string | null
}

export interface WithWarnings<T> {
  data: T
  warnings: Warning[]
}

// --- 4.1 System and auth ---

export interface UserOut {
  id: number
  username: string
  full_name: string
  role: Role
  is_active: boolean
}

export interface LoginIn {
  username: string
  password: string
}

export interface LoginOut {
  access_token: string
  token_type: 'bearer'
  user: UserOut
}

// --- 4.2 Users ---

export interface UserCreate {
  username: string
  full_name: string
  role: Role
  password: string
}

export interface UserPatch {
  full_name?: string
  role?: Role
  is_active?: boolean
  password?: string
}

// --- 4.3 Masters ---

export interface MasterOut {
  id: number
  is_active: boolean
}

export interface AirlineOut extends MasterOut {
  iata_code: string
  name: string
  awb_prefix: string
}
export interface AirlineIn {
  iata_code: string
  name: string
  awb_prefix: string
}

export interface AirportOut extends MasterOut {
  code: string
  city: string | null
  country_code: string | null
}
export interface AirportIn {
  code: string
  city?: string | null
  country_code?: string | null
}

export interface ProductOut extends MasterOut {
  name: string
}
export interface ProductIn {
  name: string
}

export interface CustomerOut extends MasterOut {
  name: string
}
export interface CustomerIn {
  name: string
}

export interface CustomerMergeOut {
  kept: CustomerOut
  merged: CustomerOut
  hawbs_reassigned: number
  inquiries_reassigned: number
}

export interface CustomerSummaryHawb {
  hawb_no: string
  booking_date: string
  freight_revenue: string
}

export interface CustomerSummaryOut {
  shipments: number
  recent: CustomerSummaryHawb[]
}

export interface CustomerDuplicatePair {
  a: CustomerOut
  b: CustomerOut
  score: number
}

export interface CustomerDuplicateCandidatesOut {
  pairs: CustomerDuplicatePair[]
}

export interface PartyOut extends MasterOut {
  name: string
  address: string | null
  postal_code: string | null
}
export interface PartyIn {
  name: string
  address?: string | null
  postal_code?: string | null
}

export interface AccountExecutiveOut extends MasterOut {
  initials: string
  full_name: string | null
  user_id: number | null
}
export interface AccountExecutiveIn {
  initials: string
  full_name?: string | null
  user_id?: number | null
}

// --- 4.4 MAWBs ---

export interface AirlineRef {
  id: number
  iata_code: string
  name: string
}

export interface AirportRef {
  id: number
  code: string
}

export interface NamedRef {
  id: number
  name: string
}

export interface HawbSummary {
  hawb_no: string
  booking_date: string
  customer: NamedRef
  destination_airport: AirportRef
  chargeable_kg: string
  freight_revenue: string
  mawb_fee: string
  mawb_fee_overridden: boolean
  profit: string
}

export interface MawbOut {
  id: number
  mawb_no: string
  airline: AirlineRef
  origin_airport: AirportRef
  destination_airport: AirportRef | null
  flight_date: string | null
  total_cost: string
  notes: string | null
  consignee_address: string | null
  postal_code: string | null
  is_console: boolean
  hawb_count: number
  total_chargeable_kg: string
  total_freight_revenue: string
  total_profit: string
  allocated_total: string
}

export interface MawbDetail extends MawbOut {
  hawbs: HawbSummary[]
}

export interface MawbIn {
  mawb_no: string
  destination_airport_id: number
  flight_date?: string | null
  total_cost: string
  notes?: string | null
  consignee_address?: string | null
  postal_code?: string | null
}

export interface MawbPatch {
  destination_airport_id?: number
  flight_date?: string | null
  total_cost?: string
  notes?: string | null
  consignee_address?: string | null
  postal_code?: string | null
}

export interface MawbLookup {
  exists: boolean
  mawb: MawbOut | null
  airline_guess: AirlineRef | null
}

// --- 4.5 HAWBs ---

export interface AeRef {
  id: number
  initials: string
}

export type Incoterm = 'DDP' | 'DDU'

/** One dimension line (Q62): `pieces` boxes of L × B × H cm weighing `actual_kg` together. */
export interface DimensionIn {
  pieces: number
  length_cm: string
  breadth_cm: string
  height_cm: string
  actual_kg: string
}

export interface DimensionOut extends DimensionIn {
  line_no: number
}

/** `pu`/`tc`/`c16`/`c79`/`c90` are not here — the backend always computes them from
 * `service` + `chargeable_kg` via `/charge-defaults` (02-business-rules.md §5.1.1). The
 * chargeable weight, pieces and `af` are computed from `dimensions` and `selling_rate` (Q62);
 * only `fuel` stays a manual input. */
export interface HawbIn {
  hawb_no: string
  mawb_no: string
  booking_date: string
  direction: Direction
  freight_term: FreightTerm
  service?: Service | null
  won_type?: WonType
  incoterm?: Incoterm | null
  shipper_id: number
  consignee_id: number
  destination_airport_id: number
  product_id?: number | null
  ae_id?: number | null
  dimensions: DimensionIn[]
  selling_rate: string
  af: string
  mawb_fee_overridden?: boolean
  mawb_fee?: string | null
  inquiry_id?: number | null
  remarks?: string | null
  delivered_on?: string | null
  /** Saved onto the consignee in the same step as the HAWB (Q62). */
  consignee_postal?: string | null
}

/** A HAWB with dimension lines has weight and pieces computed; an old row without lines still
 * takes `chargeable_kg` and `pieces` directly (the backend refuses them otherwise). `af` is
 * always typed (Q65); `fuel` is only for old rows. */
export type HawbPatch = Partial<Omit<HawbIn, 'hawb_no' | 'selling_rate'>> & {
  selling_rate?: string | null
  chargeable_kg?: string
  pieces?: number
  fuel?: string
}

/** Field order matches 04-api.md §4.5.1 (also the Excel export column order). */
export interface HawbOut {
  hawb_no: string
  mawb_no: string
  airline: AirlineRef
  booking_date: string
  direction: Direction
  freight_term: FreightTerm
  service: Service | null
  won_type: WonType
  incoterm: Incoterm | null
  customer: NamedRef
  shipper: NamedRef | null
  consignee: NamedRef | null
  destination_airport: AirportRef
  country_code: string | null
  product: NamedRef | null
  ae: AeRef | null
  chargeable_kg: string
  actual_kg: string | null
  volumetric_kg: string | null
  pieces: number
  selling_rate: string | null
  af: string
  fuel: string
  pu: string
  tc: string
  c16: string
  c79: string
  c90: string
  origin_charge: string
  hawb_fee: string
  freight_revenue: string
  mawb_fee: string
  mawb_fee_overridden: boolean
  profit: string
  our_profit: string | null
  ups_share: string | null
  margin_pct: string | null
  profit_per_kg: string
  cost_per_kg: string
  sell_rate_per_kg: string
  /** Whether this HAWB's MAWB currently has more than one HAWB on it. */
  is_console: boolean
  is_legacy: boolean
  inquiry_id: number | null
  remarks: string | null
  created_at: string
  updated_at: string
  dimensions: DimensionOut[]
  delivered_on: string | null
  /** Delivered-on empty and more than 10 working days since the flight date (Q64). */
  delivery_overdue: boolean
  delivery_business_days: number | null
}

// --- 4.6 Calculation preview ---

export interface PreviewIn {
  mawb_no: string
  hawb_no: string
  /** Either `dimensions` + `selling_rate` (computed weight and af) or, for an old row without
   * lines, `chargeable_kg` + `af` typed directly. */
  dimensions?: DimensionIn[]
  selling_rate?: string | null
  chargeable_kg?: string
  /** Required — determines the pu/tc/c16/c79/c90 the backend looks up and computes. */
  service: Service
  af?: string
  fuel?: string
  mawb_fee_overridden?: boolean
  mawb_fee?: string | null
  total_cost?: string | null
}

/** `POST /calc/selling`: weight and selling total before a MAWB or HAWB exists (Q72). */
export interface SellingIn {
  dimensions?: DimensionIn[]
  chargeable_kg?: string
  selling_rate?: string
}

export interface SellingOut {
  actual_kg: string | null
  volumetric_kg: string | null
  chargeable_kg: string
  selling_total: string | null
}

export interface PreviewHawb {
  /** Weight and af from the dimension lines and selling rate (Q62), and pu/tc/c16/c79/c90 from
   * `service` + `chargeable_kg` (02-business-rules.md §5.1) — displayed, not computed
   * client-side (CLAUDE.md R4). */
  chargeable_kg: string
  actual_kg: string | null
  volumetric_kg: string | null
  af: string
  selling_total: string | null
  pu: string
  tc: string
  c16: string
  c79: string
  c90: string
  origin_charge: string
  hawb_fee: string
  freight_revenue: string
  mawb_fee: string
  profit: string
  our_profit: string | null
  ups_share: string | null
  margin_pct: string | null
  profit_per_kg: string
  cost_per_kg: string
  sell_rate_per_kg: string
}

export interface ConsoleRow {
  hawb_no: string
  chargeable_kg: string
  mawb_fee: string
  overridden: boolean
}

export interface PreviewOut {
  hawb: PreviewHawb
  console: ConsoleRow[]
  warnings: Warning[]
}

// --- 4.7 Inquiries ---

/** References come back as nested objects, same convention as HawbOut/MawbOut (04-api §1). */
export interface InquiryDimension {
  pieces: number
  length_cm: string
  breadth_cm: string
  height_cm: string
  actual_kg: string
}

export interface InquiryCounts {
  INQUIRY: number
  PIPELINE: number
  WON: number
  LOST: number
  needs_entry: number
}

export interface InquiryOut {
  id: number
  inquiry_date: string
  direction: Direction
  ae: AeRef | null
  customer: NamedRef | null
  shipper_text: string | null
  consignee_text: string | null
  destination_airport: AirportRef | null
  product: NamedRef | null
  /** The airline being quoted (Q72), not necessarily the MAWB's. */
  airline: AirlineRef | null
  chargeable_kg: string | null
  pieces: number | null
  freight_term: FreightTerm | null
  service: Service | null
  won_type: WonType
  offered_rate: string | null
  incoterm: 'DDP' | 'DDU' | null
  consignee_postal: string | null
  dimensions: InquiryDimension[] | null
  status: InquiryStatus
  lost_reason: string | null
  /** Calendar days since inquiry_date, only while still open. */
  days_open: number | null
  /** Derived from the linked HAWB, if any — not writable. */
  hawb_no: string | null
  remarks: string | null
  created_at: string
  updated_at: string
}

export type PipelineAge = 'd0_7' | 'd8_30' | 'd31_90' | 'd90_plus'

export interface PipelineBoardOut {
  total: number
  chargeable_kg: string
  ages: Record<PipelineAge, number>
  groups: {
    customer: string | null
    count: number
    chargeable_kg: string
    oldest_days: number
    newest_days: number
    inquiries: InquiryOut[]
  }[]
}

/** GET /inquiries/{id}: plus the saved parties whose name equals the inquiry's text. */
export interface InquiryDetail extends InquiryOut {
  shipper_party: NamedRef | null
  consignee_party: NamedRef | null
  /** The latest saved quote's calculator boxes. */
  quote_inputs: InquiryQuoteIn | null
}

/** Calculator boxes on the inquiry form (Q73); term and weight are the inquiry's own. */
export interface InquiryQuoteIn {
  country?: string
  zone: string
  af_per_kg: string
  margin_per_kg: string
  surcharges: string[]
}

export interface InquiryIn {
  inquiry_date: string
  quote?: InquiryQuoteIn
  direction: Direction
  ae_id?: number | null
  customer_id?: number | null
  shipper_text?: string | null
  consignee_text?: string | null
  destination_airport_id?: number | null
  product_id?: number | null
  airline_id?: number | null
  chargeable_kg?: string | null
  pieces?: number | null
  freight_term?: FreightTerm | null
  service?: Service | null
  won_type?: WonType
  offered_rate?: string | null
  incoterm?: 'DDP' | 'DDU' | null
  consignee_postal?: string | null
  dimensions?: InquiryDimension[] | null
  remarks?: string | null
}

export type InquiryPatch = Partial<InquiryIn>

export interface LostIn {
  lost_reason: string
}

// --- 4.8 Targets and settings ---

export interface MonthlyTargetOut {
  month: string
  grate_target: string
  weight_target_kg: string
}

export interface MonthlyTargetIn {
  grate_target: string
  weight_target_kg: string
}

export interface SettingOut {
  key: string
  value: string
}

export interface SettingPatch {
  value: string
}

// --- 4.10 Reports (06-reports-and-insights.md) ---

export interface ReportFilterParams {
  origin?: string
  shipment_type?: string
  order?: 'asc' | 'desc'
  date_from?: string
  date_to?: string
  direction?: Direction
  freight_term?: FreightTerm
  service?: Service
  ae_id?: number
  product_id?: number
  customer_id?: number
  airline_id?: number
  destination_airport_id?: number
  country_code?: string
  include_legacy?: boolean
  sort?: string
  compare?: 'pop' | 'yoy'
  [key: string]: string | number | boolean | undefined
}

/** The standard metric row (06 §2). Extension fields are only present on the report that
 * documents them (e.g. `kg_share_pct` only on by-airline). */
export interface MetricRow {
  id?: number | null
  key: string
  label: string
  shipments: number
  mawbs: number
  chargeable_kg: string
  freight_revenue: string
  mawb_fee: string
  origin_charge: string
  hawb_fee: string
  profit: string
  our_profit: string
  ups_share: string
  margin_pct: string | null
  profit_per_kg: string
  cost_per_kg: string
  sell_rate_per_kg: string
  inquiries?: number
  won_inquiries?: number
  win_rate_pct?: string | null
  last_booking_date?: string | null
  kg_share_pct?: string | null
  grate_target?: string | null
  weight_target_kg?: string | null
  grate_achievement_pct?: string | null
  weight_achievement_pct?: string | null
  previous_period?: MetricRow | null
}

/** `/reports/by-weight-range` (ADR-055). Ratios of an empty range are null. */
export type WeightRow = Omit<MetricRow, 'profit_per_kg'> & {
  profit_per_kg: string | null
  avg_kg: string | null
  shipments_share_pct: string | null
  kg_share_pct: string | null
  revenue_share_pct: string | null
  profit_share_pct: string | null
  our_profit_share_pct: string | null
  shipments_change: number
  kg_change: string
  profit_change: string
}

export interface WeightCell {
  shipments: number
  chargeable_kg: string
  profit: string
}

export interface CustomerWeightMixOut {
  rows: { id: number; label: string; total: WeightCell; cells: Record<string, WeightCell> }[]
}

export interface ReportShipmentRow {
  hawb_no: string
  mawb_no: string
  booking_date: string
  customer: string | null
  destination: string
  chargeable_kg: string
  pieces: number
  service: string
  freight_term: string
  freight_revenue: string
  mawb_fee: string
  profit: string
  ups_share: string | null
  our_profit: string | null
  margin_pct: string | null
}

export interface AirlineShipmentsOut {
  airline: { id: number; name: string; iata_code: string; awb_prefix: string }
  rows: ReportShipmentRow[]
  total: number
}

export interface CustomerShipmentsOut {
  customer: {
    id: number
    name: string
    is_active: boolean
    first_booking: string | null
    last_booking: string | null
  }
  rows: ReportShipmentRow[]
  total: number
}

export interface CustomerNameRow {
  id: number
  name: string
  shipments: number
}

export interface CustomerDuplicateGroupsOut {
  groups: CustomerNameRow[][]
  check: CustomerNameRow[][]
}

export interface ReportResponse {
  rows: MetricRow[]
  totals: MetricRow
}

export interface KpisOut extends MetricRow {
  active_customers: number
  win_rate_pct: string | null
  consoles: number
  singles: number
  previous_period: MetricRow
}

export interface PipelineRow {
  status: InquiryStatus
  count: number
  chargeable_kg: string
}

export interface PipelineOut {
  rows: PipelineRow[]
  win_rate_pct: string | null
}

export interface InsightCardOut {
  code: string
  severity: 'info' | 'warning' | 'critical'
  title: string
  detail: string
  link: string
}

// --- Admin-configurable per-service charge defaults ---

export interface ServiceChargeDefaultOut {
  service: Service
  /** String with 4 decimals, e.g. "0.0900" (NUMERIC(8,4), needs more precision than Money). */
  pu_rate_per_kg: string
  pu_min: string
  tc_rate_per_kg: string
  tc_min: string
  c16: string
  c79: string
  c90: string
}

export type ServiceChargeDefaultIn = Omit<ServiceChargeDefaultOut, 'service'>

// --- Import (07-excel-import.md §5) ---

export interface ImportCounts {
  hawbs_created: number
  hawbs_updated: number
  hawbs_skipped_in_app: number
  mawbs_created: number
  hawbs_skipped_existing: number
  rows_skipped_blank: number
  inquiries_created: number
  inquiries_skipped_existing: number
  inquiries_skipped_other_year: number
  targets_upserted: number
  customers_created: number
  parties_created: number
  airports_created: number
  products_created: number
  aes_created: number
  issues_recorded: number
}

export interface ImportIssueOut {
  id: number
  source_file: string
  sheet: string
  excel_row: number
  code: string
  message: string
  hawb_no: string | null
  raw: Record<string, string | number | null>
  remarks: string | null
  resolved_at: string | null
  created_at: string
}

export interface ImportErrorRow {
  sheet: string
  row: number
  code: string
  message: string
}

export interface ImportWarningRow {
  sheet: string
  row: number
  code: string
  message: string
}

export interface ImportFixRow {
  sheet: string
  row: number
  field: string
  from: string
  to: string
}

export interface ImportChangeRow {
  hawb_no: string
  field: string
  from: string
  to: string
}

export interface ImportReportOut {
  dry_run: boolean
  detected_year: number | null
  counts: ImportCounts
  checks: Record<string, string>
  errors: ImportErrorRow[]
  warnings: ImportWarningRow[]
  fixes: ImportFixRow[]
  changes: ImportChangeRow[]
}

// --- ADR-024: VIEWER dashboard reports ---

export interface CustomerMixMonth {
  month: string
  active_customers: number
  new_customers: number
  returning_customers: number
}

export interface CustomerMixOut {
  months: CustomerMixMonth[]
  top5_profit_share_pct: string | null
  top10_profit_share_pct: string | null
}

export interface LostReasonRow {
  reason: string
  count: number
  chargeable_kg: string
}

export interface InquiryTrendRow {
  month: string
  inquiries: number
  won: number
  win_rate_pct: string | null
}

export interface QuoteVsActualRow {
  key: string
  won: number
  avg_offered_rate: string
  actual_sell_rate_per_kg: string | null
}

export interface SearchResult {
  type: 'customer' | 'destination' | 'ae'
  id: number
  label: string
}

export interface CustomerMover {
  customer_id: number
  label: string
  prev_revenue: string
  cur_revenue: string
  change: string
  growth_pct: string | null
  cur_profit: string
  shipments: number
  chargeable_kg: string
}

export interface CustomerMoversOut {
  compare: 'pop' | 'yoy'
  current: { from: string; to: string }
  previous: { from: string; to: string }
  gainers: CustomerMover[]
  decliners: CustomerMover[]
}

export interface NotificationOut {
  key: string
  code: string
  category: string
  severity: 'info' | 'warning' | 'critical'
  title: string
  link: string
  seen: boolean
}

export interface NotificationsOut {
  items: NotificationOut[]
  unread_count: number
  categories: string[]
}

/** ADR-042: Admin → Analyst follow-ups. */
export interface FollowUpOut {
  id: number
  hawb_no: string | null
  issue: string
  note: string | null
  resolved_at: string | null
  created_at: string
}
