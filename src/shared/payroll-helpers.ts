export type AttendanceCode =
  | 'x'
  | 'N'
  | 'OFF'
  | 'OT'
  | 'OT1'
  | 'TC1'
  | 'TC2'
  | 'Lễ'
  | 'OUT'

export type EmployeeGender = 'Nam' | 'Nữ' | 'Khác'

export type PayrollPaymentStatus = 'Chưa thanh toán' | 'Đã thanh toán'

export const EMPLOYEE_POSITIONS = [
  'Manager',
  'Coach',
  'Supporter',
  'Lễ tân F',
  'Lễ tân P',
  'Vệ sinh'
] as const

export interface AttendanceCodeMeta {
  code: AttendanceCode
  label: string
  shortLabel: string
  workdayCredit: number
  description: string
  pillClass: string
  activePillClass: string
  cellClass: string
}

export const ATTENDANCE_CODES: readonly AttendanceCodeMeta[] = [
  {
    code: 'x',
    label: 'Đi làm (1.0)',
    shortLabel: 'x',
    workdayCredit: 1.0,
    description: 'Làm đủ ca (+1.0 công)',
    pillClass:
      'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300',
    activePillClass:
      'border-emerald-500 bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/30',
    cellClass:
      'bg-emerald-100/90 text-emerald-800 border-emerald-200/80 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800/60'
  },
  {
    code: 'N',
    label: 'Nửa ngày (+0.5)',
    shortLabel: 'N',
    workdayCredit: 0.5,
    description: 'Làm nửa ngày (+0.5 công)',
    pillClass:
      'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-300',
    activePillClass: 'border-sky-500 bg-sky-600 text-white shadow-sm ring-2 ring-sky-500/30',
    cellClass:
      'bg-sky-100/90 text-sky-800 border-sky-200/80 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800/60'
  },
  {
    code: 'OFF',
    label: 'Nghỉ (OFF)',
    shortLabel: 'OFF',
    workdayCredit: 0.0,
    description: 'Ngày nghỉ (0 công)',
    pillClass:
      'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    activePillClass:
      'border-slate-500 bg-slate-600 text-white shadow-sm ring-2 ring-slate-500/30',
    cellClass:
      'bg-slate-100 text-slate-500 border-slate-200/80 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700'
  },
  {
    code: 'OT',
    label: 'Tăng ca nửa công (+0.5)',
    shortLabel: 'OT',
    workdayCredit: 0.5,
    description: 'Tăng ca nửa công (+0.5 công)',
    pillClass:
      'border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-400/50 dark:bg-indigo-500/20 dark:text-indigo-200 dark:hover:bg-indigo-500/30',
    activePillClass:
      'border-indigo-600 bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/40 dark:border-indigo-400 dark:bg-indigo-500/35 dark:text-white dark:ring-2 dark:ring-indigo-400',
    cellClass:
      'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-400/50 dark:bg-indigo-500/20 dark:text-indigo-200'
  },
  {
    code: 'OT1',
    label: 'Đủ ca + OT1 (+50k)',
    shortLabel: 'OT1',
    workdayCredit: 1.0,
    description: 'Đủ ca (+1.0 công) + phụ cấp OT1',
    pillClass:
      'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:border-violet-900/60 dark:bg-violet-950/50 dark:text-violet-300',
    activePillClass:
      'border-violet-500 bg-violet-600 text-white shadow-sm ring-2 ring-violet-500/30',
    cellClass:
      'bg-violet-100/90 text-violet-800 border-violet-200/80 dark:bg-violet-950/70 dark:text-violet-300 dark:border-violet-800/60'
  },
  {
    code: 'TC1',
    label: 'Tăng ca TC1 (+80k)',
    shortLabel: 'TC1',
    workdayCredit: 0.0,
    description: 'Tăng ca ca 1 (+80.000đ)',
    pillClass:
      'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300',
    activePillClass:
      'border-amber-500 bg-amber-500 text-white shadow-sm ring-2 ring-amber-500/30',
    cellClass:
      'bg-amber-100/90 text-amber-800 border-amber-200/80 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800/60'
  },
  {
    code: 'TC2',
    label: 'Tăng ca TC2 (+160k)',
    shortLabel: 'TC2',
    workdayCredit: 0.0,
    description: 'Tăng ca ca 2 (+160.000đ)',
    pillClass:
      'border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 dark:border-orange-900/60 dark:bg-orange-950/50 dark:text-orange-300',
    activePillClass:
      'border-orange-500 bg-orange-500 text-white shadow-sm ring-2 ring-orange-500/30',
    cellClass:
      'bg-orange-100/90 text-orange-800 border-orange-200/80 dark:bg-orange-950/70 dark:text-orange-300 dark:border-orange-800/60'
  },
  {
    code: 'Lễ',
    label: 'Làm ngày Lễ (×3)',
    shortLabel: 'Lễ',
    workdayCredit: 1.0,
    description: 'Làm ngày lễ: tính 1.0 ngày công & hưởng 3× lương ngày (không cộng dồn thành 4×)',
    pillClass:
      'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300',
    activePillClass:
      'border-rose-500 bg-rose-600 text-white shadow-sm ring-2 ring-rose-500/30',
    cellClass:
      'bg-rose-100/90 text-rose-800 border-rose-200/80 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800/60'
  },
  {
    code: 'OUT',
    label: 'Nghỉ việc (OUT)',
    shortLabel: 'OUT',
    workdayCredit: 0.0,
    description: 'Đánh dấu nghỉ việc (0 công)',
    pillClass:
      'border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-400',
    activePillClass: 'border-red-600 bg-red-600 text-white shadow-sm ring-2 ring-red-500/30',
    cellClass:
      'bg-white text-red-600 border-red-400 font-bold dark:bg-red-950/40 dark:text-red-300 dark:border-red-700'
  }
] as const

