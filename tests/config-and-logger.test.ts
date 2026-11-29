import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ConfigStore } from '../src/main/core/config-store'
import { RollingLogger } from '../src/main/core/logger'

const VALID_SERVICE_ACCOUNT = JSON.stringify({
  type: 'service_account',
  project_id: 'hw-kickboxing-vn',
  private_key_id: 'key_001',
  private_key: '-----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgw...\n-----END PRIVATE KEY-----\n',
  client_email: 'sheets-writer@hw-kickboxing-vn.iam.gserviceaccount.com'
})

describe('ConfigStore & RollingLogger — Vietnamese Paths, Locked Files & Secret Masking', () => {
  const tempDirs: string[] = []

  const createVietnameseTempDir = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'HW_PhòngTập_TàiPhan_ĐườngDẫnTiếngViệt_'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reads and writes config.json & credentials.json in Vietnamese/Unicode directories', async () => {
    const vnDir = createVietnameseTempDir()
    const externalDropDir = join(vnDir, 'Thư mục Tải về (Đặc biệt #1)')
    const store = new ConfigStore(join(vnDir, 'AppData_CụcBộ'))

    const saved = await store.saveConfig({
      pageId: '99887766',
      worksheetName: 'Báo Cáo Tháng 11'
    })
    expect(saved.pageId).toBe('99887766')
    expect(saved.worksheetName).toBe('Báo Cáo Tháng 11')

    const reloaded = await store.loadConfig()
    expect(reloaded.worksheetName).toBe('Báo Cáo Tháng 11')

    // Write external credentials file inside nested Vietnamese folder with special chars
    const { mkdirSync } = await import('node:fs')
    mkdirSync(externalDropDir, { recursive: true })
    const externalCredsPath = join(externalDropDir, 'tài_khoản_dịch_vụ.json')
    writeFileSync(externalCredsPath, VALID_SERVICE_ACCOUNT, 'utf8')

    const imported = await store.importCredentialsFromPath(externalCredsPath)
    expect(imported.configured).toBe(true)
    expect(imported.clientEmail).toBe('sheets-writer@hw-kickboxing-vn.iam.gserviceaccount.com')
  })

  it('migrates legacy v1.0.0 config.json without adMarkerRules cleanly while preserving tokens', async () => {
    const vnDir = createVietnameseTempDir()
    const store = new ConfigStore(vnDir)

    const legacyV100Json = JSON.stringify({
      systemUserToken: 'EAA_LEGACY_V100_TOKEN',
      pageId: '1122334455',
      geminiApiKey: 'AIzaSyLegacyV100GeminiKey999999',
      geminiModel: 'gemini-3.5-flash-lite',
      googleSheetUrl: 'https://docs.google.com/spreadsheets/d/1LegacySheetId1234567890/edit',
      worksheetName: 'Leads_2026',
      adsMappingHint: 'Custom v1.0.0 Hint',
      customerSegmentHint: 'Custom Segment Hint',
      theme: 'dark',
      minimizeToTray: false,
      enableAutoUpdate: false
    })

    writeFileSync(join(vnDir, 'config.json'), legacyV100Json, 'utf8')

    const loaded = await store.loadConfig()
    expect(loaded.systemUserToken).toBe('EAA_LEGACY_V100_TOKEN')
    expect(loaded.pageId).toBe('1122334455')
    expect(loaded.geminiApiKey).toBe('AIzaSyLegacyV100GeminiKey999999')
    expect(loaded.adsMappingHint).toBe('Custom v1.0.0 Hint')
    expect(loaded.theme).toBe('dark')
    expect(loaded.adMarkerRules).toEqual([])
  })

  it('surfaces a clean Vietnamese error message when config or credentials file is locked (EBUSY)', async () => {
    const vnDir = createVietnameseTempDir()
    const ebusyError = Object.assign(new Error('resource busy or locked'), { code: 'EBUSY' })

    const lockedStore = new ConfigStore(vnDir, {
      writeFile: vi.fn().mockRejectedValue(ebusyError)
    })

    await expect(lockedStore.saveConfig({ pageId: '123' })).rejects.toThrow(
      /đang bị khóa bởi tiến trình khác/
    )
  })

  it('masks tokens/keys and rotates rolling log files at maxBytes limit', () => {
    const vnDir = createVietnameseTempDir()
    const logsDir = join(vnDir, 'logs')
    const logger = new RollingLogger({
      logsDir,
      fileName: 'hw-manager.log',
      maxBytes: 350, // Small threshold to verify deterministic rotation (.1, .2, .3)
      maxBackups: 3
    })

    const secretMetaToken = 'EAABsbCS1iHgBO998877665544332211Secret'
    const secretGeminiKey = 'AIzaSyD99887766554433221100SecretKey'
    logger.registerSecrets([secretMetaToken, secretGeminiKey])

    for (let i = 0; i < 12; i++) {
      logger.info(
        'TestScope',
        `Bản ghi số ${i} chứa token=${secretMetaToken} và key=${secretGeminiKey}`
      )
    }

    const activeLog = join(logsDir, 'hw-manager.log')
    const backup1 = `${activeLog}.1`
    const backup2 = `${activeLog}.2`
    const backup3 = `${activeLog}.3`
    const backup4 = `${activeLog}.4`

    expect(existsSync(activeLog)).toBe(true)
    expect(existsSync(backup1)).toBe(true)
    expect(existsSync(backup2)).toBe(true)
    expect(existsSync(backup3)).toBe(true)
    expect(existsSync(backup4)).toBe(false) // Strictly max 3 backups

    const combinedContent =
      readFileSync(activeLog, 'utf8') + readFileSync(backup1, 'utf8')
    expect(combinedContent).not.toContain(secretMetaToken)
    expect(combinedContent).not.toContain(secretGeminiKey)
    expect(combinedContent).toContain('[REDACTED]')
  })
})
