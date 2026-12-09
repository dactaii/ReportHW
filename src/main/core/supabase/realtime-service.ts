import type { RealtimeChannel } from '@supabase/supabase-js'
import type {
  CashflowRealtimeEvent,
  CheckinRealtimeEvent,
  InventoryRealtimeEvent,
  InventoryRealtimeTable,
  PaymentConfirmationDirection,
  PaymentConfirmationRealtimeEvent,
  PaymentConfirmationSource,
  PaymentConfirmationStatus,
  PayrollRealtimeEvent,
  PayrollRealtimeTable,
  RevenueRealtimeEvent,
  RevenueRealtimeTable,
  SupabaseConnectionStatus
} from '@shared/types'
import type { RollingLogger } from '../logger'
import type { SupabaseClientManager } from './client-manager'

const WATCHED_CHECKIN_TABLES = [
  'member_checkins',
  'trial_checkins',
  'members',
  'member_packages',
  'package_prices',
  'payment_confirmations'
] as const

const WATCHED_INVENTORY_TABLES: readonly InventoryRealtimeTable[] = [
  'inventory_products',
  'inventory_transactions',
  'water_stocktakes',
  'cash_drawer_entries',
  'inventory_settings'
] as const

const WATCHED_PAYROLL_TABLES: readonly PayrollRealtimeTable[] = [
  'employees',
  'attendance_records',
  'payroll_month_configs',
  'payroll_adjustments'
] as const

const WATCHED_REVENUE_TABLES: readonly RevenueRealtimeTable[] = [
  'package_prices',
  'revenue_orders',
  'refund_vouchers',
  'revenue_funnel_stats',
  'member_lifecycle_events'
] as const

type WatchedCheckinTable = (typeof WATCHED_CHECKIN_TABLES)[number]

export class SupabaseRealtimeService {
  private readonly clientManager: SupabaseClientManager
  private readonly logger: RollingLogger
  private channel: RealtimeChannel | null = null
  private status: SupabaseConnectionStatus = 'disconnected'
  private debounceTimer: NodeJS.Timeout | null = null
  private pendingEvent: CheckinRealtimeEvent | null = null
  private cashflowDebounceTimer: NodeJS.Timeout | null = null
  private pendingCashflowEvent: CashflowRealtimeEvent | null = null
  private inventoryDebounceTimer: NodeJS.Timeout | null = null
  private pendingInventoryEvent: InventoryRealtimeEvent | null = null
  private payrollDebounceTimer: NodeJS.Timeout | null = null
  private pendingPayrollEvent: PayrollRealtimeEvent | null = null
  private revenueDebounceTimer: NodeJS.Timeout | null = null
  private pendingRevenueEvent: RevenueRealtimeEvent | null = null

  private readonly onStatusListeners = new Set<(status: SupabaseConnectionStatus) => void>()
  private readonly onUpdateListeners = new Set<(event: CheckinRealtimeEvent) => void>()
  private readonly onCashflowUpdateListeners = new Set<(event: CashflowRealtimeEvent) => void>()
  private readonly onInventoryUpdateListeners = new Set<(event: InventoryRealtimeEvent) => void>()
  private readonly onPayrollUpdateListeners = new Set<(event: PayrollRealtimeEvent) => void>()
  private readonly onRevenueUpdateListeners = new Set<(event: RevenueRealtimeEvent) => void>()
  private readonly onPaymentConfirmationListeners = new Set<
    (event: PaymentConfirmationRealtimeEvent) => void
  >()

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

  onCashflowUpdate(callback: (event: CashflowRealtimeEvent) => void): () => void {
    this.onCashflowUpdateListeners.add(callback)
    return () => this.onCashflowUpdateListeners.delete(callback)
  }

  onInventoryUpdate(callback: (event: InventoryRealtimeEvent) => void): () => void {
    this.onInventoryUpdateListeners.add(callback)
    return () => this.onInventoryUpdateListeners.delete(callback)
  }

  onPayrollUpdate(callback: (event: PayrollRealtimeEvent) => void): () => void {
    this.onPayrollUpdateListeners.add(callback)
    return () => this.onPayrollUpdateListeners.delete(callback)
  }

  onRevenueUpdate(callback: (event: RevenueRealtimeEvent) => void): () => void {
    this.onRevenueUpdateListeners.add(callback)
    return () => this.onRevenueUpdateListeners.delete(callback)
  }

