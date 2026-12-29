import { useMemo } from 'react'
import {
  CheckCircle2,
  Clock,
  FileText,
  SlidersHorizontal,
  Sparkles,
  Users,
  Wallet
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import {
  DEFAULT_PAYROLL_CONFIG,
  type ComputedEmployeePayrollRow,
  type PayrollMonthConfig,
  type PayrollMonthSummary,
  type PayrollPaymentStatus
} from '@shared/payroll-helpers'

export function PayrollSummaryTab({
  payrollRows,
  summary,
  config = { yearMonth: '', ...DEFAULT_PAYROLL_CONFIG },
  markingAllPaid,
  onTogglePaid,
  onMarkAllPaid,
  onOpenAdjustment,
  onOpenPayslip
}: {
  payrollRows: ComputedEmployeePayrollRow[]
  summary: PayrollMonthSummary
  config?: PayrollMonthConfig
  markingAllPaid: boolean
  onTogglePaid: (row: ComputedEmployeePayrollRow, nextStatus: PayrollPaymentStatus) => Promise<void>
  onMarkAllPaid: (employeeIds: string[]) => Promise<void>
  onOpenAdjustment: (row: ComputedEmployeePayrollRow) => void
  onOpenPayslip: (row: ComputedEmployeePayrollRow) => void
}): JSX.Element {
  const visibleRows = useMemo(
    () => payrollRows.filter((r) => r.isActive || r.hasActivity),
    [payrollRows]
  )

  const unpaidIds = useMemo(
    () =>
      visibleRows
        .filter((r) => r.hasActivity && r.paymentStatus !== 'Đã thanh toán')
        .map((r) => r.employeeId),
    [visibleRows]
  )

  const totals = useMemo(() => {
    return visibleRows.reduce(
      (acc, r) => {
        acc.baseSalary += r.effectiveBaseSalary
        acc.workdays += r.convertedWorkdays
        acc.overtimePay += r.overtimePay
        acc.holidayPay += r.holidayPay
        acc.additions += r.totalAdditions
        acc.deductions += r.totalDeductions
        acc.advance += r.advancePayment
        acc.netPay += r.netPay
        return acc
      },
      {
        baseSalary: 0,
        workdays: 0,
        overtimePay: 0,
        holidayPay: 0,
        additions: 0,
        deductions: 0,
        advance: 0,
        netPay: 0
      }
    )
  }, [visibleRows])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* 4 Compact KPI Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="hw-card flex items-center justify-between p-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              Tổng quỹ lương thực nhận
            </p>
            <p className="mt-1 whitespace-nowrap text-xl font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
              {formatVnd(summary.totalNetPay)}
            </p>
            <p className="mt-0.5 whitespace-nowrap text-[11px] text-[#64748B] dark:text-slate-400">
              Tổng thu nhập: {formatVnd(summary.totalGrossPay)}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <Wallet className="h-5 w-5" />
          </div>
        </div>

        <div className="hw-card flex items-center justify-between p-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              Nhân sự có công tháng này
            </p>
            <p className="mt-1 whitespace-nowrap text-xl font-extrabold tabular-nums text-[#0D6EFD] dark:text-sky-400">
              {summary.workingStaffCount} / {visibleRows.length} nhân sự
            </p>
            <p className="mt-0.5 whitespace-nowrap text-[11px] text-[#64748B] dark:text-slate-400">
              {summary.totalConvertedWorkdays} tổng công quy đổi
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1677FF] dark:bg-sky-950/60 dark:text-sky-400">
            <Users className="h-5 w-5" />
          </div>
        </div>

        <div className="hw-card flex items-center justify-between p-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              Tổng tăng ca &amp; OT Lễ
            </p>
            <p className="mt-1 whitespace-nowrap text-xl font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
              {formatVnd(summary.totalOvertimeAndHolidayPay)}
            </p>
            <p className="mt-0.5 whitespace-nowrap text-[11px] text-[#64748B] dark:text-slate-400">
              TC: {formatVnd(summary.totalOvertimePay)} · Lễ: {formatVnd(summary.totalHolidayPay)}
            </p>
          </div>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <Sparkles className="h-5 w-5" />
          </div>
        </div>

        <div className="hw-card flex items-center justify-between gap-2 p-3.5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              Tạm ứng &amp; Khấu trừ
            </p>
            <p className="mt-1 whitespace-nowrap text-xl font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
              {formatVnd(summary.totalAdvancePayment + summary.totalDeductions)}
            </p>
            <div className="mt-1 flex items-center gap-1.5">
              <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                Đã trả {summary.paidCount} / {summary.paidCount + summary.unpaidCount} người
              </span>
            </div>
          </div>
          {unpaidIds.length > 0 && (
            <button
              type="button"
              disabled={markingAllPaid}
              onClick={() => void onMarkAllPaid(unpaidIds)}
              className="hw-btn-emerald shrink-0 whitespace-nowrap px-2.5 py-1.5 text-[11px]"
              title="Đánh dấu tất cả nhân sự có công đã thanh toán"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Trả tất cả
            </button>
          )}
        </div>
      </div>

      {/* Payroll Summary Table */}
      <div className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        {visibleRows.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <p className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Chưa có dữ liệu bảng lương cho tháng này
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
              Hãy chấm công ở tab &quot;Bảng chấm công tháng&quot; để hệ thống tự động tính lương.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-full min-w-[1260px] border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-20 bg-[#F8FAFC] text-[#64748B] dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-center font-bold dark:border-slate-800 dark:bg-slate-900">
                    STT
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-left font-bold dark:border-slate-800 dark:bg-slate-900">
                    Mã NV
                  </th>
                  <th className="min-w-[175px] whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-left font-bold dark:border-slate-800 dark:bg-slate-900">
                    Họ và Tên / Chức vụ
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                    Lương thỏa thuận
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-center font-bold dark:border-slate-800 dark:bg-slate-900">
                    Công quy đổi
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-center font-bold dark:border-slate-800 dark:bg-slate-900">
                    Tăng ca
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                    Tiền tăng ca
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                    Lương Lễ (×{config.holidayMultiplier})
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                    Phụ cấp &amp; Thưởng
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                    Khấu trừ
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                    Tạm ứng
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-3 py-2.5 text-right font-extrabold text-[#1E293B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
                    Thực nhận
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-center font-bold dark:border-slate-800 dark:bg-slate-900">
                    Trạng thái
                  </th>
                  <th className="whitespace-nowrap border-b border-[#E6ECF5] bg-[#F8FAFC] px-3 py-2.5 text-right font-bold dark:border-slate-800 dark:bg-slate-900">
                    Thao tác
                  </th>
                </tr>
              </thead>

              <tbody>
                {visibleRows.map((row, idx) => {
                  const isPaid = row.paymentStatus === 'Đã thanh toán'
                  return (
                    <tr
                      key={row.employeeId}
                      className="transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/60"
                    >
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-center font-mono text-[#64748B] dark:border-slate-800 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 font-mono font-bold text-[#0D6EFD] dark:border-slate-800 dark:text-sky-400">
                        {row.empCode}
                      </td>
                      <td className="min-w-[175px] whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 dark:border-slate-800">
                        <div className="font-semibold text-[#1E293B] dark:text-slate-100">
                          {row.fullName}
                        </div>
                        <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                          {row.position}
                        </div>
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-right tabular-nums text-[#475569] dark:border-slate-800 dark:text-slate-300">
                        {formatVnd(row.effectiveBaseSalary)}
                        {row.isSalaryOverridden && (
                          <span
                            className="ml-1 rounded bg-blue-100 px-1 text-[10px] font-bold text-blue-700 dark:bg-sky-950 dark:text-sky-300"
                            title="Mức lương được điều chỉnh riêng cho tháng này"
                          >
                            Riêng
                          </span>
                        )}
                      </td>
                      <td
                        className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-center font-bold tabular-nums text-[#0D6EFD] dark:border-slate-800 dark:text-sky-400"
                        title={`x+OT1: ${row.countXDisplay} · N: ${row.countN} · OT: ${row.countOT} · Lễ: ${row.countHoliday} · OFF: ${row.countOFF}`}
                      >
                        <div>{row.convertedWorkdays}</div>
                        {row.countHoliday > 0 && (
                          <div className="text-[10.5px] font-semibold text-rose-400">
                            ({row.regularWorkdays} + {row.countHoliday} Lễ)
                          </div>
                        )}
                      </td>
                      <td
                        className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-center font-mono text-[11px] tabular-nums text-[#64748B] dark:border-slate-800 dark:text-slate-400"
                        title="OT1 / TC1 / TC2"
                      >
                        {row.countOT1}/{row.countTC1}/{row.countTC2}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-right tabular-nums text-amber-700 dark:border-slate-800 dark:text-amber-300">
                        {row.overtimePay > 0 ? formatVnd(row.overtimePay) : '—'}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:border-slate-800 dark:text-rose-400">
                        {row.holidayPay > 0 ? formatVnd(row.holidayPay) : '—'}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-right tabular-nums text-emerald-700 dark:border-slate-800 dark:text-emerald-400">
                        {row.totalAdditions > 0 ? `+${formatVnd(row.totalAdditions)}` : '—'}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:border-slate-800 dark:text-rose-400">
                        {row.totalDeductions > 0 ? `-${formatVnd(row.totalDeductions)}` : '—'}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:border-slate-800 dark:text-rose-400">
                        {row.advancePayment > 0 ? `-${formatVnd(row.advancePayment)}` : '—'}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-3 py-2.5 text-right text-sm font-extrabold tabular-nums text-[#0F172A] dark:border-slate-800 dark:text-white">
                        {formatVnd(row.netPay)}
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-2.5 py-2.5 text-center dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            void onTogglePaid(
                              row,
                              isPaid ? 'Chưa thanh toán' : 'Đã thanh toán'
                            )
                          }
                          className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                            isPaid
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          {isPaid ? (
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                          ) : (
                            <Clock className="h-3 w-3 shrink-0" />
                          )}
                          <span>{isPaid ? 'Đã trả' : 'Chưa trả'}</span>
                        </button>
                      </td>
                      <td className="whitespace-nowrap border-b border-[#EEF2F7] px-3 py-2.5 text-right dark:border-slate-800">
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onOpenAdjustment(row)}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE4F0] bg-white px-2 py-1 text-[11px] font-semibold text-[#475569] hover:border-[#1677FF] hover:text-[#1677FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                            title="Điều chỉnh phụ cấp, thưởng, phạt, tạm ứng"
                          >
                            <SlidersHorizontal className="h-3 w-3 shrink-0" />
                            <span>Điều chỉnh</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPayslip(row)}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#EEF5FF] px-2 py-1 text-[11px] font-bold text-[#0D6EFD] hover:bg-blue-100 dark:bg-sky-950/80 dark:text-sky-300 dark:hover:bg-sky-900/80"
                            title="Xem & in phiếu lương chi tiết"
                          >
                            <FileText className="h-3 w-3 shrink-0" />
                            <span>Phiếu lương</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>

              {/* Solid Opaque Sticky Footer Totals */}
              <tfoot className="sticky bottom-0 z-20 bg-[#EEF5FF] font-extrabold text-[#0F172A] shadow-[0_-4px_12px_-4px_rgba(15,23,42,0.12)] dark:bg-[#0f172a] dark:text-white dark:shadow-[0_-4px_12px_-4px_rgba(0,0,0,0.45)]">
                <tr>
                  <td
                    colSpan={3}
                    className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-3 py-2.5 text-left dark:border-slate-700 dark:bg-[#0f172a]"
                  >
                    TỔNG CỘNG ({visibleRows.length} nhân sự)
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-right tabular-nums dark:border-slate-700 dark:bg-[#0f172a]">
                    {formatVnd(totals.baseSalary)}
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-center tabular-nums text-[#0D6EFD] dark:border-slate-700 dark:bg-[#0f172a] dark:text-sky-300">
                    {Math.round(totals.workdays * 100) / 100}
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-center dark:border-slate-700 dark:bg-[#0f172a]">
                    —
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-right tabular-nums text-amber-700 dark:border-slate-700 dark:bg-[#0f172a] dark:text-amber-300">
                    {formatVnd(totals.overtimePay)}
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:border-slate-700 dark:bg-[#0f172a] dark:text-rose-300">
                    {formatVnd(totals.holidayPay)}
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-right tabular-nums text-emerald-700 dark:border-slate-700 dark:bg-[#0f172a] dark:text-emerald-300">
                    {formatVnd(totals.additions)}
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:border-slate-700 dark:bg-[#0f172a] dark:text-rose-300">
                    {formatVnd(totals.deductions)}
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:border-slate-700 dark:bg-[#0f172a] dark:text-rose-300">
                    {formatVnd(totals.advance)}
                  </td>
                  <td className="whitespace-nowrap border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-3 py-2.5 text-right text-sm tabular-nums text-emerald-700 dark:border-slate-700 dark:bg-[#0f172a] dark:text-emerald-300">
                    {formatVnd(totals.netPay)}
                  </td>
                  <td
                    colSpan={2}
                    className="border-t-2 border-[#DCE8FF] bg-[#EEF5FF] px-2.5 py-2.5 dark:border-slate-700 dark:bg-[#0f172a]"
                  />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
