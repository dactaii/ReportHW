import {
  addDaysToYmd,
  extractSlotStartTime,
  FIXED_TIME_SLOTS,
  formatYmdToDmy,
  getDaysInMonth,
  getMondayOfWeek,
  getVnTodayDateString,
  VN_WEEKDAYS_FULL,
  type MemberCheckinStatus,
  type PackageStatus,
  type ServiceType,
  type TimeSlot
} from '@shared/checkin-constants'
import {
  CHALLENGE_DEFAULT_TARGET_SESSIONS,
  evaluateChallengeStatus,
  normalizeChallengeResolution,
  normalizeChallengeStatus
} from '@shared/challenge-helpers'
import {
  computeMemberStatus,
  isChallengePackageType,
  resolvePrimaryPackage
} from '@shared/member-helpers'
import type {
  MemberCheckinRecord,
  MemberPackageSummary,
  MonthlyAttendanceMatrix,
  MonthlyMatrixRow,
  TrialCheckinRecord,
  UnifiedCheckinHistoryItem,
  WeeklyScheduleData,
  WeeklyScheduleFilters,
  WeeklyScheduleItem
} from '@shared/types'

export interface RawPackageRow {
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
  created_at?: string | null
  challenge_status?: string | null
  challenge_resolution?: string | null
  challenge_completed_at?: string | null
  challenge_target_sessions?: number | null
}

export function computePackageSummary(
  row: RawPackageRow,
  todayYmd: string = getVnTodayDateString()
): MemberPackageSummary {
  const isUnlimited = Boolean(row.is_unlimited)
  const totalSessions = isUnlimited ? null : row.total_sessions
  const sessionsUsed = Number.isFinite(row.sessions_used) ? row.sessions_used : 0

  const serviceType: ServiceType = row.service_type === 'PT 1:1' ? 'PT 1:1' : 'MEMBER'
  const status: PackageStatus =
    row.status === 'Hết buổi' ||
    row.status === 'Hết hạn' ||
    row.status === 'Bảo lưu' ||
    row.status === 'Đang hoạt động'
      ? row.status
      : 'Đang hoạt động'

  const computed = computeMemberStatus(
    {
      packageType: row.package_type,
      isUnlimited,
      totalSessions,
      sessionsUsed,
      startDate: row.start_date,
      endDate: row.end_date,
      pauseDays: row.pause_days || 0,
      status,
      createdAt: row.created_at ?? null
    },
    todayYmd
  )

  const isChallenge = isChallengePackageType(row.package_type)
  const challengeTarget = Math.max(
    1,
    Number(row.challenge_target_sessions ?? totalSessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS)
  )
  const challengeResolution = normalizeChallengeResolution(row.challenge_resolution)
  const dbChallengeStatus = normalizeChallengeStatus(row.challenge_status)
  let challengeStatus = dbChallengeStatus
  if (isChallenge) {
    const evalChallenge = evaluateChallengeStatus({
      isChallenge: true,
      startDate: row.start_date,
      endDate: row.end_date,
      validSessions: sessionsUsed,
      targetSessions: challengeTarget,
      todayYmd,
      currentResolution: challengeResolution
    })
    if (
      challengeResolution === 'pending_refund' ||
      challengeResolution === 'pending_renewal' ||
      challengeResolution === 'renewed' ||
      challengeResolution === 'refunded'
    ) {
      challengeStatus = 'passed'
    } else if (evalChallenge.status === 'passed' || evalChallenge.status === 'failed') {
      challengeStatus = evalChallenge.status
    } else {
      challengeStatus = dbChallengeStatus ?? evalChallenge.status
    }
  }

  return {
    id: row.id,
    memberId: row.member_id,
    serviceType,
    packageType: row.package_type,
    isUnlimited,
    totalSessions,
    sessionsUsed,
    remainingSessions: computed.sessionsRemaining,
    startDate: row.start_date,
    endDate: row.end_date,
    pauseDays: row.pause_days || 0,
    status,
    coachName: row.coach_name,
    notes: row.notes,
    createdAt: row.created_at ?? undefined,
    effectiveStatus: computed.effectiveStatus,
    daysRemaining: computed.daysRemaining,
    isPaused: computed.isPaused,
    isExpired: computed.isExpired,
    isExpiringSoon: computed.isExpiringSoon,
    isLowSessions: computed.isLowSessions,
    ...(isChallenge
      ? {
          challengeStatus,
          challengeResolution:
            challengeStatus === 'passed' ? (challengeResolution ?? 'pending') : challengeResolution,
          challengeCompletedAt: row.challenge_completed_at ?? null,
          challengeTargetSessions: challengeTarget
        }
      : {})
  }
}

