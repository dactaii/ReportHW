import {
  buildFallbackPackagePriceRecords,
  inferPackageCategory
} from '@shared/package-catalog-helpers'
import { isAdminRole } from '@shared/rbac'
import type {
  CreatePackageCatalogPayload,
  PackageCatalogCategory,
  PackagePriceHistoryAction,
  PackagePriceHistoryRecord,
  PackagePriceRecord,
  ServiceActionResult,
  TogglePackageActivePayload,
  UpdatePackageCatalogPayload
} from '@shared/types'
import type { RollingLogger } from '../logger'
import { checkInternetConnectivity } from '../network'
import type { SupabaseAuthService } from './auth-service'
import type { SupabaseClientManager } from './client-manager'

export interface RawCatalogPriceRow {
  id: string
  package_type: string
  service_type?: string | null
  listed_price: number | string
  total_sessions: number | null
  default_duration_days: number | null
  is_active: boolean
  display_order: number
  category?: string | null
  is_unlimited?: boolean | null
  notes?: string | null
  updated_at?: string | null
}

interface RawCatalogHistoryRow {
  id: string
  package_id: string | null
  package_name: string
  old_price: number | string | null
  new_price: number | string | null
  action: string
  reason: string | null
  changed_by: string | null
  changed_by_name: string
  changed_at: string
}

function toInt(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0
  const n = Number(v)
  return Number.isFinite(n) ? Math.round(n) : 0
}

function normalizeCategory(raw: string | null | undefined, packageType: string): PackageCatalogCategory {
  if (raw === 'trial' || raw === 'challenge' || raw === 'official') {
    return raw
  }
  return inferPackageCategory(packageType)
}

export function mapCatalogPriceRow(row: RawCatalogPriceRow): PackagePriceRecord {
  const packageType = String(row.package_type)
  const category = normalizeCategory(row.category, packageType)
  const totalSessions = row.total_sessions !== null && row.total_sessions !== undefined
    ? Number(row.total_sessions)
    : null
  const isUnlimited =
    row.is_unlimited !== null && row.is_unlimited !== undefined
      ? Boolean(row.is_unlimited)
      : totalSessions === null && category !== 'trial' && category !== 'challenge'

  return {
    id: String(row.id),
    packageType,
    serviceType: String(row.service_type || 'MEMBER'),
    listedPrice: toInt(row.listed_price),
    totalSessions: isUnlimited ? null : totalSessions,
    defaultDurationDays:
      row.default_duration_days !== null && row.default_duration_days !== undefined
        ? Number(row.default_duration_days)
        : null,
    isActive: row.is_active !== false,
    displayOrder: Number(row.display_order) || 0,
    category,
    isUnlimited,
    notes: row.notes ? String(row.notes) : null,
    updatedAt: String(row.updated_at ?? new Date().toISOString())
  }
}

function mapHistoryRow(row: RawCatalogHistoryRow): PackagePriceHistoryRecord {
  const action: PackagePriceHistoryAction =
    row.action === 'create' ||
    row.action === 'update_price' ||
    row.action === 'update_info' ||
    row.action === 'archive' ||
    row.action === 'restore'
      ? row.action
      : 'update_price'
  return {
    id: String(row.id),
    packageId: row.package_id ? String(row.package_id) : null,
    packageName: String(row.package_name),
    oldPrice: row.old_price !== null && row.old_price !== undefined ? toInt(row.old_price) : null,
    newPrice: row.new_price !== null && row.new_price !== undefined ? toInt(row.new_price) : null,
    action,
    reason: row.reason ? String(row.reason) : null,
    changedBy: row.changed_by ? String(row.changed_by) : null,
    changedByName: String(row.changed_by_name || 'Quản lý'),
    changedAt: String(row.changed_at ?? new Date().toISOString())
  }
}

export class PackageCatalogService {
  private readonly clientManager: SupabaseClientManager
  private readonly authService: SupabaseAuthService
  private readonly logger: RollingLogger
  private readonly checkOnline: () => Promise<{ online: boolean; errorMessage?: string }>

