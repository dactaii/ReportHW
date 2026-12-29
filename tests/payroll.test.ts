import { describe, expect, it } from 'vitest'
import {
  computeEmployeePayroll,
  computePayrollMonthSummary,
  DEFAULT_PAYROLL_CONFIG,
  getMonthDaysMeta,
  normalizeAttendanceCode,
  type AttendanceCode,
  type PayrollAttendanceInput,
  type PayrollEmployeeInput
} from '@shared/payroll-helpers'
import { canAccessModule, canAccessPayroll, canAccessRoute } from '@shared/rbac'
import {
  parseAttendanceCsv,
  parseEmployeesCsv,
  parsePayrollAdjustmentsCsv,
  parsePayrollNumber,
  sanitizeVietnamesePhone
} from '../src/main/core/supabase/payroll-csv-importer'

function makeEmployee(overrides: Partial<PayrollEmployeeInput> = {}): PayrollEmployeeInput {
  return {
    id: 'emp-1',
    empCode: 'NV001',
    fullName: 'Nhân viên Test',
    position: 'Coach',
    baseSalary: 5_500_000,
    hourlyRate: 0,
    bankName: 'MB Bank',
    bankAccount: '0123456789',
    bankHolder: 'NHAN VIEN TEST',
    isActive: true,
    ...overrides
  }
}

function makeRecords(codes: AttendanceCode[], ym = '2026-10'): PayrollAttendanceInput[] {
  return codes.map((code, idx) => ({
    workDate: `${ym}-${String(idx + 1).padStart(2, '0')}`,
    code
  }))
}

