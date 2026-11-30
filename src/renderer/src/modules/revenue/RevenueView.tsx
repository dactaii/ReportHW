import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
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
import type {
  CreateRefundVoucherPayload,
  CreateRevenueOrderPayload,
  MarkRefundPaidPayload,
  RefundVoucherRecord,
  RevenueExportScope,
  RevenueOrderRecord,
  RevenueOverviewResult,
  SupabaseConnectionStatus,
  UpdatePackagePricePayload,
  UpdateRefundVoucherPayload,
  UpdateRevenueOrderPayload,
  UpsertRevenueFunnelPayload
} from '@shared/types'
import { ConfirmRefundPayoutModal } from './ConfirmRefundPayoutModal'
import { PackagePriceModal } from './PackagePriceModal'
import { RefundVoucherModal } from './RefundVoucherModal'
import { RefundVouchersTab } from './RefundVouchersTab'
import { RevenueCsvImportModal } from './RevenueCsvImportModal'
import { RevenueDashboardTab } from './RevenueDashboardTab'
import { RevenueOrderModal } from './RevenueOrderModal'
import { RevenueOrdersTab, type OrdersFilterPill } from './RevenueOrdersTab'

type RevenueSubTab = 'dashboard' | 'orders' | 'refunds'

export function RevenueView({
  supabaseStatus,
  onNotify
}: {
  supabaseStatus: SupabaseConnectionStatus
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
  const [ordersInitialPill, setOrdersInitialPill] = useState<OrdersFilterPill>('all')
  const [ordersTabKey, setOrdersTabKey] = useState(0)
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
  const [priceModalOpen, setPriceModalOpen] = useState(false)
  const [csvImportOpen, setCsvImportOpen] = useState(false)

  // Subscribe to Admin-Only revenue realtime updates
  useEffect(() => {
    const off = window.hwApi.onRevenueRealtimeUpdate(() => {
      setRealtimePulse((p) => p + 1)
    })
    return () => off()
  }, [])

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
  }, [fetchOverview])

  useEffect(() => {
    if (realtimePulse > 0) {
      void fetchOverview(true)
    }
  }, [fetchOverview, realtimePulse])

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

  const handleDeleteOrder = async (order: RevenueOrderRecord): Promise<void> => {
    const confirmed = window.confirm(
      `Bạn chắc chắn muốn xóa đơn doanh thu của ${order.memberName} (${order.memberCode} — ${order.packageType})?`
    )
    if (!confirmed) return
    const res = await window.hwApi.deleteRevenueOrder(order.id)
    if (res.success) {
      onNotify('success', `Đã xóa đơn ${order.memberCode}`)
      await fetchOverview(true)
    } else {
      onNotify('error', 'Xóa đơn thất bại', res.errorMessage)
    }
  }

  const handleMarkInstallment2Paid = async (
    order: RevenueOrderRecord,
    paidDate: string
  ): Promise<void> => {
    const res = await window.hwApi.markInstallment2Paid({ orderId: order.id, paidDate })
    if (res.success) {
      onNotify('success', `Đã xác nhận thu Đợt 2 cho ${order.memberName} (${order.memberCode})`)
      await fetchOverview(true)
    } else {
      onNotify('error', 'Không thể xác nhận thu Đợt 2', res.errorMessage)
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

  const handleDeleteVoucher = async (voucher: RefundVoucherRecord): Promise<void> => {
    const confirmed = window.confirm(
      `Bạn chắc chắn muốn xóa phiếu chi ${voucher.voucherCode} (${voucher.memberName})?`
    )
    if (!confirmed) return
    const res = await window.hwApi.deleteRefundVoucher(voucher.id)
    if (res.success) {
      onNotify('success', `Đã xóa phiếu ${voucher.voucherCode}`)
      await fetchOverview(true)
    } else {
      onNotify('error', 'Xóa phiếu thất bại', res.errorMessage)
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

  const handleSavePackagePrice = async (payload: UpdatePackagePricePayload): Promise<void> => {
    const res = await window.hwApi.updatePackagePrice(payload)
    if (res.success && res.data) {
      onNotify('success', `Đã cập nhật giá gói ${res.data.packageType}`)
      await fetchOverview(true)
    } else {
      onNotify('error', 'Cập nhật bảng giá thất bại', res.errorMessage)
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

  const unpaidDebtCount = overview?.installmentDebt.unpaidInstallmentCount ?? 0
  const pendingRefundsCount =
    overview?.refunds.filter((r) => r.payoutStatus === 'Chờ chi').length ?? 0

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

          {/* 3 Focused Sub-Tabs */}
          <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
            <SubTabButton
              active={activeTab === 'dashboard'}
              icon={BarChart3}
              label="Báo cáo Doanh thu"
              onClick={() => setActiveTab('dashboard')}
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
            onClick={() => void fetchOverview(false)}
            disabled={loading}
            title={`Làm mới dữ liệu (${supabaseStatus})`}
            className="hw-btn-secondary p-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && !overview ? (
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
                  setOrdersInitialPill('debt')
                  setOrdersTabKey((k) => k + 1)
                  setActiveTab('orders')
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

            {activeTab === 'orders' && (
              <RevenueOrdersTab
                key={ordersTabKey}
                orders={overview.orders}
                yearMonth={yearMonth}
                initialFilterPill={ordersInitialPill}
                onEditOrder={(order) => setOrderModal({ open: true, mode: 'edit', order })}
                onDeleteOrder={(order) => void handleDeleteOrder(order)}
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
                onDeleteVoucher={(voucher) => void handleDeleteVoucher(voucher)}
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

      <PackagePriceModal
        open={priceModalOpen}
        prices={overview?.prices ?? []}
        onClose={() => setPriceModalOpen(false)}
        onSaveRow={handleSavePackagePrice}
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