  constructor(options: {
    clientManager: SupabaseClientManager
    authService: SupabaseAuthService
    logger: RollingLogger
    checkOnline?: () => Promise<{ online: boolean; errorMessage?: string }>
  }) {
    this.clientManager = options.clientManager
    this.authService = options.authService
    this.logger = options.logger
    this.checkOnline =
      options.checkOnline ?? (() => checkInternetConnectivity({ timeoutMs: 2500 }))
  }

  private async ensureAdminOnline(): Promise<
    | {
        ok: true
        user: NonNullable<ReturnType<SupabaseAuthService['getCurrentUser']>>
        client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>
      }
    | { ok: false; offline?: boolean; errorMessage: string }
  > {
    const user = this.authService.getCurrentUser()
    if (!user) {
      return { ok: false, errorMessage: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' }
    }
    if (!isAdminRole(user.role)) {
      return {
        ok: false,
        errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền chỉnh sửa bảng giá & gói tập.'
      }
    }
    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return { ok: false, errorMessage: 'Chưa cấu hình máy chủ Supabase.' }
    }
    const net = await this.checkOnline()
    if (!net.online) {
      return {
        ok: false,
        offline: true,
        errorMessage: net.errorMessage ?? 'Không có kết nối Internet.'
      }
    }
    return { ok: true, user, client }
  }

  private async appendPriceHistory(
    client: NonNullable<ReturnType<SupabaseClientManager['getClientOrNull']>>,
    user: NonNullable<ReturnType<SupabaseAuthService['getCurrentUser']>>,
    entry: {
      packageId: string | null
      packageName: string
      oldPrice: number | null
      newPrice: number | null
      action: PackagePriceHistoryAction
      reason?: string | null
    }
  ): Promise<void> {
    try {
      const { error } = await client.from('package_price_history').insert({
        package_id: entry.packageId,
        package_name: entry.packageName,
        old_price: entry.oldPrice,
        new_price: entry.newPrice,
        action: entry.action,
        reason: entry.reason?.trim() || null,
        changed_by: user.id,
        changed_by_name: user.fullName || user.email || 'Quản lý'
      })
      if (error) {
        this.logger.warn(
          'PackageCatalog',
          `Không thể ghi lịch sử điều chỉnh giá (${entry.packageName}): ${error.message}`
        )
      }
    } catch (err) {
      this.logger.warn(
        'PackageCatalog',
        `Lỗi ghi lịch sử điều chỉnh giá: ${err instanceof Error ? err.message : String(err)}`
      )
    }
  }

  async listPackages(params?: {
    includeInactive?: boolean
  }): Promise<ServiceActionResult<PackagePriceRecord[]>> {
    const user = this.authService.getCurrentUser()
    if (!user) {
      return { success: false, errorMessage: 'Vui lòng đăng nhập để xem bảng giá.' }
    }

    const includeInactive = Boolean(params?.includeInactive)
    if (includeInactive && !isAdminRole(user.role)) {
      return {
        success: false,
        errorMessage: 'Chỉ tài khoản Quản lý (Admin) mới có quyền xem các gói đã ẩn.'
      }
    }

    const client = this.clientManager.getClientOrNull()
    if (!client) {
      return { success: true, data: buildFallbackPackagePriceRecords() }
    }

    try {
      let query = client
        .from('package_prices')
        .select('*')
        .order('display_order', { ascending: true })

      if (!includeInactive) {
        query = query.eq('is_active', true)
      }

      const { data, error } = await query
      if (error || !data || data.length === 0) {
        if (error) {
          this.logger.warn(
            'PackageCatalog',
            `Dùng bảng giá mặc định do chưa đọc được package_prices: ${error.message}`
          )
        }
        return { success: true, data: buildFallbackPackagePriceRecords() }
      }

      return {
        success: true,
        data: (data as RawCatalogPriceRow[]).map(mapCatalogPriceRow)
      }
    } catch {
      return { success: true, data: buildFallbackPackagePriceRecords() }
    }
  }

  async createPackageAdmin(
    payload: CreatePackageCatalogPayload
  ): Promise<ServiceActionResult<PackagePriceRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { user, client } = guard

    const packageType = payload.packageType.trim()
    if (!packageType) {
      return { success: false, errorMessage: 'Vui lòng nhập Tên gói tập.' }
    }

    const listedPrice = Math.round(Number(payload.listedPrice))
    if (!Number.isFinite(listedPrice) || listedPrice < 0) {
      return { success: false, errorMessage: 'Giá niêm yết không hợp lệ (phải >= 0).' }
    }

