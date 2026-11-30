import { describe, expect, it } from 'vitest'
import {
  computeBatchOrderPreview,
  computeCashDrawerLedger,
  computeCategoryKpis,
  computeProductStockSummaries,
  computeStocktakeStats,
  computeStocktakeStatus,
  computeTransactionImpact,
  type InventoryProductLike,
  type InventoryTransactionLike
} from '@shared/inventory-helpers'
import {
  canEditInventoryRecord,
  canImportInventoryCsv,
  canManageInventoryCatalog
} from '@shared/rbac'
import { previewInventoryCsvImport } from '../src/main/core/supabase/inventory-csv-importer'

const SAMPLE_PRODUCTS: InventoryProductLike[] = [
  {
    id: 'p-water-suoi',
    name: 'Nước suối',
    category: 'water',
    unitLabel: 'chai',
    importUnitLabel: 'thùng',
    unitsPerCase: 24,
    costPrice: 94000,
    sellPrice: 7000,
    openingStock: 29,
    lowStockThreshold: 10,
    isActive: true,
    displayOrder: 1
  },
  {
    id: 'p-water-pocari',
    name: 'Pocari',
    category: 'water',
    unitLabel: 'chai',
    importUnitLabel: 'thùng',
    unitsPerCase: 24,
    costPrice: 329000,
    sellPrice: 18000,
    openingStock: 7,
    lowStockThreshold: 6,
    isActive: true,
    displayOrder: 3
  },
  {
    id: 'p-water-revive-trang',
    name: 'Revive trắng',
    category: 'water',
    unitLabel: 'chai',
    importUnitLabel: 'thùng',
    unitsPerCase: 24,
    costPrice: 170000,
    sellPrice: 14000,
    openingStock: 23,
    lowStockThreshold: 6,
    isActive: true,
    displayOrder: 4
  },
  {
    id: 'p-gear-fighter',
    name: 'Găng Fighter',
    category: 'gear',
    unitLabel: 'cặp',
    importUnitLabel: 'cặp',
    unitsPerCase: 1,
    costPrice: 220000,
    sellPrice: 350000,
    openingStock: 8,
    lowStockThreshold: 3,
    isActive: true,
    displayOrder: 5
  }
]

