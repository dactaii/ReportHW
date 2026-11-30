import { useEffect, useState } from 'react'
import { AlertCircle, Loader2, PauseCircle, PlayCircle, X } from 'lucide-react'
import { formatYmdToDmy } from '@shared/checkin-constants'
import { calculatePausedEndDate } from '@shared/member-helpers'
import type { MemberPackageRecord, MemberSummaryItem } from '@shared/types'

const PAUSE_PRESETS = [7, 14, 30] as const

export function PausePackageModal({
  open,
  member,
  onClose,
  onUpdated
}: {
  open: boolean
  member: MemberSummaryItem | null
  onClose: () => void
  onUpdated: (pkg: MemberPackageRecord) => void
}): JSX.Element | null {
  const pkg = member?.primaryPackage ?? null
  const isCurrentlyPaused = pkg?.status === 'Bảo lưu'

  const [pauseDays, setPauseDays] = useState<number>(14)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setPauseDays(14)
    setReason('')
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

  if (!open || !member || !pkg) return null

  const previewEndDate = calculatePausedEndDate(pkg.endDate, pauseDays)

  const handleResume = async (): Promise<void> => {
    setError(null)
    setSaving(true)
    try {
      const res = await window.hwApi.pauseOrResumePackage({
        packageId: pkg.id,
        action: 'resume'
      })
      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể kích hoạt lại gói.')
        return
      }
      onUpdated(res.data)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  const handlePauseSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setError(null)
    if (!Number.isFinite(pauseDays) || pauseDays <= 0) {
      setError('Vui lòng nhập số ngày bảo lưu lớn hơn 0.')
      return
    }

    setSaving(true)
    try {
      const res = await window.hwApi.pauseOrResumePackage({
        packageId: pkg.id,
        action: 'pause',
        pauseDays: Math.floor(pauseDays),
        reason: reason.trim() || undefined
      })
      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể bảo lưu gói tập.')
        return
      }
      onUpdated(res.data)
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
      <div className="hw-card max-h-[90vh] w-full max-w-md overflow-y-auto p-5">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
              {isCurrentlyPaused ? (
                <PlayCircle className="h-4 w-4" />
              ) : (
                <PauseCircle className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                {isCurrentlyPaused ? 'Mở lại / Quản lý bảo lưu' : 'Bảo lưu gói tập'}
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                <span className="font-mono font-bold text-[#0D6EFD] dark:text-sky-400">
                  {member.memberCode}
                </span>{' '}
                — {member.fullName} ({pkg.packageType})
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

        {/* Current Expiry & Accumulated Pause Days */}
        <div className="mt-3.5 grid grid-cols-2 gap-2.5 rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] p-3 text-xs dark:border-slate-700 dark:bg-slate-950/70">
          <div>
            <p className="text-[10.5px] font-medium text-[#64748B] dark:text-slate-400">
              Ngày hết hạn hiện tại
            </p>
            <p className="mt-0.5 font-bold text-[#1E293B] dark:text-slate-100">
              {pkg.endDate ? formatYmdToDmy(pkg.endDate) : 'Không giới hạn'}
            </p>
          </div>
          <div>
            <p className="text-[10.5px] font-medium text-[#64748B] dark:text-slate-400">
              Tổng ngày đã bảo lưu
            </p>
            <p className="mt-0.5 font-bold text-blue-600 dark:text-blue-400">
              {pkg.pauseDays} ngày
            </p>
          </div>
        </div>

        {/* Prominent Resume Button when already Paused */}
        {isCurrentlyPaused && (
          <div className="mt-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900/60 dark:bg-emerald-950/30">
            <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
              Gói tập hiện đang ở trạng thái <strong>Bảo lưu</strong>.
            </p>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleResume()}
              className="hw-btn-emerald mt-2.5 w-full py-2 text-xs"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <PlayCircle className="h-4 w-4" />
              )}
              <span>Kích hoạt lại gói ngay</span>
            </button>
          </div>
        )}

        <form onSubmit={(e) => void handlePauseSubmit(e)} className="mt-4 space-y-3.5 text-xs">
          <div>
            <label className="mb-1.5 block font-semibold text-[#1E293B] dark:text-slate-300">
              {isCurrentlyPaused ? 'Hoặc cộng thêm ngày bảo lưu' : 'Số ngày bảo lưu'}
            </label>
            <div className="mb-2 flex items-center gap-2">
              {PAUSE_PRESETS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setPauseDays(days)}
                  className={`flex-1 rounded-xl border py-1.5 text-xs font-bold transition-colors ${
                    pauseDays === days
                      ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-300'
                      : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  +{days} ngày
                </button>
              ))}
            </div>
            <input
              type="number"
              min={1}
              max={365}
              required
              value={pauseDays}
              onChange={(e) => setPauseDays(Math.max(1, Number(e.target.value) || 0))}
              className="hw-input text-xs font-semibold"
              placeholder="Nhập số ngày tùy chọn..."
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
              Lý do bảo lưu
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="VD: Đi công tác, chấn thương, nghỉ lễ..."
              className="hw-input text-xs"
            />
          </div>

          {/* Live Preview Banner */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            {previewEndDate ? (
              <p>
                Ngày hết hạn mới sau bảo lưu:{' '}
                <strong className="font-mono">{formatYmdToDmy(previewEndDate)}</strong>{' '}
                <span className="font-semibold text-blue-700 dark:text-blue-300">
                  (+{Math.max(0, Math.floor(pauseDays))} ngày)
                </span>
              </p>
            ) : (
              <p>
                Gói không có ngày hết hạn cố định — hệ thống vẫn ghi nhận{' '}
                <strong>+{Math.max(0, Math.floor(pauseDays))} ngày bảo lưu</strong> và chuyển trạng
                thái sang Bảo lưu.
              </p>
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
              Đóng
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary text-xs">
              {saving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang lưu...</span>
                </>
              ) : (
                <>
                  <PauseCircle className="h-3.5 w-3.5" />
                  <span>{isCurrentlyPaused ? 'Cộng thêm ngày bảo lưu' : 'Xác nhận bảo lưu'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
