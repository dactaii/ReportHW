import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Banknote,
  ClipboardCheck,
  Download,
  Droplets,
  Loader2,
  Package,
  RefreshCw,
  Trash2,
  Upload
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import { canImportInventoryCsv, canManageInventoryCatalog } from '@shared/rbac'
import type {
  AuthUserProfile,
  CashDrawerEntryRecord,
  CreateBatchInventoryTxInput,
  CreateBatchStocktakePayload,
  CreateCashDrawerEntryPayload,
  CreateInventoryTransactionPayload,
  InventoryExportTab,
  InventoryOverviewResult,
  InventoryProductRecord,
  InventoryTransactionRecord,
  SupabaseConnectionStatus,
  UpdateCashDrawerEntryPayload,
  UpdateInventoryProductAdminPayload,
  UpdateInventoryTransactionPayload,
  WaterStocktakeRecord
} from '@shared/types'
import { BatchStocktakeModal } from './BatchStocktakeModal'
import { CashDrawerTab } from './CashDrawerTab'
import { EditCashDrawerModal } from './EditCashDrawerModal'
import { EditInventoryTxModal } from './EditInventoryTxModal'
import { EditProductModal } from './EditProductModal'
import { GearManagementTab } from './GearManagementTab'
import { InventoryCsvImportModal } from './InventoryCsvImportModal'
import { WaterStocktakeTab } from './WaterStocktakeTab'
import { WaterTransactionsTab } from './WaterTransactionsTab'

type InventorySubTab = 'water_tx' | 'stocktakes' | 'gear_tx' | 'cash_drawer'

type DeleteConfirmState =
  | { kind: 'tx'; item: InventoryTransactionRecord }
  | { kind: 'stocktake'; item: WaterStocktakeRecord }
  | { kind: 'cash'; item: CashDrawerEntryRecord }

const EMPTY_OVERVIEW: InventoryOverviewResult = {
  products: [],
  waterTransactions: [],
  gearTransactions: [],
  waterKpis: {
    totalRevenue: 0,
    cashRevenue: 0,
    bankRevenue: 0,
    totalImportCost: 0,
    grossProfit: 0,
    salesCount: 0,
    totalUnitsSold: 0,
    freeUnitsCount: 0
  },
  gearKpis: {
    totalRevenue: 0,
    cashRevenue: 0,
    bankRevenue: 0,
    totalImportCost: 0,
    grossProfit: 0,
    salesCount: 0,
    totalUnitsSold: 0,
    freeUnitsCount: 0
  },
  stocktakes: [],
  stocktakeStats: {
    totalDiff: 0,
    shortageCount: 0,
    surplusCount: 0,
    matchedCount: 0,
    totalChecks: 0
  },
  cashDrawer: {
    openingBalance: 0,
    autoWaterCashTotal: 0,
    autoGearCashTotal: 0,
    autoSalesCashTotal: 0,
    totalManualCashIn: 0,
    totalCashOut: 0,
    currentBookBalance: 0,
    latestCountedCash: null,
    latestVariance: null,
    latestVarianceStatus: null,
    autoRows: [],
    rows: []
  }
}

