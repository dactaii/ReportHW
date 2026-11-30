import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Home,
  KeyRound,
  Loader2,
  LogOut,
  Settings,
  ShieldCheck,
  TrendingUp,
  Wifi,
  WifiOff
} from 'lucide-react'
import { getRoleDisplayName, isAdminRole } from '@shared/rbac'
import type { AuthUserProfile, ModuleId, SupabaseConnectionStatus } from '@shared/types'

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'HW'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

export function TopHeader({
  activeModule,
  alertLogCount,
  logsExpanded,
  isOffline,
  isScanning,
  currentUser,
  supabaseStatus,
  onSelectModule,
  onToggleLogs,
  onToggleSidebar,
  onRunScan,
  onCheckConnection,
  onOpenChangePassword,
  onSignOut
}: {
  activeModule: ModuleId
  alertLogCount: number
  logsExpanded: boolean
  isOffline: boolean
  isScanning: boolean
  currentUser: AuthUserProfile
  supabaseStatus: SupabaseConnectionStatus
  onSelectModule: (id: ModuleId) => void
  onToggleLogs: () => void
  onToggleSidebar: () => void
  onRunScan: () => void
  onCheckConnection: () => void
  onOpenChangePassword: () => void
  onSignOut: () => void
}): JSX.Element {
  const [adminMenuOpen, setAdminMenuOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const adminMenuRef = useRef<HTMLDivElement | null>(null)
  const accountMenuRef = useRef<HTMLDivElement | null>(null)

  const isAdmin = isAdminRole(currentUser.role)
  const isAdminRoute =
    activeModule === 'admin-attendance' || activeModule === 'admin-revenue'

  useEffect(() => {
    if (!adminMenuOpen && !accountMenuOpen) return
    const handleOutsideClick = (e: MouseEvent): void => {
      if (adminMenuRef.current && !adminMenuRef.current.contains(e.target as Node)) {
        setAdminMenuOpen(false)
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setAdminMenuOpen(false)
        setAccountMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', handleOutsideClick)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [adminMenuOpen, accountMenuOpen])

  const syncDotClass =
    supabaseStatus === 'connected'
      ? 'bg-emerald-500'
      : supabaseStatus === 'reconnecting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-slate-400'

  const syncTooltip =
    supabaseStatus === 'connected'
      ? 'Đồng bộ trực tuyến (Realtime)'
      : supabaseStatus === 'reconnecting'
        ? 'Đang kết nối lại Realtime...'
        : 'Chưa kết nối Realtime'

  return (
    <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-[#E6ECF5] bg-white px-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      {/* Left: 9-dot App Launcher + HW Manager Brand */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          title="Thu gọn / Mở rộng danh mục bên trái"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-[#1677FF] dark:text-slate-400 dark:hover:bg-slate-800"
          aria-label="Mở rộng hoặc thu gọn thanh bên"
        >
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5">
            <rect x="2.5" y="2.5" width="3.5" height="3.5" rx="0.8" />
            <rect x="8.25" y="2.5" width="3.5" height="3.5" rx="0.8" />
            <rect x="14" y="2.5" width="3.5" height="3.5" rx="0.8" />
            <rect x="2.5" y="8.25" width="3.5" height="3.5" rx="0.8" />
            <rect x="8.25" y="8.25" width="3.5" height="3.5" rx="0.8" />
            <rect x="14" y="8.25" width="3.5" height="3.5" rx="0.8" />
            <rect x="2.5" y="14" width="3.5" height="3.5" rx="0.8" />
            <rect x="8.25" y="14" width="3.5" height="3.5" rx="0.8" />
            <rect x="14" y="14" width="3.5" height="3.5" rx="0.8" />
          </svg>
        </button>

        <button
          type="button"
          onClick={() => onSelectModule('ads-report')}
          className="flex items-center gap-2.5 text-left focus:outline-none"
        >
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1677FF] to-[#0EA5E9] text-white shadow-[0_3px_10px_rgba(22,119,255,0.28)]">
            <span className="text-[13px] font-extrabold tracking-tight">HW</span>
            <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#FFA000] dark:border-slate-900" />
          </div>
          <div className="leading-tight">
            <div className="flex items-baseline gap-1">
              <span className="text-[16px] font-extrabold tracking-tight text-[#0D6EFD] dark:text-sky-400">
                HW
              </span>
              <span className="text-[16px] font-extrabold tracking-tight text-[#F59E0B]">
                Manager
              </span>
            </div>
            <p className="text-[10px] font-medium tracking-wide text-[#64748B] dark:text-slate-400">
              Gym Lead &amp; Operations
            </p>
          </div>
        </button>
      </div>

      {/* Center: Clean Horizontal Enterprise Navigation */}
      <nav className="hidden items-center gap-1 lg:flex" aria-label="Điều hướng chính">
        <button
          type="button"
          onClick={() => onSelectModule('ads-report')}
          title="Trang chủ — Báo cáo Ads"
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors duration-150 ${
            activeModule === 'ads-report'
              ? 'bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950/60 dark:text-sky-400'
              : 'text-slate-400 hover:bg-[#F3F6FA] hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Home className="h-4 w-4" />
        </button>

        <TopNavButton
          label="BÁO CÁO ADS"
          active={activeModule === 'ads-report'}
          onClick={() => onSelectModule('ads-report')}
        />

        <TopNavButton
          label="CHECK-IN"
          active={activeModule === 'checkin-schedule'}
          onClick={() => onSelectModule('checkin-schedule')}
        />

        <TopNavButton
          label="HỌC VIÊN"
          active={activeModule === 'members-packages'}
          onClick={() => onSelectModule('members-packages')}
        />

        <TopNavButton
          label="CHI & THU"
          active={activeModule === 'finance-ledger'}
          soon
          onClick={() => onSelectModule('finance-ledger')}
        />

        <TopNavButton
          label="KIỂM KÊ NƯỚC"
          active={activeModule === 'water-inventory'}
          soon
          onClick={() => onSelectModule('water-inventory')}
        />

        {/* Compact ADMIN Dropdown Menu (Admin only) */}
        {isAdmin && (
          <div ref={adminMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setAdminMenuOpen((o) => !o)}
              aria-expanded={adminMenuOpen}
              className={`group relative inline-flex items-center gap-1 rounded-xl px-3 py-2 text-[12px] font-bold tracking-wide transition-colors duration-150 ${
                isAdminRoute || adminMenuOpen
                  ? 'text-[#0D6EFD] dark:text-sky-400'
                  : 'text-[#1E293B] hover:bg-[#F3F6FA] hover:text-[#0D6EFD] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-400'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#0D6EFD] dark:text-sky-400" />
              <span>ADMIN</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-150 ${
                  adminMenuOpen ? 'rotate-180 text-[#0D6EFD]' : 'text-slate-400'
                }`}
              />
              {isAdminRoute && (
                <span className="absolute right-3 bottom-0.5 left-3 h-0.5 rounded-full bg-[#0D6EFD] dark:bg-sky-400" />
              )}
            </button>

            {adminMenuOpen && (
              <div className="absolute top-full left-0 z-30 mt-1.5 w-52 rounded-xl border border-[#E6ECF5] bg-white py-1.5 text-xs shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-900">
                <div className="border-b border-[#EEF2F7] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:text-slate-400">
                  Quản trị (Admin)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false)
                    onSelectModule('admin-attendance')
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-medium transition-colors duration-100 ${
                    activeModule === 'admin-attendance'
                      ? 'bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/60 dark:text-sky-300'
                      : 'text-[#1E293B] hover:bg-[#F3F6FA] hover:text-[#0D6EFD] dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <ClipboardCheck className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
                    <span>Bảng chấm công</span>
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Soon
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAdminMenuOpen(false)
                    onSelectModule('admin-revenue')
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-medium transition-colors duration-100 ${
                    activeModule === 'admin-revenue'
                      ? 'bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/60 dark:text-sky-300'
                      : 'text-[#1E293B] hover:bg-[#F3F6FA] hover:text-[#0D6EFD] dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <TrendingUp className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
                    <span>Doanh thu</span>
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Soon
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        <TopNavButton
          label="CÀI ĐẶT"
          active={activeModule === 'settings'}
          onClick={() => onSelectModule('settings')}
        />
      </nav>

      {/* Right: Network Pill, Log Bell w/ Counter, Quick Scan, Interactive Account Menu */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCheckConnection}
          title={isOffline ? 'Ngoại tuyến — Nhấn để kiểm tra lại' : syncTooltip}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors duration-150 ${
            isOffline
              ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
              : 'border-emerald-200/80 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100/70 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
          }`}
        >
          {isOffline ? (
            <>
              <WifiOff className="h-3 w-3 text-rose-600 dark:text-rose-400" />
              <span className="hidden sm:inline">Ngoại tuyến</span>
            </>
          ) : (
            <>
              <span className={`h-2 w-2 rounded-full ${syncDotClass}`} />
              <Wifi className="h-3 w-3 text-emerald-600 sm:hidden dark:text-emerald-400" />
              <span className="hidden xl:inline">Đồng bộ trực tuyến</span>
              <span className="hidden sm:inline xl:hidden">Trực tuyến</span>
            </>
          )}
        </button>

        {/* Log Drawer Bell Trigger */}
        <button
          type="button"
          onClick={onToggleLogs}
          title="Mở / Đóng Nhật ký hệ thống (Logs)"
          className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors duration-150 ${
            logsExpanded
              ? 'bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950/60 dark:text-sky-400'
              : 'text-[#1677FF] hover:bg-[#F3F6FA] dark:text-sky-400 dark:hover:bg-slate-800'
          }`}
          aria-label="Nhật ký hoạt động"
        >
          <Bell className="h-[18px] w-[18px]" />
          {alertLogCount > 0 && (
            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F43F5E] px-1 text-[10px] font-bold text-white shadow-sm">
              {alertLogCount > 99 ? '99+' : alertLogCount}
            </span>
          )}
        </button>

        {/* Quick Scan Shortcut Icon (Ctrl+R) */}
        <button
          type="button"
          onClick={onRunScan}
          disabled={isScanning}
          title="Quét báo cáo nhanh (Ctrl+R)"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-[#1677FF] transition-colors duration-150 hover:bg-[#F3F6FA] disabled:opacity-50 dark:text-sky-400 dark:hover:bg-slate-800"
          aria-label="Quét báo cáo nhanh (Ctrl+R)"
        >
          {isScanning ? (
            <Loader2 className="h-[18px] w-[18px] animate-spin" />
          ) : (
            <ClipboardList className="h-[18px] w-[18px]" />
          )}
        </button>

        {/* Interactive Account Pill & Dropdown Menu */}
        <div ref={accountMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setAccountMenuOpen((o) => !o)}
            className="flex items-center gap-2 rounded-full border border-[#DCE8FF] bg-[#F8FAFF] py-1 pr-2.5 pl-1 transition-colors duration-150 hover:border-[#B6D0FF] hover:bg-[#EEF5FF] dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800"
          >
            <div className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-800 to-slate-900 text-[11px] font-bold text-white">
              {getInitials(currentUser.fullName)}
              <span
                className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 ${syncDotClass}`}
              />
            </div>
            <div className="hidden text-left leading-tight sm:block">
              <div className="max-w-[110px] truncate text-[11.5px] font-bold text-[#1E293B] dark:text-slate-100">
                {currentUser.fullName}
              </div>
              <span
                className={`inline-block rounded px-1.5 py-0 text-[9.5px] font-bold ${
                  isAdmin
                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                    : 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300'
                }`}
              >
                {getRoleDisplayName(currentUser.role)}
              </span>
            </div>
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          {accountMenuOpen && (
            <div className="absolute top-full right-0 z-30 mt-1.5 w-60 rounded-xl border border-[#E6ECF5] bg-white py-1.5 text-xs shadow-[0_10px_28px_rgba(15,23,42,0.14)] dark:border-slate-700 dark:bg-slate-900">
              <div className="border-b border-[#EEF2F7] px-3.5 py-2 dark:border-slate-800">
                <p className="truncate font-bold text-[#1E293B] dark:text-slate-100">
                  {currentUser.fullName}
                </p>
                <p className="truncate text-[11px] text-[#64748B] dark:text-slate-400">
                  {currentUser.email}
                </p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isAdmin
                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                        : 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300'
                    }`}
                  >
                    {getRoleDisplayName(currentUser.role)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#64748B] dark:text-slate-400">
                    <span className={`h-1.5 w-1.5 rounded-full ${syncDotClass}`} />
                    {syncTooltip}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false)
                  onSelectModule('settings')
                }}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-left font-medium text-[#1E293B] hover:bg-[#F3F6FA] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Settings className="h-3.5 w-3.5 text-[#1677FF]" />
                <span>Cài đặt &amp; Tùy chọn</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false)
                  onOpenChangePassword()
                }}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-left font-medium text-[#1E293B] hover:bg-[#F3F6FA] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <KeyRound className="h-3.5 w-3.5 text-[#1677FF]" />
                <span>Đổi mật khẩu</span>
              </button>

              <div className="my-1 border-t border-[#EEF2F7] dark:border-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false)
                  onSignOut()
                }}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-left font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

function TopNavButton({
  label,
  active,
  soon,
  onClick
}: {
  label: string
  active?: boolean
  soon?: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative inline-flex items-center gap-1 rounded-xl px-3 py-2 text-[12px] font-bold tracking-wide transition-colors duration-150 ${
        active
          ? 'text-[#0D6EFD] dark:text-sky-400'
          : 'text-[#1E293B] hover:bg-[#F3F6FA] hover:text-[#0D6EFD] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-sky-400'
      }`}
    >
      <span>{label}</span>
      {soon && (
        <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold uppercase text-slate-400 dark:bg-slate-800 dark:text-slate-500">
          Soon
        </span>
      )}
      {active && (
        <span className="absolute right-3 bottom-0.5 left-3 h-0.5 rounded-full bg-[#0D6EFD] dark:bg-sky-400" />
      )}
    </button>
  )
}
