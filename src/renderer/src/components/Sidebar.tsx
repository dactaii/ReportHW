import { useState } from 'react'
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Monitor,
  Moon,
  Settings,
  Sun,
  Tag,
  Terminal,
  Users
} from 'lucide-react'
import type { ModuleId, ThemePreference } from '@shared/types'

export function Sidebar({
  activeModule,
  collapsed,
  theme,
  appVersion,
  activeMarkerCount,
  logsCount,
  errorLogCount,
  logsExpanded,
  onSelectModule,
  onOpenMarkerDrawer,
  onToggleLogs,
  onToggleCollapse,
  onCycleTheme
}: {
  activeModule: ModuleId
  collapsed: boolean
  theme: ThemePreference
  appVersion: string
  activeMarkerCount: number
  logsCount: number
  errorLogCount: number
  logsExpanded: boolean
  onSelectModule: (id: ModuleId) => void
  onOpenMarkerDrawer: () => void
  onToggleLogs: () => void
  onToggleCollapse: () => void
  onCycleTheme: () => void
}): JSX.Element {
  const [gymGroupOpen, setGymGroupOpen] = useState(true)

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor
  const themeLabel =
    theme === 'dark' ? 'Giao diện Tối' : theme === 'light' ? 'Giao diện Sáng' : 'Theo hệ thống'

  return (
    <aside
      className={`hw-card flex h-full shrink-0 flex-col overflow-hidden transition-[width] duration-150 ${
        collapsed ? 'w-16' : 'w-56'
      }`}
    >
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {/* Group 1: CHUNG */}
        <div>
          <div
            className={`mb-2 flex items-center ${
              collapsed ? 'justify-center' : 'justify-between px-1.5'
            }`}
          >
            {!collapsed && <span className="hw-section-title text-[#1E293B] dark:text-slate-200">CHUNG</span>}
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
              className="rounded-lg p-1 text-slate-400 transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-[#1677FF] dark:hover:bg-slate-800"
            >
              {collapsed ? (
                <ChevronRight className="h-3.5 w-3.5" />
              ) : (
                <ChevronLeft className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div className="space-y-1">
            <SidebarItem
              icon={LayoutGrid}
              label="Dashboard Ads"
              active={activeModule === 'ads-report'}
              collapsed={collapsed}
              onClick={() => onSelectModule('ads-report')}
            />
            <SidebarItem
              icon={Tag}
              label="Quản lý Icon Ads"
              badge={activeMarkerCount > 0 ? String(activeMarkerCount) : undefined}
              collapsed={collapsed}
              onClick={onOpenMarkerDrawer}
            />
            <SidebarItem
              icon={Terminal}
              label="Nhật ký hệ thống (Logs)"
              badge={
                errorLogCount > 0
                  ? `${errorLogCount} lỗi`
                  : logsCount > 0
                    ? String(logsCount)
                    : undefined
              }
              badgeTone={errorLogCount > 0 ? 'danger' : logsExpanded ? 'blue' : 'muted'}
              collapsed={collapsed}
              onClick={onToggleLogs}
            />
          </div>
        </div>

        {/* Group 2: QUẢN LÝ PHÒNG TẬP */}
        <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
          {!collapsed && (
            <div className="mb-2 flex items-center justify-between px-1.5">
              <span className="hw-section-title text-[#1E293B] dark:text-slate-200">
                QUẢN LÝ PHÒNG TẬP
              </span>
              {/* Subtle toggle switch header accent matching enterprise reference */}
              <button
                type="button"
                onClick={() => setGymGroupOpen((o) => !o)}
                title={gymGroupOpen ? 'Thu gọn nhóm' : 'Mở rộng nhóm'}
                aria-expanded={gymGroupOpen}
                className={`inline-flex h-4 w-7 items-center rounded-full border px-0.5 transition-colors duration-150 ${
                  gymGroupOpen
                    ? 'border-[#1677FF] bg-[#EEF5FF] justify-end dark:border-sky-400 dark:bg-sky-950'
                    : 'border-slate-300 bg-slate-100 justify-start dark:border-slate-700 dark:bg-slate-800'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    gymGroupOpen ? 'bg-[#1677FF] dark:bg-sky-400' : 'bg-slate-400'
                  }`}
                />
              </button>
            </div>
          )}

          {(gymGroupOpen || collapsed) && (
            <div className="space-y-1">
              <SidebarItem
                icon={CalendarClock}
                label="Check-in & Lịch Coach"
                active={activeModule === 'checkin-schedule'}
                soon
                collapsed={collapsed}
                onClick={() => onSelectModule('checkin-schedule')}
              />
              <SidebarItem
                icon={Users}
                label="Học viên & Gói tập"
                active={activeModule === 'members-packages'}
                soon
                collapsed={collapsed}
                onClick={() => onSelectModule('members-packages')}
              />
            </div>
          )}
        </div>

        {/* Group 3: HỆ THỐNG */}
        <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
          {!collapsed && (
            <div className="mb-2 px-1.5">
              <span className="hw-section-title text-[#1E293B] dark:text-slate-200">HỆ THỐNG</span>
            </div>
          )}

          <div className="space-y-1">
            <SidebarItem
              icon={Settings}
              label="Cài đặt & Kết nối"
              active={activeModule === 'settings'}
              collapsed={collapsed}
              onClick={() => onSelectModule('settings')}
            />
          </div>
        </div>
      </div>

      {/* Footer Theme & Version */}
      <div className="border-t border-[#EEF2F7] p-2.5 dark:border-slate-800">
        <button
          type="button"
          onClick={onCycleTheme}
          title={`Đổi giao diện (${themeLabel})`}
          className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-[#64748B] transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 ${
            collapsed ? 'justify-center px-0' : ''
          }`}
        >
          <ThemeIcon className="h-4 w-4 shrink-0 text-[#1677FF] dark:text-sky-400" />
          {!collapsed && (
            <div className="flex flex-1 items-center justify-between">
              <span className="truncate">{themeLabel}</span>
              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                v{appVersion}
              </span>
            </div>
          )}
        </button>
      </div>
    </aside>
  )
}

function SidebarItem({
  icon: Icon,
  label,
  active,
  soon,
  badge,
  badgeTone = 'blue',
  collapsed,
  onClick
}: {
  icon: typeof LayoutGrid
  label: string
  active?: boolean
  soon?: boolean
  badge?: string
  badgeTone?: 'blue' | 'danger' | 'muted'
  collapsed: boolean
  onClick: () => void
}): JSX.Element {
  const badgeClasses =
    badgeTone === 'danger'
      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
      : badgeTone === 'muted'
        ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
        : 'bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950 dark:text-sky-300'

  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? `${label}${soon ? ' (Soon)' : ''}` : undefined}
      className={`group flex w-full items-center gap-2.5 px-3 py-2 text-left text-[12.5px] font-medium transition-all duration-150 ${
        active
          ? 'hw-nav-pill-active rounded-full font-semibold'
          : 'rounded-xl text-[#1E293B] hover:bg-[#F3F6FA] dark:text-slate-200 dark:hover:bg-slate-800/70'
      } ${collapsed ? 'justify-center px-0' : ''}`}
    >
      <Icon
        className={`h-4 w-4 shrink-0 ${
          active
            ? 'text-white'
            : soon
              ? 'text-[#38BDF8] dark:text-sky-500/80'
              : 'text-[#1677FF] dark:text-sky-400'
        }`}
      />

      {!collapsed && (
        <>
          <span
            className={`flex-1 truncate ${
              !active && soon ? 'text-[#475569] dark:text-slate-400' : ''
            }`}
          >
            {label}
          </span>

          {soon && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold ${
                active
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              Soon
            </span>
          )}

          {badge && !soon && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                active ? 'bg-white/25 text-white' : badgeClasses
              }`}
            >
              {badge}
            </span>
          )}
        </>
      )}
    </button>
  )
}
