import { GoogleGenAI } from '@google/genai'
import { DEFAULT_GEMINI_MODEL } from '@shared/defaults'
import type { AppointmentStatus, GeminiLeadExtraction } from '@shared/types'
import type { RollingLogger } from './logger'
import type { NormalizedConversation } from './meta-client'

export type GenerateJsonContentFn = (params: {
  apiKey: string
  model: string
  prompt: string
  signal?: AbortSignal
}) => Promise<string>

export interface AnalyzeConversationOptions {
  apiKey: string
  model?: string
  adsMappingHint: string
  customerSegmentHint: string
  conversation: NormalizedConversation
  preMatchedAdName?: string
  signal?: AbortSignal
  logger?: RollingLogger
  retryDelaysMs?: number[]
  generateFn?: GenerateJsonContentFn
}

const VALID_APPOINTMENT_STATUSES = new Set<AppointmentStatus>([
  'Đã hẹn đến tập',
  'Đang cân nhắc',
  'Chưa hẹn'
])

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Đã hủy tác vụ.', 'AbortError'))
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new DOMException('Đã hủy tác vụ.', 'AbortError'))
    }

    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export function truncateVietnameseWords(text: string, maxWords = 20): string {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  const words = cleaned.split(' ')
  if (words.length <= maxWords) return cleaned
  return `${words.slice(0, maxWords).join(' ')}...`
}

export function normalizeAppointmentStatus(raw: unknown): AppointmentStatus {
  if (typeof raw === 'string') {
    const trimmed = raw.trim() as AppointmentStatus
    if (VALID_APPOINTMENT_STATUSES.has(trimmed)) {
      return trimmed
    }
    const lower = trimmed.toLowerCase()
    if (lower.includes('đã hẹn')) return 'Đã hẹn đến tập'
    if (lower.includes('cân nhắc')) return 'Đang cân nhắc'
  }
  return 'Chưa hẹn'
}

export function isRetryableGeminiError(err: unknown): boolean {
  if (!err) return false
  if (err instanceof DOMException && err.name === 'AbortError') return false

  const status = (err as { status?: number; code?: number }).status ?? (err as { code?: number }).code
  if (status === 429 || status === 503 || status === 500 || status === 502 || status === 504) {
    return true
  }

  const msg = (err instanceof Error ? err.message : String(err)).toUpperCase()
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('RATE LIMIT') ||
    msg.includes('OVERLOADED')
  )
}

export function buildLeadExtractionPrompt(params: {
  conversation: NormalizedConversation
  adsMappingHint: string
  customerSegmentHint: string
  preMatchedAdName?: string
}): string {
  const { conversation, adsMappingHint, customerSegmentHint, preMatchedAdName } = params
  const adsRuleSection = preMatchedAdName?.trim()
    ? `=== NGUỒN ADS ĐÃ XÁC ĐỊNH CHÍNH XÁC QUA ICON ===
Nguồn Ads của hội thoại này đã được hệ thống nhận diện cố định là: "${preMatchedAdName.trim()}".
Hãy điền chính xác "${preMatchedAdName.trim()}" vào trường "nguon_ads" và tập trung phân tích chuẩn xác 5 trường còn lại (loai_tep_khach, so_dien_thoai, da_hen_den, chi_tiet_lich_hen, tom_tat).`
    : `=== QUY TẮC NGUỒN ADS ===
${adsMappingHint.trim()}`

  return `Bạn là trợ lý phân tích dữ liệu Lead cho phòng tập Kickboxing HW.
Hãy đọc toàn bộ hội thoại Messenger dưới đây và trích xuất chính xác JSON gồm đúng 6 trường:
{
  "nguon_ads": "string",
  "loai_tep_khach": "string",
  "so_dien_thoai": "string (chỉ giữ chữ số SĐT khách cung cấp, nếu chưa có ghi rỗng \"\")",
  "da_hen_den": "Đã hẹn đến tập" | "Đang cân nhắc" | "Chưa hẹn",
  "chi_tiet_lich_hen": "string (ngày/giờ/cơ sở hẹn đến tập nếu có, nếu chưa có ghi rỗng \"\")",
  "tom_tat": "string (tóm tắt nhu cầu & tình trạng khách tối đa 20 từ tiếng Việt)"
}

${adsRuleSection}

=== QUY TẮC LOẠI TỆP KHÁCH ===
${customerSegmentHint.trim()}

=== QUY TẮC BẮT BUỘC ===
1. Trường "da_hen_den" CHỈ ĐƯỢC nhận 1 trong 3 giá trị: "Đã hẹn đến tập", "Đang cân nhắc", hoặc "Chưa hẹn".
2. Trường "tom_tat" ngắn gọn, súc tích, KHÔNG vượt quá 20 từ tiếng Việt.
3. Chỉ trả về đối tượng JSON hợp lệ, không thêm giải thích ngoài JSON.

=== DỮ LIỆU HỘI THOẠI ===
Khách hàng: ${conversation.customerName}
Thời gian cập nhật cuối (UTC+7): ${conversation.formattedUpdatedTime}
${conversation.transcript}`
}

