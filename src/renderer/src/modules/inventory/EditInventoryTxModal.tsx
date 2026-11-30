import { useEffect, useState } from 'react'
import { Loader2, Pencil, Save, X } from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import {
  INVENTORY_PAYMENT_METHODS,
  type InventoryPaymentMethod,
  type InventoryTxType
} from '@shared/inventory-helpers'
import type {
  InventoryProductRecord,
  InventoryTransactionRecord,
  UpdateInventoryTransactionPayload
} from '@shared/types'

export function EditInventoryTxModal({
  tx,
  products,
  saving,
  onClose,
  onSave
}: {
  tx: InventoryTransactionRecord | null
  products: InventoryProductRecord[]
  saving: boolean
  onClose: () => void
  onSave: (id: string, patch: UpdateInventoryTransactionPayload) => Promise<boolean>
}): JSX.Element | null {
  const [txDate, setTxDate] = useState('')
  const [productId, setProductId] = useState('')
  const [txType, setTxType] = useState<InventoryTxType>('Bán hàng')
  const [quantity, setQuantity] = useState('1')
  const [unitPrice, setUnitPrice] = useState('0')
  const [paymentMethod, setPaymentMethod] = useState<InventoryPaymentMethod>('Tiền mặt')
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!tx) return
    setTxDate(tx.txDate)
    setProductId(tx.productId)
    setTxType(tx.txType)
    setQuantity(String(tx.quantity))
    setUnitPrice(String(tx.unitPrice))
    setPaymentMethod(tx.paymentMethod)
    setNotes(tx.notes ?? '')
  }, [tx])

  if (!tx) return null

  const selectedProduct = products.find((p) => p.id === productId)
  const effectiveUnitPrice =
    txType === 'Bán hàng' && paymentMethod === 'Miễn phí'
      ? 0
      : Math.max(0, Math.round(Number(unitPrice) || 0))
  const totalPreview =
    txType === 'Điều chỉnh' ? 0 : Math.abs(Math.round(Number(quantity) || 0)) * effectiveUnitPrice

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const ok = await onSave(tx.id, {
      txDate,
      productId,
      txType,
      quantity: Math.round(Number(quantity) || 0),
      unitPrice: effectiveUnitPrice,
      paymentMethod,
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
              Chỉnh sửa giao dịch kho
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Ngày giao dịch
              </label>
              <input
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="hw-input"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Sản phẩm
              </label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="hw-input"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Số lượng ({txType === 'Nhập hàng' ? selectedProduct?.importUnitLabel : selectedProduct?.unitLabel})
              </label>
              <input
                type="number"
                required
                min={txType === 'Điều chỉnh' ? undefined : 1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="hw-input font-mono font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Đơn giá (VNĐ)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                disabled={txType === 'Điều chỉnh' || (txType === 'Bán hàng' && paymentMethod === 'Miễn phí')}
                value={effectiveUnitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="hw-input font-mono font-bold tabular-nums disabled:opacity-50"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#475569] dark:text-slate-300">
                Thanh toán
              </label>
              <select
                value={paymentMethod}
                disabled={txType === 'Điều chỉnh'}
                onChange={(e) => {
                  const next = e.target.value as InventoryPaymentMethod
                  setPaymentMethod(next)
                  if (next === 'Miễn phí') setUnitPrice('0')
                }}
                className="hw-input"
              >
                {INVENTORY_PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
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
              placeholder="Ghi chú giao dịch..."
              className="hw-input"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl bg-[#F8FAFC] px-3.5 py-2.5 text-xs dark:bg-slate-950">
            <span className="font-semibold text-[#64748B] dark:text-slate-400">Thành tiền dự kiến</span>
            <span className="font-mono text-sm font-extrabold text-[#0D6EFD] tabular-nums dark:text-sky-400">
              {formatVnd(totalPreview)}
            </span>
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
