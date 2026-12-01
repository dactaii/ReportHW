import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
import {
  buildCashflowIncomeDescription,
  getSourceActionLabel,
  PAYMENT_METHOD_OPTIONS,
  validatePositiveVndAmount,
  type PaymentConfirmationMethod
} from '@shared/payment-confirmation-helpers'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type {
  ConfirmPaymentRequestPayload,
  PaymentConfirmationRecord
} from '@shared/types'

export function ConfirmPaymentModal({
  item,
  saving,
  onClose,
  onConfirm
}: {
  item: PaymentConfirmationRecord | null
  saving: boolean
  onClose: () => void
  onConfirm: (payload: ConfirmPaymentRequestPayload) => Promise<void>
}): JSX.Element | null {
  const [finalAmountInput, setFinalAmountInput] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentConfirmationMethod>('transfer')
  const [transactionDate, setTransactionDate] = useState(getVnTodayDateString())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!item) return
    setFinalAmountInput(String(item.finalAmount))
    setPaymentMethod(item.paymentMethod)
    setTransactionDate(getVnTodayDateString())
    setNote(item.note ?? '')
    setError(null)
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

  const parsedAmount = Math.round(Number(finalAmountInput) || 0)
  const cashflowPreviewDesc = buildCashflowIncomeDescription(
    item.memberName,
    item.packageName,
    item.sourceAction
  )

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    const validation = validatePositiveVndAmount(
      finalAmountInput,
      'Số tiền thực thu phải lớn hơn 0 đ'
    )
    if (!validation.valid) {
      setError(validation.error)
      return
    }
    await onConfirm({
      requestId: item.id,
      finalAmount: validation.amount,
      paymentMethod,
      transactionDate: transactionDate || getVnTodayDateString(),
      note: note.trim() || null
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            <div>
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Xác nhận đã thu tiền học phí
              </h2>
              <p className="text-[11.5px] text-[#64748B] dark:text-slate-400">
                Tự động đồng bộ tạo phiếu thu ở Doanh thu &amp; Chi và thu
              </p>
            </div>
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
          {/* Request Summary Card */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-bold text-[#1E293B] dark:text-slate-100">
                  {item.memberName}
                </span>
                {item.memberCode && (
                  <span className="ml-1.5 font-mono text-[11px] font-bold text-[#0D6EFD] dark:text-sky-400">
                    ({item.memberCode})
                  </span>
                )}
                {item.memberPhone && (
                  <span className="ml-1.5 text-[11px] text-[#64748B] dark:text-slate-400">
                    · {item.memberPhone}
                  </span>
                )}
              </div>
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10.5px] font-bold text-sky-700 dark:bg-sky-950/70 dark:text-sky-300">
                {getSourceActionLabel(item.sourceAction)}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-[#475569] dark:text-slate-300">
              <span>
                Gói: <strong>{item.packageName}</strong>
              </span>
              <span>Niêm yết: {formatRevenueVnd(item.originalPrice)}</span>
              {item.discountAmount > 0 && (
                <span className="font-semibold text-amber-600 dark:text-amber-300">
                  Giảm trừ: -{formatRevenueVnd(item.discountAmount)}
                  {item.discountReason ? ` (${item.discountReason})` : ''}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center justify-between font-semibold text-[#475569] dark:text-slate-300">
                <span>Số tiền thực thu (*)</span>
                <span className="font-mono text-emerald-600 dark:text-emerald-400">
                  {formatRevenueVnd(parsedAmount)}
                </span>
              </label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={finalAmountInput}
                onChange={(e) => {
                  setFinalAmountInput(e.target.value)
                  if (error) setError(null)
                }}
                onFocus={(e) => e.target.select()}
                className="hw-input border-emerald-400 py-1.5 font-mono text-xs font-extrabold text-emerald-700 tabular-nums dark:border-emerald-700 dark:text-emerald-300"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Ngày ghi nhận thu (*)
              </label>
              <input
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="hw-input py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Phương thức thanh toán
            </label>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {PAYMENT_METHOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaymentMethod(opt.value)}
                  className={`rounded-lg border px-2 py-1.5 text-[11.5px] font-bold transition-colors ${
                    paymentMethod === opt.value
                      ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-300'
                      : 'border-[#DCE4F0] bg-white text-[#64748B] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú xác nhận (tùy chọn)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mã giao dịch ngân hàng, ghi chú đối soát..."
              className="hw-input py-1.5 text-xs"
            />
          </div>

          {/* Dual Sync Preview */}
          <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11.5px] dark:border-slate-800 dark:bg-slate-950/70">
            <p className="font-bold text-[#1E293B] dark:text-slate-200">
              Hệ thống sẽ tự động tạo đồng bộ 2 phiếu thu:
            </p>
            <p className="text-[#475569] dark:text-slate-400">
              1. <strong>Doanh thu:</strong> Đơn gói <strong>{item.packageName}</strong> ·{' '}
              <span className="font-mono font-bold text-emerald-500">
                {formatRevenueVnd(parsedAmount)}
              </span>
            </p>
            <p className="text-[#475569] dark:text-slate-400">
              2. <strong>Chi và thu:</strong>{' '}
              <span className="text-slate-200">{cashflowPreviewDesc}</span> ·{' '}
              <span className="font-mono font-bold text-emerald-500">
                +{formatRevenueVnd(parsedAmount)}
              </span>
            </p>
          </div>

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
            <button
              type="submit"
              disabled={saving}
              className="hw-btn-emerald text-xs"
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang xác nhận...</span>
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
