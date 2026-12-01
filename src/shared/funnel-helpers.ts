import type {
  LifecycleFromStage,
  LifecycleSourceAction,
  LifecycleStage,
  MemberLifecycleEventRecord,
  PackageCatalogCategory
} from './types'

const TRIAL_KEYWORDS = [
  'trial',
  'hoc thu',
  'tap thu',
  'buoi thu',
  '0d',
  'mien phi',
  'free'
]

const CHALLENGE_KEYWORDS = ['challenge', 'thu thach']

function stripVietnameseAccents(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[.,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizePhoneKey(phone?: string | null): string {
  const digits = (phone ?? '').replace(/\D/g, '')
  return digits.length >= 7 ? digits : ''
}

export function normalizeNameKey(name?: string | null): string {
  return (name ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/**
 * Classifies a package into 'trial' | 'challenge' | 'official' using explicit category when provided
 * or Vietnamese/ASCII keyword matching on packageName.
 */
export function classifyPackageStage(
  packageName?: string | null,
  packageCategory?: PackageCatalogCategory | null
): LifecycleStage {
  if (
    packageCategory === 'trial' ||
    packageCategory === 'challenge' ||
    packageCategory === 'official'
  ) {
    return packageCategory
  }

  const norm = stripVietnameseAccents(packageName ?? '')
  if (!norm) return 'official'

  if (TRIAL_KEYWORDS.some((kw) => norm.includes(kw))) {
    return 'trial'
  }
  if (CHALLENGE_KEYWORDS.some((kw) => norm.includes(kw))) {
    return 'challenge'
  }
  return 'official'
}

export function buildLifecycleDedupKey(input: {
  eventDate: string
  toStage: LifecycleStage
  memberId?: string | null
  memberPhone?: string | null
  memberName: string
}): string {
  const ym = (input.eventDate || '').slice(0, 7) || '1970-01'
  const phoneKey = normalizePhoneKey(input.memberPhone)
  const identity = phoneKey
    ? `phone:${phoneKey}`
    : input.memberId
      ? `member:${input.memberId}`
      : `name:${normalizeNameKey(input.memberName)}`
  return `${ym}|${input.toStage}|${identity}`
}

export type FunnelDrilldownStage =
  | 'trial'
  | 'challenge_from_trial'
  | 'challenge_all'
  | 'challenge_to_official'
  | 'trial_to_official_direct'
  | 'official_total'

export interface FunnelDrilldownMember {
  key: string
  memberId: string | null
  memberName: string
  memberPhone: string | null
  journeyLabel: string
  packageName: string
  transitionDate: string
  fromStage: LifecycleFromStage
  toStage: LifecycleStage
  hadTrial: boolean
}

export interface DetailedFunnelMetrics {
  yearMonth: string
  messLeads: number
  trialCount: number
  messToTrialPct: number

  // Path A: Trial -> Challenge -> Official
  challengeFromTrialCount: number
  directChallengeCount: number
  totalChallengeCount: number
  trialToChallengePct: number
  challengeToOfficialCount: number
  challengeToOfficialPct: number

  // Path B: Trial -> Official directly
  trialDirectToOfficialCount: number
  trialDirectToOfficialPct: number

  // Step 4: Total Official new conversions & breakdowns
  totalNewOfficialCount: number
  fromChallengeCount: number
  directFromTrialCount: number
  directNoTrialCount: number
  renewalExcludedCount: number
  trialOriginatedOfficialCount: number
  trialToOfficialOverallPct: number
  overallMessToOfficialPct: number

  membersByStage: Record<FunnelDrilldownStage, FunnelDrilldownMember[]>
}

const STAGE_ORDER: Record<LifecycleStage, number> = {
  trial: 1,
  challenge: 2,
  official: 3
}

function roundPct(num: number, den: number): number {
  if (den <= 0 || num <= 0) return 0
  return Math.round((num / den) * 1000) / 10
}

function compareLifecycleEvents(
  a: MemberLifecycleEventRecord,
  b: MemberLifecycleEventRecord
): number {
  const dateCmp = a.eventDate.localeCompare(b.eventDate)
  if (dateCmp !== 0) return dateCmp
  const stageCmp = STAGE_ORDER[a.toStage] - STAGE_ORDER[b.toStage]
  if (stageCmp !== 0) return stageCmp
  return (a.createdAt || '').localeCompare(b.createdAt || '')
}

export function computeDetailedFunnel(params: {
  yearMonth: string
  messLeadsCount: number
  allEvents: ReadonlyArray<MemberLifecycleEventRecord>
}): DetailedFunnelMetrics {
  const { yearMonth } = params
  const messLeads = Math.max(0, Math.round(Number(params.messLeadsCount) || 0))
  const sorted = [...params.allEvents].sort(compareLifecycleEvents)

  // Map phone / name to registered memberId when available so Trial guests (memberId = null)
  // connect seamlessly to their later registered member profile.
  const phoneToMemberKey = new Map<string, string>()
  const nameToUniqueMemberKey = new Map<string, string | null>()

  for (const ev of sorted) {
    if (!ev.memberId) continue
    const mKey = `m:${ev.memberId}`
    const ph = normalizePhoneKey(ev.memberPhone)
    if (ph && !phoneToMemberKey.has(ph)) {
      phoneToMemberKey.set(ph, mKey)
    }
    const nm = normalizeNameKey(ev.memberName)
    if (nm) {
      if (!nameToUniqueMemberKey.has(nm)) {
        nameToUniqueMemberKey.set(nm, mKey)
      } else if (nameToUniqueMemberKey.get(nm) !== mKey) {
        // Ambiguous duplicate names across distinct memberIds -> do not link by name alone
        nameToUniqueMemberKey.set(nm, null)
      }
    }
  }

  const eventsByPerson = new Map<string, MemberLifecycleEventRecord[]>()
  for (const ev of sorted) {
    const ph = normalizePhoneKey(ev.memberPhone)
    const nm = normalizeNameKey(ev.memberName)
    let personKey: string
    if (ev.memberId) {
      personKey = `m:${ev.memberId}`
    } else if (ph) {
      personKey = phoneToMemberKey.get(ph) ?? `p:${ph}`
    } else {
      const uniqueMemberByName = nm ? nameToUniqueMemberKey.get(nm) : null
      personKey = uniqueMemberByName || `n:${nm || ev.id}`
    }
    const list = eventsByPerson.get(personKey)
    if (list) list.push(ev)
    else eventsByPerson.set(personKey, [ev])
  }

  const membersByStage: Record<FunnelDrilldownStage, FunnelDrilldownMember[]> = {
    trial: [],
    challenge_from_trial: [],
    challenge_all: [],
    challenge_to_official: [],
    trial_to_official_direct: [],
    official_total: []
  }

  let directChallengeCount = 0
  let directNoTrialCount = 0
  let renewalExcludedCount = 0
  let trialOriginatedOfficialCount = 0

  for (const [personKey, personEvents] of eventsByPerson.entries()) {
    const monthEvents = personEvents.filter((e) => (e.eventDate || '').slice(0, 7) === yearMonth)
    if (monthEvents.length === 0) continue

    const bestPhone =
      [...personEvents].reverse().find((e) => e.memberPhone)?.memberPhone ?? null
    const bestName = [...personEvents].reverse()[0].memberName
    const bestMemberId =
      [...personEvents].reverse().find((e) => e.memberId)?.memberId ?? null

    // Helper: prior stages observed strictly earlier in chronological order (or same date lower stage)
    const hadStageBefore = (targetIdx: number, stage: LifecycleStage): boolean => {
      for (let i = 0; i < targetIdx; i++) {
        if (personEvents[i].toStage === stage) return true
      }
      return false
    }

    const trialIdx = personEvents.findIndex(
      (e) => (e.eventDate || '').slice(0, 7) === yearMonth && e.toStage === 'trial'
    )
    if (trialIdx >= 0) {
      const trialEv = personEvents[trialIdx]
      const laterOfficial = personEvents
        .slice(trialIdx + 1)
        .find((e) => e.toStage === 'official' && e.fromStage !== 'official')
      const laterChallenge = personEvents
        .slice(trialIdx + 1)
        .find((e) => e.toStage === 'challenge')
      let journeyLabel = 'Trial'
      if (laterChallenge && laterOfficial) {
        journeyLabel = `Trial → Challenge → ${laterOfficial.packageName}`
      } else if (laterOfficial) {
        journeyLabel = `Trial → ${laterOfficial.packageName}`
      } else if (laterChallenge) {
        journeyLabel = 'Trial → Challenge'
      }

      membersByStage.trial.push({
        key: `${personKey}-trial`,
        memberId: bestMemberId,
        memberName: bestName,
        memberPhone: bestPhone,
        journeyLabel,
        packageName: trialEv.packageName,
        transitionDate: trialEv.eventDate,
        fromStage: trialEv.fromStage ?? 'none',
        toStage: 'trial',
        hadTrial: true
      })
    }

    const challengeIdx = personEvents.findIndex(
      (e) => (e.eventDate || '').slice(0, 7) === yearMonth && e.toStage === 'challenge'
    )
    if (challengeIdx >= 0) {
      const chEv = personEvents[challengeIdx]
      const hadTrialBefore =
        chEv.fromStage === 'trial' || hadStageBefore(challengeIdx, 'trial')
      const laterOfficial = personEvents
        .slice(challengeIdx + 1)
        .find((e) => e.toStage === 'official' && e.fromStage !== 'official')

      const basePath = hadTrialBefore ? 'Trial → Challenge' : 'Challenge (trực tiếp)'
      const journeyLabel = laterOfficial
        ? `${basePath} → ${laterOfficial.packageName}`
        : basePath

      const row: FunnelDrilldownMember = {
        key: `${personKey}-challenge`,
        memberId: bestMemberId,
        memberName: bestName,
        memberPhone: bestPhone,
        journeyLabel,
        packageName: chEv.packageName,
        transitionDate: chEv.eventDate,
        fromStage: hadTrialBefore ? 'trial' : (chEv.fromStage ?? 'none'),
        toStage: 'challenge',
        hadTrial: hadTrialBefore
      }

      membersByStage.challenge_all.push(row)
      if (hadTrialBefore) {
        membersByStage.challenge_from_trial.push(row)
      } else {
        directChallengeCount++
      }
    }

    // Evaluate all official events within yearMonth (handles rare case of conversion + same-month extra order)
    let countedNewOfficialInMonth = false
    let countedRenewalInMonth = false
    for (let i = 0; i < personEvents.length; i++) {
      const ev = personEvents[i]
      if ((ev.eventDate || '').slice(0, 7) !== yearMonth || ev.toStage !== 'official') continue

      const isExistingOfficialRenewal =
        ev.fromStage === 'official' || hadStageBefore(i, 'official')

      if (isExistingOfficialRenewal) {
        countedRenewalInMonth = true
        continue
      }

      if (countedNewOfficialInMonth) continue
      countedNewOfficialInMonth = true

      const cameThroughChallenge =
        ev.fromStage === 'challenge' || hadStageBefore(i, 'challenge')
      const hadTrial = ev.fromStage === 'trial' || hadStageBefore(i, 'trial')

      if (cameThroughChallenge) {
        const prefix = hadTrial ? 'Trial → Challenge' : 'Challenge'
        const row: FunnelDrilldownMember = {
          key: `${personKey}-official`,
          memberId: bestMemberId,
          memberName: bestName,
          memberPhone: bestPhone,
          journeyLabel: `${prefix} → ${ev.packageName}`,
          packageName: ev.packageName,
          transitionDate: ev.eventDate,
          fromStage: 'challenge',
          toStage: 'official',
          hadTrial
        }
        membersByStage.challenge_to_official.push(row)
        membersByStage.official_total.push(row)
        if (hadTrial) trialOriginatedOfficialCount++
      } else if (hadTrial) {
        const row: FunnelDrilldownMember = {
          key: `${personKey}-official`,
          memberId: bestMemberId,
          memberName: bestName,
          memberPhone: bestPhone,
          journeyLabel: `Trial → ${ev.packageName}`,
          packageName: ev.packageName,
          transitionDate: ev.eventDate,
          fromStage: 'trial',
          toStage: 'official',
          hadTrial: true
        }
        membersByStage.trial_to_official_direct.push(row)
        membersByStage.official_total.push(row)
        trialOriginatedOfficialCount++
      } else {
        directNoTrialCount++
        membersByStage.official_total.push({
          key: `${personKey}-official`,
          memberId: bestMemberId,
          memberName: bestName,
          memberPhone: bestPhone,
          journeyLabel: `Đăng ký trực tiếp → ${ev.packageName}`,
          packageName: ev.packageName,
          transitionDate: ev.eventDate,
          fromStage: 'none',
          toStage: 'official',
          hadTrial: false
        })
      }
    }

    if (countedRenewalInMonth && !countedNewOfficialInMonth) {
      renewalExcludedCount++
    }
  }

  for (const key of Object.keys(membersByStage) as FunnelDrilldownStage[]) {
    membersByStage[key].sort((a, b) => b.transitionDate.localeCompare(a.transitionDate))
  }

  const trialCount = membersByStage.trial.length
  const challengeFromTrialCount = membersByStage.challenge_from_trial.length
  const totalChallengeCount = membersByStage.challenge_all.length
  const challengeToOfficialCount = membersByStage.challenge_to_official.length
  const trialDirectToOfficialCount = membersByStage.trial_to_official_direct.length
  const totalNewOfficialCount = membersByStage.official_total.length

  return {
    yearMonth,
    messLeads,
    trialCount,
    messToTrialPct: roundPct(trialCount, messLeads),

    challengeFromTrialCount,
    directChallengeCount,
    totalChallengeCount,
    trialToChallengePct: roundPct(challengeFromTrialCount, trialCount),
    challengeToOfficialCount,
    challengeToOfficialPct: roundPct(challengeToOfficialCount, totalChallengeCount),

    trialDirectToOfficialCount,
    trialDirectToOfficialPct: roundPct(trialDirectToOfficialCount, trialCount),

    totalNewOfficialCount,
    fromChallengeCount: challengeToOfficialCount,
    directFromTrialCount: trialDirectToOfficialCount,
    directNoTrialCount,
    renewalExcludedCount,
    trialOriginatedOfficialCount,
    trialToOfficialOverallPct: roundPct(trialOriginatedOfficialCount, trialCount),
    overallMessToOfficialPct: roundPct(totalNewOfficialCount, messLeads),

    membersByStage
  }
}

export function inferSourceActionLabel(action: LifecycleSourceAction): string {
  switch (action) {
    case 'quick_add':
      return 'Thêm nhanh'
    case 'checkin':
      return 'Check-in'
    case 'register':
      return 'Đăng ký mới'
    case 'renew':
      return 'Gia hạn'
    case 'upgrade':
      return 'Nâng cấp'
    case 'revenue_order':
      return 'Đơn Doanh thu'
    case 'backfill':
      return 'Dữ liệu lịch sử'
  }
}
