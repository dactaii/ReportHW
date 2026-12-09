import { useEffect, useState } from 'react'
import { Banknote, Building2, CheckCircle2, Loader2, X } from 'lucide-react'
import { CHALLENGE_DEFAULT_REFUND_AMOUNT } from '@shared/challenge-helpers'
import { formatYmdToDmy } from '@shared/checkin-constants'
import {
  buildRefundSubmittedToastTitle,
  REFUND_PAYMENT_METHOD_OPTIONS,
  validatePositiveVndAmount
} from '@shared/payment-confirmation-helpers'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type {
  ChallengeNotificationItem,
  PaymentConfirmationRecord
} from '@shared/types'

interface RequestChallengeRefundModalProps {
  open: boolean
  item: ChallengeNotificationItem | null
  onClose: () => void
  onSubmitted: (message: string, record: PaymentConfirmationRecord) => void
}

export function RequestChallengeRefundModal({
  open,
  item,
  onClose,
  onSubmitted
}: RequestChallengeRefundModalProps): JSX.Element | null {
  const [refundAmountText, setRefundAmountText] = useState(
    String(CHALLENGE_DEFAULT_REFUND_AMOUNT)
  )
  const [paymentMethod, setPaymentMethod] = useState<'transfer' | 'cash'>('transfer')
  const [bankName, setBankName] = useState('')
  const [bankAccount, setBankAccount] = useState('')
  const [bankAccountHolder, setBankAccountHolder] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !item) return
    setRefundAmountText(String(CHALLENGE_DEFAULT_REFUND_AMOUNT))
    setPaymentMethod('transfer')
    setBankName('')
    setBankAccount('')
    setBankAccountHolder('')
    setNote('')
    setErrorMessage(null)
    setBusy(false)
  }, [open, item])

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

  if (!open || !item) return null

  const numericAmount = Math.max(0, Math.round(Number(refundAmountText) || 0))

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (busy) return

    const validation = validatePositiveVndAmount(
      numericAmount,
      'Số tiền hoàn cọc Challenge phải lớn hơn 0đ.'
    )
    if (!validation.valid) {
      setErrorMessage(validation.error)
      return
    }

    setBusy(true)
    setErrorMessage(null)
    try {
      const res = await window.hwApi.submitChallengeRefundRequest({
        memberPackageId: item.packageId,
        memberId: item.memberId,
        memberCode: item.memberCode,
        memberName: item.memberName,
        memberPhone: item.memberPhone,
        packageName: item.packageType,
        packageStartDate: item.startDate,
        packageEndDate: item.endDate,
        refundAmount: validation.amount,
        paymentMethod,
        bankName: paymentMethod === 'transfer' ? bankName.trim() || null : null,
        bankAccount: paymentMethod === 'transfer' ? bankAccount.trim() || null : null,
        bankAccountHolder:
          paymentMethod === 'transfer' ? bankAccountHolder.trim() || null : null,
        note: note.trim() || null
      })

      if (!res.success || !res.data) {
        setErrorMessage(res.errorMessage ?? 'Không thể gửi yêu cầu hoàn cọc Challenge.')
        return
      }

      onSubmitted(buildRefundSubmittedToastTitle(validation.amount), res.data)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-700/60 bg-emerald-950/60 text-emerald-300">
              <Banknote className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-100">
                Yêu cầu hoàn cọc Challenge
              </h3>
              <p className="mt-0.5 text-xs text-slate-400">
                <span className="font-semibold text-slate-200">{item.memberName}</span>
                {item.memberPhone ? ` · ${item.memberPhone}` : ''} ·{' '}
                <span className="text-emerald-300">
                  {item.validSessions}/{item.targetSessions} buổi
                </span>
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

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-200">{item.packageType}</span>
              <span className="text-slate-400">
                {formatYmdToDmy(item.startDate)} →{' '}
                {item.endDate ? formatYmdToDmy(item.endDate) : '14 ngày'}
              </span>
            </div>
            <p className="mt-1 text-[11.5px] text-slate-400">
              Yêu cầu sẽ được gửi sang{' '}
              <span className="font-semibold text-amber-300">
                Doanh thu → Chờ xác nhận thu/chi tiền
              </span>{' '}
              để Admin duyệt chi và tự động tạo Phiếu chi trong Chi và thu.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Số tiền hoàn cọc (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={refundAmountText}
                onChange={(e) => setRefundAmountText(e.target.value)}
                disabled={busy}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-emerald-300 focus:border-emerald-500 focus:outline-none"
                required
              />
              <p className="mt-1 text-[11px] text-slate-400">
                Hiển thị: <span className="font-semibold text-slate-200">{formatRevenueVnd(numericAmount)}</span>
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-300">
                Hình thức hoàn tiền
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {REFUND_PAYMENT_METHOD_OPTIONS.map((opt) => {
                  const selected = paymentMethod === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={busy}
                      onClick={() => setPaymentMethod(opt.value as 'transfer' | 'cash')}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-emerald-500 bg-emerald-950/70 text-emerald-200'
                          : 'border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {paymentMethod === 'transfer' && (
            <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <Building2 className="h-3.5 w-3.5 text-sky-400" />
                <span>Thông tin tài khoản nhận hoàn cọc (tùy chọn)</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  disabled={busy}
                  placeholder="Ngân hàng (VD: Vietcombank, MB...)"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  disabled={busy}
                  placeholder="Số tài khoản"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
              <input
                type="text"
                value={bankAccountHolder}
                onChange={(e) => setBankAccountHolder(e.target.value)}
                disabled={busy}
                placeholder="Tên chủ tài khoản (VD: NGUYEN VAN A)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs uppercase text-slate-100 placeholder:normal-case placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Ghi chú <span className="font-normal text-slate-500">(tùy chọn)</span>
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
              placeholder="VD: Khách đủ 7/7 buổi, chọn nhận lại 1.000.000đ..."
              className="w-full resize-none rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-800/80 bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-300">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>{busy ? 'Đang gửi...' : 'Gửi yêu cầu hoàn tiền'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
