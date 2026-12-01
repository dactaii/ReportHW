import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import {
  computeDefaultPackageEndDate,
  DEFAULT_COACHES,
  extractSlotStartTime,
  filterActiveSelectableCoaches,
  FIXED_TIME_SLOTS,
  getMondayOfWeek,
  getPackageCategory,
  getVnTodayDateString,
  mapTimeToFixedSlot,
  mapTrialDbToDisplayStatus,
  mapUnifiedStatusToTrialDb,
  PACKAGE_PRESETS,
  QUICK_CHECKIN_STATUSES
} from '@shared/checkin-constants'
import {
  canAccessModule,
  canAccessRoute,
  canDeleteMembersOrPackages,
  canImportLegacyCsv,
  canViewSensitiveSettings,
  resolveSafeModule
} from '@shared/rbac'
import {
  formatVnFullDate,
  getVisibleHomeSections
} from '@shared/home-config'
import { getModifierKeyLabel, isMacPlatform } from '@shared/platform'
import { RollingLogger } from '../src/main/core/logger'
import {
  decodeStoredTokens,
  encodeStoredTokens,
  SupabaseAuthService
} from '../src/main/core/supabase/auth-service'
import {
  buildMonthlyAttendanceMatrix,
  buildMonthlyMatrixCsvContent,
  buildWeeklyScheduleData,
  computePackageSummary,
  getCellDisplayTime,
  mergeAndSortRecentCheckins
} from '../src/main/core/supabase/checkin-helpers'
import {
  normalizeSupabaseUrl,
  SupabaseClientManager
} from '../src/main/core/supabase/client-manager'

describe('RBAC Permission Helpers (Admin vs Receptionist)', () => {
  it('grants admin full route, settings, CSV import, and delete permissions', () => {
    expect(canAccessModule('admin', 'admin-attendance')).toBe(true)
    expect(canAccessModule('admin', 'admin-revenue')).toBe(true)
    expect(canAccessModule('admin', 'checkin-schedule')).toBe(true)
    expect(canAccessModule('admin', 'ads-report')).toBe(true)
    expect(canViewSensitiveSettings('admin')).toBe(true)
    expect(canImportLegacyCsv('admin')).toBe(true)
    expect(canDeleteMembersOrPackages('admin')).toBe(true)
    expect(resolveSafeModule('admin', 'admin-revenue')).toBe('admin-revenue')
  })

  it('blocks receptionist from admin routes, sensitive settings, CSV import, and member deletion', () => {
    expect(canAccessModule('receptionist', 'admin-attendance')).toBe(false)
    expect(canAccessModule('receptionist', 'admin-revenue')).toBe(false)
    expect(canAccessModule('receptionist', 'checkin-schedule')).toBe(true)
    expect(canAccessModule('receptionist', 'ads-report')).toBe(true)
    expect(canAccessModule('receptionist', 'settings')).toBe(true)
    expect(canViewSensitiveSettings('receptionist')).toBe(false)
    expect(canImportLegacyCsv('receptionist')).toBe(false)
    expect(canDeleteMembersOrPackages('receptionist')).toBe(false)
    expect(resolveSafeModule('receptionist', 'admin-revenue')).toBe('checkin-schedule')
    expect(resolveSafeModule('receptionist', 'admin-attendance', 'ads-report')).toBe('ads-report')
  })

  it('allows both admin and receptionist to access home hub while gating admin Home Hub cards strictly', () => {
    expect(canAccessModule('admin', 'home')).toBe(true)
    expect(canAccessModule('receptionist', 'home')).toBe(true)
    expect(canAccessRoute('admin', 'home')).toBe(true)
    expect(canAccessRoute('receptionist', 'home')).toBe(true)
    expect(resolveSafeModule('receptionist', 'admin-attendance', 'home')).toBe('home')
    expect(resolveSafeModule('receptionist', 'admin-revenue', 'home')).toBe('home')

    const adminSections = getVisibleHomeSections('admin')
    expect(adminSections.operationalCards).toHaveLength(5)
    expect(adminSections.showAdminSection).toBe(true)
    expect(adminSections.adminCards.map((c) => c.id)).toEqual([
      'admin-attendance',
      'admin-revenue'
    ])

    const receptionistSections = getVisibleHomeSections('receptionist')
    expect(receptionistSections.operationalCards).toHaveLength(5)
    expect(receptionistSections.showAdminSection).toBe(false)
    expect(receptionistSections.adminCards).toEqual([])

    expect(formatVnFullDate(new Date('2026-11-30T10:00:00Z'))).toBe('Thứ Hai, 30/11/2026')
    // 2026-11-29 18:00 UTC == 2026-11-30 01:00 UTC+7
    expect(formatVnFullDate(new Date('2026-11-29T18:00:00Z'))).toBe('Thứ Hai, 30/11/2026')
  })
})

