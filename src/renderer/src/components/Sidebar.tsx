import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Droplets,
  Home,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  TrendingUp,
  UserCheck,
  Users,
  Wallet
} from 'lucide-react'
import type { ModuleId, ThemePreference, UserRole } from '@shared/types'
import { isAdminRole } from '@shared/rbac'

export function Sidebar({
  activeModule,
  collapsed,
  theme,
  appVersion,
  userRole,
  onSelectModule,
  onToggleCollapse,
  onCycleTheme
}: {
  activeModule: ModuleId
  collapsed: boolean
  theme: ThemePreference
  appVersion: string
  userRole: UserRole
  onSelectModule: (id: ModuleId) => void
  onToggleCollapse: () => void
  onCycleTheme: () => void
}): JSX.Element {
  const showAdminSection = isAdminRole(userRole)
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor
  const themeLabel =
    theme === 'dark' ? 'Giao diện Tối' : theme === 'light' ? 'Giao diện Sáng' : 'Theo hệ thống'

  return (
    <aside
      className={`hw-card flex h-full shrink-0 flex-col overflow-hidden transition-[width] duration-150 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {/* Section 1: Main Operational Modules (Flat peer-level list) */}
        <div>
          <div
            className={`mb-2 flex items-center ${
              collapsed ? 'justify-center' : 'justify-between px-1.5'
            }`}
          >
            {!collapsed && (
              <span className="hw-section-title text-[#1E293B] dark:text-slate-200">
                CHỨC NĂNG
              </span>
            )}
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
              icon={Home}
              label="Trang chủ"
              active={activeModule === 'home'}
              collapsed={collapsed}
              onClick={() => onSelectModule('home')}
            />
            <SidebarItem
              icon={BarChart3}
              label="Báo cáo Ads"
              active={activeModule === 'ads-report'}
              collapsed={collapsed}
              onClick={() => onSelectModule('ads-report')}
            />
            <SidebarItem
              icon={UserCheck}
              label="Check-in học viên"
              active={activeModule === 'checkin-schedule'}
              collapsed={collapsed}
              onClick={() => onSelectModule('checkin-schedule')}
            />
            <SidebarItem
              icon={Users}
              label="Học viên & Gói tập"
              active={activeModule === 'members-packages'}
              collapsed={collapsed}
              onClick={() => onSelectModule('members-packages')}
            />
            <SidebarItem
              icon={Wallet}
              label="Chi và thu"
              active={activeModule === 'finance-ledger'}
              collapsed={collapsed}
              onClick={() => onSelectModule('finance-ledger')}
            />
            <SidebarItem
              icon={Droplets}
              label="Kiểm kê nước"
              active={activeModule === 'water-inventory'}
              collapsed={collapsed}
              onClick={() => onSelectModule('water-inventory')}
            />
          </div>
        </div>

        {/* Section 2: Separate Admin Section (Admin only) */}
        {showAdminSection && (
          <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
            {!collapsed && (
              <div className="mb-2 flex items-center gap-1.5 px-1.5">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#0D6EFD] dark:text-sky-400" />
                <span className="hw-section-title text-[#1E293B] dark:text-slate-200">
                  QUẢN TRỊ (ADMIN)
                </span>
              </div>
            )}

            <div className="space-y-1">
              <SidebarItem
                icon={ClipboardCheck}
                label="Bảng chấm công"
                active={activeModule === 'admin-attendance'}
                collapsed={collapsed}
                onClick={() => onSelectModule('admin-attendance')}
              />
              <SidebarItem
                icon={TrendingUp}
                label="Doanh thu"
                active={activeModule === 'admin-revenue'}
                collapsed={collapsed}
                onClick={() => onSelectModule('admin-revenue')}
              />
            </div>
          </div>
        )}

        {/* Section 3: System */}
        <div className="border-t border-[#EEF2F7] pt-3.5 dark:border-slate-800">
          {!collapsed && (
            <div className="mb-2 px-1.5">
              <span className="hw-section-title text-[#1E293B] dark:text-slate-200">
                HỆ THỐNG
              </span>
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
              <span className="font-mono text-xs text-slate-400 dark:text-slate-500">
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
  collapsed,
  onClick
}: {
  icon: typeof BarChart3
  label: string
  active?: boolean
  soon?: boolean
  collapsed: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? `${label}${soon ? ' (Soon)' : ''}` : undefined}
      className={`group flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13.5px] font-medium transition-all duration-150 ${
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
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                active
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              Soon
            </span>
          )}
        </>
      )}
    </button>
  )
}
