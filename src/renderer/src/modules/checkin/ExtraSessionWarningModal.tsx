import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowUpRight, CheckCircle2, X } from 'lucide-react'
import type { CheckinEligibilityWarning } from '@shared/challenge-helpers'

interface ExtraSessionWarningModalProps {
  open: boolean
  memberName: string
  memberCode?: string | null
  packageName?: string | null
  warning: CheckinEligibilityWarning | null
  busy?: boolean
  onClose: () => void
  onProceedExtra: (reason: string) => void
  onOpenRenewal: (autoApplyChallengeDeposit: boolean) => void
}

export function ExtraSessionWarningModal({
  open,
  memberName,
  memberCode,
  packageName,
  warning,
  busy = false,
  onClose,
  onProceedExtra,
  onOpenRenewal
}: ExtraSessionWarningModalProps): JSX.Element | null {
  const [reason, setReason] = useState('')

  useEffect(() => {
    if (!open) return
    setReason('')
  }, [open, memberName, warning?.type])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !busy) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, busy, onClose])

  if (!open || !warning) return null

  const badgeClass =
    warning.type === 'challenge_passed'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : warning.type === 'challenge_daily_limit'
        ? 'border-amber-200 bg-amber-50 text-amber-800'
        : 'border-rose-200 bg-rose-50 text-rose-700'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#ECEFF5] bg-white text-[#0F172A] shadow-[0_20px_50px_rgba(15,23,42,0.14)]">
        <div className="flex items-start justify-between gap-3 border-b border-[#F1F5F9] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#0F172A]">{warning.title}</h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                Học viên:{' '}
                <span className="font-semibold text-[#0F172A]">{memberName}</span>
                {memberCode ? <span className="text-[#94A3B8]"> ({memberCode})</span> : null}
                {packageName ? <span className="text-[#64748B]"> · {packageName}</span> : null}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#94A3B8] transition-colors hover:bg-[#F5F7FB] hover:text-[#334155] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div className="rounded-xl border border-[#ECEFF5] bg-[#F8FAFC] p-3.5">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold ${badgeClass}`}
              >
                {warning.statusBadgeLabel}
              </span>
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                Sẽ gắn thẻ Buổi dư nếu tiếp tục
              </span>
            </div>
            <p className="text-[13px] leading-relaxed text-[#334155]">{warning.message}</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
              Ghi chú buổi dư <span className="font-normal text-[#94A3B8]">(tùy chọn)</span>
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={busy}
              placeholder="VD: Tập bù, Đợi tối nay gia hạn gói mới..."
              className="hw-input py-2 text-sm"
            />
            <p className="mt-1.5 text-[11.5px] text-[#64748B]">
              Check-in gắn thẻ <span className="font-semibold text-amber-700">Buổi dư</span>{' '}
              không được tính vào tiến độ 7/7 buổi Challenge.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#F1F5F9] bg-[#F8FAFC] px-5 py-3.5 rounded-b-2xl">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="hw-btn-secondary px-3.5 py-2 text-xs font-semibold"
          >
            Hủy
          </button>

          {warning.suggestRenewal && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpenRenewal(warning.autoApplyChallengeDeposit)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2580F5] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#1A6EE8] disabled:opacity-50"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              <span>
                {warning.autoApplyChallengeDeposit
                  ? 'Gia hạn / Lên gói ngay (-1tr cọc)'
                  : 'Gia hạn / Lên gói ngay'}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => onProceedExtra(reason.trim())}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{busy ? 'Đang lưu...' : 'Vẫn cho Check-in (Buổi dư)'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
