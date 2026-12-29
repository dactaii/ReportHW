import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, ArrowUpCircle, Loader2, X } from 'lucide-react'
import { evaluatePackageChallengeStatus } from '@shared/challenge-helpers'
import {
  formatYmdToDmy,
  getVnTodayDateString
} from '@shared/checkin-constants'
import {
  calculateRenewalStartDate,
  isChallengePackageType
} from '@shared/member-helpers'
import {
  computeCatalogPackageEndDate,
  toSelectableCatalogOptions
} from '@shared/package-catalog-helpers'
import {
  createInitialPaymentCollectionState,
  mapPaymentMethodToPackageNote,
  recalculatePaymentForPackageChange,
  shouldCreatePendingPaymentConfirmation,
  validatePaymentCollection,
  type PaymentCollectionState
} from '@shared/payment-confirmation-helpers'
import {
  buildInstallmentSchedule,
  formatRevenueVnd,
  type RevenuePaymentMethod
} from '@shared/revenue-helpers'
import type {
  CoachRecord,
  MemberPackageRecord,
  MemberSummaryItem,
  PackagePriceRecord
} from '@shared/types'
import { PaymentCollectionSection } from '@renderer/components/PaymentCollectionSection'

export interface RenewPaymentSubmissionInfo {
  submittedAmount: number
  paymentError?: string
}

