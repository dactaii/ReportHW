import { canAccessModule, isAdminRole } from '@shared/rbac'
import type { ModuleId, UserRole } from '@shared/types'

export type HomePatternVariant =
  | 'waves'
  | 'rings'
  | 'grid'
  | 'diagonal'
  | 'orbs'
  | 'bars'
  | 'spark'

export interface HomeCardSpec {
  id: ModuleId
  section: 'operations' | 'admin'
  title: string
  description: string
  category: string
  hintTag: string
  gradientClass: string
  badgeGradientClass: string
  hoverBorderClass: string
  actionTextClass: string
  patternVariant: HomePatternVariant
}

export const OPERATIONAL_HOME_CARDS: readonly HomeCardSpec[] = [
  {
    id: 'checkin-schedule',
    section: 'operations',
    title: 'Check-in học viên',
    description:
      'Điểm danh hội viên, khách Trial, thời khóa biểu tuần & bảng chuyên cần tháng.',
    category: 'Vận hành',
    hintTag: 'Check-in nhanh · Lịch tuần',
    gradientClass: 'bg-gradient-to-br from-cyan-500 via-sky-500 to-blue-600',
    badgeGradientClass: 'bg-gradient-to-br from-cyan-500 to-blue-600',
    hoverBorderClass:
      'hover:border-sky-300 dark:hover:border-sky-500/60 hover:shadow-[0_14px_30px_rgba(14,165,233,0.16)] dark:hover:shadow-[0_14px_32px_rgba(14,165,233,0.2)]',
    actionTextClass: 'text-sky-600 dark:text-sky-400',
    patternVariant: 'waves'
  },
  {
    id: 'members-packages',
    section: 'operations',
    title: 'Học viên & Gói tập',
    description:
      'Quản lý hồ sơ, gia hạn gói, chuyển đổi Challenge, bảo lưu & theo dõi sắp hết hạn.',
    category: 'Hội viên',
    hintTag: 'Hồ sơ · Theo dõi hết hạn',
    gradientClass: 'bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600',
    badgeGradientClass: 'bg-gradient-to-br from-emerald-500 to-teal-600',
    hoverBorderClass:
      'hover:border-emerald-300 dark:hover:border-emerald-500/60 hover:shadow-[0_14px_30px_rgba(16,185,129,0.16)] dark:hover:shadow-[0_14px_32px_rgba(16,185,129,0.2)]',
    actionTextClass: 'text-emerald-600 dark:text-emerald-400',
    patternVariant: 'rings'
  },
  {
    id: 'finance-ledger',
    section: 'operations',
    title: 'Chi và thu',
    description:
      'Sổ quỹ thu chi hàng tháng, doanh thu theo ngày & cơ cấu chi phí vận hành.',
    category: 'Tài chính',
    hintTag: 'Sổ quỹ · Realtime',
    gradientClass: 'bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500',
    badgeGradientClass: 'bg-gradient-to-br from-amber-500 to-orange-600',
    hoverBorderClass:
      'hover:border-amber-300 dark:hover:border-amber-500/60 hover:shadow-[0_14px_30px_rgba(245,158,11,0.16)] dark:hover:shadow-[0_14px_32px_rgba(245,158,11,0.2)]',
    actionTextClass: 'text-amber-600 dark:text-amber-400',
    patternVariant: 'bars'
  },
  {
    id: 'water-inventory',
    section: 'operations',
    title: 'Kiểm kê nước',
    description:
      'Bán hàng POS đa sản phẩm, tổng kho nước, găng tay/băng đa & kiểm quỹ tiền mặt.',
    category: 'POS Kho',
    hintTag: 'POS Đa món · Kiểm kho',
    gradientClass: 'bg-gradient-to-br from-violet-500 via-purple-600 to-indigo-600',
    badgeGradientClass: 'bg-gradient-to-br from-violet-500 to-indigo-600',
    hoverBorderClass:
      'hover:border-violet-300 dark:hover:border-violet-500/60 hover:shadow-[0_14px_30px_rgba(139,92,246,0.16)] dark:hover:shadow-[0_14px_32px_rgba(139,92,246,0.22)]',
    actionTextClass: 'text-violet-600 dark:text-violet-400',
    patternVariant: 'grid'
  },
  {
    id: 'ads-report',
    section: 'operations',
    title: 'Báo cáo Ads',
    description:
      'Quét báo cáo quảng cáo Facebook, Icon Ads & biểu đồ hiệu suất chiến dịch.',
    category: 'Marketing',
    hintTag: 'Facebook Ads · Biểu đồ',
    gradientClass: 'bg-gradient-to-br from-fuchsia-500 via-pink-600 to-purple-600',
    badgeGradientClass: 'bg-gradient-to-br from-fuchsia-500 to-rose-600',
    hoverBorderClass:
      'hover:border-fuchsia-300 dark:hover:border-fuchsia-500/60 hover:shadow-[0_14px_30px_rgba(217,70,239,0.16)] dark:hover:shadow-[0_14px_32px_rgba(217,70,239,0.22)]',
    actionTextClass: 'text-fuchsia-600 dark:text-fuchsia-400',
    patternVariant: 'spark'
  }
] as const

