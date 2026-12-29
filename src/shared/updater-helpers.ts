export const GITHUB_RELEASE_OWNER = 'dactaii'
export const GITHUB_RELEASE_REPO = 'ReportHW'
export const GITHUB_RELEASES_LATEST_URL = `https://github.com/${GITHUB_RELEASE_OWNER}/${GITHUB_RELEASE_REPO}/releases/latest`
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_RELEASE_OWNER}/${GITHUB_RELEASE_REPO}/releases/latest`

function parseSemverParts(version: string): number[] {
  const cleaned = version.trim().replace(/^v/i, '').split('-')[0].split('+')[0]
  if (!cleaned) return [0, 0, 0]
  return cleaned
    .split('.')
    .slice(0, 3)
    .map((segment) => {
      const parsed = Number.parseInt(segment, 10)
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
    })
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemverParts(a)
  const pb = parseSemverParts(b)
  const maxLen = Math.max(pa.length, pb.length, 3)
  for (let i = 0; i < maxLen; i++) {
    const va = pa[i] ?? 0
    const vb = pb[i] ?? 0
    if (va < vb) return -1
    if (va > vb) return 1
  }
  return 0
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  const decimals = unitIndex === 0 ? 0 : value >= 100 ? 0 : 1
  return `${value.toFixed(decimals)} ${units[unitIndex]}`
}

export function formatDownloadSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0 B/s'
  return `${formatBytes(bytesPerSecond)}/s`
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

export function normalizeReleaseNotes(notes: unknown, maxLength = 600): string | undefined {
  let rawText = ''
  if (typeof notes === 'string') {
    rawText = notes
  } else if (Array.isArray(notes)) {
    rawText = notes
      .map((entry) => {
        if (typeof entry === 'string') return entry
        if (!entry || typeof entry !== 'object') return ''
        const rec = entry as { version?: unknown; note?: unknown }
        const noteStr = typeof rec.note === 'string' ? rec.note.trim() : ''
        if (!noteStr) return ''
        const verStr = typeof rec.version === 'string' ? rec.version.trim() : ''
        return verStr ? `v${verStr.replace(/^v/i, '')}: ${noteStr}` : noteStr
      })
      .filter(Boolean)
      .join('\n')
  }

  if (!rawText) return undefined

  const cleaned = stripHtmlTags(rawText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim()

  if (!cleaned) return undefined
  if (cleaned.length <= maxLength) return cleaned
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`
}
