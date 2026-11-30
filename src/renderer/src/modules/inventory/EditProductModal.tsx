import { useEffect, useState } from 'react'
import { Loader2, Save, SlidersHorizontal, X } from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import type { InventoryProductRecord, UpdateInventoryProductAdminPayload } from '@shared/types'

export function EditProductModal({
  product,
  saving,
  onClose,
  onSave
}: {
  product: InventoryProductRecord | null
  saving: boolean
  onClose: () => void
  onSave: (productId: string, patch: UpdateInventoryProductAdminPayload) => Promise<boolean>
}): JSX.Element | null {
  const [costPrice, setCostPrice] = useState('')
  const [sellPrice, setSellPrice] = useState('')
  const [openingStock, setOpeningStock] = useState('')
  const [lowStockThreshold, setLowStockThreshold] = useState('')

  useEffect(() => {
    if (!product) return
    setCostPrice(String(product.costPrice))
    setSellPrice(String(product.sellPrice))
    setOpeningStock(String(product.openingStock))
    setLowStockThreshold(String(product.lowStockThreshold))
  }, [product])

  if (!product) return null

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const ok = await onSave(product.id, {
      costPrice: Math.max(0, Math.round(Number(costPrice) || 0)),
      sellPrice: Math.max(0, Math.round(Number(sellPrice) || 0)),
      openingStock: Math.round(Number(openingStock) || 0),
      lowStockThreshold: Math.max(0, Math.round(Number(lowStockThreshold) || 0))
    })
    if (ok) onClose()
  }

  const unitCostPreview =
    product.unitsPerCase > 1
      ? Math.round((Number(costPrice) || 0) / product.unitsPerCase)
      : Math.round(Number(costPrice) || 0)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="hw-card w-full max-w-md overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6ECF5] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-[#0D6EFD] dark:text-sky-400" />
            <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Cấu hình giá &amp; tồn đầu — {product.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 p-5">
          <div>
            <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
              Giá nhập / {product.importUnitLabel} (VNĐ)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              required
              value={costPrice}
              onChange={(e) => setCostPrice(e.target.value)}
              className="hw-input font-mono font-bold tabular-nums"
            />
            {product.unitsPerCase > 1 && (
              <p className="mt-1 text-[12.5px] text-[#64748B] dark:text-slate-400">
                Quy cách {product.unitsPerCase} {product.unitLabel}/{product.importUnitLabel} → Giá vốn/
                {product.unitLabel}: <strong className="font-mono">{formatVnd(unitCostPreview)}</strong>
              </p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
              Giá bán lẻ mặc định / {product.unitLabel} (VNĐ)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              required
              value={sellPrice}
              onChange={(e) => setSellPrice(e.target.value)}
              className="hw-input font-mono font-bold tabular-nums"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Tồn đầu kỳ ({product.unitLabel})
              </label>
              <input
                type="number"
                step={1}
                required
                value={openingStock}
                onChange={(e) => setOpeningStock(e.target.value)}
                className="hw-input font-mono font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Cảnh báo tồn thấp (≤)
              </label>
              <input
                type="number"
                min={0}
                step={1}
                required
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="hw-input font-mono font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="hw-btn-secondary">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="hw-btn-primary">
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              <span>Lưu cấu hình</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
