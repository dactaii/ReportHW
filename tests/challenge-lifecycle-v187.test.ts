import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildChallengeValidDateCounts,
  CHALLENGE_DEFAULT_REFUND_AMOUNT,
  countValidChallengeSessions,
  evaluateChallengeStatus,
  evaluatePackageChallengeStatus,
  formatChallengeBadgeText,
  getCheckinEligibilityWarning,
  resolveChallengeEndDate
} from '@shared/challenge-helpers'
import {
  buildBankDetailsSummary,
  buildCashflowRefundDescription,
  getSourceActionLabel
} from '@shared/payment-confirmation-helpers'
import type { AuthUserProfile } from '@shared/types'
import { RollingLogger } from '../src/main/core/logger'
import type { SupabaseAuthService } from '../src/main/core/supabase/auth-service'
import { recalculateChallengePackageStatus, syncExpiredChallengePackages } from '../src/main/core/supabase/challenge-sync'
import { CheckinService } from '../src/main/core/supabase/checkin-service'
import type { SupabaseClientManager } from '../src/main/core/supabase/client-manager'
import {
  PaymentConfirmationService,
  type RawPaymentConfirmationRow
} from '../src/main/core/supabase/payment-confirmation-service'

interface MockPackageDb {
  id: string
  member_id: string
  service_type: string
  package_type: string
  is_unlimited: boolean
  total_sessions: number | null
  sessions_used: number
  start_date: string
  end_date: string | null
  pause_days: number
  status: string
  coach_name: string | null
  notes: string | null
  challenge_status: string | null
  challenge_resolution: string | null
  challenge_completed_at: string | null
  challenge_target_sessions: number
  created_at: string
  updated_at: string
}

interface MockMemberDb {
  id: string
  member_code: string
  full_name: string
  phone: string | null
  dob: string | null
  notes: string | null
}

interface MockCheckinDb {
  id: string
  member_id: string
  package_id: string | null
  checkin_date: string
  time_slot: string
  arrival_time: string | null
  service_content: string | null
  coach_name: string
  status: string
  notes: string | null
  is_extra_session: boolean
  extra_session_reason: string | null
  created_by: string | null
  created_by_name: string | null
  created_at: string
  updated_at: string
}

interface MockCashflowDb {
  id: string
  entry_date: string
  entry_type: 'Thu' | 'Chi'
  description: string
  category: string
  amount: number
  payment_source: string
  notes: string | null
}

interface MockRefundVoucherDb {
  id: string
  voucher_code: string
  revenue_order_id: string | null
  enrollment_month: string
  member_code: string
  member_name: string
  refund_amount: number
  refund_method: string
  payout_status: string
  refund_date: string
  linked_cashflow_id: string | null
}

interface MockRevenueOrderDb {
  id: string
  member_id: string | null
  member_code: string
  member_name: string
  package_type: string
  is_challenge: boolean
  linked_package_id: string | null
  challenge_passed: boolean
  challenge_back: boolean
  refund_reward_type: string
  final_amount: number
}

