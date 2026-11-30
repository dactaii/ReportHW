import { formatYmdToDmy, getPackageCategory } from '@shared/checkin-constants'
import type { EffectiveMemberStatus } from '@shared/member-helpers'
import type { MemberPackageRecord, MemberSummaryItem } from '@shared/types'

export function getMemberPackagePillClass(
  packageType?: string | null,
  serviceType?: string | null
): string {
  if (serviceType === 'PT 1:1') {
    return 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
  }
  const cat = getPackageCategory(packageType)
  if (cat === 'challenge') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
  }
  if (cat === 'time') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
}

export function getEffectiveStatusPillClass(status: EffectiveMemberStatus): string {
  switch (status) {
    case 'Đang hoạt động':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
    case 'Sắp hết hạn':
      return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
    case 'Bảo lưu':
      return 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-300'
    case 'Hết hạn':
    case 'Hết buổi':
      return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
    default:
      return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
  }
}

export function formatDaysRemainingTag(
  daysRemaining: number | null,
  status: EffectiveMemberStatus
): string | null {
  if (daysRemaining === null) return null
  if (status === 'Bảo lưu') {
    return daysRemaining >= 0 ? `Còn ${daysRemaining} ngày (bảo lưu)` : 'Đang bảo lưu'
  }
  if (daysRemaining < 0) {
    return `Quá hạn ${Math.abs(daysRemaining)} ngày`
  }
  if (daysRemaining === 0) {
    return 'Hết hạn hôm nay'
  }
  return `Còn ${daysRemaining} ngày`
}

export function formatPackageDateRange(pkg: MemberPackageRecord | null): string {
  if (!pkg) return '—'
  const start = formatYmdToDmy(pkg.startDate)
  if (!pkg.endDate) return `${start} → Không GH`
  return `${start} → ${formatYmdToDmy(pkg.endDate)}`
}

export function formatWatchlistReason(item: MemberSummaryItem): string {
  const parts: string[] = []
  if (item.effectiveStatus === 'Hết buổi') {
    const total = item.primaryPackage?.totalSessions ?? 0
    const used = item.primaryPackage?.sessionsUsed ?? 0
    parts.push(`Đã hết buổi (${used}/${total})`)
  } else if (item.effectiveStatus === 'Hết hạn') {
    if (item.daysRemaining !== null && item.daysRemaining < 0) {
      parts.push(`Hết hạn ${Math.abs(item.daysRemaining)} ngày trước`)
    } else {
      parts.push('Đã hết hạn')
    }
  } else if (item.effectiveStatus === 'Sắp hết hạn') {
    if (item.daysRemaining !== null && item.daysRemaining <= 7) {
      parts.push(item.daysRemaining === 0 ? 'Hết hạn hôm nay' : `Còn ${item.daysRemaining} ngày`)
    }
    if (item.sessionsRemaining !== null && item.sessionsRemaining <= 2) {
      parts.push(`Còn ${item.sessionsRemaining} buổi`)
    }
  } else if (item.isChallengeConversionCandidate) {
    const pkg = item.primaryPackage
    if (pkg) {
      parts.push(`Đã đi ${pkg.sessionsUsed}/${pkg.totalSessions ?? 7} buổi`)
      if (item.daysRemaining !== null && item.daysRemaining >= 0) {
        parts.push(`Còn ${item.daysRemaining} ngày`)
      }
    }
  }
  return parts.length > 0 ? parts.join(' · ') : item.effectiveStatus
}
