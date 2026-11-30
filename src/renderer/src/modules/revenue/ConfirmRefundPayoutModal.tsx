import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, X } from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type { MarkRefundPaidPayload, RefundVoucherRecord } from '@shared/types'

export function ConfirmRefundPayoutModal({
  voucher,
  saving,
  onClose,
  onConfirm
}: {
  voucher: RefundVoucherRecord | null
  saving: boolean
  onClose: () => void
  onConfirm: (payload: MarkRefundPaidPayload) => Promise<void>
}): JSX.Element | null {
  const [refundDate, setRefundDate] = useState(getVnTodayDateString())
  const [notes, setNotes] = useState('')
  const [syncToCashflow, setSyncToCashflow] = useState(true)

  useEffect(() => {
    if (!voucher) return
    setRefundDate(getVnTodayDateString())
    setNotes(voucher.notes ?? '')
    setSyncToCashflow(!voucher.linkedCashflowId)
  }, [voucher])

  if (!voucher) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    await onConfirm({
      voucherId: voucher.id,
      refundDate,
      notes: notes.trim() || null,
      syncToCashflow
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-[#1E293B] dark:text-slate-100">
              Xác nhận đã chi hoàn tiền
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-5 text-xs">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                {voucher.voucherCode}
              </span>
              <span className="text-sm font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
                {formatRevenueVnd(voucher.refundAmount)}
              </span>
            </div>
            <div className="mt-1 font-semibold text-[#1E293B] dark:text-slate-100">
              {voucher.memberName} ({voucher.memberCode})
            </div>
            <div className="text-[11px] text-[#64748B] dark:text-slate-400">
              Hình thức: {voucher.refundMethod}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Ngày hoàn tiền (*)
            </label>
            <input
              type="date"
              required
              value={refundDate}
              onChange={(e) => setRefundDate(e.target.value)}
              className="hw-input py-1.5 text-xs"
            />
            <p className="mt-1 text-[11px] text-[#64748B] dark:text-slate-400">
              Chi phí hoàn tiền sẽ được hạch toán vào tháng <strong>{refundDate.slice(0, 7)}</strong>.
            </p>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú chuyển khoản
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Mã giao dịch ngân hàng, ghi chú..."
              className="hw-input py-1.5 text-xs"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#DCE8FF] bg-[#F5F9FF] px-3 py-2.5 dark:border-sky-900/60 dark:bg-sky-950/30">
            <input
              type="checkbox"
              checked={syncToCashflow}
              disabled={Boolean(voucher.linkedCashflowId)}
              onChange={(e) => setSyncToCashflow(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#1677FF]"
            />
            <span className="font-semibold text-[#1E293B] dark:text-slate-200">
              {voucher.linkedCashflowId
                ? 'Đã đồng bộ phiếu Chi sang Sổ Chi và thu'
                : 'Đồng bộ tạo phiếu Chi sang Sổ Chi và thu'}
            </span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-emerald text-xs">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Xác nhận đã chi
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
