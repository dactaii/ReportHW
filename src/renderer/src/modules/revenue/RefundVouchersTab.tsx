import { useMemo, useState } from 'react'
import { CheckCircle2, Edit3, Plus, Search, Trash2 } from 'lucide-react'
import { formatYmdToDmy } from '@shared/checkin-constants'
import {
  formatRevenueVnd,
  formatYearMonthVi,
  toYearMonth
} from '@shared/revenue-helpers'
import type { RefundVoucherRecord } from '@shared/types'

export function RefundVouchersTab({
  refunds,
  yearMonth,
  initialStatusFilter,
  onCreateVoucher,
  onEditVoucher,
  onDeleteVoucher,
  onOpenConfirmPayout
}: {
  refunds: RefundVoucherRecord[]
  yearMonth: string
  initialStatusFilter?: 'all' | 'Chờ chi' | 'Đã chi'
  onCreateVoucher: () => void
  onEditVoucher: (voucher: RefundVoucherRecord) => void
  onDeleteVoucher: (voucher: RefundVoucherRecord) => void
  onOpenConfirmPayout: (voucher: RefundVoucherRecord) => void
}): JSX.Element {
  const [periodMode, setPeriodMode] = useState<'month' | 'all'>(
    initialStatusFilter === 'Chờ chi' ? 'all' : 'all'
  )
  const [statusFilter, setStatusFilter] = useState<'all' | 'Chờ chi' | 'Đã chi'>(
    initialStatusFilter ?? 'all'
  )
  const [methodFilter, setMethodFilter] = useState<'all' | 'Hoàn tiền' | 'TESTI'>('all')
  const [search, setSearch] = useState('')

  const filteredRefunds = useMemo(() => {
    const q = search.trim().toLowerCase()
    return refunds.filter((r) => {
      if (periodMode === 'month') {
        const effectiveMonth = toYearMonth(r.refundMonth) || toYearMonth(r.enrollmentMonth)
        if (effectiveMonth !== yearMonth) return false
      }
      if (statusFilter !== 'all' && r.payoutStatus !== statusFilter) return false
      if (methodFilter !== 'all' && r.refundMethod !== methodFilter) return false
      if (q) {
        const hay = `${r.voucherCode} ${r.memberCode} ${r.memberName} ${r.phone ?? ''} ${r.notes ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [methodFilter, periodMode, refunds, search, statusFilter, yearMonth])

  const kpis = useMemo(() => {
    let totalAmount = 0
    let paidAmount = 0
    let pendingAmount = 0
    let paidCount = 0
    let pendingCount = 0
    for (const r of filteredRefunds) {
      totalAmount += r.refundAmount
      if (r.payoutStatus === 'Đã chi') {
        paidAmount += r.refundAmount
        paidCount += 1
      } else {
        pendingAmount += r.refundAmount
        pendingCount += 1
      }
    }
    return {
      totalCount: filteredRefunds.length,
      totalAmount,
      paidAmount,
      pendingAmount,
      paidCount,
      pendingCount
    }
  }, [filteredRefunds])

  // Monthly breakdown across all refunds
  const monthlyBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { yearMonth: string; count: number; total: number; paid: number; pending: number }
    >()
    for (const r of refunds) {
      const key = toYearMonth(r.refundMonth) || toYearMonth(r.enrollmentMonth) || 'Khác'
      const cur = map.get(key) ?? { yearMonth: key, count: 0, total: 0, paid: 0, pending: 0 }
      cur.count += 1
      cur.total += r.refundAmount
      if (r.payoutStatus === 'Đã chi') cur.paid += r.refundAmount
      else cur.pending += r.refundAmount
      map.set(key, cur)
    }
    const rows = Array.from(map.values()).sort((a, b) => a.yearMonth.localeCompare(b.yearMonth))
    const grandTotal = rows.reduce((s, r) => s + r.total, 0)
    return { rows, grandTotal }
  }, [refunds])

  return (
    <div className="space-y-4 pb-6">
      {/* 4 Compact KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="hw-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
            TỔNG SỐ PHIẾU CHI
          </div>
          <div className="mt-1.5 text-xl font-extrabold tabular-nums text-[#1E293B] dark:text-slate-100">
            {kpis.totalCount} phiếu
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400">
            {kpis.paidCount} đã chi · {kpis.pendingCount} chờ chi
          </div>
        </div>
        <div className="hw-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
            TỔNG TIỀN HOÀN
          </div>
          <div className="mt-1.5 whitespace-nowrap text-xl font-extrabold tabular-nums text-blue-700 dark:text-sky-400">
            {formatRevenueVnd(kpis.totalAmount)}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400">Theo bộ lọc hiện tại</div>
        </div>
        <div className="hw-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
            ĐÃ CHI HOÀN TIỀN
          </div>
          <div className="mt-1.5 whitespace-nowrap text-xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatRevenueVnd(kpis.paidAmount)}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400">
            {kpis.paidCount} phiếu đã hoàn tất
          </div>
        </div>
        <div className="hw-card p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
            CHỜ CHI HOÀN TIỀN
          </div>
          <div className="mt-1.5 whitespace-nowrap text-xl font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
            {formatRevenueVnd(kpis.pendingAmount)}
          </div>
          <div className="text-[11px] text-[#64748B] dark:text-slate-400">
            {kpis.pendingCount} phiếu cần chuyển khoản
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="hw-card flex flex-wrap items-center justify-between gap-2.5 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm mã PC, tên, Mã KH, SĐT..."
              className="hw-input py-1.5 pl-8 text-xs"
            />
          </div>

          <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setPeriodMode('month')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                periodMode === 'month'
                  ? 'bg-white text-[#1677FF] shadow-sm dark:bg-slate-900 dark:text-sky-400'
                  : 'text-[#64748B] dark:text-slate-400'
              }`}
            >
              Tháng {formatYearMonthVi(yearMonth)}
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('all')}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                periodMode === 'all'
                  ? 'bg-white text-[#1677FF] shadow-sm dark:bg-slate-900 dark:text-sky-400'
                  : 'text-[#64748B] dark:text-slate-400'
              }`}
            >
              Tất cả
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(['all', 'Chờ chi', 'Đã chi'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  statusFilter === st
                    ? 'border-[#1677FF] bg-[#1677FF] text-white'
                    : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {st === 'all' ? 'Mọi trạng thái' : st}
              </button>
            ))}
          </div>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'all' | 'Hoàn tiền' | 'TESTI')}
            className="hw-input w-auto py-1.5 text-xs"
          >
            <option value="all">Mọi hình thức</option>
            <option value="Hoàn tiền">Hoàn tiền</option>
            <option value="TESTI">TESTI</option>
          </select>
        </div>

        <button type="button" onClick={onCreateVoucher} className="hw-btn-primary whitespace-nowrap text-xs">
          <Plus className="h-3.5 w-3.5" />
          Tạo phiếu hoàn tiền
        </button>
      </div>

      {/* Refund Vouchers Table */}
      <div className="hw-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#EEF2F7] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                <th className="whitespace-nowrap px-3 py-2.5">Mã phiếu</th>
                <th className="whitespace-nowrap px-3 py-2.5">Kỳ ĐK</th>
                <th className="whitespace-nowrap px-3 py-2.5">Mã KH</th>
                <th className="whitespace-nowrap px-3 py-2.5">Họ và Tên</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Số tiền hoàn</th>
                <th className="whitespace-nowrap px-3 py-2.5">Hình thức</th>
                <th className="whitespace-nowrap px-3 py-2.5">Trạng thái</th>
                <th className="whitespace-nowrap px-3 py-2.5">Ngày / Tháng hoàn</th>
                <th className="whitespace-nowrap px-3 py-2.5">Ghi chú</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {filteredRefunds.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-4 py-8 text-center text-sm text-[#64748B] dark:text-slate-400"
                  >
                    Chưa có phiếu chi hoàn tiền nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredRefunds.map((v) => (
                  <tr key={v.id} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50">
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-bold text-[#1E293B] dark:text-slate-100">
                      {v.voucherCode}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-[#475569] dark:text-slate-300">
                      {formatYearMonthVi(v.enrollmentMonth)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-[#1677FF] dark:text-sky-400">
                      {v.memberCode}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#1E293B] dark:text-slate-100">
                        {v.memberName}
                      </div>
                      {v.phone && (
                        <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                          {v.phone}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatRevenueVnd(v.refundAmount)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          v.refundMethod === 'TESTI'
                            ? 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300'
                            : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        }`}
                      >
                        {v.refundMethod}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          v.payoutStatus === 'Đã chi'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {v.payoutStatus}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                      <div className="text-[#1E293B] dark:text-slate-200">
                        {v.refundDate ? formatYmdToDmy(v.refundDate) : '—'}
                      </div>
                      {v.refundMonth && (
                        <div className="text-[11px] font-semibold text-[#64748B] dark:text-slate-400">
                          {formatYearMonthVi(v.refundMonth)}
                        </div>
                      )}
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2.5 text-[#64748B] dark:text-slate-400">
                      {v.notes ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        {v.payoutStatus === 'Chờ chi' && (
                          <button
                            type="button"
                            onClick={() => onOpenConfirmPayout(v)}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Xác nhận đã chi
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditVoucher(v)}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-[#DCE4F0] bg-white px-2 py-1 text-[11px] font-semibold text-[#1E293B] hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Edit3 className="h-3 w-3" />
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteVoucher(v)}
                          title="Xóa phiếu"
                          className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-600 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Monthly Refund Breakdown Table */}
      {monthlyBreakdown.rows.length > 0 && (
        <div className="hw-card overflow-hidden">
          <div className="border-b border-[#EEF2F7] px-4 py-2.5 dark:border-slate-800">
            <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Tổng hợp hoàn tiền theo tháng
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#EEF2F7] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-400">
                  <th className="whitespace-nowrap px-3 py-2">Tháng</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">Số phiếu</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">Tổng hoàn</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">Đã chi</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">Chờ chi</th>
                  <th className="whitespace-nowrap px-3 py-2 text-right">Tỷ lệ %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
                {monthlyBreakdown.rows.map((r) => {
                  const pct =
                    monthlyBreakdown.grandTotal > 0
                      ? Math.round((r.total / monthlyBreakdown.grandTotal) * 1000) / 10
                      : 0
                  return (
                    <tr key={r.yearMonth} className="hover:bg-[#F8FAFC] dark:hover:bg-slate-800/50">
                      <td className="whitespace-nowrap px-3 py-2 font-bold text-[#1E293B] dark:text-slate-100">
                        {r.yearMonth === 'Khác' ? 'Chưa xác định' : formatYearMonthVi(r.yearMonth)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                        {r.count}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">
                        {formatRevenueVnd(r.total)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatRevenueVnd(r.paid)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                        {r.pending > 0 ? formatRevenueVnd(r.pending) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                        {pct.toFixed(1)}%
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
