import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronsRight, Loader2, RefreshCw, WifiOff } from 'lucide-react'
import { canImportLegacyCsv, resolveSafeModule } from '@shared/rbac'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type {
  AdMarkerRule,
  AppConfig,
  AppUpdateStatus,
  AuthSessionState,
  LeadRow,
  LogEntry,
  ModuleId,
  ScanProgressEvent,
  ServiceAccountInfo,
  SettingsSnapshot,
  SupabaseConnectionStatus,
  UserRole
} from '@shared/types'
import { Sidebar } from './components/Sidebar'
import { ToastHost, type ToastAction, type ToastItem } from './components/ToastHost'
import { TopHeader } from './components/TopHeader'
import { UpdateBanner } from './components/UpdateBanner'
import { AdsReportView } from './modules/ads-report/AdsReportView'
import { getVnDatePreset } from './modules/ads-report/kpi'
import { ChangePasswordModal } from './modules/auth/ChangePasswordModal'
import { LoginView } from './modules/auth/LoginView'
import { CashflowView } from './modules/cashflow/CashflowView'
import { CheckinView } from './modules/checkin/CheckinView'
import { CsvImportModal } from './modules/checkin/CsvImportModal'
import { ComingSoonView } from './modules/coming-soon/ComingSoonView'
import { HomeView } from './modules/home/HomeView'
import { InventoryView } from './modules/inventory/InventoryView'
import { MembersView } from './modules/members/MembersView'
import { PayrollView } from './modules/payroll/PayrollView'
import { RevenueView } from './modules/revenue/RevenueView'
import { SettingsView } from './modules/settings/SettingsView'

const BREADCRUMB_SEGMENTS: Record<ModuleId, string[]> = {
  home: [],
  'ads-report': ['Báo cáo Ads'],
  'checkin-schedule': ['Check-in học viên'],
  'members-packages': ['Học viên & Gói tập'],
  'finance-ledger': ['Chi và thu'],
  'water-inventory': ['Kiểm kê nước'],
  'admin-attendance': ['Admin', 'Bảng chấm công'],
  'admin-revenue': ['Admin', 'Doanh thu'],
  settings: ['Cài đặt & Kết nối']
}

