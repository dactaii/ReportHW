import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  Check,
  History,
  Info,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Tag,
  X
} from 'lucide-react'
import {
  getPackageCategoryBadgeLabel,
  inferPackageCategory
} from '@shared/package-catalog-helpers'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type {
  PackageCatalogCategory,
  PackagePriceHistoryAction,
  PackagePriceHistoryRecord,
  PackagePriceRecord
} from '@shared/types'
import { ConfirmActionModal } from '@renderer/components/ConfirmActionModal'

type CatalogSubTab = 'catalog' | 'history'

const CATEGORY_ORDER: Record<PackageCatalogCategory, number> = {
  trial: 0,
  challenge: 1,
  official: 2
}

const ACTION_BADGE_MAP: Record<
  PackagePriceHistoryAction,
  { label: string; className: string }
> = {
  create: {
    label: 'Tạo gói mới',
    className: 'bg-emerald-950/70 text-emerald-300 ring-1 ring-emerald-700/50'
  },
  update_price: {
    label: 'Điều chỉnh giá',
    className: 'bg-sky-950/70 text-sky-300 ring-1 ring-sky-700/50'
  },
  update_info: {
    label: 'Cập nhật thông tin',
    className: 'bg-indigo-950/70 text-indigo-300 ring-1 ring-indigo-700/50'
  },
  archive: {
    label: 'Ẩn gói (Ngừng bán)',
    className: 'bg-amber-950/70 text-amber-300 ring-1 ring-amber-700/50'
  },
  restore: {
    label: 'Mở bán lại',
    className: 'bg-teal-950/70 text-teal-300 ring-1 ring-teal-700/50'
  }
}

function getCategoryBadgeClass(category: PackageCatalogCategory): string {
  switch (category) {
    case 'trial':
      return 'bg-cyan-950/70 text-cyan-300 ring-1 ring-cyan-700/50'
    case 'challenge':
      return 'bg-amber-950/70 text-amber-300 ring-1 ring-amber-700/50'
    case 'official':
      return 'bg-blue-950/70 text-blue-300 ring-1 ring-blue-700/50'
  }
}

function formatHistoryTimestamp(iso: string): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

