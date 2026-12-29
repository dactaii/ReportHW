import {
  addDaysToYmd,
  addMonthsToYmd,
  formatYmdToDmy,
  getPackageCategory,
  getVnTodayDateString,
  PACKAGE_PRESETS,
  type PackageStatus
} from './checkin-constants'

export type EffectiveMemberStatus =
  | 'Đang hoạt động'
  | 'Sắp hết hạn'
  | 'Bảo lưu'
  | 'Hết buổi'
  | 'Hết hạn'
  | 'Chưa có gói'

export type PaymentMethod = 'Chuyển khoản QR' | 'Tiền mặt' | 'Trả theo đợt' | 'Khác'

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'Chuyển khoản QR',
  'Tiền mặt',
  'Trả theo đợt',
  'Khác'
] as const

export interface PackageStatusInput {
  packageType: string
  isUnlimited: boolean
  totalSessions: number | null
  sessionsUsed: number
  startDate: string
  endDate: string | null
  pauseDays?: number
  status: PackageStatus | string
  createdAt?: string | null
}

export interface ComputedMemberStatus {
  effectiveStatus: EffectiveMemberStatus
  daysRemaining: number | null
  sessionsRemaining: number | null
  isChallengeConversionCandidate: boolean
  isExpired: boolean
  isExpiringSoon: boolean
  isLowSessions: boolean
  isPaused: boolean
}

/**
 * Pure UTC calendar day difference: (toYmd - fromYmd) in days.
 * Positive if toYmd is in the future, 0 if same day, negative if in the past.
 */
export function diffCalendarDaysYmd(fromYmd: string, toYmd: string): number {
  const [y1, m1, d1] = fromYmd.split('-').map(Number)
  const [y2, m2, d2] = toYmd.split('-').map(Number)
  const t1 = Date.UTC(y1 || 2026, (m1 || 1) - 1, d1 || 1)
  const t2 = Date.UTC(y2 || 2026, (m2 || 1) - 1, d2 || 1)
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000))
}

export function isChallengePackageType(packageType?: string | null): boolean {
  return getPackageCategory(packageType) === 'challenge'
}

function isPackageCurrentlyValid(pkg: PackageStatusInput, todayUtc7: string): boolean {
  if (pkg.status === 'Bảo lưu') {
    return true
  }
  if (pkg.status !== 'Đang hoạt động') {
    return false
  }
  if (!pkg.isUnlimited && pkg.totalSessions != null && pkg.sessionsUsed >= pkg.totalSessions) {
    return false
  }
  if (pkg.endDate && pkg.endDate < todayUtc7) {
    return false
  }
  return true
}

function compareNewestPackageDesc(a: PackageStatusInput, b: PackageStatusInput): number {
  const startDiff = (b.startDate || '').localeCompare(a.startDate || '')
  if (startDiff !== 0) return startDiff

  const createdDiff = (b.createdAt || '').localeCompare(a.createdAt || '')
  if (createdDiff !== 0) return createdDiff

  // Tie-breaker: prefer 'Đang hoạt động' over 'Bảo lưu' if same startDate & createdAt
  const activeA = a.status === 'Đang hoạt động' ? 1 : 0
  const activeB = b.status === 'Đang hoạt động' ? 1 : 0
  return activeB - activeA
}

/**
 * Deterministically selects a member's primary/current package from their chronological packages:
 * 1. Prefer any currently valid 'Đang hoạt động' or 'Bảo lưu' package (newest start_date / created_at first).
 * 2. Otherwise fall back to the most recent historical package (start_date DESC, created_at DESC).
 */
export function resolvePrimaryPackage<T extends PackageStatusInput>(
  packages: readonly T[],
  todayUtc7: string = getVnTodayDateString()
): T | null {
  if (!packages || packages.length === 0) return null

  const validPackages = packages.filter((pkg) => isPackageCurrentlyValid(pkg, todayUtc7))
  if (validPackages.length > 0) {
    return [...validPackages].sort(compareNewestPackageDesc)[0] ?? null
  }

  return [...packages].sort(compareNewestPackageDesc)[0] ?? null
}