export const ATTENDANCE_CODE_MAP: Record<AttendanceCode, AttendanceCodeMeta> =
  ATTENDANCE_CODES.reduce(
    (acc, item) => {
      acc[item.code] = item
      return acc
    },
    {} as Record<AttendanceCode, AttendanceCodeMeta>
  )

export function normalizeAttendanceCode(raw: string | null | undefined): AttendanceCode | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  const upper = trimmed.toUpperCase()
  if (upper === 'X') return 'x'
  if (upper === 'N') return 'N'
  if (upper === 'OFF') return 'OFF'
  if (upper === 'OT') return 'OT'
  if (upper === 'OT1') return 'OT1'
  if (upper === 'TC1') return 'TC1'
  if (upper === 'TC2') return 'TC2'
  if (upper === 'OUT') return 'OUT'

  const noAccent = upper
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Đ/g, 'D')
  if (noAccent === 'LE') return 'Lễ'

  return null
}

export interface PayrollMonthConfig {
  yearMonth: string
  standardWorkdays: number
  ot1Rate: number
  tc1Rate: number
  tc2Rate: number
  holidayMultiplier: number
  isLocked: boolean
  updatedAt?: string
}

export const DEFAULT_PAYROLL_CONFIG: Omit<PayrollMonthConfig, 'yearMonth'> = {
  standardWorkdays: 26,
  ot1Rate: 50_000,
  tc1Rate: 80_000,
  tc2Rate: 160_000,
  holidayMultiplier: 3,
  isLocked: false
}

export interface PayrollEmployeeInput {
  id: string
  empCode: string
  fullName: string
  position: string
  baseSalary: number
  hourlyRate: number
  bankName: string | null
  bankAccount: string | null
  bankHolder: string | null
  isActive: boolean
}

export interface PayrollAttendanceInput {
  workDate: string
  code: AttendanceCode
}

