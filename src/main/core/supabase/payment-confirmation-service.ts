import { getVnTodayDateString } from '@shared/checkin-constants'
import { buildFallbackPackagePriceRecords } from '@shared/package-catalog-helpers'
import {
  PAYMENT_CONFIRMATION_DIRECTIONS,
  PAYMENT_CONFIRMATION_METHODS,
  PAYMENT_CONFIRMATION_SOURCES,
  PAYMENT_CONFIRMATION_STATUSES,
  shouldCreatePendingPaymentConfirmation,
  validatePaymentCollection,
  validatePositiveVndAmount,
  type PaymentConfirmationDirection,
  type PaymentConfirmationMethod,
  type PaymentConfirmationSource,
  type PaymentConfirmationStatus
} from '@shared/payment-confirmation-helpers'
import { isChallengePackageType } from '@shared/member-helpers'
import {
  canManagePaymentConfirmations,
  canSubmitPaymentConfirmation
} from '@shared/rbac'
import {
  buildInstallmentSchedule,
  normalizeRevenuePackageType,
  type InstallmentItem,
  type RevenuePaymentMethod
} from '@shared/revenue-helpers'
import type {
  ConfirmPaymentRequestPayload,
  CreatePaymentConfirmationPayload,
  PackagePriceRecord,
  PaymentConfirmationRecord,
  RejectPaymentRequestPayload,
  ServiceActionResult,
  SubmitChallengeRefundPayload
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import type { SupabaseClientManager } from './client-manager'
import { mapCatalogPriceRow, type RawCatalogPriceRow } from './package-catalog-service'

export interface RawPaymentConfirmationRow {
  id: string
  direction?: string | null
  member_id: string | null
  member_code: string | null
  member_name: string
  member_phone: string | null
  source_action: string
  package_id: string | null
  member_package_id?: string | null
  package_name: string
  package_start_date: string | null
  package_end_date: string | null
  coach_name: string | null
  original_price: number | string
  discount_amount: number | string
  discount_reason: string | null
  final_amount: number | string
  payment_method: string
  installment_count?: number | null
  installment_first_amount?: number | string | null
  installment_next_due_date?: string | null
  installment_schedule?: InstallmentItem[] | null
  installment_first_method?: string | null
  bank_name?: string | null
  bank_account?: string | null
  bank_account_holder?: string | null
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
  refund_voucher_id?: string | null
  cashflow_record_id: string | null
  updated_at?: string | null
}

function toInt(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : 0
}

function normalizeDirection(
  raw?: string | null,
  sourceAction?: string | null
): PaymentConfirmationDirection {
  if (raw && PAYMENT_CONFIRMATION_DIRECTIONS.includes(raw as PaymentConfirmationDirection)) {
    return raw as PaymentConfirmationDirection
  }
  return sourceAction === 'challenge_refund' ? 'expense' : 'income'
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
  const sourceAction = normalizeSourceAction(String(row.source_action))
  return {
    id: String(row.id),
    direction: normalizeDirection(row.direction, row.source_action),
    memberId: row.member_id ? String(row.member_id) : null,
    memberCode: row.member_code ? String(row.member_code) : null,
    memberName: String(row.member_name),
    memberPhone: row.member_phone ? String(row.member_phone) : null,
    sourceAction,
    packageId: row.package_id ? String(row.package_id) : null,
    memberPackageId: row.member_package_id ? String(row.member_package_id) : null,
    packageName: String(row.package_name),
    packageStartDate: row.package_start_date ? String(row.package_start_date) : null,
    packageEndDate: row.package_end_date ? String(row.package_end_date) : null,
    coachName: row.coach_name ? String(row.coach_name) : null,
    originalPrice: toInt(row.original_price),
    discountAmount: toInt(row.discount_amount),
    discountReason: row.discount_reason ? String(row.discount_reason) : null,
    finalAmount: toInt(row.final_amount),
    paymentMethod: normalizePaymentMethod(String(row.payment_method)),
    installmentCount:
      row.installment_count !== null && row.installment_count !== undefined
        ? Math.max(1, toInt(row.installment_count))
        : 1,
    installmentFirstAmount:
      row.installment_first_amount !== null && row.installment_first_amount !== undefined
        ? toInt(row.installment_first_amount)
        : null,
    installmentNextDueDate: row.installment_next_due_date
      ? String(row.installment_next_due_date)
      : null,
    installmentSchedule: Array.isArray(row.installment_schedule)
      ? row.installment_schedule
      : null,
    installmentFirstMethod:
      row.installment_first_method === 'cash' ||
      row.installment_first_method === 'card' ||
      row.installment_first_method === 'transfer'
        ? row.installment_first_method
        : null,
    bankName: row.bank_name ? String(row.bank_name) : null,
    bankAccount: row.bank_account ? String(row.bank_account) : null,
    bankAccountHolder: row.bank_account_holder ? String(row.bank_account_holder) : null,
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
    refundVoucherId: row.refund_voucher_id ? String(row.refund_voucher_id) : null,
    cashflowRecordId: row.cashflow_record_id ? String(row.cashflow_record_id) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString())
  }
}

