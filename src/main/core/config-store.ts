import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DEFAULT_APP_CONFIG } from '@shared/defaults'
import type { AdMarkerRule, AppConfig, ServiceAccountInfo } from '@shared/types'
import { normalizeSupabaseUrl, sanitizeSupabaseKey } from './supabase/client-manager'

export interface ServiceAccountCredentialsJson {
  type: string
  project_id: string
  private_key_id?: string
  private_key: string
  client_email: string
  client_id?: string
  token_uri?: string
}

const LOCKED_ERROR_CODES = new Set(['EBUSY', 'EPERM', 'EACCES'])

function isLockedFsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const code = (err as NodeJS.ErrnoException).code
  return typeof code === 'string' && LOCKED_ERROR_CODES.has(code)
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

export function validateServiceAccountJson(rawJson: string): ServiceAccountCredentialsJson {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new Error('File credentials.json không phải định dạng JSON hợp lệ.')
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Nội dung credentials.json không hợp lệ.')
  }

  const record = parsed as Record<string, unknown>
  if (record.type !== 'service_account') {
    throw new Error('File JSON phải là Google Service Account (trường "type": "service_account").')
  }

  if (typeof record.client_email !== 'string' || !record.client_email.includes('@')) {
    throw new Error('Thiếu hoặc sai định dạng "client_email" trong credentials.json.')
  }

  if (
    typeof record.private_key !== 'string' ||
    !record.private_key.includes('BEGIN PRIVATE KEY')
  ) {
    throw new Error('Thiếu khóa bí mật "private_key" hợp lệ trong credentials.json.')
  }

  if (typeof record.project_id !== 'string' || !record.project_id.trim()) {
    throw new Error('Thiếu "project_id" trong credentials.json.')
  }

  return {
    type: 'service_account',
    project_id: record.project_id.trim(),
    private_key_id: typeof record.private_key_id === 'string' ? record.private_key_id : undefined,
    private_key: record.private_key,
    client_email: record.client_email.trim(),
    client_id: typeof record.client_id === 'string' ? record.client_id : undefined,
    token_uri: typeof record.token_uri === 'string' ? record.token_uri : undefined
  }
}

export class ConfigStore {
  private readonly baseDir: string
  private readonly fsOps: {
    readFile: typeof readFile
    writeFile: typeof writeFile
    rename: typeof rename
    mkdir: typeof mkdir
    rm: typeof rm
    stat: typeof stat
  }

  constructor(
    baseDir: string,
    customFsOps?: Partial<{
      readFile: typeof readFile
      writeFile: typeof writeFile
      rename: typeof rename
      mkdir: typeof mkdir
      rm: typeof rm
      stat: typeof stat
    }>
  ) {
    this.baseDir = baseDir
    this.fsOps = {
      readFile: customFsOps?.readFile ?? readFile,
      writeFile: customFsOps?.writeFile ?? writeFile,
      rename: customFsOps?.rename ?? rename,
      mkdir: customFsOps?.mkdir ?? mkdir,
      rm: customFsOps?.rm ?? rm,
      stat: customFsOps?.stat ?? stat
    }
  }

  getBaseDir(): string {
    return this.baseDir
  }

  getConfigPath(): string {
    return join(this.baseDir, 'config.json')
  }

  getCredentialsPath(): string {
    return join(this.baseDir, 'credentials.json')
  }

  async loadConfig(): Promise<AppConfig> {
    const configPath = this.getConfigPath()
    try {
      const raw = await this.readTextWithRetry(configPath)
      const parsed = JSON.parse(raw) as Partial<AppConfig>
      return this.normalizeConfig(parsed)
    } catch (err) {
      const code = (err as NodeJS.ErrnoException | undefined)?.code
      if (code === 'ENOENT') {
        return { ...DEFAULT_APP_CONFIG }
      }
      if (isLockedFsError(err)) {
        throw new Error(
          `Không thể đọc file cấu hình vì file đang bị khóa hoặc thiếu quyền truy cập (${configPath}).`
        )
      }
      // Corrupted config fallback to defaults while preserving usability
      return { ...DEFAULT_APP_CONFIG }
    }
  }