describe('Time-to-Slot Mapping (8 Fixed Gym Time Slots)', () => {
  it('maps exact and arbitrary arrival times accurately into the 8 fixed slots', () => {
    expect(FIXED_TIME_SLOTS).toHaveLength(8)
    expect(mapTimeToFixedSlot('06:30:00')).toBe('06:30 - 07:45')
    expect(mapTimeToFixedSlot('08:45')).toBe('08:15 - 09:30')
    expect(mapTimeToFixedSlot('10:30:00')).toBe('10:00 - 12:00')
    expect(mapTimeToFixedSlot('14:15')).toBe('14:00 - 16:00')
    expect(mapTimeToFixedSlot('16:00:00')).toBe('16:00 - 17:00')
    expect(mapTimeToFixedSlot('17:15:00')).toBe('17:15 - 18:30')
    expect(mapTimeToFixedSlot('18:30:00')).toBe('18:30 - 19:45')
    expect(mapTimeToFixedSlot('20:00:00')).toBe('20:15 - 21:30')
    expect(mapTimeToFixedSlot('20:30')).toBe('20:15 - 21:30')
  })
})

describe('Weekly Schedule Grouping & UTC+7 Mon-Sun Range', () => {
  it('computes Monday-Sunday dates and groups member & trial check-ins into fixed slots', () => {
    // 2026-11-29 is Sunday -> Monday of that week is 2026-11-23
    expect(getMondayOfWeek('2026-11-29')).toBe('2026-11-23')
    expect(getMondayOfWeek('2026-11-25')).toBe('2026-11-23')

    const schedule = buildWeeklyScheduleData(
      '2026-11-25',
      [
        {
          id: 'm1',
          checkinCode: 'CI001',
          memberId: 'mem-1',
          memberCode: 'KH0001',
          memberName: 'Nguyễn Minh Quân',
          memberPhone: '0901234567',
          packageId: 'pkg-1',
          serviceType: 'MEMBER',
          packageType: '3 tháng',
          checkinDate: '2026-11-23',
          timeSlot: '17:15 - 18:30',
          arrivalTime: '17:20',
          serviceContent: 'Tập luyện hội viên',
          coachName: 'HLV Việt',
          status: 'Đi đúng giờ',
          notes: null,
          createdBy: 'u1',
          createdByName: 'Lễ tân',
          createdAt: '2026-11-23T10:20:00Z'
        }
      ],
      [
        {
          id: 't1',
          trialCode: 'TR-CI001',
          bookingCode: 'Ads',
          customerName: 'Trần Thu Hà',
          phone: '0912345678',
          checkinDate: '2026-11-23',
          timeSlot: '17:15 - 18:30',
          arrivalTime: '17:15',
          coachName: 'HLV Tài',
          status: 'Đã tới',
          evaluationNote: 'Rất thích kickboxing',
          createdBy: 'u1',
          createdByName: 'Lễ tân',
          createdAt: '2026-11-23T10:15:00Z'
        }
      ],
      {},
      '2026-11-25'
    )

    expect(schedule.weekStartDate).toBe('2026-11-23')
    expect(schedule.weekEndDate).toBe('2026-11-29')
    expect(schedule.days).toHaveLength(7)
    expect(schedule.days[2].isToday).toBe(true)
    expect(schedule.summary).toEqual({ totalCount: 2, memberCount: 1, trialCount: 1 })
    expect(schedule.slots['17:15 - 18:30']['2026-11-23']).toHaveLength(2)

    // Coach filter works cleanly
    const filtered = buildWeeklyScheduleData(
      '2026-11-25',
      [],
      [
        {
          id: 't1',
          trialCode: 'TR-CI001',
          bookingCode: 'Ads',
          customerName: 'Trần Thu Hà',
          phone: null,
          checkinDate: '2026-11-23',
          timeSlot: '17:15 - 18:30',
          arrivalTime: null,
          coachName: 'HLV Tài',
          status: 'Chưa tới',
          evaluationNote: null,
          createdBy: null,
          createdByName: null,
          createdAt: '2026-11-23T10:15:00Z'
        }
      ],
      { coachName: 'HLV Việt' }
    )
    expect(filtered.summary.totalCount).toBe(0)
  })
})