describe('Payroll Calculation Engine (v1.7.0 — Real Gym BLT8/BLT9/BLT10 Cases)', () => {
  it('calculates OT1 as +1.0 workday + 50,000đ (NV015: 3.5M/26*27 + 5*50k = 3,884,615đ)', () => {
    const nv015 = makeEmployee({ empCode: 'NV015', baseSalary: 3_500_000 })
    // 22 x + 5 OT1 = 27 converted workdays + 5 * 50,000 = 250,000 OT pay
    const records = makeRecords([
      ...Array<AttendanceCode>(22).fill('x'),
      ...Array<AttendanceCode>(5).fill('OT1')
    ])

    const row = computeEmployeePayroll(nv015, records, null, DEFAULT_PAYROLL_CONFIG)

    expect(row.countXDisplay).toBe(27)
    expect(row.countOT1).toBe(5)
    expect(row.convertedWorkdays).toBe(27)
    expect(row.overtimePay).toBe(250_000)
    expect(row.grossPay).toBe(3_884_615)
    expect(row.netPay).toBe(3_884_615)
  })

  it('calculates TC1 as 0 workday + 80,000đ (NV008: 5 TC1 = 400k; NV010: 2 TC1 = 160k)', () => {
    const nv008 = makeEmployee({ empCode: 'NV008', baseSalary: 6_000_000 })
    const res008 = computeEmployeePayroll(
      nv008,
      makeRecords(Array<AttendanceCode>(5).fill('TC1')),
      null,
      DEFAULT_PAYROLL_CONFIG
    )
    expect(res008.convertedWorkdays).toBe(0)
    expect(res008.countTC1).toBe(5)
    expect(res008.overtimePay).toBe(400_000)
    expect(res008.netPay).toBe(400_000)

    const nv010 = makeEmployee({ empCode: 'NV010', baseSalary: 5_500_000 })
    const res010 = computeEmployeePayroll(
      nv010,
      makeRecords(Array<AttendanceCode>(2).fill('TC1')),
      null,
      DEFAULT_PAYROLL_CONFIG
    )
    expect(res010.convertedWorkdays).toBe(0)
    expect(res010.countTC1).toBe(2)
    expect(res010.overtimePay).toBe(160_000)
    expect(res010.netPay).toBe(160_000)
  })

  it('calculates Lễ as 1.0 workday + exact 4× daily wage total without 5× double-counting', () => {
    const nv003 = makeEmployee({ empCode: 'NV003', baseSalary: 5_500_000 })
    const res003 = computeEmployeePayroll(
      nv003,
      makeRecords(['Lễ']),
      null,
      DEFAULT_PAYROLL_CONFIG
    )
    expect(DEFAULT_PAYROLL_CONFIG.holidayMultiplier).toBe(4)
    expect(res003.convertedWorkdays).toBe(1)
    expect(res003.regularWorkdays).toBe(0)
    expect(res003.countHoliday).toBe(1)
    expect(res003.baseSalaryEarned).toBe(0)
    expect(res003.holidayPay).toBe(846_154)
    expect(res003.netPay).toBe(846_154)

    const nv007 = makeEmployee({ empCode: 'NV007', baseSalary: 7_500_000 })
    const res007 = computeEmployeePayroll(
      nv007,
      makeRecords(['Lễ']),
      null,
      DEFAULT_PAYROLL_CONFIG
    )
    expect(res007.convertedWorkdays).toBe(1)
    expect(res007.holidayPay).toBe(1_153_846)
    expect(res007.netPay).toBe(1_153_846)

    // 25 X days + 1 Lễ day = 26 worked days, paid (25*1 + 1*4) = 29× dailyRate (never 30×!)
    const nvMixed = makeEmployee({ empCode: 'NV099', baseSalary: 7_800_000 })
    const mixedRecords = makeRecords([
      ...Array<AttendanceCode>(25).fill('x'),
      'Lễ'
    ])
    const resMixed = computeEmployeePayroll(nvMixed, mixedRecords, null, DEFAULT_PAYROLL_CONFIG)
    expect(resMixed.countXDisplay).toBe(25)
    expect(resMixed.countHoliday).toBe(1)
    expect(resMixed.regularWorkdays).toBe(25)
    expect(resMixed.convertedWorkdays).toBe(26)
    // dailyWage = 7,800,000 / 26 = 300,000; 25 regular = 7,500,000; 1 Lễ (4×) = 1,200,000 -> total 8,700,000
    expect(resMixed.baseSalaryEarned).toBe(7_500_000)
    expect(resMixed.holidayPay).toBe(1_200_000)
    expect(resMixed.grossPay).toBe(8_700_000)
    expect(resMixed.netPay).toBe(8_700_000)

    // With half-day N: 24 X + 1 N (0.5) + 1 Lễ (1.0) = 25.5 worked days; pay = 24.5*300k + 4*300k = 8,550,000
    const halfMixed = makeRecords([
      ...Array<AttendanceCode>(24).fill('x'),
      'N',
      'Lễ'
    ])
    const resHalfMixed = computeEmployeePayroll(nvMixed, halfMixed, null, DEFAULT_PAYROLL_CONFIG)
    expect(resHalfMixed.regularWorkdays).toBe(24.5)
    expect(resHalfMixed.convertedWorkdays).toBe(25.5)
    expect(resHalfMixed.grossPay).toBe(8_550_000)
  })

  it('calculates OT as +1.5 workdays (distinct from N = +0.5 workday)', () => {
    const emp = makeEmployee({ empCode: 'NV050', baseSalary: 7_800_000 }) // 300,000 / day
    const records = makeRecords([
      ...Array<AttendanceCode>(10).fill('x'), // 10.0
      ...Array<AttendanceCode>(2).fill('OT'), // 3.0
      'N' // 0.5
    ])
    const row = computeEmployeePayroll(emp, records, null, DEFAULT_PAYROLL_CONFIG)
    expect(row.countXDisplay).toBe(10)
    expect(row.countOT).toBe(2)
    expect(row.countN).toBe(1)
    expect(row.regularWorkdays).toBe(13.5)
    expect(row.convertedWorkdays).toBe(13.5)
    expect(row.baseSalaryEarned).toBe(4_050_000)
    expect(row.netPay).toBe(4_050_000)
  })

  it('calculates N as +0.5 workday (NV006: 19 x + 3 N = 20.5 công, 7.5M/26*20.5 - 200k = 5,713,462đ)', () => {
    const nv006 = makeEmployee({ empCode: 'NV006', baseSalary: 7_500_000 })
    const records = makeRecords([
      ...Array<AttendanceCode>(19).fill('x'),
      ...Array<AttendanceCode>(3).fill('N')
    ])

    const row = computeEmployeePayroll(
      nv006,
      records,
      { violationDeduction: 200_000 },
      DEFAULT_PAYROLL_CONFIG
    )

    expect(row.countXDisplay).toBe(19)
    expect(row.countN).toBe(3)
    expect(row.convertedWorkdays).toBe(20.5)
    expect(row.grossPay).toBe(5_913_462)
    expect(row.totalDeductions).toBe(200_000)
    expect(row.netPay).toBe(5_713_462)
  })

  it('handles full deductions, advance, bonus & avoids floating-point residue (7.5M - 7.5M = 0)', () => {
    const emp = makeEmployee({ empCode: 'NV002', baseSalary: 7_500_000 })
    const records = makeRecords(Array<AttendanceCode>(26).fill('x'))

    const exactZero = computeEmployeePayroll(
      emp,
      records,
      { advancePayment: 7_500_000 },
      DEFAULT_PAYROLL_CONFIG
    )
    expect(exactZero.grossPay).toBe(7_500_000)
    expect(exactZero.netPay).toBe(0)
    expect(Object.is(exactZero.netPay, -0)).toBe(false)

    const withAll = computeEmployeePayroll(
      emp,
      records,
      {
        salarySnapshot: 8_000_000,
        allowance: 500_000,
        kpiBonus: 300_000,
        holidayBonus: 200_000,
        otherBonus: 100_000,
        bhxhDeduction: 400_000,
        taxDeduction: 100_000,
        violationDeduction: 50_000,
        advancePayment: 1_000_000,
        paymentStatus: 'Đã thanh toán'
      },
      DEFAULT_PAYROLL_CONFIG
    )
    expect(withAll.isSalaryOverridden).toBe(true)
    expect(withAll.totalAdditions).toBe(1_100_000)
    expect(withAll.grossPay).toBe(9_100_000)
    expect(withAll.totalDeductions).toBe(550_000)
    expect(withAll.netPay).toBe(7_550_000)

    const summary = computePayrollMonthSummary([exactZero, withAll])
    expect(summary.activeStaffCount).toBe(2)
    expect(summary.workingStaffCount).toBe(2)
    expect(summary.totalConvertedWorkdays).toBe(52)
    expect(summary.totalNetPay).toBe(7_550_000)
    expect(summary.paidCount).toBe(1)
    expect(summary.unpaidCount).toBe(1)
  })

  it('normalizes attendance codes and builds month calendar metadata accurately', () => {
    expect(normalizeAttendanceCode('X')).toBe('x')
    expect(normalizeAttendanceCode('x')).toBe('x')
    expect(normalizeAttendanceCode('le')).toBe('Lễ')
    expect(normalizeAttendanceCode('Lễ')).toBe('Lễ')
    expect(normalizeAttendanceCode('ot1')).toBe('OT1')
    expect(normalizeAttendanceCode('unknown')).toBeNull()

    const nov2026 = getMonthDaysMeta(2026, 11)
    expect(nov2026).toHaveLength(30)
    expect(nov2026[0].workDate).toBe('2026-11-01')
    expect(nov2026[0].weekdayLabel).toBe('CN')
    expect(nov2026[0].isSunday).toBe(true)
  })
})

