export type CashflowEntryType = 'Thu' | 'Chi'

export const CASHFLOW_INCOME_CATEGORIES = [
  'Doanh thu gói tập',
  'Bán phụ kiện (Găng/Băng đa)',
  'Bán nước',
  'Thu khác'
] as const

export const CASHFLOW_EXPENSE_CATEGORIES = [
  'Hoàn tiền thử thách',
  'Tiền nhà & Phí dịch vụ',
  'Nước & Đồ uống',
  'Giặt ủi & Vệ sinh',
  'Thiết bị & Sửa chữa',
  'In ấn & Văn phòng phẩm',
  'Tiếp khách & Nội bộ',
  'Chi khác'
] as const

export type CashflowIncomeCategory = (typeof CASHFLOW_INCOME_CATEGORIES)[number]
export type CashflowExpenseCategory = (typeof CASHFLOW_EXPENSE_CATEGORIES)[number]
export type CashflowCategory = CashflowIncomeCategory | CashflowExpenseCategory

export const PAYMENT_SOURCES = [
  'Tiền mặt',
  'Chuyển khoản',
  'Quỹ bán nước',
  'Chủ phòng tập chi',
  'Khác'
] as const

export type PaymentSource = (typeof PAYMENT_SOURCES)[number]

export interface QuickCashflowPreset {
  readonly id: string
  readonly label: string
  readonly entryType: CashflowEntryType
  readonly description: string
  readonly category: string
  readonly amount: number | null
  readonly paymentSource: PaymentSource
}

export const QUICK_CASHFLOW_PRESETS: readonly QuickCashflowPreset[] = [
  {
    id: 'revenue',
    label: 'Doanh thu',
    entryType: 'Thu',
    description: 'Doanh thu trong ngày',
    category: 'Doanh thu gói tập',
    amount: null,
    paymentSource: 'Chuyển khoản'
  },
  {
    id: 'laundry',
    label: 'Giặt khăn',
    entryType: 'Chi',
    description: 'Giặt khăn',
    category: 'Giặt ủi & Vệ sinh',
    amount: 40_000,
    paymentSource: 'Tiền mặt'
  },
  {
    id: 'water-3',
    label: '3 bình nước',
    entryType: 'Chi',
    description: '3 bình nước',
    category: 'Nước & Đồ uống',
    amount: 105_000,
    paymentSource: 'Tiền mặt'
  },
  {
    id: 'challenge-refund',
    label: 'Hoàn tiền thử thách',
    entryType: 'Chi',
    description: 'Hoàn tiền thử thách 7 ngày',
    category: 'Hoàn tiền thử thách',
    amount: 1_000_000,
    paymentSource: 'Chuyển khoản'
  },
  {
    id: 'camera-cloud',
    label: 'Camera / Cloud',
    entryType: 'Chi',
    description: 'Phí Camera / Cloud',
    category: 'Tiền nhà & Phí dịch vụ',
    amount: 255_000,
    paymentSource: 'Chuyển khoản'
  },
  {
    id: 'rent',
    label: 'Tiền nhà',
    entryType: 'Chi',
    description: 'Tiền thuê mặt bằng',
    category: 'Tiền nhà & Phí dịch vụ',
    amount: 25_000_000,
    paymentSource: 'Chuyển khoản'
  }
] as const

export function getCategoriesForType(entryType: CashflowEntryType): readonly string[] {
  return entryType === 'Thu' ? CASHFLOW_INCOME_CATEGORIES : CASHFLOW_EXPENSE_CATEGORIES
}

export interface CashflowEntryLike {
  entryDate: string
  entryType: CashflowEntryType
  amount: number
  category?: string
}

export interface CashflowCategoryBreakdownItem {
  category: string
  amount: number
  count: number
  percentage: number
}

export interface CashflowSummary {
  totalIncome: number
  totalExpense: number
  netCashflow: number
  incomeCount: number
  expenseCount: number
  expenseRatio: number
  categoryBreakdown: {
    expense: CashflowCategoryBreakdownItem[]
    income: CashflowCategoryBreakdownItem[]
  }
}

export interface DailyCashflowSummaryRow {
  date: string
  entryCount: number
  incomeCount: number
  expenseCount: number
  totalIncome: number
  totalExpense: number
  netCashflow: number
}

/**
 * Computes exact daily net cashflow:
 * Doanh thu theo ngày = SUM(Thu on date) - SUM(Chi on date), keyed by YYYY-MM-DD.
 */
