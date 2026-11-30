export type InventoryCategory = 'water' | 'gear'

export type InventoryTxType = 'Bán hàng' | 'Nhập hàng' | 'Điều chỉnh'

export type InventoryPaymentMethod = 'Tiền mặt' | 'Chuyển khoản' | 'Miễn phí' | 'Khác'

export type StocktakeStatus = 'Khớp kho' | 'Thiếu hàng' | 'Thừa hàng'

export type CashDrawerVarianceStatus = 'Khớp quỹ' | 'Thừa quỹ' | 'Thiếu quỹ'

export const INVENTORY_PAYMENT_METHODS: readonly InventoryPaymentMethod[] = [
  'Tiền mặt',
  'Chuyển khoản',
  'Miễn phí',
  'Khác'
] as const

export const CASH_DRAWER_QUICK_PRESETS = [
  { label: 'Kiểm kê cuối ngày', mode: 'audit' as const },
  { label: 'Thu học phí', mode: 'in' as const },
  { label: 'Khách trả tiền mặt', mode: 'in' as const },
  { label: 'Đưa tiền cho anh Sỹ', mode: 'out' as const },
  { label: 'Chi mua bình nước', mode: 'out' as const }
] as const

export interface InventoryProductLike {
  id: string
  name: string
  category: InventoryCategory
  unitLabel: string
  importUnitLabel: string
  unitsPerCase: number
  costPrice: number
  sellPrice: number
  openingStock: number
  lowStockThreshold: number
  isActive: boolean
  displayOrder: number
}

export interface InventoryTransactionLike {
  id: string
  txDate: string
  productId: string
  txType: InventoryTxType
  quantity: number
  unitDelta: number
  unitPrice: number
  totalAmount: number
  paymentMethod: InventoryPaymentMethod
}

export interface ProductStockSummary<T extends InventoryProductLike = InventoryProductLike> {
  product: T
  importedUnits: number
  soldUnits: number
  freeUnits: number
  adjustedUnits: number
  bookStock: number
  unitCost: number
  inventoryValue: number
  isLowStock: boolean
}

export interface CategoryFinancialKpis {
  totalRevenue: number
  cashRevenue: number
  bankRevenue: number
  totalImportCost: number
  grossProfit: number
  salesCount: number
  totalUnitsSold: number
  freeUnitsCount: number
}

export interface StocktakeLike {
  bookQty: number
  actualQty: number
  diffQty: number
  status: StocktakeStatus
}

export interface StocktakeStats {
  totalDiff: number
  shortageCount: number
  surplusCount: number
  matchedCount: number
  totalChecks: number
}

export interface CashDrawerEntryLike {
  id: string
  entryDate: string
  description: string
  cashIn: number
  cashOut: number
  countedCash: number | null
  notes: string | null
  createdBy: string | null
  createdByName: string | null
  createdAt: string
  updatedAt?: string
}

export interface CashDrawerAutoRow {
  id: 'auto-water-cash' | 'auto-gear-cash'
  description: string
  cashIn: number
  bookBalance: number
}

export interface CashDrawerLedgerRow<T extends CashDrawerEntryLike = CashDrawerEntryLike> {
  entry: T
  bookBalance: number
  variance: number | null
  varianceStatus: CashDrawerVarianceStatus | null
}

export interface CashDrawerLedgerResult<T extends CashDrawerEntryLike = CashDrawerEntryLike> {
  openingBalance: number
  autoWaterCashTotal: number
  autoGearCashTotal: number
  autoSalesCashTotal: number
  totalManualCashIn: number
  totalCashOut: number
  currentBookBalance: number
  latestCountedCash: number | null
  latestVariance: number | null
  latestVarianceStatus: CashDrawerVarianceStatus | null
  autoRows: CashDrawerAutoRow[]
  rows: CashDrawerLedgerRow<T>[]
}

export interface BatchOrderItemInput {
  productId: string
  quantity: number
  unitPrice?: number
}

export interface BatchOrderLinePreview {
  productId: string
  productName: string
  quantity: number
  unitLabel: string
  unitPrice: number
  totalAmount: number
  unitDelta: number
}

export interface BatchOrderPreviewResult {
  lines: BatchOrderLinePreview[]
  totalDistinctProducts: number
  totalQuantity: number
  totalBaseUnits: number
  grandTotal: number
  summaryText: string
}

