import { addMonthsToYmd, getVnTodayDateString } from './checkin-constants'
import type { PaymentMethod } from './member-helpers'
import {
  DEFAULT_PACKAGE_PRICES,
  formatRevenueVnd,
  normalizeRevenuePackageType,
  type RevenuePaymentMethod
} from './revenue-helpers'

export const CHALLENGE_DEPOSIT_DEDUCTION = 1_000_000
export const CHALLENGE_DEDUCTION_REASON = 'Hoàn thành Challenge — trừ 1.000.000đ đã đóng'

export const PAYMENT_CONFIRMATION_DIRECTIONS = ['income', 'expense'] as const
export type PaymentConfirmationDirection = (typeof PAYMENT_CONFIRMATION_DIRECTIONS)[number]

export const PAYMENT_CONFIRMATION_SOURCES = [
  'quick_add',
  'register',
  'renew',
  'upgrade',
  'challenge_refund'
] as const
export type PaymentConfirmationSource = (typeof PAYMENT_CONFIRMATION_SOURCES)[number]

export const PAYMENT_CONFIRMATION_METHODS = [
  'transfer',
  'cash',
  'installment',
  'card',
  'vnpay_qr'
] as const
export type PaymentConfirmationMethod = (typeof PAYMENT_CONFIRMATION_METHODS)[number]

export type InstallmentFirstMethod = 'transfer' | 'cash' | 'card'

export const PAYMENT_CONFIRMATION_STATUSES = ['pending', 'confirmed', 'rejected'] as const
export type PaymentConfirmationStatus = (typeof PAYMENT_CONFIRMATION_STATUSES)[number]

export interface PaymentMethodOption {
  readonly value: PaymentConfirmationMethod
  readonly label: string
  readonly shortLabel: string
}

export const PAYMENT_METHOD_OPTIONS: readonly PaymentMethodOption[] = [
  { value: 'transfer', label: 'Chuyển khoản', shortLabel: 'Chuyển khoản' },
  { value: 'cash', label: 'Tiền mặt', shortLabel: 'Tiền mặt' },
  { value: 'installment', label: 'Trả theo đợt', shortLabel: 'Trả theo đợt' },
  { value: 'card', label: 'Quẹt thẻ', shortLabel: 'Quẹt thẻ' }
] as const

export const FIRST_INSTALLMENT_METHOD_OPTIONS: readonly {
  readonly value: InstallmentFirstMethod
  readonly label: string
}[] = [
  { value: 'transfer', label: 'Chuyển khoản' },
  { value: 'cash', label: 'Tiền mặt' },
  { value: 'card', label: 'Quẹt thẻ' }
] as const

export const REFUND_PAYMENT_METHOD_OPTIONS: readonly PaymentMethodOption[] = [
  { value: 'transfer', label: 'Chuyển khoản', shortLabel: 'Chuyển khoản' },
  { value: 'cash', label: 'Tiền mặt', shortLabel: 'Tiền mặt' }
] as const

export interface PackagePriceLookupItem {
  packageType: string
  listedPrice: number
}

export interface PaymentCollectionState {
  originalPrice: number
  applyChallengeDeposit: boolean
  discountAmount: number
  discountReason: string
  finalAmount: number
  manualFinalOverride: boolean
  paymentMethod: PaymentConfirmationMethod
  note: string
  isFreeTrial: boolean
  installmentCount: number
  installmentFirstAmount: number
  installmentFirstManual: boolean
  installmentNextDueDate: string
  installmentFirstMethod: InstallmentFirstMethod
}

export function isFreeTrialPackage(packageName?: string | null): boolean {
  if (!packageName) return false
  const norm = packageName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim()

  return (
    norm.includes('trial') ||
    norm.includes('hoc thu') ||
    norm.includes('tap thu') ||
    norm.includes('0d') ||
    norm.includes('mien phi')
  )
}

