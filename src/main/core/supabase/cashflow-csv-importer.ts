import type { SupabaseClient } from '@supabase/supabase-js'
import {
  inferCategoryFromDescription,
  parseVndInput,
  type CashflowEntryType
} from '@shared/cashflow-helpers'
import { getVnTodayDateString } from '@shared/checkin-constants'
import type {
  AuthUserProfile,
  CashflowCsvCommitResult,
  CashflowCsvFileReport,
  CashflowCsvImportFile,
  CashflowCsvPreviewRequest,
  CashflowCsvPreviewResult,
  ParsedCashflowCsvEntry
} from '@shared/types'
import { parseCsvMatrix, parseVietnameseDate } from './csv-importer'

function normalizeHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function isSummaryOrNoiseRow(cells: string[]): boolean {
  const joined = normalizeHeader(cells.join(' '))
  if (!joined) return true
  const summaryKeywords = [
    'tong thu',
    'tong chi',
    'thuc thu',
    'thuc chi',
    'doanh thu thuan',
    'tong cong',
    'chenh lech',
    'so du',
    'ton quy',
    'tong tien',
    'ngay bao cao'
  ]
  return summaryKeywords.some((kw) => joined.includes(kw))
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

function inferMonthYearFromFilename(fileName: string): { month?: number; year?: number } {
  const norm = normalizeHeader(fileName)
  let month: number | undefined
  let year: number | undefined

  const yearMatch = norm.match(/(20\d{2})/)
  if (yearMatch) {
    year = Number(yearMatch[1])
  }

  // Match "thang 6", "thang_09", "thang-11", "t6", "t10"
  const monthMatch =
    norm.match(/thang[\s._-]*(\d{1,2})\b/) ?? norm.match(/\bt[\s._-]?(\d{1,2})\b/)
  if (monthMatch) {
    const m = Number(monthMatch[1])
    if (m >= 1 && m <= 12) {
      month = m
    }
  }

  return { month, year }
}

function parseFlexibleCashflowDate(
  raw: string | undefined,
  fallbackYear: number,
  fallbackMonth: number
): { date: string | null; usedFallback: boolean } {
  if (!raw) return { date: null, usedFallback: false }
  const trimmed = raw.trim()
  if (!trimmed || trimmed === '-' || trimmed.toLowerCase() === 'n/a') {
    return { date: null, usedFallback: false }
  }

  // 1. Standard full date (DD/MM/YYYY, YYYY-MM-DD, DD-MM-YY)
  const full = parseVietnameseDate(trimmed)
  if (full) {
    return { date: full, usedFallback: false }
  }

  // 2. Day/Month without year (e.g. "15/06", "3/9")
  const dmMatch = trimmed.match(/^(\d{1,2})[/.-](\d{1,2})$/)
  if (dmMatch) {
    const d = Number(dmMatch[1])
    const m = Number(dmMatch[2])
    if (isValidCalendarDate(fallbackYear, m, d)) {
      return {
        date: `${fallbackYear}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        usedFallback: true
      }
    }
  }

  // 3. Day-only integer (e.g. "1".."31" from legacy T6-T8 sheets)
  if (/^\d{1,2}$/.test(trimmed)) {
    const d = Number(trimmed)
    if (isValidCalendarDate(fallbackYear, fallbackMonth, d)) {
      return {
        date: `${fallbackYear}-${String(fallbackMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        usedFallback: true
      }
    }
  }

  return { date: null, usedFallback: false }
}

function parseEntryType(raw: string | undefined): CashflowEntryType | null {
  const norm = normalizeHeader(raw ?? '')
  if (!norm) return null
  if (norm === 'thu' || norm.startsWith('thu ') || norm.includes('doanh thu')) return 'Thu'
  if (norm === 'chi' || norm.startsWith('chi ') || norm.includes('phieu chi')) return 'Chi'
  return null
}

function inferPaymentSource(rawSource?: string, description?: string, notes?: string): string {
  const clean = rawSource?.trim()
  if (clean) return clean

  const combined = normalizeHeader(`${description ?? ''} ${notes ?? ''}`)
  if (combined.includes('quy ban nuoc') || combined.includes('quy nuoc')) {
    return 'Quỹ bán nước'
  }
  if (combined.includes('chu phong') || combined.includes('a tai') || combined.includes('anh tai')) {
    return 'Chủ phòng tập chi'
  }
  if (
    combined.includes('chuyen khoan') ||
    /\bck\b/.test(combined) ||
    combined.includes('banking') ||
    combined.includes('momo')
  ) {
    return 'Chuyển khoản'
  }
  return 'Tiền mặt'
}

interface UnifiedHeaderLayout {
  kind: 'unified'
  headerRowIdx: number
  dateIdx: number
  descIdx: number
  typeIdx: number
  amountIdx: number
  categoryIdx: number
  paymentSourceIdx: number
  notesIdx: number
}

interface SideBySideHeaderLayout {
  kind: 'side-by-side'
  headerRowIdx: number
  leftDateIdx: number
  leftDescIdx: number
  leftChiIdx: number
  leftNoteIdx: number
  rightDateIdx: number
  rightDescIdx: number
  rightThuIdx: number
  rightNoteIdx: number
}

type DetectedLayout = UnifiedHeaderLayout | SideBySideHeaderLayout

function detectCashflowLayout(matrix: string[][]): DetectedLayout | null {
  const scanLimit = Math.min(matrix.length, 20)

  for (let rowIdx = 0; rowIdx < scanLimit; rowIdx++) {
    const normRow = matrix[rowIdx].map(normalizeHeader)

    // Check Format A: Unified (T9-T11 / App export)
    const dateIdx = normRow.findIndex((h) => h === 'ngay' || h.startsWith('ngay '))
    const descIdx = normRow.findIndex(
      (h) => h.includes('noi dung') || h.includes('dien giai') || h === 'hang muc'
    )
    const typeIdx = normRow.findIndex((h) => h === 'phan loai' || h === 'loai')
    const amountIdx = normRow.findIndex((h) => h === 'so tien' || h.startsWith('so tien'))

    if (dateIdx >= 0 && descIdx >= 0 && typeIdx >= 0 && amountIdx >= 0) {
      const categoryIdx = normRow.findIndex((h) => h === 'danh muc' || h.includes('nhom'))
      const paymentSourceIdx = normRow.findIndex(
        (h) => h.includes('nguon tien') || h.includes('thanh toan') || h.includes('hinh thuc')
      )
      const notesIdx = normRow.findIndex((h) => h === 'ghi chu' || h.includes('note'))

      return {
        kind: 'unified',
        headerRowIdx: rowIdx,
        dateIdx,
        descIdx,
        typeIdx,
        amountIdx,
        categoryIdx,
        paymentSourceIdx,
        notesIdx
      }
    }

    // Check Format B: Legacy Side-by-Side (T6-T8)
    // Left side has "Chi" column; optional right side has "Thu" column
    const chiIdx = normRow.findIndex((h) => h === 'chi' || h === 'so tien chi' || h === 'tien chi')
    const thuIdx = normRow.findIndex((h) => h === 'thu' || h === 'so tien thu' || h === 'tien thu')

    if (chiIdx >= 0 || thuIdx >= 0) {
      // Find date and description columns belonging to the Chi block (before chiIdx)
      let leftDateIdx = -1
      let leftDescIdx = -1
      let leftNoteIdx = -1
      if (chiIdx >= 0) {
        for (let c = chiIdx - 1; c >= 0; c--) {
          const h = normRow[c]
          if (leftDescIdx === -1 && (h.includes('noi dung') || h.includes('dien giai'))) {
            leftDescIdx = c
          } else if (leftDateIdx === -1 && (h === 'ngay' || h.startsWith('ngay '))) {
            leftDateIdx = c
          }
        }
        // Optional note column immediately after chiIdx (before right block)
        const rightBoundary = thuIdx > chiIdx ? thuIdx : normRow.length
        for (let c = chiIdx + 1; c < rightBoundary; c++) {
          const h = normRow[c]
          if (h === 'ghi chu' || h.includes('note')) {
            leftNoteIdx = c
            break
          }
          if (h === 'stt' || h === 'ngay' || h.includes('noi dung')) {
            break
          }
        }
      }

      // Find date and description columns belonging to the Thu block (between chiIdx and thuIdx, or before thuIdx)
      let rightDateIdx = -1
      let rightDescIdx = -1
      let rightNoteIdx = -1
      if (thuIdx >= 0) {
        const searchStart = chiIdx >= 0 && thuIdx > chiIdx ? chiIdx + 1 : 0
        for (let c = thuIdx - 1; c >= searchStart; c--) {
          const h = normRow[c]
          if (rightDescIdx === -1 && (h.includes('noi dung') || h.includes('dien giai'))) {
            rightDescIdx = c
          } else if (rightDateIdx === -1 && (h === 'ngay' || h.startsWith('ngay '))) {
            rightDateIdx = c
          }
        }
        // Fallback: if Thu shares the same Date/Desc columns (e.g. a 2-column Chi/Thu ledger)
        if (rightDateIdx === -1) rightDateIdx = leftDateIdx
        if (rightDescIdx === -1) rightDescIdx = leftDescIdx

        for (let c = thuIdx + 1; c < normRow.length; c++) {
          const h = normRow[c]
          if (h === 'ghi chu' || h.includes('note')) {
            rightNoteIdx = c
            break
          }
        }
      }

      if ((chiIdx >= 0 && leftDescIdx >= 0) || (thuIdx >= 0 && rightDescIdx >= 0)) {
        return {
          kind: 'side-by-side',
          headerRowIdx: rowIdx,
          leftDateIdx,
          leftDescIdx,
          leftChiIdx: chiIdx,
          leftNoteIdx,
          rightDateIdx,
          rightDescIdx,
          rightThuIdx: thuIdx,
          rightNoteIdx
        }
      }
    }
  }

  return null
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return sorted[mid]
  return (sorted[mid - 1] + sorted[mid]) / 2
}

interface RawParsedRow {
  entryDate: string
  entryType: CashflowEntryType
  description: string
  category: string
  rawAmount: number
  paymentSource: string
  notes: string | null
  sourceFile: string
}

function parseSingleCashflowCsvFile(
  file: CashflowCsvImportFile,
  defaultYear: number,
  defaultMonth: number
): {
  rows: RawParsedRow[]
  report: CashflowCsvFileReport
  warnings: string[]
} {
  const warnings: string[] = []
  const matrix = parseCsvMatrix(file.content)
  const inferred = inferMonthYearFromFilename(file.fileName)
  const effectiveYear = inferred.year ?? defaultYear
  const effectiveMonth = inferred.month ?? defaultMonth

  if (matrix.length < 2) {
    warnings.push(`File "${file.fileName}" trống hoặc không đủ dữ liệu.`)
    return {
      rows: [],
      report: {
        fileName: file.fileName,
        detectedFormat: 'unknown',
        rowCount: 0,
        incomeCount: 0,
        expenseCount: 0,
        suggestMultiplyBy1000: false,
        needsFallbackMonthYear: false,
        inferredMonth: inferred.month,
        inferredYear: inferred.year
      },
      warnings
    }
  }

  const layout = detectCashflowLayout(matrix)
  if (!layout) {
    warnings.push(
      `File "${file.fileName}": Không nhận diện được tiêu đề cột Thu/Chi chuẩn (cần cột Ngày, Nội dung, Số tiền / Chi / Thu).`
    )
    return {
      rows: [],
      report: {
        fileName: file.fileName,
        detectedFormat: 'unknown',
        rowCount: 0,
        incomeCount: 0,
        expenseCount: 0,
        suggestMultiplyBy1000: false,
        needsFallbackMonthYear: false,
        inferredMonth: inferred.month,
        inferredYear: inferred.year
      },
      warnings
    }
  }

  const rows: RawParsedRow[] = []
  let needsFallbackMonthYear = false

  if (layout.kind === 'unified') {
    let lastDate: string | null = null

    for (let i = layout.headerRowIdx + 1; i < matrix.length; i++) {
      const cells = matrix[i]
      if (isSummaryOrNoiseRow(cells)) continue

      const rawDate = cells[layout.dateIdx] ?? ''
      const description = (cells[layout.descIdx] ?? '').trim()
      const rawType = cells[layout.typeIdx] ?? ''
      const rawAmountStr = cells[layout.amountIdx] ?? ''

      if (!description && !rawAmountStr) continue

      const parsedDateRes = parseFlexibleCashflowDate(rawDate, effectiveYear, effectiveMonth)
      if (parsedDateRes.usedFallback) needsFallbackMonthYear = true
      const entryDate = parsedDateRes.date ?? lastDate
      if (parsedDateRes.date) lastDate = parsedDateRes.date

      const entryType = parseEntryType(rawType)
      const parsedAmount = parseVndInput(rawAmountStr)
      const amount = parsedAmount !== null ? Math.abs(parsedAmount) : 0

      if (!entryDate || !description || !entryType || amount <= 0) {
        continue
      }

      const explicitCategory = layout.categoryIdx >= 0 ? (cells[layout.categoryIdx] ?? '').trim() : ''
      const notesRaw = layout.notesIdx >= 0 ? (cells[layout.notesIdx] ?? '').trim() : ''
      const rawSource =
        layout.paymentSourceIdx >= 0 ? (cells[layout.paymentSourceIdx] ?? '').trim() : ''

      rows.push({
        entryDate,
        entryType,
        description,
        category: explicitCategory || inferCategoryFromDescription(entryType, description),
        rawAmount: amount,
        paymentSource: inferPaymentSource(rawSource, description, notesRaw),
        notes: notesRaw || null,
        sourceFile: file.fileName
      })
    }
  } else {
    // Format B: Legacy Side-by-Side (T6-T8)
    let lastLeftDate: string | null = null
    let lastRightDate: string | null = null

    for (let i = layout.headerRowIdx + 1; i < matrix.length; i++) {
      const cells = matrix[i]

      // Parse Left (Chi) block
      if (layout.leftChiIdx >= 0 && layout.leftDescIdx >= 0) {
        const leftSlice = cells.slice(0, Math.max(layout.leftChiIdx + 1, layout.leftNoteIdx + 1))
        if (!isSummaryOrNoiseRow(leftSlice)) {
          const rawDate = layout.leftDateIdx >= 0 ? (cells[layout.leftDateIdx] ?? '') : ''
          const description = (cells[layout.leftDescIdx] ?? '').trim()
          const rawAmountStr = cells[layout.leftChiIdx] ?? ''
          const notesRaw = layout.leftNoteIdx >= 0 ? (cells[layout.leftNoteIdx] ?? '').trim() : ''

          const parsedDateRes = parseFlexibleCashflowDate(rawDate, effectiveYear, effectiveMonth)
          if (parsedDateRes.usedFallback) needsFallbackMonthYear = true
          const entryDate = parsedDateRes.date ?? lastLeftDate
          if (parsedDateRes.date) lastLeftDate = parsedDateRes.date

          const parsedAmount = parseVndInput(rawAmountStr)
          const amount = parsedAmount !== null ? Math.abs(parsedAmount) : 0

          if (entryDate && description && amount > 0) {
            rows.push({
              entryDate,
              entryType: 'Chi',
              description,
              category: inferCategoryFromDescription('Chi', description),
              rawAmount: amount,
              paymentSource: inferPaymentSource(undefined, description, notesRaw),
              notes: notesRaw || null,
              sourceFile: file.fileName
            })
          }
        }
      }

      // Parse Right (Thu) block
      if (layout.rightThuIdx >= 0 && layout.rightDescIdx >= 0) {
        const rightStart = Math.min(
          layout.rightDateIdx >= 0 ? layout.rightDateIdx : layout.rightDescIdx,
          layout.rightDescIdx
        )
        const rightSlice = cells.slice(rightStart)
        if (!isSummaryOrNoiseRow(rightSlice)) {
          const rawDate = layout.rightDateIdx >= 0 ? (cells[layout.rightDateIdx] ?? '') : ''
          const description = (cells[layout.rightDescIdx] ?? '').trim()
          const rawAmountStr = cells[layout.rightThuIdx] ?? ''
          const notesRaw = layout.rightNoteIdx >= 0 ? (cells[layout.rightNoteIdx] ?? '').trim() : ''

          const parsedDateRes = parseFlexibleCashflowDate(rawDate, effectiveYear, effectiveMonth)
          if (parsedDateRes.usedFallback) needsFallbackMonthYear = true
          const entryDate = parsedDateRes.date ?? lastRightDate ?? lastLeftDate
          if (parsedDateRes.date) lastRightDate = parsedDateRes.date

          const parsedAmount = parseVndInput(rawAmountStr)
          const amount = parsedAmount !== null ? Math.abs(parsedAmount) : 0

          if (entryDate && description && amount > 0) {
            rows.push({
              entryDate,
              entryType: 'Thu',
              description,
              category: inferCategoryFromDescription('Thu', description),
              rawAmount: amount,
              paymentSource: inferPaymentSource(undefined, description, notesRaw),
              notes: notesRaw || null,
              sourceFile: file.fileName
            })
          }
        }
      }
    }
  }

  const medianAmount = computeMedian(rows.map((r) => r.rawAmount))
  const suggestMultiplyBy1000 =
    layout.kind === 'side-by-side' && rows.length > 0 && medianAmount > 0 && medianAmount < 100_000

  const incomeCount = rows.filter((r) => r.entryType === 'Thu').length
  const expenseCount = rows.filter((r) => r.entryType === 'Chi').length

  return {
    rows,
    report: {
      fileName: file.fileName,
      detectedFormat: layout.kind,
      rowCount: rows.length,
      incomeCount,
      expenseCount,
      suggestMultiplyBy1000,
      needsFallbackMonthYear,
      inferredMonth: inferred.month,
      inferredYear: inferred.year
    },
    warnings
  }
}

/**
 * Parses 1 or more legacy/standard cashbook CSV files into a dry-run preview
 * with auto-format detection, category inference, x1000 detection, and duplicate warnings.
 */
export function previewCashflowCsvImport(
  request: CashflowCsvPreviewRequest
): CashflowCsvPreviewResult {
  const today = getVnTodayDateString()
  const [todayYear, todayMonth] = today.split('-').map(Number)
  const fallbackYear = request.fallbackYear ?? todayYear
  const fallbackMonth = request.fallbackMonth ?? todayMonth
  const applyMultiply = Boolean(request.multiplyBy1000)

  const warnings: string[] = []
  const fileReports: CashflowCsvFileReport[] = []
  const allRawRows: RawParsedRow[] = []

  for (const file of request.files) {
    const parsed = parseSingleCashflowCsvFile(file, fallbackYear, fallbackMonth)
    fileReports.push(parsed.report)
    warnings.push(...parsed.warnings)
    allRawRows.push(...parsed.rows)
  }

  const suggestMultiplyBy1000 = fileReports.some((r) => r.suggestMultiplyBy1000)
  const needsFallbackMonthYear = fileReports.some((r) => r.needsFallbackMonthYear)

  const seenKeys = new Set<string>()
  let duplicateCount = 0
  let totalIncome = 0
  let totalExpense = 0
  let incomeCount = 0
  let expenseCount = 0

  const entries: ParsedCashflowCsvEntry[] = allRawRows.map((row) => {
    const amount = applyMultiply ? Math.round(row.rawAmount * 1000) : Math.round(row.rawAmount)
    const dupKey = `${row.entryDate}|${row.entryType}|${normalizeHeader(row.description)}|${amount}`
    const isDuplicate = seenKeys.has(dupKey)
    if (isDuplicate) {
      duplicateCount += 1
    } else {
      seenKeys.add(dupKey)
    }

    if (row.entryType === 'Thu') {
      totalIncome += amount
      incomeCount += 1
    } else {
      totalExpense += amount
      expenseCount += 1
    }

    return {
      entryDate: row.entryDate,
      entryType: row.entryType,
      description: row.description,
      category: row.category,
      amount,
      paymentSource: row.paymentSource,
      notes: row.notes,
      sourceFile: row.sourceFile,
      isDuplicate
    }
  })

  if (duplicateCount > 0) {
    warnings.push(
      `Phát hiện ${duplicateCount} dòng trùng khớp (cùng Ngày + Phân loại + Nội dung + Số tiền) trong file tải lên.`
    )
  }

  if (suggestMultiplyBy1000 && !applyMultiply) {
    warnings.push(
      'Phát hiện file định dạng cũ (T6–T8) có số tiền trung vị < 100.000đ. Hãy bật tùy chọn "Nhân 1.000" nếu file ghi theo đơn vị nghìn đồng.'
    )
  }

  return {
    entries,
    fileReports,
    totalIncome,
    totalExpense,
    netCashflow: totalIncome - totalExpense,
    incomeCount,
    expenseCount,
    duplicateCount,
    suggestMultiplyBy1000,
    appliedMultiplyBy1000: applyMultiply,
    needsFallbackMonthYear,
    warnings
  }
}

/**
 * Batch-inserts previewed cashflow entries into Supabase public.cashflow_entries.
 */
export async function commitCashflowCsvImport(
  client: SupabaseClient,
  entries: ParsedCashflowCsvEntry[],
  currentUser: AuthUserProfile | null,
  options?: { skipDuplicates?: boolean }
): Promise<CashflowCsvCommitResult> {
  const skipDuplicates = options?.skipDuplicates ?? false
  const warnings: string[] = []

  const filtered = skipDuplicates ? entries.filter((e) => !e.isDuplicate) : entries
  const skippedDuplicates = entries.length - filtered.length

  if (filtered.length === 0) {
    return {
      success: false,
      importedCount: 0,
      skippedDuplicates,
      warnings,
      errorMessage: 'Không có dòng hợp lệ nào để nhập vào Supabase.'
    }
  }

  const rowsToInsert = filtered.map((e) => ({
    entry_date: e.entryDate,
    entry_type: e.entryType,
    description: e.description.trim(),
    category: e.category.trim() || (e.entryType === 'Thu' ? 'Thu khác' : 'Chi khác'),
    amount: Math.max(1, Math.round(e.amount)),
    payment_source: e.paymentSource.trim() || 'Tiền mặt',
    notes: e.notes?.trim() ? e.notes.trim() : null,
    created_by: currentUser?.id ?? null,
    created_by_name: currentUser?.fullName ?? currentUser?.email ?? 'Admin (CSV)'
  }))

  const CHUNK_SIZE = 200
  let importedCount = 0

  for (let i = 0; i < rowsToInsert.length; i += CHUNK_SIZE) {
    const chunk = rowsToInsert.slice(i, i + CHUNK_SIZE)
    const { error } = await client.from('cashflow_entries').insert(chunk)
    if (error) {
      return {
        success: false,
        importedCount,
        skippedDuplicates,
        warnings,
        errorMessage: `Lỗi nhập dữ liệu tại lô ${Math.floor(i / CHUNK_SIZE) + 1}: ${error.message}`
      }
    }
    importedCount += chunk.length
  }

  return {
    success: true,
    importedCount,
    skippedDuplicates,
    warnings
  }
}
