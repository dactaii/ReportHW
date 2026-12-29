import type {
  AttendanceCode,
  ComputedEmployeePayrollRow,
  EmployeeGender,
  PayrollMonthConfig,
  PayrollMonthSummary,
  PayrollPaymentStatus
} from './payroll-helpers'
import type {
  ChallengePerformanceMetrics,
  ComputedFunnelStats,
  Installment2Status,
  InstallmentDebtSummary,
  InstallmentItem,
  MonthlyRevenueStat,
  RefundMethod,
  RefundPayoutStatus,
  RefundRewardType,
  RevenuePaymentMethod,
  RevenuePaymentPlan,
  RevenueTotalsStat
} from './revenue-helpers'
import type {
  DetailedFunnelMetrics,
  FunnelDrilldownMember,
  FunnelDrilldownStage
} from './funnel-helpers'
import type {
  PaymentConfirmationDirection,
  PaymentConfirmationMethod,
  PaymentConfirmationSource,
  PaymentConfirmationStatus
} from './payment-confirmation-helpers'
import type {
  ChallengeEvaluation,
  ChallengeResolution,
  ChallengeStatus,
  CheckinEligibilityWarning
} from './challenge-helpers'

export type {
  ChallengeEvaluation,
  ChallengeResolution,
  ChallengeStatus,
  CheckinEligibilityWarning,
  PaymentConfirmationDirection,
  PaymentConfirmationMethod,
  PaymentConfirmationSource,
  PaymentConfirmationStatus
}
import type {
  CashflowEntryType,
  CashflowSummary,
  PaymentSource
} from './cashflow-helpers'
import type {
  CategoryFinancialKpis,
  CashDrawerLedgerResult,
  InventoryCategory,
  InventoryPaymentMethod,
  InventoryTxType,
  ProductStockSummary,
  StocktakeStats,
  StocktakeStatus
} from './inventory-helpers'
import type {
  MemberCheckinStatus,
  PackageStatus,
  QuickCheckinStatus,
  ServiceType,
  TimeSlot,
  TrialCheckinStatus
} from './checkin-constants'
import type {
  ComputedMemberStatus,
  EffectiveMemberStatus,
  PaymentMethod
} from './member-helpers'

export type ThemePreference = 'system' | 'light' | 'dark'

export type UserRole = 'admin' | 'receptionist'

export type SupabaseConnectionStatus = 'connected' | 'reconnecting' | 'disconnected'

export interface AuthUserProfile {
  id: string
  email: string
  fullName: string
  role: UserRole
  isActive: boolean
}

export interface AuthSessionState {
  authenticated: boolean
  user: AuthUserProfile | null
  configured: boolean
}

export interface AuthActionResult {
  success: boolean
  session?: AuthSessionState
  offline?: boolean
  errorMessage?: string
}

export interface CoachRecord {
  id: string
  name: string
  isActive: boolean
  displayOrder: number
}

export interface MemberPackageSummary {
  id: string
  memberId: string
  serviceType: ServiceType
  packageType: string
  isUnlimited: boolean
  totalSessions: number | null
  sessionsUsed: number
  remainingSessions: number | null
  startDate: string
  endDate: string | null
  pauseDays: number
  status: PackageStatus
  coachName: string | null
  notes: string | null
  createdAt?: string
  effectiveStatus?: EffectiveMemberStatus
  daysRemaining?: number | null
  isPaused?: boolean
  isExpired: boolean
  isExpiringSoon: boolean
  isLowSessions: boolean
  challengeStatus?: ChallengeStatus | null
  challengeResolution?: ChallengeResolution | null
  challengeCompletedAt?: string | null
  challengeTargetSessions?: number
  challengeCheckinsByDate?: Record<string, number>
}

export interface MemberPackageRecord {
  id: string
  memberId: string
  serviceType: ServiceType
  packageType: string
  isUnlimited: boolean
  totalSessions: number | null
  sessionsUsed: number
  startDate: string
  endDate: string | null
  pauseDays: number
  status: PackageStatus
  coachName: string | null
  notes: string | null
  createdAt: string
  challengeStatus?: ChallengeStatus | null
  challengeResolution?: ChallengeResolution | null
  challengeCompletedAt?: string | null
  challengeTargetSessions?: number
}