/**
 * Computes a member's effective lifecycle status from their primary package.
 * Priority rules:
 * 1. No package -> 'Chưa có gói'
 * 2. status === 'Bảo lưu' -> 'Bảo lưu'
 * 3. !isUnlimited && totalSessions != null && sessionsUsed >= totalSessions -> 'Hết buổi'
 * 4. endDate && endDate < todayUtc7 -> 'Hết hạn'
 * 5. status === 'Hết buổi' or 'Hết hạn' -> preserve respectively
 * 6. Expiring soon: (daysRemaining !== null && daysRemaining <= 7) || (sessionsRemaining !== null && sessionsRemaining <= 2) -> 'Sắp hết hạn'
 * 7. Otherwise -> 'Đang hoạt động'
 */
export function computeMemberStatus(
  primaryPackage: PackageStatusInput | null | undefined,
  todayUtc7: string = getVnTodayDateString()
): ComputedMemberStatus {
  if (!primaryPackage) {
    return {
      effectiveStatus: 'Chưa có gói',
      daysRemaining: null,
      sessionsRemaining: null,
      isChallengeConversionCandidate: false,
      isExpired: false,
      isExpiringSoon: false,
      isLowSessions: false,
      isPaused: false
    }
  }

  const isUnlimited = Boolean(primaryPackage.isUnlimited)
  const totalSessions = isUnlimited ? null : primaryPackage.totalSessions
  const sessionsUsed = Number.isFinite(primaryPackage.sessionsUsed)
    ? primaryPackage.sessionsUsed
    : 0
  const sessionsRemaining =
    isUnlimited || totalSessions == null ? null : Math.max(0, totalSessions - sessionsUsed)

  const daysRemaining = primaryPackage.endDate
    ? diffCalendarDaysYmd(todayUtc7, primaryPackage.endDate)
    : null

  const isChallengeConversionCandidate = isChallengePackageType(primaryPackage.packageType)

  if (primaryPackage.status === 'Bảo lưu') {
    return {
      effectiveStatus: 'Bảo lưu',
      daysRemaining,
      sessionsRemaining,
      isChallengeConversionCandidate,
      isExpired: false,
      isExpiringSoon: false,
      isLowSessions: false,
      isPaused: true
    }
  }

  if (!isUnlimited && totalSessions != null && sessionsUsed >= totalSessions) {
    return {
      effectiveStatus: 'Hết buổi',
      daysRemaining,
      sessionsRemaining: 0,
      isChallengeConversionCandidate,
      isExpired: true,
      isExpiringSoon: false,
      isLowSessions: false,
      isPaused: false
    }
  }

  if (primaryPackage.endDate && primaryPackage.endDate < todayUtc7) {
    return {
      effectiveStatus: 'Hết hạn',
      daysRemaining,
      sessionsRemaining,
      isChallengeConversionCandidate,
      isExpired: true,
      isExpiringSoon: false,
      isLowSessions: false,
      isPaused: false
    }
  }

  if (primaryPackage.status === 'Hết buổi') {
    return {
      effectiveStatus: 'Hết buổi',
      daysRemaining,
      sessionsRemaining,
      isChallengeConversionCandidate,
      isExpired: true,
      isExpiringSoon: false,
      isLowSessions: false,
      isPaused: false
    }
  }

  if (primaryPackage.status === 'Hết hạn') {
    return {
      effectiveStatus: 'Hết hạn',
      daysRemaining,
      sessionsRemaining,
      isChallengeConversionCandidate,
      isExpired: true,
      isExpiringSoon: false,
      isLowSessions: false,
      isPaused: false
    }
  }

  const isExpiringSoonByDate = daysRemaining !== null && daysRemaining <= 7
  const isLowSessions = sessionsRemaining !== null && sessionsRemaining <= 2

  if (isExpiringSoonByDate || isLowSessions) {
    return {
      effectiveStatus: 'Sắp hết hạn',
      daysRemaining,
      sessionsRemaining,
      isChallengeConversionCandidate,
      isExpired: false,
      isExpiringSoon: isExpiringSoonByDate,
      isLowSessions,
      isPaused: false
    }
  }

  return {
    effectiveStatus: 'Đang hoạt động',
    daysRemaining,
    sessionsRemaining,
    isChallengeConversionCandidate,
    isExpired: false,
    isExpiringSoon: false,
    isLowSessions: false,
    isPaused: false
  }
}

