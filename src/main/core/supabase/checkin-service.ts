import {
  addDaysToYmd,
  DEFAULT_COACHES,
  filterActiveSelectableCoaches,
  getDaysInMonth,
  getMondayOfWeek,
  getVnTodayDateString,
  normalizeArrivalTime,
  type MemberCheckinStatus,
  type ServiceType,
  type TimeSlot,
  type TrialCheckinStatus
} from '@shared/checkin-constants'
import type {
  CheckinHistoryFilters,
  CoachRecord,
  CreateMemberCheckinPayload,
  CreateTrialCheckinPayload,
  MemberCheckinRecord,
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

      let req = client
        .from('members')
        .select(
          'id, member_code, full_name, phone, dob, notes, member_packages(id, member_id, service_type, package_type, is_unlimited, total_sessions, sessions_used, start_date, end_date, pause_days, status, coach_name, notes, created_at)'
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

      const todayYmd = getVnTodayDateString()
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

      const { data: pkgRow, error: pkgErr } = await client
        .from('member_packages')
        .insert({
          member_id: memberRow.id,
          service_type: payload.serviceType,
          package_type: payload.packageType.trim() || '1 tháng',
          is_unlimited: payload.isUnlimited,
          total_sessions: payload.isUnlimited ? null : payload.totalSessions ?? 12,
          sessions_used: 0,
          start_date: payload.startDate || getVnTodayDateString(),
          end_date: payload.endDate?.trim() || null,
          pause_days: 0,
          status: 'Đang hoạt động',
          coach_name: payload.coachName?.trim() || null,
          notes: payload.packageNotes?.trim() || null
        })
        .select(
          'id, member_id, service_type, package_type, is_unlimited, total_sessions, sessions_used, start_date, end_date, pause_days, status, coach_name, notes'
        )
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
          created_by: user.id,
          created_by_name: user.fullName
        })
        .select(
          'id, checkin_code, member_id, package_id, checkin_date, time_slot, arrival_time, service_content, coach_name, status, notes, created_by, created_by_name, created_at, members(member_code, full_name, phone), member_packages(service_type, package_type)'
        )
        .single()

      if (error || !data) {
        return { success: false, errorMessage: error?.message ?? 'Không thể lưu check-in hội viên.' }
      }

      const mapped = this.mapMemberCheckinRow(data as unknown as Record<string, unknown>)
      this.logger.info(
        'Checkin',
        `Check-in hội viên ${mapped.checkinCode} (${mapped.memberName} — ${mapped.timeSlot} — ${mapped.status}).`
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

      const { data, error } = await client
        .from('member_checkins')
        .update(updateObj)
        .eq('id', id)
        .select(
          'id, checkin_code, member_id, package_id, checkin_date, time_slot, arrival_time, service_content, coach_name, status, notes, created_by, created_by_name, created_at, members(member_code, full_name, phone), member_packages(service_type, package_type)'
        )
        .single()

      if (error || !data) {
        return { success: false, errorMessage: error?.message ?? 'Không thể cập nhật check-in.' }
      }

      return { success: true, data: this.mapMemberCheckinRow(data as unknown as Record<string, unknown>) }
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
      const { error } = await client.from('member_checkins').delete().eq('id', id)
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
          .select(
            'id, checkin_code, member_id, package_id, checkin_date, time_slot, arrival_time, service_content, coach_name, status, notes, created_by, created_by_name, created_at, members(member_code, full_name, phone), member_packages(service_type, package_type)'
          )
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
          .select(
            'id, checkin_code, member_id, package_id, checkin_date, time_slot, arrival_time, service_content, coach_name, status, notes, created_by, created_by_name, created_at, members(member_code, full_name, phone), member_packages(service_type, package_type)'
          )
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
          .select(
            'id, checkin_code, member_id, package_id, checkin_date, time_slot, arrival_time, service_content, coach_name, status, notes, created_by, created_by_name, created_at, members(member_code, full_name, phone), member_packages(service_type, package_type)'
          )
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
