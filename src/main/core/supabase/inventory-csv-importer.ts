import type { SupabaseClient } from '@supabase/supabase-js'
import { parseVndInput } from '@shared/cashflow-helpers'
import { getVnTodayDateString } from '@shared/checkin-constants'
import {
  computeStocktakeStatus,
  computeTransactionImpact,
  type InventoryPaymentMethod,
  type InventoryTxType
} from '@shared/inventory-helpers'
import type {
  AuthUserProfile,
  InventoryCsvCommitResult,
  InventoryCsvImportFilesPayload,
  InventoryCsvPreviewResult,
  ParsedCashDrawerCsvRow,
  ParsedInventoryTxCsvRow,
  ParsedStocktakeCsvRow
} from '@shared/types'
import { parseCsvMatrix, parseVietnameseDate } from './csv-importer'

const WATER_PRODUCT_CANONICAL: Record<string, { name: string; costPrice: number; sellPrice: number }> = {
  'nuoc suoi': { name: 'Nước suối', costPrice: 94000, sellPrice: 7000 },
  'revive chanh muoi': { name: 'Revive chanh muối', costPrice: 155000, sellPrice: 14000 },
  'revive chanh': { name: 'Revive chanh muối', costPrice: 155000, sellPrice: 14000 },
  pocari: { name: 'Pocari', costPrice: 329000, sellPrice: 18000 },
  'pocari sweat': { name: 'Pocari', costPrice: 329000, sellPrice: 18000 },
  'revive trang': { name: 'Revive trắng', costPrice: 170000, sellPrice: 14000 },
  revive: { name: 'Revive trắng', costPrice: 170000, sellPrice: 14000 }
}

const GEAR_PRODUCT_CANONICAL: Record<string, { name: string; costPrice: number; sellPrice: number }> = {
  'gang fighter': { name: 'Găng Fighter', costPrice: 220000, sellPrice: 350000 },
  'gang tay fighter': { name: 'Găng Fighter', costPrice: 220000, sellPrice: 350000 },
  'gang bn': { name: 'Găng BN', costPrice: 380000, sellPrice: 500000 },
  'gang tay bn': { name: 'Găng BN', costPrice: 380000, sellPrice: 500000 },
  'bang da everlast': { name: 'Băng đa Everlast', costPrice: 70000, sellPrice: 110000 },
  'bang da fighter': { name: 'Băng đa Fighter', costPrice: 85000, sellPrice: 150000 }
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

/**
 * Parses Vietnamese dates with sanitization for real-world gym sheet quirks:
 * - Range dates like "7-8/10/2026" -> "2026-10-07"
 * - 3-digit typo years like "226-11-09" -> "2026-11-09"
 * - Excel/Google Sheets zero-epoch "1899-12-30" or "30/12/1899" -> flagged as epochZero (inherits previous date)
 */
export function parseInventoryDate(
  raw: string | undefined,
  previousDate: string | null,
  contextLabel: string,
  warnings: string[]
): string | null {
  const trimmed = (raw ?? '').trim()
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'n/a') {
    return previousDate
  }

  // Detect Excel/Sheets zero epoch "1899-12-30" or "30/12/1899"
  if (/^1899[-/]12[-/]30/.test(trimmed) || /^30[-/]12[-/]1899/.test(trimmed)) {
    const fallback = previousDate ?? getVnTodayDateString()
    warnings.push(
      `${contextLabel}: Ngày lỗi "${trimmed}" (epoch 1899) đã được thay bằng ngày kế trước (${fallback}).`
    )
    return fallback
  }

  // Detect range date like "7-8/10/2026" or "07-08/10/2026"
  const rangeMatch = trimmed.match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{2,4})$/)
  if (rangeMatch) {
    const day = Number(rangeMatch[1])
    const month = Number(rangeMatch[3])
    let year = Number(rangeMatch[4])
    if (year < 100) year += 2000
    if (isValidCalendarDate(year, month, day)) {
      const fixed = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      warnings.push(`${contextLabel}: Chuẩn hóa ngày khoảng "${trimmed}" → ${fixed}.`)
      return fixed
    }
  }

  // Detect 3-digit typo year in ISO-like format e.g. "226-11-09" -> "2026-11-09"
  const typoIsoMatch = trimmed.match(/^(\d{3})[-/](\d{1,2})[-/](\d{1,2})$/)
  if (typoIsoMatch) {
    const rawYear = typoIsoMatch[1]
    const fixedYear = Number(`20${rawYear.slice(1)}`)
    const month = Number(typoIsoMatch[2])
    const day = Number(typoIsoMatch[3])
    if (isValidCalendarDate(fixedYear, month, day)) {
      const fixed = `${fixedYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      warnings.push(`${contextLabel}: Sửa năm lỗi "${trimmed}" → ${fixed}.`)
      return fixed
    }
  }

  // Detect 3-digit typo year in DMY format e.g. "09/11/226" -> "2026-11-09"
  const typoDmyMatch = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{3})$/)
  if (typoDmyMatch) {
    const day = Number(typoDmyMatch[1])
    const month = Number(typoDmyMatch[2])
    const rawYear = typoDmyMatch[3]
    const fixedYear = Number(`20${rawYear.slice(1)}`)
    if (isValidCalendarDate(fixedYear, month, day)) {
      const fixed = `${fixedYear}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
      warnings.push(`${contextLabel}: Sửa năm lỗi "${trimmed}" → ${fixed}.`)
      return fixed
    }
  }

  const parsed = parseVietnameseDate(trimmed)
  if (parsed) {
    return parsed
  }

  if (previousDate) {
    warnings.push(
      `${contextLabel}: Không nhận diện được ngày "${trimmed}", dùng tạm ngày kế trước (${previousDate}).`
    )
    return previousDate
  }
  return null
}