  onPaymentConfirmationUpdate(
    callback: (event: PaymentConfirmationRealtimeEvent) => void
  ): () => void {
    this.onPaymentConfirmationListeners.add(callback)
    return () => this.onPaymentConfirmationListeners.delete(callback)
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

  private scheduleEmit(table: WatchedCheckinTable, eventType: string): void {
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

  private scheduleCashflowEmit(eventType: string): void {
    this.pendingCashflowEvent = {
      table: 'cashflow_entries',
      eventType,
      timestamp: new Date().toISOString()
    }

    if (this.cashflowDebounceTimer) {
      clearTimeout(this.cashflowDebounceTimer)
    }

    this.cashflowDebounceTimer = setTimeout(() => {
      const payload = this.pendingCashflowEvent
      this.pendingCashflowEvent = null
      this.cashflowDebounceTimer = null
      if (!payload) return
      for (const cb of this.onCashflowUpdateListeners) {
        try {
          cb(payload)
        } catch {
          // Ignore subscriber error
        }
      }
    }, 300)
  }

  private scheduleInventoryEmit(table: InventoryRealtimeTable, eventType: string): void {
    this.pendingInventoryEvent = {
      table,
      eventType,
      timestamp: new Date().toISOString()
    }

    if (this.inventoryDebounceTimer) {
      clearTimeout(this.inventoryDebounceTimer)
    }

    this.inventoryDebounceTimer = setTimeout(() => {
      const payload = this.pendingInventoryEvent
      this.pendingInventoryEvent = null
      this.inventoryDebounceTimer = null
      if (!payload) return
      for (const cb of this.onInventoryUpdateListeners) {
        try {
          cb(payload)
        } catch {
          // Ignore subscriber error
        }
      }
    }, 300)
  }

  private schedulePayrollEmit(table: PayrollRealtimeTable, eventType: string): void {
    this.pendingPayrollEvent = {
      table,
      eventType,
      timestamp: new Date().toISOString()
    }

    if (this.payrollDebounceTimer) {
      clearTimeout(this.payrollDebounceTimer)
    }

    this.payrollDebounceTimer = setTimeout(() => {
      const payload = this.pendingPayrollEvent
      this.pendingPayrollEvent = null
      this.payrollDebounceTimer = null
      if (!payload) return
      for (const cb of this.onPayrollUpdateListeners) {
        try {
          cb(payload)
        } catch {
          // Ignore subscriber error
        }
      }
    }, 300)
  }

  private scheduleRevenueEmit(table: RevenueRealtimeTable, eventType: string): void {
    this.pendingRevenueEvent = {
      table,
      eventType,
      timestamp: new Date().toISOString()
    }

    if (this.revenueDebounceTimer) {
      clearTimeout(this.revenueDebounceTimer)
    }

    this.revenueDebounceTimer = setTimeout(() => {
      const payload = this.pendingRevenueEvent
      this.pendingRevenueEvent = null
      this.revenueDebounceTimer = null
      if (!payload) return
      for (const cb of this.onRevenueUpdateListeners) {
        try {
          cb(payload)
        } catch {
          // Ignore subscriber error
        }
      }
    }, 300)
  }

  async start(options?: { isAdmin?: boolean }): Promise<void> {
    await this.stop()

    const client = this.clientManager.getClientOrNull()
    if (!client) {
      this.setStatus('disconnected')
      return
    }

    this.setStatus('reconnecting')

    const channel = client.channel('hw-manager-checkin-sync')
    for (const table of WATCHED_CHECKIN_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          this.scheduleEmit(table, payload.eventType ?? 'UPDATE')
        }
      )
    }

    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'cashflow_entries' },
      (payload) => {
        this.scheduleCashflowEmit(payload.eventType ?? 'UPDATE')
      }
    )

    for (const table of WATCHED_INVENTORY_TABLES) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          this.scheduleInventoryEmit(table, payload.eventType ?? 'UPDATE')
        }
      )
    }

    // Strictly Admin-Only payroll & revenue realtime subscriptions
    if (options?.isAdmin) {
      for (const table of WATCHED_PAYROLL_TABLES) {
        channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          (payload) => {
            this.schedulePayrollEmit(table, payload.eventType ?? 'UPDATE')
          }
        )
      }
      for (const table of WATCHED_REVENUE_TABLES) {
        channel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          (payload) => {
            this.scheduleRevenueEmit(table, payload.eventType ?? 'UPDATE')
          }
        )
      }
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'payment_confirmations' },
        (payload) => {
          const row = (
            payload.new && Object.keys(payload.new).length > 0 ? payload.new : payload.old
          ) as Record<string, unknown> | undefined
          const evt: PaymentConfirmationRealtimeEvent = {
            eventType: payload.eventType ?? 'UPDATE',
            timestamp: new Date().toISOString(),
            recordId: row?.id ? String(row.id) : undefined,
            direction: row?.direction
              ? (String(row.direction) as PaymentConfirmationDirection)
              : undefined,
            status: row?.status ? (String(row.status) as PaymentConfirmationStatus) : undefined,
            memberPackageId: row?.member_package_id ? String(row.member_package_id) : null,
            memberName: row?.member_name ? String(row.member_name) : undefined,
            packageName: row?.package_name ? String(row.package_name) : undefined,
            finalAmount:
              row?.final_amount !== undefined && row?.final_amount !== null
                ? Math.round(Number(row.final_amount) || 0)
                : undefined,
            sourceAction: row?.source_action
              ? (String(row.source_action) as PaymentConfirmationSource)
              : undefined,
            createdBy: row?.created_by ? String(row.created_by) : null,
            createdByName: row?.created_by_name ? String(row.created_by_name) : null
          }
          for (const cb of this.onPaymentConfirmationListeners) {
            try {
              cb(evt)
            } catch {
              // Ignore subscriber error
            }
          }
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

    if (this.cashflowDebounceTimer) {
      clearTimeout(this.cashflowDebounceTimer)
      this.cashflowDebounceTimer = null
    }
    this.pendingCashflowEvent = null

    if (this.inventoryDebounceTimer) {
      clearTimeout(this.inventoryDebounceTimer)
      this.inventoryDebounceTimer = null
    }
    this.pendingInventoryEvent = null

    if (this.payrollDebounceTimer) {
      clearTimeout(this.payrollDebounceTimer)
      this.payrollDebounceTimer = null
    }
    this.pendingPayrollEvent = null

    if (this.revenueDebounceTimer) {
      clearTimeout(this.revenueDebounceTimer)
      this.revenueDebounceTimer = null
    }
    this.pendingRevenueEvent = null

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
