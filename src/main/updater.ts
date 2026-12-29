import { app } from 'electron'
import { autoUpdater, type ProgressInfo, type UpdateInfo } from 'electron-updater'
import type { AppUpdateActionResult, AppUpdateStatus } from '@shared/types'
import {
  compareSemver,
  GITHUB_RELEASE_OWNER,
  GITHUB_RELEASE_REPO,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_LATEST_URL,
  normalizeReleaseNotes
} from '@shared/updater-helpers'
import type { RollingLogger } from './core/logger'

const STARTUP_CHECK_DELAY_MS = 8_000
const PERIODIC_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1_000
const PORTABLE_CHECK_TIMEOUT_MS = 10_000

type StatusListener = (status: AppUpdateStatus) => void

export interface AutoUpdaterServiceOptions {
  logger: RollingLogger
  beforeQuitAndInstall: () => void
}

function formatUpdaterError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const lower = raw.toLowerCase()
  if (
    lower.includes('enotfound') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_name_not_resolved') ||
    lower.includes('econnrefused') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed')
  ) {
    return 'Không thể kết nối máy chủ cập nhật. Vui lòng kiểm tra kết nối Internet và thử lại.'
  }
  if (lower.includes('404') || lower.includes('no published versions')) {
    return 'Chưa tìm thấy bản phát hành mới (hoặc kho GitHub đang ở chế độ riêng tư).'
  }
  if (lower.includes('403') || lower.includes('rate limit')) {
    return 'Máy chủ GitHub tạm giới hạn lượt kiểm tra. Vui lòng thử lại sau ít phút.'
  }
  return raw
}

export class AutoUpdaterService {
  private readonly logger: RollingLogger
  private readonly beforeQuitAndInstall: () => void
  private readonly listeners = new Set<StatusListener>()
  private readonly isPortable: boolean
  private readonly isPackaged: boolean
  private readonly customFeedUrl: string | undefined

  private initialized = false
  private currentCheckSilent = false
  private startupTimer: ReturnType<typeof setTimeout> | null = null
  private periodicTimer: ReturnType<typeof setInterval> | null = null
  private hasScheduledAutoCheck = false
  private status: AppUpdateStatus

  constructor(options: AutoUpdaterServiceOptions) {
    this.logger = options.logger
    this.beforeQuitAndInstall = options.beforeQuitAndInstall
    this.isPortable = Boolean(process.env.PORTABLE_EXECUTABLE_DIR)
    this.isPackaged = app.isPackaged
    const envUrl = process.env.HW_UPDATE_URL?.trim()
    this.customFeedUrl = envUrl ? envUrl : undefined

    this.status = {
      phase: 'idle',
      currentVersion: app.getVersion(),
      releaseUrl: GITHUB_RELEASES_LATEST_URL,
      isPortable: this.isPortable,
      isPackaged: this.isPackaged,
      autoCheckEnabled: false
    }
  }

  getStatus(): AppUpdateStatus {
    return { ...this.status }
  }

  onStatusChange(listener: StatusListener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private updateStatus(patch: Partial<AppUpdateStatus>): AppUpdateStatus {
    this.status = { ...this.status, ...patch }
    const snapshot = this.getStatus()
    for (const listener of this.listeners) {
      try {
        listener(snapshot)
      } catch (err) {
        this.logger.warn(
          'AutoUpdater',
          `Lỗi gửi trạng thái cập nhật: ${err instanceof Error ? err.message : String(err)}`
        )
      }
    }
    return snapshot
  }

  private ensureInitialized(): void {
    if (this.initialized) return
    this.initialized = true

    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.allowPrerelease = false
    autoUpdater.allowDowngrade = false

    if (this.customFeedUrl) {
      autoUpdater.setFeedURL({
        provider: 'generic',
        url: this.customFeedUrl
      })
      this.logger.info('AutoUpdater', `Sử dụng nguồn cập nhật tùy chỉnh: ${this.customFeedUrl}`)
    } else if (this.isPackaged && !this.isPortable) {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner: GITHUB_RELEASE_OWNER,
        repo: GITHUB_RELEASE_REPO,
        releaseType: 'release'
      })
    }

