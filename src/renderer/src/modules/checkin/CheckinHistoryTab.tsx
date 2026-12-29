import { useCallback, useEffect, useState } from 'react'
import { ArrowRightLeft, Download, Loader2, Search, Trash2, Upload } from 'lucide-react'
import {
  addDaysToYmd,
  formatYmdToDmy,
  getVnTodayDateString,
  MEMBER_CHECKIN_STATUSES,
  QUICK_CHECKIN_STATUSES,
  TRIAL_CHECKIN_STATUSES,
  type MemberCheckinStatus,
  type TrialCheckinStatus
} from '@shared/checkin-constants'
import { canImportLegacyCsv } from '@shared/rbac'
import type {
  CoachRecord,
  TrialConversionSource,
  UnifiedCheckinHistoryItem,
  UserRole
} from '@shared/types'
import { ConfirmActionModal } from '@renderer/components/ConfirmActionModal'

export function CheckinHistoryTab({
  coaches,
  userRole,
  refreshTrigger,
  onOpenCsvImport,
  onConvertTrial,
  onNotify
}: {
  coaches: CoachRecord[]
  userRole: UserRole
  refreshTrigger: number
  onOpenCsvImport: () => void
  onConvertTrial?: (trial: TrialConversionSource) => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()
  const [typeFilter, setTypeFilter] = useState<'all' | 'member' | 'trial'>('all')
  const [startDate, setStartDate] = useState(() => addDaysToYmd(todayStr, -30))
  const [endDate, setEndDate] = useState(todayStr)
  const [coachFilter, setCoachFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [query, setQuery] = useState('')

  const [rows, setRows] = useState<UnifiedCheckinHistoryItem[]>([])
  const [loading, setLoading] = useState(false)
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<UnifiedCheckinHistoryItem | null>(null)
  const [deletingItem, setDeletingItem] = useState(false)

  const canImport = canImportLegacyCsv(userRole)

  const loadHistory = useCallback(async () => {
    setLoading(true)
    try {
      const res = await window.hwApi.listCheckinHistory({
        type: typeFilter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        coachName: coachFilter || undefined,
        status: statusFilter || undefined,
        query: query || undefined
      })
      if (res.success && res.data) {
        setRows(res.data)
      } else if (res.errorMessage) {
        onNotify('error', 'Không thể tải lịch sử check-in', res.errorMessage)
      }
    } finally {
      setLoading(false)
    }
  }, [coachFilter, endDate, onNotify, query, startDate, statusFilter, typeFilter])

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadHistory()
    }, 150)
    return () => clearTimeout(timer)
  }, [loadHistory, refreshTrigger])

  const handleInlineStatusChange = async (
    item: UnifiedCheckinHistoryItem,
    nextStatus: string
  ): Promise<void> => {
    const res =
      item.kind === 'member'
        ? await window.hwApi.updateMemberCheckin(item.id, {
            status: nextStatus as MemberCheckinStatus
          })
        : await window.hwApi.updateTrialCheckin(item.id, {
            status: nextStatus as TrialCheckinStatus
          })

    if (!res.success) {
      onNotify('error', 'Cập nhật trạng thái thất bại', res.errorMessage)
      return
    }
    setRows((prev) =>
      prev.map((r) =>
        r.id === item.id && r.kind === item.kind
          ? { ...r, status: nextStatus as UnifiedCheckinHistoryItem['status'] }
          : r
      )
    )
    onNotify('success', `Đã đổi trạng thái ${item.code} → ${nextStatus}`)
  }

  const handleConfirmDelete = async (): Promise<void> => {
    const item = confirmDeleteItem
    if (!item) return
    setDeletingItem(true)
    try {
      const res =
        item.kind === 'member'
          ? await window.hwApi.deleteMemberCheckin(item.id)
          : await window.hwApi.deleteTrialCheckin(item.id)
      if (!res.success) {
        onNotify('error', 'Xóa thất bại', res.errorMessage)
        return
      }
      setRows((prev) => prev.filter((r) => !(r.id === item.id && r.kind === item.kind)))
      setConfirmDeleteItem(null)
      onNotify('info', `Đã xóa ${item.code}`)
    } finally {
      setDeletingItem(false)
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    const res = await window.hwApi.exportCheckinsCsv(
      rows,
      `hw-lich-su-checkin-${startDate}-den-${endDate}.csv`
    )
    if (res.canceled) return
    if (res.success) {
      onNotify('success', `Đã xuất ${res.exportedCount ?? rows.length} dòng ra CSV`, res.filePath)
    } else {
      onNotify('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const allStatuses = Array.from(new Set([...MEMBER_CHECKIN_STATUSES, ...TRIAL_CHECKIN_STATUSES]))

  return (
    <div className="hw-card flex h-full min-h-0 flex-col overflow-hidden">
      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          {/* Type Tabs */}
          <div className="flex rounded-lg bg-[#F3F6FA] p-0.5 text-xs dark:bg-slate-950">
            {(['all', 'member', 'trial'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  typeFilter === t
                    ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                    : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
                }`}
              >
                {t === 'all' ? 'Tất cả' : t === 'member' ? 'Hội viên' : 'Trial'}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="hw-input w-36 py-1 text-xs"
            title="Từ ngày"
          />
          <span className="text-xs text-slate-400">→</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="hw-input w-36 py-1 text-xs"
            title="Đến ngày"
          />

          <select
            value={coachFilter}
            onChange={(e) => setCoachFilter(e.target.value)}
            className="hw-input w-32 py-1 text-xs"
          >
            <option value="">Tất cả HLV</option>
            {coaches.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="hw-input w-32 py-1 text-xs"
          >
            <option value="">Mọi trạng thái</option>
            {allStatuses.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-44">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên, Mã KH, SĐT..."
              className="hw-input py-1 pl-8 text-xs"
            />
          </div>

          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => void handleExportCsv()}
            className="hw-btn-secondary py-1 text-xs"
          >
            <Download className="h-3.5 w-3.5 text-[#1677FF]" />
            <span>Xuất CSV</span>
          </button>

          {canImport && (
            <button
              type="button"
              onClick={onOpenCsvImport}
              className="hw-btn-primary py-1 text-xs"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Nhập dữ liệu CSV cũ</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {loading && rows.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-xs text-[#64748B]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1677FF]" />
            Đang tải lịch sử check-in...
          </div>
        ) : rows.length === 0 ? (
          <div className="flex h-44 items-center justify-center text-xs text-[#64748B]">
            Không có bản ghi nào khớp bộ lọc.
          </div>
        ) : (
          <table className="w-full min-w-[920px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC] text-[12.5px] font-bold text-[#475569] dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left dark:border-slate-800">
                  Mã / Loại
                </th>
                <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left dark:border-slate-800">
                  Học viên / Khách
                </th>
                <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left dark:border-slate-800">
                  Ngày &amp; Khung giờ
                </th>
                <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left dark:border-slate-800">
                  HLV
                </th>
                <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left dark:border-slate-800">
                  Trạng thái
                </th>
                <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left dark:border-slate-800">
                  Ghi chú / Đánh giá
                </th>
                <th className="border-b border-[#E6ECF5] px-3 py-2.5 text-left dark:border-slate-800">
                  Người nhập
                </th>
                <th className="w-28 border-b border-[#E6ECF5] px-2 py-2.5 text-center dark:border-slate-800">
                  Thao tác
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr
                  key={`${item.kind}-${item.id}`}
                  className="border-b border-[#EEF2F7] hover:bg-[#F8FAFF] dark:border-slate-800/70 dark:hover:bg-slate-800/40"
                >
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div className="font-mono text-[12.5px] font-bold text-[#0D6EFD] dark:text-sky-400">
                      {item.code}
                    </div>
                    <span
                      className={`mt-0.5 inline-block rounded-full px-1.5 py-0 text-[9.5px] font-bold ${
                        item.kind === 'trial'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                      }`}
                    >
                      {item.kind === 'trial' ? 'Trial' : item.memberCode || 'Hội viên'}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#1E293B] dark:text-slate-100">
                        {item.customerName}
                      </span>
                      {item.isExtraSession && (
                        <span
                          title={item.extraSessionReason || 'Check-in ngoài gói / Buổi dư'}
                          className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0 text-[10.5px] font-bold text-amber-800"
                        >
                          Buổi dư
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-[#64748B] dark:text-slate-400">
                      {item.phone || '—'}
                      {item.packageLabel ? ` · ${item.packageLabel}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div className="font-mono font-semibold text-[#1E293B] dark:text-slate-200">
                      {formatYmdToDmy(item.checkinDate)}
                    </div>
                    <div className="text-[12px] text-[#64748B] dark:text-slate-400">
                      {item.timeSlot}
                      {item.arrivalTime ? ` · Đến ${item.arrivalTime}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 font-medium whitespace-nowrap text-[#334155] dark:text-slate-300">
                    {item.coachName}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <select
                      value={item.status}
                      onChange={(e) => void handleInlineStatusChange(item, e.target.value)}
                      className="hw-input w-32 py-1 text-[12.5px] font-semibold"
                    >
                      {item.kind === 'member' && item.status === 'Dời lịch' && (
                        <option value="Dời lịch" disabled>
                          Dời lịch (cũ)
                        </option>
                      )}
                      {(item.kind === 'member'
                        ? QUICK_CHECKIN_STATUSES
                        : TRIAL_CHECKIN_STATUSES
                      ).map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="max-w-[220px] truncate px-3 py-2 text-[12.5px] text-[#475569] dark:text-slate-400">
                    {item.extraSessionReason
                      ? `[Buổi dư: ${item.extraSessionReason}]${item.notes ? ` · ${item.notes}` : ''}`
                      : item.notes || '—'}
                  </td>
                  <td className="px-3 py-2 text-[12.5px] whitespace-nowrap text-[#64748B] dark:text-slate-400">
                    {item.createdByName || '—'}
                  </td>
                  <td className="px-2 py-2 text-center">
                    <div className="flex items-center justify-center gap-1">
                      {item.kind === 'trial' && onConvertTrial && (
                        <button
                          type="button"
                          onClick={() =>
                            onConvertTrial({
                              id: item.id,
                              trialCode: item.code,
                              customerName: item.customerName,
                              phone: item.phone,
                              checkinDate: item.checkinDate,
                              timeSlot: item.timeSlot,
                              arrivalTime: item.arrivalTime,
                              coachName: item.coachName,
                              status: item.status,
                              notes: item.notes
                            })
                          }
                          title="Chuyển khách Trial sang Gói tập / Thử thách"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11.5px] font-bold text-amber-800 transition-colors hover:bg-amber-100 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60"
                        >
                          <ArrowRightLeft className="h-3 w-3" />
                          <span>Lên gói</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteItem(item)}
                        title="Xóa bản ghi"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(confirmDeleteItem)}
        title="Xác nhận xóa lượt check-in?"
        description={
          confirmDeleteItem
            ? `Bạn chắc chắn muốn xóa lượt check-in ${confirmDeleteItem.code} (${confirmDeleteItem.customerName})?`
            : ''
        }
        confirmLabel="Xóa bản ghi"
        busy={deletingItem}
        onCancel={() => setConfirmDeleteItem(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
