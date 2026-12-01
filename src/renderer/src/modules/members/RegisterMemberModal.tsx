import { useEffect, useState } from 'react'
import { AlertCircle, AlertTriangle, Loader2, UserPlus, X } from 'lucide-react'
import { getVnTodayDateString, PACKAGE_PRESETS } from '@shared/checkin-constants'
import { calculatePackageEndDate } from '@shared/member-helpers'
import {
  createInitialPaymentCollectionState,
  mapPaymentMethodToPackageNote,
  recalculatePaymentForPackageChange,
  shouldCreatePendingPaymentConfirmation,
  validatePaymentCollection,
  type PaymentCollectionState
} from '@shared/payment-confirmation-helpers'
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
  onClose,
  onCreated
}: {
  open: boolean
  coaches: CoachRecord[]
  onClose: () => void
  onCreated: (member: MemberSummaryItem, paymentInfo?: MemberPaymentSubmissionInfo) => void
}): JSX.Element | null {
  const initialStart = getVnTodayDateString()
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [notes, setNotes] = useState('')

  const [presetIdx, setPresetIdx] = useState(0) // Default: 1 tháng
  const [startDate, setStartDate] = useState(initialStart)
  const [endDate, setEndDate] = useState(
    () => calculatePackageEndDate(PACKAGE_PRESETS[0].packageType, initialStart) ?? ''
  )
  const [coachName, setCoachName] = useState('')
  const [packageNotes, setPackageNotes] = useState('')
  const [prices, setPrices] = useState<PackagePriceRecord[]>([])
  const [payment, setPayment] = useState<PaymentCollectionState>(() =>
    createInitialPaymentCollectionState(PACKAGE_PRESETS[0].packageType)
  )

  const [phoneMatches, setPhoneMatches] = useState<PhoneDuplicateMatch[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    const today = getVnTodayDateString()
    setPresetIdx(0)
    setStartDate(today)
    setEndDate(calculatePackageEndDate(PACKAGE_PRESETS[0].packageType, today) ?? '')
    setPayment(createInitialPaymentCollectionState(PACKAGE_PRESETS[0].packageType))
    setError(null)

    void window.hwApi.listPackagePrices().then((res) => {
      if (!active || !res.success || !res.data) return
      const loaded = res.data
      setPrices(loaded)
      setPayment((prev) =>
        prev.manualFinalOverride
          ? prev
          : recalculatePaymentForPackageChange(
              prev,
              PACKAGE_PRESETS[0].packageType,
              loaded
            )
      )
    })

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      active = false
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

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

  const activePreset = PACKAGE_PRESETS[presetIdx] ?? PACKAGE_PRESETS[0]

  const handlePackageChange = (nextIdx: number): void => {
    setPresetIdx(nextIdx)
    const nextPreset = PACKAGE_PRESETS[nextIdx] ?? PACKAGE_PRESETS[0]
    setEndDate(calculatePackageEndDate(nextPreset.packageType, startDate) ?? '')
    setPayment((prev) =>
      recalculatePaymentForPackageChange(prev, nextPreset.packageType, prices)
    )
  }

  const handleStartDateChange = (nextStart: string): void => {
    setStartDate(nextStart)
    setEndDate(calculatePackageEndDate(activePreset.packageType, nextStart) ?? '')
  }

  const resetForm = (): void => {
    const today = getVnTodayDateString()
    setFullName('')
    setPhone('')
    setDob('')
    setNotes('')
    setPresetIdx(0)
    setStartDate(today)
    setEndDate(calculatePackageEndDate(PACKAGE_PRESETS[0].packageType, today) ?? '')
    setCoachName('')
    setPackageNotes('')
    setPayment(createInitialPaymentCollectionState(PACKAGE_PRESETS[0].packageType, prices))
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
        packageType: activePreset.packageType,
        isUnlimited: activePreset.isUnlimited,
        totalSessions: activePreset.totalSessions,
        startDate,
        endDate: endDate || null,
        coachName: coachName || undefined,
        paymentMethod: mapPaymentMethodToPackageNote(payment.paymentMethod),
        packageNotes: combinedPkgNote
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
          packageName: activePreset.packageType
        })
      ) {
        const payRes = await window.hwApi.createPaymentConfirmation({
          memberId: createdMember.id,
          memberCode: createdMember.memberCode,
          memberName: createdMember.fullName,
          memberPhone: createdMember.phone,
          sourceAction: 'register',
          packageId: createdMember.primaryPackage?.id ?? null,
          packageName: activePreset.packageType,
          packageStartDate: startDate,
          packageEndDate: endDate || null,
          coachName: coachName || null,
          originalPrice: payment.originalPrice,
          discountAmount: payment.discountAmount,
          discountReason: payment.discountReason.trim() || null,
          finalAmount: payment.finalAmount,
          paymentMethod: payment.paymentMethod,
          note: payment.note.trim() || packageNotes.trim() || null,
          isFreeTrial: false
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
                  value={presetIdx}
                  onChange={(e) => handlePackageChange(Number(e.target.value))}
                  className="hw-input text-xs font-semibold"
                >
                  {PACKAGE_PRESETS.map((p, idx) => (
                    <option key={p.packageType} value={idx}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[12.5px] text-[#64748B] dark:text-slate-400">
                  {activePreset.isUnlimited
                    ? 'Không giới hạn số buổi trong thời hạn gói.'
                    : `Gói theo buổi: ${activePreset.totalSessions} buổi${activePreset.packageType === 'Challenge' ? ' · tự động đặt hạn 14 ngày' : ' · ngày hết hạn tùy chọn'}.`}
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
                  Ngày hết hạn {activePreset.category === 'sessions' ? '(tùy chọn)' : ''}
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
            packageName={activePreset.packageType}
            sourceAction="register"
            value={payment}
            onChange={setPayment}
            prices={prices}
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
