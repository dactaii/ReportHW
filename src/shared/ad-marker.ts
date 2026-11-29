import type { AdMarkerMatchResult, AdMarkerRule } from './types'

export type MatchableMessageInput = string | { message?: string | null }

// Invisible formatting characters + Emoji Variation Selectors (VS15 \uFE0E, VS16 \uFE0F)
// Preserves \u200D (ZWJ) so composite ZWJ emojis remain intact while unifying ❤️ (\u2764\uFE0F) == ❤ (\u2764)
const INVISIBLE_AND_VARIATION_CHARS_REGEX = /[\u200B\u200E\u200F\u2060\uFEFF\uFE0E\uFE0F]/g

/**
 * Normalizes a configured marker or message fragment for cross-platform emoji comparison:
 * - NFC Unicode normalization
 * - Strips invisible zero-width/directional characters and Variation Selectors (\uFE0E, \uFE0F)
 * - Trims leading and trailing whitespace
 */
export function normalizeAdMarker(raw: string): string {
  if (!raw) return ''
  return raw.normalize('NFC').replace(INVISIBLE_AND_VARIATION_CHARS_REGEX, '').trim()
}

/**
 * Normalizes the leading start of a chat message so leading whitespace, BOM/ZWSP, and
 * emoji variation selectors are stripped while preserving message body order.
 */
export function normalizeMessageForPrefixMatch(rawMessage: string): string {
  if (!rawMessage) return ''
  return rawMessage
    .normalize('NFC')
    .replace(INVISIBLE_AND_VARIATION_CHARS_REGEX, '')
    .trimStart()
}

function countCodePoints(str: string): number {
  return Array.from(str).length
}

interface PreparedMarkerRule {
  rule: AdMarkerRule
  normalizedMarker: string
  codePointLength: number
}

function prepareActiveRules(rules: AdMarkerRule[]): PreparedMarkerRule[] {
  const prepared: PreparedMarkerRule[] = []

  for (const rule of rules) {
    if (!rule || !rule.enabled) continue
    const adName = rule.adName?.trim() ?? ''
    const normalizedMarker = normalizeAdMarker(rule.marker ?? '')
    if (!normalizedMarker || !adName) continue

    prepared.push({
      rule: {
        ...rule,
        marker: rule.marker.trim(),
        adName
      },
      normalizedMarker,
      codePointLength: countCodePoints(normalizedMarker)
    })
  }

  // Longest normalized marker first so compound markers (e.g. "❤️🔥" or "❤️1") win over "❤️"
  prepared.sort((a, b) => {
    if (b.codePointLength !== a.codePointLength) {
      return b.codePointLength - a.codePointLength
    }
    return b.normalizedMarker.length - a.normalizedMarker.length
  })

  return prepared
}

/**
 * Deterministically inspects chronological conversation messages (oldest -> newest)
 * and returns the earliest rule whose normalized marker appears at the VERY START
 * of a message. Never performs substring/middle/end matching.
 */
export function matchAdMarker(
  chronologicalMessages: MatchableMessageInput[],
  rules: AdMarkerRule[]
): AdMarkerMatchResult {
  if (!Array.isArray(chronologicalMessages) || !Array.isArray(rules) || rules.length === 0) {
    return { matched: false }
  }

  const activeRules = prepareActiveRules(rules)
  if (activeRules.length === 0) {
    return { matched: false }
  }

  for (const item of chronologicalMessages) {
    const rawText = typeof item === 'string' ? item : (item?.message ?? '')
    const normalizedMsg = normalizeMessageForPrefixMatch(rawText)
    if (!normalizedMsg) continue

    for (const candidate of activeRules) {
      if (normalizedMsg.startsWith(candidate.normalizedMarker)) {
        return {
          matched: true,
          adName: candidate.rule.adName,
          matchedMarker: candidate.rule.marker,
          ruleId: candidate.rule.id
        }
      }
    }
  }

  return { matched: false }
}

/**
 * Checks whether `candidateMarker` collides (after Unicode/VS16 normalization) with any
 * existing ENABLED rule, optionally excluding `excludeRuleId` when editing an existing rule.
 */
export function findDuplicateActiveMarkerRule(
  candidateMarker: string,
  existingRules: AdMarkerRule[],
  excludeRuleId?: string
): AdMarkerRule | undefined {
  const targetNormalized = normalizeAdMarker(candidateMarker)
  if (!targetNormalized) return undefined

  return existingRules.find(
    (rule) =>
      rule.enabled &&
      rule.id !== excludeRuleId &&
      normalizeAdMarker(rule.marker) === targetNormalized
  )
}

/**
 * Validates a candidate rule draft before saving/enabling in UI or config.
 * Returns null if valid, or a Vietnamese validation error message.
 */
export function validateAdMarkerRuleDraft(
  draft: { marker: string; adName: string; enabled: boolean; id?: string },
  existingRules: AdMarkerRule[]
): string | null {
  const normalizedMarker = normalizeAdMarker(draft.marker)
  if (!normalizedMarker) {
    return 'Vui lòng chọn hoặc nhập Icon / Ký hiệu nhận diện đầu tin nhắn.'
  }

  if (!draft.adName || !draft.adName.trim()) {
    return 'Vui lòng nhập Tên bài Ad tương ứng.'
  }

  if (draft.enabled) {
    const conflict = findDuplicateActiveMarkerRule(draft.marker, existingRules, draft.id)
    if (conflict) {
      return `Icon "${draft.marker.trim()}" bị trùng với quy tắc đang bật: "${conflict.marker} → ${conflict.adName}".`
    }
  }

  return null
}
