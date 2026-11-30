import type { SupabaseClient } from '@supabase/supabase-js'
import type { ServiceType } from '@shared/checkin-constants'
import {
  excelSerialToIsoDate,
  isChallengeRevenueOrder,
  normalizeRevenuePackageType,
  toYearMonth,
  type Installment2Status,
  type RefundMethod,
  type RefundPayoutStatus,
  type RefundRewardType,
  type RevenuePaymentMethod,
  type RevenuePaymentPlan
} from '@shared/revenue-helpers'
import type {
  AuthUserProfile,
  ParsedRefundVoucherCsvRow,
  ParsedRevenueOrderCsvRow,
  RevenueCsvCommitResult,
  RevenueCsvImportFilesPayload,
  RevenueCsvPreviewResult
} from '@shared/types'
import { parseCsvMatrix } from './csv-importer'

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function parseBoolCell(raw: string | null | undefined): boolean {
  if (!raw) return false
  const n = normalizeText(raw)
  return n === 'true' || n === '1' || n === 'yes' || n === 'co' || n === 'x' || n === 'pass'
}

export function parseRevenueMoney(raw: string | null | undefined): number {
  if (!raw) return 0
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed === '0') return 0

  // Scientific notation (e.g., 6.2e+06, 1e+06, 3.6e+06)
  if (/^[+-]?\d+(?:\.\d+)?e[+-]?\d+$/i.test(trimmed)) {
    const val = Number(trimmed)
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  }

  const cleaned = trimmed
    .replace(/[₫đ\s]/gi, '')
    .replace(/vn[dđ]/gi, '')
    .trim()
  if (!cleaned) return 0

  // Dot thousands separator (e.g., 6.200.000)
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)) {
    const val = Number(cleaned.replace(/\./g, '').replace(',', '.'))
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  }

  // Comma thousands separator (e.g., 6,200,000 or 6,200,000.00)
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(cleaned)) {
    const val = Number(cleaned.replace(/,/g, ''))
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  }

  const fallback = Number(cleaned.replace(/,/g, ''))
  return Number.isFinite(fallback) && fallback > 0 ? Math.round(fallback) : 0
}

function sanitizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'n/a') return null
  let digits = trimmed.replace(/^['.\s]+/, '').replace(/[\s\-().]/g, '')
  if (digits.startsWith('+84') && digits.length >= 11) {
    digits = '0' + digits.slice(3)
  } else if (digits.startsWith('84') && digits.length === 11) {
    digits = '0' + digits.slice(2)
  }
  if (/^\d{9}$/.test(digits)) {
    digits = '0' + digits
  }
  return digits || null
}

function parseDateFlexible(
  raw: string | null | undefined,
  contextLabel?: string,
  warnings?: string[]
): string | null {
  if (!raw) return null
  const s = raw.trim()
  if (!s || s === '-' || s.toLowerCase() === 'n/a') return null

  // Excel serial number (e.g., 46325 -> 2026-10-30, 46350 -> 2026-11-24)
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    const converted = excelSerialToIsoDate(Number(s))
    if (converted) {
      if (warnings && contextLabel) {
        warnings.push(`${contextLabel}: Đã tự động chuyển ngày Excel (${s}) → ${converted}`)
      }
      return converted
    }
  }

  // ISO YYYY-MM-DD (or with timestamp)
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (isoMatch) {
    const y = Number(isoMatch[1])
    const m = Number(isoMatch[2])
    const d = Number(isoMatch[3])
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    }
  }

  // DD/MM/YYYY or D/M/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (dmyMatch) {
    const a = Number(dmyMatch[1])
    const b = Number(dmyMatch[2])
    const y = Number(dmyMatch[3])
    if (y >= 1900 && y <= 2100) {
      // Standard Vietnamese DD/MM/YYYY; if b > 12 and a <= 12, swap (MM/DD/YYYY)
      const day = b > 12 && a <= 12 ? b : a
      const month = b > 12 && a <= 12 ? a : b
      if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
        return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      }
    }
  }

  return null
}

