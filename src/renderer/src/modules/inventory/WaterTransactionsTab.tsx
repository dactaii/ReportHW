import { useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import type {
  CategoryFinancialKpis,
  InventoryPaymentMethod,
  InventoryTxType,
  ProductStockSummary
} from '@shared/inventory-helpers'
import { canEditInventoryRecord } from '@shared/rbac'
import type {
  AuthUserProfile,
  CreateInventoryTransactionPayload,
  InventoryProductRecord,
  InventoryTransactionRecord
} from '@shared/types'

export function WaterTransactionsTab({
  waterSummaries,
  transactions,
  kpis,
  currentUser,
  creating,
  onCreate,
  onEdit,
  onDelete
}: {
  waterSummaries: ProductStockSummary<InventoryProductRecord>[]
  transactions: InventoryTransactionRecord[]
  kpis: CategoryFinancialKpis
  currentUser: AuthUserProfile
  creating: boolean
  onCreate: (payload: CreateInventoryTransactionPayload) => Promise<boolean>
  onEdit: (tx: InventoryTransactionRecord) => void
  onDelete: (tx: InventoryTransactionRecord) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()

  // Quick Form State
  const [txType, setTxType] = useState<'Bán hàng' | 'Nhập hàng'>('Bán hàng')
  const [selectedProductId, setSelectedProductId] = useState<string>('')
  const [txDate, setTxDate] = useState<string>(todayStr)
  const [quantity, setQuantity] = useState<number>(1)
  const [paymentMethod, setPaymentMethod] = useState<InventoryPaymentMethod>('Tiền mặt')
  const [unitPrice, setUnitPrice] = useState<number>(0)
  const [notes, setNotes] = useState<string>('')

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [filterMonth, setFilterMonth] = useState('')
  const [filterProductId, setFilterProductId] = useState('all')
  const [filterType, setFilterType] = useState<'all' | InventoryTxType>('all')
  const [filterPayment, setFilterPayment] = useState<'all' | InventoryPaymentMethod>('all')

  // Default to first water product when loaded
  useEffect(() => {
    if (!selectedProductId && waterSummaries.length > 0) {
      const first = waterSummaries[0].product
      setSelectedProductId(first.id)
      setUnitPrice(first.sellPrice)
    }
  }, [selectedProductId, waterSummaries])

  const selectedProduct = useMemo(
    () => waterSummaries.find((s) => s.product.id === selectedProductId)?.product ?? null,
    [waterSummaries, selectedProductId]
  )

  const handleSelectProduct = (product: InventoryProductRecord): void => {
    setSelectedProductId(product.id)
    if (txType === 'Nhập hàng') {
      setUnitPrice(product.costPrice)
    } else {
      setUnitPrice(paymentMethod === 'Miễn phí' ? 0 : product.sellPrice)
    }
  }

  const handleSwitchType = (nextType: 'Bán hàng' | 'Nhập hàng'): void => {
    setTxType(nextType)
    if (selectedProduct) {
      if (nextType === 'Nhập hàng') {
        setUnitPrice(selectedProduct.costPrice)
        if (paymentMethod === 'Miễn phí') setPaymentMethod('Tiền mặt')
      } else {
        setUnitPrice(paymentMethod === 'Miễn phí' ? 0 : selectedProduct.sellPrice)
      }
    }
  }

  const handleSelectPayment = (pm: InventoryPaymentMethod): void => {
    setPaymentMethod(pm)
    if (pm === 'Miễn phí') {
      setUnitPrice(0)
    } else if (selectedProduct && txType === 'Bán hàng' && unitPrice === 0) {
      setUnitPrice(selectedProduct.sellPrice)
    }
  }

  const effectiveUnitPrice = txType === 'Bán hàng' && paymentMethod === 'Miễn phí' ? 0 : unitPrice
  const totalPreview = Math.max(1, quantity) * Math.max(0, effectiveUnitPrice)

  const submitForm = async (): Promise<void> => {
    if (!selectedProduct || creating) return
    const ok = await onCreate({
      txDate: txDate || todayStr,
      productId: selectedProduct.id,
      txType,
      quantity: Math.max(1, quantity),
      unitPrice: effectiveUnitPrice,
      paymentMethod,
      notes: notes.trim() || null
    })
    if (ok) {
      setQuantity(1)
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

      {/* 2. Ultra-Fast Quick Transaction Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submitForm()
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault()
            void submitForm()
          }
        }}
        className="hw-card shrink-0 space-y-3 p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Segmented Toggle: Bán hàng (chai) | Nhập hàng (thùng) */}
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
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              Nhập hàng (thùng ×24)
            </button>
          </div>

          {/* 4 Quick-Select Product Chips with live remaining stock */}
          <div className="flex flex-wrap items-center gap-1.5">
            {waterSummaries.map((s) => {
              const active = s.product.id === selectedProductId
              return (
                <button
                  key={s.product.id}
                  type="button"
                  onClick={() => handleSelectProduct(s.product)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                    active
                      ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] shadow-sm dark:border-sky-500 dark:bg-sky-950/70 dark:text-sky-300'
                      : 'border-[#DCE4F0] bg-white text-[#334155] hover:border-[#94A3B8] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <span>{s.product.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0 text-[12px] font-bold tabular-nums ${
                      s.isLowStock
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    còn {s.bookStock}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Row 2: Date, Quantity Stepper, Payment Pills, Unit Price, Notes, Save */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12 md:items-end">
          <div className="md:col-span-2">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Ngày
            </label>
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="hw-input py-1.5 text-xs"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Số lượng ({txType === 'Nhập hàng' ? 'thùng' : 'chai'})
            </label>
            <div className="flex items-center overflow-hidden rounded-xl border border-[#DCE4F0] bg-white dark:border-slate-700 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="flex h-8 w-8 items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                className="w-full bg-transparent text-center font-mono text-xs font-extrabold text-[#1E293B] tabular-nums focus:outline-none dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setQuantity((q) => q + 1)}
                className="flex h-8 w-8 items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Hình thức thanh toán
            </label>
            <div className="flex flex-wrap gap-1">
              {(['Tiền mặt', 'Chuyển khoản', ...(txType === 'Bán hàng' ? ['Miễn phí'] : [])] as InventoryPaymentMethod[]).map(
                (pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => handleSelectPayment(pm)}
                    className={`rounded-lg border px-2.5 py-1.5 text-[12.5px] font-bold transition-colors ${
                      paymentMethod === pm
                        ? pm === 'Miễn phí'
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-500 dark:bg-sky-950/70 dark:text-sky-300'
                        : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {pm}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Đơn giá (VNĐ)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              disabled={txType === 'Bán hàng' && paymentMethod === 'Miễn phí'}
              value={effectiveUnitPrice}
              onChange={(e) => setUnitPrice(Math.max(0, Math.round(Number(e.target.value) || 0)))}
              className="hw-input py-1.5 font-mono text-xs font-bold tabular-nums disabled:opacity-50"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Ghi chú (VD: free - Sỹ, a Tâm, nợ 2k)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú nhanh..."
              className="hw-input py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F7] pt-2.5 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#64748B] dark:text-slate-400">Thành tiền:</span>
            <span className="font-mono text-sm font-extrabold text-[#0D6EFD] tabular-nums dark:text-sky-400">
              {formatVnd(totalPreview)}
            </span>
            {txType === 'Nhập hàng' && (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[12.5px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                +{quantity * (selectedProduct?.unitsPerCase ?? 24)} chai vào kho
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={!selectedProduct || creating}
            className={txType === 'Nhập hàng' ? 'hw-btn-emerald py-1.5 text-xs' : 'hw-btn-primary py-1.5 text-xs'}
          >
            {creating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>Lưu giao dịch</span>
            <kbd className="ml-1 hidden rounded bg-white/20 px-1 py-0.5 font-mono text-[12px] sm:inline">
              Ctrl+Enter
            </kbd>
          </button>
        </div>
      </form>

      {/* 3. Filterable Transaction Ledger */}
      <div className="hw-card flex min-h-[280px] flex-1 flex-col overflow-hidden">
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
