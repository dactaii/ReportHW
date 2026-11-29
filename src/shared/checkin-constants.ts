export const FIXED_TIME_SLOTS = [
  '06:30 - 07:45',
  '08:15 - 09:30',
  '10:00 - 12:00',
  '14:00 - 16:00',
  '16:00 - 17:00',
  '17:15 - 18:30',
  '18:30 - 19:45',
  '20:15 - 21:30'
] as const

export type TimeSlot = (typeof FIXED_TIME_SLOTS)[number]

export const MEMBER_CHECKIN_STATUSES = [
  'Đi đúng giờ',
  'Chưa tới',
  'Dời lịch',
  'Vắng'
] as const

export type MemberCheckinStatus = (typeof MEMBER_CHECKIN_STATUSES)[number]

export const QUICK_CHECKIN_STATUSES = ['Đi đúng giờ', 'Dời lịch', 'Vắng'] as const
export type QuickCheckinStatus = (typeof QUICK_CHECKIN_STATUSES)[number]

export const TRIAL_CHECKIN_STATUSES = [
  'Chưa tới',
  'Đã tới',
  'Không tới'
] as const

export type TrialCheckinStatus = (typeof TRIAL_CHECKIN_STATUSES)[number]

const RESCHEDULE_NOTE_PREFIX = '[Dời lịch] '

export function stripReschedulePrefix(note?: string | null): string {
  if (!note) return ''
  return note.replace(/^(?:\[Dời lịch\]\s*)+/i, '').trim()
}

/**
 * Maps unified 3-state Quick Check-in status ('Đi đúng giờ' | 'Dời lịch' | 'Vắng')
 * into existing trial_checkins DB CHECK constraint values ('Đã tới' | 'Không tới' | 'Chưa tới').
 */
export function mapUnifiedStatusToTrialDb(
  status: QuickCheckinStatus,
  note?: string | null
): { dbStatus: TrialCheckinStatus; evaluationNote: string | null } {
  const clean = stripReschedulePrefix(note)
  if (status === 'Đi đúng giờ') {
    return { dbStatus: 'Đã tới', evaluationNote: clean || null }
  }
  if (status === 'Vắng') {
    return { dbStatus: 'Không tới', evaluationNote: clean || null }
  }
  // 'Dời lịch' -> store as 'Chưa tới' + '[Dời lịch] ' prefix (no duplicates)
  return {
    dbStatus: 'Chưa tới',
    evaluationNote: clean ? `${RESCHEDULE_NOTE_PREFIX}${clean}` : '[Dời lịch]'
  }
}

/**
 * Decodes trial_checkins DB status + evaluationNote back into the unified 3-state display status
 * and cleaned note text for the Quick Check-in recent list.
 */
export function mapTrialDbToDisplayStatus(
  dbStatus: string,
  evaluationNote?: string | null
): { status: QuickCheckinStatus; cleanNote: string | null } {
  const rawNote = evaluationNote?.trim() ?? ''
  const hasRescheduleTag = /^\[Dời lịch\]/i.test(rawNote)
  const clean = stripReschedulePrefix(rawNote) || null

  if (hasRescheduleTag) {
    return { status: 'Dời lịch', cleanNote: clean }
  }
  if (dbStatus === 'Đã tới' || dbStatus === 'Đi đúng giờ') {
    return { status: 'Đi đúng giờ', cleanNote: clean }
  }
  if (dbStatus === 'Không tới' || dbStatus === 'Vắng') {
    return { status: 'Vắng', cleanNote: clean }
  }
  return { status: 'Dời lịch', cleanNote: clean }
}

/**
 * Extracts the start time (e.g. "17:15") from a fixed time slot (e.g. "17:15 - 18:30").
 */
export function extractSlotStartTime(timeSlot?: string | null): string {
  if (!timeSlot) return ''
  const match = timeSlot.match(/^(\d{1,2}:\d{2})/)
  return match ? match[1] : ''
}

export const SERVICE_TYPES = ['MEMBER', 'PT 1:1'] as const
export type ServiceType = (typeof SERVICE_TYPES)[number]

export const PACKAGE_PRESETS = [
  { label: 'Challenge (7 buổi)', packageType: 'Challenge', isUnlimited: false, totalSessions: 7 },
  { label: '1 tháng (Không giới hạn)', packageType: '1 tháng', isUnlimited: true, totalSessions: null },
  { label: '3 tháng (Không giới hạn)', packageType: '3 tháng', isUnlimited: true, totalSessions: null },
  { label: '6 tháng (Không giới hạn)', packageType: '6 tháng', isUnlimited: true, totalSessions: null },
  { label: '8 buổi', packageType: '8 buổi', isUnlimited: false, totalSessions: 8 },
  { label: '12 buổi', packageType: '12 buổi', isUnlimited: false, totalSessions: 12 },
  { label: '36 buổi', packageType: '36 buổi', isUnlimited: false, totalSessions: 36 }
] as const

