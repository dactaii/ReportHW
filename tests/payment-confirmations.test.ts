import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildCashflowIncomeDescription,
  calculatePaymentBreakdown,
  CHALLENGE_DEDUCTION_REASON,
  CHALLENGE_DEPOSIT_DEDUCTION,
  createInitialPaymentCollectionState,
  mapPaymentMethodToCashflow,
  mapPaymentMethodToRevenue,
  PAYMENT_CONFIRMATION_METHODS,
  PAYMENT_METHOD_OPTIONS,
  recalculatePaymentForPackageChange,
  resolvePackageDefaultPrice,
  shouldCreatePendingPaymentConfirmation,
  validatePaymentCollection
} from '@shared/payment-confirmation-helpers'
import {
  canManagePaymentConfirmations,
  canSubmitPaymentConfirmation
} from '@shared/rbac'
import type { AuthUserProfile } from '@shared/types'
import { RollingLogger } from '../src/main/core/logger'
import type { SupabaseAuthService } from '../src/main/core/supabase/auth-service'
import type { SupabaseClientManager } from '../src/main/core/supabase/client-manager'
import {
  PaymentConfirmationService,
  type RawPaymentConfirmationRow
} from '../src/main/core/supabase/payment-confirmation-service'

interface MockRevenueOrderRow {
  id: string
  member_id: string | null
  member_code: string
  member_name: string
  package_type: string
  listed_price: number
  voucher_amount: number
  final_amount: number
  payment_method: string
  payment_date: string
  data_month: string
}

interface MockCashflowRow {
  id: string
  entry_date: string
  entry_type: string
  description: string
  category: string
  amount: number
  payment_source: string
}

