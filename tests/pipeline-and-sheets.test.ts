import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_APP_CONFIG, SHEET_EXPORT_HEADERS } from '../src/shared/defaults'
import { runLeadScanPipeline } from '../src/main/core/report-pipeline'
import {
  buildLeadsCsvContent,
  extractSpreadsheetId,
  pushRowsToGoogleSheets,
  type SheetsClientAdapter
} from '../src/main/core/sheets-exporter'

describe('Lead Scan Pipeline — Offline Precheck, Mid-run Network Loss, AbortController & Sheets Export', () => {
  const testConfig = {
    ...DEFAULT_APP_CONFIG,
    systemUserToken: 'EAATestSystemToken123456789',
    pageId: '100200300',
    geminiApiKey: 'AIzaSyFakeKey123456789012345678',
    googleSheetUrl: 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/edit'
  }

  it('blocks scan cleanly when pre-flight connectivity check fails', async () => {
    const offlineFetch = vi.fn<typeof fetch>().mockRejectedValue(new Error('fetch failed'))

    const result = await runLeadScanPipeline({
      config: testConfig,
      request: { startDate: '2026-11-27', endDate: '2026-11-27' },
      fetchFn: offlineFetch,
      connectivityOptions: {
        timeoutMs: 100,
        endpoints: ['https://www.gstatic.com/generate_204'],
        fetchFn: offlineFetch
      }
    })

    expect(result.status).toBe('offline')
    expect(result.rows).toHaveLength(0)
    expect(result.errorMessage).toContain('Internet')
  })

  it('preserves already-analyzed rows when AbortController cancels mid-batch', async () => {
    const controller = new AbortController()
    const fetchMock = vi.fn<typeof fetch>()

    // Connectivity check -> 204
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    // Meta Page Token exchange
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: 'PAGE_ACCESS_TOKEN_999999' }), { status: 200 })
    )
    // Meta Conversations page with 3 items in range
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'c1',
              updated_time: '2026-11-27T12:00:00+0700',
              participants: { data: [{ id: 'u1', name: 'Khách 1' }] },
              messages: { data: [{ message: 'Xin giá', created_time: '2026-11-27T12:00:00+0700' }] }
            },
            {
              id: 'c2',
              updated_time: '2026-11-27T11:00:00+0700',
              participants: { data: [{ id: 'u2', name: 'Khách 2' }] },
              messages: { data: [{ message: 'Tư vấn PT', created_time: '2026-11-27T11:00:00+0700' }] }
            },
            {
              id: 'c3',
              updated_time: '2026-11-27T10:00:00+0700',
              participants: { data: [{ id: 'u3', name: 'Khách 3' }] },
              messages: { data: [{ message: 'Địa chỉ', created_time: '2026-11-27T10:00:00+0700' }] }
            }
          ]
        }),
        { status: 200 }
      )
    )

    let geminiCallCount = 0
    const generateMock = vi.fn(async () => {
      geminiCallCount += 1
      if (geminiCallCount === 2) {
        // User presses Esc during 2nd item's inter-request or right after 2nd item
        setTimeout(() => controller.abort(), 5)
      }
      return JSON.stringify({
        nguon_ads: 'Ads PT 1-1',
        loai_tep_khach: 'Tập PT 1-1',
        so_dien_thoai: '0901112222',
        da_hen_den: 'Đang cân nhắc',
        chi_tiet_lich_hen: '',
        tom_tat: 'Khách đang hỏi gói tập PT.'
      })
    })

    const result = await runLeadScanPipeline({
      config: testConfig,
      request: { startDate: '2026-11-27', endDate: '2026-11-27' },
      signal: controller.signal,
      interRequestDelayMs: 50,
      fetchFn: fetchMock,
      generateFn: generateMock,
      connectivityOptions: {
        endpoints: ['https://www.gstatic.com/generate_204'],
        fetchFn: fetchMock
      }
    })

    expect(result.status).toBe('cancelled')
    expect(result.rows).toHaveLength(2)
    expect(result.rows[0].tenKhachHang).toBe('Khách 1')
    expect(result.rows[1].tenKhachHang).toBe('Khách 2')
  })

  it('detects mid-run network loss without losing previously analyzed rows', async () => {
    let internetAlive = true
    const dynamicFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url.includes('generate_204')) {
        if (!internetAlive) throw new Error('fetch failed: ENOTFOUND')
        return new Response(null, { status: 204 })
      }
      if (url.includes('?fields=access_token')) {
        return new Response(JSON.stringify({ access_token: 'PAGE_TOK_123456' }), { status: 200 })
      }
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'c_ok',
              updated_time: '2026-11-27T12:00:00+0700',
              participants: { data: [{ id: 'u1', name: 'Khách Đã Lưu' }] },
              messages: { data: [] }
            },
            {
              id: 'c_drop',
              updated_time: '2026-11-27T11:00:00+0700',
              participants: { data: [{ id: 'u2', name: 'Khách Mất Mạng' }] },
              messages: { data: [] }
            }
          ]
        }),
        { status: 200 }
      )
    })

    let calls = 0
    const generateMock = vi.fn(async () => {
      calls += 1
      if (calls === 2) {
        internetAlive = false
        throw new Error('TypeError: fetch failed (ENOTFOUND generativelanguage.googleapis.com)')
      }
      return JSON.stringify({
        nguon_ads: 'Ads_HocThu',
        loai_tep_khach: 'Lớp nhóm Kickboxing',
        so_dien_thoai: '0919888777',
        da_hen_den: 'Đã hẹn đến tập',
        chi_tiet_lich_hen: 'Thứ 7 9h sáng',
        tom_tat: 'Khách hẹn sáng thứ 7 tập thử.'
      })
    })

    const result = await runLeadScanPipeline({
      config: testConfig,
      request: { startDate: '2026-11-27', endDate: '2026-11-27' },
      interRequestDelayMs: 0,
      retryDelaysMs: [5, 5],
      fetchFn: dynamicFetch,
      generateFn: generateMock,
      connectivityOptions: {
        endpoints: ['https://www.gstatic.com/generate_204'],
        fetchFn: dynamicFetch
      }
    })

    expect(result.status).toBe('offline')
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0].tenKhachHang).toBe('Khách Đã Lưu')
  })

  it('auto-creates Google Sheets header when empty and exports UTF-8 BOM CSV', async () => {
    expect(extractSpreadsheetId(testConfig.googleSheetUrl)).toBe(
      '1AbCdEfGhIjKlMnOpQrStUvWxYz123456'
    )

    const appendedBatches: string[][][] = []
    const mockAdapter: SheetsClientAdapter = {
      ensureWorksheetExists: vi.fn().mockResolvedValue(undefined),
      readFirstRow: vi.fn().mockResolvedValue([]), // Empty sheet -> must create header!
      appendRows: vi.fn(async (_id, _sheet, values) => {
        appendedBatches.push(values)
      })
    }

    const sampleRow = {
      id: 'c1',
      updatedTimeIso: '2026-11-27T12:00:00+0700',
      thoiGianTuongTac: '27/11/2026 12:00',
      tenKhachHang: 'Phạm Hoàng Nam',
      soDienThoai: '0933444555',
      nguonAds: 'Ads Giảm Mỡ',
      loaiTepKhach: 'Giảm cân / Đốt mỡ',
      daHenDen: 'Đã hẹn đến tập' as const,
      chiTietLichHen: '19h tối thứ 6',
      tomTat: 'Khách hẹn tối thứ 6 đến tập thử.',
      conversationLink: 'https://www.facebook.com/messages/t/c1',
      labels: [],
      transcript: '',
      approved: true
    }

    const pushRes = await pushRowsToGoogleSheets({
      rows: [sampleRow],
      googleSheetUrl: testConfig.googleSheetUrl,
      worksheetName: 'Leads_Thang11',
      credentials: {
        type: 'service_account',
        project_id: 'hw-gym-test',
        private_key: '-----BEGIN PRIVATE KEY-----\nMIIEv...\n-----END PRIVATE KEY-----\n',
        client_email: 'bot@hw-gym-test.iam.gserviceaccount.com'
      },
      connectivityOptions: {
        endpoints: ['https://www.gstatic.com/generate_204'],
        fetchFn: vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }))
      },
      adapter: mockAdapter
    })

    expect(pushRes.success).toBe(true)
    expect(pushRes.headerCreated).toBe(true)
    expect(pushRes.appendedCount).toBe(1)
    expect(appendedBatches).toHaveLength(2)
    expect(appendedBatches[0][0]).toEqual([...SHEET_EXPORT_HEADERS])
    expect(appendedBatches[1][0][1]).toBe('Phạm Hoàng Nam')

    const csv = buildLeadsCsvContent([sampleRow])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('Thời gian tương tác,Tên khách hàng')
    expect(csv).toContain('Phạm Hoàng Nam,0933444555')
  })

  it('deterministically locks nguonAds from leading icon marker before Gemini and falls back to AI when unmatched', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    // 1. Connectivity check
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    // 2. Meta Page Access Token
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: 'PAGE_ACCESS_TOKEN_V110' }), { status: 200 })
    )
    // 3. Conversations: 1st has 🧡 greeting, 2nd has no icon
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'conv_marker',
              updated_time: '2026-11-27T15:00:00+0700',
              participants: { data: [{ id: 'u_thinh', name: 'Thịnh Nguyễn' }, { id: '100200300' }] },
              messages: {
                data: [
                  {
                    message: 'Start! SĐT mình 0905123456',
                    created_time: '2026-11-27T15:00:00+0700',
                    from: { id: 'u_thinh', name: 'Thịnh Nguyễn' }
                  },
                  {
                    message:
                      '🧡Hey Thịnh! If you\'re ready to join the Free 7-Day Kickboxing Challenge, tap "Start!"',
                    created_time: '2026-11-27T14:58:00+0700',
                    from: { id: '100200300', name: 'HW Kickboxing' }
                  }
                ]
              }
            },
            {
              id: 'conv_unmatched',
              updated_time: '2026-11-27T14:00:00+0700',
              participants: { data: [{ id: 'u_organic', name: 'Hoàng Lan' }, { id: '100200300' }] },
              messages: {
                data: [
                  {
                    message: 'Cho mình hỏi lịch tập buổi sáng ạ ❤️',
                    created_time: '2026-11-27T14:00:00+0700',
                    from: { id: 'u_organic', name: 'Hoàng Lan' }
                  }
                ]
              }
            }
          ]
        }),
        { status: 200 }
      )
    )

    // Gemini deliberately returns a different/wrong nguon_ads ("AI Hallucinated Ad")
    const promptsReceived: string[] = []
    const generateMock = vi.fn(async ({ prompt }: { prompt: string }) => {
      promptsReceived.push(prompt)
      return JSON.stringify({
        nguon_ads: 'AI Fallback Campaign',
        loai_tep_khach: 'Lớp nhóm Kickboxing',
        so_dien_thoai: '0905123456',
        da_hen_den: 'Đã hẹn đến tập',
        chi_tiet_lich_hen: 'Tối mai 19h',
        tom_tat: 'Khách đăng ký thử thách 7 ngày.'
      })
    })

    const result = await runLeadScanPipeline({
      config: {
        ...testConfig,
        adMarkerRules: [
          {
            id: 'r-red',
            marker: '❤️',
            adName: 'Ads 7-Day Challenge - Video A',
            enabled: true
          },
          {
            id: 'r-orange',
            marker: '🧡',
            adName: 'Ads 7-Day Challenge - Video B',
            enabled: true
          }
        ]
      },
      request: { startDate: '2026-11-27', endDate: '2026-11-27' },
      interRequestDelayMs: 0,
      fetchFn: fetchMock,
      generateFn: generateMock,
      connectivityOptions: {
        endpoints: ['https://www.gstatic.com/generate_204'],
        fetchFn: fetchMock
      }
    })

    expect(result.status).toBe('completed')
    expect(result.rows).toHaveLength(2)

    // 1st conversation matched 🧡 -> strictly locked to "Ads 7-Day Challenge - Video B"
    expect(result.rows[0].nguonAds).toBe('Ads 7-Day Challenge - Video B')
    expect(result.rows[0].adMatchMethod).toBe('marker')
    expect(result.rows[0].matchedMarker).toBe('🧡')
    expect(promptsReceived[0]).toContain('Ads 7-Day Challenge - Video B')

    // 2nd conversation had ❤️ at the END -> NOT matched -> fell back to Gemini AI
    expect(result.rows[1].nguonAds).toBe('AI Fallback Campaign')
    expect(result.rows[1].adMatchMethod).toBe('ai')
    expect(result.rows[1].matchedMarker).toBeUndefined()

    // Verify 8-column CSV/Sheets cells remain strictly unchanged and export clean adName
    const csv = buildLeadsCsvContent(result.rows)
    const lines = csv.trim().split('\r\n')
    expect(lines[0].replace('\uFEFF', '').split(',')).toHaveLength(8)
    expect(lines[1]).toContain('Ads 7-Day Challenge - Video B')
    expect(lines[1]).not.toContain('🧡')
  })
})