    const category: PackageCatalogCategory =
      payload.category === 'trial' || payload.category === 'challenge'
        ? payload.category
        : 'official'
    const isUnlimited = Boolean(payload.isUnlimited)
    const totalSessions = isUnlimited
      ? null
      : payload.totalSessions !== null && payload.totalSessions !== undefined
        ? Math.max(1, Math.round(Number(payload.totalSessions)))
        : null
    const defaultDurationDays =
      payload.defaultDurationDays !== null && payload.defaultDurationDays !== undefined
        ? Math.max(1, Math.round(Number(payload.defaultDurationDays)))
        : null

    try {
      const { data: existingRows } = await client
        .from('package_prices')
        .select('id, package_type, display_order')
        .order('display_order', { ascending: false })

      const duplicate = (existingRows ?? []).find(
        (r) => String(r.package_type).trim().toLowerCase() === packageType.toLowerCase()
      )
      if (duplicate) {
        return {
          success: false,
          errorMessage: `Gói "${packageType}" đã tồn tại. Hãy chỉnh sửa hoặc mở bán lại gói hiện có.`
        }
      }

      const maxOrder = Math.max(
        0,
        ...(existingRows ?? []).map((r) => Number(r.display_order) || 0)
      )

      const { data, error } = await client
        .from('package_prices')
        .insert({
          package_type: packageType,
          service_type: 'MEMBER',
          listed_price: listedPrice,
          total_sessions: totalSessions,
          default_duration_days: defaultDurationDays,
          is_active: true,
          display_order: maxOrder + 1,
          category,
          is_unlimited: isUnlimited,
          notes: payload.notes?.trim() || null
        })
        .select('*')
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: `Không thể thêm gói tập mới: ${error?.message ?? 'unknown'}`
        }
      }

      const created = mapCatalogPriceRow(data as RawCatalogPriceRow)
      await this.appendPriceHistory(client, user, {
        packageId: created.id,
        packageName: created.packageType,
        oldPrice: null,
        newPrice: created.listedPrice,
        action: 'create',
        reason: payload.reason?.trim() || payload.notes?.trim() || 'Thêm gói tập mới'
      })

      this.logger.info(
        'PackageCatalog',
        `Admin ${user.fullName} đã tạo gói mới "${created.packageType}" (${created.listedPrice.toLocaleString('vi-VN')} ₫).`
      )
      return { success: true, data: created }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  /**
   * Snapshot-isolated update: strictly modifies ONLY `package_prices` row for FUTURE sales.
   * NEVER mutates existing member_packages, revenue_orders, payment_confirmations, or cashflow_entries.
   */
  async updatePackageAdmin(
    payload: UpdatePackageCatalogPayload
  ): Promise<ServiceActionResult<PackagePriceRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { user, client } = guard

    const listedPrice = Math.round(Number(payload.listedPrice))
    if (!Number.isFinite(listedPrice) || listedPrice < 0) {
      return { success: false, errorMessage: 'Giá niêm yết phải là số nguyên >= 0.' }
    }

    try {
      const { data: prevRaw, error: prevErr } = await client
        .from('package_prices')
        .select('*')
        .eq('id', payload.id)
        .single()

      if (prevErr || !prevRaw) {
        return {
          success: false,
          errorMessage: `Không tìm thấy gói cần cập nhật: ${prevErr?.message ?? 'unknown'}`
        }
      }
      const prev = mapCatalogPriceRow(prevRaw as RawCatalogPriceRow)

      const nextType = payload.packageType?.trim() || prev.packageType
      const nextCategory = payload.category ?? prev.category ?? inferPackageCategory(nextType)
      const nextUnlimited =
        payload.isUnlimited !== undefined ? Boolean(payload.isUnlimited) : Boolean(prev.isUnlimited)
      const nextSessions = nextUnlimited
        ? null
        : payload.totalSessions !== null && payload.totalSessions !== undefined
          ? Math.max(1, Math.round(Number(payload.totalSessions)))
          : null
      const nextDays =
        payload.defaultDurationDays !== null && payload.defaultDurationDays !== undefined
          ? Math.max(1, Math.round(Number(payload.defaultDurationDays)))
          : null

      const { data, error } = await client
        .from('package_prices')
        .update({
          package_type: nextType,
          category: nextCategory,
          listed_price: listedPrice,
          is_unlimited: nextUnlimited,
          total_sessions: nextSessions,
          default_duration_days: nextDays,
          notes: payload.notes !== undefined ? payload.notes?.trim() || null : prev.notes ?? null
        })
        .eq('id', payload.id)
        .select('*')
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: `Không thể cập nhật bảng giá: ${error?.message ?? 'unknown'}`
        }
      }

      const updated = mapCatalogPriceRow(data as RawCatalogPriceRow)
      const action: PackagePriceHistoryAction =
        prev.listedPrice !== updated.listedPrice ? 'update_price' : 'update_info'

      await this.appendPriceHistory(client, user, {
        packageId: updated.id,
        packageName: updated.packageType,
        oldPrice: prev.listedPrice,
        newPrice: updated.listedPrice,
        action,
        reason: payload.reason?.trim() || (action === 'update_price' ? 'Điều chỉnh giá niêm yết' : 'Cập nhật thông tin gói')
      })

      this.logger.info(
        'PackageCatalog',
        `Admin ${user.fullName} đã cập nhật gói "${updated.packageType}": ${prev.listedPrice.toLocaleString('vi-VN')} ₫ → ${updated.listedPrice.toLocaleString('vi-VN')} ₫.`
      )
      return { success: true, data: updated }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  /**
   * Soft-archive / restore (`is_active`). Never deletes records so historical members & revenue remain intact.
   */
  async togglePackageActiveAdmin(
    payload: TogglePackageActivePayload
  ): Promise<ServiceActionResult<PackagePriceRecord>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { user, client } = guard

    try {
      const { data: prevRaw, error: prevErr } = await client
        .from('package_prices')
        .select('*')
        .eq('id', payload.id)
        .single()

      if (prevErr || !prevRaw) {
        return {
          success: false,
          errorMessage: `Không tìm thấy gói cần thay đổi trạng thái: ${prevErr?.message ?? 'unknown'}`
        }
      }
      const prev = mapCatalogPriceRow(prevRaw as RawCatalogPriceRow)

      const { data, error } = await client
        .from('package_prices')
        .update({ is_active: Boolean(payload.isActive) })
        .eq('id', payload.id)
        .select('*')
        .single()

      if (error || !data) {
        return {
          success: false,
          errorMessage: `Không thể đổi trạng thái gói: ${error?.message ?? 'unknown'}`
        }
      }

      const updated = mapCatalogPriceRow(data as RawCatalogPriceRow)
      const action: PackagePriceHistoryAction = updated.isActive ? 'restore' : 'archive'

      await this.appendPriceHistory(client, user, {
        packageId: updated.id,
        packageName: updated.packageType,
        oldPrice: prev.listedPrice,
        newPrice: updated.listedPrice,
        action,
        reason:
          payload.reason?.trim() ||
          (updated.isActive ? 'Mở bán lại gói tập' : 'Ẩn gói (Ngừng bán mới)')
      })

      this.logger.info(
        'PackageCatalog',
        `Admin ${user.fullName} đã ${updated.isActive ? 'mở bán lại' : 'ẩn'} gói "${updated.packageType}".`
      )
      return { success: true, data: updated }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }

  async listPriceHistory(limit = 100): Promise<ServiceActionResult<PackagePriceHistoryRecord[]>> {
    const guard = await this.ensureAdminOnline()
    if (!guard.ok) {
      return { success: false, offline: guard.offline, errorMessage: guard.errorMessage }
    }
    const { client } = guard

    try {
      const { data, error } = await client
        .from('package_price_history')
        .select('*')
        .order('changed_at', { ascending: false })
        .limit(Math.max(1, Math.min(300, limit)))

      if (error) {
        return {
          success: false,
          errorMessage: `Chưa đọc được lịch sử điều chỉnh giá: ${error.message}`
        }
      }

      return {
        success: true,
        data: ((data ?? []) as RawCatalogHistoryRow[]).map(mapHistoryRow)
      }
    } catch (err) {
      return {
        success: false,
        errorMessage: err instanceof Error ? err.message : String(err)
      }
    }
  }
}
