export type ThemePreference = 'system' | 'light' | 'dark'

export type ModuleId =
  | 'ads-report'
  | 'checkin-schedule'
  | 'members-packages'
  | 'finance-ledger'
  | 'water-inventory'
  | 'admin-attendance'
  | 'admin-revenue'
  | 'settings'

export type AppointmentStatus = 'Đã hẹn đến tập' | 'Đang cân nhắc' | 'Chưa hẹn'

export type AdMatchMethod = 'marker' | 'ai'

export interface AdMarkerRule {
  id: string
  marker: string // e.g. "❤️", "🧡", "💙", or custom marker like "[AD1]"
  adName: string // Exact Ad name to report, e.g. "Ads 7-Day Challenge - Video 1"
  enabled: boolean // Toggle rule on/off without deleting history
  note?: string // Optional short note (e.g., campaign/creative note)
}

export interface AdMarkerMatchResult {
  matched: boolean
  adName?: string
  matchedMarker?: string
  ruleId?: string
}

export interface AppConfig {
  systemUserToken: string
  pageId: string
  geminiApiKey: string
  geminiModel: string
  googleSheetUrl: string
  worksheetName: string
  adMarkerRules: AdMarkerRule[]
  adsMappingHint: string
  customerSegmentHint: string
  theme: ThemePreference
  minimizeToTray: boolean
  enableAutoUpdate: boolean
}

export interface ServiceAccountInfo {
  configured: boolean
  clientEmail?: string
  projectId?: string
  filePath?: string
  updatedAt?: string
}

export interface SettingsSnapshot {
  config: AppConfig
  credentials: ServiceAccountInfo
  userDataPath: string
  logsPath: string
  appVersion: string
}

export interface GeminiLeadExtraction {
  nguon_ads: string
  loai_tep_khach: string
  so_dien_thoai: string
  da_hen_den: AppointmentStatus
  chi_tiet_lich_hen: string
  tom_tat: string
}

export interface LeadRow {
  id: string
  updatedTimeIso: string
  thoiGianTuongTac: string
  tenKhachHang: string
  soDienThoai: string
  nguonAds: string
  adMatchMethod?: AdMatchMethod
  matchedMarker?: string
  loaiTepKhach: string
  daHenDen: AppointmentStatus
  chiTietLichHen: string
  tomTat: string
  conversationLink: string
  labels: string[]
  transcript: string
  approved: boolean
  analysisError?: string
}

export interface ScanRequest {
  startDate: string // YYYY-MM-DD in Asia/Ho_Chi_Minh (UTC+7)
  endDate: string // YYYY-MM-DD in Asia/Ho_Chi_Minh (UTC+7)
}

export type ScanPhase =
  | 'precheck'
  | 'meta_auth'
  | 'meta_fetch'
  | 'analyzing'
  | 'completed'
  | 'cancelled'
  | 'error'

export interface ScanProgressEvent {
  phase: ScanPhase
  current: number
  total: number
  message: string
  latestRow?: LeadRow
}

export interface ScanResult {
  status: 'completed' | 'cancelled' | 'offline' | 'error'
  rows: LeadRow[]
  totalFetched: number
  analyzedCount: number
  failedCount: number
  errorMessage?: string
}

export interface SheetsPushResult {
  success: boolean
  appendedCount: number
  spreadsheetId?: string
  worksheetName?: string
  headerCreated?: boolean
  offline?: boolean
  errorMessage?: string
}

export interface CsvExportResult {
  success: boolean
  canceled?: boolean
  filePath?: string
  exportedCount?: number
  errorMessage?: string
}

export interface ConnectivityResult {
  online: boolean
  latencyMs?: number
  checkedAt: string
  errorMessage?: string
}

export type LogLevel = 'info' | 'warn' | 'error'

export interface LogEntry {
  id: string
  timestamp: string
  level: LogLevel
  scope: string
  message: string
}

export interface CredentialsImportResult {
  success: boolean
  credentials?: ServiceAccountInfo
  errorMessage?: string
}

export interface HwDesktopApi {
  getSettings(): Promise<SettingsSnapshot>
  saveConfig(partial: Partial<AppConfig>): Promise<SettingsSnapshot>
  importCredentialsFromPath(filePath: string): Promise<CredentialsImportResult>
  importCredentialsFromJson(rawJson: string, sourceName?: string): Promise<CredentialsImportResult>
  pickAndImportCredentials(): Promise<CredentialsImportResult>
  clearCredentials(): Promise<SettingsSnapshot>
  checkConnectivity(): Promise<ConnectivityResult>
  startScan(request: ScanRequest): Promise<ScanResult>
  cancelActiveJob(): Promise<{ cancelled: boolean }>
  pushToSheets(rows: LeadRow[]): Promise<SheetsPushResult>
  exportCsv(rows: LeadRow[], defaultFilename?: string): Promise<CsvExportResult>
  getRecentLogs(): Promise<LogEntry[]>
  openLogsFolder(): Promise<{ ok: boolean; errorMessage?: string }>
  openUserDataFolder(): Promise<{ ok: boolean; errorMessage?: string }>
  openExternalUrl(url: string): Promise<{ ok: boolean; errorMessage?: string }>
  onScanProgress(callback: (event: ScanProgressEvent) => void): () => void
  onLogEntry(callback: (entry: LogEntry) => void): () => void
  onNavigate(callback: (moduleId: ModuleId) => void): () => void
}
