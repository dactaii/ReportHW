import { getVnTodayDateString } from '@shared/checkin-constants'
import {
  PAYMENT_CONFIRMATION_METHODS,
  PAYMENT_CONFIRMATION_SOURCES,
  PAYMENT_CONFIRMATION_STATUSES,
  shouldCreatePendingPaymentConfirmation,
  validatePaymentCollection,
  type PaymentConfirmationMethod,
  type PaymentConfirmationSource,
  type PaymentConfirmationStatus
} from '@shared/payment-confirmation-helpers'
import {
  canManagePaymentConfirmations,
  canSubmitPaymentConfirmation
} from '@shared/rbac'
import {
  DEFAULT_PACKAGE_PRICES,
  normalizeRevenuePackageType
} from '@shared/revenue-helpers'
import type {
  ConfirmPaymentRequestPayload,
  CreatePaymentConfirmationPayload,
  PackagePriceRecord,
  PaymentConfirmationRecord,
  RejectPaymentRequestPayload,
  ServiceActionResult
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import type { SupabaseClientManager } from './client-manager'

export interface RawPaymentConfirmationRow {
  id: string
  member_id: string | null
  member_code: string | null
  member_name: string
  member_phone: string | null
  source_action: string
  package_id: string | null
  package_name: string
  package_start_date: string | null
  package_end_date: string | null
  coach_name: string | null
  original_price: number | string
  discount_amount: number | string
  discount_reason: string | null
  final_amount: number | string
  payment_method: string
  note: string | null
  status: string
  created_by: string | null
  created_by_name: string | null
  created_at: string
  confirmed_by: string | null
  confirmed_by_name: string | null
  confirmed_at: string | null
  rejection_reason: string | null
  revenue_record_id: string | null
  cashflow_record_id: string | null
  updated_at?: string | null
}

function toInt(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : 0
}

function normalizeSourceAction(raw: string): PaymentConfirmationSource {
  return PAYMENT_CONFIRMATION_SOURCES.includes(raw as PaymentConfirmationSource)
    ? (raw as PaymentConfirmationSource)
    : 'register'
}

function normalizePaymentMethod(raw: string): PaymentConfirmationMethod {
  return PAYMENT_CONFIRMATION_METHODS.includes(raw as PaymentConfirmationMethod)
    ? (raw as PaymentConfirmationMethod)
    : 'transfer'
}

function normalizeStatus(raw: string): PaymentConfirmationStatus {
  return PAYMENT_CONFIRMATION_STATUSES.includes(raw as PaymentConfirmationStatus)
    ? (raw as PaymentConfirmationStatus)
    : 'pending'
}

export function mapPaymentConfirmationRow(
  row: RawPaymentConfirmationRow
): PaymentConfirmationRecord {
  return {
    id: String(row.id),
    memberId: row.member_id ? String(row.member_id) : null,
    memberCode: row.member_code ? String(row.member_code) : null,
    memberName: String(row.member_name),
    memberPhone: row.member_phone ? String(row.member_phone) : null,
    sourceAction: normalizeSourceAction(String(row.source_action)),
    packageId: row.package_id ? String(row.package_id) : null,
    packageName: String(row.package_name),
    packageStartDate: row.package_start_date ? String(row.package_start_date) : null,
    packageEndDate: row.package_end_date ? String(row.package_end_date) : null,
    coachName: row.coach_name ? String(row.coach_name) : null,
    originalPrice: toInt(row.original_price),
    discountAmount: toInt(row.discount_amount),
    discountReason: row.discount_reason ? String(row.discount_reason) : null,
    finalAmount: toInt(row.final_amount),
    paymentMethod: normalizePaymentMethod(String(row.payment_method)),
    note: row.note ? String(row.note) : null,
    status: normalizeStatus(String(row.status)),
    createdBy: row.created_by ? String(row.created_by) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    confirmedBy: row.confirmed_by ? String(row.confirmed_by) : null,
    confirmedByName: row.confirmed_by_name ? String(row.confirmed_by_name) : null,
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    revenueRecordId: row.revenue_record_id ? String(row.revenue_record_id) : null,
    cashflowRecordId: row.cashflow_record_id ? String(row.cashflow_record_id) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString())
  }
}