/**
 * Computes normalized quantity, signed base-unit stock delta, effective unit price,
 * and total VND amount for an inventory transaction.
 */
export function computeTransactionImpact(params: {
  unitsPerCase: number
  txType: InventoryTxType
  quantity: number
  unitPrice: number
  paymentMethod: InventoryPaymentMethod
}): {
  quantity: number
  unitDelta: number
  unitPrice: number
  totalAmount: number
  paymentMethod: InventoryPaymentMethod
} {
  const unitsPerCase = Math.max(1, Math.round(params.unitsPerCase || 1))
  const rawQty = Math.round(Number(params.quantity))
  const rawPrice = Math.max(0, Math.round(Number(params.unitPrice) || 0))

  if (params.txType === 'Điều chỉnh') {
    return {
      quantity: rawQty,
      unitDelta: rawQty,
      unitPrice: 0,
      totalAmount: 0,
      paymentMethod: 'Khác'
    }
  }

  const absQty = Math.abs(rawQty)

  if (params.txType === 'Nhập hàng') {
    return {
      quantity: absQty,
      unitDelta: absQty * unitsPerCase,
      unitPrice: rawPrice,
      totalAmount: absQty * rawPrice,
      paymentMethod: params.paymentMethod
    }
  }

  // 'Bán hàng'
  const isFree = params.paymentMethod === 'Miễn phí'
  const effectivePrice = isFree ? 0 : rawPrice
  return {
    quantity: absQty,
    unitDelta: -absQty,
    unitPrice: effectivePrice,
    totalAmount: absQty * effectivePrice,
    paymentMethod: params.paymentMethod
  }
}

/**
 * Computes real-time book stock, imported/sold/free/adjusted units, inventory value at cost,
 * and low-stock alert flag for each product in catalog order.
 */
export function computeProductStockSummaries<T extends InventoryProductLike>(
  products: readonly T[],
  transactions: readonly InventoryTransactionLike[]
): ProductStockSummary<T>[] {
  const accMap = new Map<
    string,
    { importedUnits: number; soldUnits: number; freeUnits: number; adjustedUnits: number }
  >()

  for (const product of products) {
    accMap.set(product.id, {
      importedUnits: 0,
      soldUnits: 0,
      freeUnits: 0,
      adjustedUnits: 0
    })
  }

  for (const tx of transactions) {
    const bucket = accMap.get(tx.productId)
    if (!bucket) continue

    if (tx.txType === 'Nhập hàng') {
      bucket.importedUnits += tx.unitDelta
    } else if (tx.txType === 'Bán hàng') {
      const absSold = Math.abs(tx.unitDelta)
      bucket.soldUnits += absSold
      if (tx.paymentMethod === 'Miễn phí') {
        bucket.freeUnits += absSold
      }
    } else if (tx.txType === 'Điều chỉnh') {
      bucket.adjustedUnits += tx.unitDelta
    }
  }

  return products.map((product) => {
    const bucket = accMap.get(product.id) ?? {
      importedUnits: 0,
      soldUnits: 0,
      freeUnits: 0,
      adjustedUnits: 0
    }
    const bookStock =
      product.openingStock + bucket.importedUnits - bucket.soldUnits + bucket.adjustedUnits
    const unitsPerCase = Math.max(1, product.unitsPerCase)
    const unitCost = product.costPrice / unitsPerCase
    const inventoryValue = Math.round(Math.max(0, bookStock) * unitCost)
    const isLowStock = bookStock <= product.lowStockThreshold

    return {
      product,
      importedUnits: bucket.importedUnits,
      soldUnits: bucket.soldUnits,
      freeUnits: bucket.freeUnits,
      adjustedUnits: bucket.adjustedUnits,
      bookStock,
      unitCost,
      inventoryValue,
      isLowStock
    }
  })
}

/**
 * Computes the 6 financial & volume KPIs for a product category ('water' or 'gear').
 */