describe('Monthly Attendance Matrix & Package Warning Metrics', () => {
  it('calculates per-member monthly attendance and KPIs (avg sessions & diligent >= 8)', () => {
    const checkins: Array<{
      id: string
      memberId: string
      checkinDate: string
      arrivalTime: string | null
      timeSlot: (typeof FIXED_TIME_SLOTS)[number]
      coachName: string
      status: 'Đi đúng giờ' | 'Dời lịch' | 'Vắng' | 'Chưa tới'
    }> = Array.from({ length: 9 }, (_, i) => ({
      id: `c-${i}`,
      memberId: 'mem-1',
      checkinDate: `2026-11-${String(i + 1).padStart(2, '0')}`,
      arrivalTime: '17:15',
      timeSlot: '17:15 - 18:30',
      coachName: 'HLV Việt',
      status: 'Đi đúng giờ'
    }))

    checkins.push(
      {
        id: 'c-absent',
        memberId: 'mem-1',
        checkinDate: '2026-11-15',
        arrivalTime: null,
        timeSlot: '17:15 - 18:30',
        coachName: 'HLV Việt',
        status: 'Vắng'
      },
      {
        id: 'c-m2-1',
        memberId: 'mem-2',
        checkinDate: '2026-11-05',
        arrivalTime: '18:30',
        timeSlot: '18:30 - 19:45',
        coachName: 'HLV Thắng',
        status: 'Đi đúng giờ'
      }
    )

    const matrix = buildMonthlyAttendanceMatrix(
      2026,
      11,
      [
        { id: 'mem-1', memberCode: 'KH0001', fullName: 'Nguyễn A', phone: null, serviceSummary: 'MEMBER · 3 tháng' },
        { id: 'mem-2', memberCode: 'KH0002', fullName: 'Lê B', phone: null, serviceSummary: 'PT 1:1 · 12 buổi' }
      ],
      checkins
    )

    expect(matrix.daysInMonth).toBe(30)
    expect(matrix.kpis.totalMembers).toBe(2)
    expect(matrix.kpis.totalCheckins).toBe(10) // 9 + 1 (Vắng excluded from count)
    expect(matrix.kpis.avgSessionsPerMember).toBe(5)
    expect(matrix.kpis.diligentMembersCount).toBe(1)
    expect(matrix.rows[0].memberCode).toBe('KH0001')
    expect(matrix.rows[0].totalSessionsInMonth).toBe(9)
    expect(matrix.rows[0].days[1][0].arrivalTime).toBe('17:15')
  })

  it('computes package remaining sessions and low/expired warning flags accurately', () => {
    const lowPkg = computePackageSummary(
      {
        id: 'p1',
        member_id: 'm1',
        service_type: 'PT 1:1',
        package_type: '12 buổi',
        is_unlimited: false,
        total_sessions: 12,
        sessions_used: 10,
        start_date: '2026-10-01',
        end_date: '2026-12-31',
        pause_days: 0,
        status: 'Đang hoạt động',
        coach_name: 'HLV Việt',
        notes: null
      },
      '2026-11-29'
    )
    expect(lowPkg.remainingSessions).toBe(2)
    expect(lowPkg.isLowSessions).toBe(true)
    expect(lowPkg.isExpired).toBe(false)

    const expiredPkg = computePackageSummary(
      {
        id: 'p2',
        member_id: 'm1',
        service_type: 'MEMBER',
        package_type: '1 tháng',
        is_unlimited: true,
        total_sessions: null,
        sessions_used: 15,
        start_date: '2026-10-01',
        end_date: '2026-11-01',
        pause_days: 0,
        status: 'Đang hoạt động',
        coach_name: null,
        notes: null
      },
      '2026-11-29'
    )
    expect(expiredPkg.remainingSessions).toBeNull()
    expect(expiredPkg.isExpired).toBe(true)
  })
})

