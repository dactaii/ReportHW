import { useEffect, useState } from 'react'
import { AlertCircle, Building2, Check, CheckCircle2, Copy, Loader2, X } from 'lucide-react'
import { addMonthsToYmd, formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import {
  buildBankDetailsSummary,
  buildCashflowIncomeDescription,
  buildCashflowRefundDescription,
  FIRST_INSTALLMENT_METHOD_OPTIONS,
  getSourceActionLabel,
  PAYMENT_METHOD_OPTIONS,
  REFUND_PAYMENT_METHOD_OPTIONS,
  validatePositiveVndAmount,
  type InstallmentFirstMethod,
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
  const [firstAmountInput, setFirstAmountInput] = useState('')
  const [nextDueDate, setNextDueDate] = useState('')
  const [firstMethod, setFirstMethod] = useState<InstallmentFirstMethod>('transfer')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [copiedBank, setCopiedBank] = useState(false)

  useEffect(() => {
    if (!item) return
    const today = getVnTodayDateString()
    setFinalAmountInput(String(item.finalAmount))
    setPaymentMethod(item.paymentMethod)
    setTransactionDate(today)
    const defaultFirst =
      item.installmentFirstAmount && item.installmentFirstAmount > 0
        ? item.installmentFirstAmount
        : Math.round(item.finalAmount / Math.max(2, item.installmentCount ?? 2))
    setFirstAmountInput(String(defaultFirst))
    setNextDueDate(item.installmentNextDueDate || addMonthsToYmd(today, 1))
    setFirstMethod(item.installmentFirstMethod ?? 'transfer')
    setNote(item.note ?? '')
    setError(null)
    setCopiedBank(false)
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

  const isExpense = item.direction === 'expense' || item.sourceAction === 'challenge_refund'
  const isInstallment = !isExpense && paymentMethod === 'installment'
  const parsedAmount = Math.round(Number(finalAmountInput) || 0)
  const parsedFirstAmount = Math.round(Number(firstAmountInput) || 0)
  const remainingInstallment = Math.max(0, parsedAmount - parsedFirstAmount)
  const cashflowPreviewDesc = isExpense
    ? buildCashflowRefundDescription(item.memberName, item.packageName)
    : buildCashflowIncomeDescription(item.memberName, item.packageName, item.sourceAction)
  const bankSummary = isExpense
    ? buildBankDetailsSummary(item.bankName, item.bankAccount, item.bankAccountHolder)
    : null
  const methodOptions = isExpense ? REFUND_PAYMENT_METHOD_OPTIONS : PAYMENT_METHOD_OPTIONS

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    const validation = validatePositiveVndAmount(
      finalAmountInput,
      isExpense
        ? 'Số tiền hoàn chi phải lớn hơn 0 đ'
        : 'Số tiền thực thu phải lớn hơn 0 đ'
    )
    if (!validation.valid) {
      setError(validation.error)
      return
    }

    if (isInstallment) {
      if (parsedFirstAmount <= 0 || parsedFirstAmount >= validation.amount) {
        setError('Số tiền thực thu Đợt 1 phải lớn hơn 0 đ và nhỏ hơn tổng học phí.')
        return
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDueDate)) {
        setError('Vui lòng chọn ngày hẹn đóng tiền Đợt 2.')
        return
      }
    }

    await onConfirm({
      requestId: item.id,
      finalAmount: validation.amount,
      paymentMethod,
      installmentFirstAmount: isInstallment ? parsedFirstAmount : null,
      installmentNextDueDate: isInstallment ? nextDueDate : null,
      installmentFirstMethod: isInstallment ? firstMethod : null,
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
            <CheckCircle2
              className={`h-4 w-4 ${isExpense ? 'text-amber-400' : 'text-emerald-500'}`}
            />
            <div>
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                {isExpense ? 'Xác nhận đã chi hoàn cọc' : 'Xác nhận đã thu tiền học phí'}
              </h2>
              <p className="text-[11.5px] text-[#64748B] dark:text-slate-400">
                {isExpense
                  ? 'Tự động ghi nhận hoàn tiền ở Doanh thu & Phiếu chi ở Chi và thu'
                  : 'Tự động đồng bộ tạo phiếu thu ở Doanh thu & Chi và thu'}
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
          <div
            className={`rounded-xl border p-3 ${
              isExpense
                ? 'border-rose-900/60 bg-rose-950/30'
                : 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/30'
            }`}
          >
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
              <span
                className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                  isExpense
                    ? 'bg-rose-950/80 text-rose-300 border border-rose-700/60'
                    : 'bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300'
                }`}
              >
                {getSourceActionLabel(item.sourceAction)}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-[#475569] dark:text-slate-300">
              <span>
                Gói: <strong>{item.packageName}</strong>
              </span>
              {!isExpense && <span>Niêm yết: {formatRevenueVnd(item.originalPrice)}</span>}
              {!isExpense && item.discountAmount > 0 && (
                <span className="font-semibold text-amber-600 dark:text-amber-300">
                  Giảm trừ: -{formatRevenueVnd(item.discountAmount)}
                  {item.discountReason ? ` (${item.discountReason})` : ''}
                </span>
              )}
            </div>
            {isExpense && bankSummary && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-700/70 bg-slate-950/70 px-2.5 py-1.5 text-[11.5px] text-slate-200">
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-sky-400" />
                  <span>{bankSummary}</span>
                </span>
                {item.bankAccount && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(item.bankAccount!.trim())
                      setCopiedBank(true)
                      setTimeout(() => setCopiedBank(false), 1800)
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-sky-300 hover:bg-slate-700"
                  >
                    {copiedBank ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" />
                        <span>Đã chép</span>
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
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center justify-between font-semibold text-[#475569] dark:text-slate-300">
                <span>{isExpense ? 'Số tiền thực chi (*)' : 'Số tiền thực thu (*)'}</span>
                <span
                  className={`font-mono ${
                    isExpense ? 'text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {isExpense ? '-' : ''}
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
                className={`hw-input py-1.5 font-mono text-xs font-extrabold tabular-nums ${
                  isExpense
                    ? 'border-rose-700 text-rose-300'
                    : 'border-emerald-400 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300'
                }`}
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                {isExpense ? 'Ngày chi tiền (*)' : 'Ngày ghi nhận thu (*)'}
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
              {isExpense ? 'Hình thức hoàn tiền' : 'Phương thức thanh toán'}
            </label>
            <div className={`grid grid-cols-2 gap-1.5 ${isExpense ? '' : 'sm:grid-cols-4'}`}>
              {methodOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaymentMethod(opt.value)}
                  className={`rounded-lg border px-2 py-1.5 text-[11.5px] font-bold transition-colors ${
                    paymentMethod === opt.value
                      ? opt.value === 'installment'
                        ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-950/70 dark:text-amber-300'
                        : 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-300'
                      : 'border-[#DCE4F0] bg-white text-[#64748B] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              ))}
            </div>
          </div>

          {isInstallment && (
            <div className="space-y-2.5 rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 dark:border-amber-700/60 dark:bg-amber-950/30">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold text-amber-900 dark:text-amber-200">
                    Số tiền thực thu Đợt 1 (*)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={firstAmountInput}
                    onChange={(e) => {
                      setFirstAmountInput(e.target.value)
                      if (error) setError(null)
                    }}
                    onFocus={(e) => e.target.select()}
                    className="hw-input py-1.5 font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-300"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold text-amber-900 dark:text-amber-200">
                    Ngày hẹn đóng Đợt 2 (*)
                  </label>
                  <input
                    type="date"
                    required
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-semibold text-[#475569] dark:text-slate-300">
                  Hình thức thu Đợt 1:
                </span>
                {FIRST_INSTALLMENT_METHOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFirstMethod(opt.value)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                      firstMethod === opt.value
                        ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-300'
                        : 'border-slate-300 bg-white text-[#64748B] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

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
              {isExpense
                ? 'Hệ thống sẽ tự động ghi nhận đồng bộ 2 bản ghi:'
                : 'Hệ thống sẽ tự động tạo đồng bộ 2 phiếu thu:'}
            </p>
            {isExpense ? (
              <>
                <p className="text-[#475569] dark:text-slate-400">
                  1. <strong>Doanh thu:</strong> Ghi nhận Hoàn tiền mặt Challenge ·{' '}
                  <span className="font-mono font-bold text-rose-400">
                    -{formatRevenueVnd(parsedAmount)}
                  </span>
                </p>
                <p className="text-[#475569] dark:text-slate-400">
                  2. <strong>Chi và thu:</strong> Phiếu chi{' '}
                  <span className="text-slate-200">{cashflowPreviewDesc}</span> ·{' '}
                  <span className="font-mono font-bold text-rose-400">
                    -{formatRevenueVnd(parsedAmount)}
                  </span>
                </p>
              </>
            ) : isInstallment ? (
              <>
                <p className="text-[#475569] dark:text-slate-400">
                  1. <strong>Doanh thu:</strong> Ghi nhận toàn bộ{' '}
                  <span className="font-mono font-bold text-emerald-500">
                    {formatRevenueVnd(parsedAmount)}
                  </span>{' '}
                  vào kỳ <strong>{(transactionDate || getVnTodayDateString()).slice(0, 7)}</strong>{' '}
                  (Trả theo đợt)
                </p>
                <p className="text-[#475569] dark:text-slate-400">
                  2. <strong>Chi và thu:</strong> Ghi nhận thực thu Đợt 1:{' '}
                  <span className="font-mono font-bold text-emerald-500">
                    +{formatRevenueVnd(parsedFirstAmount)}
                  </span>
                </p>
                <p className="text-[#475569] dark:text-slate-400">
                  3. <strong>Mục Trả theo đợt:</strong> Tự động nhắc thu phần còn lại (
                  <span className="font-mono font-bold text-amber-400">
                    {formatRevenueVnd(remainingInstallment)}
                  </span>
                  ) vào ngày <strong>{nextDueDate ? formatYmdToDmy(nextDueDate) : 'chưa hẹn'}</strong>
                </p>
              </>
            ) : (
              <>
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
              </>
            )}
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
              className={
                isExpense
                  ? 'inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60'
                  : 'hw-btn-emerald text-xs'
              }
            >
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang xác nhận...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{isExpense ? 'Xác nhận đã chi hoàn cọc' : 'Xác nhận đã thu'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