function buildFallbackPackagePrices(): PackagePriceRecord[] {
  const now = new Date().toISOString()
  return DEFAULT_PACKAGE_PRICES.map((p) => ({
    id: `seed-${p.packageType}`,
    packageType: p.packageType,
    serviceType: p.serviceType,
    listedPrice: p.listedPrice,
    totalSessions: p.totalSessions,
    defaultDurationDays: p.defaultDurationDays,
    isActive: true,
    displayOrder: p.displayOrder,
    updatedAt: now
  }))
}

export class PaymentConfirmationService {
  private readonly clientManager: SupabaseClientManager
  private readonly authService: SupabaseAuthService
  private readonly logger: RollingLogger
  private readonly checkOnline: () => Promise<{ online: boolean; errorMessage?: string }>

  constructor(options: {
    clientManager: SupabaseClientManager
    authService: SupabaseAuthService
    logger: RollingLogger
    checkOnline?: () => Promise<{ online: boolean; errorMessage?: string }>
  }) {
    this.clientManager = options.clientManager
    this.authService = options.authService
    this.logger = options.logger
    this.checkOnline =
      options.checkOnline ?? (() => checkInternetConnectivity({ timeoutMs: 2500 }))
  }

  private async ensureAuthenticatedOnline(): Promise<
    | {
        ok: true
        user: NonNullable<ReturnType<SupabaseAuthService['getCurrentUser']>>
        client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>
      }
    | { ok: false; offline?: boolean; errorMessage: string }
  > {
    const user = this.authService.getCurrentUser()
    if (!user) {
      return { ok: false, errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }
    }
    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return { ok: false, errorMessage: 'Chưa cấu hình máy chủ Supabase.' }
    }
    const net = await this.checkOnline()
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
      }
    }
    return { ok: true, user, client }
  }

  private async ensureAdminOnline(): Promise<
    | {
        ok: true
        user: NonNullable<ReturnType<SupabaseAuthService['getCurrentUser']>>
        client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>
      }
    | { ok: false; offline?: boolean; errorMessage: string }
  > {
    const user = this.authService.getCurrentUser()
    if (!user) {
      return { ok: false, errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }
    }
    if (!canManagePaymentConfirmations(user.role)) {
      return {
        ok: false,
        errorMessage:
          'Chỉ tài khoản Quản lý (Admin) mới có quyền xem và xác nhận khoản thu trong Doanh thu.'
      }
    }
    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return { ok: false, errorMessage: 'Chưa cấu hình máy chủ Supabase.' }
    }
    const net = await this.checkOnline()
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
      }
    }
    return { ok: true, user, client }
  }

  async listPackagePrices(): Promise<ServiceActionResult<PackagePriceRecord[]>> {
    const user = this.authService.getCurrentUser()
    if (!user) {
      return { success: false, errorMessage: 'Vui lòng đăng nhập để xem bảng giá.' }
    }
    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return { success: true, data: buildFallbackPackagePrices() }
    }

    try {
      const { data, error } = await client
        .from('package_prices')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })

      if (error || !data || data.length === 0) {
        if (error) {
          this.logger.warn(
            'PaymentConfirmations',
            `Dùng bảng giá mặc định do chưa đọc được package_prices: ${error.message}`
          )
        }
        return { success: true, data: buildFallbackPackagePrices() }
      }

      const mapped: PackagePriceRecord[] = (data as Array<Record<string, unknown>>).map((row) => ({
        id: String(row.id),
        packageType: String(row.package_type),
        serviceType: String(row.service_type || 'MEMBER'),
        listedPrice: toInt(row.listed_price as number | string),
        totalSessions: row.total_sessions !== null && row.total_sessions !== undefined
          ? Number(row.total_sessions)
          : null,
        defaultDurationDays:
          row.default_duration_days !== null && row.default_duration_days !== undefined
            ? Number(row.default_duration_days)
            : null,
        isActive: Boolean(row.is_active),
        displayOrder: Number(row.display_order) || 0,
        updatedAt: String(row.updated_at ?? new Date().toISOString())
      }))
      return { success: true, data: mapped }
    } catch {
      return { success: true, data: buildFallbackPackagePrices() }
    }
  }

  async createPendingConfirmation(
    payload: CreatePaymentConfirmationPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord | null>> {
    const guard = await this.ensureAuthenticatedOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { user, client } = guard

    if (!canSubmitPaymentConfirmation(user.role)) {
      return {
        success: false,
        errorMessage: 'Tài khoản hiện tại không có quyền gửi yêu cầu xác nhận thu tiền.'
      }
    }

    const memberName = payload.memberName.trim()
    if (!memberName) {
      return { success: false, errorMessage: 'Thiếu họ tên học viên cho yêu cầu thu tiền.' }
    }

    const packageName =
      normalizeRevenuePackageType(payload.packageName) || payload.packageName.trim()
    if (!packageName) {
      return { success: false, errorMessage: 'Thiếu tên gói tập.' }
    }

    const validation = validatePaymentCollection({
      originalPrice: payload.originalPrice,
      discountAmount: payload.discountAmount,
      finalAmount: payload.finalAmount,
      isFreeTrial: payload.isFreeTrial
    })
    if (!validation.valid) {
      return { success: false, errorMessage: validation.error }
    }

    // 0đ Trial / free packages skip creating pending revenue confirmation items
    if (
      !shouldCreatePendingPaymentConfirmation({
        finalAmount: payload.finalAmount,
        isFreeTrial: payload.isFreeTrial,
        packageName
      })
    ) {
      return { success: true, data: null }
    }

    const originalPrice = Math.max(0, Math.round(payload.originalPrice))
    const discountAmount = Math.max(0, Math.round(payload.discountAmount))
    const finalAmount = Math.max(0, Math.round(payload.finalAmount))
    const paymentMethod = normalizePaymentMethod(payload.paymentMethod)
    const sourceAction = normalizeSourceAction(payload.sourceAction)

    try {
      const { data, error } = await client
        .from('payment_confirmations')
        .insert({
          member_id: payload.memberId ?? null,
          member_code: payload.memberCode?.trim() || null,
          member_name: memberName,
          member_phone: payload.memberPhone?.trim() || null,
          source_action: sourceAction,
          package_id: payload.packageId ?? null,
          package_name: packageName,
          package_start_date: payload.packageStartDate || null,
          package_end_date: payload.packageEndDate || null,
          coach_name: payload.coachName?.trim() || null,
          original_price: originalPrice,
          discount_amount: discountAmount,
          discount_reason: payload.discountReason?.trim() || null,
          final_amount: finalAmount,
          payment_method: paymentMethod,
          note: payload.note?.trim() || null,
          status: 'pending',
          created_by: user.id,
          created_by_name: user.fullName || user.email
        })
        .select('*')
        .single()

      if (error || !data) {
        this.logger.warn(
          'PaymentConfirmations',
          `Không thể tạo yêu cầu chờ xác nhận thu cho ${memberName}: ${error?.message ?? 'unknown'}`
        )
        return {
          success: false,
          errorMessage: `Không thể gửi yêu cầu xác nhận thu: ${error?.message ?? 'unknown'}`
        }
      }

      const mapped = mapPaymentConfirmationRow(data as RawPaymentConfirmationRow)
      this.logger.info(
        'PaymentConfirmations',
        `Đã gửi yêu cầu chờ xác nhận thu ${mapped.finalAmount.toLocaleString('vi-VN')} ₫ — ${mapped.memberName} (${mapped.packageName}).`
      )
      return { success: true, data: mapped }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: msg }
    }
  }

  async listPaymentConfirmations(params?: {
    status?: PaymentConfirmationStatus | 'all'
    limit?: number
  }): Promise<ServiceActionResult<PaymentConfirmationRecord[]>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    try {
      let query = client
        .from('payment_confirmations')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(Math.max(1, Math.min(500, params?.limit ?? 300)))

      if (params?.status && params.status !== 'all') {
        query = query.eq('status', params.status)
      }

      const { data, error } = await query
      if (error) {
        return {
          success: false,
          errorMessage: `Lỗi tải danh sách chờ xác nhận thu: ${error.message}`
        }
      }

      const rows = ((data ?? []) as RawPaymentConfirmationRow[]).map(mapPaymentConfirmationRow)
      return { success: true, data: rows }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: msg }
    }
  }

  async getPendingCount(): Promise<ServiceActionResult<number>> {
    const user = this.authService.getCurrentUser()
    if (!user) {
      return { success: false, errorMessage: 'Chưa đăng nhập.' }
    }
    if (!canManagePaymentConfirmations(user.role)) {
      return { success: false, errorMessage: 'Chỉ Quản lý (Admin) mới có quyền xem số chờ thu.' }
    }
    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return { success: true, data: 0 }
    }

    try {
      const { count, error } = await client
        .from('payment_confirmations')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')

      if (error) {
        // Quietly return 0 if migration hasn't been applied yet
        return { success: true, data: 0 }
      }
      return { success: true, data: Math.max(0, Number(count ?? 0)) }
    } catch {
      return { success: true, data: 0 }
    }
  }

  async confirmPaymentRequest(
    payload: ConfirmPaymentRequestPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    if (!payload.requestId) {
      return { success: false, errorMessage: 'Thiếu mã yêu cầu thu tiền.' }
    }

    if (payload.finalAmount !== undefined) {
      const amt = Math.round(Number(payload.finalAmount))
      if (!Number.isFinite(amt) || amt <= 0) {
        return {
          success: false,
          errorMessage: 'Số tiền xác nhận thực thu phải lớn hơn 0đ.'
        }
      }
    }

    try {
      const { data, error } = await client.rpc('confirm_payment_request', {
        p_request_id: payload.requestId,
        p_final_amount:
          payload.finalAmount !== undefined
            ? Math.round(Number(payload.finalAmount))
            : null,
        p_payment_method: payload.paymentMethod ?? null,
        p_note: payload.note !== undefined ? (payload.note?.trim() ?? '') : null,
        p_transaction_date: payload.transactionDate?.trim() || getVnTodayDateString()
      })

      if (error || !data) {
        const msg = error?.message ?? 'Không thể xác nhận đã thu tiền.'
        return { success: false, errorMessage: msg }
      }

      const mapped = mapPaymentConfirmationRow(data as RawPaymentConfirmationRow)
      this.logger.info(
        'PaymentConfirmations',
        `Admin đã xác nhận thu ${mapped.finalAmount.toLocaleString('vi-VN')} ₫ cho ${mapped.memberName} (${mapped.packageName}).`
      )
      return { success: true, data: mapped }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: msg }
    }
  }

  async rejectPaymentRequest(
    payload: RejectPaymentRequestPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    if (!payload.requestId) {
      return { success: false, errorMessage: 'Thiếu mã yêu cầu thu tiền.' }
    }

    try {
      const { data, error } = await client.rpc('reject_payment_request', {
        p_request_id: payload.requestId,
        p_reason: payload.reason?.trim() || null
      })

      if (error || !data) {
        return {
          success: false,
          errorMessage: error?.message ?? 'Không thể từ chối yêu cầu thu tiền.'
        }
      }

      const mapped = mapPaymentConfirmationRow(data as RawPaymentConfirmationRow)
      this.logger.info(
        'PaymentConfirmations',
        `Admin đã từ chối khoản thu ${mapped.memberName} (${mapped.packageName}).`
      )
      return { success: true, data: mapped }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: msg }
    }
  }
}
