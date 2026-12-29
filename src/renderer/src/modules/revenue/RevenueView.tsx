import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Tag,
  Upload
} from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
import { formatYearMonth } from '@shared/payroll-helpers'
import {
  formatRevenueVnd,
  isInstallmentPaymentPlan,
  summarizeOrderInstallments
} from '@shared/revenue-helpers'
import type {
  CollectInstallmentPayload,
  ConfirmPaymentRequestPayload,
  CreateRefundVoucherPayload,
  CreateRevenueOrderPayload,
  MarkRefundPaidPayload,
  PaymentConfirmationRecord,
  RefundVoucherRecord,
  RejectPaymentRequestPayload,
  RevenueExportScope,
  RevenueOrderRecord,
  RevenueOverviewResult,
  SupabaseConnectionStatus,
  UpdateRefundVoucherPayload,
  UpdateRevenueOrderPayload,
  UpsertRevenueFunnelPayload
} from '@shared/types'
import { ConfirmActionModal } from '@renderer/components/ConfirmActionModal'
import { PackageCatalogModal } from '@renderer/modules/members/PackageCatalogModal'
import { ConfirmPaymentModal } from './ConfirmPaymentModal'
import { ConfirmRefundPayoutModal } from './ConfirmRefundPayoutModal'
import { InstallmentsTab } from './InstallmentsTab'
import { PaymentConfirmationsPanel } from './PaymentConfirmationsPanel'
import { RefundVoucherModal } from './RefundVoucherModal'
import { RefundVouchersTab } from './RefundVouchersTab'
import { RejectPaymentModal } from './RejectPaymentModal'
import { RevenueCsvImportModal } from './RevenueCsvImportModal'
import { RevenueDashboardTab } from './RevenueDashboardTab'
import { RevenueOrderModal } from './RevenueOrderModal'
import { RevenueOrdersTab } from './RevenueOrdersTab'

type RevenueSubTab = 'pending' | 'dashboard' | 'installments' | 'orders' | 'refunds'

