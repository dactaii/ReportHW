import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigStore } from '../src/main/core/config-store'
import {
  compareSemver,
  formatBytes,
  formatDownloadSpeed,
  normalizeReleaseNotes
} from '../src/shared/updater-helpers'

describe('Auto-Update Helpers & Config Migration', () => {
  const tempDirs: string[] = []

  const makeTempDir = (): string => {
    const dir = mkdtempSync(join(tmpdir(), 'hw-updater-test-'))
    tempDirs.push(dir)
    return dir
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('compares semantic versions accurately including v prefix and multi-digit segments', () => {
    expect(compareSemver('1.8.8', '1.8.9')).toBe(-1)
    expect(compareSemver('1.8.9', '1.8.10')).toBe(-1)
    expect(compareSemver('v2.0.0', '1.9.9')).toBe(1)
    expect(compareSemver('v1.8.9', '1.8.9')).toBe(0)
    expect(compareSemver('1.9', '1.9.0')).toBe(0)
    expect(compareSemver('1.10.0-beta.1', '1.9.5')).toBe(1)
  })

  it('formats byte sizes and download speeds cleanly', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12.4 MB')
    expect(formatBytes(128 * 1024 * 1024)).toBe('128 MB')
    expect(formatDownloadSpeed(0)).toBe('0 B/s')
    expect(formatDownloadSpeed(3.2 * 1024 * 1024)).toBe('3.2 MB/s')
  })

  it('normalizes string and array release notes and strips HTML tags', () => {
    expect(normalizeReleaseNotes('')).toBeUndefined()
    expect(normalizeReleaseNotes('<p>Cập nhật <b>Auto-Update</b></p><ul><li>Sửa lỗi 1</li></ul>')).toBe(
      'Cập nhật Auto-Update\n• Sửa lỗi 1'
    )
    expect(
      normalizeReleaseNotes([
        { version: '1.8.9', note: '<p>Thêm tự động cập nhật</p>' },
        { version: '1.8.8', note: 'Sửa lỗi check-in bù' }
      ])
    ).toBe('v1.8.9: Thêm tự động cập nhật\nv1.8.8: Sửa lỗi check-in bù')
    const longText = 'A'.repeat(100)
    const truncated = normalizeReleaseNotes(longText, 20)
    expect(truncated?.length).toBe(20)
    expect(truncated?.endsWith('…')).toBe(true)
  })

  it('migrates legacy config.json enableAutoUpdate=false to true once, then respects opt-out', async () => {
    const dir = makeTempDir()
    const store = new ConfigStore(dir)

    // Legacy config without autoUpdateInitialized flag
    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({
        pageId: '12345',
        minimizeToTray: true,
        enableAutoUpdate: false
      }),
      'utf8'
    )

    const migrated = await store.loadConfig()
    expect(migrated.enableAutoUpdate).toBe(true)
    expect(migrated.autoUpdateInitialized).toBe(true)

    // Explicit opt-out via saveConfig persists across reloads
    const optedOut = await store.saveConfig({ enableAutoUpdate: false })
    expect(optedOut.enableAutoUpdate).toBe(false)
    expect(optedOut.autoUpdateInitialized).toBe(true)

    const reloaded = await store.loadConfig()
    expect(reloaded.enableAutoUpdate).toBe(false)
    expect(reloaded.autoUpdateInitialized).toBe(true)
  })
})
