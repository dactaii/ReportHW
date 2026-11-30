import { describe, expect, it } from 'vitest'
import {
  computeCashflowSummary,
  computeDailyCashflowRows,
  computeDailyNetMap,
  formatVnd,
  inferCategoryFromDescription,
  parseVndInput
} from '@shared/cashflow-helpers'
import { canEditCashflowEntry, canImportCashflowCsv } from '@shared/rbac'
import { previewCashflowCsvImport } from '../src/main/core/supabase/cashflow-csv-importer'
import { buildCashflowCsvContent } from '../src/main/core/supabase/cashflow-service'

describe('Cashflow Helpers — Pure Calculations, Formatting & Categorization', () => {
  it('computes exact daily net map (SUM Thu - SUM Chi) for multi-entry days', () => {
    const entries = [
      { entryDate: '2026-10-01', entryType: 'Thu' as const, amount: 6_200_000, category: 'Doanh thu gói tập' },
      { entryDate: '2026-10-01', entryType: 'Chi' as const, amount: 105_000, category: 'Nước & Đồ uống' },
      { entryDate: '2026-10-01', entryType: 'Chi' as const, amount: 40_000, category: 'Giặt ủi & Vệ sinh' },
      { entryDate: '2026-10-02', entryType: 'Chi' as const, amount: 1_000_000, category: 'Hoàn tiền thử thách' },
      { entryDate: '2026-10-02', entryType: 'Chi' as const, amount: 147_791, category: 'Chi khác' },
      { entryDate: '2026-10-03', entryType: 'Thu' as const, amount: 25_000_000, category: 'Doanh thu gói tập' },
      { entryDate: '2026-10-03', entryType: 'Chi' as const, amount: 25_000_000, category: 'Tiền nhà & Phí dịch vụ' }
    ]

    const netMap = computeDailyNetMap(entries)
    expect(netMap['2026-10-01']).toBe(6_055_000)
    expect(netMap['2026-10-02']).toBe(-1_147_791)
    expect(netMap['2026-10-03']).toBe(0)

    const summary = computeCashflowSummary(entries)
    expect(summary.totalIncome).toBe(31_200_000)
    expect(summary.totalExpense).toBe(26_292_791)
    expect(summary.netCashflow).toBe(4_907_209)
    expect(summary.incomeCount).toBe(2)
    expect(summary.expenseCount).toBe(5)
    expect(summary.categoryBreakdown.expense[0].category).toBe('Tiền nhà & Phí dịch vụ')
    expect(summary.categoryBreakdown.expense[0].amount).toBe(25_000_000)

    const dailyRows = computeDailyCashflowRows(entries, 'asc')
    expect(dailyRows).toHaveLength(3)
    expect(dailyRows[0].date).toBe('2026-10-01')
    expect(dailyRows[0].netCashflow).toBe(6_055_000)
    expect(dailyRows[1].netCashflow).toBe(-1_147_791)
  })

  it('parses VND inputs accurately including thousand separators and scientific notation', () => {
    expect(parseVndInput('105000')).toBe(105_000)
    expect(parseVndInput('105.000')).toBe(105_000)
    expect(parseVndInput('105,000')).toBe(105_000)
    expect(parseVndInput('25.000.000 ₫')).toBe(25_000_000)
    expect(parseVndInput('1,000,000đ')).toBe(1_000_000)
    expect(parseVndInput('1.5e+06')).toBe(1_500_000)
    expect(parseVndInput('2.5e+07')).toBe(25_000_000)
    expect(parseVndInput('5.0537e+07')).toBe(50_537_000)
    expect(parseVndInput('')).toBeNull()
    expect(parseVndInput('abc')).toBeNull()

    expect(formatVnd(105_000)).toBe('105.000 ₫')
    expect(formatVnd(-1_147_791)).toBe('-1.147.791 ₫')
    expect(formatVnd(6_200_000, { showSign: true })).toBe('+6.200.000 ₫')
  })

  it('infers gym categories smartly from Vietnamese descriptions', () => {
    expect(inferCategoryFromDescription('Chi', 'Hoàn tiền thử thách 7 ngày - Nguyễn Văn A')).toBe(
      'Hoàn tiền thử thách'
    )
    expect(inferCategoryFromDescription('Chi', 'Giặt khăn + mua túi rác vệ sinh')).toBe(
      'Giặt ủi & Vệ sinh'
    )
    expect(inferCategoryFromDescription('Chi', 'Nhập 3 bình nước Lavie và 1 thùng Pocari')).toBe(
      'Nước & Đồ uống'
    )
    expect(inferCategoryFromDescription('Chi', 'Tiền nhà tháng 11 + phí Camera Cloud')).toBe(
      'Tiền nhà & Phí dịch vụ'
    )
    expect(inferCategoryFromDescription('Thu', 'Doanh thu gói tập 3 tháng')).toBe(
      'Doanh thu gói tập'
    )
    expect(inferCategoryFromDescription('Thu', 'Bán găng tay và băng đa quấn tay')).toBe(
      'Bán phụ kiện (Găng/Băng đa)'
    )
    expect(inferCategoryFromDescription('Thu', 'Thu quỹ bán nước suối')).toBe('Bán nước')
  })
})