export function selectActivePackage(
  packages: RawPackageRow[],
  todayYmd: string = getVnTodayDateString()
): MemberPackageSummary | null {
  if (packages.length === 0) return null
  const summaries = packages.map((p) => computePackageSummary(p, todayYmd))
  return resolvePrimaryPackage(summaries, todayYmd)
}

export function buildWeeklyScheduleData(
  anyDateInWeek: string,
  memberCheckins: MemberCheckinRecord[],
  trialCheckins: TrialCheckinRecord[],
  filters: WeeklyScheduleFilters = {},
  todayYmd: string = getVnTodayDateString()
): WeeklyScheduleData {
  const weekStartDate = getMondayOfWeek(anyDateInWeek)
  const weekEndDate = addDaysToYmd(weekStartDate, 6)

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDaysToYmd(weekStartDate, i)
    return {
      date,
      weekdayLabel: VN_WEEKDAYS_FULL[i],
      isToday: date === todayYmd
    }
  })

  const daySet = new Set(days.map((d) => d.date))

  const slots = {} as Record<TimeSlot, Record<string, WeeklyScheduleItem[]>>
  for (const slot of FIXED_TIME_SLOTS) {
    slots[slot] = {}
    for (const d of days) {
      slots[slot][d.date] = []
    }
  }

  const coachFilter = filters.coachName?.trim()
  const typeFilter = filters.type ?? 'all'

  let memberCount = 0
  let trialCount = 0

  if (typeFilter === 'all' || typeFilter === 'member') {
    for (const item of memberCheckins) {
      if (!daySet.has(item.checkinDate)) continue
      if (coachFilter && item.coachName !== coachFilter) continue
      const bucket = slots[item.timeSlot]?.[item.checkinDate]
      if (!bucket) continue
      bucket.push({
        kind: 'member',
        id: item.id,
        code: item.checkinCode,
        displayName: item.memberName,
        memberCode: item.memberCode,
        phone: item.memberPhone,
        checkinDate: item.checkinDate,
        timeSlot: item.timeSlot,
        arrivalTime: item.arrivalTime,
        coachName: item.coachName,
        status: item.status,
        notes: item.notes,
        serviceType: item.serviceType,
        packageType: item.packageType,
        isExtraSession: item.isExtraSession,
        extraSessionReason: item.extraSessionReason,
        createdByName: item.createdByName
      })
      memberCount++
    }
  }

  if (typeFilter === 'all' || typeFilter === 'trial') {
    for (const item of trialCheckins) {
      if (!daySet.has(item.checkinDate)) continue
      if (coachFilter && item.coachName !== coachFilter) continue
      const bucket = slots[item.timeSlot]?.[item.checkinDate]
      if (!bucket) continue
      bucket.push({
        kind: 'trial',
        id: item.id,
        code: item.trialCode,
        displayName: item.customerName,
        phone: item.phone,
        checkinDate: item.checkinDate,
        timeSlot: item.timeSlot,
        arrivalTime: item.arrivalTime,
        coachName: item.coachName,
        status: item.status,
        notes: item.evaluationNote,
        createdByName: item.createdByName
      })
      trialCount++
    }
  }

  // Sort items within each cell: trials first or by arrivalTime/name cleanly
  for (const slot of FIXED_TIME_SLOTS) {
    for (const d of days) {
      slots[slot][d.date].sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'member' ? -1 : 1
        return a.displayName.localeCompare(b.displayName, 'vi')
      })
    }
  }

  return {
    weekStartDate,
    weekEndDate,
    days,
    slots,
    summary: {
      totalCount: memberCount + trialCount,
      memberCount,
      trialCount
    }
  }
}

export interface MonthlyMatrixMemberInput {
  id: string
  memberCode: string
  fullName: string
  phone: string | null
  serviceSummary: string
}

