import { addMonthsToYmd, getVnTodayDateString } from './checkin-constants'
import { diffCalendarDaysYmd } from './member-helpers'

export type RevenuePaymentMethod = 'Chuyển khoản' | 'Tiền mặt' | 'Khác'
export type RevenuePaymentPlan = 'Thanh toán đủ' | 'Trả theo đợt' | 'Thanh toán 2 đợt'
export type Installment2Status = 'Không có' | 'Chưa thu' | 'Đã thu'
export type RefundRewardType = 'Không' | 'Hoàn tiền' | 'TESTI' | 'VOUCHER'
export type RefundMethod = 'Hoàn tiền' | 'TESTI'
export type RefundPayoutStatus = 'Chờ chi' | 'Đã chi'

export interface InstallmentItem {
  index: number // 1-based: 1, 2, 3, ...
  amount: number // VND integer
  dueDate: string | null // YYYY-MM-DD
  paidDate: string | null // YYYY-MM-DD
  status: 'Đã thu' | 'Chưa thu'
  paymentMethod?: RevenuePaymentMethod
  note?: string | null
}

export type InstallmentUrgency =
  | 'overdue'
  | 'due_today'
  | 'due_soon'
  | 'upcoming'
  | 'no_date'
  | 'completed'

export interface OrderInstallmentSummary {
  items: InstallmentItem[]
  totalCount: number
  paidCount: number
  paidAmount: number
  remainingAmount: number
  nextUnpaid: InstallmentItem | null
  daysUntilNextDue: number | null // negative = overdue, 0 = today, positive = days left
  urgency: InstallmentUrgency
}

export function isInstallmentPaymentPlan(plan?: string | null): boolean {
  return plan === 'Trả theo đợt' || plan === 'Thanh toán 2 đợt'
}

export function buildInstallmentSchedule(input: {
  totalAmount: number
  installmentCount: number
  firstAmount?: number
  firstPaidDate?: string | null
  nextDueDate?: string | null
  firstMethod?: RevenuePaymentMethod
  markFirstPaid?: boolean
}): InstallmentItem[] {
  const total = Math.max(0, Math.round(Number(input.totalAmount) || 0))
  const count = Math.max(2, Math.min(12, Math.round(Number(input.installmentCount) || 2)))

  const hasCustomFirst =
    input.firstAmount !== undefined &&
    input.firstAmount !== null &&
    Number.isFinite(Number(input.firstAmount)) &&
    Math.round(Number(input.firstAmount)) > 0 &&
    Math.round(Number(input.firstAmount)) < total

  const firstAmt = hasCustomFirst
    ? Math.round(Number(input.firstAmount))
    : Math.round(total / count)

  const remaining = Math.max(0, total - firstAmt)
  const restCount = count - 1
  const baseRestAmt = restCount > 0 ? Math.floor(remaining / restCount) : 0
  let distributed = 0

  const firstDate = input.firstPaidDate?.trim() || null
  const nextDue =
    input.nextDueDate?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(input.nextDueDate.trim())
      ? input.nextDueDate.trim()
      : null
  const markFirstPaid = input.markFirstPaid !== false

  const items: InstallmentItem[] = [
    {
      index: 1,
      amount: firstAmt,
      dueDate: firstDate,
      paidDate: markFirstPaid ? firstDate : null,
      status: markFirstPaid ? 'Đã thu' : 'Chưa thu',
      paymentMethod: input.firstMethod ?? 'Chuyển khoản',
      note: null
    }
  ]

  for (let i = 2; i <= count; i++) {
    const isLast = i === count
    const amt = isLast ? Math.max(0, remaining - distributed) : baseRestAmt
    distributed += amt

    let dueDate: string | null = null
    if (nextDue) {
      dueDate = i === 2 ? nextDue : addMonthsToYmd(nextDue, i - 2)
    }

    items.push({
      index: i,
      amount: amt,
      dueDate,
      paidDate: null,
      status: amt <= 0 ? 'Đã thu' : 'Chưa thu',
      note: null
    })
  }

  return items
}

