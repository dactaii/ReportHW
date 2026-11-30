import { useCallback, useEffect, useState } from 'react'
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  PieChart,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  Wallet
} from 'lucide-react'
import { formatVnd, type CashflowSummary } from '@shared/cashflow-helpers'
import { getVnTodayDateString } from '@shared/checkin-constants'
import { canImportCashflowCsv } from '@shared/rbac'
import type {
  AuthUserProfile,
  CashflowEntryRecord,
  CreateCashflowEntryPayload,
  SupabaseConnectionStatus,
  UpdateCashflowEntryPayload
} from '@shared/types'
import { CashflowBreakdownTab } from './CashflowBreakdownTab'
import { CashflowCsvImportModal } from './CashflowCsvImportModal'
import { CashflowLedgerTab } from './CashflowLedgerTab'
import { EditCashflowModal } from './EditCashflowModal'
import { QuickCashflowForm } from './QuickCashflowForm'

type CashflowSubTab = 'ledger' | 'breakdown'

const EMPTY_SUMMARY: CashflowSummary = {
  totalIncome: 0,
  totalExpense: 0,
  netCashflow: 0,
  incomeCount: 0,
  expenseCount: 0,
  expenseRatio: 0,
  categoryBreakdown: {
    expense: [],
    income: []
  }
}

