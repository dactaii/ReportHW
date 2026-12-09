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
      ? 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
      : warning.type === 'challenge_daily_limit'
        ? 'border-amber-700/70 bg-amber-950/70 text-amber-300'
        : 'border-rose-700/70 bg-rose-950/70 text-rose-300'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-700/60 bg-amber-950/60 text-amber-300">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">{warning.title}</h3>
              <p className="mt-0.5 text-xs text-slate-400">
                Học viên:{' '}
                <span className="font-semibold text-slate-200">{memberName}</span>
                {memberCode ? <span className="text-slate-500"> ({memberCode})</span> : null}
                {packageName ? <span className="text-slate-400"> · {packageName}</span> : null}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold ${badgeClass}`}
              >
                {warning.statusBadgeLabel}
              </span>
              <span className="inline-flex items-center rounded-full border border-amber-700/60 bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                Sẽ gắn thẻ Buổi dư nếu tiếp tục
              </span>
            </div>
            <p className="text-[13px] leading-relaxed text-slate-300">{warning.message}</p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-300">
              Ghi chú buổi dư <span className="font-normal text-slate-500">(tùy chọn)</span>
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={busy}
              placeholder="VD: Tập bù, Đợi tối nay gia hạn gói mới..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
            <p className="mt-1.5 text-[11.5px] text-slate-400">
              Check-in gắn thẻ <span className="font-semibold text-amber-300">Buổi dư</span>{' '}
              không được tính vào tiến độ 7/7 buổi Challenge.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 bg-slate-950/50 px-5 py-3.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
          >
            Hủy
          </button>

          {warning.suggestRenewal && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onOpenRenewal(warning.autoApplyChallengeDeposit)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-600/80 bg-sky-600 px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-600/80 bg-amber-600/90 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-500 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{busy ? 'Đang lưu...' : 'Vẫn cho Check-in (Buổi dư)'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