describe('Payroll Legacy CSV Importer (v1.7.0)', () => {
  it('sanitizes Vietnam phone numbers and parses scientific notation salaries', () => {
    expect(sanitizeVietnamesePhone('.0589451827')).toEqual({
      phone: '0589451827',
      cleaned: true
    })
    expect(sanitizeVietnamesePhone('919424340')).toEqual({
      phone: '0919424340',
      cleaned: true
    })
    expect(sanitizeVietnamesePhone('0912345678')).toEqual({
      phone: '0912345678',
      cleaned: false
    })

    expect(parsePayrollNumber('5.5e+06')).toBe(5_500_000)
    expect(parsePayrollNumber('1e+07')).toBe(10_000_000)
    expect(parsePayrollNumber('7.500.000 ₫')).toBe(7_500_000)
  })

  it('parses Thông_tin_nhân_sự.csv, skips blank placeholder rows & TỔNG CỘNG footer', () => {
    const csv = [
      'THÔNG TIN CƠ BẢN/Mã NV,THÔNG TIN CÁ NHÂN/Họ và Tên,Năm sinh,Giới tính,SĐT,VỊ TRÍ/Vị Trí,THÔNG TIN LƯƠNG/Lương tháng(VNĐ),NGÂN HÀNG/Tên ngân hàng,NGÂN HÀNG/Số tài khoản,NGÂN HÀNG/Chủ tài khoản',
      'NV001,Nguyễn Văn An,1996,Nam,.0589451827,Manager,1e+07,MB Bank,0123456789,NGUYEN VAN AN',
      'NV004,,,,919424340,Coach,0,,,',
      'NV008-2,Trần Thị Bình,1998,Nữ,919424340,Lễ tân F,5.5e+06,Techcombank,1903999999,TRAN THI BINH',
      'NV017,,,,,,,,,',
      'TỔNG CỘNG,,,,,,15500000,,,'
    ].join('\n')

    const res = parseEmployeesCsv(csv)
    expect(res.employees).toHaveLength(2)
    expect(res.employees[0].empCode).toBe('NV001')
    expect(res.employees[0].phone).toBe('0589451827')
    expect(res.employees[0].baseSalary).toBe(10_000_000)

    expect(res.employees[1].empCode).toBe('NV008-2')
    expect(res.employees[1].phone).toBe('0919424340')
    expect(res.employees[1].baseSalary).toBe(5_500_000)
    expect(res.warnings.length).toBeGreaterThanOrEqual(2)
  })

  it('parses both horizontal (Tháng 7..11) and transposed (Tháng 6) attendance CSVs and normalizes X -> x', () => {
    const horizontalCsv = [
      'STT,Mã NV,Họ và Tên,Chức Vụ,1,2,3,4,5,6,7,8,9,10,Tổng x,Tổng OT1',
      '1,NV001,Nguyễn An,Coach,X,x,N,OFF,OT1,TC1,TC2,Lễ,OT,OUT,2,1'
    ].join('\n')

    const hRes = parseAttendanceCsv(horizontalCsv, '2026-10')
    expect(hRes.layout).toBe('horizontal')
    expect(hRes.records).toHaveLength(10)
    expect(hRes.records[0]).toEqual({ empCode: 'NV001', workDate: '2026-10-01', code: 'x' })
    expect(hRes.records[4]).toEqual({ empCode: 'NV001', workDate: '2026-10-05', code: 'OT1' })
    expect(hRes.records[7]).toEqual({ empCode: 'NV001', workDate: '2026-10-08', code: 'Lễ' })

    const transposedCsv = [
      'Ngày,Thứ,NV001,NV002,NV008-2',
      '1,T2,X,N,OFF',
      '2,T3,OT1,TC1,Lễ'
    ].join('\n')

    const tRes = parseAttendanceCsv(transposedCsv, '2026-06')
    expect(tRes.layout).toBe('transposed')
    expect(tRes.records).toHaveLength(6)
    expect(tRes.records).toContainEqual({ empCode: 'NV001', workDate: '2026-06-01', code: 'x' })
    expect(tRes.records).toContainEqual({ empCode: 'NV008-2', workDate: '2026-06-02', code: 'Lễ' })
  })

  it('extracts monthly payroll adjustments (Tạm ứng, Trừ vi phạm, Bonus) from BLT CSV', () => {
    const bltCsv = [
      'Mã NV,Họ và Tên,Phụ cấp,Bonus,Trừ vi phạm,Tạm ứng,Thực nhận',
      'NV001,Nguyễn An,300.000,500.000,0,1.000.000,9.800.000',
      'NV006,Lê Cường,0,0,200.000,0,5.713.462',
      'NV009,Trống,0,0,0,0,5.000.000'
    ].join('\n')

    const res = parsePayrollAdjustmentsCsv(bltCsv, '2026-10')
    expect(res.adjustments).toHaveLength(2)
    expect(res.adjustments[0]).toMatchObject({
      empCode: 'NV001',
      allowance: 300_000,
      otherBonus: 500_000,
      advancePayment: 1_000_000
    })
    expect(res.adjustments[1]).toMatchObject({
      empCode: 'NV006',
      violationDeduction: 200_000
    })
  })
})

describe('Strict Admin-Only RBAC for Bảng chấm công (v1.7.0)', () => {
  it('denies receptionist and grants admin access to payroll routes', () => {
    expect(canAccessRoute('receptionist', 'payroll-attendance')).toBe(false)
    expect(canAccessRoute('admin', 'payroll-attendance')).toBe(true)
    expect(canAccessModule('receptionist', 'admin-attendance')).toBe(false)
    expect(canAccessModule('admin', 'admin-attendance')).toBe(true)
    expect(canAccessPayroll('receptionist')).toBe(false)
    expect(canAccessPayroll('admin')).toBe(true)
    expect(canAccessPayroll(null)).toBe(false)
  })
})
