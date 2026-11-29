import { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronsRight, RefreshCw, WifiOff, X } from 'lucide-react'
import type {
  AdMarkerRule,
  AppConfig,
  LeadRow,
  LogEntry,
  ModuleId,
  ScanProgressEvent,
  ServiceAccountInfo,
  SettingsSnapshot,
  ThemePreference
} from '@shared/types'
import { AdMarkerManager } from './components/AdMarkerManager'
import { LogDrawer } from './components/LogDrawer'
import { RightLeadPanel } from './components/RightLeadPanel'
import { Sidebar } from './components/Sidebar'
import { ToastHost, type ToastItem } from './components/ToastHost'
import { TopHeader } from './components/TopHeader'
import { AdsReportView } from './modules/ads-report/AdsReportView'
import { getVnDatePreset } from './modules/ads-report/kpi'
import { ComingSoonView } from './modules/coming-soon/ComingSoonView'
import { SettingsView } from './modules/settings/SettingsView'

const BREADCRUMB_TITLES: Record<ModuleId, string> = {
  'ads-report': 'Báo cáo Ads Lead',
  settings: 'Cài đặt hệ thống',
  'checkin-schedule': 'Check-in & Lịch Coach',
  'members-packages': 'Học viên & Gói tập'
}

export function App(): JSX.Element {
  const initialRange = getVnDatePreset('last7days')

  const [activeModule, setActiveModule] = useState<ModuleId>('ads-report')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [rightPanelCollapsed, setRightPanelCollapsed] = useState(false)
  const [markerDrawerOpen, setMarkerDrawerOpen] = useState(false)

  const [settings, setSettings] = useState<SettingsSnapshot | null>(null)
  const [rows, setRows] = useState<LeadRow[]>([])
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null)
  const [focusLeadNonce, setFocusLeadNonce] = useState(0)
  const [viewAllNonce, setViewAllNonce] = useState(0)

  const [startDate, setStartDate] = useState(initialRange.startDate)
  const [endDate, setEndDate] = useState(initialRange.endDate)
  const [isScanning, setIsScanning] = useState(false)
  const [isPushingSheets, setIsPushingSheets] = useState(false)
  const [scanProgress, setScanProgress] = useState<ScanProgressEvent | null>(null)
  const [isOffline, setIsOffline] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [logsExpanded, setLogsExpanded] = useState(false)
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const pushToast = useCallback(
    (type: ToastItem['type'], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }])
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id))
      }, 4500)
    },
    []
  )

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  // Apply Light-First / Dark / System theme cleanly to document root
  useEffect(() => {
    const theme: ThemePreference = settings?.config.theme ?? 'light'
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')

    const applyTheme = (): void => {
      const shouldUseDark =
        theme === 'dark' || (theme === 'system' && mediaQuery.matches)
      document.documentElement.classList.toggle('dark', shouldUseDark)
    }

    applyTheme()
    mediaQuery.addEventListener('change', applyTheme)
    return () => mediaQuery.removeEventListener('change', applyTheme)
  }, [settings?.config.theme])

  // Initial settings, logs, and IPC event subscriptions
  useEffect(() => {
    void window.hwApi.getSettings().then((snap) => setSettings(snap))
    void window.hwApi.getRecentLogs().then((recent) => setLogs(recent))

    const offProgress = window.hwApi.onScanProgress((event) => {
      setScanProgress(event)
      if (event.latestRow) {
        const incoming = event.latestRow
        setRows((prev) => {
          const idx = prev.findIndex((r) => r.id === incoming.id)
          if (idx === -1) return [...prev, incoming]
          const copy = [...prev]
          copy[idx] = incoming
          return copy
        })
      }
    })

    const offLog = window.hwApi.onLogEntry((entry) => {
      setLogs((prev) => [...prev.slice(-299), entry])
    })

    const offNav = window.hwApi.onNavigate((moduleId) => {
      setActiveModule(moduleId)
    })

    return () => {
      offProgress()
      offLog()
      offNav()
    }
  }, [])

  const handleRunScan = useCallback(async () => {
    if (isScanning || isPushingSheets) return
    const cfg = settings?.config
    if (!cfg?.systemUserToken || !cfg?.pageId || !cfg?.geminiApiKey) {
      pushToast(
        'info',
        'Cần cấu hình API trước khi quét',
        'Vui lòng nhập Meta Token, Page ID và Gemini API Key trong mục Cài đặt.'
      )
      setActiveModule('settings')
      return
    }

    setActiveModule('ads-report')
    setIsScanning(true)
    setSelectedLeadId(null)
    setRows([])
    setScanProgress({
      phase: 'precheck',
      current: 0,
      total: 0,
      message: 'Đang kiểm tra kết nối mạng...'
    })

    try {
      const result = await window.hwApi.startScan({ startDate, endDate })
      setRows(result.rows)

      if (result.status === 'offline') {
        setIsOffline(true)
        pushToast(
          'error',
          'Không có kết nối Internet',
          result.errorMessage ?? 'Vui lòng kiểm tra mạng và thử lại.'
        )
      } else if (result.status === 'cancelled') {
        setIsOffline(false)
        pushToast(
          'info',
          'Đã hủy quét báo cáo',
          `Đã giữ lại ${result.rows.length} hội thoại đã phân tích trong bảng.`
        )
      } else if (result.status === 'error') {
        pushToast(
          'error',
          'Quét báo cáo gặp sự cố',
          result.errorMessage ?? 'Kiểm tra nhật ký hoạt động để xem chi tiết.'
        )
      } else {
        setIsOffline(false)
        pushToast(
          'success',
          `Hoàn tất quét ${result.rows.length} hội thoại`,
          result.failedCount > 0
            ? `Có ${result.failedCount} dòng cần kiểm tra thủ công.`
            : 'Dữ liệu đã sẵn sàng để xem trước và đẩy lên Google Sheets.'
        )
      }
    } catch (err) {
      pushToast(
        'error',
        'Lỗi thực thi quét báo cáo',
        err instanceof Error ? err.message : String(err)
      )
    } finally {
      setIsScanning(false)
    }
  }, [endDate, isPushingSheets, isScanning, pushToast, settings, startDate])

  const handleCancelScan = useCallback(async () => {
    if (!isScanning) return
    await window.hwApi.cancelActiveJob()
  }, [isScanning])

  // Global Desktop Hotkeys: Ctrl+R (Run Scan), Ctrl+, (Settings), Esc (Cancel Job / Close Drawer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        void handleRunScan()
      } else if (mod && e.key === ',') {
        e.preventDefault()
        setActiveModule('settings')
      } else if (e.key === 'Escape') {
        if (isScanning) {
          e.preventDefault()
          void handleCancelScan()
        } else if (markerDrawerOpen) {
          e.preventDefault()
          setMarkerDrawerOpen(false)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleCancelScan, handleRunScan, isScanning, markerDrawerOpen])

  const handlePushSheets = async (): Promise<void> => {
    const approvedRows = rows.filter((r) => r.approved)
    if (approvedRows.length === 0) {
      pushToast('info', 'Chưa chọn dòng nào', 'Hãy tích chọn ít nhất 1 dòng trong bảng.')
      return
    }

    if (!settings?.config.googleSheetUrl || !settings.credentials.configured) {
      pushToast(
        'info',
        'Chưa cấu hình Google Sheets',
        'Vui lòng nhập GOOGLE_SHEET_URL và nạp file credentials.json trong mục Cài đặt.'
      )
      setActiveModule('settings')
      return
    }

    setIsPushingSheets(true)
    try {
      const res = await window.hwApi.pushToSheets(approvedRows)
      if (res.offline) {
        setIsOffline(true)
        pushToast('error', 'Không có kết nối Internet', res.errorMessage)
      } else if (res.success) {
        setIsOffline(false)
        pushToast(
          'success',
          `Đã đẩy ${res.appendedCount} dòng lên Google Sheets`,
          `Trang tính: ${res.worksheetName ?? settings.config.worksheetName}`
        )
      } else {
        pushToast('error', 'Đẩy Google Sheets thất bại', res.errorMessage)
      }
    } finally {
      setIsPushingSheets(false)
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    const res = await window.hwApi.exportCsv(
      rows,
      `hw-leads-${startDate}-den-${endDate}.csv`
    )
    if (res.canceled) return
    if (res.success) {
      pushToast(
        'success',
        `Đã xuất ${res.exportedCount ?? rows.length} dòng ra CSV`,
        res.filePath
      )
    } else {
      pushToast('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const handleSaveConfig = async (partial: Partial<AppConfig>): Promise<void> => {
    const updated = await window.hwApi.saveConfig(partial)
    setSettings(updated)
    pushToast('success', 'Đã lưu cài đặt hệ thống')
  }

  const handleSaveAdMarkerRules = async (nextRules: AdMarkerRule[]): Promise<void> => {
    const updated = await window.hwApi.saveConfig({ adMarkerRules: nextRules })
    setSettings(updated)
    pushToast(
      'success',
      `Đã cập nhật quy tắc Icon Ads (${nextRules.filter((r) => r.enabled).length} đang bật)`
    )
  }

  const handleCycleTheme = async (): Promise<void> => {
    const current = settings?.config.theme ?? 'light'
    const next: ThemePreference =
      current === 'light' ? 'dark' : current === 'dark' ? 'system' : 'light'
    const updated = await window.hwApi.saveConfig({ theme: next })
    setSettings(updated)
  }

  const handleCheckConnection = async (): Promise<void> => {
    const res = await window.hwApi.checkConnectivity()
    setIsOffline(!res.online)
    if (res.online) {
      pushToast(
        'success',
        'Kết nối Internet ổn định',
        res.latencyMs !== undefined ? `Độ trễ phản hồi: ${res.latencyMs}ms` : undefined
      )
    } else {
      pushToast('error', 'Không có kết nối Internet', res.errorMessage)
    }
  }

  const handleCopyText = (label: string, text: string): void => {
    if (!text) return
    void navigator.clipboard.writeText(text)
    pushToast('success', `Đã sao chép ${label}`, text)
  }

  const handleCredentialsChanged = (info: ServiceAccountInfo): void => {
    setSettings((prev) => (prev ? { ...prev, credentials: info } : prev))
    pushToast('success', 'Đã nạp credentials.json hợp lệ', info.clientEmail)
  }

  const handleClearCredentials = async (): Promise<void> => {
    const updated = await window.hwApi.clearCredentials()
    setSettings(updated)
    pushToast('info', 'Đã gỡ bỏ credentials.json')
  }

  const adMarkerRules = settings?.config.adMarkerRules ?? []
  const activeMarkerCount = useMemo(
    () => adMarkerRules.filter((r) => r.enabled).length,
    [adMarkerRules]
  )
  const errorLogCount = useMemo(
    () => logs.filter((l) => l.level === 'error').length,
    [logs]
  )
  const alertLogCount = useMemo(
    () => logs.filter((l) => l.level === 'error' || l.level === 'warn').length,
    [logs]
  )

  const handleSelectLeadFromRightPanel = (row: LeadRow): void => {
    setActiveModule('ads-report')
    setSelectedLeadId((prev) => (prev === row.id ? null : row.id))
    setFocusLeadNonce((n) => n + 1)
  }

  const handleViewAllLeads = (): void => {
    setActiveModule('ads-report')
    setSelectedLeadId(null)
    setViewAllNonce((n) => n + 1)
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F3F6FA] text-[#1E293B] dark:bg-slate-950 dark:text-slate-100">
      {/* Top Enterprise Header Bar */}
      <TopHeader
        activeModule={activeModule}
        activeMarkerCount={activeMarkerCount}
        alertLogCount={alertLogCount}
        logsExpanded={logsExpanded}
        isOffline={isOffline}
        isScanning={isScanning}
        onSelectModule={setActiveModule}
        onOpenMarkerDrawer={() => setMarkerDrawerOpen(true)}
        onToggleLogs={() => setLogsExpanded((e) => !e)}
        onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
        onRunScan={() => void handleRunScan()}
        onCheckConnection={() => void handleCheckConnection()}
      />

      {/* Offline Connectivity Banner */}
      {isOffline && (
        <div className="flex shrink-0 items-center justify-between border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Không có kết nối Internet (No Internet Connection):</strong> Bạn vẫn có thể
              xem cài đặt, nhật ký và xuất bảng hiện tại ra CSV. Hãy kiểm tra mạng trước khi quét
              Meta hoặc đẩy Google Sheets.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleCheckConnection()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 transition-colors duration-150 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-900/60 dark:text-amber-100 dark:hover:bg-amber-900"
          >
            <RefreshCw className="h-3 w-3" />
            Kiểm tra lại
          </button>
        </div>
      )}

      {/* Contextual Breadcrumb Bar on Canvas Background */}
      <div className="flex shrink-0 items-center justify-between px-4 pt-2.5 pb-1 text-xs">
        <nav className="flex items-center gap-1.5 text-[#64748B] dark:text-slate-400" aria-label="Breadcrumb">
          <button
            type="button"
            onClick={() => setActiveModule('ads-report')}
            className="font-medium transition-colors duration-150 hover:text-[#0D6EFD] dark:hover:text-sky-400"
          >
            Trang chủ
          </button>
          <ChevronsRight className="h-3.5 w-3.5 text-slate-400" />
          <span className="font-semibold text-[#1E293B] dark:text-slate-100">
            {BREADCRUMB_TITLES[activeModule]}
          </span>
        </nav>

        <span className="hidden text-[11px] text-[#64748B] md:inline dark:text-slate-500">
          Múi giờ chuẩn: Asia/Ho_Chi_Minh (UTC+7)
        </span>
      </div>

      {/* 3-Column Enterprise Dashboard Body */}
      <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden px-4 pt-1.5 pb-3">
        <Sidebar
          activeModule={activeModule}
          collapsed={sidebarCollapsed}
          theme={settings?.config.theme ?? 'light'}
          appVersion={settings?.appVersion ?? '1.2.0'}
          activeMarkerCount={activeMarkerCount}
          logsCount={logs.length}
          errorLogCount={errorLogCount}
          logsExpanded={logsExpanded}
          onSelectModule={setActiveModule}
          onOpenMarkerDrawer={() => setMarkerDrawerOpen(true)}
          onToggleLogs={() => setLogsExpanded((e) => !e)}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onCycleTheme={() => void handleCycleTheme()}
        />

        {/* Center Workspace */}
        <main className="min-w-0 flex-1 overflow-hidden">
          {activeModule === 'ads-report' && (
            <AdsReportView
              settings={settings}
              rows={rows}
              selectedLeadId={selectedLeadId}
              focusLeadNonce={focusLeadNonce}
              viewAllNonce={viewAllNonce}
              startDate={startDate}
              endDate={endDate}
              isScanning={isScanning}
              isPushingSheets={isPushingSheets}
              scanProgress={scanProgress}
              onChangeDateRange={(s, e) => {
                setStartDate(s)
                setEndDate(e)
              }}
              onRunScan={() => void handleRunScan()}
              onCancelScan={() => void handleCancelScan()}
              onPushSheets={() => void handlePushSheets()}
              onExportCsv={() => void handleExportCsv()}
              onOpenMarkerDrawer={() => setMarkerDrawerOpen(true)}
              onSelectLeadId={setSelectedLeadId}
              onToggleRowApproved={(id) =>
                setRows((prev) =>
                  prev.map((r) => (r.id === id ? { ...r, approved: !r.approved } : r))
                )
              }
              onToggleBulkApproved={(ids, checked) => {
                const targetSet = new Set(ids)
                setRows((prev) =>
                  prev.map((r) => (targetSet.has(r.id) ? { ...r, approved: checked } : r))
                )
              }}
              onCopyText={handleCopyText}
              onOpenMessengerLink={(url) => void window.hwApi.openExternalUrl(url)}
              onOpenSettings={() => setActiveModule('settings')}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsView
              settings={settings}
              onSaveConfig={handleSaveConfig}
              onSaveAdMarkerRules={handleSaveAdMarkerRules}
              onCredentialsChanged={handleCredentialsChanged}
              onClearCredentials={handleClearCredentials}
              onCheckConnection={handleCheckConnection}
              onOpenLogsFolder={() => void window.hwApi.openLogsFolder()}
              onOpenUserDataFolder={() => void window.hwApi.openUserDataFolder()}
            />
          )}

          {(activeModule === 'checkin-schedule' || activeModule === 'members-packages') && (
            <ComingSoonView
              moduleId={activeModule}
              onBackToAdsReport={setActiveModule}
            />
          )}
        </main>

        {/* Right Contextual Panel (on Dashboard Ads view) */}
        {activeModule === 'ads-report' && (
          <RightLeadPanel
            pageId={settings?.config.pageId}
            rows={rows}
            selectedLeadId={selectedLeadId}
            collapsed={rightPanelCollapsed}
            isScanning={isScanning}
            isPushingSheets={isPushingSheets}
            onToggleCollapse={() => setRightPanelCollapsed((c) => !c)}
            onSelectLead={handleSelectLeadFromRightPanel}
            onViewAllLeads={handleViewAllLeads}
            onPushSheets={() => void handlePushSheets()}
            onExportCsv={() => void handleExportCsv()}
            onOpenMarkerDrawer={() => setMarkerDrawerOpen(true)}
            onOpenSettings={() => setActiveModule('settings')}
          />
        )}
      </div>

      {/* Collapsible Live Operational Log Drawer */}
      <LogDrawer
        logs={logs}
        expanded={logsExpanded}
        onToggle={() => setLogsExpanded((e) => !e)}
        onClearView={() => setLogs([])}
        onOpenLogsFolder={() => void window.hwApi.openLogsFolder()}
      />

      {/* Global Slide-Over Quick Ad Marker Manager Drawer */}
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
                onChangeRules={handleSaveAdMarkerRules}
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

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
