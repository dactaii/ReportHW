import {
  computeCashflowSummary,
  computeDailyNetMap,
  inferCategoryFromDescription,
  type CashflowEntryType
} from '@shared/cashflow-helpers'
import {
  formatYmdToDmy,
  getDaysInMonth,
  getVnTodayDateString
} from '@shared/checkin-constants'
import { canEditCashflowEntry } from '@shared/rbac'
import type {
  CashflowEntryRecord,
  CashflowMonthResult,
  CreateCashflowEntryPayload,
  ServiceActionResult,
  UpdateCashflowEntryPayload
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import type { SupabaseClientManager } from './client-manager'

interface RawCashflowRow {
  id: string
  entry_date: string
  entry_type: string
  description: string
  category: string
  amount: number | string
  payment_source: string
  notes: string | null
  created_by: string | null
  created_by_name: string | null
  updated_at: string
  created_at: string
}

const CASHFLOW_SELECT_COLUMNS =
  'id, entry_date, entry_type, description, category, amount, payment_source, notes, created_by, created_by_name, updated_at, created_at'

function normalizeEntryType(raw: string): CashflowEntryType {
  return raw === 'Thu' ? 'Thu' : 'Chi'
}

function mapCashflowRow(row: RawCashflowRow): CashflowEntryRecord {
  const numericAmount = Number(row.amount)
  return {
    id: String(row.id),
    entryDate: String(row.entry_date),
    entryType: normalizeEntryType(String(row.entry_type)),
    description: String(row.description),
    category: String(row.category || 'Khác'),
    amount: Number.isFinite(numericAmount) ? Math.round(numericAmount) : 0,
    paymentSource: String(row.payment_source || 'Tiền mặt'),
    notes: row.notes ? String(row.notes) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdByName: row.created_by_name ? String(row.created_by_name) : null,
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
    createdAt: String(row.created_at ?? new Date().toISOString())
  }
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildCashflowCsvContent(
  entries: CashflowEntryRecord[],
  dailyNetMap: Record<string, number>
): string {
  const headers = [
    'STT',
    'Ngày',
    'Nội dung',
    'Phân loại',
    'Danh mục',
    'Số tiền (VNĐ)',
    'Doanh thu theo ngày',
    'Nguồn tiền',
    'Ghi chú',
    'Người nhập'
  ]

  const lines = [headers.map(escapeCsvCell).join(',')]
  const shownNetForDate = new Set<string>()

  entries.forEach((entry, idx) => {
    const firstOfDate = !shownNetForDate.has(entry.entryDate)
    if (firstOfDate) {
      shownNetForDate.add(entry.entryDate)
    }
    const dailyNet = firstOfDate ? (dailyNetMap[entry.entryDate] ?? 0) : ''

    lines.push(
      [
        idx + 1,
        formatYmdToDmy(entry.entryDate),
        entry.description,
        entry.entryType,
        entry.category,
        entry.amount,
        dailyNet,
        entry.paymentSource,
        entry.notes ?? '',
        entry.createdByName ?? ''
      ]
        .map(escapeCsvCell)
        .join(',')
    )
  })

  return `\uFEFF${lines.join('\r\n')}`
}

export interface CashflowServiceOptions {
  clientManager: SupabaseClientManager
  authService: SupabaseAuthService
  logger: RollingLogger
}

export class CashflowService {
  private readonly clientManager: SupabaseClientManager
  private readonly authService: SupabaseAuthService
  private readonly logger: RollingLogger

  constructor(options: CashflowServiceOptions) {
    this.clientManager = options.clientManager
    this.authService = options.authService
    this.logger = options.logger
  }

  private async ensureReady(): Promise<
    | { ok: true; client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>> }
    | { ok: false; offline?: boolean; errorMessage: string }
  > {
    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return {
        ok: false,
        errorMessage: 'Chưa cấu hình máy chủ Supabase. Vui lòng thiết lập trong Cài đặt.'
      }
    }

    const user = this.authService.getCurrentUser()
    if (!user) {
      return {
        ok: false,
        errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
      }
    }

    const net = await checkInternetConnectivity({ timeoutMs: 2500 })
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage:
          net.errorMessage ?? 'Không có kết nối Internet. Vui lòng kiểm tra mạng và thử lại.'
      }
    }

    return { ok: true, client }
  }

  async listMonth(params: {
    year: number
    month: number
    sortOrder?: 'desc' | 'asc'
  }): Promise<ServiceActionResult<CashflowMonthResult>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const year = Math.max(2000, Math.min(2100, Math.round(params.year)))
    const month = Math.max(1, Math.min(12, Math.round(params.month)))
    const ascending = params.sortOrder === 'asc'

    const startDate = `${year}-${String(month).padStart(2, '0')}-01`
    const lastDay = getDaysInMonth(year, month)
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

    try {
      const { data, error } = await ready.client
        .from('cashflow_entries')
        .select(CASHFLOW_SELECT_COLUMNS)
        .gte('entry_date', startDate)
        .lte('entry_date', endDate)
        .order('entry_date', { ascending })
        .order('created_at', { ascending })

      if (error) {
        this.logger.error('Cashflow', 'Lỗi tải sổ Chi và thu', error)
        return { success: false, errorMessage: `Không thể tải sổ Chi & Thu: ${error.message}` }
      }

      const entries = ((data ?? []) as unknown as RawCashflowRow[]).map(mapCashflowRow)
      const summary = computeCashflowSummary(entries)
      const dailyNetMap = computeDailyNetMap(entries)

      return {
        success: true,
        data: {
          year,
          month,
          entries,
          summary,
          dailyNetMap
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Cashflow', 'Ngoại lệ khi tải sổ Chi và thu', err)
      return { success: false, errorMessage: msg }
    }
  }

  async createEntry(
    payload: CreateCashflowEntryPayload
  ): Promise<ServiceActionResult<CashflowEntryRecord>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const description = payload.description?.trim()
    if (!description) {
      return { success: false, errorMessage: 'Vui lòng nhập nội dung phiếu Thu/Chi.' }
    }

    const amount = Math.round(Number(payload.amount))
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, errorMessage: 'Số tiền phải là số nguyên dương lớn hơn 0.' }
    }

    const entryDate = payload.entryDate?.trim() || getVnTodayDateString()
    const entryType: CashflowEntryType = payload.entryType === 'Thu' ? 'Thu' : 'Chi'
    const category =
      payload.category?.trim() || inferCategoryFromDescription(entryType, description)
    const paymentSource = payload.paymentSource?.trim() || 'Tiền mặt'
    const notes = payload.notes?.trim() ? payload.notes.trim() : null

    const currentUser = this.authService.getCurrentUser()

    try {
      const { data, error } = await ready.client
        .from('cashflow_entries')
        .insert({
          entry_date: entryDate,
          entry_type: entryType,
          description,
          category,
          amount,
          payment_source: paymentSource,
          notes,
          created_by: currentUser?.id ?? null,
          created_by_name: currentUser?.fullName ?? currentUser?.email ?? 'Nhân sự'
        })
        .select(CASHFLOW_SELECT_COLUMNS)
        .single()

      if (error || !data) {
        this.logger.error('Cashflow', 'Lỗi tạo phiếu Thu/Chi', error)
        return {
          success: false,
          errorMessage: `Không thể lưu phiếu: ${error?.message ?? 'Lỗi không xác định'}`
        }
      }

      const record = mapCashflowRow(data as unknown as RawCashflowRow)
      this.logger.info(
        'Cashflow',
        `Đã tạo phiếu ${record.entryType}: "${record.description}" (${record.amount}đ, ngày ${record.entryDate}).`
      )
      return { success: true, data: record }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Cashflow', 'Ngoại lệ khi tạo phiếu Thu/Chi', err)
      return { success: false, errorMessage: msg }
    }
  }

  async updateEntry(
    id: string,
    patch: UpdateCashflowEntryPayload
  ): Promise<ServiceActionResult<CashflowEntryRecord>> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    try {
      const { data: existingRaw, error: fetchError } = await ready.client
        .from('cashflow_entries')
        .select(CASHFLOW_SELECT_COLUMNS)
        .eq('id', id)
        .single()

      if (fetchError || !existingRaw) {
        return {
          success: false,
          errorMessage: 'Không tìm thấy phiếu Thu/Chi cần cập nhật.'
        }
      }

      const existing = mapCashflowRow(existingRaw as unknown as RawCashflowRow)
      const todayUtc7 = getVnTodayDateString()
      if (!canEditCashflowEntry(currentUser, existing, todayUtc7)) {
        return {
          success: false,
          errorMessage:
            'Lễ tân chỉ được sửa phiếu do chính mình tạo trong hôm nay hoặc hôm qua. Các phiếu lịch sử chỉ Quản lý (Admin) mới được phép chỉnh sửa.'
        }
      }

      const nextEntryDate = patch.entryDate?.trim() || existing.entryDate
      if (
        !canEditCashflowEntry(
          currentUser,
          { createdBy: existing.createdBy, entryDate: nextEntryDate },
          todayUtc7
        )
      ) {
        return {
          success: false,
          errorMessage:
            'Lễ tân không thể dời ngày phiếu về trước hôm qua. Vui lòng liên hệ Quản lý (Admin).'
        }
      }

      const updateBody: Record<string, unknown> = {}
      if (patch.entryDate !== undefined) updateBody.entry_date = nextEntryDate
      if (patch.entryType !== undefined) {
        updateBody.entry_type = patch.entryType === 'Thu' ? 'Thu' : 'Chi'
      }
      if (patch.description !== undefined) {
        const desc = patch.description.trim()
        if (!desc) {
          return { success: false, errorMessage: 'Nội dung phiếu không được để trống.' }
        }
        updateBody.description = desc
      }
      if (patch.category !== undefined) {
        updateBody.category = patch.category.trim() || 'Khác'
      }
      if (patch.amount !== undefined) {
        const amt = Math.round(Number(patch.amount))
        if (!Number.isFinite(amt) || amt <= 0) {
          return { success: false, errorMessage: 'Số tiền phải là số nguyên dương lớn hơn 0.' }
        }
        updateBody.amount = amt
      }
      if (patch.paymentSource !== undefined) {
        updateBody.payment_source = patch.paymentSource.trim() || 'Tiền mặt'
      }
      if (patch.notes !== undefined) {
        updateBody.notes = patch.notes?.trim() ? patch.notes.trim() : null
      }

      const { data, error } = await ready.client
        .from('cashflow_entries')
        .update(updateBody)
        .eq('id', id)
        .select(CASHFLOW_SELECT_COLUMNS)
        .single()

      if (error || !data) {
        this.logger.error('Cashflow', 'Lỗi cập nhật phiếu Thu/Chi', error)
        return {
          success: false,
          errorMessage: `Không thể cập nhật phiếu: ${error?.message ?? 'Lỗi quyền truy cập hoặc RLS'}`
        }
      }

      const updated = mapCashflowRow(data as unknown as RawCashflowRow)
      this.logger.info(
        'Cashflow',
        `Đã cập nhật phiếu ${updated.entryType}: "${updated.description}" (${updated.amount}đ).`
      )
      return { success: true, data: updated }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Cashflow', 'Ngoại lệ khi cập nhật phiếu Thu/Chi', err)
      return { success: false, errorMessage: msg }
    }
  }

  async deleteEntry(id: string): Promise<ServiceActionResult> {
    const ready = await this.ensureReady()
    if (!ready.ok) {
      return { success: false, offline: ready.offline, errorMessage: ready.errorMessage }
    }

    const currentUser = this.authService.getCurrentUser()
    if (!currentUser) {
      return { success: false, errorMessage: 'Phiên đăng nhập không hợp lệ.' }
    }

    try {
      const { data: existingRaw, error: fetchError } = await ready.client
        .from('cashflow_entries')
        .select(CASHFLOW_SELECT_COLUMNS)
        .eq('id', id)
        .single()

      if (fetchError || !existingRaw) {
        return { success: false, errorMessage: 'Không tìm thấy phiếu Thu/Chi cần xóa.' }
      }

      const existing = mapCashflowRow(existingRaw as unknown as RawCashflowRow)
      if (!canEditCashflowEntry(currentUser, existing, getVnTodayDateString())) {
        return {
          success: false,
          errorMessage:
            'Lễ tân chỉ được xóa phiếu do chính mình tạo trong hôm nay hoặc hôm qua. Các phiếu lịch sử chỉ Quản lý (Admin) mới được phép xóa.'
        }
      }

      const { error } = await ready.client.from('cashflow_entries').delete().eq('id', id)

      if (error) {
        this.logger.error('Cashflow', 'Lỗi xóa phiếu Thu/Chi', error)
        return {
          success: false,
          errorMessage: `Không thể xóa phiếu: ${error.message}`
        }
      }

      this.logger.info(
        'Cashflow',
        `Đã xóa phiếu ${existing.entryType}: "${existing.description}" (${existing.amount}đ).`
      )
      return { success: true }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      this.logger.error('Cashflow', 'Ngoại lệ khi xóa phiếu Thu/Chi', err)
      return { success: false, errorMessage: msg }
    }
  }
}
