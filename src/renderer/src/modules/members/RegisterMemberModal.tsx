import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, AlertTriangle, Loader2, UserPlus, X } from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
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
  MemberSummaryItem,
  PackagePriceRecord,
  PhoneDuplicateMatch
} from '@shared/types'
import { PaymentCollectionSection } from '@renderer/components/PaymentCollectionSection'

export interface MemberPaymentSubmissionInfo {
  submittedAmount: number
  paymentError?: string
}

export function RegisterMemberModal({
  open,
  coaches,
  refreshTrigger = 0,
  onClose,
  onCreated
}: {
  open: boolean
  coaches: CoachRecord[]
  refreshTrigger?: number
  onClose: () => void
  onCreated: (member: MemberSummaryItem, paymentInfo?: MemberPaymentSubmissionInfo) => void
}): JSX.Element | null {
  const initialStart = getVnTodayDateString()
  const initialOptions = toSelectableCatalogOptions()
  const initialPkg =
    initialOptions.find((o) => o.packageType === '1 tháng') ?? initialOptions[0]

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [notes, setNotes] = useState('')

  const [selectedPkgType, setSelectedPkgType] = useState<string>(initialPkg.packageType)
  const [startDate, setStartDate] = useState(initialStart)
  const [endDate, setEndDate] = useState(() =>
    computeCatalogPackageEndDate(initialPkg, initialStart)
  )
  const [coachName, setCoachName] = useState('')
  const [packageNotes, setPackageNotes] = useState('')
  const [prices, setPrices] = useState<PackagePriceRecord[]>([])
  const [payment, setPayment] = useState<PaymentCollectionState>(() =>
    createInitialPaymentCollectionState(initialPkg.packageType)
  )

  const [phoneMatches, setPhoneMatches] = useState<PhoneDuplicateMatch[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedPkgRef = useRef(selectedPkgType)
  selectedPkgRef.current = selectedPkgType
  const startDateRef = useRef(startDate)
  startDateRef.current = startDate

  const activeOptions = useMemo(() => toSelectableCatalogOptions(prices), [prices])

  useEffect(() => {
    if (!open) return
    const today = getVnTodayDateString()
    const opts = toSelectableCatalogOptions(prices)
    const defaultOpt = opts.find((o) => o.packageType === '1 tháng') ?? opts[0]
    const freeTrial =
      defaultOpt.category === 'trial' || defaultOpt.listedPrice === 0
    setSelectedPkgType(defaultOpt.packageType)
    setStartDate(today)
    setEndDate(computeCatalogPackageEndDate(defaultOpt, today))
    setPayment(
      createInitialPaymentCollectionState(defaultOpt.packageType, prices, {
        isFreeTrial: freeTrial
      })
    )
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    let active = true

    void window.hwApi.listPackagePrices().then((res) => {
      if (!active || !res.success || !res.data) return
      const loaded = res.data
      setPrices(loaded)
      const opts = toSelectableCatalogOptions(loaded)
      const matched =
        opts.find((o) => o.packageType === selectedPkgRef.current) ??
        opts.find((o) => o.packageType === '1 tháng') ??
        opts[0]
      if (!matched) return
      if (matched.packageType !== selectedPkgRef.current) {
        setSelectedPkgType(matched.packageType)
        setEndDate(computeCatalogPackageEndDate(matched, startDateRef.current))
      }
      setPayment((prev) => {
        if (prev.manualFinalOverride) return prev
        const rec = recalculatePaymentForPackageChange(prev, matched.packageType, loaded)
        if ((matched.category === 'trial' || matched.listedPrice === 0) && !rec.isFreeTrial) {
          return {
            ...rec,
            isFreeTrial: true,
            finalAmount: 0,
            discountAmount: rec.originalPrice
          }
        }
        return rec
      })
    })

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      active = false
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, refreshTrigger, onClose])

  // Debounced soft duplicate phone check (warns without blocking)
  useEffect(() => {
    if (!open) return
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 7) {
      setPhoneMatches([])
      return
    }
    const timer = setTimeout(() => {
      void window.hwApi.checkPhoneDuplicate(phone).then((res) => {
        if (res.success && res.data) {
          setPhoneMatches(res.data)
        }
      })
    }, 280)
    return () => clearTimeout(timer)
  }, [open, phone])

  if (!open) return null

  const activeOption =
    activeOptions.find((o) => o.packageType === selectedPkgType) ?? activeOptions[0]

  const handlePackageChange = (nextPkgType: string): void => {
    setSelectedPkgType(nextPkgType)
    const nextOpt =
      activeOptions.find((o) => o.packageType === nextPkgType) ?? activeOptions[0]
    setEndDate(computeCatalogPackageEndDate(nextOpt, startDate))
    setPayment((prev) => {
      const rec = recalculatePaymentForPackageChange(prev, nextOpt.packageType, prices)
      if ((nextOpt.category === 'trial' || nextOpt.listedPrice === 0) && !rec.isFreeTrial) {
        return {
          ...rec,
          isFreeTrial: true,
          finalAmount: 0,
          discountAmount: rec.originalPrice
        }
      }
      return rec
    })
  }

  const handleStartDateChange = (nextStart: string): void => {
    setStartDate(nextStart)
    setEndDate(computeCatalogPackageEndDate(activeOption, nextStart))
  }

  const resetForm = (): void => {
    const today = getVnTodayDateString()
    const defaultOpt =
      activeOptions.find((o) => o.packageType === '1 tháng') ?? activeOptions[0]
    setFullName('')
    setPhone('')
    setDob('')
    setNotes('')
    setSelectedPkgType(defaultOpt.packageType)
    setStartDate(today)
    setEndDate(computeCatalogPackageEndDate(defaultOpt, today))
    setCoachName('')
    setPackageNotes('')
    setPayment(
      createInitialPaymentCollectionState(defaultOpt.packageType, prices, {
        isFreeTrial: defaultOpt.category === 'trial' || defaultOpt.listedPrice === 0
      })
    )
    setPhoneMatches([])
    setError(null)
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    if (!fullName.trim()) {
      setError('Vui lòng nhập họ và tên học viên.')
      return
    }

    const validation = validatePaymentCollection(payment)
    if (!validation.valid) {
      setError(validation.error ?? 'Thông tin thu tiền không hợp lệ.')
      return
    }

    setSaving(true)
    try {
      const combinedPkgNote =
        packageNotes.trim() || payment.note.trim() || undefined

      const res = await window.hwApi.createMemberWithPackage({
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        dob: dob || undefined,
        notes: notes.trim() || undefined,
        packageType: activeOption.packageType,
        isUnlimited: activeOption.isUnlimited,
        totalSessions: activeOption.totalSessions,
        startDate,
        endDate: endDate || null,
        coachName: coachName || undefined,
        paymentMethod: mapPaymentMethodToPackageNote(payment.paymentMethod),
        packageNotes: combinedPkgNote,
        packageCategory: activeOption.category
      })

      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể đăng ký học viên mới.')
        return
      }

      const createdMember = res.data
      let submittedAmount = 0
      let paymentError: string | undefined

      if (
        shouldCreatePendingPaymentConfirmation({
          finalAmount: payment.finalAmount,
          isFreeTrial: payment.isFreeTrial,
          packageName: activeOption.packageType
        })
      ) {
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
          memberId: createdMember.id,
          memberCode: createdMember.memberCode,
          memberName: createdMember.fullName,
          memberPhone: createdMember.phone,
          sourceAction: 'register',
          packageId: createdMember.primaryPackage?.id ?? null,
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
          note: payment.note.trim() || packageNotes.trim() || null,
          isFreeTrial: payment.isFreeTrial
        })

        if (payRes.success && payRes.data) {
          submittedAmount = payRes.data.finalAmount
        } else if (!payRes.success) {
          paymentError = payRes.errorMessage
        }
      }

      onCreated(createdMember, { submittedAmount, paymentError })
      resetForm()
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
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950/60 dark:text-sky-400">
              <UserPlus className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Đăng ký học viên mới
              </h2>
              <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                Tự động cấp Mã KH tiếp theo và khởi tạo gói tập ban đầu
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

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4 text-xs">
          {/* Section 1: Thông tin cá nhân */}
          <div>
            <p className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              1. Thông tin học viên
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="VD: Nguyễn Minh Quân"
                  className="hw-input text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Số điện thoại
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="090..."
                  className="hw-input text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ngày sinh
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="hw-input text-xs"
                />
              </div>

              {phoneMatches.length > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 sm:col-span-2 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div>
                    <p className="font-semibold">
                      Số điện thoại này đã có trên hệ thống (vẫn có thể lưu nếu người thân dùng chung):
                    </p>
                    <p className="mt-0.5">
                      {phoneMatches.map((m) => `${m.memberCode} — ${m.fullName}`).join(', ')}
                    </p>
                  </div>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ghi chú hồ sơ
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Nguồn Facebook Ads, mục tiêu giảm cân..."
                  className="hw-input text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Gói tập ban đầu */}
          <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
            <p className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
              2. Gói tập ban đầu (Hội viên)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Loại gói <span className="text-rose-500">*</span>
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
                <p className="mt-1 text-[12.5px] text-[#64748B] dark:text-slate-400">
                  {activeOption.isUnlimited
                    ? 'Không giới hạn số buổi trong thời hạn gói.'
                    : activeOption.totalSessions !== null
                      ? `Gói theo buổi: ${activeOption.totalSessions} buổi${activeOption.defaultDurationDays ? ` · tự động đặt hạn ${activeOption.defaultDurationDays} ngày` : ' · ngày hết hạn tùy chọn'}.`
                      : 'Thời hạn và số buổi theo cấu hình gói.'}
                </p>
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
                  Ghi chú gói / Ưu đãi
                </label>
                <input
                  type="text"
                  value={packageNotes}
                  onChange={(e) => setPackageNotes(e.target.value)}
                  placeholder="VD: MUA 2 TẶNG 2, tặng găng tay..."
                  className="hw-input text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Thu học phí & Xác nhận Doanh thu */}
          <PaymentCollectionSection
            packageName={activeOption.packageType}
            sourceAction="register"
            value={payment}
            onChange={setPayment}
            prices={prices}
            defaultNextDueBaseDate={startDate}
            showFreeTrialToggle={
              activeOption.category === 'trial' || activeOption.listedPrice === 0
            }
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
            <button type="submit" disabled={saving} className="hw-btn-primary text-xs">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Đăng ký học viên</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
