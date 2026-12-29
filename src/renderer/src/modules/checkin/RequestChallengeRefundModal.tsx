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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#ECEFF5] bg-white text-[#0F172A] shadow-[0_20px_50px_rgba(15,23,42,0.14)]">
        <div className="flex items-start justify-between gap-3 border-b border-[#F1F5F9] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600">
              <Banknote className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#0F172A]">
                Yêu cầu hoàn cọc Challenge
              </h3>
              <p className="mt-0.5 text-xs text-[#64748B]">
                <span className="font-semibold text-[#0F172A]">{item.memberName}</span>
                {item.memberPhone ? ` · ${item.memberPhone}` : ''} ·{' '}
                <span className="font-semibold text-emerald-700">
                  {item.validSessions}/{item.targetSessions} buổi
                </span>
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

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div className="rounded-xl border border-[#ECEFF5] bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#475569]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#0F172A]">{item.packageType}</span>
              <span className="text-[#64748B]">
                {formatYmdToDmy(item.startDate)} →{' '}
                {item.endDate ? formatYmdToDmy(item.endDate) : '14 ngày'}
              </span>
            </div>
            <p className="mt-1 text-[11.5px] text-[#64748B]">
              Yêu cầu sẽ được gửi sang{' '}
              <span className="font-semibold text-amber-700">
                Doanh thu → Chờ xác nhận thu/chi tiền
              </span>{' '}
              để Admin duyệt chi và tự động tạo Phiếu chi trong Chi và thu.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
                Số tiền hoàn cọc (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                value={refundAmountText}
                onChange={(e) => setRefundAmountText(e.target.value)}
                disabled={busy}
                className="hw-input py-2 text-sm font-bold text-emerald-700"
                required
              />
              <p className="mt-1 text-[11px] text-[#64748B]">
                Hiển thị: <span className="font-semibold text-[#0F172A]">{formatRevenueVnd(numericAmount)}</span>
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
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
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                          : 'border-[#E4E9F2] bg-white text-[#475569] hover:bg-[#F8FAFC]'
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
            <div className="space-y-2.5 rounded-xl border border-[#ECEFF5] bg-[#F8FAFC] p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#334155]">
                <Building2 className="h-3.5 w-3.5 text-[#2580F5]" />
                <span>Thông tin tài khoản nhận hoàn cọc (tùy chọn)</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  disabled={busy}
                  placeholder="Ngân hàng (VD: Vietcombank, MB...)"
                  className="hw-input py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={bankAccount}
                  onChange={(e) => setBankAccount(e.target.value)}
                  disabled={busy}
                  placeholder="Số tài khoản"
                  className="hw-input py-1.5 font-mono text-xs"
                />
              </div>
              <input
                type="text"
                value={bankAccountHolder}
                onChange={(e) => setBankAccountHolder(e.target.value)}
                disabled={busy}
                placeholder="Tên chủ tài khoản (VD: NGUYEN VAN A)"
                className="hw-input py-1.5 text-xs uppercase placeholder:normal-case"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Ghi chú <span className="font-normal text-[#94A3B8]">(tùy chọn)</span>
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
              placeholder="VD: Khách đủ 7/7 buổi, chọn nhận lại 1.000.000đ..."
              className="hw-input resize-none py-2 text-xs"
            />
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#F1F5F9] pt-3">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="hw-btn-secondary px-3.5 py-2 text-xs font-semibold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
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
