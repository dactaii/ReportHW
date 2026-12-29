import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  nativeImage,
  shell,
  Tray,
  type MenuItemConstructorOptions,
  type NativeImage
} from 'electron'
import { DEFAULT_APP_CONFIG } from '@shared/defaults'
import type { AppConfig } from '@shared/types'
import { ConfigStore } from './core/config-store'
import { RollingLogger } from './core/logger'
import { SupabaseAuthService } from './core/supabase/auth-service'
import { CashflowService } from './core/supabase/cashflow-service'
import { CheckinService } from './core/supabase/checkin-service'
import { SupabaseClientManager } from './core/supabase/client-manager'
import { InventoryService } from './core/supabase/inventory-service'
import { MemberService } from './core/supabase/member-service'
import { PackageCatalogService } from './core/supabase/package-catalog-service'
import { PaymentConfirmationService } from './core/supabase/payment-confirmation-service'
import { PayrollService } from './core/supabase/payroll-service'
import { SupabaseRealtimeService } from './core/supabase/realtime-service'
import { RevenueService } from './core/supabase/revenue-service'
import { registerIpcHandlers } from './ipc'
import { AutoUpdaterService } from './updater'

// Ensure WebSocket is available in Electron main process for Supabase Realtime
import WebSocket from 'ws'
if (typeof globalThis.WebSocket === 'undefined') {
  ;(globalThis as unknown as { WebSocket: typeof WebSocket }).WebSocket = WebSocket
}

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let isQuitting = false
let wasMaximizedBeforeHide = true
let currentConfig: AppConfig = { ...DEFAULT_APP_CONFIG }
let logger: RollingLogger | null = null
let cleanupIpc: (() => void) | null = null
let updaterService: AutoUpdaterService | null = null

function resolveAppIconPath(preferIco = process.platform === 'win32'): string | null {
  const icoCandidates = [
    join(process.resourcesPath, 'icon.ico'),
    join(app.getAppPath(), 'build', 'icon.ico'),
    join(__dirname, '../../build/icon.ico')
  ]
  const pngCandidates = [
    join(process.resourcesPath, 'icon.png'),
    join(app.getAppPath(), 'build', 'icon.png'),
    join(__dirname, '../../build/icon.png')
  ]

  const candidates = preferIco ? [...icoCandidates, ...pngCandidates] : pngCandidates
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate
    }
  }
  return null
}

function resolveAppIcon(preferIco = process.platform === 'win32'): NativeImage {
  const iconPath = resolveAppIconPath(preferIco)
  if (iconPath) {
    const img = nativeImage.createFromPath(iconPath)
    if (!img.isEmpty()) return img
  }

  // Fallback embedded 16x16 dark PNG data URL so tray icon never fails
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAOklEQVR4nGNgYGD4z0ABYBw1gGE0DBhGw4BhNAwYRsOAYTQMGAbDgP///zNQ0wBqGkY2A0bDgGE0DAAAcrcP8b2m9ZcAAAAASUVORK5CYII='
  )
}

function restoreWindowFocus(win: BrowserWindow | null = mainWindow): void {
  if (!win || win.isDestroyed()) return
  win.focus()
  win.webContents.focus()
}

function showAndFocusWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow()
    return
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore()
  }
  mainWindow.show()
  if (wasMaximizedBeforeHide && !mainWindow.isMaximized()) {
    mainWindow.maximize()
  }
  restoreWindowFocus(mainWindow)
}

function setupApplicationMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'HW Manager',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { role: 'close' }
      ]
    }
  ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function setupSystemTray(): void {
  if (tray) return

  let trayIcon: NativeImage
  if (process.platform === 'win32') {
    const iconPath = resolveAppIconPath(true)
    trayIcon =
      iconPath && iconPath.toLowerCase().endsWith('.ico')
        ? nativeImage.createFromPath(iconPath)
        : resolveAppIcon(false).resize({ width: 16, height: 16 })
    if (trayIcon.isEmpty()) {
      trayIcon = resolveAppIcon(false).resize({ width: 16, height: 16 })
    }
  } else if (process.platform === 'darwin') {
    const iconPath = resolveAppIconPath(false)
    const baseIcon = iconPath ? nativeImage.createFromPath(iconPath) : resolveAppIcon(false)
    trayIcon = (baseIcon.isEmpty() ? resolveAppIcon(false) : baseIcon).resize({
      width: 18,
      height: 18
    })
  } else {
    trayIcon = resolveAppIcon(false).resize({ width: 16, height: 16 })
  }

  tray = new Tray(trayIcon)
  tray.setToolTip('HW Manager — Quản lý vận hành Happy Warriors')

  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Mở HW Manager',
      click: () => showAndFocusWindow()
    },
    {
      label: 'Kiểm tra cập nhật',
      click: () => {
        showAndFocusWindow()
        void updaterService?.checkForUpdates({ silent: false })
      }
    },
    {
      label: 'Cài đặt hệ thống',
      click: () => {
        showAndFocusWindow()
        mainWindow?.webContents.send('hw:navigate', 'settings')
      }
    },
    { type: 'separator' },
    {
      label: 'Ẩn xuống khay hệ thống',
      click: () => {
        mainWindow?.hide()
      }
    },
    { type: 'separator' },
    {
      label: 'Thoát hoàn toàn',
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  ])

  tray.setContextMenu(contextMenu)
  tray.on('click', () => {
    if (mainWindow?.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide()
    } else {
      showAndFocusWindow()
    }
  })
}