function createStatefulMockHarness(initialUser: AuthUserProfile | null) {
  let currentUser = initialUser
  let seq = 1
  const nextUuid = (prefix: string): string => `${prefix}-${seq++}`

  const confirmations: RawPaymentConfirmationRow[] = []
  const revenueOrders: MockRevenueOrderRow[] = []
  const cashflowEntries: MockCashflowRow[] = []
  const packagePrices = [
    {
      id: 'price-1m',
      package_type: '1 tháng',
      service_type: 'MEMBER',
      listed_price: 2_000_000,
      total_sessions: null,
      default_duration_days: 30,
      is_active: true,
      display_order: 1,
      updated_at: '2026-12-01T00:00:00Z'
    },
    {
      id: 'price-3m',
      package_type: '3 tháng',
      service_type: 'MEMBER',
      listed_price: 7_200_000,
      total_sessions: null,
      default_duration_days: 90,
      is_active: true,
      display_order: 2,
      updated_at: '2026-12-01T00:00:00Z'
    },
    {
      id: 'price-ch',
      package_type: 'Challenge',
      service_type: 'MEMBER',
      listed_price: 1_000_000,
      total_sessions: 7,
      default_duration_days: 14,
      is_active: true,
      display_order: 4,
      updated_at: '2026-12-01T00:00:00Z'
    }
  ]

  const mockClient = {
    from: (table: string) => {
      if (table === 'package_prices') {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: packagePrices, error: null })
            })
          })
        }
      }

      if (table === 'payment_confirmations') {
        return {
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                const row: RawPaymentConfirmationRow = {
                  id: nextUuid('pay-req'),
                  member_id: (payload.member_id as string | null) ?? null,
                  member_code: (payload.member_code as string | null) ?? null,
                  member_name: String(payload.member_name),
                  member_phone: (payload.member_phone as string | null) ?? null,
                  source_action: String(payload.source_action),
                  package_id: (payload.package_id as string | null) ?? null,
                  package_name: String(payload.package_name),
                  package_start_date: (payload.package_start_date as string | null) ?? null,
                  package_end_date: (payload.package_end_date as string | null) ?? null,
                  coach_name: (payload.coach_name as string | null) ?? null,
                  original_price: Number(payload.original_price ?? 0),
                  discount_amount: Number(payload.discount_amount ?? 0),
                  discount_reason: (payload.discount_reason as string | null) ?? null,
                  final_amount: Number(payload.final_amount ?? 0),
                  payment_method: String(payload.payment_method ?? 'transfer'),
                  note: (payload.note as string | null) ?? null,
                  status: String(payload.status ?? 'pending'),
                  created_by: (payload.created_by as string | null) ?? null,
                  created_by_name: (payload.created_by_name as string | null) ?? null,
                  created_at: new Date().toISOString(),
                  confirmed_by: null,
                  confirmed_by_name: null,
                  confirmed_at: null,
                  rejection_reason: null,
                  revenue_record_id: null,
                  cashflow_record_id: null,
                  updated_at: new Date().toISOString()
                }
                confirmations.push(row)
                return { data: row, error: null }
              }
            })
          }),
          select: (_cols: string, opts?: { count?: string; head?: boolean }) => {
            let statusEq: string | null = null
            let limitNum = 500
            const chain = {
              eq: (_col: string, val: string) => {
                statusEq = val
                return chain
              },
              order: () => chain,
              limit: (lim: number) => {
                limitNum = lim
                return chain
              },
              then: (
                resolve: (val: { count?: number; data?: unknown[]; error: null }) => void
              ) => {
                const list = statusEq
                  ? confirmations.filter((c) => c.status === statusEq)
                  : [...confirmations]
                if (opts?.head) {
                  resolve({ count: list.length, error: null })
                } else {
                  resolve({ data: list.slice(0, limitNum), error: null })
                }
              }
            }
            return chain
          }
        }
      }

      throw new Error(`Unexpected table ${table}`)
    },

    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (!currentUser || currentUser.role !== 'admin') {
        return {
          data: null,
          error: { message: 'Chỉ tài khoản Quản lý (Admin) mới có quyền thực hiện.' }
        }
      }

      const target = confirmations.find((c) => c.id === args.p_request_id)
      if (!target) {
        return { data: null, error: { message: 'Không tìm thấy yêu cầu xác nhận thu tiền.' } }
      }

      if (fn === 'confirm_payment_request') {
        if (
          target.status !== 'pending' ||
          target.revenue_record_id !== null ||
          target.cashflow_record_id !== null
        ) {
          return {
            data: null,
            error: {
              message: `Khoản thu này đã được xử lý trước đó (trạng thái: ${target.status}).`
            }
          }
        }

        const finalAmount =
          args.p_final_amount !== null && args.p_final_amount !== undefined
            ? Number(args.p_final_amount)
            : Number(target.final_amount)

        if (!Number.isFinite(finalAmount) || finalAmount <= 0) {
          return { data: null, error: { message: 'Số tiền xác nhận thực thu phải lớn hơn 0đ.' } }
        }

        const method =
          (args.p_payment_method as string | null) || String(target.payment_method) || 'transfer'
        const txDate = (args.p_transaction_date as string | null) || '2026-12-01'
        const revMethod = mapPaymentMethodToRevenue(method as 'cash' | 'transfer' | 'vnpay_qr' | 'card')
        const cfSource = mapPaymentMethodToCashflow(method as 'cash' | 'transfer' | 'vnpay_qr' | 'card')
        const listedPrice =
          Number(target.original_price) > 0 ? Number(target.original_price) : finalAmount
        const voucherAmount = Math.max(0, listedPrice - finalAmount)

        const revId = nextUuid('rev')
        revenueOrders.push({
          id: revId,
          member_id: target.member_id,
          member_code: target.member_code ?? 'KH-AUTO',
          member_name: target.member_name,
          package_type: target.package_name,
          listed_price: listedPrice,
          voucher_amount: voucherAmount,
          final_amount: finalAmount,
          payment_method: revMethod,
          payment_date: txDate,
          data_month: txDate.slice(0, 7)
        })

        const cfId = nextUuid('cf')
        cashflowEntries.push({
          id: cfId,
          entry_date: txDate,
          entry_type: 'Thu',
          description: buildCashflowIncomeDescription(
            target.member_name,
            target.package_name,
            target.source_action as 'quick_add' | 'register' | 'renew' | 'upgrade'
          ),
          category: 'Doanh thu gói tập',
          amount: finalAmount,
          payment_source: cfSource
        })

        target.status = 'confirmed'
        target.final_amount = finalAmount
        target.discount_amount = voucherAmount
        target.payment_method = method
        target.confirmed_by = currentUser.id
        target.confirmed_by_name = currentUser.fullName
        target.confirmed_at = new Date().toISOString()
        target.revenue_record_id = revId
        target.cashflow_record_id = cfId

        return { data: { ...target }, error: null }
      }

      if (fn === 'reject_payment_request') {
        if (target.status !== 'pending') {
          return {
            data: null,
            error: {
              message: `Khoản thu này đã được xử lý trước đó (trạng thái: ${target.status}).`
            }
          }
        }
        target.status = 'rejected'
        target.rejection_reason = args.p_reason ? String(args.p_reason) : null
        target.confirmed_by = currentUser.id
        target.confirmed_by_name = currentUser.fullName
        target.confirmed_at = new Date().toISOString()
        return { data: { ...target }, error: null }
      }

      throw new Error(`Unexpected rpc ${fn}`)
    }
  }

  const logger = new RollingLogger({
    logsDir: join(tmpdir(), `hw-payment-test-${Date.now()}`),
    fileName: 'test.log',
    maxBytes: 1024 * 1024,
    maxBackups: 1
  })

  const service = new PaymentConfirmationService({
    clientManager: {
      getClientOrNull: () => mockClient
    } as unknown as SupabaseClientManager,
    authService: {
      getCurrentUser: () => currentUser
    } as unknown as SupabaseAuthService,
    logger,
    checkOnline: async () => ({ online: true })
  })

  return {
    service,
    confirmations,
    revenueOrders,
    cashflowEntries,
    setUser: (user: AuthUserProfile | null) => {
      currentUser = user
    }
  }
}

