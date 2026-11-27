import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { RollingLogger } from './core/logger'

let initialized = false

export function configureAutoUpdater(options: {
  enabled: boolean
  logger: RollingLogger
}): void {
  const { enabled, logger } = options

  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = true

  if (!enabled) {
    logger.info('AutoUpdater', 'Tự động cập nhật đang tắt (mặc định an toàn cho bản local).')
    return
  }

  if (!app.isPackaged) {
    logger.info('AutoUpdater', 'Bỏ qua kiểm tra cập nhật trong môi trường phát triển (dev).')
    return
  }

  const updateUrl = process.env.HW_UPDATE_URL?.trim()
  if (updateUrl) {
    autoUpdater.setFeedURL({
      provider: 'generic',
      url: updateUrl
    })
  }

  if (!initialized) {
    initialized = true
    autoUpdater.on('checking-for-update', () => {
      logger.info('AutoUpdater', 'Đang kiểm tra phiên bản mới...')
    })
    autoUpdater.on('update-available', (info) => {
      logger.info('AutoUpdater', `Phát hiện phiên bản mới: ${info.version}`)
    })
    autoUpdater.on('update-not-available', () => {
      logger.info('AutoUpdater', 'Ứng dụng đang ở phiên bản mới nhất.')
    })
    autoUpdater.on('error', (err) => {
      logger.warn('AutoUpdater', `Không thể kiểm tra cập nhật: ${err.message}`)
    })
  }

  // Only check when a release feed is explicitly configured
  if (updateUrl) {
    void autoUpdater.checkForUpdates().catch((err: unknown) => {
      logger.warn(
        'AutoUpdater',
        `Bỏ qua kiểm tra cập nhật: ${err instanceof Error ? err.message : String(err)}`
      )
    })
  } else {
    logger.info(
      'AutoUpdater',
      'Đã bật cờ cập nhật nhưng chưa cấu hình HW_UPDATE_URL / repository phát hành.'
    )
  }
}
