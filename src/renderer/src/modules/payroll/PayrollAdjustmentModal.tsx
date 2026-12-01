import { useEffect, useMemo, useState } from 'react'
import { Calculator, Save, X } from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import {
  computeEmployeePayroll,
  type ComputedEmployeePayrollRow,
  type PayrollMonthConfig
} from '@shared/payroll-helpers'
import type {
  AttendanceRecord,
  EmployeeRecord,
  UpsertPayrollAdjustmentPayload
} from '@shared/types'

export function PayrollAdjustmentModal({
  open,
  yearMonth,
  employee,
  row,
  recordsForEmployee,
  config,
  saving,
  onClose,
  onSave
}: {
  open: boolean
  yearMonth: string
  employee: EmployeeRecord | null
  row: ComputedEmployeePayrollRow | null
  recordsForEmployee: AttendanceRecord[]
  config: PayrollMonthConfig
  saving: boolean
  onClose: () => void
  onSave: (payload: UpsertPayrollAdjustmentPayload) => Promise<void>
}): JSX.Element | null {
  const [salarySnapshot, setSalarySnapshot] = useState('')
  const [allowance, setAllowance] = useState('0')
  const [kpiBonus, setKpiBonus] = useState('0')
  const [holidayBonus, setHolidayBonus] = useState('0')
  const [otherBonus, setOtherBonus] = useState('0')
  const [bhxhDeduction, setBhxhDeduction] = useState('0')
  const [taxDeduction, setTaxDeduction] = useState('0')
  const [violationDeduction, setViolationDeduction] = useState('0')
  const [advancePayment, setAdvancePayment] = useState('0')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!open || !row) return
    setSalarySnapshot(row.isSalaryOverridden ? String(row.effectiveBaseSalary) : '')
    setAllowance(String(row.allowance))
    setKpiBonus(String(row.kpiBonus))
    setHolidayBonus(String(row.holidayBonus))
    setOtherBonus(String(row.otherBonus))
    setBhxhDeduction(String(row.bhxhDeduction))
    setTaxDeduction(String(row.taxDeduction))
    setViolationDeduction(String(row.violationDeduction))
    setAdvancePayment(String(row.advancePayment))
    setNotes(row.notes ?? '')
  }, [open, row])

  const livePreview = useMemo(() => {
    if (!employee) return null
    const parsedSnapshot =
      salarySnapshot.trim() === '' ? null : Math.max(0, Number(salarySnapshot) || 0)
    return computeEmployeePayroll(
      employee,
      recordsForEmployee,
      {
        salarySnapshot: parsedSnapshot,
        allowance: Math.max(0, Number(allowance) || 0),
        kpiBonus: Math.max(0, Number(kpiBonus) || 0),
        holidayBonus: Math.max(0, Number(holidayBonus) || 0),
        otherBonus: Math.max(0, Number(otherBonus) || 0),
        bhxhDeduction: Math.max(0, Number(bhxhDeduction) || 0),
        taxDeduction: Math.max(0, Number(taxDeduction) || 0),
        violationDeduction: Math.max(0, Number(violationDeduction) || 0),
        advancePayment: Math.max(0, Number(advancePayment) || 0),
        paymentStatus: row?.paymentStatus ?? 'Chưa thanh toán',
        notes: notes.trim() || null
      },
      config
    )
  }, [
    advancePayment,
    allowance,
    bhxhDeduction,
    config,
    employee,
    holidayBonus,
    kpiBonus,
    notes,
    otherBonus,
    recordsForEmployee,
    row?.paymentStatus,
    salarySnapshot,
    taxDeduction,
    violationDeduction
  ])

  if (!open || !employee || !row || !livePreview) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const parsedSnapshot =
      salarySnapshot.trim() === '' ? null : Math.max(0, Math.round(Number(salarySnapshot) || 0))
    await onSave({
      yearMonth,
      employeeId: employee.id,
      patch: {
        salarySnapshot: parsedSnapshot,
        allowance: Math.max(0, Math.round(Number(allowance) || 0)),
        kpiBonus: Math.max(0, Math.round(Number(kpiBonus) || 0)),
        holidayBonus: Math.max(0, Math.round(Number(holidayBonus) || 0)),
        otherBonus: Math.max(0, Math.round(Number(otherBonus) || 0)),
        bhxhDeduction: Math.max(0, Math.round(Number(bhxhDeduction) || 0)),
        taxDeduction: Math.max(0, Math.round(Number(taxDeduction) || 0)),
        violationDeduction: Math.max(0, Math.round(Number(violationDeduction) || 0)),
        advancePayment: Math.max(0, Math.round(Number(advancePayment) || 0)),
        notes: notes.trim() || null
      }
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="hw-card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Calculator className="h-4.5 w-4.5 text-[#1677FF] dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Điều chỉnh lương — {employee.fullName} ({employee.empCode})
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Kỳ lương {yearMonth} · Công quy đổi: <strong>{livePreview.convertedWorkdays}</strong>{' '}
                công
                {livePreview.countHoliday > 0
                  ? ` (${livePreview.regularWorkdays} thường + ${livePreview.countHoliday} Lễ ×3)`
                  : ''}{' '}
                · Lương hồ sơ: {formatVnd(employee.baseSalary)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Salary Snapshot Override */}
          <div className="rounded-xl border border-blue-100 bg-blue-50/50 p-3.5 dark:border-sky-900/50 dark:bg-sky-950/30">
            <label className="mb-1 block text-xs font-bold text-blue-900 dark:text-sky-200">
              Lương áp dụng riêng tháng {yearMonth} (để trống để dùng lương hồ sơ{' '}
              {formatVnd(employee.baseSalary)})
            </label>
            <input
              type="number"
              min={0}
              step={1}
              placeholder={`Mặc định: ${employee.baseSalary}`}
              value={salarySnapshot}
              onChange={(e) => setSalarySnapshot(e.target.value)}
              className="hw-input tabular-nums"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Additions */}
            <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Phụ cấp &amp; Thưởng (+)
              </p>
              <MoneyField label="Phụ cấp" value={allowance} onChange={setAllowance} />
              <MoneyField label="Thưởng KPI" value={kpiBonus} onChange={setKpiBonus} />
              <MoneyField label="Thưởng Lễ / Tết" value={holidayBonus} onChange={setHolidayBonus} />
              <MoneyField label="Bonus khác" value={otherBonus} onChange={setOtherBonus} />
            </div>

            {/* Deductions & Advance */}
            <div className="space-y-3 rounded-xl border border-rose-200/80 bg-rose-50/30 p-3.5 dark:border-rose-900/50 dark:bg-rose-950/20">
              <p className="text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                Khấu trừ &amp; Tạm ứng (-)
              </p>
              <MoneyField label="Chi phí BHXH" value={bhxhDeduction} onChange={setBhxhDeduction} />
              <MoneyField label="Thuế TNCN" value={taxDeduction} onChange={setTaxDeduction} />
              <MoneyField
                label="Trừ vi phạm"
                value={violationDeduction}
                onChange={setViolationDeduction}
              />
              <MoneyField label="Tạm ứng" value={advancePayment} onChange={setAdvancePayment} />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú phiếu lương
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ví dụ: Ứng tiền ngày 15, thưởng đạt KPI lớp nhóm..."
              className="hw-input"
            />
          </div>

          {/* Live Net Pay Preview Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DCE8FF] bg-[#F8FAFF] px-4 py-3 dark:border-slate-700 dark:bg-slate-800/80">
            <div className="space-y-0.5 text-xs text-[#64748B] dark:text-slate-400">
              <div>
                Tổng thu nhập:{' '}
                <strong className="tabular-nums text-[#1E293B] dark:text-slate-100">
                  {formatVnd(livePreview.grossPay)}
                </strong>
              </div>
              <div>
                Khấu trừ + Tạm ứng:{' '}
                <strong className="tabular-nums text-rose-600 dark:text-rose-400">
                  -{formatVnd(livePreview.totalDeductions + livePreview.advancePayment)}
                </strong>
              </div>
            </div>
            <div className="text-right">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                Thực nhận dự kiến
              </span>
              <span className="text-xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatVnd(livePreview.netPay)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
            <button type="button" onClick={onClose} className="hw-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Đang lưu...' : 'Lưu điều chỉnh'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function MoneyField({
  label,
  value,
  onChange
}: {
  label: string
  value: string
  onChange: (val: string) => void
}): JSX.Element {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-[#475569] dark:text-slate-300">
        {label} (VNĐ)
      </label>
      <input
        type="number"
        min={0}
        step={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="hw-input tabular-nums"
      />
    </div>
  )
}
