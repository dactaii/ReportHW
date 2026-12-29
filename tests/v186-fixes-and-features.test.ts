import { readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { classifyPackageStage, computeDetailedFunnel } from '@shared/funnel-helpers'
import {
  buildDropdownOptionsWithCurrent,
  computeCatalogPackageEndDate,
  toSelectableCatalogOptions
} from '@shared/package-catalog-helpers'
import {
  recalculatePaymentForPackageChange,
  validatePositiveVndAmount
} from '@shared/payment-confirmation-helpers'
import type {
  AuthUserProfile,
  MemberLifecycleEventRecord,
  PackagePriceRecord
} from '@shared/types'
import { RollingLogger } from '../src/main/core/logger'
import type { SupabaseAuthService } from '../src/main/core/supabase/auth-service'
import type { SupabaseClientManager } from '../src/main/core/supabase/client-manager'
import {
  PackageCatalogService,
  type RawCatalogPriceRow
} from '../src/main/core/supabase/package-catalog-service'

const RENDERER_SRC_DIR = resolve(__dirname, '../src/renderer/src')

function collectFiles(dir: string, extensions: string[]): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      results.push(...collectFiles(full, extensions))
    } else if (extensions.some((ext) => full.endsWith(ext))) {
      results.push(full)
    }
  }
  return results
}

function createAuthProfile(role: 'admin' | 'receptionist'): AuthUserProfile {
  return {
    id: role === 'admin' ? 'user-admin-1' : 'user-rec-1',
    email: role === 'admin' ? 'admin@hw.local' : 'letan@hw.local',
    fullName: role === 'admin' ? 'Quản lý HW' : 'Lễ tân HW',
    role,
    isActive: true
  }
}

interface RawHistoryRow {
  id: string
  package_id: string | null
  package_name: string
  old_price: number | null
  new_price: number | null
  action: string
  reason: string | null
  changed_by: string | null
  changed_by_name: string
  changed_at: string
}