export function computeDailyNetMap(
  entries: ReadonlyArray<Pick<CashflowEntryLike, 'entryDate' | 'entryType' | 'amount'>>
): Record<string, number> {
  const map: Record<string, number> = {}
  for (const entry of entries) {
    const dateKey = entry.entryDate
    if (!dateKey) continue
    const amt = Math.round(Number(entry.amount) || 0)
    const delta = entry.entryType === 'Thu' ? amt : -amt
    map[dateKey] = (map[dateKey] ?? 0) + delta
  }
  return map
}

/**
 * Computes per-day aggregated cashflow rows sorted by date descending (or ascending).
 */
export function computeDailyCashflowRows(
  entries: ReadonlyArray<Pick<CashflowEntryLike, 'entryDate' | 'entryType' | 'amount'>>,
  order: 'desc' | 'asc' = 'desc'
): DailyCashflowSummaryRow[] {
  const byDate = new Map<string, DailyCashflowSummaryRow>()

  for (const entry of entries) {
    const dateKey = entry.entryDate
    if (!dateKey) continue
    const amt = Math.round(Number(entry.amount) || 0)
    let row = byDate.get(dateKey)
    if (!row) {
      row = {
        date: dateKey,
        entryCount: 0,
        incomeCount: 0,
        expenseCount: 0,
        totalIncome: 0,
        totalExpense: 0,
        netCashflow: 0
      }
      byDate.set(dateKey, row)
    }

    row.entryCount += 1
    if (entry.entryType === 'Thu') {
      row.incomeCount += 1
      row.totalIncome += amt
      row.netCashflow += amt
    } else {
      row.expenseCount += 1
      row.totalExpense += amt
      row.netCashflow -= amt
    }
  }

  return Array.from(byDate.values()).sort((a, b) =>
    order === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
  )
}