export function normalizeOrderInstallments(order: {
  finalAmount: number
  paymentPlan?: string | null
  paymentDate?: string | null
  paymentMethod?: RevenuePaymentMethod
  installmentCount?: number | null
  installmentSchedule?: InstallmentItem[] | null
  installment1Amount?: number
  installment2Amount?: number
  installment2DueDate?: string | null
  installment2PaidDate?: string | null
  installment2Status?: Installment2Status | string
}): InstallmentItem[] {
  if (Array.isArray(order.installmentSchedule) && order.installmentSchedule.length > 0) {
    return [...order.installmentSchedule]
      .map((item, idx) => ({
        index: Number.isFinite(Number(item.index)) && Number(item.index) >= 1 ? Math.round(Number(item.index)) : idx + 1,
        amount: Math.max(0, Math.round(Number(item.amount) || 0)),
        dueDate: item.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(item.dueDate).trim())
          ? String(item.dueDate).trim()
          : null,
        paidDate: item.paidDate && /^\d{4}-\d{2}-\d{2}$/.test(String(item.paidDate).trim())
          ? String(item.paidDate).trim()
          : null,
        status: (item.status === 'Đã thu' ? 'Đã thu' : 'Chưa thu') as 'Đã thu' | 'Chưa thu',
        paymentMethod: item.paymentMethod,
        note: item.note ?? null
      }))
      .sort((a, b) => a.index - b.index)
  }

  const inst2Amt = Math.max(0, Math.round(Number(order.installment2Amount) || 0))
  const isInst = isInstallmentPaymentPlan(order.paymentPlan) || inst2Amt > 0 || order.installment2Status === 'Chưa thu'
  if (!isInst) return []

  const total = Math.max(0, Math.round(Number(order.finalAmount) || 0))
  const inst1Amt = Math.max(
    0,
    Math.round(Number(order.installment1Amount) || Math.max(0, total - inst2Amt))
  )
  const resolvedInst2Amt = inst2Amt > 0 ? inst2Amt : Math.max(0, total - inst1Amt)
  const inst2Paid = order.installment2Status === 'Đã thu'

  return [
    {
      index: 1,
      amount: inst1Amt,
      dueDate: order.paymentDate || null,
      paidDate: order.paymentDate || null,
      status: 'Đã thu',
      paymentMethod: order.paymentMethod,
      note: null
    },
    {
      index: 2,
      amount: resolvedInst2Amt,
      dueDate: order.installment2DueDate || null,
      paidDate: inst2Paid ? (order.installment2PaidDate || null) : null,
      status: inst2Paid ? 'Đã thu' : 'Chưa thu',
      note: null
    }
  ]
}

export function summarizeOrderInstallments(
  order: {
    finalAmount: number
    paymentPlan?: string | null
    paymentDate?: string | null
    paymentMethod?: RevenuePaymentMethod
    installmentCount?: number | null
    installmentSchedule?: InstallmentItem[] | null
    installment1Amount?: number
    installment2Amount?: number
    installment2DueDate?: string | null
    installment2PaidDate?: string | null
    installment2Status?: Installment2Status | string
  },
  todayYmd: string = getVnTodayDateString()
): OrderInstallmentSummary {
  const items = normalizeOrderInstallments(order)
  let paidCount = 0
  let paidAmount = 0
  let remainingAmount = 0
  const unpaid: InstallmentItem[] = []

  for (const item of items) {
    if (item.status === 'Đã thu') {
      paidCount += 1
      paidAmount += item.amount
    } else {
      remainingAmount += item.amount
      unpaid.push(item)
    }
  }

  unpaid.sort((a, b) => {
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate)
    if (a.dueDate) return -1
    if (b.dueDate) return 1
    return a.index - b.index
  })

  const nextUnpaid = unpaid[0] ?? null
  let daysUntilNextDue: number | null = null
  let urgency: InstallmentUrgency = 'completed'

  if (nextUnpaid) {
    if (nextUnpaid.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(nextUnpaid.dueDate)) {
      daysUntilNextDue = diffCalendarDaysYmd(todayYmd, nextUnpaid.dueDate)
      if (daysUntilNextDue < 0) {
        urgency = 'overdue'
      } else if (daysUntilNextDue === 0) {
        urgency = 'due_today'
      } else if (daysUntilNextDue <= 7) {
        urgency = 'due_soon'
      } else {
        urgency = 'upcoming'
      }
    } else {
      urgency = 'no_date'
    }
  }

  return {
    items,
    totalCount: items.length,
    paidCount,
    paidAmount,
    remainingAmount,
    nextUnpaid,
    daysUntilNextDue,
    urgency
  }
}

