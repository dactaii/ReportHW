import { describe, expect, it } from 'vitest'
import {
  appendDatedPackageNote,
  buildPackageActionNote,
  calculatePackageEndDate,
  calculatePausedEndDate,
  calculateRenewalStartDate,
  computeMemberStatus,
  resolvePrimaryPackage,
  type PackageStatusInput
} from '@shared/member-helpers'
import {
  canAccessModule,
  canDeleteMembersOrPackages,
  canEditPackageAdmin,
  resolveSafeModule
} from '@shared/rbac'
import { buildMembersCsvContent } from '../src/main/core/supabase/member-service'

describe('resolvePrimaryPackage — Multi-Package Member Resolution (v1.4.0)', () => {
  const today = '2026-11-30'

  it('resolves upgraded member (expired Challenge + active 3 tháng) to 3 tháng and NEVER flags as expired or Challenge candidate', () => {
    const expiredChallenge: PackageStatusInput & { id: string } = {
      id: 'pkg-old-challenge',
      packageType: 'Challenge',
      isUnlimited: false,
      totalSessions: 7,
      sessionsUsed: 7,
      startDate: '2026-10-01',
      endDate: '2026-10-15',
      status: 'Hết buổi',
      createdAt: '2026-10-01T08:00:00Z'
    }

    const activeThreeMonths: PackageStatusInput & { id: string } = {
      id: 'pkg-new-3m',
      packageType: '3 tháng',
      isUnlimited: true,
      totalSessions: null,
      sessionsUsed: 12,
      startDate: '2026-10-16',
      endDate: '2027-01-16',
      status: 'Đang hoạt động',
      createdAt: '2026-10-16T08:00:00Z'
    }

    const primary = resolvePrimaryPackage([expiredChallenge, activeThreeMonths], today)
    expect(primary?.id).toBe('pkg-new-3m')

    const status = computeMemberStatus(primary, today)
    expect(status.effectiveStatus).toBe('Đang hoạt động')
    expect(status.isExpired).toBe(false)
    expect(status.isChallengeConversionCandidate).toBe(false)
    expect(status.daysRemaining).toBe(47)
    expect(status.sessionsRemaining).toBeNull()
  })

  it('prefers currently valid Bảo lưu package over older expired packages', () => {
    const oldExpired: PackageStatusInput & { id: string } = {
      id: 'pkg-1',
      packageType: '1 tháng',
      isUnlimited: true,
      totalSessions: null,
      sessionsUsed: 10,
      startDate: '2026-08-01',
      endDate: '2026-09-01',
      status: 'Hết hạn',
      createdAt: '2026-08-01T08:00:00Z'
    }
    const pausedPkg: PackageStatusInput & { id: string } = {
      id: 'pkg-2',
      packageType: '3 tháng',
      isUnlimited: true,
      totalSessions: null,
      sessionsUsed: 5,
      startDate: '2026-10-01',
      endDate: '2027-01-15',
      status: 'Bảo lưu',
      createdAt: '2026-10-01T08:00:00Z'
    }

    const primary = resolvePrimaryPackage([oldExpired, pausedPkg], today)
    expect(primary?.id).toBe('pkg-2')
    expect(computeMemberStatus(primary, today).effectiveStatus).toBe('Bảo lưu')
  })

  it('falls back to the most recent historical package when all packages are expired/exhausted', () => {
    const older: PackageStatusInput & { id: string } = {
      id: 'pkg-old',
      packageType: 'Challenge',
      isUnlimited: false,
      totalSessions: 7,
      sessionsUsed: 7,
      startDate: '2026-09-01',
      endDate: '2026-09-15',
      status: 'Hết buổi',
      createdAt: '2026-09-01T08:00:00Z'
    }
    const newer: PackageStatusInput & { id: string } = {
      id: 'pkg-newer',
      packageType: '1 tháng',
      isUnlimited: true,
      totalSessions: null,
      sessionsUsed: 14,
      startDate: '2026-10-01',
      endDate: '2026-11-01',
      status: 'Hết hạn',
      createdAt: '2026-10-01T08:00:00Z'
    }

    const primary = resolvePrimaryPackage([older, newer], today)
    expect(primary?.id).toBe('pkg-newer')
    const status = computeMemberStatus(primary, today)
    expect(status.effectiveStatus).toBe('Hết hạn')
    expect(status.isChallengeConversionCandidate).toBe(false)
    expect(status.daysRemaining).toBe(-29)
  })

  it('returns null for empty package list', () => {
    expect(resolvePrimaryPackage([], today)).toBeNull()
  })
})

