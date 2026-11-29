import type { AppointmentStatus, LeadRow } from './types'

export type QuickFilterChip =
  | 'all'
  | 'booked'
  | 'considering'
  | 'unbooked'
  | 'has_phone'
  | 'marker_matched'

export interface LeadKpiSummary {
  totalConversations: number
  withPhoneCount: number
  bookedCount: number
  consideringCount: number
  unbookedCount: number
  markerMatchedCount: number
  organicCount: number
  phoneRatePercent: number
  bookedRatePercent: number
  consideringRatePercent: number
  markerMatchRatePercent: number
  topAdsSource: string
  topAdsCount: number
}

export interface AdsSourceFilterOption {
  adName: string
  count: number
  matchedMarker?: string
}

export interface StatusGaugeSegment {
  status: AppointmentStatus
  label: string
  count: number
  percent: number
  color: string
}

export interface AdsSourceBarItem {
  adName: string
  shortLabel: string
  matchedMarker?: string
  total: number
  booked: number
  considering: number
  unbooked: number
  withPhone: number
  isAggregatedOther?: boolean
}

function isOrganicAdsSource(source: string): boolean {
  const normalized = source.trim().toLowerCase()
  if (!normalized) return false
  return (
    normalized.includes('organic') ||
    normalized.includes('tự nhiên') ||
    normalized.includes('fanpage')
  )
}

export function computeLeadKpis(rows: LeadRow[]): LeadKpiSummary {
  const totalConversations = rows.length
  let withPhoneCount = 0
  let bookedCount = 0
  let consideringCount = 0
  let unbookedCount = 0
  let markerMatchedCount = 0
  let organicCount = 0
  const sourceCounts = new Map<string, number>()

  for (const row of rows) {
    if (row.soDienThoai.trim().length > 0) {
      withPhoneCount += 1
    }
    if (row.daHenDen === 'Đã hẹn đến tập') {
      bookedCount += 1
    } else if (row.daHenDen === 'Đang cân nhắc') {
      consideringCount += 1
    } else {
      unbookedCount += 1
    }

    if (row.adMatchMethod === 'marker') {
      markerMatchedCount += 1
    }

    const src = row.nguonAds.trim()
    if (isOrganicAdsSource(src)) {
      organicCount += 1
    }
    if (src && !src.includes('Lỗi AI')) {
      sourceCounts.set(src, (sourceCounts.get(src) ?? 0) + 1)
    }
  }

  let topAdsSource = '—'
  let topAdsCount = 0
  for (const [src, count] of sourceCounts.entries()) {
    if (count > topAdsCount) {
      topAdsSource = src
      topAdsCount = count
    }
  }

  const pct = (part: number): number =>
    totalConversations > 0 ? Math.round((part / totalConversations) * 100) : 0

  return {
    totalConversations,
    withPhoneCount,
    bookedCount,
    consideringCount,
    unbookedCount,
    markerMatchedCount,
    organicCount,
    phoneRatePercent: pct(withPhoneCount),
    bookedRatePercent: pct(bookedCount),
    consideringRatePercent: pct(consideringCount),
    markerMatchRatePercent: pct(markerMatchedCount),
    topAdsSource,
    topAdsCount
  }
}

export function computeAppointmentBreakdown(rows: LeadRow[]): StatusGaugeSegment[] {
  const total = rows.length
  let booked = 0
  let considering = 0
  let unbooked = 0

  for (const row of rows) {
    if (row.daHenDen === 'Đã hẹn đến tập') {
      booked += 1
    } else if (row.daHenDen === 'Đang cân nhắc') {
      considering += 1
    } else {
      unbooked += 1
    }
  }

  if (total === 0) {
    return [
      { status: 'Đã hẹn đến tập', label: 'Đã hẹn đến tập', count: 0, percent: 0, color: '#10B981' },
      { status: 'Đang cân nhắc', label: 'Đang cân nhắc', count: 0, percent: 0, color: '#F59E0B' },
      { status: 'Chưa hẹn', label: 'Chưa hẹn', count: 0, percent: 0, color: '#F43F5E' }
    ]
  }

  const bookedPct = Math.round((booked / total) * 100)
  const consideringPct = Math.round((considering / total) * 100)
  const unbookedPct = Math.max(0, 100 - bookedPct - consideringPct)

  return [
    {
      status: 'Đã hẹn đến tập',
      label: 'Đã hẹn đến tập',
      count: booked,
      percent: bookedPct,
      color: '#10B981'
    },
    {
      status: 'Đang cân nhắc',
      label: 'Đang cân nhắc',
      count: considering,
      percent: consideringPct,
      color: '#F59E0B'
    },
    {
      status: 'Chưa hẹn',
      label: 'Chưa hẹn',
      count: unbooked,
      percent: unbookedPct,
      color: '#F43F5E'
    }
  ]
}

function shortenAdLabel(adName: string, matchedMarker?: string): string {
  const cleaned = adName.replace(/^Ads\s+/i, '').trim() || adName.trim()
  const maxChars = matchedMarker ? 11 : 13
  const truncated =
    cleaned.length > maxChars ? `${cleaned.slice(0, maxChars - 1).trimEnd()}…` : cleaned
  return matchedMarker ? `${matchedMarker} ${truncated}` : truncated
}