export function parseGeminiLeadJson(rawText: string): GeminiLeadExtraction {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()

  const parsed = JSON.parse(stripped) as Record<string, unknown>
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Phản hồi Gemini không phải JSON object hợp lệ.')
  }

  const rawPhone = typeof parsed.so_dien_thoai === 'string' ? parsed.so_dien_thoai.trim() : ''
  const normalizedPhone =
    rawPhone.toLowerCase() === 'chưa có' || rawPhone.toLowerCase() === 'không có' ? '' : rawPhone

  return {
    nguon_ads:
      typeof parsed.nguon_ads === 'string' && parsed.nguon_ads.trim()
        ? parsed.nguon_ads.trim()
        : 'Chưa xác định',
    loai_tep_khach:
      typeof parsed.loai_tep_khach === 'string' && parsed.loai_tep_khach.trim()
        ? parsed.loai_tep_khach.trim()
        : 'Chưa phân loại',
    so_dien_thoai: normalizedPhone,
    da_hen_den: normalizeAppointmentStatus(parsed.da_hen_den),
    chi_tiet_lich_hen:
      typeof parsed.chi_tiet_lich_hen === 'string' ? parsed.chi_tiet_lich_hen.trim() : '',
    tom_tat:
      typeof parsed.tom_tat === 'string' && parsed.tom_tat.trim()
        ? truncateVietnameseWords(parsed.tom_tat, 20)
        : 'Khách nhắn tin tìm hiểu dịch vụ tập luyện.'
  }
}

const defaultGenerateJsonContent: GenerateJsonContentFn = async ({
  apiKey,
  model,
  prompt,
  signal
}) => {
  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model,
    contents: prompt,
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      abortSignal: signal
    }
  })

  return response.text ?? ''
}

export async function analyzeConversationWithGemini(
  options: AnalyzeConversationOptions
): Promise<{ extraction: GeminiLeadExtraction; warning?: string }> {
  const apiKey = options.apiKey.trim()
  if (!apiKey) {
    throw new Error('Thiếu GEMINI_API_KEY trong Cài đặt.')
  }

  const model = options.model?.trim() || DEFAULT_GEMINI_MODEL
  // Max 3 attempts total: attempt 1 -> wait 5s -> attempt 2 -> wait 10s -> attempt 3
  const retryDelaysMs = options.retryDelaysMs ?? [5000, 10000]
  const maxAttempts = retryDelaysMs.length + 1
  const generateFn = options.generateFn ?? defaultGenerateJsonContent

  const lockedAdName = options.preMatchedAdName?.trim() || undefined

  const prompt = buildLeadExtractionPrompt({
    conversation: options.conversation,
    adsMappingHint: options.adsMappingHint,
    customerSegmentHint: options.customerSegmentHint,
    preMatchedAdName: lockedAdName
  })

  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (options.signal?.aborted) {
      throw new DOMException('Đã hủy phân tích Gemini.', 'AbortError')
    }

    try {
      const rawText = await generateFn({
        apiKey,
        model,
        prompt,
        signal: options.signal
      })

      try {
        const extraction = parseGeminiLeadJson(rawText)
        if (lockedAdName) {
          extraction.nguon_ads = lockedAdName
        }
        return { extraction }
      } catch (parseErr) {
        const errMsg = parseErr instanceof Error ? parseErr.message : String(parseErr)
        options.logger?.warn(
          'GeminiAI',
          `Phản hồi JSON không hợp lệ cho khách "${options.conversation.customerName}": ${errMsg}`
        )
        const fallback = createFallbackExtraction(options.conversation)
        if (lockedAdName) {
          fallback.nguon_ads = lockedAdName
        }
        return {
          extraction: fallback,
          warning: `Dữ liệu JSON từ AI bị lỗi định dạng (${errMsg})`
        }
      }
    } catch (err) {
      lastError = err
      if (options.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw new DOMException('Đã hủy phân tích Gemini.', 'AbortError')
      }

      if (isRetryableGeminiError(err) && attempt < maxAttempts) {
        const waitMs = retryDelaysMs[attempt - 1] ?? 5000
        options.logger?.warn(
          'GeminiAI',
          `Gemini quá tải / giới hạn tốc độ (lần ${attempt}/${maxAttempts}) cho "${options.conversation.customerName}". Thử lại sau ${Math.round(waitMs / 1000)}s...`
        )
        await abortableSleep(waitMs, options.signal)
        continue
      }

      break
    }
  }

  const finalReason = lastError instanceof Error ? lastError.message : String(lastError)
  options.logger?.error(
    'GeminiAI',
    `Không thể phân tích hội thoại "${options.conversation.customerName}" sau khi thử lại`,
    lastError
  )

  const fallback = createFallbackExtraction(options.conversation)
  if (lockedAdName) {
    fallback.nguon_ads = lockedAdName
  }

  return {
    extraction: fallback,
    warning: `Lỗi AI: ${finalReason}`
  }
}

export function createFallbackExtraction(
  conversation: NormalizedConversation
): GeminiLeadExtraction {
  // Attempt lightweight regex phone extraction so lead phone isn't lost even if AI fails
  const phoneMatch = /(?:^|[^\d])(0[35789](?:[\s.-]*\d){8})(?!\d)/.exec(conversation.transcript)
  return {
    nguon_ads: conversation.labels[0] || 'Chưa phân tích (Lỗi AI)',
    loai_tep_khach: 'Cần kiểm tra thủ công',
    so_dien_thoai: phoneMatch ? phoneMatch[1].replace(/[\s.-]/g, '') : '',
    da_hen_den: 'Chưa hẹn',
    chi_tiet_lich_hen: '',
    tom_tat: 'Không thể phân tích tự động do lỗi kết nối hoặc quá tải AI.'
  }
}