function parseIntCell(raw: string | undefined): number {
  if (!raw) return 0
  const cleaned = raw.replace(/[,\s]/g, '').trim()
  if (!cleaned) return 0
  const num = Number(cleaned)
  return Number.isFinite(num) ? Math.round(num) : 0
}

function parseMoneyCell(raw: string | undefined): number | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed === '—') return null
  // Handle "0", "0đ", "0 đ"
  if (/^0\s*(đ|d|vnd)?$/i.test(trimmed)) return 0

  // Handle shorthand "k" suffix e.g. "70k", "350k", "14.5k"
  const kMatch = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*k$/i)
  if (kMatch) {
    const num = Number(kMatch[1].replace(',', '.'))
    if (Number.isFinite(num)) return Math.round(num * 1000)
  }

  const parsed = parseVndInput(trimmed)
  if (parsed !== null) return parsed
  // Fallback strip non-digits
  const digits = trimmed.replace(/[^\d]/g, '')
  if (!digits) return null
  const num = Number(digits)
  return Number.isFinite(num) ? Math.round(num) : null
}

function mapWaterProduct(raw: string): { name: string; costPrice: number; sellPrice: number } | null {
  const norm = normalizeText(raw)
  if (!norm) return null
  if (WATER_PRODUCT_CANONICAL[norm]) return WATER_PRODUCT_CANONICAL[norm]
  if (norm.includes('suoi')) return WATER_PRODUCT_CANONICAL['nuoc suoi']
  if (norm.includes('chanh')) return WATER_PRODUCT_CANONICAL['revive chanh muoi']
  if (norm.includes('pocari')) return WATER_PRODUCT_CANONICAL.pocari
  if (norm.includes('trang') || norm.includes('revive')) return WATER_PRODUCT_CANONICAL['revive trang']
  return null
}

function mapGearProduct(raw: string): { name: string; costPrice: number; sellPrice: number } | null {
  const norm = normalizeText(raw)
  if (!norm) return null
  if (GEAR_PRODUCT_CANONICAL[norm]) return GEAR_PRODUCT_CANONICAL[norm]
  if (norm.includes('gang') && norm.includes('fighter')) return GEAR_PRODUCT_CANONICAL['gang fighter']
  if (norm.includes('gang') && norm.includes('bn')) return GEAR_PRODUCT_CANONICAL['gang bn']
  if (norm.includes('bang') && norm.includes('everlast')) return GEAR_PRODUCT_CANONICAL['bang da everlast']
  if (norm.includes('bang') && norm.includes('fighter')) return GEAR_PRODUCT_CANONICAL['bang da fighter']
  return null
}