export interface PayrollAdjustmentInput {
  salarySnapshot?: number | null
  allowance?: number
  kpiBonus?: number
  holidayBonus?: number
  otherBonus?: number
  bhxhDeduction?: number
  taxDeduction?: number
  violationDeduction?: number
  advancePayment?: number
  paymentStatus?: PayrollPaymentStatus
  paidAt?: string | null
  notes?: string | null
}

export interface ComputedEmployeePayrollRow {
  employeeId: string
  empCode: string
  fullName: string
  position: string
  isActive: boolean
  bankName: string | null
  bankAccount: string | null
  bankHolder: string | null

  // Attendance counts
  countXRaw: number
  countOT1: number
  countXDisplay: number // count('x') + count('OT1')
  countN: number
  countOT: number
  countOFF: number
  countTC1: number
  countTC2: number
  countHoliday: number
  countOut: number
  regularWorkdays: number // x+OT1 + 0.5*N + 0.5*OT (excluding Lễ)
  convertedWorkdays: number // regularWorkdays + countHoliday (Lễ counts as 1.0 worked day)

  // Monetary calculations (all clean rounded VND integers except dailyWage)
  effectiveBaseSalary: number
  isSalaryOverridden: boolean
  dailyWage: number
  dailyWageRounded: number
  baseSalaryEarned: number
  overtimePay: number
  holidayPay: number

  allowance: number
  kpiBonus: number
  holidayBonus: number
  otherBonus: number
  totalAdditions: number
  grossPay: number

  bhxhDeduction: number
  taxDeduction: number
  violationDeduction: number
  totalDeductions: number
  advancePayment: number
  netPay: number

  paymentStatus: PayrollPaymentStatus
  paidAt: string | null
  notes: string | null
  hasActivity: boolean
}

export interface PayrollMonthSummary {
  activeStaffCount: number
  workingStaffCount: number
  totalConvertedWorkdays: number
  totalBaseSalaryEarned: number
  totalOvertimePay: number
  totalHolidayPay: number
  totalOvertimeAndHolidayPay: number
  totalAdditions: number
  totalGrossPay: number
  totalDeductions: number
  totalAdvancePayment: number
  totalNetPay: number
  paidCount: number
  unpaidCount: number
}

function normalizeZero(n: number): number {
  if (!Number.isFinite(n) || Math.abs(n) < 1e-6) return 0
  return n
}

function safeNonNeg(n: number | null | undefined): number {
  if (n === null || n === undefined) return 0
  const num = Number(n)
  if (!Number.isFinite(num) || num < 0) return 0
  return Math.round(num)
}