export interface MemberProfileRecord {
  id: string
  memberCode: string
  fullName: string
  phone: string | null
  dob: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface MemberSummaryItem extends MemberProfileRecord {
  primaryPackage: MemberPackageRecord | null
  totalPackagesCount: number
  effectiveStatus: EffectiveMemberStatus
  daysRemaining: number | null
  sessionsRemaining: number | null
  isChallengeConversionCandidate: boolean
}

export interface MemberAggregateStats {
  totalMembers: number
  activeCount: number
  expiringSoonCount: number
  expiredCount: number
  pausedCount: number
  challengeCandidatesCount: number
}

export interface MembersListResult {
  members: MemberSummaryItem[]
  stats: MemberAggregateStats
}

export interface MemberDetailResult {
  member: MemberProfileRecord
  primaryPackage: MemberPackageRecord | null
  computedStatus: ComputedMemberStatus
  packages: MemberPackageRecord[]
  recentCheckins: MemberCheckinRecord[]
}

export interface PhoneDuplicateMatch {
  id: string
  memberCode: string
  fullName: string
  phone: string
}

export interface CreateMemberWithPackagePayload {
  fullName: string
  phone?: string
  dob?: string
  notes?: string
  packageType: string
  isUnlimited: boolean
  totalSessions?: number | null
  startDate: string
  endDate?: string | null
  coachName?: string
  paymentMethod?: PaymentMethod
  packageNotes?: string
  packageCategory?: PackageCatalogCategory
}

export interface UpdateMemberProfilePayload {
  fullName?: string
  phone?: string | null
  dob?: string | null
  notes?: string | null
}

export interface RenewOrUpgradePackagePayload {
  memberId: string
  previousPackageId?: string | null
  replacePrevious?: boolean
  packageType: string
  isUnlimited: boolean
  totalSessions?: number | null
  startDate: string
  endDate?: string | null
  coachName?: string
  paymentMethod?: PaymentMethod
  promoNote?: string
  packageCategory?: PackageCatalogCategory
  sourceChallengePackageId?: string | null
  resolveChallengeImmediately?: boolean
}

export interface PauseOrResumePackagePayload {
  packageId: string
  action: 'pause' | 'resume'
  pauseDays?: number
  reason?: string
}

export interface UpdatePackageAdminPayload {
  packageType?: string
  isUnlimited?: boolean
  totalSessions?: number | null
  startDate?: string
  endDate?: string | null
  pauseDays?: number
  status?: PackageStatus
  coachName?: string | null
  notes?: string | null
}

export interface MemberWithActivePackage {
  id: string
  memberCode: string
  fullName: string
  phone: string | null
  dob: string | null
  notes: string | null
  activePackage: MemberPackageSummary | null
}

export interface QuickCreateMemberPayload {
  fullName: string
  phone?: string
  dob?: string
  notes?: string
  serviceType: ServiceType
  packageType: string
  isUnlimited: boolean
  totalSessions?: number | null
  startDate: string
  endDate?: string | null
  coachName?: string
  packageNotes?: string
  packageCategory?: PackageCatalogCategory
  isFreeTrial?: boolean
}

export interface MemberCheckinRecord {
  id: string
  checkinCode: string
  memberId: string
  memberCode: string
  memberName: string
  memberPhone: string | null
  packageId: string | null
  serviceType: ServiceType | null
  packageType: string | null
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime: string | null
  serviceContent: string
  coachName: string
  status: MemberCheckinStatus
  notes: string | null
  isExtraSession?: boolean
  extraSessionReason?: string | null
  createdBy: string | null
  createdByName: string | null
  createdAt: string
}

export interface TrialCheckinRecord {
  id: string
  trialCode: string
  bookingCode: string
  customerName: string
  phone: string | null
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime: string | null
  coachName: string
  status: TrialCheckinStatus
  evaluationNote: string | null
  createdBy: string | null
  createdByName: string | null
  createdAt: string
}

export interface CreateMemberCheckinPayload {
  memberId: string
  packageId?: string | null
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime?: string | null
  serviceContent?: string
  coachName: string
  status: MemberCheckinStatus
  notes?: string
  isExtraSession?: boolean
  extraSessionReason?: string
}

export interface UpdateMemberCheckinPayload {
  checkinDate?: string
  timeSlot?: TimeSlot
  arrivalTime?: string | null
  serviceContent?: string
  coachName?: string
  status?: MemberCheckinStatus
  notes?: string | null
  isExtraSession?: boolean
  extraSessionReason?: string | null
}

export interface CreateTrialCheckinPayload {
  bookingCode?: string
  customerName: string
  phone?: string
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime?: string | null
  coachName: string
  status: TrialCheckinStatus
  evaluationNote?: string
}

export interface UpdateTrialCheckinPayload {
  customerName?: string
  phone?: string | null
  checkinDate?: string
  timeSlot?: TimeSlot
  arrivalTime?: string | null
  coachName?: string
  status?: TrialCheckinStatus
  evaluationNote?: string | null
}

export interface TrialConversionSource {
  id: string
  trialCode: string
  customerName: string
  phone?: string | null
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime?: string | null
  coachName: string
  status: string
  notes?: string | null
}

export interface ConvertTrialToMemberPayload {
  trialCheckinId: string
  mode: 'new_member' | 'existing_member'
  // Fields for mode === 'new_member'
  fullName?: string
  phone?: string
  dob?: string
  notes?: string
  packageType?: string
  packageCategory?: PackageCatalogCategory
  isUnlimited?: boolean
  totalSessions?: number | null
  startDate?: string
  endDate?: string | null
  coachName?: string
  packageNotes?: string
  // Fields for mode === 'existing_member'
  existingMemberId?: string
  existingPackageId?: string | null
  // Shared check-in override fields
  checkinCoachName?: string
  checkinStatus?: QuickCheckinStatus
  checkinNotes?: string
}

export interface ConvertTrialToMemberResult {
  member: MemberWithActivePackage
  memberCheckin: MemberCheckinRecord
  deletedTrialId: string
  warningMessage?: string
}

export interface WeeklyScheduleFilters {
  coachName?: string
  type?: 'all' | 'member' | 'trial'
}

export interface WeeklyScheduleItem {
  kind: 'member' | 'trial'
  id: string
  code: string
  displayName: string
  memberCode?: string
  phone?: string | null
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime: string | null
  coachName: string
  status: MemberCheckinStatus | TrialCheckinStatus
  notes: string | null
  serviceType?: ServiceType | null
  packageType?: string | null
  isExtraSession?: boolean
  extraSessionReason?: string | null
  createdByName: string | null
}

export interface WeeklyScheduleData {
  weekStartDate: string // Monday YYYY-MM-DD
  weekEndDate: string // Sunday YYYY-MM-DD
  days: Array<{
    date: string // YYYY-MM-DD
    weekdayLabel: string // Thứ Hai .. Chủ Nhật
    isToday: boolean
  }>
  slots: Record<TimeSlot, Record<string, WeeklyScheduleItem[]>>
  summary: {
    totalCount: number
    memberCount: number
    trialCount: number
  }
}

export interface MonthlyMatrixCell {
  checkinId: string
  arrivalTime: string | null
  timeSlot: TimeSlot
  coachName: string
  status: MemberCheckinStatus
}

export interface MonthlyMatrixRow {
  memberId: string
  memberCode: string
  fullName: string
  phone: string | null
  serviceSummary: string
  totalSessionsInMonth: number
  days: Record<number, MonthlyMatrixCell[]>
}

export interface MonthlyAttendanceMatrix {
  year: number
  month: number
  daysInMonth: number
  rows: MonthlyMatrixRow[]
  kpis: {
    totalMembers: number
    totalCheckins: number
    avgSessionsPerMember: number
    diligentMembersCount: number // >= 8 sessions
  }
}

export interface CheckinHistoryFilters {
  type?: 'all' | 'member' | 'trial'
  startDate?: string
  endDate?: string
  coachName?: string
  status?: string
  query?: string
}

export interface UnifiedCheckinHistoryItem {
  kind: 'member' | 'trial'
  id: string
  code: string
  customerName: string
  memberCode?: string
  phone: string | null
  packageLabel?: string | null
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime: string | null
  coachName: string
  status: MemberCheckinStatus | TrialCheckinStatus
  notes: string | null
  isExtraSession?: boolean
  extraSessionReason?: string | null
  createdByName: string | null
  createdAt: string
}

export interface CheckinRealtimeEvent {
  table:
    | 'members'
    | 'member_packages'
    | 'member_checkins'
    | 'trial_checkins'
    | 'package_prices'
    | 'payment_confirmations'
  eventType: string
  timestamp: string
}

export interface CashflowRealtimeEvent {
  table: 'cashflow_entries'
  eventType: string
  timestamp: string
}

export type InventoryRealtimeTable =
  | 'inventory_products'
  | 'inventory_transactions'
  | 'water_stocktakes'
  | 'cash_drawer_entries'
  | 'inventory_settings'

export interface InventoryRealtimeEvent {
  table: InventoryRealtimeTable
  eventType: string
  timestamp: string
}

export interface InventoryProductRecord {
  id: string
  name: string
  category: InventoryCategory
  unitLabel: string
  importUnitLabel: string
  unitsPerCase: number
  costPrice: number
  sellPrice: number
  openingStock: number
  lowStockThreshold: number
  isActive: boolean
  displayOrder: number
  updatedAt: string
  createdAt: string
}

export interface InventoryTransactionRecord {
  id: string
  txDate: string // YYYY-MM-DD
  productId: string
  productName: string
  productCategory: InventoryCategory
  unitLabel: string
  importUnitLabel: string
  unitsPerCase: number
  txType: InventoryTxType
  quantity: number
  unitDelta: number
  unitPrice: number
  totalAmount: number
  paymentMethod: InventoryPaymentMethod
  notes: string | null
  createdBy: string | null
  createdByName: string | null
  updatedAt: string
  createdAt: string
}

export interface WaterStocktakeRecord {
  id: string
  checkDate: string // YYYY-MM-DD
  productId: string
  productName: string
  bookQty: number
  actualQty: number
  diffQty: number
  status: StocktakeStatus
  checkerName: string | null
  notes: string | null
  reconciledTxId: string | null
  createdBy: string | null
  createdByName: string | null
  createdAt: string
}

export interface CashDrawerEntryRecord {
  id: string
  entryDate: string // YYYY-MM-DD
  description: string
  cashIn: number
  cashOut: number
  countedCash: number | null
  notes: string | null
  createdBy: string | null
  createdByName: string | null
  updatedAt: string
  createdAt: string
}

export interface InventoryOverviewResult {
  products: ProductStockSummary<InventoryProductRecord>[]
  waterTransactions: InventoryTransactionRecord[]
  gearTransactions: InventoryTransactionRecord[]
  waterKpis: CategoryFinancialKpis
  gearKpis: CategoryFinancialKpis
  stocktakes: WaterStocktakeRecord[]
  stocktakeStats: StocktakeStats
  cashDrawer: CashDrawerLedgerResult<CashDrawerEntryRecord>
}

export interface CreateInventoryTransactionPayload {
  txDate: string
  productId: string
  txType: InventoryTxType
  quantity: number
  unitPrice: number
  paymentMethod: InventoryPaymentMethod
  notes?: string | null
}

export interface CreateBatchInventoryTxInput {
  txDate: string
  txType: 'Bán hàng' | 'Nhập hàng'
  paymentMethod: InventoryPaymentMethod
  notes?: string | null
  items: Array<{
    productId: string
    quantity: number
    unitPrice?: number
  }>
}

export interface UpdateInventoryTransactionPayload {
  txDate?: string
  productId?: string
  txType?: InventoryTxType
  quantity?: number
  unitPrice?: number
  paymentMethod?: InventoryPaymentMethod
  notes?: string | null
}

export interface BatchStocktakeItemPayload {
  productId: string
  actualQty: number
  notes?: string | null
}

export interface CreateBatchStocktakePayload {
  checkDate: string
  checkerName?: string | null
  applyBookAdjustment?: boolean
  items: BatchStocktakeItemPayload[]
}

export interface CreateCashDrawerEntryPayload {
  entryDate: string
  description: string
  cashIn: number
  cashOut: number
  countedCash?: number | null
  notes?: string | null
}

export interface UpdateCashDrawerEntryPayload {
  entryDate?: string
  description?: string
  cashIn?: number
  cashOut?: number
  countedCash?: number | null
  notes?: string | null
}

export interface UpdateInventoryProductAdminPayload {
  costPrice?: number
  sellPrice?: number
  openingStock?: number
  lowStockThreshold?: number
}

export type InventoryExportTab = 'water_tx' | 'gear_tx' | 'stocktakes' | 'cash_drawer'

export interface InventoryCsvImportFilesPayload {
  waterTxCsv?: string
  waterStocktakeCsv?: string
  gearTxCsv?: string
  cashDrawerCsv?: string
}

export interface ParsedInventoryTxCsvRow {
  txDate: string
  productName: string
  category: InventoryCategory
  txType: InventoryTxType
  quantity: number
  unitDelta: number
  unitPrice: number
  totalAmount: number
  paymentMethod: InventoryPaymentMethod
  notes: string | null
}

export interface ParsedStocktakeCsvRow {
  checkDate: string
  productName: string
  bookQty: number
  actualQty: number
  diffQty: number
  status: StocktakeStatus
  checkerName: string | null
  notes: string | null
}

export interface ParsedCashDrawerCsvRow {
  entryDate: string
  description: string
  cashIn: number
  cashOut: number
  countedCash: number | null
  notes: string | null
}

export interface InventoryCsvPreviewResult {
  waterTransactions: ParsedInventoryTxCsvRow[]
  gearTransactions: ParsedInventoryTxCsvRow[]
  stocktakes: ParsedStocktakeCsvRow[]
  cashDrawerEntries: ParsedCashDrawerCsvRow[]
  warnings: string[]
}

export interface InventoryCsvCommitResult {
  success: boolean
  importedWaterTx: number
  importedGearTx: number
  importedStocktakes: number
  importedCashDrawer: number
  warnings: string[]
  errorMessage?: string
}

// ---------------------------------------------------------------------------
// Staff Attendance, Payroll & HR Directory ("Bảng chấm công", v1.7.0)
// ---------------------------------------------------------------------------

export type PayrollRealtimeTable =
  | 'employees'
  | 'attendance_records'
  | 'payroll_month_configs'
  | 'payroll_adjustments'

export interface PayrollRealtimeEvent {
  table: PayrollRealtimeTable
  eventType: string
  timestamp: string
}

export interface EmployeeRecord {
  id: string
  empCode: string
  fullName: string
  dob: string | null
  gender: EmployeeGender | null
  phone: string | null
  address: string | null
  position: string
  baseSalary: number
  hourlyRate: number
  bankName: string | null
  bankAccount: string | null
  bankHolder: string | null
  isActive: boolean
  displayOrder: number
  notes: string | null
  updatedAt: string
  createdAt: string
}

export interface AttendanceRecord {
  id: string
  employeeId: string
  workDate: string // YYYY-MM-DD
  code: AttendanceCode
  notes: string | null
  updatedBy: string | null
  updatedAt: string
}

export interface PayrollAdjustmentRecord {
  id: string
  yearMonth: string // YYYY-MM
  employeeId: string
  salarySnapshot: number | null
  allowance: number
  kpiBonus: number
  holidayBonus: number
  otherBonus: number
  bhxhDeduction: number
  taxDeduction: number
  violationDeduction: number
  advancePayment: number
  paymentStatus: PayrollPaymentStatus
  paidAt: string | null
  notes: string | null
  updatedAt: string
}

export interface PayrollMonthDataResult {
  yearMonth: string
  employees: EmployeeRecord[]
  records: AttendanceRecord[]
  config: PayrollMonthConfig
  adjustments: PayrollAdjustmentRecord[]
  payrollRows: ComputedEmployeePayrollRow[]
  summary: PayrollMonthSummary
}

export interface UpsertAttendanceCellPayload {
  employeeId: string
  workDate: string
  code: AttendanceCode | '' | null
  notes?: string | null
}

export interface BulkFillAttendancePayload {
  yearMonth: string
  action: 'fill_sundays_off' | 'fill_day_x' | 'clear_employee_month'
  employeeId?: string
  workDate?: string
}

export interface UpsertPayrollMonthConfigPayload {
  yearMonth: string
  standardWorkdays: number
  ot1Rate: number
  tc1Rate: number
  tc2Rate: number
  holidayMultiplier: number
  isLocked: boolean
}

export interface UpsertPayrollAdjustmentPayload {
  yearMonth: string
  employeeId: string
  patch: {
    salarySnapshot?: number | null
    allowance?: number
    kpiBonus?: number
    holidayBonus?: number
    otherBonus?: number
    bhxhDeduction?: number
    taxDeduction?: number
    violationDeduction?: number
    advancePayment?: number
    paymentStatus?: PayrollPaymentStatus
    notes?: string | null
  }
}

export interface CreateEmployeePayload {
  empCode?: string
  fullName: string
  dob?: string | null
  gender?: EmployeeGender | null
  phone?: string | null
  address?: string | null
  position: string
  baseSalary: number
  hourlyRate?: number
  bankName?: string | null
  bankAccount?: string | null
  bankHolder?: string | null
  isActive?: boolean
  displayOrder?: number
  notes?: string | null
}

export interface UpdateEmployeePayload {
  empCode?: string
  fullName?: string
  dob?: string | null
  gender?: EmployeeGender | null
  phone?: string | null
  address?: string | null
  position?: string
  baseSalary?: number
  hourlyRate?: number
  bankName?: string | null
  bankAccount?: string | null
  bankHolder?: string | null
  isActive?: boolean
  displayOrder?: number
  notes?: string | null
}

export type PayrollExportScope = 'attendance' | 'payroll' | 'employees'

export interface PayrollCsvImportFilesPayload {
  yearMonth: string
  employeesCsv?: string
  attendanceCsv?: string
  adjustmentsCsv?: string
}

export interface ParsedEmployeeCsvRow {
  empCode: string
  fullName: string
  dob: string | null
  gender: EmployeeGender | null
  phone: string | null
  address: string | null
  position: string
  baseSalary: number
  hourlyRate: number
  bankName: string | null
  bankAccount: string | null
  bankHolder: string | null
  isActive: boolean
  displayOrder: number
  notes: string | null
}

export interface ParsedAttendanceCsvRow {
  empCode: string
  workDate: string
  code: AttendanceCode
}

export interface ParsedPayrollAdjustmentCsvRow {
  empCode: string
  yearMonth: string
  allowance: number
  kpiBonus: number
  holidayBonus: number
  otherBonus: number
  bhxhDeduction: number
  taxDeduction: number
  violationDeduction: number
  advancePayment: number
  notes: string | null
}

export interface PayrollCsvPreviewResult {
  yearMonth: string
  employees: ParsedEmployeeCsvRow[]
  attendanceRecords: ParsedAttendanceCsvRow[]
  adjustments: ParsedPayrollAdjustmentCsvRow[]
  detectedAttendanceLayout?: 'horizontal' | 'transposed' | 'unknown'
  warnings: string[]
}

export interface PayrollCsvCommitResult {
  success: boolean
  importedEmployees: number
  importedAttendance: number
  importedAdjustments: number
  warnings: string[]
  errorMessage?: string
}

// ---------------------------------------------------------------------------
// Revenue, Tuition Orders, Challenge Refunds & Conversion Funnel ("Doanh thu", v1.8.0 — Admin-Only)
// ---------------------------------------------------------------------------

export type RevenueRealtimeTable =
  | 'package_prices'
  | 'revenue_orders'
  | 'refund_vouchers'
  | 'revenue_funnel_stats'
  | 'member_lifecycle_events'

export interface RevenueRealtimeEvent {
  table: RevenueRealtimeTable
  eventType: string
  timestamp: string
}

export type PackageCatalogCategory = 'trial' | 'challenge' | 'official'

export type PackagePriceHistoryAction =
  | 'create'
  | 'update_price'
  | 'update_info'
  | 'archive'
  | 'restore'

export interface PackagePriceRecord {
  id: string
  packageType: string
  serviceType: string
  listedPrice: number
  totalSessions: number | null
  defaultDurationDays: number | null
  isActive: boolean
  displayOrder: number
  category?: PackageCatalogCategory
  isUnlimited?: boolean
  notes?: string | null
  updatedAt: string
}

export interface PackagePriceHistoryRecord {
  id: string
  packageId: string | null
  packageName: string
  oldPrice: number | null
  newPrice: number | null
  action: PackagePriceHistoryAction
  reason: string | null
  changedBy: string | null
  changedByName: string
  changedAt: string
}

export interface CreatePackageCatalogPayload {
  packageType: string
  category: PackageCatalogCategory
  listedPrice: number
  isUnlimited: boolean
  totalSessions: number | null
  defaultDurationDays: number | null
  notes?: string | null
  reason?: string | null
}

export interface UpdatePackageCatalogPayload {
  id: string
  packageType?: string
  category?: PackageCatalogCategory
  listedPrice: number
  isUnlimited?: boolean
  totalSessions: number | null
  defaultDurationDays: number | null
  notes?: string | null
  reason?: string | null
}

export interface TogglePackageActivePayload {
  id: string
  isActive: boolean
  reason?: string | null
}

export type LifecycleStage = 'trial' | 'challenge' | 'official'
export type LifecycleFromStage = 'none' | LifecycleStage
export type LifecycleSourceAction =
  | 'quick_add'
  | 'checkin'
  | 'register'
  | 'renew'
  | 'upgrade'
  | 'revenue_order'
  | 'backfill'

export interface MemberLifecycleEventRecord {
  id: string
  memberId: string | null
  memberName: string
  memberPhone: string | null
  fromStage: LifecycleFromStage | null
  toStage: LifecycleStage
  packageName: string
  sourceAction: LifecycleSourceAction
  eventDate: string
  createdAt: string
}

export interface RevenueOrderRecord {
  id: string
  orderSeq: number | null
  memberId: string | null
  memberCode: string
  memberName: string
  dob: string | null
  phone: string | null
  serviceType: ServiceType
  packageType: string
  isChallenge: boolean
  listedPrice: number
  voucherAmount: number
  finalAmount: number
  paymentDate: string | null
  dataMonth: string // YYYY-MM
  startDate: string | null
  endDate: string | null
  pauseDays: number
  paymentMethod: RevenuePaymentMethod
  paymentPlan: RevenuePaymentPlan
  installmentCount?: number
  installmentSchedule?: InstallmentItem[] | null
  installment1Amount: number
  installment2Amount: number
  installment2DueDate: string | null
  installment2PaidDate: string | null
  installment2Status: Installment2Status
  challengePassed: boolean
  challengeBack: boolean
  refundRewardType: RefundRewardType
  coachName: string | null
  notes: string | null
  linkedPackageId: string | null
  createdBy: string | null
  updatedAt: string
  createdAt: string
}

export interface RefundVoucherRecord {
  id: string
  voucherCode: string
  revenueOrderId: string | null
  enrollmentMonth: string // YYYY-MM
  memberCode: string
  memberName: string
  phone: string | null
  serviceType: string
  refundAmount: number
  refundMethod: RefundMethod
  payoutStatus: RefundPayoutStatus
  refundDate: string | null
  refundMonth: string | null // YYYY-MM
  notes: string | null
  linkedCashflowId: string | null
  createdBy: string | null
  updatedAt: string
  createdAt: string
}

export interface RevenueFunnelRecord {
  yearMonth: string
  messLeadsCount: number
  trialOverride: number | null
  autoTrialCount: number
  notes: string | null
  updatedAt: string | null
  computed: ComputedFunnelStats
  detailed?: DetailedFunnelMetrics
}

export type { DetailedFunnelMetrics, FunnelDrilldownMember, FunnelDrilldownStage }

export interface RevenueOverviewResult {
  yearMonth: string
  prices: PackagePriceRecord[]
  orders: RevenueOrderRecord[]
  refunds: RefundVoucherRecord[]
  monthlyStats: MonthlyRevenueStat[]
  allTimeTotals: RevenueTotalsStat
  selectedMonthStats: MonthlyRevenueStat
  installmentDebt: InstallmentDebtSummary
  installmentDebtOrders: RevenueOrderRecord[]
  challengeMetrics: ChallengePerformanceMetrics
  selectedMonthChallengeMetrics: ChallengePerformanceMetrics
  funnelStats: RevenueFunnelRecord
  coaches: CoachRecord[]
}

export interface CreateRevenueOrderPayload {
  memberId?: string | null
  memberCode?: string
  memberName: string
  dob?: string | null
  phone?: string | null
  packageType: string
  listedPrice: number
  voucherAmount: number
  finalAmount: number
  paymentDate?: string | null
  dataMonth: string
  startDate?: string | null
  endDate?: string | null
  pauseDays?: number
  paymentMethod: RevenuePaymentMethod
  paymentPlan: RevenuePaymentPlan
  installmentCount?: number
  installmentSchedule?: InstallmentItem[] | null
  installment1Amount?: number
  installment2Amount?: number
  installment2DueDate?: string | null
  installment2PaidDate?: string | null
  installment2Status?: Installment2Status
  challengePassed?: boolean
  challengeBack?: boolean
  refundRewardType?: RefundRewardType
  coachName?: string | null
  notes?: string | null
  syncToMembersPackage?: boolean
}

export interface UpdateRevenueOrderPayload {
  memberId?: string | null
  memberCode?: string
  memberName?: string
  dob?: string | null
  phone?: string | null
  packageType?: string
  listedPrice?: number
  voucherAmount?: number
  finalAmount?: number
  paymentDate?: string | null
  dataMonth?: string
  startDate?: string | null
  endDate?: string | null
  pauseDays?: number
  paymentMethod?: RevenuePaymentMethod
  paymentPlan?: RevenuePaymentPlan
  installmentCount?: number
  installmentSchedule?: InstallmentItem[] | null
  installment1Amount?: number
  installment2Amount?: number
  installment2DueDate?: string | null
  installment2PaidDate?: string | null
  installment2Status?: Installment2Status
  challengePassed?: boolean
  challengeBack?: boolean
  refundRewardType?: RefundRewardType
  coachName?: string | null
  notes?: string | null
}

export interface CreateRefundVoucherPayload {
  voucherCode?: string
  revenueOrderId?: string | null
  enrollmentMonth: string
  memberCode: string
  memberName: string
  phone?: string | null
  serviceType?: string
  refundAmount: number
  refundMethod: RefundMethod
  payoutStatus?: RefundPayoutStatus
  refundDate?: string | null
  refundMonth?: string | null
  notes?: string | null
}

export interface UpdateRefundVoucherPayload {
  enrollmentMonth?: string
  memberCode?: string
  memberName?: string
  phone?: string | null
  refundAmount?: number
  refundMethod?: RefundMethod
  payoutStatus?: RefundPayoutStatus
  refundDate?: string | null
  refundMonth?: string | null
  notes?: string | null
}

export interface MarkRefundPaidPayload {
  voucherId: string
  refundDate: string
  notes?: string | null
  syncToCashflow?: boolean
}

export interface UpdatePackagePricePayload {
  id: string
  listedPrice: number
  totalSessions: number | null
  defaultDurationDays: number | null
}

export interface UpsertRevenueFunnelPayload {
  yearMonth: string
  messLeadsCount: number
  trialOverride: number | null
  notes?: string | null
}

export type RevenueExportScope = 'monthly_summary' | 'orders' | 'refunds'

export interface RevenueCsvImportFilesPayload {
  ordersCsv?: string
  refundsCsv?: string
}

export interface ParsedRevenueOrderCsvRow {
  orderSeq: number | null
  memberCode: string
  memberName: string
  dob: string | null
  phone: string | null
  serviceType: ServiceType
  packageType: string
  isChallenge: boolean
  listedPrice: number
  voucherAmount: number
  finalAmount: number
  paymentDate: string | null
  dataMonth: string
  startDate: string | null
  endDate: string | null
  pauseDays: number
  paymentMethod: RevenuePaymentMethod
  paymentPlan: RevenuePaymentPlan
  installmentCount?: number
  installmentSchedule?: InstallmentItem[] | null
  installment1Amount: number
  installment2Amount: number
  installment2DueDate: string | null
  installment2PaidDate: string | null
  installment2Status: Installment2Status
  challengePassed: boolean
  challengeBack: boolean
  refundRewardType: RefundRewardType
  coachName: string | null
  notes: string | null
}

export interface ParsedRefundVoucherCsvRow {
  voucherCode: string
  enrollmentMonth: string
  memberCode: string
  memberName: string
  phone: string | null
  serviceType: string
  refundAmount: number
  refundMethod: RefundMethod
  payoutStatus: RefundPayoutStatus
  refundDate: string | null
  refundMonth: string | null
  notes: string | null
}

export interface RevenueCsvPreviewResult {
  orders: ParsedRevenueOrderCsvRow[]
  refunds: ParsedRefundVoucherCsvRow[]
  warnings: string[]
}

export interface RevenueCsvCommitResult {
  success: boolean
  importedOrders: number
  importedRefunds: number
  linkedMembers: number
  warnings: string[]
  errorMessage?: string
}

// ---------------------------------------------------------------------------
// Closed-Loop Membership Payment Confirmations ("Chờ xác nhận thu", v1.8.5)
// ---------------------------------------------------------------------------

export interface CollectInstallmentPayload {
  orderId: string
  installmentIndex: number // 2, 3, ...
  paidDate: string // YYYY-MM-DD
  amount?: number // optional override if paid differently
  paymentMethod?: RevenuePaymentMethod
  note?: string | null
  syncToCashflow?: boolean
}

export interface PaymentConfirmationRecord {
  id: string
  direction: PaymentConfirmationDirection
  memberId: string | null
  memberCode: string | null
  memberName: string
  memberPhone: string | null
  sourceAction: PaymentConfirmationSource
  packageId: string | null
  memberPackageId: string | null
  packageName: string
  packageStartDate: string | null
  packageEndDate: string | null
  coachName: string | null
  originalPrice: number
  discountAmount: number
  discountReason: string | null
  finalAmount: number
  paymentMethod: PaymentConfirmationMethod
  installmentCount?: number
  installmentFirstAmount?: number | null
  installmentNextDueDate?: string | null
  installmentSchedule?: InstallmentItem[] | null
  installmentFirstMethod?: 'transfer' | 'cash' | 'card' | null
  bankName: string | null
  bankAccount: string | null
  bankAccountHolder: string | null
  note: string | null
  status: PaymentConfirmationStatus
  createdBy: string | null
  createdByName: string | null
  createdAt: string
  confirmedBy: string | null
  confirmedByName: string | null
  confirmedAt: string | null
  rejectionReason: string | null
  revenueRecordId: string | null
  refundVoucherId: string | null
  cashflowRecordId: string | null
  updatedAt: string
}

export interface CreatePaymentConfirmationPayload {
  memberId?: string | null
  memberCode?: string | null
  memberName: string
  memberPhone?: string | null
  sourceAction: PaymentConfirmationSource
  packageId?: string | null
  memberPackageId?: string | null
  packageName: string
  packageStartDate?: string | null
  packageEndDate?: string | null
  coachName?: string | null
  originalPrice: number
  discountAmount: number
  discountReason?: string | null
  finalAmount: number
  paymentMethod: PaymentConfirmationMethod
  installmentCount?: number
  installmentFirstAmount?: number | null
  installmentNextDueDate?: string | null
  installmentSchedule?: InstallmentItem[] | null
  installmentFirstMethod?: 'transfer' | 'cash' | 'card' | null
  note?: string | null
  isFreeTrial?: boolean
}

export interface SubmitChallengeRefundPayload {
  memberPackageId: string
  memberId?: string | null
  memberCode?: string | null
  memberName: string
  memberPhone?: string | null
  packageName: string
  packageStartDate?: string | null
  packageEndDate?: string | null
  refundAmount: number
  paymentMethod: 'transfer' | 'cash'
  bankName?: string | null
  bankAccount?: string | null
  bankAccountHolder?: string | null
  note?: string | null
}

export interface ChallengeNotificationItem {
  packageId: string
  memberId: string
  memberCode: string
  memberName: string
  memberPhone: string | null
  packageType: string
  startDate: string
  endDate: string | null
  validSessions: number
  targetSessions: number
  challengeStatus: ChallengeStatus
  challengeResolution: ChallengeResolution
  challengeCompletedAt: string | null
  memberSummary: MemberSummaryItem
}

export interface ConfirmPaymentRequestPayload {
  requestId: string
  finalAmount?: number
  paymentMethod?: PaymentConfirmationMethod
  installmentFirstAmount?: number | null
  installmentNextDueDate?: string | null
  installmentFirstMethod?: 'transfer' | 'cash' | 'card' | null
  note?: string | null
  transactionDate?: string
}

export interface RejectPaymentRequestPayload {
  requestId: string
  reason?: string | null
}

export interface PaymentConfirmationRealtimeEvent {
  eventType: string
  timestamp: string
  recordId?: string
  direction?: PaymentConfirmationDirection
  status?: PaymentConfirmationStatus
  memberName?: string
  packageName?: string
  finalAmount?: number
  sourceAction?: PaymentConfirmationSource
  memberPackageId?: string | null
  createdBy?: string | null
  createdByName?: string | null
}

export interface CashflowEntryRecord {
  id: string
  entryDate: string // YYYY-MM-DD
  entryType: CashflowEntryType
  description: string
  category: string
  amount: number // exact integer VND > 0
  paymentSource: PaymentSource | string
  notes: string | null
  createdBy: string | null
  createdByName: string | null
  updatedAt: string
  createdAt: string
}

export interface CashflowMonthResult {
  year: number
  month: number
  entries: CashflowEntryRecord[]
  summary: CashflowSummary
  dailyNetMap: Record<string, number>
}

export interface CreateCashflowEntryPayload {
  entryDate: string
  entryType: CashflowEntryType
  description: string
  category?: string
  amount: number
  paymentSource?: PaymentSource | string
  notes?: string | null
}

export interface UpdateCashflowEntryPayload {
  entryDate?: string
  entryType?: CashflowEntryType
  description?: string
  category?: string
  amount?: number
  paymentSource?: PaymentSource | string
  notes?: string | null
}

export interface CashflowCsvImportFile {
  fileName: string
  content: string
}

export interface CashflowCsvPreviewRequest {
  files: CashflowCsvImportFile[]
  fallbackYear?: number
  fallbackMonth?: number
  multiplyBy1000?: boolean
}

export interface ParsedCashflowCsvEntry {
  entryDate: string
  entryType: CashflowEntryType
  description: string
  category: string
  amount: number
  paymentSource: string
  notes: string | null
  sourceFile: string
  isDuplicate: boolean
}

export interface CashflowCsvFileReport {
  fileName: string
  detectedFormat: 'unified' | 'side-by-side' | 'unknown'
  rowCount: number
  incomeCount: number
  expenseCount: number
  suggestMultiplyBy1000: boolean
  needsFallbackMonthYear: boolean
  inferredMonth?: number
  inferredYear?: number
}

export interface CashflowCsvPreviewResult {
  entries: ParsedCashflowCsvEntry[]
  fileReports: CashflowCsvFileReport[]
  totalIncome: number
  totalExpense: number
  netCashflow: number
  incomeCount: number
  expenseCount: number
  duplicateCount: number
  suggestMultiplyBy1000: boolean
  appliedMultiplyBy1000: boolean
  needsFallbackMonthYear: boolean
  warnings: string[]
}

export interface CashflowCsvCommitResult {
  success: boolean
  importedCount: number
  skippedDuplicates: number
  warnings: string[]
  errorMessage?: string
}

export interface LegacyCsvFilesPayload {
  ttkhCsv?: string
  checkinCsv?: string
  trialCsv?: string
}

export interface ParsedLegacyMember {
  memberCode: string
  fullName: string
  phone: string | null
  dob: string | null
  notes: string | null
}

export interface ParsedLegacyPackage {
  memberCode: string
  serviceType: ServiceType
  packageType: string
  isUnlimited: boolean
  totalSessions: number | null
  sessionsUsed: number
  startDate: string
  endDate: string | null
  pauseDays: number
  status: PackageStatus
  coachName: string | null
  notes: string | null
}

export interface ParsedLegacyMemberCheckin {
  checkinCode: string
  memberCode: string
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime: string | null
  serviceContent: string
  coachName: string
  status: MemberCheckinStatus
  notes: string | null
}

export interface ParsedLegacyTrialCheckin {
  trialCode: string
  bookingCode: string
  customerName: string
  phone: string | null
  checkinDate: string
  timeSlot: TimeSlot
  arrivalTime: string | null
  coachName: string
  status: TrialCheckinStatus
  evaluationNote: string | null
}

export interface LegacyCsvPreviewResult {
  members: ParsedLegacyMember[]
  packages: ParsedLegacyPackage[]
  memberCheckins: ParsedLegacyMemberCheckin[]
  trialCheckins: ParsedLegacyTrialCheckin[]
  deduplicatedMemberRows: number
  warnings: string[]
}

export interface LegacyCsvCommitResult {
  success: boolean
  importedMembers: number
  importedPackages: number
  importedMemberCheckins: number
  importedTrialCheckins: number
  warnings: string[]
  errorMessage?: string
}

export interface ServiceActionResult<T = void> {
  success: boolean
  data?: T
  offline?: boolean
  errorMessage?: string
}

export type ModuleId =
  | 'home'
  | 'ads-report'
  | 'checkin-schedule'
  | 'members-packages'
  | 'finance-ledger'
  | 'water-inventory'
  | 'admin-attendance'
  | 'admin-revenue'
  | 'settings'

export type AppointmentStatus = 'Đã hẹn đến tập' | 'Đang cân nhắc' | 'Chưa hẹn'

export type AdMatchMethod = 'marker' | 'ai'

export interface AdMarkerRule {
  id: string
  marker: string // e.g. "❤️", "🧡", "💙", or custom marker like "[AD1]"
  adName: string // Exact Ad name to report, e.g. "Ads 7-Day Challenge - Video 1"
  enabled: boolean // Toggle rule on/off without deleting history
  note?: string // Optional short note (e.g., campaign/creative note)
}

export interface AdMarkerMatchResult {
  matched: boolean
  adName?: string
  matchedMarker?: string
  ruleId?: string
}

export interface AppConfig {
  systemUserToken: string
  pageId: string
  geminiApiKey: string
  geminiModel: string
  googleSheetUrl: string
  worksheetName: string
  adMarkerRules: AdMarkerRule[]
  adsMappingHint: string
  customerSegmentHint: string
  supabaseUrl: string
  supabaseAnonKey: string
  theme: ThemePreference
  minimizeToTray: boolean
  enableAutoUpdate: boolean
  autoUpdateInitialized?: boolean
}

export type AppUpdatePhase =
  | 'idle'
  | 'checking'
  | 'available'
  | 'not-available'
  | 'downloading'
  | 'downloaded'
  | 'error'
  | 'unsupported-portable'
  | 'dev-mode'

export interface AppUpdateStatus {
  phase: AppUpdatePhase
  currentVersion: string
  availableVersion?: string
  releaseDate?: string
  releaseNotes?: string
  releaseUrl: string
  downloadPercent?: number
  transferredBytes?: number
  totalBytes?: number
  bytesPerSecond?: number
  checkedAt?: string
  errorMessage?: string
  isPortable: boolean
  isPackaged: boolean
  autoCheckEnabled: boolean
}

export interface AppUpdateActionResult {
  success: boolean
  status: AppUpdateStatus
  errorMessage?: string
}

export interface ServiceAccountInfo {
  configured: boolean
  clientEmail?: string
  projectId?: string
  filePath?: string
  updatedAt?: string
}

export interface SettingsSnapshot {
  config: AppConfig
  credentials: ServiceAccountInfo
  userDataPath: string
  logsPath: string
  appVersion: string
}

export interface GeminiLeadExtraction {
  nguon_ads: string
  loai_tep_khach: string
  so_dien_thoai: string
  da_hen_den: AppointmentStatus
  chi_tiet_lich_hen: string
  tom_tat: string
}

export interface LeadRow {
  id: string
  updatedTimeIso: string
  thoiGianTuongTac: string
  tenKhachHang: string
  soDienThoai: string
  nguonAds: string
  adMatchMethod?: AdMatchMethod
  matchedMarker?: string
  loaiTepKhach: string
  daHenDen: AppointmentStatus
  chiTietLichHen: string
  tomTat: string
  conversationLink: string
  labels: string[]
  transcript: string
  approved: boolean
  analysisError?: string
}

export interface ScanRequest {
  startDate: string // YYYY-MM-DD in Asia/Ho_Chi_Minh (UTC+7)
  endDate: string // YYYY-MM-DD in Asia/Ho_Chi_Minh (UTC+7)
}

export type ScanPhase =
  | 'precheck'
  | 'meta_auth'
  | 'meta_fetch'
  | 'analyzing'
  | 'completed'
  | 'cancelled'
  | 'error'

export interface ScanProgressEvent {
  phase: ScanPhase
  current: number
  total: number
  message: string
  latestRow?: LeadRow
}

export interface ScanResult {
  status: 'completed' | 'cancelled' | 'offline' | 'error'
  rows: LeadRow[]
  totalFetched: number
  analyzedCount: number
  failedCount: number
  errorMessage?: string
}

export interface SheetsPushResult {
  success: boolean
  appendedCount: number
  spreadsheetId?: string
  worksheetName?: string
  headerCreated?: boolean
  offline?: boolean
  errorMessage?: string
}

export interface CsvExportResult {
  success: boolean
  canceled?: boolean
  filePath?: string
  exportedCount?: number
  errorMessage?: string
}

export interface ConnectivityResult {
  online: boolean
  latencyMs?: number
  checkedAt: string
  errorMessage?: string
}

export type LogLevel = 'info' | 'warn' | 'error'

export interface LogEntry {
  id: string
  timestamp: string
  level: LogLevel
  scope: string
  message: string
}

export interface CredentialsImportResult {
  success: boolean
  credentials?: ServiceAccountInfo
  errorMessage?: string
}

export interface HwDesktopApi {
  getSettings(): Promise<SettingsSnapshot>
  saveConfig(partial: Partial<AppConfig>): Promise<SettingsSnapshot>
  importCredentialsFromPath(filePath: string): Promise<CredentialsImportResult>
  importCredentialsFromJson(rawJson: string, sourceName?: string): Promise<CredentialsImportResult>
  pickAndImportCredentials(): Promise<CredentialsImportResult>
  clearCredentials(): Promise<SettingsSnapshot>
  checkConnectivity(): Promise<ConnectivityResult>
  startScan(request: ScanRequest): Promise<ScanResult>
  cancelActiveJob(): Promise<{ cancelled: boolean }>
  pushToSheets(rows: LeadRow[]): Promise<SheetsPushResult>
  exportCsv(rows: LeadRow[], defaultFilename?: string): Promise<CsvExportResult>
  getRecentLogs(): Promise<LogEntry[]>
  openLogsFolder(): Promise<{ ok: boolean; errorMessage?: string }>
  openUserDataFolder(): Promise<{ ok: boolean; errorMessage?: string }>
  openExternalUrl(url: string): Promise<{ ok: boolean; errorMessage?: string }>
  getUpdateStatus(): Promise<AppUpdateStatus>
  checkForUpdates(options?: { silent?: boolean }): Promise<AppUpdateActionResult>
  downloadUpdate(): Promise<AppUpdateActionResult>
  quitAndInstallUpdate(): Promise<{ ok: boolean; errorMessage?: string }>
  onUpdateStatusChange(callback: (status: AppUpdateStatus) => void): () => void
  onScanProgress(callback: (event: ScanProgressEvent) => void): () => void
  onLogEntry(callback: (entry: LogEntry) => void): () => void
  onNavigate(callback: (moduleId: ModuleId) => void): () => void

