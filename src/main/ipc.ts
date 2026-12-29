import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { isAdminRole } from '@shared/rbac'
import type {
  AppConfig,
  BulkFillAttendancePayload,
  CashflowCsvPreviewRequest,
  CashflowEntryRecord,
  CheckinHistoryFilters,
  ConfirmPaymentRequestPayload,
  ConvertTrialToMemberPayload,
  CreateBatchInventoryTxInput,
  CreateBatchStocktakePayload,
  CreateCashDrawerEntryPayload,
  CreateCashflowEntryPayload,
  CreateEmployeePayload,
  CreateInventoryTransactionPayload,
  CreateMemberCheckinPayload,
  CreateMemberWithPackagePayload,
  CreatePackageCatalogPayload,
  CreatePaymentConfirmationPayload,
  CreateRefundVoucherPayload,
  CreateRevenueOrderPayload,
  CreateTrialCheckinPayload,
  CredentialsImportResult,
  CsvExportResult,
  InventoryCsvImportFilesPayload,
  InventoryCsvPreviewResult,
  InventoryExportTab,
  InventoryOverviewResult,
  LeadRow,
  LegacyCsvFilesPayload,
  LegacyCsvPreviewResult,
  MarkRefundPaidPayload,
  MemberSummaryItem,
  MonthlyAttendanceMatrix,
  ParsedCashflowCsvEntry,
  PauseOrResumePackagePayload,
  PaymentConfirmationStatus,
  PayrollCsvImportFilesPayload,
  PayrollCsvPreviewResult,
  PayrollExportScope,
  QuickCreateMemberPayload,
  RejectPaymentRequestPayload,
  RenewOrUpgradePackagePayload,
  RevenueCsvImportFilesPayload,
  RevenueCsvPreviewResult,
  RevenueExportScope,
  ScanRequest,
  SettingsSnapshot,
  SubmitChallengeRefundPayload,
  TogglePackageActivePayload,
  UnifiedCheckinHistoryItem,
  UpdateCashDrawerEntryPayload,
  UpdateCashflowEntryPayload,
  UpdateEmployeePayload,
  UpdateInventoryProductAdminPayload,
  UpdateInventoryTransactionPayload,
  UpdateMemberCheckinPayload,
  UpdateMemberProfilePayload,
  UpdatePackageAdminPayload,
  UpdatePackageCatalogPayload,
  UpdatePackagePricePayload,
  UpdateRefundVoucherPayload,
  UpdateRevenueOrderPayload,
  UpdateTrialCheckinPayload,
  UpsertAttendanceCellPayload,
  UpsertPayrollAdjustmentPayload,
  UpsertPayrollMonthConfigPayload,
  UpsertRevenueFunnelPayload,
  WeeklyScheduleFilters
} from '@shared/types'
import type { ConfigStore } from './core/config-store'
import { toVnDateInputString } from './core/date-range'
import type { RollingLogger } from './core/logger'
import { checkInternetConnectivity } from './core/network'
import { runLeadScanPipeline } from './core/report-pipeline'
import { buildLeadsCsvContent, pushRowsToGoogleSheets } from './core/sheets-exporter'
import type { SupabaseAuthService } from './core/supabase/auth-service'
import {
  commitCashflowCsvImport,
  previewCashflowCsvImport
} from './core/supabase/cashflow-csv-importer'
import {
  buildCashflowCsvContent,
  type CashflowService
} from './core/supabase/cashflow-service'
import {
  buildCheckinsCsvContent,
  buildMonthlyMatrixCsvContent
} from './core/supabase/checkin-helpers'
import type { CheckinService } from './core/supabase/checkin-service'
import type { SupabaseClientManager } from './core/supabase/client-manager'
import {
  commitLegacyCsvImport,
  previewLegacyCsvImport
} from './core/supabase/csv-importer'
import {
  commitInventoryCsvImport,
  previewInventoryCsvImport
} from './core/supabase/inventory-csv-importer'
import {
  buildInventoryCsvContent,
  type InventoryService
} from './core/supabase/inventory-service'
import {
  buildMembersCsvContent,
  type MemberService
} from './core/supabase/member-service'
import type { PackageCatalogService } from './core/supabase/package-catalog-service'
import type { PaymentConfirmationService } from './core/supabase/payment-confirmation-service'
import {
  commitPayrollCsvImport,
  previewPayrollCsvImport
} from './core/supabase/payroll-csv-importer'
import {
  buildPayrollCsvContent,
  type PayrollService
} from './core/supabase/payroll-service'
import type { SupabaseRealtimeService } from './core/supabase/realtime-service'
import {
  commitRevenueCsvImport,
  previewRevenueCsvImport
} from './core/supabase/revenue-csv-importer'
import {
  buildRevenueCsvContent,
  type RevenueService
} from './core/supabase/revenue-service'
import type { AutoUpdaterService } from './updater'

export interface RegisterIpcOptions {
  configStore: ConfigStore
  logger: RollingLogger
  supabaseClientManager: SupabaseClientManager
  authService: SupabaseAuthService
  realtimeService: SupabaseRealtimeService
  checkinService: CheckinService
  memberService: MemberService
  cashflowService: CashflowService
  inventoryService: InventoryService
  payrollService: PayrollService
  revenueService: RevenueService
  paymentConfirmationService: PaymentConfirmationService
  packageCatalogService: PackageCatalogService
  updaterService: AutoUpdaterService
  getMainWindow: () => BrowserWindow | null
  onConfigUpdated: (config: AppConfig) => void
}