describe('Cashflow CSV Importer — Format A (T9-T11) & Format B (T6-T8)', () => {
  it('parses Format A (unified T9-T11) skipping summary rows and reading scientific notation', () => {
    const csv = [
      'TỔNG THU,5.0537e+07,,,,',
      'Thực thu:,5.0537e+07,Thực chi:,2.6145e+07,DOANH THU THUẦN,2.4392e+07',
      'STT,Ngày,Nội dung,Phân loại,Số tiền,Doanh thu theo ngày,Ghi chú',
      '1,01/11/2026,Doanh thu gói tập,Thu,5.0537e+07,50537000,Chuyển khoản',
      '2,,3 bình nước Lavie,Chi,105.000,,Tiền mặt',
      '3,02/11/2026,Giặt khăn,Chi,40000,-40000,',
      '4,02/11/2026,Hoàn tiền thử thách,Chi,1.0e+06,,CK',
      '5,02/11/2026,Hoàn tiền thử thách,Chi,1.0e+06,,CK',
      ',TỔNG CỘNG,,,51682000,,'
    ].join('\n')

    const preview = previewCashflowCsvImport({
      files: [{ fileName: 'Phieu_chi_Thang_11_2026.csv', content: csv }]
    })

    expect(preview.fileReports[0].detectedFormat).toBe('unified')
    expect(preview.entries).toHaveLength(5)
    expect(preview.incomeCount).toBe(1)
    expect(preview.expenseCount).toBe(4)
    expect(preview.totalIncome).toBe(50_537_000)
    expect(preview.totalExpense).toBe(2_145_000)
    expect(preview.netCashflow).toBe(48_392_000)
    expect(preview.duplicateCount).toBe(1)

    // Inherited blank date from previous row
    expect(preview.entries[1].entryDate).toBe('2026-11-01')
    expect(preview.entries[1].category).toBe('Nước & Đồ uống')
    expect(preview.entries[3].category).toBe('Hoàn tiền thử thách')
    expect(preview.entries[4].isDuplicate).toBe(true)
  })

  it('parses Format B (legacy side-by-side T6-T8) with inherited blank dates and x1000 scaling', () => {
    const csv = [
      'STT,Ngày,Nội dung,Chi,Ghi chú,,STT,Ngày,Nội dung,Thu',
      '1,1,Giặt khăn,40,Tiền mặt,,1,1,Doanh thu ngày 1,6200',
      '2,,3 bình nước,105,,,2,,Bán găng tay,350',
      '3,2,Hoàn tiền thử thách,1000,CK,,3,2,Doanh thu ngày 2,4500',
      ',,TỔNG CHI,1145,,,,TỔNG THU,11050'
    ].join('\n')

    // First dry-run without multiplyBy1000 -> should suggest x1000
    const rawPreview = previewCashflowCsvImport({
      files: [{ fileName: 'Phieu_chi_Thang_6.csv', content: csv }],
      fallbackYear: 2026,
      fallbackMonth: 6,
      multiplyBy1000: false
    })

    expect(rawPreview.fileReports[0].detectedFormat).toBe('side-by-side')
    expect(rawPreview.suggestMultiplyBy1000).toBe(true)
    expect(rawPreview.needsFallbackMonthYear).toBe(true)
    expect(rawPreview.entries).toHaveLength(6)

    // Second dry-run with multiplyBy1000 = true
    const scaledPreview = previewCashflowCsvImport({
      files: [{ fileName: 'Phieu_chi_Thang_6.csv', content: csv }],
      fallbackYear: 2026,
      fallbackMonth: 6,
      multiplyBy1000: true
    })

    expect(scaledPreview.appliedMultiplyBy1000).toBe(true)
    expect(scaledPreview.totalExpense).toBe(1_145_000)
    expect(scaledPreview.totalIncome).toBe(11_050_000)
    expect(scaledPreview.netCashflow).toBe(9_905_000)
    // Verify inherited blank dates on both left (Chi) and right (Thu) sides
    const waterRow = scaledPreview.entries.find((e) => e.description === '3 bình nước')
    const gloveRow = scaledPreview.entries.find((e) => e.description === 'Bán găng tay')
    expect(waterRow?.entryDate).toBe('2026-06-01')
    expect(waterRow?.amount).toBe(105_000)
    expect(gloveRow?.entryDate).toBe('2026-06-01')
    expect(gloveRow?.amount).toBe(350_000)
    expect(gloveRow?.category).toBe('Bán phụ kiện (Găng/Băng đa)')
  })

  it('builds UTF-8 BOM CSV export with daily net shown once per date', () => {
    const entries = [
      {
        id: '1',
        entryDate: '2026-11-10',
        entryType: 'Thu' as const,
        description: 'Doanh thu gói tập',
        category: 'Doanh thu gói tập',
        amount: 5_000_000,
        paymentSource: 'Chuyển khoản',
        notes: null,
        createdBy: 'u1',
        createdByName: 'Lễ tân',
        updatedAt: '2026-11-10T10:00:00Z',
        createdAt: '2026-11-10T10:00:00Z'
      },
      {
        id: '2',
        entryDate: '2026-11-10',
        entryType: 'Chi' as const,
        description: 'Giặt khăn',
        category: 'Giặt ủi & Vệ sinh',
        amount: 40_000,
        paymentSource: 'Tiền mặt',
        notes: 'Quầy',
        createdBy: 'u1',
        createdByName: 'Lễ tân',
        updatedAt: '2026-11-10T11:00:00Z',
        createdAt: '2026-11-10T11:00:00Z'
      }
    ]
    const csv = buildCashflowCsvContent(entries, computeDailyNetMap(entries))
    expect(csv.startsWith('\uFEFFSTT,Ngày,Nội dung,Phân loại,Danh mục,Số tiền (VNĐ),Doanh thu theo ngày')).toBe(
      true
    )
    expect(csv).toContain('1,10/11/2026,Doanh thu gói tập,Thu,Doanh thu gói tập,5000000,4960000')
    expect(csv).toContain('2,10/11/2026,Giặt khăn,Chi,Giặt ủi & Vệ sinh,40000,,Tiền mặt,Quầy,Lễ tân')
  })
})

