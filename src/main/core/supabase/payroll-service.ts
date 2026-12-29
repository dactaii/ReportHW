import {
  computeEmployeePayroll,
  computePayrollMonthSummary,
  DEFAULT_PAYROLL_CONFIG,
  getMonthDaysMeta,
  normalizeAttendanceCode,
  parseYearMonth,
  type AttendanceCode,
  type EmployeeGender,
  type PayrollMonthConfig,
  type PayrollPaymentStatus
} from '@shared/payroll-helpers'
import type {
  AttendanceRecord,
  BulkFillAttendancePayload,
  CreateEmployeePayload,
  EmployeeRecord,
  PayrollAdjustmentRecord,
  PayrollExportScope,
  PayrollMonthDataResult,
  ServiceActionResult,
  UpdateEmployeePayload,
  UpsertAttendanceCellPayload,
  UpsertPayrollAdjustmentPayload,
  UpsertPayrollMonthConfigPayload
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import type { SupabaseClientManager } from './client-manager'

interface RawEmployeeRow {
  id: string
  emp_code: string
  full_name: string
  dob: string | null
  gender: string | null
  phone: string | null
  address: string | null
  position: string
  base_salary: number | string
  hourly_rate: number | string
  bank_name: string | null
  bank_account: string | null
  bank_holder: string | null
  is_active: boolean
  display_order: number
  notes: string | null
  updated_at: string
  created_at: string
}

interface RawAttendanceRow {
  id: string
  employee_id: string
  work_date: string
  code: string
  notes: string | null
  updated_by: string | null
  updated_at: string
}

interface RawConfigRow {
  year_month: string
  standard_workdays: number
  ot1_rate: number | string
  tc1_rate: number | string
  tc2_rate: number | string
  holiday_multiplier: number | string
  is_locked: boolean
  updated_at: string
}

interface RawAdjustmentRow {
  id: string
  year_month: string
  employee_id: string
  salary_snapshot: number | string | null
  allowance: number | string
  kpi_bonus: number | string
  holiday_bonus: number | string
  other_bonus: number | string
  bhxh_deduction: number | string
  tax_deduction: number | string
  violation_deduction: number | string
  advance_payment: number | string
  payment_status: string
  paid_at: string | null
  notes: string | null
  updated_at: string
}

function toInt(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : 0
}

function mapEmployee(row: RawEmployeeRow): EmployeeRecord {
  const gender: EmployeeGender | null =
    row.gender === 'Nam' || row.gender === 'Nữ' || row.gender === 'Khác' ? row.gender : null
  return {
    id: String(row.id),
    empCode: String(row.emp_code),
    fullName: String(row.full_name),
    dob: row.dob ? String(row.dob) : null,
    gender,
    phone: row.phone ? String(row.phone) : null,
    address: row.address ? String(row.address) : null,
    position: String(row.position),
    baseSalary: toInt(row.base_salary),
    hourlyRate: toInt(row.hourly_rate),
    bankName: row.bank_name ? String(row.bank_name) : null,
    bankAccount: row.bank_account ? String(row.bank_account) : null,
    bankHolder: row.bank_holder ? String(row.bank_holder) : null,
    isActive: Boolean(row.is_active),
    displayOrder: Number(row.display_order) || 0,
    notes: row.notes ? String(row.notes) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function mapAttendance(row: RawAttendanceRow): AttendanceRecord | null {
  const code = normalizeAttendanceCode(row.code)
  if (!code) return null
  return {
    id: String(row.id),
    employeeId: String(row.employee_id),
    workDate: String(row.work_date),
    code,
    notes: row.notes ? String(row.notes) : null,
    updatedBy: row.updated_by ? String(row.updated_by) : null,
    updatedAt: String(row.updated_at ?? new Date().toISOString())
  }
}

function mapConfig(row: RawConfigRow): PayrollMonthConfig {
  const mult = Number(row.holiday_multiplier)
  return {
    yearMonth: String(row.year_month),
    standardWorkdays: Number(row.standard_workdays) || DEFAULT_PAYROLL_CONFIG.standardWorkdays,
    ot1Rate: toInt(row.ot1_rate),
    tc1Rate: toInt(row.tc1_rate),
    tc2Rate: toInt(row.tc2_rate),
    holidayMultiplier: Number.isFinite(mult) ? mult : DEFAULT_PAYROLL_CONFIG.holidayMultiplier,
    isLocked: Boolean(row.is_locked),
    updatedAt: row.updated_at ? String(row.updated_at) : undefined
  }
}

function mapAdjustment(row: RawAdjustmentRow): PayrollAdjustmentRecord {
  const paymentStatus: PayrollPaymentStatus =
    row.payment_status === 'Đã thanh toán' ? 'Đã thanh toán' : 'Chưa thanh toán'
  return {
    id: String(row.id),
    yearMonth: String(row.year_month),
    employeeId: String(row.employee_id),
    salarySnapshot:
      row.salary_snapshot !== null && row.salary_snapshot !== undefined
        ? toInt(row.salary_snapshot)
        : null,
    allowance: toInt(row.allowance),
    kpiBonus: toInt(row.kpi_bonus),
    holidayBonus: toInt(row.holiday_bonus),
    otherBonus: toInt(row.other_bonus),
    bhxhDeduction: toInt(row.bhxh_deduction),
    taxDeduction: toInt(row.tax_deduction),
    violationDeduction: toInt(row.violation_deduction),
    advancePayment: toInt(row.advance_payment),
    paymentStatus,
    paidAt: row.paid_at ? String(row.paid_at) : null,
    notes: row.notes ? String(row.notes) : null,
    updatedAt: String(row.updated_at ?? new Date().toISOString())
  }
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildPayrollCsvContent(
  scope: PayrollExportScope,
  data: PayrollMonthDataResult
): { content: string; rowCount: number } {
  if (scope === 'employees') {
    const headers = [
      'STT',
      'Mã NV',
      'Họ và Tên',
      'Năm sinh / Ngày sinh',
      'Giới tính',
      'SĐT',
      'Địa chỉ',
      'Vị trí',
      'Lương tháng (VNĐ)',
      'Lương giờ (VNĐ)',
      'Ngân hàng',
      'Số tài khoản',
      'Chủ tài khoản',
      'Trạng thái',
      'Ghi chú'
    ]
    const lines = [headers.map(escapeCsvCell).join(',')]
    data.employees.forEach((emp, idx) => {
      lines.push(
        [
          idx + 1,
          emp.empCode,
          emp.fullName,
          emp.dob ?? '',
          emp.gender ?? '',
          emp.phone ?? '',
          emp.address ?? '',
          emp.position,
          emp.baseSalary,
          emp.hourlyRate,
          emp.bankName ?? '',
          emp.bankAccount ?? '',
          emp.bankHolder ?? '',
          emp.isActive ? 'Đang làm việc' : 'Đã nghỉ việc',
          emp.notes ?? ''
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    })
    return { content: `\uFEFF${lines.join('\r\n')}`, rowCount: data.employees.length }
  }

  if (scope === 'attendance') {
    const { year, month } = parseYearMonth(data.yearMonth)
    const days = getMonthDaysMeta(year, month)
    const recordMap = new Map<string, AttendanceCode>()
    for (const r of data.records) {
      recordMap.set(`${r.employeeId}|${r.workDate}`, r.code)
    }

    const headers = [
      'STT',
      'Mã NV',
      'Họ và Tên',
      'Chức vụ',
      ...days.map((d) => `${d.day} (${d.weekdayLabel})`),
      'Tổng x (1.0)',
      'Tổng N (0.5)',
      'Tổng OT (1.5)',
      'Tổng OT1',
      'Tổng TC1',
      'Tổng TC2',
      'Tổng Lễ (1.0)',
      'Tổng OFF',
      'Tổng công quy đổi'
    ]
    const lines = [headers.map(escapeCsvCell).join(',')]
    const visibleRows = data.payrollRows.filter((r) => r.isActive || r.hasActivity)
    visibleRows.forEach((row, idx) => {
      lines.push(
        [
          idx + 1,
          row.empCode,
          row.fullName,
          row.position,
          ...days.map((d) => recordMap.get(`${row.employeeId}|${d.workDate}`) ?? ''),
          row.countXDisplay,
          row.countN,
          row.countOT,
          row.countOT1,
          row.countTC1,
          row.countTC2,
          row.countHoliday,
          row.countOFF,
          row.convertedWorkdays
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    })
    return { content: `\uFEFF${lines.join('\r\n')}`, rowCount: visibleRows.length }
  }

  // scope === 'payroll'
  const headers = [
    'STT',
    'Mã NV',
    'Họ và Tên',
    'Chức vụ',
    'Lương thỏa thuận',
    'Công thường',
    'Ngày Lễ',
    'Tổng công quy đổi',
    'Lương công thường',
    'OT1',
    'TC1',
    'TC2',
    'Tiền tăng ca',
    `Lương ngày Lễ (×${data.config.holidayMultiplier})`,
    'Phụ cấp',
    'Thưởng KPI',
    'Thưởng Lễ/Tết',
    'Bonus khác',
    'Tổng thu nhập',
    'BHXH',
    'Thuế TNCN',
    'Trừ vi phạm',
    'Tạm ứng',
    'Thực nhận',
    'Trạng thái',
    'Ngân hàng',
    'Số tài khoản',
    'Chủ tài khoản',
    'Ghi chú'
  ]
  const lines = [headers.map(escapeCsvCell).join(',')]
  const visibleRows = data.payrollRows.filter((r) => r.isActive || r.hasActivity)
  visibleRows.forEach((row, idx) => {
    lines.push(
      [
        idx + 1,
        row.empCode,
        row.fullName,
        row.position,
        row.effectiveBaseSalary,
        row.regularWorkdays,
        row.countHoliday,
        row.convertedWorkdays,
        row.baseSalaryEarned,
        row.countOT1,
        row.countTC1,
        row.countTC2,
        row.overtimePay,
        row.holidayPay,
        row.allowance,
        row.kpiBonus,
        row.holidayBonus,
        row.otherBonus,
        row.grossPay,
        row.bhxhDeduction,
        row.taxDeduction,
        row.violationDeduction,
        row.advancePayment,
        row.netPay,
        row.paymentStatus,
        row.bankName ?? '',
        row.bankAccount ?? '',
        row.bankHolder ?? '',
        row.notes ?? ''
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  })
  return { content: `\uFEFF${lines.join('\r\n')}`, rowCount: visibleRows.length }
}

export class PayrollService {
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

  private async ensureAdminOnline(): Promise<
    | {
        ok: true
        client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>
        userId: string
      }
    | { ok: false; offline?: boolean; errorMessage: string }
  > {
    const user = this.authService.getCurrentUser()
    if (!user || user.role !== 'admin') {
      return {
        ok: false,
        errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền truy cập Bảng chấm công & Lương.'
      }
    }

    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return {
        ok: false,
        errorMessage: 'Chưa cấu hình máy chủ Supabase.'
      }
    }

    const net = await checkInternetConnectivity({ timeoutMs: 2500 })
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
      }
    }

    return { ok: true, client, userId: user.id }
  }

  private getMonthDateRange(yearMonth: string): { startDate: string; endDate: string } {
    const { year, month } = parseYearMonth(yearMonth)
    const daysInMonth = new Date(year, month, 0).getDate()
    const ym = `${year}-${String(month).padStart(2, '0')}`
    return {
      startDate: `${ym}-01`,
      endDate: `${ym}-${String(daysInMonth).padStart(2, '0')}`
    }
  }

  private async isMonthLocked(
    client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>,
    yearMonth: string
  ): Promise<boolean> {
    const { data } = await client
      .from('payroll_month_configs')
      .select('is_locked')
      .eq('year_month', yearMonth)
      .maybeSingle()
    return Boolean(data?.is_locked)
  }

  async getMonthData(yearMonth: string): Promise<ServiceActionResult<PayrollMonthDataResult>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    const { startDate, endDate } = this.getMonthDateRange(yearMonth)

    const [empRes, attRes, cfgRes, adjRes] = await Promise.all([
      gate.client
        .from('employees')
        .select('*')
        .order('display_order', { ascending: true })
        .order('emp_code', { ascending: true }),
      gate.client
        .from('attendance_records')
        .select('*')
        .gte('work_date', startDate)
        .lte('work_date', endDate),
      gate.client
        .from('payroll_month_configs')
        .select('*')
        .eq('year_month', yearMonth)
        .maybeSingle(),
      gate.client.from('payroll_adjustments').select('*').eq('year_month', yearMonth)
    ])

    const firstErr = empRes.error ?? attRes.error ?? cfgRes.error ?? adjRes.error
    if (firstErr) {
      this.logger.error('PayrollService', `Lỗi tải dữ liệu tháng ${yearMonth}`, firstErr)
      return {
        success: false,
        errorMessage: `Không thể tải dữ liệu Bảng chấm công: ${firstErr.message}`
      }
    }

    const employees = ((empRes.data ?? []) as RawEmployeeRow[]).map(mapEmployee)
    const records = ((attRes.data ?? []) as RawAttendanceRow[])
      .map(mapAttendance)
      .filter((r): r is AttendanceRecord => r !== null)

    const config: PayrollMonthConfig = cfgRes.data
      ? mapConfig(cfgRes.data as RawConfigRow)
      : { yearMonth, ...DEFAULT_PAYROLL_CONFIG }

    const adjustments = ((adjRes.data ?? []) as RawAdjustmentRow[]).map(mapAdjustment)

    const recordsByEmp = new Map<string, AttendanceRecord[]>()
    for (const rec of records) {
      const list = recordsByEmp.get(rec.employeeId)
      if (list) list.push(rec)
      else recordsByEmp.set(rec.employeeId, [rec])
    }

    const adjByEmp = new Map<string, PayrollAdjustmentRecord>()
    for (const adj of adjustments) {
      adjByEmp.set(adj.employeeId, adj)
    }

    const payrollRows = employees.map((emp) =>
      computeEmployeePayroll(emp, recordsByEmp.get(emp.id) ?? [], adjByEmp.get(emp.id), config)
    )
    const summary = computePayrollMonthSummary(payrollRows)

    return {
      success: true,
      data: {
        yearMonth,
        employees,
        records,
        config,
        adjustments,
        payrollRows,
        summary
      }
    }
  }

  async upsertAttendanceCell(
    payload: UpsertAttendanceCellPayload
  ): Promise<ServiceActionResult<{ deleted?: boolean; record?: AttendanceRecord }>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    const yearMonth = payload.workDate.slice(0, 7)
    if (await this.isMonthLocked(gate.client, yearMonth)) {
      return {
        success: false,
        errorMessage: `Tháng ${yearMonth} đã được khóa chấm công. Hãy mở khóa trong Cài đặt định mức để chỉnh sửa.`
      }
    }

    if (!payload.code) {
      const { error } = await gate.client
        .from('attendance_records')
        .delete()
        .eq('employee_id', payload.employeeId)
        .eq('work_date', payload.workDate)

      if (error) {
        return { success: false, errorMessage: `Không thể xóa ô chấm công: ${error.message}` }
      }
      return { success: true, data: { deleted: true } }
    }

    const normalized = normalizeAttendanceCode(payload.code)
    if (!normalized) {
      return { success: false, errorMessage: `Mã chấm công không hợp lệ: ${payload.code}` }
    }

    const { data, error } = await gate.client
      .from('attendance_records')
      .upsert(
        {
          employee_id: payload.employeeId,
          work_date: payload.workDate,
          code: normalized,
          notes: payload.notes ?? null,
          updated_by: gate.userId
        },
        { onConflict: 'employee_id,work_date' }
      )
      .select('*')
      .single()

    if (error) {
      return { success: false, errorMessage: `Không thể lưu ô chấm công: ${error.message}` }
    }

    const mapped = mapAttendance(data as RawAttendanceRow)
    return { success: true, data: { record: mapped ?? undefined } }
  }

  async bulkFillAttendance(
    payload: BulkFillAttendancePayload
  ): Promise<ServiceActionResult<{ affectedCount: number }>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    if (await this.isMonthLocked(gate.client, payload.yearMonth)) {
      return {
        success: false,
        errorMessage: `Tháng ${payload.yearMonth} đã được khóa chấm công.`
      }
    }

    const { startDate, endDate } = this.getMonthDateRange(payload.yearMonth)

    if (payload.action === 'clear_employee_month') {
      if (!payload.employeeId) {
        return { success: false, errorMessage: 'Thiếu mã nhân sự cần xóa chấm công.' }
      }
      const { error, count } = await gate.client
        .from('attendance_records')
        .delete({ count: 'exact' })
        .eq('employee_id', payload.employeeId)
        .gte('work_date', startDate)
        .lte('work_date', endDate)

      if (error) {
        return { success: false, errorMessage: `Không thể xóa chấm công tháng: ${error.message}` }
      }
      return { success: true, data: { affectedCount: count ?? 0 } }
    }

    // Load active employees & existing records in the month
    const [empRes, attRes] = await Promise.all([
      gate.client.from('employees').select('id').eq('is_active', true),
      gate.client
        .from('attendance_records')
        .select('employee_id, work_date')
        .gte('work_date', startDate)
        .lte('work_date', endDate)
    ])

    if (empRes.error || attRes.error) {
      return {
        success: false,
        errorMessage: empRes.error?.message ?? attRes.error?.message ?? 'Lỗi tải dữ liệu.'
      }
    }

    const activeIds = (empRes.data ?? []).map((e) => String(e.id))
    const existingSet = new Set(
      (attRes.data ?? []).map((r) => `${String(r.employee_id)}|${String(r.work_date)}`)
    )

    const toInsert: Array<{
      employee_id: string
      work_date: string
      code: AttendanceCode
      updated_by: string
    }> = []

    if (payload.action === 'fill_sundays_off') {
      const { year, month } = parseYearMonth(payload.yearMonth)
      const sundays = getMonthDaysMeta(year, month).filter((d) => d.isSunday)
      for (const empId of activeIds) {
        for (const sun of sundays) {
          if (!existingSet.has(`${empId}|${sun.workDate}`)) {
            toInsert.push({
              employee_id: empId,
              work_date: sun.workDate,
              code: 'OFF',
              updated_by: gate.userId
            })
          }
        }
      }
    } else if (payload.action === 'fill_day_x') {
      if (!payload.workDate) {
        return { success: false, errorMessage: 'Thiếu ngày cần điền công.' }
      }
      for (const empId of activeIds) {
        if (!existingSet.has(`${empId}|${payload.workDate}`)) {
          toInsert.push({
            employee_id: empId,
            work_date: payload.workDate,
            code: 'x',
            updated_by: gate.userId
          })
        }
      }
    }

    if (toInsert.length === 0) {
      return { success: true, data: { affectedCount: 0 } }
    }

    const { error } = await gate.client
      .from('attendance_records')
      .upsert(toInsert, { onConflict: 'employee_id,work_date', ignoreDuplicates: true })

    if (error) {
      return { success: false, errorMessage: `Không thể điền hàng loạt: ${error.message}` }
    }

    return { success: true, data: { affectedCount: toInsert.length } }
  }

  async upsertMonthConfig(
    payload: UpsertPayrollMonthConfigPayload
  ): Promise<ServiceActionResult<PayrollMonthConfig>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    const { data, error } = await gate.client
      .from('payroll_month_configs')
      .upsert(
        {
          year_month: payload.yearMonth,
          standard_workdays: Math.max(1, Math.round(payload.standardWorkdays)),
          ot1_rate: Math.max(0, Math.round(payload.ot1Rate)),
          tc1_rate: Math.max(0, Math.round(payload.tc1Rate)),
          tc2_rate: Math.max(0, Math.round(payload.tc2Rate)),
          holiday_multiplier: Math.max(0, Number(payload.holidayMultiplier)),
          is_locked: Boolean(payload.isLocked)
        },
        { onConflict: 'year_month' }
      )
      .select('*')
      .single()

    if (error) {
      return { success: false, errorMessage: `Không thể lưu định mức tháng: ${error.message}` }
    }

    return { success: true, data: mapConfig(data as RawConfigRow) }
  }

  async upsertAdjustment(
    payload: UpsertPayrollAdjustmentPayload
  ): Promise<ServiceActionResult<PayrollAdjustmentRecord>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    const { data: existing } = await gate.client
      .from('payroll_adjustments')
      .select('*')
      .eq('year_month', payload.yearMonth)
      .eq('employee_id', payload.employeeId)
      .maybeSingle()

    const prev = existing ? mapAdjustment(existing as RawAdjustmentRow) : null
    const p = payload.patch

    const nextPaymentStatus: PayrollPaymentStatus =
      p.paymentStatus ?? prev?.paymentStatus ?? 'Chưa thanh toán'
    let nextPaidAt = prev?.paidAt ?? null
    if (p.paymentStatus !== undefined) {
      nextPaidAt = p.paymentStatus === 'Đã thanh toán' ? new Date().toISOString() : null
    }

    const rowPayload = {
      year_month: payload.yearMonth,
      employee_id: payload.employeeId,
      salary_snapshot:
        p.salarySnapshot !== undefined ? p.salarySnapshot : (prev?.salarySnapshot ?? null),
      allowance: p.allowance !== undefined ? Math.max(0, Math.round(p.allowance)) : (prev?.allowance ?? 0),
      kpi_bonus: p.kpiBonus !== undefined ? Math.max(0, Math.round(p.kpiBonus)) : (prev?.kpiBonus ?? 0),
      holiday_bonus:
        p.holidayBonus !== undefined ? Math.max(0, Math.round(p.holidayBonus)) : (prev?.holidayBonus ?? 0),
      other_bonus:
        p.otherBonus !== undefined ? Math.max(0, Math.round(p.otherBonus)) : (prev?.otherBonus ?? 0),
      bhxh_deduction:
        p.bhxhDeduction !== undefined ? Math.max(0, Math.round(p.bhxhDeduction)) : (prev?.bhxhDeduction ?? 0),
      tax_deduction:
        p.taxDeduction !== undefined ? Math.max(0, Math.round(p.taxDeduction)) : (prev?.taxDeduction ?? 0),
      violation_deduction:
        p.violationDeduction !== undefined
          ? Math.max(0, Math.round(p.violationDeduction))
          : (prev?.violationDeduction ?? 0),
      advance_payment:
        p.advancePayment !== undefined ? Math.max(0, Math.round(p.advancePayment)) : (prev?.advancePayment ?? 0),
      payment_status: nextPaymentStatus,
      paid_at: nextPaidAt,
      notes: p.notes !== undefined ? p.notes : (prev?.notes ?? null)
    }

    const { data, error } = await gate.client
      .from('payroll_adjustments')
      .upsert(rowPayload, { onConflict: 'year_month,employee_id' })
      .select('*')
      .single()

    if (error) {
      return { success: false, errorMessage: `Không thể lưu điều chỉnh lương: ${error.message}` }
    }

    return { success: true, data: mapAdjustment(data as RawAdjustmentRow) }
  }

  async markAllPaid(
    yearMonth: string,
    employeeIds: string[]
  ): Promise<ServiceActionResult<{ updatedCount: number }>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    if (employeeIds.length === 0) {
      return { success: true, data: { updatedCount: 0 } }
    }

    const { data: existingRows, error: fetchErr } = await gate.client
      .from('payroll_adjustments')
      .select('*')
      .eq('year_month', yearMonth)
      .in('employee_id', employeeIds)

    if (fetchErr) {
      return { success: false, errorMessage: fetchErr.message }
    }

    const existingMap = new Map<string, PayrollAdjustmentRecord>()
    for (const r of (existingRows ?? []) as RawAdjustmentRow[]) {
      existingMap.set(String(r.employee_id), mapAdjustment(r))
    }

    const nowIso = new Date().toISOString()
    const upsertRows = employeeIds.map((empId) => {
      const prev = existingMap.get(empId)
      return {
        year_month: yearMonth,
        employee_id: empId,
        salary_snapshot: prev?.salarySnapshot ?? null,
        allowance: prev?.allowance ?? 0,
        kpi_bonus: prev?.kpiBonus ?? 0,
        holiday_bonus: prev?.holidayBonus ?? 0,
        other_bonus: prev?.otherBonus ?? 0,
        bhxh_deduction: prev?.bhxhDeduction ?? 0,
        tax_deduction: prev?.taxDeduction ?? 0,
        violation_deduction: prev?.violationDeduction ?? 0,
        advance_payment: prev?.advancePayment ?? 0,
        payment_status: 'Đã thanh toán' as const,
        paid_at: prev?.paidAt ?? nowIso,
        notes: prev?.notes ?? null
      }
    })

    const { error } = await gate.client
      .from('payroll_adjustments')
      .upsert(upsertRows, { onConflict: 'year_month,employee_id' })

    if (error) {
      return { success: false, errorMessage: `Không thể đánh dấu đã thanh toán: ${error.message}` }
    }

    return { success: true, data: { updatedCount: upsertRows.length } }
  }

  async getNextEmployeeCode(): Promise<ServiceActionResult<string>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    const { data, error } = await gate.client.rpc('next_employee_code')
    if (!error && typeof data === 'string' && data.trim()) {
      return { success: true, data: data.trim() }
    }

    // Fallback if RPC not yet applied
    const { data: empCodes } = await gate.client.from('employees').select('emp_code')
    let maxNum = 0
    for (const row of empCodes ?? []) {
      const m = String(row.emp_code ?? '').match(/^NV(\d+)/i)
      if (m) {
        const n = Number(m[1])
        if (n > maxNum) maxNum = n
      }
    }
    const next = `NV${String(maxNum + 1).padStart(3, '0')}`
    return { success: true, data: next }
  }

  async createEmployee(
    payload: CreateEmployeePayload
  ): Promise<ServiceActionResult<EmployeeRecord>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    let empCode = payload.empCode?.trim().toUpperCase()
    if (!empCode) {
      const codeRes = await this.getNextEmployeeCode()
      if (!codeRes.success || !codeRes.data) {
        return { success: false, errorMessage: codeRes.errorMessage ?? 'Không thể sinh mã NV.' }
      }
      empCode = codeRes.data
    }

    const { data, error } = await gate.client
      .from('employees')
      .insert({
        emp_code: empCode,
        full_name: payload.fullName.trim(),
        dob: payload.dob?.trim() || null,
        gender: payload.gender ?? null,
        phone: payload.phone?.trim() || null,
        address: payload.address?.trim() || null,
        position: payload.position.trim() || 'Coach',
        base_salary: Math.max(0, Math.round(payload.baseSalary || 0)),
        hourly_rate: Math.max(0, Math.round(payload.hourlyRate || 0)),
        bank_name: payload.bankName?.trim() || null,
        bank_account: payload.bankAccount?.trim() || null,
        bank_holder: payload.bankHolder?.trim() || null,
        is_active: payload.isActive ?? true,
        display_order: payload.displayOrder ?? 0,
        notes: payload.notes?.trim() || null
      })
      .select('*')
      .single()

    if (error) {
      const msg =
        error.code === '23505'
          ? `Mã nhân sự "${empCode}" đã tồn tại.`
          : `Không thể thêm nhân sự: ${error.message}`
      return { success: false, errorMessage: msg }
    }

    return { success: true, data: mapEmployee(data as RawEmployeeRow) }
  }

  async updateEmployee(
    id: string,
    patch: UpdateEmployeePayload
  ): Promise<ServiceActionResult<EmployeeRecord>> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    const updateObj: Record<string, unknown> = {}
    if (patch.empCode !== undefined) updateObj.emp_code = patch.empCode.trim().toUpperCase()
    if (patch.fullName !== undefined) updateObj.full_name = patch.fullName.trim()
    if (patch.dob !== undefined) updateObj.dob = patch.dob?.trim() || null
    if (patch.gender !== undefined) updateObj.gender = patch.gender
    if (patch.phone !== undefined) updateObj.phone = patch.phone?.trim() || null
    if (patch.address !== undefined) updateObj.address = patch.address?.trim() || null
    if (patch.position !== undefined) updateObj.position = patch.position.trim()
    if (patch.baseSalary !== undefined) {
      updateObj.base_salary = Math.max(0, Math.round(patch.baseSalary))
    }
    if (patch.hourlyRate !== undefined) {
      updateObj.hourly_rate = Math.max(0, Math.round(patch.hourlyRate))
    }
    if (patch.bankName !== undefined) updateObj.bank_name = patch.bankName?.trim() || null
    if (patch.bankAccount !== undefined) updateObj.bank_account = patch.bankAccount?.trim() || null
    if (patch.bankHolder !== undefined) updateObj.bank_holder = patch.bankHolder?.trim() || null
    if (patch.isActive !== undefined) updateObj.is_active = Boolean(patch.isActive)
    if (patch.displayOrder !== undefined) updateObj.display_order = Number(patch.displayOrder) || 0
    if (patch.notes !== undefined) updateObj.notes = patch.notes?.trim() || null

    const { data, error } = await gate.client
      .from('employees')
      .update(updateObj)
      .eq('id', id)
      .select('*')
      .single()

    if (error) {
      const msg =
        error.code === '23505'
          ? 'Mã nhân sự đã tồn tại ở nhân sự khác.'
          : `Không thể cập nhật nhân sự: ${error.message}`
      return { success: false, errorMessage: msg }
    }

    return { success: true, data: mapEmployee(data as RawEmployeeRow) }
  }

  async toggleEmployeeActive(
    id: string,
    isActive: boolean
  ): Promise<ServiceActionResult<EmployeeRecord>> {
    return this.updateEmployee(id, { isActive })
  }

  async deleteEmployee(id: string): Promise<ServiceActionResult> {
    const gate = await this.ensureAdminOnline()
    if (!gate.ok) return { success: false, offline: gate.offline, errorMessage: gate.errorMessage }

    const { error } = await gate.client.from('employees').delete().eq('id', id)
    if (error) {
      return { success: false, errorMessage: `Không thể xóa nhân sự: ${error.message}` }
    }
    return { success: true }
  }
}
