import { useEffect, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Loader2, ShieldAlert, X } from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
import { computeStocktakeStatus, type ProductStockSummary } from '@shared/inventory-helpers'
import type { CreateBatchStocktakePayload, InventoryProductRecord } from '@shared/types'

export function BatchStocktakeModal({
  open,
  waterSummaries,
  defaultCheckerName,
  isAdmin,
  submitting,
  onClose,
  onSubmit
}: {
  open: boolean
  waterSummaries: ProductStockSummary<InventoryProductRecord>[]
  defaultCheckerName: string
  isAdmin: boolean
  submitting: boolean
  onClose: () => void
  onSubmit: (payload: CreateBatchStocktakePayload) => Promise<boolean>
}): JSX.Element | null {
  const [checkDate, setCheckDate] = useState(getVnTodayDateString())
  const [checkerName, setCheckerName] = useState(defaultCheckerName)
  const [applyBookAdjustment, setApplyBookAdjustment] = useState(false)
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [notes, setNotes] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!open) return
    setCheckDate(getVnTodayDateString())
    setCheckerName(defaultCheckerName)
    setApplyBookAdjustment(false)
    const initCounts: Record<string, string> = {}
    const initNotes: Record<string, string> = {}
    for (const s of waterSummaries) {
      initCounts[s.product.id] = String(Math.max(0, s.bookStock))
      initNotes[s.product.id] = ''
    }
    setCounts(initCounts)
    setNotes(initNotes)
  }, [open, waterSummaries, defaultCheckerName])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const items = waterSummaries
      .filter((s) => counts[s.product.id] !== undefined && counts[s.product.id].trim() !== '')
      .map((s) => ({
        productId: s.product.id,
        actualQty: Math.max(0, Math.round(Number(counts[s.product.id]) || 0)),
        notes: notes[s.product.id]?.trim() || null
      }))
    if (items.length === 0) return

    const ok = await onSubmit({
      checkDate,
      checkerName: checkerName.trim() || defaultCheckerName,
      applyBookAdjustment: isAdmin && applyBookAdjustment,
      items
    })
    if (ok) {
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="hw-card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6ECF5] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-400">
              <ClipboardCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Kiểm kho nước định kỳ (Đếm thực tế)
              </h3>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                Nhập số chai đếm thực tế tại tủ lạnh &amp; kho để đối chiếu với tồn sổ sách
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#475569] dark:text-slate-300">
                  Ngày kiểm kê
                </label>
                <input
                  type="date"
                  required
                  value={checkDate}
                  onChange={(e) => setCheckDate(e.target.value)}
                  className="hw-input"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#475569] dark:text-slate-300">
                  Người kiểm kho
                </label>
                <input
                  type="text"
                  required
                  value={checkerName}
                  onChange={(e) => setCheckerName(e.target.value)}
                  placeholder="Tên nhân sự kiểm..."
                  className="hw-input"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E6ECF5] dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5">Loại nước</th>
                    <th className="px-3 py-2.5 text-right">Tồn sổ sách</th>
                    <th className="w-32 px-3 py-2.5 text-right">Thực tế đếm (chai)</th>
                    <th className="w-36 px-3 py-2.5 text-center">Chênh lệch</th>
                    <th className="px-3 py-2.5">Ghi chú / Nguyên nhân</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
                  {waterSummaries.map((s) => {
                    const rawVal = counts[s.product.id] ?? ''
                    const actual = rawVal.trim() === '' ? s.bookStock : Math.max(0, Math.round(Number(rawVal) || 0))
                    const { diffQty, status } = computeStocktakeStatus(s.bookStock, actual)

                    return (
                      <tr key={s.product.id} className="bg-white dark:bg-slate-900">
                        <td className="px-3 py-2.5 font-semibold text-[#1E293B] dark:text-slate-100">
                          {s.product.name}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-[#475569] tabular-nums dark:text-slate-300">
                          {s.bookStock}
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={rawVal}
                            onChange={(e) =>
                              setCounts((prev) => ({ ...prev, [s.product.id]: e.target.value }))
                            }
                            className="hw-input py-1 text-right font-mono font-bold tabular-nums"
                          />
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span
                            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                              status === 'Khớp kho'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : status === 'Thiếu hàng'
                                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {diffQty > 0 ? `+${diffQty}` : diffQty} · {status}
                          </span>
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={notes[s.product.id] ?? ''}
                            onChange={(e) =>
                              setNotes((prev) => ({ ...prev, [s.product.id]: e.target.value }))
                            }
                            placeholder="VD: Chưa ghi sổ, khách tặng..."
                            className="hw-input py-1 text-xs"
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {isAdmin && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
                <input
                  type="checkbox"
                  checked={applyBookAdjustment}
                  onChange={(e) => setApplyBookAdjustment(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-300 text-[#0D6EFD] focus:ring-[#0D6EFD]"
                />
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    <span>
                      Tự động tạo phiếu điều chỉnh tồn sổ sách theo số đếm thực tế (Chỉ Quản lý)
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                    Nếu bật, hệ thống sẽ tự tạo giao dịch &ldquo;Điều chỉnh&rdquo; cho các loại nước bị lệch để tồn sổ sách khớp 100% với thực tế đếm.
                  </p>
                </div>
              </label>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#E6ECF5] bg-[#F8FAFC] px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
            <button type="button" onClick={onClose} className="hw-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={submitting} className="hw-btn-primary">
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>Lưu biên bản kiểm kho</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