export function RenewPackageModal({
  open,
  member,
  coaches,
  refreshTrigger = 0,
  autoApplyChallengeDeposit = false,
  sourceChallengePackageId = null,
  onClose,
  onRenewed
}: {
  open: boolean
  member: MemberSummaryItem | null
  coaches: CoachRecord[]
  refreshTrigger?: number
  autoApplyChallengeDeposit?: boolean
  sourceChallengePackageId?: string | null
  onClose: () => void
  onRenewed: (pkg: MemberPackageRecord, paymentInfo?: RenewPaymentSubmissionInfo) => void
}): JSX.Element | null {
  const currentPkg = member?.primaryPackage ?? null
  const isUpgradingFromChallenge = Boolean(
    currentPkg && isChallengePackageType(currentPkg.packageType)
  )
  const isPassedChallengePkg = Boolean(
    currentPkg &&
      (currentPkg.challengeStatus === 'passed' ||
        evaluatePackageChallengeStatus(currentPkg)?.status === 'passed')
  )
  const effectiveSourceChallengePkgId =
    sourceChallengePackageId ?? (isPassedChallengePkg ? currentPkg?.id ?? null : null)

  const [actionMode, setActionMode] = useState<'renew' | 'upgrade'>('renew')
  const [selectedPkgType, setSelectedPkgType] = useState<string>('1 tháng')
  const [startDate, setStartDate] = useState(getVnTodayDateString())
  const [endDate, setEndDate] = useState('')
  const [coachName, setCoachName] = useState('')
  const [promoNote, setPromoNote] = useState('')
  const [replacePrevious, setReplacePrevious] = useState(false)
  const [prices, setPrices] = useState<PackagePriceRecord[]>([])
  const [payment, setPayment] = useState<PaymentCollectionState>(() =>
    createInitialPaymentCollectionState('1 tháng')
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedPkgRef = useRef(selectedPkgType)
  selectedPkgRef.current = selectedPkgType
  const startDateRef = useRef(startDate)
  startDateRef.current = startDate

  const activeOptions = useMemo(() => {
    const all = toSelectableCatalogOptions(prices)
    const paid = all.filter((o) => o.category !== 'trial')
    return paid.length > 0 ? paid : all
  }, [prices])

  useEffect(() => {
    if (!open || !member) return
    const today = getVnTodayDateString()
    const pkg = member.primaryPackage
    const upgradingChallenge = Boolean(pkg && isChallengePackageType(pkg.packageType))
    const allOpts = toSelectableCatalogOptions(prices)
    const opts = allOpts.filter((o) => o.category !== 'trial')
    const list = opts.length > 0 ? opts : allOpts

    // Default to 3 tháng when upgrading from Challenge, or match current package if active
    let defaultOpt = list[0]
    if (upgradingChallenge) {
      defaultOpt =
        list.find((o) => o.packageType === '3 tháng') ??
        list.find((o) => o.packageType === '1 tháng') ??
        list[0]
    } else if (pkg) {
      defaultOpt =
        list.find((o) => o.packageType === pkg.packageType) ??
        list.find((o) => o.packageType === '1 tháng') ??
        list[0]
    }

    const nextStart = calculateRenewalStartDate(pkg, today)
    const nextEnd = computeCatalogPackageEndDate(defaultOpt, nextStart)

    setActionMode(upgradingChallenge ? 'upgrade' : 'renew')
    setSelectedPkgType(defaultOpt.packageType)
    setStartDate(nextStart)
    setEndDate(nextEnd)
    setCoachName('') // Always default empty per gym rule
    setPromoNote('')
    setReplacePrevious(
      Boolean(pkg && upgradingChallenge && pkg.status === 'Đang hoạt động')
    )
    const shouldAutoDeposit = Boolean(
      autoApplyChallengeDeposit ||
        (pkg &&
          (pkg.challengeStatus === 'passed' ||
            evaluatePackageChallengeStatus(pkg)?.status === 'passed'))
    )
    setPayment(
      createInitialPaymentCollectionState(defaultOpt.packageType, prices, {
        applyChallengeDeposit: shouldAutoDeposit
      })
    )
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member, autoApplyChallengeDeposit, sourceChallengePackageId])

  useEffect(() => {
    if (!open || !member) return
    let active = true

    void window.hwApi.listPackagePrices().then((res) => {
      if (!active || !res.success || !res.data) return
      const loaded = res.data
      setPrices(loaded)
      const allOpts = toSelectableCatalogOptions(loaded)
      const paidOpts = allOpts.filter((o) => o.category !== 'trial')
      const list = paidOpts.length > 0 ? paidOpts : allOpts
      const pkg = member.primaryPackage
      const upgradingChallenge = Boolean(pkg && isChallengePackageType(pkg.packageType))

      const matched =
        list.find((o) => o.packageType === selectedPkgRef.current) ??
        (upgradingChallenge ? list.find((o) => o.packageType === '3 tháng') : undefined) ??
        (pkg ? list.find((o) => o.packageType === pkg.packageType) : undefined) ??
        list.find((o) => o.packageType === '1 tháng') ??
        list[0]

      if (!matched) return
      if (matched.packageType !== selectedPkgRef.current) {
        setSelectedPkgType(matched.packageType)
        setEndDate(computeCatalogPackageEndDate(matched, startDateRef.current))
      }
      setPayment((prev) =>
        prev.manualFinalOverride
          ? prev
          : recalculatePaymentForPackageChange(prev, matched.packageType, loaded)
      )
    })

    return () => {
      active = false
    }
  }, [open, member, refreshTrigger])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open || !member) return null

  const activeOption =
    activeOptions.find((o) => o.packageType === selectedPkgType) ?? activeOptions[0]

  const handlePackageChange = (nextPkgType: string): void => {
    setSelectedPkgType(nextPkgType)
    const nextOpt =
      activeOptions.find((o) => o.packageType === nextPkgType) ?? activeOptions[0]
    setEndDate(computeCatalogPackageEndDate(nextOpt, startDate))
    setPayment((prev) =>
      recalculatePaymentForPackageChange(prev, nextOpt.packageType, prices)
    )
  }

  const handleStartDateChange = (nextStart: string): void => {
    setStartDate(nextStart)
    setEndDate(computeCatalogPackageEndDate(activeOption, nextStart))
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)

    const validation = validatePaymentCollection(payment)
    if (!validation.valid) {
      setError(validation.error ?? 'Thông tin thu tiền không hợp lệ.')
      return
    }

    setSaving(true)
    try {
      const effectiveReplace = Boolean(
        currentPkg && (replacePrevious || actionMode === 'upgrade')
      )
      const willCreatePendingPayment = shouldCreatePendingPaymentConfirmation({
        finalAmount: payment.finalAmount,
        isFreeTrial: payment.isFreeTrial,
        packageName: activeOption.packageType
      })
      const res = await window.hwApi.renewOrUpgradePackage({
        memberId: member.id,
        previousPackageId: currentPkg?.id ?? null,
        replacePrevious: effectiveReplace && currentPkg?.status === 'Đang hoạt động',
        packageType: activeOption.packageType,
        isUnlimited: activeOption.isUnlimited,
        totalSessions: activeOption.totalSessions,
        startDate,
        endDate: endDate || null,
        coachName: coachName || undefined,
        paymentMethod: mapPaymentMethodToPackageNote(payment.paymentMethod),
        promoNote: promoNote.trim() || payment.note.trim() || undefined,
        packageCategory: activeOption.category,
        sourceChallengePackageId: effectiveSourceChallengePkgId,
        resolveChallengeImmediately: Boolean(
          effectiveSourceChallengePkgId && !willCreatePendingPayment
        )
      })

      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể lưu gói gia hạn / nâng cấp.')
        return
      }

      const createdPkg = res.data
      let submittedAmount = 0
      let paymentError: string | undefined

      if (willCreatePendingPayment) {
        const isInst = payment.paymentMethod === 'installment'
        const firstRevMethod: RevenuePaymentMethod =
          payment.installmentFirstMethod === 'cash'
            ? 'Tiền mặt'
            : payment.installmentFirstMethod === 'card'
              ? 'Khác'
              : 'Chuyển khoản'
        const schedule = isInst
          ? buildInstallmentSchedule({
              totalAmount: payment.finalAmount,
              installmentCount: payment.installmentCount,
              firstAmount: payment.installmentFirstAmount,
              firstPaidDate: getVnTodayDateString(),
              nextDueDate: payment.installmentNextDueDate,
              firstMethod: firstRevMethod,
              markFirstPaid: true
            })
          : null

        const payRes = await window.hwApi.createPaymentConfirmation({
          memberId: member.id,
          memberCode: member.memberCode,
          memberName: member.fullName,
          memberPhone: member.phone,
          sourceAction: actionMode,
          packageId: createdPkg.id,
          memberPackageId: effectiveSourceChallengePkgId,
          packageName: activeOption.packageType,
          packageStartDate: startDate,
          packageEndDate: endDate || null,
          coachName: coachName || null,
          originalPrice: payment.originalPrice,
          discountAmount: payment.discountAmount,
          discountReason: payment.discountReason.trim() || null,
          finalAmount: payment.finalAmount,
          paymentMethod: payment.paymentMethod,
          installmentCount: isInst ? payment.installmentCount : 1,
          installmentFirstAmount: isInst ? payment.installmentFirstAmount : null,
          installmentNextDueDate: isInst ? payment.installmentNextDueDate || null : null,
          installmentSchedule: schedule,
          installmentFirstMethod: isInst ? payment.installmentFirstMethod : null,
          note: payment.note.trim() || promoNote.trim() || null,
          isFreeTrial: false
        })

        if (payRes.success && payRes.data) {
          submittedAmount = payRes.data.finalAmount
        } else if (!payRes.success) {
          paymentError = payRes.errorMessage
        }
      }

      onRenewed(createdPkg, { submittedAmount, paymentError })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="hw-card max-h-[92vh] w-full max-w-xl overflow-y-auto p-5">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <ArrowUpCircle className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Gia hạn &amp; Nâng cấp gói
              </h2>
              <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                <span className="font-mono font-bold text-[#0D6EFD] dark:text-sky-400">
                  {member.memberCode}
                </span>{' '}
                — {member.fullName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Current Package Summary Banner */}
        <div className="mt-3.5 rounded-xl border border-[#DCE8FF] bg-[#F8FAFF] px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-950/70">
          {currentPkg ? (
            <div className="space-y-0.5">
              <p className="font-bold text-[#1E293B] dark:text-slate-100">
                Đang dùng: {currentPkg.packageType}
                {currentPkg.isUnlimited
                  ? ` · Đã đi ${currentPkg.sessionsUsed} buổi`
                  : ` · Đã đi ${currentPkg.sessionsUsed}/${currentPkg.totalSessions ?? 0} buổi`}
                {currentPkg.endDate ? ` · Hết hạn ${formatYmdToDmy(currentPkg.endDate)}` : ''}
              </p>
              <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                Trạng thái hiện tại: <strong>{member.effectiveStatus}</strong>
                {isUpgradingFromChallenge
                  ? ' · Đề xuất nâng cấp lên gói hội viên chính thức'
                  : ' · Gói mới sẽ được thêm vào cùng Mã KH (không tạo trùng học viên)'}
              </p>
            </div>
          ) : (
            <p className="text-[#64748B] dark:text-slate-400">
              Học viên chưa có gói tập trước đó. Gói mới sẽ trở thành gói chính thức.
            </p>
          )}
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5 text-xs">
          {/* Action Type Toggle (Gia hạn | Nâng cấp) */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#F3F6FA] p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setActionMode('renew')}
              className={`rounded-lg py-1.5 text-xs font-bold transition-colors ${
                actionMode === 'renew'
                  ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Gia hạn gói
            </button>
            <button
              type="button"
              onClick={() => {
                setActionMode('upgrade')
                if (currentPkg && currentPkg.status === 'Đang hoạt động') {
                  setReplacePrevious(true)
                }
              }}
              className={`rounded-lg py-1.5 text-xs font-bold transition-colors ${
                actionMode === 'upgrade'
                  ? 'bg-white text-emerald-600 shadow-sm dark:bg-slate-800 dark:text-emerald-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Nâng cấp gói
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Gói mới <span className="text-rose-500">*</span>
              </label>
              <select
                value={activeOption.packageType}
                onChange={(e) => handlePackageChange(e.target.value)}
                className="hw-input text-xs font-semibold"
              >
                {activeOptions.map((opt) => (
                  <option key={opt.packageType} value={opt.packageType}>
                    {opt.label} — {formatRevenueVnd(opt.listedPrice)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Ngày bắt đầu <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="hw-input text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Ngày hết hạn{' '}
                {!activeOption.isUnlimited && activeOption.defaultDurationDays === null
                  ? '(tùy chọn)'
                  : ''}
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="hw-input text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                HLV phụ trách
              </label>
              <select
                value={coachName}
                onChange={(e) => setCoachName(e.target.value)}
                className="hw-input text-xs"
              >
                <option value="">-- Chọn HLV (tùy chọn) --</option>
                {coaches.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Ghi chú gia hạn
              </label>
              <input
                type="text"
                value={promoNote}
                onChange={(e) => setPromoNote(e.target.value)}
                placeholder="VD: MUA 2 TẶNG 2, nâng cấp từ Challenge..."
                className="hw-input text-xs"
              />
            </div>

            {currentPkg && currentPkg.status === 'Đang hoạt động' && (
              <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] px-3 py-2 text-[12.5px] font-medium text-[#1E293B] sm:col-span-2 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={replacePrevious}
                  onChange={(e) => setReplacePrevious(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-[#1677FF] focus:ring-[#1677FF]"
                />
                <span>Đóng gói cũ và kích hoạt gói mới ngay</span>
              </label>
            )}
          </div>

          <PaymentCollectionSection
            packageName={activeOption.packageType}
            sourceAction={actionMode}
            value={payment}
            onChange={setPayment}
            prices={prices}
            isUpgradingFromChallenge={isUpgradingFromChallenge}
            defaultNextDueBaseDate={startDate}
          />

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
            <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-emerald text-xs">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <ArrowUpCircle className="h-3.5 w-3.5" />
                  <span>
                    {actionMode === 'upgrade' ? 'Xác nhận nâng cấp gói' : 'Xác nhận gia hạn gói'}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
