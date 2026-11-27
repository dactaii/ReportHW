import {
  BarChart3,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Monitor,
  Moon,
  Settings,
  Sun,
  Users
} from 'lucide-react'
import type { ModuleId, ThemePreference } from '@shared/types'

interface NavItem {
  id: ModuleId
  label: string
  icon: typeof BarChart3
  comingSoon?: boolean
  shortcut?: string
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'ads-report',
    label: 'Báo cáo Ads Lead',
    icon: BarChart3
  },
  {
    id: 'checkin-schedule',
    label: 'Check-in & Lịch HLV',
    icon: CalendarClock,
    comingSoon: true
  },
  {
    id: 'members-packages',
    label: 'Hội viên & Gói tập',
    icon: Users,
    comingSoon: true
  },
  {
    id: 'settings',
    label: 'Cài đặt hệ thống',
    icon: Settings,
    shortcut: 'Ctrl+,'
  }
]

export function Sidebar({
  activeModule,
  collapsed,
  theme,
  appVersion,
  onSelectModule,
  onToggleCollapse,
  onCycleTheme
}: {
  activeModule: ModuleId
  collapsed: boolean
  theme: ThemePreference
  appVersion: string
  onSelectModule: (id: ModuleId) => void
  onToggleCollapse: () => void
  onCycleTheme: () => void
}): JSX.Element {
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor
  const themeLabel =
    theme === 'dark' ? 'Giao diện Tối' : theme === 'light' ? 'Giao diện Sáng' : 'Theo hệ thống'

  return (
    <aside
      className={`flex h-full shrink-0 flex-col border-r border-zinc-200 bg-zinc-100/70 transition-[width] duration-150 dark:border-zinc-800 dark:bg-zinc-900/70 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      {/* Brand header */}
      <div className="flex h-13 items-center justify-between border-b border-zinc-200 px-3 py-3 dark:border-zinc-800">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-emerald-400 dark:bg-zinc-100 dark:text-emerald-600">
            <Dumbbell className="h-4 w-4" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                HW Manager
              </p>
              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                Kickboxing Gym Ops
              </p>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
          className="rounded p-1 text-zinc-500 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation links */}
      <nav className="flex-1 space-y-1 p-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const isActive = activeModule === item.id

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectModule(item.id)}
              title={
                collapsed
                  ? `${item.label}${item.comingSoon ? ' (Coming Soon)' : item.shortcut ? ` (${item.shortcut})` : ''}`
                  : undefined
              }
              className={`group flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                isActive
                  ? 'bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700'
                  : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200'
              } ${collapsed ? 'justify-center px-0' : ''}`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : item.comingSoon
                      ? 'text-zinc-400 dark:text-zinc-500'
                      : 'text-zinc-500 group-hover:text-zinc-800 dark:text-zinc-400 dark:group-hover:text-zinc-200'
                }`}
              />

              {!collapsed && (
                <>
                  <span
                    className={`flex-1 truncate ${
                      item.comingSoon && !isActive ? 'text-zinc-500 dark:text-zinc-500' : ''
                    }`}
                  >
                    {item.label}
                  </span>
                  {item.comingSoon && (
                    <span className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-normal text-zinc-500 dark:border-zinc-700/80 dark:bg-zinc-800/80 dark:text-zinc-400">
                      Coming Soon
                    </span>
                  )}
                  {item.shortcut && !item.comingSoon && (
                    <span className="hw-kbd opacity-75">{item.shortcut}</span>
                  )}
                </>
              )}
            </button>
          )
        })}
      </nav>

      {/* Footer controls */}
      <div className="border-t border-zinc-200 p-2 dark:border-zinc-800">
        <button
          type="button"
          onClick={onCycleTheme}
          title={`Đổi giao diện (${themeLabel})`}
          className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 ${
            collapsed ? 'justify-center px-0' : ''
          }`}
        >
          <ThemeIcon className="h-4 w-4 shrink-0" />
          {!collapsed && (
            <div className="flex flex-1 items-center justify-between">
              <span>{themeLabel}</span>
              <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500">
                v{appVersion}
              </span>
            </div>
          )}
        </button>
      </div>
    </aside>
  )
}
