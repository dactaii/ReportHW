import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveConvertedTrialCheckinStatus } from '@shared/checkin-constants'
import { computeDetailedFunnel } from '@shared/funnel-helpers'
import {
  buildFallbackPackagePriceRecords,
  toPaidPackageCatalogOptions
} from '@shared/package-catalog-helpers'
import type { AuthUserProfile, MemberLifecycleEventRecord } from '@shared/types'
import { RollingLogger } from '../src/main/core/logger'
import type { SupabaseAuthService } from '../src/main/core/supabase/auth-service'
import { CheckinService } from '../src/main/core/supabase/checkin-service'
import type { SupabaseClientManager } from '../src/main/core/supabase/client-manager'

interface MockDbState {
  trial_checkins: Array<Record<string, unknown>>
  members: Array<Record<string, unknown>>
  member_packages: Array<Record<string, unknown>>
  member_checkins: Array<Record<string, unknown>>
  member_lifecycle_events: Array<Record<string, unknown>>
  revenue_orders: Array<Record<string, unknown>>
}

function createMockSupabaseClient(state: MockDbState) {
  let seq = 1
  const nextId = (prefix: string) => `${prefix}-${seq++}`

  const matchesFilters = (
    row: Record<string, unknown>,
    filters: Array<(r: Record<string, unknown>) => boolean>
  ) => filters.every((fn) => fn(row))

  const hydrateRow = (table: keyof MockDbState, row: Record<string, unknown>) => {
    const copy: Record<string, unknown> = { ...row }
    if (table === 'members') {
      copy.member_packages = state.member_packages.filter((p) => p.member_id === row.id)
    }
    if (table === 'member_checkins') {
      const m = state.members.find((x) => x.id === row.member_id)
      const p = state.member_packages.find((x) => x.id === row.package_id)
      copy.members = m
        ? { member_code: m.member_code, full_name: m.full_name, phone: m.phone }
        : null
      copy.member_packages = p
        ? { service_type: p.service_type, package_type: p.package_type }
        : null
    }
    return copy
  }

  return {
    rpc: async (name: string) => {
      if (name === 'next_member_code') return { data: `KH00${seq++}`, error: null }
      if (name === 'next_checkin_code') return { data: `CI00${seq++}`, error: null }
      if (name === 'next_trial_code') return { data: `TR-CI00${seq++}`, error: null }
      return { data: null, error: null }
    },
    from: (tableName: string) => {
      const table = tableName as keyof MockDbState
      const filters: Array<(r: Record<string, unknown>) => boolean> = []
      let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select'
      let payload: Record<string, unknown> | null = null

      const getTableRows = () => (state[table] ??= [])

      const execute = () => {
        const rows = getTableRows()
        if (op === 'insert' && payload) {
          const inserted: Record<string, unknown> = {
            id: nextId(table),
            created_at: '2026-12-28T00:00:00.000Z',
            updated_at: '2026-12-28T00:00:00.000Z',
            ...payload
          }
          rows.push(inserted)
          return { data: [hydrateRow(table, inserted)], error: null }
        }
        if (op === 'upsert' && payload) {
          const key = payload.dedup_key
          const existingIdx =
            key !== undefined ? rows.findIndex((r) => r.dedup_key === key) : -1
          if (existingIdx >= 0) {
            return { data: [hydrateRow(table, rows[existingIdx])], error: null }
          }
          const inserted: Record<string, unknown> = {
            id: nextId(table),
            created_at: '2026-12-28T00:00:00.000Z',
            ...payload
          }
          rows.push(inserted)
          return { data: [hydrateRow(table, inserted)], error: null }
        }
        if (op === 'update' && payload) {
          const matched: Array<Record<string, unknown>> = []
          for (const r of rows) {
            if (matchesFilters(r, filters)) {
              Object.assign(r, payload)
              matched.push(hydrateRow(table, r))
            }
          }
          return { data: matched, error: null }
        }
        if (op === 'delete') {
          const kept: Array<Record<string, unknown>> = []
          const removed: Array<Record<string, unknown>> = []
          for (const r of rows) {
            if (matchesFilters(r, filters)) removed.push(r)
            else kept.push(r)
          }
          state[table] = kept
          return { data: removed, error: null }
        }
        const matched = rows
          .filter((r) => matchesFilters(r, filters))
          .map((r) => hydrateRow(table, r))
        return { data: matched, error: null }
      }

      const builder: Record<string, unknown> = {
        select: () => builder,
        insert: (p: Record<string, unknown>) => {
          op = 'insert'
          payload = p
          return builder
        },
        upsert: (p: Record<string, unknown>) => {
          op = 'upsert'
          payload = p
          return builder
        },
        update: (p: Record<string, unknown>) => {
          op = 'update'
          payload = p
          return builder
        },
        delete: () => {
          op = 'delete'
          return builder
        },
        eq: (col: string, val: unknown) => {
          filters.push((r) => r[col] === val)
          return builder
        },
        neq: (col: string, val: unknown) => {
          filters.push((r) => r[col] !== val)
          return builder
        },
        in: (col: string, vals: unknown[]) => {
          filters.push((r) => vals.includes(r[col]))
          return builder
        },
        lte: (col: string, val: string) => {
          filters.push((r) => String(r[col] ?? '') <= val)
          return builder
        },
        gte: (col: string, val: string) => {
          filters.push((r) => String(r[col] ?? '') >= val)
          return builder
        },
        limit: () => builder,
        order: () => builder,
        single: async () => {
          const res = execute()
          const row = res.data[0] ?? null
          return row ? { data: row, error: null } : { data: null, error: { message: 'Not found' } }
        },
        maybeSingle: async () => {
          const res = execute()
          return { data: res.data[0] ?? null, error: null }
        },
        then: (resolve: (val: unknown) => void, reject?: (err: unknown) => void) => {
          try {
            resolve(execute())
          } catch (err) {
            if (reject) reject(err)
          }
        }
      }
      return builder
    }
  }
}

