import {
  formatYmdToDmy,
  getVnTodayDateString,
  type MemberCheckinStatus,
  type PackageStatus,
  type ServiceType,
  type TimeSlot
} from '@shared/checkin-constants'
import {
  CHALLENGE_DEFAULT_TARGET_SESSIONS,
  evaluateChallengeStatus,
  normalizeChallengeResolution,
  normalizeChallengeStatus,
  resolveChallengeEndDate
} from '@shared/challenge-helpers'
import {
  appendDatedPackageNote,
  buildPackageActionNote,
  calculatePausedEndDate,
  computeMemberStatus,
  isChallengePackageType,
  resolvePrimaryPackage
} from '@shared/member-helpers'
import { isAdminRole } from '@shared/rbac'
import type {
  CreateMemberWithPackagePayload,
  MemberAggregateStats,
  MemberCheckinRecord,
  MemberDetailResult,
  MemberPackageRecord,
  MemberProfileRecord,
  MembersListResult,
  MemberSummaryItem,
  PauseOrResumePackagePayload,
  PhoneDuplicateMatch,
  RenewOrUpgradePackagePayload,
  ServiceActionResult,
  UpdateMemberProfilePayload,
  UpdatePackageAdminPayload
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import {
  recalculateChallengePackageStatus,
  syncExpiredChallengePackages
} from './challenge-sync'
import type { SupabaseClientManager } from './client-manager'
import { recordLifecycleEvent } from './lifecycle-service'

interface RawMemberPackageRow {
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
  created_at: string
  challenge_status?: string | null
  challenge_resolution?: string | null
  challenge_completed_at?: string | null
  challenge_target_sessions?: number | null
}

interface RawMemberWithPackagesRow {
  id: string
  member_code: string
  full_name: string
  phone: string | null
  dob: string | null
  notes: string | null
  created_at: string
  updated_at: string
  member_packages?: RawMemberPackageRow[]
}

const PACKAGE_SELECT_COLUMNS =
  'id, member_id, service_type, package_type, is_unlimited, total_sessions, sessions_used, start_date, end_date, pause_days, status, coach_name, notes, created_at, challenge_status, challenge_resolution, challenge_completed_at, challenge_target_sessions'

function normalizePackageStatus(raw: string): PackageStatus {
  if (
    raw === 'Đang hoạt động' ||
    raw === 'Hết buổi' ||
    raw === 'Hết hạn' ||
    raw === 'Bảo lưu'
  ) {
    return raw
  }
  return 'Đang hoạt động'
}

function mapPackageRow(
  row: RawMemberPackageRow,
  todayUtc7: string = getVnTodayDateString()
): MemberPackageRecord {
  const packageType = String(row.package_type)
  const isUnlimited = Boolean(row.is_unlimited)
  const totalSessions = isUnlimited ? null : row.total_sessions
  const sessionsUsed = Number.isFinite(row.sessions_used) ? Number(row.sessions_used) : 0
  const isChallenge = isChallengePackageType(packageType)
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
      startDate: String(row.start_date),
      endDate: row.end_date ? String(row.end_date) : null,
      validSessions: sessionsUsed,
      targetSessions: challengeTarget,
      todayYmd: todayUtc7,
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
    id: String(row.id),
    memberId: String(row.member_id),
    serviceType: row.service_type === 'PT 1:1' ? 'PT 1:1' : 'MEMBER',
    packageType,
    isUnlimited,
    totalSessions,
    sessionsUsed,
    startDate: String(row.start_date),
    endDate: row.end_date ? String(row.end_date) : null,
    pauseDays: Number.isFinite(row.pause_days) ? Number(row.pause_days) : 0,
    status: normalizePackageStatus(String(row.status)),
    coachName: row.coach_name ? String(row.coach_name) : null,
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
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

function mapMemberProfile(row: Omit<RawMemberWithPackagesRow, 'member_packages'>): MemberProfileRecord {
  return {
    id: String(row.id),
    memberCode: String(row.member_code),
    fullName: String(row.full_name),
    phone: row.phone ? String(row.phone) : null,
    dob: row.dob ? String(row.dob) : null,
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString())
  }
}

function buildMemberSummary(
  row: RawMemberWithPackagesRow,
  todayUtc7: string
): MemberSummaryItem {
  const profile = mapMemberProfile(row)
  const packages = (row.member_packages ?? []).map((p) => mapPackageRow(p, todayUtc7))
  const primaryPackage = resolvePrimaryPackage(packages, todayUtc7)
  const computed = computeMemberStatus(primaryPackage, todayUtc7)

  return {
    ...profile,
    primaryPackage,
    totalPackagesCount: packages.length,
    effectiveStatus: computed.effectiveStatus,
    daysRemaining: computed.daysRemaining,
    sessionsRemaining: computed.sessionsRemaining,
    isChallengeConversionCandidate: computed.isChallengeConversionCandidate
  }
}

function normalizePhoneDigits(phone?: string | null): string {
  return (phone ?? '').replace(/\D/g, '')
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildMembersCsvContent(rows: MemberSummaryItem[]): string {
  const headers = [
    'Mã KH',
    'Họ và Tên',
    'Số Điện Thoại',
    'Ngày Sinh',
    'Gói Hiện Tại',
    'Ngày Bắt Đầu',
    'Ngày Hết Hạn',
    'Buổi Đã Đi',
    'Buổi Còn Lại',
    'Bảo Lưu (Ngày)',
    'Trạng Thái',
    'HLV Phụ Trách',
    'Ghi Chú'
  ]

  const lines = [headers.map(escapeCsvCell).join(',')]
  for (const r of rows) {
    const pkg = r.primaryPackage
    const remainingText = !pkg
      ? ''
      : pkg.isUnlimited
        ? 'Không giới hạn'
        : r.sessionsRemaining !== null
          ? String(r.sessionsRemaining)
          : ''

    lines.push(
      [
        r.memberCode,
        r.fullName,
        r.phone ?? '',
        r.dob ? formatYmdToDmy(r.dob) : '',
        pkg ? pkg.packageType : 'Chưa có gói',
        pkg ? formatYmdToDmy(pkg.startDate) : '',
        pkg?.endDate ? formatYmdToDmy(pkg.endDate) : '',
        pkg ? pkg.sessionsUsed : '',
        remainingText,
        pkg ? pkg.pauseDays : 0,
        r.effectiveStatus,
        pkg?.coachName ?? '',
        r.notes ?? pkg?.notes ?? ''
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  }

  return '\uFEFF' + lines.join('\r\n')
}

export class MemberService {
  private readonly clientManager: SupabaseClientManager
  private readonly authService: SupabaseAuthService
  private readonly logger: RollingLogger

  constructor(options: {
    clientManager: SupabaseClientManager
    authService: SupabaseAuthService
    logger: RollingLogger
  }) {
    this.clientManager = options.clientManager
    this.authService = options.authService
    this.logger = options.logger
  }

  private async ensureOnlineAndAuthed(): Promise<
    { ok: true } | { ok: false; offline?: boolean; errorMessage: string }
  > {
    if (!this.authService.getCurrentUser()) {
      return { ok: false, errorMessage: 'Vui lòng đăng nhập trước khi thao tác dữ liệu.' }
    }
    const net = await checkInternetConnectivity({ timeoutMs: 3000 })
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage: 'Không có kết nối Internet. Vui lòng kiểm tra mạng và thử lại.'
      }
    }
    return { ok: true }
  }

  private requireAdminCheck(): { ok: true } | { ok: false; errorMessage: string } {
    const user = this.authService.getCurrentUser()
    if (!user || !isAdminRole(user.role)) {
      return {
        ok: false,
        errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền thực hiện thao tác này.'
      }
    }
    return { ok: true }
  }

  private async generateNextMemberCode(): Promise<string> {
    const client = this.clientManager.getClient()
    const { data, error } = await client.rpc('next_member_code')
    if (!error && typeof data === 'string' && data.trim()) {
      return data.trim()
    }
    const rand = String(Date.now()).slice(-4)
    return `KH${rand}`
  }

  async listMembersWithSummary(): Promise<ServiceActionResult<MembersListResult>> {
    try {
      const client = this.clientManager.getClient()
      const todayUtc7 = getVnTodayDateString()
      await syncExpiredChallengePackages(client, this.logger, todayUtc7)

      const { data, error } = await client
        .from('members')
        .select(
          `id, member_code, full_name, phone, dob, notes, created_at, updated_at, member_packages(${PACKAGE_SELECT_COLUMNS})`
        )
        .order('member_code', { ascending: true })

      if (error) {
        return { success: false, errorMessage: error.message }
      }

      const rawRows = (data ?? []) as unknown as RawMemberWithPackagesRow[]
      const members = rawRows.map((row) => buildMemberSummary(row, todayUtc7))

      const stats: MemberAggregateStats = {
        totalMembers: members.length,
        activeCount: members.filter(
          (m) => m.effectiveStatus === 'Đang hoạt động' || m.effectiveStatus === 'Sắp hết hạn'
        ).length,
        expiringSoonCount: members.filter((m) => m.effectiveStatus === 'Sắp hết hạn').length,
        expiredCount: members.filter(
          (m) => m.effectiveStatus === 'Hết hạn' || m.effectiveStatus === 'Hết buổi'
        ).length,
        pausedCount: members.filter((m) => m.effectiveStatus === 'Bảo lưu').length,
        challengeCandidatesCount: members.filter((m) => m.isChallengeConversionCandidate).length
      }

      return {
        success: true,
        data: { members, stats }
      }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async getMemberDetail(memberId: string): Promise<ServiceActionResult<MemberDetailResult>> {
    try {
      const client = this.clientManager.getClient()
      const [memberRes, packagesRes, checkinsRes] = await Promise.all([
        client
          .from('members')
          .select('id, member_code, full_name, phone, dob, notes, created_at, updated_at')
          .eq('id', memberId)
          .single(),
        client
          .from('member_packages')
          .select(PACKAGE_SELECT_COLUMNS)
          .eq('member_id', memberId)
          .order('start_date', { ascending: false })
          .order('created_at', { ascending: false }),
        client
          .from('member_checkins')
          .select(
            'id, checkin_code, member_id, package_id, checkin_date, time_slot, arrival_time, service_content, coach_name, status, notes, is_extra_session, extra_session_reason, created_by, created_by_name, created_at, members(member_code, full_name, phone), member_packages(service_type, package_type)'
          )
          .eq('member_id', memberId)
          .order('checkin_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(30)
      ])

      if (memberRes.error || !memberRes.data) {
        return {
          success: false,
          errorMessage: memberRes.error?.message ?? 'Không tìm thấy hồ sơ học viên.'
        }
      }
      if (packagesRes.error) {
        return { success: false, errorMessage: packagesRes.error.message }
      }
      if (checkinsRes.error) {
        return { success: false, errorMessage: checkinsRes.error.message }
      }

      const member = mapMemberProfile(
        memberRes.data as unknown as Omit<RawMemberWithPackagesRow, 'member_packages'>
      )
      const todayUtc7 = getVnTodayDateString()
      const packages = ((packagesRes.data ?? []) as unknown as RawMemberPackageRow[]).map((p) =>
        mapPackageRow(p, todayUtc7)
      )
      const primaryPackage = resolvePrimaryPackage(packages, todayUtc7)
      const computedStatus = computeMemberStatus(primaryPackage, todayUtc7)

      const recentCheckins: MemberCheckinRecord[] = (checkinsRes.data ?? []).map((raw) => {
        const row = raw as unknown as Record<string, unknown>
        const pkgObj = (
          Array.isArray(row.member_packages) ? row.member_packages[0] : row.member_packages
        ) as { service_type?: string; package_type?: string } | null | undefined
        const arrivalRaw = typeof row.arrival_time === 'string' ? row.arrival_time : null

        return {
          id: String(row.id),
          checkinCode: String(row.checkin_code),
          memberId: String(row.member_id),
          memberCode: member.memberCode,
          memberName: member.fullName,
          memberPhone: member.phone,
          packageId: typeof row.package_id === 'string' ? row.package_id : null,
          serviceType:
            pkgObj?.service_type === 'PT 1:1'
              ? ('PT 1:1' as ServiceType)
              : pkgObj?.service_type === 'MEMBER'
                ? ('MEMBER' as ServiceType)
                : null,
          packageType: pkgObj?.package_type ?? null,
          checkinDate: String(row.checkin_date),
          timeSlot: row.time_slot as TimeSlot,
          arrivalTime: arrivalRaw ? arrivalRaw.slice(0, 5) : null,
          serviceContent: String(row.service_content ?? 'Tập luyện hội viên'),
          coachName: String(row.coach_name),
          status: row.status as MemberCheckinStatus,
          notes: typeof row.notes === 'string' ? row.notes : null,
          isExtraSession: Boolean(row.is_extra_session),
          extraSessionReason:
            typeof row.extra_session_reason === 'string' ? row.extra_session_reason : null,
          createdBy: typeof row.created_by === 'string' ? row.created_by : null,
          createdByName: typeof row.created_by_name === 'string' ? row.created_by_name : null,
          createdAt: String(row.created_at ?? new Date().toISOString())
        }
      })

      return {
        success: true,
        data: {
          member,
          primaryPackage,
          computedStatus,
          packages,
          recentCheckins
        }
      }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async checkPhoneDuplicate(
    phone: string,
    excludeMemberId?: string
  ): Promise<ServiceActionResult<PhoneDuplicateMatch[]>> {
    const targetDigits = normalizePhoneDigits(phone)
    if (targetDigits.length < 7) {
      return { success: true, data: [] }
    }

    try {
      const client = this.clientManager.getClient()
      const { data, error } = await client
        .from('members')
        .select('id, member_code, full_name, phone')
        .not('phone', 'is', null)

      if (error) {
        return { success: false, errorMessage: error.message }
      }

      const matches: PhoneDuplicateMatch[] = []
      for (const row of data ?? []) {
        if (excludeMemberId && String(row.id) === excludeMemberId) continue
        const rowPhone = typeof row.phone === 'string' ? row.phone : ''
        if (normalizePhoneDigits(rowPhone) === targetDigits) {
          matches.push({
            id: String(row.id),
            memberCode: String(row.member_code),
            fullName: String(row.full_name),
            phone: rowPhone
          })
        }
      }

      return { success: true, data: matches }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async createMemberWithPackage(
    payload: CreateMemberWithPackagePayload
  ): Promise<ServiceActionResult<MemberSummaryItem>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const fullName = payload.fullName.trim()
    if (!fullName) {
      return { success: false, errorMessage: 'Vui lòng nhập họ và tên học viên.' }
    }
    const packageType = payload.packageType.trim()
    if (!packageType) {
      return { success: false, errorMessage: 'Vui lòng chọn loại gói tập.' }
    }
    const startDate = payload.startDate?.trim() || getVnTodayDateString()

    try {
      const client = this.clientManager.getClient()
      const memberCode = await this.generateNextMemberCode()

      const { data: memberRow, error: memberErr } = await client
        .from('members')
        .insert({
          member_code: memberCode,
          full_name: fullName,
          phone: payload.phone?.trim() || null,
          dob: payload.dob?.trim() || null,
          notes: payload.notes?.trim() || null
        })
        .select('id, member_code, full_name, phone, dob, notes, created_at, updated_at')
        .single()

      if (memberErr || !memberRow) {
        return {
          success: false,
          errorMessage: memberErr?.message ?? 'Không thể tạo hồ sơ học viên mới.'
        }
      }

      const formattedPkgNotes = buildPackageActionNote({
        actionLabel: 'Đăng ký mới',
        paymentMethod: payload.paymentMethod,
        note: payload.packageNotes
      })

      const todayUtc7 = getVnTodayDateString()
      const isChallenge = isChallengePackageType(packageType)
      const effectiveEndDate = isChallenge
        ? resolveChallengeEndDate(startDate, payload.endDate) || null
        : payload.endDate?.trim() || null
      const challengeTarget = isChallenge
        ? Math.max(1, Number(payload.totalSessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS))
        : CHALLENGE_DEFAULT_TARGET_SESSIONS
      const initialChallengeStatus = isChallenge
        ? effectiveEndDate && todayUtc7 > effectiveEndDate
          ? 'failed'
          : 'in_progress'
        : null

      const { data: pkgRow, error: pkgErr } = await client
        .from('member_packages')
        .insert({
          member_id: memberRow.id,
          service_type: 'MEMBER',
          package_type: packageType,
          is_unlimited: payload.isUnlimited,
          total_sessions: payload.isUnlimited
            ? null
            : payload.totalSessions ?? (isChallenge ? challengeTarget : null),
          sessions_used: 0,
          start_date: startDate,
          end_date: effectiveEndDate,
          pause_days: 0,
          status: initialChallengeStatus === 'failed' ? 'Hết hạn' : 'Đang hoạt động',
          coach_name: payload.coachName?.trim() || null,
          notes: formattedPkgNotes,
          challenge_status: initialChallengeStatus,
          challenge_target_sessions: challengeTarget
        })
        .select(PACKAGE_SELECT_COLUMNS)
        .single()

      if (pkgErr) {
        this.logger.warn(
          'Members',
          `Đã tạo học viên ${memberCode} nhưng lỗi tạo gói ban đầu: ${pkgErr.message}`
        )
        return {
          success: false,
          errorMessage: `Đã tạo học viên ${memberCode} nhưng không thể lưu gói tập: ${pkgErr.message}`
        }
      }

      this.logger.info(
        'Members',
        `Đã đăng ký học viên mới ${memberCode} — ${fullName} (Gói: ${packageType}).`
      )

      await recordLifecycleEvent(client, this.logger, {
        memberId: memberRow.id,
        memberName: fullName,
        memberPhone: memberRow.phone,
        packageName: packageType,
        packageCategory: payload.packageCategory,
        sourceAction: 'register',
        eventDate: startDate,
        excludePackageId: pkgRow ? String(pkgRow.id) : null
      })

      const summary = buildMemberSummary(
        {
          ...(memberRow as unknown as Omit<RawMemberWithPackagesRow, 'member_packages'>),
          member_packages: pkgRow ? [pkgRow as unknown as RawMemberPackageRow] : []
        },
        getVnTodayDateString()
      )

      return { success: true, data: summary }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async updateMemberProfile(
    memberId: string,
    patch: UpdateMemberProfilePayload
  ): Promise<ServiceActionResult<MemberSummaryItem>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const updateObj: Record<string, unknown> = {
      updated_at: new Date().toISOString()
    }
    if (patch.fullName !== undefined) {
      const cleanName = patch.fullName.trim()
      if (!cleanName) {
        return { success: false, errorMessage: 'Họ và tên học viên không được để trống.' }
      }
      updateObj.full_name = cleanName
    }
    if (patch.phone !== undefined) updateObj.phone = patch.phone?.trim() || null
    if (patch.dob !== undefined) updateObj.dob = patch.dob?.trim() || null
    if (patch.notes !== undefined) updateObj.notes = patch.notes?.trim() || null

    try {
      const client = this.clientManager.getClient()
      const { data, error } = await client
        .from('members')
        .update(updateObj)
        .eq('id', memberId)
        .select(
          `id, member_code, full_name, phone, dob, notes, created_at, updated_at, member_packages(${PACKAGE_SELECT_COLUMNS})`
        )
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: error?.message ?? 'Không thể cập nhật hồ sơ học viên.'
        }
      }

      const summary = buildMemberSummary(
        data as unknown as RawMemberWithPackagesRow,
        getVnTodayDateString()
      )
      this.logger.info('Members', `Đã cập nhật hồ sơ học viên ${summary.memberCode} — ${summary.fullName}.`)
      return { success: true, data: summary }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async renewOrUpgradePackage(
    payload: RenewOrUpgradePackagePayload
  ): Promise<ServiceActionResult<MemberPackageRecord>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const packageType = payload.packageType.trim()
    if (!packageType) {
      return { success: false, errorMessage: 'Vui lòng chọn gói tập mới.' }
    }
    const startDate = payload.startDate?.trim() || getVnTodayDateString()
    const todayUtc7 = getVnTodayDateString()

    try {
      const client = this.clientManager.getClient()

      if (payload.replacePrevious && payload.previousPackageId) {
        const { data: prevPkg } = await client
          .from('member_packages')
          .select(PACKAGE_SELECT_COLUMNS)
          .eq('id', payload.previousPackageId)
          .single()

        if (prevPkg) {
          const prev = prevPkg as unknown as RawMemberPackageRow
          const isExhausted =
            !prev.is_unlimited &&
            prev.total_sessions != null &&
            prev.sessions_used >= prev.total_sessions
          const closedStatus: PackageStatus = isExhausted ? 'Hết buổi' : 'Hết hạn'
          const updatedPrevNotes = appendDatedPackageNote(
            prev.notes,
            `Đã nâng cấp sang ${packageType}`,
            todayUtc7
          )

          await client
            .from('member_packages')
            .update({
              status: closedStatus,
              notes: updatedPrevNotes
            })
            .eq('id', payload.previousPackageId)
        }
      }

      const formattedNotes = buildPackageActionNote({
        actionLabel: payload.replacePrevious ? 'Nâng cấp' : 'Gia hạn',
        paymentMethod: payload.paymentMethod,
        note: payload.promoNote
      })

      const isChallenge = isChallengePackageType(packageType)
      const effectiveEndDate = isChallenge
        ? resolveChallengeEndDate(startDate, payload.endDate) || null
        : payload.endDate?.trim() || null
      const challengeTarget = isChallenge
        ? Math.max(1, Number(payload.totalSessions ?? CHALLENGE_DEFAULT_TARGET_SESSIONS))
        : CHALLENGE_DEFAULT_TARGET_SESSIONS
      const initialChallengeStatus = isChallenge
        ? effectiveEndDate && todayUtc7 > effectiveEndDate
          ? 'failed'
          : 'in_progress'
        : null

      const { data, error } = await client
        .from('member_packages')
        .insert({
          member_id: payload.memberId,
          service_type: 'MEMBER',
          package_type: packageType,
          is_unlimited: payload.isUnlimited,
          total_sessions: payload.isUnlimited
            ? null
            : payload.totalSessions ?? (isChallenge ? challengeTarget : null),
          sessions_used: 0,
          start_date: startDate,
          end_date: effectiveEndDate,
          pause_days: 0,
          status: initialChallengeStatus === 'failed' ? 'Hết hạn' : 'Đang hoạt động',
          coach_name: payload.coachName?.trim() || null,
          notes: formattedNotes,
          challenge_status: initialChallengeStatus,
          challenge_target_sessions: challengeTarget
        })
        .select(PACKAGE_SELECT_COLUMNS)
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: error?.message ?? 'Không thể lưu gói gia hạn / nâng cấp.'
        }
      }

      if (payload.sourceChallengePackageId && payload.resolveChallengeImmediately) {
        await client
          .from('member_packages')
          .update({ challenge_resolution: 'renewed' })
          .eq('id', payload.sourceChallengePackageId)
          .eq('challenge_status', 'passed')
      }

      const mapped = mapPackageRow(data as unknown as RawMemberPackageRow)
      this.logger.info(
        'Members',
        `Đã ${payload.replacePrevious ? 'nâng cấp' : 'gia hạn'} gói "${mapped.packageType}" cho học viên ${mapped.memberId}.`
      )

      const { data: memberInfo } = await client
        .from('members')
        .select('full_name, phone')
        .eq('id', payload.memberId)
        .maybeSingle()

      if (memberInfo) {
        await recordLifecycleEvent(client, this.logger, {
          memberId: mapped.memberId,
          memberName: String(memberInfo.full_name ?? ''),
          memberPhone: memberInfo.phone ? String(memberInfo.phone) : null,
          packageName: mapped.packageType,
          packageCategory: payload.packageCategory,
          sourceAction: payload.replacePrevious ? 'upgrade' : 'renew',
          eventDate: startDate,
          excludePackageId: mapped.id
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

  async pauseOrResumePackage(
    payload: PauseOrResumePackagePayload
  ): Promise<ServiceActionResult<MemberPackageRecord>> {
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const todayUtc7 = getVnTodayDateString()

    try {
      const client = this.clientManager.getClient()
      const { data: currentRow, error: fetchErr } = await client
        .from('member_packages')
        .select(PACKAGE_SELECT_COLUMNS)
        .eq('id', payload.packageId)
        .single()

      if (fetchErr || !currentRow) {
        return {
          success: false,
          errorMessage: fetchErr?.message ?? 'Không tìm thấy gói tập cần cập nhật.'
        }
      }

      const current = currentRow as unknown as RawMemberPackageRow

      if (payload.action === 'pause') {
        const pauseDays = Math.floor(Number(payload.pauseDays ?? 0))
        if (!Number.isFinite(pauseDays) || pauseDays <= 0) {
          return { success: false, errorMessage: 'Số ngày bảo lưu phải lớn hơn 0.' }
        }

        const nextPauseDays = (Number(current.pause_days) || 0) + pauseDays
        const nextEndDate = calculatePausedEndDate(current.end_date, pauseDays)
        const reasonSuffix = payload.reason?.trim() ? `: ${payload.reason.trim()}` : ''
        const nextNotes = appendDatedPackageNote(
          current.notes,
          `Bảo lưu +${pauseDays} ngày${reasonSuffix}`,
          todayUtc7
        )

        const { data: updated, error: updateErr } = await client
          .from('member_packages')
          .update({
            pause_days: nextPauseDays,
            end_date: nextEndDate,
            status: 'Bảo lưu',
            notes: nextNotes
          })
          .eq('id', payload.packageId)
          .select(PACKAGE_SELECT_COLUMNS)
          .single()

        if (updateErr || !updated) {
          return {
            success: false,
            errorMessage: updateErr?.message ?? 'Không thể bảo lưu gói tập.'
          }
        }

        const mapped = mapPackageRow(updated as unknown as RawMemberPackageRow)
        this.logger.info('Members', `Đã bảo lưu gói ${mapped.id} (+${pauseDays} ngày).`)
        return { success: true, data: mapped }
      }

      // Resume action
      const nextNotes = appendDatedPackageNote(
        current.notes,
        'Mở lại gói sau bảo lưu',
        todayUtc7
      )

      const { data: updated, error: updateErr } = await client
        .from('member_packages')
        .update({
          status: 'Đang hoạt động',
          notes: nextNotes
        })
        .eq('id', payload.packageId)
        .select(PACKAGE_SELECT_COLUMNS)
        .single()

      if (updateErr || !updated) {
        return {
          success: false,
          errorMessage: updateErr?.message ?? 'Không thể kích hoạt lại gói tập.'
        }
      }

      const mapped = mapPackageRow(updated as unknown as RawMemberPackageRow)
      this.logger.info('Members', `Đã kích hoạt lại gói ${mapped.id} sau bảo lưu.`)
      return { success: true, data: mapped }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async updatePackageAdmin(
    packageId: string,
    patch: UpdatePackageAdminPayload
  ): Promise<ServiceActionResult<MemberPackageRecord>> {
    const adminCheck = this.requireAdminCheck()
    if (!adminCheck.ok) {
      return { success: false, errorMessage: adminCheck.errorMessage }
    }
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    const updateObj: Record<string, unknown> = {}
    if (patch.packageType !== undefined) updateObj.package_type = patch.packageType.trim()
    if (patch.isUnlimited !== undefined) updateObj.is_unlimited = patch.isUnlimited
    if (patch.totalSessions !== undefined) {
      updateObj.total_sessions = patch.isUnlimited ? null : patch.totalSessions
    }
    if (patch.startDate !== undefined) updateObj.start_date = patch.startDate
    if (patch.endDate !== undefined) updateObj.end_date = patch.endDate?.trim() || null
    if (patch.pauseDays !== undefined) {
      updateObj.pause_days = Math.max(0, Math.floor(Number(patch.pauseDays) || 0))
    }
    if (patch.status !== undefined) updateObj.status = patch.status
    if (patch.coachName !== undefined) updateObj.coach_name = patch.coachName?.trim() || null
    if (patch.notes !== undefined) updateObj.notes = patch.notes?.trim() || null

    try {
      const client = this.clientManager.getClient()
      const { data, error } = await client
        .from('member_packages')
        .update(updateObj)
        .eq('id', packageId)
        .select(PACKAGE_SELECT_COLUMNS)
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: error?.message ?? 'Không thể cập nhật thông tin gói tập.'
        }
      }

      let mapped = mapPackageRow(data as unknown as RawMemberPackageRow)
      if (isChallengePackageType(mapped.packageType)) {
        await recalculateChallengePackageStatus(client, this.logger, mapped.id)
        const { data: refreshedPkg } = await client
          .from('member_packages')
          .select(PACKAGE_SELECT_COLUMNS)
          .eq('id', mapped.id)
          .maybeSingle()
        if (refreshedPkg) {
          mapped = mapPackageRow(refreshedPkg as unknown as RawMemberPackageRow)
        }
      }
      this.logger.info('Members', `Admin đã chỉnh sửa gói tập ${mapped.id} (${mapped.packageType}).`)
      return { success: true, data: mapped }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async deletePackageAdmin(packageId: string): Promise<ServiceActionResult> {
    const adminCheck = this.requireAdminCheck()
    if (!adminCheck.ok) {
      return { success: false, errorMessage: adminCheck.errorMessage }
    }
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    try {
      const client = this.clientManager.getClient()
      const { error } = await client.from('member_packages').delete().eq('id', packageId)
      if (error) {
        return { success: false, errorMessage: error.message }
      }
      this.logger.info('Members', `Admin đã xóa gói tập ${packageId}.`)
      return { success: true }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async deleteMemberAdmin(memberId: string): Promise<ServiceActionResult> {
    const adminCheck = this.requireAdminCheck()
    if (!adminCheck.ok) {
      return { success: false, errorMessage: adminCheck.errorMessage }
    }
    const check = await this.ensureOnlineAndAuthed()
    if (!check.ok) {
      return { success: false, offline: check.offline, errorMessage: check.errorMessage }
    }

    try {
      const client = this.clientManager.getClient()
      const { error } = await client.from('members').delete().eq('id', memberId)
      if (error) {
        const msg = error.message || ''
        if (
          error.code === '23503' ||
          msg.toLowerCase().includes('foreign key') ||
          msg.toLowerCase().includes('member_checkins')
        ) {
          return {
            success: false,
            errorMessage:
              'Không thể xóa học viên này vì đang có lịch sử Check-in liên kết (bảo vệ toàn vẹn dữ liệu). Vui lòng xóa các lượt check-in trước hoặc giữ lại hồ sơ để đối chiếu.'
          }
        }
        return { success: false, errorMessage: error.message }
      }
      this.logger.info('Members', `Admin đã xóa hồ sơ học viên ${memberId}.`)
      return { success: true }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }
}
