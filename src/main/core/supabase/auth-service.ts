import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AuthActionResult, AuthSessionState, AuthUserProfile, UserRole } from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseClientManager } from './client-manager'

interface StoredTokens {
  access_token: string
  refresh_token: string
}

export interface SafeStorageAdapter {
  isEncryptionAvailable(): boolean
  encryptString(plainText: string): Buffer
  decryptString(encrypted: Buffer): string
}

export function encodeStoredTokens(
  tokens: StoredTokens,
  adapter: SafeStorageAdapter | null,
  onWarn?: (message: string) => void
): Buffer {
  const serialized = JSON.stringify(tokens)
  if (adapter && adapter.isEncryptionAvailable()) {
    try {
      return adapter.encryptString(serialized)
    } catch (err) {
      onWarn?.(
        `safeStorage/Keychain không thể mã hóa phiên (${err instanceof Error ? err.message : String(err)}); dùng fallback lưu cục bộ.`
      )
    }
  }
  return Buffer.from(`PLAIN:${serialized}`, 'utf8')
}

export function decodeStoredTokens(
  rawBuffer: Buffer,
  adapter: SafeStorageAdapter | null,
  onWarn?: (message: string) => void
): { tokens: StoredTokens | null; shouldClear: boolean } {
  if (rawBuffer.length === 0) {
    return { tokens: null, shouldClear: true }
  }

  const asUtf8 = rawBuffer.toString('utf8')
  let jsonStr = ''
  if (asUtf8.startsWith('PLAIN:')) {
    jsonStr = asUtf8.slice('PLAIN:'.length).trim()
  } else {
    if (!adapter || !adapter.isEncryptionAvailable()) {
      return { tokens: null, shouldClear: false }
    }
    try {
      jsonStr = adapter.decryptString(rawBuffer).trim()
    } catch {
      onWarn?.(
        'Không thể giải mã phiên đăng nhập bằng safeStorage/Keychain; đã xóa phiên cũ để yêu cầu đăng nhập lại.'
      )
      return { tokens: null, shouldClear: true }
    }
  }

  if (!jsonStr) {
    return { tokens: null, shouldClear: true }
  }

  let parsed: Partial<StoredTokens> | null = null
  try {
    parsed = JSON.parse(jsonStr) as Partial<StoredTokens>
  } catch {
    onWarn?.('File phiên đăng nhập cục bộ (auth-session.enc) bị hỏng, đã tự động xóa.')
    return { tokens: null, shouldClear: true }
  }

  if (
    parsed &&
    typeof parsed.access_token === 'string' &&
    parsed.access_token.trim() &&
    typeof parsed.refresh_token === 'string' &&
    parsed.refresh_token.trim()
  ) {
    return {
      tokens: {
        access_token: parsed.access_token,
        refresh_token: parsed.refresh_token
      },
      shouldClear: false
    }
  }

  return { tokens: null, shouldClear: true }
}

async function resolveDefaultSafeStorage(): Promise<SafeStorageAdapter | null> {
  try {
    const electron = await import('electron')
    if (electron.safeStorage) {
      return electron.safeStorage
    }
  } catch {
    // Running inside Vitest / pure Node environment without Electron runtime
  }
  return null
}

export class SupabaseAuthService {
  private readonly clientManager: SupabaseClientManager
  private readonly userDataDir: string
  private readonly logger: RollingLogger
  private readonly storageOverride?: SafeStorageAdapter | null
  private currentUser: AuthUserProfile | null = null
  private onAuthStateChangedCallbacks = new Set<(state: AuthSessionState) => void>()

  constructor(options: {
    clientManager: SupabaseClientManager
    userDataDir: string
    logger: RollingLogger
    safeStorage?: SafeStorageAdapter | null
  }) {
    this.clientManager = options.clientManager
    this.userDataDir = options.userDataDir
    this.logger = options.logger
    this.storageOverride = options.safeStorage
  }

  private getSessionFilePath(): string {
    return join(this.userDataDir, 'auth-session.enc')
  }

  onAuthStateChanged(callback: (state: AuthSessionState) => void): () => void {
    this.onAuthStateChangedCallbacks.add(callback)
    return () => {
      this.onAuthStateChangedCallbacks.delete(callback)
    }
  }

