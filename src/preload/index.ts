import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  AppConfig,
  HwDesktopApi,
  LeadRow,
  LogEntry,
  ModuleId,
  ScanProgressEvent,
  ScanRequest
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
  }
}

contextBridge.exposeInMainWorld('hwApi', hwApi)
