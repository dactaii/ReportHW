import { google } from 'googleapis'
import { SHEET_EXPORT_HEADERS } from '@shared/defaults'
import type { LeadRow, SheetsPushResult } from '@shared/types'
import type { ServiceAccountCredentialsJson } from './config-store'
import type { RollingLogger } from './logger'
import { checkInternetConnectivity, type ConnectivityCheckOptions } from './network'

export function extractSpreadsheetId(sheetUrlOrId: string): string {
  const trimmed = sheetUrlOrId.trim()
  if (!trimmed) {
    throw new Error('Chưa cấu hình GOOGLE_SHEET_URL trong Cài đặt.')
  }

  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/.exec(trimmed)
  if (urlMatch?.[1]) {
    return urlMatch[1]
  }

  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed
  }

  throw new Error('GOOGLE_SHEET_URL không hợp lệ. Vui lòng dán đường dẫn Google Sheets đầy đủ.')
}

export function leadRowToSheetCells(row: LeadRow): string[] {
  return [
    row.thoiGianTuongTac,
    row.tenKhachHang,
    row.soDienThoai,
    row.nguonAds,
    row.loaiTepKhach,
    row.daHenDen,
    row.chiTietLichHen,
    row.tomTat
  ]
}

function escapeCsvCell(value: string): string {
  const safe = value ?? ''
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`
  }
  return safe
}

export function buildLeadsCsvContent(rows: LeadRow[]): string {
  const headerLine = SHEET_EXPORT_HEADERS.map((h) => escapeCsvCell(h)).join(',')
  const dataLines = rows.map((row) =>
    leadRowToSheetCells(row)
      .map((cell) => escapeCsvCell(cell))
      .join(',')
  )
  // Prefix UTF-8 BOM so Microsoft Excel on Windows renders Vietnamese diacritics properly
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}\r\n`
}

export interface SheetsClientAdapter {
  ensureWorksheetExists(spreadsheetId: string, worksheetName: string): Promise<void>
  readFirstRow(spreadsheetId: string, worksheetName: string): Promise<string[]>
  appendRows(spreadsheetId: string, worksheetName: string, values: string[][]): Promise<void>
}

export function createGoogleSheetsAdapter(
  credentials: ServiceAccountCredentialsJson
): SheetsClientAdapter {
  const auth = new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  })

  const sheets = google.sheets({ version: 'v4', auth })

  return {
    async ensureWorksheetExists(spreadsheetId: string, worksheetName: string): Promise<void> {
      const meta = await sheets.spreadsheets.get({
        spreadsheetId,
        fields: 'sheets.properties.title'
      })
      const existingTitles = new Set(
        (meta.data.sheets ?? [])
          .map((s) => s.properties?.title)
          .filter((t): t is string => Boolean(t))
      )
      if (!existingTitles.has(worksheetName)) {
        await sheets.spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: {
            requests: [
              {
                addSheet: {
                  properties: { title: worksheetName }
                }
              }
            ]
          }
        })
      }
    },

    async readFirstRow(spreadsheetId: string, worksheetName: string): Promise<string[]> {
      const escapedSheet = `'${worksheetName.replace(/'/g, "''")}'`
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: `${escapedSheet}!A1:H1`
      })
      return (res.data.values?.[0] ?? []).map((cell) => String(cell ?? '').trim())
    },

    async appendRows(
      spreadsheetId: string,
      worksheetName: string,
      values: string[][]
    ): Promise<void> {
      const escapedSheet = `'${worksheetName.replace(/'/g, "''")}'`
      await sheets.spreadsheets.values.append({
        spreadsheetId,
        range: `${escapedSheet}!A1`,
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values }
      })
    }
  }
}

export interface PushRowsToSheetsOptions {
  rows: LeadRow[]
  googleSheetUrl: string
  worksheetName: string
  credentials: ServiceAccountCredentialsJson
  logger?: RollingLogger
  connectivityOptions?: ConnectivityCheckOptions
  adapter?: SheetsClientAdapter
}

export async function pushRowsToGoogleSheets(
  options: PushRowsToSheetsOptions
): Promise<SheetsPushResult> {
  if (options.rows.length === 0) {
    return {
      success: false,
      appendedCount: 0,
      errorMessage: 'Không có dòng dữ liệu nào được chọn để đẩy lên Google Sheets.'
    }
  }

  const connectivity = await checkInternetConnectivity(options.connectivityOptions)
  if (!connectivity.online) {
    options.logger?.warn('Sheets', `Không có kết nối Internet khi đẩy Sheets: ${connectivity.errorMessage}`)
    return {
      success: false,
      appendedCount: 0,
      offline: true,
      errorMessage:
        connectivity.errorMessage ??
        'Không có kết nối Internet. Vui lòng kiểm tra mạng trước khi đẩy lên Google Sheets.'
    }
  }

  let spreadsheetId: string
  try {
    spreadsheetId = extractSpreadsheetId(options.googleSheetUrl)
  } catch (err) {
    return {
      success: false,
      appendedCount: 0,
      errorMessage: err instanceof Error ? err.message : String(err)
    }
  }

  const worksheetName = options.worksheetName.trim() || 'Leads'
  const adapter = options.adapter ?? createGoogleSheetsAdapter(options.credentials)

  try {
    options.logger?.info(
      'Sheets',
      `Đang đồng bộ ${options.rows.length} dòng lên Sheet "${worksheetName}"...`
    )

    await adapter.ensureWorksheetExists(spreadsheetId, worksheetName)
    const firstRow = await adapter.readFirstRow(spreadsheetId, worksheetName)
    const isEmptyHeader = firstRow.every((cell) => cell.length === 0)

    let headerCreated = false
    if (isEmptyHeader) {
      await adapter.appendRows(spreadsheetId, worksheetName, [[...SHEET_EXPORT_HEADERS]])
      headerCreated = true
      options.logger?.info('Sheets', `Đã tự động khởi tạo dòng tiêu đề cho "${worksheetName}".`)
    }

    const rowValues = options.rows.map((row) => leadRowToSheetCells(row))
    await adapter.appendRows(spreadsheetId, worksheetName, rowValues)

    options.logger?.info(
      'Sheets',
      `Đã đẩy thành công ${options.rows.length} dòng lên Google Sheets (${worksheetName}).`
    )

    return {
      success: true,
      appendedCount: options.rows.length,
      spreadsheetId,
      worksheetName,
      headerCreated
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err)
    const friendly =
      rawMsg.includes('403') || rawMsg.toLowerCase().includes('permission')
        ? `Không có quyền ghi vào Google Sheet. Hãy chia sẻ quyền Editor cho email Service Account (${options.credentials.client_email}).`
        : `Lỗi đẩy dữ liệu Google Sheets: ${rawMsg}`

    options.logger?.error('Sheets', friendly, err)
    return {
      success: false,
      appendedCount: 0,
      spreadsheetId,
      worksheetName,
      errorMessage: friendly
    }
  }
}
