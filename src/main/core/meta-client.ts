import {
  formatVnDateTime,
  isTimestampOlderThanRangeStart,
  isTimestampWithinRange,
  parseVnDateRange
} from './date-range'
import type { RollingLogger } from './logger'

const GRAPH_BASE_URL = 'https://graph.facebook.com/v21.0'

export interface MetaParticipant {
  id: string
  name?: string
  email?: string
}

export interface MetaMessageItem {
  id?: string
  message?: string
  created_time: string
  from?: {
    id?: string
    name?: string
  }
}

export interface MetaConversationRaw {
  id: string
  updated_time: string
  link?: string
  participants?: {
    data?: MetaParticipant[]
  }
  labels?: {
    data?: Array<{ name?: string }>
  }
  messages?: {
    data?: MetaMessageItem[]
  }
}

interface MetaGraphPageResponse {
  data?: MetaConversationRaw[]
  paging?: {
    next?: string
  }
  error?: {
    message?: string
    code?: number
    type?: string
  }
}

export interface ChronologicalChatMessage {
  message: string
  createdTime: string
  isFromPage: boolean
}

export interface NormalizedConversation {
  id: string
  updatedTimeIso: string
  formattedUpdatedTime: string
  customerName: string
  conversationLink: string
  labels: string[]
  transcript: string
  chronologicalMessages?: ChronologicalChatMessage[]
}

export interface FetchConversationsOptions {
  systemUserToken: string
  pageId: string
  startDate: string
  endDate: string
  fetchFn?: typeof fetch
  signal?: AbortSignal
  logger?: RollingLogger
  onPageProgress?: (fetchedSoFar: number, pageNumber: number) => void
}

export async function exchangePageAccessToken(options: {
  systemUserToken: string
  pageId: string
  fetchFn?: typeof fetch
  signal?: AbortSignal
  logger?: RollingLogger
}): Promise<string> {
  const fetchFn = options.fetchFn ?? globalThis.fetch
  const pageId = options.pageId.trim()
  const sysToken = options.systemUserToken.trim()

  if (!pageId || !sysToken) {
    throw new Error('Thiếu PAGE_ID hoặc SYSTEM_USER_TOKEN trong Cài đặt.')
  }

  const url = `${GRAPH_BASE_URL}/${encodeURIComponent(pageId)}?fields=access_token&access_token=${encodeURIComponent(sysToken)}`
  options.logger?.info('MetaAPI', `Đang lấy Page Access Token cho Fanpage ${pageId}...`)

  const response = await fetchFn(url, {
    method: 'GET',
    signal: options.signal
  })

  const payload = (await response.json().catch(() => ({}))) as {
    access_token?: string
    error?: { message?: string; code?: number }
  }

  if (!response.ok || !payload.access_token) {
    const reason =
      payload.error?.message ?? `HTTP ${response.status} khi đổi Page Access Token từ Meta.`
    throw new Error(`Lỗi xác thực Meta Graph API: ${reason}`)
  }

  options.logger?.registerSecrets([payload.access_token])
  options.logger?.info('MetaAPI', 'Đã lấy Page Access Token thành công.')
  return payload.access_token
}

