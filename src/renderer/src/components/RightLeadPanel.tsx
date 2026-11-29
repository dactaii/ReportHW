import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Building2,
  Check,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  Download,
  FileSpreadsheet,
  Filter,
  Loader2,
  Plus,
  Search,
  Tag,
  Users
} from 'lucide-react'
import { getCustomerInitials } from '@shared/kpi'
import type { LeadRow } from '@shared/types'

const AVATAR_PALETTE = [
  'bg-sky-600 text-white',
  'bg-teal-600 text-white',
  'bg-indigo-600 text-white',
  'bg-amber-500 text-white',
  'bg-rose-600 text-white',
  'bg-emerald-600 text-white'
]

function getAvatarColorClass(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length]
}

export function RightLeadPanel({
  pageId,
  rows,
  selectedLeadId,
  collapsed,
  isScanning,
  isPushingSheets,
  onToggleCollapse,
  onSelectLead,
  onViewAllLeads,
  onPushSheets,
  onExportCsv,
  onOpenMarkerDrawer,
  onOpenSettings
}: {
  pageId?: string
  rows: LeadRow[]
  selectedLeadId: string | null
  collapsed: boolean
  isScanning: boolean
  isPushingSheets: boolean
  onToggleCollapse: () => void
  onSelectLead: (row: LeadRow) => void
  onViewAllLeads: () => void
  onPushSheets: () => void
  onExportCsv: () => void
  onOpenMarkerDrawer: () => void
  onOpenSettings: () => void
}): JSX.Element {
  const [quickSearch, setQuickSearch] = useState('')
  const [actionMenuOpen, setActionMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!actionMenuOpen) return
    const onDocClick = (e: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActionMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setActionMenuOpen(false)
    }
    window.addEventListener('mousedown', onDocClick)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [actionMenuOpen])

  const filteredCustomers = useMemo(() => {
    const q = quickSearch.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(
      (r) =>
        r.tenKhachHang.toLowerCase().includes(q) ||
        r.soDienThoai.toLowerCase().includes(q) ||
        r.nguonAds.toLowerCase().includes(q)
    )
  }, [quickSearch, rows])

  const approvedCount = useMemo(() => rows.filter((r) => r.approved).length, [rows])

  if (collapsed) {
    return (
      <aside className="hw-card flex h-full w-12 shrink-0 flex-col items-center justify-between py-3">
        <div className="flex flex-col items-center gap-2.5">
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Mở rộng bảng Khách hàng bên phải"
            className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#1677FF] transition-colors duration-150 hover:bg-[#DCEBFF] dark:bg-sky-950 dark:text-sky-400"
          >
            <ChevronsDown className="h-4 w-4 rotate-90" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title={
              pageId
                ? `The Happy Warriors - Kickboxing (ID: ${pageId})`
                : 'Cấu hình Fanpage trong Cài đặt'
            }
            className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-[#1677FF] dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <Building2 className="h-4 w-4" />
          </button>

          <div
            title={`${rows.length} khách hàng trong danh sách`}
            className="flex flex-col items-center gap-0.5 rounded-xl bg-[#F3F6FA] px-1.5 py-1.5 text-[10px] font-bold text-[#1E293B] dark:bg-slate-800 dark:text-slate-200"
          >
            <Users className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
            <span>{rows.length}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="text-[10px] font-semibold text-[#1677FF] [writing-mode:vertical-rl] hover:underline dark:text-sky-400"
        >
          Mở rộng
        </button>
      </aside>
    )
  }

  return (
    <aside className="flex h-full w-[268px] shrink-0 flex-col gap-3 overflow-hidden">
      {/* 1. Top Organization Card */}
      <div className="hw-card shrink-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Building2 className="h-4 w-4 shrink-0 text-[#1677FF] dark:text-sky-400" />
            <div className="min-w-0">
              <p
                title={
                  pageId
                    ? `The Happy Warriors - Kickboxing · Page ID: ${pageId}`
                    : 'The Happy Warriors - Kickboxing'
                }
                className="truncate text-[12px] font-semibold text-[#0D6EFD] dark:text-sky-400"
              >
                The Happy Warriors - Kickboxing
              </p>
              <p className="truncate text-[10px] text-[#64748B] dark:text-slate-400">
                {pageId ? `Page ID: ${pageId}` : 'Chưa kết nối Page ID'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Cài đặt Fanpage & Kết nối"
            className="rounded-lg p-1 text-slate-400 transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-[#1677FF] dark:hover:bg-slate-800"
          >
            <Filter className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="flex w-full items-center justify-center gap-1 border-t border-[#EEF2F7] py-1.5 text-[11.5px] font-semibold text-[#0D6EFD] transition-colors duration-150 hover:bg-[#F8FAFC] dark:border-slate-800 dark:text-sky-400 dark:hover:bg-slate-800/60"
        >
          <ChevronsUp className="h-3.5 w-3.5" />
          <span>Thu gọn</span>
        </button>
      </div>

      {/* 2. Action & Quick Lead List Card (KHÁCH HÀNG) */}
      <div className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Card Header + "+ Xuất dữ liệu" Popover Menu */}
        <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2.5">
          <span className="text-[12px] font-bold uppercase tracking-wide text-[#1E293B] dark:text-slate-100">
            KHÁCH HÀNG
          </span>

          <div ref={menuRef} className="relative">
            <div className="inline-flex items-center">
              <button
                type="button"
                onClick={() => setActionMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0B5ED7] px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm transition-colors duration-150 hover:bg-[#0A53BE]"
              >
                <Plus className="h-3 w-3" />
                <span>Xuất dữ liệu</span>
                <ChevronDown className="h-3 w-3 opacity-85" />
              </button>
            </div>

            {actionMenuOpen && (
              <div className="absolute right-0 z-30 mt-1.5 w-52 rounded-xl border border-[#E6ECF5] bg-white py-1.5 text-xs shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-900">
                <button
                  type="button"
                  disabled={approvedCount === 0 || isScanning || isPushingSheets}
                  onClick={() => {
                    setActionMenuOpen(false)
                    onPushSheets()
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left font-medium text-[#1E293B] transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] disabled:opacity-45 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <span className="flex items-center gap-2">
                    {isPushingSheets ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#1677FF]" />
                    ) : (
                      <FileSpreadsheet className="h-3.5 w-3.5 text-[#10B981]" />
                    )}
                    <span>Đẩy lên Google Sheets</span>
                  </span>
                  {approvedCount > 0 && (
                    <Check className="h-3.5 w-3.5 text-[#0D6EFD] dark:text-sky-400" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={rows.length === 0 || isScanning}
                  onClick={() => {
                    setActionMenuOpen(false)
                    onExportCsv()
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium text-[#1E293B] transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] disabled:opacity-45 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-[#F59E0B]" />
                  <span>Xuất file CSV</span>
                </button>

                <div className="my-1 border-t border-[#EEF2F7] dark:border-slate-800" />

                <button
                  type="button"
                  disabled={isScanning}
                  onClick={() => {
                    setActionMenuOpen(false)
                    onOpenMarkerDrawer()
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium text-[#1E293B] transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] disabled:opacity-45 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Tag className="h-3.5 w-3.5 text-[#1677FF]" />
                  <span>Quản lý Icon Ads</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Compact Search Box */}
        <div className="px-3.5 pb-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={quickSearch}
              onChange={(e) => setQuickSearch(e.target.value)}
              placeholder="Tìm kiếm khách hàng..."
              className="w-full rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] py-1.5 pr-3 pl-8 text-xs text-[#1E293B] placeholder:text-slate-400 transition-colors duration-150 focus:border-[#1677FF] focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>

        {/* Scrollable Vertical Lead List */}
        <div className="flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
          {rows.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-4 py-8 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EEF5FF] text-[#1677FF] dark:bg-slate-800 dark:text-sky-400">
                <Users className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-xs font-semibold text-[#1E293B] dark:text-slate-200">
                Chưa có danh sách khách
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#64748B] dark:text-slate-400">
                Nhấn <strong>Quét báo cáo</strong> để tải hội thoại và hiển thị danh sách khách hàng
                tại đây.
              </p>
            </div>
          ) : filteredCustomers.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[#64748B] dark:text-slate-400">
              Không khớp khách hàng nào.
            </p>
          ) : (
            filteredCustomers.map((row) => {
              const isSelected = selectedLeadId === row.id
              const statusDotColor =
                row.daHenDen === 'Đã hẹn đến tập'
                  ? 'bg-[#10B981]'
                  : row.daHenDen === 'Đang cân nhắc'
                    ? 'bg-[#F59E0B]'
                    : 'bg-slate-400'

              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => onSelectLead(row)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-150 ${
                    isSelected
                      ? 'bg-[#EEF5FF] ring-1 ring-[#BBD6FF] dark:bg-sky-950/60 dark:ring-sky-800'
                      : 'hover:bg-[#F3F6FA] dark:hover:bg-slate-800/60'
                  }`}
                >
                  {/* Circular Initials Avatar + Status Dot */}
                  <div className="relative shrink-0">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold shadow-sm ${getAvatarColorClass(
                        row.tenKhachHang
                      )}`}
                    >
                      {getCustomerInitials(row.tenKhachHang)}
                    </div>
                    <span
                      title={row.daHenDen}
                      className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 ${statusDotColor}`}
                    />
                  </div>

                  {/* 3-Line Customer Summary */}
                  <div className="min-w-0 flex-1 leading-snug">
                    <p className="truncate text-[12.5px] font-bold text-[#1E293B] dark:text-slate-100">
                      {row.tenKhachHang}
                    </p>
                    <p className="truncate text-[11px] text-[#64748B] dark:text-slate-400">
                      {row.matchedMarker ? `${row.matchedMarker} ` : ''}
                      {row.nguonAds || 'Chưa phân loại'}
                    </p>
                    <p className="truncate text-[11px] font-semibold text-[#0D6EFD] dark:text-sky-400">
                      {row.soDienThoai || row.thoiGianTuongTac}
                    </p>
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Footer: Xem tất cả */}
        <div className="border-t border-[#EEF2F7] py-2.5 text-center dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setQuickSearch('')
              onViewAllLeads()
            }}
            className="text-xs font-bold text-[#0D6EFD] transition-colors duration-150 hover:text-[#0A53BE] hover:underline dark:text-sky-400"
          >
            Xem tất cả {rows.length > 0 ? `(${rows.length})` : ''}
          </button>
        </div>
      </div>
    </aside>
  )
}
