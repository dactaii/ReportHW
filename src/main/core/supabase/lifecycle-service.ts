import {
  buildLifecycleDedupKey,
  classifyPackageStage,
  normalizeNameKey,
  normalizePhoneKey
} from '@shared/funnel-helpers'
import type {
  LifecycleFromStage,
  LifecycleSourceAction,
  LifecycleStage,
  PackageCatalogCategory
} from '@shared/types'
import type { RollingLogger } from '../logger'
import type { SupabaseClientManager } from './client-manager'

type SupabaseClient = NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>

export interface RecordLifecycleEventInput {
  memberId?: string | null
  memberName: string
  memberPhone?: string | null
  packageName: string
  packageCategory?: PackageCatalogCategory | null
  isFreeTrial?: boolean
  sourceAction: LifecycleSourceAction
  eventDate: string
  excludePackageId?: string | null
  forcedFromStage?: LifecycleFromStage
}

function matchesIdentity(
  candidate: { memberId?: string | null; name?: string | null; phone?: string | null },
  target: { memberId?: string | null; normName: string; phoneKey: string }
): boolean {
  if (target.memberId && candidate.memberId && candidate.memberId === target.memberId) {
    return true
  }
  const candPhone = normalizePhoneKey(candidate.phone)
  if (target.phoneKey && candPhone && candPhone === target.phoneKey) {
    return true
  }
  const candName = normalizeNameKey(candidate.name)
  // Only match by name when phone is absent on at least one side
  if (target.normName && candName && candName === target.normName && (!target.phoneKey || !candPhone)) {
    return true
  }
  return false
}

/**
 * Automatically logs real Trial -> Challenge -> Official lifecycle transitions into
 * public.member_lifecycle_events without ever breaking the caller if the migration
 * hasn't been applied yet or offline.
 */
export async function recordLifecycleEvent(
  client: SupabaseClient,
  logger: RollingLogger,
  input: RecordLifecycleEventInput
): Promise<void> {
  const memberName = input.memberName.trim()
  if (!memberName || !input.eventDate) return

  const toStage: LifecycleStage = input.isFreeTrial
    ? 'trial'
    : classifyPackageStage(input.packageName, input.packageCategory)

  const normName = normalizeNameKey(memberName)
  const phoneKey = normalizePhoneKey(input.memberPhone)

  try {
    let priorStages = new Set<LifecycleStage>()
    if (
      toStage !== 'trial' &&
      (input.forcedFromStage === 'trial' ||
        input.forcedFromStage === 'challenge' ||
        input.forcedFromStage === 'official')
    ) {
      priorStages.add(input.forcedFromStage)
    }

    if (toStage !== 'trial') {
      const [eventsRes, trialsRes, packagesRes] = await Promise.all([
        client
          .from('member_lifecycle_events')
          .select('member_id, member_name, member_phone, to_stage, event_date')
          .lte('event_date', input.eventDate)
          .limit(1000),
        client
          .from('trial_checkins')
          .select('customer_name, phone, status, checkin_date')
          .neq('status', 'Không tới')
          .lte('checkin_date', input.eventDate)
          .limit(1000),
        input.memberId
          ? client
              .from('member_packages')
              .select('id, package_type, start_date')
              .eq('member_id', input.memberId)
              .lte('start_date', input.eventDate)
          : Promise.resolve({ data: [], error: null })
      ])

      if (!eventsRes.error && eventsRes.data) {
        for (const row of eventsRes.data as Array<Record<string, unknown>>) {
          if (
            matchesIdentity(
              {
                memberId: row.member_id ? String(row.member_id) : null,
                name: row.member_name ? String(row.member_name) : null,
                phone: row.member_phone ? String(row.member_phone) : null
              },
              { memberId: input.memberId, normName, phoneKey }
            )
          ) {
            const st = String(row.to_stage) as LifecycleStage
            if (st === 'trial' || st === 'challenge' || st === 'official') {
              priorStages.add(st)
            }
          }
        }
      }

      if (!trialsRes.error && trialsRes.data) {
        for (const row of trialsRes.data as Array<Record<string, unknown>>) {
          if (
            matchesIdentity(
              {
                name: row.customer_name ? String(row.customer_name) : null,
                phone: row.phone ? String(row.phone) : null
              },
              { memberId: input.memberId, normName, phoneKey }
            )
          ) {
            priorStages.add('trial')
          }
        }
      }

      if (!packagesRes.error && packagesRes.data) {
        for (const row of packagesRes.data as Array<Record<string, unknown>>) {
          if (input.excludePackageId && String(row.id) === input.excludePackageId) continue
          const st = classifyPackageStage(row.package_type ? String(row.package_type) : '')
          priorStages.add(st)
        }
      }
    }

    let fromStage: LifecycleFromStage = 'none'
    if (toStage === 'challenge') {
      fromStage = priorStages.has('trial') ? 'trial' : 'none'
    } else if (toStage === 'official') {
      if (priorStages.has('official')) {
        fromStage = 'official'
      } else if (priorStages.has('challenge')) {
        fromStage = 'challenge'
      } else if (priorStages.has('trial')) {
        fromStage = 'trial'
      } else {
        fromStage = 'none'
      }
    }

    const dedupKey = buildLifecycleDedupKey({
      eventDate: input.eventDate,
      toStage,
      memberId: input.memberId,
      memberPhone: input.memberPhone,
      memberName
    })

    const { error } = await client.from('member_lifecycle_events').upsert(
      {
        member_id: input.memberId ?? null,
        member_name: memberName,
        member_phone: input.memberPhone?.trim() || null,
        from_stage: fromStage,
        to_stage: toStage,
        package_name: input.packageName.trim() || 'Trial',
        source_action: input.sourceAction,
        event_date: input.eventDate,
        dedup_key: dedupKey
      },
      { onConflict: 'dedup_key', ignoreDuplicates: true }
    )

    if (error) {
      // Quietly warn so callers work even before migration is run in SQL Editor
      logger.warn('Lifecycle', `Không thể ghi nhận sự kiện phễu (${memberName}): ${error.message}`)
    }
  } catch (err) {
    logger.warn(
      'Lifecycle',
      `Lỗi ghi nhận sự kiện phễu (${memberName}): ${err instanceof Error ? err.message : String(err)}`
    )
  }
}

export async function removeTrialLifecycleEventIfCancelled(
  client: SupabaseClient,
  logger: RollingLogger,
  input: { customerName: string; phone?: string | null; eventDate: string }
): Promise<void> {
  try {
    const dedupKey = buildLifecycleDedupKey({
      eventDate: input.eventDate,
      toStage: 'trial',
      memberPhone: input.phone,
      memberName: input.customerName
    })
    await client
      .from('member_lifecycle_events')
      .delete()
      .eq('dedup_key', dedupKey)
      .eq('source_action', 'checkin')
  } catch (err) {
    logger.warn(
      'Lifecycle',
      `Lỗi xóa sự kiện Trial khi đổi trạng thái: ${err instanceof Error ? err.message : String(err)}`
    )
  }
}
