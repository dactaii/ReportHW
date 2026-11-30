import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppConfig,
  CheckinHistoryFilters,
  CheckinRealtimeEvent,
  CreateMemberCheckinPayload,
  CreateMemberWithPackagePayload,
  CreateTrialCheckinPayload,
  HwDesktopApi,
  LeadRow,
  LegacyCsvFilesPayload,
  LegacyCsvPreviewResult,
  LogEntry,
  MemberSummaryItem,
  ModuleId,
  MonthlyAttendanceMatrix,
  PauseOrResumePackagePayload,
  QuickCreateMemberPayload,
  RenewOrUpgradePackagePayload,
  ScanProgressEvent,
  ScanRequest,
  SupabaseConnectionStatus,
  UnifiedCheckinHistoryItem,
  UpdateMemberCheckinPayload,
  UpdateMemberProfilePayload,
  UpdatePackageAdminPayload,
  UpdateTrialCheckinPayload,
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
  getWeeklySchedule: (weekStartDate: string, filters?: WeeklyScheduleFilters) =>
    ipcRenderer.invoke('hw:checkin-weekly-schedule', weekStartDate, filters),
  getMonthlyAttendanceMatrix: (year: number, month: number) =>
    ipcRenderer.invoke('hw:checkin-monthly-matrix', year, month),
  listCheckinHistory: (filters?: CheckinHistoryFilters) =>
    ipcRenderer.invoke('hw:checkin-history', filters),
  listRecentCheckins: (limit?: number) => ipcRenderer.invoke('hw:checkin-recent', limit),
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
    ipcRenderer.invoke('hw:members-export-csv', rows, defaultFilename)
}

contextBridge.exposeInMainWorld('hwApi', hwApi)