describe('computeMemberStatus — Exact Priority Rules & Challenge Candidate Accuracy', () => {
  const today = '2026-11-30'

  it('returns Chưa có gói when primaryPackage is null', () => {
    const res = computeMemberStatus(null, today)
    expect(res.effectiveStatus).toBe('Chưa có gói')
    expect(res.daysRemaining).toBeNull()
    expect(res.sessionsRemaining).toBeNull()
    expect(res.isChallengeConversionCandidate).toBe(false)
  })

  it('prioritizes Bảo lưu above date/session checks', () => {
    const res = computeMemberStatus(
      {
        packageType: '1 tháng',
        isUnlimited: true,
        totalSessions: null,
        sessionsUsed: 4,
        startDate: '2026-11-01',
        endDate: '2026-12-03',
        status: 'Bảo lưu'
      },
      today
    )
    expect(res.effectiveStatus).toBe('Bảo lưu')
    expect(res.isPaused).toBe(true)
    expect(res.isExpired).toBe(false)
    expect(res.daysRemaining).toBe(3)
  })

  it('detects Hết buổi when sessionsUsed >= totalSessions', () => {
    const res = computeMemberStatus(
      {
        packageType: '8 buổi',
        isUnlimited: false,
        totalSessions: 8,
        sessionsUsed: 8,
        startDate: '2026-11-01',
        endDate: '2026-12-30',
        status: 'Đang hoạt động'
      },
      today
    )
    expect(res.effectiveStatus).toBe('Hết buổi')
    expect(res.sessionsRemaining).toBe(0)
    expect(res.isExpired).toBe(true)
  })

  it('detects Hết hạn when endDate < todayUtc7', () => {
    const res = computeMemberStatus(
      {
        packageType: '1 tháng',
        isUnlimited: true,
        totalSessions: null,
        sessionsUsed: 10,
        startDate: '2026-10-25',
        endDate: '2026-11-25',
        status: 'Đang hoạt động'
      },
      today
    )
    expect(res.effectiveStatus).toBe('Hết hạn')
    expect(res.daysRemaining).toBe(-5)
    expect(res.isExpired).toBe(true)
  })

  it('flags Sắp hết hạn when daysRemaining <= 7 OR sessionsRemaining <= 2', () => {
    const soonByDate = computeMemberStatus(
      {
        packageType: '1 tháng',
        isUnlimited: true,
        totalSessions: null,
        sessionsUsed: 8,
        startDate: '2026-11-07',
        endDate: '2026-12-07',
        status: 'Đang hoạt động'
      },
      today
    )
    expect(soonByDate.effectiveStatus).toBe('Sắp hết hạn')
    expect(soonByDate.daysRemaining).toBe(7)
    expect(soonByDate.isExpiringSoon).toBe(true)

    const soonBySessions = computeMemberStatus(
      {
        packageType: '12 buổi',
        isUnlimited: false,
        totalSessions: 12,
        sessionsUsed: 10,
        startDate: '2026-11-01',
        endDate: null,
        status: 'Đang hoạt động'
      },
      today
    )
    expect(soonBySessions.effectiveStatus).toBe('Sắp hết hạn')
    expect(soonBySessions.sessionsRemaining).toBe(2)
    expect(soonBySessions.isLowSessions).toBe(true)
  })

  it('marks unconverted Challenge member as isChallengeConversionCandidate = true', () => {
    const activeChallenge = computeMemberStatus(
      {
        packageType: 'Challenge',
        isUnlimited: false,
        totalSessions: 7,
        sessionsUsed: 4,
        startDate: '2026-11-20',
        endDate: '2026-12-04',
        status: 'Đang hoạt động'
      },
      today
    )
    expect(activeChallenge.isChallengeConversionCandidate).toBe(true)
    expect(activeChallenge.effectiveStatus).toBe('Sắp hết hạn')
    expect(activeChallenge.sessionsRemaining).toBe(3)
    expect(activeChallenge.daysRemaining).toBe(4)
  })
})

