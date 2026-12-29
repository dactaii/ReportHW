import { useMemo, useState } from 'react'
import { CheckCircle2, Edit3, Search, Trash2 } from 'lucide-react'
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import {
  formatRevenueVnd,
  formatYearMonthVi,
  isInstallmentPaymentPlan,
  OFFICIAL_REVENUE_PACKAGES,
  summarizeOrderInstallments,
  toYearMonth
} from '@shared/revenue-helpers'
import type { RevenueOrderRecord } from '@shared/types'

export type OrdersFilterPill = 'all' | 'challenge' | 'debt' | 'passed' | 'voucher'

export function RevenueOrdersTab({
  orders,
  yearMonth,
  initialFilterPill,
  onEditOrder,
  onDeleteOrder,
  onMarkInstallment2Paid
}: {
  orders: RevenueOrderRecord[]
  yearMonth: string
  initialFilterPill?: OrdersFilterPill
  onEditOrder: (order: RevenueOrderRecord) => void
  onDeleteOrder: (order: RevenueOrderRecord) => void
  onMarkInstallment2Paid: (order: RevenueOrderRecord, paidDate: string) => Promise<void>
}): JSX.Element {
  const [search, setSearch] = useState('')
  const [periodMode, setPeriodMode] = useState<'month' | 'all'>(
    initialFilterPill === 'debt' ? 'all' : 'month'
  )
  const [filterPill, setFilterPill] = useState<OrdersFilterPill>(initialFilterPill ?? 'all')
  const [packageFilter, setPackageFilter] = useState<string>('all')
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)

  const debtCountAll = useMemo(
    () =>
      orders.filter((o) => {
        if (Array.isArray(o.installmentSchedule) && o.installmentSchedule.length > 0) {
          return o.installmentSchedule.some((i) => i.status === 'Chưa thu' && i.amount > 0)
        }
        return o.installment2Status === 'Chưa thu'
      }).length,
    [orders]
  )

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders.filter((o) => {
      if (periodMode === 'month' && toYearMonth(o.dataMonth) !== yearMonth) {
        return false
      }
      if (filterPill === 'challenge' && !o.isChallenge) return false
      if (filterPill === 'debt') {
        const isUnpaid =
          Array.isArray(o.installmentSchedule) && o.installmentSchedule.length > 0
            ? o.installmentSchedule.some((i) => i.status === 'Chưa thu' && i.amount > 0)
            : o.installment2Status === 'Chưa thu'
        if (!isUnpaid) return false
      }
      if (filterPill === 'passed' && !(o.isChallenge && o.challengePassed)) return false
      if (filterPill === 'voucher' && o.voucherAmount <= 0) return false
      if (packageFilter !== 'all' && o.packageType !== packageFilter) return false

      if (q) {
        const hay = `${o.memberCode} ${o.memberName} ${o.phone ?? ''} ${o.packageType} ${o.notes ?? ''} ${o.coachName ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [filterPill, orders, packageFilter, periodMode, search, yearMonth])

  const totals = useMemo(() => {
    let voucher = 0
    let finalAmt = 0
    let debtAmt = 0
    for (const o of filteredOrders) {
      voucher += o.voucherAmount
      finalAmt += o.finalAmount
      if (o.installment2Status === 'Chưa thu') {
        debtAmt += o.installment2Amount
      }
    }
    return { count: filteredOrders.length, voucher, finalAmt, debtAmt }
  }, [filteredOrders])

  const handlePayInstallment2 = async (order: RevenueOrderRecord): Promise<void> => {
    setBusyOrderId(order.id)
    try {
      await onMarkInstallment2Paid(order, getVnTodayDateString())
    } finally {
      setBusyOrderId(null)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Filter Toolbar */}
      <div className="hw-card flex flex-wrap items-center justify-between gap-2.5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-60">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên, Mã KH, SĐT, ghi chú..."
              className="hw-input py-1.5 pl-8 text-xs"
            />
          </div>

          {/* Period Toggle */}
          <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setPeriodMode('month')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                periodMode === 'month'
                  ? 'bg-white text-[#1677FF] shadow-sm dark:bg-slate-900 dark:text-sky-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Tháng {formatYearMonthVi(yearMonth)}
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('all')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                periodMode === 'all'
                  ? 'bg-white text-[#1677FF] shadow-sm dark:bg-slate-900 dark:text-sky-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Tất cả thời gian
            </button>
          </div>

          <select
            value={packageFilter}
            onChange={(e) => setPackageFilter(e.target.value)}
            className="hw-input w-auto py-1.5 text-xs"
          >
            <option value="all">Tất cả gói</option>
            {OFFICIAL_REVENUE_PACKAGES.map((pkg) => (
              <option key={pkg} value={pkg}>
                {pkg}
              </option>
            ))}
          </select>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <FilterPillButton
            active={filterPill === 'all'}
            onClick={() => setFilterPill('all')}
            label="Tất cả"
          />
          <FilterPillButton
            active={filterPill === 'challenge'}
            onClick={() => setFilterPill('challenge')}
            label="Chỉ Challenge"
          />
          <FilterPillButton
            active={filterPill === 'debt'}
            onClick={() => {
              setFilterPill('debt')
              setPeriodMode('all')
            }}
            label="Còn nợ Đợt 2"
            badge={debtCountAll > 0 ? debtCountAll : undefined}
            tone="amber"
          />
          <FilterPillButton
            active={filterPill === 'passed'}
            onClick={() => setFilterPill('passed')}
            label="Đã Pass Challenge"
          />
          <FilterPillButton
            active={filterPill === 'voucher'}
            onClick={() => setFilterPill('voucher')}
            label="Có Voucher"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC] shadow-[0_1px_0_#E6ECF5] dark:bg-slate-800 dark:shadow-[0_1px_0_#334155]">
              <tr className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                <th className="whitespace-nowrap px-3 py-2.5">Mã KH</th>
                <th className="whitespace-nowrap px-3 py-2.5">Họ và Tên</th>
                <th className="whitespace-nowrap px-3 py-2.5">Gói tập</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Voucher</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Thành tiền</th>
                <th className="whitespace-nowrap px-3 py-2.5">Thanh toán</th>
                <th className="whitespace-nowrap px-3 py-2.5">Ngày TT / Kỳ</th>
                <th className="whitespace-nowrap px-3 py-2.5">Thời hạn</th>
                <th className="whitespace-nowrap px-3 py-2.5">Challenge</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-10 text-center text-sm text-[#64748B] dark:text-slate-400"
                  >
                    Không có đơn hàng nào khớp với bộ lọc hiện tại.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => (
                  <tr
                    key={o.id}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-bold text-[#1677FF] dark:text-sky-400">
                      {o.memberCode}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#1E293B] dark:text-slate-100">
                        {o.memberName}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-[#64748B] dark:text-slate-400">
                        {o.phone && <span>{o.phone}</span>}
                        {o.coachName && <span>· {o.coachName}</span>}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex items-center gap-1">
                        <span
                          className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            o.isChallenge
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : o.serviceType === 'PT 1:1'
                                ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                                : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                          }`}
                        >
                          {o.packageType}
                        </span>
                        {o.serviceType === 'PT 1:1' && (
                          <span className="whitespace-nowrap rounded bg-slate-100 px-1 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            PT cũ
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-violet-700 dark:text-violet-400">
                      {o.voucherAmount > 0 ? formatRevenueVnd(o.voucherAmount) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatRevenueVnd(o.finalAmount)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {o.paymentMethod === 'Chuyển khoản'
                            ? 'CK'
                            : o.paymentMethod === 'Tiền mặt'
                              ? 'TM'
                              : 'Khác'}
                        </span>
                        {!isInstallmentPaymentPlan(o.paymentPlan) ? (
                          <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            Đủ
                          </span>
                        ) : (() => {
                          const s = summarizeOrderInstallments(o)
                          const unpaid = s.remainingAmount > 0
                          return (
                            <>
                              <span
                                className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                                  unpaid
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                }`}
                                title={
                                  s.nextUnpaid?.dueDate
                                    ? `Hạn Đợt ${s.nextUnpaid.index}: ${formatYmdToDmy(s.nextUnpaid.dueDate)}`
                                    : undefined
                                }
                              >
                                {unpaid
                                  ? `Còn ${s.paidCount}/${s.totalCount} · Nợ ${formatRevenueVnd(s.remainingAmount)}`
                                  : `Đủ ${s.totalCount} đợt`}
                              </span>
                              {unpaid && s.nextUnpaid && (
                                <button
                                  type="button"
                                  disabled={busyOrderId === o.id}
                                  onClick={() => void handlePayInstallment2(o)}
                                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Thu Đợt {s.nextUnpaid.index}
                                </button>
                              )}
                            </>
                          )
                        })()}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      <div className="text-[#1E293B] dark:text-slate-200">
                        {o.paymentDate ? formatYmdToDmy(o.paymentDate) : '—'}
                      </div>
                      <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                        {formatYearMonthVi(o.dataMonth)}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[#475569] dark:text-slate-300">
                      {o.startDate ? formatYmdToDmy(o.startDate) : '—'} →{' '}
                      {o.endDate ? formatYmdToDmy(o.endDate) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {o.isChallenge ? (
                        <div className="flex items-center gap-1">
                          {o.challengePassed && (
                            <span className="whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              PASS
                            </span>
                          )}
                          {o.challengeBack && (
                            <span className="whitespace-nowrap rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              BACK
                            </span>
                          )}
                          {o.refundRewardType !== 'Không' && (
                            <span className="whitespace-nowrap rounded-full bg-violet-100 px-2 py-0.5 text-[10.5px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                              {o.refundRewardType}
                            </span>
                          )}
                          {!o.challengePassed && !o.challengeBack && o.refundRewardType === 'Không' && (
                            <span className="text-slate-400">Đang tập</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditOrder(o)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE4F0] bg-white px-2 py-1 text-[11px] font-semibold text-[#1E293B] hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Edit3 className="h-3 w-3" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteOrder(o)}
                          title="Xóa đơn"
                          className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-600 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="sticky bottom-0 z-10 bg-[#F1F5F9] shadow-[0_-1px_0_#CBD5E1] dark:bg-slate-800 dark:shadow-[0_-1px_0_#475569]">
              <tr className="font-bold text-[#1E293B] dark:text-slate-100">
                <td colSpan={3} className="whitespace-nowrap px-3 py-2.5">
                  TỔNG CỘNG ({totals.count} đơn)
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-violet-700 dark:text-violet-400">
                  {formatRevenueVnd(totals.voucher)}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatRevenueVnd(totals.finalAmt)}
                </td>
                <td colSpan={5} className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                  {totals.debtAmt > 0 ? (
                    <span className="text-amber-700 dark:text-amber-300">
                      Tổng nợ Đợt 2 chưa thu: {formatRevenueVnd(totals.debtAmt)}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#64748B] dark:text-slate-400">
                      Không có công nợ Đợt 2 trong danh sách này
                    </span>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  )
}

function FilterPillButton({
  active,
  label,
  badge,
  tone,
  onClick
}: {
  active: boolean
  label: string
  badge?: number
  tone?: 'amber'
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
        active
          ? tone === 'amber'
            ? 'border-amber-500 bg-amber-500 text-white'
            : 'border-[#1677FF] bg-[#1677FF] text-white'
          : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
      }`}
    >
      <span>{label}</span>
      {badge !== undefined && (
        <span
          className={`rounded-full px-1.5 py-0 text-[10.5px] font-bold tabular-nums ${
            active
              ? 'bg-white/25 text-white'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  )
}