export function buildConversationTranscript(
  conv: MetaConversationRaw,
  pageId: string
): NormalizedConversation {
  const participants = conv.participants?.data ?? []
  const customerParticipant = participants.find((p) => p.id !== pageId)

  const rawMessages = [...(conv.messages?.data ?? [])]
  rawMessages.sort(
    (a, b) => new Date(a.created_time).getTime() - new Date(b.created_time).getTime()
  )

  let inferredCustomerName = customerParticipant?.name?.trim() ?? ''
  if (!inferredCustomerName) {
    const msgFromCustomer = rawMessages.find((m) => m.from?.id && m.from.id !== pageId)
    inferredCustomerName = msgFromCustomer?.from?.name?.trim() || 'Khách hàng Messenger'
  }

  const labels = (conv.labels?.data ?? [])
    .map((item) => item.name?.trim() ?? '')
    .filter((name) => name.length > 0)

  const lines: string[] = []
  if (labels.length > 0) {
    lines.push(`[Nhãn hội thoại]: ${labels.join(', ')}`)
  }

  const chronologicalMessages: ChronologicalChatMessage[] = rawMessages.map((msg) => ({
    message: msg.message ?? '',
    createdTime: msg.created_time,
    isFromPage: msg.from?.id === pageId
  }))

  for (const msg of rawMessages) {
    const isPage = msg.from?.id === pageId
    const speaker = isPage ? 'Fanpage' : `Khách (${inferredCustomerName})`
    const timeLabel = formatVnDateTime(msg.created_time)
    const content = msg.message?.trim() || '[Đính kèm / Nhãn dán]'
    lines.push(`[${timeLabel}] ${speaker}: ${content}`)
  }

  const normalizedLink = conv.link
    ? conv.link.startsWith('http')
      ? conv.link
      : `https://www.facebook.com${conv.link.startsWith('/') ? '' : '/'}${conv.link}`
    : `https://business.facebook.com/latest/inbox/all`

  return {
    id: conv.id,
    updatedTimeIso: conv.updated_time,
    formattedUpdatedTime: formatVnDateTime(conv.updated_time),
    customerName: inferredCustomerName,
    conversationLink: normalizedLink,
    labels,
    transcript: lines.join('\n'),
    chronologicalMessages
  }
}

export async function fetchConversationsInDateRange(
  options: FetchConversationsOptions
): Promise<NormalizedConversation[]> {
  const fetchFn = options.fetchFn ?? globalThis.fetch
  const range = parseVnDateRange(options.startDate, options.endDate)

  const pageAccessToken = await exchangePageAccessToken({
    systemUserToken: options.systemUserToken,
    pageId: options.pageId,
    fetchFn,
    signal: options.signal,
    logger: options.logger
  })

  const fields =
    'participants,updated_time,link,labels{name},messages.limit(50){message,from,created_time}'
  let nextUrl: string | undefined =
    `${GRAPH_BASE_URL}/${encodeURIComponent(options.pageId.trim())}/conversations` +
    `?fields=${encodeURIComponent(fields)}&limit=25&access_token=${encodeURIComponent(pageAccessToken)}`

  const matched: NormalizedConversation[] = []
  let pageNumber = 0

  while (nextUrl) {
    if (options.signal?.aborted) {
      throw new DOMException('Đã hủy tải hội thoại Meta.', 'AbortError')
    }

    pageNumber += 1
    const response = await fetchFn(nextUrl, {
      method: 'GET',
      signal: options.signal
    })

    const payload = (await response.json().catch(() => ({}))) as MetaGraphPageResponse
    if (!response.ok || payload.error) {
      const errMsg =
        payload.error?.message ?? `Meta Graph API trả lỗi HTTP ${response.status} ở trang ${pageNumber}.`
      throw new Error(`Lỗi tải danh sách hội thoại: ${errMsg}`)
    }

    const items = payload.data ?? []
    if (items.length === 0) {
      break
    }

    let stopPaging = false
    for (const conv of items) {
      if (!conv.updated_time) continue

      if (isTimestampOlderThanRangeStart(conv.updated_time, range)) {
        // Meta sorts conversations by updated_time DESC -> safe to stop paging immediately
        stopPaging = true
        break
      }

      if (isTimestampWithinRange(conv.updated_time, range)) {
        matched.push(buildConversationTranscript(conv, options.pageId.trim()))
      }
    }

    options.onPageProgress?.(matched.length, pageNumber)
    options.logger?.info(
      'MetaAPI',
      `Đã quét trang ${pageNumber}: khớp ${matched.length} hội thoại trong khoảng ${range.startDate} -> ${range.endDate}.`
    )

    if (stopPaging || !payload.paging?.next) {
      break
    }

    nextUrl = payload.paging.next
  }

  return matched
}