function createCatalogMockHarness(initialUser: AuthUserProfile | null) {
  let currentUser = initialUser
  let seq = 1
  const nextId = (prefix: string): string => `${prefix}-${seq++}`

  const packagePrices: RawCatalogPriceRow[] = [
    {
      id: 'pkg-trial',
      package_type: 'Trial',
      service_type: 'MEMBER',
      listed_price: 0,
      total_sessions: 1,
      default_duration_days: 1,
      is_active: true,
      display_order: 0,
      category: 'trial',
      is_unlimited: false,
      notes: 'Tập thử miễn phí',
      updated_at: '2026-12-01T00:00:00.000Z'
    },
    {
      id: 'pkg-1m',
      package_type: '1 tháng',
      service_type: 'MEMBER',
      listed_price: 2_000_000,
      total_sessions: null,
      default_duration_days: 30,
      is_active: true,
      display_order: 1,
      category: 'official',
      is_unlimited: true,
      notes: null,
      updated_at: '2026-12-01T00:00:00.000Z'
    },
    {
      id: 'pkg-3m',
      package_type: '3 tháng',
      service_type: 'MEMBER',
      listed_price: 7_200_000,
      total_sessions: null,
      default_duration_days: 90,
      is_active: true,
      display_order: 2,
      category: 'official',
      is_unlimited: true,
      notes: null,
      updated_at: '2026-12-01T00:00:00.000Z'
    },
    {
      id: 'pkg-ch',
      package_type: 'Challenge',
      service_type: 'MEMBER',
      listed_price: 1_000_000,
      total_sessions: 7,
      default_duration_days: 14,
      is_active: true,
      display_order: 4,
      category: 'challenge',
      is_unlimited: false,
      notes: null,
      updated_at: '2026-12-01T00:00:00.000Z'
    }
  ]

  const priceHistory: RawHistoryRow[] = []

  // Snapshot tables that MUST remain completely immutable when catalog prices change
  const historicalRevenueOrders = [
    {
      id: 'rev-1',
      package_type: '3 tháng',
      listed_price: 7_200_000,
      final_amount: 6_200_000
    }
  ]
  const historicalConfirmations = [
    {
      id: 'pay-1',
      package_name: '3 tháng',
      original_price: 7_200_000,
      discount_amount: 1_000_000,
      final_amount: 6_200_000
    }
  ]

  const mockClient = {
    from: (table: string) => {
      if (table === 'package_prices') {
        return {
          select: (_cols?: string) => {
            let filterActive: boolean | null = null
            let filterId: string | null = null
            let orderCol = 'display_order'
            let orderAsc = true

            const exec = () => {
              let rows = [...packagePrices]
              if (filterActive !== null) {
                rows = rows.filter((r) => r.is_active === filterActive)
              }
              if (filterId !== null) {
                rows = rows.filter((r) => r.id === filterId)
              }
              rows.sort((a, b) => {
                const diff = (Number(a[orderCol as keyof RawCatalogPriceRow]) || 0) -
                  (Number(b[orderCol as keyof RawCatalogPriceRow]) || 0)
                return orderAsc ? diff : -diff
              })
              return rows
            }

            const chain = {
              eq: (col: string, val: unknown) => {
                if (col === 'is_active') filterActive = Boolean(val)
                if (col === 'id') filterId = String(val)
                return chain
              },
              order: (col: string, opts?: { ascending?: boolean }) => {
                orderCol = col
                orderAsc = opts?.ascending !== false
                return chain
              },
              single: async () => {
                const rows = exec()
                return rows.length > 0
                  ? { data: rows[0], error: null }
                  : { data: null, error: { message: 'Row not found' } }
              },
              then: (resolvePromise: (val: { data: RawCatalogPriceRow[]; error: null }) => void) => {
                resolvePromise({ data: exec(), error: null })
              }
            }
            return chain
          },
          insert: (payload: Record<string, unknown>) => ({
            select: () => ({
              single: async () => {
                const row: RawCatalogPriceRow = {
                  id: nextId('pkg'),
                  package_type: String(payload.package_type),
                  service_type: String(payload.service_type ?? 'MEMBER'),
                  listed_price: Number(payload.listed_price ?? 0),
                  total_sessions:
                    payload.total_sessions !== undefined
                      ? (payload.total_sessions as number | null)
                      : null,
                  default_duration_days:
                    payload.default_duration_days !== undefined
                      ? (payload.default_duration_days as number | null)
                      : null,
                  is_active: payload.is_active !== false,
                  display_order: Number(payload.display_order ?? 10),
                  category: (payload.category as string | null) ?? 'official',
                  is_unlimited:
                    payload.is_unlimited !== undefined
                      ? (payload.is_unlimited as boolean | null)
                      : true,
                  notes: (payload.notes as string | null) ?? null,
                  updated_at: new Date().toISOString()
                }
                packagePrices.push(row)
                return { data: row, error: null }
              }
            })
          }),
          update: (patch: Record<string, unknown>) => ({
            eq: (col: string, val: unknown) => ({
              select: () => ({
                single: async () => {
                  if (col !== 'id') return { data: null, error: { message: 'Unsupported filter' } }
                  const idx = packagePrices.findIndex((r) => r.id === String(val))
                  if (idx < 0) return { data: null, error: { message: 'Not found' } }
                  packagePrices[idx] = {
                    ...packagePrices[idx],
                    ...patch,
                    updated_at: new Date().toISOString()
                  } as RawCatalogPriceRow
                  return { data: packagePrices[idx], error: null }
                }
              })
            })
          })
        }
      }

      if (table === 'package_price_history') {
        return {
          insert: async (payload: Record<string, unknown>) => {
            const row: RawHistoryRow = {
              id: nextId('hist'),
              package_id: (payload.package_id as string | null) ?? null,
              package_name: String(payload.package_name),
              old_price:
                payload.old_price !== undefined ? (payload.old_price as number | null) : null,
              new_price:
                payload.new_price !== undefined ? (payload.new_price as number | null) : null,
              action: String(payload.action),
              reason: (payload.reason as string | null) ?? null,
              changed_by: (payload.changed_by as string | null) ?? null,
              changed_by_name: String(payload.changed_by_name ?? 'Admin'),
              changed_at: new Date(Date.now() + priceHistory.length * 1000).toISOString()
            }
            priceHistory.push(row)
            return { data: row, error: null }
          },
          select: () => {
            let limitCount = 100
            const chain = {
              order: () => chain,
              limit: (n: number) => {
                limitCount = n
                return chain
              },
              then: (resolvePromise: (val: { data: RawHistoryRow[]; error: null }) => void) => {
                const sorted = [...priceHistory]
                  .sort((a, b) => b.changed_at.localeCompare(a.changed_at))
                  .slice(0, limitCount)
                resolvePromise({ data: sorted, error: null })
              }
            }
            return chain
          }
        }
      }

      throw new Error(`Unexpected table: ${table}`)
    }
  }

  const logger = new RollingLogger({
    logsDir: join(tmpdir(), `hw-v186-test-${Date.now()}`)
  })
  const authService = {
    getCurrentUser: () => currentUser
  } as unknown as SupabaseAuthService
  const clientManager = {
    getClientOrNull: () => mockClient
  } as unknown as SupabaseClientManager

  const service = new PackageCatalogService({
    clientManager,
    authService,
    logger,
    checkOnline: async () => ({ online: true })
  })

  return {
    service,
    setUser: (u: AuthUserProfile | null) => {
      currentUser = u
    },
    packagePrices,
    priceHistory,
    historicalRevenueOrders,
    historicalConfirmations
  }
}

