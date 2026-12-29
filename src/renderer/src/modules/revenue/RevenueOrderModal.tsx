import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, Loader2, Search, Sparkles, X } from 'lucide-react'
import { addMonthsToYmd, getVnTodayDateString } from '@shared/checkin-constants'
import {
  buildDropdownOptionsWithCurrent,
  computeCatalogPackageEndDate,
  toSelectableCatalogOptions
} from '@shared/package-catalog-helpers'
import { validatePositiveVndAmount } from '@shared/payment-confirmation-helpers'
import {
  buildInstallmentSchedule,
  DEFAULT_PACKAGE_PRICES,
  formatRevenueVnd,
  INSTALLMENT2_STATUSES,
  isChallengeRevenueOrder,
  isInstallmentPaymentPlan,
  REFUND_REWARD_TYPES,
  REVENUE_PAYMENT_METHODS,
  REVENUE_PAYMENT_PLANS,
  type Installment2Status,
  type RefundRewardType,
  type RevenuePaymentMethod,
  type RevenuePaymentPlan
} from '@shared/revenue-helpers'
import type {
  CoachRecord,
  CreateRevenueOrderPayload,
  MemberWithActivePackage,
  PackagePriceRecord,
  RevenueOrderRecord,
  UpdateRevenueOrderPayload
} from '@shared/types'

