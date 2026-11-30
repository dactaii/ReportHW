import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  Award,
  Check,
  Edit3,
  Pencil,
  Receipt,
  Sparkles,
  Tag,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X
} from 'lucide-react'
import { formatYmdToDmy } from '@shared/checkin-constants'
import {
  formatRevenueVnd,
  formatYearMonthVi,
  toYearMonth
} from '@shared/revenue-helpers'
import type {
  RevenueOrderRecord,
  RevenueOverviewResult,
  UpsertRevenueFunnelPayload
} from '@shared/types'

export function RevenueDashboardTab({
  overview,
  onSelectMonth,
  onJumpToDebtOrders,
  onJumpToPendingRefunds,
  onEditOrder,
  onSaveFunnel
}: {
  overview: RevenueOverviewResult
  onSelectMonth: (yearMonth: string) => void
  onJumpToDebtOrders: () => void
  onJumpToPendingRefunds: () => void
  onEditOrder: (order: RevenueOrderRecord) => void
  onSaveFunnel: (payload: UpsertRevenueFunnelPayload) => Promise<void>
}): JSX.Element {
  const {
    yearMonth,
    selectedMonthStats: stat,
    monthlyStats,
    allTimeTotals,
    installmentDebt,
    refunds,
    orders,
    funnelStats,
    selectedMonthChallengeMetrics: monthChallenge
  } = overview

  const [editingFunnel, setEditingFunnel] = useState(false)
  const [messInput, setMessInput] = useState(String(funnelStats.messLeadsCount))
  const [trialOverrideInput, setTrialOverrideInput] = useState(
    funnelStats.trialOverride !== null ? String(funnelStats.trialOverride) : ''
  )
  const [savingFunnel, setSavingFunnel] = useState(false)

  useEffect(() => {
    setMessInput(String(funnelStats.messLeadsCount))
    setTrialOverrideInput(
      funnelStats.trialOverride !== null ? String(funnelStats.trialOverride) : ''
    )
    setEditingFunnel(false)
  }, [funnelStats.messLeadsCount, funnelStats.trialOverride, yearMonth])

  const pendingRefunds = refunds.filter((r) => r.payoutStatus === 'Chờ chi')
  const pendingRefundsTotal = pendingRefunds.reduce((sum, r) => sum + r.refundAmount, 0)

  const monthOrders = orders.filter((o) => toYearMonth(o.dataMonth) === yearMonth)
  const hasAnyPtLegacy = monthlyStats.some((m) => m.ptLegacyCount > 0)

  const handleSaveFunnelSubmit = async (): Promise<void> => {
    setSavingFunnel(true)
    try {
      await onSaveFunnel({
        yearMonth,
        messLeadsCount: Math.max(0, Math.round(Number(messInput) || 0)),
        trialOverride:
          trialOverrideInput.trim() === ''
            ? null
            : Math.max(0, Math.round(Number(trialOverrideInput) || 0)),
        notes: funnelStats.notes
      })
      setEditingFunnel(false)
    } finally {
      setSavingFunnel(false)
    }
  }

  const maxFunnelVal = Math.max(
    1,
    funnelStats.computed.messLeads,
    funnelStats.computed.trialCount,
    funnelStats.computed.challengeCount,
    funnelStats.computed.memberUpgradesCount
  )

  return (
    <div className="space-y-4 pb-6">
      {/* 6 Compact KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          title="DOANH THU TÍNH HOA HỒNG"
          value={formatRevenueVnd(stat.commissionRevenue)}
          caption={`Kỳ ${stat.monthLabel}`}
          icon={TrendingUp}
          tone="blue"
        />
        <KpiCard
          title="CHI PHÍ HOÀN TIỀN"
          value={formatRevenueVnd(stat.refundPaidCost)}
          caption={
            stat.refundPendingCost > 0
              ? `Đang chờ chi: ${formatRevenueVnd(stat.refundPendingCost)}`
              : 'Đã chi trong tháng'
          }
          icon={TrendingDown}
          tone="rose"
        />
        <KpiCard
          title="DOANH THU THỰC NHẬN"
          value={formatRevenueVnd(stat.netRevenue)}
          caption="DT Hoa hồng − Hoàn tiền"
          icon={Wallet}
          tone="emerald"
          highlight
        />
        <KpiCard
          title="SỐ ĐƠN / HỌC VIÊN"
          value={`${stat.orderCount} đơn`}
          caption={`${stat.challengeCount} gói Challenge`}
          icon={Users}
          tone="cyan"
        />
        <KpiCard
          title="TỔNG VOUCHER GIẢM"
          value={formatRevenueVnd(stat.totalVoucher)}
          caption={`Ưu đãi kỳ ${stat.monthLabel}`}
          icon={Tag}
          tone="violet"
        />
        <KpiCard
          title="DOANH THU TB / ĐƠN"
          value={formatRevenueVnd(stat.avgRevenuePerOrder)}
          caption="DT Thực nhận / Số đơn"
          icon={Award}
          tone="amber"
        />
      </div>

      {/* Actionable Alerts Strip (only shown when non-zero) */}
      {(installmentDebt.unpaidInstallmentCount > 0 || pendingRefunds.length > 0) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {installmentDebt.unpaidInstallmentCount > 0 && (
            <button
              type="button"
              onClick={onJumpToDebtOrders}
              className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span className="whitespace-nowrap">
                {installmentDebt.unpaidInstallmentCount} đơn thanh toán 2 đợt đang Chưa thu:
              </span>
              <span className="whitespace-nowrap font-bold tabular-nums">
                {formatRevenueVnd(installmentDebt.unpaidInstallmentTotal)}
              </span>
            </button>
          )}

          {pendingRefunds.length > 0 && (
            <button
              type="button"
              onClick={onJumpToPendingRefunds}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80"
            >
              <Receipt className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span className="whitespace-nowrap">
                {pendingRefunds.length} phiếu hoàn tiền đang Chờ chi:
              </span>
              <span className="whitespace-nowrap font-bold tabular-nums">
                {formatRevenueVnd(pendingRefundsTotal)}
              </span>
            </button>
          )}
        </div>
      )}

      {/* 2 Side-by-Side Executive Cards */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left (Wide): Monthly Revenue Summary Table */}
        <div className="hw-card flex flex-col overflow-hidden xl:col-span-8">
          <div className="flex items-center justify-between border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Bảng tổng hợp Doanh thu theo các tháng
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Nhấn vào một tháng để xem chi tiết KPI &amp; đơn hàng của tháng đó
              </p>
            </div>
            <span className="rounded-full bg-[#EEF5FF] px-2.5 py-1 text-xs font-semibold text-[#1677FF] dark:bg-sky-950/60 dark:text-sky-300">
              {monthlyStats.length} kỳ dữ liệu
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#EEF2F7] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                  <th className="whitespace-nowrap px-3 py-2.5">Tháng</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">Số đơn</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">Member</th>
                  {hasAnyPtLegacy && (
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-right" title="Đơn PT 1:1 lịch sử">
                      PT (Cũ)
                    </th>
                  )}
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">Challenge</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">Voucher</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">DT Hoa hồng</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">Hoàn tiền</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">DT Thực nhận</th>
                  <th className="whitespace-nowrap px-2.5 py-2.5 text-right">DT TB</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right">Tỷ lệ %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
                {monthlyStats.length === 0 ? (
                  <tr>
                    <td
                      colSpan={hasAnyPtLegacy ? 11 : 10}
                      className="px-4 py-8 text-center text-sm text-[#64748B] dark:text-slate-400"
                    >
                      Chưa có dữ liệu doanh thu nào. Nhấn <strong>+ Ghi nhận doanh thu</strong> hoặc{' '}
                      <strong>Nhập CSV cũ</strong> để bắt đầu.
                    </td>
                  </tr>
                ) : (
                  monthlyStats.map((m) => {
                    const isSelected = m.yearMonth === yearMonth
                    return (
                      <tr
                        key={m.yearMonth}
                        onClick={() => onSelectMonth(m.yearMonth)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#EEF5FF] font-semibold dark:bg-sky-950/50'
                            : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-bold ${
                              isSelected
                                ? 'bg-[#1677FF] text-white'
                                : 'bg-slate-100 text-[#1E293B] dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {m.monthLabel}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-[#1E293B] dark:text-slate-200">
                          {m.orderCount}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-[#475569] dark:text-slate-300">
                          {m.memberCount}
                        </td>
                        {hasAnyPtLegacy && (
                          <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-slate-400">
                            {m.ptLegacyCount > 0 ? m.ptLegacyCount : '—'}
                          </td>
                        )}
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-cyan-700 dark:text-cyan-400">
                          {m.challengeCount}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-violet-700 dark:text-violet-400">
                          {m.totalVoucher > 0 ? formatRevenueVnd(m.totalVoucher) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-semibold tabular-nums text-blue-700 dark:text-sky-400">
                          {formatRevenueVnd(m.commissionRevenue)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                          {m.refundPaidCost > 0 ? formatRevenueVnd(m.refundPaidCost) : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatRevenueVnd(m.netRevenue)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-[#475569] dark:text-slate-300">
                          {formatRevenueVnd(m.avgRevenuePerOrder)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                          <div className="inline-flex items-center justify-end gap-2">
                            <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-slate-200 sm:block dark:bg-slate-700">
                              <div
                                className="h-full rounded-full bg-emerald-500"
                                style={{ width: `${Math.min(100, Math.max(0, m.revenueSharePct))}%` }}
                              />
                            </div>
                            <span className="w-11 text-right font-semibold text-[#1E293B] dark:text-slate-200">
                              {m.revenueSharePct.toFixed(1)}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
              {monthlyStats.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-[#DCE4F0] bg-[#F1F5F9] font-bold text-[#1E293B] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                    <td className="whitespace-nowrap px-3 py-2.5">TỔNG CỘNG</td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums">
                      {allTimeTotals.orderCount}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums">
                      {allTimeTotals.memberCount}
                    </td>
                    {hasAnyPtLegacy && (
                      <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums">
                        {allTimeTotals.ptLegacyCount}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-cyan-700 dark:text-cyan-400">
                      {allTimeTotals.challengeCount}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-violet-700 dark:text-violet-400">
                      {formatRevenueVnd(allTimeTotals.totalVoucher)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-blue-700 dark:text-sky-400">
                      {formatRevenueVnd(allTimeTotals.commissionRevenue)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-rose-600 dark:text-rose-400">
                      {formatRevenueVnd(allTimeTotals.refundPaidCost)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatRevenueVnd(allTimeTotals.netRevenue)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums">
                      {formatRevenueVnd(allTimeTotals.avgRevenuePerOrder)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">100%</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* Right: Conversion Funnel & Challenge Performance */}
        <div className="hw-card flex flex-col justify-between p-4 xl:col-span-4">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
                <div>
                  <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                    Phễu chuyển đổi ({stat.monthLabel})
                  </h3>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                    Mess → Trial → Challenge → Lên gói
                  </p>
                </div>
              </div>

              {!editingFunnel ? (
                <button
                  type="button"
                  onClick={() => setEditingFunnel(true)}
                  title="Nhập số lượng Mess / Trial thủ công"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-2 py-1 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Pencil className="h-3 w-3" />
                  Nhập Mess
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={savingFunnel}
                    onClick={() => void handleSaveFunnelSubmit()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1677FF] px-2 py-1 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
                  >
                    <Check className="h-3 w-3" />
                    Lưu
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingFunnel(false)}
                    className="rounded-lg border border-[#DCE4F0] p-1 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {editingFunnel && (
              <div className="mb-3 grid grid-cols-2 gap-2 rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#475569] dark:text-slate-300">
                    Tiếp cận Mess
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={messInput}
                    onChange={(e) => setMessInput(e.target.value)}
                    className="hw-input py-1 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#475569] dark:text-slate-300">
                    Trial (trống = tự đếm: {funnelStats.autoTrialCount})
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder={`Tự động (${funnelStats.autoTrialCount})`}
                    value={trialOverrideInput}
                    onChange={(e) => setTrialOverrideInput(e.target.value)}
                    className="hw-input py-1 text-xs tabular-nums"
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              <FunnelStepBar
                label="1. Tiếp cận Mess"
                value={funnelStats.computed.messLeads}
                maxVal={maxFunnelVal}
                colorClass="bg-blue-500"
              />
              <FunnelConnector pct={funnelStats.computed.messToTrialPct} label="Mess → Trial" />
              <FunnelStepBar
                label={
                  funnelStats.trialOverride !== null
                    ? '2. Đến Trial (thủ công)'
                    : '2. Đến Trial (tự động từ Check-in)'
                }
                value={funnelStats.computed.trialCount}
                maxVal={maxFunnelVal}
                colorClass="bg-cyan-500"
              />
              <FunnelConnector
                pct={funnelStats.computed.trialToChallengePct}
                label="Trial → Challenge"
              />
              <FunnelStepBar
                label="3. Tham gia Challenge"
                value={funnelStats.computed.challengeCount}
                maxVal={maxFunnelVal}
                colorClass="bg-amber-500"
              />
              <FunnelConnector
                pct={funnelStats.computed.challengeToMemberPct}
                label="Challenge → Lên gói"
              />
              <FunnelStepBar
                label="4. Lên gói chính thức"
                value={funnelStats.computed.memberUpgradesCount}
                maxVal={maxFunnelVal}
                colorClass="bg-emerald-500"
              />
            </div>
          </div>

          {/* Mini Challenge Summary Footer */}
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
            <div className="rounded-xl bg-emerald-50 px-2.5 py-2 text-center dark:bg-emerald-950/40">
              <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                Tỷ lệ Pass
              </div>
              <div className="mt-0.5 text-sm font-extrabold tabular-nums text-emerald-800 dark:text-emerald-200">
                {monthChallenge.passRatePct.toFixed(1)}%
              </div>
              <div className="text-[10.5px] text-emerald-700/80 dark:text-emerald-400">
                {monthChallenge.passedCount}/{monthChallenge.totalChallenges} HV
              </div>
            </div>
            <div className="rounded-xl bg-rose-50 px-2.5 py-2 text-center dark:bg-rose-950/40">
              <div className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                Hoàn tiền mặt
              </div>
              <div className="mt-0.5 text-sm font-extrabold tabular-nums text-rose-800 dark:text-rose-200">
                {monthChallenge.refundedCashCount}
              </div>
              <div className="text-[10.5px] text-rose-700/80 dark:text-rose-400">Hoàn / TESTI</div>
            </div>
            <div className="rounded-xl bg-violet-50 px-2.5 py-2 text-center dark:bg-violet-950/40">
              <div className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                Đổi Voucher
              </div>
              <div className="mt-0.5 text-sm font-extrabold tabular-nums text-violet-800 dark:text-violet-200">
                {monthChallenge.convertedToVoucherCount}
              </div>
              <div className="text-[10.5px] text-violet-700/80 dark:text-violet-400">Trừ gói mới</div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Card: Selected Month Orders Quick-Scan */}
      <div className="hw-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Chi tiết đơn ghi nhận trong tháng {formatYearMonthVi(yearMonth)}
            </h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Hiển thị {monthOrders.length} đơn hàng đã ghi nhận trong kỳ {stat.monthLabel}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#EEF2F7] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                <th className="whitespace-nowrap px-3 py-2">Mã KH</th>
                <th className="whitespace-nowrap px-3 py-2">Học viên</th>
                <th className="whitespace-nowrap px-3 py-2">Gói tập</th>
                <th className="whitespace-nowrap px-3 py-2 text-right">Voucher</th>
                <th className="whitespace-nowrap px-3 py-2 text-right">Thành tiền</th>
                <th className="whitespace-nowrap px-3 py-2">Thanh toán</th>
                <th className="whitespace-nowrap px-3 py-2">Ngày TT</th>
                <th className="whitespace-nowrap px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {monthOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-slate-400"
                  >
                    Chưa có đơn hàng nào trong tháng {stat.monthLabel}.
                  </td>
                </tr>
              ) : (
                monthOrders.map((o) => (
                  <tr
                    key={o.id}
                    className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50"
                  >
                    <td className="whitespace-nowrap px-3 py-2 font-mono font-bold text-[#1677FF] dark:text-sky-400">
                      {o.memberCode}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-[#1E293B] dark:text-slate-100">
                        {o.memberName}
                      </div>
                      {o.phone && (
                        <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                          {o.phone}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          o.isChallenge
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                        }`}
                      >
                        {o.packageType}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-violet-700 dark:text-violet-400">
                      {o.voucherAmount > 0 ? formatRevenueVnd(o.voucherAmount) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatRevenueVnd(o.finalAmount)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <span className="text-[#475569] dark:text-slate-300">
                        {o.paymentMethod === 'Chuyển khoản' ? 'CK' : o.paymentMethod === 'Tiền mặt' ? 'TM' : 'Khác'}
                      </span>
                      {o.paymentPlan === 'Thanh toán 2 đợt' && (
                        <span
                          className={`ml-1.5 inline-flex rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${
                            o.installment2Status === 'Chưa thu'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                          }`}
                        >
                          {o.installment2Status === 'Chưa thu' ? 'Chưa thu Đ2' : 'Đã thu Đ2'}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-[#64748B] dark:text-slate-400">
                      {o.paymentDate ? formatYmdToDmy(o.paymentDate) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onEditOrder(o)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-2 py-1 text-[11px] font-semibold text-[#1E293B] hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <Edit3 className="h-3 w-3" />
                        Sửa
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  title,
  value,
  caption,
  icon: Icon,
  tone,
  highlight
}: {
  title: string
  value: string
  caption: string
  icon: typeof TrendingUp
  tone: 'blue' | 'rose' | 'emerald' | 'cyan' | 'violet' | 'amber'
  highlight?: boolean
}): JSX.Element {
  const toneStyles: Record<typeof tone, string> = {
    blue: 'text-blue-700 bg-blue-50 dark:text-sky-300 dark:bg-sky-950/50',
    rose: 'text-rose-700 bg-rose-50 dark:text-rose-300 dark:bg-rose-950/50',
    emerald: 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/50',
    cyan: 'text-cyan-700 bg-cyan-50 dark:text-cyan-300 dark:bg-cyan-950/50',
    violet: 'text-violet-700 bg-violet-50 dark:text-violet-300 dark:bg-violet-950/50',
    amber: 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/50'
  }
  const valueColor: Record<typeof tone, string> = {
    blue: 'text-blue-700 dark:text-sky-400',
    rose: 'text-rose-600 dark:text-rose-400',
    emerald: 'text-emerald-700 dark:text-emerald-400',
    cyan: 'text-cyan-700 dark:text-cyan-400',
    violet: 'text-violet-700 dark:text-violet-400',
    amber: 'text-amber-700 dark:text-amber-400'
  }

  return (
    <div
      className={`hw-card flex flex-col justify-between p-3.5 ${
        highlight ? 'ring-2 ring-emerald-500/30 dark:ring-emerald-500/40' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
          {title}
        </span>
        <span className={`rounded-lg p-1.5 ${toneStyles[tone]}`}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <div className={`mt-2 whitespace-nowrap text-lg font-extrabold tabular-nums ${valueColor[tone]}`}>
        {value}
      </div>
      <div className="mt-0.5 truncate text-[11px] text-[#64748B] dark:text-slate-400">
        {caption}
      </div>
    </div>
  )
}

function FunnelStepBar({
  label,
  value,
  maxVal,
  colorClass
}: {
  label: string
  value: number
  maxVal: number
  colorClass: string
}): JSX.Element {
  const widthPct = maxVal > 0 ? Math.max(value > 0 ? 8 : 0, Math.round((value / maxVal) * 100)) : 0
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-[#1E293B] dark:text-slate-200">{label}</span>
        <span className="font-bold tabular-nums text-[#1E293B] dark:text-slate-100">{value}</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </div>
  )
}

function FunnelConnector({ pct, label }: { pct: number; label: string }): JSX.Element {
  return (
    <div className="flex items-center justify-between px-1 text-[11px] text-[#64748B] dark:text-slate-400">
      <span className="inline-flex items-center gap-1">
        <ArrowDown className="h-3 w-3 text-slate-400" />
        {label}
      </span>
      <span className="font-bold tabular-nums text-[#1677FF] dark:text-sky-400">
        {pct.toFixed(1)}%
      </span>
    </div>
  )
}