export function computeEmployeePayroll(
  employee: PayrollEmployeeInput,
  recordsForMonth: readonly PayrollAttendanceInput[],
  adjustment: PayrollAdjustmentInput | null | undefined,
  config: Omit<PayrollMonthConfig, 'yearMonth'> = DEFAULT_PAYROLL_CONFIG
): ComputedEmployeePayrollRow {
  let countXRaw = 0
  let countN = 0
  let countOFF = 0
  let countOT = 0
  let countOT1 = 0
  let countTC1 = 0
  let countTC2 = 0
  let countHoliday = 0
  let countOut = 0

  for (const rec of recordsForMonth) {
    switch (rec.code) {
      case 'x':
        countXRaw++
        break
      case 'N':
        countN++
        break
      case 'OFF':
        countOFF++
        break
      case 'OT':
        countOT++
        break
      case 'OT1':
        countOT1++
        break
      case 'TC1':
        countTC1++
        break
      case 'TC2':
        countTC2++
        break
      case 'Lễ':
        countHoliday++
        break
      case 'OUT':
        countOut++
        break
    }
  }

  const countXDisplay = countXRaw + countOT1
  const regularWorkdays = normalizeZero(
    Math.round((countXDisplay + 0.5 * countN + 0.5 * countOT) * 100) / 100
  )
  // v1.8.6: Lễ counts as 1.0 worked day in total workdays, while holidayPay covers 3× total (no 4× double-count)
  const convertedWorkdays = normalizeZero(Math.round((regularWorkdays + countHoliday) * 100) / 100)

  const standardWorkdays =
    config.standardWorkdays > 0 ? config.standardWorkdays : DEFAULT_PAYROLL_CONFIG.standardWorkdays
  const hasSnapshot =
    adjustment?.salarySnapshot !== null &&
    adjustment?.salarySnapshot !== undefined &&
    Number.isFinite(Number(adjustment.salarySnapshot))
  const effectiveBaseSalary = hasSnapshot
    ? safeNonNeg(adjustment!.salarySnapshot)
    : safeNonNeg(employee.baseSalary)

  const dailyWage = effectiveBaseSalary / standardWorkdays
  const dailyWageRounded = normalizeZero(Math.round(dailyWage))

  const baseSalaryEarnedRaw = dailyWage * regularWorkdays
  const overtimePay = normalizeZero(
    Math.round(
      countOT1 * safeNonNeg(config.ot1Rate) +
        countTC1 * safeNonNeg(config.tc1Rate) +
        countTC2 * safeNonNeg(config.tc2Rate)
    )
  )
  const holidayMultiplier =
    Number.isFinite(config.holidayMultiplier) && config.holidayMultiplier >= 0
      ? config.holidayMultiplier
      : DEFAULT_PAYROLL_CONFIG.holidayMultiplier
  const holidayPayRaw = dailyWage * holidayMultiplier * countHoliday

  const allowance = safeNonNeg(adjustment?.allowance)
  const kpiBonus = safeNonNeg(adjustment?.kpiBonus)
  const holidayBonus = safeNonNeg(adjustment?.holidayBonus)
  const otherBonus = safeNonNeg(adjustment?.otherBonus)
  const totalAdditions = normalizeZero(allowance + kpiBonus + holidayBonus + otherBonus)

  const grossPay = normalizeZero(
    Math.round(baseSalaryEarnedRaw + overtimePay + holidayPayRaw + totalAdditions)
  )
  const baseSalaryEarned = normalizeZero(Math.round(baseSalaryEarnedRaw))
  const holidayPay = normalizeZero(Math.round(holidayPayRaw))

  const bhxhDeduction = safeNonNeg(adjustment?.bhxhDeduction)
  const taxDeduction = safeNonNeg(adjustment?.taxDeduction)
  const violationDeduction = safeNonNeg(adjustment?.violationDeduction)
  const totalDeductions = normalizeZero(bhxhDeduction + taxDeduction + violationDeduction)
  const advancePayment = safeNonNeg(adjustment?.advancePayment)

  const netPay = normalizeZero(Math.round(grossPay - totalDeductions - advancePayment))

  const hasActivity =
    convertedWorkdays > 0 ||
    overtimePay > 0 ||
    holidayPay > 0 ||
    totalAdditions > 0 ||
    totalDeductions > 0 ||
    advancePayment > 0

  return {
    employeeId: employee.id,
    empCode: employee.empCode,
    fullName: employee.fullName,
    position: employee.position,
    isActive: employee.isActive,
    bankName: employee.bankName,
    bankAccount: employee.bankAccount,
    bankHolder: employee.bankHolder,

    countXRaw,
    countOT1,
    countXDisplay,
    countN,
    countOT,
    countOFF,
    countTC1,
    countTC2,
    countHoliday,
    countOut,
    regularWorkdays,
    convertedWorkdays,

    effectiveBaseSalary,
    isSalaryOverridden: hasSnapshot,
    dailyWage,
    dailyWageRounded,
    baseSalaryEarned,
    overtimePay,
    holidayPay,

    allowance,
    kpiBonus,
    holidayBonus,
    otherBonus,
    totalAdditions,
    grossPay,

    bhxhDeduction,
    taxDeduction,
    violationDeduction,
    totalDeductions,
    advancePayment,
    netPay,

    paymentStatus: adjustment?.paymentStatus ?? 'Chưa thanh toán',
    paidAt: adjustment?.paidAt ?? null,
    notes: adjustment?.notes ?? null,
    hasActivity
  }
}

