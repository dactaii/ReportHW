import { useEffect, useState } from 'react'
import { Loader2, Pencil, Save, X } from 'lucide-react'
import type { CashDrawerEntryRecord, UpdateCashDrawerEntryPayload } from '@shared/types'

export function EditCashDrawerModal({
  entry,
  saving,
  onClose,
  onSave
}: {
  entry: CashDrawerEntryRecord | null
  saving: boolean
  onClose: () => void
  onSave: (id: string, patch: UpdateCashDrawerEntryPayload) => Promise<boolean>
}): JSX.Element | null {
  const [entryDate, setEntryDate] = useState('')
  const [description, setDescription] = useState('')
  const [cashIn, setCashIn] = useState('0')
  const [cashOut, setCashOut] = useState('0')
  const [countedCash, setCountedCash] = useState('')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!entry) return
    setEntryDate(entry.entryDate)
    setDescription(entry.description)
    setCashIn(String(entry.cashIn))
    setCashOut(String(entry.cashOut))
    setCountedCash(entry.countedCash !== null ? String(entry.countedCash) : '')
    setNotes(entry.notes ?? '')
  }, [entry])

  if (!entry) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const ok = await onSave(entry.id, {
      entryDate,
      description: description.trim(),
      cashIn: Math.max(0, Math.round(Number(cashIn) || 0)),
      cashOut: Math.max(0, Math.round(Number(cashOut) || 0)),
      countedCash: countedCash.trim() === '' ? null : Math.max(0, Math.round(Number(countedCash) || 0)),
      notes: notes.trim() || null
    })
    if (ok) onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="hw-card w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6ECF5] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Pencil className="h-4 w-4 text-[#0D6EFD] dark:text-sky-400" />
            <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Chỉnh sửa phiếu Kiểm kê tiền mặt
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-5">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Ngày
              </label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="hw-input"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Nội dung
              </label>
              <input
                type="text"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="hw-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Thu TM (+)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={cashIn}
                onChange={(e) => setCashIn(e.target.value)}
                className="hw-input font-mono font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-rose-700 dark:text-rose-400">
                Chi / Rút TM (-)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={cashOut}
                onChange={(e) => setCashOut(e.target.value)}
                className="hw-input font-mono font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#0D6EFD] dark:text-sky-400">
                Tiền đếm thực tế
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                placeholder="Để trống nếu không đếm"
                className="hw-input font-mono font-bold tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
              Ghi chú
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="hw-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="hw-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Lưu thay đổi</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
