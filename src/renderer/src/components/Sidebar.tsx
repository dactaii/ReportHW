import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Droplets,
  Home,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Wallet
} from 'lucide-react'
import type { AppUpdateStatus, ModuleId, UserRole } from '@shared/types'
import { isAdminRole } from '@shared/rbac'

export function Sidebar({
  activeModule,
  collapsed,
  appVersion,
  userRole,
  pendingRevenueCount = 0,
  updateStatus,
  onOpenUpdateBanner,
  onSelectModule,
  onToggleCollapse
}: {
  activeModule: ModuleId
  collapsed: boolean
  appVersion: string
  userRole: UserRole
  pendingRevenueCount?: number
  updateStatus?: AppUpdateStatus | null
  onOpenUpdateBanner?: () => void
  onSelectModule: (id: ModuleId) => void
  onToggleCollapse: () => void
}): JSX.Element {
  const showAdminSection = isAdminRole(userRole)
  const hasUpdateBadge =
    updateStatus &&
    (updateStatus.phase === 'available' ||
      updateStatus.phase === 'downloading' ||
      updateStatus.phase === 'downloaded' ||
      updateStatus.phase === 'unsupported-portable')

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
                badge={pendingRevenueCount > 0 ? pendingRevenueCount : undefined}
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

      {/* Footer Brand & Version */}
      <div className="border-t border-[#EEF2F7] px-3 py-2.5 dark:border-slate-800">
        {collapsed ? (
          <div className="flex flex-col items-center gap-1">
            <div
              title={`Happy Warriors · v${appVersion}`}
              className="text-center font-mono text-xs text-slate-400 dark:text-slate-500"
            >
              v{appVersion}
            </div>
            {hasUpdateBadge && updateStatus && (
              <button
                type="button"
                onClick={onOpenUpdateBanner}
                title={
                  updateStatus.phase === 'downloaded'
                    ? `Đã tải xong v${updateStatus.availableVersion} — bấm để cài đặt`
                    : `Có phiên bản mới v${updateStatus.availableVersion ?? ''}`
                }
                className={`h-2.5 w-2.5 rounded-full transition-transform hover:scale-125 ${
                  updateStatus.phase === 'downloaded'
                    ? 'bg-emerald-400'
                    : updateStatus.phase === 'unsupported-portable'
                      ? 'bg-amber-400'
                      : 'animate-pulse bg-sky-400'
                }`}
              />
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-400 dark:text-slate-500">
              <span className="truncate font-semibold text-slate-500 dark:text-slate-400">
                Happy Warriors
              </span>
              <span className="font-mono">v{appVersion}</span>
            </div>
            {hasUpdateBadge && updateStatus && (
              <button
                type="button"
                onClick={onOpenUpdateBanner}
                className={`flex w-full items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors ${
                  updateStatus.phase === 'downloaded'
                    ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
                    : updateStatus.phase === 'downloading'
                      ? 'bg-sky-500/15 text-sky-300 hover:bg-sky-500/25'
                      : updateStatus.phase === 'unsupported-portable'
                        ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                        : 'bg-blue-500/15 text-sky-300 hover:bg-blue-500/25'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    updateStatus.phase === 'downloaded'
                      ? 'bg-emerald-400'
                      : updateStatus.phase === 'unsupported-portable'
                        ? 'bg-amber-400'
                        : 'animate-pulse bg-sky-400'
                  }`}
                />
                <span className="truncate">
                  {updateStatus.phase === 'downloaded'
                    ? `Cài đặt v${updateStatus.availableVersion}`
                    : updateStatus.phase === 'downloading'
                      ? `Đang tải ${(updateStatus.downloadPercent ?? 0).toFixed(0)}%`
                      : `Có bản mới v${updateStatus.availableVersion}`}
                </span>
              </button>
            )}
          </div>
        )}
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
  collapsed,
  onClick
}: {
  icon: typeof BarChart3
  label: string
  active?: boolean
  soon?: boolean
  badge?: number
  collapsed: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      title={
        collapsed
          ? `${label}${soon ? ' (Soon)' : ''}${badge ? ` (${badge} chờ xác nhận thu/chi)` : ''}`
          : undefined
      }
      className={`group relative flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13.5px] font-medium transition-all duration-150 ${
        active
          ? 'hw-nav-pill-active rounded-full font-semibold'
          : 'rounded-xl text-[#1E293B] hover:bg-[#F3F6FA] dark:text-slate-200 dark:hover:bg-slate-800/70'
      } ${collapsed ? 'justify-center px-0' : ''}`}
    >
      <div className="relative flex shrink-0 items-center justify-center">
        <Icon
          className={`h-4 w-4 shrink-0 ${
            active
              ? 'text-white'
              : soon
                ? 'text-[#38BDF8] dark:text-sky-500/80'
                : 'text-[#1677FF] dark:text-sky-400'
          }`}
        />
        {collapsed && badge !== undefined && badge > 0 && (
          <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9.5px] font-extrabold text-white shadow">
            {badge > 99 ? '99+' : badge}
          </span>
        )}
      </div>

      {!collapsed && (
        <>
          <span
            className={`flex-1 truncate ${
              !active && soon ? 'text-[#475569] dark:text-slate-400' : ''
            }`}
          >
            {label}
          </span>

          {badge !== undefined && badge > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums ${
                active
                  ? 'bg-rose-500 text-white'
                  : 'bg-rose-500/90 text-white dark:bg-rose-600'
              }`}
            >
              {badge > 99 ? '99+' : badge}
            </span>
          )}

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