function createMainWindow(): void {
  const windowIcon = resolveAppIconPath(process.platform === 'win32') ?? resolveAppIcon(false)

  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1200,
    minHeight: 720,
    show: false,
    autoHideMenuBar: process.platform !== 'darwin',
    title: 'HW Manager — Quản lý vận hành Happy Warriors',
    icon: windowIcon,
    backgroundColor: '#060B14',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  })

  mainWindow.on('maximize', () => {
    wasMaximizedBeforeHide = true
  })

  mainWindow.on('unmaximize', () => {
    wasMaximizedBeforeHide = false
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.maximize()
    mainWindow?.show()
  })

  mainWindow.on('close', (event) => {
    if (!isQuitting && currentConfig.minimizeToTray) {
      event.preventDefault()
      mainWindow?.hide()
      logger?.info('App', 'Đã thu nhỏ cửa sổ xuống khay hệ thống (System Tray).')
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function installGlobalErrorHandlers(): void {
  process.on('uncaughtException', (error) => {
    logger?.error('MainProcess', 'Lỗi không mong muốn (uncaughtException)', error)
    if (app.isReady()) {
      dialog.showErrorBox(
        'HW Manager — Cảnh báo hệ thống',
        `Ứng dụng vừa gặp lỗi ngoài dự kiến nhưng dữ liệu của bạn vẫn an toàn.\n\nChi tiết: ${logger ? logger.maskSensitive(error.message) : error.message}\n\nBạn có thể mở thư mục Logs trong mục Cài đặt để kiểm tra chi tiết.`
      )
      restoreWindowFocus(mainWindow)
    }
  })

  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason)
    logger?.error('MainProcess', 'Lỗi bất đồng bộ chưa xử lý (unhandledRejection)', reason)
    if (app.isReady() && mainWindow && !mainWindow.isDestroyed()) {
      void dialog
        .showMessageBox(mainWindow, {
          type: 'warning',
          title: 'HW Manager — Thông báo',
          message: 'Một tác vụ chạy ngầm vừa gặp sự cố.',
          detail: logger ? logger.maskSensitive(message) : message,
          buttons: ['Đã hiểu']
        })
        .finally(() => {
          restoreWindowFocus(mainWindow)
        })
    }
  })
}

// Enforce single instance for personal desktop safety
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    showAndFocusWindow()
  })

  installGlobalErrorHandlers()

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.hwgym.manager')
    }

    setupApplicationMenu()

    if (process.platform === 'darwin') {
      const dockIconPath = resolveAppIconPath(false)
      if (dockIconPath && app.dock) {
        app.dock.setIcon(dockIconPath)
      }
    }

    // Ensure OS-standard userData path (%AppData%\hw-manager)
    const userDataDir = app.getPath('userData')
    const logsDir = join(userDataDir, 'logs')

    logger = new RollingLogger({
      logsDir,
      fileName: 'hw-manager.log',
      maxBytes: 5 * 1024 * 1024, // 5MB
      maxBackups: 3
    })

    const configStore = new ConfigStore(userDataDir)
    currentConfig = await configStore.loadConfig()
    logger.registerSecrets([
      currentConfig.systemUserToken,
      currentConfig.geminiApiKey,
      currentConfig.supabaseAnonKey
    ])
    logger.info('App', `Khởi động HW Manager v${app.getVersion()} tại "${userDataDir}".`)

    const supabaseClientManager = new SupabaseClientManager(logger)
    supabaseClientManager.configure(currentConfig.supabaseUrl, currentConfig.supabaseAnonKey)

    const authService = new SupabaseAuthService({
      clientManager: supabaseClientManager,
      userDataDir,
      logger
    })
    const realtimeService = new SupabaseRealtimeService(supabaseClientManager, logger)
    const checkinService = new CheckinService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })
    const memberService = new MemberService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })
    const cashflowService = new CashflowService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })
    const inventoryService = new InventoryService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })
    const payrollService = new PayrollService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })
    const revenueService = new RevenueService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })
    const paymentConfirmationService = new PaymentConfirmationService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })
    const packageCatalogService = new PackageCatalogService({
      clientManager: supabaseClientManager,
      authService,
      logger
    })

    const offAuthState = authService.onAuthStateChanged((state) => {
      if (state.authenticated) {
        void realtimeService.start({ isAdmin: state.user?.role === 'admin' })
      } else {
        void realtimeService.stop()
      }
    })

    updaterService = new AutoUpdaterService({
      logger,
      beforeQuitAndInstall: () => {
        isQuitting = true
      }
    })

    const cleanupIpcBase = registerIpcHandlers({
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
      getMainWindow: () => mainWindow,
      onConfigUpdated: (updated) => {
        currentConfig = updated
        const changed = supabaseClientManager.configure(
          updated.supabaseUrl,
          updated.supabaseAnonKey
        )
        const currentUser = authService.getCurrentUser()
        if (changed && currentUser) {
          void realtimeService.start({ isAdmin: currentUser.role === 'admin' })
        }
        updaterService?.configure({ enabled: updated.enableAutoUpdate })
      }
    })

    cleanupIpc = () => {
      offAuthState()
      updaterService?.dispose()
      void realtimeService.stop()
      cleanupIpcBase()
    }

    // Attempt to restore encrypted session before showing UI
    await authService.restoreSession()

    setupSystemTray()
    createMainWindow()
    updaterService.configure({ enabled: currentConfig.enableAutoUpdate })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0 || !mainWindow || mainWindow.isDestroyed()) {
        createMainWindow()
      } else {
        showAndFocusWindow()
      }
    })
  })
}

app.on('before-quit', () => {
  isQuitting = true
  if (cleanupIpc) {
    const cleanup = cleanupIpc
    cleanupIpc = null
    cleanup()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !currentConfig.minimizeToTray) {
    app.quit()
  }
})
