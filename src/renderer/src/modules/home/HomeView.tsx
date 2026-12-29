import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Droplets,
  Plus,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  WifiOff,
  type LucideIcon
} from 'lucide-react'
import { getRoleDisplayName, isAdminRole } from '@shared/rbac'
import type { AuthUserProfile, ModuleId, SupabaseConnectionStatus } from '@shared/types'
import hwLogoIcon from '@renderer/assets/icon.png'
import {
  formatVnFullDate,
  getVisibleHomeSections,
  type HomeCardSpec
} from './home-config'

const MODULE_ICON_MAP: Partial<Record<ModuleId, LucideIcon>> = {
  'checkin-schedule': UserCheck,
  'members-packages': Users,
  'finance-ledger': Wallet,
  'water-inventory': Droplets,
  'ads-report': BarChart3,
  'admin-attendance': ClipboardCheck,
  'admin-revenue': TrendingUp
}

export function HomeView({
  currentUser,
  supabaseStatus,
  isOffline,
  pendingRevenueCount = 0,
  onNavigate,
  onCheckConnection
}: {
  currentUser: AuthUserProfile
  supabaseStatus: SupabaseConnectionStatus
  isOffline: boolean
  pendingRevenueCount?: number
  onNavigate: (moduleId: ModuleId) => void
  onCheckConnection: () => void
}): JSX.Element {
  const [vnDateLabel, setVnDateLabel] = useState(() => formatVnFullDate())

  useEffect(() => {
    const timer = window.setInterval(() => {
      setVnDateLabel(formatVnFullDate())
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const isAdmin = isAdminRole(currentUser.role)
  const { operationalCards, adminCards, showAdminSection } = getVisibleHomeSections(currentUser.role)

  const syncBadge = isOffline
    ? {
        dotClass: 'bg-rose-500',
        label: 'Đang ngoại tuyến'
      }
    : supabaseStatus === 'connected'
      ? {
          dotClass: 'bg-emerald-500',
          label: 'Realtime đồng bộ'
        }
      : supabaseStatus === 'reconnecting'
        ? {
            dotClass: 'bg-amber-400 animate-pulse',
            label: 'Đang kết nối lại'
          }
        : {
            dotClass: 'bg-slate-400',
            label: 'Chưa kết nối Realtime'
          }

  return (
    <div className="h-full overflow-y-auto pr-1 pb-5">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* 1. Minimalist White Tech Hero Card */}
        <section className="relative overflow-hidden rounded-2xl border border-[#ECEFF5] bg-gradient-to-r from-white via-white to-[#F0F7FF] p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] lg:p-6">
          <div className="pointer-events-none absolute -top-20 -right-12 h-64 w-64 rounded-full bg-[#2580F5]/10 blur-3xl" />
          <svg
            aria-hidden="true"
            viewBox="0 0 800 220"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <defs>
              <pattern id="hw-hero-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                <path
                  d="M 36 0 L 0 0 0 36"
                  fill="none"
                  stroke="rgba(37,128,245,0.07)"
                  strokeWidth="0.7"
                />
              </pattern>
            </defs>
            <rect width="800" height="220" fill="url(#hw-hero-grid)" />
          </svg>

          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            {/* Left: Emblem + Greeting */}
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#DCEBFF] bg-[#0B0F14] shadow-[0_6px_18px_rgba(37,128,245,0.16)]">
                <img
                  src={hwLogoIcon}
                  alt="Happy Warriors"
                  className="h-full w-full object-cover"
                  draggable={false}
                />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="truncate text-xl font-extrabold tracking-tight text-[#0F172A]">
                    Chào mừng trở lại, {currentUser.fullName}
                  </h1>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                      isAdmin
                        ? 'border-[#DCEBFF] bg-[#EFF6FF] text-[#2580F5]'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {isAdmin ? (
                      <ShieldCheck className="h-3.5 w-3.5" />
                    ) : (
                      <UserCheck className="h-3.5 w-3.5" />
                    )}
                    <span>{getRoleDisplayName(currentUser.role)}</span>
                  </span>
                </div>

                <p className="mt-1 text-xs font-medium text-[#64748B]">
                  Hệ thống quản lý vận hành Happy Warriors · Kickboxing &amp; Operations
                </p>
              </div>
            </div>

            {/* Right: Vietnam Date + Sync Status + Quick Action Pills */}
            <div className="flex shrink-0 flex-col items-start gap-2.5 lg:items-end">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5EAF2] bg-white px-3 py-1 text-xs font-semibold text-[#334155] shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
                  <CalendarDays className="h-3.5 w-3.5 text-[#2580F5]" />
                  <span>{vnDateLabel}</span>
                </span>

                <button
                  type="button"
                  onClick={onCheckConnection}
                  title="Nhấn để kiểm tra trạng thái kết nối"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E5EAF2] bg-white px-3 py-1 text-xs font-semibold text-[#334155] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors duration-150 hover:border-[#BFD8FF] hover:bg-[#F0F6FF]"
                >
                  {isOffline ? (
                    <WifiOff className="h-3.5 w-3.5 text-rose-500" />
                  ) : (
                    <span className={`h-2 w-2 rounded-full ${syncBadge.dotClass}`} />
                  )}
                  <span>{syncBadge.label}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('checkin-schedule')}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2580F5] px-4 py-1.5 text-xs font-bold text-white shadow-[0_4px_12px_rgba(37,128,245,0.24)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#1A6EE8]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Check-in nhanh</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('water-inventory')}
                  className="hw-btn-secondary rounded-full px-4 py-1.5 text-xs font-bold"
                >
                  <Plus className="h-3.5 w-3.5 text-[#2580F5]" />
                  <span>Bán nước nhanh</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Section 1 — Vận hành hàng ngày */}
        <section aria-labelledby="home-operations-heading" className="space-y-3.5">
          <div className="flex items-center justify-between gap-3 px-0.5">
            <div>
              <h2
                id="home-operations-heading"
                className="text-base font-extrabold tracking-tight text-[#0F172A]"
              >
                Vận hành hàng ngày
              </h2>
              <p className="text-xs text-[#64748B]">
                Truy cập nhanh các nghiệp vụ lễ tân, hội viên, sổ quỹ, bán hàng &amp; báo cáo Ads.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[#E5EAF2] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#64748B]">
              {operationalCards.length} chức năng
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {operationalCards.map((card) => (
              <HomeModuleCard key={card.id} card={card} onSelect={onNavigate} />
            ))}
          </div>
        </section>

        {/* 3. Section 2 — Quản trị hệ thống (Admin-Only) */}
        {showAdminSection && adminCards.length > 0 && (
          <section aria-labelledby="home-admin-heading" className="space-y-3.5">
            <div className="flex items-center justify-between gap-3 px-0.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EFF6FF] text-[#2580F5]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2
                    id="home-admin-heading"
                    className="text-base font-extrabold tracking-tight text-[#0F172A]"
                  >
                    Quản trị hệ thống (Admin)
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Khu vực dữ liệu nhân sự, tính lương &amp; báo cáo doanh thu dành riêng cho Quản lý.
                  </p>
                </div>
              </div>

              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#DCEBFF] bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-bold text-[#2580F5]">
                <ShieldCheck className="h-3 w-3" />
                <span>Dành riêng cho Quản lý</span>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {adminCards.map((card) => (
                <HomeModuleCard
                  key={card.id}
                  card={card}
                  pendingBadgeCount={card.id === 'admin-revenue' ? pendingRevenueCount : 0}
                  onSelect={onNavigate}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  )
}

function HomeModuleCard({
  card,
  pendingBadgeCount = 0,
  onSelect
}: {
  card: HomeCardSpec
  pendingBadgeCount?: number
  onSelect: (id: ModuleId) => void
}): JSX.Element {
  const Icon = MODULE_ICON_MAP[card.id] ?? BarChart3

  return (
    <button
      type="button"
      onClick={() => onSelect(card.id)}
      className={`group flex w-full min-h-[168px] flex-col items-stretch rounded-2xl border border-[#ECEFF5] bg-white p-5 text-left shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition-all duration-200 hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2580F5] ${card.hoverBorderClass}`}
    >
      {/* Top Row: Soft-tinted icon badge + subtle category pill */}
      <div className="flex w-full items-start justify-between gap-3">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${card.badgeGradientClass}`}
        >
          <Icon className="h-5 w-5" />
        </div>
        <span className="rounded-full bg-[#F5F7FB] px-2.5 py-0.5 text-[11px] font-semibold text-[#64748B]">
          {card.category}
        </span>
      </div>

      {/* Card Body */}
      <div className="mt-3.5 flex w-full flex-1 flex-col">
        <h3 className="text-[16px] font-bold tracking-tight text-[#0F172A]">
          {card.title}
        </h3>
        <p className="mt-1 mb-3.5 line-clamp-2 text-xs leading-relaxed text-[#64748B]">
          {card.description}
        </p>

        {/* Bottom Action Bar */}
        <div className="mt-auto flex w-full items-center justify-between gap-3 border-t border-[#F1F5F9] pt-3.5">
          {pendingBadgeCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 truncate rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-600">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-500" />
              <span>{pendingBadgeCount} yêu cầu chờ xác nhận thu/chi</span>
            </span>
          ) : (
            <span className="truncate rounded-md bg-[#F5F7FB] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
              {card.hintTag}
            </span>
          )}

          <span
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-bold transition-transform duration-150 group-hover:translate-x-0.5 ${card.actionTextClass}`}
          >
            <span>Mở chức năng</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </button>
  )
}