function createServiceWithState(state: MockDbState): CheckinService {
  const user: AuthUserProfile = {
    id: 'user-1',
    email: 'letan@hw.vn',
    fullName: 'Lễ tân HW',
    role: 'receptionist',
    isActive: true
  }
  const client = createMockSupabaseClient(state)
  const clientManager = {
    getClient: () => client
  } as unknown as SupabaseClientManager
  const authService = {
    getCurrentUser: () => user
  } as unknown as SupabaseAuthService
  const logger = new RollingLogger({ logsDir: join(tmpdir(), 'hw-trial-conv-test-logs') })

  return new CheckinService({
    clientManager,
    authService,
    logger,
    checkOnline: async () => ({ online: true })
  })
}

describe('Trial conversion helpers', () => {
  it('resolves default member check-in status from trial status', () => {
    expect(resolveConvertedTrialCheckinStatus('Đã tới')).toBe('Đi đúng giờ')
    expect(resolveConvertedTrialCheckinStatus('Chưa tới')).toBe('Đi đúng giờ')
    expect(resolveConvertedTrialCheckinStatus('Đi đúng giờ')).toBe('Đi đúng giờ')
    expect(resolveConvertedTrialCheckinStatus('')).toBe('Đi đúng giờ')
    expect(resolveConvertedTrialCheckinStatus(null)).toBe('Đi đúng giờ')
    expect(resolveConvertedTrialCheckinStatus('Không tới')).toBe('Vắng')
    expect(resolveConvertedTrialCheckinStatus('Vắng')).toBe('Vắng')
  })

  it('filters out trial packages when building paid conversion options', () => {
    const allPrices = buildFallbackPackagePriceRecords()
    expect(allPrices.some((p) => p.category === 'trial')).toBe(true)

    const paidOptions = toPaidPackageCatalogOptions(allPrices)
    expect(paidOptions.length).toBeGreaterThan(0)
    expect(paidOptions.every((o) => o.category !== 'trial')).toBe(true)
    expect(paidOptions.some((o) => o.category === 'challenge')).toBe(true)
    expect(paidOptions.some((o) => o.category === 'official')).toBe(true)
  })
})