export function computePayrollMonthSummary(
  rows: readonly ComputedEmployeePayrollRow[]
): PayrollMonthSummary {
  let activeStaffCount = 0
  let workingStaffCount = 0
  let totalConvertedWorkdays = 0
  let totalBaseSalaryEarned = 0
  let totalOvertimePay = 0
  let totalHolidayPay = 0
  let totalAdditions = 0
  let totalGrossPay = 0
  let totalDeductions = 0
  let totalAdvancePayment = 0
  let totalNetPay = 0
  let paidCount = 0
  let unpaidCount = 0

  for (const row of rows) {
    if (row.isActive) activeStaffCount++
    const isWorking = row.convertedWorkdays > 0 || row.overtimePay > 0 || row.holidayPay > 0
    if (isWorking) workingStaffCount++

    totalConvertedWorkdays += row.convertedWorkdays
    totalBaseSalaryEarned += row.baseSalaryEarned
    totalOvertimePay += row.overtimePay
    totalHolidayPay += row.holidayPay
    totalAdditions += row.totalAdditions
    totalGrossPay += row.grossPay
    totalDeductions += row.totalDeductions
    totalAdvancePayment += row.advancePayment
    totalNetPay += row.netPay

    if (row.hasActivity || row.isActive) {
      if (row.paymentStatus === 'Đã thanh toán') {
        paidCount++
      } else if (row.hasActivity) {
        unpaidCount++
      }
    }
  }

  return {
    activeStaffCount,
    workingStaffCount,
    totalConvertedWorkdays: normalizeZero(Math.round(totalConvertedWorkdays * 100) / 100),
    totalBaseSalaryEarned: normalizeZero(Math.round(totalBaseSalaryEarned)),
    totalOvertimePay: normalizeZero(Math.round(totalOvertimePay)),
    totalHolidayPay: normalizeZero(Math.round(totalHolidayPay)),
    totalOvertimeAndHolidayPay: normalizeZero(Math.round(totalOvertimePay + totalHolidayPay)),
    totalAdditions: normalizeZero(Math.round(totalAdditions)),
    totalGrossPay: normalizeZero(Math.round(totalGrossPay)),
    totalDeductions: normalizeZero(Math.round(totalDeductions)),
    totalAdvancePayment: normalizeZero(Math.round(totalAdvancePayment)),
    totalNetPay: normalizeZero(Math.round(totalNetPay)),
    paidCount,
    unpaidCount
  }
}

export interface MonthDayMeta {
  day: number
  workDate: string // YYYY-MM-DD
  weekdayLabel: string // T2..T7, CN
  isSunday: boolean
}

const VN_WEEKDAYS_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const

export function getMonthDaysMeta(year: number, month: number): MonthDayMeta[] {
  const daysInMonth = new Date(year, month, 0).getDate()
  const ym = formatYearMonth(year, month)
  const result: MonthDayMeta[] = []

  for (let day = 1; day <= daysInMonth; day++) {
    const dt = new Date(Date.UTC(year, month - 1, day))
    const dow = dt.getUTCDay() // 0 = Sunday
    result.push({
      day,
      workDate: `${ym}-${String(day).padStart(2, '0')}`,
      weekdayLabel: VN_WEEKDAYS_SHORT[dow],
      isSunday: dow === 0
    })
  }

  return result
}

export function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function parseYearMonth(yearMonth: string): { year: number; month: number } {
  const match = yearMonth.match(/^(\d{4})-(\d{1,2})$/)
  if (!match) {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  }
  const year = Number(match[1])
  const month = Math.min(12, Math.max(1, Number(match[2])))
  return { year, month }
}
