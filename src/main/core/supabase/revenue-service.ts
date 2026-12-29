import {
  filterActiveSelectableCoaches,
  getVnTodayDateString,
  PACKAGE_PRESETS,
  type ServiceType
} from '@shared/checkin-constants'
import {
  classifyPackageStage,
  computeDetailedFunnel
} from '@shared/funnel-helpers'
import {
  CHALLENGE_DEFAULT_TARGET_SESSIONS,
  resolveChallengeEndDate
} from '@shared/challenge-helpers'
import { isChallengePackageType } from '@shared/member-helpers'
import {
  buildInstallmentSchedule,
  computeChallengePerformance,
  computeFunnelStats,
  computeMonthlyRevenueStats,
  DEFAULT_PACKAGE_PRICES,
  formatYearMonthVi,
  isChallengeRevenueOrder,
  isInstallmentPaymentPlan,
  normalizeOrderInstallments,
  normalizeRevenuePackageType,
  toYearMonth,
  type Installment2Status,
  type InstallmentItem,
  type MonthlyRevenueStat,
  type RefundMethod,
  type RefundPayoutStatus,
  type RefundRewardType,
  type RevenuePaymentMethod,
  type RevenuePaymentPlan
} from '@shared/revenue-helpers'
import type {
  CoachRecord,
  CollectInstallmentPayload,
  CreateRefundVoucherPayload,
  CreateRevenueOrderPayload,
  LifecycleFromStage,
  LifecycleSourceAction,
  LifecycleStage,
  MarkRefundPaidPayload,
  MemberLifecycleEventRecord,
  PackagePriceRecord,
  RefundVoucherRecord,
  RevenueExportScope,
  RevenueFunnelRecord,
  RevenueOrderRecord,
  RevenueOverviewResult,
  ServiceActionResult,
  UpdatePackagePricePayload,
  UpdateRefundVoucherPayload,
  UpdateRevenueOrderPayload,
  UpsertRevenueFunnelPayload
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import type { SupabaseClientManager } from './client-manager'
import { recordLifecycleEvent } from './lifecycle-service'
import { mapCatalogPriceRow, type RawCatalogPriceRow } from './package-catalog-service'

interface RawRevenueOrderRow {
  id: string
  order_seq: number | null
  member_id: string | null
  member_code: string
  member_name: string
  dob: string | null
  phone: string | null
  service_type: string
  package_type: string
  is_challenge: boolean
  listed_price: number | string
  voucher_amount: number | string
  final_amount: number | string
  payment_date: string | null
  data_month: string
  start_date: string | null
  end_date: string | null
  pause_days: number
  payment_method: string
  payment_plan: string
  installment_count?: number | null
  installment_schedule?: InstallmentItem[] | null
  installment1_amount: number | string
  installment2_amount: number | string
  installment2_due_date: string | null
  installment2_paid_date: string | null
  installment2_status: string
  challenge_passed: boolean
  challenge_back: boolean
  refund_reward_type: string
  coach_name: string | null
  notes: string | null
  linked_package_id: string | null
  created_by: string | null
  updated_at: string
  created_at: string
}

interface RawRefundVoucherRow {
  id: string
  voucher_code: string
  revenue_order_id: string | null
  enrollment_month: string
  member_code: string
  member_name: string
  phone: string | null
  service_type: string
  refund_amount: number | string
  refund_method: string
  payout_status: string
  refund_date: string | null
  refund_month: string | null
  notes: string | null
  linked_cashflow_id: string | null
  created_by: string | null
  updated_at: string
  created_at: string
}

interface RawFunnelRow {
  year_month: string
  mess_leads_count: number
  trial_override: number | null
  notes: string | null
  updated_at: string
}

interface RawCoachRow {
  id: string
  name: string
  is_active: boolean
  display_order: number
}

function toInt(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : 0
}

interface RawLifecycleEventRow {
  id: string
  member_id: string | null
  member_name: string
  member_phone: string | null
  from_stage: string | null
  to_stage: string
  package_name: string
  source_action: string
  event_date: string
  created_at: string
}

function mapPackagePrice(row: RawCatalogPriceRow): PackagePriceRecord {
  return mapCatalogPriceRow(row)
}

function mapLifecycleEventRow(row: RawLifecycleEventRow): MemberLifecycleEventRecord {
  const toStage: LifecycleStage =
    row.to_stage === 'trial' || row.to_stage === 'challenge' ? row.to_stage : 'official'
  const fromStage: LifecycleFromStage | null =
    row.from_stage === 'none' ||
    row.from_stage === 'trial' ||
    row.from_stage === 'challenge' ||
    row.from_stage === 'official'
      ? row.from_stage
      : null
  const sourceAction: LifecycleSourceAction =
    row.source_action === 'quick_add' ||
    row.source_action === 'checkin' ||
    row.source_action === 'register' ||
    row.source_action === 'renew' ||
    row.source_action === 'upgrade' ||
    row.source_action === 'revenue_order' ||
    row.source_action === 'backfill'
      ? row.source_action
      : 'backfill'

  return {
    id: String(row.id),
    memberId: row.member_id ? String(row.member_id) : null,
    memberName: String(row.member_name ?? ''),
    memberPhone: row.member_phone ? String(row.member_phone) : null,
    fromStage,
    toStage,
    packageName: String(row.package_name ?? ''),
    sourceAction,
    eventDate: String(row.event_date),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function mapRevenueOrder(row: RawRevenueOrderRow): RevenueOrderRecord {
  const serviceType: ServiceType = row.service_type === 'PT 1:1' ? 'PT 1:1' : 'MEMBER'
  const paymentMethod: RevenuePaymentMethod =
    row.payment_method === 'Tiền mặt' || row.payment_method === 'Khác'
      ? row.payment_method
      : 'Chuyển khoản'
  const paymentPlan: RevenuePaymentPlan =
    row.payment_plan === 'Trả theo đợt'
      ? 'Trả theo đợt'
      : row.payment_plan === 'Thanh toán 2 đợt'
        ? 'Thanh toán 2 đợt'
        : 'Thanh toán đủ'
  const installmentSchedule = Array.isArray(row.installment_schedule)
    ? row.installment_schedule
    : null
  const installmentCount =
    row.installment_count !== null && row.installment_count !== undefined
      ? Math.max(1, Number(row.installment_count))
      : installmentSchedule && installmentSchedule.length > 0
        ? installmentSchedule.length
        : paymentPlan === 'Thanh toán 2 đợt'
          ? 2
          : 1
  const installment2Status: Installment2Status =
    row.installment2_status === 'Chưa thu' || row.installment2_status === 'Đã thu'
      ? row.installment2_status
      : 'Không có'
  const refundRewardType: RefundRewardType =
    row.refund_reward_type === 'Hoàn tiền' ||
    row.refund_reward_type === 'TESTI' ||
    row.refund_reward_type === 'VOUCHER'
      ? row.refund_reward_type
      : 'Không'

  return {
    id: String(row.id),
    orderSeq: row.order_seq !== null ? Number(row.order_seq) : null,
    memberId: row.member_id ? String(row.member_id) : null,
    memberCode: String(row.member_code),
    memberName: String(row.member_name),
    dob: row.dob ? String(row.dob) : null,
    phone: row.phone ? String(row.phone) : null,
    serviceType,
    packageType: String(row.package_type),
    isChallenge: Boolean(row.is_challenge),
    listedPrice: toInt(row.listed_price),
    voucherAmount: toInt(row.voucher_amount),
    finalAmount: toInt(row.final_amount),
    paymentDate: row.payment_date ? String(row.payment_date) : null,
    dataMonth: String(row.data_month),
    startDate: row.start_date ? String(row.start_date) : null,
    endDate: row.end_date ? String(row.end_date) : null,
    pauseDays: Number(row.pause_days) || 0,
    paymentMethod,
    paymentPlan,
    installmentCount,
    installmentSchedule,
    installment1Amount: toInt(row.installment1_amount),
    installment2Amount: toInt(row.installment2_amount),
    installment2DueDate: row.installment2_due_date ? String(row.installment2_due_date) : null,
    installment2PaidDate: row.installment2_paid_date ? String(row.installment2_paid_date) : null,
    installment2Status,
    challengePassed: Boolean(row.challenge_passed),
    challengeBack: Boolean(row.challenge_back),
    refundRewardType,
    coachName: row.coach_name ? String(row.coach_name) : null,
    notes: row.notes ? String(row.notes) : null,
    linkedPackageId: row.linked_package_id ? String(row.linked_package_id) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function mapRefundVoucher(row: RawRefundVoucherRow): RefundVoucherRecord {
  const refundMethod: RefundMethod = row.refund_method === 'TESTI' ? 'TESTI' : 'Hoàn tiền'
  const payoutStatus: RefundPayoutStatus =
    row.payout_status === 'Đã chi' ? 'Đã chi' : 'Chờ chi'
  return {
    id: String(row.id),
    voucherCode: String(row.voucher_code),
    revenueOrderId: row.revenue_order_id ? String(row.revenue_order_id) : null,
    enrollmentMonth: String(row.enrollment_month),
    memberCode: String(row.member_code),
    memberName: String(row.member_name),
    phone: row.phone ? String(row.phone) : null,
    serviceType: String(row.service_type || 'MEMBER'),
    refundAmount: toInt(row.refund_amount),
    refundMethod,
    payoutStatus,
    refundDate: row.refund_date ? String(row.refund_date) : null,
    refundMonth: row.refund_month ? String(row.refund_month) : null,
    notes: row.notes ? String(row.notes) : null,
    linkedCashflowId: row.linked_cashflow_id ? String(row.linked_cashflow_id) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function mapCoach(row: RawCoachRow): CoachRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    isActive: Boolean(row.is_active),
    displayOrder: Number(row.display_order) || 0
  }
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildRevenueCsvContent(
  scope: RevenueExportScope,
  overview: RevenueOverviewResult
): { content: string; rowCount: number } {
  if (scope === 'monthly_summary') {
    const headers = [
      'Tháng',
      'Số đơn',
      'Member',
      'PT 1:1 (Cũ)',
      'Challenge',
      'Tổng Voucher (VNĐ)',
      'DT Hoa hồng (VNĐ)',
      'Chi phí hoàn tiền (VNĐ)',
      'Chờ chi hoàn tiền (VNĐ)',
      'DT Thực nhận (VNĐ)',
      'DT TB / Đơn (VNĐ)',
      'Tỷ lệ %'
    ]
    const lines = [headers.map(escapeCsvCell).join(',')]
    for (const m of overview.monthlyStats) {
      lines.push(
        [
          m.monthLabel,
          m.orderCount,
          m.memberCount,
          m.ptLegacyCount,
          m.challengeCount,
          m.totalVoucher,
          m.commissionRevenue,
          m.refundPaidCost,
          m.refundPendingCost,
          m.netRevenue,
          m.avgRevenuePerOrder,
          `${m.revenueSharePct}%`
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    }
    const t = overview.allTimeTotals
    lines.push(
      [
        'TỔNG CỘNG',
        t.orderCount,
        t.memberCount,
        t.ptLegacyCount,
        t.challengeCount,
        t.totalVoucher,
        t.commissionRevenue,
        t.refundPaidCost,
        t.refundPendingCost,
        t.netRevenue,
        t.avgRevenuePerOrder,
        '100%'
      ]
        .map(escapeCsvCell)
        .join(',')
    )
    return { content: `\uFEFF${lines.join('\r\n')}`, rowCount: overview.monthlyStats.length }
  }

  if (scope === 'refunds') {
    const headers = [
      'Mã phiếu',
      'Kỳ ĐK',
      'Mã KH',
      'Họ và Tên',
      'SĐT',
      'Dịch vụ',
      'Số tiền hoàn (VNĐ)',
      'Hình thức',
      'Trạng thái chi',
      'Ngày hoàn',
      'Tháng hoàn tiền',
      'Ghi chú'
    ]
    const lines = [headers.map(escapeCsvCell).join(',')]
    for (const r of overview.refunds) {
      lines.push(
        [
          r.voucherCode,
          formatYearMonthVi(r.enrollmentMonth),
          r.memberCode,
          r.memberName,
          r.phone ?? '',
          r.serviceType,
          r.refundAmount,
          r.refundMethod,
          r.payoutStatus,
          r.refundDate ?? '',
          r.refundMonth ? formatYearMonthVi(r.refundMonth) : '',
          r.notes ?? ''
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    }
    return { content: `\uFEFF${lines.join('\r\n')}`, rowCount: overview.refunds.length }
  }

  // scope === 'orders'
  const headers = [
    'Mã KH',
    'Họ và Tên',
    'SĐT',
    'Dịch vụ',
    'Gói tập',
    'Giá niêm yết (VNĐ)',
    'Voucher (VNĐ)',
    'Thành tiền (VNĐ)',
    'Ngày TT',
    'Kỳ dữ liệu',
    'Ngày BĐ',
    'Ngày KT',
    'Bảo lưu (ngày)',
    'Phương thức',
    'Tiến độ',
    'Tiền Đợt 1',
    'Tiền Đợt 2',
    'Hạn Đợt 2',
    'TT Đợt 2',
    'PASS',
    'BACK',
    'Hình thức hoàn',
    'HLV',
    'Ghi chú'
  ]
  const lines = [headers.map(escapeCsvCell).join(',')]
  for (const o of overview.orders) {
    lines.push(
      [
        o.memberCode,
        o.memberName,
        o.phone ?? '',
        o.serviceType,
        o.packageType,
        o.listedPrice,
        o.voucherAmount,
        o.finalAmount,
        o.paymentDate ?? '',
        formatYearMonthVi(o.dataMonth),
        o.startDate ?? '',
        o.endDate ?? '',
        o.pauseDays,
        o.paymentMethod,
        o.paymentPlan,
        o.installment1Amount,
        o.installment2Amount,
        o.installment2DueDate ?? '',
        o.installment2Status,
        o.challengePassed ? 'PASS' : '',
        o.challengeBack ? 'BACK' : '',
        o.refundRewardType,
        o.coachName ?? '',
        o.notes ?? ''
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  }
  return { content: `\uFEFF${lines.join('\r\n')}`, rowCount: overview.orders.length }
}

export class RevenueService {
  private readonly clientManager: SupabaseClientManager
  private readonly authService: SupabaseAuthService
  private readonly logger: RollingLogger

  constructor(options: {
    clientManager: SupabaseClientManager
    authService: SupabaseAuthService
    logger: RollingLogger
  }) {
    this.clientManager = options.clientManager
    this.authService = options.authService
    this.logger = options.logger
  }

  private async ensureAdminOnline(): Promise<
    | { ok: true; client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>> }
    | { ok: false; offline?: boolean; errorMessage: string }
  > {
    const user = this.authService.getCurrentUser()
    if (!user) {
      return { ok: false, errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }
    }
    if (user.role !== 'admin') {
      return {
        ok: false,
        errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền truy cập mục Doanh thu.'
      }
    }

    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return { ok: false, errorMessage: 'Chưa cấu hình máy chủ Supabase.' }
    }

    const net = await checkInternetConnectivity({ timeoutMs: 2500 })
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
      }
    }

    return { ok: true, client }
  }

  async getOverview(rawYearMonth: string): Promise<ServiceActionResult<RevenueOverviewResult>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const yearMonth = toYearMonth(rawYearMonth) || getVnTodayDateString().slice(0, 7)

    try {
      const [
        pricesRes,
        ordersRes,
        refundsRes,
        funnelRes,
        trialsRes,
        lifecycleRes,
        coachesRes
      ] = await Promise.all([
        client
          .from('package_prices')
          .select('*')
          .order('display_order', { ascending: true }),
        client
          .from('revenue_orders')
          .select('*')
          .order('payment_date', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(5000),
        client
          .from('refund_vouchers')
          .select('*')
          .order('voucher_code', { ascending: false })
          .limit(2000),
        client
          .from('revenue_funnel_stats')
          .select('*')
          .eq('year_month', yearMonth)
          .maybeSingle(),
        client
          .from('trial_checkins')
          .select('id, customer_name, phone, checkin_date, status, created_at')
          .order('checkin_date', { ascending: true })
          .limit(5000),
        client
          .from('member_lifecycle_events')
          .select('*')
          .order('event_date', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(10000),
        client
          .from('coaches')
          .select('id, name, is_active, display_order')
          .order('display_order', { ascending: true })
      ])

      if (pricesRes.error) {
        return { success: false, errorMessage: `Lỗi tải bảng giá: ${pricesRes.error.message}` }
      }
      if (ordersRes.error) {
        return { success: false, errorMessage: `Lỗi tải sổ đơn doanh thu: ${ordersRes.error.message}` }
      }
      if (refundsRes.error) {
        return { success: false, errorMessage: `Lỗi tải phiếu chi hoàn tiền: ${refundsRes.error.message}` }
      }

      const prices = ((pricesRes.data ?? []) as RawCatalogPriceRow[]).map(mapPackagePrice)
      const orders = ((ordersRes.data ?? []) as RawRevenueOrderRow[]).map(mapRevenueOrder)
      const refunds = ((refundsRes.data ?? []) as RawRefundVoucherRow[]).map(mapRefundVoucher)
      const coaches = filterActiveSelectableCoaches(
        ((coachesRes.data ?? []) as RawCoachRow[]).map(mapCoach)
      )

      const analytics = computeMonthlyRevenueStats(orders, refunds)

      const emptyMonthStat: MonthlyRevenueStat = {
        yearMonth,
        monthLabel: formatYearMonthVi(yearMonth),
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
      }
      const selectedMonthStats =
        analytics.months.find((m) => m.yearMonth === yearMonth) ?? emptyMonthStat

      const selectedMonthOrders = orders.filter((o) => toYearMonth(o.dataMonth) === yearMonth)
      const selectedMonthChallengeMetrics = computeChallengePerformance(
        selectedMonthOrders,
        orders
      )

      const installmentDebtOrders = orders.filter((o) => {
        if (Array.isArray(o.installmentSchedule) && o.installmentSchedule.length > 0) {
          return o.installmentSchedule.some((item) => item.status === 'Chưa thu' && item.amount > 0)
        }
        return o.installment2Status === 'Chưa thu'
      })

      const trialRows = (trialsRes.data ?? []) as Array<{
        id: string
        customer_name?: string
        phone?: string | null
        checkin_date?: string
        status: string
        created_at?: string
      }>

      let lifecycleEvents: MemberLifecycleEventRecord[] = []
      if (!lifecycleRes.error && lifecycleRes.data && lifecycleRes.data.length > 0) {
        lifecycleEvents = (lifecycleRes.data as RawLifecycleEventRow[]).map(mapLifecycleEventRow)
      } else {
        // Fallback synthesis before SQL backfill or if table is empty/not yet migrated
        for (const t of trialRows) {
          if (t.status === 'Không tới' || !t.checkin_date) continue
          lifecycleEvents.push({
            id: `synth-trial-${t.id}`,
            memberId: null,
            memberName: String(t.customer_name || 'Khách Trial'),
            memberPhone: t.phone ? String(t.phone) : null,
            fromStage: 'none',
            toStage: 'trial',
            packageName: 'Trial',
            sourceAction: 'backfill',
            eventDate: String(t.checkin_date),
            createdAt: String(t.created_at ?? '')
          })
        }
        for (const o of orders) {
          const eventDate =
            o.startDate ||
            o.paymentDate ||
            (toYearMonth(o.dataMonth) ? `${toYearMonth(o.dataMonth)}-01` : '')
          if (!eventDate) continue
          lifecycleEvents.push({
            id: `synth-order-${o.id}`,
            memberId: o.memberId,
            memberName: o.memberName,
            memberPhone: o.phone,
            fromStage: null,
            toStage: classifyPackageStage(o.packageType),
            packageName: o.packageType,
            sourceAction: 'backfill',
            eventDate,
            createdAt: o.createdAt
          })
        }
      }

      const rawFunnel = funnelRes.data as RawFunnelRow | null
      const messLeadsCount = rawFunnel ? Number(rawFunnel.mess_leads_count) || 0 : 0
      const detailedFunnel = computeDetailedFunnel({
        yearMonth,
        messLeadsCount,
        allEvents: lifecycleEvents
      })

      const funnelStats: RevenueFunnelRecord = {
        yearMonth,
        messLeadsCount,
        trialOverride: null,
        autoTrialCount: detailedFunnel.trialCount,
        notes: rawFunnel?.notes ? String(rawFunnel.notes) : null,
        updatedAt: rawFunnel?.updated_at ? String(rawFunnel.updated_at) : null,
        computed: computeFunnelStats(
          messLeadsCount,
          detailedFunnel.trialCount,
          detailedFunnel.totalChallengeCount,
          detailedFunnel.totalNewOfficialCount
        ),
        detailed: detailedFunnel
      }

      return {
        success: true,
        data: {
          yearMonth,
          prices,
          orders,
          refunds,
          monthlyStats: analytics.months,
          allTimeTotals: analytics.totals,
          selectedMonthStats,
          installmentDebt: analytics.installmentDebt,
          installmentDebtOrders,
          challengeMetrics: analytics.challengeMetrics,
          selectedMonthChallengeMetrics,
          funnelStats,
          coaches
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('RevenueService', `Lỗi tải dữ liệu Doanh thu (${yearMonth}): ${msg}`)
      return { success: false, errorMessage: msg }
    }
  }

  private async ensureAutoRefundVoucherForOrder(
    client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>,
    order: RevenueOrderRecord
  ): Promise<RefundVoucherRecord | undefined> {
    if (
      !order.challengeBack ||
      (order.refundRewardType !== 'Hoàn tiền' && order.refundRewardType !== 'TESTI')
    ) {
      return undefined
    }

    // Check if a linked voucher already exists for this order
    const { data: existing } = await client
      .from('refund_vouchers')
      .select('id')
      .eq('revenue_order_id', order.id)
      .maybeSingle()

    if (existing) {
      return undefined
    }

    const { data: nextCode, error: codeErr } = await client.rpc('next_refund_voucher_code')
    if (codeErr || !nextCode) {
      this.logger.warn(
        'RevenueService',
        `Không thể sinh mã phiếu hoàn tiền tự động: ${codeErr?.message ?? 'unknown'}`
      )
      return undefined
    }

    const refundAmount = Math.max(1, order.finalAmount > 0 ? order.finalAmount : 1_000_000)
    const { data: inserted, error: insErr } = await client
      .from('refund_vouchers')
      .insert({
        voucher_code: String(nextCode),
        revenue_order_id: order.id,
        enrollment_month: order.dataMonth,
        member_code: order.memberCode,
        member_name: order.memberName,
        phone: order.phone,
        service_type: order.serviceType,
        refund_amount: refundAmount,
        refund_method: order.refundRewardType,
        payout_status: 'Chờ chi',
        notes: `Tự động tạo từ đơn ${order.memberCode} (${order.packageType})`,
        created_by: this.authService.getCurrentUser()?.id ?? null
      })
      .select('*')
      .single()

    if (insErr || !inserted) {
      this.logger.warn(
        'RevenueService',
        `Không thể tạo phiếu hoàn tiền tự động cho đơn ${order.memberCode}: ${insErr?.message ?? 'unknown'}`
      )
      return undefined
    }

    return mapRefundVoucher(inserted as RawRefundVoucherRow)
  }

  async createOrder(
    payload: CreateRevenueOrderPayload
  ): Promise<ServiceActionResult<{ order: RevenueOrderRecord; createdVoucher?: RefundVoucherRecord }>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const memberName = payload.memberName.trim()
    if (!memberName) {
      return { success: false, errorMessage: 'Vui lòng nhập Họ và tên học viên.' }
    }

    const packageType = normalizeRevenuePackageType(payload.packageType) || payload.packageType.trim()
    if (!packageType) {
      return { success: false, errorMessage: 'Vui lòng chọn Loại gói tập.' }
    }

    try {
      let memberId = payload.memberId ?? null
      let memberCode = (payload.memberCode ?? '').trim().toUpperCase()

      if (!memberCode) {
        const { data: generatedCode, error: codeErr } = await client.rpc('next_member_code')
        if (codeErr || !generatedCode) {
          return {
            success: false,
            errorMessage: `Không thể sinh mã khách hàng mới: ${codeErr?.message ?? 'unknown'}`
          }
        }
        memberCode = String(generatedCode)
      }

      // Soft-link existing member if memberId not passed
      if (!memberId && memberCode) {
        const { data: existingMember } = await client
          .from('members')
          .select('id')
          .ilike('member_code', memberCode)
          .maybeSingle()
        if (existingMember?.id) {
          memberId = String(existingMember.id)
        }
      }

      // Optional 1-click cross-module sync to members + member_packages
      let linkedPackageId: string | null = null
      if (payload.syncToMembersPackage) {
        if (!memberId) {
          const { data: newMember, error: memErr } = await client
            .from('members')
            .insert({
              member_code: memberCode,
              full_name: memberName,
              phone: payload.phone?.trim() || null,
              dob: payload.dob?.trim() || null,
              notes: payload.notes?.trim() || null
            })
            .select('id')
            .single()

          if (memErr || !newMember) {
            return {
              success: false,
              errorMessage: `Lỗi đồng bộ tạo hồ sơ Học viên: ${memErr?.message ?? 'unknown'}`
            }
          }
          memberId = String(newMember.id)
        }

        const preset = PACKAGE_PRESETS.find((p) => p.packageType === packageType)
        const priceSeed = DEFAULT_PACKAGE_PRICES.find((p) => p.packageType === packageType)
        let isUnlimited = preset ? preset.isUnlimited : priceSeed?.totalSessions === null
        let totalSessions = preset ? preset.totalSessions : (priceSeed?.totalSessions ?? null)

        if (!preset && !priceSeed) {
          const { data: catalogRow } = await client
            .from('package_prices')
            .select('total_sessions, is_unlimited')
            .eq('package_type', packageType)
            .maybeSingle()
          if (catalogRow) {
            isUnlimited =
              catalogRow.is_unlimited !== null && catalogRow.is_unlimited !== undefined
                ? Boolean(catalogRow.is_unlimited)
                : catalogRow.total_sessions === null
            totalSessions = isUnlimited
              ? null
              : catalogRow.total_sessions !== null && catalogRow.total_sessions !== undefined
                ? Number(catalogRow.total_sessions)
                : null
          }
        }

        const effectiveStart = payload.startDate || payload.paymentDate || getVnTodayDateString()
        const isChallengePkg = isChallengePackageType(packageType)
        const effectiveEnd = isChallengePkg
          ? resolveChallengeEndDate(effectiveStart, payload.endDate) || null
          : payload.endDate || null
        const challengeTarget = isChallengePkg
          ? Math.max(1, Number(totalSessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS))
          : CHALLENGE_DEFAULT_TARGET_SESSIONS
        const todayUtc7 = getVnTodayDateString()
        const initialChallengeStatus = isChallengePkg
          ? effectiveEnd && todayUtc7 > effectiveEnd
            ? 'failed'
            : 'in_progress'
          : null

        const { data: newPkg, error: pkgErr } = await client
          .from('member_packages')
          .insert({
            member_id: memberId,
            service_type: 'MEMBER',
            package_type: packageType,
            is_unlimited: isUnlimited,
            total_sessions: isUnlimited ? null : totalSessions ?? (isChallengePkg ? challengeTarget : null),
            sessions_used: 0,
            start_date: effectiveStart,
            end_date: effectiveEnd,
            pause_days: Math.max(0, Math.round(Number(payload.pauseDays) || 0)),
            status: initialChallengeStatus === 'failed' ? 'Hết hạn' : 'Đang hoạt động',
            coach_name: payload.coachName?.trim() || null,
            notes: payload.notes?.trim() || `Đồng bộ từ Doanh thu (${payload.paymentMethod})`,
            challenge_status: initialChallengeStatus,
            challenge_target_sessions: challengeTarget
          })
          .select('id')
          .single()

        if (pkgErr || !newPkg) {
          return {
            success: false,
            errorMessage: `Lỗi đồng bộ tạo gói tập vào Học viên & Gói tập: ${pkgErr?.message ?? 'unknown'}`
          }
        }
        linkedPackageId = String(newPkg.id)
      }

      const isChallenge = isChallengeRevenueOrder({ packageType })
      const finalAmount = Math.max(0, Math.round(Number(payload.finalAmount) || 0))
      const paymentPlan: RevenuePaymentPlan =
        payload.paymentPlan === 'Trả theo đợt'
          ? 'Trả theo đợt'
          : payload.paymentPlan === 'Thanh toán 2 đợt'
            ? 'Thanh toán 2 đợt'
            : 'Thanh toán đủ'
      const isInstPlan = isInstallmentPaymentPlan(paymentPlan)
      const installmentCount = isInstPlan
        ? Math.max(
            2,
            Math.min(
              12,
              Math.round(
                Number(
                  payload.installmentCount ??
                    (payload.installmentSchedule?.length || 2)
                ) || 2
              )
            )
          )
        : 1

      const rawSchedule = isInstPlan
        ? Array.isArray(payload.installmentSchedule) && payload.installmentSchedule.length > 0
          ? payload.installmentSchedule
          : buildInstallmentSchedule({
              totalAmount: finalAmount,
              installmentCount,
              firstAmount:
                payload.installment1Amount !== undefined && Number(payload.installment1Amount) > 0
                  ? Math.round(Number(payload.installment1Amount))
                  : undefined,
              firstPaidDate: payload.paymentDate || getVnTodayDateString(),
              nextDueDate: payload.installment2DueDate || null,
              firstMethod: payload.paymentMethod,
              markFirstPaid: true
            })
        : null

      const unpaidItems = rawSchedule
        ? rawSchedule.filter((i) => i.status === 'Chưa thu' && i.amount > 0)
        : []
      const unpaidTotal = unpaidItems.reduce((sum, i) => sum + Math.max(0, Math.round(i.amount)), 0)
      const earliestUnpaidDue =
        unpaidItems
          .map((i) => i.dueDate)
          .filter((d): d is string => Boolean(d))
          .sort()[0] ?? null

      const installment1Amount = isInstPlan
        ? rawSchedule && rawSchedule[0]
          ? Math.max(0, Math.round(rawSchedule[0].amount))
          : Math.max(0, Math.round(Number(payload.installment1Amount) || 0))
        : finalAmount
      const installment2Amount = isInstPlan
        ? rawSchedule
          ? unpaidTotal
          : Math.max(0, Math.round(Number(payload.installment2Amount) || 0))
        : 0
      const installment2Status: Installment2Status = isInstPlan
        ? rawSchedule
          ? unpaidTotal > 0
            ? 'Chưa thu'
            : 'Đã thu'
          : payload.installment2Status === 'Đã thu'
            ? 'Đã thu'
            : 'Chưa thu'
        : 'Không có'

      const dataMonth =
        toYearMonth(payload.dataMonth) ||
        (payload.paymentDate ? payload.paymentDate.slice(0, 7) : getVnTodayDateString().slice(0, 7))

      const { data: inserted, error } = await client
        .from('revenue_orders')
        .insert({
          member_id: memberId,
          member_code: memberCode,
          member_name: memberName,
          dob: payload.dob?.trim() || null,
          phone: payload.phone?.trim() || null,
          service_type: 'MEMBER', // Strictly MEMBER for all new orders
          package_type: packageType,
          is_challenge: isChallenge,
          listed_price: Math.max(0, Math.round(Number(payload.listedPrice) || 0)),
          voucher_amount: Math.max(0, Math.round(Number(payload.voucherAmount) || 0)),
          final_amount: finalAmount,
          payment_date: payload.paymentDate || null,
          data_month: dataMonth,
          start_date: payload.startDate || null,
          end_date: payload.endDate || null,
          pause_days: Math.max(0, Math.round(Number(payload.pauseDays) || 0)),
          payment_method: payload.paymentMethod,
          payment_plan: paymentPlan,
          installment_count: installmentCount,
          installment_schedule: rawSchedule,
          installment1_amount: installment1Amount,
          installment2_amount: installment2Amount,
          installment2_due_date: isInstPlan
            ? earliestUnpaidDue ?? payload.installment2DueDate ?? null
            : null,
          installment2_paid_date:
            isInstPlan && installment2Status === 'Đã thu'
              ? payload.installment2PaidDate || getVnTodayDateString()
              : null,
          installment2_status: installment2Status,
          challenge_passed: isChallenge ? Boolean(payload.challengePassed) : false,
          challenge_back: isChallenge ? Boolean(payload.challengeBack) : false,
          refund_reward_type: isChallenge ? (payload.refundRewardType ?? 'Không') : 'Không',
          coach_name: payload.coachName?.trim() || null,
          notes: payload.notes?.trim() || null,
          linked_package_id: linkedPackageId,
          created_by: this.authService.getCurrentUser()?.id ?? null
        })
        .select('*')
        .single()

      if (error || !inserted) {
        return {
          success: false,
          errorMessage: `Không thể tạo đơn doanh thu: ${error?.message ?? 'unknown'}`
        }
      }

      const order = mapRevenueOrder(inserted as RawRevenueOrderRow)
      let createdVoucher: RefundVoucherRecord | undefined
      if (order.challengePassed && order.challengeBack) {
        createdVoucher = await this.ensureAutoRefundVoucherForOrder(client, order)
      }

      const eventDate =
        order.startDate ||
        order.paymentDate ||
        (toYearMonth(order.dataMonth) ? `${toYearMonth(order.dataMonth)}-01` : getVnTodayDateString())
      await recordLifecycleEvent(client, this.logger, {
        memberId: order.memberId,
        memberName: order.memberName,
        memberPhone: order.phone,
        packageName: order.packageType,
        sourceAction: 'revenue_order',
        eventDate,
        excludePackageId: linkedPackageId
      })

      this.logger.info(
        'RevenueService',
        `Đã ghi nhận đơn doanh thu ${order.memberCode} — ${order.memberName} (${order.packageType}: ${order.finalAmount.toLocaleString('vi-VN')} ₫).`
      )
      return { success: true, data: { order, createdVoucher } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: msg }
    }
  }

  async updateOrder(
    id: string,
    patch: UpdateRevenueOrderPayload
  ): Promise<ServiceActionResult<{ order: RevenueOrderRecord; createdVoucher?: RefundVoucherRecord }>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const updateObj: Record<string, unknown> = {}
    if (patch.memberId !== undefined) updateObj.member_id = patch.memberId
    if (patch.memberCode !== undefined) updateObj.member_code = patch.memberCode.trim().toUpperCase()
    if (patch.memberName !== undefined) updateObj.member_name = patch.memberName.trim()
    if (patch.dob !== undefined) updateObj.dob = patch.dob?.trim() || null
    if (patch.phone !== undefined) updateObj.phone = patch.phone?.trim() || null
    if (patch.packageType !== undefined) {
      const normPkg = normalizeRevenuePackageType(patch.packageType) || patch.packageType.trim()
      updateObj.package_type = normPkg
      updateObj.is_challenge = isChallengeRevenueOrder({ packageType: normPkg })
    }
    if (patch.listedPrice !== undefined) {
      updateObj.listed_price = Math.max(0, Math.round(Number(patch.listedPrice) || 0))
    }
    if (patch.voucherAmount !== undefined) {
      updateObj.voucher_amount = Math.max(0, Math.round(Number(patch.voucherAmount) || 0))
    }
    if (patch.finalAmount !== undefined) {
      updateObj.final_amount = Math.max(0, Math.round(Number(patch.finalAmount) || 0))
    }
    if (patch.paymentDate !== undefined) updateObj.payment_date = patch.paymentDate || null
    if (patch.dataMonth !== undefined) updateObj.data_month = toYearMonth(patch.dataMonth) || patch.dataMonth
    if (patch.startDate !== undefined) updateObj.start_date = patch.startDate || null
    if (patch.endDate !== undefined) updateObj.end_date = patch.endDate || null
    if (patch.pauseDays !== undefined) {
      updateObj.pause_days = Math.max(0, Math.round(Number(patch.pauseDays) || 0))
    }
    if (patch.paymentMethod !== undefined) updateObj.payment_method = patch.paymentMethod
    if (patch.paymentPlan !== undefined) {
      updateObj.payment_plan = patch.paymentPlan
      if (patch.paymentPlan === 'Thanh toán đủ') {
        updateObj.installment_count = 1
        updateObj.installment_schedule = null
        updateObj.installment2_amount = 0
        updateObj.installment2_due_date = null
        updateObj.installment2_paid_date = null
        updateObj.installment2_status = 'Không có'
      }
    }
    if (patch.installmentCount !== undefined) {
      updateObj.installment_count = Math.max(1, Math.min(12, Math.round(Number(patch.installmentCount) || 1)))
    }
    if (patch.installmentSchedule !== undefined) {
      updateObj.installment_schedule = patch.installmentSchedule
      if (Array.isArray(patch.installmentSchedule) && patch.installmentSchedule.length > 0) {
        const unpaidItems = patch.installmentSchedule.filter(
          (i) => i.status === 'Chưa thu' && i.amount > 0
        )
        const unpaidTotal = unpaidItems.reduce((sum, i) => sum + Math.max(0, Math.round(i.amount)), 0)
        const earliestDue =
          unpaidItems
            .map((i) => i.dueDate)
            .filter((d): d is string => Boolean(d))
            .sort()[0] ?? null
        updateObj.installment_count = patch.installmentSchedule.length
        updateObj.installment1_amount = Math.max(0, Math.round(patch.installmentSchedule[0].amount || 0))
        updateObj.installment2_amount = unpaidTotal
        updateObj.installment2_due_date = earliestDue
        updateObj.installment2_status = unpaidTotal > 0 ? 'Chưa thu' : 'Đã thu'
      }
    }
    if (patch.installment1Amount !== undefined) {
      updateObj.installment1_amount = Math.max(0, Math.round(Number(patch.installment1Amount) || 0))
    }
    if (patch.installment2Amount !== undefined) {
      updateObj.installment2_amount = Math.max(0, Math.round(Number(patch.installment2Amount) || 0))
    }
    if (patch.installment2DueDate !== undefined) {
      updateObj.installment2_due_date = patch.installment2DueDate || null
    }
    if (patch.installment2PaidDate !== undefined) {
      updateObj.installment2_paid_date = patch.installment2PaidDate || null
    }
    if (patch.installment2Status !== undefined) {
      updateObj.installment2_status = patch.installment2Status
    }
    if (patch.challengePassed !== undefined) {
      updateObj.challenge_passed = Boolean(patch.challengePassed)
    }
    if (patch.challengeBack !== undefined) {
      updateObj.challenge_back = Boolean(patch.challengeBack)
    }
    if (patch.refundRewardType !== undefined) {
      updateObj.refund_reward_type = patch.refundRewardType
    }
    if (patch.coachName !== undefined) updateObj.coach_name = patch.coachName?.trim() || null
    if (patch.notes !== undefined) updateObj.notes = patch.notes?.trim() || null

    const { data, error } = await client
      .from('revenue_orders')
      .update(updateObj)
      .eq('id', id)
      .select('*')
      .single()

    if (error || !data) {
      return {
        success: false,
        errorMessage: `Không thể cập nhật đơn doanh thu: ${error?.message ?? 'unknown'}`
      }
    }

    const order = mapRevenueOrder(data as RawRevenueOrderRow)
    const createdVoucher = await this.ensureAutoRefundVoucherForOrder(client, order)

    return { success: true, data: { order, createdVoucher } }
  }

  async deleteOrder(id: string): Promise<ServiceActionResult> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const { error } = await client.from('revenue_orders').delete().eq('id', id)
    if (error) {
      return { success: false, errorMessage: `Không thể xóa đơn doanh thu: ${error.message}` }
    }
    return { success: true }
  }

  async collectOrderInstallment(
    payload: CollectInstallmentPayload
  ): Promise<ServiceActionResult<RevenueOrderRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    try {
      const { data: existingRaw, error: fetchErr } = await client
        .from('revenue_orders')
        .select('*')
        .eq('id', payload.orderId)
        .single()

      if (fetchErr || !existingRaw) {
        return {
          success: false,
          errorMessage: `Không tìm thấy đơn doanh thu: ${fetchErr?.message ?? 'unknown'}`
        }
      }

      const existing = mapRevenueOrder(existingRaw as RawRevenueOrderRow)
      const schedule = normalizeOrderInstallments(existing)
      if (schedule.length === 0) {
        return { success: false, errorMessage: 'Đơn hàng này không có lịch trả theo đợt.' }
      }

      const targetIdx = schedule.findIndex((i) => i.index === payload.installmentIndex)
      if (targetIdx < 0) {
        return {
          success: false,
          errorMessage: `Không tìm thấy Đợt ${payload.installmentIndex} trong lịch thanh toán.`
        }
      }

      const targetItem = schedule[targetIdx]
      if (targetItem.status === 'Đã thu') {
        return {
          success: false,
          errorMessage: `Đợt ${payload.installmentIndex} đã được thu trước đó.`
        }
      }

      const cleanDate = payload.paidDate?.trim() || getVnTodayDateString()
      const collectedAmount =
        payload.amount !== undefined && Number.isFinite(Number(payload.amount)) && Number(payload.amount) > 0
          ? Math.round(Number(payload.amount))
          : Math.max(0, Math.round(targetItem.amount))
      const method: RevenuePaymentMethod = payload.paymentMethod ?? existing.paymentMethod ?? 'Chuyển khoản'

      const nextSchedule: InstallmentItem[] = schedule.map((item, idx) =>
        idx === targetIdx
          ? {
              ...item,
              amount: collectedAmount,
              status: 'Đã thu',
              paidDate: cleanDate,
              paymentMethod: method,
              note: payload.note?.trim() || item.note || null
            }
          : item
      )

      const unpaidItems = nextSchedule.filter((i) => i.status === 'Chưa thu' && i.amount > 0)
      const unpaidTotal = unpaidItems.reduce((sum, i) => sum + Math.max(0, Math.round(i.amount)), 0)
      const earliestUnpaidDue =
        unpaidItems
          .map((i) => i.dueDate)
          .filter((d): d is string => Boolean(d))
          .sort()[0] ?? null
      const allPaid = unpaidTotal <= 0

      // Keep final_amount & data_month strictly intact (100% revenue booked in registration month)
      const { data: updatedRaw, error: updErr } = await client
        .from('revenue_orders')
        .update({
          installment_count: nextSchedule.length,
          installment_schedule: nextSchedule,
          installment1_amount: Math.max(0, Math.round(nextSchedule[0]?.amount ?? 0)),
          installment2_amount: unpaidTotal,
          installment2_due_date: earliestUnpaidDue,
          installment2_paid_date: allPaid ? cleanDate : existing.installment2PaidDate,
          installment2_status: allPaid ? 'Đã thu' : 'Chưa thu'
        })
        .eq('id', payload.orderId)
        .select('*')
        .single()

      if (updErr || !updatedRaw) {
        return {
          success: false,
          errorMessage: `Không thể cập nhật thu Đợt ${payload.installmentIndex}: ${updErr?.message ?? 'unknown'}`
        }
      }

      if (payload.syncToCashflow !== false && collectedAmount > 0) {
        const user = this.authService.getCurrentUser()
        const { error: cfErr } = await client.from('cashflow_entries').insert({
          entry_date: cleanDate,
          entry_type: 'Thu',
          description: `[Thu học phí Đợt ${payload.installmentIndex}/${nextSchedule.length}] ${existing.memberName} - ${existing.packageType}`,
          category: 'Doanh thu gói tập',
          amount: collectedAmount,
          payment_source: method,
          notes: payload.note?.trim() || `Mã KH: ${existing.memberCode}`,
          created_by: user?.id ?? null,
          created_by_name: user?.fullName || user?.email || 'Quản lý'
        })
        if (cfErr) {
          this.logger.warn(
            'RevenueService',
            `Đã xác nhận thu Đợt ${payload.installmentIndex} nhưng lỗi đồng bộ Chi và thu: ${cfErr.message}`
          )
        }
      }

      const updated = mapRevenueOrder(updatedRaw as RawRevenueOrderRow)
      this.logger.info(
        'RevenueService',
        `Đã thu Đợt ${payload.installmentIndex}/${nextSchedule.length} (${collectedAmount.toLocaleString('vi-VN')} ₫) — ${updated.memberName} (${updated.memberCode}).`
      )
      return { success: true, data: updated }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async markInstallment2Paid(
    orderId: string,
    paidDate: string
  ): Promise<ServiceActionResult<RevenueOrderRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const { data: existingRaw } = await client
      .from('revenue_orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle()

    if (existingRaw) {
      const existing = mapRevenueOrder(existingRaw as RawRevenueOrderRow)
      const schedule = normalizeOrderInstallments(existing)
      const nextUnpaid = schedule.find((i) => i.status === 'Chưa thu')
      if (nextUnpaid) {
        return this.collectOrderInstallment({
          orderId,
          installmentIndex: nextUnpaid.index,
          paidDate: paidDate?.trim() || getVnTodayDateString(),
          syncToCashflow: true
        })
      }
    }

    const cleanDate = paidDate?.trim() || getVnTodayDateString()
    const { data, error } = await client
      .from('revenue_orders')
      .update({
        installment2_status: 'Đã thu',
        installment2_paid_date: cleanDate
      })
      .eq('id', orderId)
      .select('*')
      .single()

    if (error || !data) {
      return {
        success: false,
        errorMessage: `Không thể xác nhận thu Đợt 2: ${error?.message ?? 'unknown'}`
      }
    }
    return { success: true, data: mapRevenueOrder(data as RawRevenueOrderRow) }
  }

  async createRefundVoucher(
    payload: CreateRefundVoucherPayload
  ): Promise<ServiceActionResult<RefundVoucherRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    let voucherCode = (payload.voucherCode ?? '').trim().toUpperCase()
    if (!voucherCode) {
      const { data: nextCode, error: codeErr } = await client.rpc('next_refund_voucher_code')
      if (codeErr || !nextCode) {
        return {
          success: false,
          errorMessage: `Không thể sinh mã phiếu chi hoàn tiền: ${codeErr?.message ?? 'unknown'}`
        }
      }
      voucherCode = String(nextCode)
    }

    const payoutStatus: RefundPayoutStatus =
      payload.payoutStatus === 'Đã chi' ? 'Đã chi' : 'Chờ chi'
    const refundDate = payload.refundDate || null
    const refundMonth =
      toYearMonth(payload.refundMonth) || (refundDate ? refundDate.slice(0, 7) : null)

    const { data, error } = await client
      .from('refund_vouchers')
      .insert({
        voucher_code: voucherCode,
        revenue_order_id: payload.revenueOrderId ?? null,
        enrollment_month:
          toYearMonth(payload.enrollmentMonth) || getVnTodayDateString().slice(0, 7),
        member_code: payload.memberCode.trim().toUpperCase(),
        member_name: payload.memberName.trim(),
        phone: payload.phone?.trim() || null,
        service_type: payload.serviceType || 'MEMBER',
        refund_amount: Math.max(1, Math.round(Number(payload.refundAmount) || 1_000_000)),
        refund_method: payload.refundMethod,
        payout_status: payoutStatus,
        refund_date: refundDate,
        refund_month: refundMonth,
        notes: payload.notes?.trim() || null,
        created_by: this.authService.getCurrentUser()?.id ?? null
      })
      .select('*')
      .single()

    if (error || !data) {
      return {
        success: false,
        errorMessage: `Không thể tạo phiếu chi hoàn tiền: ${error?.message ?? 'unknown'}`
      }
    }
    return { success: true, data: mapRefundVoucher(data as RawRefundVoucherRow) }
  }

  async updateRefundVoucher(
    id: string,
    patch: UpdateRefundVoucherPayload
  ): Promise<ServiceActionResult<RefundVoucherRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const updateObj: Record<string, unknown> = {}
    if (patch.enrollmentMonth !== undefined) {
      updateObj.enrollment_month = toYearMonth(patch.enrollmentMonth) || patch.enrollmentMonth
    }
    if (patch.memberCode !== undefined) updateObj.member_code = patch.memberCode.trim().toUpperCase()
    if (patch.memberName !== undefined) updateObj.member_name = patch.memberName.trim()
    if (patch.phone !== undefined) updateObj.phone = patch.phone?.trim() || null
    if (patch.refundAmount !== undefined) {
      updateObj.refund_amount = Math.max(1, Math.round(Number(patch.refundAmount) || 1))
    }
    if (patch.refundMethod !== undefined) updateObj.refund_method = patch.refundMethod
    if (patch.payoutStatus !== undefined) updateObj.payout_status = patch.payoutStatus
    if (patch.refundDate !== undefined) {
      updateObj.refund_date = patch.refundDate || null
      if (patch.refundDate && patch.refundMonth === undefined) {
        updateObj.refund_month = patch.refundDate.slice(0, 7)
      }
    }
    if (patch.refundMonth !== undefined) {
      updateObj.refund_month = patch.refundMonth ? toYearMonth(patch.refundMonth) || patch.refundMonth : null
    }
    if (patch.notes !== undefined) updateObj.notes = patch.notes?.trim() || null

    const { data, error } = await client
      .from('refund_vouchers')
      .update(updateObj)
      .eq('id', id)
      .select('*')
      .single()

    if (error || !data) {
      return {
        success: false,
        errorMessage: `Không thể cập nhật phiếu chi hoàn tiền: ${error?.message ?? 'unknown'}`
      }
    }
    return { success: true, data: mapRefundVoucher(data as RawRefundVoucherRow) }
  }

  async deleteRefundVoucher(id: string): Promise<ServiceActionResult> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const { error } = await client.from('refund_vouchers').delete().eq('id', id)
    if (error) {
      return { success: false, errorMessage: `Không thể xóa phiếu chi hoàn tiền: ${error.message}` }
    }
    return { success: true }
  }

  async markRefundPaid(
    payload: MarkRefundPaidPayload
  ): Promise<ServiceActionResult<RefundVoucherRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const cleanDate = payload.refundDate?.trim() || getVnTodayDateString()
    const refundMonth = cleanDate.slice(0, 7)

    // Fetch existing voucher first so we know memberName, refundAmount, and linkedCashflowId
    const { data: existingRaw, error: fetchErr } = await client
      .from('refund_vouchers')
      .select('*')
      .eq('id', payload.voucherId)
      .single()

    if (fetchErr || !existingRaw) {
      return {
        success: false,
        errorMessage: `Không tìm thấy phiếu hoàn tiền: ${fetchErr?.message ?? 'unknown'}`
      }
    }
    const existing = mapRefundVoucher(existingRaw as RawRefundVoucherRow)

    let linkedCashflowId = existing.linkedCashflowId
    if (payload.syncToCashflow && !linkedCashflowId) {
      const { data: cfRow, error: cfErr } = await client
        .from('cashflow_entries')
        .insert({
          entry_date: cleanDate,
          entry_type: 'Chi',
          description: `Hoàn tiền thử thách (${existing.memberName})`,
          category: 'Hoàn tiền thử thách',
          amount: existing.refundAmount,
          payment_source: 'Chuyển khoản',
          notes: payload.notes?.trim()
            ? `${existing.voucherCode} — ${payload.notes.trim()}`
            : existing.voucherCode,
          created_by: this.authService.getCurrentUser()?.id ?? null
        })
        .select('id')
        .single()

      if (cfErr) {
        this.logger.warn(
          'RevenueService',
          `Không thể đồng bộ sang Sổ Chi và thu cho ${existing.voucherCode}: ${cfErr.message}`
        )
      } else if (cfRow?.id) {
        linkedCashflowId = String(cfRow.id)
      }
    }

    const updateObj: Record<string, unknown> = {
      payout_status: 'Đã chi',
      refund_date: cleanDate,
      refund_month: refundMonth,
      linked_cashflow_id: linkedCashflowId
    }
    if (payload.notes !== undefined && payload.notes !== null && payload.notes.trim() !== '') {
      updateObj.notes = payload.notes.trim()
    }

    const { data, error } = await client
      .from('refund_vouchers')
      .update(updateObj)
      .eq('id', payload.voucherId)
      .select('*')
      .single()

    if (error || !data) {
      return {
        success: false,
        errorMessage: `Không thể xác nhận đã chi hoàn tiền: ${error?.message ?? 'unknown'}`
      }
    }

    const updated = mapRefundVoucher(data as RawRefundVoucherRow)
    this.logger.info(
      'RevenueService',
      `Đã xác nhận chi hoàn tiền ${updated.voucherCode} (${updated.memberName}: ${updated.refundAmount.toLocaleString('vi-VN')} ₫).`
    )
    return { success: true, data: updated }
  }

  async updatePackagePrice(
    payload: UpdatePackagePricePayload
  ): Promise<ServiceActionResult<PackagePriceRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const { data, error } = await client
      .from('package_prices')
      .update({
        listed_price: Math.max(0, Math.round(Number(payload.listedPrice) || 0)),
        total_sessions:
          payload.totalSessions !== null && payload.totalSessions !== undefined
            ? Math.max(0, Math.round(Number(payload.totalSessions)))
            : null,
        default_duration_days:
          payload.defaultDurationDays !== null && payload.defaultDurationDays !== undefined
            ? Math.max(0, Math.round(Number(payload.defaultDurationDays)))
            : null
      })
      .eq('id', payload.id)
      .select('*')
      .single()

    if (error || !data) {
      return {
        success: false,
        errorMessage: `Không thể cập nhật bảng giá gói tập: ${error?.message ?? 'unknown'}`
      }
    }
    return { success: true, data: mapPackagePrice(data as RawCatalogPriceRow) }
  }

  async upsertFunnelStats(
    payload: UpsertRevenueFunnelPayload
  ): Promise<ServiceActionResult<RevenueFunnelRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    const yearMonth = toYearMonth(payload.yearMonth) || getVnTodayDateString().slice(0, 7)
    const { error } = await client.from('revenue_funnel_stats').upsert(
      {
        year_month: yearMonth,
        mess_leads_count: Math.max(0, Math.round(Number(payload.messLeadsCount) || 0)),
        trial_override:
          payload.trialOverride !== null && payload.trialOverride !== undefined
            ? Math.max(0, Math.round(Number(payload.trialOverride)))
            : null,
        notes: payload.notes?.trim() || null
      },
      { onConflict: 'year_month' }
    )

    if (error) {
      return {
        success: false,
        errorMessage: `Không thể lưu chỉ số phễu chuyển đổi: ${error.message}`
      }
    }

    const overviewRes = await this.getOverview(yearMonth)
    if (!overviewRes.success || !overviewRes.data) {
      return { success: false, errorMessage: overviewRes.errorMessage }
    }
    return { success: true, data: overviewRes.data.funnelStats }
  }
}