describe('CheckinService.convertTrialCheckinToMember', () => {
  it('converts a Trial check-in into a new member with Challenge package on the same date/slot', async () => {
    const state: MockDbState = {
      trial_checkins: [
        {
          id: 'trial-1',
          trial_code: 'TR-CI001',
          booking_code: 'Vãng lai',
          customer_name: 'DANE TRAN',
          phone: '0901234567',
          checkin_date: '2026-12-28',
          time_slot: '06:30 - 07:45',
          arrival_time: '06:30',
          coach_name: 'HLV Tài',
          status: 'Chưa tới',
          evaluation_note: 'Khách hẹn sáng thứ Hai'
        }
      ],
      members: [],
      member_packages: [],
      member_checkins: [],
      member_lifecycle_events: [],
      revenue_orders: []
    }

    const service = createServiceWithState(state)
    const res = await service.convertTrialCheckinToMember({
      trialCheckinId: 'trial-1',
      mode: 'new_member',
      fullName: 'Dane Tran',
      phone: '0901234567',
      packageType: 'Challenge',
      packageCategory: 'challenge',
      isUnlimited: false,
      totalSessions: 7,
      startDate: '2026-12-28',
      endDate: '2027-01-11',
      coachName: 'HLV Tài',
      checkinCoachName: 'HLV Tài',
      checkinStatus: 'Đi đúng giờ',
      checkinNotes: 'Chốt gói ngay buổi đầu'
    })

    expect(res.success).toBe(true)
    expect(res.data).toBeDefined()
    expect(state.members).toHaveLength(1)
    expect(state.members[0].full_name).toBe('Dane Tran')
    expect(state.member_packages).toHaveLength(1)
    expect(state.member_packages[0].package_type).toBe('Challenge')
    expect(state.member_packages[0].start_date).toBe('2026-12-28')

    // Replacement member check-in keeps exact date/slot/arrival_time
    expect(state.member_checkins).toHaveLength(1)
    expect(state.member_checkins[0].checkin_date).toBe('2026-12-28')
    expect(state.member_checkins[0].time_slot).toBe('06:30 - 07:45')
    expect(state.member_checkins[0].arrival_time).toBe('06:30')
    expect(state.member_checkins[0].status).toBe('Đi đúng giờ')
    expect(state.member_checkins[0].package_id).toBe(state.member_packages[0].id)

    // Original trial_checkins row is removed so schedule transforms in place
    expect(state.trial_checkins).toHaveLength(0)

    // Lifecycle event records transition from 'trial' -> 'challenge'
    const challengeEvent = state.member_lifecycle_events.find(
      (e) => e.to_stage === 'challenge'
    )
    expect(challengeEvent).toBeDefined()
    expect(challengeEvent?.from_stage).toBe('trial')
    expect(challengeEvent?.event_date).toBe('2026-12-28')

    // Challenge session recalculation counted Day 1 immediately
    expect(res.data?.member.activePackage?.sessionsUsed).toBe(1)
  })

  it('links an existing Trial check-in to an already-registered member without creating duplicates', async () => {
    const state: MockDbState = {
      trial_checkins: [
        {
          id: 'trial-2',
          trial_code: 'TR-CI002',
          booking_code: 'Vãng lai',
          customer_name: 'Nguyen Minh',
          phone: null,
          checkin_date: '2026-12-28',
          time_slot: '17:15 - 18:30',
          arrival_time: null,
          coach_name: 'HLV My',
          status: 'Đã tới',
          evaluation_note: null
        }
      ],
      members: [
        {
          id: 'mem-1',
          member_code: 'KH0100',
          full_name: 'Nguyễn Minh',
          phone: '0988111222',
          dob: null,
          notes: null
        }
      ],
      member_packages: [
        {
          id: 'pkg-1',
          member_id: 'mem-1',
          service_type: 'MEMBER',
          package_type: '3 tháng',
          is_unlimited: true,
          total_sessions: null,
          sessions_used: 0,
          start_date: '2026-12-28',
          end_date: '2027-03-28',
          pause_days: 0,
          status: 'Đang hoạt động',
          coach_name: 'HLV My',
          notes: null
        }
      ],
      member_checkins: [],
      member_lifecycle_events: [],
      revenue_orders: []
    }

    const service = createServiceWithState(state)
    const res = await service.convertTrialCheckinToMember({
      trialCheckinId: 'trial-2',
      mode: 'existing_member',
      existingMemberId: 'mem-1',
      existingPackageId: 'pkg-1',
      checkinCoachName: 'HLV My',
      checkinStatus: 'Đi đúng giờ'
    })

    expect(res.success).toBe(true)
    expect(state.members).toHaveLength(1)
    expect(state.member_packages).toHaveLength(1)
    expect(state.member_checkins).toHaveLength(1)
    expect(state.member_checkins[0].member_id).toBe('mem-1')
    expect(state.member_checkins[0].package_id).toBe('pkg-1')
    expect(state.member_checkins[0].time_slot).toBe('17:15 - 18:30')
    expect(state.trial_checkins).toHaveLength(0)
  })

  it('returns a clear Vietnamese error when trial check-in was already converted or deleted', async () => {
    const state: MockDbState = {
      trial_checkins: [],
      members: [],
      member_packages: [],
      member_checkins: [],
      member_lifecycle_events: [],
      revenue_orders: []
    }

    const service = createServiceWithState(state)
    const res = await service.convertTrialCheckinToMember({
      trialCheckinId: 'missing-id',
      mode: 'new_member',
      fullName: 'Ghost User',
      packageType: '1 tháng',
      packageCategory: 'official',
      isUnlimited: true,
      startDate: '2026-12-28'
    })

    expect(res.success).toBe(false)
    expect(res.errorMessage).toContain('Không tìm thấy lịch Trial')
    expect(state.members).toHaveLength(0)
    expect(state.member_checkins).toHaveLength(0)
  })
})

