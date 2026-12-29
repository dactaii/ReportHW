import { useEffect, useState } from 'react'
import { CalendarClock, Check, Info, Sparkles, Tag, Wallet } from 'lucide-react'
import { addMonthsToYmd, formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import {
  calculatePaymentBreakdown,
  CHALLENGE_DEDUCTION_REASON,
  CHALLENGE_DEPOSIT_DEDUCTION,
  FIRST_INSTALLMENT_METHOD_OPTIONS,
  PAYMENT_METHOD_OPTIONS,
  type InstallmentFirstMethod,
  type PackagePriceLookupItem,
  type PaymentCollectionState,
  type PaymentConfirmationMethod,
  type PaymentConfirmationSource
} from '@shared/payment-confirmation-helpers'
import {
  buildInstallmentSchedule,
  formatRevenueVnd,
  type RevenuePaymentMethod
} from '@shared/revenue-helpers'

function mapFirstMethodToRev(method: InstallmentFirstMethod): RevenuePaymentMethod {
  if (method === 'cash') return 'Tiền mặt'
  if (method === 'card') return 'Khác'
  return 'Chuyển khoản'
}

export function PaymentCollectionSection({
  packageName,
  sourceAction,
  value,
  onChange,
  prices,
  isUpgradingFromChallenge = false,
  showFreeTrialToggle = false,
  defaultNextDueBaseDate
}: {
  packageName: string
  sourceAction: PaymentConfirmationSource
  value: PaymentCollectionState
  onChange: (next: PaymentCollectionState) => void
  prices?: ReadonlyArray<PackagePriceLookupItem>
  isUpgradingFromChallenge?: boolean
  showFreeTrialToggle?: boolean
  defaultNextDueBaseDate?: string
}): JSX.Element {
  void prices
  void sourceAction

  const [originalInput, setOriginalInput] = useState(String(value.originalPrice))
  const [discountInput, setDiscountInput] = useState(String(value.discountAmount))
  const [finalInput, setFinalInput] = useState(String(value.finalAmount))
  const [firstAmountInput, setFirstAmountInput] = useState(String(value.installmentFirstAmount))

  useEffect(() => {
    setOriginalInput(String(value.originalPrice))
  }, [value.originalPrice])

  useEffect(() => {
    setDiscountInput(String(value.discountAmount))
  }, [value.discountAmount])

  useEffect(() => {
    setFinalInput(String(value.finalAmount))
  }, [value.finalAmount])

  useEffect(() => {
    setFirstAmountInput(String(value.installmentFirstAmount))
  }, [value.installmentFirstAmount])

  const syncFirstAmount = (
    nextFinal: number,
    prev: PaymentCollectionState,
    nextCount = prev.installmentCount
  ): number => {
    const safeCount = Math.max(2, Math.min(12, Math.round(Number(nextCount) || 2)))
    return prev.installmentFirstManual
      ? prev.installmentFirstAmount
      : Math.round(nextFinal / safeCount)
  }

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
      manualFinalOverride: false,
      installmentFirstAmount: syncFirstAmount(breakdown.finalAmount, value)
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
      finalAmount: breakdown.finalAmount,
      installmentFirstAmount: syncFirstAmount(breakdown.finalAmount, value)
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
      manualFinalOverride: false,
      installmentFirstAmount: syncFirstAmount(breakdown.finalAmount, value)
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
      manualFinalOverride: true,
      installmentFirstAmount: syncFirstAmount(breakdown.finalAmount, value)
    })
  }

  const handleSelectPaymentMethod = (nextMethod: PaymentConfirmationMethod): void => {
    if (nextMethod === 'installment') {
      const baseDate = defaultNextDueBaseDate?.trim() || getVnTodayDateString()
      const safeCount = Math.max(2, Math.min(12, Math.round(Number(value.installmentCount) || 2)))
      const nextDue =
        value.installmentNextDueDate && /^\d{4}-\d{2}-\d{2}$/.test(value.installmentNextDueDate)
          ? value.installmentNextDueDate
          : addMonthsToYmd(baseDate, 1)
      const nextFirst = value.installmentFirstManual
        ? value.installmentFirstAmount
        : Math.round(value.finalAmount / safeCount)
      onChange({
        ...value,
        paymentMethod: 'installment',
        installmentCount: safeCount,
        installmentFirstAmount: nextFirst,
        installmentNextDueDate: nextDue
      })
      return
    }
    onChange({
      ...value,
      paymentMethod: nextMethod
    })
  }

  const handleInstallmentCountChange = (nextCount: number): void => {
    const safeCount = Math.max(2, Math.min(12, Math.round(Number(nextCount) || 2)))
    onChange({
      ...value,
      installmentCount: safeCount,
      installmentFirstManual: false,
      installmentFirstAmount: Math.round(value.finalAmount / safeCount)
    })
  }

  const handleInstallmentFirstAmountChange = (raw: string): void => {
    setFirstAmountInput(raw)
    const num = Math.max(0, Math.round(Number(raw) || 0))
    onChange({
      ...value,
      installmentFirstAmount: num,
      installmentFirstManual: true
    })
  }

  const isInstallment = value.paymentMethod === 'installment'
  const installmentRemaining = Math.max(0, value.finalAmount - value.installmentFirstAmount)
  const previewSchedule = isInstallment
    ? buildInstallmentSchedule({
        totalAmount: value.finalAmount,
        installmentCount: value.installmentCount,
        firstAmount: value.installmentFirstAmount,
        firstPaidDate: getVnTodayDateString(),
        nextDueDate: value.installmentNextDueDate,
        firstMethod: mapFirstMethodToRev(value.installmentFirstMethod),
        markFirstPaid: true
      })
    : []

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
                step={1}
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
                step={1}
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
                step={1}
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
                    onClick={() => handleSelectPaymentMethod(opt.value)}
                    className={`rounded-lg border px-2 py-1.5 text-[12px] font-bold transition-colors ${
                      active
                        ? opt.value === 'installment'
                          ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-400 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-300'
                        : 'border-[#DCE4F0] bg-white text-[#64748B] hover:text-[#1E293B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Installment Plan Sub-Panel (shown when 'Trả theo đợt' is selected) */}
          {isInstallment && (
            <div className="space-y-2.5 rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 dark:border-amber-700/60 dark:bg-amber-950/30">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-amber-800 dark:text-amber-300">
                  <CalendarClock className="h-3.5 w-3.5" />
                  <span>Kế hoạch trả theo đợt</span>
                </div>
                <span className="text-[11px] font-semibold text-amber-700/90 dark:text-amber-300/80">
                  Toàn bộ {formatRevenueVnd(value.finalAmount)} vẫn tính vào DT tháng đăng ký
                </span>
              </div>

              {/* Number of installments / months */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11.5px] font-semibold text-[#475569] dark:text-slate-300">
                  Chia thành:
                </span>
                {[2, 3, 4, 6].map((cnt) => {
                  const active = value.installmentCount === cnt
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => handleInstallmentCountChange(cnt)}
                      className={`rounded-lg border px-2.5 py-1 text-[11.5px] font-bold transition-colors ${
                        active
                          ? 'border-amber-500 bg-amber-500 text-slate-950'
                          : 'border-amber-300/70 bg-white text-amber-800 hover:bg-amber-100 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-amber-950/70'
                      }`}
                    >
                      {cnt} đợt
                    </button>
                  )
                })}
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={2}
                    max={12}
                    step={1}
                    value={value.installmentCount}
                    onChange={(e) => handleInstallmentCountChange(Number(e.target.value))}
                    className="hw-input w-14 py-1 text-center font-mono text-[11.5px] font-bold tabular-nums"
                  />
                  <span className="text-[11.5px] text-[#64748B] dark:text-slate-400">tháng/đợt</span>
                </div>
              </div>

              {/* First payment, remaining balance & next due date */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold text-[#475569] dark:text-slate-300">
                    Đóng Đợt 1 (hôm nay)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={firstAmountInput}
                    onChange={(e) => handleInstallmentFirstAmountChange(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    className="hw-input py-1.5 font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-300"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold text-[#475569] dark:text-slate-300">
                    Còn lại các đợt sau
                  </label>
                  <div className="flex h-[32px] items-center rounded-xl border border-amber-300/70 bg-white/80 px-2.5 font-mono text-xs font-bold text-amber-800 tabular-nums dark:border-amber-800/70 dark:bg-slate-900/70 dark:text-amber-300">
                    {formatRevenueVnd(installmentRemaining)}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11.5px] font-semibold text-[#475569] dark:text-slate-300">
                    Ngày hẹn đóng Đợt 2 <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={value.installmentNextDueDate}
                    onChange={(e) =>
                      onChange({ ...value, installmentNextDueDate: e.target.value })
                    }
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
              </div>

              {/* First installment payment method */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11.5px] font-semibold text-[#475569] dark:text-slate-300">
                  Hình thức thu Đợt 1:
                </span>
                {FIRST_INSTALLMENT_METHOD_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange({ ...value, installmentFirstMethod: opt.value })}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                      value.installmentFirstMethod === opt.value
                        ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/70 dark:text-sky-300'
                        : 'border-slate-300 bg-white text-[#64748B] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Live installment schedule preview */}
              {previewSchedule.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-amber-200/80 pt-2 dark:border-amber-800/50">
                  {previewSchedule.map((item) => (
                    <span
                      key={item.index}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                        item.index === 1
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-white text-amber-900 ring-1 ring-amber-300/70 dark:bg-slate-900 dark:text-amber-200 dark:ring-amber-700/60'
                      }`}
                    >
                      Đ{item.index} ({item.index === 1 ? 'Hôm nay' : item.dueDate ? formatYmdToDmy(item.dueDate) : 'Chưa hẹn'}):{' '}
                      {formatRevenueVnd(item.amount)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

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
            isInstallment ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-300/70 bg-amber-50/80 px-2.5 py-2 text-[12px] text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span>
                  Tổng học phí{' '}
                  <strong className="font-mono">{formatRevenueVnd(value.finalAmount)}</strong> sẽ
                  tính toàn bộ vào <strong>Doanh thu</strong> tháng đăng ký. Đợt 1 thu ngay:{' '}
                  <strong className="font-mono">
                    {formatRevenueVnd(value.installmentFirstAmount)}
                  </strong>{' '}
                  · Còn lại{' '}
                  <strong className="font-mono">{formatRevenueVnd(installmentRemaining)}</strong>{' '}
                  hẹn thu đợt tiếp theo ngày{' '}
                  <strong>
                    {value.installmentNextDueDate
                      ? formatYmdToDmy(value.installmentNextDueDate)
                      : 'chưa chọn'}
                  </strong>{' '}
                  (hiển thị nhắc lịch ở mục <strong>Trả theo đợt</strong> trong Doanh thu).
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-2 text-[12px] text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
                <span>
                  Sau khi lưu, yêu cầu thu{' '}
                  <strong className="font-mono">{formatRevenueVnd(value.finalAmount)}</strong> sẽ được
                  gửi sang mục <strong>Doanh thu</strong> để Quản lý xác nhận.
                </span>
              </div>
            )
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
