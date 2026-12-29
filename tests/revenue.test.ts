import { describe, expect, it } from 'vitest'
import {
  buildInstallmentSchedule,
  computeChallengePerformance,
  computeFunnelStats,
  computeMonthlyRevenueStats,
  excelSerialToIsoDate,
  formatYearMonthVi,
  normalizeRevenuePackageType,
  summarizeOrderInstallments,
  toYearMonth,
  type RefundVoucherLike,
  type RevenueOrderLike
} from '@shared/revenue-helpers'
import { canAccessModule, canAccessRoute, resolveSafeModule } from '@shared/rbac'
import {
  parseRevenueMoney,
  previewRevenueCsvImport
} from '../src/main/core/supabase/revenue-csv-importer'

describe('Revenue Helpers — Normalization, Excel Dates & Monthly Analytics (v1.8.0)', () => {
  it('converts Excel serial dates accurately using 1899-12-30 UTC epoch', () => {
    expect(excelSerialToIsoDate(46325)).toBe('2026-10-30')
    expect(excelSerialToIsoDate('46350')).toBe('2026-11-24')
    expect(excelSerialToIsoDate(1995)).toBeNull() // year, not Excel serial
    expect(excelSerialToIsoDate(null)).toBeNull()
  })

  it('normalizes month labels and formats canonical YYYY-MM to Vietnamese', () => {
    expect(toYearMonth('T7/2026')).toBe('2026-07')
    expect(toYearMonth('T11/2026')).toBe('2026-11')
    expect(toYearMonth('2026-11')).toBe('2026-11')
    expect(toYearMonth('2026-11-10')).toBe('2026-11')
    expect(toYearMonth('10/11/2026')).toBe('2026-11')

    expect(formatYearMonthVi('2026-07')).toBe('T7/2026')
    expect(formatYearMonthVi('2026-11')).toBe('T11/2026')
  })

  it('normalizes uppercase and punctuated sheet package types cleanly', () => {
    expect(normalizeRevenuePackageType('3 THÁNG')).toBe('3 tháng')
    expect(normalizeRevenuePackageType('1 THÁNG.')).toBe('1 tháng')
    expect(normalizeRevenuePackageType('6 THÁNG')).toBe('6 tháng')
    expect(normalizeRevenuePackageType('CHALLENGE')).toBe('Challenge')
    expect(normalizeRevenuePackageType('8 BUỔI')).toBe('8 buổi')
    expect(normalizeRevenuePackageType('12 BUỔI MB')).toBe('12 buổi')
    expect(normalizeRevenuePackageType('36 BUỔI.')).toBe('36 buổi')
    expect(normalizeRevenuePackageType('6 BUỔI')).toBe('6 buổi')
  })

  it('computes exact T11/2026 revenue numbers matching BaoCao_DoanhThu', () => {
    // 11 orders in 2026-11 summing to exactly 31,800,000 VND
    const orders: RevenueOrderLike[] = [
      { memberCode: 'KH0101', serviceType: 'MEMBER', packageType: '6 tháng', voucherAmount: 400_000, finalAmount: 8_200_000, dataMonth: '2026-11' },
      { memberCode: 'KH0102', serviceType: 'MEMBER', packageType: '3 tháng', voucherAmount: 1_000_000, finalAmount: 6_200_000, dataMonth: '2026-11' },
      { memberCode: 'KH0103', serviceType: 'MEMBER', packageType: '12 buổi', voucherAmount: 0, finalAmount: 3_600_000, dataMonth: '2026-11', paymentPlan: 'Thanh toán 2 đợt', installment1Amount: 2_000_000, installment2Amount: 1_600_000, installment2Status: 'Chưa thu' },
      { memberCode: 'KH0104', serviceType: 'MEMBER', packageType: '8 buổi', voucherAmount: 0, finalAmount: 3_200_000, dataMonth: '2026-11' },
      { memberCode: 'KH0105', serviceType: 'MEMBER', packageType: '1 tháng', voucherAmount: 0, finalAmount: 2_000_000, dataMonth: '2026-11' },
      { memberCode: 'KH0106', serviceType: 'MEMBER', packageType: '1 tháng', voucherAmount: 0, finalAmount: 2_000_000, dataMonth: '2026-11' },
      { memberCode: 'KH0107', serviceType: 'MEMBER', packageType: '12 buổi', voucherAmount: 1_000_000, finalAmount: 2_600_000, dataMonth: '2026-11' },
      { memberCode: 'KH0108', serviceType: 'MEMBER', packageType: 'Challenge', voucherAmount: 0, finalAmount: 1_000_000, dataMonth: '2026-11', challengePassed: true, challengeBack: true, refundRewardType: 'Hoàn tiền' },
      { memberCode: 'KH0109', serviceType: 'MEMBER', packageType: 'Challenge', voucherAmount: 0, finalAmount: 1_000_000, dataMonth: '2026-11', challengePassed: true, challengeBack: true, refundRewardType: 'TESTI' },
      { memberCode: 'KH0110', serviceType: 'MEMBER', packageType: 'Challenge', voucherAmount: 0, finalAmount: 1_000_000, dataMonth: '2026-11', challengePassed: true, challengeBack: false, refundRewardType: 'VOUCHER' },
      { memberCode: 'KH0111', serviceType: 'MEMBER', packageType: 'Challenge', voucherAmount: 0, finalAmount: 1_000_000, dataMonth: '2026-11', challengePassed: false, challengeBack: false, refundRewardType: 'Không' }
    ]

    // 11 paid refunds in 2026-11 = 11,000,000 VND + 1 pending refund = 1,000,000 VND
    const refunds: RefundVoucherLike[] = [
      ...Array.from({ length: 11 }, (_, idx) => ({
        voucherCode: `PC-${String(idx + 1).padStart(3, '0')}`,
        enrollmentMonth: '2026-10',
        refundAmount: 1_000_000,
        payoutStatus: 'Đã chi' as const,
        refundMonth: '2026-11'
      })),
      {
        voucherCode: 'PC-012',
        enrollmentMonth: '2026-11',
        refundAmount: 1_000_000,
        payoutStatus: 'Chờ chi',
        refundMonth: null
      }
    ]

    const result = computeMonthlyRevenueStats(orders, refunds)
    expect(result.months).toHaveLength(1)
    const nov = result.months[0]

    expect(nov.yearMonth).toBe('2026-11')
    expect(nov.monthLabel).toBe('T11/2026')
    expect(nov.orderCount).toBe(11)
    expect(nov.challengeCount).toBe(4)
    expect(nov.totalVoucher).toBe(2_400_000)
    expect(nov.commissionRevenue).toBe(31_800_000)
    expect(nov.refundPaidCost).toBe(11_000_000)
    expect(nov.refundPendingCost).toBe(1_000_000)
    expect(nov.netRevenue).toBe(20_800_000)
    expect(nov.avgRevenuePerOrder).toBe(1_890_909)
    expect(nov.revenueSharePct).toBe(100)

    expect(result.installmentDebt.unpaidInstallmentCount).toBe(1)
    expect(result.installmentDebt.unpaidInstallmentTotal).toBe(1_600_000)
  })

  it('computes funnel conversion rates and Challenge performance accurately', () => {
    const funnel = computeFunnelStats(200, 50, 20, 8)
    expect(funnel.messToTrialPct).toBe(25)
    expect(funnel.trialToChallengePct).toBe(40)
    expect(funnel.challengeToMemberPct).toBe(40)
    expect(funnel.overallConversionPct).toBe(4)

    // Guard zero denominators
    const zeroFunnel = computeFunnelStats(0, 0, 0, 0)
    expect(zeroFunnel.messToTrialPct).toBe(0)
    expect(zeroFunnel.trialToChallengePct).toBe(0)
    expect(zeroFunnel.challengeToMemberPct).toBe(0)

    const orders: RevenueOrderLike[] = [
      { memberCode: 'KH0001', serviceType: 'MEMBER', packageType: 'Challenge', voucherAmount: 0, finalAmount: 1_000_000, dataMonth: '2026-10', challengePassed: true, challengeBack: true, refundRewardType: 'Hoàn tiền' },
      { memberCode: 'KH0002', serviceType: 'MEMBER', packageType: 'Challenge', voucherAmount: 0, finalAmount: 1_000_000, dataMonth: '2026-10', challengePassed: true, challengeBack: false, refundRewardType: 'VOUCHER' },
      { memberCode: 'KH0002', serviceType: 'MEMBER', packageType: '3 tháng', voucherAmount: 1_000_000, finalAmount: 6_200_000, dataMonth: '2026-11' },
      { memberCode: 'KH0003', serviceType: 'MEMBER', packageType: 'Challenge', voucherAmount: 0, finalAmount: 1_000_000, dataMonth: '2026-10', challengePassed: false, challengeBack: false, refundRewardType: 'Không' }
    ]

    const perf = computeChallengePerformance(orders)
    expect(perf.totalChallenges).toBe(3)
    expect(perf.passedCount).toBe(2)
    expect(perf.passRatePct).toBe(66.7)
    expect(perf.refundedCashCount).toBe(1)
    expect(perf.convertedToVoucherCount).toBe(1)
    expect(perf.upgradedToMemberCount).toBe(1)
  })

  it('builds exact multi-month installment schedules, classifies urgency, and books 100% revenue in registration month', () => {
    // 3 installments of 7,000,000 with default split -> sum MUST equal exact total
    const sched3 = buildInstallmentSchedule({
      totalAmount: 7_000_000,
      installmentCount: 3,
      firstPaidDate: '2026-12-28',
      nextDueDate: '2027-01-28',
      firstMethod: 'Chuyển khoản',
      markFirstPaid: true
    })
    expect(sched3).toHaveLength(3)
    expect(sched3[0].status).toBe('Đã thu')
    expect(sched3[1].dueDate).toBe('2027-01-28')
    expect(sched3[2].dueDate).toBe('2027-02-28')
    expect(sched3.reduce((s, i) => s + i.amount, 0)).toBe(7_000_000)

    // Custom first payment of 2,000,000 split over 3 installments -> remaining 5,000,000 (2.5M + 2.5M)
    const schedCustom = buildInstallmentSchedule({
      totalAmount: 7_000_000,
      installmentCount: 3,
      firstAmount: 2_000_000,
      firstPaidDate: '2026-12-28',
      nextDueDate: '2027-01-02',
      markFirstPaid: true
    })
    expect(schedCustom.map((i) => i.amount)).toEqual([2_000_000, 2_500_000, 2_500_000])

    // Urgency classification
    expect(
      summarizeOrderInstallments(
        { finalAmount: 7_000_000, paymentPlan: 'Trả theo đợt', installmentSchedule: schedCustom },
        '2027-01-05'
      ).urgency
    ).toBe('overdue')
    expect(
      summarizeOrderInstallments(
        { finalAmount: 7_000_000, paymentPlan: 'Trả theo đợt', installmentSchedule: schedCustom },
        '2027-01-02'
      ).urgency
    ).toBe('due_today')
    expect(
      summarizeOrderInstallments(
        { finalAmount: 7_000_000, paymentPlan: 'Trả theo đợt', installmentSchedule: schedCustom },
        '2026-12-28'
      ).urgency
    ).toBe('due_soon')
    expect(
      summarizeOrderInstallments(
        { finalAmount: 7_000_000, paymentPlan: 'Trả theo đợt', installmentSchedule: sched3 },
        '2026-12-28'
      ).urgency
    ).toBe('upcoming')
    expect(
      summarizeOrderInstallments(
        {
          finalAmount: 7_000_000,
          paymentPlan: 'Trả theo đợt',
          installmentSchedule: schedCustom.map((i) => ({ ...i, status: 'Đã thu' as const }))
        },
        '2027-01-05'
      ).urgency
    ).toBe('completed')

    // 100% revenue booked in registration month (2026-12), remaining unpaid balance in installmentDebt
    const orders: RevenueOrderLike[] = [
      {
        memberCode: 'KH0900',
        serviceType: 'MEMBER',
        packageType: '3 tháng',
        voucherAmount: 0,
        finalAmount: 7_000_000,
        dataMonth: '2026-12',
        paymentPlan: 'Trả theo đợt',
        installmentSchedule: schedCustom
      }
    ]
    const analytics = computeMonthlyRevenueStats(orders, [])
    expect(analytics.months[0].yearMonth).toBe('2026-12')
    expect(analytics.months[0].commissionRevenue).toBe(7_000_000)
    expect(analytics.months[0].netRevenue).toBe(7_000_000)
    expect(analytics.installmentDebt.unpaidInstallmentCount).toBe(1)
    expect(analytics.installmentDebt.unpaidInstallmentTotal).toBe(5_000_000)
  })
})

