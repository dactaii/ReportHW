import { useMemo } from 'react'
import { CalendarDays, PieChart } from 'lucide-react'
import {
  computeDailyCashflowRows,
  formatVnd,
  type CashflowSummary
} from '@shared/cashflow-helpers'
import { formatYmdToDmy } from '@shared/checkin-constants'
import type { CashflowEntryRecord } from '@shared/types'

export function CashflowBreakdownTab({
  entries,
  summary
}: {
  entries: CashflowEntryRecord[]
  summary: CashflowSummary
}): JSX.Element {
  const dailyRows = useMemo(() => computeDailyCashflowRows(entries, 'desc'), [entries])

  const expenseItems = summary.categoryBreakdown.expense
  const incomeItems = summary.categoryBreakdown.income

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden lg:grid-cols-12">
      {/* Left Card: Expense & Income Category Breakdown */}
      <section className="hw-card flex min-h-0 flex-col overflow-hidden lg:col-span-5">
        <div className="flex shrink-0 items-center justify-between border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <PieChart className="h-4 w-4 text-rose-500" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B] dark:text-slate-100">
              Cơ cấu khoản Chi theo danh mục
            </h3>
          </div>
          <span className="font-mono text-xs font-bold text-rose-600 tabular-nums dark:text-rose-400">
            {formatVnd(summary.totalExpense)}
          </span>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {expenseItems.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#64748B] dark:text-slate-400">
              Chưa có khoản Chi nào trong tháng này.
            </p>
          ) : (
            <div className="space-y-3">
              {expenseItems.map((item, idx) => (
                <div key={item.category} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-mono text-[12px] font-bold text-slate-400">
                        {idx + 1}.
                      </span>
                      <span className="truncate font-semibold text-[#1E293B] dark:text-slate-100">
                        {item.category}
                      </span>
                      <span className="shrink-0 text-[12px] text-[#64748B] dark:text-slate-400">
                        ({item.count} phiếu)
                      </span>
                    </div>
                    <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                      <span className="font-bold text-[#1E293B] dark:text-slate-100">
                        {formatVnd(item.amount)}
                      </span>
                      <span className="w-11 text-right text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">
                        {item.percentage.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-rose-100/80 dark:bg-rose-950/50">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 to-rose-400 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(2, item.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Secondary compact Income Breakdown */}
          {incomeItems.length > 0 && (
            <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
              <div className="mb-2.5 flex items-center justify-between">
                <h4 className="text-[12.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Cơ cấu khoản Thu theo danh mục
                </h4>
                <span className="font-mono text-xs font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                  {formatVnd(summary.totalIncome)}
                </span>
              </div>
              <div className="space-y-2.5">
                {incomeItems.map((item) => (
                  <div key={item.category} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-[#334155] dark:text-slate-200">
                        {item.category}{' '}
                        <span className="text-[12px] text-[#64748B]">({item.count})</span>
                      </span>
                      <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                        <span className="font-semibold text-[#1E293B] dark:text-slate-100">
                          {formatVnd(item.amount)}
                        </span>
                        <span className="w-11 text-right text-[12.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {item.percentage.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-100/80 dark:bg-emerald-950/50">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400"
                        style={{ width: `${Math.min(100, Math.max(2, item.percentage))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right Card: Daily Cashflow Aggregation Table */}
      <section className="hw-card flex min-h-0 flex-col overflow-hidden lg:col-span-7">
        <div className="flex shrink-0 items-center justify-between border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B] dark:text-slate-100">
              Tổng hợp dòng tiền theo ngày trong tháng
            </h3>
          </div>
          <span className="text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            {dailyRows.length} ngày có phát sinh
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {dailyRows.length === 0 ? (
            <p className="py-12 text-center text-xs text-[#64748B] dark:text-slate-400">
              Chưa có dữ liệu dòng tiền trong tháng này.
            </p>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-[#E6ECF5] bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Ngày</th>
                  <th className="px-3 py-2.5 text-center">Số phiếu</th>
                  <th className="px-3 py-2.5 text-right">Thu trong ngày</th>
                  <th className="px-3 py-2.5 text-right">Chi trong ngày</th>
                  <th className="px-4 py-2.5 text-right">Thuần trong ngày</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] dark:divide-slate-800/70">
                {dailyRows.map((d) => (
                  <tr
                    key={d.date}
                    className="transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/50"
                  >
                    <td className="px-4 py-2 font-mono font-semibold text-[#1E293B] dark:text-slate-100">
                      {formatYmdToDmy(d.date)}
                    </td>
                    <td className="px-3 py-2 text-center text-[#64748B] dark:text-slate-400">
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[12.5px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {d.entryCount}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                      {d.totalIncome > 0 ? `+${formatVnd(d.totalIncome)}` : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-rose-600 tabular-nums dark:text-rose-400">
                      {d.totalExpense > 0 ? `-${formatVnd(d.totalExpense)}` : '—'}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-bold tabular-nums">
                      <span
                        className={
                          d.netCashflow > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : d.netCashflow < 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500'
                        }
                      >
                        {formatVnd(d.netCashflow, { showSign: true })}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  )
}
