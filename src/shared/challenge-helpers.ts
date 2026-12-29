import {
  addDaysToYmd,
  formatYmdToDmy,
  getVnTodayDateString
} from './checkin-constants'
import {
  computeMemberStatus,
  diffCalendarDaysYmd,
  isChallengePackageType,
  type PackageStatusInput
} from './member-helpers'

export const CHALLENGE_DEFAULT_TARGET_SESSIONS = 7
export const CHALLENGE_DEFAULT_DURATION_DAYS = 14
export const CHALLENGE_MAX_SESSIONS_PER_DAY = 2
export const CHALLENGE_DEFAULT_REFUND_AMOUNT = 1_000_000

export const CHALLENGE_STATUSES = ['in_progress', 'passed', 'failed'] as const
export type ChallengeStatus = (typeof CHALLENGE_STATUSES)[number]

export const CHALLENGE_RESOLUTIONS = [
  'pending',
  'pending_refund',
  'pending_renewal',
  'renewed',
  'refunded'
] as const
export type ChallengeResolution = (typeof CHALLENGE_RESOLUTIONS)[number]

export interface ChallengeCheckinLike {
  checkinDate: string
  status: string
  isExtraSession?: boolean | null
}

export interface ChallengeEvaluation {
  isChallenge: boolean
  status: ChallengeStatus
  statusLabel: string
  resolution: ChallengeResolution | null
  validSessions: number
  targetSessions: number
  startDate: string
  endDate: string
  daysElapsed: number
  daysRemaining: number
  isExpiredWindow: boolean
  needsResolution: boolean
  todaySessionsCount: number
}

export type CheckinEligibilityWarningType =
  | 'challenge_passed'
  | 'challenge_failed'
  | 'package_expired'
  | 'challenge_daily_limit'

export interface CheckinEligibilityWarning {
  type: CheckinEligibilityWarningType
  title: string
  message: string
  statusBadgeLabel: string
  suggestRenewal: boolean
  autoApplyChallengeDeposit: boolean
  validSessions?: number
  targetSessions?: number
}

export function normalizeChallengeStatus(raw?: string | null): ChallengeStatus | null {
  if (raw === 'in_progress' || raw === 'passed' || raw === 'failed') {
    return raw
  }
  return null
}

export function normalizeChallengeResolution(raw?: string | null): ChallengeResolution | null {
  if (
    raw === 'pending' ||
    raw === 'pending_refund' ||
    raw === 'pending_renewal' ||
    raw === 'renewed' ||
    raw === 'refunded'
  ) {
    return raw
  }
  return null
}

/**
 * Resolves the Challenge 14-day window end date anchored strictly to registration/start_date.
 * Matches existing codebase convention (`start_date + 14 days`, e.g. 2026-11-30 -> 2026-12-14).
 */
export function resolveChallengeEndDate(startDate: string, endDate?: string | null): string {
  const cleanEnd = endDate?.trim() ?? ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanEnd)) {
    return cleanEnd
  }
  const cleanStart = startDate?.trim() ?? ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanStart)) {
    return addDaysToYmd(cleanStart, CHALLENGE_DEFAULT_DURATION_DAYS)
  }
  return ''
}

function isValidYmd(ymd: string | null | undefined): ymd is string {
  return Boolean(ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd.trim()))
}

/**
 * Groups non-extra, attended ('Đi đúng giờ') check-ins inside [startDate, effectiveEndDate]
 * by calendar day (YYYY-MM-DD, UTC+7) without daily capping.
 */
export function buildChallengeValidDateCounts(
  checkins: ReadonlyArray<ChallengeCheckinLike>,
  startDate: string,
  endDate?: string | null
): Record<string, number> {
  const counts: Record<string, number> = {}
  if (!isValidYmd(startDate)) return counts
  const effectiveEnd = resolveChallengeEndDate(startDate, endDate)
  if (!isValidYmd(effectiveEnd)) return counts

  for (const c of checkins) {
    if (c.isExtraSession) continue
    if (c.status !== 'Đi đúng giờ') continue
    const d = c.checkinDate?.trim()
    if (!isValidYmd(d)) continue
    if (d < startDate || d > effectiveEnd) continue
    counts[d] = (counts[d] ?? 0) + 1
  }

  return counts
}