export function RevenueView({
  supabaseStatus,
  focusPendingPulse = 0,
  onPendingCountChange,
  onNotify
}: {
  supabaseStatus: SupabaseConnectionStatus
  focusPendingPulse?: number
  onPendingCountChange?: (count: number) => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()
  const [initYear, initMonth] = todayStr.split('-').map(Number)

  const [year, setYear] = useState(initYear)
  const [month, setMonth] = useState(initMonth)
  const [activeTab, setActiveTab] = useState<RevenueSubTab>('dashboard')

  const yearMonth = useMemo(() => formatYearMonth(year, month), [year, month])
  const isCurrentMonth = year === initYear && month === initMonth

  const [overview, setOverview] = useState<RevenueOverviewResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [realtimePulse, setRealtimePulse] = useState(0)

  // Jump-filter presets
  const [refundsInitialStatus, setRefundsInitialStatus] = useState<'all' | 'Chờ chi' | 'Đã chi'>(
    'all'
  )
  const [refundsTabKey, setRefundsTabKey] = useState(0)

  // Modals
  const [orderModal, setOrderModal] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    order: RevenueOrderRecord | null
  }>({ open: false, mode: 'create', order: null })

  const [voucherModal, setVoucherModal] = useState<{
    open: boolean
    mode: 'create' | 'edit'
    voucher: RefundVoucherRecord | null
  }>({ open: false, mode: 'create', voucher: null })

  const [confirmPayoutVoucher, setConfirmPayoutVoucher] = useState<RefundVoucherRecord | null>(null)
  const [confirmDeleteOrderTarget, setConfirmDeleteOrderTarget] =
    useState<RevenueOrderRecord | null>(null)
  const [confirmDeleteVoucherTarget, setConfirmDeleteVoucherTarget] =
    useState<RefundVoucherRecord | null>(null)
  const [priceModalOpen, setPriceModalOpen] = useState(false)
  const [csvImportOpen, setCsvImportOpen] = useState(false)

  // Pending payment confirmations queue (v1.8.5)
  const [confirmations, setConfirmations] = useState<PaymentConfirmationRecord[]>([])
  const [loadingConfirmations, setLoadingConfirmations] = useState(false)
  const [confirmPaymentTarget, setConfirmPaymentTarget] =
    useState<PaymentConfirmationRecord | null>(null)
  const [rejectPaymentTarget, setRejectPaymentTarget] =
    useState<PaymentConfirmationRecord | null>(null)

  // Subscribe to Admin-Only revenue & payment confirmation realtime updates
  useEffect(() => {
    const offRev = window.hwApi.onRevenueRealtimeUpdate(() => {
      setRealtimePulse((p) => p + 1)
    })
    const offPay = window.hwApi.onPaymentConfirmationRealtimeUpdate(() => {
      setRealtimePulse((p) => p + 1)
    })
    return () => {
      offRev()
      offPay()
    }
  }, [])

  useEffect(() => {
    if (focusPendingPulse > 0) {
      setActiveTab('pending')
    }
  }, [focusPendingPulse])

  const fetchConfirmations = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingConfirmations(true)
      try {
        const res = await window.hwApi.listPaymentConfirmations({ status: 'all', limit: 300 })
        if (res.success && res.data) {
          setConfirmations(res.data)
          const pending = res.data.filter((r) => r.status === 'pending').length
          onPendingCountChange?.(pending)
        }
      } finally {
        if (!silent) setLoadingConfirmations(false)
      }
    },
    [onPendingCountChange]
  )

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await window.hwApi.getRevenueOverview({ yearMonth })
        if (res.success && res.data) {
          setOverview(res.data)
        } else if (!silent) {
          onNotify('error', 'Không thể tải dữ liệu Doanh thu', res.errorMessage)
        }
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [onNotify, yearMonth]
  )

  useEffect(() => {
    void fetchOverview(false)
    void fetchConfirmations(false)
  }, [fetchOverview, fetchConfirmations])

  useEffect(() => {
    if (realtimePulse > 0) {
      void fetchOverview(true)
      void fetchConfirmations(true)
    }
  }, [fetchOverview, fetchConfirmations, realtimePulse])

  const handlePrevMonth = (): void => {
    if (month === 1) {
      setYear((y) => y - 1)
      setMonth(12)
    } else {
      setMonth((m) => m - 1)
    }
  }

  const handleNextMonth = (): void => {
    if (month === 12) {
      setYear((y) => y + 1)
      setMonth(1)
    } else {
      setMonth((m) => m + 1)
    }
  }

  const handleGoCurrentMonth = (): void => {
    setYear(initYear)
    setMonth(initMonth)
  }

  const handleSelectYearMonth = (ym: string): void => {
    const [y, m] = ym.split('-').map(Number)
    if (y && m) {
      setYear(y)
      setMonth(m)
    }
  }

  const handleCreateOrder = async (payload: CreateRevenueOrderPayload): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.createRevenueOrder(payload)
      if (res.success && res.data) {
        onNotify(
          'success',
          `Đã ghi nhận đơn ${res.data.order.memberCode} — ${res.data.order.memberName}`,
          res.data.createdVoucher
            ? `Đã tự động tạo phiếu hoàn tiền ${res.data.createdVoucher.voucherCode}.`
            : undefined
        )
        setOrderModal({ open: false, mode: 'create', order: null })
        await fetchOverview(true)
      } else {
        onNotify('error', 'Không thể tạo đơn doanh thu', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateOrder = async (
    id: string,
    patch: UpdateRevenueOrderPayload
  ): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.updateRevenueOrder(id, patch)
      if (res.success && res.data) {
        onNotify(
          'success',
          `Đã cập nhật đơn ${res.data.order.memberCode}`,
          res.data.createdVoucher
            ? `Đã tự động tạo phiếu hoàn tiền ${res.data.createdVoucher.voucherCode}.`
            : undefined
        )
        setOrderModal({ open: false, mode: 'create', order: null })
        await fetchOverview(true)
      } else {
        onNotify('error', 'Không thể cập nhật đơn doanh thu', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDeleteOrder = async (): Promise<void> => {
    const order = confirmDeleteOrderTarget
    if (!order) return
    setSaving(true)
    try {
      const res = await window.hwApi.deleteRevenueOrder(order.id)
      if (res.success) {
        onNotify('success', `Đã xóa đơn ${order.memberCode}`)
        setConfirmDeleteOrderTarget(null)
        await fetchOverview(true)
      } else {
        onNotify('error', 'Xóa đơn thất bại', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleMarkInstallment2Paid = async (
    order: RevenueOrderRecord,
    paidDate: string
  ): Promise<void> => {
    const res = await window.hwApi.markInstallment2Paid({ orderId: order.id, paidDate })
    if (res.success) {
      onNotify('success', `Đã xác nhận thu đợt tiếp theo cho ${order.memberName} (${order.memberCode})`)
      await fetchOverview(true)
    } else {
      onNotify('error', 'Không thể xác nhận thu đợt', res.errorMessage)
    }
  }

  const handleCollectInstallment = async (payload: CollectInstallmentPayload): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.collectOrderInstallment(payload)
      if (res.success && res.data) {
        onNotify(
          'success',
          `Đã thu Đợt ${payload.installmentIndex} cho ${res.data.memberName} (${res.data.memberCode})`,
          payload.syncToCashflow !== false
            ? 'Đã tự động ghi phiếu Thu vào sổ Chi và thu.'
            : undefined
        )
        await fetchOverview(true)
      } else {
        onNotify('error', 'Không thể xác nhận thu đợt', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleCreateVoucher = async (payload: CreateRefundVoucherPayload): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.createRefundVoucher(payload)
      if (res.success && res.data) {
        onNotify('success', `Đã tạo phiếu chi ${res.data.voucherCode}`)
        setVoucherModal({ open: false, mode: 'create', voucher: null })
        await fetchOverview(true)
      } else {
        onNotify('error', 'Không thể tạo phiếu hoàn tiền', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleUpdateVoucher = async (
    id: string,
    patch: UpdateRefundVoucherPayload
  ): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.updateRefundVoucher(id, patch)
      if (res.success && res.data) {
        onNotify('success', `Đã cập nhật phiếu ${res.data.voucherCode}`)
        setVoucherModal({ open: false, mode: 'create', voucher: null })
        await fetchOverview(true)
      } else {
        onNotify('error', 'Không thể cập nhật phiếu hoàn tiền', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmDeleteVoucher = async (): Promise<void> => {
    const voucher = confirmDeleteVoucherTarget
    if (!voucher) return
    setSaving(true)
    try {
      const res = await window.hwApi.deleteRefundVoucher(voucher.id)
      if (res.success) {
        onNotify('success', `Đã xóa phiếu ${voucher.voucherCode}`)
        setConfirmDeleteVoucherTarget(null)
        await fetchOverview(true)
      } else {
        onNotify('error', 'Xóa phiếu thất bại', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleConfirmPayout = async (payload: MarkRefundPaidPayload): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.markRefundPaid(payload)
      if (res.success && res.data) {
        onNotify(
          'success',
          `Đã xác nhận chi hoàn tiền ${res.data.voucherCode}`,
          payload.syncToCashflow ? 'Đã tự động đồng bộ phiếu Chi sang Sổ Chi và thu.' : undefined
        )
        setConfirmPayoutVoucher(null)
        await fetchOverview(true)
      } else {
        onNotify('error', 'Xác nhận hoàn tiền thất bại', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleSaveFunnel = async (payload: UpsertRevenueFunnelPayload): Promise<void> => {
    const res = await window.hwApi.upsertRevenueFunnelStats(payload)
    if (res.success) {
      onNotify('success', 'Đã cập nhật chỉ số Phễu chuyển đổi')
      await fetchOverview(true)
    } else {
      onNotify('error', 'Lưu chỉ số phễu thất bại', res.errorMessage)
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    const scope: RevenueExportScope =
      activeTab === 'dashboard'
        ? 'monthly_summary'
        : activeTab === 'orders'
          ? 'orders'
          : 'refunds'
    const res = await window.hwApi.exportRevenueCsv({ yearMonth, scope })
    if (res.canceled) return
    if (res.success) {
      onNotify('success', `Đã xuất ${res.exportedCount ?? 0} dòng ra CSV`, res.filePath)
    } else {
      onNotify('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const handleConfirmPaymentRequest = async (
    payload: ConfirmPaymentRequestPayload
  ): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.confirmPaymentRequest(payload)
      if (res.success && res.data) {
        const isExpense =
          res.data.direction === 'expense' || res.data.sourceAction === 'challenge_refund'
        onNotify(
          'success',
          isExpense
            ? `Đã xác nhận chi hoàn cọc ${formatRevenueVnd(res.data.finalAmount)} — tự động ghi Doanh thu & Phiếu chi Chi và thu`
            : `Đã xác nhận thu ${formatRevenueVnd(res.data.finalAmount)} — tự động tạo phiếu thu ở Doanh thu & Chi và thu`,
          `${res.data.memberName} · ${res.data.packageName}`
        )
        setConfirmPaymentTarget(null)
        await Promise.all([fetchOverview(true), fetchConfirmations(true)])
      } else {
        onNotify('error', 'Xác nhận thu/chi tiền thất bại', res.errorMessage)
        await fetchConfirmations(true)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleRejectPaymentRequest = async (
    payload: RejectPaymentRequestPayload
  ): Promise<void> => {
    setSaving(true)
    try {
      const res = await window.hwApi.rejectPaymentRequest(payload)
      if (res.success && res.data) {
        const isExpense =
          res.data.direction === 'expense' || res.data.sourceAction === 'challenge_refund'
        onNotify(
          'info',
          isExpense
            ? `Đã từ chối yêu cầu hoàn cọc của ${res.data.memberName}`
            : `Đã từ chối khoản thu của ${res.data.memberName}`,
          res.data.rejectionReason ??
            (isExpense
              ? 'Đã mở khóa thông báo Challenge tại Check-in học viên.'
              : 'Không tạo phiếu Doanh thu hay Chi và thu.')
        )
        setRejectPaymentTarget(null)
        await fetchConfirmations(true)
      } else {
        onNotify('error', 'Từ chối yêu cầu thất bại', res.errorMessage)
      }
    } finally {
      setSaving(false)
    }
  }

  const unpaidDebtCount = overview?.installmentDebt.unpaidInstallmentCount ?? 0
  const hasUrgentInstallment = useMemo(() => {
    const allOrders = overview?.orders ?? []
    return allOrders.some((o) => {
      if (
        !isInstallmentPaymentPlan(o.paymentPlan) &&
        o.installment2Status !== 'Chưa thu' &&
        (o.installmentCount ?? 1) <= 1
      ) {
        return false
      }
      const s = summarizeOrderInstallments(o, todayStr)
      return s.urgency === 'overdue' || s.urgency === 'due_today'
    })
  }, [overview?.orders, todayStr])
  const pendingRefundsCount =
    overview?.refunds.filter((r) => r.payoutStatus === 'Chờ chi').length ?? 0
  const pendingPaymentsCount = useMemo(
    () => confirmations.filter((c) => c.status === 'pending').length,
    [confirmations]
  )

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Top Module Header Bar */}
      <div className="hw-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Month / Year Navigator */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-1 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={handlePrevMonth}
              title="Tháng trước"
              className="rounded-lg p-1.5 text-[#475569] hover:bg-white hover:text-[#1677FF] dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[126px] text-center text-sm font-extrabold tabular-nums text-[#1E293B] dark:text-slate-100">
              Tháng {String(month).padStart(2, '0')} / {year}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              title="Tháng sau"
              className="rounded-lg p-1.5 text-[#475569] hover:bg-white hover:text-[#1677FF] dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {!isCurrentMonth && (
            <button
              type="button"
              onClick={handleGoCurrentMonth}
              className="hw-btn-secondary whitespace-nowrap px-2.5 py-1.5 text-xs"
            >
              Tháng này
            </button>
          )}

          {/* Sub-Tabs */}
          <div className="inline-flex flex-wrap rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
            <SubTabButton
              active={activeTab === 'pending'}
              icon={CheckCircle2}
              label="Chờ xác nhận thu/chi tiền"
              badge={pendingPaymentsCount > 0 ? pendingPaymentsCount : undefined}
              badgeTone="rose"
              onClick={() => setActiveTab('pending')}
            />
            <SubTabButton
              active={activeTab === 'dashboard'}
              icon={BarChart3}
              label="Báo cáo Doanh thu"
              onClick={() => setActiveTab('dashboard')}
            />
            <SubTabButton
              active={activeTab === 'installments'}
              icon={CalendarClock}
              label="Trả theo đợt"
              badge={unpaidDebtCount > 0 ? unpaidDebtCount : undefined}
              badgeTone={hasUrgentInstallment ? 'rose' : 'amber'}
              onClick={() => setActiveTab('installments')}
            />
            <SubTabButton
              active={activeTab === 'orders'}
              icon={FileText}
              label="Sổ đơn & Công nợ"
              badge={unpaidDebtCount > 0 ? unpaidDebtCount : undefined}
              badgeTone="amber"
              onClick={() => setActiveTab('orders')}
            />
            <SubTabButton
              active={activeTab === 'refunds'}
              icon={Receipt}
              label="Phiếu chi hoàn tiền"
              badge={pendingRefundsCount > 0 ? pendingRefundsCount : undefined}
              badgeTone="rose"
              onClick={() => setActiveTab('refunds')}
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOrderModal({ open: true, mode: 'create', order: null })}
            className="hw-btn-primary whitespace-nowrap text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Ghi nhận doanh thu
          </button>

          <button
            type="button"
            onClick={() => setPriceModalOpen(true)}
            className="hw-btn-secondary whitespace-nowrap text-xs"
          >
            <Tag className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
            Bảng giá
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="hw-btn-secondary whitespace-nowrap text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV
          </button>

          <button
            type="button"
            onClick={() => setCsvImportOpen(true)}
            className="hw-btn-secondary whitespace-nowrap text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Nhập CSV cũ
          </button>

          <button
            type="button"
            onClick={() => {
              void fetchOverview(false)
              void fetchConfirmations(false)
            }}
            disabled={loading}
            title={`Làm mới dữ liệu (${supabaseStatus})`}
            className="hw-btn-secondary p-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* High-visibility Pending Payment Alert Banner */}
      {pendingPaymentsCount > 0 && activeTab !== 'pending' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/40 bg-rose-950/35 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Đang có <strong className="text-white">{pendingPaymentsCount} yêu cầu chờ xác nhận thu/chi tiền</strong>{' '}
              từ Check-in / Học viên chờ Quản lý xác nhận để ghi nhận Doanh thu &amp; Chi và thu.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className="rounded-lg bg-rose-500 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-rose-600"
          >
            Xác nhận ngay ({pendingPaymentsCount})
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {activeTab === 'pending' ? (
          <PaymentConfirmationsPanel
            items={confirmations}
            loading={loadingConfirmations}
            onOpenConfirm={(item) => setConfirmPaymentTarget(item)}
            onOpenReject={(item) => setRejectPaymentTarget(item)}
          />
        ) : loading && !overview ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-[#64748B]">
            <Loader2 className="h-6 w-6 animate-spin text-[#1677FF]" />
            <span>Đang tải dữ liệu Doanh thu từ Supabase...</span>
          </div>
        ) : overview ? (
          <>
            {activeTab === 'dashboard' && (
              <RevenueDashboardTab
                overview={overview}
                onSelectMonth={handleSelectYearMonth}
                onJumpToDebtOrders={() => {
                  setActiveTab('installments')
                }}
                onJumpToPendingRefunds={() => {
                  setRefundsInitialStatus('Chờ chi')
                  setRefundsTabKey((k) => k + 1)
                  setActiveTab('refunds')
                }}
                onEditOrder={(order) => setOrderModal({ open: true, mode: 'edit', order })}
                onSaveFunnel={handleSaveFunnel}
              />
            )}

            {activeTab === 'installments' && (
              <InstallmentsTab
                orders={overview.orders}
                saving={saving}
                onCollectInstallment={handleCollectInstallment}
                onEditOrder={(order) => setOrderModal({ open: true, mode: 'edit', order })}
              />
            )}

            {activeTab === 'orders' && (
              <RevenueOrdersTab
                orders={overview.orders}
                yearMonth={yearMonth}
                onEditOrder={(order) => setOrderModal({ open: true, mode: 'edit', order })}
                onDeleteOrder={(order) => setConfirmDeleteOrderTarget(order)}
                onMarkInstallment2Paid={handleMarkInstallment2Paid}
              />
            )}

            {activeTab === 'refunds' && (
              <RefundVouchersTab
                key={refundsTabKey}
                refunds={overview.refunds}
                yearMonth={yearMonth}
                initialStatusFilter={refundsInitialStatus}
                onCreateVoucher={() =>
                  setVoucherModal({ open: true, mode: 'create', voucher: null })
                }
                onEditVoucher={(voucher) =>
                  setVoucherModal({ open: true, mode: 'edit', voucher })
                }
                onDeleteVoucher={(voucher) => setConfirmDeleteVoucherTarget(voucher)}
                onOpenConfirmPayout={(voucher) => setConfirmPayoutVoucher(voucher)}
              />
            )}
          </>
        ) : (
          <div className="hw-card flex h-48 items-center justify-center text-sm text-[#64748B]">
            Chưa thể tải dữ liệu Doanh thu. Hãy kiểm tra kết nối Supabase hoặc chạy migration v1.8.0.
          </div>
        )}
      </div>

      {/* Modals */}
      <RevenueOrderModal
        open={orderModal.open}
        mode={orderModal.mode}
        order={orderModal.order}
        defaultYearMonth={yearMonth}
        prices={overview?.prices ?? []}
        coaches={overview?.coaches ?? []}
        saving={saving}
        onClose={() => setOrderModal({ open: false, mode: 'create', order: null })}
        onCreate={handleCreateOrder}
        onUpdate={handleUpdateOrder}
      />

      <RefundVoucherModal
        open={voucherModal.open}
        mode={voucherModal.mode}
        voucher={voucherModal.voucher}
        defaultYearMonth={yearMonth}
        saving={saving}
        onClose={() => setVoucherModal({ open: false, mode: 'create', voucher: null })}
        onCreate={handleCreateVoucher}
        onUpdate={handleUpdateVoucher}
      />

      <ConfirmRefundPayoutModal
        voucher={confirmPayoutVoucher}
        saving={saving}
        onClose={() => setConfirmPayoutVoucher(null)}
        onConfirm={handleConfirmPayout}
      />

      <PackageCatalogModal
        open={priceModalOpen}
        onClose={() => setPriceModalOpen(false)}
        onCatalogChanged={() => {
          void fetchOverview(true)
        }}
        onNotify={onNotify}
      />

      <RevenueCsvImportModal
        open={csvImportOpen}
        onClose={() => setCsvImportOpen(false)}
        onImported={(res) => {
          onNotify(
            'success',
            'Đã nhập dữ liệu Doanh thu từ CSV',
            `${res.importedOrders} đơn (${res.linkedMembers} liên kết HV) · ${res.importedRefunds} phiếu hoàn tiền`
          )
          void fetchOverview(true)
        }}
      />

      <ConfirmPaymentModal
        item={confirmPaymentTarget}
        saving={saving}
        onClose={() => setConfirmPaymentTarget(null)}
        onConfirm={handleConfirmPaymentRequest}
      />

      <RejectPaymentModal
        item={rejectPaymentTarget}
        saving={saving}
        onClose={() => setRejectPaymentTarget(null)}
        onReject={handleRejectPaymentRequest}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteOrderTarget)}
        title="Xác nhận xóa đơn doanh thu?"
        description={
          confirmDeleteOrderTarget
            ? `Bạn chắc chắn muốn xóa đơn doanh thu của ${confirmDeleteOrderTarget.memberName} (${confirmDeleteOrderTarget.memberCode} — ${confirmDeleteOrderTarget.packageType})?`
            : ''
        }
        confirmLabel="Xóa đơn"
        busy={saving}
        onCancel={() => setConfirmDeleteOrderTarget(null)}
        onConfirm={handleConfirmDeleteOrder}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteVoucherTarget)}
        title="Xác nhận xóa phiếu chi?"
        description={
          confirmDeleteVoucherTarget
            ? `Bạn chắc chắn muốn xóa phiếu chi ${confirmDeleteVoucherTarget.voucherCode} (${confirmDeleteVoucherTarget.memberName})?`
            : ''
        }
        confirmLabel="Xóa phiếu"
        busy={saving}
        onCancel={() => setConfirmDeleteVoucherTarget(null)}
        onConfirm={handleConfirmDeleteVoucher}
      />
    </div>
  )
}

function SubTabButton({
  active,
  icon: Icon,
  label,
  badge,
  badgeTone,
  onClick
}: {
  active: boolean
  icon: typeof BarChart3
  label: string
  badge?: number
  badgeTone?: 'amber' | 'rose'
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 font-semibold transition-colors ${
        active
          ? 'bg-white text-[#1677FF] shadow-sm dark:bg-slate-900 dark:text-sky-400'
          : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
      {badge !== undefined && (
        <span
          className={`rounded-full px-1.5 py-0 text-[10.5px] font-bold tabular-nums ${
            badgeTone === 'rose'
              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  )
}