export const REVENUE_PAYMENT_METHODS: readonly RevenuePaymentMethod[] = [
  'Chuyển khoản',
  'Tiền mặt',
  'Khác'
] as const

export const REVENUE_PAYMENT_PLANS: readonly RevenuePaymentPlan[] = [
  'Thanh toán đủ',
  'Trả theo đợt',
  'Thanh toán 2 đợt'
] as const

export const INSTALLMENT2_STATUSES: readonly Installment2Status[] = [
  'Không có',
  'Chưa thu',
  'Đã thu'
] as const

export const REFUND_REWARD_TYPES: readonly RefundRewardType[] = [
  'Không',
  'Hoàn tiền',
  'TESTI',
  'VOUCHER'
] as const

export const REFUND_METHODS: readonly RefundMethod[] = ['Hoàn tiền', 'TESTI'] as const

export const REFUND_PAYOUT_STATUSES: readonly RefundPayoutStatus[] = [
  'Chờ chi',
  'Đã chi'
] as const

export const OFFICIAL_REVENUE_PACKAGES = [
  '1 tháng',
  '3 tháng',
  '6 tháng',
  'Challenge',
  '8 buổi',
  '12 buổi',
  '36 buổi'
] as const

export interface DefaultPackagePriceSeed {
  packageType: (typeof OFFICIAL_REVENUE_PACKAGES)[number]
  serviceType: 'MEMBER'
  listedPrice: number
  totalSessions: number | null
  defaultDurationDays: number | null
  displayOrder: number
}

export const DEFAULT_PACKAGE_PRICES: readonly DefaultPackagePriceSeed[] = [
  {
    packageType: '1 tháng',
    serviceType: 'MEMBER',
    listedPrice: 2_000_000,
    totalSessions: null,
    defaultDurationDays: 30,
    displayOrder: 1
  },
  {
    packageType: '3 tháng',
    serviceType: 'MEMBER',
    listedPrice: 7_200_000,
    totalSessions: null,
    defaultDurationDays: 90,
    displayOrder: 2
  },
  {
    packageType: '6 tháng',
    serviceType: 'MEMBER',
    listedPrice: 8_600_000,
    totalSessions: null,
    defaultDurationDays: 180,
    displayOrder: 3
  },
  {
    packageType: 'Challenge',
    serviceType: 'MEMBER',
    listedPrice: 1_000_000,
    totalSessions: 7,
    defaultDurationDays: 14,
    displayOrder: 4
  },
  {
    packageType: '8 buổi',
    serviceType: 'MEMBER',
    listedPrice: 3_200_000,
    totalSessions: 8,
    defaultDurationDays: null,
    displayOrder: 5
  },
  {
    packageType: '12 buổi',
    serviceType: 'MEMBER',
    listedPrice: 3_600_000,
    totalSessions: 12,
    defaultDurationDays: null,
    displayOrder: 6
  },
  {
    packageType: '36 buổi',
    serviceType: 'MEMBER',
    listedPrice: 9_000_000,
    totalSessions: 36,
    defaultDurationDays: null,
    displayOrder: 7
  }
] as const

/**
 * Converts Excel serial date numbers (e.g. 46325 -> '2026-10-30', 46350 -> '2026-11-24')
 * using the standard Excel 1900 epoch (1899-12-30 UTC).
 */
