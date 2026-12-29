import {
  addDaysToYmd,
  addMonthsToYmd,
  computeDefaultPackageEndDate,
  PACKAGE_PRESETS
} from './checkin-constants'
import { DEFAULT_PACKAGE_PRICES } from './revenue-helpers'
import type { PackageCatalogCategory, PackagePriceRecord } from './types'

export interface SelectablePackageOption {
  id: string
  packageType: string
  label: string
  category: PackageCatalogCategory
  listedPrice: number
  isUnlimited: boolean
  totalSessions: number | null
  defaultDurationDays: number | null
  isActive: boolean
  displayOrder: number
  notes: string | null
  isArchived?: boolean
}

export function inferPackageCategory(packageType?: string | null): PackageCatalogCategory {
  const norm = (packageType ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()

  if (
    norm.includes('trial') ||
    norm.includes('hoc thu') ||
    norm.includes('tap thu') ||
    norm.includes('0d') ||
    norm.includes('mien phi')
  ) {
    return 'trial'
  }
  if (norm.includes('challenge') || norm.includes('thu thach')) {
    return 'challenge'
  }
  return 'official'
}

export function getPackageCategoryBadgeLabel(category: PackageCatalogCategory): string {
  switch (category) {
    case 'trial':
      return 'Trial'
    case 'challenge':
      return 'Challenge'
    case 'official':
      return 'Gói chính thức'
  }
}

export function buildFallbackPackagePriceRecords(): PackagePriceRecord[] {
  const now = '2026-12-01T00:00:00.000Z'
  return [
    {
      id: 'seed-Trial',
      packageType: 'Trial',
      serviceType: 'MEMBER',
      listedPrice: 0,
      totalSessions: 1,
      defaultDurationDays: 1,
      isActive: true,
      displayOrder: 0,
      category: 'trial',
      isUnlimited: false,
      notes: 'Gói tập thử miễn phí 0đ',
      updatedAt: now
    },
    ...DEFAULT_PACKAGE_PRICES.map((p) => ({
      id: `seed-${p.packageType}`,
      packageType: p.packageType,
      serviceType: p.serviceType,
      listedPrice: p.listedPrice,
      totalSessions: p.totalSessions,
      defaultDurationDays: p.defaultDurationDays,
      isActive: true,
      displayOrder: p.displayOrder,
      category: inferPackageCategory(p.packageType),
      isUnlimited: p.totalSessions === null && p.packageType !== 'Challenge',
      notes: null,
      updatedAt: now
    }))
  ]
}

export function toSelectableCatalogOptions(
  prices?: ReadonlyArray<PackagePriceRecord> | null
): SelectablePackageOption[] {
  const source = prices && prices.length > 0 ? prices : buildFallbackPackagePriceRecords()
  const active = source
    .filter((p) => p.isActive !== false)
    .slice()
    .sort((a, b) => (a.displayOrder - b.displayOrder) || a.packageType.localeCompare(b.packageType))

  if (active.length === 0) {
    return toSelectableCatalogOptions(buildFallbackPackagePriceRecords())
  }

  return active.map((p) => {
    const preset = PACKAGE_PRESETS.find((pr) => pr.packageType === p.packageType)
    const category = p.category ?? inferPackageCategory(p.packageType)
    const isUnlimited =
      p.isUnlimited !== undefined
        ? p.isUnlimited
        : preset
          ? preset.isUnlimited
          : p.totalSessions === null && category !== 'trial' && category !== 'challenge'
    const label = preset
      ? preset.label
      : category === 'trial'
        ? `${p.packageType} (Tập thử)`
        : isUnlimited
          ? `${p.packageType} (Không giới hạn)`
          : p.totalSessions
            ? `${p.packageType} (${p.totalSessions} buổi)`
            : p.packageType

    return {
      id: p.id,
      packageType: p.packageType,
      label,
      category,
      listedPrice: Math.max(0, Math.round(Number(p.listedPrice) || 0)),
      isUnlimited,
      totalSessions: isUnlimited ? null : (p.totalSessions ?? preset?.totalSessions ?? null),
      defaultDurationDays: p.defaultDurationDays ?? preset?.durationDays ?? null,
      isActive: true,
      displayOrder: p.displayOrder ?? 100,
      notes: p.notes ?? null
    }
  })
}

/**
 * Returns active paid package options (Challenge + Official), excluding 'trial'
 * packages for flows like converting a Trial guest into a paying member.
 * Falls back to all selectable options if no non-trial option remains.
 */
export function toPaidPackageCatalogOptions(
  prices?: ReadonlyArray<PackagePriceRecord> | null
): SelectablePackageOption[] {
  const all = toSelectableCatalogOptions(prices)
  const paid = all.filter((opt) => opt.category !== 'trial')
  return paid.length > 0 ? paid : all
}

/**
 * Ensures dropdowns editing an existing member's package or historical order still display archived
 * packages gracefully instead of crashing or showing blank selection.
 */
export function buildDropdownOptionsWithCurrent(
  activeOptions: ReadonlyArray<SelectablePackageOption>,
  currentPackageName?: string | null
): SelectablePackageOption[] {
  const trimmed = (currentPackageName ?? '').trim()
  if (!trimmed) return [...activeOptions]
  const exists = activeOptions.some(
    (o) => o.packageType.toLowerCase() === trimmed.toLowerCase()
  )
  if (exists) return [...activeOptions]

  return [
    ...activeOptions,
    {
      id: `archived-${trimmed}`,
      packageType: trimmed,
      label: `${trimmed} (Đã ngừng bán)`,
      category: inferPackageCategory(trimmed),
      listedPrice: 0,
      isUnlimited: true,
      totalSessions: null,
      defaultDurationDays: null,
      isActive: false,
      displayOrder: 9999,
      notes: null,
      isArchived: true
    }
  ]
}

export function computeCatalogPackageEndDate(
  pkg: Pick<SelectablePackageOption, 'packageType' | 'defaultDurationDays'>,
  startDate: string
): string {
  if (!startDate) return ''
  // Preserve exact calendar-month preset behavior (e.g., 1 tháng = +1 month)
  const presetEnd = computeDefaultPackageEndDate(pkg.packageType, startDate)
  if (presetEnd) return presetEnd

  // Check if name indicates N months (e.g. '12 tháng', '2 tháng')
  const monthMatch = pkg.packageType.trim().match(/^(\d+)\s*th[aá]ng\b/i)
  if (monthMatch && (!pkg.defaultDurationDays || pkg.defaultDurationDays === Number(monthMatch[1]) * 30)) {
    return addMonthsToYmd(startDate, Number(monthMatch[1]))
  }

  if (pkg.defaultDurationDays && pkg.defaultDurationDays > 0) {
    return addDaysToYmd(startDate, pkg.defaultDurationDays)
  }
  return ''
}