describe('Inventory Domain Engine (v1.6.0)', () => {
  it('computes case-to-bottle imports, paid + free sales, adjustments, valuation, and low stock flags', () => {
    const txs: InventoryTransactionLike[] = [
      // Import 2 cases of Nước suối (+48 bottles)
      {
        id: 't1',
        txDate: '2026-11-01',
        productId: 'p-water-suoi',
        txType: 'Nhập hàng',
        quantity: 2,
        unitDelta: 48,
        unitPrice: 94000,
        totalAmount: 188000,
        paymentMethod: 'Tiền mặt'
      },
      // Sell 5 bottles cash
      {
        id: 't2',
        txDate: '2026-11-02',
        productId: 'p-water-suoi',
        txType: 'Bán hàng',
        quantity: 5,
        unitDelta: -5,
        unitPrice: 7000,
        totalAmount: 35000,
        paymentMethod: 'Tiền mặt'
      },
      // Give 2 bottles free (still deducts stock, totalAmount = 0)
      {
        id: 't3',
        txDate: '2026-11-02',
        productId: 'p-water-suoi',
        txType: 'Bán hàng',
        quantity: 2,
        unitDelta: -2,
        unitPrice: 0,
        totalAmount: 0,
        paymentMethod: 'Miễn phí'
      },
      // Admin stocktake adjustment -3 bottles
      {
        id: 't4',
        txDate: '2026-11-03',
        productId: 'p-water-suoi',
        txType: 'Điều chỉnh',
        quantity: -3,
        unitDelta: -3,
        unitPrice: 0,
        totalAmount: 0,
        paymentMethod: 'Khác'
      },
      // Sell 2 Pocari -> remaining 5 <= threshold 6 -> low stock!
      {
        id: 't5',
        txDate: '2026-11-03',
        productId: 'p-water-pocari',
        txType: 'Bán hàng',
        quantity: 2,
        unitDelta: -2,
        unitPrice: 18000,
        totalAmount: 36000,
        paymentMethod: 'Chuyển khoản'
      }
    ]

    const summaries = computeProductStockSummaries(SAMPLE_PRODUCTS, txs)
    const suoi = summaries.find((s) => s.product.id === 'p-water-suoi')!
    const pocari = summaries.find((s) => s.product.id === 'p-water-pocari')!

    // 29 + 48 - (5 + 2) - 3 = 67
    expect(suoi.importedUnits).toBe(48)
    expect(suoi.soldUnits).toBe(7)
    expect(suoi.freeUnits).toBe(2)
    expect(suoi.adjustedUnits).toBe(-3)
    expect(suoi.bookStock).toBe(67)
    expect(suoi.inventoryValue).toBe(Math.round(67 * (94000 / 24)))
    expect(suoi.isLowStock).toBe(false)

    // 7 - 2 = 5 <= 6
    expect(pocari.bookStock).toBe(5)
    expect(pocari.isLowStock).toBe(true)
    expect(pocari.inventoryValue).toBe(Math.round(5 * (329000 / 24)))
  })

  it('computes transaction impact accurately for free sales, case imports, and adjustments', () => {
    const freeSale = computeTransactionImpact({
      unitsPerCase: 24,
      txType: 'Bán hàng',
      quantity: 3,
      unitPrice: 7000,
      paymentMethod: 'Miễn phí'
    })
    expect(freeSale.unitDelta).toBe(-3)
    expect(freeSale.unitPrice).toBe(0)
    expect(freeSale.totalAmount).toBe(0)

    const waterImport = computeTransactionImpact({
      unitsPerCase: 24,
      txType: 'Nhập hàng',
      quantity: 2,
      unitPrice: 155000,
      paymentMethod: 'Tiền mặt'
    })
    expect(waterImport.unitDelta).toBe(48)
    expect(waterImport.totalAmount).toBe(310000)

    const adjustment = computeTransactionImpact({
      unitsPerCase: 24,
      txType: 'Điều chỉnh',
      quantity: -4,
      unitPrice: 7000,
      paymentMethod: 'Tiền mặt'
    })
    expect(adjustment.unitDelta).toBe(-4)
    expect(adjustment.totalAmount).toBe(0)
  })

  it('computes category financial KPIs separately for water and gear', () => {
    const txs: InventoryTransactionLike[] = [
      {
        id: 'w1',
        txDate: '2026-11-01',
        productId: 'p-water-suoi',
        txType: 'Bán hàng',
        quantity: 4,
        unitDelta: -4,
        unitPrice: 7000,
        totalAmount: 28000,
        paymentMethod: 'Tiền mặt'
      },
      {
        id: 'w2',
        txDate: '2026-11-01',
        productId: 'p-water-pocari',
        txType: 'Bán hàng',
        quantity: 2,
        unitDelta: -2,
        unitPrice: 18000,
        totalAmount: 36000,
        paymentMethod: 'Chuyển khoản'
      },
      {
        id: 'w3',
        txDate: '2026-11-01',
        productId: 'p-water-suoi',
        txType: 'Bán hàng',
        quantity: 1,
        unitDelta: -1,
        unitPrice: 0,
        totalAmount: 0,
        paymentMethod: 'Miễn phí'
      },
      {
        id: 'w4',
        txDate: '2026-11-01',
        productId: 'p-water-suoi',
        txType: 'Nhập hàng',
        quantity: 1,
        unitDelta: 24,
        unitPrice: 94000,
        totalAmount: 94000,
        paymentMethod: 'Tiền mặt'
      },
      {
        id: 'g1',
        txDate: '2026-11-02',
        productId: 'p-gear-fighter',
        txType: 'Bán hàng',
        quantity: 1,
        unitDelta: -1,
        unitPrice: 350000,
        totalAmount: 350000,
        paymentMethod: 'Chuyển khoản'
      },
      {
        id: 'g2',
        txDate: '2026-11-02',
        productId: 'p-gear-fighter',
        txType: 'Bán hàng',
        quantity: 1,
        unitDelta: -1,
        unitPrice: 220000,
        totalAmount: 220000,
        paymentMethod: 'Tiền mặt'
      }
    ]

    const waterKpis = computeCategoryKpis(txs, SAMPLE_PRODUCTS, 'water')
    expect(waterKpis.totalRevenue).toBe(64000)
    expect(waterKpis.cashRevenue).toBe(28000)
    expect(waterKpis.bankRevenue).toBe(36000)
    expect(waterKpis.totalImportCost).toBe(94000)
    expect(waterKpis.grossProfit).toBe(-30000)
    expect(waterKpis.salesCount).toBe(3)
    expect(waterKpis.totalUnitsSold).toBe(7)
    expect(waterKpis.freeUnitsCount).toBe(1)

    const gearKpis = computeCategoryKpis(txs, SAMPLE_PRODUCTS, 'gear')
    expect(gearKpis.totalRevenue).toBe(570000)
    expect(gearKpis.cashRevenue).toBe(220000)
    expect(gearKpis.bankRevenue).toBe(350000)
    expect(gearKpis.salesCount).toBe(2)
  })

  it('computes stocktake status and aggregate discrepancy counters', () => {
    const s1 = computeStocktakeStatus(20, 20)
    const s2 = computeStocktakeStatus(15, 13)
    const s3 = computeStocktakeStatus(10, 12)

    expect(s1).toEqual({ diffQty: 0, status: 'Khớp kho' })
    expect(s2).toEqual({ diffQty: -2, status: 'Thiếu hàng' })
    expect(s3).toEqual({ diffQty: 2, status: 'Thừa hàng' })

    const stats = computeStocktakeStats([
      { bookQty: 20, actualQty: 20, ...s1 },
      { bookQty: 15, actualQty: 13, ...s2 },
      { bookQty: 10, actualQty: 12, ...s3 },
      { bookQty: 10, actualQty: 7, diffQty: -3, status: 'Thiếu hàng' }
    ])

    expect(stats.totalDiff).toBe(-3)
    expect(stats.shortageCount).toBe(2)
    expect(stats.surplusCount).toBe(1)
    expect(stats.matchedCount).toBe(1)
    expect(stats.totalChecks).toBe(4)
  })

  it('computes Cash Drawer ledger with auto-linked sales, running balance, and count variance', () => {
    const ledger = computeCashDrawerLedger(100000, 250000, 350000, [
      {
        id: 'c2',
        entryDate: '2026-11-05',
        description: 'Kiểm kê cuối ngày',
        cashIn: 0,
        cashOut: 0,
        countedCash: 495000,
        notes: null,
        createdBy: 'u1',
        createdByName: 'Lễ tân',
        createdAt: '2026-11-05T14:00:00Z'
      },
      {
        id: 'c1',
        entryDate: '2026-11-04',
        description: 'Đưa tiền cho anh Sỹ',
        cashIn: 0,
        cashOut: 200000,
        countedCash: 500000,
        notes: null,
        createdBy: 'u1',
        createdByName: 'Lễ tân',
        createdAt: '2026-11-04T12:00:00Z'
      }
    ])

    // Opening 100k + Water 250k + Gear 350k = 700k
    expect(ledger.autoSalesCashTotal).toBe(600000)
    expect(ledger.autoRows[0].bookBalance).toBe(350000)
    expect(ledger.autoRows[1].bookBalance).toBe(700000)

    // Row 1 (2026-11-04): 700k - 200k = 500k, counted 500k -> variance 0 (Khớp quỹ)
    expect(ledger.rows[0].entry.id).toBe('c1')
    expect(ledger.rows[0].bookBalance).toBe(500000)
    expect(ledger.rows[0].variance).toBe(0)
    expect(ledger.rows[0].varianceStatus).toBe('Khớp quỹ')

    // Row 2 (2026-11-05): 500k, counted 495k -> variance -5000 (Thiếu quỹ)
    expect(ledger.rows[1].entry.id).toBe('c2')
    expect(ledger.rows[1].bookBalance).toBe(500000)
    expect(ledger.rows[1].variance).toBe(-5000)
    expect(ledger.rows[1].varianceStatus).toBe('Thiếu quỹ')

    expect(ledger.currentBookBalance).toBe(500000)
    expect(ledger.totalCashOut).toBe(200000)
    expect(ledger.latestCountedCash).toBe(495000)
    expect(ledger.latestVariance).toBe(-5000)
  })
})

