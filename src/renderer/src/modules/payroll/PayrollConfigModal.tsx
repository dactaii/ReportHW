import { useEffect, useState } from 'react'
import { Lock, Save, Settings2, Unlock, X } from 'lucide-react'
import type { PayrollMonthConfig } from '@shared/payroll-helpers'
import type { UpsertPayrollMonthConfigPayload } from '@shared/types'

export function PayrollConfigModal({
  open,
  config,
  saving,
  onClose,
  onSave
}: {
  open: boolean
  config: PayrollMonthConfig
  saving: boolean
  onClose: () => void
  onSave: (payload: UpsertPayrollMonthConfigPayload) => Promise<void>
}): JSX.Element | null {
  const [standardWorkdays, setStandardWorkdays] = useState(String(config.standardWorkdays))
  const [ot1Rate, setOt1Rate] = useState(String(config.ot1Rate))
  const [tc1Rate, setTc1Rate] = useState(String(config.tc1Rate))
  const [tc2Rate, setTc2Rate] = useState(String(config.tc2Rate))
  const [holidayMultiplier, setHolidayMultiplier] = useState(String(config.holidayMultiplier))
  const [isLocked, setIsLocked] = useState(config.isLocked)

  useEffect(() => {
    if (!open) return
    setStandardWorkdays(String(config.standardWorkdays))
    setOt1Rate(String(config.ot1Rate))
    setTc1Rate(String(config.tc1Rate))
    setTc2Rate(String(config.tc2Rate))
    setHolidayMultiplier(String(config.holidayMultiplier))
    setIsLocked(config.isLocked)
  }, [config, open])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    await onSave({
      yearMonth: config.yearMonth,
      standardWorkdays: Math.max(1, Number(standardWorkdays) || 26),
      ot1Rate: Math.max(0, Number(ot1Rate) || 0),
      tc1Rate: Math.max(0, Number(tc1Rate) || 0),
      tc2Rate: Math.max(0, Number(tc2Rate) || 0),
      holidayMultiplier: Math.max(0, Number(holidayMultiplier) || 0),
      isLocked
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="hw-card w-full max-w-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Settings2 className="h-4.5 w-4.5 text-[#1677FF] dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Cài đặt định mức lương — Tháng {config.yearMonth}
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Áp dụng riêng cho kỳ lương tháng này, không làm thay đổi các tháng trước.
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Ngày công chuẩn (ngày/tháng)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                step={1}
                value={standardWorkdays}
                onChange={(e) => setStandardWorkdays(e.target.value)}
                className="hw-input tabular-nums"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Hệ số OT ngày Lễ (× lương ngày)
              </label>
              <input
                type="number"
                min={0}
                max={10}
                step={0.1}
                value={holidayMultiplier}
                onChange={(e) => setHolidayMultiplier(e.target.value)}
                className="hw-input tabular-nums"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Đơn giá OT1 (VNĐ/lần)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={ot1Rate}
                onChange={(e) => setOt1Rate(e.target.value)}
                className="hw-input tabular-nums"
                required
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Đơn giá TC1 (VNĐ/ca)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={tc1Rate}
                onChange={(e) => setTc1Rate(e.target.value)}
                className="hw-input tabular-nums"
                required
              />
            </div>

            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#475569] dark:text-slate-300">
                Đơn giá TC2 (VNĐ/ca)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={tc2Rate}
                onChange={(e) => setTc2Rate(e.target.value)}
                className="hw-input tabular-nums"
                required
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center gap-2.5">
              {isLocked ? (
                <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              ) : (
                <Unlock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              )}
              <div>
                <p className="text-xs font-bold text-[#1E293B] dark:text-slate-100">
                  Khóa bảng chấm công tháng {config.yearMonth}
                </p>
                <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                  Ngăn vô tình bấm sửa các ô công sau khi đã chốt &amp; chi trả lương.
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={isLocked}
              onChange={(e) => setIsLocked(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-[#1677FF]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
            <button type="button" onClick={onClose} className="hw-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary">
              <Save className="h-4 w-4" />
              {saving ? 'Đang lưu...' : 'Lưu định mức'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