  // Supabase Auth & Connection (v1.3.0)
  getAuthSession(): Promise<AuthSessionState>
  signIn(email: string, password: string): Promise<AuthActionResult>
  signOut(): Promise<AuthActionResult>
  updatePassword(newPassword: string): Promise<AuthActionResult>
  testSupabaseConnection(url: string, anonKey: string): Promise<ServiceActionResult>
  getSupabaseConnectionStatus(): Promise<SupabaseConnectionStatus>
  onSupabaseStatusChange(callback: (status: SupabaseConnectionStatus) => void): () => void
  onCheckinRealtimeUpdate(callback: (event: CheckinRealtimeEvent) => void): () => void

  // Check-in Module (v1.3.0)
  listCoaches(): Promise<ServiceActionResult<CoachRecord[]>>
  searchMembersWithActivePackage(query: string): Promise<ServiceActionResult<MemberWithActivePackage[]>>
  quickCreateMember(payload: QuickCreateMemberPayload): Promise<ServiceActionResult<MemberWithActivePackage>>
  createMemberCheckin(payload: CreateMemberCheckinPayload): Promise<ServiceActionResult<MemberCheckinRecord>>
  updateMemberCheckin(id: string, patch: UpdateMemberCheckinPayload): Promise<ServiceActionResult<MemberCheckinRecord>>
  deleteMemberCheckin(id: string): Promise<ServiceActionResult>
  createTrialCheckin(payload: CreateTrialCheckinPayload): Promise<ServiceActionResult<TrialCheckinRecord>>
  updateTrialCheckin(id: string, patch: UpdateTrialCheckinPayload): Promise<ServiceActionResult<TrialCheckinRecord>>
  deleteTrialCheckin(id: string): Promise<ServiceActionResult>
  convertTrialCheckinToMember(
    payload: ConvertTrialToMemberPayload
  ): Promise<ServiceActionResult<ConvertTrialToMemberResult>>
  getWeeklySchedule(weekStartDate: string, filters?: WeeklyScheduleFilters): Promise<ServiceActionResult<WeeklyScheduleData>>
  getMonthlyAttendanceMatrix(year: number, month: number): Promise<ServiceActionResult<MonthlyAttendanceMatrix>>
  listCheckinHistory(filters?: CheckinHistoryFilters): Promise<ServiceActionResult<UnifiedCheckinHistoryItem[]>>
  listRecentCheckins(limit?: number): Promise<ServiceActionResult<UnifiedCheckinHistoryItem[]>>
  exportCheckinsCsv(rows: UnifiedCheckinHistoryItem[], defaultFilename?: string): Promise<CsvExportResult>
  exportMonthlyMatrixCsv(matrix: MonthlyAttendanceMatrix, defaultFilename?: string): Promise<CsvExportResult>