describe('Date & Package Math Helpers (UTC+7 Safe)', () => {
  it('calculates end dates for all 7 official packages including month-end rollovers', () => {
    expect(calculatePackageEndDate('1 tháng', '2026-01-31')).toBe('2026-02-28')
    expect(calculatePackageEndDate('3 tháng', '2026-11-30')).toBe('2027-02-28')
    expect(calculatePackageEndDate('6 tháng', '2026-08-31')).toBe('2027-02-28')
    expect(calculatePackageEndDate('Challenge', '2026-11-30')).toBe('2026-12-14')
    expect(calculatePackageEndDate('8 buổi', '2026-11-30')).toBeNull()
    expect(calculatePackageEndDate('12 buổi', '2026-11-30')).toBeNull()
    expect(calculatePackageEndDate('36 buổi', '2026-11-30')).toBeNull()
  })

  it('suggests renewal start dates accurately (chain active time package vs today for Challenge/expired)', () => {
    const today = '2026-11-30'

    // Active time-based package -> chain from current endDate
    expect(
      calculateRenewalStartDate(
        {
          packageType: '1 tháng',
          isUnlimited: true,
          totalSessions: null,
          sessionsUsed: 8,
          startDate: '2026-11-05',
          endDate: '2026-12-05',
          status: 'Đang hoạt động'
        },
        today
      )
    ).toBe('2026-12-05')

    // Upgrading from Challenge -> default to todayUtc7
    expect(
      calculateRenewalStartDate(
        {
          packageType: 'Challenge',
          isUnlimited: false,
          totalSessions: 7,
          sessionsUsed: 5,
          startDate: '2026-11-22',
          endDate: '2026-12-06',
          status: 'Đang hoạt động'
        },
        today
      )
    ).toBe(today)

    // Expired package -> default to todayUtc7
    expect(
      calculateRenewalStartDate(
        {
          packageType: '3 tháng',
          isUnlimited: true,
          totalSessions: null,
          sessionsUsed: 20,
          startDate: '2026-08-01',
          endDate: '2026-11-01',
          status: 'Hết hạn'
        },
        today
      )
    ).toBe(today)
  })

  it('shifts endDate forward cleanly on pause and formats action/dated notes', () => {
    expect(calculatePausedEndDate('2026-12-20', 14)).toBe('2027-01-03')
    expect(calculatePausedEndDate(null, 14)).toBeNull()
    expect(
      buildPackageActionNote({
        actionLabel: 'Gia hạn',
        paymentMethod: 'Chuyển khoản QR',
        note: 'MUA 2 TẶNG 2'
      })
    ).toBe('Gia hạn · Chuyển khoản QR · MUA 2 TẶNG 2')
    expect(
      appendDatedPackageNote('Ghi chú cũ', 'Bảo lưu +14 ngày: Đi công tác', '2026-11-30')
    ).toBe('Ghi chú cũ\n[30/11/2026] Bảo lưu +14 ngày: Đi công tác')
  })
})

describe('Members RBAC & CSV Export', () => {
  it('allows both admin and receptionist to access members-packages, but restricts edit/delete package & member to admin', () => {
    expect(canAccessModule('admin', 'members-packages')).toBe(true)
    expect(canAccessModule('receptionist', 'members-packages')).toBe(true)
    expect(resolveSafeModule('receptionist', 'members-packages')).toBe('members-packages')

    expect(canDeleteMembersOrPackages('admin')).toBe(true)
    expect(canEditPackageAdmin('admin')).toBe(true)
    expect(canDeleteMembersOrPackages('receptionist')).toBe(false)
    expect(canEditPackageAdmin('receptionist')).toBe(false)
  })

  it('generates UTF-8 BOM CSV with all 13 required Vietnamese columns', () => {
    const csv = buildMembersCsvContent([
      {
        id: 'm1',
        memberCode: 'KH0001',
        fullName: 'Nguyễn Minh Quân',
        phone: '0901234567',
        dob: '1995-05-20',
        notes: 'Khách VIP',
        createdAt: '2026-10-01T00:00:00Z',
        updatedAt: '2026-10-01T00:00:00Z',
        primaryPackage: {
          id: 'p1',
          memberId: 'm1',
          serviceType: 'MEMBER',
          packageType: '3 tháng',
          isUnlimited: true,
          totalSessions: null,
          sessionsUsed: 15,
          startDate: '2026-10-01',
          endDate: '2027-01-01',
          pauseDays: 7,
          status: 'Đang hoạt động',
          coachName: 'HLV Việt',
          notes: 'Gia hạn · Chuyển khoản QR',
          createdAt: '2026-10-01T00:00:00Z'
        },
        totalPackagesCount: 2,
        effectiveStatus: 'Đang hoạt động',
        daysRemaining: 32,
        sessionsRemaining: null,
        isChallengeConversionCandidate: false
      }
    ])

    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain(
      'Mã KH,Họ và Tên,Số Điện Thoại,Ngày Sinh,Gói Hiện Tại,Ngày Bắt Đầu,Ngày Hết Hạn,Buổi Đã Đi,Buổi Còn Lại,Bảo Lưu (Ngày),Trạng Thái,HLV Phụ Trách,Ghi Chú'
    )
    expect(csv).toContain('KH0001,Nguyễn Minh Quân,0901234567,20/05/1995,3 tháng,01/10/2026,01/01/2027,15,Không giới hạn,7,Đang hoạt động,HLV Việt,Khách VIP')
  })
})