export function computeAdsSourceChartData(rows: LeadRow[], maxBars = 6): AdsSourceBarItem[] {
  const map = new Map<string, AdsSourceBarItem>()

  for (const row of rows) {
    const adName = row.nguonAds.trim() || 'Chưa phân loại'
    let entry = map.get(adName)
    if (!entry) {
      entry = {
        adName,
        shortLabel: shortenAdLabel(adName, row.matchedMarker),
        matchedMarker: row.matchedMarker,
        total: 0,
        booked: 0,
        considering: 0,
        unbooked: 0,
        withPhone: 0
      }
      map.set(adName, entry)
    } else if (!entry.matchedMarker && row.matchedMarker) {
      entry.matchedMarker = row.matchedMarker
      entry.shortLabel = shortenAdLabel(adName, row.matchedMarker)
    }

    entry.total += 1
    if (row.daHenDen === 'Đã hẹn đến tập') entry.booked += 1
    else if (row.daHenDen === 'Đang cân nhắc') entry.considering += 1
    else entry.unbooked += 1

    if (row.soDienThoai.trim().length > 0) {
      entry.withPhone += 1
    }
  }

  const sorted = Array.from(map.values()).sort((a, b) => b.total - a.total)
  if (sorted.length <= maxBars || maxBars < 2) {
    return sorted
  }

  const head = sorted.slice(0, maxBars - 1)
  const tail = sorted.slice(maxBars - 1)
  const aggregated: AdsSourceBarItem = {
    adName: 'Nguồn khác',
    shortLabel: `+${tail.length} khác`,
    total: 0,
    booked: 0,
    considering: 0,
    unbooked: 0,
    withPhone: 0,
    isAggregatedOther: true
  }

  for (const item of tail) {
    aggregated.total += item.total
    aggregated.booked += item.booked
    aggregated.considering += item.considering
    aggregated.unbooked += item.unbooked
    aggregated.withPhone += item.withPhone
  }

  return [...head, aggregated]
}

export function getCustomerInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0)
  if (parts.length === 0) return 'KH'
  if (parts.length === 1) {
    return Array.from(parts[0]).slice(0, 2).join('').toUpperCase()
  }
  const firstChar = Array.from(parts[0])[0] ?? 'K'
  const lastChar = Array.from(parts[parts.length - 1])[0] ?? 'H'
  return `${firstChar}${lastChar}`.toUpperCase()
}

export function getAdsSourceFilterOptions(rows: LeadRow[]): AdsSourceFilterOption[] {
  const map = new Map<string, AdsSourceFilterOption>()
  for (const row of rows) {
    const adName = row.nguonAds.trim()
    if (!adName) continue
    const existing = map.get(adName)
    if (existing) {
      existing.count += 1
      if (!existing.matchedMarker && row.matchedMarker) {
        existing.matchedMarker = row.matchedMarker
      }
    } else {
      map.set(adName, {
        adName,
        count: 1,
        matchedMarker: row.matchedMarker
      })
    }
  }

  return Array.from(map.values()).sort((a, b) => b.count - a.count)
}

export function filterLeadRows(
  rows: LeadRow[],
  searchQuery: string,
  quickFilter: QuickFilterChip,
  adsSourceFilter = 'all'
): LeadRow[] {
  const normalizedQuery = searchQuery.trim().toLowerCase()

  return rows.filter((row) => {
    if (quickFilter === 'booked' && row.daHenDen !== 'Đã hẹn đến tập') {
      return false
    }
    if (quickFilter === 'considering' && row.daHenDen !== 'Đang cân nhắc') {
      return false
    }
    if (quickFilter === 'unbooked' && row.daHenDen !== 'Chưa hẹn') {
      return false
    }
    if (quickFilter === 'has_phone' && row.soDienThoai.trim().length === 0) {
      return false
    }
    if (quickFilter === 'marker_matched' && row.adMatchMethod !== 'marker') {
      return false
    }
    if (adsSourceFilter !== 'all' && row.nguonAds.trim() !== adsSourceFilter) {
      return false
    }

    if (!normalizedQuery) return true

    return (
      row.tenKhachHang.toLowerCase().includes(normalizedQuery) ||
      row.soDienThoai.toLowerCase().includes(normalizedQuery) ||
      row.nguonAds.toLowerCase().includes(normalizedQuery) ||
      row.loaiTepKhach.toLowerCase().includes(normalizedQuery) ||
      row.chiTietLichHen.toLowerCase().includes(normalizedQuery) ||
      row.tomTat.toLowerCase().includes(normalizedQuery)
    )
  })
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000

function formatYmd(utcShiftedDate: Date): string {
  const yyyy = utcShiftedDate.getUTCFullYear()
  const mm = String(utcShiftedDate.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(utcShiftedDate.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export function getVnDatePreset(
  preset: 'today' | 'last7days' | 'thisMonth',
  now: Date = new Date()
): { startDate: string; endDate: string } {
  const vnNow = new Date(now.getTime() + VN_OFFSET_MS)
  const endDate = formatYmd(vnNow)

  if (preset === 'today') {
    return { startDate: endDate, endDate }
  }

  if (preset === 'last7days') {
    const start = new Date(vnNow.getTime() - 6 * 24 * 60 * 60 * 1000)
    return { startDate: formatYmd(start), endDate }
  }

  const firstOfMonth = new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), 1))
  return { startDate: formatYmd(firstOfMonth), endDate }
}