/**
 * Counts valid Challenge sessions within [startDate, endDate] inclusive,
 * allowing up to `maxPerDay` (default 2) valid sessions per calendar day.
 * Sessions flagged `isExtraSession` or outside [startDate, endDate] never count.
 */
export function countValidChallengeSessions(
  checkins: ReadonlyArray<ChallengeCheckinLike>,
  startDate: string,
  endDate?: string | null,
  maxPerDay: number = CHALLENGE_MAX_SESSIONS_PER_DAY
): number {
  const cap = Math.max(1, Math.floor(maxPerDay))
  const byDate = buildChallengeValidDateCounts(checkins, startDate, endDate)
  let total = 0
  for (const count of Object.values(byDate)) {
    total += Math.min(count, cap)
  }
  return total
}

export function getChallengeStatusLabel(status: ChallengeStatus): string {
  switch (status) {
    case 'passed':
      return 'TT thành công'
    case 'failed':
      return 'TT thất bại'
    case 'in_progress':
      return 'Đang thử thách'
  }
}

export function getChallengeResolutionLabel(resolution?: ChallengeResolution | null): string {
  switch (resolution) {
    case 'pending_refund':
      return 'Đang chờ Admin duyệt hoàn tiền'
    case 'pending_renewal':
      return 'Đang chờ Admin xác nhận thu gia hạn'
    case 'renewed':
      return 'Đã gia hạn / Lên gói'
    case 'refunded':
      return 'Đã hoàn cọc Challenge'
    case 'pending':
    default:
      return 'Chờ chọn Gia hạn / Hoàn tiền'
  }
}

export function isPendingChallengeNotification(
  status?: ChallengeStatus | null,
  resolution?: ChallengeResolution | null
): boolean {
  if (status !== 'passed') return false
  return (
    !resolution ||
    resolution === 'pending' ||
    resolution === 'pending_refund' ||
    resolution === 'pending_renewal'
  )
}

export function evaluateChallengeStatus(input: {
  isChallenge?: boolean
  startDate: string
  endDate?: string | null
  validSessions: number
  targetSessions?: number | null
  todayYmd?: string
  currentResolution?: ChallengeResolution | string | null
  todaySessionsCount?: number
}): ChallengeEvaluation {
  const isChallenge = input.isChallenge ?? true
  const startDate = input.startDate?.trim() ?? ''
  const endDate = resolveChallengeEndDate(startDate, input.endDate)
  const todayYmd = input.todayYmd?.trim() || getVnTodayDateString()
  const targetSessions = Math.max(
    1,
    Math.round(Number(input.targetSessions) || CHALLENGE_DEFAULT_TARGET_SESSIONS)
  )
  const validSessions = Math.max(0, Math.round(Number(input.validSessions) || 0))
  const resolution = normalizeChallengeResolution(input.currentResolution)

  const isExpiredWindow = Boolean(isValidYmd(endDate) && todayYmd > endDate)
  const status: ChallengeStatus =
    validSessions >= targetSessions
      ? 'passed'
      : isExpiredWindow
        ? 'failed'
        : 'in_progress'

  const daysElapsed = isValidYmd(startDate)
    ? Math.max(0, diffCalendarDaysYmd(startDate, todayYmd))
    : 0
  const daysRemaining = isValidYmd(endDate) ? diffCalendarDaysYmd(todayYmd, endDate) : 0

  return {
    isChallenge,
    status,
    statusLabel: getChallengeStatusLabel(status),
    resolution,
    validSessions,
    targetSessions,
    startDate,
    endDate,
    daysElapsed,
    daysRemaining,
    isExpiredWindow,
    needsResolution: status === 'passed' && (!resolution || resolution === 'pending'),
    todaySessionsCount: Math.max(0, Math.round(Number(input.todaySessionsCount) || 0))
  }
}