function mapTxType(raw: string): InventoryTxType | null {
  const norm = normalizeText(raw)
  if (!norm) return null
  if (norm.includes('ban')) return 'Bán hàng'
  if (norm.includes('nhap')) return 'Nhập hàng'
  if (norm.includes('dieu chinh')) return 'Điều chỉnh'
  return null
}

function mapPaymentMethod(
  raw: string,
  defaultEmpty: InventoryPaymentMethod,
  contextLabel: string,
  warnings: string[],
  warnOnEmpty = false
): InventoryPaymentMethod {
  const norm = normalizeText(raw)
  if (!norm) {
    if (warnOnEmpty) {
      warnings.push(`${contextLabel}: Thiếu hình thức thanh toán, mặc định là "${defaultEmpty}".`)
    }
    return defaultEmpty
  }
  if (norm.includes('mien phi') || norm.includes('free') || norm === '0') return 'Miễn phí'
  if (norm.includes('chuyen khoan') || norm === 'ck' || norm.includes('bank')) return 'Chuyển khoản'
  if (norm.includes('tien mat') || norm === 'tm' || norm.includes('cash')) return 'Tiền mặt'
  return 'Khác'
}

function findColumnIndex(headers: string[], predicates: ((h: string) => boolean)[]): number {
  for (const pred of predicates) {
    const idx = headers.findIndex(pred)
    if (idx >= 0) return idx
  }
  return -1
}

function isTrailingSummaryRow(cells: string[]): boolean {
  const joined = normalizeText(cells.join(' '))
  if (!joined) return true
  const keywords = [
    'tong da ban',
    'tong da nhap',
    'gia tri hang ton',
    'tong cong',
    'tong doanh thu',
    'tong chi nhap',
    'tong von nhap',
    'loi nhuan',
    'so luot ban'
  ]
  return keywords.some((kw) => joined.includes(kw))
}

