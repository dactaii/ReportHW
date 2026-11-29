import { useState } from 'react'
import { AlertCircle, Loader2, UserPlus, X } from 'lucide-react'
import {
  getVnTodayDateString,
  PACKAGE_PRESETS,
  SERVICE_TYPES,
  type ServiceType
} from '@shared/checkin-constants'
import type { CoachRecord, MemberWithActivePackage } from '@shared/types'

export function QuickCreateMemberModal({
  open,
  coaches,
  onClose,
  onCreated
}: {
  open: boolean
  coaches: CoachRecord[]
  onClose: () => void
  onCreated: (member: MemberWithActivePackage) => void
}): JSX.Element | null {
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [serviceType, setServiceType] = useState<ServiceType>('MEMBER')
  const [presetIdx, setPresetIdx] = useState(1) // Default: 1 tháng
  const [customPackageType, setCustomPackageType] = useState('')
  const [isUnlimited, setIsUnlimited] = useState(true)
  const [totalSessions, setTotalSessions] = useState<string>('12')
  const [startDate, setStartDate] = useState(getVnTodayDateString())
  const [endDate, setEndDate] = useState('')
  const [coachName, setCoachName] = useState(coaches[0]?.name ?? 'HLV Việt')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const applyPreset = (idx: number): void => {
    setPresetIdx(idx)
    if (idx >= 0 && idx < PACKAGE_PRESETS.length) {
      const p = PACKAGE_PRESETS[idx]
      setIsUnlimited(p.isUnlimited)
      setTotalSessions(p.totalSessions ? String(p.totalSessions) : '')
    }
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    if (!fullName.trim()) {
      setError('Vui lòng nhập họ và tên hội viên.')
      return
    }

    const packageType =
      presetIdx === -1
        ? customPackageType.trim() || 'Gói tùy chỉnh'
        : PACKAGE_PRESETS[presetIdx].packageType

    setSaving(true)
    try {
      const res = await window.hwApi.quickCreateMember({
        fullName: fullName.trim(),
        phone: phone.trim() || undefined,
        dob: dob || undefined,
        serviceType,
        packageType,
        isUnlimited,
        totalSessions: isUnlimited ? null : Number(totalSessions) || 12,
        startDate,
        endDate: endDate || null,
        coachName,
        notes: notes.trim() || undefined
      })

      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể tạo hội viên mới.')
        return
      }

      onCreated(res.data)
      setFullName('')
      setPhone('')
      setDob('')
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
      <div className="hw-card max-h-[90vh] w-full max-w-lg overflow-y-auto p-5">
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
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
              Gói tập ban đầu
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Loại dịch vụ
                </label>
                <select
                  value={serviceType}
                  onChange={(e) => setServiceType(e.target.value as ServiceType)}
                  className="hw-input text-xs"
                >
                  {SERVICE_TYPES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Gói tập
                </label>
                <select
                  value={presetIdx}
                  onChange={(e) => applyPreset(Number(e.target.value))}
                  className="hw-input text-xs"
                >
                  {PACKAGE_PRESETS.map((p, idx) => (
                    <option key={p.packageType} value={idx}>
                      {p.label}
                    </option>
                  ))}
                  <option value={-1}>Gói tùy chỉnh...</option>
                </select>
              </div>

              {presetIdx === -1 && (
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Tên gói tùy chỉnh
                  </label>
                  <input
                    type="text"
                    value={customPackageType}
                    onChange={(e) => setCustomPackageType(e.target.value)}
                    placeholder="VD: 24 buổi PT"
                    className="hw-input text-xs"
                  />
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  id="quick-unlimited"
                  type="checkbox"
                  checked={isUnlimited}
                  onChange={(e) => setIsUnlimited(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#0D6EFD]"
                />
                <label
                  htmlFor="quick-unlimited"
                  className="cursor-pointer font-semibold text-[#1E293B] dark:text-slate-300"
                >
                  Không giới hạn số buổi
                </label>
              </div>

              {!isUnlimited && (
                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Tổng số buổi
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={totalSessions}
                    onChange={(e) => setTotalSessions(e.target.value)}
                    className="hw-input text-xs"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ngày bắt đầu
                </label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="hw-input text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ngày hết hạn (tùy chọn)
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
                  {coaches.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ghi chú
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
