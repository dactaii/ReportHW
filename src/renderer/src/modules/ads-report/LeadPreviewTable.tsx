import { useEffect, useState } from 'react'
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
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
        Đã hẹn đến tập
      </span>
    )
  }

  if (status === 'Đang cân nhắc') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-300">
        Đang cân nhắc
      </span>
    )
  }

  return (
    <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
      Chưa hẹn
    </span>
  )
}

export function LeadPreviewTable({
  rows,
  onToggleRowApproved,
  onToggleAllApproved,
  onCopyText,
  onOpenMessengerLink
}: {
  rows: LeadRow[]
  onToggleRowApproved: (id: string) => void
  onToggleAllApproved: (checked: boolean) => void
  onCopyText: (label: string, text: string) => void
  onOpenMessengerLink: (url: string) => void
}): JSX.Element {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null)
  const [transcriptModalRow, setTranscriptModalRow] = useState<LeadRow | null>(null)

  const allApproved = rows.length > 0 && rows.every((r) => r.approved)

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
    const menuHeight = 165
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12)
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12)
    setContextMenu({ x, y, row })
  }

  return (
    <>
      <div className="relative flex-1 overflow-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            <tr>
              <th className="w-9 px-3 py-2.5 text-center">
                <input
                  type="checkbox"
                  checked={allApproved}
                  onChange={(e) => onToggleAllApproved(e.target.checked)}
                  title="Chọn / bỏ chọn tất cả dòng đang hiển thị"
                  className="h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-900 dark:border-zinc-700 dark:accent-emerald-500"
                />
              </th>
              <th className="w-32 px-3 py-2.5">Thời gian</th>
              <th className="w-40 px-3 py-2.5">Khách hàng</th>
              <th className="w-28 px-3 py-2.5">Số điện thoại</th>
              <th className="w-36 px-3 py-2.5">Nguồn Ads</th>
              <th className="w-36 px-3 py-2.5">Loại tệp khách</th>
              <th className="w-34 px-3 py-2.5">Trạng thái hẹn</th>
              <th className="w-40 px-3 py-2.5">Chi tiết lịch hẹn</th>
              <th className="px-3 py-2.5">Tóm tắt AI</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
            {rows.map((row) => (
              <tr
                key={row.id}
                onContextMenu={(e) => handleContextMenu(e, row)}
                className={`transition-colors duration-100 hover:bg-zinc-50/90 dark:hover:bg-zinc-800/40 ${
                  !row.approved ? 'opacity-60' : ''
                }`}
              >
                <td className="px-3 py-2.5 text-center align-top">
                  <input
                    type="checkbox"
                    checked={row.approved}
                    onChange={() => onToggleRowApproved(row.id)}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-zinc-300 accent-zinc-900 dark:border-zinc-700 dark:accent-emerald-500"
                  />
                </td>

                <td className="px-3 py-2.5 align-top font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  {row.thoiGianTuongTac}
                </td>

                <td className="px-3 py-2.5 align-top">
                  <div className="flex items-start justify-between gap-1">
                    <span className="font-medium text-zinc-900 select-text dark:text-zinc-100">
                      {row.tenKhachHang}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenMessengerLink(row.conversationLink)}
                      title="Mở hội thoại Messenger trên trình duyệt"
                      className="shrink-0 rounded p-0.5 text-zinc-400 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                  {row.analysisError && (
                    <span
                      title={row.analysisError}
                      className="mt-1 inline-flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400"
                    >
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      Cần kiểm tra lại
                    </span>
                  )}
                </td>

                <td className="px-3 py-2.5 align-top font-mono select-text">
                  {row.soDienThoai ? (
                    <button
                      type="button"
                      onClick={() => onCopyText('số điện thoại', row.soDienThoai)}
                      title="Nhấn để sao chép SĐT"
                      className="inline-flex items-center gap-1 rounded bg-emerald-50/70 px-1.5 py-0.5 text-xs font-medium text-emerald-700 transition-colors duration-150 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                    >
                      <Phone className="h-3 w-3" />
                      {row.soDienThoai}
                    </button>
                  ) : (
                    <span className="text-zinc-400 dark:text-zinc-600">—</span>
                  )}
                </td>

                <td className="px-3 py-2.5 align-top">
                  {row.adMatchMethod === 'marker' ? (
                    <span
                      title="Nhận diện chính xác qua icon đầu tin nhắn"
                      className="inline-flex max-w-full items-center gap-1 truncate rounded-md border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                    >
                      {row.matchedMarker && <span className="shrink-0">{row.matchedMarker}</span>}
                      <span className="truncate">{row.nguonAds}</span>
                    </span>
                  ) : (
                    <span
                      title="Phân loại bằng AI"
                      className="inline-block max-w-full truncate rounded-md border border-zinc-200 bg-zinc-100/80 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      {row.nguonAds}
                    </span>
                  )}
                </td>

                <td className="px-3 py-2.5 align-top">
                  <span className="inline-block max-w-full truncate rounded-md border border-indigo-200/70 bg-indigo-50/70 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300">
                    {row.loaiTepKhach}
                  </span>
                </td>

                <td className="px-3 py-2.5 align-top">
                  <StatusBadge status={row.daHenDen} />
                </td>

                <td className="px-3 py-2.5 align-top text-zinc-700 select-text dark:text-zinc-300">
                  {row.chiTietLichHen || <span className="text-zinc-400 dark:text-zinc-600">—</span>}
                </td>

                <td className="px-3 py-2.5 align-top text-zinc-600 select-text dark:text-zinc-300">
                  <div className="flex items-start justify-between gap-2">
                    <span className="leading-relaxed">{row.tomTat}</span>
                    <button
                      type="button"
                      onClick={() => setTranscriptModalRow(row)}
                      title="Xem nội dung hội thoại gốc"
                      className="shrink-0 rounded p-1 text-zinc-400 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                    >
                      <MessageSquareText className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Right-click Desktop Context Menu */}
      {contextMenu && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-56 rounded-md border border-zinc-200 bg-white py-1 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          <div className="border-b border-zinc-100 px-3 py-1.5 text-[11px] font-semibold text-zinc-500 truncate dark:border-zinc-800 dark:text-zinc-400">
            {contextMenu.row.tenKhachHang}
          </div>
          <button
            type="button"
            disabled={!contextMenu.row.soDienThoai}
            onClick={() => {
              onCopyText('số điện thoại', contextMenu.row.soDienThoai)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-zinc-700 transition-colors duration-100 hover:bg-zinc-100 disabled:opacity-40 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Phone className="h-3.5 w-3.5 text-zinc-400" />
            Sao chép số điện thoại
          </button>
          <button
            type="button"
            onClick={() => {
              onCopyText('tóm tắt AI', contextMenu.row.tomTat)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-zinc-700 transition-colors duration-100 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Copy className="h-3.5 w-3.5 text-zinc-400" />
            Sao chép tóm tắt AI
          </button>
          <button
            type="button"
            onClick={() => {
              setTranscriptModalRow(contextMenu.row)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-zinc-700 transition-colors duration-100 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <MessageSquareText className="h-3.5 w-3.5 text-zinc-400" />
            Xem nội dung hội thoại gốc
          </button>
          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
          <button
            type="button"
            onClick={() => {
              onOpenMessengerLink(contextMenu.row.conversationLink)
              setContextMenu(null)
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-zinc-700 transition-colors duration-100 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
            Mở hội thoại trên trình duyệt
          </button>
        </div>
      )}

      {/* Lightweight Transcript Preview Modal */}
      {transcriptModalRow && (
        <div
          onClick={() => setTranscriptModalRow(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Hội thoại: {transcriptModalRow.tenKhachHang}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Cập nhật cuối: {transcriptModalRow.thoiGianTuongTac} (UTC+7)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTranscriptModalRow(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto bg-zinc-50 p-4 font-mono text-xs whitespace-pre-wrap leading-relaxed text-zinc-800 select-text dark:bg-zinc-950 dark:text-zinc-200">
              {transcriptModalRow.transcript || 'Không có nội dung tin nhắn văn bản.'}
            </div>
            <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
              <span className="text-[11px] text-zinc-500">Nhấn Esc để đóng</span>
              <button
                type="button"
                onClick={() => onOpenMessengerLink(transcriptModalRow.conversationLink)}
                className="hw-btn-secondary text-xs"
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
