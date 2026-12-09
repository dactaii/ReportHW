import { useEffect, useState } from 'react'
import { Loader2, X, XCircle } from 'lucide-react'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type {
  PaymentConfirmationRecord,
  RejectPaymentRequestPayload
} from '@shared/types'

const QUICK_REASONS = [
  'Chưa nhận được tiền chuyển khoản',
  'Nhập nhầm gói / học viên',
  'Trùng yêu cầu thu tiền',
  'Khách hủy đăng ký'
] as const

export function RejectPaymentModal({
  item,
  saving,
  onClose,
  onReject
}: {
  item: PaymentConfirmationRecord | null
  saving: boolean
  onClose: () => void
  onReject: (payload: RejectPaymentRequestPayload) => Promise<void>
}): JSX.Element | null {
  const [reason, setReason] = useState('')

  useEffect(() => {
    if (!item) return
    setReason('')
  }, [item])

  useEffect(() => {
    if (!item) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [item, saving, onClose])

  if (!item) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    await onReject({
      requestId: item.id,
      reason: reason.trim() || null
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
          <div className="flex items-center gap-2">
            <XCircle className="h-4 w-4 text-rose-500" />
            <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              {item.direction === 'expense' || item.sourceAction === 'challenge_refund'
                ? 'Từ chối yêu cầu hoàn cọc Challenge'
                : 'Từ chối yêu cầu thu tiền'}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-5 text-xs">
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 dark:border-rose-900/60 dark:bg-rose-950/30">
            <p className="font-bold text-[#1E293B] dark:text-slate-100">
              {item.memberName}
              {item.memberCode ? ` (${item.memberCode})` : ''}
            </p>
            <p className="mt-0.5 text-[11.5px] text-[#475569] dark:text-slate-300">
              Gói <strong>{item.packageName}</strong> · Số tiền:{' '}
              <span className="font-mono font-bold text-rose-500">
                {formatRevenueVnd(item.finalAmount)}
              </span>
            </p>
            <p className="mt-1 text-[11px] text-rose-700/90 dark:text-rose-300/90">
              {item.direction === 'expense' || item.sourceAction === 'challenge_refund'
                ? 'Thao tác từ chối không tạo phiếu chi ở Doanh thu hay Chi và thu, và mở khóa thông báo Challenge tại Check-in học viên để nhân viên xử lý lại.'
                : 'Thao tác từ chối sẽ không tạo phiếu thu trong Doanh thu hay Chi và thu.'}
            </p>
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-[#475569] dark:text-slate-300">
              Lý do từ chối (tùy chọn)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                    reason === preset
                      ? 'border-rose-400 bg-rose-500/15 text-rose-300'
                      : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập lý do ngắn (nếu có)..."
              className="hw-input py-1.5 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="hw-btn-secondary text-xs"
            >
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-danger text-xs">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang xử lý...</span>
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5" />
                  <span>Xác nhận từ chối</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
