import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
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
import { getModifierKeyLabel } from '@shared/platform'
import type {
  AdMarkerRule,
  LeadRow,
  ScanProgressEvent,
  SettingsSnapshot
} from '@shared/types'
import { AdMarkerManager } from '@renderer/components/AdMarkerManager'
import { AdsSourceBarChartCard, AppointmentGaugeCard } from './AnalyticsCharts'
import { LeadPreviewTable } from './LeadPreviewTable'
import {
  computeAdsSourceChartData,
  computeAppointmentBreakdown,
  computeLeadKpis,
  filterLeadRows,
  getAdsSourceFilterOptions,
  getVnDatePreset,
  type QuickFilterChip
} from './kpi'

const MOD_KEY = getModifierKeyLabel()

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
  const [chartsModalOpen, setChartsModalOpen] = useState(false)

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
  const appointmentSegments = useMemo(() => computeAppointmentBreakdown(rows), [rows])
  const adsSourceBars = useMemo(() => computeAdsSourceChartData(rows, 6), [rows])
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

  // Allow Esc to close the Biểu đồ modal or Icon Ads drawer when not actively scanning
  useEffect(() => {
    if (!markerDrawerOpen && !chartsModalOpen) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !isScanning) {
        if (chartsModalOpen) setChartsModalOpen(false)
        else if (markerDrawerOpen) setMarkerDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [chartsModalOpen, isScanning, markerDrawerOpen])

  const filteredRows = useMemo(
    () => filterLeadRows(rows, searchQuery, quickFilter, adsSourceFilter),
    [rows, searchQuery, quickFilter, adsSourceFilter]
  )

  const approvedRowsCount = useMemo(
    () => rows.filter((r) => r.approved).length,
    [rows]
  )

  const todayRange = getVnDatePreset('today')
  const last7Range = getVnDatePreset('last7days')
  const monthRange = getVnDatePreset('thisMonth')

  const isPresetActive = (preset: 'today' | 'last7days' | 'thisMonth'): boolean => {
    const target =
      preset === 'today' ? todayRange : preset === 'last7days' ? last7Range : monthRange
    return startDate === target.startDate && endDate === target.endDate
  }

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
    <div className="flex h-full flex-col gap-3.5 overflow-hidden">
      {/* 1. Compact Control Toolbar Card */}
      <section className="hw-card shrink-0 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Date Range Inputs */}
            <div className="flex items-center gap-1.5 rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              <Calendar className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
              <input
                type="date"
                value={startDate}
                max={endDate}
                disabled={isScanning}
                onChange={(e) => onChangeDateRange(e.target.value, endDate)}
                className="bg-transparent font-mono text-xs font-medium text-[#1E293B] focus:outline-none disabled:opacity-50 dark:text-slate-200"
                aria-label="Từ ngày"
              />
              <span className="text-slate-400">→</span>
              <input
                type="date"
                value={endDate}
                min={startDate}
                disabled={isScanning}
                onChange={(e) => onChangeDateRange(startDate, e.target.value)}
                className="bg-transparent font-mono text-xs font-medium text-[#1E293B] focus:outline-none disabled:opacity-50 dark:text-slate-200"
                aria-label="Đến ngày"
              />
            </div>

            {/* Quick Date Preset Pills (UTC+7) */}
            <div className="flex items-center rounded-xl border border-[#E6ECF5] bg-[#F3F6FA] p-0.5 text-xs dark:border-slate-800 dark:bg-slate-950">
              <PresetPill
                label="Hôm nay"
                active={isPresetActive('today')}
                disabled={isScanning}
                onClick={() => applyPreset('today')}
              />
              <PresetPill
                label="7 ngày qua"
                active={isPresetActive('last7days')}
                disabled={isScanning}
                onClick={() => applyPreset('last7days')}
              />
              <PresetPill
                label="Tháng này"
                active={isPresetActive('thisMonth')}
                disabled={isScanning}
                onClick={() => applyPreset('thisMonth')}
              />
            </div>
          </div>

          {/* Primary Actions: Biểu đồ (On-Demand), Icon Ads (N), Quét báo cáo */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setChartsModalOpen(true)}
              title="Xem biểu đồ tỷ lệ trạng thái hẹn & phân bổ Nguồn Ads"
              className="hw-btn-secondary text-xs"
            >
              <BarChart3 className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
              <span>Biểu đồ</span>
            </button>

            <button
              type="button"
              disabled={isScanning}
              onClick={() => setMarkerDrawerOpen(true)}
              title="Cấu hình nhanh ánh xạ Icon đầu tin nhắn → Tên bài Ad"
              className="hw-btn-secondary text-xs"
            >
              <Tag className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
              <span>Icon Ads ({activeMarkerCount})</span>
            </button>

            {isScanning ? (
              <button
                type="button"
                onClick={onCancelScan}
                title="Hủy tiến trình đang chạy (Esc)"
                className="hw-btn-danger text-xs"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Hủy</span>
                <span className="rounded border border-rose-300 bg-rose-100 px-1.5 py-0.5 font-mono text-[12px] text-rose-700 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300">
                  Esc
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onRunScan}
                disabled={!isScanConfigured || isPushingSheets}
                title={`Quét hội thoại Fanpage & phân tích AI (${MOD_KEY}+R)`}
                className="hw-btn-primary text-xs"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Quét báo cáo</span>
                <span className="ml-0.5 rounded-md bg-white/20 px-1.5 py-0.5 font-mono text-[12px] text-white">
                  {MOD_KEY}+R
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Inline Live Scan Progress Bar */}
        {isScanning && scanProgress && (
          <div className="mt-3 border-t border-[#EEF2F7] pt-2.5 dark:border-slate-800">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-semibold text-[#1E293B] dark:text-slate-200">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1677FF] dark:text-sky-400" />
                {scanProgress.message}
              </span>
              {scanProgress.total > 0 && (
                <span className="font-mono text-[12.5px] font-medium text-[#0D6EFD] dark:text-sky-400">
                  {scanProgress.current}/{scanProgress.total} hội thoại ({progressPercent}%)
                </span>
              )}
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#E6ECF5] dark:bg-slate-800">
              <div
                style={{
                  width: `${progressPercent}%`,
                  background: 'linear-gradient(90deg, #1677FF 0%, #0EA5E9 100%)'
                }}
                className="h-full rounded-full transition-[width] duration-150"
              />
            </div>
          </div>
        )}
      </section>

      {/* Friendly Onboarding Banner Card when API Credentials are Missing */}
      {!isScanConfigured && (
        <section className="hw-card shrink-0 border-[#CFE0FF] bg-gradient-to-r from-white to-[#F5F9FF] p-4 dark:border-sky-900/60 dark:from-slate-900 dark:to-slate-900">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950/70 dark:text-sky-400">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  Hoàn tất kết nối ban đầu cho HW Manager
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                  Thiết lập một lần duy nhất để tự động quét tin nhắn Fanpage, nhận diện Icon Ads
                  và đồng bộ Google Sheets.
                </p>
              </div>
            </div>

            <button type="button" onClick={onOpenSettings} className="hw-btn-primary text-xs">
              <Settings className="h-3.5 w-3.5" />
              <span>Mở Cài đặt ngay</span>
              <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[12px] text-white">
                {MOD_KEY}+,
              </span>
            </button>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-2.5 border-t border-[#E6ECF5] pt-3 md:grid-cols-3 dark:border-slate-800">
            <SetupChecklistRow
              done={hasMetaConfig}
              title="1. Meta Fanpage"
              detail="Nhập SYSTEM_USER_TOKEN & PAGE_ID"
            />
            <SetupChecklistRow
              done={hasGeminiConfig}
              title="2. Gemini AI Key"
              detail="Trích xuất SĐT, lịch hẹn & tệp khách"
            />
            <SetupChecklistRow
              done={hasSheetsConfig}
              title="3. Google Sheets"
              detail="URL trang tính & credentials.json"
            />
          </div>
        </section>
      )}

      {/* 2. Spacious Full-Height Scannable Lead Table Card */}
      <section className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Card Header Bar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          <div>
            <h3 className="text-[14px] font-bold text-[#1E293B] dark:text-slate-100">
              Danh sách hội thoại &amp; Khách hàng tiềm năng
            </h3>
            <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
              Hiển thị <strong>{filteredRows.length}</strong>/{rows.length} hội thoại · Đã chọn đẩy
              Sheets: <strong>{approvedRowsCount}</strong> dòng
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportCsv}
              disabled={rows.length === 0 || isScanning}
              title="Xuất danh sách ra file CSV (mở trực tiếp bằng Excel)"
              className="hw-btn-secondary text-xs"
            >
              <Download className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
              <span>Xuất CSV</span>
            </button>

            <button
              type="button"
              onClick={onPushSheets}
              disabled={approvedRowsCount === 0 || isScanning || isPushingSheets}
              title="Đẩy các dòng đã chọn lên Google Sheets"
              className="hw-btn-emerald text-xs"
            >
              {isPushingSheets ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              <span>
                Đẩy Google Sheets{approvedRowsCount > 0 ? ` (${approvedRowsCount})` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Search, Quick Filter Chips & Nguồn Ads Dropdown */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 bg-[#FBFCFE] px-4 py-2.5 dark:bg-slate-900/60">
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
              active={quickFilter === 'considering'}
              onClick={() => setQuickFilter('considering')}
              label={`Cân nhắc (${kpis.consideringCount})`}
            />
            <FilterChip
              active={quickFilter === 'has_phone'}
              onClick={() => setQuickFilter('has_phone')}
              label={`Có SĐT (${kpis.withPhoneCount})`}
            />
            <FilterChip
              active={quickFilter === 'marker_matched'}
              onClick={() => setQuickFilter('marker_matched')}
              label={`Khớp Icon (${kpis.markerMatchedCount})`}
            />

            {adsSourceOptions.length > 0 && (
              <div className="ml-0.5 flex items-center gap-1.5 rounded-full border border-[#DCE4F0] bg-white px-2.5 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                <Filter className="h-3 w-3 shrink-0 text-[#1677FF] dark:text-sky-400" />
                <select
                  value={adsSourceFilter}
                  onChange={(e) => setAdsSourceFilter(e.target.value)}
                  aria-label="Lọc theo Nguồn Ads"
                  className="max-w-52 bg-transparent py-0.5 text-xs font-medium text-[#1E293B] focus:outline-none dark:text-slate-200"
                >
                  <option value="all" className="bg-white dark:bg-slate-900">
                    Lọc Nguồn Ads: Tất cả ({adsSourceOptions.length})
                  </option>
                  {adsSourceOptions.map((opt) => (
                    <option
                      key={opt.adName}
                      value={opt.adName}
                      className="bg-white dark:bg-slate-900"
                    >
                      {opt.matchedMarker ? `${opt.matchedMarker} ` : ''}
                      {opt.adName} ({opt.count})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="relative w-64 min-w-[230px]">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên khách, SĐT, nguồn Ads, tóm tắt..."
              className="hw-input py-1.5 pl-8 text-xs"
            />
          </div>
        </div>

        {/* Table Body or Empty State */}
        {rows.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center border-t border-[#EEF2F7] px-6 py-12 text-center dark:border-slate-800">
            <p className="text-sm font-bold text-[#1E293B] dark:text-slate-200">
              Sẵn sàng quét dữ liệu hội thoại Fanpage
            </p>
            <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
              Bấm{' '}
              <button
                type="button"
                onClick={() => setMarkerDrawerOpen(true)}
                className="font-bold text-[#0D6EFD] underline underline-offset-2 dark:text-sky-400"
              >
                Icon Ads ({activeMarkerCount})
              </button>{' '}
              để gán icon câu chào (❤️, 🧡...) cho từng bài Ad, sau đó nhấn{' '}
              <strong className="font-semibold text-[#1E293B] dark:text-slate-200">
                Quét báo cáo ({MOD_KEY}+R)
              </strong>
              .
            </p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center border-t border-[#EEF2F7] px-6 py-10 text-center dark:border-slate-800">
            <p className="text-sm font-semibold text-[#1E293B] dark:text-slate-300">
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
      </section>

      {/* On-Demand Analytics Charts Modal ("Biểu đồ") */}
      {chartsModalOpen && (
        <div
          onClick={() => setChartsModalOpen(false)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/35 p-5"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#E6ECF5] bg-[#F3F6FA] shadow-2xl dark:border-slate-800 dark:bg-slate-950"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#E6ECF5] bg-white px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950 dark:text-sky-400">
                  <BarChart3 className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                    Biểu đồ phân tích Báo cáo Ads
                  </h2>
                  <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                    Nhấn trực tiếp vào vùng biểu đồ hoặc cột Nguồn Ads để lọc nhanh bảng dữ liệu.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setChartsModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Đóng biểu đồ"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body: Compact Summary Stats + 2 Side-by-Side Pure SVG Charts */}
            <div className="flex-1 space-y-3.5 overflow-y-auto p-5">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <CompactStatPill
                  label="Tổng hội thoại"
                  value={String(kpis.totalConversations)}
                  accentClass="text-[#12B5B0]"
                />
                <CompactStatPill
                  label="Có SĐT"
                  value={`${kpis.withPhoneCount} (${kpis.phoneRatePercent}%)`}
                  accentClass="text-[#FFA000]"
                />
                <CompactStatPill
                  label="Đã hẹn đến tập"
                  value={`${kpis.bookedCount} (${kpis.bookedRatePercent}%)`}
                  accentClass="text-[#10B981]"
                />
                <CompactStatPill
                  label="Khớp Icon Ads"
                  value={`${kpis.markerMatchedCount} (${kpis.markerMatchRatePercent}%)`}
                  accentClass="text-[#0B5ED7] dark:text-sky-400"
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <AppointmentGaugeCard
                    total={rows.length}
                    segments={appointmentSegments}
                    activeFilter={quickFilter}
                    onSelectFilter={setQuickFilter}
                  />
                </div>
                <div className="lg:col-span-7">
                  <AdsSourceBarChartCard
                    bars={adsSourceBars}
                    selectedAdsSource={adsSourceFilter}
                    onSelectAdsSource={setAdsSourceFilter}
                  />
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-[#E6ECF5] bg-white px-5 py-3 text-xs text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <span>Nhấn Esc hoặc vùng ngoài để đóng</span>
              <button
                type="button"
                onClick={() => setChartsModalOpen(false)}
                className="hw-btn-primary text-xs"
              >
                Đóng biểu đồ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Quick Ad Marker Manager Drawer (Strictly inside Báo cáo Ads) */}
      {markerDrawerOpen && (
        <div
          onClick={() => setMarkerDrawerOpen(false)}
          className="fixed inset-0 z-40 flex justify-end bg-slate-900/30"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-xl flex-col border-l border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-[#E6ECF5] px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  Nhận diện nguồn Ads bằng Icon đầu tin nhắn
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                  Cập nhật nhanh trước khi bấm Quét báo cáo · Tự động lưu vào cấu hình máy.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMarkerDrawerOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Đóng bảng Icon Ads"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-5 dark:bg-slate-950/50">
              <AdMarkerManager
                rules={adMarkerRules}
                onChangeRules={onSaveAdMarkerRules}
              />
            </div>

            <div className="flex items-center justify-between border-t border-[#E6ECF5] bg-white px-5 py-3 text-xs text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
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

function PresetPill({
  label,
  active,
  disabled,
  onClick
}: {
  label: string
  active: boolean
  disabled?: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors duration-150 disabled:opacity-50 ${
        active
          ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
          : 'text-[#64748B] hover:bg-white/70 hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-200'
      }`}
    >
      {label}
    </button>
  )
}

function CompactStatPill({
  label,
  value,
  accentClass
}: {
  label: string
  value: string
  accentClass: string
}): JSX.Element {
  return (
    <div className="hw-card px-3.5 py-2.5">
      <p className="text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">{label}</p>
      <p className={`mt-0.5 text-base font-extrabold tracking-tight ${accentClass}`}>{value}</p>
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
    <div className="flex items-start gap-2 rounded-xl border border-[#E6ECF5] bg-white/90 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60">
      {done ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
      ) : (
        <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 dark:text-slate-600" />
      )}
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[#1E293B] dark:text-slate-100">{title}</p>
        <p className="truncate text-[12.5px] text-[#64748B] dark:text-slate-400">{detail}</p>
      </div>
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
      className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-150 ${
        active
          ? 'hw-nav-pill-active border-transparent'
          : 'border-[#DCE4F0] bg-white text-[#475569] hover:border-[#B8C7E0] hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
      }`}
    >
      {label}
    </button>
  )
}
