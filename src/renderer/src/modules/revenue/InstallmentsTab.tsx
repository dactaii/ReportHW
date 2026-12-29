import { useMemo, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  Loader2,
  Search,
  Wallet,
  X
} from 'lucide-react'
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import { validatePositiveVndAmount } from '@shared/payment-confirmation-helpers'
import {
  formatRevenueVnd,
  formatYearMonthVi,
  isInstallmentPaymentPlan,
  REVENUE_PAYMENT_METHODS,
  summarizeOrderInstallments,
  type InstallmentItem,
  type InstallmentUrgency,
  type OrderInstallmentSummary,
  type RevenuePaymentMethod
} from '@shared/revenue-helpers'
import type { CollectInstallmentPayload, RevenueOrderRecord } from '@shared/types'

type InstallmentFilter = 'urgent' | 'unpaid' | 'completed' | 'all'

interface InstallmentRow {
  order: RevenueOrderRecord
  summary: OrderInstallmentSummary
}

const URGENCY_RANK: Record<InstallmentUrgency, number> = {
  overdue: 0,
  due_today: 1,
  due_soon: 2,
  upcoming: 3,
  no_date: 4,
  completed: 5
}

function getUrgencyBadge(summary: OrderInstallmentSummary): {
  label: string
  className: string
} {
  if (summary.urgency === 'overdue') {
    const days = Math.abs(summary.daysUntilNextDue ?? 0)
    return {
      label: `Quá hạn ${days} ngày`,
      className:
        'border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-700/70 dark:bg-rose-950/70 dark:text-rose-300'
    }
  }
  if (summary.urgency === 'due_today') {
    return {
      label: 'Đến hạn hôm nay!',
      className:
        'border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-600/80 dark:bg-rose-950/80 dark:text-rose-200'
    }
  }
  if (summary.urgency === 'due_soon') {
    return {
      label: `Còn ${summary.daysUntilNextDue ?? 0} ngày`,
      className:
        'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-700/70 dark:bg-amber-950/70 dark:text-amber-300'
    }
  }
  if (summary.urgency === 'upcoming') {
    return {
      label: `Còn ${summary.daysUntilNextDue ?? 0} ngày`,
      className:
        'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/60 dark:text-sky-300'
    }
  }
  if (summary.urgency === 'no_date') {
    return {
      label: 'Chưa hẹn ngày',
      className:
        'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
    }
  }
  return {
    label: 'Đã hoàn tất',
    className:
      'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300'
  }
}

