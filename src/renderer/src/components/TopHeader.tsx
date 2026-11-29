import {
  Bell,
  ChevronDown,
  ClipboardList,
  Home,
  Loader2,
  Wifi,
  WifiOff
} from 'lucide-react'
import type { ModuleId } from '@shared/types'

export function TopHeader({
  activeModule,
  activeMarkerCount,
  alertLogCount,
  logsExpanded,
  isOffline,
  isScanning,
  onSelectModule,
  onOpenMarkerDrawer,
  onToggleLogs,
  onToggleSidebar,
  onRunScan,
  onCheckConnection
}: {
  activeModule: ModuleId
  activeMarkerCount: number
  alertLogCount: number
  logsExpanded: boolean
  isOffline: boolean
  isScanning: boolean
  onSelectModule: (id: ModuleId) => void
  onOpenMarkerDrawer: () => void
  onToggleLogs: () => void
  onToggleSidebar: () => void
  onRunScan: () => void
  onCheckConnection: () => void
}): JSX.Element {
  return (
    <header className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-[#E6ECF5] bg-white px-4 shadow-[0_1px_6px_rgba(15,23,42,0.03)] dark:border-slate-800 dark:bg-slate-900">
      {/* Left: 9-dot App Launcher + HW Manager Enterprise Brand */}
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
          {/* Geometric Enterprise Crest */}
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
          title="Tổng quan Báo cáo Ads"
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
          label="ICON ADS"
          badge={activeMarkerCount > 0 ? String(activeMarkerCount) : undefined}
          onClick={onOpenMarkerDrawer}
        />

        <TopNavButton
          label="CHECK-IN & LỊCH"
          active={activeModule === 'checkin-schedule'}
          soon
          onClick={() => onSelectModule('checkin-schedule')}
        />

        <TopNavButton
          label="HỌC VIÊN"
          active={activeModule === 'members-packages'}
          soon
          onClick={() => onSelectModule('members-packages')}
        />

        <TopNavButton
          label="CÀI ĐẶT"
          active={activeModule === 'settings'}
          onClick={() => onSelectModule('settings')}
        />
      </nav>

      {/* Right: Network Pill, Log Bell w/ Counter, Quick Scan, Profile Badge */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCheckConnection}
          title="Nhấn để kiểm tra kết nối Internet"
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
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <Wifi className="h-3 w-3 text-emerald-600 sm:hidden dark:text-emerald-400" />
              <span className="hidden sm:inline">Trực tuyến</span>
            </>
          )}
        </button>

        {/* Log Drawer Bell Trigger (matches red-badge notification bell in reference) */}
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

        {/* Gym Profile Avatar Circle */}
        <button
          type="button"
          onClick={() => onSelectModule('settings')}
          title="Hồ sơ phòng tập & Cài đặt hệ thống (Ctrl+,)"
          className="relative ml-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#DCE8FF] bg-gradient-to-br from-slate-800 to-slate-900 text-xs font-bold text-white transition-transform duration-150 hover:scale-[1.03] dark:border-slate-700"
        >
          HW
          <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" />
        </button>
      </div>
    </header>
  )
}

function TopNavButton({
  label,
  active,
  badge,
  soon,
  onClick
}: {
  label: string
  active?: boolean
  badge?: string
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
      {badge && (
        <span className="rounded-full bg-[#EEF5FF] px-1.5 py-0.5 text-[10px] font-bold text-[#1677FF] dark:bg-sky-950 dark:text-sky-300">
          {badge}
        </span>
      )}
      {soon && (
        <span className="rounded bg-slate-100 px-1 py-0.5 text-[9px] font-semibold uppercase text-slate-400 dark:bg-slate-800 dark:text-slate-500">
          Soon
        </span>
      )}
      <ChevronDown
        className={`h-3.5 w-3.5 transition-colors duration-150 ${
          active
            ? 'text-[#0D6EFD] dark:text-sky-400'
            : 'text-slate-400 group-hover:text-[#0D6EFD] dark:text-slate-500'
        }`}
      />
      {active && (
        <span className="absolute right-3 bottom-0.5 left-3 h-0.5 rounded-full bg-[#0D6EFD] dark:bg-sky-400" />
      )}
    </button>
  )
}
