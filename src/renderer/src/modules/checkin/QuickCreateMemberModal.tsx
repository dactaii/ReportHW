import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, Loader2, UserPlus, X } from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
import { buildPackageActionNote } from '@shared/member-helpers'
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
  MemberWithActivePackage,
  PackagePriceRecord
} from '@shared/types'
import { PaymentCollectionSection } from '@renderer/components/PaymentCollectionSection'

export interface QuickCreatePaymentResult {
  submittedAmount: number
  paymentError?: string
}

export function QuickCreateMemberModal({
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
  onCreated: (member: MemberWithActivePackage, paymentInfo?: QuickCreatePaymentResult) => void
}): JSX.Element | null {
  const initialStart = getVnTodayDateString()
  const initialOptions = toSelectableCatalogOptions()
  const initialPkg =
    initialOptions.find((o) => o.packageType === '1 tháng') ?? initialOptions[0]

  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [selectedPkgType, setSelectedPkgType] = useState<string>(initialPkg.packageType)
  const [startDate, setStartDate] = useState(initialStart)
  const [endDate, setEndDate] = useState(() =>
    computeCatalogPackageEndDate(initialPkg, initialStart)
  )
  const [coachName, setCoachName] = useState('')
  const [notes, setNotes] = useState('')
  const [prices, setPrices] = useState<PackagePriceRecord[]>([])
  const [payment, setPayment] = useState<PaymentCollectionState>(() =>
    createInitialPaymentCollectionState(initialPkg.packageType)
  )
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
      const loadedPrices = res.data
      setPrices(loadedPrices)
      const opts = toSelectableCatalogOptions(loadedPrices)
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
        const rec = recalculatePaymentForPackageChange(
          prev,
          matched.packageType,
          loadedPrices
        )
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

    return () => {
      active = false
    }
  }, [open, refreshTrigger])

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

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    if (!fullName.trim()) {
      setError('Vui lòng nhập họ và tên hội viên.')
      return
    }

    const validation = validatePaymentCollection(payment)
    if (!validation.valid) {
      setError(validation.error ?? 'Thông tin thu tiền không hợp lệ.')
      return
    }

    setSaving(true)
    try {
      const packageNotes = payment.isFreeTrial
        ? 'Học thử 0đ'
        : buildPackageActionNote({
            actionLabel: 'Thêm nhanh',
            paymentMethod: mapPaymentMethodToPackageNote(payment.paymentMethod),
            note: payment.note.trim() || notes.trim() || undefined
          }) ?? undefined

      const res = await window.hwApi.quickCreateMember({
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        dob: dob || undefined,
        serviceType: 'MEMBER',
        packageType: activeOption.packageType,
        isUnlimited: activeOption.isUnlimited,
        totalSessions: activeOption.totalSessions,
        startDate,
        endDate: endDate || null,
        coachName: coachName || undefined,
        notes: notes.trim() || undefined,
        packageNotes,
        packageCategory: activeOption.category,
        isFreeTrial: payment.isFreeTrial
      })

      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể tạo hội viên mới.')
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
          sourceAction: 'quick_add',
          packageId: createdMember.activePackage?.id ?? null,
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
          note: payment.note.trim() || notes.trim() || null,
          isFreeTrial: payment.isFreeTrial
        })

        if (payRes.success && payRes.data) {
          submittedAmount = payRes.data.finalAmount
        } else if (!payRes.success) {
          paymentError = payRes.errorMessage
        }
      }

      onCreated(createdMember, { submittedAmount, paymentError })
      setFullName('')
      setPhone('')
      setDob('')
      setCoachName('')
      setNotes('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]">
      <div className="hw-card max-h-[92vh] w-full max-w-xl overflow-y-auto p-5">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
            <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Thêm nhanh Hội viên &amp; Gói tập
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Họ và tên hội viên <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="VD: Nguyễn Văn A"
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
                Ngày sinh (tùy chọn)
              </label>
              <input
                type="date"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="hw-input text-xs"
              />
            </div>
          </div>

          <div className="border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
            <p className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
              Gói tập ban đầu (Hội viên)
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
                      ? `Gói theo buổi: ${activeOption.totalSessions} buổi${activeOption.defaultDurationDays ? ` (hạn mặc định ${activeOption.defaultDurationDays} ngày)` : ''}.`
                      : 'Thời hạn và số buổi theo cấu hình gói.'}
                </p>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ngày bắt đầu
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

              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  HLV phụ trách chính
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

              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ghi chú hồ sơ
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Khách đăng ký tại quầy..."
                  className="hw-input text-xs"
                />
              </div>
            </div>
          </div>

          <PaymentCollectionSection
            packageName={activeOption.packageType}
            sourceAction="quick_add"
            value={payment}
            onChange={setPayment}
            prices={prices}
            defaultNextDueBaseDate={startDate}
            showFreeTrialToggle
          />

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary text-xs">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang tạo...</span>
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Tạo hội viên &amp; Chọn ngay</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