describe('SupabaseClientManager.testConnection (Publishable & Legacy Anon Keys)', () => {
  const createManager = (): { manager: SupabaseClientManager; logger: RollingLogger } => {
    const logger = new RollingLogger({
      logsDir: join(tmpdir(), `hw-manager-test-logs-${Date.now()}`),
      fileName: 'test.log',
      maxBytes: 1024 * 1024,
      maxBackups: 1
    })
    return { manager: new SupabaseClientManager(logger), logger }
  }

  it('calls GET /auth/v1/settings with ONLY apikey header for new sb_publishable_ keys', async () => {
    const { manager } = createManager()
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ external: {} }), { status: 200 }))

    const res = await manager.testConnection(
      '  https://demo-gym.supabase.co///  ',
      '  sb_publishable_abc123XYZ\r\n ',
      fetchMock as unknown as typeof fetch
    )

    expect(res.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(calledUrl).toBe('https://demo-gym.supabase.co/auth/v1/settings')
    expect(init.method).toBe('GET')
    const headers = init.headers as Record<string, string>
    expect(headers.apikey).toBe('sb_publishable_abc123XYZ')
    expect(headers.Authorization).toBeUndefined()
    expect(headers.authorization).toBeUndefined()
  })

  it('calls GET /auth/v1/settings with ONLY apikey header for legacy eyJ... JWT anon keys', async () => {
    const { manager } = createManager()
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ external: {} }), { status: 200 }))
    const legacyKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiJ9.signature'

    const res = await manager.testConnection(
      'https://legacy-gym.supabase.co/',
      legacyKey,
      fetchMock as unknown as typeof fetch
    )

    expect(res.ok).toBe(true)
    const [calledUrl, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(calledUrl).toBe('https://legacy-gym.supabase.co/auth/v1/settings')
    const headers = init.headers as Record<string, string>
    expect(headers.apikey).toBe(legacyKey)
    expect(headers.Authorization).toBeUndefined()
  })

  it('logs masked HTTP status & body snippet when Supabase returns non-2xx', async () => {
    const { manager, logger } = createManager()
    const secretKey = 'sb_publishable_secret_value_999'
    const fetchMock = vi.fn(
      async () =>
        new Response(`{"message":"Invalid API key: ${secretKey}"}`, {
          status: 401
        })
    )

    const res = await manager.testConnection(
      'https://demo-gym.supabase.co',
      secretKey,
      fetchMock as unknown as typeof fetch
    )

    expect(res.ok).toBe(false)
    expect(res.errorMessage).toContain('HTTP 401')
    const logs = logger.getRecentEntries()
    const warnLog = logs.find((l) => l.level === 'warn' && l.scope === 'Supabase')
    expect(warnLog?.message).toContain('HTTP 401')
    expect(warnLog?.message).not.toContain(secretKey)
  })

  it('auto-normalizes Supabase Dashboard browser URLs into API Project URLs and rejects HTML responses', async () => {
    expect(
      normalizeSupabaseUrl('https://supabase.com/dashboard/project/rusohpbbchkyqvqjzwfi/settings/api')
    ).toBe('https://rusohpbbchkyqvqjzwfi.supabase.co')
    expect(
      normalizeSupabaseUrl('https://app.supabase.com/project/abcdef123456/')
    ).toBe('https://abcdef123456.supabase.co')

    const { manager } = createManager()
    const htmlFetch = vi.fn(
      async () =>
        new Response('<!DOCTYPE html><html><body>Dashboard</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' }
        })
    )

    const res = await manager.testConnection(
      'https://custom-wrong-host.example.com',
      'sb_publishable_test123',
      htmlFetch as unknown as typeof fetch
    )
    expect(res.ok).toBe(false)
    expect(res.errorMessage).toContain('JSON')
  })

  it('recreates client immediately on configure(forceRecreate) and handles empty/non-JSON auth HTTP responses cleanly', async () => {
    const logger = new RollingLogger({
      logsDir: join(tmpdir(), `hw-manager-test-logs-${Date.now()}-2`),
      fileName: 'test.log',
      maxBytes: 1024 * 1024,
      maxBackups: 1
    })

    const emptyAuthFetch = vi.fn(
      async () =>
        new Response('', {
          status: 405,
          headers: { 'content-type': 'text/plain' }
        })
    )

    const manager = new SupabaseClientManager(logger, emptyAuthFetch as unknown as typeof fetch)
    manager.configure('https://old.supabase.co', 'sb_publishable_old')
    const firstClient = manager.getClient()

    manager.configure('https://new.supabase.co', 'sb_publishable_new', true)
    const secondClient = manager.getClient()
    expect(secondClient).not.toBe(firstClient)
    expect(manager.getCredentials().url).toBe('https://new.supabase.co')

    const { error } = await secondClient.auth.signInWithPassword({
      email: 'admin@hwgym.vn',
      password: 'password123'
    })
    expect(error).toBeTruthy()
    expect(error?.message).not.toContain('Unexpected end of JSON input')
    expect(error?.message).toContain('HTTP 405')
  })

  it('recovers cleanly and deletes empty or corrupted auth-session.enc during restoreSession', async () => {
    const testDir = join(tmpdir(), `hw-manager-auth-test-${Date.now()}`)
    await mkdir(testDir, { recursive: true })
    const sessionPath = join(testDir, 'auth-session.enc')
    await writeFile(sessionPath, 'PLAIN:{corrupted-json', 'utf8')

    const { manager, logger } = createManager()
    manager.configure('https://demo.supabase.co', 'sb_publishable_demo')

    const authService = new SupabaseAuthService({
      clientManager: manager,
      userDataDir: testDir,
      logger,
      safeStorage: null
    })

    const state = await authService.restoreSession()
    expect(state.authenticated).toBe(false)

    // Corrupted session file should be cleaned up automatically
    await expect(readFile(sessionPath, 'utf8')).rejects.toThrow()
    await rm(testDir, { recursive: true, force: true }).catch(() => undefined)
  })

  it('handles macOS safeStorage Keychain encryption/decryption failures gracefully without crashing', async () => {
    const warnings: string[] = []
    const failingStorage = {
      isEncryptionAvailable: () => true,
      encryptString: () => {
        throw new Error('User denied Keychain access')
      },
      decryptString: () => {
        throw new Error('Keychain decryption failed')
      }
    }

    const tokens = { access_token: 'access-123', refresh_token: 'refresh-456' }
    const encoded = encodeStoredTokens(tokens, failingStorage, (msg) => warnings.push(msg))
    expect(encoded.toString('utf8').startsWith('PLAIN:')).toBe(true)
    expect(warnings).toHaveLength(1)

    const decodedFallback = decodeStoredTokens(encoded, failingStorage, (msg) => warnings.push(msg))
    expect(decodedFallback).toEqual({ tokens, shouldClear: false })

    const decodedCorruptEncrypted = decodeStoredTokens(
      Buffer.from([0x01, 0x02, 0x03]),
      failingStorage,
      (msg) => warnings.push(msg)
    )
    expect(decodedCorruptEncrypted).toEqual({ tokens: null, shouldClear: true })
    expect(warnings).toHaveLength(2)

    const testDir = join(tmpdir(), `hw-manager-keychain-test-${Date.now()}`)
    await mkdir(testDir, { recursive: true })
    const sessionPath = join(testDir, 'auth-session.enc')
    await writeFile(sessionPath, Buffer.from([0xde, 0xad, 0xbe, 0xef]))

    const { manager, logger } = createManager()
    manager.configure('https://demo.supabase.co', 'sb_publishable_demo')
    const authService = new SupabaseAuthService({
      clientManager: manager,
      userDataDir: testDir,
      logger,
      safeStorage: failingStorage
    })

    const state = await authService.restoreSession()
    expect(state.authenticated).toBe(false)
    await expect(readFile(sessionPath)).rejects.toThrow()
    await rm(testDir, { recursive: true, force: true }).catch(() => undefined)
  })

  it('resolves cross-platform modifier key labels cleanly for Windows and macOS', () => {
    expect(isMacPlatform('MacIntel')).toBe(true)
    expect(isMacPlatform('darwin')).toBe(true)
    expect(isMacPlatform('Win32')).toBe(false)
    expect(getModifierKeyLabel('MacIntel')).toBe('Cmd')
    expect(getModifierKeyLabel('darwin')).toBe('Cmd')
    expect(getModifierKeyLabel('Win32')).toBe('Ctrl')
  })
})