describe('Inventory Legacy CSV Importer (v1.6.0)', () => {
  it('parses all 4 gym CSV formats and handles real-world date & blank-row quirks', () => {
    const waterTxCsv = [
      'TỔNG DOANH THU,500000,,,,',
      'Ngày,Loại GD,Tên nước,Số lượng,Đơn giá,Thành tiền,Hình thức thanh toán,Ghi chú',
      '01/11/2026,Nhập hàng,Nước suối,2,94000,188000,Tiền mặt,Nhập đầu tháng',
      ',Bán hàng,Nước suối,3,7000,21000,Tiền mặt,a Tâm',
      '02/11/2026,Bán hàng,Pocari,1,18000,0,Miễn phí,free - Sỹ'
    ].join('\n')

    const waterStocktakeCsv = [
      'BẢNG TỔNG KHO NƯỚC',
      'Ngày kiểm kê,Tên loại nước,Tồn sổ sách,Thực tế đếm,Chênh lệch,Trạng thái,Người kiểm,Ghi chú',
      '05/11/2026,Nước suối,20,18,-2,Thiếu hàng,Lễ tân,Chưa ghi sổ',
      ',Pocari,10,10,0,Khớp kho,Lễ tân,',
      'Tổng Đã Bán,100,,,,,,',
      'Giá Trị Hàng Tồn,2500000,,,,,,'
    ].join('\n')

    const gearTxCsv = [
      'QUẢN LÝ GĂNG TAY & BĂNG ĐA',
      'Ngày,Loại GD,Tên sản phẩm,Số lượng,Đơn giá,Thành tiền,Thanh toán,Ghi chú',
      '7-8/10/2026,Bán hàng,Găng Fighter,1,350k,350000,,Khách mới',
      ',Bán hàng,Băng đa Everlast,1,70k,70000,Tiền mặt,Giá vốn',
      ',Bán hàng,,,,,,'
    ].join('\n')

    const cashDrawerCsv = [
      'KIỂM KÊ TIỀN MẶT',
      'Ngày,Nội dung,Thu TM,Chi TM,Số dư,Tiền đếm thực tế,Chênh lệch,Ghi chú',
      'Tự động,Thu bán nước bằng tiền mặt (tự động),250000,0,250000,,,',
      'Tự động,Thu bán găng tay bằng tiền mặt (tự động),350000,0,600000,,,',
      '226-11-09,Đưa tiền cho anh Sỹ,0,200000,400000,400000,0,',
      '1899-12-30,Kiểm kê cuối ngày,0,0,400000,398000,-2000,Thiếu 2k'
    ].join('\n')

    const preview = previewInventoryCsvImport({
      waterTxCsv,
      waterStocktakeCsv,
      gearTxCsv,
      cashDrawerCsv
    })

    // 1. Water TX
    expect(preview.waterTransactions).toHaveLength(3)
    expect(preview.waterTransactions[0].unitDelta).toBe(48) // 2 cases * 24
    expect(preview.waterTransactions[1].txDate).toBe('2026-11-01') // inherited blank date
    expect(preview.waterTransactions[2].paymentMethod).toBe('Miễn phí')
    expect(preview.waterTransactions[2].totalAmount).toBe(0)
    expect(preview.waterTransactions[2].unitDelta).toBe(-1)

    // 2. Stocktakes (trailing summary rows ignored, blank date inherited)
    expect(preview.stocktakes).toHaveLength(2)
    expect(preview.stocktakes[0].diffQty).toBe(-2)
    expect(preview.stocktakes[0].status).toBe('Thiếu hàng')
    expect(preview.stocktakes[1].checkDate).toBe('2026-11-05')
    expect(preview.stocktakes[1].status).toBe('Khớp kho')

    // 3. Gear TX (blank template row skipped, 7-8/10/2026 normalized, 70k/350k parsed)
    expect(preview.gearTransactions).toHaveLength(2)
    expect(preview.gearTransactions[0].txDate).toBe('2026-10-07')
    expect(preview.gearTransactions[0].unitPrice).toBe(350000)
    expect(preview.gearTransactions[0].paymentMethod).toBe('Chuyển khoản')
    expect(preview.gearTransactions[1].txDate).toBe('2026-10-07')
    expect(preview.gearTransactions[1].unitPrice).toBe(70000)

    // 4. Cash Drawer (2 auto rows skipped, 226-11-09 fixed, 1899-12-30 inherited)
    expect(preview.cashDrawerEntries).toHaveLength(2)
    expect(preview.cashDrawerEntries[0].entryDate).toBe('2026-11-09')
    expect(preview.cashDrawerEntries[0].cashOut).toBe(200000)
    expect(preview.cashDrawerEntries[1].entryDate).toBe('2026-11-09')
    expect(preview.cashDrawerEntries[1].countedCash).toBe(398000)

    // Warnings should mention date normalizations
    expect(preview.warnings.some((w) => w.includes('7-8/10/2026'))).toBe(true)
    expect(preview.warnings.some((w) => w.includes('226-11-09'))).toBe(true)
    expect(preview.warnings.some((w) => w.includes('1899-12-30'))).toBe(true)
  })
})