export function RevenueOrderModal({
  open,
  mode,
  order,
  defaultYearMonth,
  prices,
  coaches,
  saving,
  onClose,
  onCreate,
  onUpdate
}: {
  open: boolean
  mode: 'create' | 'edit'
  order: RevenueOrderRecord | null
  defaultYearMonth: string
  prices: PackagePriceRecord[]
  coaches: CoachRecord[]
  saving: boolean
  onClose: () => void
  onCreate: (payload: CreateRevenueOrderPayload) => Promise<void>
  onUpdate: (id: string, patch: UpdateRevenueOrderPayload) => Promise<void>
}): JSX.Element | null {
  const today = getVnTodayDateString()

  // Member lookup combobox
  const [memberSearch, setMemberSearch] = useState('')
  const [memberResults, setMemberResults] = useState<MemberWithActivePackage[]>([])
  const [searchingMembers, setSearchingMembers] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)

  // Block 1: Customer
  const [memberId, setMemberId] = useState<string | null>(null)
  const [memberCode, setMemberCode] = useState('')
  const [memberName, setMemberName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')

  // Block 2: Package & Duration
  const [packageType, setPackageType] = useState<string>('Challenge')
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState('')
  const [pauseDays, setPauseDays] = useState('0')
  const [coachName, setCoachName] = useState('')

  // Block 3: Pricing & Payment
  const [listedPrice, setListedPrice] = useState('1000000')
  const [voucherAmount, setVoucherAmount] = useState('0')
  const [finalAmount, setFinalAmount] = useState('1000000')
  const [finalEditedManually, setFinalEditedManually] = useState(false)
  const [paymentDate, setPaymentDate] = useState(today)
  const [dataMonth, setDataMonth] = useState(defaultYearMonth)
  const [paymentMethod, setPaymentMethod] = useState<RevenuePaymentMethod>('Chuyển khoản')
  const [paymentPlan, setPaymentPlan] = useState<RevenuePaymentPlan>('Thanh toán đủ')
  const [installmentCount, setInstallmentCount] = useState('2')
  const [installment1Amount, setInstallment1Amount] = useState('0')
  const [installment2Amount, setInstallment2Amount] = useState('0')
  const [installment2DueDate, setInstallment2DueDate] = useState('')
  const [installment2Status, setInstallment2Status] = useState<Installment2Status>('Chưa thu')

  // Block 4: Challenge tracking
  const [challengePassed, setChallengePassed] = useState(false)
  const [challengeBack, setChallengeBack] = useState(false)
  const [refundRewardType, setRefundRewardType] = useState<RefundRewardType>('Không')

  // Notes & Sync
  const [notes, setNotes] = useState('')
  const [syncToMembersPackage, setSyncToMembersPackage] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const activeOrderOptions = useMemo(() => {
    const all = toSelectableCatalogOptions(prices)
    const paid = all.filter((o) => o.category !== 'trial')
    return paid.length > 0 ? paid : all
  }, [prices])

  const selectOptions = useMemo(
    () =>
      mode === 'edit'
        ? buildDropdownOptionsWithCurrent(
            activeOrderOptions,
            order?.packageType ?? packageType
          )
        : activeOrderOptions,
    [mode, activeOrderOptions, order?.packageType, packageType]
  )

  const getListedPriceForPackage = (pkg: string): number => {
    const fromDb = prices.find((p) => p.packageType === pkg)
    if (fromDb) return fromDb.listedPrice
    const fromOpt = selectOptions.find((o) => o.packageType === pkg)
    if (fromOpt) return fromOpt.listedPrice
    const seed = DEFAULT_PACKAGE_PRICES.find((p) => p.packageType === pkg)
    return seed ? seed.listedPrice : 0
  }

  const getEndDateForPackage = (pkg: string, start: string): string => {
    if (!start) return ''
    const matchedOpt = selectOptions.find((o) => o.packageType === pkg)
    if (matchedOpt) {
      return computeCatalogPackageEndDate(matchedOpt, start)
    }
    const fromDb = prices.find((p) => p.packageType === pkg)
    return computeCatalogPackageEndDate(
      {
        packageType: pkg,
        defaultDurationDays: fromDb?.defaultDurationDays ?? null
      },
      start
    )
  }

  useEffect(() => {
    if (!open) return
    setMemberSearch('')
    setMemberResults([])
    setShowDropdown(false)
    setError(null)

    if (mode === 'edit' && order) {
      setMemberId(order.memberId)
      setMemberCode(order.memberCode)
      setMemberName(order.memberName)
      setPhone(order.phone ?? '')
      setDob(order.dob ?? '')
      setPackageType(order.packageType)
      setStartDate(order.startDate ?? '')
      setEndDate(order.endDate ?? '')
      setPauseDays(String(order.pauseDays))
      setCoachName(order.coachName ?? '')
      setListedPrice(String(order.listedPrice))
      setVoucherAmount(String(order.voucherAmount))
      setFinalAmount(String(order.finalAmount))
      setFinalEditedManually(true)
      setPaymentDate(order.paymentDate ?? '')
      setDataMonth(order.dataMonth)
      setPaymentMethod(order.paymentMethod)
      setPaymentPlan(order.paymentPlan)
      const orderInstCount =
        order.installmentCount && order.installmentCount >= 2
          ? order.installmentCount
          : order.installmentSchedule && order.installmentSchedule.length >= 2
            ? order.installmentSchedule.length
            : 2
      setInstallmentCount(String(orderInstCount))
      setInstallment1Amount(String(order.installment1Amount))
      setInstallment2Amount(String(order.installment2Amount))
      setInstallment2DueDate(order.installment2DueDate ?? '')
      setInstallment2Status(
        isInstallmentPaymentPlan(order.paymentPlan) ? order.installment2Status : 'Chưa thu'
      )
      setChallengePassed(order.challengePassed)
      setChallengeBack(order.challengeBack)
      setRefundRewardType(order.refundRewardType)
      setNotes(order.notes ?? '')
      setSyncToMembersPackage(false)
    } else {
      const initPkg =
        activeOrderOptions.find((o) => o.packageType === 'Challenge')?.packageType ??
        activeOrderOptions[0]?.packageType ??
        'Challenge'
      const initPrice = getListedPriceForPackage(initPkg)
      setMemberId(null)
      setMemberCode('')
      setMemberName('')
      setPhone('')
      setDob('')
      setPackageType(initPkg)
      setStartDate(today)
      setEndDate(getEndDateForPackage(initPkg, today))
      setPauseDays('0')
      setCoachName('')
      setListedPrice(String(initPrice))
      setVoucherAmount('0')
      setFinalAmount(String(initPrice))
      setFinalEditedManually(false)
      setPaymentDate(today)
      setDataMonth(defaultYearMonth)
      setPaymentMethod('Chuyển khoản')
      setPaymentPlan('Thanh toán đủ')
      setInstallmentCount('2')
      setInstallment1Amount('0')
      setInstallment2Amount('0')
      setInstallment2DueDate(addMonthsToYmd(today, 1))
      setInstallment2Status('Chưa thu')
      setChallengePassed(false)
      setChallengeBack(false)
      setRefundRewardType('Không')
      setNotes('')
      setSyncToMembersPackage(false)
    }
  }, [defaultYearMonth, mode, open, order])

  // Debounced member search
  useEffect(() => {
    if (!open || !memberSearch.trim()) {
      setMemberResults([])
      return
    }
    const timer = setTimeout(() => {
      setSearchingMembers(true)
      void window.hwApi
        .searchMembersWithActivePackage(memberSearch.trim())
        .then((res) => {
          if (res.success && res.data) {
            setMemberResults(res.data.slice(0, 8))
            setShowDropdown(true)
          }
        })
        .finally(() => setSearchingMembers(false))
    }, 250)
    return () => clearTimeout(timer)
  }, [memberSearch, open])

  if (!open) return null

  const isChallenge = isChallengeRevenueOrder({ packageType })

  const handleSelectPackage = (nextPkg: string): void => {
    setPackageType(nextPkg)
    const nextPrice = getListedPriceForPackage(nextPkg)
    setListedPrice(String(nextPrice))
    const v = Math.max(0, Number(voucherAmount) || 0)
    const computedFinal = Math.max(0, nextPrice - v)
    setFinalAmount(String(computedFinal))
    setFinalEditedManually(false)
    if (startDate) {
      setEndDate(getEndDateForPackage(nextPkg, startDate))
    }
  }

  const handleListedChange = (val: string): void => {
    setListedPrice(val)
    if (!finalEditedManually) {
      const l = Math.max(0, Number(val) || 0)
      const v = Math.max(0, Number(voucherAmount) || 0)
      setFinalAmount(String(Math.max(0, l - v)))
    }
  }

  const handleVoucherChange = (val: string): void => {
    setVoucherAmount(val)
    if (!finalEditedManually) {
      const l = Math.max(0, Number(listedPrice) || 0)
      const v = Math.max(0, Number(val) || 0)
      setFinalAmount(String(Math.max(0, l - v)))
    }
  }

  const handlePickExistingMember = (m: MemberWithActivePackage): void => {
    setMemberId(m.id)
    setMemberCode(m.memberCode)
    setMemberName(m.fullName)
    setPhone(m.phone ?? '')
    setDob(m.dob ?? '')
    setMemberSearch('')
    setShowDropdown(false)
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    if (!memberName.trim()) {
      setError('Vui lòng nhập họ và tên học viên.')
      return
    }

    const finalValidation = validatePositiveVndAmount(
      finalAmount,
      'Số tiền thực thu phải lớn hơn 0 đ'
    )
    if (!finalValidation.valid) {
      setError(finalValidation.error)
      return
    }

    const finalNum = finalValidation.amount
    const isInst = isInstallmentPaymentPlan(paymentPlan)
    const safeInstCount = Math.max(2, Math.min(12, Math.round(Number(installmentCount) || 2)))
    const inst1 = Math.max(0, Math.round(Number(installment1Amount) || 0))
    const inst2 = Math.max(0, Math.round(Number(installment2Amount) || 0))
    const builtSchedule = isInst
      ? buildInstallmentSchedule({
          totalAmount: finalNum,
          installmentCount: safeInstCount,
          firstAmount: inst1 > 0 && inst1 < finalNum ? inst1 : undefined,
          firstPaidDate: paymentDate || today,
          nextDueDate: installment2DueDate || null,
          firstMethod: paymentMethod,
          markFirstPaid: true
        })
      : null

    if (mode === 'create') {
      await onCreate({
        memberId,
        memberCode: memberCode.trim() || undefined,
        memberName: memberName.trim(),
        phone: phone.trim() || null,
        dob: dob.trim() || null,
        packageType,
        listedPrice: Math.max(0, Math.round(Number(listedPrice) || 0)),
        voucherAmount: Math.max(0, Math.round(Number(voucherAmount) || 0)),
        finalAmount: finalNum,
        paymentDate: paymentDate || null,
        dataMonth,
        startDate: startDate || null,
        endDate: endDate || null,
        pauseDays: Math.max(0, Math.round(Number(pauseDays) || 0)),
        paymentMethod,
        paymentPlan,
        installmentCount: isInst ? safeInstCount : 1,
        installmentSchedule: builtSchedule,
        installment1Amount: isInst ? inst1 : finalNum,
        installment2Amount: isInst ? Math.max(0, finalNum - inst1) : 0,
        installment2DueDate: isInst ? installment2DueDate || null : null,
        installment2Status: isInst ? (installment2Status === 'Đã thu' ? 'Đã thu' : 'Chưa thu') : 'Không có',
        challengePassed: isChallenge ? challengePassed : false,
        challengeBack: isChallenge ? challengeBack : false,
        refundRewardType: isChallenge ? refundRewardType : 'Không',
        coachName: coachName || null,
        notes: notes.trim() || null,
        syncToMembersPackage
      })
    } else if (order) {
      await onUpdate(order.id, {
        memberId,
        memberCode: memberCode.trim(),
        memberName: memberName.trim(),
        phone: phone.trim() || null,
        dob: dob.trim() || null,
        packageType,
        listedPrice: Math.max(0, Math.round(Number(listedPrice) || 0)),
        voucherAmount: Math.max(0, Math.round(Number(voucherAmount) || 0)),
        finalAmount: finalNum,
        paymentDate: paymentDate || null,
        dataMonth,
        startDate: startDate || null,
        endDate: endDate || null,
        pauseDays: Math.max(0, Math.round(Number(pauseDays) || 0)),
        paymentMethod,
        paymentPlan,
        installmentCount: isInst ? safeInstCount : 1,
        installmentSchedule: builtSchedule,
        installment1Amount: isInst ? inst1 : finalNum,
        installment2Amount: isInst ? inst2 : 0,
        installment2DueDate: isInst ? installment2DueDate || null : null,
        installment2Status: isInst ? installment2Status : 'Không có',
        challengePassed: isChallenge ? challengePassed : false,
        challengeBack: isChallenge ? challengeBack : false,
        refundRewardType: isChallenge ? refundRewardType : 'Không',
        coachName: coachName || null,
        notes: notes.trim() || null
      })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-[#1E293B] dark:text-slate-100">
              {mode === 'create' ? 'Ghi nhận đơn doanh thu mới' : `Sửa đơn doanh thu (${order?.memberCode})`}
            </h2>
            <p className="text-xs text-[#64748B] dark:text-slate-400">
              Gói tập chính thức hệ MEMBER — tự động cập nhật Báo cáo Doanh thu &amp; Công nợ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs">
            {/* Block 1: Customer */}
            <div className="rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="hw-section-title text-[#1677FF] dark:text-sky-400">
                  1. Thông tin khách hàng
                </span>
                {memberId && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Đã liên kết hồ sơ HV
                  </span>
                )}
              </div>

              {mode === 'create' && (
                <div className="relative mb-3">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Tìm học viên đã có theo tên, Mã KH hoặc SĐT để tự điền..."
                    className="hw-input py-1.5 pl-8 text-xs"
                  />
                  {searchingMembers && (
                    <Loader2 className="absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[#1677FF]" />
                  )}
                  {showDropdown && memberResults.length > 0 && (
                    <div className="absolute top-full right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-[#DCE4F0] bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                      {memberResults.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handlePickExistingMember(m)}
                          className="flex w-full items-center justify-between px-3 py-1.5 text-left hover:bg-[#EEF5FF] dark:hover:bg-slate-800"
                        >
                          <span>
                            <strong className="font-mono text-[#1677FF] dark:text-sky-400">
                              {m.memberCode}
                            </strong>{' '}
                            — <span className="font-semibold">{m.fullName}</span>
                          </span>
                          <span className="text-[11px] text-[#64748B]">{m.phone ?? ''}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Mã KH
                  </label>
                  <input
                    type="text"
                    value={memberCode}
                    onChange={(e) => setMemberCode(e.target.value)}
                    placeholder="Tự sinh KHxxxx"
                    className="hw-input py-1.5 font-mono text-xs uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Họ và tên (*)
                  </label>
                  <input
                    type="text"
                    required
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Số điện thoại
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09xxxxxxxx"
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Block 2: Package & Duration */}
            <div className="rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="mb-2.5">
                <span className="hw-section-title text-[#1677FF] dark:text-sky-400">
                  2. Gói tập &amp; Thời hạn (MEMBER)
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="col-span-2">
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Loại gói (*)
                  </label>
                  <select
                    value={packageType}
                    onChange={(e) => handleSelectPackage(e.target.value)}
                    className="hw-input py-1.5 text-xs"
                  >
                    {selectOptions.map((opt) => {
                      const price = getListedPriceForPackage(opt.packageType)
                      return (
                        <option key={opt.packageType} value={opt.packageType}>
                          {opt.isArchived && price === 0
                            ? opt.label
                            : `${opt.packageType} (${formatRevenueVnd(price)})${opt.isArchived ? ' - Đã ngừng bán' : ''}`}
                        </option>
                      )
                    })}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    HLV phụ trách
                  </label>
                  <select
                    value={coachName}
                    onChange={(e) => setCoachName(e.target.value)}
                    className="hw-input py-1.5 text-xs"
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
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Bảo lưu (ngày)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pauseDays}
                    onChange={(e) => setPauseDays(e.target.value)}
                    className="hw-input py-1.5 text-xs tabular-nums"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Ngày bắt đầu
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value)
                      if (e.target.value) {
                        setEndDate(getEndDateForPackage(packageType, e.target.value))
                      }
                    }}
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Ngày kết thúc
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Block 3: Pricing & Payment */}
            <div className="rounded-xl border border-[#EEF2F7] bg-[#F8FAFC] p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="mb-2.5">
                <span className="hw-section-title text-[#1677FF] dark:text-sky-400">
                  3. Chi phí &amp; Thanh toán
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Đơn giá niêm yết (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={listedPrice}
                    onChange={(e) => handleListedChange(e.target.value)}
                    className="hw-input py-1.5 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Voucher giảm giá (VNĐ)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={voucherAmount}
                    onChange={(e) => handleVoucherChange(e.target.value)}
                    className="hw-input py-1.5 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-emerald-700 dark:text-emerald-400">
                    Thành tiền / Doanh thu (*)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={finalAmount}
                    onChange={(e) => {
                      setFinalAmount(e.target.value)
                      setFinalEditedManually(true)
                      if (error) setError(null)
                    }}
                    className="hw-input border-emerald-300 py-1.5 text-xs font-bold tabular-nums text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
                  />
                </div>
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Ngày thanh toán
                  </label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => {
                      setPaymentDate(e.target.value)
                      if (e.target.value && mode === 'create') {
                        setDataMonth(e.target.value.slice(0, 7))
                      }
                    }}
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Kỳ dữ liệu (YYYY-MM)
                  </label>
                  <input
                    type="month"
                    required
                    value={dataMonth}
                    onChange={(e) => setDataMonth(e.target.value)}
                    className="hw-input py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Phương thức
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as RevenuePaymentMethod)}
                    className="hw-input py-1.5 text-xs"
                  >
                    {REVENUE_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                    Tiến độ thanh toán
                  </label>
                  <select
                    value={paymentPlan}
                    onChange={(e) => {
                      const nextPlan = e.target.value as RevenuePaymentPlan
                      setPaymentPlan(nextPlan)
                      if (isInstallmentPaymentPlan(nextPlan) && Number(installment1Amount) === 0) {
                        const cnt = Math.max(2, Math.min(12, Math.round(Number(installmentCount) || 2)))
                        const first = Math.round((Number(finalAmount) || 0) / cnt)
                        setInstallment1Amount(String(first))
                        setInstallment2Amount(String(Math.max(0, (Number(finalAmount) || 0) - first)))
                        if (!installment2DueDate) {
                          setInstallment2DueDate(addMonthsToYmd(paymentDate || today, 1))
                        }
                        setInstallment2Status('Chưa thu')
                      }
                    }}
                    className="hw-input py-1.5 text-xs"
                  >
                    {REVENUE_PAYMENT_PLANS.map((pp) => (
                      <option key={pp} value={pp}>
                        {pp}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isInstallmentPaymentPlan(paymentPlan) && (
                <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-2.5 sm:grid-cols-5 dark:border-amber-900/60 dark:bg-amber-950/30">
                  <div>
                    <label className="mb-1 block font-semibold text-amber-900 dark:text-amber-300">
                      Số đợt
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={12}
                      step={1}
                      value={installmentCount}
                      onChange={(e) => {
                        const cnt = Math.max(2, Math.min(12, Math.round(Number(e.target.value) || 2)))
                        setInstallmentCount(String(cnt))
                        const f = Math.max(0, Number(finalAmount) || 0)
                        const first = Math.round(f / cnt)
                        setInstallment1Amount(String(first))
                        setInstallment2Amount(String(Math.max(0, f - first)))
                      }}
                      className="hw-input py-1 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-amber-900 dark:text-amber-300">
                      Tiền Đợt 1 (VNĐ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={installment1Amount}
                      onChange={(e) => {
                        setInstallment1Amount(e.target.value)
                        const f = Math.max(0, Number(finalAmount) || 0)
                        const i1 = Math.max(0, Number(e.target.value) || 0)
                        setInstallment2Amount(String(Math.max(0, f - i1)))
                      }}
                      className="hw-input py-1 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-amber-900 dark:text-amber-300">
                      Còn lại (VNĐ)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1}
                      value={installment2Amount}
                      onChange={(e) => setInstallment2Amount(e.target.value)}
                      className="hw-input py-1 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-amber-900 dark:text-amber-300">
                      Hạn thu Đợt 2
                    </label>
                    <input
                      type="date"
                      value={installment2DueDate}
                      onChange={(e) => setInstallment2DueDate(e.target.value)}
                      className="hw-input py-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-amber-900 dark:text-amber-300">
                      Trạng thái
                    </label>
                    <select
                      value={installment2Status}
                      onChange={(e) => setInstallment2Status(e.target.value as Installment2Status)}
                      className="hw-input py-1 text-xs"
                    >
                      {INSTALLMENT2_STATUSES.filter((s) => s !== 'Không có').map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Block 4: Challenge Tracking */}
            {isChallenge && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20">
                <div className="mb-2 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span className="hw-section-title text-amber-800 dark:text-amber-300">
                    4. Theo dõi Thử thách (Challenge)
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200/80 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                    <input
                      type="checkbox"
                      checked={challengePassed}
                      onChange={(e) => setChallengePassed(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                    />
                    <span className="font-semibold text-[#1E293B] dark:text-slate-200">
                      Pass thử thách (PASS)
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200/80 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
                    <input
                      type="checkbox"
                      checked={challengeBack}
                      onChange={(e) => setChallengeBack(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-rose-600"
                    />
                    <span className="font-semibold text-[#1E293B] dark:text-slate-200">
                      Hoàn trả (BACK)
                    </span>
                  </label>
                  <div>
                    <select
                      value={refundRewardType}
                      onChange={(e) => setRefundRewardType(e.target.value as RefundRewardType)}
                      className="hw-input py-2 text-xs"
                    >
                      {REFUND_REWARD_TYPES.map((t) => (
                        <option key={t} value={t}>
                          Hình thức: {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-amber-800/90 dark:text-amber-300/80">
                  Khi chọn <strong>Hoàn tiền</strong> / <strong>TESTI</strong> và bật{' '}
                  <strong>BACK</strong>, hệ thống sẽ tự tạo Phiếu chi hoàn tiền (PC-xxx) tương ứng.
                </p>
              </div>
            )}

            {/* Notes & Sync Checkbox */}
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                  Ghi chú (Khuyến mãi, chi tiết thanh toán...)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: MUA 2 TẶNG 2 = 6.200.000 ₫..."
                  className="hw-input py-1.5 text-xs"
                />
              </div>

              {mode === 'create' && (
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#DCE8FF] bg-[#F5F9FF] px-3 py-2.5 dark:border-sky-900/60 dark:bg-sky-950/30">
                  <input
                    type="checkbox"
                    checked={syncToMembersPackage}
                    onChange={(e) => setSyncToMembersPackage(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#1677FF]"
                  />
                  <span className="font-semibold text-[#1E293B] dark:text-slate-200">
                    Đồng bộ tạo gói tập vào mục Học viên &amp; Gói tập
                  </span>
                </label>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F7] px-5 py-3 dark:border-slate-800">
            <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary text-xs">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mode === 'create' ? 'Lưu đơn doanh thu' : 'Cập nhật đơn'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
