import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import {
  computeBatchOrderPreview,
  type CategoryFinancialKpis,
  type InventoryPaymentMethod,
  type InventoryTxType,
  type ProductStockSummary
} from '@shared/inventory-helpers'
import { canEditInventoryRecord } from '@shared/rbac'
import { getModifierKeyLabel } from '@shared/platform'
import type {
  AuthUserProfile,
  CreateBatchInventoryTxInput,
  InventoryProductRecord,
  InventoryTransactionRecord
} from '@shared/types'

const MOD_KEY = getModifierKeyLabel()

export function WaterTransactionsTab({
  waterSummaries,
  transactions,
  kpis,
  currentUser,
  creating,
  onCreateBatch,
  onEdit,
  onDelete
}: {
  waterSummaries: ProductStockSummary<InventoryProductRecord>[]
  transactions: InventoryTransactionRecord[]
  kpis: CategoryFinancialKpis
  currentUser: AuthUserProfile
  creating: boolean
  onCreateBatch: (payload: CreateBatchInventoryTxInput) => Promise<boolean>
  onEdit: (tx: InventoryTransactionRecord) => void
  onDelete: (tx: InventoryTransactionRecord) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()

  // POS Multi-Select Cart State
  const [txType, setTxType] = useState<'Bán hàng' | 'Nhập hàng'>('Bán hàng')
  const [txDate, setTxDate] = useState<string>(todayStr)
  const [paymentMethod, setPaymentMethod] = useState<InventoryPaymentMethod>('Tiền mặt')
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [customPrices, setCustomPrices] = useState<Record<string, number>>({})
  const [notes, setNotes] = useState<string>('')

  // Ledger Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [filterMonth, setFilterMonth] = useState('')
  const [filterProductId, setFilterProductId] = useState('all')
  const [filterType, setFilterType] = useState<'all' | InventoryTxType>('all')
  const [filterPayment, setFilterPayment] = useState<'all' | InventoryPaymentMethod>('all')

  const waterProducts = useMemo(
    () => waterSummaries.map((s) => s.product),
    [waterSummaries]
  )

  const handleSwitchType = (nextType: 'Bán hàng' | 'Nhập hàng'): void => {
    if (nextType === txType) return
    setTxType(nextType)
    // Safely reset quantities & custom prices when switching between bottles & cases
    setQuantities({})
    setCustomPrices({})
    if (nextType === 'Nhập hàng' && paymentMethod === 'Miễn phí') {
      setPaymentMethod('Tiền mặt')
    }
  }

  const setItemQty = (productId: string, nextQty: number): void => {
    const clean = Math.max(0, Math.round(Number(nextQty) || 0))
    setQuantities((prev) => {
      if (clean === 0) {
        const copy = { ...prev }
        delete copy[productId]
        return copy
      }
      return { ...prev, [productId]: clean }
    })
  }

  const incrementItem = (productId: string, delta: number): void => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[productId] ?? 0) + delta)
      if (next === 0) {
        const copy = { ...prev }
        delete copy[productId]
        return copy
      }
      return { ...prev, [productId]: next }
    })
  }

  const handleResetCart = (): void => {
    setQuantities({})
    setCustomPrices({})
    setNotes('')
  }

  // Live Batch Order Preview
  const orderPreview = useMemo(() => {
    const items = waterProducts.map((p) => ({
      productId: p.id,
      quantity: quantities[p.id] ?? 0,
      unitPrice: customPrices[p.id]
    }))
    return computeBatchOrderPreview(items, txType, paymentMethod, waterProducts)
  }, [waterProducts, quantities, customPrices, txType, paymentMethod])

  const submitBatch = async (): Promise<void> => {
    if (creating || orderPreview.totalQuantity <= 0) return
    const items = orderPreview.lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity,
      unitPrice: customPrices[line.productId]
    }))

    const ok = await onCreateBatch({
      txDate: txDate || todayStr,
      txType,
      paymentMethod,
      notes: notes.trim() || null,
      items
    })

    if (ok) {
      setQuantities({})
      setCustomPrices({})
      setNotes('')
    }
  }

  const filteredTx = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return transactions.filter((tx) => {
      if (filterMonth && !tx.txDate.startsWith(filterMonth)) return false
      if (filterProductId !== 'all' && tx.productId !== filterProductId) return false
      if (filterType !== 'all' && tx.txType !== filterType) return false
      if (filterPayment !== 'all' && tx.paymentMethod !== filterPayment) return false
      if (q) {
        const hay = `${tx.productName} ${tx.notes ?? ''} ${tx.createdByName ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [transactions, searchQuery, filterMonth, filterProductId, filterType, filterPayment])

  const isFreeSale = txType === 'Bán hàng' && paymentMethod === 'Miễn phí'
  const unitWord = txType === 'Nhập hàng' ? 'thùng' : 'chai'

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      {/* 1. 6 Compact Financial KPI Cards */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Tổng Doanh Thu" value={formatVnd(kpis.totalRevenue)} tone="blue" />
        <KpiCard label="DT Tiền Mặt" value={formatVnd(kpis.cashRevenue)} tone="emerald" />
        <KpiCard label="DT Chuyển Khoản" value={formatVnd(kpis.bankRevenue)} tone="indigo" />
        <KpiCard label="Tổng Chi Nhập Hàng" value={formatVnd(kpis.totalImportCost)} tone="rose" />
        <KpiCard
          label="Lợi Nhuận"
          value={formatVnd(kpis.grossProfit, { showSign: true })}
          tone={kpis.grossProfit >= 0 ? 'emerald' : 'rose'}
        />
        <KpiCard
          label="Số Lượt Bán"
          value={`${kpis.salesCount} lượt`}
          subtext={`${kpis.totalUnitsSold} chai (${kpis.freeUnitsCount} chai miễn phí)`}
          tone="slate"
        />
      </div>

      {/* 2. POS-Style Multi-Product Quick Transaction Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitBatch()
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            void submitBatch()
          }
        }}
        className="hw-card shrink-0 space-y-3 p-3.5"
      >
        {/* Row 1: Mode Toggle | Date | Payment Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => handleSwitchType('Bán hàng')}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                  txType === 'Bán hàng'
                    ? 'bg-[#0D6EFD] text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Bán hàng (chai)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchType('Nhập hàng')}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                  txType === 'Nhập hàng'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                Nhập hàng (thùng ×24)
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-[#64748B] dark:text-slate-400">Ngày:</span>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="hw-input w-auto py-1 text-xs"
              />
            </div>
          </div>

          {/* Payment Method Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-[#64748B] dark:text-slate-400">Thanh toán:</span>
            {(
              [
                'Tiền mặt',
                'Chuyển khoản',
                ...(txType === 'Bán hàng' ? ['Miễn phí'] : [])
              ] as InventoryPaymentMethod[]
            ).map((pm) => (
              <button
                key={pm}
                type="button"
                onClick={() => setPaymentMethod(pm)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors ${
                  paymentMethod === pm
                    ? pm === 'Miễn phí'
                      ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-500 dark:bg-sky-950/70 dark:text-sky-300'
                    : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {pm}
              </button>
            ))}
          </div>
        </div>

        {/* Row 2: 4-Card Multi-Product Quick-Tap Grid */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {waterSummaries.map((s) => {
            const qty = quantities[s.product.id] ?? 0
            const selected = qty > 0
            const defaultPrice = txType === 'Nhập hàng' ? s.product.costPrice : s.product.sellPrice
            const currentPrice = isFreeSale
              ? 0
              : customPrices[s.product.id] !== undefined
                ? customPrices[s.product.id]
                : defaultPrice
            const lineSubtotal = qty * currentPrice
            const exceedsStock = txType === 'Bán hàng' && qty > s.bookStock

            const activeCardClass =
              txType === 'Bán hàng'
                ? 'border-[#1677FF] bg-[#F0F7FF]/80 ring-1 ring-[#1677FF]/25 dark:border-sky-500 dark:bg-sky-950/35 dark:ring-sky-500/30'
                : 'border-indigo-500 bg-indigo-50/60 ring-1 ring-indigo-500/25 dark:border-indigo-400 dark:bg-indigo-950/35 dark:ring-indigo-400/30'

            return (
              <div
                key={s.product.id}
                role="button"
                tabIndex={0}
                onClick={() => incrementItem(s.product.id, 1)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    incrementItem(s.product.id, 1)
                  }
                }}
                title={`Nhấn vào thẻ để +1 ${unitWord} ${s.product.name}`}
                className={`group flex cursor-pointer flex-col justify-between gap-2 rounded-xl border p-3 transition-all select-none ${
                  selected
                    ? activeCardClass
                    : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8] hover:bg-[#F8FAFC] dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                {/* Header: Name + Stock Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-extrabold text-[#1E293B] dark:text-slate-100">
                      {s.product.name}
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-[#64748B] dark:text-slate-400">
                      {txType === 'Bán hàng'
                        ? `${formatVnd(s.product.sellPrice)}/chai`
                        : `${formatVnd(s.product.costPrice)}/thùng (${s.product.unitsPerCase} chai)`}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                      s.bookStock <= 0
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                        : s.isLowStock
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    Còn {s.bookStock} chai
                  </span>
                </div>

                {/* Stepper Row (stop propagation to avoid double increment) */}
                <div
                  className="flex items-center justify-between gap-2 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center overflow-hidden rounded-lg border border-[#DCE4F0] bg-white dark:border-slate-700 dark:bg-slate-950">
                    <button
                      type="button"
                      disabled={qty === 0}
                      onClick={() => incrementItem(s.product.id, -1)}
                      aria-label={`Giảm ${s.product.name}`}
                      className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={qty}
                      onChange={(e) => setItemQty(s.product.id, Number(e.target.value))}
                      onFocus={(e) => e.target.select()}
                      aria-label={`Số lượng ${s.product.name}`}
                      className="w-12 bg-transparent text-center font-mono text-sm font-extrabold text-[#1E293B] tabular-nums focus:outline-none dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => incrementItem(s.product.id, 1)}
                      aria-label={`Tăng ${s.product.name}`}
                      className="flex h-8 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {selected ? (
                    <div className="text-right">
                      <div
                        className={`font-mono text-xs font-extrabold tabular-nums ${
                          isFreeSale
                            ? 'text-amber-700 dark:text-amber-300'
                            : txType === 'Bán hàng'
                              ? 'text-[#0D6EFD] dark:text-sky-400'
                              : 'text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {isFreeSale ? 'Miễn phí (0 ₫)' : formatVnd(lineSubtotal)}
                      </div>
                      {txType === 'Nhập hàng' && (
                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          +{qty * s.product.unitsPerCase} chai
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400 group-hover:text-[#0D6EFD] dark:text-slate-500 dark:group-hover:text-sky-400">
                      +1 {unitWord}
                    </span>
                  )}
                </div>

                {/* Selected Extras: Inline Editable Price & Low-Stock Warning */}
                {selected && (
                  <div
                    className="space-y-1.5 border-t border-[#DCE4F0]/80 pt-2 dark:border-slate-700/80"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!isFreeSale && (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#64748B] dark:text-slate-400">Đơn giá:</span>
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          value={currentPrice}
                          onChange={(e) => {
                            const val = Math.max(0, Math.round(Number(e.target.value) || 0))
                            setCustomPrices((prev) => ({ ...prev, [s.product.id]: val }))
                          }}
                          className="w-28 rounded-lg border border-[#DCE4F0] bg-white px-2 py-0.5 text-right font-mono text-xs font-bold text-[#1E293B] tabular-nums focus:border-[#1677FF] focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                        />
                      </div>
                    )}
                    {exceedsStock && (
                      <div className="flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-300">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>Vượt tồn sổ sách ({s.bookStock} chai)</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Row 3: Live Order Summary Chips, Shared Notes & Submit Bar */}
        <div className="flex flex-col gap-2.5 border-t border-[#EEF2F7] pt-3 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {/* Selected Item Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              {orderPreview.lines.length === 0 ? (
                <span className="text-xs text-[#64748B] dark:text-slate-400">
                  Nhấn vào từng thẻ loại nước bên trên để chọn nhiều loại trong cùng 1 đơn.
                </span>
              ) : (
                <>
                  {orderPreview.lines.map((line) => (
                    <span
                      key={line.productId}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#BFD6FF] bg-[#EEF5FF] px-2.5 py-0.5 text-xs font-bold text-[#0D6EFD] dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
                    >
                      <span>
                        {line.quantity}× {line.productName}
                      </span>
                      <button
                        type="button"
                        onClick={() => setItemQty(line.productId, 0)}
                        className="rounded-full p-0.5 hover:bg-blue-200/70 dark:hover:bg-sky-900"
                        aria-label={`Bỏ ${line.productName}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={handleResetCart}
                    className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Đặt lại</span>
                  </button>
                </>
              )}
            </div>

            {/* Shared Notes Input */}
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú chung cho đơn (VD: free - Sỹ, a Tâm, Nhập kho đầu tuần...)"
              className="hw-input py-1.5 text-xs"
            />
          </div>

          {/* Grand Total & Primary Submit Button */}
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 lg:pl-2">
            <div className="text-right">
              <div className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
                Tổng cộng
              </div>
              <div className="font-mono text-lg font-extrabold text-[#0D6EFD] tabular-nums dark:text-sky-400">
                {formatVnd(orderPreview.grandTotal)}
              </div>
              {txType === 'Nhập hàng' && orderPreview.totalBaseUnits > 0 && (
                <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  +{orderPreview.totalBaseUnits} chai vào kho
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={creating || orderPreview.totalQuantity <= 0}
              className={
                txType === 'Nhập hàng'
                  ? 'hw-btn-emerald px-4 py-2 text-xs'
                  : 'hw-btn-primary px-4 py-2 text-xs'
              }
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              <span>
                {orderPreview.totalQuantity > 0
                  ? txType === 'Nhập hàng'
                    ? `Lưu nhập (${orderPreview.totalQuantity} thùng) — ${formatVnd(orderPreview.grandTotal)}`
                    : `Lưu đơn (${orderPreview.totalQuantity} chai) — ${formatVnd(orderPreview.grandTotal)}`
                  : 'Lưu giao dịch'}
              </span>
              <kbd className="ml-1 hidden rounded bg-white/20 px-1.5 py-0.5 font-mono text-[11px] sm:inline">
                {MOD_KEY}+Enter
              </kbd>
            </button>
          </div>
        </div>
      </form>

      {/* 3. Filterable Transaction Ledger */}
      <div className="hw-card flex min-h-[260px] flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] px-3.5 py-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nước, ghi chú, người nhập..."
                className="hw-input w-52 py-1 pl-8 text-xs"
              />
            </div>

            <input
              type="month"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="hw-input w-36 py-1 text-xs"
              title="Lọc theo tháng"
            />

            <select
              value={filterProductId}
              onChange={(e) => setFilterProductId(e.target.value)}
              className="hw-input w-36 py-1 text-xs"
            >
              <option value="all">Tất cả loại nước</option>
              {waterSummaries.map((s) => (
                <option key={s.product.id} value={s.product.id}>
                  {s.product.name}
                </option>
              ))}
            </select>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | InventoryTxType)}
              className="hw-input w-32 py-1 text-xs"
            >
              <option value="all">Mọi loại GD</option>
              <option value="Bán hàng">Bán hàng</option>
              <option value="Nhập hàng">Nhập hàng</option>
              <option value="Điều chỉnh">Điều chỉnh</option>
            </select>

            <select
              value={filterPayment}
              onChange={(e) => setFilterPayment(e.target.value as 'all' | InventoryPaymentMethod)}
              className="hw-input w-32 py-1 text-xs"
            >
              <option value="all">Mọi thanh toán</option>
              <option value="Tiền mặt">Tiền mặt</option>
              <option value="Chuyển khoản">Chuyển khoản</option>
              <option value="Miễn phí">Miễn phí</option>
            </select>
          </div>

          <span className="text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            Hiển thị {filteredTx.length} / {transactions.length} giao dịch
          </span>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">Loại GD</th>
                <th className="px-3 py-2">Tên nước</th>
                <th className="px-3 py-2 text-right">SL</th>
                <th className="px-3 py-2 text-right">Đơn giá</th>
                <th className="px-3 py-2 text-right">Thành tiền</th>
                <th className="px-3 py-2">Thanh toán</th>
                <th className="px-3 py-2">Ghi chú</th>
                <th className="px-3 py-2">Người nhập</th>
                <th className="w-20 px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {filteredTx.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-xs text-[#64748B]">
                    Chưa có giao dịch nước nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredTx.map((tx) => {
                  const canEdit = canEditInventoryRecord(
                    currentUser,
                    { createdBy: tx.createdBy, recordDate: tx.txDate, txType: tx.txType },
                    todayStr
                  )
                  return (
                    <tr
                      key={tx.id}
                      className="transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[12.5px] text-[#475569] tabular-nums dark:text-slate-300">
                        {formatYmdToDmy(tx.txDate)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[12px] font-bold ${
                            tx.txType === 'Bán hàng'
                              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                              : tx.txType === 'Nhập hàng'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {tx.txType}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold text-[#1E293B] dark:text-slate-100">
                        {tx.productName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold tabular-nums">
                        <span>
                          {tx.quantity} {tx.txType === 'Nhập hàng' ? tx.importUnitLabel : tx.unitLabel}
                        </span>
                        {tx.txType === 'Nhập hàng' && (
                          <span className="ml-1 text-[12px] font-normal text-emerald-600 dark:text-emerald-400">
                            (+{tx.unitDelta})
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[#475569] tabular-nums dark:text-slate-300">
                        {formatVnd(tx.unitPrice)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold text-[#1E293B] tabular-nums dark:text-slate-100">
                        {formatVnd(tx.totalAmount)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span
                          className={`inline-flex rounded-md px-1.5 py-0.5 text-[12px] font-semibold ${
                            tx.paymentMethod === 'Miễn phí'
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                              : tx.paymentMethod === 'Chuyển khoản'
                                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {tx.paymentMethod}
                        </span>
                      </td>
                      <td className="max-w-[180px] truncate px-3 py-2 text-[#475569] dark:text-slate-400">
                        {tx.notes ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[12.5px] text-[#64748B] dark:text-slate-400">
                        {tx.createdByName ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(tx)}
                              title="Chỉnh sửa giao dịch"
                              className="rounded-lg p-1 text-slate-400 hover:bg-blue-50 hover:text-[#0D6EFD] dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(tx)}
                              title="Xóa giao dịch"
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-slate-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[12px] text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  subtext,
  tone
}: {
  label: string
  value: string
  subtext?: string
  tone: 'blue' | 'emerald' | 'indigo' | 'rose' | 'slate'
}): JSX.Element {
  const toneText = {
    blue: 'text-[#0D6EFD] dark:text-sky-400',
    emerald: 'text-emerald-600 dark:text-emerald-400',
    indigo: 'text-indigo-600 dark:text-indigo-400',
    rose: 'text-rose-600 dark:text-rose-400',
    slate: 'text-[#1E293B] dark:text-slate-100'
  }[tone]

  return (
    <div className="hw-card px-3.5 py-2.5">
      <p className="text-[12px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
        {label}
      </p>
      <p className={`mt-1 font-mono text-base font-extrabold tabular-nums ${toneText}`}>{value}</p>
      {subtext && (
        <p className="mt-0.5 truncate text-[12px] font-medium text-[#64748B] dark:text-slate-400">
          {subtext}
        </p>
      )}
    </div>
  )
}
