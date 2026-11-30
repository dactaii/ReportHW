import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownUp,
  Pencil,
  Search,
  Trash2,
  X
} from 'lucide-react'
import {
  CASHFLOW_EXPENSE_CATEGORIES,
  CASHFLOW_INCOME_CATEGORIES,
  formatVnd,
  PAYMENT_SOURCES,
  type CashflowEntryType
} from '@shared/cashflow-helpers'
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import { canEditCashflowEntry } from '@shared/rbac'
import type { AuthUserProfile, CashflowEntryRecord } from '@shared/types'

export function CashflowLedgerTab({
  entries,
  dailyNetMap,
  currentUser,
  sortOrder,
  onToggleSortOrder,
  onFilteredChange,
  onEdit,
  onDelete
}: {
  entries: CashflowEntryRecord[]
  dailyNetMap: Record<string, number>
  currentUser: AuthUserProfile
  sortOrder: 'desc' | 'asc'
  onToggleSortOrder: () => void
  onFilteredChange: (rows: CashflowEntryRecord[]) => void
  onEdit: (entry: CashflowEntryRecord) => void
  onDelete: (entry: CashflowEntryRecord) => void
}): JSX.Element {
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | CashflowEntryType>('all')
  const [categoryFilter, setCategoryFilter] = useState<string>('all')
  const [sourceFilter, setSourceFilter] = useState<string>('all')

  const allCategories = useMemo(() => {
    const base = new Set<string>([
      ...CASHFLOW_INCOME_CATEGORIES,
      ...CASHFLOW_EXPENSE_CATEGORIES
    ])
    for (const e of entries) {
      if (e.category) base.add(e.category)
    }
    return Array.from(base)
  }, [entries])

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase()
    return entries.filter((entry) => {
      if (typeFilter !== 'all' && entry.entryType !== typeFilter) return false
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false
      if (sourceFilter !== 'all' && entry.paymentSource !== sourceFilter) return false
      if (q) {
        const hay = `${entry.description} ${entry.category} ${entry.notes ?? ''} ${entry.paymentSource} ${entry.createdByName ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [entries, search, typeFilter, categoryFilter, sourceFilter])

  useEffect(() => {
    onFilteredChange(filteredEntries)
  }, [filteredEntries, onFilteredChange])

  const filteredTotals = useMemo(() => {
    let income = 0
    let expense = 0
    for (const row of filteredEntries) {
      if (row.entryType === 'Thu') income += row.amount
      else expense += row.amount
    }
    return { income, expense, net: income - expense }
  }, [filteredEntries])

  const todayUtc7 = getVnTodayDateString()
  const hasActiveFilters =
    search.trim().length > 0 ||
    typeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    sourceFilter !== 'all'

  return (
    <div className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Filter Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[#EEF2F7] px-3.5 py-2.5 dark:border-slate-800">
        {/* Search */}
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nội dung, ghi chú, người nhập..."
            className="hw-input pl-8 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Type Pills */}
        <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-950">
          {(['all', 'Thu', 'Chi'] as const).map((t) => {
            const label = t === 'all' ? 'Tất cả' : t === 'Thu' ? 'Chỉ Thu' : 'Chỉ Chi'
            const active = typeFilter === t
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-lg px-2.5 py-1 text-[12.5px] font-bold transition-all ${
                  active
                    ? t === 'Thu'
                      ? 'bg-emerald-500 text-white shadow-sm'
                      : t === 'Chi'
                        ? 'bg-rose-500 text-white shadow-sm'
                        : 'bg-[#1677FF] text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            )
          })}
        </div>

        {/* Category Filter */}
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="hw-input w-auto max-w-[180px] text-xs"
        >
          <option value="all">Tất cả danh mục</option>
          {allCategories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        {/* Payment Source Filter */}
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="hw-input w-auto max-w-[155px] text-xs"
        >
          <option value="all">Tất cả nguồn tiền</option>
          {PAYMENT_SOURCES.map((src) => (
            <option key={src} value={src}>
              {src}
            </option>
          ))}
        </select>

        {/* Sort Toggle */}
        <button
          type="button"
          onClick={onToggleSortOrder}
          title="Đổi thứ tự sắp xếp theo ngày"
          className="hw-btn-secondary px-2.5 py-1.5 text-xs"
        >
          <ArrowDownUp className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
          <span>{sortOrder === 'desc' ? 'Mới nhất trước' : 'Ngày tăng dần'}</span>
        </button>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('')
              setTypeFilter('all')
              setCategoryFilter('all')
              setSourceFilter('all')
            }}
            className="text-xs font-semibold text-[#1677FF] hover:underline dark:text-sky-400"
          >
            Xóa lọc
          </button>
        )}
      </div>

      {/* Scrollable Table */}
      <div className="min-h-0 flex-1 overflow-auto">
        {filteredEntries.length === 0 ? (
          <div className="flex h-full min-h-[220px] flex-col items-center justify-center p-8 text-center">
            <p className="text-sm font-semibold text-[#475569] dark:text-slate-300">
              {entries.length === 0
                ? 'Chưa có phiếu Thu / Chi nào trong tháng này'
                : 'Không tìm thấy phiếu phù hợp với bộ lọc'}
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
              {entries.length === 0
                ? 'Sử dụng thanh Nhập nhanh phía trên để ghi nhận khoản thu hoặc chi đầu tiên.'
                : 'Thử thay đổi từ khóa tìm kiếm hoặc bỏ chọn các bộ lọc.'}
            </p>
          </div>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-[#E6ECF5] bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-400">
              <tr>
                <th className="w-11 px-3 py-2.5 text-center">STT</th>
                <th className="w-24 px-3 py-2.5">Ngày</th>
                <th className="px-3 py-2.5">Nội dung</th>
                <th className="w-20 px-3 py-2.5 text-center">Phân loại</th>
                <th className="w-32 px-3 py-2.5 text-right">Số tiền</th>
                <th className="w-36 px-3 py-2.5 text-right">Doanh thu theo ngày</th>
                <th className="w-28 px-3 py-2.5">Nguồn tiền</th>
                <th className="w-28 px-3 py-2.5">Người nhập</th>
                <th className="w-20 px-3 py-2.5 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] dark:divide-slate-800/70">
              {filteredEntries.map((row, idx) => {
                const prevRow = idx > 0 ? filteredEntries[idx - 1] : null
                const isFirstOfDateGroup = !prevRow || prevRow.entryDate !== row.entryDate
                const dailyNet = dailyNetMap[row.entryDate] ?? 0
                const editable = canEditCashflowEntry(currentUser, row, todayUtc7)
                const isThu = row.entryType === 'Thu'

                return (
                  <tr
                    key={row.id}
                    className={`transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/50 ${
                      isFirstOfDateGroup && idx > 0
                        ? 'border-t-2 border-t-[#E2E8F0] dark:border-t-slate-700'
                        : ''
                    }`}
                  >
                    <td className="px-3 py-2 text-center font-mono text-[12.5px] text-[#64748B] dark:text-slate-500">
                      {idx + 1}
                    </td>

                    <td className="px-3 py-2 font-mono text-[12.5px] font-semibold text-[#334155] dark:text-slate-300">
                      {isFirstOfDateGroup ? (
                        formatYmdToDmy(row.entryDate)
                      ) : (
                        <span className="text-slate-300 dark:text-slate-600">
                          {formatYmdToDmy(row.entryDate)}
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-[#1E293B] dark:text-slate-100">
                          {row.description}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[12px] font-medium text-[#475569] dark:bg-slate-800 dark:text-slate-400">
                          {row.category}
                        </span>
                      </div>
                      {row.notes && (
                        <p className="mt-0.5 text-[12.5px] text-[#64748B] dark:text-slate-400">
                          {row.notes}
                        </p>
                      )}
                    </td>

                    <td className="px-3 py-2 text-center">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-bold ${
                          isThu
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80 dark:bg-emerald-950/50 dark:text-emerald-300 dark:ring-emerald-900'
                            : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/80 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-900'
                        }`}
                      >
                        {row.entryType}
                      </span>
                    </td>

                    <td
                      className={`px-3 py-2 text-right font-mono text-[12.5px] font-bold tabular-nums ${
                        isThu
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {isThu
                        ? `+${formatVnd(row.amount)}`
                        : `-${formatVnd(row.amount)}`}
                    </td>

                    <td className="px-3 py-2 text-right font-mono text-[12px] tabular-nums">
                      {isFirstOfDateGroup ? (
                        <span
                          className={`inline-block rounded-lg px-2 py-0.5 font-bold ${
                            dailyNet > 0
                              ? 'bg-emerald-50/80 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                              : dailyNet < 0
                                ? 'bg-rose-50/80 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {formatVnd(dailyNet, { showSign: true })}
                        </span>
                      ) : (
                        <span className="text-[12.5px] text-slate-300 dark:text-slate-700">↳</span>
                      )}
                    </td>

                    <td className="px-3 py-2 text-[12.5px] text-[#475569] dark:text-slate-300">
                      {row.paymentSource}
                    </td>

                    <td className="px-3 py-2 text-[12.5px] text-[#64748B] dark:text-slate-400">
                      <span className="block max-w-[110px] truncate" title={row.createdByName ?? ''}>
                        {row.createdByName ?? '—'}
                      </span>
                    </td>

                    <td className="px-3 py-2 text-center">
                      {editable ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onEdit(row)}
                            title="Chỉnh sửa phiếu"
                            className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-[#EEF5FF] hover:text-[#1677FF] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(row)}
                            title="Xóa phiếu"
                            className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <span
                          title="Phiếu lịch sử hoặc do tài khoản khác tạo (Chỉ Admin được sửa/xóa)"
                          className="text-[12px] text-slate-300 dark:text-slate-600"
                        >
                          Khóa
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Sticky Summary Footer Row */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#E6ECF5] bg-[#F8FAFC] px-4 py-2 text-xs dark:border-slate-800 dark:bg-slate-900/90">
        <span className="font-medium text-[#64748B] dark:text-slate-400">
          Hiển thị <strong className="text-[#1E293B] dark:text-slate-100">{filteredEntries.length}</strong> /{' '}
          {entries.length} phiếu
        </span>
        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
          <span>
            <span className="font-sans text-[12.5px] font-medium text-[#64748B] dark:text-slate-400">
              Tổng Thu:{' '}
            </span>
            <strong className="text-emerald-600 dark:text-emerald-400">
              +{formatVnd(filteredTotals.income)}
            </strong>
          </span>
          <span>
            <span className="font-sans text-[12.5px] font-medium text-[#64748B] dark:text-slate-400">
              Tổng Chi:{' '}
            </span>
            <strong className="text-rose-600 dark:text-rose-400">
              -{formatVnd(filteredTotals.expense)}
            </strong>
          </span>
          <span>
            <span className="font-sans text-[12.5px] font-medium text-[#64748B] dark:text-slate-400">
              Chênh lệch:{' '}
            </span>
            <strong
              className={
                filteredTotals.net >= 0
                  ? 'text-[#0D6EFD] dark:text-sky-400'
                  : 'text-rose-600 dark:text-rose-400'
              }
            >
              {formatVnd(filteredTotals.net, { showSign: true })}
            </strong>
          </span>
        </div>
      </div>
    </div>
  )
}