function buildBreakdown(
  totals: Map<string, { amount: number; count: number }>,
  grandTotal: number
): CashflowCategoryBreakdownItem[] {
  return Array.from(totals.entries())
    .map(([category, info]) => ({
      category,
      amount: info.amount,
      count: info.count,
      percentage: grandTotal > 0 ? Math.round((info.amount / grandTotal) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category, 'vi'))
}

/**
 * Computes total income, total expense, net cashflow, counts, expense ratio,
 * and ranked category breakdowns for both Chi and Thu.
 */
export function computeCashflowSummary(
  entries: ReadonlyArray<CashflowEntryLike>
): CashflowSummary {
  let totalIncome = 0
  let totalExpense = 0
  let incomeCount = 0
  let expenseCount = 0

  const expenseMap = new Map<string, { amount: number; count: number }>()
  const incomeMap = new Map<string, { amount: number; count: number }>()

  for (const entry of entries) {
    const amt = Math.round(Number(entry.amount) || 0)
    const cat = entry.category?.trim() || (entry.entryType === 'Thu' ? 'Thu khác' : 'Chi khác')
    if (entry.entryType === 'Thu') {
      totalIncome += amt
      incomeCount += 1
      const prev = incomeMap.get(cat) ?? { amount: 0, count: 0 }
      incomeMap.set(cat, { amount: prev.amount + amt, count: prev.count + 1 })
    } else {
      totalExpense += amt
      expenseCount += 1
      const prev = expenseMap.get(cat) ?? { amount: 0, count: 0 }
      expenseMap.set(cat, { amount: prev.amount + amt, count: prev.count + 1 })
    }
  }

  const netCashflow = totalIncome - totalExpense
  const expenseRatio =
    totalIncome > 0 ? Math.round((totalExpense / totalIncome) * 1000) / 10 : 0

  return {
    totalIncome,
    totalExpense,
    netCashflow,
    incomeCount,
    expenseCount,
    expenseRatio,
    categoryBreakdown: {
      expense: buildBreakdown(expenseMap, totalExpense),
      income: buildBreakdown(incomeMap, totalIncome)
    }
  }
}

function normalizeTextForMatch(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function matchesAny(text: string, keywords: readonly string[]): boolean {
  return keywords.some((kw) => text.includes(kw))
}

/**
 * Smart keyword auto-categorizer tailored to real HW Kickboxing Gym operations.
 */
export function inferCategoryFromDescription(
  entryType: CashflowEntryType,
  description: string
): string {
  const norm = normalizeTextForMatch(description)
  if (!norm) {
    return entryType === 'Thu' ? 'Thu khác' : 'Chi khác'
  }

  if (entryType === 'Thu') {
    if (
      matchesAny(norm, [
        'gang',
        'bang da',
        'phu kien',
        'quan tay',
        'day nhay',
        'ao tap',
        'quan tap',
        'bao tay',
        'ban gang'
      ])
    ) {
      return 'Bán phụ kiện (Găng/Băng đa)'
    }

    if (
      matchesAny(norm, [
        'ban nuoc',
        'quy nuoc',
        'tien nuoc',
        'nuoc uong',
        'lavie',
        'pocari',
        'revive',
        'aqua',
        'nuoc suoi',
        'nuoc loc'
      ])
    ) {
      return 'Bán nước'
    }

    if (
      matchesAny(norm, [
        'doanh thu',
        'goi tap',
        'hoc vien',
        'dang ky',
        'gia han',
        'thu thach',
        'challenge',
        'pt ',
        'pt1',
        'coc',
        'dong tien',
        'hoi vien',
        'chuyen khoan'
      ])
    ) {
      return 'Doanh thu gói tập'
    }

    return 'Thu khác'
  }

  // entryType === 'Chi'
  if (
    matchesAny(norm, [
      'hoan tien',
      'thu thach',
      'challenge',
      'tra coc',
      'hoan coc',
      'refund',
      'hoan phi'
    ])
  ) {
    return 'Hoàn tiền thử thách'
  }

  if (
    matchesAny(norm, [
      'tien nha',
      'mat bang',
      'thue nha',
      'phi dich vu',
      'camera',
      'cloud',
      'internet',
      'wifi',
      'tien dien',
      'dien nuoc',
      'tien rac',
      'gui xe',
      'phi quan ly',
      'toa nha',
      'chung cu'
    ])
  ) {
    return 'Tiền nhà & Phí dịch vụ'
  }

  if (
    matchesAny(norm, [
      'binh nuoc',
      'lavie',
      'pocari',
      'revive',
      'aqua',
      'nuoc uong',
      'nuoc suoi',
      'nuoc loc',
      'thung nuoc',
      'da bi',
      'tra da',
      'do uong',
      'nuoc ngot',
      'sting',
      'redbull'
    ])
  ) {
    return 'Nước & Đồ uống'
  }

  if (
    matchesAny(norm, [
      'giat khan',
      'giat ui',
      'giat ',
      'khan giay',
      'giay ve sinh',
      'tui rac',
      've sinh',
      'lau san',
      'nuoc rua',
      'xa phong',
      'xit phong',
      'khu mui',
      'don dep',
      'tap vu',
      'lau nha',
      'choi',
      'con 90',
      'con sat khuan'
    ])
  ) {
    return 'Giặt ủi & Vệ sinh'
  }

  if (
    matchesAny(norm, [
      'thiet bi',
      'sua chua',
      'sua ',
      'bao tri',
      'bao cat',
      'dich da',
      'bong den',
      'quat',
      'may lanh',
      'dieu hoa',
      'o cam',
      'day dien',
      'khoa ',
      'guong',
      'tham ',
      'dung cu',
      'mua gang',
      'bang da',
      'loa ',
      'micro',
      'pin '
    ])
  ) {
    return 'Thiết bị & Sửa chữa'
  }

  if (
    matchesAny(norm, [
      'in an',
      'photo',
      'van phong pham',
      'but ',
      'so ghi',
      'giay a4',
      'hop dong',
      'phieu ',
      'bien lai',
      'to roi',
      'standee',
      'bang keo',
      'in ',
      'muc in'
    ])
  ) {
    return 'In ấn & Văn phòng phẩm'
  }

  if (
    matchesAny(norm, [
      'tiep khach',
      'noi bo',
      'an uong',
      'tra sua',
      'ca phe',
      'cafe',
      'coffee',
      'lien hoan',
      'sinh nhat',
      'trai cay',
      'banh ',
      'com ',
      'nhau',
      'thuong',
      'le tet',
      'team'
    ])
  ) {
    return 'Tiếp khách & Nội bộ'
  }

  return 'Chi khác'
}

/**
 * Formats integer VND with Vietnamese dot thousand separators without currency suffix.
 * Example: 105000 -> "105.000", -1147791 -> "-1.147.791"
 */
export function formatVndNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0
  const isNeg = safe < 0
  const digits = Math.abs(safe).toString()
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return isNeg ? `-${grouped}` : grouped
}

/**
 * Formats VND amount cleanly with Vietnamese thousand separators and ₫ currency symbol.
 * Examples:
 *   formatVnd(105000) -> "105.000 ₫"
 *   formatVnd(-1147791) -> "-1.147.791 ₫"
 *   formatVnd(6200000, { showSign: true }) -> "+6.200.000 ₫"
 */
export function formatVnd(
  amount: number,
  options?: { showSign?: boolean; withCurrency?: boolean }
): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0
  const showSign = options?.showSign ?? false
  const withCurrency = options?.withCurrency ?? true
  const absFormatted = formatVndNumber(Math.abs(safe))
  const sign = safe < 0 ? '-' : showSign && safe > 0 ? '+' : ''
  return withCurrency ? `${sign}${absFormatted} ₫` : `${sign}${absFormatted}`
}

/**
 * Safely parses VND numeric inputs including:
 * - Plain integers: "105000", 105000
 * - Dot thousand separators: "105.000", "25.000.000"
 * - Comma thousand separators: "105,000", "1,000,000"
 * - Scientific notation (Excel/Sheets CSV export): "1.5e+06", "2.5e+07", "5.0537e+07"
 * - Currency suffixes: "105.000 ₫", "105.000đ", "105,000 VND"
 */
export function parseVndInput(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.round(raw) : null
  }

  let s = raw.trim()
  if (!s) return null

  // Handle scientific notation first (e.g., 5.0537e+07, 1.5E+06, -2.5e7)
  if (/^[+-]?\d+(?:[.,]\d+)?e[+-]?\d+$/i.test(s)) {
    const normalizedSci = s.replace(',', '.')
    const num = Number(normalizedSci)
    return Number.isFinite(num) ? Math.round(num) : null
  }

  // Strip currency suffixes and whitespace
  s = s
    .replace(/(?:vnđ|vnd|₫|đ|d)$/i, '')
    .replace(/\s+/g, '')
    .trim()

  if (!s) return null

  // Extract optional leading sign
  let sign = 1
  if (s.startsWith('-')) {
    sign = -1
    s = s.slice(1)
  } else if (s.startsWith('+')) {
    s = s.slice(1)
  }

  // Reject if contains unexpected letters
  if (!/^[\d.,]+$/.test(s)) {
    return null
  }

  const hasDot = s.includes('.')
  const hasComma = s.includes(',')

  let numericStr = s
  if (hasDot && hasComma) {
    const lastDot = s.lastIndexOf('.')
    const lastComma = s.lastIndexOf(',')
    if (lastDot > lastComma) {
      // Dot is likely decimal if 1-2 digits follow it, else thousand separator
      const afterDot = s.slice(lastDot + 1)
      if (afterDot.length <= 2) {
        numericStr = s.replace(/,/g, '')
      } else {
        numericStr = s.replace(/[.,]/g, '')
      }
    } else {
      // Comma is likely decimal if 1-2 digits follow it, else thousand separator
      const afterComma = s.slice(lastComma + 1)
      if (afterComma.length <= 2) {
        numericStr = s.replace(/\./g, '').replace(',', '.')
      } else {
        numericStr = s.replace(/[.,]/g, '')
      }
    }
  } else if (hasDot) {
    const parts = s.split('.')
    if (parts.length > 2) {
      // Multiple dots => thousand separators (e.g., 25.000.000)
      numericStr = parts.join('')
    } else if (parts[1].length === 3 && parts[0].length >= 1) {
      // Single dot with 3 trailing digits => Vietnamese thousand separator (e.g., 105.000)
      numericStr = parts.join('')
    } else {
      numericStr = s
    }
  } else if (hasComma) {
    const parts = s.split(',')
    if (parts.length > 2) {
      // Multiple commas => thousand separators (e.g., 1,000,000)
      numericStr = parts.join('')
    } else if (parts[1].length === 3 && parts[0].length >= 1) {
      // Single comma with 3 trailing digits => thousand separator (e.g., 105,000)
      numericStr = parts.join('')
    } else {
      numericStr = s.replace(',', '.')
    }
  }

  const parsed = Number(numericStr)
  if (!Number.isFinite(parsed)) return null
  return Math.round(parsed * sign)
}
