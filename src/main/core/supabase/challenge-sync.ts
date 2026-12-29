import type { SupabaseClient } from '@supabase/supabase-js'
import { getVnTodayDateString } from '@shared/checkin-constants'
import {
  buildChallengeValidDateCounts,
  CHALLENGE_DEFAULT_TARGET_SESSIONS,
  countValidChallengeSessions,
  evaluateChallengeStatus,
  normalizeChallengeResolution,
  normalizeChallengeStatus,
  resolveChallengeEndDate,
  type ChallengeCheckinLike,
  type ChallengeEvaluation
} from '@shared/challenge-helpers'
import { isChallengePackageType } from '@shared/member-helpers'
import type { RollingLogger } from '../logger'

interface ChallengePkgDbRow {
  id: string
  member_id: string
  package_type: string
  is_unlimited: boolean
  total_sessions: number | null
  sessions_used: number
  start_date: string
  end_date: string | null
  status: string
  challenge_status?: string | null
  challenge_resolution?: string | null
  challenge_completed_at?: string | null
  challenge_target_sessions?: number | null
}

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false
  const msg = (err.message ?? '').toLowerCase()
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('challenge_status') ||
    msg.includes('is_extra_session') ||
    msg.includes('column')
  )
}

export async function recalculateChallengePackageStatus(
  client: SupabaseClient,
  logger: RollingLogger,
  packageId: string,
  todayYmd: string = getVnTodayDateString()
): Promise<ChallengeEvaluation | null> {
  if (!packageId) return null

  const { data: pkgRaw, error: pkgErr } = await client
    .from('member_packages')
    .select(
      'id, member_id, package_type, is_unlimited, total_sessions, sessions_used, start_date, end_date, status, challenge_status, challenge_resolution, challenge_completed_at, challenge_target_sessions'
    )
    .eq('id', packageId)
    .maybeSingle()

  if (pkgErr) {
    if (!isMissingColumnError(pkgErr)) {
      logger.warn('ChallengeSync', `Không thể đọc gói ${packageId}: ${pkgErr.message}`)
    }
    return null
  }
  if (!pkgRaw) return null

  const pkg = pkgRaw as unknown as ChallengePkgDbRow
  if (!isChallengePackageType(pkg.package_type)) {
    return null
  }

  const effectiveEnd = resolveChallengeEndDate(pkg.start_date, pkg.end_date)
  const targetSessions = Math.max(
    1,
    Number(pkg.challenge_target_sessions ?? pkg.total_sessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS)
  )

  const { data: checkinsRaw, error: checkinsErr } = await client
    .from('member_checkins')
    .select('checkin_date, status, is_extra_session')
    .eq('package_id', packageId)

  if (checkinsErr) {
    if (!isMissingColumnError(checkinsErr)) {
      logger.warn(
        'ChallengeSync',
        `Không thể đọc lịch sử check-in gói ${packageId}: ${checkinsErr.message}`
      )
    }
    return null
  }

  const checkins: ChallengeCheckinLike[] = (checkinsRaw ?? []).map((r) => ({
    checkinDate: String((r as Record<string, unknown>).checkin_date),
    status: String((r as Record<string, unknown>).status),
    isExtraSession: Boolean((r as Record<string, unknown>).is_extra_session)
  }))

  const validSessions = countValidChallengeSessions(checkins, pkg.start_date, effectiveEnd)
  const dateCounts = buildChallengeValidDateCounts(checkins, pkg.start_date, effectiveEnd)

  const currentRes = normalizeChallengeResolution(pkg.challenge_resolution)
  const evalRes = evaluateChallengeStatus({
    isChallenge: true,
    startDate: pkg.start_date,
    endDate: effectiveEnd,
    validSessions,
    targetSessions,
    todayYmd,
    currentResolution: currentRes,
    todaySessionsCount: dateCounts[todayYmd] ?? 0
  })

  let nextStatus = pkg.status
  let nextChallengeStatus = normalizeChallengeStatus(pkg.challenge_status) ?? evalRes.status
  let nextChallengeResolution = currentRes
  let nextCompletedAt = pkg.challenge_completed_at ?? null

  if (evalRes.status === 'passed') {
    nextChallengeStatus = 'passed'
    nextCompletedAt = pkg.challenge_completed_at || new Date().toISOString()
    nextChallengeResolution = currentRes ?? 'pending'
    if (
      pkg.status === 'Đang hoạt động' ||
      pkg.status === 'Hết buổi' ||
      pkg.status === 'Hết hạn'
    ) {
      nextStatus = 'Hết buổi'
    }
  } else {
    // Undo safety: revert only when Challenge outcome is still unresolved (null or 'pending')
    if (!currentRes || currentRes === 'pending') {
      nextChallengeStatus = evalRes.status
      nextCompletedAt = null
      nextChallengeResolution = null

      if (pkg.status === 'Hết buổi') {
        nextStatus = evalRes.status === 'failed' ? 'Hết hạn' : 'Đang hoạt động'
      } else if (pkg.status === 'Đang hoạt động' && evalRes.status === 'failed') {
        nextStatus = 'Hết hạn'
      }
    }
  }

  const changed =
    Number(pkg.sessions_used) !== validSessions ||
    pkg.status !== nextStatus ||
    pkg.end_date !== effectiveEnd ||
    pkg.challenge_status !== nextChallengeStatus ||
    pkg.challenge_resolution !== nextChallengeResolution ||
    pkg.challenge_completed_at !== nextCompletedAt ||
    Number(pkg.challenge_target_sessions ?? 7) !== targetSessions

  if (changed) {
    const { error: updErr } = await client
      .from('member_packages')
      .update({
        sessions_used: validSessions,
        status: nextStatus,
        end_date: effectiveEnd,
        challenge_target_sessions: targetSessions,
        challenge_status: nextChallengeStatus,
        challenge_resolution: nextChallengeResolution,
        challenge_completed_at: nextCompletedAt
      })
      .eq('id', packageId)

    if (updErr && !isMissingColumnError(updErr)) {
      logger.warn(
        'ChallengeSync',
        `Không thể cập nhật trạng thái Challenge ${packageId}: ${updErr.message}`
      )
    }
  }

  return {
    ...evalRes,
    status: nextChallengeStatus,
    resolution: nextChallengeResolution
  }
}

