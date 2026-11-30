import type { SupabaseClient } from '@supabase/supabase-js'
import {
  normalizeAttendanceCode,
  parseYearMonth,
  type EmployeeGender
} from '@shared/payroll-helpers'
import type {
  AuthUserProfile,
  ParsedAttendanceCsvRow,
  ParsedEmployeeCsvRow,
  ParsedPayrollAdjustmentCsvRow,
  PayrollCsvCommitResult,
  PayrollCsvImportFilesPayload,
  PayrollCsvPreviewResult
} from '@shared/types'
import { parseCsvMatrix } from './csv-importer'

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function normalizeHeaderSegment(raw: string): string {
  // Handle slash-prefixed or multi-line Google Sheet headers like "THÔNG TIN CƠ BẢN/Mã NV"
  const parts = raw
    .split(/[\/\r\n]+/)
    .map((p) => normalizeText(p))
    .filter(Boolean)
  return parts.join(' / ')
}

export function sanitizeVietnamesePhone(raw: string | null | undefined): {
  phone: string | null
  cleaned: boolean
} {
  if (!raw) return { phone: null, cleaned: false }
  const original = raw.trim()
  if (!original || original === '-' || original.toLowerCase() === 'n/a') {
    return { phone: null, cleaned: false }
  }

  // Strip leading dots/apostrophes, spaces, hyphens, parentheses
  let cleanedStr = original.replace(/^['.\s]+/, '').replace(/[\s\-().]/g, '')

  // Convert +84 or 84 prefix to 0
  if (cleanedStr.startsWith('+84') && cleanedStr.length >= 11) {
    cleanedStr = '0' + cleanedStr.slice(3)
  } else if (cleanedStr.startsWith('84') && cleanedStr.length === 11) {
    cleanedStr = '0' + cleanedStr.slice(2)
  }

  // Prepend leading 0 to 9-digit Vietnam numbers (e.g. 919424340 -> 0919424340)
  if (/^\d{9}$/.test(cleanedStr)) {
    cleanedStr = '0' + cleanedStr
  }

  if (!cleanedStr) return { phone: null, cleaned: false }
  return {
    phone: cleanedStr,
    cleaned: cleanedStr !== original
  }
}

export function parsePayrollNumber(raw: string | null | undefined): number {
  if (!raw) return 0
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed === '0') return 0

  // Scientific notation (e.g. 5.5e+06, 1e+07)
  if (/^[+-]?\d+(?:\.\d+)?e[+-]?\d+$/i.test(trimmed)) {
    const val = Number(trimmed)
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  }

  // Strip currency symbols and spaces
  const cleaned = trimmed
    .replace(/[₫đ\s]/gi, '')
    .replace(/vn[dđ]/gi, '')
    .trim()

  if (!cleaned) return 0

  // Check if thousands-separated with dots (e.g. 5.500.000 or 50.000)
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.')
    const val = Number(normalized)
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  }

  // Check if thousands-separated with commas (e.g. 5,500,000 or 50,000.00)
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/,/g, '')
    const val = Number(normalized)
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  }

  // Fallback plain number
  const fallback = Number(cleaned.replace(/,/g, ''))
  return Number.isFinite(fallback) && fallback > 0 ? Math.round(fallback) : 0
}

function normalizeGender(raw: string | null | undefined): EmployeeGender | null {
  if (!raw) return null
  const n = normalizeText(raw)
  if (!n) return null
  if (n === 'nam' || n === 'm' || n === 'male') return 'Nam'
  if (n === 'nu' || n === 'f' || n === 'female') return 'Nữ'
  if (n === 'khac' || n === 'other') return 'Khác'
  return null
}

function isSummaryOrFooterRow(empCode: string, fullName: string): boolean {
  const combined = normalizeText(`${empCode} ${fullName}`)
  if (!combined) return true
  if (
    combined.includes('tong cong') ||
    combined.includes('tong luong') ||
    combined.startsWith('tong ') ||
    combined === 'tong'
  ) {
    return true
  }
  return false
}

function normalizeEmpCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '')
}

function isEmpCodeLike(raw: string): boolean {
  return /^NV\d+(?:[-_]\d+)?$/i.test(raw.trim())
}

/**
 * Parses `Thông_tin_nhân_sự.csv` supporting single-row, slash-prefixed, or stacked headers.
 */
export function parseEmployeesCsv(rawCsv: string): {
  employees: ParsedEmployeeCsvRow[]
  warnings: string[]
} {
  const matrix = parseCsvMatrix(rawCsv)
  const warnings: string[] = []
  if (matrix.length < 2) {
    return { employees: [], warnings: ['File Thông tin nhân sự trống hoặc không hợp lệ.'] }
  }

  // Find the header row containing "ma nv" and "ho va ten" (or "ho ten")
  let headerRowIdx = -1
  for (let i = 0; i < Math.min(matrix.length, 6); i++) {
    const normRow = matrix[i].map(normalizeHeaderSegment)
    const hasCode = normRow.some((h) => h.includes('ma nv') || h === 'ma')
    const hasName = normRow.some((h) => h.includes('ho va ten') || h.includes('ho ten'))
    if (hasCode && hasName) {
      headerRowIdx = i
      break
    }
  }

  if (headerRowIdx === -1) {
    warnings.push('Không tìm thấy dòng tiêu đề (Mã NV / Họ và Tên) trong file Thông tin nhân sự.')
    return { employees: [], warnings }
  }

  const headers = matrix[headerRowIdx].map(normalizeHeaderSegment)
  const findCol = (predicates: Array<(h: string) => boolean>): number => {
    for (const pred of predicates) {
      const idx = headers.findIndex(pred)
      if (idx !== -1) return idx
    }
    return -1
  }

  const colEmpCode = findCol([(h) => h.includes('ma nv'), (h) => h === 'ma'])
  const colFullName = findCol([(h) => h.includes('ho va ten'), (h) => h.includes('ho ten')])
  const colDob = findCol([(h) => h.includes('nam sinh'), (h) => h.includes('ngay sinh'), (h) => h.includes('dob')])
  const colGender = findCol([(h) => h.includes('gioi tinh')])
  const colPhone = findCol([(h) => h.includes('sdt'), (h) => h.includes('dien thoai'), (h) => h.includes('phone')])
  const colAddress = findCol([(h) => h.includes('dia chi'), (h) => h.includes('que quan')])
  const colPosition = findCol([(h) => h.includes('vi tri'), (h) => h.includes('chuc vu')])
  const colBaseSalary = findCol([
    (h) => h.includes('luong thang'),
    (h) => h.includes('luong co ban'),
    (h) => h.includes('luong thoa thuan')
  ])
  const colHourlyRate = findCol([(h) => h.includes('luong gio'), (h) => h.includes('theo gio')])
  const colBankName = findCol([
    (h) => h.includes('ten ngan hang'),
    (h) => h.includes('ngan hang') && !h.includes('so tai khoan') && !h.includes('stk') && !h.includes('chu tai khoan') && !h.includes('ten tk')
  ])
  const colBankAccount = findCol([
    (h) => h.includes('so tai khoan'),
    (h) => h.includes('so tk'),
    (h) => h.includes('stk')
  ])
  const colBankHolder = findCol([
    (h) => h.includes('chu tai khoan'),
    (h) => h.includes('ten chu tk'),
    (h) => h.includes('ten tai khoan'),
    (h) => h.includes('ten tk')
  ])
  const colNotes = findCol([(h) => h.includes('ghi chu'), (h) => h.includes('note')])

  const employees: ParsedEmployeeCsvRow[] = []
  const seenCodes = new Set<string>()

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r]
    const rawCode = colEmpCode >= 0 ? (row[colEmpCode] ?? '').trim() : ''
    const rawName = colFullName >= 0 ? (row[colFullName] ?? '').trim() : ''

    if (!rawCode || !rawName) continue
    if (isSummaryOrFooterRow(rawCode, rawName)) continue

    const empCode = normalizeEmpCode(rawCode)
    if (seenCodes.has(empCode)) {
      warnings.push(`Trùng mã nhân sự ${empCode} (${rawName}) — giữ dòng đầu tiên.`)
      continue
    }
    seenCodes.add(empCode)

    const rawPhone = colPhone >= 0 ? row[colPhone] : ''
    const { phone, cleaned } = sanitizeVietnamesePhone(rawPhone)
    if (cleaned && phone) {
      warnings.push(`Chuẩn hóa SĐT ${empCode} (${rawName}): "${rawPhone}" → "${phone}"`)
    }

    const dob = colDob >= 0 ? (row[colDob] ?? '').trim() || null : null
    const gender = colGender >= 0 ? normalizeGender(row[colGender]) : null
    const address = colAddress >= 0 ? (row[colAddress] ?? '').trim() || null : null
    const position = (colPosition >= 0 ? (row[colPosition] ?? '').trim() : '') || 'Coach'
    const baseSalary = colBaseSalary >= 0 ? parsePayrollNumber(row[colBaseSalary]) : 0
    const hourlyRate = colHourlyRate >= 0 ? parsePayrollNumber(row[colHourlyRate]) : 0
    const bankName = colBankName >= 0 ? (row[colBankName] ?? '').trim() || null : null
    const bankAccount =
      colBankAccount >= 0
        ? (row[colBankAccount] ?? '').trim().replace(/^['.\s]+/, '') || null
        : null
    const bankHolder = colBankHolder >= 0 ? (row[colBankHolder] ?? '').trim() || null : null
    const notes = colNotes >= 0 ? (row[colNotes] ?? '').trim() || null : null

    employees.push({
      empCode,
      fullName: rawName,
      dob,
      gender,
      phone,
      address,
      position,
      baseSalary,
      hourlyRate,
      bankName,
      bankAccount,
      bankHolder,
      isActive: true,
      displayOrder: employees.length + 1,
      notes
    })
  }

  return { employees, warnings }
}

