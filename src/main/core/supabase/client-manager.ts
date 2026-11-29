import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { RollingLogger } from '../logger'

export interface SupabaseCredentials {
  url: string
  anonKey: string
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
    const cleanUrl = url.trim().replace(/\/+$/, '')
    const cleanKey = anonKey.trim()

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

  async testConnection(url: string, anonKey: string): Promise<{ ok: boolean; errorMessage?: string }> {
    const cleanUrl = url.trim().replace(/\/+$/, '')
    const cleanKey = anonKey.trim()

    if (!cleanUrl || !cleanKey) {
      return { ok: false, errorMessage: 'Vui lòng nhập đầy đủ Project URL và Anon Key.' }
    }

    try {
      const parsed = new URL(cleanUrl)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { ok: false, errorMessage: 'Project URL phải bắt đầu bằng https://.' }
      }
    } catch {
      return { ok: false, errorMessage: 'Project URL không đúng định dạng URL hợp lệ.' }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 6000)

    try {
      const response = await fetch(`${cleanUrl}/rest/v1/`, {
        method: 'GET',
        headers: {
          apikey: cleanKey,
          Authorization: `Bearer ${cleanKey}`
        },
        signal: controller.signal
      })

      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          errorMessage: 'Anon Key không hợp lệ hoặc bị từ chối truy cập (HTTP 401/403).'
        }
      }

      if (response.status >= 200 && response.status < 500) {
        return { ok: true }
      }

      return {
        ok: false,
        errorMessage: `Máy chủ Supabase phản hồi lỗi HTTP ${response.status}.`
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return {
        ok: false,
        errorMessage: msg.toLowerCase().includes('abort')
          ? 'Quá thời gian kết nối tới Supabase (6 giây). Vui lòng kiểm tra mạng.'
          : `Không thể kết nối tới máy chủ Supabase: ${msg}`
      }
    } finally {
      clearTimeout(timer)
    }
  }
}