export async function syncExpiredChallengePackages(
  client: SupabaseClient,
  logger: RollingLogger,
  todayYmd: string = getVnTodayDateString()
): Promise<number> {
  try {
    const { data, error } = await client
      .from('member_packages')
      .select(
        'id, package_type, start_date, end_date, status, sessions_used, challenge_status, challenge_resolution, challenge_target_sessions'
      )
      .or(
        'package_type.ilike.%challenge%,package_type.ilike.%thử thách%,package_type.ilike.%thu thach%'
      )
      .limit(300)

    if (error || !data) return 0

    let synced = 0
    for (const raw of data) {
      const row = raw as unknown as ChallengePkgDbRow
      if (!isChallengePackageType(row.package_type)) continue
      const effectiveEnd = resolveChallengeEndDate(row.start_date, row.end_date)
      const currentStatus = normalizeChallengeStatus(row.challenge_status)
      const currentResolution = normalizeChallengeResolution(row.challenge_resolution)
      const target = Math.max(
        1,
        Number(row.challenge_target_sessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS)
      )

      const isMissingInitialState = !currentStatus
      const isExpiredInProgress =
        Boolean(effectiveEnd && todayYmd > effectiveEnd) &&
        currentStatus !== 'passed' &&
        currentStatus !== 'failed' &&
        (!currentResolution || currentResolution === 'pending')
      const needsPassPromotion =
        Number(row.sessions_used || 0) >= target &&
        (currentStatus !== 'passed' || row.status === 'Hết hạn')

      if (isMissingInitialState || isExpiredInProgress || needsPassPromotion) {
        await recalculateChallengePackageStatus(client, logger, row.id, todayYmd)
        synced += 1
      }
    }

    return synced
  } catch {
    return 0
  }
}
