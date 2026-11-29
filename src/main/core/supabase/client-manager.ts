import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { RollingLogger } from '../logger'

export interface SupabaseCredentials {
  url: string
  anonKey: string
}

/**
 * Normalizes a Supabase Project URL:
 * - Trims whitespace and trailing slashes.
 * - Auto-converts Supabase Dashboard browser URLs such as
 *   `https://supabase.com/dashboard/project/<ref>(/...)` or
 *   `https://app.supabase.com/project/<ref>(/...)`
 *   into the actual API Project URL `https://<ref>.supabase.co`.
 */
export function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return ''

  const dashboardMatch = trimmed.match(
    /^https?:\/\/(?:app\.)?supabase\.com\/(?:dashboard\/)?project\/([a-z0-9-]+)(?:\/.*)?$/i
  )
  if (dashboardMatch?.[1]) {
    return `https://${dashboardMatch[1].toLowerCase()}.supabase.co`
  }

  return trimmed
}

export function sanitizeSupabaseKey(raw: string): string {
  return raw.replace(/[\r\n\t]+/g, '').trim()
}

export class SupabaseClientManager {
  private client: SupabaseClient | null = null
  private currentUrl = ''
  private currentAnonKey = ''
  private readonly logger: RollingLogger
  private readonly baseFetch: typeof fetch

  constructor(logger: RollingLogger, baseFetch: typeof fetch = globalThis.fetch) {
    this.logger = logger
    this.baseFetch = baseFetch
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

  configure(url: string, anonKey: string, forceRecreate = false): boolean {
    const cleanUrl = normalizeSupabaseUrl(url)
    const cleanKey = sanitizeSupabaseKey(anonKey)

    if (
      !forceRecreate &&
      cleanUrl === this.currentUrl &&
      cleanKey === this.currentAnonKey &&
      this.client
    ) {
      return false // No change
    }

    this.currentUrl = cleanUrl
    this.currentAnonKey = cleanKey

    if (!cleanUrl || !cleanKey) {
      this.client = null
      return true
    }

    this.logger.registerSecrets([cleanKey])

    if (url.trim() && cleanUrl !== url.trim().replace(/\/+$/, '')) {
      this.logger.info(
        'Supabase',
        `Đã tự động chuẩn hóa Dashboard URL sang API Project URL: ${cleanUrl}`
      )
    }

    const wrappedFetch = this.createSafeFetch()

    this.client = createClient(cleanUrl, cleanKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: true,
        detectSessionInUrl: false
      },
      global: {
        fetch: wrappedFetch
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

  /**
   * Wraps fetch for @supabase/supabase-js so empty or non-JSON HTTP responses
   * are logged cleanly with masked details and turned into structured JSON errors
   * instead of crashing auth-js with raw "Unexpected end of JSON input".
   */
  private createSafeFetch(): typeof fetch {
    return async (
      input: Parameters<typeof fetch>[0],
      init?: Parameters<typeof fetch>[1]
    ): Promise<Response> => {
      const response = await this.baseFetch(input, init)

      const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const isAuthEndpoint = urlStr.includes('/auth/v1/')

      if (!isAuthEndpoint) {
        return response
      }

      // Inspect auth responses to guard against empty bodies or HTML pages
      const contentType = (response.headers.get('content-type') ?? '').toLowerCase()
      const rawText = await response.text()
      const trimmed = rawText.trim()

      const safePath = (() => {
        try {
          const u = new URL(urlStr)
          return `${u.origin}${u.pathname}`
        } catch {
          return urlStr
        }
      })()

      if (!response.ok && (!trimmed || !contentType.includes('application/json'))) {
        const snippet = trimmed.replace(/\s+/g, ' ').slice(0, 180)
        this.logger.warn(
          'Supabase',
          `Phản hồi Auth không phải JSON (HTTP ${response.status}) tại ${safePath}${snippet ? `: ${snippet}` : ' (body trống)'}`
        )
        const synthetic = JSON.stringify({
          error: 'invalid_response',
          error_description: `Máy chủ Supabase phản hồi không hợp lệ (HTTP ${response.status}). Vui lòng kiểm tra lại Project URL (dạng https://<project-ref>.supabase.co) và API Key.`
        })
        return new Response(synthetic, {
          status: response.status,
          statusText: response.statusText,
          headers: { 'content-type': 'application/json' }
        })
      }

      if (response.ok && (!trimmed || (!contentType.includes('application/json') && !trimmed.startsWith('{') && !trimmed.startsWith('[')))) {
        const snippet = trimmed.replace(/\s+/g, ' ').slice(0, 180)
        this.logger.warn(
          'Supabase',
          `Phản hồi Auth HTTP ${response.status} không phải JSON tại ${safePath}${snippet ? `: ${snippet}` : ' (body trống)'}`
        )
        const synthetic = JSON.stringify({
          error: 'non_json_response',
          error_description:
            'Địa chỉ Supabase không trả về dữ liệu JSON hợp lệ. Hãy chắc chắn bạn nhập Project URL (https://<project-ref>.supabase.co), không phải đường dẫn Dashboard.'
        })
        return new Response(synthetic, {
          status: 502,
          statusText: 'Bad Gateway',
          headers: { 'content-type': 'application/json' }
        })
      }

      return new Response(rawText, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers
      })
    }
  }

  async testConnection(
    url: string,
    anonKey: string,
    fetchFn: typeof fetch = this.baseFetch
  ): Promise<{ ok: boolean; normalizedUrl?: string; errorMessage?: string }> {
    const cleanUrl = normalizeSupabaseUrl(url)
    const cleanKey = sanitizeSupabaseKey(anonKey)

    if (!cleanUrl || !cleanKey) {
      return {
        ok: false,
        errorMessage: 'Vui lòng nhập đầy đủ Project URL và Anon / Publishable Key.'
      }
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

      const rawBody = await response.text().catch(() => '')
      const bodySnippet = rawBody.replace(/\s+/g, ' ').trim().slice(0, 200)

      if (response.ok) {
        // Verify the endpoint actually returned Supabase Auth JSON (not an HTML dashboard page)
        let parsedJson: unknown = null
        try {
          parsedJson = rawBody.trim() ? JSON.parse(rawBody) : null
        } catch {
          parsedJson = null
        }

        if (!parsedJson || typeof parsedJson !== 'object') {
          this.logger.warn(
            'Supabase',
            `Kiểm tra kết nối nhận được phản hồi không phải JSON từ ${cleanUrl}/auth/v1/settings: ${bodySnippet || '(trống)'}`
          )
          return {
            ok: false,
            errorMessage:
              'Project URL không phải API endpoint Supabase hợp lệ (không trả về JSON). Hãy nhập URL dạng https://<project-ref>.supabase.co từ Project Settings → API.'
          }
        }

        this.logger.info('Supabase', `Kiểm tra kết nối Supabase thành công (${cleanUrl}).`)
        return { ok: true, normalizedUrl: cleanUrl }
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