function extractDayNumberFromHeader(cell: string): number | null {
  const trimmed = cell.trim()
  if (!trimmed) return null

  // Pure number 1..31
  if (/^\d{1,2}$/.test(trimmed)) {
    const n = Number(trimmed)
    return n >= 1 && n <= 31 ? n : null
  }

  // "Ngày 1", "N1", "1/10", "01/10/2026"
  const ngayMatch = trimmed.match(/^(?:ng[aà]y\s*)?(\d{1,2})(?:[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)?$/i)
  if (ngayMatch) {
    const n = Number(ngayMatch[1])
    return n >= 1 && n <= 31 ? n : null
  }

  return null
}

/**
 * Parses monthly attendance CSV (`Tháng_6.csv`..`Tháng_12.csv`).
 * Auto-detects horizontal grid (rows = employees, cols = days 1..31)
 * AND transposed grid (rows = days 1..31, cols = NV001..NV015).
 */
export function parseAttendanceCsv(
  rawCsv: string,
  yearMonth: string
): {
  records: ParsedAttendanceCsvRow[]
  layout: 'horizontal' | 'transposed' | 'unknown'
  warnings: string[]
} {
  const matrix = parseCsvMatrix(rawCsv)
  const warnings: string[] = []
  if (matrix.length < 2) {
    return {
      records: [],
      layout: 'unknown',
      warnings: ['File Bảng chấm công trống hoặc không hợp lệ.']
    }
  }

  const { year, month } = parseYearMonth(yearMonth)
  const daysInMonth = new Date(year, month, 0).getDate()
  const ymPrefix = `${year}-${String(month).padStart(2, '0')}`

  // 1. Try Horizontal detection: find a row with "Mã NV" AND >= 10 day columns (1..31)
  let horizontalHeaderIdx = -1
  let empCodeCol = -1
  let dayCols: Array<{ colIdx: number; day: number }> = []

  for (let i = 0; i < Math.min(matrix.length, 8); i++) {
    const row = matrix[i]
    const normRow = row.map(normalizeHeaderSegment)
    const codeIdx = normRow.findIndex((h) => h.includes('ma nv') || h === 'ma')
    const foundDays: Array<{ colIdx: number; day: number }> = []

    for (let c = 0; c < row.length; c++) {
      if (c === codeIdx) continue
      const normH = normRow[c]
      if (normH.includes('tong') || normH.includes('cong') || normH.includes('luong')) continue
      const d = extractDayNumberFromHeader(row[c])
      if (d !== null) {
        foundDays.push({ colIdx: c, day: d })
      }
    }

    if (codeIdx !== -1 && foundDays.length >= 10) {
      horizontalHeaderIdx = i
      empCodeCol = codeIdx
      dayCols = foundDays
      break
    }
  }

  if (horizontalHeaderIdx !== -1) {
    const records: ParsedAttendanceCsvRow[] = []
    const dedup = new Set<string>()

    for (let r = horizontalHeaderIdx + 1; r < matrix.length; r++) {
      const row = matrix[r]
      const rawCode = (row[empCodeCol] ?? '').trim()
      if (!rawCode || !isEmpCodeLike(rawCode)) continue
      const empCode = normalizeEmpCode(rawCode)

      for (const { colIdx, day } of dayCols) {
        if (day > daysInMonth) continue
        const rawCell = row[colIdx]
        const code = normalizeAttendanceCode(rawCell)
        if (!code) continue
        const workDate = `${ymPrefix}-${String(day).padStart(2, '0')}`
        const key = `${empCode}|${workDate}`
        if (dedup.has(key)) continue
        dedup.add(key)
        records.push({ empCode, workDate, code })
      }
    }

    return { records, layout: 'horizontal', warnings }
  }

  // 2. Try Transposed detection (Tháng 6 format): header row contains >= 2 NVxxx codes across columns
  let transposedHeaderIdx = -1
  let empCols: Array<{ colIdx: number; empCode: string }> = []

  for (let i = 0; i < Math.min(matrix.length, 8); i++) {
    const row = matrix[i]
    const foundEmps: Array<{ colIdx: number; empCode: string }> = []
    for (let c = 0; c < row.length; c++) {
      const cell = row[c].trim()
      if (isEmpCodeLike(cell)) {
        foundEmps.push({ colIdx: c, empCode: normalizeEmpCode(cell) })
      }
    }
    if (foundEmps.length >= 2) {
      transposedHeaderIdx = i
      empCols = foundEmps
      break
    }
  }

  if (transposedHeaderIdx !== -1) {
    const records: ParsedAttendanceCsvRow[] = []
    const dedup = new Set<string>()

    for (let r = transposedHeaderIdx + 1; r < matrix.length; r++) {
      const row = matrix[r]
      // Find day number in col 0 or col 1
      let day = extractDayNumberFromHeader(row[0] ?? '')
      if (day === null && row.length > 1) {
        day = extractDayNumberFromHeader(row[1] ?? '')
      }
      if (day === null || day > daysInMonth) continue

      const workDate = `${ymPrefix}-${String(day).padStart(2, '0')}`
      for (const { colIdx, empCode } of empCols) {
        const code = normalizeAttendanceCode(row[colIdx])
        if (!code) continue
        const key = `${empCode}|${workDate}`
        if (dedup.has(key)) continue
        dedup.add(key)
        records.push({ empCode, workDate, code })
      }
    }

    return { records, layout: 'transposed', warnings }
  }

  warnings.push(
    'Không nhận diện được cấu trúc bảng chấm công (cần cột Mã NV + các cột ngày 1..31, hoặc dạng ngang Tháng 6 với Mã NV ở hàng tiêu đề).'
  )
  return { records: [], layout: 'unknown', warnings }
}

/**
 * Parses optional payroll sheet CSV (`BLT7..BLT10.csv` / `Bảng_Lương_Tổng_Hợp.csv`)
 * to extract Tạm ứng, Trừ vi phạm, Bonus, Phụ cấp, Thưởng KPI, BHXH, Thuế TNCN per emp_code.
 */
export function parsePayrollAdjustmentsCsv(
  rawCsv: string,
  yearMonth: string
): {
  adjustments: ParsedPayrollAdjustmentCsvRow[]
  warnings: string[]
} {
  const matrix = parseCsvMatrix(rawCsv)
  const warnings: string[] = []
  if (matrix.length < 2) {
    return { adjustments: [], warnings: ['File Bảng lương trống hoặc không hợp lệ.'] }
  }

  let headerRowIdx = -1
  for (let i = 0; i < Math.min(matrix.length, 8); i++) {
    const normRow = matrix[i].map(normalizeHeaderSegment)
    const hasCode = normRow.some((h) => h.includes('ma nv'))
    const hasMoneyCol = normRow.some(
      (h) =>
        h.includes('tam ung') ||
        h.includes('vi pham') ||
        h.includes('bonus') ||
        h.includes('phu cap') ||
        h.includes('thuc nhan')
    )
    if (hasCode && hasMoneyCol) {
      headerRowIdx = i
      break
    }
  }

  if (headerRowIdx === -1) {
    warnings.push(
      'Không tìm thấy dòng tiêu đề bảng lương (Mã NV + Tạm ứng / Trừ vi phạm / Bonus).'
    )
    return { adjustments: [], warnings }
  }

  const headers = matrix[headerRowIdx].map(normalizeHeaderSegment)
  const findCol = (predicates: Array<(h: string) => boolean>): number => {
    for (const pred of predicates) {
      const idx = headers.findIndex(pred)
      if (idx !== -1) return idx
    }
    return -1
  }

  const colEmpCode = findCol([(h) => h.includes('ma nv')])
  const colAllowance = findCol([(h) => h.includes('phu cap')])
  const colKpiBonus = findCol([(h) => h.includes('thuong kpi'), (h) => h.includes('kpi')])
  const colHolidayBonus = findCol([(h) => h.includes('thuong le'), (h) => h.includes('le/tet')])
  const colOtherBonus = findCol([(h) => h.includes('bonus'), (h) => h.includes('thuong khac')])
  const colBhxh = findCol([(h) => h.includes('bhxh')])
  const colTax = findCol([(h) => h.includes('thue tncn'), (h) => h.includes('thue')])
  const colViolation = findCol([(h) => h.includes('vi pham'), (h) => h.includes('phat')])
  const colAdvance = findCol([(h) => h.includes('tam ung')])
  const colNotes = findCol([(h) => h.includes('ghi chu'), (h) => h.includes('note')])

  const adjustments: ParsedPayrollAdjustmentCsvRow[] = []
  const seen = new Set<string>()

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const row = matrix[r]
    const rawCode = colEmpCode >= 0 ? (row[colEmpCode] ?? '').trim() : ''
    if (!rawCode || !isEmpCodeLike(rawCode)) continue

    const empCode = normalizeEmpCode(rawCode)
    if (seen.has(empCode)) continue

    const allowance = colAllowance >= 0 ? parsePayrollNumber(row[colAllowance]) : 0
    const kpiBonus = colKpiBonus >= 0 ? parsePayrollNumber(row[colKpiBonus]) : 0
    const holidayBonus = colHolidayBonus >= 0 ? parsePayrollNumber(row[colHolidayBonus]) : 0
    const otherBonus = colOtherBonus >= 0 ? parsePayrollNumber(row[colOtherBonus]) : 0
    const bhxhDeduction = colBhxh >= 0 ? parsePayrollNumber(row[colBhxh]) : 0
    const taxDeduction = colTax >= 0 ? parsePayrollNumber(row[colTax]) : 0
    const violationDeduction = colViolation >= 0 ? parsePayrollNumber(row[colViolation]) : 0
    const advancePayment = colAdvance >= 0 ? parsePayrollNumber(row[colAdvance]) : 0
    const notes = colNotes >= 0 ? (row[colNotes] ?? '').trim() || null : null

    const hasAnyValue =
      allowance > 0 ||
      kpiBonus > 0 ||
      holidayBonus > 0 ||
      otherBonus > 0 ||
      bhxhDeduction > 0 ||
      taxDeduction > 0 ||
      violationDeduction > 0 ||
      advancePayment > 0 ||
      Boolean(notes)

    if (!hasAnyValue) continue
    seen.add(empCode)

    adjustments.push({
      empCode,
      yearMonth,
      allowance,
      kpiBonus,
      holidayBonus,
      otherBonus,
      bhxhDeduction,
      taxDeduction,
      violationDeduction,
      advancePayment,
      notes
    })
  }

  return { adjustments, warnings }
}

