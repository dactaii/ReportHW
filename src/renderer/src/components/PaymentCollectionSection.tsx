import { useEffect, useState } from 'react'
import { Check, Info, Sparkles, Tag, Wallet } from 'lucide-react'
import {
  calculatePaymentBreakdown,
  CHALLENGE_DEDUCTION_REASON,
  CHALLENGE_DEPOSIT_DEDUCTION,
  PAYMENT_METHOD_OPTIONS,
  type PackagePriceLookupItem,
  type PaymentCollectionState,
  type PaymentConfirmationMethod,
  type PaymentConfirmationSource
} from '@shared/payment-confirmation-helpers'
import { formatRevenueVnd } from '@shared/revenue-helpers'

export function PaymentCollectionSection({
  packageName,
  sourceAction,
  value,
  onChange,
  prices,
  isUpgradingFromChallenge = false,
  showFreeTrialToggle = false
}: {
  packageName: string
  sourceAction: PaymentConfirmationSource
  value: PaymentCollectionState
  onChange: (next: PaymentCollectionState) => void
  prices?: ReadonlyArray<PackagePriceLookupItem>
  isUpgradingFromChallenge?: boolean
  showFreeTrialToggle?: boolean
}): JSX.Element {
  void prices
  void sourceAction

  const [originalInput, setOriginalInput] = useState(String(value.originalPrice))
  const [discountInput, setDiscountInput] = useState(String(value.discountAmount))
  const [finalInput, setFinalInput] = useState(String(value.finalAmount))

  useEffect(() => {
    setOriginalInput(String(value.originalPrice))
  }, [value.originalPrice])

  useEffect(() => {
    setDiscountInput(String(value.discountAmount))
  }, [value.discountAmount])

  useEffect(() => {
    setFinalInput(String(value.finalAmount))
  }, [value.finalAmount])

  const handleToggleFreeTrial = (checked: boolean): void => {
    const breakdown = calculatePaymentBreakdown({
      originalPrice: value.originalPrice,
      applyChallengeDeposit: !checked && value.applyChallengeDeposit,
      customDiscountAmount: 0,
      isFreeTrial: checked
    })
    onChange({
      ...value,
      isFreeTrial: checked,
      discountAmount: breakdown.discountAmount,
      finalAmount: breakdown.finalAmount,
      manualFinalOverride: false
    })
  }

  const handleToggleChallengeDeduction = (): void => {
    const nextApply = !value.applyChallengeDeposit
    const breakdown = calculatePaymentBreakdown({
      originalPrice: value.originalPrice,
      applyChallengeDeposit: nextApply,
      customDiscountAmount: nextApply ? CHALLENGE_DEPOSIT_DEDUCTION : 0,
      manualFinalAmount: null,
      isFreeTrial: false
    })

    const nextReason = nextApply
      ? CHALLENGE_DEDUCTION_REASON
      : value.discountReason === CHALLENGE_DEDUCTION_REASON
        ? ''
        : value.discountReason

    onChange({
      ...value,
      isFreeTrial: false,
      applyChallengeDeposit: nextApply,
      discountAmount: breakdown.discountAmount,
      discountReason: nextReason,
      finalAmount: breakdown.finalAmount,
      manualFinalOverride: false
    })
  }

  const handleOriginalPriceChange = (raw: string): void => {
    setOriginalInput(raw)
    const num = Math.max(0, Math.round(Number(raw) || 0))
    const breakdown = calculatePaymentBreakdown({
      originalPrice: num,
      applyChallengeDeposit: value.applyChallengeDeposit,
      customDiscountAmount: value.discountAmount,
      manualFinalAmount: value.manualFinalOverride ? value.finalAmount : null,
      isFreeTrial: value.isFreeTrial
    })
    onChange({
      ...value,
      originalPrice: breakdown.originalPrice,
      discountAmount: breakdown.discountAmount,
      finalAmount: breakdown.finalAmount
    })
  }

  const handleDiscountChange = (raw: string): void => {
    setDiscountInput(raw)
    const num = Math.max(0, Math.round(Number(raw) || 0))
    const breakdown = calculatePaymentBreakdown({
      originalPrice: value.originalPrice,
      applyChallengeDeposit: false,
      customDiscountAmount: num,
      manualFinalAmount: null,
      isFreeTrial: false
    })
    onChange({
      ...value,
      isFreeTrial: false,
      applyChallengeDeposit: false,
      discountAmount: breakdown.discountAmount,
      finalAmount: breakdown.finalAmount,
      manualFinalOverride: false
    })
  }

  const handleFinalAmountChange = (raw: string): void => {
    setFinalInput(raw)
    const num = Math.max(0, Math.round(Number(raw) || 0))
    const breakdown = calculatePaymentBreakdown({
      originalPrice: value.originalPrice,
      manualFinalAmount: num,
      isFreeTrial: false
    })
    const matchesChallenge =
      value.applyChallengeDeposit &&
      breakdown.finalAmount === Math.max(0, value.originalPrice - CHALLENGE_DEPOSIT_DEDUCTION)

    onChange({
      ...value,
      isFreeTrial: false,
      applyChallengeDeposit: matchesChallenge,
      discountAmount: breakdown.discountAmount,
      finalAmount: breakdown.finalAmount,
      manualFinalOverride: true
    })
  }

  const showChallengeHint =
    isUpgradingFromChallenge && !value.applyChallengeDeposit && !value.isFreeTrial

  return (
    <div className="rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-3.5 dark:border-slate-700/80 dark:bg-slate-950/70">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
          <span className="text-[12.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Thu học phí &amp; Xác nhận Doanh thu
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-extrabold text-emerald-700 tabular-nums dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300">
            {value.isFreeTrial ? '0 ₫ (Học thử)' : formatRevenueVnd(value.finalAmount)}
          </span>
        </div>
      </div>

      {showFreeTrialToggle && (
        <label className="mt-2.5 flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#1E293B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <input
            type="checkbox"
            checked={value.isFreeTrial}
            onChange={(e) => handleToggleFreeTrial(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-[#1677FF] focus:ring-[#1677FF]"
          />
          <span>Không phát sinh thu tiền / Học thử 0đ (Trial)</span>
        </label>
      )}

      {showChallengeHint && (
        <button
          type="button"
          onClick={handleToggleChallengeDeduction}
          className="mt-2.5 flex w-full items-center justify-between gap-2 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-2 text-left text-[12px] font-semibold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70"
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span>Học viên đang ở gói Challenge — bấm để trừ 1.000.000đ cọc</span>
          </span>
          <span className="shrink-0 rounded-md bg-amber-500/20 px-2 py-0.5 font-bold text-amber-700 dark:text-amber-200">
            Áp dụng ngay
          </span>
        </button>
      )}

      {value.isFreeTrial ? (
        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100/70 px-3 py-2 text-[12px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
          <Info className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <span>Gói 0đ / Học thử — không tạo phiếu chờ thu sang mục Doanh thu.</span>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          {/* 1-click Challenge Deposit Chip */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] text-[#64748B] dark:text-slate-400">
              Gói chọn: <strong className="text-[#1E293B] dark:text-slate-200">{packageName}</strong>
            </span>
            <button
              type="button"
              onClick={handleToggleChallengeDeduction}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-bold transition-colors ${
                value.applyChallengeDeposit
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:border-emerald-500/70 dark:bg-emerald-950/70 dark:text-emerald-300'
                  : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-700/70 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-amber-950/50'
              }`}
            >
              {value.applyChallengeDeposit ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Tag className="h-3.5 w-3.5" />
              )}
              <span>-1.000.000đ (Trừ cọc Challenge)</span>
            </button>
          </div>

          {/* Original Price, Discount, Final Amount */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 flex items-center justify-between text-[12px] font-semibold text-[#475569] dark:text-slate-300">
                <span>Giá niêm yết</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {formatRevenueVnd(value.originalPrice)}
                </span>
              </label>
              <input
                type="number"
                min={0}
                step={50000}
                value={originalInput}
                onChange={(e) => handleOriginalPriceChange(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="hw-input py-1.5 font-mono text-xs tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-[12px] font-semibold text-[#475569] dark:text-slate-300">
                <span>Giảm trừ</span>
                <span className="font-mono text-[11px] text-amber-500">
                  -{formatRevenueVnd(value.discountAmount)}
                </span>
              </label>
              <input
                type="number"
                min={0}
                step={50000}
                value={discountInput}
                onChange={(e) => handleDiscountChange(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="hw-input py-1.5 font-mono text-xs tabular-nums"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center justify-between text-[12px] font-bold text-emerald-700 dark:text-emerald-400">
                <span>Số tiền thực thu</span>
                <span className="font-mono text-[11px]">
                  {formatRevenueVnd(value.finalAmount)}
                </span>
              </label>
              <input
                type="number"
                min={0}
                step={50000}
                value={finalInput}
                onChange={(e) => handleFinalAmountChange(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="hw-input border-emerald-400 py-1.5 font-mono text-xs font-extrabold text-emerald-700 tabular-nums dark:border-emerald-700 dark:text-emerald-300"
              />
            </div>
          </div>

          {/* Discount Reason (shown when discount > 0 or Challenge deposit applied) */}
          {(value.discountAmount > 0 || value.applyChallengeDeposit) && (
            <div>
              <label className="mb-1 block text-[12px] font-semibold text-[#475569] dark:text-slate-300">
                Lý do giảm trừ / Trừ cọc
              </label>
              <input
                type="text"
                value={value.discountReason}
                onChange={(e) => onChange({ ...value, discountReason: e.target.value })}
                placeholder="VD: Hoàn thành Challenge — trừ 1.000.000đ đã đóng, ưu đãi khai trương..."
                className="hw-input py-1.5 text-xs"
              />
            </div>
          )}

          {/* Payment Method Pills */}
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#475569] dark:text-slate-300">
              Phương thức thanh toán
            </label>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {PAYMENT_METHOD_OPTIONS.map((opt) => {
                const active = value.paymentMethod === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...value,
                        paymentMethod: opt.value as PaymentConfirmationMethod
                      })
                    }
                    className={`rounded-lg border px-2 py-1.5 text-[12px] font-bold transition-colors ${
                      active
                        ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-300'
                        : 'border-[#DCE4F0] bg-white text-[#64748B] hover:text-[#1E293B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Payment Note */}
          <div>
            <label className="mb-1 block text-[12px] font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú thu tiền (tùy chọn)
            </label>
            <input
              type="text"
              value={value.note}
              onChange={(e) => onChange({ ...value, note: e.target.value })}
              placeholder="VD: Đã chụp bill chuyển khoản, khách cọc trước..."
              className="hw-input py-1.5 text-xs"
            />
          </div>

          {/* Confirmation Summary Banner */}
          {value.finalAmount > 0 ? (
            <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-[12px] text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
              <span>
                Sau khi lưu, yêu cầu thu{' '}
                <strong className="font-mono">{formatRevenueVnd(value.finalAmount)}</strong> sẽ được
                gửi sang mục <strong>Doanh thu</strong> để Quản lý xác nhận.
              </span>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-100/70 px-2.5 py-2 text-[12px] text-slate-600 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>Gói 0đ / Học thử — không tạo phiếu chờ thu sang Doanh thu.</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