function createChallengeLifecycleHarness(initialUser: AuthUserProfile) {
  let currentUser = initialUser
  let seq = 1
  const nextId = (prefix: string): string => `${prefix}-${seq++}`

  const members: MockMemberDb[] = [
    {
      id: 'mem-1',
      member_code: 'HV-CH1',
      full_name: 'Nguyễn Văn Thử Thách',
      phone: '0901234567',
      dob: '1995-05-10',
      notes: null
    }
  ]

  const packages: MockPackageDb[] = [
    {
      id: 'pkg-ch-1',
      member_id: 'mem-1',
      service_type: 'MEMBER',
      package_type: 'Challenge 14 ngày',
      is_unlimited: false,
      total_sessions: 7,
      sessions_used: 0,
      start_date: '2026-11-30',
      end_date: '2026-12-14',
      pause_days: 0,
      status: 'Đang hoạt động',
      coach_name: null,
      notes: 'Đăng ký mới',
      challenge_status: 'in_progress',
      challenge_resolution: null,
      challenge_completed_at: null,
      challenge_target_sessions: 7,
      created_at: '2026-11-30T02:00:00Z',
      updated_at: '2026-11-30T02:00:00Z'
    }
  ]

  const checkins: MockCheckinDb[] = []
  const confirmations: RawPaymentConfirmationRow[] = []
  const cashflowEntries: MockCashflowDb[] = []
  const refundVouchers: MockRefundVoucherDb[] = []
  const revenueOrders: MockRevenueOrderDb[] = [
    {
      id: 'rev-ch-1',
      member_id: 'mem-1',
      member_code: 'HV-CH1',
      member_name: 'Nguyễn Văn Thử Thách',
      package_type: 'Challenge',
      is_challenge: true,
      linked_package_id: 'pkg-ch-1',
      challenge_passed: false,
      challenge_back: false,
      refund_reward_type: 'Không',
      final_amount: 1_000_000
    }
  ]

  function filterRows<T extends Record<string, unknown>>(
    rows: T[],
    filters: Array<{ op: string; col: string; val: unknown }>
  ): T[] {
    return rows.filter((row) =>
      filters.every((f) => {
        if (f.op === 'eq') return row[f.col] === f.val
        if (f.op === 'in' && Array.isArray(f.val)) return f.val.includes(row[f.col])
        return true
      })
    )
  }

  function hydrateJoinedRows(table: string, rows: Record<string, unknown>[]): Record<string, unknown>[] {
    if (table === 'member_packages') {
      return rows.map((pkg) => ({
        ...pkg,
        members: members.find((m) => m.id === pkg.member_id) ?? null
      }))
    }
    if (table === 'member_checkins') {
      return rows.map((c) => ({
        ...c,
        members: members.find((m) => m.id === c.member_id) ?? null,
        member_packages: packages.find((p) => p.id === c.package_id) ?? null
      }))
    }
    return rows
  }

  function simulateTriggerRecalc(pkgId: string | null): void {
    if (!pkgId) return
    const pkg = packages.find((p) => p.id === pkgId)
    if (!pkg) return
    const effectiveEnd = resolveChallengeEndDate(pkg.start_date, pkg.end_date)
    const valid = countValidChallengeSessions(
      checkins
        .filter((c) => c.package_id === pkgId)
        .map((c) => ({
          checkinDate: c.checkin_date,
          status: c.status,
          isExtraSession: c.is_extra_session
        })),
      pkg.start_date,
      effectiveEnd
    )
    pkg.sessions_used = valid
    if (valid >= pkg.challenge_target_sessions) {
      pkg.challenge_status = 'passed'
      pkg.challenge_completed_at = pkg.challenge_completed_at ?? new Date().toISOString()
      pkg.challenge_resolution = pkg.challenge_resolution ?? 'pending'
      pkg.status = 'Hết buổi'
      for (const ro of revenueOrders) {
        if (ro.linked_package_id === pkg.id && ro.is_challenge) {
          ro.challenge_passed = true
        }
      }
    } else if (!pkg.challenge_resolution || pkg.challenge_resolution === 'pending') {
      pkg.challenge_status = 'in_progress'
      pkg.challenge_completed_at = null
      pkg.challenge_resolution = null
      pkg.status = 'Đang hoạt động'
      for (const ro of revenueOrders) {
        if (ro.linked_package_id === pkg.id && ro.is_challenge) {
          ro.challenge_passed = false
        }
      }
    }
  }

  function buildTableApi<T extends Record<string, unknown>>(
    table: string,
    store: T[],
    onAfterWrite?: (affected: T[]) => void
  ) {
    const createSelectChain = (filters: Array<{ op: string; col: string; val: unknown }> = []) => {
      const chain = {
        eq: (col: string, val: unknown) => {
          filters.push({ op: 'eq', col, val })
          return chain
        },
        in: (col: string, val: unknown[]) => {
          filters.push({ op: 'in', col, val })
          return chain
        },
        or: () => chain,
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          const matched = hydrateJoinedRows(table, filterRows(store, filters))
          return { data: matched[0] ?? null, error: null }
        },
        single: async () => {
          const matched = hydrateJoinedRows(table, filterRows(store, filters))
          return { data: matched[0] ?? null, error: null }
        },
        then: (resolve: (res: { data: unknown[]; error: null }) => void) => {
          const matched = hydrateJoinedRows(table, filterRows(store, filters))
          resolve({ data: matched, error: null })
        }
      }
      return chain
    }

    return {
      select: () => createSelectChain([]),
      insert: (payload: Record<string, unknown>) => {
        const now = new Date().toISOString()
        const newRow = {
          id: nextId(table.slice(0, 3)),
          created_at: now,
          updated_at: now,
          ...payload
        } as unknown as T
        store.push(newRow)
        onAfterWrite?.([newRow])
        return {
          select: () => ({
            single: async () => ({
              data: hydrateJoinedRows(table, [newRow])[0],
              error: null
            })
          })
        }
      },
      update: (patch: Record<string, unknown>) => {
        const filters: Array<{ op: string; col: string; val: unknown }> = []
        const applyUpdate = () => {
          const matched = filterRows(store, filters)
          for (const row of matched) {
            Object.assign(row, patch, { updated_at: new Date().toISOString() })
          }
          onAfterWrite?.(matched)
          return matched
        }
        const updChain = {
          eq: (col: string, val: unknown) => {
            filters.push({ op: 'eq', col, val })
            return updChain
          },
          select: () => ({
            single: async () => {
              const matched = applyUpdate()
              return {
                data: hydrateJoinedRows(table, matched)[0] ?? null,
                error: null
              }
            }
          }),
          then: (resolve: (res: { error: null }) => void) => {
            applyUpdate()
            resolve({ error: null })
          }
        }
        return updChain
      },
      delete: () => {
        const filters: Array<{ op: string; col: string; val: unknown }> = []
        return {
          eq: (col: string, val: unknown) => {
            filters.push({ op: 'eq', col, val })
            return {
              then: (resolve: (res: { error: null }) => void) => {
                const matched = filterRows(store, filters)
                for (let i = store.length - 1; i >= 0; i -= 1) {
                  if (matched.includes(store[i])) {
                    store.splice(i, 1)
                  }
                }
                onAfterWrite?.(matched)
                resolve({ error: null })
              }
            }
          }
        }
      }
    }
  }

  const client = {
    from: (table: string) => {
      if (table === 'members') {
        return buildTableApi(table, members as unknown as Record<string, unknown>[])
      }
      if (table === 'member_packages') {
        return buildTableApi(table, packages as unknown as Record<string, unknown>[])
      }
      if (table === 'member_checkins') {
        return buildTableApi(
          table,
          checkins as unknown as Record<string, unknown>[],
          (affected) => {
            for (const row of affected) {
              simulateTriggerRecalc((row as unknown as MockCheckinDb).package_id)
            }
          }
        )
      }
      if (table === 'payment_confirmations') {
        return buildTableApi(table, confirmations as unknown as Record<string, unknown>[])
      }
      throw new Error(`Unexpected mock table: ${table}`)
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (currentUser.role !== 'admin') {
        return {
          data: null,
          error: { message: 'Chỉ tài khoản Quản lý (Admin) mới có quyền thực hiện.' }
        }
      }
      const req = confirmations.find((c) => c.id === args.p_request_id)
      if (!req) {
        return { data: null, error: { message: 'Không tìm thấy yêu cầu thu/chi.' } }
      }
      if (req.status !== 'pending') {
        return { data: null, error: { message: 'Yêu cầu này đã được xử lý trước đó.' } }
      }

      if (fn === 'confirm_payment_request') {
        const finalAmt =
          args.p_final_amount !== null && args.p_final_amount !== undefined
            ? Number(args.p_final_amount)
            : Number(req.final_amount)
        const direction = req.direction ?? 'income'
        const txDate = String(args.p_transaction_date ?? '2026-12-09')

        if (direction === 'expense' || req.source_action === 'challenge_refund') {
          const cfId = nextId('cf')
          cashflowEntries.push({
            id: cfId,
            entry_date: txDate,
            entry_type: 'Chi',
            description: buildCashflowRefundDescription(req.member_name, req.package_name),
            category: 'Hoàn tiền thử thách',
            amount: finalAmt,
            payment_source: req.payment_method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản',
            notes: req.note ?? null
          })

          const rvId = nextId('rv')
          const order = revenueOrders.find(
            (r) => r.linked_package_id === (req.member_package_id ?? req.package_id)
          )
          if (order) {
            order.challenge_passed = true
            order.challenge_back = true
            order.refund_reward_type = 'Hoàn tiền'
          }

          refundVouchers.push({
            id: rvId,
            voucher_code: `PC-TEST-${rvId}`,
            revenue_order_id: order?.id ?? null,
            enrollment_month: '2026-11',
            member_code: req.member_code ?? 'HV-CH1',
            member_name: req.member_name,
            refund_amount: finalAmt,
            refund_method: 'Hoàn tiền',
            payout_status: 'Đã chi',
            refund_date: txDate,
            linked_cashflow_id: cfId
          })

          req.status = 'confirmed'
          req.final_amount = finalAmt
          req.confirmed_by = currentUser.id
          req.confirmed_by_name = currentUser.fullName
          req.confirmed_at = new Date().toISOString()
          req.revenue_record_id = order?.id ?? null
          req.refund_voucher_id = rvId
          req.cashflow_record_id = cfId

          const pkg = packages.find((p) => p.id === (req.member_package_id ?? req.package_id))
          if (pkg) {
            pkg.challenge_status = 'passed'
            pkg.challenge_resolution = 'refunded'
          }

          return { data: req, error: null }
        }
      }

      if (fn === 'reject_payment_request') {
        req.status = 'rejected'
        req.rejection_reason = (args.p_reason as string | null) ?? null
        req.confirmed_by = currentUser.id
        req.confirmed_by_name = currentUser.fullName
        req.confirmed_at = new Date().toISOString()

        const sourcePkg = packages.find(
          (p) => p.id === (req.member_package_id ?? req.package_id)
        )
        if (
          sourcePkg &&
          (sourcePkg.challenge_resolution === 'pending_refund' ||
            sourcePkg.challenge_resolution === 'pending_renewal')
        ) {
          sourcePkg.challenge_resolution = 'pending'
        }

        return { data: req, error: null }
      }

      return { data: null, error: { message: `Unsupported mock RPC ${fn}` } }
    }
  }

  const logger = new RollingLogger({
    logsDir: join(tmpdir(), `hw-v187-test-${Date.now()}`),
    fileName: 'test.log',
    maxBytes: 1024 * 1024,
    maxBackups: 1
  })
  const authService = {
    getCurrentUser: () => currentUser
  } as unknown as SupabaseAuthService
  const clientManager = {
    getClient: () => client,
    getClientOrNull: () => client
  } as unknown as SupabaseClientManager

  const checkinService = new CheckinService({
    clientManager,
    authService,
    logger,
    checkOnline: async () => ({ online: true })
  })

  const paymentService = new PaymentConfirmationService({
    clientManager,
    authService,
    logger,
    checkOnline: async () => ({ online: true })
  })

  return {
    setUser: (u: AuthUserProfile) => {
      currentUser = u
    },
    client,
    logger,
    packages,
    checkins,
    confirmations,
    cashflowEntries,
    refundVouchers,
    revenueOrders,
    checkinService,
    paymentService
  }
}