const RECEPTIONIST_USER: AuthUserProfile = {
  id: 'user-rec-1',
  email: 'letan@hwgym.vn',
  fullName: 'Lễ tân Quầy',
  role: 'receptionist',
  isActive: true
}

const ADMIN_USER: AuthUserProfile = {
  id: 'user-admin-1',
  email: 'admin@hwgym.vn',
  fullName: 'Quản lý HW',
  role: 'admin',
  isActive: true
}

describe('Payment Collection Helpers — Challenge Deduction, Custom Pricing & 0đ Trial (v1.8.5)', () => {
  it('computes Challenge -1.000.000đ deposit deduction and custom overrides with 0đ floor', () => {
    expect(CHALLENGE_DEPOSIT_DEDUCTION).toBe(1_000_000)
    expect(resolvePackageDefaultPrice('3 tháng')).toBe(7_200_000)
    expect(resolvePackageDefaultPrice('1 tháng')).toBe(2_000_000)
    expect(resolvePackageDefaultPrice('Trial')).toBe(0)

    // Challenge graduate renewing into 3 tháng -> 7.200.000 - 1.000.000 = 6.200.000
    const challengeRenewal = calculatePaymentBreakdown({
      originalPrice: 7_200_000,
      applyChallengeDeposit: true
    })
    expect(challengeRenewal).toEqual({
      originalPrice: 7_200_000,
      discountAmount: 1_000_000,
      finalAmount: 6_200_000
    })

    // Floor at 0đ when original price < 1.000.000đ
    const floored = calculatePaymentBreakdown({
      originalPrice: 800_000,
      applyChallengeDeposit: true
    })
    expect(floored).toEqual({
      originalPrice: 800_000,
      discountAmount: 1_000_000,
      finalAmount: 0
    })

    // Manual override updates discountAmount cleanly without negative amounts
    const manual = calculatePaymentBreakdown({
      originalPrice: 7_200_000,
      manualFinalAmount: 6_000_000
    })
    expect(manual).toEqual({
      originalPrice: 7_200_000,
      discountAmount: 1_200_000,
      finalAmount: 6_000_000
    })

    // Package switch recalculates price and preserves Challenge deduction toggle
    const initial = createInitialPaymentCollectionState('1 tháng', undefined, {
      applyChallengeDeposit: true
    })
    expect(initial.originalPrice).toBe(2_000_000)
    expect(initial.discountReason).toBe(CHALLENGE_DEDUCTION_REASON)
    expect(initial.finalAmount).toBe(1_000_000)

    const switched = recalculatePaymentForPackageChange(initial, '6 tháng')
    expect(switched.originalPrice).toBe(8_600_000)
    expect(switched.discountAmount).toBe(1_000_000)
    expect(switched.finalAmount).toBe(7_600_000)

    expect(
      validatePaymentCollection({ originalPrice: 2_000_000, discountAmount: 0, finalAmount: -100 }).valid
    ).toBe(false)
  })

  it('skips pending confirmation creation for 0đ Trial / free packages and creates for > 0đ', () => {
    expect(
      shouldCreatePendingPaymentConfirmation({
        finalAmount: 0,
        isFreeTrial: true,
        packageName: '1 tháng'
      })
    ).toBe(false)
    expect(
      shouldCreatePendingPaymentConfirmation({
        finalAmount: 500_000,
        isFreeTrial: true,
        packageName: '1 tháng'
      })
    ).toBe(false)
    expect(
      shouldCreatePendingPaymentConfirmation({
        finalAmount: 0,
        isFreeTrial: false,
        packageName: 'Trial'
      })
    ).toBe(false)
    expect(
      shouldCreatePendingPaymentConfirmation({
        finalAmount: 0,
        isFreeTrial: false,
        packageName: '1 tháng'
      })
    ).toBe(false)
    expect(
      shouldCreatePendingPaymentConfirmation({
        finalAmount: 2_000_000,
        isFreeTrial: false,
        packageName: '1 tháng'
      })
    ).toBe(true)
  })

  it('replaces VNPAY-QR with Trả theo đợt in PAYMENT_METHOD_OPTIONS and validates installment fields', () => {
    expect(PAYMENT_METHOD_OPTIONS).toHaveLength(4)
    expect(PAYMENT_METHOD_OPTIONS.map((o) => o.value)).toEqual([
      'transfer',
      'cash',
      'installment',
      'card'
    ])
    expect(PAYMENT_METHOD_OPTIONS.find((o) => o.value === 'installment')?.label).toBe(
      'Trả theo đợt'
    )

    expect(
      validatePaymentCollection({
        originalPrice: 7_200_000,
        discountAmount: 0,
        finalAmount: 7_200_000,
        paymentMethod: 'installment',
        installmentCount: 3,
        installmentFirstAmount: 2_400_000,
        installmentNextDueDate: '2027-01-28'
      }).valid
    ).toBe(true)

    expect(
      validatePaymentCollection({
        originalPrice: 7_200_000,
        discountAmount: 0,
        finalAmount: 7_200_000,
        paymentMethod: 'installment',
        installmentCount: 3,
        installmentFirstAmount: 7_200_000,
        installmentNextDueDate: '2027-01-28'
      }).valid
    ).toBe(false)

    expect(
      validatePaymentCollection({
        originalPrice: 7_200_000,
        discountAmount: 0,
        finalAmount: 7_200_000,
        paymentMethod: 'installment',
        installmentCount: 3,
        installmentFirstAmount: 2_400_000,
        installmentNextDueDate: ''
      }).valid
    ).toBe(false)
  })

  it('maps all payment methods safely into Doanh thu and Chi và thu constraints', () => {
    const validRevenueMethods = new Set(['Chuyển khoản', 'Tiền mặt', 'Khác'])
    const validCashflowSources = new Set(['Chuyển khoản', 'Tiền mặt', 'Khác'])
    for (const method of PAYMENT_CONFIRMATION_METHODS) {
      expect(validRevenueMethods.has(mapPaymentMethodToRevenue(method))).toBe(true)
      expect(validCashflowSources.has(mapPaymentMethodToCashflow(method))).toBe(true)
    }
  })
})

