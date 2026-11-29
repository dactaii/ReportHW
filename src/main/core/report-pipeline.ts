import type {
  AppConfig,
  LeadRow,
  ScanProgressEvent,
  ScanRequest,
  ScanResult
} from '@shared/types'
import { matchAdMarker } from './ad-marker-matcher'
import {
  abortableSleep,
  analyzeConversationWithGemini,
  type GenerateJsonContentFn
} from './gemini-analyzer'
import type { RollingLogger } from './logger'
import { fetchConversationsInDateRange, type NormalizedConversation } from './meta-client'
import { checkInternetConnectivity, type ConnectivityCheckOptions } from './network'

export interface RunLeadScanPipelineOptions {
  config: AppConfig
  request: ScanRequest
  signal?: AbortSignal
  logger?: RollingLogger
  onProgress?: (event: ScanProgressEvent) => void
  interRequestDelayMs?: number
  retryDelaysMs?: number[]
  fetchFn?: typeof fetch
  generateFn?: GenerateJsonContentFn
  connectivityOptions?: ConnectivityCheckOptions
}

function isNetworkDropError(err: unknown): boolean {
  if (!err) return false
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase()
  return (
    msg.includes('fetch failed') ||
    msg.includes('enotfound') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enetunreach') ||
    msg.includes('network')
  )
}