export function InventoryView({
  currentUser,
  supabaseStatus,
  onNotify
}: {
  currentUser: AuthUserProfile
  supabaseStatus: SupabaseConnectionStatus
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const [activeTab, setActiveTab] = useState<InventorySubTab>('water_tx')
  const [overview, setOverview] = useState<InventoryOverviewResult>(EMPTY_OVERVIEW)
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [savingEdit, setSavingEdit] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [realtimePulse, setRealtimePulse] = useState(0)

  // Modal states
  const [batchStocktakeOpen, setBatchStocktakeOpen] = useState(false)
  const [csvImportOpen, setCsvImportOpen] = useState(false)
  const [editProductTarget, setEditProductTarget] = useState<InventoryProductRecord | null>(null)
  const [editTxTarget, setEditTxTarget] = useState<InventoryTransactionRecord | null>(null)
  const [editCashTarget, setEditCashTarget] = useState<CashDrawerEntryRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmState | null>(null)

  const isAdmin = canManageInventoryCatalog(currentUser.role)
  const canImportCsv = canImportInventoryCsv(currentUser.role)

  // Subscribe to dedicated inventory:realtime-update channel
  useEffect(() => {
    const off = window.hwApi.onInventoryRealtimeUpdate(() => {
      setRealtimePulse((p) => p + 1)
    })
    return () => off()
  }, [])

  const loadOverview = useCallback(async () => {
    setLoading(true)
    try {
      const res = await window.hwApi.getInventoryOverview()
      if (res.success && res.data) {
        setOverview(res.data)
      } else if (res.errorMessage) {
        onNotify('error', 'Không thể tải dữ liệu Kiểm kê nước', res.errorMessage)
      }
    } finally {
      setLoading(false)
    }
  }, [onNotify])

  useEffect(() => {
    void loadOverview()
  }, [loadOverview, realtimePulse])

  const waterSummaries = useMemo(
    () => overview.products.filter((s) => s.product.category === 'water'),
    [overview.products]
  )

  const gearSummaries = useMemo(
    () => overview.products.filter((s) => s.product.category === 'gear'),
    [overview.products]
  )

  const allProducts = useMemo(
    () => overview.products.map((s) => s.product),
    [overview.products]
  )

  // Handlers
  const handleCreateTx = async (payload: CreateInventoryTransactionPayload): Promise<boolean> => {
    setCreating(true)
    try {
      const res = await window.hwApi.createInventoryTransaction(payload)
      if (res.success && res.data) {
        onNotify(
          'success',
          `Đã lưu ${res.data.txType} ${res.data.productName}`,
          `${res.data.quantity} ${res.data.txType === 'Nhập hàng' ? res.data.importUnitLabel : res.data.unitLabel} — ${formatVnd(res.data.totalAmount)}`
        )
        await loadOverview()
        return true
      }
      onNotify('error', 'Lưu giao dịch thất bại', res.errorMessage)
      return false
    } finally {
      setCreating(false)
    }
  }

  const handleCreateBatchTx = async (payload: CreateBatchInventoryTxInput): Promise<boolean> => {
    setCreating(true)
    try {
      const res = await window.hwApi.createBatchInventoryTransactions(payload)
      if (res.success && res.data && res.data.length > 0) {
        const totalQty = res.data.reduce((sum, r) => sum + r.quantity, 0)
        const grandTotal = res.data.reduce((sum, r) => sum + r.totalAmount, 0)
        const unitLabel = payload.txType === 'Nhập hàng' ? 'thùng' : 'chai'
        const summary = res.data.map((r) => `${r.quantity} ${r.productName}`).join(', ')
        onNotify(
          'success',
          `Đã lưu ${res.data.length} loại nước (${totalQty} ${unitLabel}) — ${formatVnd(grandTotal)}`,
          summary
        )
        await loadOverview()
        return true
      }
      onNotify('error', 'Lưu đơn hàng thất bại', res.errorMessage)
      return false
    } finally {
      setCreating(false)
    }
  }

  const handleSaveEditTx = async (
    id: string,
    patch: UpdateInventoryTransactionPayload
  ): Promise<boolean> => {
    setSavingEdit(true)
    try {
      const res = await window.hwApi.updateInventoryTransaction(id, patch)
      if (res.success) {
        onNotify('success', 'Đã cập nhật giao dịch kho')
        await loadOverview()
        return true
      }
      onNotify('error', 'Cập nhật thất bại', res.errorMessage)
      return false
    } finally {
      setSavingEdit(false)
    }
  }

  const handleCreateBatchStocktake = async (
    payload: CreateBatchStocktakePayload
  ): Promise<boolean> => {
    setCreating(true)
    try {
      const res = await window.hwApi.createBatchStocktake(payload)
      if (res.success && res.data) {
        onNotify(
          'success',
          `Đã lưu biên bản kiểm kho (${res.data.length} loại nước)`,
          payload.applyBookAdjustment ? 'Đã tự động đồng bộ tồn sổ sách theo thực tế đếm.' : undefined
        )
        await loadOverview()
        return true
      }
      onNotify('error', 'Lưu kiểm kho thất bại', res.errorMessage)
      return false
    } finally {
      setCreating(false)
    }
  }

  const handleCreateCashDrawer = async (
    payload: CreateCashDrawerEntryPayload
  ): Promise<boolean> => {
    setCreating(true)
    try {
      const res = await window.hwApi.createCashDrawerEntry(payload)
      if (res.success && res.data) {
        onNotify('success', 'Đã lưu phiếu Kiểm kê tiền mặt', res.data.description)
        await loadOverview()
        return true
      }
      onNotify('error', 'Lưu phiếu tiền mặt thất bại', res.errorMessage)
      return false
    } finally {
      setCreating(false)
    }
  }

  const handleSaveEditCash = async (
    id: string,
    patch: UpdateCashDrawerEntryPayload
  ): Promise<boolean> => {
    setSavingEdit(true)
    try {
      const res = await window.hwApi.updateCashDrawerEntry(id, patch)
      if (res.success) {
        onNotify('success', 'Đã cập nhật phiếu tiền mặt')
        await loadOverview()
        return true
      }
      onNotify('error', 'Cập nhật thất bại', res.errorMessage)
      return false
    } finally {
      setSavingEdit(false)
    }
  }

  const handleSaveProductAdmin = async (
    productId: string,
    patch: UpdateInventoryProductAdminPayload
  ): Promise<boolean> => {
    setSavingEdit(true)
    try {
      const res = await window.hwApi.updateInventoryProductAdmin(productId, patch)
      if (res.success && res.data) {
        onNotify('success', `Đã cập nhật cấu hình ${res.data.name}`)
        await loadOverview()
        return true
      }
      onNotify('error', 'Cập nhật sản phẩm thất bại', res.errorMessage)
      return false
    } finally {
      setSavingEdit(false)
    }
  }

  const handleUpdateOpeningCash = async (openingBalance: number): Promise<boolean> => {
    const res = await window.hwApi.updateOpeningCashAdmin(openingBalance)
    if (res.success) {
      onNotify('success', 'Đã cập nhật Số dư đầu kỳ', formatVnd(openingBalance))
      await loadOverview()
      return true
    }
    onNotify('error', 'Cập nhật số dư đầu kỳ thất bại', res.errorMessage)
    return false
  }

  const handleConfirmDelete = async (): Promise<void> => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      let res
      if (deleteTarget.kind === 'tx') {
        res = await window.hwApi.deleteInventoryTransaction(deleteTarget.item.id)
      } else if (deleteTarget.kind === 'stocktake') {
        res = await window.hwApi.deleteStocktake(deleteTarget.item.id)
      } else {
        res = await window.hwApi.deleteCashDrawerEntry(deleteTarget.item.id)
      }

      if (res.success) {
        onNotify('info', 'Đã xóa bản ghi thành công')
        setDeleteTarget(null)
        await loadOverview()
      } else {
        onNotify('error', 'Xóa thất bại', res.errorMessage)
      }
    } finally {
      setDeleting(false)
    }
  }

  const handleExportCsv = async (): Promise<void> => {
    const tab: InventoryExportTab = activeTab
    const res = await window.hwApi.exportInventoryCsv({ tab, overview })
    if (res.canceled) return
    if (res.success) {
      onNotify('success', `Đã xuất ${res.exportedCount ?? 0} dòng ra CSV`, res.filePath)
    } else {
      onNotify('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const syncDot =
    supabaseStatus === 'connected'
      ? 'bg-emerald-500'
      : supabaseStatus === 'reconnecting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-slate-400'

  const syncLabel =
    supabaseStatus === 'connected'
      ? 'Realtime đã kết nối'
      : supabaseStatus === 'reconnecting'
        ? 'Đang đồng bộ lại...'
        : 'Chưa kết nối Realtime'

  const lowStockCount = useMemo(
    () => overview.products.filter((s) => s.isLowStock).length,
    [overview.products]
  )

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Header Bar with 4 Sub-Tabs, Realtime Dot, Export CSV & Admin Import CSV */}
      <header className="hw-card flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-3.5 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <SubTabButton
            icon={Droplets}
            label="Bán & Nhập nước"
            badge={overview.waterTransactions.length}
            active={activeTab === 'water_tx'}
            onClick={() => setActiveTab('water_tx')}
          />
          <SubTabButton
            icon={ClipboardCheck}
            label="Tổng kho & Kiểm nước"
            badge={lowStockCount > 0 ? `${lowStockCount} thấp` : undefined}
            badgeTone={lowStockCount > 0 ? 'amber' : undefined}
            active={activeTab === 'stocktakes'}
            onClick={() => setActiveTab('stocktakes')}
          />
          <SubTabButton
            icon={Package}
            label="Găng tay & Băng đa"
            badge={overview.gearTransactions.length}
            active={activeTab === 'gear_tx'}
            onClick={() => setActiveTab('gear_tx')}
          />
          <SubTabButton
            icon={Banknote}
            label="Kiểm kê tiền mặt"
            active={activeTab === 'cash_drawer'}
            onClick={() => setActiveTab('cash_drawer')}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            title={syncLabel}
            className="hidden items-center gap-1.5 rounded-full border border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-1 text-[12.5px] font-semibold text-[#475569] 2xl:inline-flex dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400"
          >
            <span className={`h-2 w-2 rounded-full ${syncDot}`} />
            {syncLabel}
          </span>

          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            title="Làm mới dữ liệu"
            className="hw-btn-secondary px-2.5 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>

          {canImportCsv && (
            <button
              type="button"
              onClick={() => setCsvImportOpen(true)}
              className="hw-btn-secondary py-1.5 text-xs"
            >
              <Upload className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
              <span>Nhập CSV cũ</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="hw-btn-secondary py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Xuất CSV</span>
          </button>
        </div>
      </header>

      {/* Active Sub-Tab Body */}
      {activeTab === 'water_tx' && (
        <WaterTransactionsTab
          waterSummaries={waterSummaries}
          transactions={overview.waterTransactions}
          kpis={overview.waterKpis}
          currentUser={currentUser}
          creating={creating}
          onCreateBatch={handleCreateBatchTx}
          onEdit={(tx) => setEditTxTarget(tx)}
          onDelete={(tx) => setDeleteTarget({ kind: 'tx', item: tx })}
        />
      )}

      {activeTab === 'stocktakes' && (
        <WaterStocktakeTab
          waterSummaries={waterSummaries}
          stocktakes={overview.stocktakes}
          stocktakeStats={overview.stocktakeStats}
          currentUser={currentUser}
          onOpenBatchStocktake={() => setBatchStocktakeOpen(true)}
          onEditProduct={(prod) => setEditProductTarget(prod)}
          onDeleteStocktake={(st) => setDeleteTarget({ kind: 'stocktake', item: st })}
        />
      )}

      {activeTab === 'gear_tx' && (
        <GearManagementTab
          gearSummaries={gearSummaries}
          transactions={overview.gearTransactions}
          kpis={overview.gearKpis}
          currentUser={currentUser}
          creating={creating}
          onCreate={handleCreateTx}
          onEditTx={(tx) => setEditTxTarget(tx)}
          onDeleteTx={(tx) => setDeleteTarget({ kind: 'tx', item: tx })}
          onEditProduct={(prod) => setEditProductTarget(prod)}
        />
      )}

      {activeTab === 'cash_drawer' && (
        <CashDrawerTab
          ledger={overview.cashDrawer}
          currentUser={currentUser}
          creating={creating}
          onCreate={handleCreateCashDrawer}
          onEdit={(entry) => setEditCashTarget(entry)}
          onDelete={(entry) => setDeleteTarget({ kind: 'cash', item: entry })}
          onUpdateOpeningCash={handleUpdateOpeningCash}
        />
      )}

      {/* Focused Modals */}
      <BatchStocktakeModal
        open={batchStocktakeOpen}
        waterSummaries={waterSummaries}
        defaultCheckerName={currentUser.fullName}
        submitting={creating}
        onClose={() => setBatchStocktakeOpen(false)}
        onSubmit={handleCreateBatchStocktake}
      />

      {isAdmin && (
        <EditProductModal
          product={editProductTarget}
          saving={savingEdit}
          onClose={() => setEditProductTarget(null)}
          onSave={handleSaveProductAdmin}
        />
      )}

      <EditInventoryTxModal
        tx={editTxTarget}
        products={allProducts}
        saving={savingEdit}
        onClose={() => setEditTxTarget(null)}
        onSave={handleSaveEditTx}
      />

      <EditCashDrawerModal
        entry={editCashTarget}
        saving={savingEdit}
        onClose={() => setEditCashTarget(null)}
        onSave={handleSaveEditCash}
      />

      {canImportCsv && (
        <InventoryCsvImportModal
          open={csvImportOpen}
          onClose={() => setCsvImportOpen(false)}
          onImported={(res) => {
            onNotify(
              'success',
              'Đã nhập dữ liệu CSV Kiểm kê nước lên Supabase',
              `${res.importedWaterTx} GD nước · ${res.importedStocktakes} kiểm kho · ${res.importedGearTx} GD phụ kiện · ${res.importedCashDrawer} phiếu tiền mặt`
            )
            void loadOverview()
          }}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
          <div className="hw-card w-full max-w-md p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
                <Trash2 className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  Xác nhận xóa bản ghi?
                </h3>
                <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
                  {deleteTarget.kind === 'tx'
                    ? `Giao dịch ${deleteTarget.item.txType} ${deleteTarget.item.productName} (${formatVnd(deleteTarget.item.totalAmount)}) sẽ bị xóa và tồn kho sẽ tự động tính lại.`
                    : deleteTarget.kind === 'stocktake'
                      ? `Phiếu kiểm kê ${deleteTarget.item.productName} ngày ${deleteTarget.item.checkDate} sẽ bị xóa khỏi lịch sử.`
                      : `Phiếu tiền mặt "${deleteTarget.item.description}" sẽ bị xóa khỏi sổ kiểm quỹ.`}
                </p>
              </div>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="hw-btn-secondary"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="hw-btn-danger"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Xóa</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SubTabButton({
  icon: Icon,
  label,
  badge,
  badgeTone,
  active,
  onClick
}: {
  icon: typeof Droplets
  label: string
  badge?: number | string
  badgeTone?: 'amber'
  active: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
        active
          ? 'bg-[#EEF5FF] text-[#0D6EFD] shadow-[inset_0_0_0_1px_#BFD6FF] dark:bg-sky-950/70 dark:text-sky-300 dark:shadow-[inset_0_0_0_1px_#0369A1]'
          : 'text-[#64748B] hover:bg-[#F3F6FA] hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
      {badge !== undefined && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-[12px] font-bold ${
            badgeTone === 'amber'
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  )
}