  async saveConfig(partial: Partial<AppConfig>): Promise<AppConfig> {
    const current = await this.loadConfig()
    const stampedPartial: Partial<AppConfig> =
      partial.enableAutoUpdate !== undefined
        ? { ...partial, autoUpdateInitialized: true }
        : partial
    const merged = this.normalizeConfig({ ...current, ...stampedPartial })
    await this.writeTextAtomically(this.getConfigPath(), JSON.stringify(merged, null, 2))
    return merged
  }

  async importCredentialsFromPath(sourcePath: string): Promise<ServiceAccountInfo> {
    let raw: string
    try {
      raw = await this.readTextWithRetry(sourcePath)
    } catch (err) {
      if (isLockedFsError(err)) {
        throw new Error(
          `Không thể đọc file credentials vì đang bị khóa bởi ứng dụng khác (${sourcePath}).`
        )
      }
      const code = (err as NodeJS.ErrnoException | undefined)?.code
      if (code === 'ENOENT') {
        throw new Error(`Không tìm thấy file tại đường dẫn: ${sourcePath}`)
      }
      throw new Error(
        `Lỗi đọc file credentials: ${err instanceof Error ? err.message : String(err)}`
      )
    }

    return this.importCredentialsFromJson(raw)
  }

  async importCredentialsFromJson(rawJson: string): Promise<ServiceAccountInfo> {
    const validated = validateServiceAccountJson(rawJson)
    const destPath = this.getCredentialsPath()
    await this.writeTextAtomically(destPath, JSON.stringify(validated, null, 2))
    const fileStats = await this.fsOps.stat(destPath)

    return {
      configured: true,
      clientEmail: validated.client_email,
      projectId: validated.project_id,
      filePath: destPath,
      updatedAt: fileStats.mtime.toISOString()
    }
  }

  async getCredentialsInfo(): Promise<ServiceAccountInfo> {
    const destPath = this.getCredentialsPath()
    try {
      const raw = await this.readTextWithRetry(destPath)
      const validated = validateServiceAccountJson(raw)
      const fileStats = await this.fsOps.stat(destPath)
      return {
        configured: true,
        clientEmail: validated.client_email,
        projectId: validated.project_id,
        filePath: destPath,
        updatedAt: fileStats.mtime.toISOString()
      }
    } catch {
      return { configured: false }
    }
  }

  async readServiceAccountCredentials(): Promise<ServiceAccountCredentialsJson> {
    const destPath = this.getCredentialsPath()
    let raw: string
    try {
      raw = await this.readTextWithRetry(destPath)
    } catch (err) {
      if (isLockedFsError(err)) {
        throw new Error('File credentials.json đang bị khóa bởi tiến trình khác.')
      }
      throw new Error(
        'Chưa cấu hình Google Service Account (credentials.json). Vui lòng nhập file trong mục Cài đặt.'
      )
    }
    return validateServiceAccountJson(raw)
  }

  async clearCredentials(): Promise<void> {
    const destPath = this.getCredentialsPath()
    try {
      await this.fsOps.rm(destPath, { force: true })
    } catch (err) {
      if (isLockedFsError(err)) {
        throw new Error('Không thể xóa credentials.json vì file đang bị khóa.')
      }
      throw err
    }
  }

  private normalizeAdMarkerRules(raw: unknown): AdMarkerRule[] {
    if (!Array.isArray(raw)) {
      return []
    }

    const sanitized: AdMarkerRule[] = []
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i]
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>

      const marker = typeof rec.marker === 'string' ? rec.marker.trim() : ''
      const adName = typeof rec.adName === 'string' ? rec.adName.trim() : ''
      if (!marker || !adName) continue

      const id =
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `rule-${Date.now()}-${i}`
      const enabled = typeof rec.enabled === 'boolean' ? rec.enabled : true
      const note =
        typeof rec.note === 'string' && rec.note.trim() ? rec.note.trim() : undefined