  // Legacy CSV Importer (Admin only, v1.3.0)
  previewLegacyCsvImport(files: LegacyCsvFilesPayload): Promise<ServiceActionResult<LegacyCsvPreviewResult>>
  commitLegacyCsvImport(preview: LegacyCsvPreviewResult): Promise<LegacyCsvCommitResult>

  // Members & Packages Module (v1.4.0)
  listMembersWithSummary(): Promise<ServiceActionResult<MembersListResult>>
  getMemberDetail(memberId: string): Promise<ServiceActionResult<MemberDetailResult>>
  checkPhoneDuplicate(
    phone: string,
    excludeMemberId?: string
  ): Promise<ServiceActionResult<PhoneDuplicateMatch[]>>
  createMemberWithPackage(
    payload: CreateMemberWithPackagePayload
  ): Promise<ServiceActionResult<MemberSummaryItem>>
  updateMemberProfile(
    memberId: string,
    patch: UpdateMemberProfilePayload
  ): Promise<ServiceActionResult<MemberSummaryItem>>
  renewOrUpgradePackage(
    payload: RenewOrUpgradePackagePayload
  ): Promise<ServiceActionResult<MemberPackageRecord>>
  pauseOrResumePackage(
    payload: PauseOrResumePackagePayload
  ): Promise<ServiceActionResult<MemberPackageRecord>>
  updatePackageAdmin(
    packageId: string,
    patch: UpdatePackageAdminPayload
  ): Promise<ServiceActionResult<MemberPackageRecord>>
  deletePackageAdmin(packageId: string): Promise<ServiceActionResult>
  deleteMemberAdmin(memberId: string): Promise<ServiceActionResult>
  exportMembersCsv(rows: MemberSummaryItem[], defaultFilename?: string): Promise<CsvExportResult>