export function formatChallengeBadgeText(
  evalResult: Pick<ChallengeEvaluation, 'status' | 'validSessions' | 'targetSessions' | 'daysRemaining'>
): string {
  const progress = `${evalResult.validSessions}/${evalResult.targetSessions}`
  if (evalResult.status === 'passed') {
    return `TT thành công · ${progress}`
  }
  if (evalResult.status === 'failed') {
    return `TT thất bại · ${progress}`
  }
  if (evalResult.daysRemaining === 0) {
    return `Đang thử thách · ${progress} · hết hạn hôm nay`
  }
  if (evalResult.daysRemaining > 0) {
    return `Đang thử thách · ${progress} · còn ${evalResult.daysRemaining} ngày`
  }
  return `Đang thử thách · ${progress}`
}

export interface ChallengeAwarePackageInput extends PackageStatusInput {
  id?: string
  challengeStatus?: ChallengeStatus | null
  challengeResolution?: ChallengeResolution | null
  challengeTargetSessions?: number | null
  challengeCheckinsByDate?: Record<string, number>
}

export function evaluatePackageChallengeStatus(
  pkg: ChallengeAwarePackageInput | null | undefined,
  todayYmd: string = getVnTodayDateString()
): ChallengeEvaluation | null {
  if (!pkg || !isChallengePackageType(pkg.packageType)) {
    return null
  }
  const target = pkg.challengeTargetSessions ?? pkg.totalSessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS
  const todayCount = pkg.challengeCheckinsByDate?.[todayYmd] ?? 0

  return evaluateChallengeStatus({
    isChallenge: true,
    startDate: pkg.startDate,
    endDate: pkg.endDate,
    validSessions: pkg.sessionsUsed,
    targetSessions: target,
    todayYmd,
    currentResolution: pkg.challengeResolution ?? null,
    todaySessionsCount: todayCount
  })
}

