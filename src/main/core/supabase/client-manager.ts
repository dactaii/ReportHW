import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { RollingLogger } from '../logger'

export interface SupabaseCredentials {
  url: string
  anonKey: string
}

function sanitizeUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '')
}

function sanitizeApiKey(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, '').trim()
}

export class SupabaseClientManager {
  private client: SupabaseClient | null = null
  private currentUrl = ''
  private currentAnonKey = ''
  private readonly logger: RollingLogger

  constructor(logger: RollingLogger) {
    this.logger = logger
  }

  isConfigured(): boolean {
    return Boolean(this.currentUrl && this.currentAnonKey)
  }

  getCredentials(): SupabaseCredentials {
    return {
      url: this.currentUrl,
      anonKey: this.currentAnonKey
    }
  }

  configure(url: string, anonKey: string): boolean {
    const cleanUrl = sanitizeUrl(url)
    const cleanKey = sanitizeApiKey(anonKey)

    if (cleanUrl === this.currentUrl && cleanKey === this.currentAnonKey && this.client) {
      return false // No change
    }

    this.currentUrl = cleanUrl
    this.currentAnonKey = cleanKey

    if (!cleanUrl || !cleanKey) {
      this.client = null
      return true
    }

    this.logger.registerSecrets([cleanKey])

    this.client = createClient(cleanUrl, cleanKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: true,
        detectSessionInUrl: false
      },
      realtime: {
        params: {
          eventsPerSecond: 5
        }
      }
    })

    this.logger.info('Supabase', `Đã khởi tạo kết nối Supabase client (${cleanUrl}).`)
    return true
  }

  getClient(): SupabaseClient {
    if (!this.client) {
      throw new Error(
        'Chưa cấu hình máy chủ Supabase (Project URL & Anon Key). Vui lòng cấu hình trước khi tiếp tục.'
      )
    }
    return this.client
  }

  getClientOrNull(): SupabaseClient | null {
    return this.client
  }

  async testConnection(
    url: string,
    anonKey: string,
    fetchFn: typeof fetch = globalThis.fetch
  ): Promise<{ ok: boolean; errorMessage?: string }> {
    const cleanUrl = sanitizeUrl(url)
    const cleanKey = sanitizeApiKey(anonKey)

    if (!cleanUrl || !cleanKey) {
      return { ok: false, errorMessage: 'Vui lòng nhập đầy đủ Project URL và Anon / Publishable Key.' }
    }

    try {
      const parsed = new URL(cleanUrl)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, errorMessage: 'Project URL phải bắt đầu bằng https://.' }
      }
    } catch {
      return { ok: false, errorMessage: 'Project URL không đúng định dạng URL hợp lệ.' }
    }

    this.logger.registerSecrets([cleanKey])

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)

    try {
      // Call /auth/v1/settings with ONLY the apikey header (no Authorization: Bearer)
      // so both new Publishable Keys (sb_publishable_...) and legacy JWT anon keys (eyJ...) succeed.
      const response = await fetchFn(`${cleanUrl}/auth/v1/settings`, {
        method: 'GET',
        headers: {
          apikey: cleanKey
        },
        signal: controller.signal
      })

      if (response.ok) {
        this.logger.info('Supabase', `Kiểm tra kết nối Supabase thành công (${cleanUrl}).`)
        return { ok: true }
      }

      let bodySnippet = ''
      try {
        const rawBody = await response.text()
        bodySnippet = rawBody.replace(/\s+/g, ' ').trim().slice(0, 200)
      } catch {
        // Ignore body read failures
      }

      this.logger.warn(
        'Supabase',
        `Kiểm tra kết nối Supabase thất bại (HTTP ${response.status})${bodySnippet ? `: ${bodySnippet}` : '.'}`
      )

      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          errorMessage: `API Key không hợp lệ hoặc bị từ chối truy cập (HTTP ${response.status}). Vui lòng kiểm tra lại Publishable Key (sb_publishable_...) hoặc Legacy Anon Key.`
        }
      }

      return {
        ok: false,
        errorMessage: `Máy chủ Supabase phản hồi lỗi HTTP ${response.status}${bodySnippet ? ` (${this.logger.maskSensitive(bodySnippet)})` : ''}.`
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Supabase', 'Lỗi kết nối khi kiểm tra máy chủ Supabase', err)
      return {
        ok: false,
        errorMessage: msg.toLowerCase().includes('abort')
          ? 'Quá thời gian kết nối tới Supabase (6 giây). Vui lòng kiểm tra mạng.'
          : `Không thể kết nối tới máy chủ Supabase: ${this.logger.maskSensitive(msg)}`
      }
    } finally {
      clearTimeout(timer)
    }
  }
}