export function resolvePackageDefaultPrice(
  packageName: string,
  prices?: ReadonlyArray<PackagePriceLookupItem>
): number {
  if (!packageName || isFreeTrialPackage(packageName)) {
    return 0
  }

  const normalizedTarget = normalizeRevenuePackageType(packageName) || packageName.trim()
  const lowerTarget = packageName.trim().toLowerCase()

  if (prices && prices.length > 0) {
    const exactMatch = prices.find(
      (p) => p.packageType.trim().toLowerCase() === lowerTarget
    )
    if (exactMatch) {
      return Math.max(0, Math.round(Number(exactMatch.listedPrice) || 0))
    }

    const normMatch = prices.find(
      (p) => normalizeRevenuePackageType(p.packageType) === normalizedTarget
    )
    if (normMatch) {
      return Math.max(0, Math.round(Number(normMatch.listedPrice) || 0))
    }
  }

  const seedMatch = DEFAULT_PACKAGE_PRICES.find(
    (p) =>
      p.packageType.toLowerCase() === lowerTarget ||
      normalizeRevenuePackageType(p.packageType) === normalizedTarget
  )
  return seedMatch ? seedMatch.listedPrice : 0
}

export function calculatePaymentBreakdown(input: {
  originalPrice: number
  applyChallengeDeposit?: boolean
  customDiscountAmount?: number
  manualFinalAmount?: number | null
  isFreeTrial?: boolean
}): {
  originalPrice: number
  discountAmount: number
  finalAmount: number
} {
  const safeOriginal = Math.max(0, Math.round(Number(input.originalPrice) || 0))

  if (input.isFreeTrial) {
    return {
      originalPrice: safeOriginal,
      discountAmount: safeOriginal,
      finalAmount: 0
    }
  }

  if (input.manualFinalAmount !== null && input.manualFinalAmount !== undefined) {
    const safeFinal = Math.max(0, Math.round(Number(input.manualFinalAmount) || 0))
    const computedDiscount = Math.max(0, safeOriginal - safeFinal)
    return {
      originalPrice: safeOriginal,
      discountAmount: computedDiscount,
      finalAmount: safeFinal
    }
  }

  const rawDiscount = input.applyChallengeDeposit
    ? CHALLENGE_DEPOSIT_DEDUCTION
    : Math.max(0, Math.round(Number(input.customDiscountAmount) || 0))

  const finalAmount = Math.max(0, safeOriginal - rawDiscount)
  return {
    originalPrice: safeOriginal,
    discountAmount: rawDiscount,
    finalAmount
  }
}

export function createInitialPaymentCollectionState(
  packageName: string,
  prices?: ReadonlyArray<PackagePriceLookupItem>,
  options?: {
    applyChallengeDeposit?: boolean
    isFreeTrial?: boolean
    paymentMethod?: PaymentConfirmationMethod
    baseDateYmd?: string
  }
): PaymentCollectionState {
  const freeTrial = Boolean(options?.isFreeTrial || isFreeTrialPackage(packageName))
  const originalPrice = resolvePackageDefaultPrice(packageName, prices)
  const applyChallenge = !freeTrial && Boolean(options?.applyChallengeDeposit)
  const breakdown = calculatePaymentBreakdown({
    originalPrice,
    applyChallengeDeposit: applyChallenge,
    isFreeTrial: freeTrial
  })
  const baseDate = options?.baseDateYmd?.trim() || getVnTodayDateString()

  return {
    originalPrice: breakdown.originalPrice,
    applyChallengeDeposit: applyChallenge,
    discountAmount: breakdown.discountAmount,
    discountReason: applyChallenge ? CHALLENGE_DEDUCTION_REASON : '',
    finalAmount: breakdown.finalAmount,
    manualFinalOverride: false,
    paymentMethod: options?.paymentMethod ?? 'transfer',
    note: '',
    isFreeTrial: freeTrial,
    installmentCount: 2,
    installmentFirstAmount: Math.round(breakdown.finalAmount / 2),
    installmentFirstManual: false,
    installmentNextDueDate: addMonthsToYmd(baseDate, 1),
    installmentFirstMethod: 'transfer'
  }
}

