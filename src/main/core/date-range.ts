const VN_OFFSET_MS = 7 * 60 * 60 * 1000 // UTC+7 (Asia/Ho_Chi_Minh)
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export interface ParsedVnDateRange {
  startDate: string
  endDate: string
  startUtcMs: number
  endUtcMs: number
  startUtcIso: string
  endUtcIso: string
}

export function parseVnDateRange(startDate: string, endDate: string): ParsedVnDateRange {
  const startMatch = DATE_PATTERN.exec(startDate.trim())
  const endMatch = DATE_PATTERN.exec(endDate.trim())

  if (!startMatch || !endMatch) {
    throw new Error('Định dạng ngày không hợp lệ (cần YYYY-MM-DD).')
  }

  const sy = Number(startMatch[1])
  const sm = Number(startMatch[2])
  const sd = Number(startMatch[3])

  const ey = Number(endMatch[1])
  const em = Number(endMatch[2])
  const ed = Number(endMatch[3])

  const startLocalCheck = new Date(Date.UTC(sy, sm - 1, sd))
  const endLocalCheck = new Date(Date.UTC(ey, em - 1, ed))

  if (
    startLocalCheck.getUTCFullYear() !== sy ||
    startLocalCheck.getUTCMonth() !== sm - 1 ||
    startLocalCheck.getUTCDate() !== sd
  ) {
    throw new Error(`Ngày bắt đầu không tồn tại: ${startDate}`)
  }

  if (
    endLocalCheck.getUTCFullYear() !== ey ||
    endLocalCheck.getUTCMonth() !== em - 1 ||
    endLocalCheck.getUTCDate() !== ed
  ) {
    throw new Error(`Ngày kết thúc không tồn tại: ${endDate}`)
  }

  // 00:00:00.000+07:00 -> UTC ms = Date.UTC(...) - 7h
  const startUtcMs = Date.UTC(sy, sm - 1, sd, 0, 0, 0, 0) - VN_OFFSET_MS
  // 23:59:59.999+07:00 -> UTC ms = Date.UTC(...) - 7h
  const endUtcMs = Date.UTC(ey, em - 1, ed, 23, 59, 59, 999) - VN_OFFSET_MS

  if (startUtcMs > endUtcMs) {
    throw new Error('Ngày bắt đầu không được lớn hơn ngày kết thúc.')
  }

  return {
    startDate: startDate.trim(),
    endDate: endDate.trim(),
    startUtcMs,
    endUtcMs,
    startUtcIso: new Date(startUtcMs).toISOString(),
    endUtcIso: new Date(endUtcMs).toISOString()
  }
}

export function formatVnDateTime(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate
  const ms = date.getTime()
  if (Number.isNaN(ms)) {
    return String(isoOrDate)
  }

  const vnShifted = new Date(ms + VN_OFFSET_MS)
  const dd = String(vnShifted.getUTCDate()).padStart(2, '0')
  const mm = String(vnShifted.getUTCMonth() + 1).padStart(2, '0')
  const yyyy = vnShifted.getUTCFullYear()
  const hh = String(vnShifted.getUTCHours()).padStart(2, '0')
  const min = String(vnShifted.getUTCMinutes()).padStart(2, '0')

  return `${dd}/${mm}/${yyyy} ${hh}:${min}`
}

export function toVnDateInputString(now: Date = new Date()): string {
  const vnShifted = new Date(now.getTime() + VN_OFFSET_MS)
  const yyyy = vnShifted.getUTCFullYear()
  const mm = String(vnShifted.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(vnShifted.getUTCDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

export function isTimestampWithinRange(isoTimestamp: string, range: ParsedVnDateRange): boolean {
  const ms = new Date(isoTimestamp).getTime()
  if (Number.isNaN(ms)) return false
  return ms >= range.startUtcMs && ms <= range.endUtcMs
}

export function isTimestampOlderThanRangeStart(
  isoTimestamp: string,
  range: ParsedVnDateRange
): boolean {
  const ms = new Date(isoTimestamp).getTime()
  if (Number.isNaN(ms)) return false
  return ms < range.startUtcMs
}