  // Cashbook / Expenses & Income Module ("Chi và thu", v1.5.0)
  onCashflowRealtimeUpdate(callback: (event: CashflowRealtimeEvent) => void): () => void
  listCashflowMonth(params: {
    year: number
    month: number
    sortOrder?: 'desc' | 'asc'
  }): Promise<ServiceActionResult<CashflowMonthResult>>
  createCashflowEntry(
    payload: CreateCashflowEntryPayload
  ): Promise<ServiceActionResult<CashflowEntryRecord>>
  updateCashflowEntry(
    id: string,
    patch: UpdateCashflowEntryPayload
  ): Promise<ServiceActionResult<CashflowEntryRecord>>
  deleteCashflowEntry(id: string): Promise<ServiceActionResult>
  exportCashflowCsv(
    entries: CashflowEntryRecord[],
    dailyNetMap: Record<string, number>,
    defaultFilename?: string
  ): Promise<CsvExportResult>
  previewCashflowCsvImport(
    request: CashflowCsvPreviewRequest
  ): Promise<ServiceActionResult<CashflowCsvPreviewResult>>
  commitCashflowCsvImport(
    entries: ParsedCashflowCsvEntry[],
    options?: { skipDuplicates?: boolean }
  ): Promise<CashflowCsvCommitResult>

