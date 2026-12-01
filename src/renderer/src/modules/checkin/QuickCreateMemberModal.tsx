import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, UserPlus, X } from 'lucide-react'
import {
  computeDefaultPackageEndDate,
  getVnTodayDateString,
  PACKAGE_PRESETS
} from '@shared/checkin-constants'
import { buildPackageActionNote } from '@shared/member-helpers'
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
  onClose,
  onCreated
}: {
  open: boolean
  coaches: CoachRecord[]
  onClose: () => void
  onCreated: (member: MemberWithActivePackage, paymentInfo?: QuickCreatePaymentResult) => void
}): JSX.Element | null {
  const initialStart = getVnTodayDateString()
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [presetIdx, setPresetIdx] = useState(0) // Default: 1 tháng
  const [startDate, setStartDate] = useState(initialStart)
  const [endDate, setEndDate] = useState(() =>
    computeDefaultPackageEndDate(PACKAGE_PRESETS[0].packageType, initialStart)
  )
  const [coachName, setCoachName] = useState('')
  const [notes, setNotes] = useState('')
  const [prices, setPrices] = useState<PackagePriceRecord[]>([])
  const [payment, setPayment] = useState<PaymentCollectionState>(() =>
    createInitialPaymentCollectionState(PACKAGE_PRESETS[0].packageType)
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    const today = getVnTodayDateString()
    setPresetIdx(0)
    setStartDate(today)
    setEndDate(computeDefaultPackageEndDate(PACKAGE_PRESETS[0].packageType, today))
    setPayment(createInitialPaymentCollectionState(PACKAGE_PRESETS[0].packageType))
    setError(null)

    void window.hwApi.listPackagePrices().then((res) => {
      if (!active || !res.success || !res.data) return
      const loadedPrices = res.data
      setPrices(loadedPrices)
      setPayment((prev) =>
        prev.manualFinalOverride
          ? prev
          : recalculatePaymentForPackageChange(
              prev,
              PACKAGE_PRESETS[0].packageType,
              loadedPrices
            )
      )
    })

    return () => {
      active = false
    }
  }, [open])

  if (!open) return null

  const activePreset = PACKAGE_PRESETS[presetIdx] ?? PACKAGE_PRESETS[0]

  const handlePackageChange = (nextIdx: number): void => {
    setPresetIdx(nextIdx)
    const nextPreset = PACKAGE_PRESETS[nextIdx] ?? PACKAGE_PRESETS[0]
    setEndDate(computeDefaultPackageEndDate(nextPreset.packageType, startDate))
    setPayment((prev) =>
      recalculatePaymentForPackageChange(prev, nextPreset.packageType, prices)
    )
  }

  const handleStartDateChange = (nextStart: string): void => {
    setStartDate(nextStart)
    setEndDate(computeDefaultPackageEndDate(activePreset.packageType, nextStart))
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
        packageType: activePreset.packageType,
        isUnlimited: activePreset.isUnlimited,
        totalSessions: activePreset.totalSessions,
        startDate,
        endDate: endDate || null,
        coachName: coachName || undefined,
        notes: notes.trim() || undefined,
        packageNotes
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
          packageName: activePreset.packageType
        })
      ) {
        const payRes = await window.hwApi.createPaymentConfirmation({
          memberId: createdMember.id,
          memberCode: createdMember.memberCode,
          memberName: createdMember.fullName,
          memberPhone: createdMember.phone,
          sourceAction: 'quick_add',
          packageId: createdMember.activePackage?.id ?? null,
          packageName: activePreset.packageType,
          packageStartDate: startDate,
          packageEndDate: endDate || null,
          coachName: coachName || null,
          originalPrice: payment.originalPrice,
          discountAmount: payment.discountAmount,
          discountReason: payment.discountReason.trim() || null,
          finalAmount: payment.finalAmount,
          paymentMethod: payment.paymentMethod,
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
                    : `Gói theo buổi: ${activePreset.totalSessions} buổi${activePreset.packageType === 'Challenge' ? ' (hạn mặc định 14 ngày)' : ''}.`}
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
                  Ngày hết hạn {activePreset.category === 'sessions' ? '(tùy chọn)' : ''}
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
            packageName={activePreset.packageType}
            sourceAction="quick_add"
            value={payment}
            onChange={setPayment}
            prices={prices}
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
