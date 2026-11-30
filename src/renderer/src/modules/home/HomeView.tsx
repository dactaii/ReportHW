import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  ClipboardCheck,
  Droplets,
  Plus,
  Settings,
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
import hwLogoTransparent from '@renderer/assets/hw-logo-transparent.png'
import {
  formatVnFullDate,
  getVisibleHomeSections,
  type HomeCardSpec,
  type HomePatternVariant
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
  onNavigate,
  onCheckConnection
}: {
  currentUser: AuthUserProfile
  supabaseStatus: SupabaseConnectionStatus
  isOffline: boolean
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
        dotClass: 'bg-rose-400',
        label: 'Đang ngoại tuyến'
      }
    : supabaseStatus === 'connected'
      ? {
          dotClass: 'bg-emerald-400',
          label: 'Realtime đồng bộ'
        }
      : supabaseStatus === 'reconnecting'
        ? {
            dotClass: 'bg-amber-300 animate-pulse',
            label: 'Đang kết nối lại'
          }
        : {
            dotClass: 'bg-slate-300',
            label: 'Chưa kết nối Realtime'
          }

  return (
    <div className="h-full overflow-y-auto pr-1 pb-5">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* 1. Top Hero Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-blue-400/25 bg-gradient-to-br from-[#0F2A6B] via-[#1557D6] to-[#0284C7] p-5 text-white shadow-[0_14px_34px_rgba(15,42,107,0.22)] lg:p-6 dark:border-indigo-500/25 dark:from-[#0A1128] dark:via-[#172154] dark:to-[#0C3554] dark:shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
          {/* Decorative background mesh & geometric accents */}
          <div className="pointer-events-none absolute -top-16 -right-12 h-64 w-64 rounded-full bg-cyan-400/25 blur-3xl dark:bg-cyan-400/20" />
          <div className="pointer-events-none absolute -bottom-20 left-1/3 h-60 w-60 rounded-full bg-indigo-400/25 blur-3xl dark:bg-violet-500/20" />
          <svg
            aria-hidden="true"
            viewBox="0 0 800 220"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-20"
          >
            <defs>
              <pattern id="hw-hero-grid" width="36" height="36" patternUnits="userSpaceOnUse">
                <path
                  d="M 36 0 L 0 0 0 36"
                  fill="none"
                  stroke="rgba(255,255,255,0.35)"
                  strokeWidth="0.7"
                />
              </pattern>
            </defs>
            <rect width="800" height="220" fill="url(#hw-hero-grid)" />
            <circle cx="690" cy="40" r="110" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.5" />
            <circle cx="690" cy="40" r="165" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
          </svg>

          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            {/* Left: Frosted emblem + Greeting */}
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-slate-950/45 p-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.3)] backdrop-blur-md">
                <img
                  src={hwLogoTransparent}
                  alt="Happy Warriors"
                  className="h-full w-full object-contain"
                  draggable={false}
                />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="truncate text-xl font-extrabold tracking-tight text-white">
                    Chào mừng trở lại, {currentUser.fullName}
                  </h1>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold backdrop-blur-md ${
                      isAdmin
                        ? 'border-sky-200/35 bg-sky-400/20 text-sky-50'
                        : 'border-emerald-200/35 bg-emerald-400/20 text-emerald-50'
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

                <p className="mt-1 text-xs font-medium text-sky-100/90">
                  Hệ thống quản lý vận hành Happy Warriors · Kickboxing &amp; Operations
                </p>
              </div>
            </div>

            {/* Right: Vietnam Date + Sync Status + Quick Action Pills */}
            <div className="flex shrink-0 flex-col items-start gap-2.5 lg:items-end">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/30 px-3 py-1 text-xs font-semibold text-white/95 backdrop-blur-md">
                  <CalendarDays className="h-3.5 w-3.5 text-sky-200" />
                  <span>{vnDateLabel}</span>
                </span>

                <button
                  type="button"
                  onClick={onCheckConnection}
                  title="Nhấn để kiểm tra trạng thái kết nối"
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/30 px-3 py-1 text-xs font-semibold text-white/95 backdrop-blur-md transition-colors duration-150 hover:bg-slate-950/45"
                >
                  {isOffline ? (
                    <WifiOff className="h-3.5 w-3.5 text-rose-300" />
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
                  className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#0D4EDB] shadow-[0_4px_14px_rgba(15,23,42,0.18)] transition-all duration-150 hover:-translate-y-0.5 hover:bg-sky-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Check-in nhanh</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('water-inventory')}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur-md transition-all duration-150 hover:-translate-y-0.5 hover:bg-white/25"
                >
                  <Plus className="h-3.5 w-3.5" />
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
                className="text-base font-extrabold tracking-tight text-[#0F172A] dark:text-slate-100"
              >
                Vận hành hàng ngày
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Truy cập nhanh các nghiệp vụ lễ tân, hội viên, sổ quỹ, bán hàng &amp; báo cáo Ads.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-[#DCE4F0] bg-white px-2.5 py-0.5 text-xs font-semibold text-[#475569] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              {operationalCards.length} chức năng
            </span>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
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
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2
                    id="home-admin-heading"
                    className="text-base font-extrabold tracking-tight text-[#0F172A] dark:text-slate-100"
                  >
                    Quản trị hệ thống (Admin)
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-slate-400">
                    Khu vực dữ liệu nhân sự, tính lương &amp; báo cáo doanh thu dành riêng cho Quản lý.
                  </p>
                </div>
              </div>

              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300">
                <ShieldCheck className="h-3 w-3" />
                <span>Dành riêng cho Quản lý</span>
              </span>
            </div>

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              {adminCards.map((card) => (
                <HomeModuleCard key={card.id} card={card} onSelect={onNavigate} />
              ))}
            </div>
          </section>
        )}

        {/* 4. Compact Bottom Utility Bar */}
        <section className="hw-card flex flex-col items-start justify-between gap-3 px-5 py-3.5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-400">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Cài đặt &amp; Kết nối
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Cấu hình máy chủ Supabase, giao diện Sáng/Tối &amp; Nhật ký hệ thống
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="hw-btn-secondary shrink-0 text-xs font-semibold"
          >
            <span>Mở cài đặt</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
          </button>
        </section>
      </div>
    </div>
  )
}