  // Water, Gear Inventory & Cash Drawer Module ("Kiểm kê nước", v1.6.0)
  onInventoryRealtimeUpdate(callback: (event: InventoryRealtimeEvent) => void): () => void
  getInventoryOverview(params?: {
    dateRange?: { from?: string; to?: string }
  }): Promise<ServiceActionResult<InventoryOverviewResult>>
  createInventoryTransaction(
    payload: CreateInventoryTransactionPayload
  ): Promise<ServiceActionResult<InventoryTransactionRecord>>
  createBatchInventoryTransactions(
    payload: CreateBatchInventoryTxInput
  ): Promise<ServiceActionResult<InventoryTransactionRecord[]>>
  updateInventoryTransaction(
    id: string,
    patch: UpdateInventoryTransactionPayload
  ): Promise<ServiceActionResult<InventoryTransactionRecord>>
  deleteInventoryTransaction(id: string): Promise<ServiceActionResult>
  createBatchStocktake(
    payload: CreateBatchStocktakePayload
  ): Promise<ServiceActionResult<WaterStocktakeRecord[]>>
  deleteStocktake(id: string): Promise<ServiceActionResult>
  createCashDrawerEntry(
    payload: CreateCashDrawerEntryPayload
  ): Promise<ServiceActionResult<CashDrawerEntryRecord>>
  updateCashDrawerEntry(
    id: string,
    patch: UpdateCashDrawerEntryPayload
  ): Promise<ServiceActionResult<CashDrawerEntryRecord>>
  deleteCashDrawerEntry(id: string): Promise<ServiceActionResult>
  updateInventoryProductAdmin(
    productId: string,
    patch: UpdateInventoryProductAdminPayload
  ): Promise<ServiceActionResult<InventoryProductRecord>>
  updateOpeningCashAdmin(openingBalance: number): Promise<ServiceActionResult<number>>
  exportInventoryCsv(params: {
    tab: InventoryExportTab
    overview: InventoryOverviewResult
    defaultFilename?: string
  }): Promise<CsvExportResult>
  previewInventoryCsvImport(
    files: InventoryCsvImportFilesPayload
  ): Promise<ServiceActionResult<InventoryCsvPreviewResult>>
  commitInventoryCsvImport(preview: InventoryCsvPreviewResult): Promise<InventoryCsvCommitResult>