export function InstallmentsTab({
  orders,
  saving,
  onCollectInstallment,
  onEditOrder
}: {
  orders: RevenueOrderRecord[]
  saving: boolean
  onCollectInstallment: (payload: CollectInstallmentPayload) => Promise<void>
  onEditOrder: (order: RevenueOrderRecord) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()

  const rows = useMemo<InstallmentRow[]>(() => {
    const result: InstallmentRow[] = []
    for (const o of orders) {
      const hasInstallments =
        isInstallmentPaymentPlan(o.paymentPlan) ||
        o.installment2Status === 'Chưa thu' ||
        (o.installmentCount ?? 1) > 1 ||
        (Array.isArray(o.installmentSchedule) && o.installmentSchedule.length > 1)
      if (!hasInstallments) continue

      const summary = summarizeOrderInstallments(o, todayStr)
      if (summary.items.length === 0) continue
      result.push({ order: o, summary })
    }

    result.sort((a, b) => {
      const rankDiff = URGENCY_RANK[a.summary.urgency] - URGENCY_RANK[b.summary.urgency]
      if (rankDiff !== 0) return rankDiff
      const dateA = a.summary.nextUnpaid?.dueDate ?? '9999-12-31'
      const dateB = b.summary.nextUnpaid?.dueDate ?? '9999-12-31'
      if (dateA !== dateB) return dateA.localeCompare(dateB)
      return b.order.createdAt.localeCompare(a.order.createdAt)
    })

    return result
  }, [orders, todayStr])

  const stats = useMemo(() => {
    let overdueCount = 0
    let overdueAmount = 0
    let dueSoonCount = 0
    let dueSoonAmount = 0
    let unpaidOrderCount = 0
    let unpaidTotalAmount = 0
    let completedCount = 0
    let completedCollectedAmount = 0

    for (const { summary } of rows) {
      if (summary.urgency === 'completed') {
        completedCount += 1
        completedCollectedAmount += summary.paidAmount
      } else {
        unpaidOrderCount += 1
        unpaidTotalAmount += summary.remainingAmount
        if (summary.urgency === 'overdue') {
          overdueCount += 1
          overdueAmount += summary.nextUnpaid?.amount ?? summary.remainingAmount
        } else if (summary.urgency === 'due_today' || summary.urgency === 'due_soon') {
          dueSoonCount += 1
          dueSoonAmount += summary.nextUnpaid?.amount ?? summary.remainingAmount
        }
      }
    }

    return {
      overdueCount,
      overdueAmount,
      dueSoonCount,
      dueSoonAmount,
      urgentCount: overdueCount + dueSoonCount,
      unpaidOrderCount,
      unpaidTotalAmount,
      completedCount,
      completedCollectedAmount
    }
  }, [rows])

  const [filter, setFilter] = useState<InstallmentFilter>(() =>
    stats.urgentCount > 0 ? 'urgent' : 'unpaid'
  )
  const [search, setSearch] = useState('')
  const [copiedPhone, setCopiedPhone] = useState<string | null>(null)
  const [collectTarget, setCollectTarget] = useState<{
    order: RevenueOrderRecord
    item: InstallmentItem
    totalCount: number
  } | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(({ order, summary }) => {
      if (filter === 'urgent') {
        if (
          summary.urgency !== 'overdue' &&
          summary.urgency !== 'due_today' &&
          summary.urgency !== 'due_soon'
        ) {
          return false
        }
      } else if (filter === 'unpaid') {
        if (summary.urgency === 'completed') return false
      } else if (filter === 'completed') {
        if (summary.urgency !== 'completed') return false
      }

      if (q) {
        const hay = `${order.memberCode} ${order.memberName} ${order.phone ?? ''} ${order.packageType} ${order.notes ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [filter, rows, search])

  const handleCopyPhone = (phone: string): void => {
    void navigator.clipboard?.writeText(phone)
    setCopiedPhone(phone)
    window.setTimeout(() => setCopiedPhone((cur) => (cur === phone ? null : cur)), 1500)
  }

  return (
    <div className="space-y-4 pb-6">
      {/* 4 Reminder KPI Cards */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <ReminderKpiCard
          title="QUÁ HẠN ĐÓNG TIỀN"
          count={`${stats.overdueCount} đơn`}
          amount={formatRevenueVnd(stats.overdueAmount)}
          caption="Cần liên hệ thu ngay"
          icon={AlertCircle}
          tone="rose"
          onClick={() => setFilter('urgent')}
        />
        <ReminderKpiCard
          title="SẮP ĐẾN HẠN (≤ 7 NGÀY)"
          count={`${stats.dueSoonCount} đơn`}
          amount={formatRevenueVnd(stats.dueSoonAmount)}
          caption="Gồm cả đơn đến hạn hôm nay"
          icon={AlertTriangle}
          tone="amber"
          onClick={() => setFilter('urgent')}
        />
        <ReminderKpiCard
          title="TỔNG CÒN PHẢI THU"
          count={`${stats.unpaidOrderCount} đơn`}
          amount={formatRevenueVnd(stats.unpaidTotalAmount)}
          caption="Tổng công nợ tất cả đợt chưa thu"
          icon={CalendarClock}
          tone="sky"
          onClick={() => setFilter('unpaid')}
        />
        <ReminderKpiCard
          title="ĐÃ THU ĐỦ"
          count={`${stats.completedCount} đơn`}
          amount={formatRevenueVnd(stats.completedCollectedAmount)}
          caption="Đã hoàn tất thanh toán các đợt"
          icon={Wallet}
          tone="emerald"
          onClick={() => setFilter('completed')}
        />
      </div>

      {/* Filter Toolbar */}
      <div className="hw-card flex flex-wrap items-center justify-between gap-2.5 p-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <FilterChip
            active={filter === 'urgent'}
            label={`Cần nhắc (${stats.urgentCount})`}
            tone={stats.overdueCount > 0 ? 'rose' : 'amber'}
            onClick={() => setFilter('urgent')}
          />
          <FilterChip
            active={filter === 'unpaid'}
            label={`Đang còn nợ (${stats.unpaidOrderCount})`}
            tone="sky"
            onClick={() => setFilter('unpaid')}
          />
          <FilterChip
            active={filter === 'completed'}
            label={`Đã hoàn tất (${stats.completedCount})`}
            tone="emerald"
            onClick={() => setFilter('completed')}
          />
          <FilterChip
            active={filter === 'all'}
            label={`Tất cả (${rows.length})`}
            tone="slate"
            onClick={() => setFilter('all')}
          />
        </div>

        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên HV, Mã KH, SĐT, gói..."
            className="hw-input py-1.5 pl-8 text-xs"
          />
        </div>
      </div>

      {/* Reminder Cards List */}
      {filtered.length === 0 ? (
        <div className="hw-card flex h-44 flex-col items-center justify-center gap-1.5 text-center text-xs text-[#64748B] dark:text-slate-400">
          <Clock className="h-7 w-7 text-slate-400 dark:text-slate-600" />
          <p className="font-semibold text-[#1E293B] dark:text-slate-200">
            {filter === 'urgent'
              ? 'Không có đơn trả theo đợt nào quá hạn hoặc sắp đến hạn trong 7 ngày tới.'
              : 'Không có đơn trả theo đợt phù hợp bộ lọc.'}
          </p>
          <p className="text-[11.5px]">
            Học viên chọn phương thức <strong>Trả theo đợt</strong> sẽ tự động hiển thị nhắc lịch
            đóng tiền tại đây.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map(({ order, summary }) => {
            const urgencyBadge = getUrgencyBadge(summary)
            const totalAmt = Math.max(1, order.finalAmount)
            const progressPct = Math.min(100, Math.round((summary.paidAmount / totalAmt) * 100))
            const isUrgent =
              summary.urgency === 'overdue' || summary.urgency === 'due_today'
            const isDueSoon = summary.urgency === 'due_soon'

            return (
              <div
                key={order.id}
                className={`hw-card flex flex-col gap-3 p-4 transition-colors ${
                  isUrgent
                    ? 'border-rose-400/60 dark:border-rose-600/50'
                    : isDueSoon
                      ? 'border-amber-400/60 dark:border-amber-600/50'
                      : ''
                }`}
              >
                {/* Top Row: Member info + Urgency + Actions */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${urgencyBadge.className}`}
                      >
                        {isUrgent ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : summary.urgency === 'completed' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <CalendarClock className="h-3 w-3" />
                        )}
                        {urgencyBadge.label}
                      </span>
                      <span className="rounded bg-[#EEF5FF] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#1677FF] dark:bg-sky-950/70 dark:text-sky-400">
                        {order.memberCode}
                      </span>
                      <span className="text-sm font-extrabold text-[#1E293B] dark:text-slate-100">
                        {order.memberName}
                      </span>
                      {order.phone && (
                        <button
                          type="button"
                          onClick={() => handleCopyPhone(order.phone!)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#DCE4F0] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-semibold text-[#475569] hover:border-[#1677FF] hover:text-[#1677FF] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          title="Sao chép SĐT để nhắc học viên"
                        >
                          <span>{order.phone}</span>
                          {copiedPhone === order.phone ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#64748B] dark:text-slate-400">
                      <span>
                        Gói: <strong className="text-[#1E293B] dark:text-slate-200">{order.packageType}</strong>
                      </span>
                      <span>
                        Kỳ ghi nhận DT: <strong>{formatYearMonthVi(order.dataMonth)}</strong>
                      </span>
                      <span>
                        Tổng học phí:{' '}
                        <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatRevenueVnd(order.finalAmount)}
                        </strong>
                      </span>
                      {order.coachName && <span>HLV: {order.coachName}</span>}
                    </div>
                  </div>

                  {/* Right Action Buttons */}
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <div className="mr-1 text-right">
                      <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                        {summary.nextUnpaid ? `Hẹn thu Đợt ${summary.nextUnpaid.index}` : 'Đã thu đủ'}
                      </p>
                      <p
                        className={`font-mono text-base font-extrabold tabular-nums ${
                          summary.nextUnpaid
                            ? isUrgent
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-700 dark:text-amber-300'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {summary.nextUnpaid
                          ? formatRevenueVnd(summary.nextUnpaid.amount)
                          : formatRevenueVnd(summary.paidAmount)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onEditOrder(order)}
                      className="hw-btn-secondary py-1.5 text-xs"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>Sửa lịch</span>
                    </button>

                    {summary.nextUnpaid && (
                      <button
                        type="button"
                        onClick={() =>
                          setCollectTarget({
                            order,
                            item: summary.nextUnpaid!,
                            totalCount: summary.totalCount
                          })
                        }
                        className="hw-btn-emerald py-1.5 text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Thu Đợt {summary.nextUnpaid.index}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-[#475569] dark:text-slate-300">
                      Tiến độ: {summary.paidCount}/{summary.totalCount} đợt · Đã thu{' '}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        {formatRevenueVnd(summary.paidAmount)}
                      </strong>
                    </span>
                    <span className="font-mono font-bold text-[#64748B] dark:text-slate-400">
                      {summary.remainingAmount > 0
                        ? `Còn nợ: ${formatRevenueVnd(summary.remainingAmount)}`
                        : '100%'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full transition-all ${
                        summary.urgency === 'completed' ? 'bg-emerald-500' : 'bg-amber-500'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                {/* Individual Installment Chips */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {summary.items.map((item) => {
                    const isPaid = item.status === 'Đã thu'
                    const isNext = summary.nextUnpaid?.index === item.index
                    return (
                      <button
                        key={item.index}
                        type="button"
                        disabled={isPaid}
                        onClick={() => {
                          if (!isPaid) {
                            setCollectTarget({
                              order,
                              item,
                              totalCount: summary.totalCount
                            })
                          }
                        }}
                        title={
                          isPaid
                            ? `Đợt ${item.index}: Đã thu${item.paidDate ? ` ngày ${formatYmdToDmy(item.paidDate)}` : ''}`
                            : `Nhấn để xác nhận thu Đợt ${item.index}`
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                          isPaid
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : isNext && isUrgent
                              ? 'border-rose-400 bg-rose-50 text-rose-800 hover:bg-rose-100 dark:border-rose-600 dark:bg-rose-950/60 dark:text-rose-200'
                              : isNext
                                ? 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200'
                                : 'border-slate-200 bg-white text-[#475569] hover:border-amber-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {isPaid ? <CheckCircle2 className="h-3 w-3 text-emerald-500" /> : <Clock className="h-3 w-3" />}
                        <span>
                          Đợt {item.index}: {formatRevenueVnd(item.amount)}
                        </span>
                        <span className="text-[10.5px] opacity-80">
                          {isPaid
                            ? item.paidDate
                              ? `(${formatYmdToDmy(item.paidDate)})`
                              : '(Đã thu)'
                            : item.dueDate
                              ? `· Hẹn ${formatYmdToDmy(item.dueDate)}`
                              : '· Chưa hẹn'}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Collect Installment Modal */}
      {collectTarget && (
        <CollectInstallmentModal
          order={collectTarget.order}
          item={collectTarget.item}
          totalCount={collectTarget.totalCount}
          saving={saving}
          onClose={() => setCollectTarget(null)}
          onConfirm={async (payload) => {
            await onCollectInstallment(payload)
            setCollectTarget(null)
          }}
        />
      )}
    </div>
  )
}

function CollectInstallmentModal({
  order,
  item,
  totalCount,
  saving,
  onClose,
  onConfirm
}: {
  order: RevenueOrderRecord
  item: InstallmentItem
  totalCount: number
  saving: boolean
  onClose: () => void
  onConfirm: (payload: CollectInstallmentPayload) => Promise<void>
}): JSX.Element {
  const [amountInput, setAmountInput] = useState(String(item.amount))
  const [paidDate, setPaidDate] = useState(getVnTodayDateString())
  const [paymentMethod, setPaymentMethod] = useState<RevenuePaymentMethod>(
    order.paymentMethod || 'Chuyển khoản'
  )
  const [note, setNote] = useState('')
  const [syncToCashflow, setSyncToCashflow] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    const validation = validatePositiveVndAmount(amountInput, 'Số tiền thu phải lớn hơn 0 đ')
    if (!validation.valid) {
      setError(validation.error)
      return
    }
    await onConfirm({
      orderId: order.id,
      installmentIndex: item.index,
      paidDate: paidDate || getVnTodayDateString(),
      amount: validation.amount,
      paymentMethod,
      note: note.trim() || null,
      syncToCashflow
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Xác nhận thu Đợt {item.index}/{totalCount}
            </h3>
            <p className="text-[11.5px] text-[#64748B] dark:text-slate-400">
              {order.memberCode} — {order.memberName} ({order.packageType})
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Số tiền thu (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="hw-input py-1.5 font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-300"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Ngày thu tiền
              </label>
              <input
                type="date"
                required
                value={paidDate}
                onChange={(e) => setPaidDate(e.target.value)}
                className="hw-input py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Phương thức thu tiền
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {REVENUE_PAYMENT_METHODS.map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPaymentMethod(pm)}
                  className={`rounded-lg border px-2 py-1.5 text-[11.5px] font-bold transition-colors ${
                    paymentMethod === pm
                      ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-300'
                      : 'border-[#DCE4F0] bg-white text-[#64748B] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                  }`}
                >
                  {pm}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú (tùy chọn)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Đã nhận CK từ khách..."
              className="hw-input py-1.5 text-xs"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] font-medium text-[#1E293B] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
            <input
              type="checkbox"
              checked={syncToCashflow}
              onChange={(e) => setSyncToCashflow(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
            />
            <span>Đồng bộ phiếu Thu sang sổ Chi và thu</span>
          </label>

          <p className="text-[11px] text-[#64748B] dark:text-slate-400">
            Lưu ý: Doanh thu gói học đã được tính toàn bộ vào kỳ{' '}
            <strong>{formatYearMonthVi(order.dataMonth)}</strong>; thao tác này chỉ cập nhật công
            nợ đợt và ghi nhận dòng tiền thực thu.
          </p>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="hw-btn-secondary text-xs"
            >
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-emerald text-xs">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Xác nhận đã thu</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ReminderKpiCard({
  title,
  count,
  amount,
  caption,
  icon: Icon,
  tone,
  onClick
}: {
  title: string
  count: string
  amount: string
  caption: string
  icon: typeof AlertCircle
  tone: 'rose' | 'amber' | 'sky' | 'emerald'
  onClick: () => void
}): JSX.Element {
  const styles = {
    rose: 'border-rose-200/80 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60',
    amber:
      'border-amber-200/80 dark:border-amber-900/50 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60',
    sky: 'border-sky-200/80 dark:border-sky-900/50 text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/60',
    emerald:
      'border-emerald-200/80 dark:border-emerald-900/50 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60'
  }[tone]

  const [borderClass, , textClass, , bgClass] = styles.split(' ')
  void borderClass
  void textClass
  void bgClass

  const iconTone =
    tone === 'rose'
      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
      : tone === 'amber'
        ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
        : tone === 'sky'
          ? 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400'
          : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'

  const amountTone =
    tone === 'rose'
      ? 'text-rose-600 dark:text-rose-400'
      : tone === 'amber'
        ? 'text-amber-700 dark:text-amber-300'
        : tone === 'sky'
          ? 'text-sky-700 dark:text-sky-300'
          : 'text-emerald-700 dark:text-emerald-400'

  return (
    <button
      type="button"
      onClick={onClick}
      className="hw-card flex items-start justify-between gap-2 p-3.5 text-left transition-colors hover:border-[#1677FF]/50"
    >
      <div className="min-w-0">
        <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
          {title}
        </p>
        <p className={`mt-1 text-lg font-extrabold tabular-nums ${amountTone}`}>{amount}</p>
        <p className="mt-0.5 text-[11px] font-semibold text-[#475569] dark:text-slate-300">
          {count} · <span className="font-normal text-[#64748B] dark:text-slate-400">{caption}</span>
        </p>
      </div>
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
        <Icon className="h-4.5 w-4.5" />
      </div>
    </button>
  )
}

function FilterChip({
  active,
  label,
  tone,
  onClick
}: {
  active: boolean
  label: string
  tone: 'rose' | 'amber' | 'sky' | 'emerald' | 'slate'
  onClick: () => void
}): JSX.Element {
  const activeStyle =
    tone === 'rose'
      ? 'border-rose-500 bg-rose-500 text-white'
      : tone === 'amber'
        ? 'border-amber-500 bg-amber-500 text-slate-950'
        : tone === 'sky'
          ? 'border-[#1677FF] bg-[#1677FF] text-white'
          : tone === 'emerald'
            ? 'border-emerald-600 bg-emerald-600 text-white'
            : 'border-slate-600 bg-slate-700 text-white'

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-3 py-1.5 font-bold transition-colors ${
        active
          ? activeStyle
          : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
      }`}
    >
      {label}
    </button>
  )
}
