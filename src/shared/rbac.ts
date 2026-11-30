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

export function getRoleDisplayName(role?: UserRole | null): string {
  return role === 'admin' ? 'Quản lý' : 'Lễ tân'
}