  private emitAuthState(): void {
    const snapshot = this.getSessionState()
    for (const cb of this.onAuthStateChangedCallbacks) {
      try {
        cb(snapshot)
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  getSessionState(): AuthSessionState {
    return {
      authenticated: Boolean(this.currentUser),
      user: this.currentUser,
      configured: this.clientManager.isConfigured()
    }
  }

  getCurrentUser(): AuthUserProfile | null {
    return this.currentUser
  }

  async restoreSession(): Promise<AuthSessionState> {
    if (!this.clientManager.isConfigured()) {
      this.currentUser = null
      return this.getSessionState()
    }

    const stored = await this.loadStoredTokens()
    if (!stored) {
      this.currentUser = null
      return this.getSessionState()
    }

    const net = await checkInternetConnectivity({ timeoutMs: 3000 })
    if (!net.online) {
      this.logger.warn('Auth', 'Không có kết nối Internet khi khôi phục phiên đăng nhập.')
      this.currentUser = null
      return this.getSessionState()
    }

    try {
      const client = this.clientManager.getClient()
      const { data, error } = await client.auth.setSession({
        access_token: stored.access_token,
        refresh_token: stored.refresh_token
      })

      if (error || !data.session || !data.user) {
        this.logger.warn('Auth', `Phiên đăng nhập đã hết hạn hoặc không hợp lệ: ${error?.message ?? ''}`)
        await this.clearStoredTokens()
        this.currentUser = null
        this.emitAuthState()
        return this.getSessionState()
      }

      // Persist refreshed tokens
      await this.saveStoredTokens({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token
      })

      const profile = await this.fetchUserProfile(data.user.id, data.user.email ?? '')
      if (!profile || !profile.isActive) {
        await client.auth.signOut().catch(() => undefined)
        await this.clearStoredTokens()
        this.currentUser = null
        this.emitAuthState()
        return this.getSessionState()
      }

      this.currentUser = profile
      this.logger.info('Auth', `Đã khôi phục phiên đăng nhập (${profile.email} — ${profile.role}).`)
      this.emitAuthState()
      return this.getSessionState()
    } catch (err) {
      this.logger.error('Auth', 'Lỗi khôi phục phiên đăng nhập Supabase', err)
      this.currentUser = null
      this.emitAuthState()
      return this.getSessionState()
    }
  }

  async signIn(email: string, password: string): Promise<AuthActionResult> {
    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !password) {
      return {
        success: false,
        errorMessage: 'Vui lòng nhập đầy đủ Email và Mật khẩu.'
      }
    }

    if (!this.clientManager.isConfigured()) {
      return {
        success: false,
        errorMessage: 'Chưa cấu hình máy chủ Supabase. Vui lòng nhập Project URL và Anon Key trước.'
      }
    }

    const net = await checkInternetConnectivity({ timeoutMs: 3000 })
    if (!net.online) {
      return {
        success: false,
        offline: true,
        errorMessage: 'Không có kết nối Internet. Vui lòng kiểm tra mạng trước khi đăng nhập.'
      }
    }

    try {
      const client = this.clientManager.getClient()
      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password
      })

      if (error || !data.session || !data.user) {
        const msg = error?.message ?? 'Đăng nhập thất bại.'
        const lower = msg.toLowerCase()
        const friendly = lower.includes('invalid login credentials')
          ? 'Email hoặc mật khẩu không chính xác.'
          : lower.includes('email not confirmed')
            ? 'Tài khoản chưa được xác nhận Email trong Supabase Authentication.'
            : lower.includes('unexpected end of json') || lower.includes('unexpected token')
              ? 'Máy chủ Supabase trả về dữ liệu không hợp lệ (không phải JSON). Vui lòng kiểm tra lại Project URL (dạng https://<project-ref>.supabase.co) trong Cấu hình máy chủ Supabase.'
              : msg
        this.logger.warn('Auth', `Đăng nhập thất bại cho ${cleanEmail}: ${friendly}`)
        return { success: false, errorMessage: friendly }
      }

      const profile = await this.fetchUserProfile(data.user.id, data.user.email ?? cleanEmail)
      if (!profile) {
        await client.auth.signOut().catch(() => undefined)
        return {
          success: false,
          errorMessage:
            'Không tìm thấy hồ sơ phân quyền (profiles) cho tài khoản này. Vui lòng kiểm tra bảng profiles trên Supabase.'
        }
      }

      if (!profile.isActive) {
        await client.auth.signOut().catch(() => undefined)
        return {
          success: false,
          errorMessage: 'Tài khoản này đã bị vô hiệu hóa bởi Quản lý.'
        }
      }

      await this.saveStoredTokens({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token
      })

      this.currentUser = profile
      this.logger.info('Auth', `Đăng nhập thành công: ${profile.email} (${profile.role}).`)
      this.emitAuthState()

      return {
        success: true,
        session: this.getSessionState()
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Auth', 'Lỗi đăng nhập Supabase', err)
      return {
        success: false,
        errorMessage: `Lỗi đăng nhập: ${msg}`
      }
    }
  }

  async signOut(): Promise<AuthActionResult> {
    try {
      const client = this.clientManager.getClientOrNull()
      if (client) {
        await client.auth.signOut().catch(() => undefined)
      }
    } finally {
      await this.clearStoredTokens()
      const prevEmail = this.currentUser?.email
      this.currentUser = null
      if (prevEmail) {
        this.logger.info('Auth', `Đã đăng xuất tài khoản ${prevEmail}.`)
      }
      this.emitAuthState()
    }

    return {
      success: true,
      session: this.getSessionState()
    }
  }

  async updatePassword(newPassword: string): Promise<AuthActionResult> {
    if (!newPassword || newPassword.length < 6) {
      return {
        success: false,
        errorMessage: 'Mật khẩu mới phải có ít nhất 6 ký tự.'
      }
    }

    if (!this.currentUser) {
      return {
        success: false,
        errorMessage: 'Bạn chưa đăng nhập.'
      }
    }

    const net = await checkInternetConnectivity({ timeoutMs: 3000 })
    if (!net.online) {
      return {
        success: false,
        offline: true,
        errorMessage: 'Không có kết nối Internet. Không thể đổi mật khẩu lúc này.'
      }
    }

    try {
      const client = this.clientManager.getClient()
      const { error } = await client.auth.updateUser({ password: newPassword })
      if (error) {
        return { success: false, errorMessage: error.message }
      }
      this.logger.info('Auth', `Đã cập nhật mật khẩu cho tài khoản ${this.currentUser.email}.`)
      return { success: true, session: this.getSessionState() }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  private async fetchUserProfile(userId: string, fallbackEmail: string): Promise<AuthUserProfile | null> {
    const client = this.clientManager.getClient()
    const { data, error } = await client
      .from('profiles')
      .select('id, email, full_name, role, is_active')
      .eq('id', userId)
      .maybeSingle()

    if (error || !data) {
      this.logger.warn('Auth', `Không thể đọc bảng profiles cho user ${userId}: ${error?.message ?? 'not found'}`)
      return null
    }

    const role: UserRole = data.role === 'admin' ? 'admin' : 'receptionist'
    return {
      id: String(data.id),
      email: typeof data.email === 'string' && data.email ? data.email : fallbackEmail,
      fullName:
        typeof data.full_name === 'string' && data.full_name.trim()
          ? data.full_name.trim()
          : fallbackEmail.split('@')[0] || 'Nhân viên',
      role,
      isActive: data.is_active !== false
    }
  }

  private async getStorageAdapter(): Promise<SafeStorageAdapter | null> {
    if (this.storageOverride !== undefined) {
      return this.storageOverride
    }
    return resolveDefaultSafeStorage()
  }

  private async saveStoredTokens(tokens: StoredTokens): Promise<void> {
    await mkdir(this.userDataDir, { recursive: true })
    const adapter = await this.getStorageAdapter()
    const payload = encodeStoredTokens(tokens, adapter, (msg) => this.logger.warn('Auth', msg))
    await writeFile(this.getSessionFilePath(), payload)
  }

  private async loadStoredTokens(): Promise<StoredTokens | null> {
    try {
      const rawBuffer = await readFile(this.getSessionFilePath())
      const adapter = await this.getStorageAdapter()
      const { tokens, shouldClear } = decodeStoredTokens(rawBuffer, adapter, (msg) =>
        this.logger.warn('Auth', msg)
      )
      if (shouldClear) {
        await this.clearStoredTokens()
      }
      return tokens
    } catch {
      return null
    }
  }

  private async clearStoredTokens(): Promise<void> {
    await rm(this.getSessionFilePath(), { force: true }).catch(() => undefined)
  }
}
