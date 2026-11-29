import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getVnTodayDateString,
  mapTimeToFixedSlot,
  normalizeArrivalTime,
  type MemberCheckinStatus,
  type PackageStatus,
  type ServiceType,
  type TrialCheckinStatus
} from '@shared/checkin-constants'
import type {
  LegacyCsvCommitResult,
  LegacyCsvFilesPayload,
  LegacyCsvPreviewResult,
  ParsedLegacyMember,
  ParsedLegacyMemberCheckin,
  ParsedLegacyPackage,
  ParsedLegacyTrialCheckin
} from '@shared/types'

/**
 * Pure RFC-4180 CSV parser supporting UTF-8 BOM, Vietnamese text, quoted commas & newlines.
 */
export function parseCsvMatrix(rawCsv: string): string[][] {
  const text = rawCsv.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        currentCell += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      currentRow.push(currentCell.trim())
      currentCell = ''
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentCell.trim())
      rows.push(currentRow)
      currentRow = []
      currentCell = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentCell.trim())
      rows.push(currentRow)
      currentRow = []
      currentCell = ''
    } else {
      currentCell += ch
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim())
    rows.push(currentRow)
  }

  return rows.filter((row) => row.some((cell) => cell.length > 0))
}

function normalizeHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Parses Vietnamese dates like DD/MM/YYYY, D/M/YYYY, YYYY-MM-DD, DD-MM-YYYY safely.
 * Returns YYYY-MM-DD or null if invalid/empty.
 */
export function parseVietnameseDate(raw?: string | null): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'n/a') return null

  // ISO YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (isoMatch) {
    const y = Number(isoMatch[1])
    const m = Number(isoMatch[2])
    const d = Number(isoMatch[3])
    if (isValidCalendarDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
    return null
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/)
  if (dmyMatch) {
    const d = Number(dmyMatch[1])
    const m = Number(dmyMatch[2])
    let y = Number(dmyMatch[3])
    if (y < 100) y += 2000
    if (isValidCalendarDate(y, m, d)) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
    return null
  }

  return null
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1920 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

function parsePackageSpec(
  rawPackageType: string,
  rawSessions?: string
): { packageType: string; isUnlimited: boolean; totalSessions: number | null } {
  const pkg = rawPackageType.trim() || '1 tháng'
  const normPkg = normalizeHeader(pkg)
  const normSess = normalizeHeader(rawSessions ?? '')

  // Check explicit unlimited keywords
  if (
    normPkg.includes('tu do') ||
    normPkg.includes('khong gioi han') ||
    normSess.includes('tu do') ||
    normSess.includes('khong gioi han') ||
    normSess === 'unlimited'
  ) {
    return { packageType: pkg, isUnlimited: true, totalSessions: null }
  }

  // Challenge -> 7 sessions by gym rule
  if (normPkg.includes('challenge')) {
    const numFromSess = Number.parseInt(normSess.replace(/[^\d]/g, ''), 10)
    return {
      packageType: pkg,
      isUnlimited: false,
      totalSessions: Number.isFinite(numFromSess) && numFromSess > 0 ? numFromSess : 7
    }
  }

  // Extract session count from rawSessions or packageType ("12 buổi", "36 buổi", "8 buổi")
  const explicitSessionNum = Number.parseInt(normSess.replace(/[^\d]/g, ''), 10)
  if (Number.isFinite(explicitSessionNum) && explicitSessionNum > 0) {
    return { packageType: pkg, isUnlimited: false, totalSessions: explicitSessionNum }
  }

  const buoiMatch = normPkg.match(/(\d+)\s*buoi/)
  if (buoiMatch) {
    return { packageType: pkg, isUnlimited: false, totalSessions: Number(buoiMatch[1]) }
  }

  // Monthly memberships ("1 tháng", "3 tháng", "6 tháng") without session cap -> unlimited
  if (normPkg.includes('thang') || normPkg.includes('nam')) {
    return { packageType: pkg, isUnlimited: true, totalSessions: null }
  }

  return { packageType: pkg, isUnlimited: false, totalSessions: null }
}