    autoUpdater.on('checking-for-update', () => {
      this.logger.info('AutoUpdater', 'Đang kiểm tra phiên bản mới...')
      this.updateStatus({
        phase: 'checking',
        errorMessage: undefined
      })
    })

    autoUpdater.on('update-available', (info: UpdateInfo) => {
      const normalizedVersion = info.version.replace(/^v/i, '')
      const releaseUrl = `https://github.com/${GITHUB_RELEASE_OWNER}/${GITHUB_RELEASE_REPO}/releases/tag/v${normalizedVersion}`
      this.logger.info('AutoUpdater', `Phát hiện phiên bản mới: v${normalizedVersion}`)
      this.updateStatus({
        phase: 'available',
        availableVersion: normalizedVersion,
        releaseDate: info.releaseDate,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes),
        releaseUrl,
        checkedAt: new Date().toISOString(),
        downloadPercent: undefined,
        transferredBytes: undefined,
        totalBytes: undefined,
        bytesPerSecond: undefined,
        errorMessage: undefined
      })
    })

    autoUpdater.on('update-not-available', () => {
      this.logger.info('AutoUpdater', `Ứng dụng đang ở phiên bản mới nhất (v${app.getVersion()}).`)
      this.updateStatus({
        phase: 'not-available',
        availableVersion: undefined,
        releaseNotes: undefined,
        releaseDate: undefined,
        checkedAt: new Date().toISOString(),
        errorMessage: undefined
      })
    })

    autoUpdater.on('download-progress', (progress: ProgressInfo) => {
      const percent = Math.max(0, Math.min(100, Math.round(progress.percent * 10) / 10))
      this.updateStatus({
        phase: 'downloading',
        downloadPercent: percent,
        transferredBytes: progress.transferred,
        totalBytes: progress.total,
        bytesPerSecond: progress.bytesPerSecond,
        errorMessage: undefined
      })
    })

    autoUpdater.on('update-downloaded', (info: UpdateInfo) => {
      const normalizedVersion = info.version.replace(/^v/i, '')
      this.logger.info('AutoUpdater', `Đã tải xong bản cập nhật v${normalizedVersion}.`)
      this.updateStatus({
        phase: 'downloaded',
        availableVersion: normalizedVersion,
        releaseDate: info.releaseDate,
        releaseNotes: normalizeReleaseNotes(info.releaseNotes) ?? this.status.releaseNotes,
        downloadPercent: 100,
        errorMessage: undefined
      })
    })

    autoUpdater.on('error', (err: Error) => {
      const friendlyMessage = formatUpdaterError(err)
      this.logger.warn('AutoUpdater', `Lỗi cập nhật: ${err.message}`)
      if (this.currentCheckSilent && this.status.phase === 'checking') {
        this.updateStatus({
          phase: this.status.availableVersion ? 'available' : 'idle',
          checkedAt: new Date().toISOString(),
          errorMessage: undefined
        })
        return
      }
      this.updateStatus({
        phase: 'error',
        checkedAt: new Date().toISOString(),
        errorMessage: friendlyMessage
      })
    })
  }

  configure(options: { enabled: boolean }): void {
    const { enabled } = options
    this.ensureInitialized()
    this.updateStatus({ autoCheckEnabled: enabled })

    if (!enabled) {
      this.clearTimers()
      this.logger.info('AutoUpdater', 'Đã tắt tự động kiểm tra cập nhật.')
      return
    }

    if (!this.isPackaged && !this.customFeedUrl) {
      this.clearTimers()
      this.logger.info('AutoUpdater', 'Bỏ qua kiểm tra cập nhật tự động trong môi trường dev.')
      return
    }

    if (!this.hasScheduledAutoCheck) {
      this.hasScheduledAutoCheck = true
      this.startupTimer = setTimeout(() => {
        this.startupTimer = null
        if (this.status.autoCheckEnabled) {
          void this.checkForUpdates({ silent: true })
        }
      }, STARTUP_CHECK_DELAY_MS)
    }

    if (!this.periodicTimer) {
      this.periodicTimer = setInterval(() => {
        if (this.status.autoCheckEnabled) {
          void this.checkForUpdates({ silent: true })
        }
      }, PERIODIC_CHECK_INTERVAL_MS)
    }
  }

  async checkForUpdates(options?: { silent?: boolean }): Promise<AppUpdateActionResult> {
    const silent = Boolean(options?.silent)
    this.ensureInitialized()

    if (this.status.phase === 'checking' || this.status.phase === 'downloading') {
      return { success: true, status: this.getStatus() }
    }

    if (this.status.phase === 'downloaded') {
      return { success: true, status: this.getStatus() }
    }

    if (!this.isPackaged && !this.customFeedUrl) {
      if (silent) {
        return { success: true, status: this.getStatus() }
      }
      const next = this.updateStatus({
        phase: 'dev-mode',
        checkedAt: new Date().toISOString(),
        errorMessage:
          'Đang chạy ở chế độ phát triển (dev). Kiểm tra cập nhật tự động chỉ hoạt động trên bản cài đặt chính thức.'
      })
      return { success: true, status: next }
    }

    this.currentCheckSilent = silent

    if (this.isPortable) {
      return this.checkForUpdatesPortable(silent)
    }

    const previousPhase = this.status.phase
    try {
      await autoUpdater.checkForUpdates()
      if (this.status.phase === 'error' && !silent) {
        return {
          success: false,
          status: this.getStatus(),
          errorMessage: this.status.errorMessage
        }
      }
      return { success: true, status: this.getStatus() }
    } catch (err) {
      const friendlyMessage = formatUpdaterError(err)
      this.logger.warn('AutoUpdater', `Kiểm tra cập nhật thất bại: ${friendlyMessage}`)
      if (silent) {
        const reverted = this.updateStatus({
          phase: previousPhase === 'available' ? 'available' : 'idle',
          checkedAt: new Date().toISOString(),
          errorMessage: undefined
        })
        return { success: false, status: reverted, errorMessage: friendlyMessage }
      }
      const next = this.updateStatus({
        phase: 'error',
        checkedAt: new Date().toISOString(),
        errorMessage: friendlyMessage
      })
      return { success: false, status: next, errorMessage: friendlyMessage }
    } finally {
      this.currentCheckSilent = false
    }
  }

  private async checkForUpdatesPortable(silent: boolean): Promise<AppUpdateActionResult> {
    this.updateStatus({ phase: 'checking', errorMessage: undefined })
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), PORTABLE_CHECK_TIMEOUT_MS)

    try {
      const response = await fetch(GITHUB_RELEASES_API_URL, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'HW-Manager'
        },
        signal: controller.signal
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} khi truy vấn bản phát hành GitHub`)
      }

      const data = (await response.json()) as {
        tag_name?: string
        html_url?: string
        published_at?: string
        body?: string
      }
      const latestVersion = (data.tag_name ?? '').trim().replace(/^v/i, '')
      const currentVersion = app.getVersion()
      const releaseUrl = data.html_url?.trim() || GITHUB_RELEASES_LATEST_URL

      if (latestVersion && compareSemver(latestVersion, currentVersion) > 0) {
        this.logger.info(
          'AutoUpdater',
          `Bản Portable phát hiện phiên bản mới v${latestVersion} (hiện tại v${currentVersion}).`
        )
        const next = this.updateStatus({
          phase: 'unsupported-portable',
          availableVersion: latestVersion,
          releaseDate: data.published_at,
          releaseNotes: normalizeReleaseNotes(data.body),
          releaseUrl,
          checkedAt: new Date().toISOString(),
          errorMessage: undefined
        })
        return { success: true, status: next }
      }

      const next = this.updateStatus({
        phase: 'not-available',
        availableVersion: undefined,
        releaseNotes: undefined,
        releaseDate: undefined,
        releaseUrl: GITHUB_RELEASES_LATEST_URL,
        checkedAt: new Date().toISOString(),
        errorMessage: undefined
      })
      return { success: true, status: next }
    } catch (err) {
      const friendlyMessage = formatUpdaterError(err)
      this.logger.warn('AutoUpdater', `Kiểm tra cập nhật Portable thất bại: ${friendlyMessage}`)
      if (silent) {
        const reverted = this.updateStatus({
          phase: this.status.availableVersion ? 'unsupported-portable' : 'idle',
          checkedAt: new Date().toISOString(),
          errorMessage: undefined
        })
        return { success: false, status: reverted, errorMessage: friendlyMessage }
      }
      const next = this.updateStatus({
        phase: 'error',
        checkedAt: new Date().toISOString(),
        errorMessage: friendlyMessage
      })
      return { success: false, status: next, errorMessage: friendlyMessage }
    } finally {
      clearTimeout(timeout)
    }
  }

  async downloadUpdate(): Promise<AppUpdateActionResult> {
    this.ensureInitialized()

    if (this.isPortable) {
      return {
        success: false,
        status: this.getStatus(),
        errorMessage:
          'Bản Portable không hỗ trợ tự cập nhật trực tiếp. Vui lòng tải bản cài đặt (Setup) mới từ GitHub.'
      }
    }

    if (!this.isPackaged && !this.customFeedUrl) {
      return {
        success: false,
        status: this.getStatus(),
        errorMessage: 'Không thể tải cập nhật trong chế độ phát triển (dev).'
      }
    }

    if (this.status.phase === 'downloading') {
      return { success: true, status: this.getStatus() }
    }

    if (this.status.phase === 'downloaded') {
      return { success: true, status: this.getStatus() }
    }

    if (this.status.phase !== 'available' && !(this.status.phase === 'error' && this.status.availableVersion)) {
      return {
        success: false,
        status: this.getStatus(),
        errorMessage: 'Chưa có phiên bản mới để tải xuống.'
      }
    }

    this.currentCheckSilent = false
    this.updateStatus({
      phase: 'downloading',
      downloadPercent: 0,
      transferredBytes: 0,
      errorMessage: undefined
    })

    try {
      await autoUpdater.downloadUpdate()
      return { success: true, status: this.getStatus() }
    } catch (err) {
      const friendlyMessage = formatUpdaterError(err)
      this.logger.warn('AutoUpdater', `Tải bản cập nhật thất bại: ${friendlyMessage}`)
      const next = this.updateStatus({
        phase: 'error',
        errorMessage: friendlyMessage
      })
      return { success: false, status: next, errorMessage: friendlyMessage }
    }
  }

  quitAndInstall(): { ok: boolean; errorMessage?: string } {
    if (this.status.phase !== 'downloaded') {
      return {
        ok: false,
        errorMessage: 'Bản cập nhật chưa tải xong để cài đặt.'
      }
    }
    try {
      this.logger.info('AutoUpdater', 'Khởi động lại ứng dụng để cài đặt bản cập nhật mới...')
      this.beforeQuitAndInstall()
      autoUpdater.quitAndInstall(false, true)
      return { ok: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('AutoUpdater', 'Lỗi khi khởi động lại để cài đặt cập nhật', err)
      return { ok: false, errorMessage: msg }
    }
  }

  private clearTimers(): void {
    if (this.startupTimer) {
      clearTimeout(this.startupTimer)
      this.startupTimer = null
    }
    if (this.periodicTimer) {
      clearInterval(this.periodicTimer)
      this.periodicTimer = null
    }
  }

  dispose(): void {
    this.clearTimers()
    this.listeners.clear()
  }
}
