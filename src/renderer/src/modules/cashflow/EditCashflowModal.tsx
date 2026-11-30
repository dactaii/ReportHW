import { useEffect, useState } from 'react'
import { Loader2, Save, X } from 'lucide-react'
import {
  formatVndNumber,
  getCategoriesForType,
  inferCategoryFromDescription,
  parseVndInput,
  PAYMENT_SOURCES,
  type CashflowEntryType
} from '@shared/cashflow-helpers'
import type { CashflowEntryRecord, UpdateCashflowEntryPayload } from '@shared/types'

export function EditCashflowModal({
  entry,
  saving,
  onClose,
  onSave
}: {
  entry: CashflowEntryRecord | null
  saving: boolean
  onClose: () => void
  onSave: (id: string, patch: UpdateCashflowEntryPayload) => Promise<boolean>
}): JSX.Element | null {
  const [entryDate, setEntryDate] = useState('')
  const [entryType, setEntryType] = useState<CashflowEntryType>('Chi')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [paymentSource, setPaymentSource] = useState('Tiền mặt')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!entry) return
    setEntryDate(entry.entryDate)
    setEntryType(entry.entryType)
    setDescription(entry.description)
    setCategory(entry.category)
    setAmountInput(formatVndNumber(entry.amount))
    setPaymentSource(entry.paymentSource || 'Tiền mặt')
    setNotes(entry.notes ?? '')
  }, [entry])

  useEffect(() => {
    if (!entry) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [entry, onClose])

  if (!entry) return null

  const categories = getCategoriesForType(entryType)
  const categoryOptions = categories.includes(category)
    ? categories
    : [category, ...categories]

  const parsedAmount = parseVndInput(amountInput)
  const canSubmit =
    !saving &&
    Boolean(entryDate) &&
    description.trim().length > 0 &&
    parsedAmount !== null &&
    parsedAmount > 0

  const handleTypeChange = (nextType: CashflowEntryType): void => {
    setEntryType(nextType)
    const nextCats = getCategoriesForType(nextType)
    if (!nextCats.includes(category)) {
      setCategory(inferCategoryFromDescription(nextType, description))
    }
  }

  const handleAmountChange = (raw: string): void => {
    const digitsOnly = raw.replace(/\D/g, '')
    if (!digitsOnly) {
      setAmountInput('')
      return
    }
    const num = Number(digitsOnly)
    if (Number.isFinite(num)) {
      setAmountInput(formatVndNumber(num))
    }
  }

  const handleSubmit = async (): Promise<void> => {
    if (!canSubmit || !parsedAmount) return
    const ok = await onSave(entry.id, {
      entryDate,
      entryType,
      description: description.trim(),
      category,
      amount: parsedAmount,
      paymentSource,
      notes: notes.trim() || null
    })
    if (ok) {
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="hw-card w-full max-w-lg overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Chỉnh sửa phiếu Thu / Chi
            </h2>
            <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
              Cập nhật thông tin giao dịch trên sổ quỹ Supabase
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Loại phiếu
              </label>
              <div className="grid grid-cols-2 rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => handleTypeChange('Chi')}
                  className={`rounded-lg py-1.5 font-bold transition-all ${
                    entryType === 'Chi'
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
                  }`}
                >
                  Chi
                </button>
                <button
                  type="button"
                  onClick={() => handleTypeChange('Thu')}
                  className={`rounded-lg py-1.5 font-bold transition-all ${
                    entryType === 'Thu'
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
                  }`}
                >
                  Thu
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Ngày giao dịch
              </label>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="hw-input font-mono"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Nội dung <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="hw-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Số tiền (VNĐ) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  inputMode="numeric"
                  value={amountInput}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  className={`hw-input pr-7 text-right font-mono font-bold tabular-nums ${
                    entryType === 'Thu'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 font-semibold text-slate-400">
                  ₫
                </span>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
                Danh mục
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="hw-input"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Nguồn tiền
            </label>
            <select
              value={paymentSource}
              onChange={(e) => setPaymentSource(e.target.value)}
              className="hw-input"
            >
              {PAYMENT_SOURCES.map((src) => (
                <option key={src} value={src}>
                  {src}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-[#475569] dark:text-slate-300">
              Ghi chú
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú thêm (tùy chọn)..."
              className="hw-input resize-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F7] bg-[#F8FAFC] px-5 py-3 dark:border-slate-800 dark:bg-slate-900/80">
          <button type="button" onClick={onClose} className="hw-btn-secondary">
            Hủy
          </button>
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
            className="hw-btn-primary"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span>Lưu thay đổi</span>
          </button>
        </div>
      </div>
    </div>
  )
}
