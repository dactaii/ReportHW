import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ClipboardCheck,
  SlidersHorizontal,
  Trash2
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import type {
  ProductStockSummary,
  StocktakeStats,
  StocktakeStatus
} from '@shared/inventory-helpers'
import { canEditInventoryRecord, canManageInventoryCatalog } from '@shared/rbac'
import type {
  AuthUserProfile,
  InventoryProductRecord,
  WaterStocktakeRecord
} from '@shared/types'

export function WaterStocktakeTab({
  waterSummaries,
  stocktakes,
  stocktakeStats,
  currentUser,
  onOpenBatchStocktake,
  onEditProduct,
  onDeleteStocktake
}: {
  waterSummaries: ProductStockSummary<InventoryProductRecord>[]
  stocktakes: WaterStocktakeRecord[]
  stocktakeStats: StocktakeStats
  currentUser: AuthUserProfile
  onOpenBatchStocktake: () => void
  onEditProduct: (product: InventoryProductRecord) => void
  onDeleteStocktake: (record: WaterStocktakeRecord) => void
}): JSX.Element {
  const isAdmin = canManageInventoryCatalog(currentUser.role)
  const todayStr = getVnTodayDateString()

  const [filterProductId, setFilterProductId] = useState('all')
  const [filterStatus, setFilterStatus] = useState<'all' | StocktakeStatus>('all')
  const [filterMonth, setFilterMonth] = useState('')

  const totals = useMemo(() => {
    let totalSold = 0
    let totalImported = 0
    let totalBookStock = 0
    let totalInventoryValue = 0
    for (const s of waterSummaries) {
      totalSold += s.soldUnits
      totalImported += s.importedUnits
      totalBookStock += s.bookStock
      totalInventoryValue += s.inventoryValue
    }
    return { totalSold, totalImported, totalBookStock, totalInventoryValue }
  }, [waterSummaries])

  const filteredStocktakes = useMemo(() => {
    return stocktakes.filter((st) => {
      if (filterProductId !== 'all' && st.productId !== filterProductId) return false
      if (filterStatus !== 'all' && st.status !== filterStatus) return false
      if (filterMonth && !st.checkDate.startsWith(filterMonth)) return false
      return true
    })
  }, [stocktakes, filterProductId, filterStatus, filterMonth])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      {/* 1. Top Section: Bảng Tổng Kho Hiện Tại (4 loại nước) */}
      <div className="hw-card shrink-0 overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-4 py-2.5 dark:border-slate-800">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#1E293B] dark:text-slate-100">
            Bảng Tổng Kho Nước Hiện Tại (Tính tự động từ Sổ Giao Dịch)
          </h3>
          <span className="text-[12.5px] text-[#64748B] dark:text-slate-400">
            Giá trị tồn tính theo giá vốn đơn vị (Giá thùng ÷ 24)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3.5 py-2.5">Tên nước</th>
                <th className="px-3 py-2.5 text-center">Quy cách</th>
                <th className="px-3 py-2.5 text-right">Giá mua/Thùng</th>
                <th className="px-3 py-2.5 text-right">Giá bán/Chai</th>
                <th className="px-3 py-2.5 text-right">Tồn đầu</th>
                <th className="px-3 py-2.5 text-right">Tổng nhập (chai)</th>
                <th className="px-3 py-2.5 text-right">Tổng bán (chai)</th>
                <th className="px-3 py-2.5 text-right">Điều chỉnh</th>
                <th className="px-3 py-2.5 text-right">Tồn sổ sách</th>
                <th className="px-3 py-2.5 text-right">Giá trị tồn (vốn)</th>
                {isAdmin && <th className="w-16 px-3 py-2.5 text-right">Sửa</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {waterSummaries.map((s) => (
                <tr
                  key={s.product.id}
                  className="transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40"
                >
                  <td className="px-3.5 py-2.5 font-bold text-[#1E293B] dark:text-slate-100">
                    {s.product.name}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono text-[12.5px] text-[#64748B] dark:text-slate-400">
                    {s.product.unitsPerCase} {s.product.unitLabel}/{s.product.importUnitLabel}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#475569] tabular-nums dark:text-slate-300">
                    {formatVnd(s.product.costPrice)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#1E293B] tabular-nums dark:text-slate-200">
                    {formatVnd(s.product.sellPrice)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                    {s.product.openingStock}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                    +{s.importedUnits}
                  </td>
                  <td
                    className="px-3 py-2.5 text-right font-mono tabular-nums"
                    title={`Bao gồm ${s.freeUnits} chai miễn phí`}
                  >
                    <span className="font-semibold text-[#1E293B] dark:text-slate-100">
                      {s.soldUnits}
                    </span>
                    {s.freeUnits > 0 && (
                      <span className="ml-1 text-[12px] text-amber-600 dark:text-amber-400">
                        ({s.freeUnits} free)
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#64748B] tabular-nums dark:text-slate-400">
                    {s.adjustedUnits === 0
                      ? '0'
                      : s.adjustedUnits > 0
                        ? `+${s.adjustedUnits}`
                        : s.adjustedUnits}
                  </td>
                  <td className="px-3 py-2.5 text-right">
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
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-[#1E293B] tabular-nums dark:text-slate-100">
                    {formatVnd(s.inventoryValue)}
                  </td>
                  {isAdmin && (
                    <td className="px-3 py-2.5 text-right">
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
                <td colSpan={5} className="px-3.5 py-2.5 text-[#475569] dark:text-slate-300">
                  TỔNG CỘNG KHO NƯỚC
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-emerald-600 tabular-nums dark:text-emerald-400">
                  +{totals.totalImported} chai
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-[#1E293B] tabular-nums dark:text-slate-100">
                  {totals.totalSold} chai
                </td>
                <td className="px-3 py-2.5 text-right text-[#64748B]">—</td>
                <td className="px-3 py-2.5 text-right font-mono text-[#0D6EFD] tabular-nums dark:text-sky-400">
                  {totals.totalBookStock} chai
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-[#0D6EFD] tabular-nums dark:text-sky-400">
                  {formatVnd(totals.totalInventoryValue)}
                </td>
                {isAdmin && <td />}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 2. Middle Action Bar & 3 Discrepancy KPI Badges */}
      <div className="hw-card flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenBatchStocktake} className="hw-btn-primary text-xs">
            <ClipboardCheck className="h-4 w-4" />
            <span>+ Kiểm kho định kỳ</span>
          </button>

          <span className="text-[12.5px] text-[#64748B] dark:text-slate-400">
            Đếm thực tế 4 loại nước &amp; đối chiếu chênh lệch
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
            <span className="text-[#64748B] dark:text-slate-400">Tổng chênh lệch: </span>
            <strong
              className={`font-mono font-extrabold tabular-nums ${
                stocktakeStats.totalDiff < 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : stocktakeStats.totalDiff > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {stocktakeStats.totalDiff > 0
                ? `+${stocktakeStats.totalDiff}`
                : stocktakeStats.totalDiff}{' '}
              chai
            </strong>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            Thiếu hàng: <strong className="font-mono font-extrabold">{stocktakeStats.shortageCount}</strong> lần
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-1.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            Thừa hàng: <strong className="font-mono font-extrabold">{stocktakeStats.surplusCount}</strong> lần
          </div>
        </div>
      </div>

      {/* 3. Bottom Section: Lịch sử kiểm kê nước */}
      <div className="hw-card flex min-h-[240px] flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] px-3.5 py-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#1E293B] dark:text-slate-100">
              Lịch sử kiểm kê nước
            </span>
            <input
              type="month"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="hw-input w-36 py-1 text-xs"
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
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | StocktakeStatus)}
              className="hw-input w-32 py-1 text-xs"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="Khớp kho">Khớp kho</option>
              <option value="Thiếu hàng">Thiếu hàng</option>
              <option value="Thừa hàng">Thừa hàng</option>
            </select>
          </div>

          <span className="text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            {filteredStocktakes.length} bản ghi
          </span>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2">Ngày kiểm</th>
                <th className="px-3 py-2">Tên nước</th>
                <th className="px-3 py-2 text-right">Tồn sổ sách</th>
                <th className="px-3 py-2 text-right">Thực tế đếm</th>
                <th className="px-3 py-2 text-right">Chênh lệch</th>
                <th className="px-3 py-2 text-center">Trạng thái</th>
                <th className="px-3 py-2">Người kiểm</th>
                <th className="px-3 py-2">Ghi chú</th>
                <th className="w-14 px-3 py-2 text-right">Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {filteredStocktakes.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-xs text-[#64748B]">
                    Chưa có lịch sử kiểm kho nào. Nhấn &ldquo;+ Kiểm kho định kỳ&rdquo; để bắt đầu.
                  </td>
                </tr>
              ) : (
                filteredStocktakes.map((st) => {
                  const canDelete = canEditInventoryRecord(
                    currentUser,
                    { createdBy: st.createdBy, recordDate: st.checkDate },
                    todayStr
                  )
                  return (
                    <tr
                      key={st.id}
                      className="transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[12.5px] text-[#475569] tabular-nums dark:text-slate-300">
                        {formatYmdToDmy(st.checkDate)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 font-semibold text-[#1E293B] dark:text-slate-100">
                        {st.productName}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[#475569] tabular-nums dark:text-slate-300">
                        {st.bookQty}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold text-[#1E293B] tabular-nums dark:text-slate-100">
                        {st.actualQty}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-2 text-right font-mono font-extrabold tabular-nums ${
                          st.diffQty < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : st.diffQty > 0
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {st.diffQty > 0 ? `+${st.diffQty}` : st.diffQty}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-center">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[12px] font-bold ${
                            st.status === 'Khớp kho'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : st.status === 'Thiếu hàng'
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {st.status}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[12.5px] text-[#475569] dark:text-slate-300">
                        {st.checkerName ?? st.createdByName ?? '—'}
                      </td>
                      <td className="max-w-[200px] truncate px-3 py-2 text-[#64748B] dark:text-slate-400">
                        {st.notes ?? '—'}
                        {st.reconciledTxId && (
                          <span className="ml-1.5 rounded bg-blue-50 px-1.5 py-0.5 text-[12px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            Đã điều chỉnh kho
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => onDeleteStocktake(st)}
                            title="Xóa phiếu kiểm kê"
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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
