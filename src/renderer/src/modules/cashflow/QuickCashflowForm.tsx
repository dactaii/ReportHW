import { useEffect, useRef, useState } from 'react'
import { Loader2, Plus, Sparkles } from 'lucide-react'
import {
  formatVndNumber,
  getCategoriesForType,
  inferCategoryFromDescription,
  parseVndInput,
  PAYMENT_SOURCES,
  QUICK_CASHFLOW_PRESETS,
  type CashflowEntryType,
  type QuickCashflowPreset
} from '@shared/cashflow-helpers'
import { getVnTodayDateString } from '@shared/checkin-constants'
import { getModifierKeyLabel } from '@shared/platform'
import type { CreateCashflowEntryPayload } from '@shared/types'

const MOD_KEY = getModifierKeyLabel()

export function QuickCashflowForm({
  defaultDate,
  submitting,
  focusTrigger,
  onSubmit
}: {
  defaultDate?: string
  submitting: boolean
  focusTrigger: number
  onSubmit: (payload: CreateCashflowEntryPayload) => Promise<boolean>
}): JSX.Element {
  const [entryType, setEntryType] = useState<CashflowEntryType>('Chi')
  const [entryDate, setEntryDate] = useState(defaultDate || getVnTodayDateString())
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<string>('Chi khác')
  const [categoryManual, setCategoryManual] = useState(false)
  const [amountInput, setAmountInput] = useState('')
  const [paymentSource, setPaymentSource] = useState<string>('Tiền mặt')
  const [notes, setNotes] = useState('')

  const descInputRef = useRef<HTMLInputElement | null>(null)
  const amountInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (defaultDate) {
      setEntryDate(defaultDate)
    }
  }, [defaultDate])

  useEffect(() => {
    if (focusTrigger > 0) {
      descInputRef.current?.focus()
    }
  }, [focusTrigger])

  const categories = getCategoriesForType(entryType)

  const handleTypeChange = (nextType: CashflowEntryType): void => {
    setEntryType(nextType)
    const nextCategories = getCategoriesForType(nextType)
    if (!nextCategories.includes(category)) {
      const inferred = description.trim()
        ? inferCategoryFromDescription(nextType, description)
        : nextCategories[0]
      setCategory(inferred)
      setCategoryManual(false)
    }
  }

  const handleDescriptionChange = (value: string): void => {
    setDescription(value)
    if (!categoryManual) {
      setCategory(inferCategoryFromDescription(entryType, value))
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

  const applyPreset = (preset: QuickCashflowPreset): void => {
    setEntryType(preset.entryType)
    setDescription(preset.description)
    setCategory(preset.category)
    setCategoryManual(true)
    setPaymentSource(preset.paymentSource)
    setAmountInput(preset.amount ? formatVndNumber(preset.amount) : '')
    if (!preset.amount) {
      setTimeout(() => amountInputRef.current?.focus(), 0)
    } else {
      setTimeout(() => descInputRef.current?.focus(), 0)
    }
  }

  const parsedAmount = parseVndInput(amountInput)
  const canSubmit =
    !submitting &&
    Boolean(entryDate) &&
    description.trim().length > 0 &&
    parsedAmount !== null &&
    parsedAmount > 0

  const handleSubmit = async (): Promise<void> => {
    if (!canSubmit || !parsedAmount) return
    const ok = await onSubmit({
      entryDate,
      entryType,
      description: description.trim(),
      category,
      amount: parsedAmount,
      paymentSource,
      notes: notes.trim() || null
    })
    if (ok) {
      setDescription('')
      setAmountInput('')
      setNotes('')
      setCategoryManual(false)
      setCategory(entryType === 'Thu' ? 'Doanh thu gói tập' : 'Chi khác')
      descInputRef.current?.focus()
    }
  }

  return (
    <section
      className="hw-card shrink-0 px-4 py-3"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault()
          void handleSubmit()
        }
      }}
    >
      {/* Row 0: Quick-Fill Preset Chips */}
      <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
          <Sparkles className="h-3 w-3 text-[#1677FF] dark:text-sky-400" />
          Nhập nhanh:
        </span>
        {QUICK_CASHFLOW_PRESETS.map((preset) => {
          const isThu = preset.entryType === 'Thu'
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset)}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12.5px] font-semibold transition-colors ${
                isThu
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70'
                  : 'border-rose-200/80 bg-rose-50/70 text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70'
              }`}
            >
              <span>{preset.label}</span>
              {preset.amount !== null && (
                <span className="font-mono text-[12px] opacity-80">
                  {formatVndNumber(preset.amount)}đ
                </span>
              )}
            </button>
          )
        })}
        <span className="ml-auto hidden text-[12px] text-[#64748B] xl:inline dark:text-slate-500">
          Phím tắt lưu nhanh: <kbd className="hw-kbd">{MOD_KEY}</kbd> + <kbd className="hw-kbd">Enter</kbd>
        </span>
      </div>

      {/* Row 1 + 2: Compact 2-row form grid */}
      <div className="grid grid-cols-12 gap-2">
        {/* Segmented Thu / Chi */}
        <div className="col-span-12 sm:col-span-3 lg:col-span-2">
          <label className="mb-1 block text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Loại phiếu
          </label>
          <div className="grid grid-cols-2 rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => handleTypeChange('Chi')}
              className={`rounded-lg py-1 text-xs font-bold transition-all ${
                entryType === 'Chi'
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Chi
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('Thu')}
              className={`rounded-lg py-1 text-xs font-bold transition-all ${
                entryType === 'Thu'
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Thu
            </button>
          </div>
        </div>

        {/* Date */}
        <div className="col-span-6 sm:col-span-3 lg:col-span-2">
          <label className="mb-1 block text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Ngày
          </label>
          <input
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="hw-input font-mono text-xs"
          />
        </div>

        {/* Description */}
        <div className="col-span-12 sm:col-span-6 lg:col-span-4">
          <label className="mb-1 block text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Nội dung <span className="text-rose-500">*</span>
          </label>
          <input
            ref={descInputRef}
            type="text"
            value={description}
            onChange={(e) => handleDescriptionChange(e.target.value)}
            placeholder={
              entryType === 'Thu'
                ? 'VD: Doanh thu gói tập, bán găng, bán nước...'
                : 'VD: Giặt khăn, 3 bình nước, hoàn tiền thử thách...'
            }
            className="hw-input"
          />
        </div>

        {/* Amount */}
        <div className="col-span-6 sm:col-span-4 lg:col-span-2">
          <label className="mb-1 block text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Số tiền (VNĐ) <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <input
              ref={amountInputRef}
              type="text"
              inputMode="numeric"
              value={amountInput}
              onChange={(e) => handleAmountChange(e.target.value)}
              placeholder="0"
              className={`hw-input pr-7 text-right font-mono font-bold tabular-nums ${
                entryType === 'Thu'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            />
            <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[12.5px] font-semibold text-slate-400">
              ₫
            </span>
          </div>
        </div>

        {/* Category */}
        <div className="col-span-6 sm:col-span-4 lg:col-span-2">
          <label className="mb-1 block text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Danh mục
          </label>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              setCategoryManual(true)
            }}
            className="hw-input text-xs"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Payment Source */}
        <div className="col-span-6 sm:col-span-4 lg:col-span-3">
          <label className="mb-1 block text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Nguồn tiền
          </label>
          <select
            value={paymentSource}
            onChange={(e) => setPaymentSource(e.target.value)}
            className="hw-input text-xs"
          >
            {PAYMENT_SOURCES.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>
        </div>

        {/* Notes */}
        <div className="col-span-6 sm:col-span-8 lg:col-span-7">
          <label className="mb-1 block text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Ghi chú (tùy chọn)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Tên học viên hoàn tiền, mã hóa đơn, người nhận..."
            className="hw-input text-xs"
          />
        </div>

        {/* Submit Button */}
        <div className="col-span-12 flex items-end lg:col-span-2">
          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => void handleSubmit()}
            className={`w-full ${entryType === 'Thu' ? 'hw-btn-emerald' : 'hw-btn-primary'} py-1.5`}
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>Lưu phiếu</span>
          </button>
        </div>
      </div>
    </section>
  )
}
