import { addDaysToYmd, getVnTodayDateString } from './checkin-constants'
import type { ModuleId, UserRole } from './types'

export const ADMIN_ONLY_MODULES: readonly ModuleId[] = [
  'admin-attendance',
  'admin-revenue'
] as const

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'admin'
}

export function canAccessModule(role: UserRole | null | undefined, moduleId: ModuleId): boolean {
  if (ADMIN_ONLY_MODULES.includes(moduleId)) {
    return role === 'admin'
  }
  return true
}

export function canAccessRoute(
  role: UserRole | null | undefined,
  routeId: ModuleId | 'payroll-attendance'
): boolean {
  if (routeId === 'payroll-attendance') {
    return role === 'admin'
  }
  return canAccessModule(role, routeId)
}

export function canAccessPayroll(role: UserRole | null | undefined): boolean {
  return role === 'admin'
}

export function resolveSafeModule(
  role: UserRole | null | undefined,
  requested: ModuleId,
  fallback: ModuleId = 'checkin-schedule'
): ModuleId {
  if (canAccessModule(role, requested)) {
    return requested
  }
  return canAccessModule(role, fallback) ? fallback : 'ads-report'
}

export function canViewSensitiveSettings(role: UserRole | null | undefined): boolean {
  return role === 'admin'
}

export function canImportLegacyCsv(role: UserRole | null | undefined): boolean {
  return role === 'admin'
}

export function canDeleteMembersOrPackages(role: UserRole | null | undefined): boolean {
  return role === 'admin'
}

export function canEditPackageAdmin(role: UserRole | null | undefined): boolean {
  return role === 'admin'
}

export function canImportCashflowCsv(role: UserRole | null | undefined): boolean {
  return role === 'admin'
}

export function canSubmitPaymentConfirmation(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'receptionist'
}

export function canManagePaymentConfirmations(role: UserRole | null | undefined): boolean {
  return role === 'admin'
}

export function canManageInventoryCatalog(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'receptionist'
}

export function canImportInventoryCsv(role: UserRole | null | undefined): boolean {
  return role === 'admin' || role === 'receptionist'
}

/**
 * RBAC check for editing/deleting an inventory record (v1.6.1):
 * All active authenticated users (admin and receptionist) have full unrestricted access
 * to all operations inside "Kiểm kê nước".
 */
export function canEditInventoryRecord(
  user: { id: string; role: UserRole } | null | undefined,
  _record?: { createdBy: string | null; recordDate: string; txType?: string },
  _todayUtc7?: string
): boolean {
  if (!user) return false
  return user.role === 'admin' || user.role === 'receptionist'
}

/**
 * RBAC check for editing/deleting a cashflow entry:
 * - Admin can edit/delete any row.
 * - Receptionist can only edit/delete rows they personally created whose entryDate is today or yesterday (UTC+7).
 */
export function canEditCashflowEntry(
  user: { id: string; role: UserRole } | null | undefined,
  entry: { createdBy: string | null; entryDate: string },
  todayUtc7: string = getVnTodayDateString()
): boolean {
  if (!user) return false
  if (user.role === 'admin') return true
  if (!entry.createdBy || entry.createdBy !== user.id) return false
  const yesterdayUtc7 = addDaysToYmd(todayUtc7, -1)
  return entry.entryDate >= yesterdayUtc7
}

export function getRoleDisplayName(role?: UserRole | null): string {
  return role === 'admin' ? 'Quản lý' : 'Lễ tân'
}
