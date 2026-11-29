import { useEffect, useMemo, useState } from 'react'
import {
  Calendar,
  CheckCircle2,
  Circle,
  Download,
  FileSpreadsheet,
  Filter,
  Loader2,
  Play,
  Search,
  Settings,
  Sparkles,
  Square,
  Tag,
  X
} from 'lucide-react'
import type {
  AdMarkerRule,
  LeadRow,
  ScanProgressEvent,
  SettingsSnapshot
} from '@shared/types'
import { AdMarkerManager } from '@renderer/components/AdMarkerManager'
import { LeadPreviewTable } from './LeadPreviewTable'
import {
  computeLeadKpis,
  filterLeadRows,
  getAdsSourceFilterOptions,
  getVnDatePreset,
  type QuickFilterChip
} from './kpi'

export function AdsReportView({
  settings,
  rows,
  startDate,
  endDate,
  isScanning,
  isPushingSheets,
  scanProgress,
  onChangeDateRange,
  onRunScan,
  onCancelScan,
  onPushSheets,
  onExportCsv,
  onSaveAdMarkerRules,
  onToggleRowApproved,
  onToggleBulkApproved,
  onCopyText,
  onOpenMessengerLink,
  onOpenSettings
}: {
  settings: SettingsSnapshot | null
  rows: LeadRow[]
  startDate: string
  endDate: string
  isScanning: boolean
  isPushingSheets: boolean
  scanProgress: ScanProgressEvent | null
  onChangeDateRange: (start: string, end: string) => void
  onRunScan: () => void
  onCancelScan: () => void
  onPushSheets: () => void
  onExportCsv: () => void
  onSaveAdMarkerRules: (rules: AdMarkerRule[]) => Promise<void>
  onToggleRowApproved: (id: string) => void
  onToggleBulkApproved: (ids: string[], checked: boolean) => void
  onCopyText: (label: string, text: string) => void
  onOpenMessengerLink: (url: string) => void
  onOpenSettings: () => void
}): JSX.Element {
  const [searchQuery, setSearchQuery] = useState('')
  const [quickFilter, setQuickFilter] = useState<QuickFilterChip>('all')
  const [adsSourceFilter, setAdsSourceFilter] = useState<string>('all')
  const [markerDrawerOpen, setMarkerDrawerOpen] = useState(false)

  const config = settings?.config
  const credentials = settings?.credentials
  const adMarkerRules = config?.adMarkerRules ?? []
  const activeMarkerCount = useMemo(
    () => adMarkerRules.filter((r) => r.enabled).length,
    [adMarkerRules]
  )

  const hasMetaConfig = Boolean(config?.systemUserToken && config?.pageId)
  const hasGeminiConfig = Boolean(config?.geminiApiKey)
  const hasSheetsConfig = Boolean(config?.googleSheetUrl && credentials?.configured)
  const isScanConfigured = hasMetaConfig && hasGeminiConfig

  const kpis = useMemo(() => computeLeadKpis(rows), [rows])
  const adsSourceOptions = useMemo(() => getAdsSourceFilterOptions(rows), [rows])

  // Reset Ads source filter if scanned rows no longer contain the previously selected Ad
  useEffect(() => {
    if (
      adsSourceFilter !== 'all' &&
      !adsSourceOptions.some((opt) => opt.adName === adsSourceFilter)
    ) {
      setAdsSourceFilter('all')
    }
  }, [adsSourceFilter, adsSourceOptions])

  // Allow Esc to close the slide-over drawer when not scanning
  useEffect(() => {
    if (!markerDrawerOpen) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !isScanning) {
        setMarkerDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isScanning, markerDrawerOpen])

  const filteredRows = useMemo(
    () => filterLeadRows(rows, searchQuery, quickFilter, adsSourceFilter),
    [rows, searchQuery, quickFilter, adsSourceFilter]
  )

  const approvedRowsCount = useMemo(
    () => rows.filter((r) => r.approved).length,
    [rows]
  )

  const applyPreset = (preset: 'today' | 'last7days' | 'thisMonth'): void => {
    const range = getVnDatePreset(preset)
    onChangeDateRange(range.startDate, range.endDate)
  }

  const progressPercent =
    scanProgress && scanProgress.total > 0
      ? Math.min(100, Math.round((scanProgress.current / scanProgress.total) * 100))
      : isScanning
        ? 15
        : 0

  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      {/* Single-Row Action-Oriented Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <Calendar className="h-3.5 w-3.5 text-zinc-400" />
            <input
              type="date"
              value={startDate}
              max={endDate}
              disabled={isScanning}
              onChange={(e) => onChangeDateRange(e.target.value, endDate)}
              className="bg-transparent font-mono text-xs text-zinc-800 focus:outline-none disabled:opacity-50 dark:text-zinc-200"
              aria-label="Từ ngày"
            />
            <span className="text-zinc-400">→</span>
            <input
              type="date"
              value={endDate}
              min={startDate}
              disabled={isScanning}
              onChange={(e) => onChangeDateRange(startDate, e.target.value)}
              className="bg-transparent font-mono text-xs text-zinc-800 focus:outline-none disabled:opacity-50 dark:text-zinc-200"
              aria-label="Đến ngày"
            />
          </div>

          {/* Quick date presets (UTC+7) */}
          <div className="flex items-center rounded-md border border-zinc-200 bg-zinc-50 p-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-950">
            <button
              type="button"
              disabled={isScanning}
              onClick={() => applyPreset('today')}
              className="rounded px-2 py-1 text-zinc-600 transition-colors duration-150 hover:bg-white hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              Hôm nay
            </button>
            <button
              type="button"
              disabled={isScanning}
              onClick={() => applyPreset('last7days')}
              className="rounded px-2 py-1 text-zinc-600 transition-colors duration-150 hover:bg-white hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              7 ngày qua
            </button>
            <button
              type="button"
              disabled={isScanning}
              onClick={() => applyPreset('thisMonth')}
              className="rounded px-2 py-1 text-zinc-600 transition-colors duration-150 hover:bg-white hover:text-zinc-900 disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              Tháng này
            </button>
          </div>
        </div>

        {/* Primary Operational Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isScanning}
            onClick={() => setMarkerDrawerOpen(true)}
            title="Cấu hình nhanh ánh xạ Icon đầu tin nhắn → Tên bài Ad"
            className="hw-btn-secondary"
          >
            <Tag className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Icon Ads ({activeMarkerCount})</span>
          </button>

          {isScanning ? (
            <button
              type="button"
              onClick={onCancelScan}
              title="Hủy tiến trình đang chạy (Esc)"
              className="hw-btn-danger"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Hủy</span>
              <span className="hw-kbd border-red-300 bg-red-100 text-red-700 dark:border-red-800 dark:bg-red-950 dark:text-red-300">
                Esc
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRunScan}
              disabled={!isScanConfigured || isPushingSheets}
              title="Quét hội thoại Fanpage & phân tích AI (Ctrl+R)"
              className="hw-btn-primary"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Quét báo cáo</span>
              <span className="ml-1 rounded bg-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 dark:bg-zinc-300 dark:text-zinc-800">
                Ctrl+R
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            disabled={rows.length === 0 || isScanning}
            title="Xuất danh sách ra file CSV (mở trực tiếp bằng Excel)"
            className="hw-btn-secondary"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất CSV</span>
          </button>

          <button
            type="button"
            onClick={onPushSheets}
            disabled={approvedRowsCount === 0 || isScanning || isPushingSheets}
            title="Đẩy các dòng đã chọn lên Google Sheets"
            className="hw-btn-emerald"
          >
            {isPushingSheets ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5" />
            )}
            <span>
              Đẩy lên Google Sheets{approvedRowsCount > 0 ? ` (${approvedRowsCount})` : ''}
            </span>
          </button>
        </div>
      </header>

      {/* Live Progress Bar Strip */}
      {isScanning && scanProgress && (
        <div className="shrink-0 border-b border-zinc-200 bg-zinc-50 px-5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-zinc-700 dark:text-zinc-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 dark:text-emerald-400" />
              {scanProgress.message}
            </span>
            {scanProgress.total > 0 && (
              <span className="font-mono text-zinc-500 dark:text-zinc-400">
                {scanProgress.current}/{scanProgress.total} hội thoại ({progressPercent}%)
              </span>
            )}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              style={{ width: `${progressPercent}%` }}
              className="h-full rounded-full bg-emerald-600 transition-[width] duration-150 dark:bg-emerald-500"
            />
          </div>
        </div>
      )}

      {/* Main Content Body */}
      <div className="flex flex-1 flex-col gap-4 overflow-hidden p-5">
        {/* Guided Onboarding Setup Card when API Keys are missing */}
        {!isScanConfigured && rows.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <div className="w-full max-w-xl rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                    Chào mừng đến với HW Manager
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    Hoàn tất các bước cấu hình một lần duy nhất bên dưới để bắt đầu quét hội thoại
                    Messenger, nhận diện nguồn Ads qua Icon và đồng bộ Google Sheets.
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-2.5 rounded-md border border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                <SetupChecklistRow
                  done={hasMetaConfig}
                  title="1. Kết nối Meta Fanpage (SYSTEM_USER_TOKEN & PAGE_ID)"
                  detail="Dùng để tải tin nhắn khách hàng từ Fanpage trong khoảng ngày chọn."
                />
                <SetupChecklistRow
                  done={hasGeminiConfig}
                  title="2. Cấu hình Gemini API Key (Mặc định: gemini-3.5-flash-lite)"
                  detail="Trích xuất tự động SĐT, tệp khách, lịch hẹn và nguồn Ads dự phòng."
                />
                <SetupChecklistRow
                  done={hasSheetsConfig}
                  title="3. Liên kết Google Sheets & file credentials.json (Tùy chọn khi xuất)"
                  detail="Đẩy báo cáo trực tiếp lên trang tính quản lý Lead của phòng tập."
                />
              </div>

              <div className="mt-5 flex items-center justify-between">
                <span className="text-xs text-zinc-500 dark:text-zinc-400">
                  Mọi thông tin bí mật chỉ lưu cục bộ tại máy của bạn.
                </span>
                <button type="button" onClick={onOpenSettings} className="hw-btn-primary">
                  <Settings className="h-4 w-4" />
                  <span>Mở Cài đặt ngay</span>
                  <span className="ml-1 rounded bg-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 dark:bg-zinc-300 dark:text-zinc-800">
                    Ctrl+,
                  </span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* 4-Card KPI Summary Strip */}
            <div className="grid shrink-0 grid-cols-4 gap-3">
              <KpiCard
                label="Tổng hội thoại"
                value={String(kpis.totalConversations)}
                sublabel={`Đã chọn đẩy: ${approvedRowsCount} dòng`}
              />
              <KpiCard
                label="Có SĐT"
                value={String(kpis.withPhoneCount)}
                sublabel={
                  kpis.totalConversations > 0
                    ? `Tỷ lệ xin SĐT: ${Math.round((kpis.withPhoneCount / kpis.totalConversations) * 100)}%`
                    : 'Chưa có dữ liệu'
                }
                accent="emerald"
              />
              <KpiCard
                label="Đã hẹn đến tập"
                value={String(kpis.bookedCount)}
                sublabel={
                  kpis.totalConversations > 0
                    ? `Tỷ lệ đặt hẹn: ${Math.round((kpis.bookedCount / kpis.totalConversations) * 100)}%`
                    : 'Chưa có dữ liệu'
                }
                accent="emerald"
              />
              <KpiCard
                label="Nguồn Ads nhiều nhất"
                value={kpis.topAdsSource}
                sublabel={
                  kpis.topAdsCount > 0 ? `${kpis.topAdsCount} hội thoại` : 'Chưa thống kê'
                }
                truncateValue
              />
            </div>

            {/* Search, Quick Filter Chips & Ads Source Filter */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <FilterChip
                  active={quickFilter === 'all'}
                  onClick={() => setQuickFilter('all')}
                  label={`Tất cả (${rows.length})`}
                />
                <FilterChip
                  active={quickFilter === 'booked'}
                  onClick={() => setQuickFilter('booked')}
                  label={`Đã hẹn (${kpis.bookedCount})`}
                />
                <FilterChip
                  active={quickFilter === 'has_phone'}
                  onClick={() => setQuickFilter('has_phone')}
                  label={`Có SĐT (${kpis.withPhoneCount})`}
                />

                {/* Quick Filter by Specific Ad Source */}
                {adsSourceOptions.length > 0 && (
                  <div className="ml-1 flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                    <Filter className="h-3 w-3 shrink-0 text-zinc-400" />
                    <select
                      value={adsSourceFilter}
                      onChange={(e) => setAdsSourceFilter(e.target.value)}
                      aria-label="Lọc theo Nguồn Ads"
                      className="max-w-52 bg-transparent py-0.5 text-xs font-medium text-zinc-700 focus:outline-none dark:text-zinc-200"
                    >
                      <option value="all" className="bg-white dark:bg-zinc-900">
                        Lọc Nguồn Ads: Tất cả ({adsSourceOptions.length})
                      </option>
                      {adsSourceOptions.map((opt) => (
                        <option
                          key={opt.adName}
                          value={opt.adName}
                          className="bg-white dark:bg-zinc-900"
                        >
                          {opt.matchedMarker ? `${opt.matchedMarker} ` : ''}
                          {opt.adName} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="relative w-72">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên khách, SĐT, nguồn Ads, tóm tắt..."
                  className="hw-input pl-8 text-xs"
                />
              </div>
            </div>

            {/* Scannable Preview Table or Ready Empty State */}
            {rows.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-300 bg-white/60 p-8 text-center dark:border-zinc-800 dark:bg-zinc-900/40">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Sẵn sàng quét dữ liệu hội thoại Fanpage
                </p>
                <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
                  Bấm{' '}
                  <button
                    type="button"
                    onClick={() => setMarkerDrawerOpen(true)}
                    className="font-semibold text-emerald-600 underline underline-offset-2 dark:text-emerald-400"
                  >
                    Icon Ads ({activeMarkerCount})
                  </button>{' '}
                  để gán icon câu chào (❤️, 🧡...) cho từng bài Ad, sau đó nhấn{' '}
                  <strong className="font-semibold text-zinc-700 dark:text-zinc-200">
                    Quét báo cáo (Ctrl+R)
                  </strong>
                  .
                </p>
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
                <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                  Không tìm thấy hội thoại khớp bộ lọc hiện tại
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('')
                    setQuickFilter('all')
                    setAdsSourceFilter('all')
                  }}
                  className="mt-3 hw-btn-secondary text-xs"
                >
                  Xóa bộ lọc tìm kiếm
                </button>
              </div>
            ) : (
              <LeadPreviewTable
                rows={filteredRows}
                onToggleRowApproved={onToggleRowApproved}
                onToggleAllApproved={(checked) =>
                  onToggleBulkApproved(
                    filteredRows.map((r) => r.id),
                    checked
                  )
                }
                onCopyText={onCopyText}
                onOpenMessengerLink={onOpenMessengerLink}
              />
            )}
          </>
        )}
      </div>

      {/* Slide-Over Quick Ad Marker Manager Drawer */}
      {markerDrawerOpen && (
        <div
          onClick={() => setMarkerDrawerOpen(false)}
          className="fixed inset-0 z-40 flex justify-end bg-black/35"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col border-l border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3.5 dark:border-zinc-800">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Nhận diện nguồn Ads bằng Icon đầu tin nhắn
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Cập nhật nhanh trước khi bấm Quét báo cáo · Tự động lưu vào cấu hình máy.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMarkerDrawerOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                aria-label="Đóng bảng Icon Ads"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <AdMarkerManager
                rules={adMarkerRules}
                onChangeRules={onSaveAdMarkerRules}
              />
            </div>

            <div className="flex items-center justify-between border-t border-zinc-200 px-5 py-3 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              <span>Nhấn Esc để đóng</span>
              <button
                type="button"
                onClick={() => setMarkerDrawerOpen(false)}
                className="hw-btn-primary text-xs"
              >
                Hoàn tất
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SetupChecklistRow({
  done,
  title,
  detail
}: {
  done: boolean
  title: string
  detail: string
}): JSX.Element {
  return (
    <div className="flex items-start gap-2.5">
      {done ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400 dark:text-zinc-600" />
      )}
      <div>
        <p
          className={`text-xs font-medium ${
            done
              ? 'text-zinc-900 dark:text-zinc-100'
              : 'text-zinc-700 dark:text-zinc-300'
          }`}
        >
          {title}
        </p>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{detail}</p>
      </div>
    </div>
  )
}

function KpiCard({
  label,
  value,
  sublabel,
  accent,
  truncateValue
}: {
  label: string
  value: string
  sublabel: string
  accent?: 'emerald'
  truncateValue?: boolean
}): JSX.Element {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">{label}</p>
      <p
        title={truncateValue ? value : undefined}
        className={`mt-1 font-semibold tracking-tight ${
          truncateValue ? 'truncate text-base' : 'text-xl'
        } ${
          accent === 'emerald'
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-zinc-900 dark:text-zinc-100'
        }`}
      >
        {value}
      </p>
      <p className="mt-0.5 truncate text-[11px] text-zinc-400 dark:text-zinc-500">{sublabel}</p>
    </div>
  )
}

function FilterChip({
  active,
  label,
  onClick
}: {
  active: boolean
  label: string
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-150 ${
        active
          ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
          : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800'
      }`}
    >
      {label}
    </button>
  )
}
