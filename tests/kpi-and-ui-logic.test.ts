import { describe, expect, it } from 'vitest'
import type { LeadRow } from '../src/shared/types'
import {
  computeLeadKpis,
  filterLeadRows,
  getAdsSourceFilterOptions,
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
    loaiTepKhach: 'Hỏi giá / Tham khảo',
    daHenDen: 'Đang cân nhắc',
    chiTietLichHen: '',
    tomTat: 'Khách hỏi học phí gói 3 tháng.',
    conversationLink: 'https://www.facebook.com/messages/t/2',
    labels: [],
    transcript: '',
    approved: true
  }
]

describe('KPI Summary & Client-Side Filtering', () => {
  it('computes 4 KPI cards accurately', () => {
    const kpi = computeLeadKpis(mockRows)
    expect(kpi.totalConversations).toBe(2)
    expect(kpi.withPhoneCount).toBe(1)
    expect(kpi.bookedCount).toBe(1)
    expect(kpi.topAdsSource).toBe('Ads Giảm Mỡ')
    expect(kpi.topAdsCount).toBe(2)
  })

  it('filters by quick chips, specific Nguồn Ads, and Vietnamese search query', () => {
    expect(filterLeadRows(mockRows, '', 'booked')).toHaveLength(1)
    expect(filterLeadRows(mockRows, '', 'has_phone')).toHaveLength(1)
    expect(filterLeadRows(mockRows, '3 tháng', 'all')[0].tenKhachHang).toBe('Trần Thị Bình')

    const options = getAdsSourceFilterOptions(mockRows)
    expect(options).toEqual([{ adName: 'Ads Giảm Mỡ', count: 2, matchedMarker: undefined }])
    expect(filterLeadRows(mockRows, '', 'all', 'Ads Không Tồn Tại')).toHaveLength(0)
    expect(filterLeadRows(mockRows, '', 'all', 'Ads Giảm Mỡ')).toHaveLength(2)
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