describe('computeDetailedFunnel same-day Trial conversions', () => {
  it('counts same-day Trial -> Challenge and Trial -> Official conversions accurately', () => {
    const events: MemberLifecycleEventRecord[] = [
      {
        id: 'ev-1',
        memberId: null,
        memberName: 'Dane Tran',
        memberPhone: '0901111111',
        fromStage: 'none',
        toStage: 'trial',
        packageName: 'Trial',
        sourceAction: 'checkin',
        eventDate: '2026-12-28',
        createdAt: '2026-12-28T06:30:00Z'
      },
      {
        id: 'ev-2',
        memberId: 'm-1',
        memberName: 'Dane Tran',
        memberPhone: '0901111111',
        fromStage: 'trial',
        toStage: 'challenge',
        packageName: 'Challenge',
        sourceAction: 'register',
        eventDate: '2026-12-28',
        createdAt: '2026-12-28T07:50:00Z'
      },
      {
        id: 'ev-3',
        memberId: null,
        memberName: 'Linh Pham',
        memberPhone: '0902222222',
        fromStage: 'none',
        toStage: 'trial',
        packageName: 'Trial',
        sourceAction: 'checkin',
        eventDate: '2026-12-28',
        createdAt: '2026-12-28T08:15:00Z'
      },
      {
        id: 'ev-4',
        memberId: 'm-2',
        memberName: 'Linh Pham',
        memberPhone: '0902222222',
        fromStage: 'trial',
        toStage: 'official',
        packageName: '3 tháng',
        sourceAction: 'register',
        eventDate: '2026-12-28',
        createdAt: '2026-12-28T09:40:00Z'
      }
    ]

    const funnel = computeDetailedFunnel({
      yearMonth: '2026-12',
      messLeadsCount: 10,
      allEvents: events
    })

    expect(funnel.trialCount).toBe(2)
    expect(funnel.challengeFromTrialCount).toBe(1)
    expect(funnel.trialDirectToOfficialCount).toBe(1)
    expect(funnel.trialToChallengePct).toBe(50)
    expect(funnel.trialDirectToOfficialPct).toBe(50)
    expect(funnel.totalNewOfficialCount).toBe(1)
  })
})
