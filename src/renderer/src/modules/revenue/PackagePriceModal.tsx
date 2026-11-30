import { useEffect, useState } from 'react'
import { Check, Loader2, Tag, X } from 'lucide-react'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type { PackagePriceRecord, UpdatePackagePricePayload } from '@shared/types'

interface EditablePriceRow {
  id: string
  packageType: string
  listedPrice: string
  totalSessions: string
  defaultDurationDays: string
}

export function PackagePriceModal({
  open,
  prices,
  onClose,
  onSaveRow
}: {
  open: boolean
  prices: PackagePriceRecord[]
  onClose: () => void
  onSaveRow: (payload: UpdatePackagePricePayload) => Promise<void>
}): JSX.Element | null {
  const [rows, setRows] = useState<EditablePriceRow[]>([])
  const [savingId, setSavingId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setRows(
      prices.map((p) => ({
        id: p.id,
        packageType: p.packageType,
        listedPrice: String(p.listedPrice),
        totalSessions: p.totalSessions !== null ? String(p.totalSessions) : '',
        defaultDurationDays:
          p.defaultDurationDays !== null ? String(p.defaultDurationDays) : ''
      }))
    )
  }, [open, prices])

  if (!open) return null

  const updateRowField = (id: string, field: keyof EditablePriceRow, value: string): void => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)))
  }

  const handleSave = async (row: EditablePriceRow): Promise<void> => {
    setSavingId(row.id)
    try {
      await onSaveRow({
        id: row.id,
        listedPrice: Math.max(0, Math.round(Number(row.listedPrice) || 0)),
        totalSessions:
          row.totalSessions.trim() === ''
            ? null
            : Math.max(0, Math.round(Number(row.totalSessions) || 0)),
        defaultDurationDays:
          row.defaultDurationDays.trim() === ''
            ? null
            : Math.max(0, Math.round(Number(row.defaultDurationDays) || 0))
      })
    } finally {
      setSavingId(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
            <div>
              <h2 className="text-base font-bold text-[#1E293B] dark:text-slate-100">
                Bảng giá 7 gói tập chính thức (MEMBER)
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Đơn giá niêm yết tự động điền khi tạo đơn doanh thu mới
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#EEF2F7] text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3">Gói tập</th>
                <th className="px-2 py-2">Giá niêm yết (VNĐ)</th>
                <th className="px-2 py-2">Số buổi</th>
                <th className="px-2 py-2">Thời hạn (ngày)</th>
                <th className="py-2 pl-2 text-right">Lưu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap py-2.5 pr-3">
                    <div className="font-bold text-[#1E293B] dark:text-slate-100">
                      {r.packageType}
                    </div>
                    <div className="text-[11px] tabular-nums text-[#64748B]">
                      {formatRevenueVnd(Number(r.listedPrice) || 0)}
                    </div>
                  </td>
                  <td className="px-2 py-2.5">
                    <input
                      type="number"
                      min={0}
                      step={100000}
                      value={r.listedPrice}
                      onChange={(e) => updateRowField(r.id, 'listedPrice', e.target.value)}
                      className="hw-input py-1.5 text-xs font-semibold tabular-nums"
                    />
                  </td>
                  <td className="w-24 px-2 py-2.5">
                    <input
                      type="number"
                      min={0}
                      placeholder="Không GH"
                      value={r.totalSessions}
                      onChange={(e) => updateRowField(r.id, 'totalSessions', e.target.value)}
                      className="hw-input py-1.5 text-xs tabular-nums"
                    />
                  </td>
                  <td className="w-28 px-2 py-2.5">
                    <input
                      type="number"
                      min={0}
                      placeholder="Theo buổi"
                      value={r.defaultDurationDays}
                      onChange={(e) => updateRowField(r.id, 'defaultDurationDays', e.target.value)}
                      className="hw-input py-1.5 text-xs tabular-nums"
                    />
                  </td>
                  <td className="whitespace-nowrap py-2.5 pl-2 text-right">
                    <button
                      type="button"
                      disabled={savingId === r.id}
                      onClick={() => void handleSave(r)}
                      className="hw-btn-primary px-2.5 py-1.5 text-xs"
                    >
                      {savingId === r.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      Lưu
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end border-t border-[#EEF2F7] px-5 py-3 dark:border-slate-800">
          <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
            Đóng
          </button>
        </div>
      </div>
    </div>
  )
}