describe('Inventory RBAC Helpers (v1.6.1 — Open Access for Active Users)', () => {
  const admin = { id: 'admin-1', role: 'admin' as const }
  const recep = { id: 'recep-1', role: 'receptionist' as const }

  it('allows both Admin and Receptionist to manage catalog and import CSV, while denying unauthenticated', () => {
    expect(canManageInventoryCatalog('admin')).toBe(true)
    expect(canManageInventoryCatalog('receptionist')).toBe(true)
    expect(canManageInventoryCatalog(null)).toBe(false)

    expect(canImportInventoryCsv('admin')).toBe(true)
    expect(canImportInventoryCsv('receptionist')).toBe(true)
    expect(canImportInventoryCsv(undefined)).toBe(false)
  })

  it('allows both Admin and Receptionist to edit/delete any inventory row (any date, owner, or Điều chỉnh)', () => {
    const today = '2026-11-30'
    expect(canEditInventoryRecord(admin, { createdBy: 'recep-1', recordDate: '2026-01-01', txType: 'Điều chỉnh' }, today)).toBe(true)
    expect(canEditInventoryRecord(recep, { createdBy: 'recep-1', recordDate: '2026-11-30', txType: 'Bán hàng' }, today)).toBe(true)
    expect(canEditInventoryRecord(recep, { createdBy: 'recep-1', recordDate: '2026-01-01', txType: 'Bán hàng' }, today)).toBe(true)
    expect(canEditInventoryRecord(recep, { createdBy: 'admin-1', recordDate: '2026-11-30', txType: 'Bán hàng' }, today)).toBe(true)
    expect(canEditInventoryRecord(recep, { createdBy: 'admin-1', recordDate: '2026-11-30', txType: 'Điều chỉnh' }, today)).toBe(true)
    expect(canEditInventoryRecord(null, { createdBy: 'admin-1', recordDate: '2026-11-30', txType: 'Bán hàng' }, today)).toBe(false)
  })
})