function parseWaterTxCsv(csv: string, warnings: string[]): ParsedInventoryTxCsvRow[] {
  const matrix = parseCsvMatrix(csv)
  if (matrix.length === 0) return []

  let headerRowIdx = -1
  let headers: string[] = []
  for (let i = 0; i < matrix.length; i++) {
    const normRow = matrix[i].map(normalizeText)
    const hasDate = normRow.some((c) => c === 'ngay' || c.startsWith('ngay '))
    const hasTypeOrProduct =
      normRow.some((c) => c.includes('loai gd') || c.includes('loai giao dich')) &&
      normRow.some((c) => c.includes('ten nuoc') || c.includes('san pham') || c.includes('loai nuoc'))
    if (hasDate && hasTypeOrProduct) {
      headerRowIdx = i
      headers = normRow
      break
    }
  }

  if (headerRowIdx === -1) {
    warnings.push('Giao_Dịch_Nước.csv: Không tìm thấy dòng tiêu đề (Ngày, Loại GD, Tên nước...).')
    return []
  }

  const colDate = findColumnIndex(headers, [(h) => h === 'ngay', (h) => h.startsWith('ngay')])
  const colType = findColumnIndex(headers, [(h) => h.includes('loai gd'), (h) => h.includes('loai giao dich')])
  const colProduct = findColumnIndex(headers, [(h) => h.includes('ten nuoc'), (h) => h.includes('loai nuoc'), (h) => h.includes('san pham')])
  const colQty = findColumnIndex(headers, [(h) => h.includes('so luong'), (h) => h === 'sl'])
  const colUnitPrice = findColumnIndex(headers, [(h) => h.includes('don gia'), (h) => h === 'gia'])
  const colTotal = findColumnIndex(headers, [(h) => h.includes('thanh tien'), (h) => h.includes('tong tien')])
  const colPayment = findColumnIndex(headers, [(h) => h.includes('thanh toan'), (h) => h.includes('hinh thuc')])
  const colNotes = findColumnIndex(headers, [(h) => h.includes('ghi chu')])

  const results: ParsedInventoryTxCsvRow[] = []
  let lastValidDate: string | null = null

  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i]
    if (isTrailingSummaryRow(row)) continue

    const productRaw = colProduct >= 0 ? (row[colProduct] ?? '').trim() : ''
    if (!productRaw) continue

    const product = mapWaterProduct(productRaw)
    if (!product) {
      warnings.push(`Giao_Dịch_Nước dòng ${i + 1}: Không nhận diện được tên nước "${productRaw}", đã bỏ qua.`)
      continue
    }

    const txType = mapTxType(colType >= 0 ? (row[colType] ?? '') : '') ?? 'Bán hàng'
    const qty = Math.abs(parseIntCell(colQty >= 0 ? row[colQty] : ''))
    if (qty <= 0) continue

    const txDate = parseInventoryDate(
      colDate >= 0 ? row[colDate] : '',
      lastValidDate,
      `Giao_Dịch_Nước dòng ${i + 1}`,
      warnings
    )
    if (!txDate) {
      warnings.push(`Giao_Dịch_Nước dòng ${i + 1}: Thiếu ngày hợp lệ, đã bỏ qua.`)
      continue
    }
    lastValidDate = txDate

    const notes = colNotes >= 0 && row[colNotes]?.trim() ? row[colNotes].trim() : null
    const rawPay = colPayment >= 0 ? (row[colPayment] ?? '') : ''
    const isFreeNote = notes ? normalizeText(notes).includes('free') : false
    const paymentMethod = mapPaymentMethod(
      rawPay || (isFreeNote && txType === 'Bán hàng' ? 'Miễn phí' : ''),
      'Tiền mặt',
      `Giao_Dịch_Nước dòng ${i + 1}`,
      warnings
    )

    const parsedUnitPrice = colUnitPrice >= 0 ? parseMoneyCell(row[colUnitPrice]) : null
    const parsedTotal = colTotal >= 0 ? parseMoneyCell(row[colTotal]) : null

    let unitPrice =
      parsedUnitPrice !== null
        ? parsedUnitPrice
        : parsedTotal !== null && qty > 0
          ? Math.round(parsedTotal / qty)
          : txType === 'Nhập hàng'
            ? product.costPrice
            : product.sellPrice

    if (txType === 'Bán hàng' && paymentMethod === 'Miễn phí') {
      unitPrice = 0
    }

    const impact = computeTransactionImpact({
      unitsPerCase: 24,
      txType,
      quantity: qty,
      unitPrice,
      paymentMethod
    })

    results.push({
      txDate,
      productName: product.name,
      category: 'water',
      txType,
      quantity: impact.quantity,
      unitDelta: impact.unitDelta,
      unitPrice: impact.unitPrice,
      totalAmount: impact.totalAmount,
      paymentMethod: impact.paymentMethod,
      notes
    })
  }

  return results
}

function parseWaterStocktakeCsv(csv: string, warnings: string[]): ParsedStocktakeCsvRow[] {
  const matrix = parseCsvMatrix(csv)
  if (matrix.length === 0) return []

  let headerRowIdx = -1
  let headers: string[] = []
  for (let i = 0; i < matrix.length; i++) {
    const normRow = matrix[i].map(normalizeText)
    const hasCheckDate = normRow.some((c) => c.includes('ngay kiem'))
    const hasProduct = normRow.some((c) => c.includes('ten loai nuoc') || c.includes('ten nuoc'))
    if (hasCheckDate && hasProduct) {
      headerRowIdx = i
      headers = normRow
      break
    }
  }

  if (headerRowIdx === -1) {
    warnings.push('Tổng_Kho_Kiểm_Nước.csv: Không tìm thấy bảng lịch sử kiểm kê (Ngày kiểm kê, Tên loại nước...).')
    return []
  }

  const colDate = findColumnIndex(headers, [(h) => h.includes('ngay kiem'), (h) => h === 'ngay'])
  const colProduct = findColumnIndex(headers, [(h) => h.includes('ten loai nuoc'), (h) => h.includes('ten nuoc')])
  const colBook = findColumnIndex(headers, [(h) => h.includes('ton so sach'), (h) => h.includes('so sach')])
  const colActual = findColumnIndex(headers, [(h) => h.includes('thuc te'), (h) => h.includes('dem')])
  const colChecker = findColumnIndex(headers, [(h) => h.includes('nguoi kiem')])
  const colNotes = findColumnIndex(headers, [(h) => h.includes('ghi chu'), (h) => h.includes('nguyen nhan')])

  const results: ParsedStocktakeCsvRow[] = []
  let lastValidDate: string | null = null

  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i]
    if (isTrailingSummaryRow(row)) continue

    const productRaw = colProduct >= 0 ? (row[colProduct] ?? '').trim() : ''
    if (!productRaw) continue

    const product = mapWaterProduct(productRaw)
    if (!product) continue

    const actualRaw = colActual >= 0 ? (row[colActual] ?? '').trim() : ''
    if (!actualRaw) continue

    const checkDate = parseInventoryDate(
      colDate >= 0 ? row[colDate] : '',
      lastValidDate,
      `Tổng_Kho_Kiểm_Nước dòng ${i + 1}`,
      warnings
    )
    if (!checkDate) continue
    lastValidDate = checkDate

    const bookQty = parseIntCell(colBook >= 0 ? row[colBook] : '0')
    const actualQty = Math.max(0, parseIntCell(actualRaw))
    const { diffQty, status } = computeStocktakeStatus(bookQty, actualQty)

    results.push({
      checkDate,
      productName: product.name,
      bookQty,
      actualQty,
      diffQty,
      status,
      checkerName: colChecker >= 0 && row[colChecker]?.trim() ? row[colChecker].trim() : null,
      notes: colNotes >= 0 && row[colNotes]?.trim() ? row[colNotes].trim() : null
    })
  }

  return results
}

