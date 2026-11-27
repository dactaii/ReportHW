import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type {
  AppConfig,
  CredentialsImportResult,
  CsvExportResult,
  LeadRow,
  ScanRequest,
  SettingsSnapshot
} from '@shared/types'
import type { ConfigStore } from './core/config-store'
import { toVnDateInputString } from './core/date-range'
import type { RollingLogger } from './core/logger'
import { checkInternetConnectivity } from './core/network'
import { runLeadScanPipeline } from './core/report-pipeline'
import { buildLeadsCsvContent, pushRowsToGoogleSheets } from './core/sheets-exporter'

export interface RegisterIpcOptions {
  configStore: ConfigStore
  logger: RollingLogger
  getMainWindow: () => BrowserWindow | null
  onConfigUpdated: (config: AppConfig) => void
}

export function registerIpcHandlers(options: RegisterIpcOptions): () => void {
  const { configStore, logger, getMainWindow, onConfigUpdated } = options
  let activeScanController: AbortController | null = null

  const buildSnapshot = async (): Promise<SettingsSnapshot> => {
    const [config, credentials] = await Promise.all([
      configStore.loadConfig(),
      configStore.getCredentialsInfo()
    ])
    logger.registerSecrets([config.systemUserToken, config.geminiApiKey])
    return {
      config,
      credentials,
      userDataPath: configStore.getBaseDir(),
      logsPath: logger.getLogsDir(),
      appVersion: app.getVersion()
    }
  }

  const unsubscribeLogger = logger.subscribe((entry) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('hw:log-entry', entry)
    }
  })

  ipcMain.handle('hw:get-settings', async () => {
    return buildSnapshot()
  })

  ipcMain.handle('hw:save-config', async (_event, partial: Partial<AppConfig>) => {
    const updated = await configStore.saveConfig(partial)
    logger.registerSecrets([updated.systemUserToken, updated.geminiApiKey])
    logger.info('Settings', 'Đã lưu cấu hình hệ thống.')
    onConfigUpdated(updated)
    return buildSnapshot()
  })

  ipcMain.handle(
    'hw:import-credentials-path',
    async (_event, filePath: string): Promise<CredentialsImportResult> => {
      try {
        const credentials = await configStore.importCredentialsFromPath(filePath)
        logger.info(
          'Settings',
          `Đã nhập Service Account thành công (${credentials.clientEmail ?? 'unknown'}).`
        )
        return { success: true, credentials }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn('Settings', `Nhập credentials.json thất bại: ${msg}`)
        return { success: false, errorMessage: msg }
      }
    }
  )

  ipcMain.handle(
    'hw:import-credentials-json',
    async (_event, rawJson: string, sourceName?: string): Promise<CredentialsImportResult> => {
      try {
        const credentials = await configStore.importCredentialsFromJson(rawJson)
        logger.info(
          'Settings',
          `Đã nhập Service Account từ "${sourceName ?? 'credentials.json'}" (${credentials.clientEmail ?? ''}).`
        )
        return { success: true, credentials }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn('Settings', `Xác thực JSON credentials thất bại: ${msg}`)
        return { success: false, errorMessage: msg }
      }
    }
  )

  ipcMain.handle('hw:pick-credentials', async (): Promise<CredentialsImportResult> => {
    const win = getMainWindow()
    const result = win
      ? await dialog.showOpenDialog(win, {
          title: 'Chọn file Google Service Account (credentials.json)',
          filters: [{ name: 'JSON Credentials', extensions: ['json'] }],
          properties: ['openFile']
        })
      : await dialog.showOpenDialog({
          title: 'Chọn file Google Service Account (credentials.json)',
          filters: [{ name: 'JSON Credentials', extensions: ['json'] }],
          properties: ['openFile']
        })

    if (result.canceled || result.filePaths.length === 0) {
      return { success: false }
    }

    try {
      const credentials = await configStore.importCredentialsFromPath(result.filePaths[0])
      logger.info(
        'Settings',
        `Đã nhập Service Account từ hộp thoại chọn file (${credentials.clientEmail ?? ''}).`
      )
      return { success: true, credentials }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.warn('Settings', `Nhập credentials.json thất bại: ${msg}`)
      return { success: false, errorMessage: msg }
    }
  })

  ipcMain.handle('hw:clear-credentials', async () => {
    await configStore.clearCredentials()
    logger.info('Settings', 'Đã xóa file credentials.json khỏi bộ nhớ ứng dụng.')
    return buildSnapshot()
  })

  ipcMain.handle('hw:check-connectivity', async () => {
    return checkInternetConnectivity({ timeoutMs: 3000 })
  })

  ipcMain.handle('hw:start-scan', async (_event, request: ScanRequest) => {
    if (activeScanController) {
      activeScanController.abort()
    }

    const controller = new AbortController()
    activeScanController = controller

    try {
      const config = await configStore.loadConfig()
      logger.info(
        'AdsReport',
        `Bắt đầu quét hội thoại từ ${request.startDate} đến ${request.endDate} (UTC+7)...`
      )

      return await runLeadScanPipeline({
        config,
        request,
        signal: controller.signal,
        logger,
        onProgress: (progress) => {
          const win = getMainWindow()
          if (win && !win.isDestroyed()) {
            win.webContents.send('hw:scan-progress', progress)
          }
        }
      })
    } finally {
      if (activeScanController === controller) {
        activeScanController = null
      }
    }
  })

  ipcMain.handle('hw:cancel-job', async () => {
    if (activeScanController) {
      activeScanController.abort()
      activeScanController = null
      logger.info('AdsReport', 'Đã gửi tín hiệu hủy tiến trình đang chạy.')
      return { cancelled: true }
    }
    return { cancelled: false }
  })

  ipcMain.handle('hw:push-sheets', async (_event, rows: LeadRow[]) => {
    try {
      const [config, credentials] = await Promise.all([
        configStore.loadConfig(),
        configStore.readServiceAccountCredentials()
      ])
      logger.registerSecrets([credentials.private_key])

      return await pushRowsToGoogleSheets({
        rows,
        googleSheetUrl: config.googleSheetUrl,
        worksheetName: config.worksheetName,
        credentials,
        logger
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      logger.error('Sheets', 'Không thể chuẩn bị đẩy dữ liệu Google Sheets', err)
      return {
        success: false,
        appendedCount: 0,
        errorMessage: msg
      }
    }
  })

  ipcMain.handle(
    'hw:export-csv',
    async (_event, rows: LeadRow[], defaultFilename?: string): Promise<CsvExportResult> => {
      if (!rows || rows.length === 0) {
        return {
          success: false,
          errorMessage: 'Không có dữ liệu trong bảng để xuất CSV.'
        }
      }

      const fallbackName = defaultFilename ?? `hw-leads-${toVnDateInputString()}.csv`
      const win = getMainWindow()
      const saveResult = win
        ? await dialog.showSaveDialog(win, {
            title: 'Xuất báo cáo Lead ra file CSV',
            defaultPath: fallbackName,
            filters: [{ name: 'CSV (UTF-8 Excel)', extensions: ['csv'] }]
          })
        : await dialog.showSaveDialog({
            title: 'Xuất báo cáo Lead ra file CSV',
            defaultPath: fallbackName,
            filters: [{ name: 'CSV (UTF-8 Excel)', extensions: ['csv'] }]
          })

      if (saveResult.canceled || !saveResult.filePath) {
        return { success: false, canceled: true }
      }

      try {
        await mkdir(dirname(saveResult.filePath), { recursive: true })
        const csvContent = buildLeadsCsvContent(rows)
        await writeFile(saveResult.filePath, csvContent, 'utf8')
        logger.info('ExportCSV', `Đã xuất ${rows.length} dòng ra "${saveResult.filePath}".`)
        return {
          success: true,
          filePath: saveResult.filePath,
          exportedCount: rows.length
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.error('ExportCSV', 'Lỗi ghi file CSV', err)
        return {
          success: false,
          errorMessage: `Không thể ghi file CSV (kiểm tra xem file có đang mở trong Excel không): ${msg}`
        }
      }
    }
  )

  ipcMain.handle('hw:get-recent-logs', async () => {
    return logger.getRecentEntries()
  })

  ipcMain.handle('hw:open-logs-folder', async () => {
    try {
      await mkdir(logger.getLogsDir(), { recursive: true })
      const errMsg = await shell.openPath(logger.getLogsDir())
      return errMsg ? { ok: false, errorMessage: errMsg } : { ok: true }
    } catch (err) {
      return { ok: false, errorMessage: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('hw:open-userdata-folder', async () => {
    try {
      await mkdir(configStore.getBaseDir(), { recursive: true })
      const errMsg = await shell.openPath(configStore.getBaseDir())
      return errMsg ? { ok: false, errorMessage: errMsg } : { ok: true }
    } catch (err) {
      return { ok: false, errorMessage: err instanceof Error ? err.message : String(err) }
    }
  })

  ipcMain.handle('hw:open-external-url', async (_event, rawUrl: string) => {
    try {
      const parsed = new URL(rawUrl)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, errorMessage: 'Chỉ hỗ trợ mở đường dẫn HTTP/HTTPS an toàn.' }
      }
      await shell.openExternal(parsed.toString())
      return { ok: true }
    } catch (err) {
      return { ok: false, errorMessage: err instanceof Error ? err.message : String(err) }
    }
  })

  return () => {
    unsubscribeLogger()
    activeScanController?.abort()
  }
}
