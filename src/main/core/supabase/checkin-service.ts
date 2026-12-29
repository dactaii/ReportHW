import {
  addDaysToYmd,
  DEFAULT_COACHES,
  filterActiveSelectableCoaches,
  getDaysInMonth,
  getMondayOfWeek,
  getVnTodayDateString,
  normalizeArrivalTime,
  resolveConvertedTrialCheckinStatus,
  type MemberCheckinStatus,
  type PackageStatus,
  type ServiceType,
  type TimeSlot,
  type TrialCheckinStatus
} from '@shared/checkin-constants'
import { inferPackageCategory } from '@shared/package-catalog-helpers'
import {
  buildChallengeValidDateCounts,
  CHALLENGE_DEFAULT_TARGET_SESSIONS,
  countValidChallengeSessions,
  evaluateChallengeStatus,
  isPendingChallengeNotification,
  normalizeChallengeResolution,
  normalizeChallengeStatus,
  resolveChallengeEndDate,
  type ChallengeCheckinLike
} from '@shared/challenge-helpers'
import {
  computeMemberStatus,
  isChallengePackageType
} from '@shared/member-helpers'
import type {
  ChallengeNotificationItem,
  CheckinHistoryFilters,
  CoachRecord,
  ConvertTrialToMemberPayload,
  ConvertTrialToMemberResult,
  CreateMemberCheckinPayload,
  CreateTrialCheckinPayload,
  MemberCheckinRecord,
  MemberPackageRecord,
  MemberSummaryItem,
  MemberWithActivePackage,
  MonthlyAttendanceMatrix,
  QuickCreateMemberPayload,
  ServiceActionResult,
  TrialCheckinRecord,
  UnifiedCheckinHistoryItem,
  UpdateMemberCheckinPayload,
  UpdateTrialCheckinPayload,
  WeeklyScheduleData,
  WeeklyScheduleFilters
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import {
  recalculateChallengePackageStatus,
  syncExpiredChallengePackages
} from './challenge-sync'
import {
  buildMonthlyAttendanceMatrix,
  buildWeeklyScheduleData,
  mergeAndSortRecentCheckins,
  selectActivePackage,
  type MonthlyMatrixMemberInput,
  type RawPackageRow
} from './checkin-helpers'
import type { SupabaseClientManager } from './client-manager'
import {
  recordLifecycleEvent,
  removeTrialLifecycleEventIfCancelled
} from './lifecycle-service'

const PKG_SELECT_WITH_CHALLENGE =
  'id, member_id, service_type, package_type, is_unlimited, total_sessions, sessions_used, start_date, end_date, pause_days, status, coach_name, notes, created_at, challenge_status, challenge_resolution, challenge_completed_at, challenge_target_sessions'

const MEMBER_CHECKIN_SELECT =
  'id, checkin_code, member_id, package_id, checkin_date, time_slot, arrival_time, service_content, coach_name, status, notes, is_extra_session, extra_session_reason, created_by, created_by_name, created_at, members(member_code, full_name, phone), member_packages(service_type, package_type)'

interface RawMemberRow {
  id: string
  member_code: string
  full_name: string
  phone: string | null
  dob: string | null
  notes: string | null
  member_packages?: RawPackageRow[]
}

export class CheckinService {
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
      options.checkOnline ?? (() => checkInternetConnectivity({ timeoutMs: 3000 }))
  }

  private async ensureOnlineAndAuthed(): Promise<
    { ok: true } | { ok: false; offline?: boolean; errorMessage: string }
  > {
    if (!this.authService.getCurrentUser()) {
      return { ok: false, errorMessage: 'Vui lòng đăng nhập trước khi thao tác dữ liệu.' }
    }
    const net = await this.checkOnline()
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage:
          net.errorMessage ?? 'Không có kết nối Internet. Vui lòng kiểm tra mạng và thử lại.'
      }
    }
    return { ok: true }
  }

  async listCoaches(): Promise<ServiceActionResult<CoachRecord[]>> {
    try {
      const client = this.clientManager.getClient()
      const { data, error } = await client
        .from('coaches')
        .select('id, name, is_active, display_order')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('name', { ascending: true })

      if (error) {
        return { success: false, errorMessage: error.message }
      }

      const mapped = filterActiveSelectableCoaches(
        (data ?? []).map((row) => ({
          id: String(row.id),
          name: String(row.name),
          isActive: row.is_active !== false,
          displayOrder: Number(row.display_order ?? 0)
        }))
      )

      if (mapped.length === 0) {
        return {
          success: true,
          data: DEFAULT_COACHES.map((name, idx) => ({
            id: `default-${idx}`,
            name,
            isActive: true,
            displayOrder: idx + 1
          }))
        }
      }

      return {
        success: true,
        data: mapped
      }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async searchMembersWithActivePackage(
    query: string
  ): Promise<ServiceActionResult<MemberWithActivePackage[]>> {
    try {
      const client = this.clientManager.getClient()
      const clean = query.trim()
      const todayYmd = getVnTodayDateString()

      await syncExpiredChallengePackages(client, this.logger, todayYmd)

      let req = client
        .from('members')
        .select(
          `id, member_code, full_name, phone, dob, notes, member_packages(${PKG_SELECT_WITH_CHALLENGE})`
        )
        .order('member_code', { ascending: true })
        .limit(40)

      if (clean) {
        const escaped = clean.replace(/[%_,]/g, '')
        if (escaped) {
          req = req.or(
            `full_name.ilike.%${escaped}%,member_code.ilike.%${escaped}%,phone.ilike.%${escaped}%`
          )
        }
      }

      const { data, error } = await req
      if (error) {
        return { success: false, errorMessage: error.message }
      }

      const rows = (data ?? []) as unknown as RawMemberRow[]
      const mapped: MemberWithActivePackage[] = rows.map((m) => ({
        id: m.id,
        memberCode: m.member_code,
        fullName: m.full_name,
        phone: m.phone,
        dob: m.dob,
        notes: m.notes,
        activePackage: selectActivePackage(m.member_packages ?? [], todayYmd)
      }))

      const challengePkgIds = mapped
        .map((m) => m.activePackage)
        .filter((pkg): pkg is NonNullable<typeof pkg> =>
          Boolean(pkg && isChallengePackageType(pkg.packageType))
        )
        .map((pkg) => pkg.id)

      if (challengePkgIds.length > 0) {
        const { data: checkinsData } = await client
          .from('member_checkins')
          .select('package_id, checkin_date, status, is_extra_session')
          .in('package_id', challengePkgIds)

        if (checkinsData) {
          const checkinsByPkg = new Map<string, ChallengeCheckinLike[]>()
          for (const raw of checkinsData) {
            const r = raw as Record<string, unknown>
            const pkgId = String(r.package_id ?? '')
            if (!pkgId) continue
            const list = checkinsByPkg.get(pkgId) ?? []
            list.push({
              checkinDate: String(r.checkin_date ?? ''),
              status: String(r.status ?? ''),
              isExtraSession: Boolean(r.is_extra_session)
            })
            checkinsByPkg.set(pkgId, list)
          }

          for (const m of mapped) {
            const pkg = m.activePackage
            if (!pkg || !isChallengePackageType(pkg.packageType)) continue
            const pkgCheckins = checkinsByPkg.get(pkg.id) ?? []
            const effectiveEnd = resolveChallengeEndDate(pkg.startDate, pkg.endDate)
            const dateCounts = buildChallengeValidDateCounts(pkgCheckins, pkg.startDate, effectiveEnd)
            const validSessions = countValidChallengeSessions(
              pkgCheckins,
              pkg.startDate,
              effectiveEnd
            )
            const evalRes = evaluateChallengeStatus({
              isChallenge: true,
              startDate: pkg.startDate,
              endDate: effectiveEnd,
              validSessions,
              targetSessions: pkg.challengeTargetSessions ?? pkg.totalSessions ?? 7,
              todayYmd,
              currentResolution: pkg.challengeResolution,
              todaySessionsCount: dateCounts[todayYmd] ?? 0
            })
            pkg.sessionsUsed = validSessions
            pkg.remainingSessions =
              pkg.totalSessions != null ? Math.max(0, pkg.totalSessions - validSessions) : null
            pkg.challengeCheckinsByDate = dateCounts
            if (
              pkg.challengeResolution === 'pending_refund' ||
              pkg.challengeResolution === 'pending_renewal' ||
              pkg.challengeResolution === 'renewed' ||
              pkg.challengeResolution === 'refunded'
            ) {
              pkg.challengeStatus = 'passed'
            } else {
              pkg.challengeStatus = evalRes.status
            }
          }
        }
      }

      return { success: true, data: mapped }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async quickCreateMember(
    payload: QuickCreateMemberPayload
  ): Promise<ServiceActionResult<MemberWithActivePackage>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const fullName = payload.fullName.trim()
    if (!fullName) {
      return { success: false, errorMessage: 'Vui lòng nhập họ và tên hội viên.' }
    }

    try {
      const client = this.clientManager.getClient()
      const memberCode = await this.generateNextCode('next_member_code', 'KH', 4)

      const { data: memberRow, error: memberErr } = await client
        .from('members')
        .insert({
          member_code: memberCode,
          full_name: fullName,
          phone: payload.phone?.trim() || null,
          dob: payload.dob?.trim() || null,
          notes: payload.notes?.trim() || null
        })
        .select('id, member_code, full_name, phone, dob, notes')
        .single()

      if (memberErr || !memberRow) {
        return {
          success: false,
          errorMessage: memberErr?.message ?? 'Không thể tạo hội viên mới.'
        }
      }

      const packageType = payload.packageType.trim() || '1 tháng'
      const startDate = payload.startDate || getVnTodayDateString()
      const isChallenge =
        payload.packageCategory === 'challenge' || isChallengePackageType(packageType)
      const resolvedEndDate = isChallenge
        ? resolveChallengeEndDate(startDate, payload.endDate)
        : payload.endDate?.trim() || null
      const resolvedTotalSessions = payload.isUnlimited
        ? null
        : payload.totalSessions ?? (isChallenge ? CHALLENGE_DEFAULT_TARGET_SESSIONS : 12)

      const { data: pkgRow, error: pkgErr } = await client
        .from('member_packages')
        .insert({
          member_id: memberRow.id,
          service_type: payload.serviceType,
          package_type: packageType,
          is_unlimited: payload.isUnlimited,
          total_sessions: resolvedTotalSessions,
          sessions_used: 0,
          start_date: startDate,
          end_date: resolvedEndDate,
          pause_days: 0,
          status: 'Đang hoạt động',
          coach_name: payload.coachName?.trim() || null,
          notes: payload.packageNotes?.trim() || null,
          challenge_status: isChallenge ? 'in_progress' : null,
          challenge_target_sessions: isChallenge
            ? (resolvedTotalSessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS)
            : CHALLENGE_DEFAULT_TARGET_SESSIONS
        })
        .select(PKG_SELECT_WITH_CHALLENGE)
        .single()

      if (pkgErr) {
        this.logger.warn('Checkin', `Đã tạo hội viên ${memberCode} nhưng lỗi tạo gói: ${pkgErr.message}`)
      }

      this.logger.info('Checkin', `Đã thêm nhanh hội viên ${memberCode} — ${fullName}.`)

      await recordLifecycleEvent(client, this.logger, {
        memberId: memberRow.id,
        memberName: memberRow.full_name,
        memberPhone: memberRow.phone,
        packageName: payload.packageType.trim() || '1 tháng',
        packageCategory: payload.packageCategory,
        isFreeTrial: payload.isFreeTrial,
        sourceAction: 'quick_add',
        eventDate: payload.startDate || getVnTodayDateString(),
        excludePackageId: pkgRow ? String(pkgRow.id) : null
      })

      return {
        success: true,
        data: {
          id: memberRow.id,
          memberCode: memberRow.member_code,
          fullName: memberRow.full_name,
          phone: memberRow.phone,
          dob: memberRow.dob,
          notes: memberRow.notes,
          activePackage: pkgRow ? selectActivePackage([pkgRow as unknown as RawPackageRow]) : null
        }
      }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async createMemberCheckin(
    payload: CreateMemberCheckinPayload
  ): Promise<ServiceActionResult<MemberCheckinRecord>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const user = this.authService.getCurrentUser()!
    try {
      const client = this.clientManager.getClient()
      const checkinCode = await this.generateNextCode('next_checkin_code', 'CI', 3)
      const arrival = normalizeArrivalTime(payload.arrivalTime)

      const isExtra = Boolean(payload.isExtraSession)
      const extraReason = isExtra ? payload.extraSessionReason?.trim() || null : null

      const { data, error } = await client
        .from('member_checkins')
        .insert({
          checkin_code: checkinCode,
          member_id: payload.memberId,
          package_id: payload.packageId || null,
          checkin_date: payload.checkinDate,
          time_slot: payload.timeSlot,
          arrival_time: arrival,
          service_content: payload.serviceContent?.trim() || 'Tập luyện hội viên',
          coach_name: payload.coachName,
          status: payload.status,
          notes: payload.notes?.trim() || null,
          is_extra_session: isExtra,
          extra_session_reason: extraReason,
          created_by: user.id,
          created_by_name: user.fullName
        })
        .select(MEMBER_CHECKIN_SELECT)
        .single()

      if (error || !data) {
        return { success: false, errorMessage: error?.message ?? 'Không thể lưu check-in hội viên.' }
      }

      const mapped = this.mapMemberCheckinRow(data as unknown as Record<string, unknown>)
      if (mapped.packageId) {
        await recalculateChallengePackageStatus(client, this.logger, mapped.packageId)
      }
      this.logger.info(
        'Checkin',
        `Check-in hội viên ${mapped.checkinCode} (${mapped.memberName} — ${mapped.timeSlot} — ${mapped.status}${mapped.isExtraSession ? ' · Buổi dư' : ''}).`
      )
      return { success: true, data: mapped }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async updateMemberCheckin(
    id: string,
    patch: UpdateMemberCheckinPayload
  ): Promise<ServiceActionResult<MemberCheckinRecord>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    try {
      const client = this.clientManager.getClient()
      const updateObj: Record<string, unknown> = {}
      if (patch.checkinDate !== undefined) updateObj.checkin_date = patch.checkinDate
      if (patch.timeSlot !== undefined) updateObj.time_slot = patch.timeSlot
      if (patch.arrivalTime !== undefined) {
        updateObj.arrival_time = normalizeArrivalTime(patch.arrivalTime)
      }
      if (patch.serviceContent !== undefined) updateObj.service_content = patch.serviceContent
      if (patch.coachName !== undefined) updateObj.coach_name = patch.coachName
      if (patch.status !== undefined) updateObj.status = patch.status
      if (patch.notes !== undefined) updateObj.notes = patch.notes?.trim() || null
      if (patch.isExtraSession !== undefined) {
        updateObj.is_extra_session = Boolean(patch.isExtraSession)
      }
      if (patch.extraSessionReason !== undefined) {
        updateObj.extra_session_reason = patch.extraSessionReason?.trim() || null
      }

      const { data, error } = await client
        .from('member_checkins')
        .update(updateObj)
        .eq('id', id)
        .select(MEMBER_CHECKIN_SELECT)
        .single()

      if (error || !data) {
        return { success: false, errorMessage: error?.message ?? 'Không thể cập nhật check-in.' }
      }

      const mapped = this.mapMemberCheckinRow(data as unknown as Record<string, unknown>)
      if (mapped.packageId) {
        await recalculateChallengePackageStatus(client, this.logger, mapped.packageId)
      }
      return { success: true, data: mapped }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async deleteMemberCheckin(id: string): Promise<ServiceActionResult> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    try {
      const client = this.clientManager.getClient()
      const { data: existing } = await client
        .from('member_checkins')
        .select('package_id')
        .eq('id', id)
        .maybeSingle()

      const { error } = await client.from('member_checkins').delete().eq('id', id)
      if (error) {
        return { success: false, errorMessage: error.message }
      }

      if (existing?.package_id) {
        await recalculateChallengePackageStatus(client, this.logger, String(existing.package_id))
      }
      return { success: true }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async createTrialCheckin(
    payload: CreateTrialCheckinPayload
  ): Promise<ServiceActionResult<TrialCheckinRecord>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const customerName = payload.customerName.trim()
    if (!customerName) {
      return { success: false, errorMessage: 'Vui lòng nhập tên khách tập thử.' }
    }

    const user = this.authService.getCurrentUser()!
    try {
      const client = this.clientManager.getClient()
      const trialCode = await this.generateNextCode('next_trial_code', 'TR-CI', 3)
      const arrival = normalizeArrivalTime(payload.arrivalTime)

      const { data, error } = await client
        .from('trial_checkins')
        .insert({
          trial_code: trialCode,
          booking_code: payload.bookingCode?.trim() || 'Vãng lai',
          customer_name: customerName,
          phone: payload.phone?.trim() || null,
          checkin_date: payload.checkinDate,
          time_slot: payload.timeSlot,
          arrival_time: arrival,
          coach_name: payload.coachName,
          status: payload.status,
          evaluation_note: payload.evaluationNote?.trim() || null,
          created_by: user.id,
          created_by_name: user.fullName
        })
        .select('*')
        .single()

      if (error || !data) {
        return { success: false, errorMessage: error?.message ?? 'Không thể lưu lịch khách tập thử.' }
      }

      const mapped = this.mapTrialCheckinRow(data as unknown as Record<string, unknown>)
      if (mapped.status !== 'Không tới') {
        await recordLifecycleEvent(client, this.logger, {
          memberName: mapped.customerName,
          memberPhone: mapped.phone,
          packageName: 'Trial',
          packageCategory: 'trial',
          sourceAction: 'checkin',
          eventDate: mapped.checkinDate
        })
      }
      this.logger.info(
        'Checkin',
        `Lưu lịch Trial ${mapped.trialCode} (${mapped.customerName} — ${mapped.timeSlot} — ${mapped.status}).`
      )
      return { success: true, data: mapped }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async updateTrialCheckin(
    id: string,
    patch: UpdateTrialCheckinPayload
  ): Promise<ServiceActionResult<TrialCheckinRecord>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    try {
      const client = this.clientManager.getClient()
      const updateObj: Record<string, unknown> = {}
      if (patch.customerName !== undefined) updateObj.customer_name = patch.customerName.trim()
      if (patch.phone !== undefined) updateObj.phone = patch.phone?.trim() || null
      if (patch.checkinDate !== undefined) updateObj.checkin_date = patch.checkinDate
      if (patch.timeSlot !== undefined) updateObj.time_slot = patch.timeSlot
      if (patch.arrivalTime !== undefined) {
        updateObj.arrival_time = normalizeArrivalTime(patch.arrivalTime)
      }
      if (patch.coachName !== undefined) updateObj.coach_name = patch.coachName
      if (patch.status !== undefined) updateObj.status = patch.status
      if (patch.evaluationNote !== undefined) {
        updateObj.evaluation_note = patch.evaluationNote?.trim() || null
      }

      const { data, error } = await client
        .from('trial_checkins')
        .update(updateObj)
        .eq('id', id)
        .select('*')
        .single()

      if (error || !data) {
        return { success: false, errorMessage: error?.message ?? 'Không thể cập nhật lịch Trial.' }
      }

      const mapped = this.mapTrialCheckinRow(data as unknown as Record<string, unknown>)
      if (mapped.status !== 'Không tới') {
        await recordLifecycleEvent(client, this.logger, {
          memberName: mapped.customerName,
          memberPhone: mapped.phone,
          packageName: 'Trial',
          packageCategory: 'trial',
          sourceAction: 'checkin',
          eventDate: mapped.checkinDate
        })
      } else {
        await removeTrialLifecycleEventIfCancelled(client, this.logger, {
          customerName: mapped.customerName,
          phone: mapped.phone,
          eventDate: mapped.checkinDate
        })
      }
      return { success: true, data: mapped }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async deleteTrialCheckin(id: string): Promise<ServiceActionResult> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    try {
      const client = this.clientManager.getClient()
      const { error } = await client.from('trial_checkins').delete().eq('id', id)
      if (error) {
        return { success: false, errorMessage: error.message }
      }
      return { success: true }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async convertTrialCheckinToMember(
    payload: ConvertTrialToMemberPayload
  ): Promise<ServiceActionResult<ConvertTrialToMemberResult>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const trialId = payload.trialCheckinId?.trim()
    if (!trialId) {
      return { success: false, errorMessage: 'Thiếu mã lịch Trial cần chuyển đổi.' }
    }

    const user = this.authService.getCurrentUser()!
    try {
      const client = this.clientManager.getClient()

      // 1. Fetch existing trial_checkins row
      const { data: trialData, error: trialErr } = await client
        .from('trial_checkins')
        .select('*')
        .eq('id', trialId)
        .maybeSingle()

      if (trialErr) {
        return { success: false, errorMessage: trialErr.message }
      }
      if (!trialData) {
        return {
          success: false,
          errorMessage: 'Không tìm thấy lịch Trial này (có thể đã được chuyển đổi hoặc xóa trước đó).'
        }
      }

      const trialRow = trialData as unknown as Record<string, unknown>
      const trialCheckinDate = String(trialRow.checkin_date ?? getVnTodayDateString())
      const trialTimeSlot = trialRow.time_slot as TimeSlot
      const trialArrivalTime =
        typeof trialRow.arrival_time === 'string'
          ? normalizeArrivalTime(trialRow.arrival_time)
          : null
      const trialCustomerName = String(trialRow.customer_name ?? '').trim()
      const trialPhone = typeof trialRow.phone === 'string' ? trialRow.phone.trim() || null : null
      const trialCoachName = String(trialRow.coach_name ?? '').trim()
      const trialStatus = String(trialRow.status ?? 'Chưa tới')
      const trialNote =
        typeof trialRow.evaluation_note === 'string'
          ? trialRow.evaluation_note.trim() || null
          : null

      let targetMember: MemberWithActivePackage
      let targetPackageId: string | null = null

      if (payload.mode === 'new_member') {
        const fullName = (payload.fullName ?? trialCustomerName).trim()
        if (!fullName) {
          return { success: false, errorMessage: 'Vui lòng nhập họ và tên hội viên.' }
        }

        const packageType = (payload.packageType ?? '').trim()
        if (!packageType) {
          return { success: false, errorMessage: 'Vui lòng chọn gói tập cần chuyển đổi.' }
        }

        const resolvedCategory = payload.packageCategory ?? inferPackageCategory(packageType)
        if (resolvedCategory === 'trial') {
          return {
            success: false,
            errorMessage: 'Vui lòng chọn gói Challenge hoặc gói tập chính thức (không chọn gói Trial).'
          }
        }

        const memberCode = await this.generateNextCode('next_member_code', 'KH', 4)
        const resolvedPhone =
          payload.phone !== undefined ? payload.phone.trim() || null : trialPhone

        const { data: memberRow, error: memberErr } = await client
          .from('members')
          .insert({
            member_code: memberCode,
            full_name: fullName,
            phone: resolvedPhone,
            dob: payload.dob?.trim() || null,
            notes: payload.notes?.trim() || null
          })
          .select('id, member_code, full_name, phone, dob, notes')
          .single()

        if (memberErr || !memberRow) {
          return {
            success: false,
            errorMessage: memberErr?.message ?? 'Không thể tạo hồ sơ hội viên mới.'
          }
        }

        const startDate = payload.startDate?.trim() || trialCheckinDate
        const isChallenge =
          resolvedCategory === 'challenge' || isChallengePackageType(packageType)
        const resolvedEndDate = isChallenge
          ? resolveChallengeEndDate(startDate, payload.endDate)
          : payload.endDate?.trim() || null
        const isUnlimited = Boolean(payload.isUnlimited)
        const resolvedTotalSessions = isUnlimited
          ? null
          : payload.totalSessions ?? (isChallenge ? CHALLENGE_DEFAULT_TARGET_SESSIONS : 12)
        const pkgCoachName =
          payload.coachName?.trim() || payload.checkinCoachName?.trim() || trialCoachName || null

        const { data: pkgRow, error: pkgErr } = await client
          .from('member_packages')
          .insert({
            member_id: memberRow.id,
            service_type: 'MEMBER',
            package_type: packageType,
            is_unlimited: isUnlimited,
            total_sessions: resolvedTotalSessions,
            sessions_used: 0,
            start_date: startDate,
            end_date: resolvedEndDate,
            pause_days: 0,
            status: 'Đang hoạt động',
            coach_name: pkgCoachName,
            notes: payload.packageNotes?.trim() || null,
            challenge_status: isChallenge ? 'in_progress' : null,
            challenge_target_sessions: isChallenge
              ? (resolvedTotalSessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS)
              : CHALLENGE_DEFAULT_TARGET_SESSIONS
          })
          .select(PKG_SELECT_WITH_CHALLENGE)
          .single()

        if (pkgErr || !pkgRow) {
          this.logger.warn(
            'Checkin',
            `Chuyển đổi Trial ${trialId}: đã tạo HV ${memberCode} nhưng lỗi tạo gói: ${pkgErr?.message ?? 'unknown'}`
          )
        } else {
          targetPackageId = String(pkgRow.id)
        }

        // Ensure funnel denominator captures this guest if original trial status was 'Không tới'
        if (trialStatus === 'Không tới') {
          await recordLifecycleEvent(client, this.logger, {
            memberName: trialCustomerName || fullName,
            memberPhone: trialPhone ?? resolvedPhone,
            packageName: 'Trial',
            packageCategory: 'trial',
            sourceAction: 'checkin',
            eventDate: trialCheckinDate
          })
        }

        await recordLifecycleEvent(client, this.logger, {
          memberId: memberRow.id,
          memberName: memberRow.full_name,
          memberPhone: memberRow.phone,
          packageName: packageType,
          packageCategory: resolvedCategory,
          sourceAction: 'register',
          eventDate: startDate,
          excludePackageId: targetPackageId,
          forcedFromStage: 'trial'
        })

        targetMember = {
          id: memberRow.id,
          memberCode: memberRow.member_code,
          fullName: memberRow.full_name,
          phone: memberRow.phone,
          dob: memberRow.dob,
          notes: memberRow.notes,
          activePackage: pkgRow ? selectActivePackage([pkgRow as unknown as RawPackageRow]) : null
        }
      } else {
        const existingMemberId = payload.existingMemberId?.trim()
        if (!existingMemberId) {
          return { success: false, errorMessage: 'Vui lòng chọn hội viên cần gán lịch.' }
        }

        const { data: existingData, error: existingErr } = await client
          .from('members')
          .select(
            `id, member_code, full_name, phone, dob, notes, member_packages(${PKG_SELECT_WITH_CHALLENGE})`
          )
          .eq('id', existingMemberId)
          .maybeSingle()

        if (existingErr) {
          return { success: false, errorMessage: existingErr.message }
        }
        if (!existingData) {
          return { success: false, errorMessage: 'Không tìm thấy hội viên đã chọn.' }
        }

        const m = existingData as unknown as RawMemberRow
        const allPkgs = m.member_packages ?? []
        const preferredPkg = payload.existingPackageId
          ? allPkgs.find((p) => String(p.id) === payload.existingPackageId)
          : undefined
        const resolvedActivePkg = preferredPkg
          ? selectActivePackage([preferredPkg])
          : selectActivePackage(allPkgs)

        targetPackageId = resolvedActivePkg?.id ?? null
        targetMember = {
          id: m.id,
          memberCode: m.member_code,
          fullName: m.full_name,
          phone: m.phone,
          dob: m.dob,
          notes: m.notes,
          activePackage: resolvedActivePkg
        }
      }

      // 2. Create replacement member_checkins row on the exact same date & slot
      const checkinCode = await this.generateNextCode('next_checkin_code', 'CI', 3)
      const finalCoach =
        payload.checkinCoachName?.trim() || payload.coachName?.trim() || trialCoachName
      const finalStatus =
        payload.checkinStatus ?? resolveConvertedTrialCheckinStatus(trialStatus)
      const finalCheckinNotes =
        payload.checkinNotes !== undefined ? payload.checkinNotes.trim() || null : trialNote

      const { data: ciData, error: ciErr } = await client
        .from('member_checkins')
        .insert({
          checkin_code: checkinCode,
          member_id: targetMember.id,
          package_id: targetPackageId,
          checkin_date: trialCheckinDate,
          time_slot: trialTimeSlot,
          arrival_time: trialArrivalTime,
          service_content: 'Tập luyện hội viên',
          coach_name: finalCoach,
          status: finalStatus,
          notes: finalCheckinNotes,
          is_extra_session: false,
          extra_session_reason: null,
          created_by: user.id,
          created_by_name: user.fullName
        })
        .select(MEMBER_CHECKIN_SELECT)
        .single()

      if (ciErr || !ciData) {
        return {
          success: false,
          errorMessage:
            ciErr?.message ?? 'Không thể tạo lượt check-in hội viên thay thế cho lịch Trial.'
        }
      }

      const mappedCheckin = this.mapMemberCheckinRow(ciData as unknown as Record<string, unknown>)
      if (mappedCheckin.packageId) {
        await recalculateChallengePackageStatus(client, this.logger, mappedCheckin.packageId)
        const { data: refreshedPkg } = await client
          .from('member_packages')
          .select(PKG_SELECT_WITH_CHALLENGE)
          .eq('id', mappedCheckin.packageId)
          .maybeSingle()
        if (refreshedPkg) {
          targetMember = {
            ...targetMember,
            activePackage: selectActivePackage([refreshedPkg as unknown as RawPackageRow])
          }
        }
      }

      // 3. Delete original trial_checkins row so schedule transforms cleanly in place
      let warningMessage: string | undefined
      const { error: deleteErr } = await client.from('trial_checkins').delete().eq('id', trialId)
      if (deleteErr) {
        warningMessage = `Đã tạo check-in hội viên ${mappedCheckin.checkinCode} nhưng chưa xóa được lịch Trial cũ: ${deleteErr.message}. Vui lòng xóa thủ công lịch Trial cũ.`
        this.logger.warn('Checkin', warningMessage)
      }

      this.logger.info(
        'Checkin',
        `Đã chuyển Trial ${String(trialRow.trial_code ?? trialId)} (${trialCustomerName}) → ${targetMember.memberCode} — ${targetMember.fullName} (${mappedCheckin.checkinCode} · ${trialCheckinDate} · ${trialTimeSlot}).`
      )

      return {
        success: true,
        data: {
          member: targetMember,
          memberCheckin: mappedCheckin,
          deletedTrialId: trialId,
          warningMessage
        }
      }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async getWeeklySchedule(
    weekStartDate: string,
    filters: WeeklyScheduleFilters = {}
  ): Promise<ServiceActionResult<WeeklyScheduleData>> {
    try {
      const client = this.clientManager.getClient()
      const monday = getMondayOfWeek(weekStartDate)
      const sunday = addDaysToYmd(monday, 6)

      const [memberRes, trialRes] = await Promise.all([
        client
          .from('member_checkins')
          .select(MEMBER_CHECKIN_SELECT)
          .gte('checkin_date', monday)
          .lte('checkin_date', sunday)
          .order('checkin_date', { ascending: true }),
        client
          .from('trial_checkins')
          .select('*')
          .gte('checkin_date', monday)
          .lte('checkin_date', sunday)
          .order('checkin_date', { ascending: true })
      ])

      if (memberRes.error) {
        return { success: false, errorMessage: memberRes.error.message }
      }
      if (trialRes.error) {
        return { success: false, errorMessage: trialRes.error.message }
      }

      const memberCheckins = (memberRes.data ?? []).map((r) =>
        this.mapMemberCheckinRow(r as unknown as Record<string, unknown>)
      )
      const trialCheckins = (trialRes.data ?? []).map((r) =>
        this.mapTrialCheckinRow(r as unknown as Record<string, unknown>)
      )

      const schedule = buildWeeklyScheduleData(monday, memberCheckins, trialCheckins, filters)
      return { success: true, data: schedule }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async getMonthlyAttendanceMatrix(
    year: number,
    month: number
  ): Promise<ServiceActionResult<MonthlyAttendanceMatrix>> {
    try {
      const client = this.clientManager.getClient()
      const daysInMonth = getDaysInMonth(year, month)
      const startDate = `${year}-${String(month).padStart(2, '0')}-01`
      const endDate = `${year}-${String(month).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`

      const [membersRes, checkinsRes] = await Promise.all([
        client
          .from('members')
          .select(
            'id, member_code, full_name, phone, member_packages(id, member_id, service_type, package_type, is_unlimited, total_sessions, sessions_used, start_date, end_date, pause_days, status, coach_name, notes)'
          )
          .order('member_code', { ascending: true }),
        client
          .from('member_checkins')
          .select('id, member_id, checkin_date, arrival_time, time_slot, coach_name, status')
          .gte('checkin_date', startDate)
          .lte('checkin_date', endDate)
      ])

      if (membersRes.error) {
        return { success: false, errorMessage: membersRes.error.message }
      }
      if (checkinsRes.error) {
        return { success: false, errorMessage: checkinsRes.error.message }
      }

      const checkedInMemberIds = new Set(
        (checkinsRes.data ?? []).map((c) => String(c.member_id))
      )

      const memberInputs: MonthlyMatrixMemberInput[] = []
      for (const m of (membersRes.data ?? []) as unknown as RawMemberRow[]) {
        const activePkg = selectActivePackage(m.member_packages ?? [])
        const isActive = activePkg?.status === 'Đang hoạt động'
        if (!isActive && !checkedInMemberIds.has(m.id)) {
          continue
        }
        memberInputs.push({
          id: m.id,
          memberCode: m.member_code,
          fullName: m.full_name,
          phone: m.phone,
          serviceSummary: activePkg
            ? `${activePkg.serviceType} · ${activePkg.packageType}`
            : 'Chưa có gói'
        })
      }

      const checkins = (checkinsRes.data ?? []).map((c) => ({
        id: String(c.id),
        memberId: String(c.member_id),
        checkinDate: String(c.checkin_date),
        arrivalTime: typeof c.arrival_time === 'string' ? c.arrival_time.slice(0, 5) : null,
        timeSlot: c.time_slot as TimeSlot,
        coachName: String(c.coach_name),
        status: c.status as MemberCheckinStatus
      }))

      const matrix = buildMonthlyAttendanceMatrix(year, month, memberInputs, checkins)
      return { success: true, data: matrix }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async listCheckinHistory(
    filters: CheckinHistoryFilters = {}
  ): Promise<ServiceActionResult<UnifiedCheckinHistoryItem[]>> {
    try {
      const client = this.clientManager.getClient()
      const typeFilter = filters.type ?? 'all'
      const results: UnifiedCheckinHistoryItem[] = []

      if (typeFilter === 'all' || typeFilter === 'member') {
        let q = client
          .from('member_checkins')
          .select(MEMBER_CHECKIN_SELECT)
          .order('checkin_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300)

        if (filters.startDate) q = q.gte('checkin_date', filters.startDate)
        if (filters.endDate) q = q.lte('checkin_date', filters.endDate)
        if (filters.coachName) q = q.eq('coach_name', filters.coachName)
        if (filters.status) q = q.eq('status', filters.status)

        const { data, error } = await q
        if (error) return { success: false, errorMessage: error.message }

        for (const raw of data ?? []) {
          const item = this.mapMemberCheckinRow(raw as unknown as Record<string, unknown>)
          results.push({
            kind: 'member',
            id: item.id,
            code: item.checkinCode,
            customerName: item.memberName,
            memberCode: item.memberCode,
            phone: item.memberPhone,
            packageLabel:
              item.serviceType && item.packageType
                ? `${item.serviceType} · ${item.packageType}`
                : item.serviceContent,
            checkinDate: item.checkinDate,
            timeSlot: item.timeSlot,
            arrivalTime: item.arrivalTime,
            coachName: item.coachName,
            status: item.status,
            notes: item.notes,
            isExtraSession: item.isExtraSession,
            extraSessionReason: item.extraSessionReason,
            createdByName: item.createdByName,
            createdAt: item.createdAt
          })
        }
      }

      if (typeFilter === 'all' || typeFilter === 'trial') {
        let q = client
          .from('trial_checkins')
          .select('*')
          .order('checkin_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300)

        if (filters.startDate) q = q.gte('checkin_date', filters.startDate)
        if (filters.endDate) q = q.lte('checkin_date', filters.endDate)
        if (filters.coachName) q = q.eq('coach_name', filters.coachName)
        if (filters.status) q = q.eq('status', filters.status)

        const { data, error } = await q
        if (error) return { success: false, errorMessage: error.message }

        for (const raw of data ?? []) {
          const item = this.mapTrialCheckinRow(raw as unknown as Record<string, unknown>)
          results.push({
            kind: 'trial',
            id: item.id,
            code: item.trialCode,
            customerName: item.customerName,
            phone: item.phone,
            packageLabel: `Trial (${item.bookingCode})`,
            checkinDate: item.checkinDate,
            timeSlot: item.timeSlot,
            arrivalTime: item.arrivalTime,
            coachName: item.coachName,
            status: item.status,
            notes: item.evaluationNote,
            createdByName: item.createdByName,
            createdAt: item.createdAt
          })
        }
      }

      const queryText = filters.query?.trim().toLowerCase()
      const filtered = queryText
        ? results.filter(
            (r) =>
              r.customerName.toLowerCase().includes(queryText) ||
              r.code.toLowerCase().includes(queryText) ||
              (r.memberCode && r.memberCode.toLowerCase().includes(queryText)) ||
              (r.phone && r.phone.toLowerCase().includes(queryText)) ||
              r.coachName.toLowerCase().includes(queryText)
          )
        : results

      filtered.sort((a, b) => {
        const d = b.checkinDate.localeCompare(a.checkinDate)
        if (d !== 0) return d
        return b.createdAt.localeCompare(a.createdAt)
      })

      return { success: true, data: filtered }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async listRecentCheckins(
    limit = 30
  ): Promise<ServiceActionResult<UnifiedCheckinHistoryItem[]>> {
    try {
      const client = this.clientManager.getClient()
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)))

      const [memberRes, trialRes] = await Promise.all([
        client
          .from('member_checkins')
          .select(MEMBER_CHECKIN_SELECT)
          .order('created_at', { ascending: false })
          .limit(safeLimit),
        client
          .from('trial_checkins')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(safeLimit)
      ])

      if (memberRes.error) {
        return { success: false, errorMessage: memberRes.error.message }
      }
      if (trialRes.error) {
        return { success: false, errorMessage: trialRes.error.message }
      }

      const combined: UnifiedCheckinHistoryItem[] = []

      for (const raw of memberRes.data ?? []) {
        const item = this.mapMemberCheckinRow(raw as unknown as Record<string, unknown>)
        combined.push({
          kind: 'member',
          id: item.id,
          code: item.checkinCode,
          customerName: item.memberName,
          memberCode: item.memberCode,
          phone: item.memberPhone,
          packageLabel:
            item.serviceType && item.packageType
              ? `${item.serviceType} · ${item.packageType}`
              : item.serviceContent,
          checkinDate: item.checkinDate,
          timeSlot: item.timeSlot,
          arrivalTime: item.arrivalTime,
          coachName: item.coachName,
          status: item.status,
          notes: item.notes,
          isExtraSession: item.isExtraSession,
          extraSessionReason: item.extraSessionReason,
          createdByName: item.createdByName,
          createdAt: item.createdAt
        })
      }

      for (const raw of trialRes.data ?? []) {
        const item = this.mapTrialCheckinRow(raw as unknown as Record<string, unknown>)
        combined.push({
          kind: 'trial',
          id: item.id,
          code: item.trialCode,
          customerName: item.customerName,
          phone: item.phone,
          packageLabel: `Trial (${item.bookingCode})`,
          checkinDate: item.checkinDate,
          timeSlot: item.timeSlot,
          arrivalTime: item.arrivalTime,
          coachName: item.coachName,
          status: item.status,
          notes: item.evaluationNote,
          createdByName: item.createdByName,
          createdAt: item.createdAt
        })
      }

      return {
        success: true,
        data: mergeAndSortRecentCheckins(combined, safeLimit)
      }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async listChallengeNotifications(): Promise<ServiceActionResult<ChallengeNotificationItem[]>> {
    try {
      const client = this.clientManager.getClient()
      const todayYmd = getVnTodayDateString()

      await syncExpiredChallengePackages(client, this.logger, todayYmd)

      const { data: pkgRows, error } = await client
        .from('member_packages')
        .select(
          `${PKG_SELECT_WITH_CHALLENGE}, members(id, member_code, full_name, phone, dob, notes, created_at, updated_at)`
        )
        .or(
          'package_type.ilike.%challenge%,package_type.ilike.%thử thách%,package_type.ilike.%thu thach%'
        )
        .order('challenge_completed_at', { ascending: false, nullsFirst: false })
        .order('start_date', { ascending: false })
        .limit(300)

      if (error) {
        return { success: false, errorMessage: error.message }
      }

      const rows = (pkgRows ?? []) as unknown as Array<
        RawPackageRow & {
          members?:
            | {
                id: string
                member_code: string
                full_name: string
                phone: string | null
                dob: string | null
                notes: string | null
                created_at?: string
                updated_at?: string
              }
            | Array<{
                id: string
                member_code: string
                full_name: string
                phone: string | null
                dob: string | null
                notes: string | null
                created_at?: string
                updated_at?: string
              }>
            | null
        }
      >

      const challengeRows = rows.filter((r) => isChallengePackageType(r.package_type))
      const pkgIds = challengeRows.map((r) => r.id)

      const checkinsByPkg = new Map<string, ChallengeCheckinLike[]>()
      const pendingConfirmByPkg = new Map<string, 'pending_refund' | 'pending_renewal'>()

      if (pkgIds.length > 0) {
        const [checkinsRes, pendingPayRes] = await Promise.all([
          client
            .from('member_checkins')
            .select('package_id, checkin_date, status, is_extra_session')
            .in('package_id', pkgIds),
          client
            .from('payment_confirmations')
            .select('member_package_id, package_id, direction, source_action, status')
            .eq('status', 'pending')
        ])

        for (const raw of checkinsRes.data ?? []) {
          const r = raw as Record<string, unknown>
          const pkgId = String(r.package_id ?? '')
          if (!pkgId) continue
          const list = checkinsByPkg.get(pkgId) ?? []
          list.push({
            checkinDate: String(r.checkin_date ?? ''),
            status: String(r.status ?? ''),
            isExtraSession: Boolean(r.is_extra_session)
          })
          checkinsByPkg.set(pkgId, list)
        }

        for (const raw of pendingPayRes.data ?? []) {
          const r = raw as Record<string, unknown>
          const targetPkgId = String(r.member_package_id ?? r.package_id ?? '')
          if (!targetPkgId) continue
          const isExpense =
            r.direction === 'expense' || r.source_action === 'challenge_refund'
          pendingConfirmByPkg.set(
            targetPkgId,
            isExpense ? 'pending_refund' : 'pending_renewal'
          )
        }
      }

      const items: ChallengeNotificationItem[] = []
      for (const row of challengeRows) {
        const memberObj = Array.isArray(row.members) ? row.members[0] : row.members
        if (!memberObj) continue

        const effectiveEnd = resolveChallengeEndDate(row.start_date, row.end_date)
        const targetSessions = Math.max(
          1,
          Number(row.challenge_target_sessions ?? row.total_sessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS)
        )
        const pkgCheckins = checkinsByPkg.get(row.id)
        const validSessions = pkgCheckins
          ? countValidChallengeSessions(pkgCheckins, row.start_date, effectiveEnd)
          : Math.max(0, Number(row.sessions_used) || 0)

        let resolution = normalizeChallengeResolution(row.challenge_resolution)
        const pendingOverlay = pendingConfirmByPkg.get(row.id)
        if (pendingOverlay && (!resolution || resolution === 'pending')) {
          resolution = pendingOverlay
        }

        const evalRes = evaluateChallengeStatus({
          isChallenge: true,
          startDate: row.start_date,
          endDate: effectiveEnd,
          validSessions,
          targetSessions,
          todayYmd,
          currentResolution: resolution
        })

        const dbChallengeStatus = normalizeChallengeStatus(row.challenge_status)
        const effectiveStatus =
          resolution === 'pending_refund' ||
          resolution === 'pending_renewal' ||
          resolution === 'renewed' ||
          resolution === 'refunded'
            ? 'passed'
            : evalRes.status === 'passed'
              ? 'passed'
              : (dbChallengeStatus ?? evalRes.status)

        const resolvedResolution =
          effectiveStatus === 'passed' ? (resolution ?? 'pending') : resolution

        if (!isPendingChallengeNotification(effectiveStatus, resolvedResolution)) {
          continue
        }

        const pkgStatus: PackageStatus =
          row.status === 'Hết buổi' ||
          row.status === 'Hết hạn' ||
          row.status === 'Bảo lưu' ||
          row.status === 'Đang hoạt động'
            ? row.status
            : 'Hết buổi'

        const pkgRecord: MemberPackageRecord = {
          id: String(row.id),
          memberId: String(row.member_id),
          serviceType: row.service_type === 'PT 1:1' ? 'PT 1:1' : 'MEMBER',
          packageType: String(row.package_type),
          isUnlimited: Boolean(row.is_unlimited),
          totalSessions: row.is_unlimited ? null : row.total_sessions,
          sessionsUsed: validSessions,
          startDate: String(row.start_date),
          endDate: effectiveEnd || null,
          pauseDays: Number(row.pause_days) || 0,
          status: pkgStatus,
          coachName: row.coach_name ? String(row.coach_name) : null,
          notes: row.notes ? String(row.notes) : null,
          createdAt: String(row.created_at ?? new Date().toISOString()),
          challengeStatus: 'passed',
          challengeResolution: resolvedResolution ?? 'pending',
          challengeCompletedAt: row.challenge_completed_at ?? null,
          challengeTargetSessions: targetSessions
        }

        const computed = computeMemberStatus(pkgRecord, todayYmd)
        const memberSummary: MemberSummaryItem = {
          id: String(memberObj.id),
          memberCode: String(memberObj.member_code),
          fullName: String(memberObj.full_name),
          phone: memberObj.phone ? String(memberObj.phone) : null,
          dob: memberObj.dob ? String(memberObj.dob) : null,
          notes: memberObj.notes ? String(memberObj.notes) : null,
          createdAt: String(memberObj.created_at ?? new Date().toISOString()),
          updatedAt: String(memberObj.updated_at ?? memberObj.created_at ?? new Date().toISOString()),
          primaryPackage: pkgRecord,
          totalPackagesCount: 1,
          effectiveStatus: computed.effectiveStatus,
          daysRemaining: computed.daysRemaining,
          sessionsRemaining: computed.sessionsRemaining,
          isChallengeConversionCandidate: true
        }

        items.push({
          packageId: pkgRecord.id,
          memberId: memberSummary.id,
          memberCode: memberSummary.memberCode,
          memberName: memberSummary.fullName,
          memberPhone: memberSummary.phone,
          packageType: pkgRecord.packageType,
          startDate: pkgRecord.startDate,
          endDate: pkgRecord.endDate,
          validSessions,
          targetSessions,
          challengeStatus: 'passed',
          challengeResolution: resolvedResolution ?? 'pending',
          challengeCompletedAt: pkgRecord.challengeCompletedAt ?? null,
          memberSummary
        })
      }

      items.sort((a, b) => {
        const aPending = a.challengeResolution === 'pending' ? 0 : 1
        const bPending = b.challengeResolution === 'pending' ? 0 : 1
        if (aPending !== bPending) return aPending - bPending
        return (b.challengeCompletedAt ?? b.startDate).localeCompare(
          a.challengeCompletedAt ?? a.startDate
        )
      })

      return { success: true, data: items }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  private async generateNextCode(
    rpcName: 'next_member_code' | 'next_checkin_code' | 'next_trial_code',
    prefix: string,
    padLength: number
  ): Promise<string> {
    const client = this.clientManager.getClient()
    const { data, error } = await client.rpc(rpcName)
    if (!error && typeof data === 'string' && data.trim()) {
      return data.trim()
    }
    // Safe fallback if RPC hasn't been created yet
    const rand = String(Date.now()).slice(-Math.max(4, padLength))
    return `${prefix}${rand}`
  }

  private mapMemberCheckinRow(raw: Record<string, unknown>): MemberCheckinRecord {
    const memberObj = (Array.isArray(raw.members) ? raw.members[0] : raw.members) as
      | { member_code?: string; full_name?: string; phone?: string | null }
      | null
      | undefined
    const pkgObj = (
      Array.isArray(raw.member_packages) ? raw.member_packages[0] : raw.member_packages
    ) as { service_type?: string; package_type?: string } | null | undefined

    const arrivalRaw = typeof raw.arrival_time === 'string' ? raw.arrival_time : null

    return {
      id: String(raw.id),
      checkinCode: String(raw.checkin_code),
      memberId: String(raw.member_id),
      memberCode: memberObj?.member_code ?? '',
      memberName: memberObj?.full_name ?? 'Hội viên',
      memberPhone: memberObj?.phone ?? null,
      packageId: typeof raw.package_id === 'string' ? raw.package_id : null,
      serviceType:
        pkgObj?.service_type === 'PT 1:1'
          ? ('PT 1:1' as ServiceType)
          : pkgObj?.service_type === 'MEMBER'
            ? ('MEMBER' as ServiceType)
            : null,
      packageType: pkgObj?.package_type ?? null,
      checkinDate: String(raw.checkin_date),
      timeSlot: raw.time_slot as TimeSlot,
      arrivalTime: arrivalRaw ? arrivalRaw.slice(0, 5) : null,
      serviceContent: String(raw.service_content ?? 'Tập luyện hội viên'),
      coachName: String(raw.coach_name),
      status: raw.status as MemberCheckinStatus,
      notes: typeof raw.notes === 'string' ? raw.notes : null,
      isExtraSession: Boolean(raw.is_extra_session),
      extraSessionReason:
        typeof raw.extra_session_reason === 'string' ? raw.extra_session_reason : null,
      createdBy: typeof raw.created_by === 'string' ? raw.created_by : null,
      createdByName: typeof raw.created_by_name === 'string' ? raw.created_by_name : null,
      createdAt: String(raw.created_at ?? new Date().toISOString())
    }
  }

  private mapTrialCheckinRow(raw: Record<string, unknown>): TrialCheckinRecord {
    const arrivalRaw = typeof raw.arrival_time === 'string' ? raw.arrival_time : null
    return {
      id: String(raw.id),
      trialCode: String(raw.trial_code),
      bookingCode: String(raw.booking_code ?? 'Vãng lai'),
      customerName: String(raw.customer_name),
      phone: typeof raw.phone === 'string' ? raw.phone : null,
      checkinDate: String(raw.checkin_date),
      timeSlot: raw.time_slot as TimeSlot,
      arrivalTime: arrivalRaw ? arrivalRaw.slice(0, 5) : null,
      coachName: String(raw.coach_name),
      status: raw.status as TrialCheckinStatus,
      evaluationNote: typeof raw.evaluation_note === 'string' ? raw.evaluation_note : null,
      createdBy: typeof raw.created_by === 'string' ? raw.created_by : null,
      createdByName: typeof raw.created_by_name === 'string' ? raw.created_by_name : null,
      createdAt: String(raw.created_at ?? new Date().toISOString())
    }
  }
}