export async function runLeadScanPipeline(
  options: RunLeadScanPipelineOptions
): Promise<ScanResult> {
  const { config, request, signal, logger, onProgress } = options
  const interRequestDelayMs = options.interRequestDelayMs ?? 1500

  if (!config.systemUserToken.trim() || !config.pageId.trim() || !config.geminiApiKey.trim()) {
    return {
      status: 'error',
      rows: [],
      totalFetched: 0,
      analyzedCount: 0,
      failedCount: 0,
      errorMessage:
        'Thiếu cấu hình bắt buộc (Meta Token, Page ID hoặc Gemini API Key). Vui lòng hoàn tất trong mục Cài đặt.'
    }
  }

  logger?.registerSecrets([config.systemUserToken, config.geminiApiKey])

  // 1. Pre-flight internet reachability check (3s timeout)
  onProgress?.({
    phase: 'precheck',
    current: 0,
    total: 0,
    message: 'Đang kiểm tra kết nối Internet...'
  })

  const connectivity = await checkInternetConnectivity({
    ...options.connectivityOptions,
    fetchFn: options.connectivityOptions?.fetchFn ?? options.fetchFn,
    signal
  })

  if (!connectivity.online) {
    const msg =
      connectivity.errorMessage ??
      'Không có kết nối Internet. Vui lòng kiểm tra đường truyền mạng.'
    logger?.warn('Pipeline', `Dừng quét do mất kết nối mạng: ${msg}`)
    onProgress?.({
      phase: 'error',
      current: 0,
      total: 0,
      message: msg
    })
    return {
      status: 'offline',
      rows: [],
      totalFetched: 0,
      analyzedCount: 0,
      failedCount: 0,
      errorMessage: msg
    }
  }

  // 2. Fetch Meta Messenger conversations within UTC+7 date range
  onProgress?.({
    phase: 'meta_auth',
    current: 0,
    total: 0,
    message: 'Đang xác thực Fanpage & tải danh sách hội thoại từ Meta...'
  })

  let conversations: NormalizedConversation[] = []
  try {
    conversations = await fetchConversationsInDateRange({
      systemUserToken: config.systemUserToken,
      pageId: config.pageId,
      startDate: request.startDate,
      endDate: request.endDate,
      fetchFn: options.fetchFn,
      signal,
      logger,
      onPageProgress: (fetchedSoFar, pageNumber) => {
        onProgress?.({
          phase: 'meta_fetch',
          current: fetchedSoFar,
          total: fetchedSoFar,
          message: `Đang tải hội thoại Meta (Trang ${pageNumber} — đã khớp ${fetchedSoFar} hội thoại)...`
        })
      }
    })
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      logger?.info('Pipeline', 'Người dùng đã hủy quá trình tải hội thoại Meta.')
      onProgress?.({
        phase: 'cancelled',
        current: 0,
        total: 0,
        message: 'Đã hủy quét báo cáo.'
      })
      return {
        status: 'cancelled',
        rows: [],
        totalFetched: 0,
        analyzedCount: 0,
        failedCount: 0
      }
    }

    const msg = err instanceof Error ? err.message : String(err)
    logger?.error('Pipeline', 'Lỗi trong bước tải dữ liệu Meta', err)
    onProgress?.({
      phase: 'error',
      current: 0,
      total: 0,
      message: msg
    })
    return {
      status: isNetworkDropError(err) ? 'offline' : 'error',
      rows: [],
      totalFetched: 0,
      analyzedCount: 0,
      failedCount: 0,
      errorMessage: msg
    }
  }

  const total = conversations.length
  if (total === 0) {
    logger?.info(
      'Pipeline',
      `Không có hội thoại nào trong khoảng ${request.startDate} đến ${request.endDate}.`
    )
    onProgress?.({
      phase: 'completed',
      current: 0,
      total: 0,
      message: 'Hoàn tất — không có hội thoại mới trong khoảng ngày đã chọn.'
    })
    return {
      status: 'completed',
      rows: [],
      totalFetched: 0,
      analyzedCount: 0,
      failedCount: 0
    }
  }

  // 3. Analyze each conversation sequentially with 1.5s inter-request pacing & partial preservation
  const rows: LeadRow[] = []
  let failedCount = 0

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) {
      logger?.info('Pipeline', `Đã hủy quét ở ${rows.length}/${total} hội thoại. Giữ nguyên kết quả đã phân tích.`)
      onProgress?.({
        phase: 'cancelled',
        current: rows.length,
        total,
        message: `Đã hủy — giữ nguyên ${rows.length}/${total} hội thoại đã phân tích.`
      })
      return {
        status: 'cancelled',
        rows,
        totalFetched: total,
        analyzedCount: rows.length,
        failedCount
      }
    }

    const conv = conversations[i]
    const markerMatch = matchAdMarker(
      conv.chronologicalMessages ?? [],
      config.adMarkerRules ?? []
    )
    if (markerMatch.matched && markerMatch.adName) {
      logger?.info(
        'AdMatcher',
        `Khớp icon "${markerMatch.matchedMarker ?? ''}" → "${markerMatch.adName}" cho khách "${conv.customerName}".`
      )
    }

    onProgress?.({
      phase: 'analyzing',
      current: i,
      total,
      message: `Đang phân tích AI (${i + 1}/${total}): ${conv.customerName}...`
    })

    try {
      const { extraction, warning } = await analyzeConversationWithGemini({
        apiKey: config.geminiApiKey,
        model: config.geminiModel,
        adsMappingHint: config.adsMappingHint,
        customerSegmentHint: config.customerSegmentHint,
        conversation: conv,
        preMatchedAdName: markerMatch.matched ? markerMatch.adName : undefined,
        signal,
        logger,
        retryDelaysMs: options.retryDelaysMs,
        generateFn: options.generateFn
      })

      if (warning) {
        failedCount += 1
        // Mid-run connectivity check if failure looks like network loss
        if (isNetworkDropError(warning)) {
          const midCheck = await checkInternetConnectivity({
            ...options.connectivityOptions,
            fetchFn: options.connectivityOptions?.fetchFn ?? options.fetchFn,
            signal
          })
          if (!midCheck.online) {
            logger?.warn(
              'Pipeline',
              `Mất kết nối mạng giữa chừng ở hội thoại ${i + 1}/${total}. Đã bảo toàn ${rows.length} dòng trước đó.`
            )
            onProgress?.({
              phase: 'error',
              current: rows.length,
              total,
              message: `Mất kết nối Internet giữa chừng — đã giữ lại ${rows.length}/${total} hội thoại.`
            })
            return {
              status: 'offline',
              rows,
              totalFetched: total,
              analyzedCount: rows.length,
              failedCount,
              errorMessage: `Mất kết nối Internet khi đang xử lý (${rows.length}/${total} hội thoại đã được giữ lại an toàn).`
            }
          }
        }
      }

      const deterministicAdName =
        markerMatch.matched && markerMatch.adName ? markerMatch.adName : undefined

      const row: LeadRow = {
        id: conv.id,
        updatedTimeIso: conv.updatedTimeIso,
        thoiGianTuongTac: conv.formattedUpdatedTime,
        tenKhachHang: conv.customerName,
        soDienThoai: extraction.so_dien_thoai,
        nguonAds: deterministicAdName ?? extraction.nguon_ads,
        adMatchMethod: deterministicAdName ? 'marker' : 'ai',
        matchedMarker: deterministicAdName ? markerMatch.matchedMarker : undefined,
        loaiTepKhach: extraction.loai_tep_khach,
        daHenDen: extraction.da_hen_den,
        chiTietLichHen: extraction.chi_tiet_lich_hen,
        tomTat: extraction.tom_tat,
        conversationLink: conv.conversationLink,
        labels: conv.labels,
        transcript: conv.transcript,
        approved: !warning,
        analysisError: warning
      }

      rows.push(row)

      onProgress?.({
        phase: 'analyzing',
        current: i + 1,
        total,
        message: `Đã phân tích ${i + 1}/${total} hội thoại (${conv.customerName})`,
        latestRow: row
      })

      // Apply 1.5s inter-request pacing before the next Gemini call
      if (i < total - 1 && interRequestDelayMs > 0) {
        await abortableSleep(interRequestDelayMs, signal)
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        logger?.info(
          'Pipeline',
          `Đã hủy quét ở ${rows.length}/${total} hội thoại. Giữ nguyên dữ liệu đã xử lý.`
        )
        onProgress?.({
          phase: 'cancelled',
          current: rows.length,
          total,
          message: `Đã hủy — giữ nguyên ${rows.length}/${total} hội thoại đã phân tích.`
        })
        return {
          status: 'cancelled',
          rows,
          totalFetched: total,
          analyzedCount: rows.length,
          failedCount
        }
      }

      failedCount += 1
      logger?.error('Pipeline', `Lỗi không mong muốn ở hội thoại "${conv.customerName}"`, err)
    }
  }

  logger?.info(
    'Pipeline',
    `Hoàn tất quét ${rows.length}/${total} hội thoại (lỗi phân tích: ${failedCount}).`
  )
  onProgress?.({
    phase: 'completed',
    current: rows.length,
    total,
    message: `Hoàn tất phân tích ${rows.length}/${total} hội thoại.`
  })

  return {
    status: 'completed',
    rows,
    totalFetched: total,
    analyzedCount: rows.length,
    failedCount
  }
}