export const ADMIN_HOME_CARDS: readonly HomeCardSpec[] = [
  {
    id: 'admin-attendance',
    section: 'admin',
    title: 'Bảng chấm công',
    description:
      'Chấm công theo ngày, tự động tính lương, tăng ca/OT Lễ, phiếu lương & hồ sơ nhân sự.',
    category: 'Quản trị · Nhân sự',
    hintTag: 'Chấm công · Phiếu lương',
    gradientClass: 'bg-gradient-to-br from-indigo-600 via-blue-600 to-violet-700',
    badgeGradientClass: 'bg-gradient-to-br from-indigo-600 to-violet-700',
    hoverBorderClass:
      'hover:border-indigo-300 dark:hover:border-indigo-500/60 hover:shadow-[0_14px_30px_rgba(79,70,229,0.18)] dark:hover:shadow-[0_14px_32px_rgba(99,102,241,0.24)]',
    actionTextClass: 'text-indigo-600 dark:text-indigo-400',
    patternVariant: 'diagonal'
  },
  {
    id: 'admin-revenue',
    section: 'admin',
    title: 'Doanh thu',
    description:
      'Báo cáo doanh thu thực nhận, sổ đơn công nợ 2 đợt, phiếu hoàn tiền Challenge & phễu chuyển đổi.',
    category: 'Quản trị · Tài chính',
    hintTag: 'Báo cáo · Hoàn tiền',
    gradientClass: 'bg-gradient-to-br from-teal-600 via-emerald-600 to-amber-500',
    badgeGradientClass: 'bg-gradient-to-br from-teal-600 to-emerald-600',
    hoverBorderClass:
      'hover:border-teal-300 dark:hover:border-teal-500/60 hover:shadow-[0_14px_30px_rgba(13,148,136,0.18)] dark:hover:shadow-[0_14px_32px_rgba(20,184,166,0.22)]',
    actionTextClass: 'text-teal-600 dark:text-teal-400',
    patternVariant: 'orbs'
  }
] as const

export function getVisibleHomeSections(role: UserRole | null | undefined): {
  operationalCards: HomeCardSpec[]
  adminCards: HomeCardSpec[]
  showAdminSection: boolean
} {
  const showAdminSection = isAdminRole(role)
  return {
    operationalCards: OPERATIONAL_HOME_CARDS.filter((card) => canAccessModule(role, card.id)),
    adminCards: showAdminSection
      ? ADMIN_HOME_CARDS.filter((card) => canAccessModule(role, card.id))
      : [],
    showAdminSection
  }
}

const VN_WEEKDAY_BY_UTC_DAY = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy'
] as const

/**
 * Formats a date in Vietnam timezone (UTC+7), e.g. "Thứ Hai, 30/11/2026".
 */
export function formatVnFullDate(reference: Date = new Date()): string {
  const vnTime = new Date(reference.getTime() + 7 * 60 * 60 * 1000)
  const weekday = VN_WEEKDAY_BY_UTC_DAY[vnTime.getUTCDay()]
  const day = String(vnTime.getUTCDate()).padStart(2, '0')
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, '0')
  const year = vnTime.getUTCFullYear()
  return `${weekday}, ${day}/${month}/${year}`
}
