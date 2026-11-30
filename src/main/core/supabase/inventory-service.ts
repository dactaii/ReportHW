import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import {
  computeCashDrawerLedger,
  computeCategoryKpis,
  computeProductStockSummaries,
  computeStocktakeStats,
  computeStocktakeStatus,
  computeTransactionImpact,
  type InventoryCategory,
  type InventoryPaymentMethod,
  type InventoryTxType,
  type StocktakeStatus
} from '@shared/inventory-helpers'
import type {
  CashDrawerEntryRecord,
  CreateBatchInventoryTxInput,
  CreateBatchStocktakePayload,
  CreateCashDrawerEntryPayload,
  CreateInventoryTransactionPayload,
  InventoryExportTab,
  InventoryOverviewResult,
  InventoryProductRecord,
  InventoryTransactionRecord,
  ServiceActionResult,
  UpdateCashDrawerEntryPayload,
  UpdateInventoryProductAdminPayload,
  UpdateInventoryTransactionPayload,
  WaterStocktakeRecord
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import type { SupabaseClientManager } from './client-manager'

interface RawProductRow {
  id: string
  name: string
  category: string
  unit_label: string
  import_unit_label: string
  units_per_case: number
  cost_price: number | string
  sell_price: number | string
  opening_stock: number
  low_stock_threshold: number
  is_active: boolean
  display_order: number
  updated_at: string
  created_at: string
}

interface RawTxRow {
  id: string
  tx_date: string
  product_id: string
  tx_type: string
  quantity: number
  unit_delta: number
  unit_price: number | string
  total_amount: number | string
  payment_method: string
  notes: string | null
  created_by: string | null
  created_by_name: string | null
  updated_at: string
  created_at: string
}

interface RawStocktakeRow {
  id: string
  check_date: string
  product_id: string
  book_qty: number
  actual_qty: number
  diff_qty: number
  status: string
  checker_name: string | null
  notes: string | null
  reconciled_tx_id: string | null
  created_by: string | null
  created_by_name: string | null
  created_at: string
}

interface RawCashDrawerRow {
  id: string
  entry_date: string
  description: string
  cash_in: number | string
  cash_out: number | string
  counted_cash: number | string | null
  notes: string | null
  created_by: string | null
  created_by_name: string | null
  updated_at: string
  created_at: string
}

const PRODUCT_COLUMNS =
  'id, name, category, unit_label, import_unit_label, units_per_case, cost_price, sell_price, opening_stock, low_stock_threshold, is_active, display_order, updated_at, created_at'

const TX_COLUMNS =
  'id, tx_date, product_id, tx_type, quantity, unit_delta, unit_price, total_amount, payment_method, notes, created_by, created_by_name, updated_at, created_at'

const STOCKTAKE_COLUMNS =
  'id, check_date, product_id, book_qty, actual_qty, diff_qty, status, checker_name, notes, reconciled_tx_id, created_by, created_by_name, created_at'

const CASH_DRAWER_COLUMNS =
  'id, entry_date, description, cash_in, cash_out, counted_cash, notes, created_by, created_by_name, updated_at, created_at'

function mapProductRow(row: RawProductRow): InventoryProductRecord {
  const category: InventoryCategory = row.category === 'gear' ? 'gear' : 'water'
  return {
    id: String(row.id),
    name: String(row.name),
    category,
    unitLabel: String(row.unit_label || (category === 'gear' ? 'cặp' : 'chai')),
    importUnitLabel: String(row.import_unit_label || (category === 'gear' ? 'cặp' : 'thùng')),
    unitsPerCase: Math.max(1, Math.round(Number(row.units_per_case) || 1)),
    costPrice: Math.max(0, Math.round(Number(row.cost_price) || 0)),
    sellPrice: Math.max(0, Math.round(Number(row.sell_price) || 0)),
    openingStock: Math.round(Number(row.opening_stock) || 0),
    lowStockThreshold: Math.max(0, Math.round(Number(row.low_stock_threshold) || 0)),
    isActive: Boolean(row.is_active),
    displayOrder: Math.round(Number(row.display_order) || 0),
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function normalizeTxType(raw: string): InventoryTxType {
  if (raw === 'Nhập hàng') return 'Nhập hàng'
  if (raw === 'Điều chỉnh') return 'Điều chỉnh'
  return 'Bán hàng'
}

function normalizePaymentMethod(raw: string): InventoryPaymentMethod {
  if (raw === 'Chuyển khoản') return 'Chuyển khoản'
  if (raw === 'Miễn phí') return 'Miễn phí'
  if (raw === 'Khác') return 'Khác'
  return 'Tiền mặt'
}

function mapTxRow(
  row: RawTxRow,
  productMap: Map<string, InventoryProductRecord>
): InventoryTransactionRecord {
  const product = productMap.get(String(row.product_id))
  return {
    id: String(row.id),
    txDate: String(row.tx_date),
    productId: String(row.product_id),
    productName: product?.name ?? 'Sản phẩm',
    productCategory: product?.category ?? 'water',
    unitLabel: product?.unitLabel ?? 'chai',
    importUnitLabel: product?.importUnitLabel ?? 'thùng',
    unitsPerCase: product?.unitsPerCase ?? 1,
    txType: normalizeTxType(String(row.tx_type)),
    quantity: Math.round(Number(row.quantity) || 0),
    unitDelta: Math.round(Number(row.unit_delta) || 0),
    unitPrice: Math.max(0, Math.round(Number(row.unit_price) || 0)),
    totalAmount: Math.max(0, Math.round(Number(row.total_amount) || 0)),
    paymentMethod: normalizePaymentMethod(String(row.payment_method)),
    notes: row.notes ? String(row.notes) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function normalizeStocktakeStatus(raw: string): StocktakeStatus {
  if (raw === 'Thiếu hàng') return 'Thiếu hàng'
  if (raw === 'Thừa hàng') return 'Thừa hàng'
  return 'Khớp kho'
}

function mapStocktakeRow(
  row: RawStocktakeRow,
  productMap: Map<string, InventoryProductRecord>
): WaterStocktakeRecord {
  const product = productMap.get(String(row.product_id))
  return {
    id: String(row.id),
    checkDate: String(row.check_date),
    productId: String(row.product_id),
    productName: product?.name ?? 'Nước',
    bookQty: Math.round(Number(row.book_qty) || 0),
    actualQty: Math.max(0, Math.round(Number(row.actual_qty) || 0)),
    diffQty: Math.round(Number(row.diff_qty) || 0),
    status: normalizeStocktakeStatus(String(row.status)),
    checkerName: row.checker_name ? String(row.checker_name) : null,
    notes: row.notes ? String(row.notes) : null,
    reconciledTxId: row.reconciled_tx_id ? String(row.reconciled_tx_id) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function mapCashDrawerRow(row: RawCashDrawerRow): CashDrawerEntryRecord {
  return {
    id: String(row.id),
    entryDate: String(row.entry_date),
    description: String(row.description),
    cashIn: Math.max(0, Math.round(Number(row.cash_in) || 0)),
    cashOut: Math.max(0, Math.round(Number(row.cash_out) || 0)),
    countedCash:
      row.counted_cash === null || row.counted_cash === undefined
        ? null
        : Math.max(0, Math.round(Number(row.counted_cash) || 0)),
    notes: row.notes ? String(row.notes) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildInventoryCsvContent(
  tab: InventoryExportTab,
  overview: InventoryOverviewResult
): { content: string; rowCount: number } {
  const lines: string[] = []
  let rowCount = 0

  if (tab === 'water_tx' || tab === 'gear_tx') {
    const txs = tab === 'water_tx' ? overview.waterTransactions : overview.gearTransactions
    const headers = [
      'STT',
      'Ngày',
      'Loại GD',
      tab === 'water_tx' ? 'Tên nước' : 'Tên sản phẩm',
      'Số lượng',
      'Đơn vị',
      'Biến động kho',
      'Đơn giá (VNĐ)',
      'Thành tiền (VNĐ)',
      'Thanh toán',
      'Ghi chú',
      'Người nhập'
    ]
    lines.push(headers.map(escapeCsvCell).join(','))
    txs.forEach((tx, idx) => {
      const unitDisplay = tx.txType === 'Nhập hàng' ? tx.importUnitLabel : tx.unitLabel
      lines.push(
        [
          idx + 1,
          formatYmdToDmy(tx.txDate),
          tx.txType,
          tx.productName,
          tx.quantity,
          unitDisplay,
          tx.unitDelta,
          tx.unitPrice,
          tx.totalAmount,
          tx.paymentMethod,
          tx.notes ?? '',
          tx.createdByName ?? ''
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    })
    rowCount = txs.length
  } else if (tab === 'stocktakes') {
    const headers = [
      'STT',
      'Ngày kiểm kê',
      'Tên loại nước',
      'Tồn sổ sách (chai)',
      'Thực tế đếm (chai)',
      'Chênh lệch (chai)',
      'Trạng thái',
      'Người kiểm',
      'Ghi chú',
      'Đã điều chỉnh kho'
    ]
    lines.push(headers.map(escapeCsvCell).join(','))
    overview.stocktakes.forEach((st, idx) => {
      lines.push(
        [
          idx + 1,
          formatYmdToDmy(st.checkDate),
          st.productName,
          st.bookQty,
          st.actualQty,
          st.diffQty,
          st.status,
          st.checkerName ?? st.createdByName ?? '',
          st.notes ?? '',
          st.reconciledTxId ? 'Có' : 'Không'
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    })
    rowCount = overview.stocktakes.length
  } else {
    const headers = [
      'STT',
      'Ngày',
      'Nội dung giao dịch / Kiểm quỹ',
      'Thu TM (+)',
      'Chi TM (-)',
      'Số dư sổ sách',
      'Tiền đếm thực tế',
      'Chênh lệch',
      'Ghi chú',
      'Người nhập'
    ]
    lines.push(headers.map(escapeCsvCell).join(','))
    let stt = 1
    for (const autoRow of overview.cashDrawer.autoRows) {
      lines.push(
        [
          stt++,
          'Tự động',
          autoRow.description,
          autoRow.cashIn,
          0,
          autoRow.bookBalance,
          '',
          '',
          '',
          'Hệ thống'
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    }
    for (const row of overview.cashDrawer.rows) {
      lines.push(
        [
          stt++,
          formatYmdToDmy(row.entry.entryDate),
          row.entry.description,
          row.entry.cashIn,
          row.entry.cashOut,
          row.bookBalance,
          row.entry.countedCash ?? '',
          row.variance ?? '',
          row.entry.notes ?? '',
          row.entry.createdByName ?? ''
        ]
          .map(escapeCsvCell)
          .join(',')
      )
    }
    rowCount = overview.cashDrawer.autoRows.length + overview.cashDrawer.rows.length
  }

  return {
    content: `\uFEFF${lines.join('\r\n')}`,
    rowCount
  }
}

export interface InventoryServiceOptions {
  clientManager: SupabaseClientManager
  authService: SupabaseAuthService
  logger: RollingLogger
}

export class InventoryService {
  private readonly clientManager: SupabaseClientManager
  private readonly authService: SupabaseAuthService
  private readonly logger: RollingLogger

  constructor(options: InventoryServiceOptions) {
    this.clientManager = options.clientManager
    this.authService = options.authService
    this.logger = options.logger
  }

  private async ensureReady(): Promise<
    | { ok: true; client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>> }
    | { ok: false; offline?: boolean; errorMessage: string }
  > {
    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return {
        ok: false,
        errorMessage: 'Chưa cấu hình máy chủ Supabase. Vui lòng thiết lập trong Cài đặt.'
      }
    }

    const user = this.authService.getCurrentUser()
    if (!user) {
      return {
        ok: false,
        errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
      }
    }

    const net = await checkInternetConnectivity({ timeoutMs: 2500 })
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage:
          net.errorMessage ?? 'Không có kết nối Internet. Vui lòng kiểm tra mạng và thử lại.'
      }
    }

    return { ok: true, client }
  }

  private async fetchAllTransactions(
    client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>
  ): Promise<RawTxRow[]> {
    const pageSize = 1000
    const all: RawTxRow[] = []
    let from = 0

    while (true) {
      const { data, error } = await client
        .from('inventory_transactions')
        .select(TX_COLUMNS)
        .order('tx_date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, from + pageSize - 1)

      if (error) throw new Error(error.message)
      const rows = (data ?? []) as unknown as RawTxRow[]
      all.push(...rows)
      if (rows.length < pageSize) break
      from += pageSize
    }

    return all
  }

  async getOverview(params?: {
    dateRange?: { from?: string; to?: string }
  }): Promise<ServiceActionResult<InventoryOverviewResult>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    try {
      const [productsRes, rawTxRows, stocktakesRes, cashDrawerRes, settingsRes] = await Promise.all([
        ready.client
          .from('inventory_products')
          .select(PRODUCT_COLUMNS)
          .eq('is_active', true)
          .order('display_order', { ascending: true }),
        this.fetchAllTransactions(ready.client),
        ready.client
          .from('water_stocktakes')
          .select(STOCKTAKE_COLUMNS)
          .order('check_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(1000),
        ready.client
          .from('cash_drawer_entries')
          .select(CASH_DRAWER_COLUMNS)
          .order('entry_date', { ascending: true })
          .order('created_at', { ascending: true })
          .limit(2000),
        ready.client
          .from('inventory_settings')
          .select('key, value_num')
          .eq('key', 'cash_drawer_opening_balance')
          .maybeSingle()
      ])

      if (productsRes.error) {
        this.logger.error('Inventory', 'Lỗi tải danh mục sản phẩm', productsRes.error)
        return {
          success: false,
          errorMessage: `Không thể tải danh mục kho (hãy kiểm tra đã chạy migration_v1.6.0_inventory.sql chưa): ${productsRes.error.message}`
        }
      }
      if (stocktakesRes.error) {
        this.logger.error('Inventory', 'Lỗi tải lịch sử kiểm kê nước', stocktakesRes.error)
        return { success: false, errorMessage: `Không thể tải lịch sử kiểm kê: ${stocktakesRes.error.message}` }
      }
      if (cashDrawerRes.error) {
        this.logger.error('Inventory', 'Lỗi tải sổ kiểm kê tiền mặt', cashDrawerRes.error)
        return { success: false, errorMessage: `Không thể tải sổ tiền mặt: ${cashDrawerRes.error.message}` }
      }

      const products = ((productsRes.data ?? []) as unknown as RawProductRow[]).map(mapProductRow)
      const productMap = new Map<string, InventoryProductRecord>()
      for (const p of products) productMap.set(p.id, p)

      const allTransactions = rawTxRows.map((row) => mapTxRow(row, productMap))

      // Stock summaries are always computed across ALL historical transactions so book stock is exact
      const productSummaries = computeProductStockSummaries(products, allTransactions)

      // Optional dateRange filter for KPI & ledger view
      const fromDate = params?.dateRange?.from?.trim()
      const toDate = params?.dateRange?.to?.trim()
      const filteredTransactions = allTransactions.filter((tx) => {
        if (fromDate && tx.txDate < fromDate) return false
        if (toDate && tx.txDate > toDate) return false
        return true
      })

      const waterTransactions = filteredTransactions.filter((tx) => tx.productCategory === 'water')
      const gearTransactions = filteredTransactions.filter((tx) => tx.productCategory === 'gear')

      const waterKpis = computeCategoryKpis(filteredTransactions, products, 'water')
      const gearKpis = computeCategoryKpis(filteredTransactions, products, 'gear')

      // Cash drawer auto-linked totals always use ALL cash sales (matching the gym's cumulative sheet)
      const allWaterKpis = computeCategoryKpis(allTransactions, products, 'water')
      const allGearKpis = computeCategoryKpis(allTransactions, products, 'gear')

      const stocktakes = ((stocktakesRes.data ?? []) as unknown as RawStocktakeRow[]).map((row) =>
        mapStocktakeRow(row, productMap)
      )
      const stocktakeStats = computeStocktakeStats(stocktakes)

      const openingBalance = settingsRes.data
        ? Math.round(Number((settingsRes.data as { value_num: number | string }).value_num) || 0)
        : 0

      const cashDrawerEntries = ((cashDrawerRes.data ?? []) as unknown as RawCashDrawerRow[]).map(
        mapCashDrawerRow
      )
      const cashDrawer = computeCashDrawerLedger(
        openingBalance,
        allWaterKpis.cashRevenue,
        allGearKpis.cashRevenue,
        cashDrawerEntries
      )

      return {
        success: true,
        data: {
          products: productSummaries,
          waterTransactions,
          gearTransactions,
          waterKpis,
          gearKpis,
          stocktakes,
          stocktakeStats,
          cashDrawer
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi tải dữ liệu Kiểm kê nước', err)
      return { success: false, errorMessage: msg }
    }
  }

  async createTransaction(
    payload: CreateInventoryTransactionPayload
  ): Promise<ServiceActionResult<InventoryTransactionRecord>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    const rawQty = Math.round(Number(payload.quantity))
    if (!Number.isFinite(rawQty) || rawQty === 0) {
      return { success: false, errorMessage: 'Số lượng giao dịch phải khác 0.' }
    }
    if (payload.txType !== 'Điều chỉnh' && rawQty < 0) {
      return { success: false, errorMessage: 'Số lượng bán/nhập phải là số nguyên dương.' }
    }

    try {
      const { data: prodRaw, error: prodErr } = await ready.client
        .from('inventory_products')
        .select(PRODUCT_COLUMNS)
        .eq('id', payload.productId)
        .single()

      if (prodErr || !prodRaw) {
        return { success: false, errorMessage: 'Không tìm thấy sản phẩm tương ứng.' }
      }

      const product = mapProductRow(prodRaw as unknown as RawProductRow)
      const impact = computeTransactionImpact({
        unitsPerCase: product.unitsPerCase,
        txType: payload.txType,
        quantity: rawQty,
        unitPrice: payload.unitPrice,
        paymentMethod: payload.paymentMethod
      })

      const txDate = payload.txDate?.trim() || getVnTodayDateString()
      const notes = payload.notes?.trim() ? payload.notes.trim() : null

      const { data, error } = await ready.client
        .from('inventory_transactions')
        .insert({
          tx_date: txDate,
          product_id: product.id,
          tx_type: payload.txType,
          quantity: impact.quantity,
          unit_delta: impact.unitDelta,
          unit_price: impact.unitPrice,
          total_amount: impact.totalAmount,
          payment_method: impact.paymentMethod,
          notes,
          created_by: currentUser.id,
          created_by_name: currentUser.fullName ?? currentUser.email ?? 'Nhân sự'
        })
        .select(TX_COLUMNS)
        .single()

      if (error || !data) {
        this.logger.error('Inventory', 'Lỗi tạo giao dịch kho', error)
        return {
          success: false,
          errorMessage: `Không thể lưu giao dịch: ${error?.message ?? 'Lỗi không xác định'}`
        }
      }

      const productMap = new Map([[product.id, product]])
      const record = mapTxRow(data as unknown as RawTxRow, productMap)
      this.logger.info(
        'Inventory',
        `Đã lưu ${record.txType} ${record.productName} (SL: ${record.quantity}, delta: ${record.unitDelta}, ${record.totalAmount}đ).`
      )
      return { success: true, data: record }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi tạo giao dịch kho', err)
      return { success: false, errorMessage: msg }
    }
  }

  async createBatchTransactions(
    input: CreateBatchInventoryTxInput
  ): Promise<ServiceActionResult<InventoryTransactionRecord[]>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    if (input.txType !== 'Bán hàng' && input.txType !== 'Nhập hàng') {
      return { success: false, errorMessage: 'Loại giao dịch không hợp lệ.' }
    }

    // Merge duplicate productIds and keep only positive integer quantities
    const mergedItems = new Map<string, { quantity: number; unitPrice?: number }>()
    for (const item of input.items ?? []) {
      const qty = Math.round(Number(item.quantity) || 0)
      if (qty <= 0 || !item.productId) continue
      const prev = mergedItems.get(item.productId)
      if (prev) {
        prev.quantity += qty
        if (item.unitPrice !== undefined) prev.unitPrice = item.unitPrice
      } else {
        mergedItems.set(item.productId, { quantity: qty, unitPrice: item.unitPrice })
      }
    }

    if (mergedItems.size === 0) {
      return { success: false, errorMessage: 'Vui lòng chọn ít nhất 1 sản phẩm có số lượng > 0.' }
    }

    try {
      const productIds = Array.from(mergedItems.keys())
      const { data: prodsRaw, error: prodErr } = await ready.client
        .from('inventory_products')
        .select(PRODUCT_COLUMNS)
        .in('id', productIds)

      if (prodErr || !prodsRaw || prodsRaw.length === 0) {
        return { success: false, errorMessage: 'Không tìm thấy sản phẩm tương ứng trong danh mục kho.' }
      }

      const productMap = new Map<string, InventoryProductRecord>()
      for (const raw of prodsRaw as unknown as RawProductRow[]) {
        const mapped = mapProductRow(raw)
        productMap.set(mapped.id, mapped)
      }

      const txDate = input.txDate?.trim() || getVnTodayDateString()
      const notes = input.notes?.trim() ? input.notes.trim() : null
      const createdByName = currentUser.fullName ?? currentUser.email ?? 'Nhân sự'

      const insertRows: Array<Record<string, unknown>> = []
      for (const [productId, entry] of mergedItems.entries()) {
        const product = productMap.get(productId)
        if (!product) {
          return { success: false, errorMessage: 'Một sản phẩm trong đơn không còn tồn tại trong kho.' }
        }

        const defaultPrice = input.txType === 'Nhập hàng' ? product.costPrice : product.sellPrice
        const rawUnitPrice =
          entry.unitPrice !== undefined && Number.isFinite(Number(entry.unitPrice))
            ? Math.max(0, Math.round(Number(entry.unitPrice)))
            : defaultPrice

        const impact = computeTransactionImpact({
          unitsPerCase: product.unitsPerCase,
          txType: input.txType,
          quantity: entry.quantity,
          unitPrice: rawUnitPrice,
          paymentMethod: input.paymentMethod
        })

        insertRows.push({
          tx_date: txDate,
          product_id: product.id,
          tx_type: input.txType,
          quantity: impact.quantity,
          unit_delta: impact.unitDelta,
          unit_price: impact.unitPrice,
          total_amount: impact.totalAmount,
          payment_method: impact.paymentMethod,
          notes,
          created_by: currentUser.id,
          created_by_name: createdByName
        })
      }

      // Single atomic batch insert
      const { data, error } = await ready.client
        .from('inventory_transactions')
        .insert(insertRows)
        .select(TX_COLUMNS)

      if (error || !data) {
        this.logger.error('Inventory', 'Lỗi lưu đơn nhiều sản phẩm', error)
        return {
          success: false,
          errorMessage: `Không thể lưu đơn hàng: ${error?.message ?? 'Lỗi không xác định'}`
        }
      }

      const records = (data as unknown as RawTxRow[]).map((row) => mapTxRow(row, productMap))
      const grandTotal = records.reduce((sum, r) => sum + r.totalAmount, 0)
      this.logger.info(
        'Inventory',
        `Đã lưu đơn ${input.txType} (${records.length} loại, tổng ${grandTotal}đ, ngày ${txDate}).`
      )
      return { success: true, data: records }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi lưu đơn nhiều sản phẩm', err)
      return { success: false, errorMessage: msg }
    }
  }

  async updateTransaction(
    id: string,
    patch: UpdateInventoryTransactionPayload
  ): Promise<ServiceActionResult<InventoryTransactionRecord>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    try {
      const { data: existingRaw, error: fetchErr } = await ready.client
        .from('inventory_transactions')
        .select(TX_COLUMNS)
        .eq('id', id)
        .single()

      if (fetchErr || !existingRaw) {
        return { success: false, errorMessage: 'Không tìm thấy giao dịch cần cập nhật.' }
      }

      const existingRow = existingRaw as unknown as RawTxRow
      const nextTxDate = patch.txDate?.trim() || String(existingRow.tx_date)
      const nextTxType = patch.txType ?? normalizeTxType(String(existingRow.tx_type))
      const nextProductId = patch.productId ?? String(existingRow.product_id)
      const { data: prodRaw, error: prodErr } = await ready.client
        .from('inventory_products')
        .select(PRODUCT_COLUMNS)
        .eq('id', nextProductId)
        .single()

      if (prodErr || !prodRaw) {
        return { success: false, errorMessage: 'Không tìm thấy sản phẩm tương ứng.' }
      }

      const product = mapProductRow(prodRaw as unknown as RawProductRow)
      const nextQty = patch.quantity !== undefined ? Math.round(Number(patch.quantity)) : Number(existingRow.quantity)
      if (!Number.isFinite(nextQty) || nextQty === 0) {
        return { success: false, errorMessage: 'Số lượng giao dịch phải khác 0.' }
      }

      const nextPrice =
        patch.unitPrice !== undefined ? Number(patch.unitPrice) : Number(existingRow.unit_price)
      const nextPayment =
        patch.paymentMethod ?? normalizePaymentMethod(String(existingRow.payment_method))

      const impact = computeTransactionImpact({
        unitsPerCase: product.unitsPerCase,
        txType: nextTxType,
        quantity: nextQty,
        unitPrice: nextPrice,
        paymentMethod: nextPayment
      })

      const updateBody: Record<string, unknown> = {
        tx_date: nextTxDate,
        product_id: product.id,
        tx_type: nextTxType,
        quantity: impact.quantity,
        unit_delta: impact.unitDelta,
        unit_price: impact.unitPrice,
        total_amount: impact.totalAmount,
        payment_method: impact.paymentMethod
      }
      if (patch.notes !== undefined) {
        updateBody.notes = patch.notes?.trim() ? patch.notes.trim() : null
      }

      const { data, error } = await ready.client
        .from('inventory_transactions')
        .update(updateBody)
        .eq('id', id)
        .select(TX_COLUMNS)
        .single()

      if (error || !data) {
        this.logger.error('Inventory', 'Lỗi cập nhật giao dịch kho', error)
        return {
          success: false,
          errorMessage: `Không thể cập nhật giao dịch: ${error?.message ?? 'Lỗi RLS'}`
        }
      }

      const productMap = new Map([[product.id, product]])
      return { success: true, data: mapTxRow(data as unknown as RawTxRow, productMap) }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi cập nhật giao dịch kho', err)
      return { success: false, errorMessage: msg }
    }
  }

  async deleteTransaction(id: string): Promise<ServiceActionResult> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    try {
      const { data: existingRaw, error: fetchErr } = await ready.client
        .from('inventory_transactions')
        .select(TX_COLUMNS)
        .eq('id', id)
        .single()

      if (fetchErr || !existingRaw) {
        return { success: false, errorMessage: 'Không tìm thấy giao dịch cần xóa.' }
      }

      const { error } = await ready.client.from('inventory_transactions').delete().eq('id', id)
      if (error) {
        this.logger.error('Inventory', 'Lỗi xóa giao dịch kho', error)
        return { success: false, errorMessage: `Không thể xóa giao dịch: ${error.message}` }
      }

      this.logger.info('Inventory', `Đã xóa giao dịch kho id=${id}.`)
      return { success: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi xóa giao dịch kho', err)
      return { success: false, errorMessage: msg }
    }
  }

  async createBatchStocktake(
    payload: CreateBatchStocktakePayload
  ): Promise<ServiceActionResult<WaterStocktakeRecord[]>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    if (!payload.items || payload.items.length === 0) {
      return { success: false, errorMessage: 'Vui lòng nhập số lượng thực tế ít nhất 1 loại nước.' }
    }

    const applyAdjustment = Boolean(payload.applyBookAdjustment)

    try {
      // Load fresh products and transactions to snapshot accurate book_qty at check time
      const [productsRes, rawTxRows] = await Promise.all([
        ready.client
          .from('inventory_products')
          .select(PRODUCT_COLUMNS)
          .eq('is_active', true)
          .order('display_order', { ascending: true }),
        this.fetchAllTransactions(ready.client)
      ])

      if (productsRes.error) {
        return { success: false, errorMessage: `Không thể tải danh mục nước: ${productsRes.error.message}` }
      }

      const products = ((productsRes.data ?? []) as unknown as RawProductRow[]).map(mapProductRow)
      const productMap = new Map<string, InventoryProductRecord>()
      for (const p of products) productMap.set(p.id, p)

      const allTransactions = rawTxRows.map((row) => mapTxRow(row, productMap))
      const summaries = computeProductStockSummaries(products, allTransactions)
      const bookStockByProduct = new Map<string, number>()
      for (const s of summaries) {
        bookStockByProduct.set(s.product.id, s.bookStock)
      }

      const checkDate = payload.checkDate?.trim() || getVnTodayDateString()
      const checkerName =
        payload.checkerName?.trim() || currentUser.fullName || currentUser.email || 'Nhân sự'
      const createdRecords: WaterStocktakeRecord[] = []

      for (const item of payload.items) {
        const product = productMap.get(item.productId)
        if (!product) continue

        const bookQty = bookStockByProduct.get(product.id) ?? product.openingStock
        const actualQty = Math.max(0, Math.round(Number(item.actualQty) || 0))
        const { diffQty, status } = computeStocktakeStatus(bookQty, actualQty)
        const itemNotes = item.notes?.trim() ? item.notes.trim() : null

        let reconciledTxId: string | null = null
        if (applyAdjustment && diffQty !== 0) {
          const { data: adjTx, error: adjErr } = await ready.client
            .from('inventory_transactions')
            .insert({
              tx_date: checkDate,
              product_id: product.id,
              tx_type: 'Điều chỉnh',
              quantity: diffQty,
              unit_delta: diffQty,
              unit_price: 0,
              total_amount: 0,
              payment_method: 'Khác',
              notes: itemNotes
                ? `Điều chỉnh kiểm kho (${formatYmdToDmy(checkDate)}): ${itemNotes}`
                : `Điều chỉnh tự động theo kiểm kho ngày ${formatYmdToDmy(checkDate)}`,
              created_by: currentUser.id,
              created_by_name: currentUser.fullName ?? currentUser.email ?? 'Admin'
            })
            .select('id')
            .single()

          if (adjErr || !adjTx) {
            return {
              success: false,
              errorMessage: `Lỗi tạo phiếu điều chỉnh cho ${product.name}: ${adjErr?.message ?? ''}`
            }
          }
          reconciledTxId = String((adjTx as { id: string }).id)
        }

        const { data: stRow, error: stErr } = await ready.client
          .from('water_stocktakes')
          .insert({
            check_date: checkDate,
            product_id: product.id,
            book_qty: bookQty,
            actual_qty: actualQty,
            diff_qty: diffQty,
            status,
            checker_name: checkerName,
            notes: itemNotes,
            reconciled_tx_id: reconciledTxId,
            created_by: currentUser.id,
            created_by_name: currentUser.fullName ?? currentUser.email ?? 'Nhân sự'
          })
          .select(STOCKTAKE_COLUMNS)
          .single()

        if (stErr || !stRow) {
          return {
            success: false,
            errorMessage: `Lỗi lưu phiếu kiểm kê ${product.name}: ${stErr?.message ?? ''}`
          }
        }

        createdRecords.push(mapStocktakeRow(stRow as unknown as RawStocktakeRow, productMap))
      }

      this.logger.info(
        'Inventory',
        `Đã lưu đợt kiểm kho nước ngày ${checkDate} (${createdRecords.length} loại${applyAdjustment ? ', có điều chỉnh tồn sổ sách' : ''}).`
      )
      return { success: true, data: createdRecords }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi lưu kiểm kho nước', err)
      return { success: false, errorMessage: msg }
    }
  }

  async deleteStocktake(id: string): Promise<ServiceActionResult> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    try {
      const { data: existingRaw, error: fetchErr } = await ready.client
        .from('water_stocktakes')
        .select(STOCKTAKE_COLUMNS)
        .eq('id', id)
        .single()

      if (fetchErr || !existingRaw) {
        return { success: false, errorMessage: 'Không tìm thấy phiếu kiểm kê cần xóa.' }
      }

      const { error } = await ready.client.from('water_stocktakes').delete().eq('id', id)
      if (error) {
        return { success: false, errorMessage: `Không thể xóa phiếu kiểm kê: ${error.message}` }
      }

      this.logger.info('Inventory', `Đã xóa phiếu kiểm kê nước id=${id}.`)
      return { success: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi xóa phiếu kiểm kê', err)
      return { success: false, errorMessage: msg }
    }
  }

  async createCashDrawerEntry(
    payload: CreateCashDrawerEntryPayload
  ): Promise<ServiceActionResult<CashDrawerEntryRecord>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    const description = payload.description?.trim()
    if (!description) {
      return { success: false, errorMessage: 'Vui lòng nhập nội dung giao dịch / kiểm quỹ.' }
    }

    const cashIn = Math.max(0, Math.round(Number(payload.cashIn) || 0))
    const cashOut = Math.max(0, Math.round(Number(payload.cashOut) || 0))
    const countedCash =
      payload.countedCash === null || payload.countedCash === undefined
        ? null
        : Math.max(0, Math.round(Number(payload.countedCash) || 0))

    if (cashIn === 0 && cashOut === 0 && countedCash === null) {
      return {
        success: false,
        errorMessage: 'Vui lòng nhập số tiền Thu, Chi hoặc Tiền đếm thực tế.'
      }
    }

    const entryDate = payload.entryDate?.trim() || getVnTodayDateString()
    const notes = payload.notes?.trim() ? payload.notes.trim() : null

    try {
      const { data, error } = await ready.client
        .from('cash_drawer_entries')
        .insert({
          entry_date: entryDate,
          description,
          cash_in: cashIn,
          cash_out: cashOut,
          counted_cash: countedCash,
          notes,
          created_by: currentUser.id,
          created_by_name: currentUser.fullName ?? currentUser.email ?? 'Nhân sự'
        })
        .select(CASH_DRAWER_COLUMNS)
        .single()

      if (error || !data) {
        this.logger.error('Inventory', 'Lỗi tạo phiếu kiểm kê tiền mặt', error)
        return {
          success: false,
          errorMessage: `Không thể lưu phiếu tiền mặt: ${error?.message ?? ''}`
        }
      }

      const record = mapCashDrawerRow(data as unknown as RawCashDrawerRow)
      this.logger.info('Inventory', `Đã lưu phiếu tiền mặt: "${record.description}" (ngày ${record.entryDate}).`)
      return { success: true, data: record }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi tạo phiếu tiền mặt', err)
      return { success: false, errorMessage: msg }
    }
  }

  async updateCashDrawerEntry(
    id: string,
    patch: UpdateCashDrawerEntryPayload
  ): Promise<ServiceActionResult<CashDrawerEntryRecord>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    try {
      const { data: existingRaw, error: fetchErr } = await ready.client
        .from('cash_drawer_entries')
        .select(CASH_DRAWER_COLUMNS)
        .eq('id', id)
        .single()

      if (fetchErr || !existingRaw) {
        return { success: false, errorMessage: 'Không tìm thấy phiếu tiền mặt cần sửa.' }
      }

      const existing = mapCashDrawerRow(existingRaw as unknown as RawCashDrawerRow)
      const nextDate = patch.entryDate?.trim() || existing.entryDate

      const updateBody: Record<string, unknown> = {}
      if (patch.entryDate !== undefined) updateBody.entry_date = nextDate
      if (patch.description !== undefined) {
        const desc = patch.description.trim()
        if (!desc) return { success: false, errorMessage: 'Nội dung không được để trống.' }
        updateBody.description = desc
      }
      if (patch.cashIn !== undefined) {
        updateBody.cash_in = Math.max(0, Math.round(Number(patch.cashIn) || 0))
      }
      if (patch.cashOut !== undefined) {
        updateBody.cash_out = Math.max(0, Math.round(Number(patch.cashOut) || 0))
      }
      if (patch.countedCash !== undefined) {
        updateBody.counted_cash =
          patch.countedCash === null
            ? null
            : Math.max(0, Math.round(Number(patch.countedCash) || 0))
      }
      if (patch.notes !== undefined) {
        updateBody.notes = patch.notes?.trim() ? patch.notes.trim() : null
      }

      const { data, error } = await ready.client
        .from('cash_drawer_entries')
        .update(updateBody)
        .eq('id', id)
        .select(CASH_DRAWER_COLUMNS)
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: `Không thể cập nhật phiếu tiền mặt: ${error?.message ?? ''}`
        }
      }

      return { success: true, data: mapCashDrawerRow(data as unknown as RawCashDrawerRow) }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi cập nhật phiếu tiền mặt', err)
      return { success: false, errorMessage: msg }
    }
  }

  async deleteCashDrawerEntry(id: string): Promise<ServiceActionResult> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    try {
      const { data: existingRaw, error: fetchErr } = await ready.client
        .from('cash_drawer_entries')
        .select(CASH_DRAWER_COLUMNS)
        .eq('id', id)
        .single()

      if (fetchErr || !existingRaw) {
        return { success: false, errorMessage: 'Không tìm thấy phiếu tiền mặt cần xóa.' }
      }

      const { error } = await ready.client.from('cash_drawer_entries').delete().eq('id', id)
      if (error) {
        return { success: false, errorMessage: `Không thể xóa phiếu tiền mặt: ${error.message}` }
      }

      this.logger.info('Inventory', `Đã xóa phiếu tiền mặt id=${id}.`)
      return { success: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi xóa phiếu tiền mặt', err)
      return { success: false, errorMessage: msg }
    }
  }

  async updateProductAdmin(
    productId: string,
    patch: UpdateInventoryProductAdminPayload
  ): Promise<ServiceActionResult<InventoryProductRecord>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const updateBody: Record<string, unknown> = {}
    if (patch.costPrice !== undefined) {
      updateBody.cost_price = Math.max(0, Math.round(Number(patch.costPrice) || 0))
    }
    if (patch.sellPrice !== undefined) {
      updateBody.sell_price = Math.max(0, Math.round(Number(patch.sellPrice) || 0))
    }
    if (patch.openingStock !== undefined) {
      updateBody.opening_stock = Math.round(Number(patch.openingStock) || 0)
    }
    if (patch.lowStockThreshold !== undefined) {
      updateBody.low_stock_threshold = Math.max(0, Math.round(Number(patch.lowStockThreshold) || 0))
    }

    try {
      const { data, error } = await ready.client
        .from('inventory_products')
        .update(updateBody)
        .eq('id', productId)
        .select(PRODUCT_COLUMNS)
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: `Không thể cập nhật sản phẩm: ${error?.message ?? ''}`
        }
      }

      const updated = mapProductRow(data as unknown as RawProductRow)
      this.logger.info('Inventory', `Admin đã cập nhật sản phẩm "${updated.name}".`)
      return { success: true, data: updated }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi cập nhật sản phẩm', err)
      return { success: false, errorMessage: msg }
    }
  }

  async updateOpeningCashAdmin(openingBalance: number): Promise<ServiceActionResult<number>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const valueNum = Math.round(Number(openingBalance) || 0)

    try {
      const { error } = await ready.client
        .from('inventory_settings')
        .upsert(
          { key: 'cash_drawer_opening_balance', value_num: valueNum },
          { onConflict: 'key' }
        )

      if (error) {
        return {
          success: false,
          errorMessage: `Không thể cập nhật số dư đầu kỳ: ${error.message}`
        }
      }

      this.logger.info('Inventory', `Admin đã cập nhật Số dư tiền mặt đầu kỳ = ${valueNum}đ.`)
      return { success: true, data: valueNum }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Inventory', 'Ngoại lệ khi cập nhật số dư đầu kỳ', err)
      return { success: false, errorMessage: msg }
    }
  }
}
