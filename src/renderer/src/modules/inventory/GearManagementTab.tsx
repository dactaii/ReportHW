import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pencil,
  Search,
  SlidersHorizontal,
  Tag,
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
import { canEditInventoryRecord, canManageInventoryCatalog } from '@shared/rbac'
import type {
  AuthUserProfile,
  CreateInventoryTransactionPayload,
  InventoryProductRecord,
  InventoryTransactionRecord
} from '@shared/types'

export function GearManagementTab({
  gearSummaries,
  transactions,
  kpis,
  currentUser,
  creating,
  onCreate,
  onEditTx,
  onDeleteTx,
  onEditProduct
}: {
  gearSummaries: ProductStockSummary<InventoryProductRecord>[]
  transactions: InventoryTransactionRecord[]
  kpis: CategoryFinancialKpis
  currentUser: AuthUserProfile
  creating: boolean
  onCreate: (payload: CreateInventoryTransactionPayload) => Promise<boolean>
  onEditTx: (tx: InventoryTransactionRecord) => void
  onDeleteTx: (tx: InventoryTransactionRecord) => void
  onEditProduct: (product: InventoryProductRecord) => void
}): JSX.Element {
  const isAdmin = canManageInventoryCatalog(currentUser.role)
  const todayStr = getVnTodayDateString()

  // Quick Sell / Import Form
  const [txType, setTxType] = useState<'Bán hàng' | 'Nhập hàng'>('Bán hàng')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [txDate, setTxDate] = useState(todayStr)
  const [quantity, setQuantity] = useState(1)
  const [unitPrice, setUnitPrice] = useState(0)
  const [paymentMethod, setPaymentMethod] = useState<InventoryPaymentMethod>('Chuyển khoản')
  const [notes, setNotes] = useState('')

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [filterProductId, setFilterProductId] = useState('all')
  const [filterType, setFilterType] = useState<'all' | InventoryTxType>('all')

  useEffect(() => {
    if (!selectedProductId && gearSummaries.length > 0) {
      const first = gearSummaries[0].product
      setSelectedProductId(first.id)
      setUnitPrice(first.sellPrice)
    }
  }, [selectedProductId, gearSummaries])

  const selectedProduct = useMemo(
    () => gearSummaries.find((s) => s.product.id === selectedProductId)?.product ?? null,
    [gearSummaries, selectedProductId]
  )

  const handleProductChange = (prodId: string): void => {
    setSelectedProductId(prodId)
    const prod = gearSummaries.find((s) => s.product.id === prodId)?.product
    if (!prod) return
    if (txType === 'Nhập hàng') {
      setUnitPrice(prod.costPrice)
    } else {
      setUnitPrice(paymentMethod === 'Miễn phí' ? 0 : prod.sellPrice)
    }
  }

  const handleSwitchType = (nextType: 'Bán hàng' | 'Nhập hàng'): void => {
    setTxType(nextType)
    if (!selectedProduct) return
    if (nextType === 'Nhập hàng') {
      setUnitPrice(selectedProduct.costPrice)
      if (paymentMethod === 'Miễn phí') setPaymentMethod('Chuyển khoản')
    } else {
      setUnitPrice(paymentMethod === 'Miễn phí' ? 0 : selectedProduct.sellPrice)
    }
  }

  const effectiveUnitPrice = txType === 'Bán hàng' && paymentMethod === 'Miễn phí' ? 0 : unitPrice
  const totalPreview = Math.max(1, quantity) * Math.max(0, effectiveUnitPrice)

  const catalogTotals = useMemo(() => {
    let opening = 0
    let imported = 0
    let sold = 0
    let bookStock = 0
    for (const s of gearSummaries) {
      opening += s.product.openingStock
      imported += s.importedUnits
      sold += s.soldUnits
      bookStock += s.bookStock
    }
    return { opening, imported, sold, bookStock }
  }, [gearSummaries])

  const filteredTx = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return transactions.filter((tx) => {
      if (filterProductId !== 'all' && tx.productId !== filterProductId) return false
      if (filterType !== 'all' && tx.txType !== filterType) return false
      if (q) {
        const hay = `${tx.productName} ${tx.notes ?? ''} ${tx.createdByName ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [transactions, searchQuery, filterProductId, filterType])

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      {/* 1. 6 Compact KPI Cards */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-3 xl:grid-cols-6">
        <GearKpiCard label="Tổng Doanh Thu" value={formatVnd(kpis.totalRevenue)} tone="blue" />
        <GearKpiCard label="DT Tiền Mặt" value={formatVnd(kpis.cashRevenue)} tone="emerald" />
        <GearKpiCard label="DT Chuyển Khoản" value={formatVnd(kpis.bankRevenue)} tone="indigo" />
        <GearKpiCard label="Tổng Vốn Nhập" value={formatVnd(kpis.totalImportCost)} tone="rose" />
        <GearKpiCard
          label="Lợi Nhuận"
          value={formatVnd(kpis.grossProfit, { showSign: true })}
          tone={kpis.grossProfit >= 0 ? 'emerald' : 'rose'}
        />
        <GearKpiCard
          label="Số Lượt Bán"
          value={`${kpis.salesCount} lượt`}
          subtext={`${kpis.totalUnitsSold} cặp đã bán`}
          tone="slate"
        />
      </div>

      {/* 2. Catalog & Book Stock Table (4 gear products) */}
      <div className="hw-card shrink-0 overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-4 py-2 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B] dark:text-slate-100">
            Kho Găng tay &amp; Băng đa Hiện Tại
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3.5 py-2">Tên sản phẩm</th>
                <th className="px-3 py-2 text-right">Giá nhập</th>
                <th className="px-3 py-2 text-right">Giá bán</th>
                <th className="px-3 py-2 text-right">Tồn đầu kỳ</th>
                <th className="px-3 py-2 text-right">Tổng nhập</th>
                <th className="px-3 py-2 text-right">Tổng bán</th>
                <th className="px-3 py-2 text-right">Tồn sổ sách</th>
                {isAdmin && <th className="w-16 px-3 py-2 text-right">Sửa</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {gearSummaries.map((s) => (
                <tr
                  key={s.product.id}
                  className="transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40"
                >
                  <td className="px-3.5 py-2 font-bold text-[#1E293B] dark:text-slate-100">
                    {s.product.name}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[#475569] tabular-nums dark:text-slate-300">
                    {formatVnd(s.product.costPrice)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-[#1E293B] tabular-nums dark:text-slate-100">
                    {formatVnd(s.product.sellPrice)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {s.product.openingStock}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                    +{s.importedUnits}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                    {s.soldUnits}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums ${
                        s.bookStock <= 0
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                          : s.isLowStock
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                            : 'bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-300'
                      }`}
                    >
                      {s.isLowStock && <AlertTriangle className="h-3 w-3" />}
                      {s.bookStock}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onEditProduct(s.product)}
                        title="Sửa giá nhập / giá bán / tồn đầu"
                        className="rounded-lg p-1 text-slate-400 hover:bg-blue-50 hover:text-[#0D6EFD] dark:hover:bg-slate-800"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-[#DCE4F0] bg-[#F8FAFC] text-xs font-bold dark:border-slate-700 dark:bg-slate-950">
              <tr>
                <td colSpan={3} className="px-3.5 py-2 text-[#475569] dark:text-slate-300">
                  Tổng cộng
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{catalogTotals.opening}</td>
                <td className="px-3 py-2 text-right font-mono text-emerald-600 tabular-nums dark:text-emerald-400">
                  +{catalogTotals.imported}
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{catalogTotals.sold}</td>
                <td className="px-3 py-2 text-right font-mono text-[#0D6EFD] tabular-nums dark:text-sky-400">
                  {catalogTotals.bookStock} cặp
                </td>
                {isAdmin && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 3. Quick Sell / Import Form (with 1-click "Giá vốn" chip) */}
      <form onSubmit={(e) => void handleSubmit(e)} className="hw-card shrink-0 space-y-2.5 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => handleSwitchType('Bán hàng')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                txType === 'Bán hàng'
                  ? 'bg-[#0D6EFD] text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Bán hàng (cặp)
            </button>
            <button
              type="button"
              onClick={() => handleSwitchType('Nhập hàng')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                txType === 'Nhập hàng'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Nhập hàng (cặp)
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#64748B] dark:text-slate-400">Thành tiền:</span>
            <span className="font-mono text-sm font-extrabold text-[#0D6EFD] tabular-nums dark:text-sky-400">
              {formatVnd(totalPreview)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12 md:items-end">
          <div className="md:col-span-3">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Sản phẩm
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => handleProductChange(e.target.value)}
              className="hw-input py-1.5 text-xs font-semibold"
            >
              {gearSummaries.map((s) => (
                <option key={s.product.id} value={s.product.id}>
                  {s.product.name} (còn {s.bookStock})
                </option>
              ))}
            </select>
          </div>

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

          <div className="md:col-span-1">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              SL
            </label>
            <input
              type="number"
              min={1}
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, Math.round(Number(e.target.value) || 1)))}
              className="hw-input py-1.5 text-center font-mono text-xs font-bold tabular-nums"
            />
          </div>

          <div className="md:col-span-3">
            <div className="mb-1 flex items-center justify-between">
              <label className="text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
                Đơn giá (VNĐ)
              </label>
              {txType === 'Bán hàng' && selectedProduct && (
                <button
                  type="button"
                  onClick={() => {
                    if (paymentMethod === 'Miễn phí') setPaymentMethod('Chuyển khoản')
                    setUnitPrice(selectedProduct.costPrice)
                  }}
                  title={`Áp dụng giá vốn ${formatVnd(selectedProduct.costPrice)} cho HLV / ưu đãi học viên`}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-bold text-amber-800 transition-colors hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300"
                >
                  <Tag className="h-2.5 w-2.5" />
                  Giá vốn ({formatVnd(selectedProduct.costPrice)})
                </button>
              )}
            </div>
            <input
              type="number"
              min={0}
              step={5000}
              disabled={txType === 'Bán hàng' && paymentMethod === 'Miễn phí'}
              value={effectiveUnitPrice}
              onChange={(e) => setUnitPrice(Math.max(0, Math.round(Number(e.target.value) || 0)))}
              className="hw-input py-1.5 font-mono text-xs font-bold tabular-nums disabled:opacity-50"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Thanh toán
            </label>
            <div className="flex flex-wrap gap-1">
              {(['Chuyển khoản', 'Tiền mặt', ...(txType === 'Bán hàng' ? ['Miễn phí'] : [])] as InventoryPaymentMethod[]).map(
                (pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(pm)
                      if (pm === 'Miễn phí') {
                        setUnitPrice(0)
                      } else if (selectedProduct && txType === 'Bán hàng' && unitPrice === 0) {
                        setUnitPrice(selectedProduct.sellPrice)
                      }
                    }}
                    className={`rounded-lg border px-2 py-1.5 text-[12.5px] font-bold transition-colors ${
                      paymentMethod === pm
                        ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-500 dark:bg-sky-950/70 dark:text-sky-300'
                        : 'border-[#DCE4F0] bg-white text-[#475569] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {pm}
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ghi chú (VD: Bán giá vốn cho học viên mới, tên khách...)"
            className="hw-input flex-1 py-1.5 text-xs"
          />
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
          </button>
        </div>
      </form>

      {/* 4. Transaction History Table */}
      <div className="hw-card flex min-h-[220px] flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] px-3.5 py-2 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm sản phẩm, ghi chú..."
                className="hw-input w-48 py-1 pl-8 text-xs"
              />
            </div>
            <select
              value={filterProductId}
              onChange={(e) => setFilterProductId(e.target.value)}
              className="hw-input w-40 py-1 text-xs"
            >
              <option value="all">Tất cả phụ kiện</option>
              {gearSummaries.map((s) => (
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
            </select>
          </div>
          <span className="text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            {filteredTx.length} giao dịch
          </span>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">Loại GD</th>
                <th className="px-3 py-2">Tên sản phẩm</th>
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
                  <td colSpan={10} className="px-4 py-8 text-center text-xs text-[#64748B]">
                    Chưa có giao dịch phụ kiện nào.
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
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {tx.txType}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold text-[#1E293B] dark:text-slate-100">
                        {tx.productName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold tabular-nums">
                        {tx.quantity} {tx.unitLabel}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[#475569] tabular-nums dark:text-slate-300">
                        {formatVnd(tx.unitPrice)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold text-[#1E293B] tabular-nums dark:text-slate-100">
                        {formatVnd(tx.totalAmount)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <span className="inline-flex rounded-md bg-slate-100 px-1.5 py-0.5 text-[12px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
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
                              onClick={() => onEditTx(tx)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-blue-50 hover:text-[#0D6EFD] dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTx(tx)}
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

function GearKpiCard({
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