function sanitizeDob(
  raw: string | null | undefined,
  memberCode: string,
  warnings: string[]
): string | null {
  if (!raw) return null
  const s = raw.trim()
  if (!s || s === '-') return null

  // Google Sheets sometimes parses 4-digit years as 1905-xx-xx serial dates
  if (/^1905[-/]/.test(s)) {
    warnings.push(`${memberCode}: Đã bỏ qua ngày sinh lỗi (${s}).`)
    return null
  }

  // Pure 4-digit birth year (e.g., 1995)
  if (/^(19[3-9]\d|20[0-2]\d)$/.test(s)) {
    return s
  }

  const parsed = parseDateFlexible(s)
  if (parsed) {
    if (parsed.startsWith('1905-')) {
      warnings.push(`${memberCode}: Đã bỏ qua ngày sinh lỗi (${s}).`)
      return null
    }
    return parsed
  }

  return s
}

function normalizeServiceType(raw: string | null | undefined): ServiceType {
  const n = normalizeText(raw ?? '')
  if (n.includes('pt')) return 'PT 1:1'
  return 'MEMBER'
}

function normalizePaymentMethod(raw: string | null | undefined): RevenuePaymentMethod {
  const n = normalizeText(raw ?? '')
  if (n.includes('tien mat') || n === 'tm' || n.includes('cash')) return 'Tiền mặt'
  if (n.includes('khac') || n.includes('other')) return 'Khác'
  return 'Chuyển khoản'
}

function normalizePaymentPlan(
  raw: string | null | undefined,
  installment2Amount: number
): RevenuePaymentPlan {
  const n = normalizeText(raw ?? '')
  if (n.includes('2 dot') || n.includes('chia dot') || n.includes('tra gop')) {
    return 'Thanh toán 2 đợt'
  }
  if (installment2Amount > 0 && !n.includes('du')) {
    return 'Thanh toán 2 đợt'
  }
  return 'Thanh toán đủ'
}

function normalizeInstallment2Status(
  raw: string | null | undefined,
  paymentPlan: RevenuePaymentPlan
): Installment2Status {
  if (paymentPlan !== 'Thanh toán 2 đợt') return 'Không có'
  const n = normalizeText(raw ?? '')
  if (n.includes('da thu') || n.includes('da thanh toan') || n.includes('xong') || n === 'paid') {
    return 'Đã thu'
  }
  if (n.includes('khong co')) return 'Không có'
  return 'Chưa thu'
}

function normalizeRefundRewardType(raw: string | null | undefined): RefundRewardType {
  const n = normalizeText(raw ?? '')
  if (!n || n === 'khong' || n === '-') return 'Không'
  if (n.includes('testi')) return 'TESTI'
  if (n.includes('voucher')) return 'VOUCHER'
  if (n.includes('hoan') || n.includes('refund') || n.includes('tien')) return 'Hoàn tiền'
  return 'Không'
}

function normalizeRefundMethod(raw: string | null | undefined): RefundMethod {
  const n = normalizeText(raw ?? '')
  if (n.includes('testi')) return 'TESTI'
  return 'Hoàn tiền'
}

function normalizePayoutStatus(raw: string | null | undefined): RefundPayoutStatus {
  const n = normalizeText(raw ?? '')
  if (n.includes('da chi') || n.includes('da hoan') || n.includes('hoan thanh') || n === 'paid') {
    return 'Đã chi'
  }
  return 'Chờ chi'
}

function findCol(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const idx = headers.findIndex((h) => h === cand)
    if (idx !== -1) return idx
  }
  for (const cand of candidates) {
    const idx = headers.findIndex((h) => h.includes(cand))
    if (idx !== -1) return idx
  }
  return -1
}