describe('Multi-Product Batch Order Helpers (v1.6.2)', () => {
  it('computes multi-product water sale preview (1 Nước suối + 2 Pocari + 1 Revive trắng = 57.000 ₫, -4 bottles)', () => {
    const preview = computeBatchOrderPreview(
      [
        { productId: 'p-water-suoi', quantity: 1 },
        { productId: 'p-water-pocari', quantity: 2 },
        { productId: 'p-water-revive-trang', quantity: 1 },
        { productId: 'p-gear-fighter', quantity: 0 } // ignored
      ],
      'Bán hàng',
      'Tiền mặt',
      SAMPLE_PRODUCTS
    )

    expect(preview.totalDistinctProducts).toBe(3)
    expect(preview.totalQuantity).toBe(4)
    expect(preview.totalBaseUnits).toBe(4)
    expect(preview.grandTotal).toBe(57000) // 7000 + 36000 + 14000
    expect(preview.summaryText).toBe('1 Nước suối, 2 Pocari, 1 Revive trắng')
    expect(preview.lines.map((l) => l.unitDelta)).toEqual([-1, -2, -1])
  })

  it('computes Miễn phí batch sale with 0 ₫ grand total while deducting stock accurately per product', () => {
    const preview = computeBatchOrderPreview(
      [
        { productId: 'p-water-suoi', quantity: 2 },
        { productId: 'p-water-pocari', quantity: 1 }
      ],
      'Bán hàng',
      'Miễn phí',
      SAMPLE_PRODUCTS
    )

    expect(preview.totalDistinctProducts).toBe(2)
    expect(preview.totalQuantity).toBe(3)
    expect(preview.totalBaseUnits).toBe(3)
    expect(preview.grandTotal).toBe(0)
    expect(preview.lines[0].unitPrice).toBe(0)
    expect(preview.lines[0].totalAmount).toBe(0)
    expect(preview.lines[0].unitDelta).toBe(-2)
    expect(preview.lines[1].unitDelta).toBe(-1)
  })

  it('computes multi-product Nhập hàng batch (2 thùng Nước suối + 1 thùng Pocari = +72 bottles, 517.000 ₫)', () => {
    const preview = computeBatchOrderPreview(
      [
        { productId: 'p-water-suoi', quantity: 2 },
        { productId: 'p-water-pocari', quantity: 1 }
      ],
      'Nhập hàng',
      'Chuyển khoản',
      SAMPLE_PRODUCTS
    )

    expect(preview.totalDistinctProducts).toBe(2)
    expect(preview.totalQuantity).toBe(3) // 3 cases
    expect(preview.totalBaseUnits).toBe(72) // 48 + 24 bottles
    expect(preview.grandTotal).toBe(517000) // 2*94000 + 1*329000
    expect(preview.lines[0].unitDelta).toBe(48)
    expect(preview.lines[1].unitDelta).toBe(24)
    expect(preview.lines[0].unitLabel).toBe('thùng')
  })

  it('respects custom unit price override on one item in a multi-item batch', () => {
    const preview = computeBatchOrderPreview(
      [
        { productId: 'p-water-suoi', quantity: 2, unitPrice: 90000 }, // discounted wholesale case price
        { productId: 'p-water-pocari', quantity: 1 } // default 329000
      ],
      'Nhập hàng',
      'Tiền mặt',
      SAMPLE_PRODUCTS
    )

    expect(preview.lines[0].unitPrice).toBe(90000)
    expect(preview.lines[0].totalAmount).toBe(180000)
    expect(preview.lines[1].unitPrice).toBe(329000)
    expect(preview.grandTotal).toBe(509000)
  })
})