export function excelSerialToIsoDate(serial: number | string | null | undefined): string | null {
  if (serial === null || serial === undefined) return null
  const num = typeof serial === 'number' ? serial : Number(String(serial).trim())
  if (!Number.isFinite(num)) return null
  const intDays = Math.floor(num)
  // Guard against years like 1995 or tiny numbers: valid Excel dates ~1954-2119
  if (intDays < 20000 || intDays > 80000) return null

  const epochUtc = Date.UTC(1899, 11, 30)
  const target = new Date(epochUtc + intDays * 86_400_000)
  const y = target.getUTCFullYear()
  const m = String(target.getUTCMonth() + 1).padStart(2, '0')
  const d = String(target.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Normalizes various month/date formats into canonical 'YYYY-MM':
 * - 'T11/2026', 'T7/2026', 't07/2026' -> '2026-11', '2026-07'
 * - '11/2026', '7-2026' -> '2026-11', '2026-07'
 * - '2026-11', '2026-11-10', '2026/11' -> '2026-11'
 * - '10/11/2026' (DD/MM/YYYY) -> '2026-11'
 */
export function toYearMonth(raw: string | null | undefined): string {
  if (!raw) return ''
  const s = raw.trim()
  if (!s) return ''

  // Already YYYY-MM or YYYY-MM-DD or YYYY/MM
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?$/)
  if (isoMatch) {
    const y = Number(isoMatch[1])
    const m = Number(isoMatch[2])
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
      return `${y}-${String(m).padStart(2, '0')}`
    }
  }

  // Vietnamese 'T11/2026', 'T7/2026', 'Tháng 11/2026', '11/2026'
  const viMatch = s.match(/^(?:t(?:h[aá]ng)?\s*)?(\d{1,2})\s*[-/]\s*(\d{4})$/i)
  if (viMatch) {
    const m = Number(viMatch[1])
    const y = Number(viMatch[2])
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
      return `${y}-${String(m).padStart(2, '0')}`
    }
  }

  // DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/)
  if (dmyMatch) {
    const m = Number(dmyMatch[2])
    const y = Number(dmyMatch[3])
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
      return `${y}-${String(m).padStart(2, '0')}`
    }
  }

  return ''
}

/**
 * Formats canonical 'YYYY-MM' (e.g. '2026-11', '2026-07') to Vietnamese 'T11/2026', 'T7/2026'.
 */
export function formatYearMonthVi(yearMonth: string | null | undefined): string {
  if (!yearMonth) return ''
  const norm = toYearMonth(yearMonth)
  if (!norm) return yearMonth
  const [y, m] = norm.split('-')
  return `T${Number(m)}/${y}`
}

/**
 * Normalizes uppercase/punctuated sheet package labels into canonical HW Manager names:
 * - '3 THÁNG' -> '3 tháng'
 * - '1 THÁNG.' -> '1 tháng'
 * - '6 THÁNG' -> '6 tháng'
 * - 'CHALLENGE' -> 'Challenge'
 * - '8 BUỔI' -> '8 buổi'
 * - '12 BUỔI' / '12 BUỔI MB' -> '12 buổi'
 * - '36 BUỔI' / '36 BUỔI.' -> '36 buổi'
 * - Preserves legacy '6 buổi' if present.
 */