function parsePackageStatus(raw?: string): PackageStatus {
  const norm = normalizeHeader(raw ?? '')
  if (norm.includes('het buoi')) return 'Hết buổi'
  if (norm.includes('het han') || norm.includes('ngung')) return 'Hết hạn'
  if (norm.includes('bao luu') || norm.includes('tam dung')) return 'Bảo lưu'
  return 'Đang hoạt động'
}

function parseServiceType(raw?: string): ServiceType {
  const norm = normalizeHeader(raw ?? '')
  if (norm.includes('pt') || norm.includes('1:1') || norm.includes('1-1') || norm.includes('kem')) {
    return 'PT 1:1'
  }
  return 'MEMBER'
}

function parseMemberCheckinStatus(raw?: string): MemberCheckinStatus {
  const norm = normalizeHeader(raw ?? '')
  if (norm.includes('doi lich') || norm.includes('doi')) return 'Dời lịch'
  if (norm.includes('vang') || norm.includes('huy')) return 'Vắng'
  if (norm.includes('chua')) return 'Chưa tới'
  return 'Đi đúng giờ'
}

function parseTrialStatus(raw?: string): TrialCheckinStatus {
  const norm = normalizeHeader(raw ?? '')
  if (norm.includes('khong toi') || norm.includes('vang') || norm.includes('huy')) {
    return 'Không tới'
  }
  if (norm.includes('da toi') || norm.includes('dung gio') || norm.includes('hoan thanh')) {
    return 'Đã tới'
  }
  return 'Chưa tới'
}