function parseGearTxCsv(csv: string, warnings: string[]): ParsedInventoryTxCsvRow[] {
  const matrix = parseCsvMatrix(csv)
  if (matrix.length === 0) return []

  let headerRowIdx = -1
  let headers: string[] = []
  for (let i = 0; i < matrix.length; i++) {
    const normRow = matrix[i].map(normalizeText)
    const hasDate = normRow.some((c) => c === 'ngay' || c.startsWith('ngay '))
    const hasType = normRow.some((c) => c.includes('loai gd') || c.includes('loai giao dich'))
    const hasProduct = normRow.some((c) => c.includes('ten san pham') || c.includes('san pham'))
    if (hasDate && hasType && hasProduct) {
      headerRowIdx = i
      headers = normRow
      break
    }
  }

  if (headerRowIdx === -1) {
    warnings.push('Quản_lý_găng_tay.csv: Không tìm thấy dòng tiêu đề giao dịch (Ngày, Loại GD, Tên sản phẩm...).')
    return []
  }

  const colDate = findColumnIndex(headers, [(h) => h === 'ngay', (h) => h.startsWith('ngay')])
  const colType = findColumnIndex(headers, [(h) => h.includes('loai gd'), (h) => h.includes('loai giao dich')])
  const colProduct = findColumnIndex(headers, [(h) => h.includes('ten san pham'), (h) => h.includes('san pham')])
  const colQty = findColumnIndex(headers, [(h) => h.includes('so luong'), (h) => h === 'sl'])
  const colUnitPrice = findColumnIndex(headers, [(h) => h.includes('don gia'), (h) => h === 'gia'])
  const colTotal = findColumnIndex(headers, [(h) => h.includes('thanh tien'), (h) => h.includes('tong tien')])
  const colPayment = findColumnIndex(headers, [(h) => h.includes('thanh toan'), (h) => h.includes('hinh thuc')])
  const colNotes = findColumnIndex(headers, [(h) => h.includes('ghi chu')])

  const results: ParsedInventoryTxCsvRow[] = []
  let lastValidDate: string | null = null

  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i]
    if (isTrailingSummaryRow(row)) continue

    // Skip blank template rows (e.g., rows containing only "Bán hàng" with empty product name)
    const productRaw = colProduct >= 0 ? (row[colProduct] ?? '').trim() : ''
    if (!productRaw) continue

    const product = mapGearProduct(productRaw)
    if (!product) {
      warnings.push(`Quản_lý_găng_tay dòng ${i + 1}: Không nhận diện được sản phẩm "${productRaw}", đã bỏ qua.`)
      continue
    }

    const txType = mapTxType(colType >= 0 ? (row[colType] ?? '') : '') ?? 'Bán hàng'
    const qty = Math.abs(parseIntCell(colQty >= 0 ? row[colQty] : ''))
    if (qty <= 0) continue

    const txDate = parseInventoryDate(
      colDate >= 0 ? row[colDate] : '',
      lastValidDate,
      `Quản_lý_găng_tay dòng ${i + 1}`,
      warnings
    )
    if (!txDate) {
      warnings.push(`Quản_lý_găng_tay dòng ${i + 1}: Thiếu ngày hợp lệ, đã bỏ qua.`)
      continue
    }
    lastValidDate = txDate

    const paymentMethod = mapPaymentMethod(
      colPayment >= 0 ? (row[colPayment] ?? '') : '',
      'Chuyển khoản',
      `Quản_lý_găng_tay dòng ${i + 1}`,
      warnings,
      true
    )

    const parsedUnitPrice = colUnitPrice >= 0 ? parseMoneyCell(row[colUnitPrice]) : null
    const parsedTotal = colTotal >= 0 ? parseMoneyCell(row[colTotal]) : null

    let unitPrice =
      parsedUnitPrice !== null
        ? parsedUnitPrice
        : parsedTotal !== null && qty > 0
          ? Math.round(parsedTotal / qty)
          : txType === 'Nhập hàng'
            ? product.costPrice
            : product.sellPrice

    if (txType === 'Bán hàng' && paymentMethod === 'Miễn phí') {
      unitPrice = 0
    }

    const impact = computeTransactionImpact({
      unitsPerCase: 1,
      txType,
      quantity: qty,
      unitPrice,
      paymentMethod
    })

    results.push({
      txDate,
      productName: product.name,
      category: 'gear',
      txType,
      quantity: impact.quantity,
      unitDelta: impact.unitDelta,
      unitPrice: impact.unitPrice,
      totalAmount: impact.totalAmount,
      paymentMethod: impact.paymentMethod,
      notes: colNotes >= 0 && row[colNotes]?.trim() ? row[colNotes].trim() : null
    })
  }

  return results
}

