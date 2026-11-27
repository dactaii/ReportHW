import type { ConnectivityResult } from '@shared/types'

export interface ConnectivityCheckOptions {
  timeoutMs?: number
  endpoints?: string[]
  fetchFn?: typeof fetch
  signal?: AbortSignal
}

const DEFAULT_ENDPOINTS = [
  'https://www.gstatic.com/generate_204',
  'https://www.googleapis.com/discovery/v1/apis?fields=kind'
]

export async function checkInternetConnectivity(
  options: ConnectivityCheckOptions = {}
): Promise<ConnectivityResult> {
  const timeoutMs = options.timeoutMs ?? 3000
  const endpoints = options.endpoints ?? DEFAULT_ENDPOINTS
  const fetchFn = options.fetchFn ?? globalThis.fetch
  const checkedAt = new Date().toISOString()

  let lastError = 'Không thể kết nối mạng Internet.'

  for (const endpoint of endpoints) {
    if (options.signal?.aborted) {
      return {
        online: false,
        checkedAt,
        errorMessage: 'Đã hủy kiểm tra kết nối.'
      }
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('CONNECTIVITY_TIMEOUT')), timeoutMs)
    const onExternalAbort = (): void => controller.abort(options.signal?.reason)
    options.signal?.addEventListener('abort', onExternalAbort, { once: true })

    const start = Date.now()
    try {
      const response = await fetchFn(endpoint, {
        method: 'GET',
        headers: { 'Cache-Control': 'no-cache' },
        signal: controller.signal
      })

      // Any HTTP response from edge/API proves active internet connectivity
      if (response.status >= 200 && response.status < 500) {
        return {
          online: true,
          latencyMs: Date.now() - start,
          checkedAt
        }
      }
      lastError = `Máy chủ phản hồi mã HTTP ${response.status}`
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      lastError =
        msg.includes('CONNECTIVITY_TIMEOUT') || msg.toLowerCase().includes('abort')
          ? `Quá thời gian kiểm tra mạng (${timeoutMs}ms).`
          : `Không có kết nối Internet (${msg}).`
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', onExternalAbort)
    }
  }

  return {
    online: false,
    checkedAt,
    errorMessage: lastError
  }
}