export function parseTtkhCsv(
  rawCsv: string,
  warnings: string[]
): { members: ParsedLegacyMember[]; packages: ParsedLegacyPackage[]; deduplicatedCount: number } {
  const matrix = parseCsvMatrix(rawCsv)
  if (matrix.length < 2) {
    return { members: [], packages: [], deduplicatedCount: 0 }
  }

  const headers = matrix[0].map(normalizeHeader)
  const findCol = (...patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)))

  const colCode = findCol('ma kh', 'ma hv', 'member_code')
  const colName = findCol('ho ten', 'ho va ten', 'ten kh', 'full_name')
  const colPhone = findCol('sdt', 'so dien thoai', 'dien thoai', 'phone')
  const colDob = findCol('ngay sinh', 'nam sinh', 'dob')
  const colService = findCol('dich vu', 'loai dich vu', 'service')
  const colPkgType = findCol('loai goi', 'goi tap', 'goi dang ky', 'package')
  const colTotalSessions = findCol('tong buoi', 'so buoi', 'buoi tap')
  const colUsedSessions = findCol('da tap', 'da dung', 'buoi da')
  const colStart = findCol('ngay bat dau', 'bat dau', 'start')
  const colEnd = findCol('ngay ket thuc', 'het han', 'ket thuc', 'end')
  const colPause = findCol('bao luu', 'pause')
  const colStatus = findCol('trang thai', 'tinh trang', 'status')
  const colCoach = findCol('hlv', 'coach', 'phu trach')
  const colNote = findCol('ghi chu', 'note')

  const memberMap = new Map<string, ParsedLegacyMember>()
  const packages: ParsedLegacyPackage[] = []
  let deduplicatedCount = 0

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]
    const memberCode = (colCode >= 0 ? row[colCode] : row[0] ?? '').trim().toUpperCase()
    const fullName = (colName >= 0 ? row[colName] : row[1] ?? '').trim()

    if (!memberCode && !fullName) continue
    if (!memberCode) {
      warnings.push(`TTKH dòng ${i + 1}: Thiếu Mã KH cho "${fullName}", đã bỏ qua.`)
      continue
    }

    const phone = colPhone >= 0 && row[colPhone] ? row[colPhone].trim() : null
    const dobRaw = colDob >= 0 ? row[colDob] : ''
    const dob = parseVietnameseDate(dobRaw)
    if (dobRaw && !dob) {
      warnings.push(`TTKH dòng ${i + 1} (${memberCode}): Ngày sinh "${dobRaw}" không hợp lệ, đã để trống.`)
    }
    const note = colNote >= 0 && row[colNote] ? row[colNote].trim() : null

    const existing = memberMap.get(memberCode)
    if (existing) {
      deduplicatedCount++
      // Merge richer contact info if previously missing
      if (!existing.phone && phone) existing.phone = phone
      if (!existing.dob && dob) existing.dob = dob
      if (!existing.fullName && fullName) existing.fullName = fullName
    } else {
      memberMap.set(memberCode, {
        memberCode,
        fullName: fullName || memberCode,
        phone,
        dob,
        notes: note
      })
    }

    // Parse chronological package row
    const rawPkgType = colPkgType >= 0 ? row[colPkgType] ?? '' : ''
    const rawTotalSess = colTotalSessions >= 0 ? row[colTotalSessions] ?? '' : ''
    const spec = parsePackageSpec(rawPkgType, rawTotalSess)

    const startRaw = colStart >= 0 ? row[colStart] : ''
    const startDate = parseVietnameseDate(startRaw) ?? getVnTodayDateString()
    if (startRaw && !parseVietnameseDate(startRaw)) {
      warnings.push(
        `TTKH dòng ${i + 1} (${memberCode}): Ngày bắt đầu "${startRaw}" không hợp lệ, dùng ngày hôm nay.`
      )
    }

    const endRaw = colEnd >= 0 ? row[colEnd] : ''
    const endDate = parseVietnameseDate(endRaw)
    if (endRaw && !endDate) {
      warnings.push(`TTKH dòng ${i + 1} (${memberCode}): Ngày kết thúc "${endRaw}" không hợp lệ, để trống.`)
    }

    const usedNum =
      colUsedSessions >= 0 ? Number.parseInt((row[colUsedSessions] ?? '').replace(/[^\d]/g, ''), 10) : 0
    const pauseNum =
      colPause >= 0 ? Number.parseInt((row[colPause] ?? '').replace(/[^\d]/g, ''), 10) : 0

    packages.push({
      memberCode,
      serviceType: parseServiceType(colService >= 0 ? row[colService] : undefined),
      packageType: spec.packageType,
      isUnlimited: spec.isUnlimited,
      totalSessions: spec.totalSessions,
      sessionsUsed: Number.isFinite(usedNum) && usedNum >= 0 ? usedNum : 0,
      startDate,
      endDate,
      pauseDays: Number.isFinite(pauseNum) && pauseNum >= 0 ? pauseNum : 0,
      status: parsePackageStatus(colStatus >= 0 ? row[colStatus] : undefined),
      coachName: colCoach >= 0 && row[colCoach] ? row[colCoach].trim() : null,
      notes: note
    })
  }

  // Sort packages chronologically per member
  packages.sort((a, b) => {
    const cmp = a.memberCode.localeCompare(b.memberCode)
    if (cmp !== 0) return cmp
    return a.startDate.localeCompare(b.startDate)
  })

  return {
    members: Array.from(memberMap.values()),
    packages,
    deduplicatedCount
  }
}