describe('Revenue CSV Importer — TTKH_TongHop.csv & PhieuChi_HoanTien.csv', () => {
  it('parses scientific notation and formatted VND strings', () => {
    expect(parseRevenueMoney('6.2e+06')).toBe(6_200_000)
    expect(parseRevenueMoney('1e+06')).toBe(1_000_000)
    expect(parseRevenueMoney('3.6e+06')).toBe(3_600_000)
    expect(parseRevenueMoney('7.200.000 ₫')).toBe(7_200_000)
    expect(parseRevenueMoney('8,600,000')).toBe(8_600_000)
  })

  it('imports 94 TTKH_TongHop rows, skips summary + blank FALSE template rows, and parses 2-installment debt', () => {
    const headerLines = [
      'TỔNG HỌC VIÊN,94,,2026-11-30',
      ',,,,',
      'STT,MÃ KHÁCH HÀNG,HỌ VÀ TÊN,NGÀY SINH,SĐT,DỊCH VỤ,LOẠI GÓI,CHALLENGE,GIÁ NIÊM YẾT,VOUCHER,THÀNH TIỀN,NGÀY THANH TOÁN,THÁNG DỮ LIỆU,NGÀY BẮT ĐẦU,NGÀY KẾT THÚC,BẢO LƯU,PASS,BACK,HÌNH THỨC,HLV,PHƯƠNG THỨC,TIẾN ĐỘ,TIỀN ĐỢT 1,TIỀN ĐỢT 2,HẠN ĐỢT 2,TRẠNG THÁI ĐỢT 2,GHI CHÚ'
    ]

    const dataLines: string[] = []
    for (let i = 1; i <= 94; i++) {
      const code = `KH${String(i).padStart(4, '0')}`
      if (i === 1) {
        dataLines.push(
          `1,${code},Nguyễn Văn A,1905-06-21,919424340,MEMBER,3 THÁNG,FALSE,7.2e+06,1e+06,6.2e+06,2026-11-10,T11/2026,2026-11-10,2027-02-10,0,FALSE,FALSE,,HLV Việt,Chuyển khoản,Thanh toán 2 đợt,3.2e+06,3e+06,2026-12-10,Chưa thu,MUA 2 TẶNG 2`
        )
      } else if (i === 2) {
        dataLines.push(
          `2,${code},Trần Thị B,1996,0901234567,MEMBER,CHALLENGE,TRUE,1e+06,0,1e+06,2026-07-15,T7/2026,2026-07-15,2026-07-29,0,TRUE,TRUE,Hoàn tiền,HLV Tài,Tiền mặt,Thanh toán đủ,1e+06,0,,,`
        )
      } else {
        dataLines.push(
          `${i},${code},Học viên ${i},1995,0900000001,MEMBER,12 BUỔI MB,FALSE,3.6e+06,0,3.6e+06,2026-09-01,T9/2026,2026-09-01,,0,FALSE,FALSE,,,Chuyển khoản,Thanh toán đủ,3.6e+06,0,,,`
        )
      }
    }

    // Trailing blank template rows with only FALSE booleans
    const trailingTemplateLines = [
      ',,,,,,,FALSE,,,,,,,,,FALSE,FALSE,,,,,,,,,',
      ',,,,,,,FALSE,,,,,,,,,FALSE,FALSE,,,,,,,,,',
      ',,,,,,,FALSE,,,,,,,,,FALSE,FALSE,,,,,,,,,'
    ]

    const ordersCsv = [...headerLines, ...dataLines, ...trailingTemplateLines].join('\n')

    // PhieuChi_HoanTien.csv with 21 rows + Excel serial dates + blank status + trailing summary block
    const refundHeader =
      'MÃ PHIẾU,THÁNG DỮ LIỆU,MÃ KHÁCH HÀNG,HỌ VÀ TÊN,SĐT,DỊCH VỤ,SỐ TIỀN HOÀN,HÌNH THỨC,TRẠNG THÁI CHI,NGÀY HOÀN,THÁNG HOÀN TIỀN,GHI CHÚ'
    const refundRows: string[] = []
    for (let i = 1; i <= 21; i++) {
      const code = `PC-${String(i).padStart(3, '0')}`
      if (i === 1) {
        refundRows.push(`${code},T10/2026,KH0010,Nguyễn A,0901112222,MEMBER,1e+06,Hoàn tiền,Đã chi,46325,T10/2026,CK`)
      } else if (i === 2) {
        refundRows.push(`${code},T11/2026,KH0020,Lê B,0903334444,MEMBER,1e+06,TESTI,Đã chi,46350,T11/2026,Video`)
      } else if (i === 21) {
        // Blank status -> should default to 'Chờ chi'
        refundRows.push(`${code},T11/2026,KH0080,Phạm C,0905556666,MEMBER,1000000,Hoàn tiền,,,,Chờ STK`)
      } else {
        refundRows.push(`${code},T10/2026,KH${String(i).padStart(4, '0')},HV ${i},,MEMBER,1000000,Hoàn tiền,Đã chi,2026-10-20,T10/2026,`)
      }
    }
    const trailingSummary = [
      '',
      'THÁNG,SỐ PHIẾU CHI,TỔNG TIỀN HOÀN,ĐÃ CHI,CHỜ CHI',
      'T10/2026,19,19000000,19000000,0',
      'T11/2026,2,2000000,1000000,1000000'
    ]
    const refundsCsv = [refundHeader, ...refundRows, ...trailingSummary].join('\n')

    const preview = previewRevenueCsvImport({ ordersCsv, refundsCsv })

    expect(preview.orders).toHaveLength(94)
    expect(preview.orders[0].memberCode).toBe('KH0001')
    expect(preview.orders[0].dob).toBeNull() // invalid 1905-06-21 cleared with warning
    expect(preview.orders[0].phone).toBe('0919424340')
    expect(preview.orders[0].packageType).toBe('3 tháng')
    expect(preview.orders[0].finalAmount).toBe(6_200_000)
    expect(preview.orders[0].paymentPlan).toBe('Thanh toán 2 đợt')
    expect(preview.orders[0].installment1Amount).toBe(3_200_000)
    expect(preview.orders[0].installment2Amount).toBe(3_000_000)
    expect(preview.orders[0].installment2Status).toBe('Chưa thu')
    expect(preview.orders[0].dataMonth).toBe('2026-11')

    expect(preview.orders[1].packageType).toBe('Challenge')
    expect(preview.orders[1].isChallenge).toBe(true)
    expect(preview.orders[1].challengePassed).toBe(true)
    expect(preview.orders[1].challengeBack).toBe(true)
    expect(preview.orders[1].dataMonth).toBe('2026-07')

    expect(preview.orders[2].packageType).toBe('12 buổi')

    expect(preview.refunds).toHaveLength(21)
    expect(preview.refunds[0].voucherCode).toBe('PC-001')
    expect(preview.refunds[0].refundDate).toBe('2026-10-30')
    expect(preview.refunds[1].voucherCode).toBe('PC-002')
    expect(preview.refunds[1].refundDate).toBe('2026-11-24')
    expect(preview.refunds[20].voucherCode).toBe('PC-021')
    expect(preview.refunds[20].payoutStatus).toBe('Chờ chi')

    // Warnings should mention Excel date fixes and invalid 1905 DOB
    expect(preview.warnings.some((w) => w.includes('46325') && w.includes('2026-10-30'))).toBe(true)
    expect(preview.warnings.some((w) => w.includes('46350') && w.includes('2026-11-24'))).toBe(true)
    expect(preview.warnings.some((w) => w.includes('1905-06-21'))).toBe(true)
  })
})

describe('Strict Admin-Only RBAC for Doanh thu (admin-revenue)', () => {
  it('blocks receptionist and allows admin across all RBAC helpers', () => {
    expect(canAccessRoute('receptionist', 'admin-revenue')).toBe(false)
    expect(canAccessModule('receptionist', 'admin-revenue')).toBe(false)
    expect(resolveSafeModule('receptionist', 'admin-revenue')).not.toBe('admin-revenue')

    expect(canAccessRoute('admin', 'admin-revenue')).toBe(true)
    expect(canAccessModule('admin', 'admin-revenue')).toBe(true)
    expect(resolveSafeModule('admin', 'admin-revenue')).toBe('admin-revenue')
  })
})