  // Staff Attendance, Payroll & HR Directory ("Bảng chấm công", v1.7.0 — Admin-Only)
  onPayrollRealtimeUpdate(callback: (event: PayrollRealtimeEvent) => void): () => void
  getPayrollMonthData(params: {
    yearMonth: string
  }): Promise<ServiceActionResult<PayrollMonthDataResult>>
  upsertAttendanceCell(
    payload: UpsertAttendanceCellPayload
  ): Promise<ServiceActionResult<{ deleted?: boolean; record?: AttendanceRecord }>>
  bulkFillAttendance(
    payload: BulkFillAttendancePayload
  ): Promise<ServiceActionResult<{ affectedCount: number }>>
  upsertPayrollMonthConfig(
    payload: UpsertPayrollMonthConfigPayload
  ): Promise<ServiceActionResult<PayrollMonthConfig>>
  upsertPayrollAdjustment(
    payload: UpsertPayrollAdjustmentPayload
  ): Promise<ServiceActionResult<PayrollAdjustmentRecord>>
  markAllPayrollPaid(params: {
    yearMonth: string
    employeeIds: string[]
  }): Promise<ServiceActionResult<{ updatedCount: number }>>
  createEmployee(payload: CreateEmployeePayload): Promise<ServiceActionResult<EmployeeRecord>>
  updateEmployee(
    id: string,
    patch: UpdateEmployeePayload
  ): Promise<ServiceActionResult<EmployeeRecord>>
  toggleEmployeeActive(
    id: string,
    isActive: boolean
  ): Promise<ServiceActionResult<EmployeeRecord>>
  deleteEmployee(id: string): Promise<ServiceActionResult>
  getNextEmployeeCode(): Promise<ServiceActionResult<string>>
  exportPayrollCsv(params: {
    yearMonth: string
    scope: PayrollExportScope
    defaultFilename?: string
  }): Promise<CsvExportResult>
  previewPayrollCsvImport(
    files: PayrollCsvImportFilesPayload
  ): Promise<ServiceActionResult<PayrollCsvPreviewResult>>
  commitPayrollCsvImport(preview: PayrollCsvPreviewResult): Promise<PayrollCsvCommitResult>

