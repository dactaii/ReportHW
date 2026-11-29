import { describe, expect, it, vi } from 'vitest'
import {
  formatVnDateTime,
  isTimestampOlderThanRangeStart,
  isTimestampWithinRange,
  parseVnDateRange
} from '../src/main/core/date-range'
import { fetchConversationsInDateRange } from '../src/main/core/meta-client'

describe('UTC+7 Date Range & Meta Pagination Stop Conditions', () => {
  it('parses YYYY-MM-DD in Asia/Ho_Chi_Minh (UTC+7) accurately', () => {
    const range = parseVnDateRange('2026-11-27', '2026-11-27')

    // 2026-11-27 00:00:00+07:00 == 2026-11-26T17:00:00.000Z
    expect(range.startUtcIso).toBe('2026-11-26T17:00:00.000Z')
    // 2026-11-27 23:59:59.999+07:00 == 2026-11-27T16:59:59.999Z
    expect(range.endUtcIso).toBe('2026-11-27T16:59:59.999Z')

    expect(isTimestampWithinRange('2026-11-26T17:00:00+0000', range)).toBe(true)
    expect(isTimestampWithinRange('2026-11-27T16:59:59+0000', range)).toBe(true)
    expect(isTimestampOlderThanRangeStart('2026-11-26T16:59:59+0000', range)).toBe(true)
    expect(formatVnDateTime('2026-11-26T17:05:00.000Z')).toBe('27/11/2026 00:05')
  })

  it('rejects invalid dates and inverted date ranges', () => {
    expect(() => parseVnDateRange('2026-02-30', '2026-03-01')).toThrow()
    expect(() => parseVnDateRange('2026-11-28', '2026-11-27')).toThrow()
  })

  it('stops paginating immediately once updated_time < startDate and builds chronological transcripts', async () => {
    const fetchMock = vi.fn<typeof fetch>()

    // 1st call: exchange Page Access Token
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: 'PAGE_TOKEN_SECRET_123456' }), {
        status: 200
      })
    )

    // 2nd call: Page 1 of conversations (has newer-than-endDate + valid in-range, plus paging.next)
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 't_too_new',
              updated_time: '2026-11-28T10:00:00+0700', // after endDate 2026-11-27 -> skipped
              participants: { data: [{ id: 'u1', name: 'Khách Mới' }, { id: 'PAGE_1', name: 'HW' }] },
              messages: { data: [] }
            },
            {
              id: 't_in_range_1',
              updated_time: '2026-11-27T14:30:00+0700',
              link: '/messages/t/10001',
              labels: { data: [{ name: 'Ads_GiamMo' }] },
              participants: {
                data: [
                  { id: 'u2', name: 'Nguyễn Minh Anh' },
                  { id: 'PAGE_1', name: 'HW Kickboxing' }
                ]
              },
              // Deliberately reverse-ordered (newest first, as Meta returns)
              messages: {
                data: [
                  {
                    message: 'Mình đăng ký tập thử tối mai 19h nhé, SĐT 0912345678',
                    created_time: '2026-11-27T14:30:00+0700',
                    from: { id: 'u2', name: 'Nguyễn Minh Anh' }
                  },
                  {
                    message: 'Chào bạn, phòng tập có ca 19h ạ!',
                    created_time: '2026-11-27T14:25:00+0700',
                    from: { id: 'PAGE_1', name: 'HW Kickboxing' }
                  }
                ]
              }
            }
          ],
          paging: {
            next: 'https://graph.facebook.com/v21.0/PAGE_1/conversations?after=CURSOR_PAGE_2'
          }
        }),
        { status: 200 }
      )
    )

    // 3rd call: Page 2 contains 1 in-range item followed by an older item (< startDate) AND a paging.next URL
    // It MUST stop immediately and NOT fetch Page 3!
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 't_in_range_2',
              updated_time: '2026-11-27T08:00:00+0700',
              participants: { data: [{ id: 'u3', name: 'Trần Quốc Bảo' }, { id: 'PAGE_1' }] },
              messages: {
                data: [
                  {
                    message: 'Học phí lớp cơ bản bao nhiêu vậy shop?',
                    created_time: '2026-11-27T08:00:00+0700',
                    from: { id: 'u3', name: 'Trần Quốc Bảo' }
                  }
                ]
              }
            },
            {
              id: 't_too_old',
              updated_time: '2026-11-25T23:59:00+0700', // older than startDate 2026-11-26 -> trigger stopPaging!
              participants: { data: [{ id: 'u4', name: 'Khách Cũ' }] },
              messages: { data: [] }
            }
          ],
          paging: {
            next: 'https://graph.facebook.com/v21.0/PAGE_1/conversations?after=CURSOR_PAGE_3_SHOULD_NOT_BE_CALLED'
          }
        }),
        { status: 200 }
      )
    )

    const results = await fetchConversationsInDateRange({
      systemUserToken: 'EAA_SYS_TOKEN_123456789',
      pageId: 'PAGE_1',
      startDate: '2026-11-26',
      endDate: '2026-11-27',
      fetchFn: fetchMock
    })

    // 1 token call + 2 page calls = 3 total calls (Page 3 never fetched!)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(String(fetchMock.mock.calls[1][0])).toContain('messages.limit(50)')
    expect(results).toHaveLength(2)
    expect(results[0].id).toBe('t_in_range_1')
    expect(results[0].customerName).toBe('Nguyễn Minh Anh')
    expect(results[0].conversationLink).toBe('https://www.facebook.com/messages/t/10001')
    expect(results[0].chronologicalMessages).toHaveLength(2)
    expect(results[0].chronologicalMessages?.[0].message).toContain('Chào bạn')

    // Verify chronological ordering (14:25 Fanpage message comes BEFORE 14:30 Customer message)
    const lines = results[0].transcript.split('\n')
    expect(lines[0]).toContain('[Nhãn hội thoại]: Ads_GiamMo')
    expect(lines[1]).toContain('14:25] Fanpage: Chào bạn')
    expect(lines[2]).toContain('14:30] Khách (Nguyễn Minh Anh): Mình đăng ký')
  })
})
