import type { LeadRow } from './types'

export type QuickFilterChip = 'all' | 'booked' | 'has_phone'

export interface LeadKpiSummary {
  totalConversations: number
  withPhoneCount: number
  bookedCount: number
  topAdsSource: string
  topAdsCount: number
}

export interface AdsSourceFilterOption {
  adName: string
  count: number
  matchedMarker?: string
}

export function computeLeadKpis(rows: LeadRow[]): LeadKpiSummary {
  const totalConversations = rows.length
  let withPhoneCount = 0
  let bookedCount = 0
  const sourceCounts = new Map<string, number>()

  for (const row of rows) {
    if (row.soDienThoai.trim().length > 0) {
      withPhoneCount += 1
    }
    if (row.daHenDen === 'Đã hẹn đến tập') {
      bookedCount += 1
    }
    const src = row.nguonAds.trim()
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

  return {
    totalConversations,
    withPhoneCount,
    bookedCount,
    topAdsSource,
    topAdsCount
  }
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
    if (quickFilter === 'has_phone' && row.soDienThoai.trim().length === 0) {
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