/**
 * Pure UTC+7-safe end date calculation for the 7 official packages.
 * Returns null for session-only packages (8/12/36 buổi) or unknown/missing startDate.
 */
export function calculatePackageEndDate(packageType: string, startDate: string): string | null {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null
  const preset = PACKAGE_PRESETS.find((p) => p.packageType === packageType)
  if (!preset) return null
  if (preset.durationMonths) {
    return addMonthsToYmd(startDate, preset.durationMonths)
  }
  if (preset.durationDays) {
    return addDaysToYmd(startDate, preset.durationDays)
  }
  return null
}

/**
 * Suggests the default start_date when renewing or upgrading a package:
 * - If currentPkg is still active, not Challenge, has endDate >= todayUtc7, and is not exhausted -> currentPkg.endDate
 * - If upgrading from Challenge, expired, exhausted, paused, or no currentPkg -> todayUtc7
 */
export function calculateRenewalStartDate(
  currentPkg: PackageStatusInput | null | undefined,
  todayUtc7: string = getVnTodayDateString()
): string {
  if (!currentPkg) return todayUtc7
  if (isChallengePackageType(currentPkg.packageType)) return todayUtc7
  if (currentPkg.status !== 'Đang hoạt động') return todayUtc7
  if (
    !currentPkg.isUnlimited &&
    currentPkg.totalSessions != null &&
    currentPkg.sessionsUsed >= currentPkg.totalSessions
  ) {
    return todayUtc7
  }
  if (currentPkg.endDate && currentPkg.endDate >= todayUtc7) {
    return currentPkg.endDate
  }
  return todayUtc7
}

/**
 * Shifts an end_date forward by addDays cleanly (YYYY-MM-DD).
 * Returns null if endDate is null/empty.
 */
export function calculatePausedEndDate(endDate: string | null | undefined, addDays: number): string | null {
  if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return endDate ?? null
  const safeDays = Math.floor(addDays)
  if (!Number.isFinite(safeDays) || safeDays <= 0) return endDate
  return addDaysToYmd(endDate, safeDays)
}

/**
 * Formats action + payment method + optional promo/user note into a clean single-line note.
 */
export function buildPackageActionNote(options: {
  actionLabel?: string
  paymentMethod?: PaymentMethod | string | null
  note?: string | null
}): string | null {
  const parts: string[] = []
  if (options.actionLabel?.trim()) parts.push(options.actionLabel.trim())
  if (options.paymentMethod?.trim()) parts.push(options.paymentMethod.trim())
  if (options.note?.trim()) parts.push(options.note.trim())
  return parts.length > 0 ? parts.join(' · ') : null
}

/**
 * Appends a dated log entry like "[30/11/2026] Bảo lưu +14 ngày: Đi công tác" to existing notes.
 */
export function appendDatedPackageNote(
  existingNotes: string | null | undefined,
  entry: string,
  todayUtc7: string = getVnTodayDateString()
): string {
  const stamped = `[${formatYmdToDmy(todayUtc7)}] ${entry.trim()}`
  const existing = existingNotes?.trim()
  if (!existing) return stamped
  return `${existing}\n${stamped}`
}