describe('Operational Refinements: Packages, Statuses & Active Coaches (v1.3.4)', () => {
  it('defines strictly the 7 official MEMBER packages (including Challenge = 7 sessions / +14 days) with no PT 1:1', () => {
    expect(PACKAGE_PRESETS).toHaveLength(7)
    expect(PACKAGE_PRESETS.map((p) => p.packageType)).toEqual([
      '1 tháng',
      '3 tháng',
      '6 tháng',
      'Challenge',
      '8 buổi',
      '12 buổi',
      '36 buổi'
    ])
    expect(PACKAGE_PRESETS.some((p) => p.label.toLowerCase().includes('pt 1:1'))).toBe(false)

    const challenge = PACKAGE_PRESETS.find((p) => p.packageType === 'Challenge')
    expect(challenge).toMatchObject({
      label: 'Challenge (Thử thách 7 ngày)',
      isUnlimited: false,
      totalSessions: 7,
      durationDays: 14,
      category: 'challenge'
    })

    expect(computeDefaultPackageEndDate('Challenge', '2026-11-30')).toBe('2026-12-14')
    expect(computeDefaultPackageEndDate('1 tháng', '2026-11-30')).toBe('2026-12-30')
    expect(computeDefaultPackageEndDate('3 tháng', '2026-11-30')).toBe('2027-02-28')
    expect(computeDefaultPackageEndDate('6 tháng', '2026-11-30')).toBe('2027-05-30')
    expect(computeDefaultPackageEndDate('12 buổi', '2026-11-30')).toBe('')

    expect(getPackageCategory('Challenge')).toBe('challenge')
    expect(getPackageCategory('3 tháng')).toBe('time')
    expect(getPackageCategory('12 buổi')).toBe('sessions')
  })

  it('maps unified 3-state status (Đi đúng giờ / Chưa tới / Vắng) cleanly 1-to-1 with trial_checkins DB values', () => {
    expect(QUICK_CHECKIN_STATUSES).toEqual(['Đi đúng giờ', 'Chưa tới', 'Vắng'])

    const onTime = mapUnifiedStatusToTrialDb('Đi đúng giờ', 'Tập tốt')
    expect(onTime).toEqual({ dbStatus: 'Đã tới', evaluationNote: 'Tập tốt' })
    expect(mapTrialDbToDisplayStatus(onTime.dbStatus, onTime.evaluationNote)).toEqual({
      status: 'Đi đúng giờ',
      cleanNote: 'Tập tốt'
    })

    const pending = mapUnifiedStatusToTrialDb('Chưa tới', 'Hẹn ca chiều')
    expect(pending).toEqual({ dbStatus: 'Chưa tới', evaluationNote: 'Hẹn ca chiều' })
    expect(mapTrialDbToDisplayStatus(pending.dbStatus, pending.evaluationNote)).toEqual({
      status: 'Chưa tới',
      cleanNote: 'Hẹn ca chiều'
    })

    const absent = mapUnifiedStatusToTrialDb('Vắng', 'Bận việc')
    expect(absent).toEqual({ dbStatus: 'Không tới', evaluationNote: 'Bận việc' })
    expect(mapTrialDbToDisplayStatus(absent.dbStatus, absent.evaluationNote)).toEqual({
      status: 'Vắng',
      cleanNote: 'Bận việc'
    })
  })

  it('excludes HLV Thắng from active selectable coaches and computes Today in UTC+7', () => {
    expect(DEFAULT_COACHES).toEqual(['HLV Việt', 'HLV Tài', 'HLV My', 'HLV Khanh'])
    expect(DEFAULT_COACHES).not.toContain('HLV Thắng')

    const filtered = filterActiveSelectableCoaches([
      { id: '1', name: 'HLV Việt', isActive: true },
      { id: '2', name: 'HLV Thắng', isActive: true },
      { id: '3', name: 'HLV Tài', isActive: true },
      { id: '4', name: 'HLV Cũ', isActive: false }
    ])
    expect(filtered.map((c) => c.name)).toEqual(['HLV Việt', 'HLV Tài'])

    // Verify UTC+7 today string (2026-11-29T18:00:00Z = 2026-11-30 01:00 UTC+7)
    expect(getVnTodayDateString(new Date('2026-11-29T18:00:00Z'))).toBe('2026-11-30')
  })

  it('merges member and trial check-ins and sorts strictly by createdAt DESC', () => {
    const merged = mergeAndSortRecentCheckins(
      [
        {
          kind: 'member',
          id: '1',
          code: 'CI001',
          customerName: 'Older Member',
          memberCode: 'KH0001',
          phone: null,
          checkinDate: '2026-11-29',
          timeSlot: '17:15 - 18:30',
          arrivalTime: null,
          coachName: 'HLV Việt',
          status: 'Đi đúng giờ',
          notes: null,
          createdByName: 'Admin',
          createdAt: '2026-11-29T08:00:00.000Z'
        },
        {
          kind: 'trial',
          id: '2',
          code: 'TR-CI001',
          customerName: 'Newest Trial (Yesterday session)',
          phone: null,
          checkinDate: '2026-11-28',
          timeSlot: '18:30 - 19:45',
          arrivalTime: null,
          coachName: 'HLV Tài',
          status: 'Đã tới',
          notes: null,
          createdByName: 'Admin',
          createdAt: '2026-11-29T09:15:00.000Z'
        },
        {
          kind: 'member',
          id: '3',
          code: 'CI002',
          customerName: 'Middle Member',
          memberCode: 'KH0002',
          phone: null,
          checkinDate: '2026-11-28',
          timeSlot: '06:30 - 07:45',
          arrivalTime: null,
          coachName: 'HLV Thắng',
          status: 'Vắng',
          notes: null,
          createdByName: 'Admin',
          createdAt: '2026-11-29T08:30:00.000Z'
        }
      ],
      2
    )

    expect(merged).toHaveLength(2)
    expect(merged[0].id).toBe('2')
    expect(merged[1].id).toBe('3')
  })

  it('falls back to slot start time in MonthlyMatrix cells and CSV when arrival_time is null', () => {
    expect(extractSlotStartTime('17:15 - 18:30')).toBe('17:15')
    expect(getCellDisplayTime({ arrivalTime: null, timeSlot: '17:15 - 18:30' })).toBe('17:15')
    expect(getCellDisplayTime({ arrivalTime: '17:22:00', timeSlot: '17:15 - 18:30' })).toBe('17:22')

    const matrix = buildMonthlyAttendanceMatrix(
      2026,
      11,
      [{ id: 'm1', memberCode: 'KH0001', fullName: 'Nguyễn A', phone: null, serviceSummary: 'MEMBER · 1 tháng' }],
      [
        {
          id: 'c1',
          memberId: 'm1',
          checkinDate: '2026-11-10',
          arrivalTime: null,
          timeSlot: '18:30 - 19:45',
          coachName: 'HLV Việt',
          status: 'Đi đúng giờ'
        }
      ]
    )

    const csv = buildMonthlyMatrixCsvContent(matrix)
    expect(csv).toContain('18:30')
  })
})