export function parseCheckinCsv(
  rawCsv: string,
  warnings: string[]
): ParsedLegacyMemberCheckin[] {
  const matrix = parseCsvMatrix(rawCsv)
  if (matrix.length < 2) return []

  const headers = matrix[0].map(normalizeHeader)
  const findCol = (...patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)))

  const colCheckinCode = findCol('ma check', 'ma ci', 'checkin_code')
  const colMemberCode = findCol('ma kh', 'ma hv', 'member_code')
  const colDate = findCol('ngay tap', 'ngay', 'date')
  const colTime = findCol('gio den', 'gio', 'khung gio', 'time')
  const colContent = findCol('noi dung', 'dich vu', 'content')
  const colNote = findCol('ghi chu', 'note')

  // Handle legacy duplicate header "HLV / Nhân Viên" where first occurrence is Coach and second is Status
  const hlvIndices: number[] = []
  headers.forEach((h, idx) => {
    if (h.includes('hlv') || h.includes('nhan vien') || h.includes('coach')) {
      hlvIndices.push(idx)
    }
  })

  const colCoach = hlvIndices.length >= 1 ? hlvIndices[0] : 6
  const explicitStatusCol = findCol('trang thai', 'tinh trang', 'status')
  const colStatus =
    explicitStatusCol >= 0
      ? explicitStatusCol
      : hlvIndices.length >= 2
        ? hlvIndices[1]
        : 7

  const results: ParsedLegacyMemberCheckin[] = []

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]
    const memberCode = (colMemberCode >= 0 ? row[colMemberCode] : row[1] ?? '').trim().toUpperCase()
    if (!memberCode) continue

    const rawCode = (colCheckinCode >= 0 ? row[colCheckinCode] : row[0] ?? '').trim()
    const checkinCode = rawCode || `CI-IMP-${String(i).padStart(4, '0')}`

    const dateRaw = colDate >= 0 ? row[colDate] : ''
    const checkinDate = parseVietnameseDate(dateRaw)
    if (!checkinDate) {
      warnings.push(`CHECK_IN dòng ${i + 1} (${checkinCode}): Ngày "${dateRaw}" không hợp lệ, đã bỏ qua.`)
      continue
    }

    const timeRaw = colTime >= 0 ? row[colTime] : ''
    const arrivalTime = normalizeArrivalTime(timeRaw)
    const timeSlot = mapTimeToFixedSlot(timeRaw)

    const coachName = (row[colCoach] ?? '').trim() || 'HLV Việt'
    const status = parseMemberCheckinStatus(row[colStatus])
    const serviceContent = (colContent >= 0 ? row[colContent] : '') || 'Tập luyện hội viên'
    const notes = colNote >= 0 && row[colNote] ? row[colNote].trim() : null

    results.push({
      checkinCode,
      memberCode,
      checkinDate,
      timeSlot,
      arrivalTime,
      serviceContent,
      coachName,
      status,
      notes
    })
  }

  return results
}

export function parseTrialCsv(rawCsv: string, warnings: string[]): ParsedLegacyTrialCheckin[] {
  const matrix = parseCsvMatrix(rawCsv)
  if (matrix.length < 2) return []

  const headers = matrix[0].map(normalizeHeader)
  const findCol = (...patterns: string[]): number =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)))

  const colTrialCode = findCol('ma trial', 'ma check', 'trial_code', 'ma tr')
  const colBookingCode = findCol('ma booking', 'nguon', 'booking')
  const colName = findCol('ten khach', 'ho ten', 'ho va ten', 'khach hang', 'customer')
  const colPhone = findCol('sdt', 'so dien thoai', 'dien thoai', 'phone')
  const colDate = findCol('ngay', 'date')
  const colTime = findCol('gio', 'khung gio', 'time')
  const colCoach = findCol('hlv', 'coach', 'phu trach')
  const colStatus = findCol('trang thai', 'xac nhan', 'tinh trang', 'status')
  const colNote = findCol('danh gia', 'ghi chu', 'note')

  const results: ParsedLegacyTrialCheckin[] = []

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]
    const customerName = (colName >= 0 ? row[colName] : row[2] ?? '').trim()
    if (!customerName) continue

    const rawCode = (colTrialCode >= 0 ? row[colTrialCode] : row[0] ?? '').trim()
    const trialCode = rawCode || `TR-CI-IMP-${String(i).padStart(4, '0')}`

    const dateRaw = colDate >= 0 ? row[colDate] : ''
    const checkinDate = parseVietnameseDate(dateRaw)
    if (!checkinDate) {
      warnings.push(`TRIAL dòng ${i + 1} (${trialCode}): Ngày "${dateRaw}" không hợp lệ, đã bỏ qua.`)
      continue
    }

    const timeRaw = colTime >= 0 ? row[colTime] : ''
    const arrivalTime = normalizeArrivalTime(timeRaw)
    const timeSlot = mapTimeToFixedSlot(timeRaw)

    results.push({
      trialCode,
      bookingCode: (colBookingCode >= 0 ? row[colBookingCode] : '') || 'Vãng lai',
      customerName,
      phone: colPhone >= 0 && row[colPhone] ? row[colPhone].trim() : null,
      checkinDate,
      timeSlot,
      arrivalTime,
      coachName: (colCoach >= 0 ? row[colCoach] : '') || 'HLV Việt',
      status: parseTrialStatus(colStatus >= 0 ? row[colStatus] : undefined),
      evaluationNote: colNote >= 0 && row[colNote] ? row[colNote].trim() : null
    })
  }

  return results
}

