import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppConfig,
  AppUpdateStatus,
  BulkFillAttendancePayload,
  CashflowCsvPreviewRequest,
  CashflowEntryRecord,
  CashflowRealtimeEvent,
  CheckinHistoryFilters,
  CheckinRealtimeEvent,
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
  HwDesktopApi,
  InventoryCsvImportFilesPayload,
  InventoryCsvPreviewResult,
  InventoryExportTab,
  InventoryOverviewResult,
  InventoryRealtimeEvent,
  LeadRow,
  LegacyCsvFilesPayload,
  LegacyCsvPreviewResult,
  LogEntry,
  MarkRefundPaidPayload,
  MemberSummaryItem,
  ModuleId,
  MonthlyAttendanceMatrix,
  ParsedCashflowCsvEntry,
  PauseOrResumePackagePayload,
  PaymentConfirmationRealtimeEvent,
  PaymentConfirmationStatus,
  PayrollCsvImportFilesPayload,
  PayrollCsvPreviewResult,
  PayrollExportScope,
  PayrollRealtimeEvent,
  QuickCreateMemberPayload,
  RejectPaymentRequestPayload,
  RenewOrUpgradePackagePayload,
  RevenueCsvImportFilesPayload,
  RevenueCsvPreviewResult,
  RevenueExportScope,
  RevenueRealtimeEvent,
  ScanProgressEvent,
  ScanRequest,
  SubmitChallengeRefundPayload,
  SupabaseConnectionStatus,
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

