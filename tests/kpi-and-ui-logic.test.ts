import { describe, expect, it } from 'vitest'
import type { LeadRow } from '../src/shared/types'
import {
  computeAdsSourceChartData,
  computeAppointmentBreakdown,
  computeLeadKpis,
  filterLeadRows,
  getAdsSourceFilterOptions,
  getCustomerInitials,
  getVnDatePreset
} from '../src/shared/kpi'

const mockRows: LeadRow[] = [
  {
    id: '1',
    updatedTimeIso: '2026-11-27T10:00:00+0700',
    thoiGianTuongTac: '27/11/2026 10:00',
    tenKhachHang: 'Nguyễn Văn An',
    soDienThoai: '0912345678',
    nguonAds: 'Ads Giảm Mỡ',
    adMatchMethod: 'marker',
    matchedMarker: '❤️',
    loaiTepKhach: 'Giảm cân / Đốt mỡ',
    daHenDen: 'Đã hẹn đến tập',
    chiTietLichHen: '19h tối nay',
    tomTat: 'Khách hẹn tập thử tối nay.',
    conversationLink: 'https://www.facebook.com/messages/t/1',
    labels: [],
    transcript: '',
    approved: true
  },
  {
    id: '2',
    updatedTimeIso: '2026-11-27T09:00:00+0700',
    thoiGianTuongTac: '27/11/2026 09:00',
    tenKhachHang: 'Trần Thị Bình',
    soDienThoai: '',
    nguonAds: 'Ads Giảm Mỡ',
    adMatchMethod: 'ai',
    loaiTepKhach: 'Hỏi giá / Tham khảo',
    daHenDen: 'Đang cân nhắc',
    chiTietLichHen: '',
    tomTat: 'Khách hỏi học phí gói 3 tháng.',
    conversationLink: 'https://www.facebook.com/messages/t/2',
    labels: [],
    transcript: '',
    approved: true
  },
  {
    id: '3',
    updatedTimeIso: '2026-11-27T08:30:00+0700',
    thoiGianTuongTac: '27/11/2026 08:30',
    tenKhachHang: 'Lê Hoàng Nam',
    soDienThoai: '0987654321',
    nguonAds: 'Organic / Fanpage',
    adMatchMethod: 'ai',
    loaiTepKhach: 'Lớp nhóm Kickboxing',
    daHenDen: 'Chưa hẹn',
    chiTietLichHen: '',
    tomTat: 'Khách hỏi địa chỉ phòng tập.',
    conversationLink: 'https://www.facebook.com/messages/t/3',
    labels: [],
    transcript: '',
    approved: false
  }
]

describe('KPI Summary, Chart Aggregation & Client-Side Filtering (v1.2.0)', () => {
  it('computes all 6 enterprise KPI card metrics accurately', () => {
    const kpi = computeLeadKpis(mockRows)
    expect(kpi.totalConversations).toBe(3)
    expect(kpi.withPhoneCount).toBe(2)
    expect(kpi.phoneRatePercent).toBe(67)
    expect(kpi.bookedCount).toBe(1)
    expect(kpi.bookedRatePercent).toBe(33)
    expect(kpi.consideringCount).toBe(1)
    expect(kpi.consideringRatePercent).toBe(33)
    expect(kpi.markerMatchedCount).toBe(1)
    expect(kpi.markerMatchRatePercent).toBe(33)
    expect(kpi.unbookedCount).toBe(1)
    expect(kpi.organicCount).toBe(1)
    expect(kpi.topAdsSource).toBe('Ads Giảm Mỡ')
    expect(kpi.topAdsCount).toBe(2)
  })

  it('filters by all 6 KPI quick chips, specific Nguồn Ads, and Vietnamese search query', () => {
    expect(filterLeadRows(mockRows, '', 'all')).toHaveLength(3)
    expect(filterLeadRows(mockRows, '', 'booked')).toHaveLength(1)
    expect(filterLeadRows(mockRows, '', 'considering')).toHaveLength(1)
    expect(filterLeadRows(mockRows, '', 'unbooked')).toHaveLength(1)
    expect(filterLeadRows(mockRows, '', 'has_phone')).toHaveLength(2)
    expect(filterLeadRows(mockRows, '', 'marker_matched')).toHaveLength(1)
    expect(filterLeadRows(mockRows, '3 tháng', 'all')[0].tenKhachHang).toBe('Trần Thị Bình')

    const options = getAdsSourceFilterOptions(mockRows)
    expect(options).toEqual([
      { adName: 'Ads Giảm Mỡ', count: 2, matchedMarker: '❤️' },
      { adName: 'Organic / Fanpage', count: 1, matchedMarker: undefined }
    ])
    expect(filterLeadRows(mockRows, '', 'all', 'Ads Không Tồn Tại')).toHaveLength(0)
    expect(filterLeadRows(mockRows, '', 'all', 'Ads Giảm Mỡ')).toHaveLength(2)
  })

  it('aggregates SVG gauge breakdown and stacked Ads bar chart data cleanly', () => {
    const emptyGauge = computeAppointmentBreakdown([])
    expect(emptyGauge.every((s) => s.count === 0 && s.percent === 0)).toBe(true)

    const gauge = computeAppointmentBreakdown(mockRows)
    expect(gauge.map((s) => s.count)).toEqual([1, 1, 1])
    expect(gauge.reduce((sum, s) => sum + s.percent, 0)).toBe(100)

    const bars = computeAdsSourceChartData(mockRows, 6)
    expect(bars).toHaveLength(2)
    expect(bars[0]).toMatchObject({
      adName: 'Ads Giảm Mỡ',
      matchedMarker: '❤️',
      total: 2,
      booked: 1,
      considering: 1,
      unbooked: 0,
      withPhone: 1
    })
    expect(bars[1]).toMatchObject({
      adName: 'Organic / Fanpage',
      total: 1,
      booked: 0,
      considering: 0,
      unbooked: 1,
      withPhone: 1
    })

    // Verify top-(maxBars-1) + "Nguồn khác" bucketing when exceeding maxBars
    const manySources: LeadRow[] = ['A1', 'A2', 'A3', 'A4'].map((src, i) => ({
      ...mockRows[0],
      id: `extra-${i}`,
      nguonAds: src
    }))
    const bucketed = computeAdsSourceChartData(manySources, 3)
    expect(bucketed).toHaveLength(3)
    expect(bucketed[2].isAggregatedOther).toBe(true)
    expect(bucketed[2].total).toBe(2)
  })

  it('extracts Vietnamese initials cleanly for RightLeadPanel avatars', () => {
    expect(getCustomerInitials('Nguyễn Văn An')).toBe('NA')
    expect(getCustomerInitials('Đặng Thị Ánh')).toBe('ĐÁ')
    expect(getCustomerInitials('Minh')).toBe('MI')
    expect(getCustomerInitials('   ')).toBe('KH')
  })

  it('computes UTC+7 presets accurately across midnight UTC boundaries', () => {
    // 2026-11-26T18:00:00Z == 2026-11-27 01:00:00+07:00
    const refUtc = new Date('2026-11-26T18:00:00.000Z')
    expect(getVnDatePreset('today', refUtc)).toEqual({
      startDate: '2026-11-27',
      endDate: '2026-11-27'
    })
    expect(getVnDatePreset('thisMonth', refUtc)).toEqual({
      startDate: '2026-11-01',
      endDate: '2026-11-27'
    })
  })
})
