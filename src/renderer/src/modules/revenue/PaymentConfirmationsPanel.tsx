import { useMemo, useState } from 'react'
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Search,
  Tag,
  User,
  Wallet,
  XCircle
} from 'lucide-react'
import { formatYmdToDmy } from '@shared/checkin-constants'
import {
  buildBankDetailsSummary,
  getPaymentMethodLabel,
  getSourceActionLabel,
  type PaymentConfirmationStatus
} from '@shared/payment-confirmation-helpers'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type { PaymentConfirmationRecord } from '@shared/types'

export type PaymentQueueStatusFilter = PaymentConfirmationStatus | 'all'

function formatVnTimestamp(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  })
}

function getSourceBadgeClass(source: PaymentConfirmationRecord['sourceAction']): string {
  switch (source) {
    case 'quick_add':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30'
    case 'register':
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
    case 'renew':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
    case 'upgrade':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30'
    case 'challenge_refund':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/30'
  }
}

function isExpenseConfirmation(item: PaymentConfirmationRecord): boolean {
  return item.direction === 'expense' || item.sourceAction === 'challenge_refund'
}

export function PaymentConfirmationsPanel({
  items,
  loading,
  onOpenConfirm,
  onOpenReject
}: {
  items: PaymentConfirmationRecord[]
  loading: boolean
  onOpenConfirm: (item: PaymentConfirmationRecord) => void
  onOpenReject: (item: PaymentConfirmationRecord) => void
}): JSX.Element {
  const [statusFilter, setStatusFilter] = useState<PaymentQueueStatusFilter>('pending')
  const [search, setSearch] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const handleCopyBankAccount = (id: string, account: string): void => {
    void navigator.clipboard?.writeText(account)
    setCopiedId(id)
    setTimeout(() => {
      setCopiedId((cur) => (cur === id ? null : cur))
    }, 1800)
  }

  const counts = useMemo(() => {
    let pending = 0
    let confirmed = 0
    let rejected = 0
    for (const item of items) {
      if (item.status === 'pending') pending += 1
      else if (item.status === 'confirmed') confirmed += 1
      else if (item.status === 'rejected') rejected += 1
    }
    return { pending, confirmed, rejected, all: items.length }
  }, [items])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (!q) return true
      return (
        item.memberName.toLowerCase().includes(q) ||
        (item.memberCode && item.memberCode.toLowerCase().includes(q)) ||
        (item.memberPhone && item.memberPhone.toLowerCase().includes(q)) ||
        item.packageName.toLowerCase().includes(q) ||
        (item.createdByName && item.createdByName.toLowerCase().includes(q))
      )
    })
  }, [items, search, statusFilter])

  const pendingTotals = useMemo(() => {
    let incomeTotal = 0
    let expenseTotal = 0
    for (const i of items) {
      if (i.status !== 'pending') continue
      if (isExpenseConfirmation(i)) expenseTotal += i.finalAmount
      else incomeTotal += i.finalAmount
    }
    return { incomeTotal, expenseTotal }
  }, [items])

  return (
    <div className="space-y-3 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className="text-sm font-extrabold text-slate-100">
            Chờ xác nhận thu/chi tiền
          </h2>
          <p className="text-[11.5px] text-slate-400">
            Quản lý duyệt phiếu thu học phí và yêu cầu hoàn cọc Challenge từ Check-in / Học viên
          </p>
        </div>
      </div>

      {/* Filter & Summary Header */}
      <div className="hw-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <FilterPill
            active={statusFilter === 'pending'}
            label={`Chờ xác nhận (${counts.pending})`}
            tone="rose"
            onClick={() => setStatusFilter('pending')}
          />
          <FilterPill
            active={statusFilter === 'confirmed'}
            label={`Đã xác nhận (${counts.confirmed})`}
            tone="emerald"
            onClick={() => setStatusFilter('confirmed')}
          />
          <FilterPill
            active={statusFilter === 'rejected'}
            label={`Đã từ chối (${counts.rejected})`}
            tone="slate"
            onClick={() => setStatusFilter('rejected')}
          />
          <FilterPill
            active={statusFilter === 'all'}
            label={`Tất cả (${counts.all})`}
            tone="blue"
            onClick={() => setStatusFilter('all')}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {counts.pending > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs">
              {pendingTotals.incomeTotal > 0 && (
                <span>
                  <span className="text-emerald-300/90">Chờ thu: </span>
                  <strong className="font-mono text-emerald-300">
                    +{formatRevenueVnd(pendingTotals.incomeTotal)}
                  </strong>
                </span>
              )}
              {pendingTotals.incomeTotal > 0 && pendingTotals.expenseTotal > 0 && (
                <span className="text-slate-500">·</span>
              )}
              {pendingTotals.expenseTotal > 0 && (
                <span>
                  <span className="text-rose-300/90">Chờ chi: </span>
                  <strong className="font-mono text-rose-300">
                    -{formatRevenueVnd(pendingTotals.expenseTotal)}
                  </strong>
                </span>
              )}
            </div>
          )}

          <div className="relative w-60">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên HV, SĐT, gói, người tạo..."
              className="hw-input py-1.5 pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Queue List */}
      {loading && items.length === 0 ? (
        <div className="hw-card flex h-44 items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
          <span>Đang tải danh sách chờ xác nhận thu/chi...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="hw-card flex h-44 flex-col items-center justify-center gap-1.5 text-center text-xs text-slate-400">
          <Clock className="h-7 w-7 text-slate-600" />
          <p className="font-semibold text-slate-300">
            {statusFilter === 'pending'
              ? 'Không có khoản thu/chi nào đang chờ xác nhận.'
              : 'Không có khoản thu/chi phù hợp bộ lọc.'}
          </p>
          <p className="text-[11.5px] text-slate-500">
            Khi nhân viên thu tiền gói tập hoặc gửi yêu cầu hoàn cọc Challenge, yêu cầu sẽ hiển thị
            tại đây theo thời gian thực.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const isPending = item.status === 'pending'
            const isConfirmed = item.status === 'confirmed'
            const isExpense = isExpenseConfirmation(item)
            const bankSummary = isExpense
              ? buildBankDetailsSummary(
                  item.bankName,
                  item.bankAccount,
                  item.bankAccountHolder
                )
              : null
            const isChallengeDeduction =
              !isExpense &&
              item.discountAmount > 0 &&
              (item.discountReason?.toLowerCase().includes('challenge') ||
                item.discountAmount === 1_000_000)

            return (
              <div
                key={item.id}
                className={`hw-card flex flex-col justify-between gap-3 p-4 transition-colors lg:flex-row lg:items-center ${
                  isPending
                    ? isExpense
                      ? 'border-rose-500/40 bg-slate-900/95'
                      : 'border-amber-500/35 bg-slate-900/95'
                    : isConfirmed
                      ? 'border-emerald-500/20 bg-slate-900/70'
                      : 'border-slate-800 bg-slate-900/50 opacity-85'
                }`}
              >
                {/* Left Details */}
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10.5px] font-extrabold tracking-wide uppercase ${
                        isExpense
                          ? 'border-rose-500/50 bg-rose-500/20 text-rose-200'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {isExpense ? 'PHIẾU CHI · Hoàn cọc Challenge' : 'PHIẾU THU'}
                    </span>

                    <span className="text-sm font-extrabold text-slate-100">
                      {item.memberName}
                    </span>
                    {item.memberCode && (
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-400">
                        {item.memberCode}
                      </span>
                    )}
                    {item.memberPhone && (
                      <span className="text-xs text-slate-400">{item.memberPhone}</span>
                    )}

                    {!isExpense && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${getSourceBadgeClass(
                          item.sourceAction
                        )}`}
                      >
                        {getSourceActionLabel(item.sourceAction)}
                      </span>
                    )}

                    {item.status === 'pending' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                        {isExpense ? 'Chờ duyệt chi' : 'Chờ xác nhận'}
                      </span>
                    ) : item.status === 'confirmed' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        {isExpense ? 'Đã chi hoàn cọc' : 'Đã xác nhận'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-400">
                        <XCircle className="h-3 w-3" />
                        Đã từ chối
                      </span>
                    )}
                  </div>

                  {/* Package & Pricing Breakdown */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300">
                    <span>
                      Gói tập: <strong className="text-white">{item.packageName}</strong>
                    </span>
                    {!isExpense && (
                      <span>
                        Giá gốc:{' '}
                        <span className="font-mono text-slate-400">
                          {formatRevenueVnd(item.originalPrice)}
                        </span>
                      </span>
                    )}
                    {item.discountAmount > 0 && !isExpense && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-bold ${
                          isChallengeDeduction
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-violet-500/15 text-violet-300'
                        }`}
                      >
                        <Tag className="h-3 w-3" />
                        -{formatRevenueVnd(item.discountAmount)}
                        {item.discountReason ? ` (${item.discountReason})` : ''}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <Wallet className="h-3.5 w-3.5 text-sky-400" />
                      {getPaymentMethodLabel(item.paymentMethod)}
                    </span>
                    {item.paymentMethod === 'installment' && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                        {item.installmentCount ?? 2} đợt
                        {item.installmentFirstAmount
                          ? ` · Đợt 1: ${formatRevenueVnd(item.installmentFirstAmount)}`
                          : ''}
                        {item.installmentNextDueDate
                          ? ` · Hẹn Đ2: ${formatYmdToDmy(item.installmentNextDueDate)}`
                          : ''}
                      </span>
                    )}
                  </div>

                  {/* Customer Bank Account Info for Expense Transfer */}
                  {isExpense && bankSummary && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/70 bg-slate-950/70 px-3 py-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-2 text-slate-200">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                        <span className="text-slate-400">TK nhận hoàn:</span>
                        <span className="font-semibold">{bankSummary}</span>
                      </div>
                      {item.bankAccount && (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyBankAccount(item.id, item.bankAccount!.trim())
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300 transition-colors hover:bg-slate-700"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              <span>Đã chép STK</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Sao chép STK</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}

                  {/* Note + Creator Audit */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3 w-3 text-slate-500" />
                      Tạo bởi: <strong className="text-slate-300">{item.createdByName || 'Nhân sự'}</strong>
                    </span>
                    <span>· {formatVnTimestamp(item.createdAt)}</span>
                    {item.note && (
                      <span className="text-slate-300 italic">· &ldquo;{item.note}&rdquo;</span>
                    )}
                  </div>

                  {isConfirmed && (
                    <div className="text-[11px] text-emerald-400/90">
                      ✓ Đã xác nhận bởi <strong>{item.confirmedByName || 'Quản lý'}</strong> lúc{' '}
                      {formatVnTimestamp(item.confirmedAt)} —{' '}
                      {isExpense
                        ? 'đã ghi nhận hoàn tiền Doanh thu & Phiếu chi Chi và thu'
                        : 'đã tự động ghi Doanh thu & Chi và thu'}
                    </div>
                  )}

                  {item.status === 'rejected' && (
                    <div className="text-[11px] text-rose-400/90">
                      ✕ Từ chối bởi <strong>{item.confirmedByName || 'Quản lý'}</strong> lúc{' '}
                      {formatVnTimestamp(item.confirmedAt)}
                      {item.rejectionReason ? ` · Lý do: ${item.rejectionReason}` : ''}
                    </div>
                  )}
                </div>

                {/* Right Amount & Action Buttons */}
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-2.5 lg:border-t-0 lg:pt-0">
                  <div className="text-left lg:text-right">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                      {isExpense ? 'Số tiền hoàn chi' : 'Số tiền thực thu'}
                    </p>
                    <p
                      className={`font-mono text-lg font-extrabold tabular-nums ${
                        isExpense ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {isExpense ? '-' : '+'}
                      {formatRevenueVnd(item.finalAmount)}
                    </p>
                  </div>

                  {isPending && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReject(item)}
                        className="hw-btn-danger py-1.5 text-xs"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Từ chối</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenConfirm(item)}
                        className={
                          isExpense
                            ? 'inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400'
                            : 'hw-btn-emerald py-1.5 text-xs'
                        }
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isExpense ? 'Xác nhận đã chi' : 'Xác nhận đã thu'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function FilterPill({
  active,
  label,
  tone,
  onClick
}: {
  active: boolean
  label: string
  tone: 'rose' | 'emerald' | 'slate' | 'blue'
  onClick: () => void
}): JSX.Element {
  const activeStyle =
    tone === 'rose'
      ? 'border-rose-500/60 bg-rose-500/20 text-rose-200'
      : tone === 'emerald'
        ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
        : tone === 'blue'
          ? 'border-sky-500/60 bg-sky-500/20 text-sky-200'
          : 'border-slate-500/60 bg-slate-700/60 text-slate-100'

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-3 py-1.5 font-bold transition-colors ${
        active
          ? activeStyle
          : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
      }`}
    >
      {label}
    </button>
  )
}
