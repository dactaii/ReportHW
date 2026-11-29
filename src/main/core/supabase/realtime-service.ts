import type { RealtimeChannel } from '@supabase/supabase-js'
import type { CheckinRealtimeEvent, SupabaseConnectionStatus } from '@shared/types'
import type { RollingLogger } from '../logger'
import type { SupabaseClientManager } from './client-manager'

const WATCHED_TABLES = [
  'member_checkins',
  'trial_checkins',
  'members',
  'member_packages'
] as const

type WatchedTable = (typeof WATCHED_TABLES)[number]

export class SupabaseRealtimeService {
  private readonly clientManager: SupabaseClientManager
  private readonly logger: RollingLogger
  private channel: RealtimeChannel | null = null
  private status: SupabaseConnectionStatus = 'disconnected'
  private debounceTimer: NodeJS.Timeout | null = null
  private pendingEvent: CheckinRealtimeEvent | null = null

  private readonly onStatusListeners = new Set<(status: SupabaseConnectionStatus) => void>()
  private readonly onUpdateListeners = new Set<(event: CheckinRealtimeEvent) => void>()

  constructor(clientManager: SupabaseClientManager, logger: RollingLogger) {
    this.clientManager = clientManager
    this.logger = logger
  }

  getStatus(): SupabaseConnectionStatus {
    return this.status
  }

  onStatusChange(callback: (status: SupabaseConnectionStatus) => void): () => void {
    this.onStatusListeners.add(callback)
    return () => this.onStatusListeners.delete(callback)
  }

  onUpdate(callback: (event: CheckinRealtimeEvent) => void): () => void {
    this.onUpdateListeners.add(callback)
    return () => this.onUpdateListeners.delete(callback)
  }

  private setStatus(next: SupabaseConnectionStatus): void {
    if (this.status === next) return
    this.status = next
    for (const cb of this.onStatusListeners) {
      try {
        cb(next)
      } catch {
        // Ignore subscriber error
      }
    }
  }

  private scheduleEmit(table: WatchedTable, eventType: string): void {
    this.pendingEvent = {
      table,
      eventType,
      timestamp: new Date().toISOString()
    }

    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
    }

    this.debounceTimer = setTimeout(() => {
      const payload = this.pendingEvent
      this.pendingEvent = null
      this.debounceTimer = null
      if (!payload) return
      for (const cb of this.onUpdateListeners) {
        try {
          cb(payload)
        } catch {
          // Ignore subscriber error
        }
      }
    }, 300)
  }

  async start(): Promise<void> {
    await this.stop()

    const client = this.clientManager.getClientOrNull()
    if (!client) {
      this.setStatus('disconnected')
      return
    }

    this.setStatus('reconnecting')

    const channel = client.channel('hw-manager-checkin-sync')
    for (const table of WATCHED_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          this.scheduleEmit(table, payload.eventType ?? 'UPDATE')
        }
      )
    }

    channel.subscribe((subscribeStatus, err) => {
      if (subscribeStatus === 'SUBSCRIBED') {
        this.setStatus('connected')
        this.logger.info('Realtime', 'Đã kết nối kênh đồng bộ thời gian thực Supabase.')
      } else if (subscribeStatus === 'CHANNEL_ERROR' || subscribeStatus === 'TIMED_OUT') {
        this.setStatus('reconnecting')
        this.logger.warn(
          'Realtime',
          `Kết nối Realtime gián đoạn (${subscribeStatus}): ${err?.message ?? ''}`
        )
      } else if (subscribeStatus === 'CLOSED') {
        this.setStatus('disconnected')
      }
    })

    this.channel = channel
  }

  async stop(): Promise<void> {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.pendingEvent = null

    if (this.channel) {
      const client = this.clientManager.getClientOrNull()
      try {
        if (client) {
          await client.removeChannel(this.channel)
        } else {
          await this.channel.unsubscribe()
        }
      } catch {
        // Ignore teardown error
      }
      this.channel = null
    }

    this.setStatus('disconnected')
  }
}