const hwApi: HwDesktopApi & { getPathForFile: (file: File) => string } = {
  getSettings: () => ipcRenderer.invoke('hw:get-settings'),
  saveConfig: (partial: Partial<AppConfig>) => ipcRenderer.invoke('hw:save-config', partial),
  importCredentialsFromPath: (filePath: string) =>
    ipcRenderer.invoke('hw:import-credentials-path', filePath),
  importCredentialsFromJson: (rawJson: string, sourceName?: string) =>
    ipcRenderer.invoke('hw:import-credentials-json', rawJson, sourceName),
  pickAndImportCredentials: () => ipcRenderer.invoke('hw:pick-credentials'),
  clearCredentials: () => ipcRenderer.invoke('hw:clear-credentials'),
  checkConnectivity: () => ipcRenderer.invoke('hw:check-connectivity'),
  startScan: (request: ScanRequest) => ipcRenderer.invoke('hw:start-scan', request),
  cancelActiveJob: () => ipcRenderer.invoke('hw:cancel-job'),
  pushToSheets: (rows: LeadRow[]) => ipcRenderer.invoke('hw:push-sheets', rows),
  exportCsv: (rows: LeadRow[], defaultFilename?: string) =>
    ipcRenderer.invoke('hw:export-csv', rows, defaultFilename),
  getRecentLogs: () => ipcRenderer.invoke('hw:get-recent-logs'),
  openLogsFolder: () => ipcRenderer.invoke('hw:open-logs-folder'),
  openUserDataFolder: () => ipcRenderer.invoke('hw:open-userdata-folder'),
  openExternalUrl: (url: string) => ipcRenderer.invoke('hw:open-external-url', url),

  getUpdateStatus: () => ipcRenderer.invoke('hw:updater-get-status'),
  checkForUpdates: (options?: { silent?: boolean }) =>
    ipcRenderer.invoke('hw:updater-check', options),
  downloadUpdate: () => ipcRenderer.invoke('hw:updater-download'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('hw:updater-quit-and-install'),
  onUpdateStatusChange: (callback: (status: AppUpdateStatus) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: AppUpdateStatus): void => {
      callback(payload)
    }
    ipcRenderer.on('hw:update-status', handler)
    return () => {
      ipcRenderer.removeListener('hw:update-status', handler)
    }
  },

  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },

  onScanProgress: (callback: (event: ScanProgressEvent) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: ScanProgressEvent): void => {
      callback(payload)
    }
    ipcRenderer.on('hw:scan-progress', handler)
    return () => {
      ipcRenderer.removeListener('hw:scan-progress', handler)
    }
  },

  onLogEntry: (callback: (entry: LogEntry) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: LogEntry): void => {
      callback(payload)
    }
    ipcRenderer.on('hw:log-entry', handler)
    return () => {
      ipcRenderer.removeListener('hw:log-entry', handler)
    }
  },

  onNavigate: (callback: (moduleId: ModuleId) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, moduleId: ModuleId): void => {
      callback(moduleId)
    }
    ipcRenderer.on('hw:navigate', handler)
    return () => {
      ipcRenderer.removeListener('hw:navigate', handler)
    }
  },

  // Supabase Auth & Connection (v1.3.0)
  getAuthSession: () => ipcRenderer.invoke('hw:auth-get-session'),
  signIn: (email: string, password: string) =>
    ipcRenderer.invoke('hw:auth-sign-in', email, password),
  signOut: () => ipcRenderer.invoke('hw:auth-sign-out'),
  updatePassword: (newPassword: string) =>
    ipcRenderer.invoke('hw:auth-update-password', newPassword),
  testSupabaseConnection: (url: string, anonKey: string) =>
    ipcRenderer.invoke('hw:supabase-test', url, anonKey),
  getSupabaseConnectionStatus: () => ipcRenderer.invoke('hw:supabase-status'),

  onSupabaseStatusChange: (callback: (status: SupabaseConnectionStatus) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      status: SupabaseConnectionStatus
    ): void => {
      callback(status)
    }
    ipcRenderer.on('hw:supabase-status', handler)
    return () => {
      ipcRenderer.removeListener('hw:supabase-status', handler)
    }
  },

  onCheckinRealtimeUpdate: (callback: (event: CheckinRealtimeEvent) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: CheckinRealtimeEvent
    ): void => {
      callback(payload)
    }
    ipcRenderer.on('hw:checkin-realtime-update', handler)
    return () => {
      ipcRenderer.removeListener('hw:checkin-realtime-update', handler)
    }
  },

  // Check-in Module (v1.3.0)
  listCoaches: () => ipcRenderer.invoke('hw:checkin-list-coaches'),
  searchMembersWithActivePackage: (query: string) =>
    ipcRenderer.invoke('hw:checkin-search-members', query),
  quickCreateMember: (payload: QuickCreateMemberPayload) =>
    ipcRenderer.invoke('hw:checkin-quick-create-member', payload),
  createMemberCheckin: (payload: CreateMemberCheckinPayload) =>
    ipcRenderer.invoke('hw:checkin-create-member', payload),
  updateMemberCheckin: (id: string, patch: UpdateMemberCheckinPayload) =>
    ipcRenderer.invoke('hw:checkin-update-member', id, patch),
  deleteMemberCheckin: (id: string) => ipcRenderer.invoke('hw:checkin-delete-member', id),
  createTrialCheckin: (payload: CreateTrialCheckinPayload) =>
    ipcRenderer.invoke('hw:checkin-create-trial', payload),
  updateTrialCheckin: (id: string, patch: UpdateTrialCheckinPayload) =>
    ipcRenderer.invoke('hw:checkin-update-trial', id, patch),
  deleteTrialCheckin: (id: string) => ipcRenderer.invoke('hw:checkin-delete-trial', id),
  convertTrialCheckinToMember: (payload: ConvertTrialToMemberPayload) =>
    ipcRenderer.invoke('hw:checkin-convert-trial-to-member', payload),
  getWeeklySchedule: (weekStartDate: string, filters?: WeeklyScheduleFilters) =>
    ipcRenderer.invoke('hw:checkin-weekly-schedule', weekStartDate, filters),
  getMonthlyAttendanceMatrix: (year: number, month: number) =>
    ipcRenderer.invoke('hw:checkin-monthly-matrix', year, month),
  listCheckinHistory: (filters?: CheckinHistoryFilters) =>
    ipcRenderer.invoke('hw:checkin-history', filters),
  listRecentCheckins: (limit?: number) => ipcRenderer.invoke('hw:checkin-recent', limit),
  listChallengeNotifications: () =>
    ipcRenderer.invoke('hw:checkin-list-challenge-notifications'),
  exportCheckinsCsv: (rows: UnifiedCheckinHistoryItem[], defaultFilename?: string) =>
    ipcRenderer.invoke('hw:checkin-export-csv', rows, defaultFilename),
  exportMonthlyMatrixCsv: (matrix: MonthlyAttendanceMatrix, defaultFilename?: string) =>
    ipcRenderer.invoke('hw:checkin-export-matrix-csv', matrix, defaultFilename),

  // Legacy CSV Importer (Admin only)
  previewLegacyCsvImport: (files: LegacyCsvFilesPayload) =>
    ipcRenderer.invoke('hw:csv-preview-legacy', files),
  commitLegacyCsvImport: (preview: LegacyCsvPreviewResult) =>
    ipcRenderer.invoke('hw:csv-commit-legacy', preview),

  // Members & Packages Module (v1.4.0)
  listMembersWithSummary: () => ipcRenderer.invoke('hw:members-list-summary'),
  getMemberDetail: (memberId: string) => ipcRenderer.invoke('hw:members-get-detail', memberId),
  checkPhoneDuplicate: (phone: string, excludeMemberId?: string) =>
    ipcRenderer.invoke('hw:members-check-phone-duplicate', phone, excludeMemberId),
  createMemberWithPackage: (payload: CreateMemberWithPackagePayload) =>
    ipcRenderer.invoke('hw:members-create-with-package', payload),
  updateMemberProfile: (memberId: string, patch: UpdateMemberProfilePayload) =>
    ipcRenderer.invoke('hw:members-update-profile', memberId, patch),
  renewOrUpgradePackage: (payload: RenewOrUpgradePackagePayload) =>
    ipcRenderer.invoke('hw:members-renew-package', payload),
  pauseOrResumePackage: (payload: PauseOrResumePackagePayload) =>
    ipcRenderer.invoke('hw:members-pause-resume-package', payload),
  updatePackageAdmin: (packageId: string, patch: UpdatePackageAdminPayload) =>
    ipcRenderer.invoke('hw:members-update-package-admin', packageId, patch),
  deletePackageAdmin: (packageId: string) =>
    ipcRenderer.invoke('hw:members-delete-package-admin', packageId),
  deleteMemberAdmin: (memberId: string) =>
    ipcRenderer.invoke('hw:members-delete-member-admin', memberId),
  exportMembersCsv: (rows: MemberSummaryItem[], defaultFilename?: string) =>
    ipcRenderer.invoke('hw:members-export-csv', rows, defaultFilename),

  // Cashbook / Expenses & Income Module ("Chi và thu", v1.5.0)
  onCashflowRealtimeUpdate: (callback: (event: CashflowRealtimeEvent) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: CashflowRealtimeEvent
    ): void => {
      callback(payload)
    }
    ipcRenderer.on('cashflow:realtime-update', handler)
    return () => {
      ipcRenderer.removeListener('cashflow:realtime-update', handler)
    }
  },
  listCashflowMonth: (params: { year: number; month: number; sortOrder?: 'desc' | 'asc' }) =>
    ipcRenderer.invoke('cashflow:list-month', params),
  createCashflowEntry: (payload: CreateCashflowEntryPayload) =>
    ipcRenderer.invoke('cashflow:create', payload),
  updateCashflowEntry: (id: string, patch: UpdateCashflowEntryPayload) =>
    ipcRenderer.invoke('cashflow:update', id, patch),
  deleteCashflowEntry: (id: string) => ipcRenderer.invoke('cashflow:delete', id),
  exportCashflowCsv: (
    entries: CashflowEntryRecord[],
    dailyNetMap: Record<string, number>,
    defaultFilename?: string
  ) => ipcRenderer.invoke('cashflow:export-csv', entries, dailyNetMap, defaultFilename),
  previewCashflowCsvImport: (request: CashflowCsvPreviewRequest) =>
    ipcRenderer.invoke('cashflow:preview-csv-import', request),
  commitCashflowCsvImport: (
    entries: ParsedCashflowCsvEntry[],
    options?: { skipDuplicates?: boolean }
  ) => ipcRenderer.invoke('cashflow:commit-csv-import', entries, options),

  // Water, Gear Inventory & Cash Drawer Module ("Kiểm kê nước", v1.6.0)
  onInventoryRealtimeUpdate: (callback: (event: InventoryRealtimeEvent) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: InventoryRealtimeEvent
    ): void => {
      callback(payload)
    }
    ipcRenderer.on('inventory:realtime-update', handler)
    return () => {
      ipcRenderer.removeListener('inventory:realtime-update', handler)
    }
  },
  getInventoryOverview: (params?: { dateRange?: { from?: string; to?: string } }) =>
    ipcRenderer.invoke('inventory:get-overview', params),
  createInventoryTransaction: (payload: CreateInventoryTransactionPayload) =>
    ipcRenderer.invoke('inventory:create-transaction', payload),
  createBatchInventoryTransactions: (payload: CreateBatchInventoryTxInput) =>
    ipcRenderer.invoke('inventory:create-batch-transactions', payload),
  updateInventoryTransaction: (id: string, patch: UpdateInventoryTransactionPayload) =>
    ipcRenderer.invoke('inventory:update-transaction', id, patch),
  deleteInventoryTransaction: (id: string) =>
    ipcRenderer.invoke('inventory:delete-transaction', id),
  createBatchStocktake: (payload: CreateBatchStocktakePayload) =>
    ipcRenderer.invoke('inventory:create-batch-stocktake', payload),
  deleteStocktake: (id: string) => ipcRenderer.invoke('inventory:delete-stocktake', id),
  createCashDrawerEntry: (payload: CreateCashDrawerEntryPayload) =>
    ipcRenderer.invoke('inventory:create-cash-drawer-entry', payload),
  updateCashDrawerEntry: (id: string, patch: UpdateCashDrawerEntryPayload) =>
    ipcRenderer.invoke('inventory:update-cash-drawer-entry', id, patch),
  deleteCashDrawerEntry: (id: string) => ipcRenderer.invoke('inventory:delete-cash-drawer-entry', id),
  updateInventoryProductAdmin: (productId: string, patch: UpdateInventoryProductAdminPayload) =>
    ipcRenderer.invoke('inventory:update-product-admin', productId, patch),
  updateOpeningCashAdmin: (openingBalance: number) =>
    ipcRenderer.invoke('inventory:update-opening-cash-admin', openingBalance),
  exportInventoryCsv: (params: {
    tab: InventoryExportTab
    overview: InventoryOverviewResult
    defaultFilename?: string
  }) => ipcRenderer.invoke('inventory:export-csv', params),
  previewInventoryCsvImport: (files: InventoryCsvImportFilesPayload) =>
    ipcRenderer.invoke('inventory:preview-csv-import', files),
  commitInventoryCsvImport: (preview: InventoryCsvPreviewResult) =>
    ipcRenderer.invoke('inventory:commit-csv-import', preview),

  // Staff Attendance, Payroll & HR Directory ("Bảng chấm công", v1.7.0 — Admin-Only)
  onPayrollRealtimeUpdate: (callback: (event: PayrollRealtimeEvent) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: PayrollRealtimeEvent
    ): void => {
      callback(payload)
    }
    ipcRenderer.on('payroll:realtime-update', handler)
    return () => {
      ipcRenderer.removeListener('payroll:realtime-update', handler)
    }
  },
  getPayrollMonthData: (params: { yearMonth: string }) =>
    ipcRenderer.invoke('payroll:get-month-data', params),
  upsertAttendanceCell: (payload: UpsertAttendanceCellPayload) =>
    ipcRenderer.invoke('payroll:upsert-attendance-cell', payload),
  bulkFillAttendance: (payload: BulkFillAttendancePayload) =>
    ipcRenderer.invoke('payroll:bulk-fill-attendance', payload),
  upsertPayrollMonthConfig: (payload: UpsertPayrollMonthConfigPayload) =>
    ipcRenderer.invoke('payroll:upsert-month-config', payload),
  upsertPayrollAdjustment: (payload: UpsertPayrollAdjustmentPayload) =>
    ipcRenderer.invoke('payroll:upsert-adjustment', payload),
  markAllPayrollPaid: (params: { yearMonth: string; employeeIds: string[] }) =>
    ipcRenderer.invoke('payroll:mark-all-paid', params),
  createEmployee: (payload: CreateEmployeePayload) =>
    ipcRenderer.invoke('payroll:create-employee', payload),
  updateEmployee: (id: string, patch: UpdateEmployeePayload) =>
    ipcRenderer.invoke('payroll:update-employee', id, patch),
  toggleEmployeeActive: (id: string, isActive: boolean) =>
    ipcRenderer.invoke('payroll:toggle-employee-active', id, isActive),
  deleteEmployee: (id: string) => ipcRenderer.invoke('payroll:delete-employee', id),
  getNextEmployeeCode: () => ipcRenderer.invoke('payroll:next-employee-code'),
  exportPayrollCsv: (params: {
    yearMonth: string
    scope: PayrollExportScope
    defaultFilename?: string
  }) => ipcRenderer.invoke('payroll:export-csv', params),
  previewPayrollCsvImport: (files: PayrollCsvImportFilesPayload) =>
    ipcRenderer.invoke('payroll:preview-csv-import', files),
  commitPayrollCsvImport: (preview: PayrollCsvPreviewResult) =>
    ipcRenderer.invoke('payroll:commit-csv-import', preview),

  // Revenue, Tuition Orders, Challenge Refunds & Funnel ("Doanh thu", v1.8.0 — Admin-Only)
  onRevenueRealtimeUpdate: (callback: (event: RevenueRealtimeEvent) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: RevenueRealtimeEvent
    ): void => {
      callback(payload)
    }
    ipcRenderer.on('revenue:realtime-update', handler)
    return () => {
      ipcRenderer.removeListener('revenue:realtime-update', handler)
    }
  },
  getRevenueOverview: (params: { yearMonth: string }) =>
    ipcRenderer.invoke('revenue:get-overview', params),
  createRevenueOrder: (payload: CreateRevenueOrderPayload) =>
    ipcRenderer.invoke('revenue:create-order', payload),
  updateRevenueOrder: (id: string, patch: UpdateRevenueOrderPayload) =>
    ipcRenderer.invoke('revenue:update-order', id, patch),
  deleteRevenueOrder: (id: string) => ipcRenderer.invoke('revenue:delete-order', id),
  markInstallment2Paid: (params: { orderId: string; paidDate: string }) =>
    ipcRenderer.invoke('revenue:mark-installment2-paid', params),
  collectOrderInstallment: (payload: import('@shared/types').CollectInstallmentPayload) =>
    ipcRenderer.invoke('revenue:collect-installment', payload),
  createRefundVoucher: (payload: CreateRefundVoucherPayload) =>
    ipcRenderer.invoke('revenue:create-refund-voucher', payload),
  updateRefundVoucher: (id: string, patch: UpdateRefundVoucherPayload) =>
    ipcRenderer.invoke('revenue:update-refund-voucher', id, patch),
  deleteRefundVoucher: (id: string) => ipcRenderer.invoke('revenue:delete-refund-voucher', id),
  markRefundPaid: (payload: MarkRefundPaidPayload) =>
    ipcRenderer.invoke('revenue:mark-refund-paid', payload),
  updatePackagePrice: (payload: UpdatePackagePricePayload) =>
    ipcRenderer.invoke('revenue:update-package-price', payload),
  upsertRevenueFunnelStats: (payload: UpsertRevenueFunnelPayload) =>
    ipcRenderer.invoke('revenue:upsert-funnel-stats', payload),
  exportRevenueCsv: (params: {
    yearMonth: string
    scope: RevenueExportScope
    defaultFilename?: string
  }) => ipcRenderer.invoke('revenue:export-csv', params),
  previewRevenueCsvImport: (files: RevenueCsvImportFilesPayload) =>
    ipcRenderer.invoke('revenue:preview-csv-import', files),
  commitRevenueCsvImport: (preview: RevenueCsvPreviewResult) =>
    ipcRenderer.invoke('revenue:commit-csv-import', preview),

  // Closed-Loop Membership Payment Confirmations (v1.8.5)
  onPaymentConfirmationRealtimeUpdate: (
    callback: (event: PaymentConfirmationRealtimeEvent) => void
  ) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      payload: PaymentConfirmationRealtimeEvent
    ): void => {
      callback(payload)
    }
    ipcRenderer.on('payment-confirmation:realtime-update', handler)
    return () => {
      ipcRenderer.removeListener('payment-confirmation:realtime-update', handler)
    }
  },
  listPackagePrices: () => ipcRenderer.invoke('payment:list-package-prices'),
  createPaymentConfirmation: (payload: CreatePaymentConfirmationPayload) =>
    ipcRenderer.invoke('payment:create-confirmation', payload),
  listPaymentConfirmations: (params?: {
    status?: PaymentConfirmationStatus | 'all'
    limit?: number
  }) => ipcRenderer.invoke('payment:list-confirmations', params),
  getPendingPaymentCount: () => ipcRenderer.invoke('payment:get-pending-count'),
  confirmPaymentRequest: (payload: ConfirmPaymentRequestPayload) =>
    ipcRenderer.invoke('payment:confirm-request', payload),
  rejectPaymentRequest: (payload: RejectPaymentRequestPayload) =>
    ipcRenderer.invoke('payment:reject-request', payload),
  submitChallengeRefundRequest: (payload: SubmitChallengeRefundPayload) =>
    ipcRenderer.invoke('payment:submit-challenge-refund', payload),

  // Safe Package & Price Catalog Manager (v1.8.6)
  listPackageCatalog: (params?: { includeInactive?: boolean }) =>
    ipcRenderer.invoke('package-catalog:list', params),
  createPackageCatalogItem: (payload: CreatePackageCatalogPayload) =>
    ipcRenderer.invoke('package-catalog:create', payload),
  updatePackageCatalogItem: (payload: UpdatePackageCatalogPayload) =>
    ipcRenderer.invoke('package-catalog:update', payload),
  togglePackageCatalogActive: (payload: TogglePackageActivePayload) =>
    ipcRenderer.invoke('package-catalog:toggle-active', payload),
  listPackagePriceHistory: (limit?: number) =>
    ipcRenderer.invoke('package-catalog:history', limit)
}

contextBridge.exposeInMainWorld('hwApi', hwApi)