export function getCheckinEligibilityWarning(
  _member: { id?: string; fullName?: string } | null | undefined,
  activePackage: ChallengeAwarePackageInput | null | undefined,
  challengeEval?: ChallengeEvaluation | null,
  todayYmd: string = getVnTodayDateString(),
  targetCheckinDateYmd?: string
): CheckinEligibilityWarning | null {
  if (!activePackage) {
    return {
      type: 'package_expired',
      title: 'Hội viên chưa có gói tập hiệu lực',
      message:
        'Học viên hiện chưa có gói tập đang hoạt động. Bạn có thể gia hạn / đăng ký gói mới hoặc ghi nhận buổi này là Buổi dư.',
      statusBadgeLabel: 'Chưa có gói',
      suggestRenewal: true,
      autoApplyChallengeDeposit: false
    }
  }

  const isChallenge = Boolean(
    challengeEval?.isChallenge || isChallengePackageType(activePackage.packageType)
  )

  const checkDate = targetCheckinDateYmd?.trim() || todayYmd

  if (isChallenge) {
    const evalRes =
      challengeEval ?? evaluatePackageChallengeStatus(activePackage, todayYmd)!
    const effectiveEnd = resolveChallengeEndDate(activePackage.startDate, activePackage.endDate)
    const isDateInChallengeWindow =
      isValidYmd(activePackage.startDate) &&
      isValidYmd(effectiveEnd) &&
      checkDate >= activePackage.startDate &&
      checkDate <= effectiveEnd

    if (evalRes.status === 'passed') {
      return {
        type: 'challenge_passed',
        title: 'Học viên đã hoàn thành Challenge (TT thành công)',
        message: `Học viên đã hoàn thành Challenge ${evalRes.validSessions}/${evalRes.targetSessions} buổi (TT thành công) nhưng chưa gia hạn gói mới`,
        statusBadgeLabel: formatChallengeBadgeText(evalRes),
        suggestRenewal: true,
        autoApplyChallengeDeposit: true,
        validSessions: evalRes.validSessions,
        targetSessions: evalRes.targetSessions
      }
    }

    if (evalRes.status === 'failed') {
      if (!isDateInChallengeWindow) {
        return {
          type: 'challenge_failed',
          title: 'Gói Challenge đã hết hạn 14 ngày (TT thất bại)',
          message: `Gói Challenge đã quá hạn 14 ngày (TT thất bại) — chỉ đạt ${evalRes.validSessions}/${evalRes.targetSessions} buổi`,
          statusBadgeLabel: formatChallengeBadgeText(evalRes),
          suggestRenewal: true,
          autoApplyChallengeDeposit: false,
          validSessions: evalRes.validSessions,
          targetSessions: evalRes.targetSessions
        }
      }
      // Retroactive check-in bù within [startDate, effectiveEnd]: fall through to daily limit check
    } else if (!isDateInChallengeWindow) {
      return {
        type: 'challenge_failed',
        title: 'Ngày check-in nằm ngoài thời hạn Challenge',
        message: `Ngày tập ${formatYmdToDmy(checkDate)} nằm ngoài thời hạn Challenge (${formatYmdToDmy(activePackage.startDate)} → ${formatYmdToDmy(effectiveEnd)}), sẽ không được tính vào mục tiêu ${evalRes.targetSessions} buổi.`,
        statusBadgeLabel: formatChallengeBadgeText(evalRes),
        suggestRenewal: false,
        autoApplyChallengeDeposit: false,
        validSessions: evalRes.validSessions,
        targetSessions: evalRes.targetSessions
      }
    }

    const dateSessionsCount =
      activePackage.challengeCheckinsByDate?.[checkDate] ??
      (checkDate === todayYmd ? evalRes.todaySessionsCount : 0)

    if (dateSessionsCount >= CHALLENGE_MAX_SESSIONS_PER_DAY) {
      return {
        type: 'challenge_daily_limit',
        title: 'Đã đủ 2 buổi Challenge trong ngày',
        message: `Học viên đã tập đủ ${dateSessionsCount}/2 buổi hợp lệ trong ngày ${formatYmdToDmy(checkDate)}. Buổi thứ 3 trở đi trong cùng ngày không tính vào mục tiêu 7 buổi Challenge và sẽ được gắn thẻ Buổi dư.`,
        statusBadgeLabel: `Đủ 2/2 buổi ngày ${formatYmdToDmy(checkDate)}`,
        suggestRenewal: false,
        autoApplyChallengeDeposit: false,
        validSessions: evalRes.validSessions,
        targetSessions: evalRes.targetSessions
      }
    }

    return null
  }

  const computed = computeMemberStatus(activePackage, todayYmd)
  if (computed.isPaused) {
    return null
  }
  if (computed.isExpired) {
    const isDateInPackageWindow =
      computed.effectiveStatus === 'Hết hạn' &&
      isValidYmd(activePackage.startDate) &&
      isValidYmd(activePackage.endDate) &&
      checkDate >= activePackage.startDate &&
      checkDate <= activePackage.endDate

    if (isDateInPackageWindow) {
      return null
    }

    const reasonText =
      computed.effectiveStatus === 'Hết buổi'
        ? `Gói tập hiện tại (${activePackage.packageType}) đã hết buổi (${activePackage.sessionsUsed}/${activePackage.totalSessions ?? 0}).`
        : `Gói tập hiện tại (${activePackage.packageType}) đã hết hạn${activePackage.endDate ? ` (${formatYmdToDmy(activePackage.endDate)})` : ''}.`

    return {
      type: 'package_expired',
      title: `Gói tập hiện tại đã ${computed.effectiveStatus.toLowerCase()}`,
      message: `Gói tập hiện tại đã hết hạn hoặc hết buổi. ${reasonText}`,
      statusBadgeLabel: computed.effectiveStatus,
      suggestRenewal: true,
      autoApplyChallengeDeposit: false
    }
  }

  return null
}