function parseCashDrawerCsv(csv: string, warnings: string[]): ParsedCashDrawerCsvRow[] {
  const matrix = parseCsvMatrix(csv)
  if (matrix.length === 0) return []

  let headerRowIdx = -1
  let headers: string[] = []
  for (let i = 0; i < matrix.length; i++) {
    const normRow = matrix[i].map(normalizeText)
    const hasDate = normRow.some((c) => c === 'ngay' || c.startsWith('ngay '))
    const hasDesc = normRow.some((c) => c.includes('noi dung') || c.includes('dien giai') || c.includes('mo ta'))
    const hasCash = normRow.some((c) => c.includes('thu') || c.includes('chi') || c.includes('thuc te'))
    if (hasDate && hasDesc && hasCash) {
      headerRowIdx = i
      headers = normRow
      break
    }
  }

  if (headerRowIdx === -1) {
    warnings.push('Kiểm_Kê_Tiền_Mặt.csv: Không tìm thấy dòng tiêu đề (Ngày, Nội dung, Thu TM, Chi TM...).')
    return []
  }

  const colDate = findColumnIndex(headers, [(h) => h === 'ngay', (h) => h.startsWith('ngay')])
  const colDesc = findColumnIndex(headers, [(h) => h.includes('noi dung'), (h) => h.includes('dien giai'), (h) => h.includes('mo ta')])
  const colCashIn = findColumnIndex(headers, [(h) => h.includes('thu tm'), (h) => h.includes('thu tien'), (h) => h === 'thu'])
  const colCashOut = findColumnIndex(headers, [(h) => h.includes('chi tm'), (h) => h.includes('chi tien'), (h) => h.includes('chi / rut'), (h) => h === 'chi'])
  const colCounted = findColumnIndex(headers, [(h) => h.includes('dem thuc te'), (h) => h.includes('tien thuc te'), (h) => h.includes('thuc te')])
  const colNotes = findColumnIndex(headers, [(h) => h.includes('ghi chu')])

  const results: ParsedCashDrawerCsvRow[] = []
  let lastValidDate: string | null = null

  for (let i = headerRowIdx + 1; i < matrix.length; i++) {
    const row = matrix[i]
    const descRaw = colDesc >= 0 ? (row[colDesc] ?? '').trim() : ''
    if (!descRaw) continue

    const descNorm = normalizeText(descRaw)
    // Skip the 2 auto-synced rows from Google Sheet to prevent double counting
    if (
      descNorm.includes('tu dong') &&
      (descNorm.includes('ban nuoc') || descNorm.includes('gang tay') || descNorm.includes('bang da'))
    ) {
      continue
    }
    if (descNorm.startsWith('tong cong') || descNorm.startsWith('so du dau ky')) {
      continue
    }

    const cashIn = Math.max(0, parseMoneyCell(colCashIn >= 0 ? row[colCashIn] : '') ?? 0)
    const cashOut = Math.max(0, parseMoneyCell(colCashOut >= 0 ? row[colCashOut] : '') ?? 0)
    const countedCash = colCounted >= 0 ? parseMoneyCell(row[colCounted]) : null

    if (cashIn === 0 && cashOut === 0 && countedCash === null) {
      continue
    }

    const entryDate = parseInventoryDate(
      colDate >= 0 ? row[colDate] : '',
      lastValidDate,
      `Kiểm_Kê_Tiền_Mặt dòng ${i + 1}`,
      warnings
    )
    if (!entryDate) {
      warnings.push(`Kiểm_Kê_Tiền_Mặt dòng ${i + 1}: Thiếu ngày hợp lệ, đã bỏ qua.`)
      continue
    }
    lastValidDate = entryDate

    results.push({
      entryDate,
      description: descRaw,
      cashIn,
      cashOut,
      countedCash,
      notes: colNotes >= 0 && row[colNotes]?.trim() ? row[colNotes].trim() : null
    })
  }

  return results
}