const RECEPTIONIST: AuthUserProfile = {
  id: 'rec-1',
  email: 'letan@hw.vn',
  fullName: 'Lễ tân Test',
  role: 'receptionist',
  isActive: true
}

const ADMIN: AuthUserProfile = {
  id: 'adm-1',
  email: 'admin@hw.vn',
  fullName: 'Quản lý Admin',
  role: 'admin',
  isActive: true
}

describe('HW Manager v1.8.7 — Challenge Lifecycle, Check-in Notifications & Thu/Chi', () => {
  it('anchors 14-day window strictly to start_date, caps 2 valid sessions/day, and excludes extra sessions', () => {
    const start = '2026-11-30'
    const end = resolveChallengeEndDate(start, null)
    expect(end).toBe('2026-12-14')

    const logs = [
      // Day 1: 3 regular sessions -> only 2 count
      { checkinDate: '2026-11-30', status: 'Đi đúng giờ', isExtraSession: false },
      { checkinDate: '2026-11-30', status: 'Đi đúng giờ', isExtraSession: false },
      { checkinDate: '2026-11-30', status: 'Đi đúng giờ', isExtraSession: false },
      // Day 2: 2 regular sessions + 1 absent + 1 extra -> only 2 count
      { checkinDate: '2026-12-01', status: 'Đi đúng giờ', isExtraSession: false },
      { checkinDate: '2026-12-01', status: 'Đi đúng giờ', isExtraSession: false },
      { checkinDate: '2026-12-01', status: 'Vắng mặt', isExtraSession: false },
      { checkinDate: '2026-12-01', status: 'Đi đúng giờ', isExtraSession: true },
      // Outside 14-day window (past end_date 2026-12-14 & before start_date) -> 0 count
      { checkinDate: '2026-11-29', status: 'Đi đúng giờ', isExtraSession: false },
      { checkinDate: '2026-12-15', status: 'Đi đúng giờ', isExtraSession: false }
    ]

    const dateCounts = buildChallengeValidDateCounts(logs, start, end)
    expect(dateCounts['2026-11-30']).toBe(3)
    expect(dateCounts['2026-12-01']).toBe(2)
    expect(countValidChallengeSessions(logs, start, end, 2)).toBe(4)

    // Evaluating inside window with 4 sessions -> in_progress
    const inProgress = evaluateChallengeStatus({
      startDate: start,
      endDate: end,
      validSessions: 4,
      todayYmd: '2026-12-08'
    })
    expect(inProgress.status).toBe('in_progress')
    expect(inProgress.statusLabel).toBe('Đang thử thách')
    expect(formatChallengeBadgeText(inProgress)).toContain('4/7')

    // Past day 14 (2026-12-15 > 2026-12-14) with 6 sessions -> TT thất bại automatically
    const failed = evaluateChallengeStatus({
      startDate: start,
      endDate: end,
      validSessions: 6,
      todayYmd: '2026-12-15'
    })
    expect(failed.status).toBe('failed')
    expect(failed.statusLabel).toBe('TT thất bại')
    expect(failed.isExpiredWindow).toBe(true)

    // Reached >= 7 within 14 days -> TT thành công
    const passed = evaluateChallengeStatus({
      startDate: start,
      endDate: end,
      validSessions: 7,
      todayYmd: '2026-12-14',
      currentResolution: null
    })
    expect(passed.status).toBe('passed')
    expect(passed.statusLabel).toBe('TT thành công')
    expect(passed.needsResolution).toBe(true)
  })

  it('detects extra-session warnings accurately while permitting a 2nd session on the same day', () => {
    const challengePkg = {
      id: 'pkg-1',
      packageType: 'Challenge',
      isUnlimited: false,
      totalSessions: 7,
      sessionsUsed: 5,
      startDate: '2026-12-01',
      endDate: '2026-12-15',
      pauseDays: 0,
      status: 'Đang hoạt động' as const,
      challengeCheckinsByDate: {
        '2026-12-05': 1,
        '2026-12-06': 2
      }
    }

    // 2nd session on 2026-12-05 while in_progress -> ALLOWED (null warning)
    const allowSecond = getCheckinEligibilityWarning(
      { id: 'm1', fullName: 'HV A' },
      challengePkg,
      evaluatePackageChallengeStatus(challengePkg, '2026-12-05'),
      '2026-12-05',
      '2026-12-05'
    )
    expect(allowSecond).toBeNull()

    // 3rd session on 2026-12-06 (already 2 sessions that day) -> daily limit warning
    const thirdSameDay = getCheckinEligibilityWarning(
      { id: 'm1', fullName: 'HV A' },
      challengePkg,
      evaluatePackageChallengeStatus(challengePkg, '2026-12-06'),
      '2026-12-06',
      '2026-12-06'
    )
    expect(thirdSameDay?.type).toBe('challenge_daily_limit')

    // Reached 7/7 -> challenge_passed warning with autoApplyChallengeDeposit = true
    const passedWarning = getCheckinEligibilityWarning(
      { id: 'm1', fullName: 'HV A' },
      { ...challengePkg, sessionsUsed: 7 },
      null,
      '2026-12-08',
      '2026-12-08'
    )
    expect(passedWarning?.type).toBe('challenge_passed')
    expect(passedWarning?.autoApplyChallengeDeposit).toBe(true)
    expect(passedWarning?.suggestRenewal).toBe(true)

    // Expired Challenge (< 7) with check-in date OUTSIDE window -> challenge_failed warning
    const failedWarning = getCheckinEligibilityWarning(
      { id: 'm1', fullName: 'HV A' },
      { ...challengePkg, sessionsUsed: 4 },
      null,
      '2026-12-16',
      '2026-12-16'
    )
    expect(failedWarning?.type).toBe('challenge_failed')
    expect(failedWarning?.autoApplyChallengeDeposit).toBe(false)

    // Expired Challenge (< 7) with RETROACTIVE check-in date INSIDE [startDate, endDate] -> ALLOWED (null warning)
    const retroactiveAllowed = getCheckinEligibilityWarning(
      { id: 'm1', fullName: 'HV A' },
      { ...challengePkg, sessionsUsed: 5 },
      null,
      '2026-12-28',
      '2026-12-12'
    )
    expect(retroactiveAllowed).toBeNull()

    // Already reached 7/7 -> still returns challenge_passed even for date inside window
    const retroactiveAfterPassed = getCheckinEligibilityWarning(
      { id: 'm1', fullName: 'HV A' },
      { ...challengePkg, sessionsUsed: 7 },
      null,
      '2026-12-28',
      '2026-12-12'
    )
    expect(retroactiveAfterPassed?.type).toBe('challenge_passed')

    // Expired regular package -> package_expired warning when outside window, null when inside window
    const regularPkg = {
      id: 'pkg-reg',
      packageType: '12 buổi',
      isUnlimited: false,
      totalSessions: 12,
      sessionsUsed: 12,
      startDate: '2026-11-01',
      endDate: '2026-12-30',
      pauseDays: 0,
      status: 'Hết buổi' as const
    }
    const regularExpired = getCheckinEligibilityWarning(
      { id: 'm2', fullName: 'HV B' },
      regularPkg,
      null,
      '2026-12-08',
      '2026-12-08'
    )
    expect(regularExpired?.type).toBe('package_expired')

    const regularTimeExpiredRetro = getCheckinEligibilityWarning(
      { id: 'm2', fullName: 'HV B' },
      {
        id: 'pkg-reg-time',
        packageType: '1 tháng',
        isUnlimited: true,
        totalSessions: null,
        sessionsUsed: 5,
        startDate: '2026-11-01',
        endDate: '2026-12-01',
        pauseDays: 0,
        status: 'Hết hạn'
      },
      null,
      '2026-12-28',
      '2026-11-20'
    )
    expect(regularTimeExpiredRetro).toBeNull()
  })

  it('reaches TT thành công on 7th check-in, supports undo deletion, and auto-expires missed Challenges', async () => {
    const h = createChallengeLifecycleHarness(RECEPTIONIST)

    const dates = [
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07'
    ]
    let seventhId = ''
    for (let i = 0; i < dates.length; i += 1) {
      const res = await h.checkinService.createMemberCheckin({
        memberId: 'mem-1',
        packageId: 'pkg-ch-1',
        checkinDate: dates[i],
        timeSlot: '17:15 - 18:30',
        coachName: 'HLV Minh',
        status: 'Đi đúng giờ'
      })
      expect(res.success).toBe(true)
      if (i === 6 && res.data) {
        seventhId = res.data.id
      }
    }

    expect(h.packages[0].sessions_used).toBe(7)
    expect(h.packages[0].challenge_status).toBe('passed')
    expect(h.packages[0].challenge_resolution).toBe('pending')

    // Notification panel lists this member
    const notifs1 = await h.checkinService.listChallengeNotifications()
    expect(notifs1.success).toBe(true)
    expect(notifs1.data).toHaveLength(1)
    expect(notifs1.data?.[0].challengeStatus).toBe('passed')

    // Undo safety: deleting accidental 7th check-in reverts status back to in_progress (when within window)
    const delRes = await h.checkinService.deleteMemberCheckin(seventhId)
    expect(delRes.success).toBe(true)
    expect(h.packages[0].sessions_used).toBe(6)
    await recalculateChallengePackageStatus(h.client as never, h.logger, 'pkg-ch-1', '2026-12-10')
    expect(h.packages[0].challenge_status).toBe('in_progress')
    expect(h.packages[0].challenge_resolution).toBeNull()

    const notifsAfterUndo = await h.checkinService.listChallengeNotifications()
    expect(notifsAfterUndo.data).toHaveLength(0)

    // Extra session does not increase Challenge valid count
    const extraRes = await h.checkinService.createMemberCheckin({
      memberId: 'mem-1',
      packageId: 'pkg-ch-1',
      checkinDate: '2026-12-08',
      timeSlot: '18:30 - 19:45',
      coachName: 'HLV Minh',
      status: 'Đi đúng giờ',
      isExtraSession: true,
      extraSessionReason: 'Tập bù test'
    })
    expect(extraRes.success).toBe(true)
    expect(extraRes.data?.isExtraSession).toBe(true)
    expect(extraRes.data?.extraSessionReason).toBe('Tập bù test')
    expect(h.packages[0].sessions_used).toBe(6)

    // Auto-expiry sweep past 14 days (2026-12-16 > 2026-12-14) transitions < 7 to failed
    await recalculateChallengePackageStatus(h.client as never, h.logger, 'pkg-ch-1', '2026-12-16')
    expect(h.packages[0].challenge_status).toBe('failed')
    expect(h.packages[0].status).toBe('Hết hạn')

    // Retroactive check-in bù inside window upgrades failed ('Hết hạn') -> passed ('Hết buổi')!
    const retroRes = await h.checkinService.createMemberCheckin({
      memberId: 'mem-1',
      packageId: 'pkg-ch-1',
      checkinDate: '2026-12-10',
      timeSlot: '18:30 - 19:45',
      coachName: 'HLV Minh',
      status: 'Đi đúng giờ',
      isExtraSession: false
    })
    expect(retroRes.success).toBe(true)
    expect(h.packages[0].sessions_used).toBe(7)
    expect(h.packages[0].challenge_status).toBe('passed')
    expect(h.packages[0].status).toBe('Hết buổi')
    expect(h.packages[0].challenge_resolution).toBe('pending')

    // Test batch sweep helper on expired in_progress Challenge package (< 7)
    h.checkins.splice(h.checkins.length - 1, 1)
    h.packages[0].sessions_used = 6
    h.packages[0].challenge_status = 'in_progress'
    h.packages[0].challenge_resolution = null
    h.packages[0].status = 'Đang hoạt động'
    const swept = await syncExpiredChallengePackages(h.client as never, h.logger, '2026-12-16')
    expect(swept).toBe(1)
    expect(h.packages[0].challenge_status).toBe('failed')
  })

  it('closes the loop: refund request locks notification, Admin approve syncs Doanh thu + Chi và thu, Reject unlocks cleanly', async () => {
    const h = createChallengeLifecycleHarness(RECEPTIONIST)

    // Reach 7/7 sessions within window (including 2 sessions in one day!)
    const sessions = [
      { date: '2026-12-01', slot: '06:30 - 07:45' as const },
      { date: '2026-12-01', slot: '17:15 - 18:30' as const },
      { date: '2026-12-02', slot: '17:15 - 18:30' as const },
      { date: '2026-12-03', slot: '17:15 - 18:30' as const },
      { date: '2026-12-04', slot: '17:15 - 18:30' as const },
      { date: '2026-12-05', slot: '17:15 - 18:30' as const },
      { date: '2026-12-06', slot: '17:15 - 18:30' as const }
    ]
    for (const s of sessions) {
      await h.checkinService.createMemberCheckin({
        memberId: 'mem-1',
        packageId: 'pkg-ch-1',
        checkinDate: s.date,
        timeSlot: s.slot,
        coachName: 'HLV Minh',
        status: 'Đi đúng giờ'
      })
    }
    expect(h.packages[0].challenge_status).toBe('passed')

    // 1. Receptionist submits Hoàn tiền
    const sub1 = await h.paymentService.submitChallengeRefundRequest({
      memberPackageId: 'pkg-ch-1',
      memberId: 'mem-1',
      memberCode: 'HV-CH1',
      memberName: 'Nguyễn Văn Thử Thách',
      memberPhone: '0901234567',
      packageName: 'Challenge 14 ngày',
      packageStartDate: '2026-11-30',
      packageEndDate: '2026-12-14',
      refundAmount: CHALLENGE_DEFAULT_REFUND_AMOUNT,
      paymentMethod: 'transfer',
      bankName: 'MB Bank',
      bankAccount: '999988887777',
      bankAccountHolder: 'NGUYEN VAN THU THACH',
      note: 'Đủ 7/7 buổi sáng+chiều'
    })
    expect(sub1.success).toBe(true)
    expect(sub1.data?.direction).toBe('expense')
    expect(sub1.data?.sourceAction).toBe('challenge_refund')
    expect(getSourceActionLabel('challenge_refund')).toBe('Hoàn cọc Challenge')
    expect(
      buildBankDetailsSummary(
        sub1.data?.bankName,
        sub1.data?.bankAccount,
        sub1.data?.bankAccountHolder
      )
    ).toBe('MB Bank · 999988887777 · NGUYEN VAN THU THACH')

    // Locked in pending_refund -> duplicate submission MUST fail
    expect(h.packages[0].challenge_resolution).toBe('pending_refund')
    const dup = await h.paymentService.submitChallengeRefundRequest({
      memberPackageId: 'pkg-ch-1',
      memberId: 'mem-1',
      memberName: 'Nguyễn Văn Thử Thách',
      packageName: 'Challenge 14 ngày',
      refundAmount: 1_000_000,
      paymentMethod: 'cash'
    })
    expect(dup.success).toBe(false)

    // 2. Admin rejects -> zero Revenue/Cashflow writes, unlocks resolution back to 'pending'
    h.setUser(ADMIN)
    const rej = await h.paymentService.rejectPaymentRequest({
      requestId: sub1.data!.id,
      reason: 'Sai số tài khoản ngân hàng'
    })
    expect(rej.success).toBe(true)
    expect(rej.data?.status).toBe('rejected')
    expect(h.cashflowEntries).toHaveLength(0)
    expect(h.refundVouchers).toHaveLength(0)
    expect(h.packages[0].challenge_resolution).toBe('pending')

    // 3. Receptionist re-submits corrected refund request
    h.setUser(RECEPTIONIST)
    const sub2 = await h.paymentService.submitChallengeRefundRequest({
      memberPackageId: 'pkg-ch-1',
      memberId: 'mem-1',
      memberCode: 'HV-CH1',
      memberName: 'Nguyễn Văn Thử Thách',
      packageName: 'Challenge 14 ngày',
      refundAmount: 1_000_000,
      paymentMethod: 'transfer',
      bankName: 'Vietcombank',
      bankAccount: '0123456789',
      bankAccountHolder: 'NGUYEN VAN THU THACH'
    })
    expect(sub2.success).toBe(true)
    expect(h.packages[0].challenge_resolution).toBe('pending_refund')

    // 4. Admin clicks Xác nhận đã chi -> atomically writes Cashflow Phiếu chi + Doanh thu refund
    h.setUser(ADMIN)
    const approved = await h.paymentService.confirmPaymentRequest({
      requestId: sub2.data!.id,
      finalAmount: 1_000_000,
      paymentMethod: 'transfer',
      transactionDate: '2026-12-09'
    })
    expect(approved.success).toBe(true)
    expect(approved.data?.status).toBe('confirmed')
    expect(approved.data?.refundVoucherId).toBeTruthy()
    expect(approved.data?.cashflowRecordId).toBeTruthy()

    // Verify Chi và thu voucher
    expect(h.cashflowEntries).toHaveLength(1)
    expect(h.cashflowEntries[0].entry_type).toBe('Chi')
    expect(h.cashflowEntries[0].category).toBe('Hoàn tiền thử thách')
    expect(h.cashflowEntries[0].amount).toBe(1_000_000)
    expect(h.cashflowEntries[0].description).toBe(
      '[Hoàn cọc Challenge] Nguyễn Văn Thử Thách - Challenge 14 ngày'
    )

    // Verify Doanh thu refund metrics
    expect(h.refundVouchers).toHaveLength(1)
    expect(h.refundVouchers[0].payout_status).toBe('Đã chi')
    expect(h.refundVouchers[0].refund_amount).toBe(1_000_000)
    expect(h.revenueOrders[0].challenge_passed).toBe(true)
    expect(h.revenueOrders[0].challenge_back).toBe(true)
    expect(h.revenueOrders[0].refund_reward_type).toBe('Hoàn tiền')

    // Verify notification cleared from Check-in panel
    expect(h.packages[0].challenge_resolution).toBe('refunded')
    const remainingNotifs = await h.checkinService.listChallengeNotifications()
    expect(remainingNotifs.data).toHaveLength(0)

    // Double-confirm guard
    const doubleConfirm = await h.paymentService.confirmPaymentRequest({
      requestId: sub2.data!.id
    })
    expect(doubleConfirm.success).toBe(false)
  })

  it('enforces min={0} step={1} and zero native dialogs in all new v1.8.7 modals', () => {
    const refundModalSrc = readFileSync(
      join(process.cwd(), 'src/renderer/src/modules/checkin/RequestChallengeRefundModal.tsx'),
      'utf8'
    )
    const confirmModalSrc = readFileSync(
      join(process.cwd(), 'src/renderer/src/modules/revenue/ConfirmPaymentModal.tsx'),
      'utf8'
    )
    const warningModalSrc = readFileSync(
      join(process.cwd(), 'src/renderer/src/modules/checkin/ExtraSessionWarningModal.tsx'),
      'utf8'
    )

    for (const src of [refundModalSrc, confirmModalSrc]) {
      expect(src).toContain('min={0}')
      expect(src).toContain('step={1}')
    }
    for (const src of [refundModalSrc, confirmModalSrc, warningModalSrc]) {
      expect(src).not.toMatch(/(?:^|[^.\w])(?:window\.)?(confirm|alert|prompt)\s*\(/)
    }
  })
})