describe('Closed-Loop Confirmation Service — Idempotency, Rejections & RBAC (v1.8.5)', () => {
  it('skips inserting 0đ Trial quick-add and creates pending confirmation for > 0đ', async () => {
    const harness = createStatefulMockHarness(RECEPTIONIST_USER)

    const trialRes = await harness.service.createPendingConfirmation({
      memberId: 'mem-trial',
      memberCode: 'KH0999',
      memberName: 'Khách Học Thử',
      sourceAction: 'quick_add',
      packageName: '1 tháng',
      originalPrice: 2_000_000,
      discountAmount: 2_000_000,
      finalAmount: 0,
      paymentMethod: 'cash',
      isFreeTrial: true
    })
    expect(trialRes.success).toBe(true)
    expect(trialRes.data).toBeNull()
    expect(harness.confirmations).toHaveLength(0)

    const paidRes = await harness.service.createPendingConfirmation({
      memberId: 'mem-1',
      memberCode: 'KH0100',
      memberName: 'Nguyễn Minh Quân',
      memberPhone: '0901234567',
      sourceAction: 'quick_add',
      packageId: 'pkg-1',
      packageName: '3 tháng',
      originalPrice: 7_200_000,
      discountAmount: 1_000_000,
      discountReason: CHALLENGE_DEDUCTION_REASON,
      finalAmount: 6_200_000,
      paymentMethod: 'vnpay_qr',
      note: 'Đã quét QR tại quầy'
    })
    expect(paidRes.success).toBe(true)
    expect(paidRes.data).toBeTruthy()
    expect(paidRes.data?.status).toBe('pending')
    expect(paidRes.data?.finalAmount).toBe(6_200_000)
    expect(harness.confirmations).toHaveLength(1)
  })

  it('confirms once atomically (1 Doanh thu + 1 Chi và thu) and prevents duplicate receipts on double confirm', async () => {
    const harness = createStatefulMockHarness(RECEPTIONIST_USER)

    const created = await harness.service.createPendingConfirmation({
      memberId: 'mem-2',
      memberCode: 'KH0200',
      memberName: 'Trần Thị Hoa',
      sourceAction: 'upgrade',
      packageId: 'pkg-2',
      packageName: '3 tháng',
      originalPrice: 7_200_000,
      discountAmount: 1_000_000,
      discountReason: CHALLENGE_DEDUCTION_REASON,
      finalAmount: 6_200_000,
      paymentMethod: 'transfer'
    })
    expect(created.success).toBe(true)
    const requestId = created.data!.id

    // Switch to Admin to confirm
    harness.setUser(ADMIN_USER)
    const firstConfirm = await harness.service.confirmPaymentRequest({
      requestId,
      transactionDate: '2026-12-01'
    })
    expect(firstConfirm.success).toBe(true)
    expect(firstConfirm.data?.status).toBe('confirmed')
    expect(firstConfirm.data?.revenueRecordId).toBeTruthy()
    expect(firstConfirm.data?.cashflowRecordId).toBeTruthy()

    expect(harness.revenueOrders).toHaveLength(1)
    expect(harness.revenueOrders[0]).toMatchObject({
      member_code: 'KH0200',
      member_name: 'Trần Thị Hoa',
      package_type: '3 tháng',
      listed_price: 7_200_000,
      voucher_amount: 1_000_000,
      final_amount: 6_200_000,
      payment_method: 'Chuyển khoản'
    })

    expect(harness.cashflowEntries).toHaveLength(1)
    expect(harness.cashflowEntries[0]).toMatchObject({
      entry_date: '2026-12-01',
      entry_type: 'Thu',
      category: 'Doanh thu gói tập',
      amount: 6_200_000,
      description: '[Thu học phí] Trần Thị Hoa - 3 tháng (Nâng cấp)',
      payment_source: 'Chuyển khoản'
    })

    // Second confirmation attempt (double-click / second device) MUST fail & create ZERO duplicates
    const secondConfirm = await harness.service.confirmPaymentRequest({
      requestId,
      transactionDate: '2026-12-01'
    })
    expect(secondConfirm.success).toBe(false)
    expect(secondConfirm.errorMessage).toContain('đã được xử lý')
    expect(harness.revenueOrders).toHaveLength(1)
    expect(harness.cashflowEntries).toHaveLength(1)
  })

  it('rejects a pending confirmation without creating any Revenue or Cashflow records', async () => {
    const harness = createStatefulMockHarness(RECEPTIONIST_USER)

    const created = await harness.service.createPendingConfirmation({
      memberId: 'mem-3',
      memberCode: 'KH0300',
      memberName: 'Lê Văn Bình',
      sourceAction: 'renew',
      packageName: '1 tháng',
      originalPrice: 2_000_000,
      discountAmount: 0,
      finalAmount: 2_000_000,
      paymentMethod: 'cash'
    })
    const requestId = created.data!.id

    harness.setUser(ADMIN_USER)
    const rejected = await harness.service.rejectPaymentRequest({
      requestId,
      reason: 'Khách hủy gia hạn'
    })
    expect(rejected.success).toBe(true)
    expect(rejected.data?.status).toBe('rejected')
    expect(rejected.data?.rejectionReason).toBe('Khách hủy gia hạn')
    expect(harness.revenueOrders).toHaveLength(0)
    expect(harness.cashflowEntries).toHaveLength(0)
  })

  it('enforces RBAC: receptionist can submit & read prices, but only admin can list/confirm/reject queue', async () => {
    expect(canSubmitPaymentConfirmation('receptionist')).toBe(true)
    expect(canSubmitPaymentConfirmation('admin')).toBe(true)
    expect(canManagePaymentConfirmations('receptionist')).toBe(false)
    expect(canManagePaymentConfirmations('admin')).toBe(true)

    const harness = createStatefulMockHarness(RECEPTIONIST_USER)

    const pricesRes = await harness.service.listPackagePrices()
    expect(pricesRes.success).toBe(true)
    expect(pricesRes.data?.length).toBeGreaterThanOrEqual(3)

    const created = await harness.service.createPendingConfirmation({
      memberName: 'Học viên RBAC',
      sourceAction: 'register',
      packageName: '1 tháng',
      originalPrice: 2_000_000,
      discountAmount: 0,
      finalAmount: 2_000_000,
      paymentMethod: 'transfer'
    })
    expect(created.success).toBe(true)

    // Receptionist MUST be blocked from Admin queue actions
    const listDenied = await harness.service.listPaymentConfirmations()
    expect(listDenied.success).toBe(false)

    const countDenied = await harness.service.getPendingCount()
    expect(countDenied.success).toBe(false)

    const confirmDenied = await harness.service.confirmPaymentRequest({
      requestId: created.data!.id
    })
    expect(confirmDenied.success).toBe(false)

    const rejectDenied = await harness.service.rejectPaymentRequest({
      requestId: created.data!.id,
      reason: 'Test'
    })
    expect(rejectDenied.success).toBe(false)

    // Admin has full access
    harness.setUser(ADMIN_USER)
    const adminCount = await harness.service.getPendingCount()
    expect(adminCount.success).toBe(true)
    expect(adminCount.data).toBe(1)

    const adminList = await harness.service.listPaymentConfirmations({ status: 'pending' })
    expect(adminList.success).toBe(true)
    expect(adminList.data).toHaveLength(1)
  })
})