describe('v1.8.6 Regression & Operational Upgrades', () => {
  describe('1. VND Number Input Step Validation Fix', () => {
    it('accepts integer VND values like 7,200,000, 6,200,000, 1,550,000, and 1', () => {
      expect(validatePositiveVndAmount(7_200_000)).toEqual({ valid: true, amount: 7_200_000 })
      expect(validatePositiveVndAmount('6200000')).toEqual({ valid: true, amount: 6_200_000 })
      expect(validatePositiveVndAmount('1550000')).toEqual({ valid: true, amount: 1_550_000 })
      expect(validatePositiveVndAmount(1)).toEqual({ valid: true, amount: 1 })
    })

    it('rejects 0, negative numbers, empty strings, and NaN with Vietnamese inline error', () => {
      const expectedErr = 'Số tiền thực thu phải lớn hơn 0 đ'
      expect(validatePositiveVndAmount(0, expectedErr)).toEqual({
        valid: false,
        error: expectedErr
      })
      expect(validatePositiveVndAmount(-50_000, expectedErr)).toEqual({
        valid: false,
        error: expectedErr
      })
      expect(validatePositiveVndAmount('', expectedErr)).toEqual({
        valid: false,
        error: expectedErr
      })
      expect(validatePositiveVndAmount(Number.NaN, expectedErr)).toEqual({
        valid: false,
        error: expectedErr
      })
    })

    it('ensures no <input type="number"> in renderer combines min > 0 with step > 1', () => {
      const tsxFiles = collectFiles(RENDERER_SRC_DIR, ['.tsx'])
      expect(tsxFiles.length).toBeGreaterThan(10)

      const offenders: string[] = []
      const inputTagRegex = /<input\b[\s\S]*?>/g

      for (const file of tsxFiles) {
        const content = readFileSync(file, 'utf8')
        const tags = content.match(inputTagRegex) ?? []
        for (const tag of tags) {
          if (!/type\s*=\s*["']number["']/.test(tag)) continue
          const minMatch = tag.match(/\bmin\s*=\s*(?:\{\s*(\d+)\s*\}|["'](\d+)["'])/)
          const stepMatch = tag.match(/\bstep\s*=\s*(?:\{\s*(\d+)\s*\}|["'](\d+)["'])/)
          const minVal = minMatch ? Number(minMatch[1] ?? minMatch[2]) : 0
          const stepVal = stepMatch ? Number(stepMatch[1] ?? stepMatch[2]) : 1
          if (minVal > 0 && stepVal > 1) {
            offenders.push(`${file}: min=${minVal}, step=${stepVal}`)
          }
        }
      }

      expect(offenders).toEqual([])
    })
  })

  describe('2. Zero Native Browser Dialogs in Renderer (Windows Focus Freeze Fix)', () => {
    it('contains zero window.confirm / window.alert / window.prompt or bare confirm/alert/prompt calls', () => {
      const sourceFiles = collectFiles(RENDERER_SRC_DIR, ['.ts', '.tsx'])
      expect(sourceFiles.length).toBeGreaterThan(20)

      const hits: string[] = []
      const nativeDialogRegex = /(?:^|[^.\w])(?:window\.)?(confirm|alert|prompt)\s*\(/g

      for (const file of sourceFiles) {
        const lines = readFileSync(file, 'utf8').split(/\r?\n/)
        lines.forEach((line, idx) => {
          const trimmed = line.trim()
          if (trimmed.startsWith('//') || trimmed.startsWith('*')) return
          nativeDialogRegex.lastIndex = 0
          if (nativeDialogRegex.test(line)) {
            hits.push(`${file}:${idx + 1}: ${trimmed}`)
          }
        })
      }

      expect(hits).toEqual([])
    })
  })

  describe('3. Real-Flow Conversion Funnel (Path A, Path B, Exclusions & Phone Linking)', () => {
    it('classifies Trial, Challenge, and Official campaign packages accurately', () => {
      expect(classifyPackageStage('Trial')).toBe('trial')
      expect(classifyPackageStage('Học thử 3 ngày', 'trial')).toBe('trial')
      expect(classifyPackageStage('Challenge')).toBe('challenge')
      expect(classifyPackageStage('14 Days Challenge Summer')).toBe('challenge')
      expect(classifyPackageStage('2 tháng Summer', 'official')).toBe('official')
      expect(classifyPackageStage('3 tháng')).toBe('official')
    })

    it('tracks Path A (Trial -> Challenge -> Official), Path B (Trial -> Official), direct paths, exclusions & phone linking', () => {
      const events: MemberLifecycleEventRecord[] = [
        // Member 1 (Path A): Trial (unregistered memberId=null, matched by phone) -> Challenge -> 3 tháng
        {
          id: 'ev-1',
          memberId: null,
          memberName: 'Nguyễn An',
          memberPhone: '0901 234 567',
          fromStage: 'none',
          toStage: 'trial',
          packageName: 'Trial',
          sourceAction: 'checkin',
          eventDate: '2026-12-01',
          createdAt: '2026-12-01T08:00:00Z'
        },
        {
          id: 'ev-2',
          memberId: 'mem-1',
          memberName: 'Nguyễn An',
          memberPhone: '0901234567',
          fromStage: 'trial',
          toStage: 'challenge',
          packageName: 'Challenge',
          sourceAction: 'register',
          eventDate: '2026-12-02',
          createdAt: '2026-12-02T09:00:00Z'
        },
        {
          id: 'ev-3',
          memberId: 'mem-1',
          memberName: 'Nguyễn An',
          memberPhone: '0901234567',
          fromStage: 'challenge',
          toStage: 'official',
          packageName: '3 tháng',
          sourceAction: 'upgrade',
          eventDate: '2026-12-16',
          createdAt: '2026-12-16T10:00:00Z'
        },
        // Member 2 (Path B): Trial -> directly 1 tháng without Challenge
        {
          id: 'ev-4',
          memberId: null,
          memberName: 'Trần Bình',
          memberPhone: '0902222333',
          fromStage: 'none',
          toStage: 'trial',
          packageName: 'Trial',
          sourceAction: 'checkin',
          eventDate: '2026-12-03',
          createdAt: '2026-12-03T08:00:00Z'
        },
        {
          id: 'ev-5',
          memberId: 'mem-2',
          memberName: 'Trần Bình',
          memberPhone: '0902222333',
          fromStage: 'trial',
          toStage: 'official',
          packageName: '1 tháng',
          sourceAction: 'quick_add',
          eventDate: '2026-12-05',
          createdAt: '2026-12-05T11:00:00Z'
        },
        // Member 3: Trial only (no conversion yet)
        {
          id: 'ev-6',
          memberId: null,
          memberName: 'Lê Châu',
          memberPhone: '0903333444',
          fromStage: 'none',
          toStage: 'trial',
          packageName: 'Trial',
          sourceAction: 'checkin',
          eventDate: '2026-12-07',
          createdAt: '2026-12-07T09:00:00Z'
        },
        // Member 4: Direct Challenge (did not do Trial) -> upgraded later in same month
        {
          id: 'ev-7',
          memberId: 'mem-4',
          memberName: 'Phạm Dung',
          memberPhone: '0904444555',
          fromStage: 'none',
          toStage: 'challenge',
          packageName: 'Challenge',
          sourceAction: 'register',
          eventDate: '2026-12-04',
          createdAt: '2026-12-04T09:00:00Z'
        },
        // Member 5: Direct Official walk-in (did not do Trial or Challenge)
        {
          id: 'ev-8',
          memberId: 'mem-5',
          memberName: 'Hoàng Em',
          memberPhone: '0905555666',
          fromStage: 'none',
          toStage: 'official',
          packageName: '6 tháng',
          sourceAction: 'register',
          eventDate: '2026-12-08',
          createdAt: '2026-12-08T09:00:00Z'
        },
        // Member 6: Existing Official member renewing (MUST be excluded from new Official conversions)
        {
          id: 'ev-9',
          memberId: 'mem-6',
          memberName: 'Võ Gia (Gia hạn)',
          memberPhone: '0906666777',
          fromStage: 'official',
          toStage: 'official',
          packageName: '3 tháng',
          sourceAction: 'renew',
          eventDate: '2026-12-10',
          createdAt: '2026-12-10T09:00:00Z'
        }
      ]

      const res = computeDetailedFunnel({
        yearMonth: '2026-12',
        messLeadsCount: 30,
        allEvents: events
      })

      expect(res.messLeads).toBe(30)
      expect(res.trialCount).toBe(3)
      expect(res.messToTrialPct).toBe(10)

      // Path A: 1 Challenge from Trial + 1 direct Challenge = 2 total Challenge
      expect(res.challengeFromTrialCount).toBe(1)
      expect(res.directChallengeCount).toBe(1)
      expect(res.totalChallengeCount).toBe(2)
      expect(res.trialToChallengePct).toBe(33.3)
      expect(res.challengeToOfficialCount).toBe(1)
      expect(res.challengeToOfficialPct).toBe(50) // 1 / 2 Challenge members

      // Path B: 1 Trial direct -> Official
      expect(res.trialDirectToOfficialCount).toBe(1)
      expect(res.trialDirectToOfficialPct).toBe(33.3)

      // Total new Official = mem-1 (from Challenge) + mem-2 (direct from Trial) + mem-5 (walk-in) = 3; mem-6 renewal excluded
      expect(res.totalNewOfficialCount).toBe(3)
      expect(res.fromChallengeCount).toBe(1)
      expect(res.directFromTrialCount).toBe(1)
      expect(res.directNoTrialCount).toBe(1)
      expect(res.renewalExcludedCount).toBe(1)
      expect(res.trialOriginatedOfficialCount).toBe(2)
      expect(res.trialToOfficialOverallPct).toBe(66.7)
      expect(res.overallMessToOfficialPct).toBe(10)

      // Drill-down verification including Trial guest (memberId: null) linked via phone (newest first)
      expect(res.membersByStage.trial).toHaveLength(3)
      expect(res.membersByStage.challenge_from_trial.map((m) => m.memberId)).toEqual(['mem-1'])
      expect(res.membersByStage.challenge_all.map((m) => m.memberId)).toEqual(['mem-4', 'mem-1'])
      expect(res.membersByStage.challenge_to_official.map((m) => m.memberId)).toEqual(['mem-1'])
      expect(res.membersByStage.trial_to_official_direct.map((m) => m.memberId)).toEqual(['mem-2'])
      expect(res.membersByStage.official_total.map((m) => m.memberId)).toEqual([
        'mem-1',
        'mem-5',
        'mem-2'
      ])
      expect(res.membersByStage.official_total[0].journeyLabel).toBe(
        'Trial → Challenge → 3 tháng'
      )
      expect(res.membersByStage.trial_to_official_direct[0].journeyLabel).toBe('Trial → 1 tháng')
    })
  })

  describe('4. Safe Package & Price Manager, Snapshot Isolation & RBAC', () => {
    it('allows Admin to create, update prices with audit trail, soft-archive/restore without mutating history', async () => {
      const harness = createCatalogMockHarness(createAuthProfile('admin'))

      // 1. Admin creates campaign package "2 tháng Summer"
      const createRes = await harness.service.createPackageAdmin({
        packageType: '2 tháng Summer',
        category: 'official',
        listedPrice: 4_500_000,
        isUnlimited: true,
        totalSessions: null,
        defaultDurationDays: 60,
        notes: 'Promo tháng 12',
        reason: 'Ra mắt gói 2 tháng Summer'
      })
      expect(createRes.success).toBe(true)
      expect(createRes.data?.packageType).toBe('2 tháng Summer')
      expect(createRes.data?.listedPrice).toBe(4_500_000)

      const activeAfterCreate = await harness.service.listPackages({ includeInactive: false })
      expect(activeAfterCreate.success).toBe(true)
      const summerOpt = toSelectableCatalogOptions(activeAfterCreate.data).find(
        (o) => o.packageType === '2 tháng Summer'
      )
      expect(summerOpt).toBeDefined()
      expect(computeCatalogPackageEndDate(summerOpt!, '2026-12-01')).toBe('2027-02-01')
      expect(
        computeCatalogPackageEndDate(
          { packageType: 'Combo 45 ngày', defaultDurationDays: 45 },
          '2026-12-01'
        )
      ).toBe('2027-01-15')

      // 2. Admin updates "3 tháng" price 7,200,000 -> 7,800,000
      const updateRes = await harness.service.updatePackageAdmin({
        id: 'pkg-3m',
        listedPrice: 7_800_000,
        totalSessions: null,
        defaultDurationDays: 90,
        reason: 'Điều chỉnh bảng giá Q4'
      })
      expect(updateRes.success).toBe(true)
      expect(updateRes.data?.listedPrice).toBe(7_800_000)

      // Existing historical records MUST stay frozen at snapshot prices (7.2M / 6.2M)
      expect(harness.historicalRevenueOrders[0].listed_price).toBe(7_200_000)
      expect(harness.historicalRevenueOrders[0].final_amount).toBe(6_200_000)
      expect(harness.historicalConfirmations[0].original_price).toBe(7_200_000)
      expect(harness.historicalConfirmations[0].final_amount).toBe(6_200_000)

      // New transactions resolve updated catalog price 7,800,000
      const updatedCatalog = await harness.service.listPackages({ includeInactive: false })
      const freshPayment = recalculatePaymentForPackageChange(
        {
          originalPrice: 0,
          applyChallengeDeposit: true,
          discountAmount: 1_000_000,
          discountReason: 'Trừ cọc Challenge',
          finalAmount: 0,
          manualFinalOverride: false,
          paymentMethod: 'transfer',
          note: '',
          isFreeTrial: false,
          installmentCount: 2,
          installmentFirstAmount: 0,
          installmentFirstManual: false,
          installmentNextDueDate: '2027-01-28',
          installmentFirstMethod: 'transfer'
        },
        '3 tháng',
        updatedCatalog.data
      )
      expect(freshPayment.originalPrice).toBe(7_800_000)
      expect(freshPayment.finalAmount).toBe(6_800_000)

      // 3. Soft archive & restore "2 tháng Summer"
      const archiveRes = await harness.service.togglePackageActiveAdmin({
        id: createRes.data!.id,
        isActive: false,
        reason: 'Kết thúc chiến dịch'
      })
      expect(archiveRes.success).toBe(true)
      expect(archiveRes.data?.isActive).toBe(false)

      const activeAfterArchive = await harness.service.listPackages({ includeInactive: false })
      const selectableAfterArchive = toSelectableCatalogOptions(activeAfterArchive.data)
      expect(selectableAfterArchive.some((o) => o.packageType === '2 tháng Summer')).toBe(false)

      // Existing member/order edit dropdown still keeps archived package gracefully
      const editDropdownOpts = buildDropdownOptionsWithCurrent(
        selectableAfterArchive,
        '2 tháng Summer'
      )
      expect(editDropdownOpts.find((o) => o.packageType === '2 tháng Summer')?.label).toBe(
        '2 tháng Summer (Đã ngừng bán)'
      )

      const restoreRes = await harness.service.togglePackageActiveAdmin({
        id: createRes.data!.id,
        isActive: true
      })
      expect(restoreRes.success).toBe(true)
      expect(restoreRes.data?.isActive).toBe(true)

      // 4. Verify complete audit trail in package_price_history
      const historyRes = await harness.service.listPriceHistory(50)
      expect(historyRes.success).toBe(true)
      expect(historyRes.data?.map((h) => h.action)).toEqual([
        'restore',
        'archive',
        'update_price',
        'create'
      ])
      const priceUpdateHist = historyRes.data?.find((h) => h.action === 'update_price')
      expect(priceUpdateHist?.oldPrice).toBe(7_200_000)
      expect(priceUpdateHist?.newPrice).toBe(7_800_000)
      expect(priceUpdateHist?.reason).toBe('Điều chỉnh bảng giá Q4')
    })

    it('allows Receptionist to read active catalog while blocking all Admin catalog mutations', async () => {
      const harness = createCatalogMockHarness(createAuthProfile('receptionist'))

      const activeList = await harness.service.listPackages({ includeInactive: false })
      expect(activeList.success).toBe(true)
      expect((activeList.data as PackagePriceRecord[]).length).toBeGreaterThanOrEqual(4)

      const inactiveAttempt = await harness.service.listPackages({ includeInactive: true })
      expect(inactiveAttempt.success).toBe(false)

      const createAttempt = await harness.service.createPackageAdmin({
        packageType: 'Fake',
        category: 'official',
        listedPrice: 1_000_000,
        isUnlimited: true,
        totalSessions: null,
        defaultDurationDays: 30
      })
      expect(createAttempt.success).toBe(false)

      const updateAttempt = await harness.service.updatePackageAdmin({
        id: 'pkg-3m',
        listedPrice: 999_000,
        totalSessions: null,
        defaultDurationDays: 90
      })
      expect(updateAttempt.success).toBe(false)

      const archiveAttempt = await harness.service.togglePackageActiveAdmin({
        id: 'pkg-3m',
        isActive: false
      })
      expect(archiveAttempt.success).toBe(false)

      const historyAttempt = await harness.service.listPriceHistory()
      expect(historyAttempt.success).toBe(false)
    })
  })
})
