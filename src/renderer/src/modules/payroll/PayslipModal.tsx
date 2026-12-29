import { Building2, CheckCircle2, Clock, Copy, Printer, X } from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import {
  parseYearMonth,
  type ComputedEmployeePayrollRow,
  type PayrollMonthConfig
} from '@shared/payroll-helpers'

export function PayslipModal({
  open,
  yearMonth,
  row,
  config,
  onClose,
  onCopyText
}: {
  open: boolean
  yearMonth: string
  row: ComputedEmployeePayrollRow | null
  config: PayrollMonthConfig
  onClose: () => void
  onCopyText: (label: string, text: string) => void
}): JSX.Element | null {
  if (!open || !row) return null

  const { year, month } = parseYearMonth(yearMonth)
  const monthDisplay = `Tháng ${String(month).padStart(2, '0')}/${year}`
  const isPaid = row.paymentStatus === 'Đã thanh toán'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px] print:static print:bg-white print:p-0">
      <div className="hw-payslip-printable hw-card flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden print:max-h-none print:border-0 print:shadow-none">
        {/* Top Action Header (hidden when printing) */}
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3 dark:border-slate-800 print:hidden">
          <span className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
            Phiếu lương cá nhân — {monthDisplay}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="hw-btn-primary text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              In / Xuất phiếu lương
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Payslip Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6 print:overflow-visible">
          {/* Brand + Staff Identity Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6ECF5] pb-4 dark:border-slate-800">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#1677FF] dark:text-sky-400">
                Happy Warriors · Phiếu Lương {monthDisplay}
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-[#1E293B] dark:text-slate-100">
                {row.fullName}
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                Mã NV: <strong className="font-mono text-[#1E293B] dark:text-slate-200">{row.empCode}</strong> · Chức vụ:{' '}
                <strong className="text-[#1E293B] dark:text-slate-200">{row.position}</strong>
              </p>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${
                isPaid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              {isPaid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
              {row.paymentStatus}
            </span>
          </div>

          {/* Block 1: Attendance & Daily Rate */}
          <div className="rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              1. Khối Công &amp; Đơn Giá
            </h4>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-3">
              <KV label="Ngày công chuẩn" value={`${config.standardWorkdays} ngày`} />
              <KV label="Ngày đủ ca (x + OT1)" value={`${row.countXDisplay} ngày`} />
              <KV label="Nửa ngày (N)" value={`${row.countN} ngày`} />
              <KV label="Tăng ca OT (1.5 công)" value={`${row.countOT} ngày`} />
              <KV
                label="Tăng ca (OT1/TC1/TC2)"
                value={`${row.countOT1} / ${row.countTC1} / ${row.countTC2}`}
              />
              <KV label={`Làm ngày Lễ (×${config.holidayMultiplier})`} value={`${row.countHoliday} ngày`} />
              <KV label="Ngày nghỉ (OFF)" value={`${row.countOFF} ngày`} />
              <KV
                label="Tổng công quy đổi"
                value={
                  row.countHoliday > 0
                    ? `${row.convertedWorkdays} công (${row.regularWorkdays} + ${row.countHoliday} Lễ)`
                    : `${row.convertedWorkdays} công`
                }
                highlight
              />
              <KV label="Tiền lương 1 ngày" value={formatVnd(row.dailyWageRounded)} />
            </div>
          </div>

          {/* Block 2 & 3: Earnings & Deductions side by side */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Earnings (+) */}
            <div className="rounded-xl border border-emerald-200/70 bg-white p-4 dark:border-emerald-900/40 dark:bg-slate-900/40">
              <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                2. Thu Nhập (+)
              </h4>
              <div className="space-y-1.5 text-xs">
                <LineItem
                  label="Lương thỏa thuận"
                  value={formatVnd(row.effectiveBaseSalary)}
                  muted
                />
                <LineItem
                  label={
                    row.countHoliday > 0
                      ? `Lương công thường (${row.regularWorkdays} công)`
                      : 'Lương theo công'
                  }
                  value={formatVnd(row.baseSalaryEarned)}
                />
                <LineItem label="Lương tăng ca (OT1/TC1/TC2)" value={formatVnd(row.overtimePay)} />
                <LineItem
                  label={
                    row.countHoliday > 0
                      ? `Lương ngày Lễ (${row.countHoliday} ngày ×${config.holidayMultiplier})`
                      : 'Lương ngày Lễ'
                  }
                  value={formatVnd(row.holidayPay)}
                />
                <LineItem label="Phụ cấp" value={formatVnd(row.allowance)} />
                <LineItem label="Thưởng KPI" value={formatVnd(row.kpiBonus)} />
                <LineItem label="Thưởng Lễ / Tết" value={formatVnd(row.holidayBonus)} />
                <LineItem label="Bonus khác" value={formatVnd(row.otherBonus)} />
                <div className="mt-2 flex items-center justify-between border-t border-emerald-100 pt-2 font-bold text-emerald-700 dark:border-emerald-900/50 dark:text-emerald-300">
                  <span>Tổng thu nhập</span>
                  <span className="tabular-nums">{formatVnd(row.grossPay)}</span>
                </div>
              </div>
            </div>

            {/* Deductions & Advance (-) */}
            <div className="flex flex-col justify-between rounded-xl border border-rose-200/70 bg-white p-4 dark:border-rose-900/40 dark:bg-slate-900/40">
              <div>
                <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  3. Khấu Trừ &amp; Tạm Ứng (-)
                </h4>
                <div className="space-y-1.5 text-xs">
                  <LineItem label="Chi phí BHXH" value={formatVnd(row.bhxhDeduction)} />
                  <LineItem label="Thuế TNCN" value={formatVnd(row.taxDeduction)} />
                  <LineItem label="Trừ vi phạm" value={formatVnd(row.violationDeduction)} />
                  <div className="mt-2 flex items-center justify-between border-t border-rose-100 pt-2 font-semibold text-rose-700 dark:border-rose-900/50 dark:text-rose-300">
                    <span>Tổng khấu trừ</span>
                    <span className="tabular-nums">{formatVnd(row.totalDeductions)}</span>
                  </div>
                  <div className="pt-1">
                    <LineItem label="Trừ tạm ứng trong tháng" value={formatVnd(row.advancePayment)} />
                  </div>
                </div>
              </div>

              {row.notes && (
                <div className="mt-3 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-[#475569] dark:bg-slate-800/80 dark:text-slate-300">
                  <strong>Ghi chú:</strong> {row.notes}
                </div>
              )}
            </div>
          </div>

          {/* Highlighted Net Pay + Bank Transfer Info */}
          <div className="rounded-2xl border-2 border-[#1677FF]/25 bg-gradient-to-r from-[#EEF5FF] to-[#F8FAFF] p-4 dark:border-sky-800/60 dark:from-sky-950/50 dark:to-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
                  Thực nhận chuyển khoản
                </span>
                <div className="mt-0.5 text-2xl font-extrabold tabular-nums text-[#0F172A] dark:text-white">
                  {formatVnd(row.netPay)}
                </div>
              </div>

              <div className="rounded-xl border border-[#DCE8FF] bg-white px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center gap-1.5 font-bold text-[#1E293B] dark:text-slate-100">
                  <Building2 className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
                  <span>{row.bankName || 'Chưa cập nhật ngân hàng'}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-[#0D6EFD] dark:text-sky-300">
                    {row.bankAccount || '—'}
                  </span>
                  {row.bankAccount && (
                    <button
                      type="button"
                      onClick={() => onCopyText('Số tài khoản', row.bankAccount!)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-blue-50 hover:text-[#1677FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 print:hidden"
                    >
                      <Copy className="h-3 w-3" />
                      Copy STK
                    </button>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] text-[#64748B] dark:text-slate-400">
                  Chủ TK: <strong className="text-[#1E293B] dark:text-slate-200">{row.bankHolder || row.fullName}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function KV({
  label,
  value,
  highlight
}: {
  label: string
  value: string
  highlight?: boolean
}): JSX.Element {
  return (
    <div className="flex flex-col">
      <span className="text-[11px] text-[#64748B] dark:text-slate-400">{label}</span>
      <span
        className={`tabular-nums ${
          highlight
            ? 'font-extrabold text-[#0D6EFD] dark:text-sky-400'
            : 'font-semibold text-[#1E293B] dark:text-slate-200'
        }`}
      >
        {value}
      </span>
    </div>
  )
}

function LineItem({
  label,
  value,
  muted
}: {
  label: string
  value: string
  muted?: boolean
}): JSX.Element {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className={muted ? 'text-[#94A3B8] dark:text-slate-500' : 'text-[#475569] dark:text-slate-300'}>
        {label}
      </span>
      <span
        className={`tabular-nums ${
          muted
            ? 'font-medium text-[#64748B] dark:text-slate-400'
            : 'font-semibold text-[#1E293B] dark:text-slate-100'
        }`}
      >
        {value}
      </span>
    </div>
  )
}
