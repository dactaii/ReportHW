import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Calendar,
  Check,
  Clock,
  Loader2,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  X
} from 'lucide-react'
import {
  formatYmdToDmy,
  getVnTodayDateString,
  QUICK_CHECKIN_STATUSES,
  resolveConvertedTrialCheckinStatus,
  type QuickCheckinStatus
} from '@shared/checkin-constants'
import { buildPackageActionNote, computeMemberStatus, isChallengePackageType } from '@shared/member-helpers'
import {
  computeCatalogPackageEndDate,
  toPaidPackageCatalogOptions,
  type SelectablePackageOption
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
  ConvertTrialToMemberResult,
  MemberWithActivePackage,
  PackagePriceRecord,
  PhoneDuplicateMatch,
  TrialConversionSource
} from '@shared/types'
import { PaymentCollectionSection } from '@renderer/components/PaymentCollectionSection'
import { ChallengeStatusBadge } from './ChallengeStatusBadge'

export interface ConvertTrialPaymentResult {
  submittedAmount: number
  paymentError?: string
}

function pickDefaultPaidOption(
  options: ReadonlyArray<SelectablePackageOption>
): SelectablePackageOption {
  return (
    options.find((o) => o.category === 'challenge') ??
    options.find((o) => o.packageType === '1 tháng') ??
    options[0]
  )
}