export function parseRevenueOrdersCsv(
  csvText: string,
  warnings: string[]
): ParsedRevenueOrderCsvRow[] {
  const matrix = parseCsvMatrix(csvText)
  if (matrix.length === 0) return []

  // Auto-locate the header row containing "MÃ KHÁCH HÀNG"
  let headerRowIdx = -1
  for (let i = 0; i < Math.min(matrix.length, 25); i++) {
    const normalizedRow = matrix[i].map((c) => normalizeText(c))
    if (
      normalizedRow.some((cell) => cell.includes('ma khach hang') || cell === 'ma kh')
    ) {
      headerRowIdx = i
      break
    }
  }

  if (headerRowIdx === -1) {
    warnings.push('Không tìm thấy dòng tiêu đề chứa cột "MÃ KHÁCH HÀNG" trong file TTKH_TongHop.csv.')
    return []
  }

  const headers = matrix[headerRowIdx].map((c) => normalizeText(c))

  const colSeq = findCol(headers, ['stt'])
  const colCode = findCol(headers, ['ma khach hang', 'ma kh'])
  const colName = findCol(headers, ['ho va ten', 'ho ten', 'ten khach hang', 'ten hv'])
  const colDob = findCol(headers, ['ngay sinh', 'nam sinh', 'dob'])
  const colPhone = findCol(headers, ['sdt', 'so dien thoai', 'dien thoai', 'phone'])
  const colService = findCol(headers, ['dich vu', 'loai dich vu'])
  const colPackage = findCol(headers, ['loai goi', 'goi tap', 'goi dang ky'])
  const colChallenge = findCol(headers, ['challenge'])
  const colListedPrice = findCol(headers, ['gia niem yet', 'don gia', 'hoc phi goc', 'gia goc'])
  const colVoucher = findCol(headers, ['voucher', 'giam gia', 'uu dai'])
  const colFinal = findCol(headers, ['thanh tien', 'thuc thu', 'tong tien', 'doanh thu'])
  const colPayDate = findCol(headers, ['ngay thanh toan', 'ngay tt', 'ngay dong tien'])
  const colDataMonth = findCol(headers, ['thang du lieu', 'thang ghi nhan', 'thang'])
  const colStart = findCol(headers, ['ngay bat dau', 'bat dau', 'start'])
  const colEnd = findCol(headers, ['ngay ket thuc', 'ket thuc', 'end'])
  const colPause = findCol(headers, ['bao luu', 'so ngay bao luu'])
  const colPass = findCol(headers, ['pass'])
  const colBack = findCol(headers, ['back'])
  const colRewardType = findCol(headers, ['hinh thuc', 'hinh thuc hoan'])
  const colCoach = findCol(headers, ['hlv', 'coach', 'huan luyen vien'])
  const colNotes = findCol(headers, ['ghi chu', 'note'])

  // Installment columns (C21..C26)
  const colMethod = findCol(headers, ['phuong thuc', 'hinh thuc thanh toan', 'pttt'])
  const colPlan = findCol(headers, ['tien do', 'ke hoach thanh toan', 'thanh toan'])
  const colInst1 = findCol(headers, ['tien dot 1', 'dot 1'])
  const colInst2 = findCol(headers, ['tien dot 2', 'dot 2'])
  const colInst2Due = findCol(headers, ['han dot 2', 'ngay hen dot 2'])
  const colInst2Paid = findCol(headers, ['ngay thu dot 2', 'ngay dong dot 2'])
  const colInst2Status = findCol(headers, ['trang thai dot 2', 'tinh trang dot 2'])

  const results: ParsedRevenueOrderCsvRow[] = []

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r]
    const get = (idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '')

    const rawCode = get(colCode)
    const rawName = get(colName)

    // Skip trailing empty template rows (where memberCode is empty and only FALSE booleans exist)
    if (!rawCode) continue
    const normCode = normalizeText(rawCode)
    if (
      normCode.startsWith('tong') ||
      normCode.includes('ma khach hang') ||
      normCode === 'false' ||
      normCode === 'true'
    ) {
      continue
    }

    const memberCode = rawCode.toUpperCase()
    const memberName = rawName || memberCode
    const rawSeq = get(colSeq)
    const orderSeq = /^\d+$/.test(rawSeq) ? Number(rawSeq) : null

    const serviceType = normalizeServiceType(get(colService))
    const rawPkg = get(colPackage)
    const packageType = normalizeRevenuePackageType(rawPkg) || rawPkg || 'Challenge'
    const isChallenge =
      isChallengeRevenueOrder({ packageType }) ||
      (colChallenge !== -1 && parseBoolCell(get(colChallenge)) && !rawPkg)

    const listedPrice = parseRevenueMoney(get(colListedPrice))
    const voucherAmount = parseRevenueMoney(get(colVoucher))
    let finalAmount = parseRevenueMoney(get(colFinal))
    if (finalAmount === 0 && listedPrice > 0 && voucherAmount === 0 && !get(colFinal)) {
      finalAmount = listedPrice
    }

    const paymentDate = parseDateFlexible(get(colPayDate), `${memberCode} (Ngày TT)`, warnings)
    const startDate = parseDateFlexible(get(colStart), `${memberCode} (Ngày BĐ)`, warnings)
    const endDate = parseDateFlexible(get(colEnd), `${memberCode} (Ngày KT)`, warnings)
    const dob = sanitizeDob(get(colDob), memberCode, warnings)
    const phone = sanitizePhone(get(colPhone))

    const rawDataMonth = get(colDataMonth)
    const dataMonth =
      toYearMonth(rawDataMonth) ||
      (paymentDate ? paymentDate.slice(0, 7) : '') ||
      (startDate ? startDate.slice(0, 7) : '') ||
      '2026-07'

    const rawPause = get(colPause)
    const pauseDays = /^\d+$/.test(rawPause) ? Number(rawPause) : 0

    const paymentMethod = normalizePaymentMethod(get(colMethod))
    const installment1Amount = parseRevenueMoney(get(colInst1))
    const installment2Amount = parseRevenueMoney(get(colInst2))
    const paymentPlan = normalizePaymentPlan(get(colPlan), installment2Amount)
    const installment2DueDate = parseDateFlexible(
      get(colInst2Due),
      `${memberCode} (Hạn Đợt 2)`,
      warnings
    )
    const installment2PaidDate = parseDateFlexible(
      get(colInst2Paid),
      `${memberCode} (Ngày thu Đợt 2)`,
      warnings
    )
    const installment2Status = normalizeInstallment2Status(get(colInst2Status), paymentPlan)

    const challengePassed = colPass !== -1 ? parseBoolCell(get(colPass)) : false
    const challengeBack = colBack !== -1 ? parseBoolCell(get(colBack)) : false
    const refundRewardType = normalizeRefundRewardType(get(colRewardType))
    const coachName = get(colCoach) || null
    const notes = get(colNotes) || null

    results.push({
      orderSeq,
      memberCode,
      memberName,
      dob,
      phone,
      serviceType,
      packageType,
      isChallenge,
      listedPrice: listedPrice || finalAmount + voucherAmount,
      voucherAmount,
      finalAmount,
      paymentDate,
      dataMonth,
      startDate,
      endDate,
      pauseDays,
      paymentMethod,
      paymentPlan,
      installment1Amount:
        paymentPlan === 'Thanh toán 2 đợt'
          ? installment1Amount || Math.max(0, finalAmount - installment2Amount)
          : finalAmount,
      installment2Amount: paymentPlan === 'Thanh toán 2 đợt' ? installment2Amount : 0,
      installment2DueDate,
      installment2PaidDate,
      installment2Status,
      challengePassed,
      challengeBack,
      refundRewardType,
      coachName,
      notes
    })
  }

  return results
}