export function App(): JSX.Element {
  const initialRange = getVnDatePreset('last7days')

  const [authLoading, setAuthLoading] = useState(true)
  const [authSession, setAuthSession] = useState<AuthSessionState>({
    authenticated: false,
    user: null,
    configured: false
  })
  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseConnectionStatus>('disconnected')
  const [realtimePulse, setRealtimePulse] = useState(0)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)
  const [csvImportOpen, setCsvImportOpen] = useState(false)

  const [activeModule, setActiveModule] = useState<ModuleId>('home')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  const [settings, setSettings] = useState<SettingsSnapshot | null>(null)
  const [rows, setRows] = useState<LeadRow[]>([])

  const [startDate, setStartDate] = useState(initialRange.startDate)
  const [endDate, setEndDate] = useState(initialRange.endDate)
  const [isScanning, setIsScanning] = useState(false)
  const [isPushingSheets, setIsPushingSheets] = useState(false)
  const [scanProgress, setScanProgress] = useState<ScanProgressEvent | null>(null)
  const [isOffline, setIsOffline] = useState(false)
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [pendingPaymentCount, setPendingPaymentCount] = useState(0)
  const [focusPendingPulse, setFocusPendingPulse] = useState(0)
  const seenPendingIdsRef = useRef<Set<string>>(new Set())
  const [updateStatus, setUpdateStatus] = useState<AppUpdateStatus | null>(null)
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null)

  const pushToast = useCallback(
    (
      type: ToastItem['type'],
      title: string,
      description?: string,
      action?: ToastAction
    ) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description, action }])
      setTimeout(
        () => {
          setToasts((prev) => prev.filter((item) => item.id !== id))
        },
        action ? 8000 : 4500
      )
    },
    []
  )

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const currentUser = authSession.user
  const currentUserRoleRef = useRef<UserRole | undefined>(currentUser?.role)
  currentUserRoleRef.current = currentUser?.role

  const refreshPendingPaymentCount = useCallback(async () => {
    if (currentUserRoleRef.current !== 'admin') {
      setPendingPaymentCount(0)
      return
    }
    const res = await window.hwApi.getPendingPaymentCount()
    if (res.success && typeof res.data === 'number') {
      setPendingPaymentCount(res.data)
    }
  }, [])

  // Admin-only pending payment badge & realtime arrival toast
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'admin') {
      setPendingPaymentCount(0)
      return
    }

    void refreshPendingPaymentCount()

    const offPay = window.hwApi.onPaymentConfirmationRealtimeUpdate((evt) => {
      void refreshPendingPaymentCount()
      if (evt.eventType === 'INSERT' && evt.status === 'pending') {
        if (evt.recordId) {
          if (seenPendingIdsRef.current.has(evt.recordId)) return
          seenPendingIdsRef.current.add(evt.recordId)
        }
        const isExpense =
          evt.direction === 'expense' || evt.sourceAction === 'challenge_refund'
        const memberLabel = evt.memberName ?? 'Học viên'
        const amountLabel = formatRevenueVnd(evt.finalAmount ?? 0)
        const byLabel = evt.createdByName ? ` · Tạo bởi ${evt.createdByName}` : ''
        pushToast(
          'info',
          isExpense
            ? 'Có yêu cầu hoàn cọc Challenge cần duyệt chi'
            : 'Có khoản thu mới cần xác nhận',
          `${memberLabel} · ${amountLabel}${byLabel}`,
          {
            label: 'Xem ngay',
            onClick: () => {
              setActiveModule('admin-revenue')
              setFocusPendingPulse((n) => n + 1)
            }
          }
        )
      }
    })

    return () => offPay()
  }, [currentUser, pushToast, refreshPendingPaymentCount])

  // Safe RBAC navigation helper
  const navigateModule = useCallback(
    (requested: ModuleId) => {
      const safe = resolveSafeModule(currentUser?.role, requested, 'home')
      if (safe !== requested) {
        pushToast(
          'info',
          'Khu vực dành riêng cho Quản lý',
          'Tài khoản Lễ tân không có quyền truy cập mục Quản trị (Admin).'
        )
      }
      setActiveModule(safe)
    },
    [currentUser?.role, pushToast]
  )

  // Ensure activeModule stays valid if role changes
  useEffect(() => {
    if (!currentUser) return
    const safe = resolveSafeModule(currentUser.role, activeModule, 'home')
    if (safe !== activeModule) {
      setActiveModule(safe)
    }
  }, [activeModule, currentUser])

  // Lock application permanently to Dark Mode (ignoring any legacy light theme setting)
  useEffect(() => {
    document.documentElement.classList.add('dark')
    document.documentElement.classList.remove('light')
  }, [])

  // Initial settings, auth session, logs, and IPC event subscriptions
  useEffect(() => {
    void Promise.all([
      window.hwApi.getSettings(),
      window.hwApi.getAuthSession(),
      window.hwApi.getRecentLogs(),
      window.hwApi.getSupabaseConnectionStatus(),
      window.hwApi.getUpdateStatus()
    ])
      .then(([snap, session, recentLogs, status, updStatus]) => {
        setSettings(snap)
        setAuthSession(session)
        setLogs(recentLogs)
        setSupabaseStatus(status)
        setUpdateStatus(updStatus)
      })
      .finally(() => setAuthLoading(false))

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
      setActiveModule(resolveSafeModule(currentUserRoleRef.current, moduleId, 'home'))
    })

    const offSupaStatus = window.hwApi.onSupabaseStatusChange((status) => {
      setSupabaseStatus(status)
    })

    const offRealtime = window.hwApi.onCheckinRealtimeUpdate(() => {
      setRealtimePulse((p) => p + 1)
    })

    const offUpdater = window.hwApi.onUpdateStatusChange((nextStatus) => {
      setUpdateStatus(nextStatus)
      if (nextStatus.phase === 'downloaded') {
        setDismissedUpdateVersion(null)
      }
    })

    return () => {
      offProgress()
      offLog()
      offNav()
      offSupaStatus()
      offRealtime()
      offUpdater()
    }
  }, [])

  const handleRunScan = useCallback(async () => {
    if (!currentUser || isScanning || isPushingSheets) return
    const cfg = settings?.config
    if (!cfg?.systemUserToken || !cfg?.pageId || !cfg?.geminiApiKey) {
      pushToast(
        'info',
        'Cần cấu hình API trước khi quét',
        'Vui lòng nhập Meta Token, Page ID và Gemini API Key trong mục Cài đặt (Quản lý).'
      )
      navigateModule('settings')
      return
    }

    setActiveModule('ads-report')
    setIsScanning(true)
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
  }, [currentUser, endDate, isPushingSheets, isScanning, navigateModule, pushToast, settings, startDate])

  const handleCancelScan = useCallback(async () => {
    if (!isScanning) return
    await window.hwApi.cancelActiveJob()
  }, [isScanning])

  // Global Desktop Hotkeys: Ctrl+R (Run Scan), Ctrl+, (Settings), Esc (Cancel Job)
  useEffect(() => {
    if (!currentUser) return
    const onKeyDown = (e: KeyboardEvent): void => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        void handleRunScan()
      } else if (mod && e.key === ',') {
        e.preventDefault()
        navigateModule('settings')
      } else if (e.key === 'Escape' && isScanning) {
        e.preventDefault()
        void handleCancelScan()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [currentUser, handleCancelScan, handleRunScan, isScanning, navigateModule])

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
      navigateModule('settings')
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

  const handleSignOut = async (): Promise<void> => {
    const res = await window.hwApi.signOut()
    setAuthSession(
      res.session ?? {
        authenticated: false,
        user: null,
        configured: Boolean(settings?.config.supabaseUrl && settings?.config.supabaseAnonKey)
      }
    )
    setSupabaseStatus('disconnected')
    setPendingPaymentCount(0)
    seenPendingIdsRef.current.clear()
    pushToast('info', 'Đã đăng xuất khỏi hệ thống')
  }

  const handleTestSupabase = async (url: string, anonKey: string): Promise<void> => {
    const res = await window.hwApi.testSupabaseConnection(url, anonKey)
    if (res.success) {
      pushToast('success', 'Kết nối Supabase thành công', url)
    } else {
      pushToast('error', 'Kết nối Supabase thất bại', res.errorMessage)
    }
  }

  const handleCheckForUpdates = useCallback(async (): Promise<void> => {
    const res = await window.hwApi.checkForUpdates({ silent: false })
    setUpdateStatus(res.status)
    if (res.status.phase === 'not-available') {
      pushToast(
        'success',
        'Bạn đang dùng phiên bản mới nhất',
        `HW Manager v${res.status.currentVersion}`
      )
    } else if (res.status.phase === 'available' || res.status.phase === 'unsupported-portable') {
      setDismissedUpdateVersion(null)
      pushToast(
        'info',
        `Có phiên bản mới v${res.status.availableVersion}`,
        res.status.phase === 'unsupported-portable'
          ? 'Bản Portable cần tải file Setup mới để tự cập nhật.'
          : 'Bấm "Tải & Cập nhật" ở thanh thông báo để cập nhật ngay.'
      )
    } else if (res.status.phase === 'dev-mode') {
      pushToast('info', 'Đang chạy chế độ phát triển (dev)', res.status.errorMessage)
    } else if (res.status.phase === 'error') {
      pushToast('error', 'Kiểm tra cập nhật thất bại', res.errorMessage ?? res.status.errorMessage)
    }
  }, [pushToast])

  const handleDownloadUpdate = useCallback(async (): Promise<void> => {
    const res = await window.hwApi.downloadUpdate()
    setUpdateStatus(res.status)
    if (!res.success && res.errorMessage) {
      pushToast('error', 'Không thể tải bản cập nhật', res.errorMessage)
    }
  }, [pushToast])

  const handleQuitAndInstallUpdate = useCallback((): void => {
    void window.hwApi.quitAndInstallUpdate().then((res) => {
      if (!res.ok) {
        pushToast('error', 'Không thể cài đặt bản cập nhật', res.errorMessage)
      }
    })
  }, [pushToast])

  // Initial Auth Session Loading Screen
  if (authLoading) {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-slate-950 text-slate-100">
        <Loader2 className="h-7 w-7 animate-spin text-[#1677FF]" />
        <p className="mt-3 text-xs font-medium text-slate-400">
          Đang khởi động HW Manager &amp; kiểm tra phiên đăng nhập...
        </p>
      </div>
    )
  }

  // Unauthenticated -> Show LoginView
  if (!authSession.authenticated || !currentUser) {
    return (
      <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950">
        <UpdateBanner
          status={updateStatus}
          dismissedVersion={dismissedUpdateVersion}
          onDownload={() => void handleDownloadUpdate()}
          onQuitAndInstall={handleQuitAndInstallUpdate}
          onOpenReleasePage={(url) => void window.hwApi.openExternalUrl(url)}
          onDismiss={(version) => setDismissedUpdateVersion(version)}
        />
        <div className="min-h-0 flex-1">
          <LoginView
            initialSupabaseUrl={settings?.config.supabaseUrl ?? ''}
            initialSupabaseAnonKey={settings?.config.supabaseAnonKey ?? ''}
            isConfigured={
              authSession.configured ||
              Boolean(settings?.config.supabaseUrl && settings?.config.supabaseAnonKey)
            }
            appVersion={settings?.appVersion ?? '1.8.9'}
            onLoginSuccess={(session) => {
              setAuthSession(session)
              setActiveModule('home')
              pushToast(
                'success',
                `Xin chào, ${session.user?.fullName ?? 'bạn'}!`,
                `Vai trò: ${session.user?.role === 'admin' ? 'Quản lý (Admin)' : 'Lễ tân'}`
              )
            }}
            onSupabaseConfigured={async (url, anonKey) => {
              const updated = await window.hwApi.saveConfig({
                supabaseUrl: url,
                supabaseAnonKey: anonKey
              })
              setSettings(updated)
              setAuthSession((prev) => ({ ...prev, configured: true }))
            }}
          />
        </div>
        <ToastHost toasts={toasts} onDismiss={dismissToast} />
      </div>
    )
  }

  const breadcrumbTrail = BREADCRUMB_SEGMENTS[activeModule]

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#F3F6FA] text-[#1E293B] dark:bg-slate-950 dark:text-slate-100">
      {/* Top Enterprise Header Bar */}
      <TopHeader
        activeModule={activeModule}
        isOffline={isOffline}
        currentUser={currentUser}
        supabaseStatus={supabaseStatus}
        pendingRevenueCount={currentUser.role === 'admin' ? pendingPaymentCount : 0}
        onSelectModule={navigateModule}
        onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
        onCheckConnection={() => void handleCheckConnection()}
        onOpenChangePassword={() => setChangePasswordOpen(true)}
        onSignOut={() => void handleSignOut()}
      />

      {/* Auto-Update Notification Banner */}
      <UpdateBanner
        status={updateStatus}
        dismissedVersion={dismissedUpdateVersion}
        onDownload={() => void handleDownloadUpdate()}
        onQuitAndInstall={handleQuitAndInstallUpdate}
        onOpenReleasePage={(url) => void window.hwApi.openExternalUrl(url)}
        onDismiss={(version) => setDismissedUpdateVersion(version)}
      />

      {/* Offline Connectivity Banner */}
      {isOffline && (
        <div className="flex shrink-0 items-center justify-between border-b border-amber-200 bg-amber-50 px-5 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>Không có kết nối Internet (No Internet Connection):</strong> Bạn vẫn có thể
              xem cài đặt, nhật ký và xuất bảng hiện tại ra CSV. Hãy kiểm tra mạng trước khi
              Check-in, quét Meta hoặc đẩy Google Sheets.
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
        <nav
          className="flex items-center gap-1.5 text-[#64748B] dark:text-slate-400"
          aria-label="Breadcrumb"
        >
          <button
            type="button"
            onClick={() => navigateModule('home')}
            className={
              activeModule === 'home'
                ? 'font-semibold text-[#1E293B] dark:text-slate-100'
                : 'font-medium transition-colors duration-150 hover:text-[#0D6EFD] dark:hover:text-sky-400'
            }
          >
            Trang chủ
          </button>
          {breadcrumbTrail.map((segment, index) => {
            const isLast = index === breadcrumbTrail.length - 1
            return (
              <span key={segment} className="inline-flex items-center gap-1.5">
                <ChevronsRight className="h-3.5 w-3.5 text-slate-400" />
                <span
                  className={
                    isLast
                      ? 'font-semibold text-[#1E293B] dark:text-slate-100'
                      : 'font-medium text-[#64748B] dark:text-slate-400'
                  }
                >
                  {segment}
                </span>
              </span>
            )
          })}
        </nav>

        <span className="hidden text-[12.5px] text-[#64748B] md:inline dark:text-slate-500">
          Múi giờ chuẩn: Asia/Ho_Chi_Minh (UTC+7)
        </span>
      </div>

      {/* 2-Column Full-Width Enterprise Workspace (Left Sidebar + 100% Remaining Main Workspace) */}
      <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden px-4 pt-1.5 pb-3">
        <Sidebar
          activeModule={activeModule}
          collapsed={sidebarCollapsed}
          appVersion={settings?.appVersion ?? '1.8.9'}
          userRole={currentUser.role}
          pendingRevenueCount={currentUser.role === 'admin' ? pendingPaymentCount : 0}
          updateStatus={updateStatus}
          onOpenUpdateBanner={() => setDismissedUpdateVersion(null)}
          onSelectModule={navigateModule}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />

        <main className="min-w-0 flex-1 overflow-hidden">
          {activeModule === 'home' && (
            <HomeView
              currentUser={currentUser}
              supabaseStatus={supabaseStatus}
              isOffline={isOffline}
              pendingRevenueCount={currentUser.role === 'admin' ? pendingPaymentCount : 0}
              onNavigate={navigateModule}
              onCheckConnection={() => void handleCheckConnection()}
            />
          )}

          {activeModule === 'ads-report' && (
            <AdsReportView
              settings={settings}
              rows={rows}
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
              onSaveAdMarkerRules={handleSaveAdMarkerRules}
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
              onOpenSettings={() => navigateModule('settings')}
            />
          )}

          {activeModule === 'checkin-schedule' && (
            <CheckinView
              userRole={currentUser.role}
              supabaseStatus={supabaseStatus}
              realtimePulse={realtimePulse}
              onOpenCsvImport={() => {
                if (canImportLegacyCsv(currentUser.role)) {
                  setCsvImportOpen(true)
                }
              }}
              onPaymentSubmitted={() => void refreshPendingPaymentCount()}
              onNotify={pushToast}
            />
          )}

          {activeModule === 'members-packages' && (
            <MembersView
              userRole={currentUser.role}
              supabaseStatus={supabaseStatus}
              realtimePulse={realtimePulse}
              onCopyText={handleCopyText}
              onPaymentSubmitted={() => void refreshPendingPaymentCount()}
              onNotify={pushToast}
            />
          )}

          {activeModule === 'finance-ledger' && (
            <CashflowView
              currentUser={currentUser}
              supabaseStatus={supabaseStatus}
              onNotify={pushToast}
            />
          )}

          {activeModule === 'water-inventory' && (
            <InventoryView
              currentUser={currentUser}
              supabaseStatus={supabaseStatus}
              onNotify={pushToast}
            />
          )}

          {activeModule === 'admin-attendance' && currentUser.role === 'admin' && (
            <PayrollView
              supabaseStatus={supabaseStatus}
              onCopyText={handleCopyText}
              onNotify={pushToast}
            />
          )}

          {activeModule === 'admin-revenue' && currentUser.role === 'admin' && (
            <RevenueView
              supabaseStatus={supabaseStatus}
              focusPendingPulse={focusPendingPulse}
              onPendingCountChange={setPendingPaymentCount}
              onNotify={pushToast}
            />
          )}

          {activeModule === 'settings' && (
            <SettingsView
              settings={settings}
              currentUser={currentUser}
              logs={logs}
              onClearLogs={() => setLogs([])}
              onSaveConfig={handleSaveConfig}
              onSaveAdMarkerRules={handleSaveAdMarkerRules}
              onCredentialsChanged={handleCredentialsChanged}
              onClearCredentials={handleClearCredentials}
              onCheckConnection={handleCheckConnection}
              onOpenLogsFolder={() => void window.hwApi.openLogsFolder()}
              onOpenUserDataFolder={() => void window.hwApi.openUserDataFolder()}
              onOpenChangePassword={() => setChangePasswordOpen(true)}
              onOpenCsvImport={() => {
                if (canImportLegacyCsv(currentUser.role)) {
                  setCsvImportOpen(true)
                }
              }}
              onTestSupabase={handleTestSupabase}
              updateStatus={updateStatus}
              onCheckForUpdates={handleCheckForUpdates}
              onDownloadUpdate={handleDownloadUpdate}
              onQuitAndInstallUpdate={handleQuitAndInstallUpdate}
              onOpenExternalUrl={(url) => void window.hwApi.openExternalUrl(url)}
            />
          )}

          {activeModule !== 'home' &&
            activeModule !== 'ads-report' &&
            activeModule !== 'checkin-schedule' &&
            activeModule !== 'members-packages' &&
            activeModule !== 'finance-ledger' &&
            activeModule !== 'water-inventory' &&
            activeModule !== 'admin-attendance' &&
            activeModule !== 'admin-revenue' &&
            activeModule !== 'settings' && (
              <ComingSoonView
                moduleId={activeModule}
                onBackToAdsReport={navigateModule}
              />
            )}
        </main>
      </div>

      <ChangePasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
        onSuccess={() => pushToast('success', 'Đã đổi mật khẩu thành công')}
      />

      {canImportLegacyCsv(currentUser.role) && (
        <CsvImportModal
          open={csvImportOpen}
          onClose={() => setCsvImportOpen(false)}
          onImported={(res) => {
            setRealtimePulse((p) => p + 1)
            pushToast(
              'success',
              'Đã nhập dữ liệu CSV lên Supabase',
              `${res.importedMembers} HV · ${res.importedPackages} gói · ${res.importedMemberCheckins} check-in · ${res.importedTrialCheckins} trial`
            )
          }}
        />
      )}

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  )
}