export function normalizeRevenuePackageType(raw: string | null | undefined): string {
  if (!raw) return ''
  const trimmed = raw.trim()
  if (!trimmed) return ''

  const ascii = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[.,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (ascii.includes('challenge') || ascii.includes('thu thach')) {
    return 'Challenge'
  }

  const monthMatch = ascii.match(/\b(\d+)\s*thang\b/)
  if (monthMatch) {
    const count = Number(monthMatch[1])
    if (count === 1) return '1 tháng'
    if (count === 3) return '3 tháng'
    if (count === 6) return '6 tháng'
    return `${count} tháng`
  }

  const sessionMatch = ascii.match(/\b(\d+)\s*buoi\b/)
  if (sessionMatch) {
    const count = Number(sessionMatch[1])
    if (count === 6) return '6 buổi'
    if (count === 8) return '8 buổi'
    if (count === 12) return '12 buổi'
    if (count === 36) return '36 buổi'
    return `${count} buổi`
  }

  return trimmed.replace(/\.+$/, '').trim()
}

export function isChallengeRevenueOrder(order: {
  packageType?: string | null
  isChallenge?: boolean
}): boolean {
  if (order.packageType) {
    return normalizeRevenuePackageType(order.packageType).toLowerCase() === 'challenge'
  }
  return Boolean(order.isChallenge)
}

export function formatRevenueVnd(amount: number | null | undefined): string {
  const n = Math.round(Number(amount) || 0)
  return `${n.toLocaleString('vi-VN')} ₫`
}

export function formatRevenueVndNoSymbol(amount: number | null | undefined): string {
  const n = Math.round(Number(amount) || 0)
  return n.toLocaleString('vi-VN')
}

export interface RevenueOrderLike {
  id?: string
  memberCode: string
  serviceType: string
  packageType: string
  isChallenge?: boolean
  listedPrice?: number
  voucherAmount: number
  finalAmount: number
  dataMonth: string
  paymentPlan?: RevenuePaymentPlan | string
  installmentCount?: number | null
  installmentSchedule?: InstallmentItem[] | null
  installment1Amount?: number
  installment2Amount?: number
  installment2Status?: Installment2Status | string
  challengePassed?: boolean
  challengeBack?: boolean
  refundRewardType?: RefundRewardType | string
}

export interface RefundVoucherLike {
  id?: string
  voucherCode?: string
  enrollmentMonth: string
  refundAmount: number
  refundMethod?: RefundMethod | string
  payoutStatus: RefundPayoutStatus | string
  refundDate?: string | null
  refundMonth?: string | null
}

export interface MonthlyRevenueStat {
  yearMonth: string
  monthLabel: string // e.g. 'T11/2026'
  orderCount: number
  memberCount: number
  ptLegacyCount: number
  challengeCount: number
  totalVoucher: number
  commissionRevenue: number // DT Hoa hồng = SUM(finalAmount)
  refundPaidCost: number // Chi phí hoàn tiền = SUM(Đã chi in refund_month)
  refundPendingCost: number // Chờ chi
  netRevenue: number // DT Thực nhận = commissionRevenue - refundPaidCost
  avgRevenuePerOrder: number // DT TB / HV = round(netRevenue / orderCount)
  revenueSharePct: number // % of total net revenue
}

export interface RevenueTotalsStat {
  orderCount: number
  memberCount: number
  ptLegacyCount: number
  challengeCount: number
  totalVoucher: number
  commissionRevenue: number
  refundPaidCost: number
  refundPendingCost: number
  netRevenue: number
  avgRevenuePerOrder: number
}

export interface InstallmentDebtSummary {
  unpaidInstallmentCount: number
  unpaidInstallmentTotal: number
}

export interface ChallengePerformanceMetrics {
  totalChallenges: number
  passedCount: number
  passRatePct: number
  refundedCashCount: number
  convertedToVoucherCount: number
  upgradedToMemberCount: number
}

export interface ComputedRevenueAnalytics {
  months: MonthlyRevenueStat[]
  totals: RevenueTotalsStat
  installmentDebt: InstallmentDebtSummary
  challengeMetrics: ChallengePerformanceMetrics
}

export function computeChallengePerformance(
  orders: ReadonlyArray<RevenueOrderLike>,
  allOrdersForUpgradeLookup?: ReadonlyArray<RevenueOrderLike>
): ChallengePerformanceMetrics {
  const lookupOrders = allOrdersForUpgradeLookup ?? orders
  const challengeOrders = orders.filter((o) => isChallengeRevenueOrder(o))
  const totalChallenges = challengeOrders.length
  const passedCount = challengeOrders.filter((o) => Boolean(o.challengePassed)).length
  const passRatePct =
    totalChallenges > 0 ? Math.round((passedCount / totalChallenges) * 1000) / 10 : 0

  const refundedCashCount = challengeOrders.filter(
    (o) =>
      Boolean(o.challengeBack) &&
      (o.refundRewardType === 'Hoàn tiền' || o.refundRewardType === 'TESTI')
  ).length

  const convertedToVoucherCount = challengeOrders.filter(
    (o) => o.refundRewardType === 'VOUCHER'
  ).length

  // Members who joined Challenge (in scoped orders) and also bought at least one non-Challenge full package
  const challengeMemberCodes = new Set(
    challengeOrders.map((o) => o.memberCode.trim().toUpperCase()).filter(Boolean)
  )
  const upgradedCodes = new Set<string>()
  for (const o of lookupOrders) {
    if (isChallengeRevenueOrder(o)) continue
    const code = o.memberCode.trim().toUpperCase()
    if (code && challengeMemberCodes.has(code)) {
      upgradedCodes.add(code)
    }
  }

  return {
    totalChallenges,
    passedCount,
    passRatePct,
    refundedCashCount,
    convertedToVoucherCount,
    upgradedToMemberCount: upgradedCodes.size
  }
}

/**
 * Exact monthly & all-months revenue computation matching HW Doanh thu (`BaoCao_DoanhThu`):
 * - `challengeCount` strictly counts orders whose normalized `packageType === 'Challenge'`
 * - `refundPaidCost` uses cash-basis matching: `payoutStatus === 'Đã chi'` AND `refundMonth === yearMonth`
 * - `refundPendingCost` sums `payoutStatus === 'Chờ chi'` attributed to `refundMonth || enrollmentMonth`
 * - `netRevenue = commissionRevenue - refundPaidCost`
 * - `avgRevenuePerOrder = orderCount > 0 ? Math.round(netRevenue / orderCount) : 0`
 */
export function computeMonthlyRevenueStats(
  orders: ReadonlyArray<RevenueOrderLike>,
  refunds: ReadonlyArray<RefundVoucherLike>
): ComputedRevenueAnalytics {
  const monthKeys = new Set<string>()

  for (const o of orders) {
    const ym = toYearMonth(o.dataMonth)
    if (ym) monthKeys.add(ym)
  }
  for (const r of refunds) {
    const rm = toYearMonth(r.refundMonth)
    if (rm) {
      monthKeys.add(rm)
    } else if (r.payoutStatus === 'Chờ chi') {
      const em = toYearMonth(r.enrollmentMonth)
      if (em) monthKeys.add(em)
    }
  }

  const sortedMonths = Array.from(monthKeys).sort((a, b) => a.localeCompare(b))
  const byMonth = new Map<string, MonthlyRevenueStat>()

  for (const ym of sortedMonths) {
    byMonth.set(ym, {
      yearMonth: ym,
      monthLabel: formatYearMonthVi(ym),
      orderCount: 0,
      memberCount: 0,
      ptLegacyCount: 0,
      challengeCount: 0,
      totalVoucher: 0,
      commissionRevenue: 0,
      refundPaidCost: 0,
      refundPendingCost: 0,
      netRevenue: 0,
      avgRevenuePerOrder: 0,
      revenueSharePct: 0
    })
  }

  let unpaidInstallmentCount = 0
  let unpaidInstallmentTotal = 0

  for (const o of orders) {
    const ym = toYearMonth(o.dataMonth)
    const bucket = ym ? byMonth.get(ym) : undefined
    const voucher = Math.max(0, Math.round(Number(o.voucherAmount) || 0))
    const finalAmt = Math.max(0, Math.round(Number(o.finalAmount) || 0))
    const isChallenge = isChallengeRevenueOrder(o)

    if (bucket) {
      bucket.orderCount += 1
      if (o.serviceType === 'PT 1:1') {
        bucket.ptLegacyCount += 1
      } else {
        bucket.memberCount += 1
      }
      if (isChallenge) {
        bucket.challengeCount += 1
      }
      bucket.totalVoucher += voucher
      bucket.commissionRevenue += finalAmt
    }

    if (Array.isArray(o.installmentSchedule) && o.installmentSchedule.length > 0) {
      const remaining = o.installmentSchedule.reduce(
        (sum, item) =>
          item.status === 'Chưa thu' ? sum + Math.max(0, Math.round(Number(item.amount) || 0)) : sum,
        0
      )
      if (remaining > 0) {
        unpaidInstallmentCount += 1
        unpaidInstallmentTotal += remaining
      }
    } else if (o.installment2Status === 'Chưa thu') {
      unpaidInstallmentCount += 1
      unpaidInstallmentTotal += Math.max(0, Math.round(Number(o.installment2Amount) || 0))
    }
  }

  for (const r of refunds) {
    const amt = Math.max(0, Math.round(Number(r.refundAmount) || 0))
    const rm = toYearMonth(r.refundMonth)
    const em = toYearMonth(r.enrollmentMonth)

    if (r.payoutStatus === 'Đã chi') {
      if (rm) {
        const bucket = byMonth.get(rm)
        if (bucket) {
          bucket.refundPaidCost += amt
        }
      }
    } else if (r.payoutStatus === 'Chờ chi') {
      const targetMonth = rm || em
      if (targetMonth) {
        const bucket = byMonth.get(targetMonth)
        if (bucket) {
          bucket.refundPendingCost += amt
        }
      }
    }
  }

  const months = sortedMonths.map((ym) => byMonth.get(ym)!)

  const totals: RevenueTotalsStat = {
    orderCount: 0,
    memberCount: 0,
    ptLegacyCount: 0,
    challengeCount: 0,
    totalVoucher: 0,
    commissionRevenue: 0,
    refundPaidCost: 0,
    refundPendingCost: 0,
    netRevenue: 0,
    avgRevenuePerOrder: 0
  }

  for (const m of months) {
    m.netRevenue = m.commissionRevenue - m.refundPaidCost
    m.avgRevenuePerOrder = m.orderCount > 0 ? Math.round(m.netRevenue / m.orderCount) : 0

    totals.orderCount += m.orderCount
    totals.memberCount += m.memberCount
    totals.ptLegacyCount += m.ptLegacyCount
    totals.challengeCount += m.challengeCount
    totals.totalVoucher += m.totalVoucher
    totals.commissionRevenue += m.commissionRevenue
    totals.refundPaidCost += m.refundPaidCost
    totals.refundPendingCost += m.refundPendingCost
    totals.netRevenue += m.netRevenue
  }

  totals.avgRevenuePerOrder =
    totals.orderCount > 0 ? Math.round(totals.netRevenue / totals.orderCount) : 0

  for (const m of months) {
    m.revenueSharePct =
      totals.netRevenue > 0
        ? Math.round((m.netRevenue / totals.netRevenue) * 1000) / 10
        : 0
  }

  const challengeMetrics = computeChallengePerformance(orders, orders)

  return {
    months,
    totals,
    installmentDebt: {
      unpaidInstallmentCount,
      unpaidInstallmentTotal
    },
    challengeMetrics
  }
}

export interface ComputedFunnelStats {
  messLeads: number
  trialCount: number
  challengeCount: number
  memberUpgradesCount: number
  messToTrialPct: number
  trialToChallengePct: number
  challengeToMemberPct: number
  overallConversionPct: number
}

export function computeFunnelStats(
  messLeads: number,
  trialCount: number,
  challengeCount: number,
  memberUpgradesCount: number
): ComputedFunnelStats {
  const safeMess = Math.max(0, Math.round(Number(messLeads) || 0))
  const safeTrial = Math.max(0, Math.round(Number(trialCount) || 0))
  const safeChallenge = Math.max(0, Math.round(Number(challengeCount) || 0))
  const safeMember = Math.max(0, Math.round(Number(memberUpgradesCount) || 0))

  const pct = (num: number, den: number): number =>
    den > 0 ? Math.round((num / den) * 1000) / 10 : 0

  return {
    messLeads: safeMess,
    trialCount: safeTrial,
    challengeCount: safeChallenge,
    memberUpgradesCount: safeMember,
    messToTrialPct: pct(safeTrial, safeMess),
    trialToChallengePct: pct(safeChallenge, safeTrial),
    challengeToMemberPct: pct(safeMember, safeChallenge),
    overallConversionPct: pct(safeMember, safeMess)
  }
}
