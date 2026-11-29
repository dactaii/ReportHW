import { describe, expect, it } from 'vitest'
import { previewLegacyCsvImport } from '../src/main/core/supabase/csv-importer'

describe('Legacy Google Sheets CSV Importer (TTKH, CHECK_IN, TRIAL)', () => {
  it('deduplicates repeated Mã KH in TTKH.csv into 1 unique member + chronological packages', () => {
    const ttkhCsv = [
      'Mã KH,Họ và Tên,SĐT,Ngày sinh,Loại dịch vụ,Gói tập,Số buổi,Đã tập,Ngày bắt đầu,Ngày kết thúc,Trạng thái,HLV',
      'KH0001,Nguyễn Minh Quân,0901112222,15/05/1995,MEMBER,Challenge,,7,01/09/2026,15/09/2026,Hết buổi,HLV Việt',
      'KH0001,Nguyễn Minh Quân,,,MEMBER,3 tháng,Tự do,10,16/09/2026,16/12/2026,Đang hoạt động,HLV Việt',
      'KH0004,Trần Thị Hoa,0903334444,invalid-date,PT 1:1,12 buổi,12,4,01/10/2026,01/01/2027,Đang hoạt động,HLV Tài',
      'KH0004,Trần Thị Hoa,0903334444,,PT 1:1,36 buổi,36,0,02/01/2027,,Đang hoạt động,HLV Tài',
      'KH0009,Lê Văn Hùng,0905556666,,MEMBER,1 tháng,Không giới hạn,5,01/11/2026,01/12/2026,Đang hoạt động,HLV Thắng',
      'KH0009,Lê Văn Hùng,0905556666,,PT 1:1,8 buổi,8,2,10/11/2026,10/01/2027,Đang hoạt động,HLV My'
    ].join('\n')

    const preview = previewLegacyCsvImport({ ttkhCsv })

    expect(preview.members).toHaveLength(3)
    expect(preview.deduplicatedMemberRows).toBe(3)
    expect(preview.packages).toHaveLength(6)

    const kh0001Pkgs = preview.packages.filter((p) => p.memberCode === 'KH0001')
    expect(kh0001Pkgs).toHaveLength(2)
    expect(kh0001Pkgs[0].packageType).toBe('Challenge')
    expect(kh0001Pkgs[0].isUnlimited).toBe(false)
    expect(kh0001Pkgs[0].totalSessions).toBe(7)
    expect(kh0001Pkgs[1].packageType).toBe('3 tháng')
    expect(kh0001Pkgs[1].isUnlimited).toBe(true)
    expect(kh0001Pkgs[1].totalSessions).toBeNull()

    const kh0004 = preview.members.find((m) => m.memberCode === 'KH0004')
    expect(kh0004?.dob).toBeNull()
    expect(preview.warnings.some((w) => w.includes('KH0004'))).toBe(true)

    const kh0009Pkgs = preview.packages.filter((p) => p.memberCode === 'KH0009')
    expect(kh0009Pkgs[0].isUnlimited).toBe(true)
    expect(kh0009Pkgs[1].totalSessions).toBe(8)
  })

  it('parses CHECK_IN.csv with duplicate "HLV / Nhân Viên" header cleanly and maps time slots', () => {
    const checkinCsv = [
      'Mã Check-in,Mã KH,Họ tên,Ngày tập,Giờ đến,Nội dung,HLV / Nhân Viên,HLV / Nhân Viên,Ghi chú',
      'CI001,KH0001,Nguyễn Minh Quân,20/11/2026,06:30:00,Tập luyện hội viên,HLV Việt,Đi đúng giờ,Tập tốt',
      'CI002,KH0004,Trần Thị Hoa,21/11/2026,17:20:00,Tập PT 1:1,HLV Tài,Dời lịch,Bận họp',
      'CI003,KH0009,Lê Văn Hùng,22/11/2026,20:05:00,Tập luyện hội viên,HLV Thắng,Vắng,'
    ].join('\n')

    const preview = previewLegacyCsvImport({ checkinCsv })

    expect(preview.memberCheckins).toHaveLength(3)
    expect(preview.memberCheckins[0]).toMatchObject({
      checkinCode: 'CI001',
      memberCode: 'KH0001',
      checkinDate: '2026-11-20',
      timeSlot: '06:30 - 07:45',
      arrivalTime: '06:30',
      coachName: 'HLV Việt',
      status: 'Đi đúng giờ'
    })
    expect(preview.memberCheckins[1]).toMatchObject({
      checkinCode: 'CI002',
      timeSlot: '17:15 - 18:30',
      coachName: 'HLV Tài',
      status: 'Dời lịch'
    })
    expect(preview.memberCheckins[2]).toMatchObject({
      checkinCode: 'CI003',
      timeSlot: '20:15 - 21:30',
      coachName: 'HLV Thắng',
      status: 'Vắng'
    })
  })

  it('parses TRIAL.csv with Vietnamese diacritics, missing phones, and trial statuses', () => {
    const trialCsv = [
      'Mã Trial,Mã Booking,Tên khách hàng,SĐT,Ngày tập,Giờ đến,HLV phụ trách,Xác nhận đến,Đánh giá',
      'TR-CI001,Ads,Phạm Ngọc Ánh,0988777666,25/11/2026,18:30:00,HLV My,Đã tới,"Hào hứng, hỏi gói 3 tháng"',
      'TR-CI002,Vãng lai,Đỗ Quốc Bảo,,26/11/2026,16:00:00,HLV Khanh,Không tới,Kẹt xe'
    ].join('\n')

    const preview = previewLegacyCsvImport({ trialCsv })

    expect(preview.trialCheckins).toHaveLength(2)
    expect(preview.trialCheckins[0]).toMatchObject({
      trialCode: 'TR-CI001',
      bookingCode: 'Ads',
      customerName: 'Phạm Ngọc Ánh',
      phone: '0988777666',
      checkinDate: '2026-11-25',
      timeSlot: '18:30 - 19:45',
      arrivalTime: '18:30',
      coachName: 'HLV My',
      status: 'Đã tới',
      evaluationNote: 'Hào hứng, hỏi gói 3 tháng'
    })
    expect(preview.trialCheckins[1]).toMatchObject({
      trialCode: 'TR-CI002',
      customerName: 'Đỗ Quốc Bảo',
      phone: null,
      timeSlot: '16:00 - 17:00',
      status: 'Không tới'
    })
  })
})
