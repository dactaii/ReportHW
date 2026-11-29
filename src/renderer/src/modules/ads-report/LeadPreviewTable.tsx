import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Copy,
  ExternalLink,
  MessageSquareText,
  Phone,
  X
} from 'lucide-react'
import type { AppointmentStatus, LeadRow } from '@shared/types'

interface ContextMenuState {
  x: number
  y: number
  row: LeadRow
}

function StatusBadge({ status }: { status: AppointmentStatus }): JSX.Element {
  if (status === 'Đã hẹn đến tập') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Đã hẹn đến tập
      </span>
    )
  }

  if (status === 'Đang cân nhắc') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Đang cân nhắc
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
      Chưa hẹn
    </span>
  )
}

export function LeadPreviewTable({
  rows,
  selectedLeadId,
  onSelectLeadId,
  onToggleRowApproved,
  onToggleAllApproved,
  onCopyText,
  onOpenMessengerLink
}: {
  rows: LeadRow[]
  selectedLeadId?: string | null
  onSelectLeadId?: (id: string | null) => void
  onToggleRowApproved: (id: string) => void
  onToggleAllApproved: (checked: boolean) => void
  onCopyText: (label: string, text: string) => void
  onOpenMessengerLink: (url: string) => void
}): JSX.Element {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [transcriptModalRow, setTranscriptModalRow] = useState<LeadRow | null>(null)
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map())

  const allApproved = rows.length > 0 && rows.every((r) => r.approved)

  useEffect(() => {
    if (!selectedLeadId) return
    const el = rowRefs.current.get(selectedLeadId)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [selectedLeadId, rows.length])

  useEffect(() => {
    const closeMenu = (): void => setContextMenu(null)
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        setContextMenu(null)
        setTranscriptModalRow(null)
      }
    }
    window.addEventListener('click', closeMenu)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('click', closeMenu)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const handleContextMenu = (e: React.MouseEvent, row: LeadRow): void => {
    e.preventDefault()
    const menuWidth = 240
    const menuHeight = 170
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12)
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12)
    setContextMenu({ x, y, row })
  }

  return (
    <>
      <div className="relative max-h-[470px] min-h-[260px] overflow-auto rounded-b-2xl">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-y border-[#E6ECF5] bg-[#F8FAFC] text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <tr>
              <th className="w-9 px-3 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={allApproved}
                  onChange={(e) => onToggleAllApproved(e.target.checked)}
                  title="Chọn / bỏ chọn tất cả dòng đang hiển thị"
                  className="h-3.5 w-3.5 rounded border-slate-300 accent-[#0D6EFD] dark:border-slate-700"
                />
              </th>
              <th className="w-32 px-3 py-2.5">Thời gian</th>
              <th className="w-40 px-3 py-2.5">Khách hàng</th>
              <th className="w-32 px-3 py-2.5">Số điện thoại</th>
              <th className="w-40 px-3 py-2.5">Nguồn Ads</th>
              <th className="w-36 px-3 py-2.5">Loại tệp khách</th>
              <th className="w-36 px-3 py-2.5">Trạng thái hẹn</th>
              <th className="w-40 px-3 py-2.5">Chi tiết lịch hẹn</th>
              <th className="px-3 py-2.5">Tóm tắt AI</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800/80">
            {rows.map((row) => {
              const isHighlighted = selectedLeadId === row.id
              return (
                <tr
                  key={row.id}
                  ref={(node) => {
                    if (node) rowRefs.current.set(row.id, node)
                    else rowRefs.current.delete(row.id)
                  }}
                  onClick={() =>
                    onSelectLeadId?.(isHighlighted ? null : row.id)
                  }
                  onContextMenu={(e) => handleContextMenu(e, row)}
                  className={`transition-colors duration-100 ${
                    isHighlighted
                      ? 'bg-[#EEF5FF] ring-1 ring-inset ring-[#BBD6FF] dark:bg-sky-950/50 dark:ring-sky-800'
                      : 'hover:bg-[#F8FAFC] dark:hover:bg-slate-800/40'
                  } ${!row.approved ? 'opacity-60' : ''}`}
                >
                  <td
                    onClick={(e) => e.stopPropagation()}
                    className="px-3 py-2.5 text-center align-top"
                  >
                    <input
                      type="checkbox"
                      checked={row.approved}
                      onChange={() => onToggleRowApproved(row.id)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 accent-[#0D6EFD] dark:border-slate-700"
                    />
                  </td>

                  <td className="px-3 py-2.5 align-top font-mono text-[11px] text-[#64748B] dark:text-slate-400">
                    {row.thoiGianTuongTac}
                  </td>

                  <td className="px-3 py-2.5 align-top">
                    <div className="flex items-start justify-between gap-1">
                      <span className="font-semibold text-[#1E293B] select-text dark:text-slate-100">
                        {row.tenKhachHang}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onOpenMessengerLink(row.conversationLink)
                        }}
                        title="Mở hội thoại Messenger trên trình duyệt"
                        className="shrink-0 rounded-md p-0.5 text-slate-400 transition-colors duration-150 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:hover:bg-slate-700 dark:hover:text-sky-400"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                    {row.analysisError && (
                      <span
                        title={row.analysisError}
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-400"
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        Cần kiểm tra lại
                      </span>
                    )}
                  </td>

                  <td
                    onClick={(e) => e.stopPropagation()}
                    className="px-3 py-2.5 align-top font-mono select-text"
                  >
                    {row.soDienThoai ? (
                      <button
                        type="button"
                        onClick={() => onCopyText('số điện thoại', row.soDienThoai)}
                        title="Nhấn để sao chép SĐT"
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200/80 bg-[#EEF5FF] px-2 py-0.5 text-xs font-semibold text-[#0D6EFD] transition-colors duration-150 hover:bg-[#DCEBFF] dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300"
                      >
                        <Phone className="h-3 w-3" />
                        {row.soDienThoai}
                      </button>
                    ) : (
                      <span className="text-slate-400 dark:text-slate-600">—</span>
                    )}
                  </td>

                  <td className="px-3 py-2.5 align-top">
                    {row.adMatchMethod === 'marker' ? (
                      <span
                        title="Nhận diện chính xác qua icon đầu tin nhắn"
                        className="inline-flex max-w-full items-center gap-1 truncate rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-[#0B5ED7] dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-200"
                      >
                        {row.matchedMarker && <span className="shrink-0">{row.matchedMarker}</span>}
                        <span className="truncate">{row.nguonAds}</span>
                      </span>
                    ) : (
                      <span
                        title="Phân loại bằng AI"
                        className="inline-block max-w-full truncate rounded-lg border border-slate-200 bg-slate-100/80 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        {row.nguonAds}
                      </span>
                    )}
                  </td>

                  <td className="px-3 py-2.5 align-top">
                    <span className="inline-block max-w-full truncate rounded-lg border border-indigo-200/70 bg-indigo-50/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300">
                      {row.loaiTepKhach}
                    </span>
                  </td>

                  <td className="px-3 py-2.5 align-top">
                    <StatusBadge status={row.daHenDen} />
                  </td>

                  <td className="px-3 py-2.5 align-top text-[#1E293B] select-text dark:text-slate-300">
                    {row.chiTietLichHen || <span className="text-slate-400 dark:text-slate-600">—</span>}
                  </td>

                  <td className="px-3 py-2.5 align-top text-[#475569] select-text dark:text-slate-300">
                    <div className="flex items-start justify-between gap-2">
                      <span className="leading-relaxed">{row.tomTat}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setTranscriptModalRow(row)
                        }}
                        title="Xem nội dung hội thoại gốc"
                        className="shrink-0 rounded-lg p-1 text-slate-400 transition-colors duration-150 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                      >
                        <MessageSquareText className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Right-click Desktop Context Menu */}
      {contextMenu && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-56 rounded-xl border border-[#E6ECF5] bg-white py-1.5 text-xs shadow-[0_8px_24px_rgba(15,23,42,0.12)] dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="border-b border-[#EEF2F7] px-3 py-1.5 text-[11px] font-bold text-[#1E293B] truncate dark:border-slate-800 dark:text-slate-200">
            {contextMenu.row.tenKhachHang}
          </div>
          <button
            type="button"
            disabled={!contextMenu.row.soDienThoai}
            onClick={() => {
              onCopyText('số điện thoại', contextMenu.row.soDienThoai)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium text-[#1E293B] transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Phone className="h-3.5 w-3.5 text-[#1677FF]" />
            Sao chép số điện thoại
          </button>
          <button
            type="button"
            onClick={() => {
              onCopyText('tóm tắt AI', contextMenu.row.tomTat)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium text-[#1E293B] transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3.5 w-3.5 text-[#1677FF]" />
            Sao chép tóm tắt AI
          </button>
          <button
            type="button"
            onClick={() => {
              setTranscriptModalRow(contextMenu.row)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium text-[#1E293B] transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <MessageSquareText className="h-3.5 w-3.5 text-[#1677FF]" />
            Xem nội dung hội thoại gốc
          </button>
          <div className="my-1 border-t border-[#EEF2F7] dark:border-slate-800" />
          <button
            type="button"
            onClick={() => {
              onOpenMessengerLink(contextMenu.row.conversationLink)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left font-medium text-[#1E293B] transition-colors duration-100 hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#1677FF]" />
            Mở hội thoại trên trình duyệt
          </button>
        </div>
      )}

      {/* Lightweight Transcript Preview Modal */}
      {transcriptModalRow && (
        <div
          onClick={() => setTranscriptModalRow(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-[#E6ECF5] px-5 py-3.5 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  Hội thoại: {transcriptModalRow.tenKhachHang}
                </h3>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Cập nhật cuối: {transcriptModalRow.thoiGianTuongTac} (UTC+7)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTranscriptModalRow(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-[#F3F6FA] hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto bg-[#F8FAFC] p-4 font-mono text-xs whitespace-pre-wrap leading-relaxed text-[#1E293B] select-text dark:bg-slate-950 dark:text-slate-200">
              {transcriptModalRow.transcript || 'Không có nội dung tin nhắn văn bản.'}
            </div>
            <div className="flex items-center justify-between border-t border-[#E6ECF5] px-5 py-3 dark:border-slate-800">
              <span className="text-[11px] text-[#64748B]">Nhấn Esc để đóng</span>
              <button
                type="button"
                onClick={() => onOpenMessengerLink(transcriptModalRow.conversationLink)}
                className="hw-btn-primary text-xs"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Mở trong Messenger
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