export function registerIpcHandlers(options: RegisterIpcOptions): () => void {
  const {
    configStore,
    logger,
    supabaseClientManager,
    authService,
    realtimeService,
    checkinService,
    memberService,
    cashflowService,
    inventoryService,
    payrollService,
    revenueService,
    paymentConfirmationService,
    packageCatalogService,
    updaterService,
    getMainWindow,
    onConfigUpdated
  } = options
  let activeScanController: AbortController | null = null

  const buildSnapshot = async (): Promise<SettingsSnapshot> => {
    const [config, credentials] = await Promise.all([
      configStore.loadConfig(),
      configStore.getCredentialsInfo()
    ])
    logger.registerSecrets([config.systemUserToken, config.geminiApiKey, config.supabaseAnonKey])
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

  const unsubscribeSupabaseStatus = realtimeService.onStatusChange((status) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('hw:supabase-status', status)
    }
  })

  const unsubscribeRealtimeUpdate = realtimeService.onUpdate((event) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('hw:checkin-realtime-update', event)
    }
  })

  const unsubscribeCashflowRealtimeUpdate = realtimeService.onCashflowUpdate((event) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('cashflow:realtime-update', event)
    }
  })

  const unsubscribeInventoryRealtimeUpdate = realtimeService.onInventoryUpdate((event) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('inventory:realtime-update', event)
    }
  })

  const unsubscribePayrollRealtimeUpdate = realtimeService.onPayrollUpdate((event) => {
    const user = authService.getCurrentUser()
    if (!user || !isAdminRole(user.role)) return
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('payroll:realtime-update', event)
    }
  })

  const unsubscribeRevenueRealtimeUpdate = realtimeService.onRevenueUpdate((event) => {
    const user = authService.getCurrentUser()
    if (!user || !isAdminRole(user.role)) return
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('revenue:realtime-update', event)
    }
  })

  const unsubscribePaymentConfirmationRealtime = realtimeService.onPaymentConfirmationUpdate(
    (event) => {
      const user = authService.getCurrentUser()
      if (!user || !isAdminRole(user.role)) return
      const win = getMainWindow()
      if (win && !win.isDestroyed()) {
        win.webContents.send('payment-confirmation:realtime-update', event)
      }
    }
  )

  const unsubscribeUpdaterStatus = updaterService.onStatusChange((status) => {
    const win = getMainWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('hw:update-status', status)
    }
  })

  // --------------------------------------------------------------------------
  // Auto-Updater IPC Handlers (accessible to all roles, incl. before login)
  // --------------------------------------------------------------------------

  ipcMain.handle('hw:updater-get-status', async () => {
    return updaterService.getStatus()
  })

  ipcMain.handle('hw:updater-check', async (_event, options?: { silent?: boolean }) => {
    return updaterService.checkForUpdates(options)
  })

  ipcMain.handle('hw:updater-download', async () => {
    return updaterService.downloadUpdate()
  })

  ipcMain.handle('hw:updater-quit-and-install', async () => {
    return updaterService.quitAndInstall()
  })

  // --------------------------------------------------------------------------
  // Existing v1.2.1 Settings, Ads Report & System IPC Handlers
  // --------------------------------------------------------------------------

  ipcMain.handle('hw:get-settings', async () => {
    return buildSnapshot()
  })

  ipcMain.handle('hw:save-config', async (_event, partial: Partial<AppConfig>) => {
    const currentUser = authService.getCurrentUser()
    // Defense-in-depth RBAC: Receptionist can only modify safe local UI preferences
    let safePartial = partial
    if (currentUser && !isAdminRole(currentUser.role)) {
      safePartial = {}
      if (partial.theme !== undefined) safePartial.theme = partial.theme
      if (partial.minimizeToTray !== undefined) safePartial.minimizeToTray = partial.minimizeToTray
      if (partial.enableAutoUpdate !== undefined)
        safePartial.enableAutoUpdate = partial.enableAutoUpdate
    }

    const updated = await configStore.saveConfig(safePartial)
    logger.registerSecrets([
      updated.systemUserToken,
      updated.geminiApiKey,
      updated.supabaseAnonKey
    ])
    if (safePartial.supabaseUrl !== undefined || safePartial.supabaseAnonKey !== undefined) {
      supabaseClientManager.configure(updated.supabaseUrl, updated.supabaseAnonKey, true)
    }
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

    if (win && !win.isDestroyed()) {
      win.focus()
      win.webContents.focus()
    }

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
      return saveCsvDialog({
        title: 'Xuất báo cáo Lead ra file CSV',
        defaultPath: fallbackName,
        content: buildLeadsCsvContent(rows),
        rowCount: rows.length,
        getMainWindow,
        logger
      })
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

  // --------------------------------------------------------------------------
  // v1.3.0 Supabase Auth & Connection IPC Handlers
  // --------------------------------------------------------------------------

  ipcMain.handle('hw:auth-get-session', async () => {
    return authService.getSessionState()
  })

  ipcMain.handle('hw:auth-sign-in', async (_event, email: string, password: string) => {
    return authService.signIn(email, password)
  })

  ipcMain.handle('hw:auth-sign-out', async () => {
    return authService.signOut()
  })

  ipcMain.handle('hw:auth-update-password', async (_event, newPassword: string) => {
    return authService.updatePassword(newPassword)
  })

  ipcMain.handle('hw:supabase-test', async (_event, url: string, anonKey: string) => {
    const res = await supabaseClientManager.testConnection(url, anonKey)
    return {
      success: res.ok,
      errorMessage: res.errorMessage
    }
  })

  ipcMain.handle('hw:supabase-status', async () => {
    return realtimeService.getStatus()
  })

  // --------------------------------------------------------------------------
  // v1.3.0 Check-in Module IPC Handlers
  // --------------------------------------------------------------------------

  ipcMain.handle('hw:checkin-list-coaches', async () => {
    return checkinService.listCoaches()
  })

  ipcMain.handle('hw:checkin-search-members', async (_event, query: string) => {
    return checkinService.searchMembersWithActivePackage(query)
  })

  ipcMain.handle(
    'hw:checkin-quick-create-member',
    async (_event, payload: QuickCreateMemberPayload) => {
      return checkinService.quickCreateMember(payload)
    }
  )

  ipcMain.handle(
    'hw:checkin-create-member',
    async (_event, payload: CreateMemberCheckinPayload) => {
      return checkinService.createMemberCheckin(payload)
    }
  )

  ipcMain.handle(
    'hw:checkin-update-member',
    async (_event, id: string, patch: UpdateMemberCheckinPayload) => {
      return checkinService.updateMemberCheckin(id, patch)
    }
  )

  ipcMain.handle('hw:checkin-delete-member', async (_event, id: string) => {
    return checkinService.deleteMemberCheckin(id)
  })

  ipcMain.handle(
    'hw:checkin-create-trial',
    async (_event, payload: CreateTrialCheckinPayload) => {
      return checkinService.createTrialCheckin(payload)
    }
  )

  ipcMain.handle(
    'hw:checkin-update-trial',
    async (_event, id: string, patch: UpdateTrialCheckinPayload) => {
      return checkinService.updateTrialCheckin(id, patch)
    }
  )

  ipcMain.handle('hw:checkin-delete-trial', async (_event, id: string) => {
    return checkinService.deleteTrialCheckin(id)
  })

  ipcMain.handle(
    'hw:checkin-convert-trial-to-member',
    async (_event, payload: ConvertTrialToMemberPayload) => {
      return checkinService.convertTrialCheckinToMember(payload)
    }
  )

  ipcMain.handle(
    'hw:checkin-weekly-schedule',
    async (_event, weekStartDate: string, filters?: WeeklyScheduleFilters) => {
      return checkinService.getWeeklySchedule(weekStartDate, filters)
    }
  )

  ipcMain.handle('hw:checkin-monthly-matrix', async (_event, year: number, month: number) => {
    return checkinService.getMonthlyAttendanceMatrix(year, month)
  })

  ipcMain.handle('hw:checkin-history', async (_event, filters?: CheckinHistoryFilters) => {
    return checkinService.listCheckinHistory(filters)
  })

  ipcMain.handle('hw:checkin-recent', async (_event, limit?: number) => {
    return checkinService.listRecentCheckins(limit)
  })

  ipcMain.handle('hw:checkin-list-challenge-notifications', async () => {
    return checkinService.listChallengeNotifications()
  })

  ipcMain.handle(
    'hw:checkin-export-csv',
    async (
      _event,
      rows: UnifiedCheckinHistoryItem[],
      defaultFilename?: string
    ): Promise<CsvExportResult> => {
      if (!rows || rows.length === 0) {
        return { success: false, errorMessage: 'Không có dữ liệu check-in để xuất CSV.' }
      }
      const fallbackName = defaultFilename ?? `hw-checkins-${toVnDateInputString()}.csv`
      return saveCsvDialog({
        title: 'Xuất lịch sử Check-in ra file CSV',
        defaultPath: fallbackName,
        content: buildCheckinsCsvContent(rows),
        rowCount: rows.length,
        getMainWindow,
        logger
      })
    }
  )

  ipcMain.handle(
    'hw:checkin-export-matrix-csv',
    async (
      _event,
      matrix: MonthlyAttendanceMatrix,
      defaultFilename?: string
    ): Promise<CsvExportResult> => {
      if (!matrix || matrix.rows.length === 0) {
        return { success: false, errorMessage: 'Không có dữ liệu điểm danh tháng để xuất CSV.' }
      }
      const fallbackName =
        defaultFilename ??
        `hw-diem-danh-T${String(matrix.month).padStart(2, '0')}-${matrix.year}.csv`
      return saveCsvDialog({
        title: 'Xuất bảng điểm danh tháng ra file CSV',
        defaultPath: fallbackName,
        content: buildMonthlyMatrixCsvContent(matrix),
        rowCount: matrix.rows.length,
        getMainWindow,
        logger
      })
    }
  )

  // --------------------------------------------------------------------------
  // v1.3.0 Legacy CSV Importer IPC Handlers (Admin only)
  // --------------------------------------------------------------------------

  ipcMain.handle(
    'hw:csv-preview-legacy',
    async (_event, files: LegacyCsvFilesPayload) => {
      try {
        const preview = previewLegacyCsvImport(files)
        return { success: true, data: preview }
      } catch (err) {
        return {
          success: false,
          errorMessage: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  ipcMain.handle(
    'hw:csv-commit-legacy',
    async (_event, preview: LegacyCsvPreviewResult) => {
      const user = authService.getCurrentUser()
      if (!user || !isAdminRole(user.role)) {
        return {
          success: false,
          importedMembers: 0,
          importedPackages: 0,
          importedMemberCheckins: 0,
          importedTrialCheckins: 0,
          warnings: [],
          errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền nhập dữ liệu CSV cũ.'
        }
      }

      try {
        const client = supabaseClientManager.getClient()
        const result = await commitLegacyCsvImport({
          client,
          preview,
          isAdmin: true,
          importedById: user.id,
          importedByName: user.fullName
        })
        if (result.success) {
          logger.info(
            'CsvImporter',
            `Đã nhập CSV cũ: ${result.importedMembers} HV, ${result.importedPackages} gói, ${result.importedMemberCheckins} check-in, ${result.importedTrialCheckins} trial.`
          )
        }
        return result
      } catch (err) {
        return {
          success: false,
          importedMembers: 0,
          importedPackages: 0,
          importedMemberCheckins: 0,
          importedTrialCheckins: 0,
          warnings: [],
          errorMessage: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  // --------------------------------------------------------------------------
  // v1.4.0 Members & Packages Module IPC Handlers
  // --------------------------------------------------------------------------

  const requireAdmin = (): { ok: true } | { ok: false; errorMessage: string } => {
    const user = authService.getCurrentUser()
    if (!user || !isAdminRole(user.role)) {
      return {
        ok: false,
        errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền thực hiện thao tác này.'
      }
    }
    return { ok: true }
  }

  ipcMain.handle('hw:members-list-summary', async () => {
    return memberService.listMembersWithSummary()
  })

  ipcMain.handle('hw:members-get-detail', async (_event, memberId: string) => {
    return memberService.getMemberDetail(memberId)
  })

  ipcMain.handle(
    'hw:members-check-phone-duplicate',
    async (_event, phone: string, excludeMemberId?: string) => {
      return memberService.checkPhoneDuplicate(phone, excludeMemberId)
    }
  )

  ipcMain.handle(
    'hw:members-create-with-package',
    async (_event, payload: CreateMemberWithPackagePayload) => {
      return memberService.createMemberWithPackage(payload)
    }
  )

  ipcMain.handle(
    'hw:members-update-profile',
    async (_event, memberId: string, patch: UpdateMemberProfilePayload) => {
      return memberService.updateMemberProfile(memberId, patch)
    }
  )

  ipcMain.handle(
    'hw:members-renew-package',
    async (_event, payload: RenewOrUpgradePackagePayload) => {
      return memberService.renewOrUpgradePackage(payload)
    }
  )

  ipcMain.handle(
    'hw:members-pause-resume-package',
    async (_event, payload: PauseOrResumePackagePayload) => {
      return memberService.pauseOrResumePackage(payload)
    }
  )

  ipcMain.handle(
    'hw:members-update-package-admin',
    async (_event, packageId: string, patch: UpdatePackageAdminPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return memberService.updatePackageAdmin(packageId, patch)
    }
  )

  ipcMain.handle('hw:members-delete-package-admin', async (_event, packageId: string) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return memberService.deletePackageAdmin(packageId)
  })

  ipcMain.handle('hw:members-delete-member-admin', async (_event, memberId: string) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return memberService.deleteMemberAdmin(memberId)
  })

  ipcMain.handle(
    'hw:members-export-csv',
    async (
      _event,
      rows: MemberSummaryItem[],
      defaultFilename?: string
    ): Promise<CsvExportResult> => {
      if (!rows || rows.length === 0) {
        return { success: false, errorMessage: 'Không có dữ liệu học viên để xuất CSV.' }
      }
      const fallbackName = defaultFilename ?? `hw-hoc-vien-${toVnDateInputString()}.csv`
      return saveCsvDialog({
        title: 'Xuất danh sách Học viên & Gói tập ra file CSV',
        defaultPath: fallbackName,
        content: buildMembersCsvContent(rows),
        rowCount: rows.length,
        getMainWindow,
        logger
      })
    }
  )

  // --------------------------------------------------------------------------
  // v1.5.0 Cashbook / Expenses & Income ("Chi và thu") IPC Handlers
  // --------------------------------------------------------------------------

  ipcMain.handle(
    'cashflow:list-month',
    async (_event, params: { year: number; month: number; sortOrder?: 'desc' | 'asc' }) => {
      return cashflowService.listMonth(params)
    }
  )

  ipcMain.handle('cashflow:create', async (_event, payload: CreateCashflowEntryPayload) => {
    return cashflowService.createEntry(payload)
  })

  ipcMain.handle(
    'cashflow:update',
    async (_event, id: string, patch: UpdateCashflowEntryPayload) => {
      return cashflowService.updateEntry(id, patch)
    }
  )

  ipcMain.handle('cashflow:delete', async (_event, id: string) => {
    return cashflowService.deleteEntry(id)
  })

  ipcMain.handle(
    'cashflow:export-csv',
    async (
      _event,
      entries: CashflowEntryRecord[],
      dailyNetMap: Record<string, number>,
      defaultFilename?: string
    ): Promise<CsvExportResult> => {
      if (!entries || entries.length === 0) {
        return { success: false, errorMessage: 'Không có phiếu Thu/Chi nào để xuất CSV.' }
      }
      const fallbackName = defaultFilename ?? `hw-chi-va-thu-${toVnDateInputString()}.csv`
      return saveCsvDialog({
        title: 'Xuất Sổ Chi và thu ra file CSV',
        defaultPath: fallbackName,
        content: buildCashflowCsvContent(entries, dailyNetMap ?? {}),
        rowCount: entries.length,
        getMainWindow,
        logger
      })
    }
  )

  ipcMain.handle(
    'cashflow:preview-csv-import',
    async (_event, request: CashflowCsvPreviewRequest) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      try {
        const preview = previewCashflowCsvImport(request)
        return { success: true, data: preview }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn('CashflowCsvImporter', `Lỗi xem trước CSV Chi & Thu: ${msg}`)
        return { success: false, errorMessage: msg }
      }
    }
  )

  ipcMain.handle(
    'cashflow:commit-csv-import',
    async (
      _event,
      entries: ParsedCashflowCsvEntry[],
      options?: { skipDuplicates?: boolean }
    ) => {
      const check = requireAdmin()
      if (!check.ok) {
        return {
          success: false,
          importedCount: 0,
          skippedDuplicates: 0,
          warnings: [],
          errorMessage: check.errorMessage
        }
      }

      const client = supabaseClientManager.getClientOrNull()
      if (!client) {
        return {
          success: false,
          importedCount: 0,
          skippedDuplicates: 0,
          warnings: [],
          errorMessage: 'Chưa cấu hình máy chủ Supabase.'
        }
      }

      const net = await checkInternetConnectivity({ timeoutMs: 2500 })
      if (!net.online) {
        return {
          success: false,
          importedCount: 0,
          skippedDuplicates: 0,
          warnings: [],
          errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
        }
      }

      try {
        const result = await commitCashflowCsvImport(
          client,
          entries,
          authService.getCurrentUser(),
          options
        )
        if (result.success) {
          logger.info(
            'CashflowCsvImporter',
            `Đã nhập ${result.importedCount} phiếu Thu/Chi từ CSV (bỏ qua ${result.skippedDuplicates} dòng trùng).`
          )
        }
        return result
      } catch (err) {
        return {
          success: false,
          importedCount: 0,
          skippedDuplicates: 0,
          warnings: [],
          errorMessage: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  // --------------------------------------------------------------------------
  // v1.6.0 / v1.6.1 Water, Gear Inventory & Cash Drawer ("Kiểm kê nước") IPC Handlers
  // Open to all active authenticated users (admin & receptionist)
  // --------------------------------------------------------------------------

  const requireAuthenticated = (): { ok: true } | { ok: false; errorMessage: string } => {
    const user = authService.getCurrentUser()
    if (!user) {
      return {
        ok: false,
        errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
      }
    }
    return { ok: true }
  }

  ipcMain.handle(
    'inventory:get-overview',
    async (_event, params?: { dateRange?: { from?: string; to?: string } }) => {
      return inventoryService.getOverview(params)
    }
  )

  ipcMain.handle(
    'inventory:create-transaction',
    async (_event, payload: CreateInventoryTransactionPayload) => {
      return inventoryService.createTransaction(payload)
    }
  )

  ipcMain.handle(
    'inventory:create-batch-transactions',
    async (_event, payload: CreateBatchInventoryTxInput) => {
      const check = requireAuthenticated()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return inventoryService.createBatchTransactions(payload)
    }
  )

  ipcMain.handle(
    'inventory:update-transaction',
    async (_event, id: string, patch: UpdateInventoryTransactionPayload) => {
      return inventoryService.updateTransaction(id, patch)
    }
  )

  ipcMain.handle('inventory:delete-transaction', async (_event, id: string) => {
    return inventoryService.deleteTransaction(id)
  })

  ipcMain.handle(
    'inventory:create-batch-stocktake',
    async (_event, payload: CreateBatchStocktakePayload) => {
      return inventoryService.createBatchStocktake(payload)
    }
  )

  ipcMain.handle('inventory:delete-stocktake', async (_event, id: string) => {
    return inventoryService.deleteStocktake(id)
  })

  ipcMain.handle(
    'inventory:create-cash-drawer-entry',
    async (_event, payload: CreateCashDrawerEntryPayload) => {
      return inventoryService.createCashDrawerEntry(payload)
    }
  )

  ipcMain.handle(
    'inventory:update-cash-drawer-entry',
    async (_event, id: string, patch: UpdateCashDrawerEntryPayload) => {
      return inventoryService.updateCashDrawerEntry(id, patch)
    }
  )

  ipcMain.handle('inventory:delete-cash-drawer-entry', async (_event, id: string) => {
    return inventoryService.deleteCashDrawerEntry(id)
  })

  ipcMain.handle(
    'inventory:update-product-admin',
    async (_event, productId: string, patch: UpdateInventoryProductAdminPayload) => {
      const check = requireAuthenticated()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return inventoryService.updateProductAdmin(productId, patch)
    }
  )

  ipcMain.handle(
    'inventory:update-opening-cash-admin',
    async (_event, openingBalance: number) => {
      const check = requireAuthenticated()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return inventoryService.updateOpeningCashAdmin(openingBalance)
    }
  )

  ipcMain.handle(
    'inventory:export-csv',
    async (
      _event,
      params: {
        tab: InventoryExportTab
        overview: InventoryOverviewResult
        defaultFilename?: string
      }
    ): Promise<CsvExportResult> => {
      if (!params?.overview) {
        return { success: false, errorMessage: 'Không có dữ liệu để xuất CSV.' }
      }
      const { content, rowCount } = buildInventoryCsvContent(params.tab, params.overview)
      if (rowCount === 0) {
        return { success: false, errorMessage: 'Bảng hiện tại chưa có dữ liệu để xuất CSV.' }
      }
      const tabNames: Record<InventoryExportTab, string> = {
        water_tx: 'giao-dich-nuoc',
        gear_tx: 'gang-tay-bang-da',
        stocktakes: 'lich-su-kiem-nuoc',
        cash_drawer: 'kiem-ke-tien-mat'
      }
      const fallbackName =
        params.defaultFilename ?? `hw-${tabNames[params.tab]}-${toVnDateInputString()}.csv`
      return saveCsvDialog({
        title: 'Xuất dữ liệu Kiểm kê nước ra file CSV',
        defaultPath: fallbackName,
        content,
        rowCount,
        getMainWindow,
        logger
      })
    }
  )

  ipcMain.handle(
    'inventory:preview-csv-import',
    async (_event, files: InventoryCsvImportFilesPayload) => {
      const check = requireAuthenticated()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      try {
        const preview = previewInventoryCsvImport(files)
        return { success: true, data: preview }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn('InventoryCsvImporter', `Lỗi xem trước CSV Kiểm kê nước: ${msg}`)
        return { success: false, errorMessage: msg }
      }
    }
  )

  ipcMain.handle(
    'inventory:commit-csv-import',
    async (_event, preview: InventoryCsvPreviewResult) => {
      const check = requireAuthenticated()
      if (!check.ok) {
        return {
          success: false,
          importedWaterTx: 0,
          importedGearTx: 0,
          importedStocktakes: 0,
          importedCashDrawer: 0,
          warnings: [],
          errorMessage: check.errorMessage
        }
      }

      const client = supabaseClientManager.getClientOrNull()
      if (!client) {
        return {
          success: false,
          importedWaterTx: 0,
          importedGearTx: 0,
          importedStocktakes: 0,
          importedCashDrawer: 0,
          warnings: [],
          errorMessage: 'Chưa cấu hình máy chủ Supabase.'
        }
      }

      const net = await checkInternetConnectivity({ timeoutMs: 2500 })
      if (!net.online) {
        return {
          success: false,
          importedWaterTx: 0,
          importedGearTx: 0,
          importedStocktakes: 0,
          importedCashDrawer: 0,
          warnings: [],
          errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
        }
      }

      try {
        const result = await commitInventoryCsvImport(
          client,
          preview,
          authService.getCurrentUser()
        )
        if (result.success) {
          logger.info(
            'InventoryCsvImporter',
            `Đã nhập CSV Kiểm kê nước: ${result.importedWaterTx} GD nước, ${result.importedGearTx} GD phụ kiện, ${result.importedStocktakes} kiểm kho, ${result.importedCashDrawer} phiếu tiền mặt.`
          )
        }
        return result
      } catch (err) {
        return {
          success: false,
          importedWaterTx: 0,
          importedGearTx: 0,
          importedStocktakes: 0,
          importedCashDrawer: 0,
          warnings: [],
          errorMessage: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  // --------------------------------------------------------------------------
  // v1.7.0 Staff Attendance, Payroll & HR Directory ("Bảng chấm công")
  // STRICTLY ADMIN-ONLY: Every single handler enforces requireAdmin()
  // --------------------------------------------------------------------------

  ipcMain.handle('payroll:get-month-data', async (_event, params: { yearMonth: string }) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return payrollService.getMonthData(params.yearMonth)
  })

  ipcMain.handle(
    'payroll:upsert-attendance-cell',
    async (_event, payload: UpsertAttendanceCellPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return payrollService.upsertAttendanceCell(payload)
    }
  )

  ipcMain.handle(
    'payroll:bulk-fill-attendance',
    async (_event, payload: BulkFillAttendancePayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return payrollService.bulkFillAttendance(payload)
    }
  )

  ipcMain.handle(
    'payroll:upsert-month-config',
    async (_event, payload: UpsertPayrollMonthConfigPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return payrollService.upsertMonthConfig(payload)
    }
  )

  ipcMain.handle(
    'payroll:upsert-adjustment',
    async (_event, payload: UpsertPayrollAdjustmentPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return payrollService.upsertAdjustment(payload)
    }
  )

  ipcMain.handle(
    'payroll:mark-all-paid',
    async (_event, params: { yearMonth: string; employeeIds: string[] }) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return payrollService.markAllPaid(params.yearMonth, params.employeeIds)
    }
  )

  ipcMain.handle('payroll:create-employee', async (_event, payload: CreateEmployeePayload) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return payrollService.createEmployee(payload)
  })

  ipcMain.handle(
    'payroll:update-employee',
    async (_event, id: string, patch: UpdateEmployeePayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return payrollService.updateEmployee(id, patch)
    }
  )

  ipcMain.handle(
    'payroll:toggle-employee-active',
    async (_event, id: string, isActive: boolean) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return payrollService.toggleEmployeeActive(id, isActive)
    }
  )

  ipcMain.handle('payroll:delete-employee', async (_event, id: string) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return payrollService.deleteEmployee(id)
  })

  ipcMain.handle('payroll:next-employee-code', async () => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return payrollService.getNextEmployeeCode()
  })

  ipcMain.handle(
    'payroll:export-csv',
    async (
      _event,
      params: { yearMonth: string; scope: PayrollExportScope; defaultFilename?: string }
    ): Promise<CsvExportResult> => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }

      const monthRes = await payrollService.getMonthData(params.yearMonth)
      if (!monthRes.success || !monthRes.data) {
        return {
          success: false,
          errorMessage: monthRes.errorMessage ?? 'Không thể tải dữ liệu để xuất CSV.'
        }
      }

      const { content, rowCount } = buildPayrollCsvContent(params.scope, monthRes.data)
      if (rowCount === 0) {
        return { success: false, errorMessage: 'Chưa có dữ liệu để xuất CSV.' }
      }

      const scopeNames: Record<PayrollExportScope, string> = {
        attendance: `bang-cham-cong-${params.yearMonth}`,
        payroll: `bang-luong-${params.yearMonth}`,
        employees: `danh-ba-nhan-su-${toVnDateInputString()}`
      }
      const fallbackName = params.defaultFilename ?? `hw-${scopeNames[params.scope]}.csv`

      return saveCsvDialog({
        title: 'Xuất dữ liệu Bảng chấm công & Lương ra file CSV',
        defaultPath: fallbackName,
        content,
        rowCount,
        getMainWindow,
        logger
      })
    }
  )

  ipcMain.handle(
    'payroll:preview-csv-import',
    async (_event, files: PayrollCsvImportFilesPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      try {
        const preview = previewPayrollCsvImport(files)
        return { success: true, data: preview }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn('PayrollCsvImporter', `Lỗi xem trước CSV Chấm công & Lương: ${msg}`)
        return { success: false, errorMessage: msg }
      }
    }
  )

  ipcMain.handle(
    'payroll:commit-csv-import',
    async (_event, preview: PayrollCsvPreviewResult) => {
      const check = requireAdmin()
      if (!check.ok) {
        return {
          success: false,
          importedEmployees: 0,
          importedAttendance: 0,
          importedAdjustments: 0,
          warnings: [],
          errorMessage: check.errorMessage
        }
      }

      const client = supabaseClientManager.getClientOrNull()
      if (!client) {
        return {
          success: false,
          importedEmployees: 0,
          importedAttendance: 0,
          importedAdjustments: 0,
          warnings: [],
          errorMessage: 'Chưa cấu hình máy chủ Supabase.'
        }
      }

      const net = await checkInternetConnectivity({ timeoutMs: 2500 })
      if (!net.online) {
        return {
          success: false,
          importedEmployees: 0,
          importedAttendance: 0,
          importedAdjustments: 0,
          warnings: [],
          errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
        }
      }

      try {
        const result = await commitPayrollCsvImport(
          client,
          preview,
          authService.getCurrentUser()
        )
        if (result.success) {
          logger.info(
            'PayrollCsvImporter',
            `Đã nhập CSV Bảng chấm công (${preview.yearMonth}): ${result.importedEmployees} nhân sự, ${result.importedAttendance} ô công, ${result.importedAdjustments} điều chỉnh lương.`
          )
        }
        return result
      } catch (err) {
        return {
          success: false,
          importedEmployees: 0,
          importedAttendance: 0,
          importedAdjustments: 0,
          warnings: [],
          errorMessage: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  // --------------------------------------------------------------------------
  // v1.8.0 Revenue, Tuition Orders, Challenge Refunds & Funnel ("Doanh thu")
  // STRICTLY ADMIN-ONLY: Every single handler enforces requireAdmin()
  // --------------------------------------------------------------------------

  ipcMain.handle('revenue:get-overview', async (_event, params: { yearMonth: string }) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return revenueService.getOverview(params.yearMonth)
  })

  ipcMain.handle('revenue:create-order', async (_event, payload: CreateRevenueOrderPayload) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return revenueService.createOrder(payload)
  })

  ipcMain.handle(
    'revenue:update-order',
    async (_event, id: string, patch: UpdateRevenueOrderPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return revenueService.updateOrder(id, patch)
    }
  )

  ipcMain.handle('revenue:delete-order', async (_event, id: string) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return revenueService.deleteOrder(id)
  })

  ipcMain.handle(
    'revenue:mark-installment2-paid',
    async (_event, params: { orderId: string; paidDate: string }) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return revenueService.markInstallment2Paid(params.orderId, params.paidDate)
    }
  )

  ipcMain.handle(
    'revenue:collect-installment',
    async (_event, payload: import('@shared/types').CollectInstallmentPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return revenueService.collectOrderInstallment(payload)
    }
  )

  ipcMain.handle(
    'revenue:create-refund-voucher',
    async (_event, payload: CreateRefundVoucherPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return revenueService.createRefundVoucher(payload)
    }
  )

  ipcMain.handle(
    'revenue:update-refund-voucher',
    async (_event, id: string, patch: UpdateRefundVoucherPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return revenueService.updateRefundVoucher(id, patch)
    }
  )

  ipcMain.handle('revenue:delete-refund-voucher', async (_event, id: string) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return revenueService.deleteRefundVoucher(id)
  })

  ipcMain.handle('revenue:mark-refund-paid', async (_event, payload: MarkRefundPaidPayload) => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return revenueService.markRefundPaid(payload)
  })

  ipcMain.handle(
    'revenue:update-package-price',
    async (_event, payload: UpdatePackagePricePayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return revenueService.updatePackagePrice(payload)
    }
  )

  ipcMain.handle(
    'revenue:upsert-funnel-stats',
    async (_event, payload: UpsertRevenueFunnelPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return revenueService.upsertFunnelStats(payload)
    }
  )

  ipcMain.handle(
    'revenue:export-csv',
    async (
      _event,
      params: { yearMonth: string; scope: RevenueExportScope; defaultFilename?: string }
    ): Promise<CsvExportResult> => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }

      const overviewRes = await revenueService.getOverview(params.yearMonth)
      if (!overviewRes.success || !overviewRes.data) {
        return {
          success: false,
          errorMessage: overviewRes.errorMessage ?? 'Không thể tải dữ liệu Doanh thu để xuất CSV.'
        }
      }

      const { content, rowCount } = buildRevenueCsvContent(params.scope, overviewRes.data)
      if (rowCount === 0) {
        return { success: false, errorMessage: 'Chưa có dữ liệu để xuất CSV.' }
      }

      const scopeNames: Record<RevenueExportScope, string> = {
        monthly_summary: 'tong-hop-doanh-thu',
        orders: 'so-don-hoc-vien',
        refunds: 'phieu-chi-hoan-tien'
      }
      const fallbackName =
        params.defaultFilename ?? `hw-${scopeNames[params.scope]}-${params.yearMonth}.csv`

      return saveCsvDialog({
        title: 'Xuất báo cáo Doanh thu ra file CSV',
        defaultPath: fallbackName,
        content,
        rowCount,
        getMainWindow,
        logger
      })
    }
  )

  ipcMain.handle(
    'revenue:preview-csv-import',
    async (_event, files: RevenueCsvImportFilesPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      try {
        const preview = previewRevenueCsvImport(files)
        return { success: true, data: preview }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        logger.warn('RevenueCsvImporter', `Lỗi xem trước CSV Doanh thu: ${msg}`)
        return { success: false, errorMessage: msg }
      }
    }
  )

  ipcMain.handle(
    'revenue:commit-csv-import',
    async (_event, preview: RevenueCsvPreviewResult) => {
      const check = requireAdmin()
      if (!check.ok) {
        return {
          success: false,
          importedOrders: 0,
          importedRefunds: 0,
          linkedMembers: 0,
          warnings: [],
          errorMessage: check.errorMessage
        }
      }

      const client = supabaseClientManager.getClientOrNull()
      if (!client) {
        return {
          success: false,
          importedOrders: 0,
          importedRefunds: 0,
          linkedMembers: 0,
          warnings: [],
          errorMessage: 'Chưa cấu hình máy chủ Supabase.'
        }
      }

      const net = await checkInternetConnectivity({ timeoutMs: 2500 })
      if (!net.online) {
        return {
          success: false,
          importedOrders: 0,
          importedRefunds: 0,
          linkedMembers: 0,
          warnings: [],
          errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
        }
      }

      try {
        const result = await commitRevenueCsvImport(
          client,
          preview,
          authService.getCurrentUser()
        )
        if (result.success) {
          logger.info(
            'RevenueCsvImporter',
            `Đã nhập CSV Doanh thu: ${result.importedOrders} đơn (${result.linkedMembers} liên kết HV), ${result.importedRefunds} phiếu chi hoàn tiền.`
          )
        }
        return result
      } catch (err) {
        return {
          success: false,
          importedOrders: 0,
          importedRefunds: 0,
          linkedMembers: 0,
          warnings: [],
          errorMessage: err instanceof Error ? err.message : String(err)
        }
      }
    }
  )

  // --------------------------------------------------------------------------
  // v1.8.5 Closed-Loop Membership Payment Confirmations IPC Handlers
  // --------------------------------------------------------------------------

  ipcMain.handle('payment:list-package-prices', async () => {
    const check = requireAuthenticated()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return paymentConfirmationService.listPackagePrices()
  })

  ipcMain.handle(
    'payment:create-confirmation',
    async (_event, payload: CreatePaymentConfirmationPayload) => {
      const check = requireAuthenticated()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return paymentConfirmationService.createPendingConfirmation(payload)
    }
  )

  ipcMain.handle(
    'payment:list-confirmations',
    async (_event, params?: { status?: PaymentConfirmationStatus | 'all'; limit?: number }) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return paymentConfirmationService.listPaymentConfirmations(params)
    }
  )

  ipcMain.handle('payment:get-pending-count', async () => {
    const check = requireAdmin()
    if (!check.ok) return { success: false, errorMessage: check.errorMessage }
    return paymentConfirmationService.getPendingCount()
  })

  ipcMain.handle(
    'payment:confirm-request',
    async (_event, payload: ConfirmPaymentRequestPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return paymentConfirmationService.confirmPaymentRequest(payload)
    }
  )

  ipcMain.handle(
    'payment:reject-request',
    async (_event, payload: RejectPaymentRequestPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return paymentConfirmationService.rejectPaymentRequest(payload)
    }
  )

  ipcMain.handle(
    'payment:submit-challenge-refund',
    async (_event, payload: SubmitChallengeRefundPayload) => {
      const check = requireAuthenticated()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return paymentConfirmationService.submitChallengeRefundRequest(payload)
    }
  )

  // --------------------------------------------------------------------------
  // v1.8.6 Safe Package & Price Catalog Manager IPC Handlers
  // --------------------------------------------------------------------------

  ipcMain.handle(
    'package-catalog:list',
    async (_event, params?: { includeInactive?: boolean }) => {
      const check = requireAuthenticated()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      if (params?.includeInactive) {
        const adminCheck = requireAdmin()
        if (!adminCheck.ok) return { success: false, errorMessage: adminCheck.errorMessage }
      }
      return packageCatalogService.listPackages(params)
    }
  )

  ipcMain.handle(
    'package-catalog:create',
    async (_event, payload: CreatePackageCatalogPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return packageCatalogService.createPackageAdmin(payload)
    }
  )

  ipcMain.handle(
    'package-catalog:update',
    async (_event, payload: UpdatePackageCatalogPayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return packageCatalogService.updatePackageAdmin(payload)
    }
  )

  ipcMain.handle(
    'package-catalog:toggle-active',
    async (_event, payload: TogglePackageActivePayload) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return packageCatalogService.togglePackageActiveAdmin(payload)
    }
  )

  ipcMain.handle(
    'package-catalog:history',
    async (_event, limit?: number) => {
      const check = requireAdmin()
      if (!check.ok) return { success: false, errorMessage: check.errorMessage }
      return packageCatalogService.listPriceHistory(limit)
    }
  )

  return () => {
    unsubscribeLogger()
    unsubscribeSupabaseStatus()
    unsubscribeRealtimeUpdate()
    unsubscribeCashflowRealtimeUpdate()
    unsubscribeInventoryRealtimeUpdate()
    unsubscribePayrollRealtimeUpdate()
    unsubscribeRevenueRealtimeUpdate()
    unsubscribePaymentConfirmationRealtime()
    unsubscribeUpdaterStatus()
    activeScanController?.abort()
  }
}

async function saveCsvDialog(options: {
  title: string
  defaultPath: string
  content: string
  rowCount: number
  getMainWindow: () => BrowserWindow | null
  logger: RollingLogger
}): Promise<CsvExportResult> {
  const { title, defaultPath, content, rowCount, getMainWindow, logger } = options
  const win = getMainWindow()
  const saveResult = win
    ? await dialog.showSaveDialog(win, {
        title,
        defaultPath,
        filters: [{ name: 'CSV (UTF-8 Excel)', extensions: ['csv'] }]
      })
    : await dialog.showSaveDialog({
        title,
        defaultPath,
        filters: [{ name: 'CSV (UTF-8 Excel)', extensions: ['csv'] }]
      })

  if (win && !win.isDestroyed()) {
    win.focus()
    win.webContents.focus()
  }

  if (saveResult.canceled || !saveResult.filePath) {
    return { success: false, canceled: true }
  }

  try {
    await mkdir(dirname(saveResult.filePath), { recursive: true })
    await writeFile(saveResult.filePath, content, 'utf8')
    logger.info('ExportCSV', `Đã xuất ${rowCount} dòng ra "${saveResult.filePath}".`)
    return {
      success: true,
      filePath: saveResult.filePath,
      exportedCount: rowCount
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
