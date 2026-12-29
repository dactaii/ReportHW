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
    gradientClass: 'bg-[#EFF6FF]',
    badgeGradientClass: 'bg-[#EFF6FF] text-[#2580F5]',
    hoverBorderClass: 'hover:border-[#BFDBFE] hover:shadow-[0_12px_28px_rgba(37,128,245,0.09)]',
    actionTextClass: 'text-[#2580F5]',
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
    gradientClass: 'bg-emerald-50',
    badgeGradientClass: 'bg-emerald-50 text-emerald-600',
    hoverBorderClass: 'hover:border-emerald-200 hover:shadow-[0_12px_28px_rgba(16,185,129,0.09)]',
    actionTextClass: 'text-emerald-600',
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
    gradientClass: 'bg-amber-50',
    badgeGradientClass: 'bg-amber-50 text-amber-600',
    hoverBorderClass: 'hover:border-amber-200 hover:shadow-[0_12px_28px_rgba(245,158,11,0.09)]',
    actionTextClass: 'text-amber-600',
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
    gradientClass: 'bg-violet-50',
    badgeGradientClass: 'bg-violet-50 text-violet-600',
    hoverBorderClass: 'hover:border-violet-200 hover:shadow-[0_12px_28px_rgba(139,92,246,0.09)]',
    actionTextClass: 'text-violet-600',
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
    gradientClass: 'bg-rose-50',
    badgeGradientClass: 'bg-rose-50 text-rose-600',
    hoverBorderClass: 'hover:border-rose-200 hover:shadow-[0_12px_28px_rgba(244,63,94,0.09)]',
    actionTextClass: 'text-rose-600',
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
    gradientClass: 'bg-indigo-50',
    badgeGradientClass: 'bg-indigo-50 text-indigo-600',
    hoverBorderClass: 'hover:border-indigo-200 hover:shadow-[0_12px_28px_rgba(79,70,229,0.09)]',
    actionTextClass: 'text-indigo-600',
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
    gradientClass: 'bg-teal-50',
    badgeGradientClass: 'bg-teal-50 text-teal-600',
    hoverBorderClass: 'hover:border-teal-200 hover:shadow-[0_12px_28px_rgba(20,184,166,0.09)]',
    actionTextClass: 'text-teal-600',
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