export function recalculatePaymentForPackageChange(
  prev: PaymentCollectionState,
  nextPackageName: string,
  prices?: ReadonlyArray<PackagePriceLookupItem>
): PaymentCollectionState {
  const isPkgFreeTrial = isFreeTrialPackage(nextPackageName)
  const originalPrice = resolvePackageDefaultPrice(nextPackageName, prices)
  const effectiveFreeTrial = isPkgFreeTrial
  const applyChallenge = !effectiveFreeTrial && prev.applyChallengeDeposit

  const breakdown = calculatePaymentBreakdown({
    originalPrice,
    applyChallengeDeposit: applyChallenge,
    customDiscountAmount: prev.discountAmount,
    manualFinalAmount: null,
    isFreeTrial: effectiveFreeTrial
  })
  const safeCount = Math.max(2, Math.min(12, Math.round(Number(prev.installmentCount) || 2)))

  return {
    ...prev,
    originalPrice: breakdown.originalPrice,
    applyChallengeDeposit: applyChallenge,
    discountAmount: breakdown.discountAmount,
    discountReason: applyChallenge
      ? prev.discountReason || CHALLENGE_DEDUCTION_REASON
      : effectiveFreeTrial
        ? ''
        : prev.discountReason,
    finalAmount: breakdown.finalAmount,
    manualFinalOverride: false,
    isFreeTrial: effectiveFreeTrial,
    installmentCount: safeCount,
    installmentFirstAmount: prev.installmentFirstManual
      ? prev.installmentFirstAmount
      : Math.round(breakdown.finalAmount / safeCount)
  }
}

export function shouldCreatePendingPaymentConfirmation(input: {
  finalAmount: number
  isFreeTrial?: boolean
  packageName?: string | null
}): boolean {
  if (input.isFreeTrial || isFreeTrialPackage(input.packageName)) {
    return false
  }
  const amount = Number(input.finalAmount)
  return Number.isFinite(amount) && Math.round(amount) > 0
}

export function validatePaymentCollection(input: {
  originalPrice: number
  discountAmount: number
  finalAmount: number
  isFreeTrial?: boolean
  paymentMethod?: PaymentConfirmationMethod
  installmentCount?: number
  installmentFirstAmount?: number | null
  installmentNextDueDate?: string | null
}): { valid: boolean; error?: string } {
  if (
    !Number.isFinite(input.originalPrice) ||
    !Number.isFinite(input.discountAmount) ||
    !Number.isFinite(input.finalAmount)
  ) {
    return { valid: false, error: 'Số tiền không hợp lệ.' }
  }
  if (input.originalPrice < 0 || input.discountAmount < 0 || input.finalAmount < 0) {
    return { valid: false, error: 'Số tiền không được nhỏ hơn 0đ.' }
  }
  if (
    input.paymentMethod === 'installment' &&
    !input.isFreeTrial &&
    Math.round(input.finalAmount) > 0
  ) {
    const count = Math.round(Number(input.installmentCount) || 0)
    if (count < 2 || count > 12) {
      return { valid: false, error: 'Số đợt trả góp phải từ 2 đến 12 đợt.' }
    }
    const firstAmt = Math.round(Number(input.installmentFirstAmount) || 0)
    const totalAmt = Math.round(input.finalAmount)
    if (firstAmt <= 0 || firstAmt >= totalAmt) {
      return {
        valid: false,
        error: 'Số tiền đóng Đợt 1 phải lớn hơn 0đ và nhỏ hơn tổng học phí.'
      }
    }
    const nextDue = (input.installmentNextDueDate ?? '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDue)) {
      return { valid: false, error: 'Vui lòng chọn ngày hẹn đóng tiền đợt tiếp theo.' }
    }
  }
  return { valid: true }
}

/**
 * Validates that a VND currency input represents a strictly positive integer (> 0).
 * Used on submit handlers for inputs configured with min={0} step={1}.
 */
export function validatePositiveVndAmount(
  raw: number | string,
  errorMessage = 'Số tiền thực thu phải lớn hơn 0 đ'
): { valid: true; amount: number } | { valid: false; error: string } {
  const cleaned = typeof raw === 'string' ? raw.trim() : raw
  if (cleaned === '' || cleaned === null || cleaned === undefined) {
    return { valid: false, error: errorMessage }
  }
  const num = Number(cleaned)
  if (!Number.isFinite(num)) {
    return { valid: false, error: errorMessage }
  }
  const rounded = Math.round(num)
  if (rounded <= 0) {
    return { valid: false, error: errorMessage }
  }
  return { valid: true, amount: rounded }
}

