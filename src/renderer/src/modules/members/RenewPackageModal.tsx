import { useEffect, useState } from 'react'
import { AlertCircle, ArrowUpCircle, Loader2, X } from 'lucide-react'
import {
  formatYmdToDmy,
  getVnTodayDateString,
  PACKAGE_PRESETS
} from '@shared/checkin-constants'
import {
  calculatePackageEndDate,
  calculateRenewalStartDate,
  isChallengePackageType,
  PAYMENT_METHODS,
  type PaymentMethod
} from '@shared/member-helpers'
import type { CoachRecord, MemberPackageRecord, MemberSummaryItem } from '@shared/types'

export function RenewPackageModal({
  open,
  member,
  coaches,
  onClose,
  onRenewed
}: {
  open: boolean
  member: MemberSummaryItem | null
  coaches: CoachRecord[]
  onClose: () => void
  onRenewed: (pkg: MemberPackageRecord) => void
}): JSX.Element | null {
  const currentPkg = member?.primaryPackage ?? null
  const isUpgradingFromChallenge = Boolean(
    currentPkg && isChallengePackageType(currentPkg.packageType)
  )

  const [presetIdx, setPresetIdx] = useState(0)
  const [startDate, setStartDate] = useState(getVnTodayDateString())
  const [endDate, setEndDate] = useState('')
  const [coachName, setCoachName] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Chuyển khoản QR')
  const [promoNote, setPromoNote] = useState('')
  const [replacePrevious, setReplacePrevious] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !member) return
    const today = getVnTodayDateString()
    const pkg = member.primaryPackage
    const upgradingChallenge = Boolean(pkg && isChallengePackageType(pkg.packageType))

    // Default to 3 tháng when upgrading from Challenge, or match current package if official
    let defaultIdx = 0
    if (upgradingChallenge) {
      const threeMonthIdx = PACKAGE_PRESETS.findIndex((p) => p.packageType === '3 tháng')
      defaultIdx = threeMonthIdx >= 0 ? threeMonthIdx : 0
    } else if (pkg) {
      const matchedIdx = PACKAGE_PRESETS.findIndex((p) => p.packageType === pkg.packageType)
      defaultIdx = matchedIdx >= 0 ? matchedIdx : 0
    }

    const nextStart = calculateRenewalStartDate(pkg, today)
    const nextEnd =
      calculatePackageEndDate(PACKAGE_PRESETS[defaultIdx].packageType, nextStart) ?? ''

    setPresetIdx(defaultIdx)
    setStartDate(nextStart)
    setEndDate(nextEnd)
    setCoachName('') // Always default empty per gym rule
    setPaymentMethod('Chuyển khoản QR')
    setPromoNote('')
    setReplacePrevious(
      Boolean(pkg && upgradingChallenge && pkg.status === 'Đang hoạt động')
    )
    setError(null)
  }, [open, member])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open || !member) return null

  const activePreset = PACKAGE_PRESETS[presetIdx] ?? PACKAGE_PRESETS[0]

  const handlePackageChange = (nextIdx: number): void => {
    setPresetIdx(nextIdx)
    const nextPreset = PACKAGE_PRESETS[nextIdx] ?? PACKAGE_PRESETS[0]
    setEndDate(calculatePackageEndDate(nextPreset.packageType, startDate) ?? '')
  }

  const handleStartDateChange = (nextStart: string): void => {
    setStartDate(nextStart)
    setEndDate(calculatePackageEndDate(activePreset.packageType, nextStart) ?? '')
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const res = await window.hwApi.renewOrUpgradePackage({
        memberId: member.id,
        previousPackageId: currentPkg?.id ?? null,
        replacePrevious: Boolean(currentPkg && replacePrevious),
        packageType: activePreset.packageType,
        isUnlimited: activePreset.isUnlimited,
        totalSessions: activePreset.totalSessions,
        startDate,
        endDate: endDate || null,
        coachName: coachName || undefined,
        paymentMethod,
        promoNote: promoNote.trim() || undefined
      })

      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể lưu gói gia hạn / nâng cấp.')
        return
      }

      onRenewed(res.data)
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
      <div className="hw-card max-h-[92vh] w-full max-w-lg overflow-y-auto p-5">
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Gói mới <span className="text-rose-500">*</span>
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
                Hình thức thanh toán
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="hw-input text-xs"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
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
                  <span>Xác nhận gia hạn / nâng cấp</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