function buildFallbackPackagePrices(): PackagePriceRecord[] {
  return buildFallbackPackagePriceRecords()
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

      const mapped: PackagePriceRecord[] = (data as unknown as RawCatalogPriceRow[]).map(
        mapCatalogPriceRow
      )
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
      isFreeTrial: payload.isFreeTrial,
      paymentMethod: payload.paymentMethod,
      installmentCount: payload.installmentCount,
      installmentFirstAmount: payload.installmentFirstAmount,
      installmentNextDueDate: payload.installmentNextDueDate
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

    const isInstallment = paymentMethod === 'installment'
    const installmentCount = isInstallment
      ? Math.max(2, Math.min(12, Math.round(Number(payload.installmentCount) || 2)))
      : 1
    const installmentFirstMethod = isInstallment
      ? payload.installmentFirstMethod === 'cash' || payload.installmentFirstMethod === 'card'
        ? payload.installmentFirstMethod
        : 'transfer'
      : null
    const installmentFirstAmount = isInstallment
      ? Math.max(1, Math.round(Number(payload.installmentFirstAmount) || Math.round(finalAmount / installmentCount)))
      : null
    const installmentNextDueDate = isInstallment
      ? payload.installmentNextDueDate?.trim() || null
      : null
    const firstRevMethod: RevenuePaymentMethod =
      installmentFirstMethod === 'cash'
        ? 'Tiền mặt'
        : installmentFirstMethod === 'card'
          ? 'Khác'
          : 'Chuyển khoản'
    const installmentSchedule = isInstallment
      ? Array.isArray(payload.installmentSchedule) && payload.installmentSchedule.length > 0
        ? payload.installmentSchedule
        : buildInstallmentSchedule({
            totalAmount: finalAmount,
            installmentCount,
            firstAmount: installmentFirstAmount ?? undefined,
            firstPaidDate: getVnTodayDateString(),
            nextDueDate: installmentNextDueDate,
            firstMethod: firstRevMethod,
            markFirstPaid: true
          })
      : null

    try {
      const { data, error } = await client
        .from('payment_confirmations')
        .insert({
          direction: 'income',
          member_id: payload.memberId ?? null,
          member_code: payload.memberCode?.trim() || null,
          member_name: memberName,
          member_phone: payload.memberPhone?.trim() || null,
          source_action: sourceAction,
          package_id: payload.packageId ?? null,
          member_package_id: payload.memberPackageId ?? null,
          package_name: packageName,
          package_start_date: payload.packageStartDate || null,
          package_end_date: payload.packageEndDate || null,
          coach_name: payload.coachName?.trim() || null,
          original_price: originalPrice,
          discount_amount: discountAmount,
          discount_reason: payload.discountReason?.trim() || null,
          final_amount: finalAmount,
          payment_method: paymentMethod,
          installment_count: installmentCount,
          installment_first_amount: installmentFirstAmount,
          installment_next_due_date: installmentNextDueDate,
          installment_schedule: installmentSchedule,
          installment_first_method: installmentFirstMethod,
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

      if (payload.memberPackageId) {
        await client
          .from('member_packages')
          .update({ challenge_resolution: 'pending_renewal' })
          .eq('id', payload.memberPackageId)
          .eq('challenge_status', 'passed')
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

  async submitChallengeRefundRequest(
    payload: SubmitChallengeRefundPayload
  ): Promise<ServiceActionResult<PaymentConfirmationRecord>> {
    const guard = await this.ensureAuthenticatedOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { user, client } = guard

    if (!payload.memberPackageId || !payload.memberId) {
      return {
        success: false,
        errorMessage: 'Thiếu thông tin gói Challenge hoặc học viên.'
      }
    }

    const amountValidation = validatePositiveVndAmount(
      payload.refundAmount,
      'Số tiền hoàn cọc Challenge phải lớn hơn 0đ.'
    )
    if (!amountValidation.valid) {
      return { success: false, errorMessage: amountValidation.error }
    }
    const refundAmount = amountValidation.amount

    const paymentMethod = normalizePaymentMethod(payload.paymentMethod)
    if (paymentMethod !== 'transfer' && paymentMethod !== 'cash') {
      return {
        success: false,
        errorMessage: 'Hình thức hoàn tiền chỉ hỗ trợ Chuyển khoản hoặc Tiền mặt.'
      }
    }

    try {
      const { data: pkgRaw, error: pkgErr } = await client
        .from('member_packages')
        .select(
          'id, member_id, package_type, total_sessions, sessions_used, start_date, end_date, challenge_status, challenge_resolution, challenge_target_sessions'
        )
        .eq('id', payload.memberPackageId)
        .maybeSingle()

      if (pkgErr || !pkgRaw) {
        return {
          success: false,
          errorMessage: pkgErr?.message ?? 'Không tìm thấy gói Challenge cần hoàn tiền.'
        }
      }

      const pkg = pkgRaw as {
        id: string
        member_id: string
        package_type: string
        total_sessions: number | null
        sessions_used: number
        start_date: string
        end_date: string | null
        challenge_status: string | null
        challenge_resolution: string | null
        challenge_target_sessions: number | null
      }

      const target = Math.max(
        1,
        Number(pkg.challenge_target_sessions ?? pkg.total_sessions ?? 7)
      )
      const isPassedChallenge =
        pkg.challenge_status === 'passed' ||
        (isChallengePackageType(pkg.package_type) && Number(pkg.sessions_used || 0) >= target)

      if (!isPassedChallenge) {
        return {
          success: false,
          errorMessage: 'Học viên chưa đạt đủ điều kiện TT thành công (7/7 buổi trong 14 ngày).'
        }
      }

      if (pkg.challenge_resolution === 'pending_refund') {
        return {
          success: false,
          errorMessage: 'Gói Challenge này đang chờ Admin duyệt hoàn tiền.'
        }
      }
      if (pkg.challenge_resolution === 'pending_renewal') {
        return {
          success: false,
          errorMessage: 'Gói Challenge này đang chờ Admin xác nhận thu gia hạn.'
        }
      }
      if (pkg.challenge_resolution === 'refunded') {
        return {
          success: false,
          errorMessage: 'Gói Challenge này đã được hoàn cọc trước đó.'
        }
      }
      if (pkg.challenge_resolution === 'renewed') {
        return {
          success: false,
          errorMessage: 'Học viên đã gia hạn / trừ cọc cho gói Challenge này.'
        }
      }

      const { data: existingPending } = await client
        .from('payment_confirmations')
        .select('id')
        .eq('member_package_id', payload.memberPackageId)
        .eq('direction', 'expense')
        .eq('status', 'pending')
        .limit(1)

      if (existingPending && existingPending.length > 0) {
        return {
          success: false,
          errorMessage: 'Đã có yêu cầu hoàn tiền đang chờ Admin duyệt cho gói Challenge này.'
        }
      }

      const memberName = payload.memberName.trim() || 'Học viên Challenge'
      const packageName = payload.packageName.trim() || pkg.package_type

      const { data, error } = await client
        .from('payment_confirmations')
        .insert({
          direction: 'expense',
          member_id: payload.memberId,
          member_code: payload.memberCode?.trim() || null,
          member_name: memberName,
          member_phone: payload.memberPhone?.trim() || null,
          source_action: 'challenge_refund',
          package_id: payload.memberPackageId,
          member_package_id: payload.memberPackageId,
          package_name: packageName,
          package_start_date: payload.packageStartDate || pkg.start_date || null,
          package_end_date: payload.packageEndDate || pkg.end_date || null,
          coach_name: null,
          original_price: refundAmount,
          discount_amount: 0,
          discount_reason: 'Hoàn cọc Challenge đạt 7/7 buổi',
          final_amount: refundAmount,
          payment_method: paymentMethod,
          bank_name: paymentMethod === 'transfer' ? payload.bankName?.trim() || null : null,
          bank_account: paymentMethod === 'transfer' ? payload.bankAccount?.trim() || null : null,
          bank_account_holder:
            paymentMethod === 'transfer' ? payload.bankAccountHolder?.trim() || null : null,
          note: payload.note?.trim() || null,
          status: 'pending',
          created_by: user.id,
          created_by_name: user.fullName || user.email
        })
        .select('*')
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: `Không thể gửi yêu cầu hoàn tiền: ${error?.message ?? 'unknown'}`
        }
      }

      const { error: lockErr } = await client
        .from('member_packages')
        .update({
          challenge_status: 'passed',
          challenge_resolution: 'pending_refund'
        })
        .eq('id', payload.memberPackageId)

      if (lockErr) {
        this.logger.warn(
          'PaymentConfirmations',
          `Đã tạo phiếu hoàn tiền nhưng lỗi khóa trạng thái gói ${payload.memberPackageId}: ${lockErr.message}`
        )
      }

      const mapped = mapPaymentConfirmationRow(data as RawPaymentConfirmationRow)
      this.logger.info(
        'PaymentConfirmations',
        `Đã gửi yêu cầu hoàn cọc Challenge ${mapped.finalAmount.toLocaleString('vi-VN')} ₫ — ${mapped.memberName}.`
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
        p_transaction_date: payload.transactionDate?.trim() || getVnTodayDateString(),
        p_installment_first_amount:
          payload.installmentFirstAmount !== undefined && payload.installmentFirstAmount !== null
            ? Math.round(Number(payload.installmentFirstAmount))
            : null,
        p_installment_next_due_date: payload.installmentNextDueDate?.trim() || null,
        p_installment_first_method: payload.installmentFirstMethod ?? null
      })

      if (error || !data) {
        const msg = error?.message ?? 'Không thể xác nhận đã thu tiền.'
        return { success: false, errorMessage: msg }
      }

      const mapped = mapPaymentConfirmationRow(data as RawPaymentConfirmationRow)
      this.logger.info(
        'PaymentConfirmations',
        mapped.direction === 'expense'
          ? `Admin đã xác nhận chi hoàn cọc ${mapped.finalAmount.toLocaleString('vi-VN')} ₫ cho ${mapped.memberName} (${mapped.packageName}).`
          : `Admin đã xác nhận thu ${mapped.finalAmount.toLocaleString('vi-VN')} ₫ cho ${mapped.memberName} (${mapped.packageName}).`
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
      return { success: false, errorMessage: 'Thiếu mã yêu cầu thu/chi tiền.' }
    }

    try {
      const { data, error } = await client.rpc('reject_payment_request', {
        p_request_id: payload.requestId,
        p_reason: payload.reason?.trim() || null
      })

      if (error || !data) {
        return {
          success: false,
          errorMessage: error?.message ?? 'Không thể từ chối yêu cầu thu/chi tiền.'
        }
      }

      const mapped = mapPaymentConfirmationRow(data as RawPaymentConfirmationRow)
      this.logger.info(
        'PaymentConfirmations',
        mapped.direction === 'expense'
          ? `Admin đã từ chối yêu cầu hoàn cọc ${mapped.memberName} (${mapped.packageName}).`
          : `Admin đã từ chối khoản thu ${mapped.memberName} (${mapped.packageName}).`
      )
      return { success: true, data: mapped }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: msg }
    }
  }
}