export const PACKAGE_STATUSES = [
  'Đang hoạt động',
  'Hết buổi',
  'Hết hạn',
  'Bảo lưu'
] as const

export type PackageStatus = (typeof PACKAGE_STATUSES)[number]

export const DEFAULT_COACHES = [
  'HLV Việt',
  'HLV Thắng',
  'HLV Tài',
  'HLV My',
  'HLV Khanh'
] as const

interface SlotRangeMinutes {
  slot: TimeSlot
  startMin: number
  endMin: number
  midpointMin: number
}

const SLOT_RANGES: SlotRangeMinutes[] = FIXED_TIME_SLOTS.map((slot) => {
  const [startStr, endStr] = slot.split('-').map((s) => s.trim())
  const startMin = parseHhMmToMinutes(startStr) ?? 0
  const endMin = parseHhMmToMinutes(endStr) ?? 0
  return {
    slot,
    startMin,
    endMin,
    midpointMin: Math.round((startMin + endMin) / 2)
  }
})

export function parseHhMmToMinutes(raw?: string | null): number | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Match HH:mm or HH:mm:ss or HhMM
  const match = trimmed.match(/^(\d{1,2})\s*[:hH]\s*(\d{1,2})(?:\s*:\s*\d{1,2})?$/)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null
  return hours * 60 + minutes
}

export function normalizeArrivalTime(raw?: string | null): string | null {
  const mins = parseHhMmToMinutes(raw)
  if (mins === null) return null
  const hh = String(Math.floor(mins / 60)).padStart(2, '0')
  const mm = String(mins % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

/**
 * Maps an arbitrary time string (e.g. "06:30:00", "17:15", "18:30:00", "20:00:00")
 * or an existing slot string into one of the exact 8 FIXED_TIME_SLOTS.
 * Priority:
 * 1. Exact slot match
 * 2. Exact start-time match (handles boundary like 16:00 or 18:30 cleanly)
 * 3. Inside slot interval [startMin, endMin)
 * 4. Nearest slot by distance to slot start/midpoint
 */
export function mapTimeToFixedSlot(raw?: string | null): TimeSlot {
  if (!raw) return '17:15 - 18:30'
  const trimmed = raw.trim()
  const exact = FIXED_TIME_SLOTS.find((s) => s === trimmed)
  if (exact) return exact

  const mins = parseHhMmToMinutes(trimmed)
  if (mins === null) return '17:15 - 18:30'

  // 1. Exact start time match (e.g. 16:00 -> 16:00 - 17:00, 18:30 -> 18:30 - 19:45)
  const startMatch = SLOT_RANGES.find((r) => r.startMin === mins)
  if (startMatch) return startMatch.slot

  // 2. Strictly inside [startMin, endMin)
  const insideMatch = SLOT_RANGES.find((r) => mins >= r.startMin && mins < r.endMin)
  if (insideMatch) return insideMatch.slot

  // 3. Nearest slot by minimum distance to interval [startMin, endMin]
  // On equal distance (e.g. 20:00 between 19:45 end and 20:15 start), prefer the upcoming slot
  let best = SLOT_RANGES[0]
  let bestDist = Infinity
  for (const r of SLOT_RANGES) {
    const dist =
      mins < r.startMin ? r.startMin - mins : mins > r.endMin ? mins - r.endMin : 0
    if (dist < bestDist) {
      bestDist = dist
      best = r
    } else if (dist === bestDist && mins <= r.startMin) {
      best = r
    }
  }
  return best.slot
}

/**
 * Returns today's YYYY-MM-DD string in UTC+7 (Asia/Ho_Chi_Minh).
 */
export function getVnTodayDateString(reference: Date = new Date()): string {
  const vnTime = new Date(reference.getTime() + 7 * 60 * 60 * 1000)
  const y = vnTime.getUTCFullYear()
  const m = String(vnTime.getUTCMonth() + 1).padStart(2, '0')
  const d = String(vnTime.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Returns the Monday (YYYY-MM-DD) of the week containing `dateStr` (YYYY-MM-DD).
 */
export function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1))
  const day = utcDate.getUTCDay() // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day
  utcDate.setUTCDate(utcDate.getUTCDate() + diffToMonday)
  return formatUtcDateYmd(utcDate)
}

/**
 * Adds `days` to a YYYY-MM-DD string safely in UTC without DST bugs.
 */
export function addDaysToYmd(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days))
  return formatUtcDateYmd(utcDate)
}

export function formatUtcDateYmd(d: Date): string {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function formatYmdToDmy(dateStr?: string | null): string {
  if (!dateStr) return ''
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export const VN_WEEKDAYS_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const
export const VN_WEEKDAYS_FULL = [
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ Nhật'
] as const

export function getVnWeekdayShort(year: number, month: number, day: number): string {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return VN_WEEKDAYS_SHORT[dow]
}

export function isWeekendDate(year: number, month: number, day: number): boolean {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return dow === 0 || dow === 6
}