  // Revenue, Tuition Orders, Challenge Refunds & Funnel ("Doanh thu", v1.8.0 — Admin-Only)
  onRevenueRealtimeUpdate(callback: (event: RevenueRealtimeEvent) => void): () => void
  getRevenueOverview(params: {
    yearMonth: string
  }): Promise<ServiceActionResult<RevenueOverviewResult>>
  createRevenueOrder(
    payload: CreateRevenueOrderPayload
  ): Promise<ServiceActionResult<{ order: RevenueOrderRecord; createdVoucher?: RefundVoucherRecord }>>
  updateRevenueOrder(
    id: string,
    patch: UpdateRevenueOrderPayload
  ): Promise<ServiceActionResult<{ order: RevenueOrderRecord; createdVoucher?: RefundVoucherRecord }>>
  deleteRevenueOrder(id: string): Promise<ServiceActionResult>
  markInstallment2Paid(params: {
    orderId: string
    paidDate: string
  }): Promise<ServiceActionResult<RevenueOrderRecord>>
  collectOrderInstallment(
    payload: CollectInstallmentPayload
  ): Promise<ServiceActionResult<RevenueOrderRecord>>
  createRefundVoucher(
    payload: CreateRefundVoucherPayload
  ): Promise<ServiceActionResult<RefundVoucherRecord>>
  updateRefundVoucher(
    id: string,
    patch: UpdateRefundVoucherPayload
  ): Promise<ServiceActionResult<RefundVoucherRecord>>
  deleteRefundVoucher(id: string): Promise<ServiceActionResult>
  markRefundPaid(
    payload: MarkRefundPaidPayload
  ): Promise<ServiceActionResult<RefundVoucherRecord>>
  updatePackagePrice(
    payload: UpdatePackagePricePayload
  ): Promise<ServiceActionResult<PackagePriceRecord>>
  upsertRevenueFunnelStats(
    payload: UpsertRevenueFunnelPayload
  ): Promise<ServiceActionResult<RevenueFunnelRecord>>
  exportRevenueCsv(params: {
    yearMonth: string
    scope: RevenueExportScope
    defaultFilename?: string
  }): Promise<CsvExportResult>
  previewRevenueCsvImport(
    files: RevenueCsvImportFilesPayload
  ): Promise<ServiceActionResult<RevenueCsvPreviewResult>>
  commitRevenueCsvImport(preview: RevenueCsvPreviewResult): Promise<RevenueCsvCommitResult>

  // Closed-Loop Membership Payment Confirmations (v1.8.5)
  onPaymentConfirmationRealtimeUpdate(
    callback: (event: PaymentConfirmationRealtimeEvent) => void
  ): () => void
  listPackagePrices(): Promise<ServiceActionResult<PackagePriceRecord[]>>
  createPaymentConfirmation(
    payload: CreatePaymentConfirmationPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord | null>>
  listPaymentConfirmations(params?: {
    status?: PaymentConfirmationStatus | 'all'
    limit?: number
  }): Promise<ServiceActionResult<PaymentConfirmationRecord[]>>
  getPendingPaymentCount(): Promise<ServiceActionResult<number>>
  confirmPaymentRequest(
    payload: ConfirmPaymentRequestPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord>>
  rejectPaymentRequest(
    payload: RejectPaymentRequestPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord>>

  // Challenge Lifecycle Notifications & Refund Submissions (v1.8.7)
  listChallengeNotifications(): Promise<ServiceActionResult<ChallengeNotificationItem[]>>
  submitChallengeRefundRequest(
    payload: SubmitChallengeRefundPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord>>

  // Safe Package & Price Catalog Manager (v1.8.6 — Snapshot-Isolated, Admin Write / Active Read)
  listPackageCatalog(params?: {
    includeInactive?: boolean
  }): Promise<ServiceActionResult<PackagePriceRecord[]>>
  createPackageCatalogItem(
    payload: CreatePackageCatalogPayload
  ): Promise<ServiceActionResult<PackagePriceRecord>>
  updatePackageCatalogItem(
    payload: UpdatePackageCatalogPayload
  ): Promise<ServiceActionResult<PackagePriceRecord>>
  togglePackageCatalogActive(
    payload: TogglePackageActivePayload
  ): Promise<ServiceActionResult<PackagePriceRecord>>
  listPackagePriceHistory(
    limit?: number
  ): Promise<ServiceActionResult<PackagePriceHistoryRecord[]>>
}