export function previewPayrollCsvImport(
  payload: PayrollCsvImportFilesPayload
): PayrollCsvPreviewResult {
  const warnings: string[] = []
  let employees: ParsedEmployeeCsvRow[] = []
  let attendanceRecords: ParsedAttendanceCsvRow[] = []
  let adjustments: ParsedPayrollAdjustmentCsvRow[] = []
  let detectedAttendanceLayout: 'horizontal' | 'transposed' | 'unknown' | undefined

  if (payload.employeesCsv?.trim()) {
    const empRes = parseEmployeesCsv(payload.employeesCsv)
    employees = empRes.employees
    warnings.push(...empRes.warnings)
  }

  if (payload.attendanceCsv?.trim()) {
    const attRes = parseAttendanceCsv(payload.attendanceCsv, payload.yearMonth)
    attendanceRecords = attRes.records
    detectedAttendanceLayout = attRes.layout
    warnings.push(...attRes.warnings)
  }

  if (payload.adjustmentsCsv?.trim()) {
    const adjRes = parsePayrollAdjustmentsCsv(payload.adjustmentsCsv, payload.yearMonth)
    adjustments = adjRes.adjustments
    warnings.push(...adjRes.warnings)
  }

  return {
    yearMonth: payload.yearMonth,
    employees,
    attendanceRecords,
    adjustments,
    detectedAttendanceLayout,
    warnings
  }
}

