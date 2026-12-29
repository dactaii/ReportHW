import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  ArrowDown,
  Award,
  Check,
  ChevronRight,
  Copy,
  Edit3,
  GitBranch,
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
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import { computeDetailedFunnel } from '@shared/funnel-helpers'
import {
  formatRevenueVnd,
  formatYearMonthVi,
  isInstallmentPaymentPlan,
  summarizeOrderInstallments,
  toYearMonth
} from '@shared/revenue-helpers'
import type {
  FunnelDrilldownMember,
  FunnelDrilldownStage,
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
  const [savingFunnel, setSavingFunnel] = useState(false)
  const [drilldownStage, setDrilldownStage] = useState<FunnelDrilldownStage | null>(null)
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null)

  useEffect(() => {
    setMessInput(String(funnelStats.messLeadsCount))
    setEditingFunnel(false)
    setDrilldownStage(null)
  }, [funnelStats.messLeadsCount, yearMonth])

  useEffect(() => {
    if (!drilldownStage) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setDrilldownStage(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drilldownStage])

  const pendingRefunds = refunds.filter((r) => r.payoutStatus === 'Chờ chi')
  const pendingRefundsTotal = pendingRefunds.reduce((sum, r) => sum + r.refundAmount, 0)
  const todayStr = getVnTodayDateString()
  const urgentInstallmentsCount = orders.filter((o) => {
    if (
      !isInstallmentPaymentPlan(o.paymentPlan) &&
      o.installment2Status !== 'Chưa thu' &&
      (o.installmentCount ?? 1) <= 1
    ) {
      return false
    }
    const s = summarizeOrderInstallments(o, todayStr)
    return s.urgency === 'overdue' || s.urgency === 'due_today' || s.urgency === 'due_soon'
  }).length

  const monthOrders = orders.filter((o) => toYearMonth(o.dataMonth) === yearMonth)
  const hasAnyPtLegacy = monthlyStats.some((m) => m.ptLegacyCount > 0)

  const handleSaveFunnelSubmit = async (): Promise<void> => {
    setSavingFunnel(true)
    try {
      await onSaveFunnel({
        yearMonth,
        messLeadsCount: Math.max(0, Math.round(Number(messInput) || 0)),
        trialOverride: null,
        notes: funnelStats.notes
      })
      setEditingFunnel(false)
    } finally {
      setSavingFunnel(false)
    }
  }

  const detailed =
    funnelStats.detailed ??
    computeDetailedFunnel({
      yearMonth,
      messLeadsCount: funnelStats.messLeadsCount,
      allEvents: []
    })

  const maxFunnelVal = Math.max(
    1,
    detailed.messLeads,
    detailed.trialCount,
    detailed.totalChallengeCount,
    detailed.totalNewOfficialCount
  )

  const drilldownTitles: Record<FunnelDrilldownStage, { title: string; subtitle: string }> = {
    trial: {
      title: `Khách Đến Trial (${stat.monthLabel})`,
      subtitle: 'Học viên & khách tập thử có ghi nhận bước Trial trong tháng'
    },
    challenge_from_trial: {
      title: `Trial → Tham gia Challenge (${stat.monthLabel})`,
      subtitle: 'Khách đã tập Trial và chuyển đổi sang gói Challenge'
    },
    challenge_all: {
      title: `Toàn bộ HV tham gia Challenge (${stat.monthLabel})`,
      subtitle: 'Gồm cả HV chuyển từ Trial và HV đăng ký Challenge trực tiếp'
    },
    challenge_to_official: {
      title: `Challenge → Lên gói chính thức (${stat.monthLabel})`,
      subtitle: 'Học viên từ gói Challenge nâng cấp lên gói tháng / gói buổi chính thức'
    },
    trial_to_official_direct: {
      title: `Trial → Lên thẳng gói chính thức (${stat.monthLabel})`,
      subtitle: 'Học viên sau Trial đăng ký thẳng gói tháng / gói buổi (không qua Challenge)'
    },
    official_total: {
      title: `Tổng lên gói chính thức (${stat.monthLabel})`,
      subtitle: 'Toàn bộ lượt chuyển đổi mới lên gói chính thức (không tính gia hạn HV cũ)'
    }
  }

  const drilldownMembers: FunnelDrilldownMember[] = drilldownStage
    ? detailed.membersByStage[drilldownStage] ?? []
    : []

  const handleCopyPhone = (phone: string): void => {
    void navigator.clipboard?.writeText(phone)
    setCopiedPhone(phone)
    window.setTimeout(() => setCopiedPhone((cur) => (cur === phone ? null : cur)), 1500)
  }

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
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
                urgentInstallmentsCount > 0
                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-950/80'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950/80'
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">
                {installmentDebt.unpaidInstallmentCount} đơn trả theo đợt chưa thu
                {urgentInstallmentsCount > 0 ? ` (${urgentInstallmentsCount} quá hạn / sắp hạn)` : ''}:
              </span>
              <span className="whitespace-nowrap font-bold tabular-nums">
                {formatRevenueVnd(installmentDebt.unpaidInstallmentTotal)}
              </span>
              <span className="underline opacity-80">Xem lịch nhắc</span>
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

        {/* Right: Real-Flow Conversion Funnel & Challenge Performance */}
        <div className="hw-card flex flex-col justify-between p-4 xl:col-span-4">
          <div>
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#1677FF] dark:text-sky-400" />
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                      Phễu chuyển đổi ({stat.monthLabel})
                    </h3>
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      Tự động theo trạng thái thực tế
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-slate-400">
                    Bấm vào từng bước để xem danh sách học viên
                  </p>
                </div>
              </div>

              {!editingFunnel ? (
                <button
                  type="button"
                  onClick={() => setEditingFunnel(true)}
                  title="Nhập số lượng Tiếp cận Mess thủ công"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-2 py-1 text-xs font-medium text-[#475569] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Pencil className="h-3 w-3" />
                  Nhập Mess
                </button>
              ) : (
                <div className="flex shrink-0 items-center gap-1">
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
              <div className="mb-3 rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-2.5 dark:border-slate-700 dark:bg-slate-800/60">
                <label className="mb-1 block text-[11px] font-semibold text-[#475569] dark:text-slate-300">
                  Tiếp cận Mess (nhập thủ công cho {stat.monthLabel})
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={messInput}
                    onChange={(e) => setMessInput(e.target.value)}
                    className="hw-input py-1 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={savingFunnel}
                    onClick={() => void handleSaveFunnelSubmit()}
                    className="hw-btn-primary shrink-0 px-3 py-1 text-xs"
                  >
                    Lưu
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {/* Step 1: Mess Leads (Manual) */}
              <FunnelStepBar
                label="1. Tiếp cận Mess (Thủ công)"
                value={detailed.messLeads}
                maxVal={maxFunnelVal}
                colorClass="bg-blue-500"
              />
              <FunnelConnector pct={detailed.messToTrialPct} label="Mess → Trial" />

              {/* Step 2: Trial (Clickable Drill-Down) */}
              <FunnelStepBar
                label="2. Đến Trial"
                value={detailed.trialCount}
                maxVal={maxFunnelVal}
                colorClass="bg-cyan-500"
                onClick={() => setDrilldownStage('trial')}
              />

              {/* Step 3: Split Conversion Paths from Trial */}
              <div className="rounded-xl border border-slate-700/80 bg-slate-950/60 p-2.5">
                <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <GitBranch className="h-3.5 w-3.5 text-sky-400" />
                  <span>3. Hai lộ trình chuyển đổi từ Trial</span>
                </div>

                {/* Path A: Trial -> Challenge -> Official */}
                <div className="rounded-lg border border-amber-800/50 bg-amber-950/20 p-2">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-amber-300">
                      Nhánh A: Trial → Challenge → Gói chính thức
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setDrilldownStage('challenge_from_trial')}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs transition-colors hover:bg-amber-900/30"
                    >
                      <span className="text-slate-200">Trial → Tham gia Challenge</span>
                      <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-amber-300">
                        <span>{detailed.challengeFromTrialCount}</span>
                        <span className="rounded bg-amber-900/60 px-1.5 py-0.5 text-[10.5px]">
                          {detailed.trialToChallengePct.toFixed(1)}%
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-amber-400/70" />
                      </span>
                    </button>

                    {detailed.directChallengeCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setDrilldownStage('challenge_all')}
                        className="flex w-full items-center justify-between rounded-md px-2 py-0.5 text-left text-[11px] text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
                      >
                        <span>
                          + {detailed.directChallengeCount} HV Challenge trực tiếp (Tổng:{' '}
                          <strong className="text-slate-200">{detailed.totalChallengeCount}</strong>)
                        </span>
                        <ChevronRight className="h-3 w-3" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDrilldownStage('challenge_to_official')}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs transition-colors hover:bg-emerald-900/30"
                    >
                      <span className="text-slate-200">Challenge → Lên gói chính thức</span>
                      <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-emerald-300">
                        <span>{detailed.challengeToOfficialCount}</span>
                        <span className="rounded bg-emerald-900/60 px-1.5 py-0.5 text-[10.5px]">
                          {detailed.challengeToOfficialPct.toFixed(1)}%
                        </span>
                        <ChevronRight className="h-3.5 w-3.5 text-emerald-400/70" />
                      </span>
                    </button>
                  </div>
                </div>

                {/* Path B: Trial -> Official directly */}
                <div className="mt-2 rounded-lg border border-sky-800/50 bg-sky-950/20 p-2">
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-sky-300">
                      Nhánh B: Trial → Lên thẳng gói chính thức
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrilldownStage('trial_to_official_direct')}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs transition-colors hover:bg-sky-900/30"
                  >
                    <span className="text-slate-200">Lên thẳng gói tháng / gói buổi</span>
                    <span className="inline-flex items-center gap-1.5 font-bold tabular-nums text-sky-300">
                      <span>{detailed.trialDirectToOfficialCount}</span>
                      <span className="rounded bg-sky-900/60 px-1.5 py-0.5 text-[10.5px]">
                        {detailed.trialDirectToOfficialPct.toFixed(1)}%
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 text-sky-400/70" />
                    </span>
                  </button>
                </div>
              </div>

              {/* Step 4: Total Official Conversions + Breakdown */}
              <FunnelStepBar
                label="4. Tổng lên gói chính thức"
                value={detailed.totalNewOfficialCount}
                maxVal={maxFunnelVal}
                colorClass="bg-emerald-500"
                onClick={() => setDrilldownStage('official_total')}
              />

              <div className="space-y-1.5 rounded-xl border border-emerald-900/50 bg-emerald-950/20 px-2.5 py-2 text-[11px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDrilldownStage('challenge_to_official')}
                    className="rounded-md bg-emerald-900/50 px-2 py-0.5 font-semibold text-emerald-300 hover:bg-emerald-900/80"
                  >
                    Từ Challenge: {detailed.fromChallengeCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrilldownStage('trial_to_official_direct')}
                    className="rounded-md bg-sky-900/50 px-2 py-0.5 font-semibold text-sky-300 hover:bg-sky-900/80"
                  >
                    Trực tiếp từ Trial: {detailed.directFromTrialCount}
                  </button>
                  {detailed.directNoTrialCount > 0 && (
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 font-medium text-slate-300">
                      Đăng ký thẳng không qua Trial: {detailed.directNoTrialCount}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-0.5 text-xs">
                  <span className="font-semibold text-slate-300">
                    Tỷ lệ chuyển đổi Trial → Gói chính thức
                  </span>
                  <span className="font-extrabold tabular-nums text-emerald-400">
                    {detailed.trialToOfficialOverallPct.toFixed(1)}%
                  </span>
                </div>

                {detailed.renewalExcludedCount > 0 && (
                  <p className="text-[10.5px] text-slate-400">
                    Đã loại trừ {detailed.renewalExcludedCount} lượt gia hạn HV cũ khỏi tỷ lệ chuyển đổi mới.
                  </p>
                )}
              </div>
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
                      {isInstallmentPaymentPlan(o.paymentPlan) && (() => {
                        const instSummary = summarizeOrderInstallments(o, todayStr)
                        const unpaid = instSummary.remainingAmount > 0
                        return (
                          <span
                            className={`ml-1.5 inline-flex rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${
                              unpaid
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                            }`}
                          >
                            {unpaid
                              ? `Còn ${instSummary.paidCount}/${instSummary.totalCount} đợt`
                              : `Đủ ${instSummary.totalCount} đợt`}
                          </span>
                        )
                      })()}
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

      {/* Funnel Member Drill-Down Modal */}
      {drilldownStage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDrilldownStage(null)
          }}
        >
          <div className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0F172A] shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-100">
                    {drilldownTitles[drilldownStage].title}
                  </h3>
                  <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-xs font-bold tabular-nums text-sky-300 ring-1 ring-sky-500/30">
                    {drilldownMembers.length} học viên
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {drilldownTitles[drilldownStage].subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldownStage(null)}
                aria-label="Đóng danh sách học viên"
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[62vh] overflow-y-auto px-5 py-4">
              {drilldownMembers.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/50 py-10 text-center text-xs text-slate-400">
                  Chưa có học viên nào được ghi nhận ở bước này trong tháng {stat.monthLabel}.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-slate-900/90 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <tr className="border-b border-slate-800">
                        <th className="px-3 py-2.5">#</th>
                        <th className="px-3 py-2.5">Họ và Tên</th>
                        <th className="px-3 py-2.5">SĐT</th>
                        <th className="px-3 py-2.5">Lộ trình thực tế</th>
                        <th className="px-3 py-2.5 text-right">Ngày chuyển đổi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {drilldownMembers.map((m, idx) => (
                        <tr key={m.key} className="hover:bg-slate-900/50">
                          <td className="px-3 py-2.5 tabular-nums text-slate-500">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-100">{m.memberName}</div>
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              Gói: <span className="font-medium text-sky-300">{m.packageName}</span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            {m.memberPhone ? (
                              <button
                                type="button"
                                onClick={() => handleCopyPhone(m.memberPhone!)}
                                title="Bấm để sao chép SĐT"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2 py-1 font-mono text-[11.5px] text-slate-200 transition-colors hover:border-sky-500/50 hover:text-sky-300"
                              >
                                <span>{m.memberPhone}</span>
                                {copiedPhone === m.memberPhone ? (
                                  <Check className="h-3 w-3 text-emerald-400" />
                                ) : (
                                  <Copy className="h-3 w-3 text-slate-400" />
                                )}
                              </button>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="inline-flex rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200 ring-1 ring-slate-700">
                              {m.journeyLabel}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-slate-300">
                            {m.transitionDate ? formatYmdToDmy(m.transitionDate) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-800 bg-slate-900/50 px-5 py-3">
              <span className="text-[11px] text-slate-400">
                Bấm vào số điện thoại để sao chép nhanh • Nhấn Esc để đóng
              </span>
              <button
                type="button"
                onClick={() => setDrilldownStage(null)}
                className="hw-btn-secondary px-3 py-1.5 text-xs"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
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
  colorClass,
  onClick
}: {
  label: string
  value: number
  maxVal: number
  colorClass: string
  onClick?: () => void
}): JSX.Element {
  const widthPct = maxVal > 0 ? Math.max(value > 0 ? 8 : 0, Math.round((value / maxVal) * 100)) : 0
  const content = (
    <>
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-medium text-[#1E293B] dark:text-slate-200">{label}</span>
        <span className="inline-flex items-center gap-1 font-bold tabular-nums text-[#1E293B] dark:text-slate-100">
          <span>{value}</span>
          {onClick && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className={`h-full rounded-full transition-all duration-300 ${colorClass}`}
          style={{ width: `${widthPct}%` }}
        />
      </div>
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title="Bấm để xem danh sách học viên chi tiết"
        className="w-full rounded-lg p-1.5 -mx-1.5 text-left transition-colors hover:bg-slate-800/70"
      >
        {content}
      </button>
    )
  }

  return <div>{content}</div>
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