function HomeModuleCard({
  card,
  onSelect
}: {
  card: HomeCardSpec
  onSelect: (id: ModuleId) => void
}): JSX.Element {
  const Icon = MODULE_ICON_MAP[card.id] ?? BarChart3

  return (
    <button
      type="button"
      onClick={() => onSelect(card.id)}
      className={`group flex min-h-[210px] flex-col overflow-hidden rounded-2xl border border-[#E2EAF4] bg-white text-left shadow-[0_4px_16px_rgba(15,23,42,0.05)] transition-all duration-200 hover:-translate-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1677FF] dark:border-slate-800 dark:bg-[#111827] dark:shadow-[0_6px_22px_rgba(0,0,0,0.32)] ${card.hoverBorderClass}`}
    >
      {/* Top Artwork Header Band */}
      <div className={`relative h-24 w-full shrink-0 overflow-hidden ${card.gradientClass}`}>
        <CardPatternOverlay variant={card.patternVariant} />

        {/* Category pill */}
        <span className="absolute top-3 right-3 z-10 rounded-full border border-white/25 bg-slate-950/35 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-md">
          {card.category}
        </span>

        {/* Smooth wave transition into card body */}
        <svg
          aria-hidden="true"
          viewBox="0 0 400 32"
          preserveAspectRatio="none"
          className="pointer-events-none absolute -bottom-px left-0 h-5 w-full fill-white dark:fill-[#111827]"
        >
          <path d="M0,18 C95,32 230,0 400,20 L400,32 L0,32 Z" />
        </svg>
      </div>

      {/* Overlapping Floating Icon Badge */}
      <div className="relative z-10 -mt-7 ml-5">
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-white text-white shadow-[0_8px_18px_rgba(15,23,42,0.2)] transition-transform duration-200 group-hover:scale-105 dark:border-[#111827] ${card.badgeGradientClass}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col px-5 pt-2.5 pb-4">
        <h3 className="text-lg font-bold tracking-tight text-[#0F172A] dark:text-slate-50">
          {card.title}
        </h3>
        <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-[#475569] dark:text-slate-400">
          {card.description}
        </p>

        {/* Bottom Action Bar */}
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#F1F5F9] pt-2.5 dark:border-slate-800/80">
          <span className="truncate rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {card.hintTag}
          </span>

          <span
            className={`inline-flex shrink-0 items-center gap-1 text-xs font-bold transition-transform duration-150 group-hover:translate-x-0.5 ${card.actionTextClass}`}
          >
            <span>Mở chức năng</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </button>
  )
}

function CardPatternOverlay({ variant }: { variant: HomePatternVariant }): JSX.Element {
  return (
    <>
      <div className="pointer-events-none absolute -top-8 -left-6 h-28 w-28 rounded-full bg-white/20 blur-xl" />
      <div className="pointer-events-none absolute -right-6 bottom-0 h-24 w-24 rounded-full bg-slate-950/20 blur-xl" />
      <svg
        aria-hidden="true"
        viewBox="0 0 360 110"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-30"
      >
        {variant === 'waves' && (
          <>
            <path
              d="M-20,65 Q70,25 170,58 T380,44"
              fill="none"
              stroke="white"
              strokeWidth="2"
            />
            <path
              d="M-20,85 Q90,45 190,74 T380,62"
              fill="none"
              stroke="white"
              strokeWidth="1.2"
              strokeOpacity="0.6"
            />
          </>
        )}
        {variant === 'rings' && (
          <>
            <circle cx="290" cy="35" r="46" fill="none" stroke="white" strokeWidth="1.6" />
            <circle
              cx="290"
              cy="35"
              r="72"
              fill="none"
              stroke="white"
              strokeWidth="1"
              strokeDasharray="4 5"
            />
            <circle cx="52" cy="24" r="18" fill="white" fillOpacity="0.16" />
          </>
        )}
        {variant === 'bars' && (
          <>
            <rect x="210" y="48" width="16" height="48" rx="4" fill="white" fillOpacity="0.24" />
            <rect x="236" y="34" width="16" height="62" rx="4" fill="white" fillOpacity="0.32" />
            <rect x="262" y="20" width="16" height="76" rx="4" fill="white" fillOpacity="0.4" />
            <rect x="288" y="40" width="16" height="56" rx="4" fill="white" fillOpacity="0.22" />
          </>
        )}
        {variant === 'grid' && (
          <>
            <rect
              x="215"
              y="18"
              width="28"
              height="28"
              rx="6"
              fill="none"
              stroke="white"
              strokeWidth="1.5"
            />
            <rect
              x="252"
              y="18"
              width="28"
              height="28"
              rx="6"
              fill="white"
              fillOpacity="0.18"
            />
            <rect
              x="289"
              y="18"
              width="28"
              height="28"
              rx="6"
              fill="none"
              stroke="white"
              strokeWidth="1.5"
            />
            <rect
              x="252"
              y="54"
              width="28"
              height="28"
              rx="6"
              fill="none"
              stroke="white"
              strokeWidth="1.5"
            />
          </>
        )}
        {variant === 'spark' && (
          <>
            <polyline
              points="180,78 220,56 250,64 295,28 338,40"
              fill="none"
              stroke="white"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="295" cy="28" r="5" fill="white" />
            <circle cx="220" cy="56" r="3.5" fill="white" fillOpacity="0.8" />
          </>
        )}
        {variant === 'diagonal' && (
          <>
            <line x1="185" y1="110" x2="275" y2="-10" stroke="white" strokeWidth="1.5" />
            <line
              x1="220"
              y1="110"
              x2="310"
              y2="-10"
              stroke="white"
              strokeWidth="1.5"
              strokeOpacity="0.65"
            />
            <line
              x1="255"
              y1="110"
              x2="345"
              y2="-10"
              stroke="white"
              strokeWidth="1.5"
              strokeOpacity="0.4"
            />
          </>
        )}
        {variant === 'orbs' && (
          <>
            <circle cx="255" cy="46" r="36" fill="white" fillOpacity="0.18" />
            <circle cx="304" cy="60" r="24" fill="white" fillOpacity="0.22" />
            <circle cx="215" cy="28" r="14" fill="none" stroke="white" strokeWidth="1.4" />
          </>
        )}
      </svg>
    </>
  )
}