export function previewLegacyCsvImport(files: LegacyCsvFilesPayload): LegacyCsvPreviewResult {
  const warnings: string[] = []
  const ttkh = files.ttkhCsv
    ? parseTtkhCsv(files.ttkhCsv, warnings)
    : { members: [], packages: [], deduplicatedCount: 0 }
  const memberCheckins = files.checkinCsv ? parseCheckinCsv(files.checkinCsv, warnings) : []
  const trialCheckins = files.trialCsv ? parseTrialCsv(files.trialCsv, warnings) : []

  return {
    members: ttkh.members,
    packages: ttkh.packages,
    memberCheckins,
    trialCheckins,
    deduplicatedMemberRows: ttkh.deduplicatedCount,
    warnings
  }
}

export async function commitLegacyCsvImport(options: {
  client: SupabaseClient
  preview: LegacyCsvPreviewResult
  isAdmin: boolean
  importedById?: string
  importedByName?: string
}): Promise<LegacyCsvCommitResult> {
  const { client, preview, isAdmin, importedById, importedByName } = options
  if (!isAdmin) {
    return {
      success: false,
      importedMembers: 0,
      importedPackages: 0,
      importedMemberCheckins: 0,
      importedTrialCheckins: 0,
      warnings: [],
      errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền nhập dữ liệu CSV cũ.'
    }
  }

  const warnings = [...preview.warnings]
  let importedMembers = 0
  let importedPackages = 0
  let importedMemberCheckins = 0
  let importedTrialCheckins = 0

  try {
    // 1. Upsert unique members in chunks of 100
    for (let i = 0; i < preview.members.length; i += 100) {
      const chunk = preview.members.slice(i, i + 100).map((m) => ({
        member_code: m.memberCode,
        full_name: m.fullName,
        phone: m.phone,
        dob: m.dob,
        notes: m.notes
      }))
      const { error } = await client
        .from('members')
        .upsert(chunk, { onConflict: 'member_code' })
      if (error) throw new Error(`Lỗi nhập bảng members: ${error.message}`)
      importedMembers += chunk.length
    }

    // Fetch member_code -> id map
    const { data: allMembers, error: fetchMembersErr } = await client
      .from('members')
      .select('id, member_code')
    if (fetchMembersErr) throw new Error(`Lỗi đọc danh sách hội viên: ${fetchMembersErr.message}`)

    const memberIdByCode = new Map<string, string>()
    for (const m of allMembers ?? []) {
      memberIdByCode.set(String(m.member_code).toUpperCase(), String(m.id))
    }

    // 2. Insert packages (skip duplicates by member_id + package_type + start_date)
    if (preview.packages.length > 0) {
      const { data: existingPkgs } = await client
        .from('member_packages')
        .select('id, member_id, package_type, start_date')

      const existingKeys = new Set(
        (existingPkgs ?? []).map(
          (p) => `${p.member_id}|${String(p.package_type).toLowerCase()}|${p.start_date}`
        )
      )

      const newPackages = preview.packages
        .map((pkg) => {
          const memberId = memberIdByCode.get(pkg.memberCode.toUpperCase())
          if (!memberId) {
            warnings.push(`Không tìm thấy Mã KH ${pkg.memberCode} khi nhập gói "${pkg.packageType}".`)
            return null
          }
          const key = `${memberId}|${pkg.packageType.toLowerCase()}|${pkg.startDate}`
          if (existingKeys.has(key)) return null
          existingKeys.add(key)
          return {
            member_id: memberId,
            service_type: pkg.serviceType,
            package_type: pkg.packageType,
            is_unlimited: pkg.isUnlimited,
            total_sessions: pkg.totalSessions,
            sessions_used: pkg.sessionsUsed,
            start_date: pkg.startDate,
            end_date: pkg.endDate,
            pause_days: pkg.pauseDays,
            status: pkg.status,
            coach_name: pkg.coachName,
            notes: pkg.notes
          }
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)

      for (let i = 0; i < newPackages.length; i += 100) {
        const chunk = newPackages.slice(i, i + 100)
        const { error } = await client.from('member_packages').insert(chunk)
        if (error) throw new Error(`Lỗi nhập bảng member_packages: ${error.message}`)
        importedPackages += chunk.length
      }
    }

    // Build latest package per member_id for linking check-ins
    const { data: allPkgs } = await client
      .from('member_packages')
      .select('id, member_id, start_date')
      .order('start_date', { ascending: false })

    const latestPkgByMemberId = new Map<string, string>()
    for (const p of allPkgs ?? []) {
      const mid = String(p.member_id)
      if (!latestPkgByMemberId.has(mid)) {
        latestPkgByMemberId.set(mid, String(p.id))
      }
    }

    // 3. Upsert member_checkins by checkin_code
    const validCheckins = preview.memberCheckins
      .map((c) => {
        const memberId = memberIdByCode.get(c.memberCode.toUpperCase())
        if (!memberId) {
          warnings.push(
            `CHECK_IN ${c.checkinCode}: Không tìm thấy Mã KH "${c.memberCode}" trong hệ thống, đã bỏ qua.`
          )
          return null
        }
        return {
          checkin_code: c.checkinCode,
          member_id: memberId,
          package_id: latestPkgByMemberId.get(memberId) ?? null,
          checkin_date: c.checkinDate,
          time_slot: c.timeSlot,
          arrival_time: c.arrivalTime,
          service_content: c.serviceContent,
          coach_name: c.coachName,
          status: c.status,
          notes: c.notes,
          created_by: importedById ?? null,
          created_by_name: importedByName ?? 'Import CSV'
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)

    for (let i = 0; i < validCheckins.length; i += 100) {
      const chunk = validCheckins.slice(i, i + 100)
      const { error } = await client
        .from('member_checkins')
        .upsert(chunk, { onConflict: 'checkin_code' })
      if (error) throw new Error(`Lỗi nhập bảng member_checkins: ${error.message}`)
      importedMemberCheckins += chunk.length
    }

    // 4. Upsert trial_checkins by trial_code
    const validTrials = preview.trialCheckins.map((t) => ({
      trial_code: t.trialCode,
      booking_code: t.bookingCode,
      customer_name: t.customerName,
      phone: t.phone,
      checkin_date: t.checkinDate,
      time_slot: t.timeSlot,
      arrival_time: t.arrivalTime,
      coach_name: t.coachName,
      status: t.status,
      evaluation_note: t.evaluationNote,
      created_by: importedById ?? null,
      created_by_name: importedByName ?? 'Import CSV'
    }))

    for (let i = 0; i < validTrials.length; i += 100) {
      const chunk = validTrials.slice(i, i + 100)
      const { error } = await client
        .from('trial_checkins')
        .upsert(chunk, { onConflict: 'trial_code' })
      if (error) throw new Error(`Lỗi nhập bảng trial_checkins: ${error.message}`)
      importedTrialCheckins += chunk.length
    }

    return {
      success: true,
      importedMembers,
      importedPackages,
      importedMemberCheckins,
      importedTrialCheckins,
      warnings
    }
  } catch (err) {
    return {
      success: false,
      importedMembers,
      importedPackages,
      importedMemberCheckins,
      importedTrialCheckins,
      warnings,
      errorMessage: err instanceof Error ? err.message : String(err)
    }
  }
}