export async function commitPayrollCsvImport(
  client: SupabaseClient,
  preview: PayrollCsvPreviewResult,
  currentUser: AuthUserProfile | null
): Promise<PayrollCsvCommitResult> {
  const warnings = [...preview.warnings]
  let importedEmployees = 0
  let importedAttendance = 0
  let importedAdjustments = 0

  // 1. Upsert Employees by emp_code
  if (preview.employees.length > 0) {
    const empRows = preview.employees.map((e) => ({
      emp_code: e.empCode,
      full_name: e.fullName,
      dob: e.dob,
      gender: e.gender,
      phone: e.phone,
      address: e.address,
      position: e.position,
      base_salary: e.baseSalary,
      hourly_rate: e.hourlyRate,
      bank_name: e.bankName,
      bank_account: e.bankAccount,
      bank_holder: e.bankHolder,
      is_active: e.isActive,
      display_order: e.displayOrder,
      notes: e.notes
    }))

    const { error } = await client
      .from('employees')
      .upsert(empRows, { onConflict: 'emp_code' })

    if (error) {
      return {
        success: false,
        importedEmployees: 0,
        importedAttendance: 0,
        importedAdjustments: 0,
        warnings,
        errorMessage: `Lỗi nhập danh sách nhân sự: ${error.message}`
      }
    }
    importedEmployees = empRows.length
  }

  // 2. Fetch emp_code -> employee_id mapping for attendance & adjustments
  if (preview.attendanceRecords.length > 0 || preview.adjustments.length > 0) {
    const { data: allEmps, error: empFetchError } = await client
      .from('employees')
      .select('id, emp_code')

    if (empFetchError) {
      return {
        success: false,
        importedEmployees,
        importedAttendance: 0,
        importedAdjustments: 0,
        warnings,
        errorMessage: `Lỗi tải danh sách nhân sự để ánh xạ mã NV: ${empFetchError.message}`
      }
    }

    const codeToId = new Map<string, string>()
    for (const row of allEmps ?? []) {
      codeToId.set(String(row.emp_code).toUpperCase(), String(row.id))
    }

    // 3. Upsert attendance records in chunks of 300
    if (preview.attendanceRecords.length > 0) {
      const missingCodes = new Set<string>()
      const mappedAtt: Array<{
        employee_id: string
        work_date: string
        code: string
        updated_by: string | null
      }> = []

      for (const rec of preview.attendanceRecords) {
        const empId = codeToId.get(rec.empCode.toUpperCase())
        if (!empId) {
          missingCodes.add(rec.empCode)
          continue
        }
        mappedAtt.push({
          employee_id: empId,
          work_date: rec.workDate,
          code: rec.code,
          updated_by: currentUser?.id ?? null
        })
      }

      if (missingCodes.size > 0) {
        warnings.push(
          `Bỏ qua chấm công của các mã NV chưa có trong danh bạ: ${Array.from(missingCodes).join(', ')}`
        )
      }

      for (let i = 0; i < mappedAtt.length; i += 300) {
        const chunk = mappedAtt.slice(i, i + 300)
        const { error: attErr } = await client
          .from('attendance_records')
          .upsert(chunk, { onConflict: 'employee_id,work_date' })

        if (attErr) {
          return {
            success: false,
            importedEmployees,
            importedAttendance,
            importedAdjustments,
            warnings,
            errorMessage: `Lỗi nhập dữ liệu chấm công: ${attErr.message}`
          }
        }
        importedAttendance += chunk.length
      }
    }

    // 4. Upsert payroll adjustments
    if (preview.adjustments.length > 0) {
      const missingAdjCodes = new Set<string>()
      const mappedAdj: Array<Record<string, unknown>> = []

      for (const adj of preview.adjustments) {
        const empId = codeToId.get(adj.empCode.toUpperCase())
        if (!empId) {
          missingAdjCodes.add(adj.empCode)
          continue
        }
        mappedAdj.push({
          year_month: adj.yearMonth,
          employee_id: empId,
          allowance: adj.allowance,
          kpi_bonus: adj.kpiBonus,
          holiday_bonus: adj.holidayBonus,
          other_bonus: adj.otherBonus,
          bhxh_deduction: adj.bhxhDeduction,
          tax_deduction: adj.taxDeduction,
          violation_deduction: adj.violationDeduction,
          advance_payment: adj.advancePayment,
          notes: adj.notes
        })
      }

      if (missingAdjCodes.size > 0) {
        warnings.push(
          `Bỏ qua điều chỉnh lương của các mã NV chưa có trong danh bạ: ${Array.from(missingAdjCodes).join(', ')}`
        )
      }

      if (mappedAdj.length > 0) {
        const { error: adjErr } = await client
          .from('payroll_adjustments')
          .upsert(mappedAdj, { onConflict: 'year_month,employee_id' })

        if (adjErr) {
          return {
            success: false,
            importedEmployees,
            importedAttendance,
            importedAdjustments,
            warnings,
            errorMessage: `Lỗi nhập điều chỉnh bảng lương: ${adjErr.message}`
          }
        }
        importedAdjustments = mappedAdj.length
      }
    }
  }

  return {
    success: true,
    importedEmployees,
    importedAttendance,
    importedAdjustments,
    warnings
  }
}