      sanitized.push({
        id,
        marker,
        adName,
        enabled,
        ...(note ? { note } : {})
      })
    }

    return sanitized
  }

  private normalizeConfig(partial: Partial<AppConfig>): AppConfig {
    const validTheme =
      partial.theme === 'light' || partial.theme === 'dark' || partial.theme === 'system'
        ? partial.theme
        : DEFAULT_APP_CONFIG.theme

    return {
      systemUserToken:
        typeof partial.systemUserToken === 'string'
          ? partial.systemUserToken.trim()
          : DEFAULT_APP_CONFIG.systemUserToken,
      pageId:
        typeof partial.pageId === 'string' ? partial.pageId.trim() : DEFAULT_APP_CONFIG.pageId,
      geminiApiKey:
        typeof partial.geminiApiKey === 'string'
          ? partial.geminiApiKey.trim()
          : DEFAULT_APP_CONFIG.geminiApiKey,
      geminiModel:
        typeof partial.geminiModel === 'string' && partial.geminiModel.trim()
          ? partial.geminiModel.trim()
          : DEFAULT_APP_CONFIG.geminiModel,
      googleSheetUrl:
        typeof partial.googleSheetUrl === 'string'
          ? partial.googleSheetUrl.trim()
          : DEFAULT_APP_CONFIG.googleSheetUrl,
      worksheetName:
        typeof partial.worksheetName === 'string' && partial.worksheetName.trim()
          ? partial.worksheetName.trim()
          : DEFAULT_APP_CONFIG.worksheetName,
      adMarkerRules: this.normalizeAdMarkerRules(partial.adMarkerRules),
      adsMappingHint:
        typeof partial.adsMappingHint === 'string'
          ? partial.adsMappingHint
          : DEFAULT_APP_CONFIG.adsMappingHint,
      customerSegmentHint:
        typeof partial.customerSegmentHint === 'string'
          ? partial.customerSegmentHint
          : DEFAULT_APP_CONFIG.customerSegmentHint,
      supabaseUrl:
        typeof partial.supabaseUrl === 'string'
          ? normalizeSupabaseUrl(partial.supabaseUrl)
          : DEFAULT_APP_CONFIG.supabaseUrl,
      supabaseAnonKey:
        typeof partial.supabaseAnonKey === 'string'
          ? sanitizeSupabaseKey(partial.supabaseAnonKey)
          : DEFAULT_APP_CONFIG.supabaseAnonKey,
      theme: validTheme,
      minimizeToTray:
        typeof partial.minimizeToTray === 'boolean'
          ? partial.minimizeToTray
          : DEFAULT_APP_CONFIG.minimizeToTray,
      enableAutoUpdate:
        partial.autoUpdateInitialized === true
          ? typeof partial.enableAutoUpdate === 'boolean'
            ? partial.enableAutoUpdate
            : DEFAULT_APP_CONFIG.enableAutoUpdate
          : true,
      autoUpdateInitialized: true
    }
  }

  private async readTextWithRetry(filePath: string, retries = 2): Promise<string> {
    let lastErr: unknown
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await this.fsOps.readFile(filePath, 'utf8')
      } catch (err) {
        lastErr = err
        if (isLockedFsError(err) && attempt < retries) {
          await sleep(80 * (attempt + 1))
          continue
        }
        throw err
      }
    }
    throw lastErr
  }

  private async writeTextAtomically(filePath: string, content: string): Promise<void> {
    await this.fsOps.mkdir(this.baseDir, { recursive: true })
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`

    let lastErr: unknown
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.fsOps.writeFile(tempPath, content, 'utf8')
        try {
          await this.fsOps.rename(tempPath, filePath)
        } catch (renameErr) {
          if (isLockedFsError(renameErr)) {
            // Fallback to direct write if Windows Explorer/AV holds rename lock
            await this.fsOps.rm(tempPath, { force: true }).catch(() => undefined)
            await this.fsOps.writeFile(filePath, content, 'utf8')
          } else {
            throw renameErr
          }
        }
        return
      } catch (err) {
        lastErr = err
        await this.fsOps.rm(tempPath, { force: true }).catch(() => undefined)
        if (isLockedFsError(err) && attempt < 2) {
          await sleep(100 * (attempt + 1))
          continue
        }
        if (isLockedFsError(err)) {
          throw new Error(
            `Không thể lưu dữ liệu vào "${filePath}" vì file đang bị khóa bởi tiến trình khác.`
          )
        }
        throw err
      }
    }
    throw lastErr
  }
}
