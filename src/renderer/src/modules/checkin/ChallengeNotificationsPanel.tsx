import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Award,
  Banknote,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  ShieldCheck
} from 'lucide-react'
import { formatYmdToDmy } from '@shared/checkin-constants'
import type { ChallengeNotificationItem } from '@shared/types'

interface ChallengeNotificationsPanelProps {
  items: ChallengeNotificationItem[]
  loading?: boolean
  onRefresh: () => void
  onRenew: (item: ChallengeNotificationItem) => void
  onRequestRefund: (item: ChallengeNotificationItem) => void
}

export function ChallengeNotificationsPanel({
  items,
  loading = false,
  onRefresh,
  onRenew,
  onRequestRefund
}: ChallengeNotificationsPanelProps): JSX.Element {
  const pendingActionCount = items.filter(
    (item) => !item.challengeResolution || item.challengeResolution === 'pending'
  ).length

  const [expanded, setExpanded] = useState(items.length > 0)

  useEffect(() => {
    if (items.length > 0 && pendingActionCount > 0) {
      setExpanded(true)
    }
  }, [items.length, pendingActionCount])

  return (
    <div className="rounded-2xl border border-emerald-200/80 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600">
            <Award className="h-4 w-4" />
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-emerald-700">
              Thông báo Challenge (TT thành công)
            </span>
            {items.length > 0 ? (
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                  pendingActionCount > 0
                    ? 'bg-rose-500 text-white'
                    : 'border border-amber-200 bg-amber-50 text-amber-700'
                }`}
              >
                {pendingActionCount > 0
                  ? `${pendingActionCount} cần xử lý`
                  : `${items.length} đang chờ Admin`}
              </span>
            ) : (
              <span className="rounded-full border border-[#E5EAF2] bg-[#F8FAFC] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
                0 chờ xử lý
              </span>
            )}
          </div>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-[#94A3B8]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#94A3B8]" />
          )}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF2] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 text-[#2580F5] ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[#F1F5F9] px-4 py-3">
          {items.length === 0 ? (
            <p className="py-2 text-center text-xs text-[#64748B]">
              Chưa có học viên nào vừa đạt Challenge 7/7 buổi (TT thành công) cần xử lý gia hạn hoặc hoàn cọc.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
              {items.map((item) => {
                const isPendingRefund = item.challengeResolution === 'pending_refund'
                const isPendingRenewal = item.challengeResolution === 'pending_renewal'
                const isLocked = isPendingRefund || isPendingRenewal

                return (
                  <div
                    key={item.packageId}
                    className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors ${
                      isLocked
                        ? 'border-amber-200/80 bg-amber-50/55'
                        : 'border-emerald-200/80 bg-emerald-50/55'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#0F172A]">
                            {item.memberName}
                          </span>
                          <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#64748B] ring-1 ring-[#E5EAF2]">
                            {item.memberCode}
                          </span>
                          {item.memberPhone && (
                            <span className="text-xs text-[#64748B]">· {item.memberPhone}</span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#475569]">
                          {item.packageType} ·{' '}
                          <span className="font-semibold text-emerald-700">
                            {item.validSessions}/{item.targetSessions} buổi
                          </span>{' '}
                          · {formatYmdToDmy(item.startDate)} →{' '}
                          {item.endDate ? formatYmdToDmy(item.endDate) : '14 ngày'}
                        </p>
                      </div>

                      <span className="shrink-0 rounded-full border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                        TT thành công
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/5 pt-2">
                      {isPendingRefund ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-xs font-semibold text-amber-700">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Đang chờ Admin duyệt hoàn tiền</span>
                        </span>
                      ) : isPendingRenewal ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-xs font-semibold text-[#2580F5]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Đang chờ Admin xác nhận thu gia hạn</span>
                        </span>
                      ) : (
                        <>
                          <span className="text-[11.5px] font-medium text-[#64748B]">
                            Chọn xử lý cho học viên:
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onRenew(item)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#2580F5] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1A6EE8]"
                            >
                              <ArrowUpRight className="h-3.5 w-3.5" />
                              <span>Gia hạn (-1tr)</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestRefund(item)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-50"
                            >
                              <Banknote className="h-3.5 w-3.5" />
                              <span>Hoàn tiền</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
