import { describe, expect, it } from 'vitest'
import {
  findDuplicateActiveMarkerRule,
  matchAdMarker,
  normalizeAdMarker,
  validateAdMarkerRuleDraft
} from '../src/main/core/ad-marker-matcher'
import type { AdMarkerRule } from '../src/shared/types'

describe('Ad Marker Matcher — Unicode Normalization, Prefix Safety & Priority', () => {
  const baseRules: AdMarkerRule[] = [
    {
      id: 'rule-red',
      marker: '❤️', // \u2764\uFE0F
      adName: 'Ads 7-Day Challenge - Video A',
      enabled: true
    },
    {
      id: 'rule-orange',
      marker: '🧡',
      adName: 'Ads 7-Day Challenge - Video B',
      enabled: true
    }
  ]

  it('distinguishes ❤️Hey Quang Minh!... vs 🧡Hey Thịnh!... accurately', () => {
    const matchA = matchAdMarker(
      [
        {
          message:
            '❤️Hey Quang Minh! If you\'re ready to join the Free 7-Day Kickboxing Challenge, tap "Start!"'
        },
        { message: 'Start!' }
      ],
      baseRules
    )

    const matchB = matchAdMarker(
      [
        {
          message:
            '🧡Hey Thịnh! If you\'re ready to join the Free 7-Day Kickboxing Challenge, tap "Start!"'
        },
        { message: 'Start!' }
      ],
      baseRules
    )

    expect(matchA).toEqual({
      matched: true,
      adName: 'Ads 7-Day Challenge - Video A',
      matchedMarker: '❤️',
      ruleId: 'rule-red'
    })

    expect(matchB).toEqual({
      matched: true,
      adName: 'Ads 7-Day Challenge - Video B',
      matchedMarker: '🧡',
      ruleId: 'rule-orange'
    })
  })

  it('normalizes Variation Selector-16 so ❤️ (\\u2764\\uFE0F) matches ❤ (\\u2764) in both directions', () => {
    expect(normalizeAdMarker('\u2764\uFE0F')).toBe(normalizeAdMarker('\u2764'))

    // Rule has VS16 (\u2764\uFE0F), Meta payload strips VS16 (\u2764)
    const matchBareHeart = matchAdMarker(['\u2764Hey Quang Minh! Ready?'], baseRules)
    expect(matchBareHeart.matched).toBe(true)
    expect(matchBareHeart.adName).toBe('Ads 7-Day Challenge - Video A')

    // Rule has bare \u2764, Meta payload includes \u2764\uFE0F
    const bareRules: AdMarkerRule[] = [
      { id: 'r1', marker: '\u2764', adName: 'Ads Bare Heart', enabled: true }
    ]
    const matchVs16Heart = matchAdMarker(['\u2764\uFE0FHey Minh!'], bareRules)
    expect(matchVs16Heart.matched).toBe(true)
    expect(matchVs16Heart.adName).toBe('Ads Bare Heart')
  })

  it('strips leading invisible characters (\\u200B, \\uFEFF, \\u200E, \\u200F) and leading spaces', () => {
    const messyGreeting = '\uFEFF\u200B\u200E\u200F   🧡Hey Thịnh! Tap Start!'
    const result = matchAdMarker([messyGreeting], baseRules)

    expect(result.matched).toBe(true)
    expect(result.adName).toBe('Ads 7-Day Challenge - Video B')
  })

  it('prevents false positives when customer types ❤️ in the middle or end of a message', () => {
    const casualChat = [
      'Chào phòng tập, cho mình hỏi giá gói 3 tháng ạ',
      'Mình thích ❤️ lắm nên muốn tập sớm',
      'Cảm ơn shop ❤️'
    ]

    const result = matchAdMarker(casualChat, baseRules)
    expect(result).toEqual({ matched: false })
  })

  it('prioritizes compound/longer markers (❤️🔥 and ❤️1) before shorter prefix (❤️)', () => {
    const compoundRules: AdMarkerRule[] = [
      { id: 'short', marker: '❤️', adName: 'Ads Base Heart', enabled: true },
      { id: 'compound-fire', marker: '❤️🔥', adName: 'Ads Heart Fire VIP', enabled: true },
      { id: 'compound-num', marker: '❤️1', adName: 'Ads Heart Variant 1', enabled: true }
    ]

    expect(matchAdMarker(['❤️🔥Hey VIP!'], compoundRules).adName).toBe('Ads Heart Fire VIP')
    expect(matchAdMarker(['❤️1Hey Variant 1!'], compoundRules).adName).toBe('Ads Heart Variant 1')
    expect(matchAdMarker(['❤️Hey Standard!'], compoundRules).adName).toBe('Ads Base Heart')
  })

  it('ignores disabled rules and returns the earliest chronological message match', () => {
    const rulesWithDisabled: AdMarkerRule[] = [
      { id: 'disabled-blue', marker: '💙', adName: 'Ads Disabled Blue', enabled: false },
      ...baseRules
    ]

    expect(matchAdMarker(['💙Hey Disabled!'], rulesWithDisabled).matched).toBe(false)

    // Oldest message starts with 🧡, later message starts with ❤️ -> oldest (🧡) wins
    const multiMatchChat = [
      '🧡Hey Thịnh! Automated Ad B Greeting',
      '❤️Khách thả tim ở đầu câu trả lời sau đó'
    ]
    const earliest = matchAdMarker(multiMatchChat, rulesWithDisabled)
    expect(earliest.matched).toBe(true)
    expect(earliest.adName).toBe('Ads 7-Day Challenge - Video B')
  })

  it('detects duplicate normalized active markers (e.g. ❤ colliding with ❤️)', () => {
    const conflict = findDuplicateActiveMarkerRule('\u2764', baseRules)
    expect(conflict?.id).toBe('rule-red')

    // Editing the same rule ID does not conflict with itself
    expect(findDuplicateActiveMarkerRule('\u2764', baseRules, 'rule-red')).toBeUndefined()

    // Validation helper rejects empty Ad name and normalized duplicates
    expect(
      validateAdMarkerRuleDraft({ marker: '💚', adName: '   ', enabled: true }, baseRules)
    ).toContain('Tên bài Ad')

    expect(
      validateAdMarkerRuleDraft({ marker: '❤', adName: 'Ads Trùng', enabled: true }, baseRules)
    ).toContain('bị trùng')
  })
})