export function parseRefundVouchersCsv(
  csvText: string,
  warnings: string[]
): ParsedRefundVoucherCsvRow[] {
  const matrix = parseCsvMatrix(csvText)
  if (matrix.length === 0) return []

  // Locate header row containing "MÃ PHIẾU" or "PC-"
  let headerRowIdx = -1
  for (let i = 0; i < Math.min(matrix.length, 25); i++) {
    const normalizedRow = matrix[i].map((c) => normalizeText(c))
    if (
      normalizedRow.some(
        (cell) =>
          cell.includes('ma phieu') ||
          cell.includes('so phieu') ||
          cell.includes('ma khach hang')
      )
    ) {
      headerRowIdx = i
      break
    }
  }

  const headers =
    headerRowIdx >= 0 ? matrix[headerRowIdx].map((c) => normalizeText(c)) : []

  const colVoucherCode =
    headerRowIdx >= 0 ? findCol(headers, ['ma phieu', 'so phieu', 'phieu chi']) : 0
  const colEnrollMonth =
    headerRowIdx >= 0 ? findCol(headers, ['thang du lieu', 'thang dk', 'ky dk']) : 1
  const colMemberCode =
    headerRowIdx >= 0 ? findCol(headers, ['ma khach hang', 'ma kh']) : 2
  const colMemberName =
    headerRowIdx >= 0 ? findCol(headers, ['ho va ten', 'ho ten', 'ten khach hang']) : 3
  const colPhone =
    headerRowIdx >= 0 ? findCol(headers, ['sdt', 'so dien thoai', 'dien thoai']) : 4
  const colService =
    headerRowIdx >= 0 ? findCol(headers, ['dich vu', 'loai dich vu']) : 5
  const colAmount =
    headerRowIdx >= 0 ? findCol(headers, ['so tien hoan', 'so tien', 'tien hoan']) : 6
  const colMethod =
    headerRowIdx >= 0 ? findCol(headers, ['hinh thuc', 'loai hoan']) : 7
  const colStatus =
    headerRowIdx >= 0 ? findCol(headers, ['trang thai chi', 'trang thai']) : 8
  const colRefundDate =
    headerRowIdx >= 0 ? findCol(headers, ['ngay hoan', 'ngay chi']) : 9
  const colRefundMonth =
    headerRowIdx >= 0 ? findCol(headers, ['thang hoan tien', 'thang hoan', 'thang chi']) : 10
  const colNotes =
    headerRowIdx >= 0 ? findCol(headers, ['ghi chu', 'note']) : 11

  const results: ParsedRefundVoucherCsvRow[] = []
  const seenCodes = new Set<string>()
  const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 0

  for (let r = startRow; r < matrix.length; r++) {
    const row = matrix[r]
    const get = (idx: number): string => (idx >= 0 && idx < row.length ? row[idx].trim() : '')

    // Stop or skip if we hit the trailing monthly summary block ("THÁNG | SỐ PHIẾU CHI...")
    const rawCode = get(colVoucherCode >= 0 ? colVoucherCode : 0)
    if (!/^PC-\d+/i.test(rawCode)) {
      continue
    }

    const voucherCode = rawCode.toUpperCase()
    if (seenCodes.has(voucherCode)) {
      warnings.push(`${voucherCode}: Bỏ qua dòng trùng mã phiếu trong file CSV.`)
      continue
    }
    seenCodes.add(voucherCode)

    const enrollmentMonth = toYearMonth(get(colEnrollMonth)) || '2026-07'
    const memberCode = get(colMemberCode).toUpperCase() || voucherCode
    const memberName = get(colMemberName) || memberCode
    const phone = sanitizePhone(get(colPhone))
    const serviceType = normalizeServiceType(get(colService))
    const refundAmount = parseRevenueMoney(get(colAmount)) || 1_000_000
    const refundMethod = normalizeRefundMethod(get(colMethod))
    const payoutStatus = normalizePayoutStatus(get(colStatus))
    const refundDate = parseDateFlexible(
      get(colRefundDate),
      `${voucherCode} (Ngày hoàn)`,
      warnings
    )
    const rawRefundMonth = get(colRefundMonth)
    const refundMonth =
      toYearMonth(rawRefundMonth) || (refundDate ? refundDate.slice(0, 7) : null)
    const notes = get(colNotes) || null

    results.push({
      voucherCode,
      enrollmentMonth,
      memberCode,
      memberName,
      phone,
      serviceType,
      refundAmount,
      refundMethod,
      payoutStatus,
      refundDate,
      refundMonth,
      notes
    })
  }

  return results
}