export function computeCategoryKpis(
  transactions: readonly InventoryTransactionLike[],
  products: readonly InventoryProductLike[],
  category: InventoryCategory
): CategoryFinancialKpis {
  const categoryProductIds = new Set(
    products.filter((p) => p.category === category).map((p) => p.id)
  )

  let totalRevenue = 0
  let cashRevenue = 0
  let bankRevenue = 0
  let totalImportCost = 0
  let salesCount = 0
  let totalUnitsSold = 0
  let freeUnitsCount = 0

  for (const tx of transactions) {
    if (!categoryProductIds.has(tx.productId)) continue

    if (tx.txType === 'Bán hàng') {
      salesCount += 1
      const absUnits = Math.abs(tx.unitDelta)
      totalUnitsSold += absUnits
      totalRevenue += tx.totalAmount
      if (tx.paymentMethod === 'Tiền mặt') {
        cashRevenue += tx.totalAmount
      } else if (tx.paymentMethod === 'Chuyển khoản') {
        bankRevenue += tx.totalAmount
      } else if (tx.paymentMethod === 'Miễn phí') {
        freeUnitsCount += absUnits
      }
    } else if (tx.txType === 'Nhập hàng') {
      totalImportCost += tx.totalAmount
    }
  }

  return {
    totalRevenue,
    cashRevenue,
    bankRevenue,
    totalImportCost,
    grossProfit: totalRevenue - totalImportCost,
    salesCount,
    totalUnitsSold,
    freeUnitsCount
  }
}

/**
 * Computes stocktake discrepancy and status from book stock vs. physical actual count.
 */
export function computeStocktakeStatus(
  bookQty: number,
  actualQty: number
): { diffQty: number; status: StocktakeStatus } {
  const diffQty = Math.round(actualQty) - Math.round(bookQty)
  if (diffQty < 0) {
    return { diffQty, status: 'Thiếu hàng' }
  }
  if (diffQty > 0) {
    return { diffQty, status: 'Thừa hàng' }
  }
  return { diffQty: 0, status: 'Khớp kho' }
}

/**
 * Aggregates stocktake discrepancy counters (matching Kiểm_Nước_Theo_Lịch).
 */
export function computeStocktakeStats(stocktakes: readonly StocktakeLike[]): StocktakeStats {
  let totalDiff = 0
  let shortageCount = 0
  let surplusCount = 0
  let matchedCount = 0

  for (const st of stocktakes) {
    totalDiff += st.diffQty
    if (st.status === 'Thiếu hàng') {
      shortageCount += 1
    } else if (st.status === 'Thừa hàng') {
      surplusCount += 1
    } else {
      matchedCount += 1
    }
  }

  return {
    totalDiff,
    shortageCount,
    surplusCount,
    matchedCount,
    totalChecks: stocktakes.length
  }
}

export function getCashVarianceStatus(variance: number): CashDrawerVarianceStatus {
  if (variance > 0) return 'Thừa quỹ'
  if (variance < 0) return 'Thiếu quỹ'
  return 'Khớp quỹ'
}

/**
 * Computes the Cash Drawer ledger (Kiểm_Kê_Tiền_Mặt):
 * Starts from openingBalance, adds the 2 auto-synced cash sales rows (water + gear),
 * then applies manual cash-in / cash-out entries chronologically and computes physical count variance.
 */