export function previewInventoryCsvImport(
  files: InventoryCsvImportFilesPayload
): InventoryCsvPreviewResult {
  const warnings: string[] = []

  const waterTransactions = files.waterTxCsv?.trim()
    ? parseWaterTxCsv(files.waterTxCsv, warnings)
    : []
  const stocktakes = files.waterStocktakeCsv?.trim()
    ? parseWaterStocktakeCsv(files.waterStocktakeCsv, warnings)
    : []
  const gearTransactions = files.gearTxCsv?.trim()
    ? parseGearTxCsv(files.gearTxCsv, warnings)
    : []
  const cashDrawerEntries = files.cashDrawerCsv?.trim()
    ? parseCashDrawerCsv(files.cashDrawerCsv, warnings)
    : []

  return {
    waterTransactions,
    gearTransactions,
    stocktakes,
    cashDrawerEntries,
    warnings
  }
}

export async function commitInventoryCsvImport(
  client: SupabaseClient,
  preview: InventoryCsvPreviewResult,
  currentUser: AuthUserProfile | null
): Promise<InventoryCsvCommitResult> {
  const warnings: string[] = [...preview.warnings]

  const { data: productsData, error: prodErr } = await client
    .from('inventory_products')
    .select('id, name')

  if (prodErr || !productsData) {
    return {
      success: false,
      importedWaterTx: 0,
      importedGearTx: 0,
      importedStocktakes: 0,
      importedCashDrawer: 0,
      warnings,
      errorMessage: `Không thể tải danh mục sản phẩm: ${prodErr?.message ?? 'Lỗi không xác định'}`
    }
  }

  const productIdByNormName = new Map<string, string>()
  for (const row of productsData as Array<{ id: string; name: string }>) {
    productIdByNormName.set(normalizeText(row.name), String(row.id))
  }

  const createdBy = currentUser?.id ?? null
  const createdByName = currentUser?.fullName ?? currentUser?.email ?? 'Admin (CSV Import)'

  const BATCH_SIZE = 200
  let importedWaterTx = 0
  let importedGearTx = 0
  let importedStocktakes = 0
  let importedCashDrawer = 0

  // 1. Insert Water Transactions
  const waterRows = preview.waterTransactions
    .map((tx) => {
      const productId = productIdByNormName.get(normalizeText(tx.productName))
      if (!productId) {
        warnings.push(`Không tìm thấy sản phẩm "${tx.productName}" trên Supabase.`)
        return null
      }
      return {
        tx_date: tx.txDate,
        product_id: productId,
        tx_type: tx.txType,
        quantity: tx.quantity,
        unit_delta: tx.unitDelta,
        unit_price: tx.unitPrice,
        total_amount: tx.totalAmount,
        payment_method: tx.paymentMethod,
        notes: tx.notes,
        created_by: createdBy,
        created_by_name: createdByName
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  for (let i = 0; i < waterRows.length; i += BATCH_SIZE) {
    const batch = waterRows.slice(i, i + BATCH_SIZE)
    const { error } = await client.from('inventory_transactions').insert(batch)
    if (error) {
      return {
        success: false,
        importedWaterTx,
        importedGearTx,
        importedStocktakes,
        importedCashDrawer,
        warnings,
        errorMessage: `Lỗi nhập giao dịch nước: ${error.message}`
      }
    }
    importedWaterTx += batch.length
  }

  // 2. Insert Gear Transactions
  const gearRows = preview.gearTransactions
    .map((tx) => {
      const productId = productIdByNormName.get(normalizeText(tx.productName))
      if (!productId) {
        warnings.push(`Không tìm thấy sản phẩm "${tx.productName}" trên Supabase.`)
        return null
      }
      return {
        tx_date: tx.txDate,
        product_id: productId,
        tx_type: tx.txType,
        quantity: tx.quantity,
        unit_delta: tx.unitDelta,
        unit_price: tx.unitPrice,
        total_amount: tx.totalAmount,
        payment_method: tx.paymentMethod,
        notes: tx.notes,
        created_by: createdBy,
        created_by_name: createdByName
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  for (let i = 0; i < gearRows.length; i += BATCH_SIZE) {
    const batch = gearRows.slice(i, i + BATCH_SIZE)
    const { error } = await client.from('inventory_transactions').insert(batch)
    if (error) {
      return {
        success: false,
        importedWaterTx,
        importedGearTx,
        importedStocktakes,
        importedCashDrawer,
        warnings,
        errorMessage: `Lỗi nhập giao dịch phụ kiện: ${error.message}`
      }
    }
    importedGearTx += batch.length
  }

  // 3. Insert Stocktakes
  const stocktakeRows = preview.stocktakes
    .map((st) => {
      const productId = productIdByNormName.get(normalizeText(st.productName))
      if (!productId) return null
      return {
        check_date: st.checkDate,
        product_id: productId,
        book_qty: st.bookQty,
        actual_qty: st.actualQty,
        diff_qty: st.diffQty,
        status: st.status,
        checker_name: st.checkerName,
        notes: st.notes,
        created_by: createdBy,
        created_by_name: createdByName
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  for (let i = 0; i < stocktakeRows.length; i += BATCH_SIZE) {
    const batch = stocktakeRows.slice(i, i + BATCH_SIZE)
    const { error } = await client.from('water_stocktakes').insert(batch)
    if (error) {
      return {
        success: false,
        importedWaterTx,
        importedGearTx,
        importedStocktakes,
        importedCashDrawer,
        warnings,
        errorMessage: `Lỗi nhập lịch sử kiểm kê nước: ${error.message}`
      }
    }
    importedStocktakes += batch.length
  }

  // 4. Insert Cash Drawer Entries
  const cashRows = preview.cashDrawerEntries.map((entry) => ({
    entry_date: entry.entryDate,
    description: entry.description,
    cash_in: entry.cashIn,
    cash_out: entry.cashOut,
    counted_cash: entry.countedCash,
    notes: entry.notes,
    created_by: createdBy,
    created_by_name: createdByName
  }))

  for (let i = 0; i < cashRows.length; i += BATCH_SIZE) {
    const batch = cashRows.slice(i, i + BATCH_SIZE)
    const { error } = await client.from('cash_drawer_entries').insert(batch)
    if (error) {
      return {
        success: false,
        importedWaterTx,
        importedGearTx,
        importedStocktakes,
        importedCashDrawer,
        warnings,
        errorMessage: `Lỗi nhập sổ kiểm kê tiền mặt: ${error.message}`
      }
    }
    importedCashDrawer += batch.length
  }

  return {
    success: true,
    importedWaterTx,
    importedGearTx,
    importedStocktakes,
    importedCashDrawer,
    warnings
  }
}