export function PackageCatalogModal({
  open,
  onClose,
  onCatalogChanged,
  onNotify
}: {
  open: boolean
  onClose: () => void
  onCatalogChanged?: () => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element | null {
  const [subTab, setSubTab] = useState<CatalogSubTab>('catalog')
  const [items, setItems] = useState<PackagePriceRecord[]>([])
  const [history, setHistory] = useState<PackagePriceHistoryRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [showArchived, setShowArchived] = useState(true)

  // Add new package form state
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newCategory, setNewCategory] = useState<PackageCatalogCategory>('official')
  const [newPrice, setNewPrice] = useState('0')
  const [newUnlimited, setNewUnlimited] = useState(true)
  const [newSessions, setNewSessions] = useState('')
  const [newDurationDays, setNewDurationDays] = useState('30')
  const [newNotes, setNewNotes] = useState('')
  const [newReason, setNewReason] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)

  // Inline editor state
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editCategory, setEditCategory] = useState<PackageCatalogCategory>('official')
  const [editPrice, setEditPrice] = useState('0')
  const [editUnlimited, setEditUnlimited] = useState(true)
  const [editSessions, setEditSessions] = useState('')
  const [editDurationDays, setEditDurationDays] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editReason, setEditReason] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  // Archive / Restore confirmation modal state
  const [toggleTarget, setToggleTarget] = useState<PackagePriceRecord | null>(null)
  const [toggling, setToggling] = useState(false)

  const loadData = useCallback(async (): Promise<void> => {
    setLoading(true)
    try {
      const [catalogRes, historyRes] = await Promise.all([
        window.hwApi.listPackageCatalog({ includeInactive: true }),
        window.hwApi.listPackagePriceHistory(120)
      ])
      if (catalogRes.success && catalogRes.data) {
        setItems(catalogRes.data)
      } else if (catalogRes.errorMessage) {
        onNotify('error', 'Không thể tải danh mục gói tập', catalogRes.errorMessage)
      }
      if (historyRes.success && historyRes.data) {
        setHistory(historyRes.data)
      }
    } finally {
      setLoading(false)
    }
  }, [onNotify])

  useEffect(() => {
    if (!open) return
    setSubTab('catalog')
    setCreateOpen(false)
    setCreateError(null)
    setEditingId(null)
    setEditError(null)
    setToggleTarget(null)
    void loadData()
  }, [open, loadData])

  useEffect(() => {
    if (!open || toggleTarget) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !creating && !savingEdit && !toggling) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, toggleTarget, creating, savingEdit, toggling, onClose])

  const groupedItems = useMemo(() => {
    const filtered = showArchived ? items : items.filter((p) => p.isActive)
    const sorted = filtered.slice().sort((a, b) => {
      const catA = CATEGORY_ORDER[a.category ?? inferPackageCategory(a.packageType)]
      const catB = CATEGORY_ORDER[b.category ?? inferPackageCategory(b.packageType)]
      if (catA !== catB) return catA - catB
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1
      return a.displayOrder - b.displayOrder || a.packageType.localeCompare(b.packageType)
    })

    return (['trial', 'challenge', 'official'] as const).map((cat) => ({
      category: cat,
      title:
        cat === 'trial'
          ? 'Gói Tập thử (Trial)'
          : cat === 'challenge'
            ? 'Gói Challenge'
            : 'Gói Chính thức & Chiến dịch',
      rows: sorted.filter((p) => (p.category ?? inferPackageCategory(p.packageType)) === cat)
    }))
  }, [items, showArchived])

  if (!open) return null

  const startEditRow = (item: PackagePriceRecord): void => {
    const cat = item.category ?? inferPackageCategory(item.packageType)
    const unlimited =
      item.isUnlimited !== undefined
        ? item.isUnlimited
        : item.totalSessions === null && cat !== 'trial' && cat !== 'challenge'
    setEditingId(item.id)
    setEditName(item.packageType)
    setEditCategory(cat)
    setEditPrice(String(item.listedPrice))
    setEditUnlimited(unlimited)
    setEditSessions(item.totalSessions !== null ? String(item.totalSessions) : '')
    setEditDurationDays(
      item.defaultDurationDays !== null ? String(item.defaultDurationDays) : ''
    )
    setEditNotes(item.notes ?? '')
    setEditReason('')
    setEditError(null)
  }

  const handleCreateSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setCreateError(null)
    const trimmedName = newName.trim()
    if (!trimmedName) {
      setCreateError('Vui lòng nhập tên gói tập (ví dụ: 2 tháng Summer).')
      return
    }
    const parsedPrice = Number(newPrice)
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setCreateError('Giá niêm yết phải là số lớn hơn hoặc bằng 0 đ.')
      return
    }
    if (newCategory !== 'trial' && Math.round(parsedPrice) <= 0) {
      setCreateError('Gói Challenge hoặc Gói chính thức phải có giá niêm yết lớn hơn 0 đ.')
      return
    }

    let totalSessions: number | null = null
    if (!newUnlimited && newSessions.trim() !== '') {
      const parsedSessions = Number(newSessions)
      if (!Number.isFinite(parsedSessions) || parsedSessions <= 0) {
        setCreateError('Số buổi tập phải lớn hơn 0 hoặc chọn "Không giới hạn buổi".')
        return
      }
      totalSessions = Math.round(parsedSessions)
    }

    let durationDays: number | null = null
    if (newDurationDays.trim() !== '') {
      const parsedDuration = Number(newDurationDays)
      if (!Number.isFinite(parsedDuration) || parsedDuration <= 0) {
        setCreateError('Thời hạn mặc định (ngày) phải lớn hơn 0 hoặc để trống.')
        return
      }
      durationDays = Math.round(parsedDuration)
    }

    setCreating(true)
    try {
      const res = await window.hwApi.createPackageCatalogItem({
        packageType: trimmedName,
        category: newCategory,
        listedPrice: Math.round(parsedPrice),
        isUnlimited: newUnlimited,
        totalSessions,
        defaultDurationDays: durationDays,
        notes: newNotes.trim() || null,
        reason: newReason.trim() || null
      })
      if (!res.success || !res.data) {
        setCreateError(res.errorMessage || 'Không thể tạo gói tập mới.')
        return
      }
      onNotify(
        'success',
        `Đã thêm gói "${res.data.packageType}"`,
        `Giá niêm yết: ${formatRevenueVnd(res.data.listedPrice)}`
      )
      setNewName('')
      setNewCategory('official')
      setNewPrice('0')
      setNewUnlimited(true)
      setNewSessions('')
      setNewDurationDays('30')
      setNewNotes('')
      setNewReason('')
      setCreateOpen(false)
      await loadData()
      onCatalogChanged?.()
    } finally {
      setCreating(false)
    }
  }

  const handleSaveEdit = async (item: PackagePriceRecord): Promise<void> => {
    setEditError(null)
    const trimmedName = editName.trim()
    if (!trimmedName) {
      setEditError('Tên gói tập không được để trống.')
      return
    }
    const parsedPrice = Number(editPrice)
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setEditError('Giá niêm yết phải là số lớn hơn hoặc bằng 0 đ.')
      return
    }

    let totalSessions: number | null = null
    if (!editUnlimited && editSessions.trim() !== '') {
      const parsedSessions = Number(editSessions)
      if (!Number.isFinite(parsedSessions) || parsedSessions <= 0) {
        setEditError('Số buổi tập phải lớn hơn 0 hoặc bật "Không giới hạn".')
        return
      }
      totalSessions = Math.round(parsedSessions)
    }

    let durationDays: number | null = null
    if (editDurationDays.trim() !== '') {
      const parsedDuration = Number(editDurationDays)
      if (!Number.isFinite(parsedDuration) || parsedDuration <= 0) {
        setEditError('Thời hạn (ngày) phải lớn hơn 0 hoặc để trống.')
        return
      }
      durationDays = Math.round(parsedDuration)
    }

    setSavingEdit(true)
    try {
      const res = await window.hwApi.updatePackageCatalogItem({
        id: item.id,
        packageType: trimmedName,
        category: editCategory,
        listedPrice: Math.round(parsedPrice),
        isUnlimited: editUnlimited,
        totalSessions,
        defaultDurationDays: durationDays,
        notes: editNotes.trim() || null,
        reason: editReason.trim() || null
      })
      if (!res.success || !res.data) {
        setEditError(res.errorMessage || 'Không thể lưu thay đổi gói tập.')
        return
      }
      onNotify(
        'success',
        `Đã cập nhật gói "${res.data.packageType}"`,
        `Giá hiện tại: ${formatRevenueVnd(res.data.listedPrice)}`
      )
      setEditingId(null)
      await loadData()
      onCatalogChanged?.()
    } finally {
      setSavingEdit(false)
    }
  }

  const handleConfirmToggleActive = async (): Promise<void> => {
    if (!toggleTarget) return
    const nextActive = !toggleTarget.isActive
    setToggling(true)
    try {
      const res = await window.hwApi.togglePackageCatalogActive({
        id: toggleTarget.id,
        isActive: nextActive
      })
      if (!res.success || !res.data) {
        onNotify(
          'error',
          nextActive ? 'Không thể mở bán lại gói tập' : 'Không thể ẩn gói tập',
          res.errorMessage
        )
        return
      }
      onNotify(
        'success',
        nextActive
          ? `Đã mở bán lại gói "${res.data.packageType}"`
          : `Đã ẩn gói "${res.data.packageType}"`,
        nextActive
          ? 'Gói đã hiển thị trở lại ở các form đăng ký và gia hạn.'
          : 'Gói đã ngừng hiển thị ở form tạo mới; học viên cũ và doanh thu lịch sử vẫn giữ nguyên.'
      )
      setToggleTarget(null)
      await loadData()
      onCatalogChanged?.()
    } finally {
      setToggling(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !creating && !savingEdit && !toggling) {
          onClose()
        }
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-[#0F172A] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-950/80 text-sky-400 ring-1 ring-sky-700/50">
              <Tag className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">
                Quản lý Bảng giá &amp; Danh mục Gói tập (Admin)
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Đồng bộ trực tiếp qua Realtime cho Đăng ký, Gia hạn, Check-in nhanh và Doanh thu
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng quản lý gói tập"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Snapshot Safety Callout Banner */}
        <div className="mx-5 mt-3.5 flex items-start gap-2.5 rounded-xl border border-sky-700/50 bg-sky-950/35 px-3.5 py-2.5 text-xs text-sky-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <span>
            Thay đổi giá hoặc ẩn gói chỉ áp dụng cho đăng ký/gia hạn mới từ thời điểm này. Toàn bộ
            học viên hiện tại và báo cáo doanh thu cũ giữ nguyên không bị ảnh hưởng.
          </span>
        </div>

        {/* Sub-tabs & Action bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSubTab('catalog')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'catalog'
                  ? 'bg-sky-950/80 text-sky-300 ring-1 ring-sky-600/60'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span>Danh sách gói tập ({items.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'history'
                  ? 'bg-sky-950/80 text-sky-300 ring-1 ring-sky-600/60'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              <span>Lịch sử điều chỉnh giá ({history.length})</span>
            </button>
          </div>

          {subTab === 'catalog' && (
            <div className="flex items-center gap-2.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => setShowArchived(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 text-sky-500"
                />
                <span>Hiện cả gói đã ẩn</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setCreateOpen((v) => !v)
                  setCreateError(null)
                }}
                className="hw-btn-primary px-3 py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ Thêm gói tập mới</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-xs text-slate-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-sky-400" />
              Đang tải bảng giá &amp; lịch sử điều chỉnh...
            </div>
          ) : subTab === 'catalog' ? (
            <div className="space-y-4">
              {/* Collapsible Create Package Form */}
              {createOpen && (
                <form
                  onSubmit={(e) => void handleCreateSubmit(e)}
                  className="rounded-xl border border-sky-700/60 bg-slate-900/90 p-4"
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                      Thêm gói tập / chiến dịch mới
                    </h3>
                    <button
                      type="button"
                      onClick={() => setCreateOpen(false)}
                      className="text-xs text-slate-400 hover:text-slate-200"
                    >
                      Thu gọn
                    </button>
                  </div>

                  {createError && (
                    <div className="mb-3 rounded-lg border border-rose-700/60 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                      {createError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-slate-300">
                        Tên gói tập (*)
                      </label>
                      <input
                        type="text"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="Ví dụ: 2 tháng Summer"
                        className="hw-input text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-slate-300">
                        Phân nhóm Phễu (*)
                      </label>
                      <select
                        value={newCategory}
                        onChange={(e) => {
                          const cat = e.target.value as PackageCatalogCategory
                          setNewCategory(cat)
                          if (cat === 'trial') {
                            setNewPrice('0')
                            setNewUnlimited(false)
                            setNewSessions('1')
                            setNewDurationDays('1')
                          }
                        }}
                        className="hw-input text-xs"
                      >
                        <option value="official">Gói chính thức</option>
                        <option value="challenge">Challenge</option>
                        <option value="trial">Trial (Tập thử)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-slate-300">
                        Giá niêm yết (VND)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        className="hw-input text-xs tabular-nums"
                      />
                      <span className="mt-0.5 block text-[11px] font-semibold text-sky-400">
                        {formatRevenueVnd(Math.max(0, Math.round(Number(newPrice) || 0)))}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-slate-300">
                        Số buổi tập
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          disabled={newUnlimited}
                          value={newUnlimited ? '' : newSessions}
                          onChange={(e) => setNewSessions(e.target.value)}
                          placeholder={newUnlimited ? 'Không giới hạn' : 'Ví dụ: 24'}
                          className="hw-input text-xs tabular-nums disabled:opacity-50"
                        />
                        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            checked={newUnlimited}
                            onChange={(e) => setNewUnlimited(e.target.checked)}
                            className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 text-sky-500"
                          />
                          Không GH
                        </label>
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-slate-300">
                        Thời hạn mặc định (ngày)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={newDurationDays}
                        onChange={(e) => setNewDurationDays(e.target.value)}
                        placeholder="Ví dụ: 30, 60, 90..."
                        className="hw-input text-xs tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-semibold text-slate-300">
                        Ghi chú chiến dịch (tuỳ chọn)
                      </label>
                      <input
                        type="text"
                        value={newNotes}
                        onChange={(e) => setNewNotes(e.target.value)}
                        placeholder="VD: Promo tháng 6, giảm 10%..."
                        className="hw-input text-xs"
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={newReason}
                      onChange={(e) => setNewReason(e.target.value)}
                      placeholder="Lý do thêm gói (lưu vào lịch sử giá)..."
                      className="hw-input max-w-sm text-xs"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCreateOpen(false)}
                        className="hw-btn-secondary px-3 py-1.5 text-xs"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={creating}
                        className="hw-btn-primary px-3.5 py-1.5 text-xs"
                      >
                        {creating ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Check className="h-3.5 w-3.5" />
                        )}
                        <span>Lưu gói tập mới</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Package Catalog List grouped by category */}
              {groupedItems.every((g) => g.rows.length === 0) ? (
                <div className="rounded-xl border border-dashed border-slate-700 py-10 text-center text-xs text-slate-400">
                  Chưa có gói tập nào trong danh mục.
                </div>
              ) : (
                groupedItems.map(
                  (group) =>
                    group.rows.length > 0 && (
                      <section key={group.category} className="space-y-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${getCategoryBadgeClass(group.category)}`}
                          >
                            {group.title}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            {group.rows.length} gói
                          </span>
                        </div>

                        <div className="space-y-2">
                          {group.rows.map((item) => {
                            const cat = item.category ?? inferPackageCategory(item.packageType)
                            const unlimited =
                              item.isUnlimited !== undefined
                                ? item.isUnlimited
                                : item.totalSessions === null &&
                                  cat !== 'trial' &&
                                  cat !== 'challenge'
                            const isEditing = editingId === item.id

                            return (
                              <div
                                key={item.id}
                                className={`rounded-xl border p-3.5 transition-colors ${
                                  item.isActive
                                    ? 'border-slate-800 bg-slate-900/75'
                                    : 'border-slate-800/60 bg-slate-950/60 opacity-75'
                                }`}
                              >
                                {isEditing ? (
                                  <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-bold text-sky-300">
                                        Đang chỉnh sửa: {item.packageType}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingId(null)
                                          setEditError(null)
                                        }}
                                        className="text-xs text-slate-400 hover:text-slate-200"
                                      >
                                        Hủy sửa
                                      </button>
                                    </div>

                                    {editError && (
                                      <div className="rounded-lg border border-rose-700/60 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
                                        {editError}
                                      </div>
                                    )}

                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                      <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                                          Tên gói (*)
                                        </label>
                                        <input
                                          type="text"
                                          value={editName}
                                          onChange={(e) => setEditName(e.target.value)}
                                          className="hw-input text-xs"
                                        />
                                      </div>
                                      <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                                          Phân nhóm Phễu
                                        </label>
                                        <select
                                          value={editCategory}
                                          onChange={(e) =>
                                            setEditCategory(e.target.value as PackageCatalogCategory)
                                          }
                                          className="hw-input text-xs"
                                        >
                                          <option value="official">Gói chính thức</option>
                                          <option value="challenge">Challenge</option>
                                          <option value="trial">Trial (Tập thử)</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                                          Giá niêm yết (VND)
                                        </label>
                                        <input
                                          type="number"
                                          min={0}
                                          step={1}
                                          value={editPrice}
                                          onChange={(e) => setEditPrice(e.target.value)}
                                          className="hw-input text-xs tabular-nums"
                                        />
                                        <span className="mt-0.5 block text-[11px] font-semibold text-sky-400">
                                          {formatRevenueVnd(
                                            Math.max(0, Math.round(Number(editPrice) || 0))
                                          )}
                                        </span>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                                      <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                                          Số buổi
                                        </label>
                                        <div className="flex items-center gap-2">
                                          <input
                                            type="number"
                                            min={1}
                                            step={1}
                                            disabled={editUnlimited}
                                            value={editUnlimited ? '' : editSessions}
                                            onChange={(e) => setEditSessions(e.target.value)}
                                            placeholder={editUnlimited ? 'Không giới hạn' : 'VD: 12'}
                                            className="hw-input text-xs tabular-nums disabled:opacity-50"
                                          />
                                          <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[11px] text-slate-300">
                                            <input
                                              type="checkbox"
                                              checked={editUnlimited}
                                              onChange={(e) => setEditUnlimited(e.target.checked)}
                                              className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 text-sky-500"
                                            />
                                            Không GH
                                          </label>
                                        </div>
                                      </div>
                                      <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                                          Thời hạn mặc định (ngày)
                                        </label>
                                        <input
                                          type="number"
                                          min={0}
                                          step={1}
                                          value={editDurationDays}
                                          onChange={(e) => setEditDurationDays(e.target.value)}
                                          placeholder="Để trống nếu không cố định"
                                          className="hw-input text-xs tabular-nums"
                                        />
                                      </div>
                                      <div>
                                        <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                                          Ghi chú gói
                                        </label>
                                        <input
                                          type="text"
                                          value={editNotes}
                                          onChange={(e) => setEditNotes(e.target.value)}
                                          placeholder="Mô tả / chiến dịch..."
                                          className="hw-input text-xs"
                                        />
                                      </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                      <input
                                        type="text"
                                        value={editReason}
                                        onChange={(e) => setEditReason(e.target.value)}
                                        placeholder="Lý do điều chỉnh giá / thông tin (lưu lịch sử)..."
                                        className="hw-input max-w-sm text-xs"
                                      />
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingId(null)
                                            setEditError(null)
                                          }}
                                          className="hw-btn-secondary px-3 py-1.5 text-xs"
                                        >
                                          Hủy
                                        </button>
                                        <button
                                          type="button"
                                          disabled={savingEdit}
                                          onClick={() => void handleSaveEdit(item)}
                                          className="hw-btn-primary px-3.5 py-1.5 text-xs"
                                        >
                                          {savingEdit ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                            <Check className="h-3.5 w-3.5" />
                                          )}
                                          <span>Lưu thay đổi</span>
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-bold text-slate-100">
                                          {item.packageType}
                                        </span>
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${getCategoryBadgeClass(cat)}`}
                                        >
                                          {getPackageCategoryBadgeLabel(cat)}
                                        </span>
                                        <span
                                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                            item.isActive
                                              ? 'bg-emerald-950/70 text-emerald-300 ring-1 ring-emerald-700/50'
                                              : 'bg-slate-800 text-slate-400 ring-1 ring-slate-700'
                                          }`}
                                        >
                                          {item.isActive ? 'Đang bán' : 'Đã ẩn'}
                                        </span>
                                      </div>
                                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-400">
                                        <span>
                                          Số buổi:{' '}
                                          <strong className="text-slate-200">
                                            {unlimited
                                              ? 'Không giới hạn'
                                              : item.totalSessions !== null
                                                ? `${item.totalSessions} buổi`
                                                : 'Tuỳ chỉnh'}
                                          </strong>
                                        </span>
                                        <span>
                                          Thời hạn:{' '}
                                          <strong className="text-slate-200">
                                            {item.defaultDurationDays !== null
                                              ? `${item.defaultDurationDays} ngày`
                                              : 'Linh hoạt'}
                                          </strong>
                                        </span>
                                        {item.notes && (
                                          <span className="inline-flex items-center gap-1 text-sky-300/90">
                                            <Info className="h-3 w-3 shrink-0" />
                                            {item.notes}
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-3">
                                      <div className="text-right">
                                        <div className="text-[10.5px] uppercase tracking-wider text-slate-500">
                                          Giá niêm yết
                                        </div>
                                        <div className="text-sm font-extrabold tabular-nums text-sky-300">
                                          {formatRevenueVnd(item.listedPrice)}
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => startEditRow(item)}
                                          className="hw-btn-secondary px-2.5 py-1.5 text-xs"
                                        >
                                          <Pencil className="h-3 w-3 text-sky-400" />
                                          <span>Sửa giá</span>
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => setToggleTarget(item)}
                                          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                            item.isActive
                                              ? 'border-amber-700/60 bg-amber-950/30 text-amber-300 hover:bg-amber-950/60'
                                              : 'border-emerald-700/60 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-950/60'
                                          }`}
                                        >
                                          {item.isActive ? (
                                            <>
                                              <Archive className="h-3 w-3" />
                                              <span>Ẩn gói</span>
                                            </>
                                          ) : (
                                            <>
                                              <ArchiveRestore className="h-3 w-3" />
                                              <span>Mở bán lại</span>
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </section>
                    )
                )
              )}
            </div>
          ) : history.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 py-12 text-center text-xs text-slate-400">
              Chưa có lịch sử điều chỉnh giá nào được ghi nhận.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-slate-900/90 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <tr className="border-b border-slate-800">
                    <th className="px-3 py-2.5">Thời gian</th>
                    <th className="px-3 py-2.5">Gói tập</th>
                    <th className="px-3 py-2.5">Thao tác</th>
                    <th className="px-3 py-2.5">Thay đổi giá</th>
                    <th className="px-3 py-2.5">Lý do</th>
                    <th className="px-3 py-2.5">Người thực hiện</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {history.map((h) => {
                    const badge = ACTION_BADGE_MAP[h.action] ?? {
                      label: h.action,
                      className: 'bg-slate-800 text-slate-300'
                    }
                    const hasPriceChange =
                      h.oldPrice !== null &&
                      h.newPrice !== null &&
                      h.oldPrice !== h.newPrice
                    return (
                      <tr key={h.id} className="hover:bg-slate-900/50">
                        <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-400">
                          {formatHistoryTimestamp(h.changedAt)}
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-100">
                          {h.packageName}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-bold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                          {hasPriceChange ? (
                            <span>
                              <span className="text-slate-400 line-through">
                                {formatRevenueVnd(h.oldPrice!)}
                              </span>{' '}
                              <span className="text-slate-500">→</span>{' '}
                              <span className="font-bold text-sky-300">
                                {formatRevenueVnd(h.newPrice!)}
                              </span>
                            </span>
                          ) : h.newPrice !== null ? (
                            <span className="font-semibold text-slate-200">
                              {formatRevenueVnd(h.newPrice)}
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-300">{h.reason || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-slate-300">
                          {h.changedByName || 'Admin'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-slate-900/60 px-5 py-3">
          <span className="text-[11px] text-slate-400">
            Không hỗ trợ xóa cứng gói tập để bảo toàn toàn vẹn lịch sử hội viên và doanh thu.
          </span>
          <button type="button" onClick={onClose} className="hw-btn-secondary px-3.5 py-1.5 text-xs">
            Đóng
          </button>
        </div>
      </div>

      {/* Confirmation dialog for Archive / Restore */}
      <ConfirmActionModal
        open={Boolean(toggleTarget)}
        title={
          toggleTarget?.isActive
            ? `Ẩn gói "${toggleTarget.packageType}" khỏi form đăng ký mới?`
            : `Mở bán lại gói "${toggleTarget?.packageType ?? ''}"?`
        }
        description={
          toggleTarget?.isActive ? (
            <span>
              Gói <strong>{toggleTarget.packageType}</strong> sẽ ngừng hiển thị ở các form tạo
              mới/gia hạn. Toàn bộ học viên đang dùng gói này và báo cáo doanh thu lịch sử vẫn giữ
              nguyên 100%.
            </span>
          ) : (
            <span>
              Gói <strong>{toggleTarget?.packageType}</strong> sẽ hiển thị trở lại trong danh sách
              chọn gói tập mới.
            </span>
          )
        }
        confirmLabel={toggleTarget?.isActive ? 'Ẩn gói (Ngừng bán)' : 'Mở bán lại'}
        variant={toggleTarget?.isActive ? 'danger' : 'primary'}
        busy={toggling}
        onConfirm={() => void handleConfirmToggleActive()}
        onCancel={() => {
          if (!toggling) setToggleTarget(null)
        }}
      />
    </div>
  )
}
