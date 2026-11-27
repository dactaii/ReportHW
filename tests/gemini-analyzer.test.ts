import { describe, expect, it, vi } from 'vitest'
import {
  analyzeConversationWithGemini,
  truncateVietnameseWords
} from '../src/main/core/gemini-analyzer'
import type { NormalizedConversation } from '../src/main/core/meta-client'

const sampleConversation: NormalizedConversation = {
  id: 'conv_101',
  updatedTimeIso: '2026-11-27T10:00:00+0700',
  formattedUpdatedTime: '27/11/2026 10:00',
  customerName: 'Lê Thu Hà',
  conversationLink: 'https://www.facebook.com/messages/t/conv_101',
  labels: ['Ads_Kickboxing_Nu'],
  transcript:
    '[27/11/2026 09:55] Khách (Lê Thu Hà): Cho mình đăng ký tập thử lớp tối nay 18h30, sđt 0987654321'
}

describe('Gemini AI Analyzer — Retry/Backoff & Malformed JSON Fallback', () => {
  it('retries with exponential backoff on 503 UNAVAILABLE and succeeds on 3rd attempt', async () => {
    const generateMock = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('503 UNAVAILABLE: Model overloaded'), { status: 503 }))
      .mockRejectedValueOnce(Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 }))
      .mockResolvedValueOnce(
        JSON.stringify({
          nguon_ads: 'Ads Kickboxing Nữ',
          loai_tep_khach: 'Giảm cân / Đốt mỡ',
          so_dien_thoai: '0987654321',
          da_hen_den: 'Đã hẹn đến tập',
          chi_tiet_lich_hen: '18h30 tối nay',
          tom_tat: 'Khách nữ đăng ký tập thử ca 18h30 tối nay giảm mỡ.'
        })
      )

    const res = await analyzeConversationWithGemini({
      apiKey: 'AIzaSyTestKey123456789012345',
      model: 'gemini-3.5-flash-lite',
      adsMappingHint: 'Hint Ads',
      customerSegmentHint: 'Hint Segment',
      conversation: sampleConversation,
      retryDelaysMs: [10, 20], // Fast delays for unit test; production defaults to [5000, 10000]
      generateFn: generateMock
    })

    expect(generateMock).toHaveBeenCalledTimes(3)
    expect(res.warning).toBeUndefined()
    expect(res.extraction.da_hen_den).toBe('Đã hẹn đến tập')
    expect(res.extraction.so_dien_thoai).toBe('0987654321')
    expect(res.extraction.nguon_ads).toBe('Ads Kickboxing Nữ')
  })

  it('falls back safely without crashing when Gemini returns malformed JSON', async () => {
    const generateMock = vi.fn().mockResolvedValueOnce('```json\n{ broken_json: true \n```')

    const res = await analyzeConversationWithGemini({
      apiKey: 'AIzaSyTestKey123456789012345',
      adsMappingHint: '',
      customerSegmentHint: '',
      conversation: sampleConversation,
      retryDelaysMs: [5, 10],
      generateFn: generateMock
    })

    expect(res.warning).toContain('Dữ liệu JSON từ AI bị lỗi định dạng')
    // Fallback regex still rescues customer's phone number and label!
    expect(res.extraction.so_dien_thoai).toBe('0987654321')
    expect(res.extraction.nguon_ads).toBe('Ads_Kickboxing_Nu')
    expect(res.extraction.da_hen_den).toBe('Chưa hẹn')
  })

  it('caps Vietnamese AI summaries strictly at 20 words', () => {
    const twentyFiveWords =
      'Một hai ba bốn năm sáu bảy tám chín mười một hai ba bốn năm sáu bảy tám chín mười thêm năm từ dư thừa'
    const truncated = truncateVietnameseWords(twentyFiveWords, 20)
    expect(truncated.replace('...', '').trim().split(/\s+/)).toHaveLength(20)
    expect(truncated.endsWith('...')).toBe(true)
  })
})