export function getPaymentMethodLabel(method: PaymentConfirmationMethod | string): string {
  const found = PAYMENT_METHOD_OPTIONS.find((m) => m.value === method)
  if (found) return found.label
  if (method === 'installment' || method === 'Trả theo đợt') return 'Trả theo đợt'
  if (method === 'Tiền mặt') return 'Tiền mặt'
  if (method === 'Chuyển khoản' || method === 'Chuyển khoản QR') return 'Chuyển khoản'
  if (method === 'vnpay_qr' || method === 'VNPAY-QR') return 'VNPAY-QR'
  if (method === 'Quẹt thẻ') return 'Quẹt thẻ'
  return 'Chuyển khoản'
}

export function mapPaymentMethodToRevenue(
  method: PaymentConfirmationMethod,
  firstMethod?: InstallmentFirstMethod | null
): RevenuePaymentMethod {
  const effective = method === 'installment' ? (firstMethod ?? 'transfer') : method
  if (effective === 'cash') return 'Tiền mặt'
  if (effective === 'transfer' || effective === 'vnpay_qr') return 'Chuyển khoản'
  return 'Khác'
}

export function mapPaymentMethodToCashflow(
  method: PaymentConfirmationMethod,
  firstMethod?: InstallmentFirstMethod | null
): string {
  const effective = method === 'installment' ? (firstMethod ?? 'transfer') : method
  if (effective === 'cash') return 'Tiền mặt'
  if (effective === 'transfer' || effective === 'vnpay_qr') return 'Chuyển khoản'
  return 'Khác'
}

export function mapPaymentMethodToPackageNote(method: PaymentConfirmationMethod): PaymentMethod {
  if (method === 'installment') return 'Trả theo đợt'
  if (method === 'cash') return 'Tiền mặt'
  if (method === 'transfer' || method === 'vnpay_qr') return 'Chuyển khoản QR'
  return 'Khác'
}

export function getSourceActionLabel(sourceAction: PaymentConfirmationSource): string {
  switch (sourceAction) {
    case 'quick_add':
      return 'Thêm nhanh Check-in'
    case 'register':
      return 'Đăng ký mới'
    case 'renew':
      return 'Gia hạn'
    case 'upgrade':
      return 'Nâng cấp gói'
    case 'challenge_refund':
      return 'Hoàn cọc Challenge'
  }
}

export function getCashflowActionLabel(sourceAction: PaymentConfirmationSource): string {
  switch (sourceAction) {
    case 'renew':
      return 'Gia hạn'
    case 'upgrade':
      return 'Nâng cấp'
    case 'challenge_refund':
      return 'Hoàn cọc Challenge'
    case 'quick_add':
    case 'register':
      return 'Đăng ký mới'
  }
}

export function buildCashflowIncomeDescription(
  memberName: string,
  packageName: string,
  sourceAction: PaymentConfirmationSource
): string {
  const action = getCashflowActionLabel(sourceAction)
  return `[Thu học phí] ${memberName.trim()} - ${packageName.trim()} (${action})`
}

export function buildCashflowRefundDescription(
  memberName: string,
  packageName: string
): string {
  return `[Hoàn cọc Challenge] ${memberName.trim()} - ${packageName.trim()}`
}

export function buildBankDetailsSummary(
  bankName?: string | null,
  bankAccount?: string | null,
  bankAccountHolder?: string | null
): string | null {
  const parts = [bankName?.trim(), bankAccount?.trim(), bankAccountHolder?.trim()].filter(
    (part): part is string => Boolean(part)
  )
  return parts.length > 0 ? parts.join(' · ') : null
}

export function buildPaymentSubmittedToastTitle(amount: number): string {
  return `Đã lưu học viên & gửi yêu cầu xác nhận thu ${formatRevenueVnd(amount)} sang mục Doanh thu`
}

export function buildRefundSubmittedToastTitle(amount: number): string {
  return `Đã gửi yêu cầu hoàn cọc ${formatRevenueVnd(amount)} sang mục Doanh thu`
}