describe('Cashflow RBAC Helpers', () => {
  const today = '2026-11-30'
  const adminUser = { id: 'admin-1', role: 'admin' as const }
  const receptionUser = { id: 'rec-1', role: 'receptionist' as const }

  it('allows admin to edit/delete any cashflow entry regardless of date or author', () => {
    expect(
      canEditCashflowEntry(adminUser, { createdBy: 'rec-1', entryDate: '2025-01-01' }, today)
    ).toBe(true)
    expect(
      canEditCashflowEntry(adminUser, { createdBy: null, entryDate: '2024-06-01' }, today)
    ).toBe(true)
    expect(canImportCashflowCsv('admin')).toBe(true)
    expect(canImportCashflowCsv('receptionist')).toBe(false)
  })

  it('allows receptionist to edit/delete ONLY own entries from today or yesterday', () => {
    // Own entry today -> allowed
    expect(
      canEditCashflowEntry(receptionUser, { createdBy: 'rec-1', entryDate: '2026-11-30' }, today)
    ).toBe(true)
    // Own entry yesterday -> allowed
    expect(
      canEditCashflowEntry(receptionUser, { createdBy: 'rec-1', entryDate: '2026-11-29' }, today)
    ).toBe(true)
    // Own entry 2 days ago (historical) -> denied
    expect(
      canEditCashflowEntry(receptionUser, { createdBy: 'rec-1', entryDate: '2026-11-28' }, today)
    ).toBe(false)
    // Another user's entry today -> denied
    expect(
      canEditCashflowEntry(receptionUser, { createdBy: 'admin-1', entryDate: '2026-11-30' }, today)
    ).toBe(false)
    // Null createdBy -> denied
    expect(
      canEditCashflowEntry(receptionUser, { createdBy: null, entryDate: '2026-11-30' }, today)
    ).toBe(false)
  })
})