export function previewRevenueCsvImport(
  files: RevenueCsvImportFilesPayload
): RevenueCsvPreviewResult {
  const warnings: string[] = []
  const orders = files.ordersCsv?.trim()
    ? parseRevenueOrdersCsv(files.ordersCsv, warnings)
    : []
  const refunds = files.refundsCsv?.trim()
    ? parseRefundVouchersCsv(files.refundsCsv, warnings)
    : []

  if (orders.length === 0 && refunds.length === 0) {
    warnings.push('Không tìm thấy dòng dữ liệu hợp lệ nào trong các file CSV đã chọn.')
  }

  return {
    orders,
    refunds,
    warnings
  }
}

export async function commitRevenueCsvImport(
  client: SupabaseClient,
  preview: RevenueCsvPreviewResult,
  currentUser: AuthUserProfile | null
): Promise<RevenueCsvCommitResult> {
  const warnings = [...preview.warnings]
  let importedOrders = 0
  let importedRefunds = 0
  let linkedMembers = 0

  // 1. Fetch existing members map (member_code -> id) for soft-linking
  const memberIdByCode = new Map<string, string>()
  if (preview.orders.length > 0) {
    const { data: membersData } = await client
      .from('members')
      .select('id, member_code')
      .limit(5000)

    if (membersData) {
      for (const m of membersData as Array<{ id: string; member_code: string }>) {
        if (m.member_code) {
          memberIdByCode.set(m.member_code.trim().toUpperCase(), m.id)
        }
      }
    }
  }

  // 2. Insert revenue orders in chunks of 100
  if (preview.orders.length > 0) {
    const rows = preview.orders.map((o) => {
      const matchedMemberId = memberIdByCode.get(o.memberCode.trim().toUpperCase()) ?? null
      if (matchedMemberId) linkedMembers += 1
      return {
        order_seq: o.orderSeq,
        member_id: matchedMemberId,
        member_code: o.memberCode,
        member_name: o.memberName,
        dob: o.dob,
        phone: o.phone,
        service_type: o.serviceType,
        package_type: o.packageType,
        is_challenge: o.isChallenge,
        listed_price: o.listedPrice,
        voucher_amount: o.voucherAmount,
        final_amount: o.finalAmount,
        payment_date: o.paymentDate,
        data_month: o.dataMonth,
        start_date: o.startDate,
        end_date: o.endDate,
        pause_days: o.pauseDays,
        payment_method: o.paymentMethod,
        payment_plan: o.paymentPlan,
        installment1_amount: o.installment1Amount,
        installment2_amount: o.installment2Amount,
        installment2_due_date: o.installment2DueDate,
        installment2_paid_date: o.installment2PaidDate,
        installment2_status: o.installment2Status,
        challenge_passed: o.challengePassed,
        challenge_back: o.challengeBack,
        refund_reward_type: o.refundRewardType,
        coach_name: o.coachName,
        notes: o.notes,
        created_by: currentUser?.id ?? null
      }
    })

    for (let i = 0; i < rows.length; i += 100) {
      const chunk = rows.slice(i, i + 100)
      const { error } = await client.from('revenue_orders').insert(chunk)
      if (error) {
        return {
          success: false,
          importedOrders,
          importedRefunds,
          linkedMembers,
          warnings,
          errorMessage: `Lỗi khi nhập đơn học viên (dòng ${i + 1}): ${error.message}`
        }
      }
      importedOrders += chunk.length
    }
  }

  // 3. Upsert refund vouchers cleanly by voucher_code (no duplicate PC-xxx on re-import)
  if (preview.refunds.length > 0) {
    const voucherRows = preview.refunds.map((v) => ({
      voucher_code: v.voucherCode,
      enrollment_month: v.enrollmentMonth,
      member_code: v.memberCode,
      member_name: v.memberName,
      phone: v.phone,
      service_type: v.serviceType,
      refund_amount: v.refundAmount,
      refund_method: v.refundMethod,
      payout_status: v.payoutStatus,
      refund_date: v.refundDate,
      refund_month: v.refundMonth,
      notes: v.notes,
      created_by: currentUser?.id ?? null
    }))

    for (let i = 0; i < voucherRows.length; i += 100) {
      const chunk = voucherRows.slice(i, i + 100)
      const { error } = await client
        .from('refund_vouchers')
        .upsert(chunk, { onConflict: 'voucher_code' })
      if (error) {
        return {
          success: false,
          importedOrders,
          importedRefunds,
          linkedMembers,
          warnings,
          errorMessage: `Lỗi khi nhập phiếu chi hoàn tiền (dòng ${i + 1}): ${error.message}`
        }
      }
      importedRefunds += chunk.length
    }
  }

  return {
    success: true,
    importedOrders,
    importedRefunds,
    linkedMembers,
    warnings
  }
}