export function ConvertTrialToMemberModal({
  open,
  trialItem,
  coaches,
  refreshTrigger = 0,
  onClose,
  onConverted
}: {
  open: boolean
  trialItem: TrialConversionSource | null
  coaches: CoachRecord[]
  refreshTrigger?: number
  onClose: () => void
  onConverted: (
    result: ConvertTrialToMemberResult,
    paymentInfo?: ConvertTrialPaymentResult
  ) => void
}): JSX.Element | null {
  const todayStr = getVnTodayDateString()
  const initialOptions = useMemo(() => toPaidPackageCatalogOptions(), [])
  const initialPkg = pickDefaultPaidOption(initialOptions)

  const [mode, setMode] = useState<'new_member' | 'existing_member'>('new_member')

  // New member state
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [notes, setNotes] = useState('')
  const [selectedPkgType, setSelectedPkgType] = useState<string>(initialPkg.packageType)
  const [startDate, setStartDate] = useState(todayStr)
  const [endDate, setEndDate] = useState(() =>
    computeCatalogPackageEndDate(initialPkg, todayStr)
  )
  const [packageNotes, setPackageNotes] = useState('')
  const [prices, setPrices] = useState<PackagePriceRecord[]>([])
  const [payment, setPayment] = useState<PaymentCollectionState>(() =>
    createInitialPaymentCollectionState(initialPkg.packageType, undefined, {
      isFreeTrial: false,
      baseDateYmd: todayStr
    })
  )
  const [phoneMatches, setPhoneMatches] = useState<PhoneDuplicateMatch[]>([])

  // Existing member state
  const [existingQuery, setExistingQuery] = useState('')
  const [existingResults, setExistingResults] = useState<MemberWithActivePackage[]>([])
  const [searchingExisting, setSearchingExisting] = useState(false)
  const [selectedExistingMember, setSelectedExistingMember] =
    useState<MemberWithActivePackage | null>(null)

  // Shared check-in state
  const [coachName, setCoachName] = useState('')
  const [checkinStatus, setCheckinStatus] = useState<QuickCheckinStatus>('Đi đúng giờ')
  const [checkinNotes, setCheckinNotes] = useState('')

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedPkgRef = useRef(selectedPkgType)
  selectedPkgRef.current = selectedPkgType
  const startDateRef = useRef(startDate)
  startDateRef.current = startDate

  const paidOptions = useMemo(() => toPaidPackageCatalogOptions(prices), [prices])

  // Reset form cleanly whenever opened for a trial item
  useEffect(() => {
    if (!open || !trialItem) return
    const opts = toPaidPackageCatalogOptions(prices)
    const defaultOpt = pickDefaultPaidOption(opts)
    const trialDate = trialItem.checkinDate || getVnTodayDateString()

    setMode('new_member')
    setFullName(trialItem.customerName)
    setPhone(trialItem.phone ?? '')
    setDob('')
    setNotes('')
    setPackageNotes('')
    setSelectedPkgType(defaultOpt.packageType)
    setStartDate(trialDate)
    setEndDate(computeCatalogPackageEndDate(defaultOpt, trialDate))
    setPayment(
      createInitialPaymentCollectionState(defaultOpt.packageType, prices, {
        isFreeTrial: false,
        baseDateYmd: trialDate
      })
    )
    setPhoneMatches([])
    setExistingQuery(trialItem.customerName)
    setSelectedExistingMember(null)
    setCoachName(trialItem.coachName || '')
    setCheckinStatus(resolveConvertedTrialCheckinStatus(trialItem.status))
    setCheckinNotes(trialItem.notes ?? '')
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, trialItem?.id])

  // Load latest package catalog prices
  useEffect(() => {
    if (!open || !trialItem) return
    let active = true

    void window.hwApi.listPackagePrices().then((res) => {
      if (!active || !res.success || !res.data) return
      const loaded = res.data
      setPrices(loaded)
      const opts = toPaidPackageCatalogOptions(loaded)
      const matched =
        opts.find((o) => o.packageType === selectedPkgRef.current) ?? pickDefaultPaidOption(opts)
      if (!matched) return
      if (matched.packageType !== selectedPkgRef.current) {
        setSelectedPkgType(matched.packageType)
        setEndDate(computeCatalogPackageEndDate(matched, startDateRef.current))
      }
      setPayment((prev) => {
        if (prev.manualFinalOverride) return prev
        const rec = recalculatePaymentForPackageChange(prev, matched.packageType, loaded)
        return {
          ...rec,
          isFreeTrial: false
        }
      })
    })

    return () => {
      active = false
    }
  }, [open, trialItem, refreshTrigger])

  // Escape key closes modal when not submitting
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !saving) onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, saving, onClose])

  // Soft duplicate phone warning in new_member mode
  useEffect(() => {
    if (!open || mode !== 'new_member') return
    const digits = phone.replace(/\D/g, '')
    if (digits.length < 7) {
      setPhoneMatches([])
      return
    }
    let active = true
    const timer = setTimeout(() => {
      void window.hwApi.checkPhoneDuplicate(phone).then((res) => {
        if (active && res.success && res.data) {
          setPhoneMatches(res.data)
        }
      })
    }, 260)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [open, mode, phone])

  // Debounced member search in existing_member mode
  useEffect(() => {
    if (!open || mode !== 'existing_member') return
    let active = true
    const timer = setTimeout(() => {
      setSearchingExisting(true)
      void window.hwApi
        .searchMembersWithActivePackage(existingQuery)
        .then((res) => {
          if (active && res.success && res.data) {
            setExistingResults(res.data)
          }
        })
        .finally(() => {
          if (active) setSearchingExisting(false)
        })
    }, 180)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [open, mode, existingQuery, refreshTrigger])

  if (!open || !trialItem) return null

  const activeOption =
    paidOptions.find((o) => o.packageType === selectedPkgType) ?? paidOptions[0]
  const startDateAfterTrial =
    mode === 'new_member' && Boolean(startDate) && startDate > trialItem.checkinDate

  const handlePackageChange = (nextPkgType: string): void => {
    setSelectedPkgType(nextPkgType)
    const nextOpt = paidOptions.find((o) => o.packageType === nextPkgType) ?? paidOptions[0]
    setEndDate(computeCatalogPackageEndDate(nextOpt, startDate))
    setPayment((prev) => ({
      ...recalculatePaymentForPackageChange(prev, nextOpt.packageType, prices),
      isFreeTrial: false
    }))
  }

  const handleStartDateChange = (nextStart: string): void => {
    setStartDate(nextStart)
    setEndDate(computeCatalogPackageEndDate(activeOption, nextStart))
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (saving) return
    setError(null)

    if (!coachName.trim()) {
      setError('Vui lòng chọn HLV phụ trách cho buổi tập.')
      return
    }

    if (mode === 'new_member') {
      if (!fullName.trim()) {
        setError('Vui lòng nhập họ và tên hội viên.')
        return
      }
      if (!activeOption || activeOption.category === 'trial') {
        setError('Vui lòng chọn gói Challenge hoặc gói tập chính thức.')
        return
      }
      const validation = validatePaymentCollection({ ...payment, isFreeTrial: false })
      if (!validation.valid) {
        setError(validation.error ?? 'Thông tin thu tiền không hợp lệ.')
        return
      }
    } else if (!selectedExistingMember) {
      setError('Vui lòng tìm và chọn hội viên đã có trên hệ thống.')
      return
    }

    setSaving(true)
    try {
      if (mode === 'new_member') {
        const combinedPkgNote =
          buildPackageActionNote({
            actionLabel: 'Chuyển từ Trial',
            paymentMethod: mapPaymentMethodToPackageNote(payment.paymentMethod),
            note: packageNotes.trim() || payment.note.trim() || notes.trim() || undefined
          }) ?? undefined

        const convertRes = await window.hwApi.convertTrialCheckinToMember({
          trialCheckinId: trialItem.id,
          mode: 'new_member',
          fullName: fullName.trim(),
          phone: phone.trim() || undefined,
          dob: dob || undefined,
          notes: notes.trim() || undefined,
          packageType: activeOption.packageType,
          packageCategory: activeOption.category,
          isUnlimited: activeOption.isUnlimited,
          totalSessions: activeOption.totalSessions,
          startDate,
          endDate: endDate || null,
          coachName: coachName.trim(),
          packageNotes: combinedPkgNote,
          checkinCoachName: coachName.trim(),
          checkinStatus,
          checkinNotes: checkinNotes.trim()
        })

        if (!convertRes.success || !convertRes.data) {
          setError(convertRes.errorMessage ?? 'Không thể chuyển đổi lịch Trial.')
          return
        }

        const result = convertRes.data
        let submittedAmount = 0
        let paymentError: string | undefined

        if (
          shouldCreatePendingPaymentConfirmation({
            finalAmount: payment.finalAmount,
            isFreeTrial: false,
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
            memberId: result.member.id,
            memberCode: result.member.memberCode,
            memberName: result.member.fullName,
            memberPhone: result.member.phone,
            sourceAction: 'register',
            packageId: result.member.activePackage?.id ?? null,
            packageName: activeOption.packageType,
            packageStartDate: startDate,
            packageEndDate: endDate || null,
            coachName: coachName.trim() || null,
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
            note: payment.note.trim() || packageNotes.trim() || notes.trim() || null,
            isFreeTrial: false
          })

          if (payRes.success && payRes.data) {
            submittedAmount = payRes.data.finalAmount
          } else if (!payRes.success) {
            paymentError = payRes.errorMessage
          }
        }

        onConverted(result, { submittedAmount, paymentError })
      } else {
        const convertRes = await window.hwApi.convertTrialCheckinToMember({
          trialCheckinId: trialItem.id,
          mode: 'existing_member',
          existingMemberId: selectedExistingMember!.id,
          existingPackageId: selectedExistingMember!.activePackage?.id ?? null,
          checkinCoachName: coachName.trim(),
          checkinStatus,
          checkinNotes: checkinNotes.trim()
        })

        if (!convertRes.success || !convertRes.data) {
          setError(convertRes.errorMessage ?? 'Không thể gán lịch Trial vào hội viên đã chọn.')
          return
        }

        onConverted(convertRes.data)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <div className="hw-card max-h-[92vh] w-full max-w-2xl overflow-y-auto p-5">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#EEF2F7] pb-3 dark:border-slate-800">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
              <ArrowRightLeft className="h-4 w-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  Chuyển khách Trial sang Gói tập / Thử thách
                </h2>
                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-mono text-[11.5px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                  {trialItem.trialCode}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12.5px] text-[#64748B] dark:text-slate-400">
                <span className="font-semibold text-[#1E293B] dark:text-slate-200">
                  {trialItem.customerName}
                </span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <Calendar className="h-3 w-3 text-[#1677FF]" />
                  {formatYmdToDmy(trialItem.checkinDate)}
                </span>
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#0D6EFD] dark:text-sky-400">
                  <Clock className="h-3 w-3" />
                  {trialItem.timeSlot}
                </span>
                {trialItem.coachName && <span>· {trialItem.coachName}</span>}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4 text-xs">
          {/* Mode Toggle */}
          <div className="flex rounded-xl bg-[#F3F6FA] p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => {
                setMode('new_member')
                setError(null)
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                mode === 'new_member'
                  ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Đăng ký hội viên mới &amp; Lên gói</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('existing_member')
                setError(null)
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                mode === 'existing_member'
                  ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Gán vào hội viên đã có</span>
            </button>
          </div>

          {mode === 'new_member' ? (
            <>
              {/* Customer Info */}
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
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Nhập họ tên hội viên..."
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

                  {phoneMatches.length > 0 && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 sm:col-span-2 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        <p className="font-semibold">
                          Số điện thoại này đã có trên hệ thống — có thể chuyển sang tab “Gán vào hội viên đã có” để tránh trùng hồ sơ:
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
                      placeholder="VD: Chốt gói ngay trong buổi đầu tiên..."
                      className="hw-input text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Package Info */}
              <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
                <p className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
                  2. Gói tập đăng ký (Challenge / Chính thức)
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
                      {paidOptions.map((opt) => (
                        <option key={opt.packageType} value={opt.packageType}>
                          {opt.label} — {formatRevenueVnd(opt.listedPrice)}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[12.5px] text-[#64748B] dark:text-slate-400">
                      {activeOption.category === 'challenge'
                        ? `Gói thử thách: ${activeOption.totalSessions ?? 7} buổi trong ${activeOption.defaultDurationDays ?? 14} ngày. Buổi hôm nay sẽ được tính ngay là buổi đầu tiên nếu trạng thái là "Đi đúng giờ".`
                        : activeOption.isUnlimited
                          ? 'Không giới hạn số buổi trong thời hạn gói.'
                          : activeOption.totalSessions !== null
                            ? `Gói theo buổi: ${activeOption.totalSessions} buổi${activeOption.defaultDurationDays ? ` · hạn mặc định ${activeOption.defaultDurationDays} ngày` : ''}.`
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

                  {startDateAfterTrial && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800 sm:col-span-2 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>
                        Ngày bắt đầu ({formatYmdToDmy(startDate)}) đang sau ngày lịch Trial (
                        {formatYmdToDmy(trialItem.checkinDate)}) — buổi hôm đó có thể không nằm trong
                        thời hạn gói Challenge. Nên để ngày bắt đầu là{' '}
                        <strong>{formatYmdToDmy(trialItem.checkinDate)}</strong>.
                      </span>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                      Ghi chú gói / Ưu đãi
                    </label>
                    <input
                      type="text"
                      value={packageNotes}
                      onChange={(e) => setPackageNotes(e.target.value)}
                      placeholder="VD: Chốt gói ngay buổi đầu, tặng găng tay..."
                      className="hw-input text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Check-in conversion settings */}
              <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
                <p className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  3. Cập nhật lịch tập ngày {formatYmdToDmy(trialItem.checkinDate)} ({trialItem.timeSlot})
                </p>
                <CheckinOverrideFields
                  coaches={coaches}
                  coachName={coachName}
                  onCoachChange={setCoachName}
                  checkinStatus={checkinStatus}
                  onStatusChange={setCheckinStatus}
                  checkinNotes={checkinNotes}
                  onNotesChange={setCheckinNotes}
                />
              </div>

              {/* Payment Collection */}
              <PaymentCollectionSection
                packageName={activeOption.packageType}
                sourceAction="register"
                value={payment}
                onChange={setPayment}
                prices={prices}
                defaultNextDueBaseDate={startDate}
                showFreeTrialToggle={false}
              />
            </>
          ) : (
            <>
              {/* Existing member lookup */}
              <div>
                <p className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  1. Chọn hội viên đã có
                </p>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={existingQuery}
                    onChange={(e) => setExistingQuery(e.target.value)}
                    placeholder="Tìm theo Tên, Mã KH hoặc SĐT..."
                    className="hw-input pl-9 text-xs"
                  />
                  {searchingExisting && (
                    <Loader2 className="absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" />
                  )}
                </div>

                <div className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-[#DCE4F0] bg-[#FAFCFF] p-1.5 dark:border-slate-700 dark:bg-slate-950/60">
                  {existingResults.length === 0 ? (
                    <div className="px-3 py-5 text-center text-[12.5px] text-[#64748B]">
                      {searchingExisting
                        ? 'Đang tìm hội viên...'
                        : 'Không tìm thấy hội viên phù hợp. Thử đổi từ khóa hoặc chọn tab "Đăng ký hội viên mới".'}
                    </div>
                  ) : (
                    existingResults.map((m) => {
                      const isSelected = selectedExistingMember?.id === m.id
                      const mStatus = m.activePackage
                        ? computeMemberStatus(m.activePackage, todayStr)
                        : null
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedExistingMember(m)
                            if (
                              !coachName &&
                              m.activePackage?.coachName &&
                              coaches.some((c) => c.name === m.activePackage?.coachName)
                            ) {
                              setCoachName(m.activePackage.coachName)
                            }
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition-colors ${
                            isSelected
                              ? 'border-[#0D6EFD] bg-[#EEF5FF] dark:border-sky-500 dark:bg-sky-950/60'
                              : 'border-transparent hover:bg-white dark:hover:bg-slate-900'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 truncate font-semibold text-[#1E293B] dark:text-slate-100">
                              {isSelected && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-[#0D6EFD] dark:text-sky-400" />
                              )}
                              <span className="font-mono text-[#0D6EFD] dark:text-sky-400">
                                {m.memberCode}
                              </span>
                              <span className="truncate">{m.fullName}</span>
                            </p>
                            <p className="truncate text-[12px] text-[#64748B] dark:text-slate-400">
                              {m.phone || 'Chưa có SĐT'}
                            </p>
                          </div>
                          {m.activePackage &&
                            (isChallengePackageType(m.activePackage.packageType) ? (
                              <ChallengeStatusBadge
                                pkg={m.activePackage}
                                todayYmd={todayStr}
                                compact
                              />
                            ) : (
                              <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[11.5px] font-bold text-sky-800 dark:bg-sky-950/70 dark:text-sky-300">
                                {m.activePackage.packageType}
                                {mStatus?.isPaused
                                  ? ' · Bảo lưu'
                                  : mStatus &&
                                      !m.activePackage.isUnlimited &&
                                      mStatus.sessionsRemaining !== null
                                    ? ` · còn ${mStatus.sessionsRemaining}/${m.activePackage.totalSessions ?? 0}`
                                    : ''}
                              </span>
                            ))}
                        </button>
                      )
                    })
                  )}
                </div>

                {selectedExistingMember && (
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/80 px-3 py-2 text-[12px] text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                    <span>
                      Sẽ chuyển buổi Trial này thành lượt check-in của{' '}
                      <strong>
                        {selectedExistingMember.memberCode} — {selectedExistingMember.fullName}
                      </strong>
                      {selectedExistingMember.activePackage
                        ? ` (gói ${selectedExistingMember.activePackage.packageType})`
                        : ' (chưa có gói hoạt động)'}
                      . Không tạo phiếu thu tiền mới.
                    </span>
                  </div>
                )}
              </div>

              <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
                <p className="mb-2 text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                  2. Cập nhật lịch tập ngày {formatYmdToDmy(trialItem.checkinDate)} ({trialItem.timeSlot})
                </p>
                <CheckinOverrideFields
                  coaches={coaches}
                  coachName={coachName}
                  onCoachChange={setCoachName}
                  checkinStatus={checkinStatus}
                  onStatusChange={setCheckinStatus}
                  checkinNotes={checkinNotes}
                  onNotesChange={setCheckinNotes}
                />
              </div>
            </>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="hw-btn-secondary text-xs"
            >
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary text-xs">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang chuyển đổi...</span>
                </>
              ) : (
                <>
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>
                    {mode === 'new_member'
                      ? 'Chuyển sang Gói tập & Lưu lịch'
                      : 'Gán lịch cho hội viên'}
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

function CheckinOverrideFields({
  coaches,
  coachName,
  onCoachChange,
  checkinStatus,
  onStatusChange,
  checkinNotes,
  onNotesChange
}: {
  coaches: CoachRecord[]
  coachName: string
  onCoachChange: (val: string) => void
  checkinStatus: QuickCheckinStatus
  onStatusChange: (val: QuickCheckinStatus) => void
  checkinNotes: string
  onNotesChange: (val: string) => void
}): JSX.Element {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
            HLV phụ trách <span className="text-rose-500">*</span>
          </label>
          <select
            value={coachName}
            onChange={(e) => onCoachChange(e.target.value)}
            className="hw-input text-xs"
          >
            <option value="">-- Chọn HLV --</option>
            {coachName && !coaches.some((c) => c.name === coachName) && (
              <option value={coachName}>{coachName} (cũ)</option>
            )}
            {coaches.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
            Ghi chú buổi tập
          </label>
          <input
            type="text"
            value={checkinNotes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Ghi chú thêm cho buổi tập..."
            className="hw-input text-xs"
          />
        </div>
      </div>

      <div>
        <label className="mb-1.5 block font-semibold text-[#1E293B] dark:text-slate-300">
          Trạng thái điểm danh
        </label>
        <div className="grid grid-cols-3 gap-2">
          {QUICK_CHECKIN_STATUSES.map((st) => {
            const active = checkinStatus === st
            const activeClass =
              st === 'Đi đúng giờ'
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-300'
                : st === 'Chưa tới'
                  ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-400 dark:bg-rose-950/60 dark:text-rose-300'
            return (
              <button
                key={st}
                type="button"
                onClick={() => onStatusChange(st)}
                className={`rounded-xl border px-2 py-1.5 text-[12px] font-bold transition-colors ${
                  active
                    ? activeClass
                    : 'border-[#DCE4F0] bg-white text-[#64748B] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                }`}
              >
                {st}
              </button>
            )
          })}
        </div>
        <p className="mt-1 text-[11.5px] text-[#64748B] dark:text-slate-400">
          {checkinStatus === 'Đi đúng giờ'
            ? 'Buổi hôm nay sẽ được tính ngay là buổi đầu tiên trong gói tập / tiến độ Challenge.'
            : checkinStatus === 'Chưa tới'
              ? 'Buổi hôm nay sẽ chuyển thành lịch chờ của hội viên (chưa trừ buổi).'
              : 'Buổi hôm nay được ghi nhận vắng (chưa trừ buổi).'}
        </p>
      </div>
    </div>
  )
}
