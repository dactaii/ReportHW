import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { LogEntry, LogLevel } from '@shared/types'

export interface RollingLoggerOptions {
  logsDir: string
  fileName?: string
  maxBytes?: number
  maxBackups?: number
  maxMemoryEntries?: number
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024 // 5 MB
const DEFAULT_MAX_BACKUPS = 3
const DEFAULT_MEMORY_LIMIT = 300

export class RollingLogger {
  private readonly logsDir: string
  private readonly fileName: string
  private readonly maxBytes: number
  private readonly maxBackups: number
  private readonly maxMemoryEntries: number
  private readonly secrets = new Set<string>()
  private readonly entries: LogEntry[] = []
  private readonly listeners = new Set<(entry: LogEntry) => void>()
  private counter = 0

  constructor(options: RollingLoggerOptions) {
    this.logsDir = options.logsDir
    this.fileName = options.fileName ?? 'hw-manager.log'
    this.maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
    this.maxBackups = options.maxBackups ?? DEFAULT_MAX_BACKUPS
    this.maxMemoryEntries = options.maxMemoryEntries ?? DEFAULT_MEMORY_LIMIT
  }

  getLogsDir(): string {
    return this.logsDir
  }

  getLogFilePath(): string {
    return join(this.logsDir, this.fileName)
  }

  registerSecrets(values: Array<string | undefined | null>): void {
    for (const val of values) {
      const trimmed = val?.trim()
      if (trimmed && trimmed.length >= 6) {
        this.secrets.add(trimmed)
      }
    }
  }

  clearSecrets(): void {
    this.secrets.clear()
  }

  maskSensitive(input: string): string {
    if (!input) return input
    let sanitized = input

    for (const secret of this.secrets) {
      if (sanitized.includes(secret)) {
        const prefix = secret.slice(0, 4)
        sanitized = sanitized.split(secret).join(`${prefix}***[REDACTED]`)
      }
    }

    // Pattern-based redaction as defense-in-depth
    sanitized = sanitized
      .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[PRIVATE_KEY_REDACTED]')
      .replace(/\bEAA[A-Za-z0-9]{12,}\b/g, 'EAA***[REDACTED]')
      .replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, 'AIza***[REDACTED]')
      .replace(/(access_token|key|client_secret)=([^&\s"]+)/gi, '$1=[REDACTED]')

    return sanitized
  }

  info(scope: string, message: string): LogEntry {
    return this.write('info', scope, message)
  }

  warn(scope: string, message: string): LogEntry {
    return this.write('warn', scope, message)
  }

  error(scope: string, message: string, err?: unknown): LogEntry {
    const suffix =
      err instanceof Error
        ? ` — ${err.message}`
        : err !== undefined
          ? ` — ${String(err)}`
          : ''
    return this.write('error', scope, `${message}${suffix}`)
  }

  getRecentEntries(): LogEntry[] {
    return [...this.entries]
  }

  subscribe(listener: (entry: LogEntry) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  private write(level: LogLevel, scope: string, rawMessage: string): LogEntry {
    const timestamp = new Date().toISOString()
    const safeMessage = this.maskSensitive(rawMessage)
    const entry: LogEntry = {
      id: `${Date.now()}-${++this.counter}`,
      timestamp,
      level,
      scope,
      message: safeMessage
    }

    this.entries.push(entry)
    if (this.entries.length > this.maxMemoryEntries) {
      this.entries.shift()
    }

    this.appendToDisk(entry)

    for (const listener of this.listeners) {
      try {
        listener(entry)
      } catch {
        // Never allow listener errors to disrupt logging
      }
    }

    return entry
  }

  private appendToDisk(entry: LogEntry): void {
    try {
      mkdirSync(this.logsDir, { recursive: true })
      const filePath = this.getLogFilePath()
      const line = `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.scope}] ${entry.message}\n`
      const lineBytes = Buffer.byteLength(line, 'utf8')

      if (existsSync(filePath)) {
        const stats = statSync(filePath)
        if (stats.size + lineBytes > this.maxBytes) {
          this.rotateFiles()
        }
      }

      appendFileSync(filePath, line, { encoding: 'utf8' })
    } catch {
      // Fail gracefully if disk or file handle is temporarily locked
    }
  }

  private rotateFiles(): void {
    const base = this.getLogFilePath()

    // Remove oldest backup if present (e.g. hw-manager.log.3)
    const oldest = `${base}.${this.maxBackups}`
    if (existsSync(oldest)) {
      rmSync(oldest, { force: true })
    }

    // Shift backups: .2 -> .3, .1 -> .2
    for (let i = this.maxBackups - 1; i >= 1; i--) {
      const src = `${base}.${i}`
      const dest = `${base}.${i + 1}`
      if (existsSync(src)) {
        renameSync(src, dest)
      }
    }

    // Current -> .1
    if (existsSync(base)) {
      renameSync(base, `${base}.1`)
    }
  }
}