export function buildMonthlyAttendanceMatrix(
  year: number,
  month: number,
  members: MonthlyMatrixMemberInput[],
  checkins: Array<{
    id: string
    memberId: string
    checkinDate: string
    arrivalTime: string | null
    timeSlot: TimeSlot
    coachName: string
    status: MemberCheckinStatus
  }>
): MonthlyAttendanceMatrix {
  const daysInMonth = getDaysInMonth(year, month)
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`

  const rowMap = new Map<string, MonthlyMatrixRow>()
  for (const m of members) {
    rowMap.set(m.id, {
      memberId: m.id,
      memberCode: m.memberCode,
      fullName: m.fullName,
      phone: m.phone,
      serviceSummary: m.serviceSummary,
      totalSessionsInMonth: 0,
      days: {}
    })
  }

  let totalCheckins = 0

  for (const c of checkins) {
    if (!c.checkinDate.startsWith(monthPrefix)) continue
    const dayNum = Number(c.checkinDate.slice(8, 10))
    if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > daysInMonth) continue

    const row = rowMap.get(c.memberId)
    if (!row) continue

    if (!row.days[dayNum]) {
      row.days[dayNum] = []
    }
    row.days[dayNum].push({
      checkinId: c.id,
      arrivalTime: c.arrivalTime,
      timeSlot: c.timeSlot,
      coachName: c.coachName,
      status: c.status
    })

    if (c.status === 'Đi đúng giờ') {
      row.totalSessionsInMonth++
      totalCheckins++
    }
  }

  const rows = Array.from(rowMap.values()).sort((a, b) => {
    if (b.totalSessionsInMonth !== a.totalSessionsInMonth) {
      return b.totalSessionsInMonth - a.totalSessionsInMonth
    }
    return a.memberCode.localeCompare(b.memberCode, 'vi')
  })

  const totalMembers = rows.length
  const avgSessionsPerMember =
    totalMembers > 0 ? Math.round((totalCheckins / totalMembers) * 10) / 10 : 0
  const diligentMembersCount = rows.filter((r) => r.totalSessionsInMonth >= 8).length

  return {
    year,
    month,
    daysInMonth,
    rows,
    kpis: {
      totalMembers,
      totalCheckins,
      avgSessionsPerMember,
      diligentMembersCount
    }
  }
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildCheckinsCsvContent(rows: UnifiedCheckinHistoryItem[]): string {
  const headers = [
    'Loại',
    'Mã Check-in',
    'Mã KH',
    'Họ và Tên',
    'Số điện thoại',
    'Gói tập',
    'Ngày tập',
    'Khung giờ',
    'Giờ đến',
    'HLV phụ trách',
    'Trạng thái',
    'Ghi chú / Đánh giá',
    'Người nhập'
  ]

  const lines = [headers.map(escapeCsvCell).join(',')]
  for (const r of rows) {
    lines.push(
      [
        r.kind === 'member' ? 'Hội viên' : 'Trial',
        r.code,
        r.memberCode ?? '',
        r.customerName,
        r.phone ?? '',
        r.packageLabel ?? '',
        formatYmdToDmy(r.checkinDate),
        r.timeSlot,
        r.arrivalTime ?? '',
        r.coachName,
        r.status,
        r.notes ?? '',
        r.createdByName ?? ''
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  }

  return '\uFEFF' + lines.join('\r\n')
}

export function mergeAndSortRecentCheckins(
  items: UnifiedCheckinHistoryItem[],
  limit = 30
): UnifiedCheckinHistoryItem[] {
  return [...items]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, Math.max(1, limit))
}

export function getCellDisplayTime(cell: {
  arrivalTime: string | null
  timeSlot: TimeSlot
}): string {
  if (cell.arrivalTime && cell.arrivalTime.trim()) {
    return cell.arrivalTime.slice(0, 5)
  }
  return extractSlotStartTime(cell.timeSlot)
}

export function buildMonthlyMatrixCsvContent(matrix: MonthlyAttendanceMatrix): string {
  const dayHeaders = Array.from({ length: matrix.daysInMonth }, (_, i) => String(i + 1))
  const headers = ['STT', 'Mã KH', 'Họ và Tên', 'Gói Dịch Vụ', 'Tổng buổi', ...dayHeaders]

  const lines = [headers.map(escapeCsvCell).join(',')]
  matrix.rows.forEach((row, idx) => {
    const dayCells = Array.from({ length: matrix.daysInMonth }, (_, i) => {
      const cells = row.days[i + 1]
      if (!cells || cells.length === 0) return ''
      return cells
        .map((c) => getCellDisplayTime(c) || (c.status === 'Đi đúng giờ' ? '✓' : c.status))
        .join('; ')
    })
    lines.push(
      [idx + 1, row.memberCode, row.fullName, row.serviceSummary, row.totalSessionsInMonth, ...dayCells]
        .map(escapeCsvCell)
        .join(',')
    )
  })

  return '\uFEFF' + lines.join('\r\n')
}