export function computeCashDrawerLedger<T extends CashDrawerEntryLike>(
  openingBalance: number,
  autoWaterCashTotal: number,
  autoGearCashTotal: number,
  manualEntries: readonly T[]
): CashDrawerLedgerResult<T> {
  const safeOpening = Math.round(Number(openingBalance) || 0)
  const safeWaterCash = Math.max(0, Math.round(Number(autoWaterCashTotal) || 0))
  const safeGearCash = Math.max(0, Math.round(Number(autoGearCashTotal) || 0))
  const autoSalesCashTotal = safeWaterCash + safeGearCash

  const balanceAfterWater = safeOpening + safeWaterCash
  const balanceAfterGear = balanceAfterWater + safeGearCash

  const autoRows: CashDrawerAutoRow[] = [
    {
      id: 'auto-water-cash',
      description: 'Thu bán nước bằng tiền mặt (tự động từ Sổ Giao Dịch)',
      cashIn: safeWaterCash,
      bookBalance: balanceAfterWater
    },
    {
      id: 'auto-gear-cash',
      description: 'Thu bán găng tay & băng đa bằng tiền mặt (tự động)',
      cashIn: safeGearCash,
      bookBalance: balanceAfterGear
    }
  ]

  // Sort manual entries chronologically (entryDate ASC, createdAt ASC, id ASC)
  const sorted = [...manualEntries].sort((a, b) => {
    const d = a.entryDate.localeCompare(b.entryDate)
    if (d !== 0) return d
    const c = (a.createdAt || '').localeCompare(b.createdAt || '')
    if (c !== 0) return c
    return a.id.localeCompare(b.id)
  })

  let runningBalance = balanceAfterGear
  let totalManualCashIn = 0
  let totalCashOut = 0
  let latestCountedCash: number | null = null
  let latestVariance: number | null = null
  let latestVarianceStatus: CashDrawerVarianceStatus | null = null

  const rows: CashDrawerLedgerRow<T>[] = sorted.map((entry) => {
    const cashIn = Math.max(0, Math.round(Number(entry.cashIn) || 0))
    const cashOut = Math.max(0, Math.round(Number(entry.cashOut) || 0))
    totalManualCashIn += cashIn
    totalCashOut += cashOut
    runningBalance = runningBalance + cashIn - cashOut

    let variance: number | null = null
    let varianceStatus: CashDrawerVarianceStatus | null = null

    if (entry.countedCash !== null && entry.countedCash !== undefined) {
      const counted = Math.max(0, Math.round(Number(entry.countedCash)))
      variance = counted - runningBalance
      varianceStatus = getCashVarianceStatus(variance)
      latestCountedCash = counted
      latestVariance = variance
      latestVarianceStatus = varianceStatus
    }

    return {
      entry,
      bookBalance: runningBalance,
      variance,
      varianceStatus
    }
  })

  return {
    openingBalance: safeOpening,
    autoWaterCashTotal: safeWaterCash,
    autoGearCashTotal: safeGearCash,
    autoSalesCashTotal,
    totalManualCashIn,
    totalCashOut,
    currentBookBalance: runningBalance,
    latestCountedCash,
    latestVariance,
    latestVarianceStatus,
    autoRows,
    rows
  }
}

/**
 * Computes a live multi-product order preview for batch water sales or imports.
 * Ignores items with quantity <= 0 and merges duplicate productIds safely.
 */
export function computeBatchOrderPreview(
  items: readonly BatchOrderItemInput[],
  txType: 'Bán hàng' | 'Nhập hàng',
  paymentMethod: InventoryPaymentMethod,
  products: readonly InventoryProductLike[]
): BatchOrderPreviewResult {
  const productMap = new Map<string, InventoryProductLike>()
  for (const p of products) {
    productMap.set(p.id, p)
  }

  // Merge duplicate productIds while preserving first-seen order
  const merged = new Map<string, { quantity: number; unitPrice?: number }>()
  for (const item of items) {
    const qty = Math.round(Number(item.quantity) || 0)
    if (qty <= 0) continue
    if (!productMap.has(item.productId)) continue

    const prev = merged.get(item.productId)
    if (prev) {
      prev.quantity += qty
      if (item.unitPrice !== undefined) {
        prev.unitPrice = item.unitPrice
      }
    } else {
      merged.set(item.productId, {
        quantity: qty,
        unitPrice: item.unitPrice
      })
    }
  }

  const lines: BatchOrderLinePreview[] = []
  let totalQuantity = 0
  let totalBaseUnits = 0
  let grandTotal = 0

  for (const [productId, entry] of merged.entries()) {
    const product = productMap.get(productId)!
    const defaultPrice = txType === 'Nhập hàng' ? product.costPrice : product.sellPrice
    const rawUnitPrice =
      entry.unitPrice !== undefined && Number.isFinite(Number(entry.unitPrice))
        ? Math.max(0, Math.round(Number(entry.unitPrice)))
        : defaultPrice

    const impact = computeTransactionImpact({
      unitsPerCase: product.unitsPerCase,
      txType,
      quantity: entry.quantity,
      unitPrice: rawUnitPrice,
      paymentMethod
    })

    const unitLabel = txType === 'Nhập hàng' ? product.importUnitLabel : product.unitLabel
    lines.push({
      productId: product.id,
      productName: product.name,
      quantity: impact.quantity,
      unitLabel,
      unitPrice: impact.unitPrice,
      totalAmount: impact.totalAmount,
      unitDelta: impact.unitDelta
    })

    totalQuantity += impact.quantity
    totalBaseUnits += Math.abs(impact.unitDelta)
    grandTotal += impact.totalAmount
  }

  const summaryText = lines.map((l) => `${l.quantity} ${l.productName}`).join(', ')

  return {
    lines,
    totalDistinctProducts: lines.length,
    totalQuantity,
    totalBaseUnits,
    grandTotal,
    summaryText
  }
}