export function CashflowView({
  currentUser,
  supabaseStatus,
  onNotify
}: {
  currentUser: AuthUserProfile
  supabaseStatus: SupabaseConnectionStatus
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()
  const [initYear, initMonth] = todayStr.split('-').map(Number)

  const [year, setYear] = useState(initYear)
  const [month, setMonth] = useState(initMonth)
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc')
  const [activeTab, setActiveTab] = useState<CashflowSubTab>('ledger')
  const [quickFormOpen, setQuickFormOpen] = useState(true)
  const [focusTrigger, setFocusTrigger] = useState(0)

  const [entries, setEntries] = useState<CashflowEntryRecord[]>([])
  const [filteredEntries, setFilteredEntries] = useState<CashflowEntryRecord[]>([])
  const [summary, setSummary] = useState<CashflowSummary>(EMPTY_SUMMARY)
  const [dailyNetMap, setDailyNetMap] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [realtimePulse, setRealtimePulse] = useState(0)

  const [editTarget, setEditTarget] = useState<CashflowEntryRecord | null>(null)
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<CashflowEntryRecord | null>(null)
  const [csvImportOpen, setCsvImportOpen] = useState(false)

  const isAdmin = canImportCashflowCsv(currentUser.role)
  const isCurrentMonth = year === initYear && month === initMonth

  // Subscribe to dedicated cashflow:realtime-update channel
  useEffect(() => {
    const off = window.hwApi.onCashflowRealtimeUpdate(() => {
      setRealtimePulse((p) => p + 1)
    })
    return () => off()
  }, [])

  const loadMonth = useCallback(async () => {
    setLoading(true)
    try {
      const res = await window.hwApi.listCashflowMonth({ year, month, sortOrder })
      if (res.success && res.data) {
        setEntries(res.data.entries)
        setSummary(res.data.summary)
        setDailyNetMap(res.data.dailyNetMap)
      } else if (res.errorMessage) {
        onNotify('error', 'Không thể tải sổ Chi & Thu', res.errorMessage)
      }
    } finally {
      setLoading(false)
    }
  }, [year, month, sortOrder, onNotify])

  useEffect(() => {
    void loadMonth()
  }, [loadMonth, realtimePulse])

  const handlePrevMonth = (): void => {
    if (month === 1) {
      setYear((y) => y - 1)
      setMonth(12)
    } else {
      setMonth((m) => m - 1)
    }
  }

  const handleNextMonth = (): void => {
    if (month === 12) {
      setYear((y) => y + 1)
      setMonth(1)
    } else {
      setMonth((m) => m + 1)
    }
  }

  const handleGoTodayMonth = (): void => {
    setYear(initYear)
    setMonth(initMonth)
  }

  const handleCreate = async (payload: CreateCashflowEntryPayload): Promise<boolean> => {
    setCreating(true)
    try {
      const res = await window.hwApi.createCashflowEntry(payload)
      if (res.success && res.data) {
        onNotify(
          'success',
          `Đã lưu phiếu ${res.data.entryType}`,
          `${res.data.description} — ${formatVnd(res.data.amount)}`
        )
        // If user created an entry in a different month, jump to that month so they see it immediately
        const [ey, em] = res.data.entryDate.split('-').map(Number)
        if (ey && em && (ey !== year || em !== month)) {
          setYear(ey)
          setMonth(em)
        } else {
          await loadMonth()
        }
        return true
      }
      onNotify('error', 'Lưu phiếu thất bại', res.errorMessage)
      return false
    } finally {
      setCreating(false)
    }
  }

  const handleSaveEdit = async (
    id: string,
    patch: UpdateCashflowEntryPayload
  ): Promise<boolean> => {
    setSavingEdit(true)
    try {
      const res = await window.hwApi.updateCashflowEntry(id, patch)
      if (res.success && res.data) {
        onNotify(
          'success',
          'Đã cập nhật phiếu Thu / Chi',
          `${res.data.description} — ${formatVnd(res.data.amount)}`
        )
        await loadMonth()
        return true
      }
      onNotify('error', 'Cập nhật phiếu thất bại', res.errorMessage)
      return false
    } finally {
      setSavingEdit(false)
    }
  }

  const handleConfirmDelete = async (): Promise<void> => {
    if (!deleteConfirmTarget) return
    setDeletingId(deleteConfirmTarget.id)
    try {
      const res = await window.hwApi.deleteCashflowEntry(deleteConfirmTarget.id)
      if (res.success) {
        onNotify(
          'info',
          'Đã xóa phiếu Thu / Chi',
          `${deleteConfirmTarget.description} (${formatVnd(deleteConfirmTarget.amount)})`
        )
        setDeleteConfirmTarget(null)
        await loadMonth()
      } else {
        onNotify('error', 'Xóa phiếu thất bại', res.errorMessage)
      }
    } finally {
      setDeletingId(null)
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    const targetRows = activeTab === 'ledger' ? filteredEntries : entries
    if (targetRows.length === 0) {
      onNotify('info', 'Không có dữ liệu', 'Sổ Chi & Thu tháng này hiện đang trống.')
      return
    }
    const mm = String(month).padStart(2, '0')
    const res = await window.hwApi.exportCashflowCsv(
      targetRows,
      dailyNetMap,
      `hw-chi-va-thu-T${mm}-${year}.csv`
    )
    if (res.canceled) return
    if (res.success) {
      onNotify(
        'success',
        `Đã xuất ${res.exportedCount ?? targetRows.length} phiếu ra CSV`,
        res.filePath
      )
    } else {
      onNotify('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const syncDot =
    supabaseStatus === 'connected'
      ? 'bg-emerald-500'
      : supabaseStatus === 'reconnecting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-slate-400'

  const syncLabel =
    supabaseStatus === 'connected'
      ? 'Realtime đã kết nối'
      : supabaseStatus === 'reconnecting'
        ? 'Đang đồng bộ lại...'
        : 'Chưa kết nối Realtime'

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* 1. Header Bar: Month Navigator + Realtime Badge + Actions */}
      <header className="hw-card flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#475569] transition-colors hover:bg-white hover:text-[#1677FF] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-400"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tháng trước</span>
            </button>
            <span className="px-3 text-xs font-extrabold text-[#1E293B] dark:text-slate-100">
              Tháng {String(month).padStart(2, '0')} / {year}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[#475569] transition-colors hover:bg-white hover:text-[#1677FF] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-400"
            >
              <span className="hidden sm:inline">Tháng sau</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!isCurrentMonth && (
            <button
              type="button"
              onClick={handleGoTodayMonth}
              className="hw-btn-secondary py-1 text-xs"
            >
              Tháng này
            </button>
          )}

          <span
            title={syncLabel}
            className="hidden items-center gap-1.5 rounded-full border border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-1 text-[12.5px] font-semibold text-[#475569] xl:inline-flex dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400"
          >
            <span className={`h-2 w-2 rounded-full ${syncDot}`} />
            {syncLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadMonth()}
            disabled={loading}
            title="Làm mới sổ Chi & Thu"
            className="hw-btn-secondary px-2.5 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setCsvImportOpen(true)}
              className="hw-btn-secondary py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
              <span>Nhập CSV cũ</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="hw-btn-secondary py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Xuất CSV</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickFormOpen((open) => {
                if (!open) {
                  setFocusTrigger((n) => n + 1)
                  return true
                }
                setFocusTrigger((n) => n + 1)
                return false
              })
            }}
            className="hw-btn-primary py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{quickFormOpen ? 'Thu gọn form nhập' : 'Tạo phiếu Thu / Chi'}</span>
          </button>
        </div>
      </header>

      {/* 2. 3 Prominent Summary KPI Cards */}
      <div className="grid shrink-0 grid-cols-1 gap-3 sm:grid-cols-3">
        {/* Card 1: TỔNG THU */}
        <div className="hw-card relative overflow-hidden px-4 py-3">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                TỔNG THU (Thực thu)
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
                {formatVnd(summary.totalIncome)}
              </p>
              <p className="mt-0.5 text-[12.5px] font-medium text-[#64748B] dark:text-slate-400">
                {summary.incomeCount} khoản thu trong tháng
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <ArrowDownCircle className="h-5 w-5" />
            </div>
          </div>
        </div>

        {/* Card 2: TỔNG CHI */}
        <div className="hw-card relative overflow-hidden px-4 py-3">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                TỔNG CHI (Thực chi)
              </p>
              <p className="mt-1 font-mono text-xl font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
                {formatVnd(summary.totalExpense)}
              </p>
              <p className="mt-0.5 text-[12.5px] font-medium text-[#64748B] dark:text-slate-400">
                {summary.expenseCount} khoản chi trong tháng
              </p>
            </div>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <ArrowUpCircle className="h-5 w-5" />
            </div>
          </div>
        </div>

        {/* Card 3: DOANH THU THUẦN */}
        <div className="hw-card relative overflow-hidden px-4 py-3">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
                DOANH THU THUẦN (Thu − Chi)
              </p>
              <p
                className={`mt-1 font-mono text-xl font-extrabold tabular-nums ${
                  summary.netCashflow >= 0
                    ? 'text-[#0D6EFD] dark:text-sky-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatVnd(summary.netCashflow, { showSign: true })}
              </p>
              <p className="mt-0.5 text-[12.5px] font-medium text-[#64748B] dark:text-slate-400">
                Tỷ lệ chi / thu:{' '}
                <strong className="text-[#1E293B] dark:text-slate-200">
                  {summary.totalIncome > 0 ? `${summary.expenseRatio.toFixed(1)}%` : '—'}
                </strong>
              </p>
            </div>
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                summary.netCashflow >= 0
                  ? 'bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/60 dark:text-sky-400'
                  : 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
              }`}
            >
              <Wallet className="h-5 w-5" />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Quick Entry Strip */}
      {quickFormOpen && (
        <QuickCashflowForm
          defaultDate={isCurrentMonth ? todayStr : `${year}-${String(month).padStart(2, '0')}-01`}
          submitting={creating}
          focusTrigger={focusTrigger}
          onSubmit={handleCreate}
        />
      )}

      {/* 4. Sub-Tab Switcher */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[#E6ECF5] bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
              activeTab === 'ledger'
                ? 'bg-[#EEF5FF] text-[#0D6EFD] shadow-[inset_0_0_0_1px_#BFD6FF] dark:bg-sky-950/70 dark:text-sky-300 dark:shadow-[inset_0_0_0_1px_#0369A1]'
                : 'text-[#64748B] hover:bg-[#F3F6FA] hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Sổ Thu - Chi tháng</span>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[12px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {entries.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('breakdown')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
              activeTab === 'breakdown'
                ? 'bg-[#EEF5FF] text-[#0D6EFD] shadow-[inset_0_0_0_1px_#BFD6FF] dark:bg-sky-950/70 dark:text-sky-300 dark:shadow-[inset_0_0_0_1px_#0369A1]'
                : 'text-[#64748B] hover:bg-[#F3F6FA] hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <PieChart className="h-3.5 w-3.5" />
            <span>Cơ cấu Chi &amp; Theo ngày</span>
          </button>
        </div>
      </div>

      {/* 5. Active Sub-Tab Body */}
      {activeTab === 'ledger' ? (
        <CashflowLedgerTab
          entries={entries}
          dailyNetMap={dailyNetMap}
          currentUser={currentUser}
          sortOrder={sortOrder}
          onToggleSortOrder={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
          onFilteredChange={setFilteredEntries}
          onEdit={(entry) => setEditTarget(entry)}
          onDelete={(entry) => setDeleteConfirmTarget(entry)}
        />
      ) : (
        <CashflowBreakdownTab entries={entries} summary={summary} />
      )}

      {/* Modals */}
      <EditCashflowModal
        entry={editTarget}
        saving={savingEdit}
        onClose={() => setEditTarget(null)}
        onSave={handleSaveEdit}
      />

      {isAdmin && (
        <CashflowCsvImportModal
          open={csvImportOpen}
          defaultYear={year}
          defaultMonth={month}
          onClose={() => setCsvImportOpen(false)}
          onImported={(res) => {
            onNotify(
              'success',
              `Đã nhập ${res.importedCount} phiếu Thu / Chi lên Supabase`,
              res.skippedDuplicates > 0
                ? `Đã tự động bỏ qua ${res.skippedDuplicates} dòng trùng lặp.`
                : undefined
            )
            void loadMonth()
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="hw-card w-full max-w-md p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                <Trash2 className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  Xác nhận xóa phiếu {deleteConfirmTarget.entryType}?
                </h3>
                <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
                  Phiếu <strong className="text-[#1E293B] dark:text-slate-200">{deleteConfirmTarget.description}</strong>{' '}
                  với số tiền{' '}
                  <strong className="font-mono text-rose-600 dark:text-rose-400">
                    {formatVnd(deleteConfirmTarget.amount)}
                  </strong>{' '}
                  sẽ bị xóa vĩnh viễn khỏi sổ quỹ.
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="hw-btn-secondary"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingId === deleteConfirmTarget.id}
                onClick={() => void handleConfirmDelete()}
                className="hw-btn-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa phiếu</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
