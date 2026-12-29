import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, FolderOpen, Terminal, Trash2, X } from 'lucide-react'
import type { LogEntry, LogLevel } from '@shared/types'

export function LogViewerModal({
  open,
  logs,
  onClose,
  onClearView,
  onOpenLogsFolder
}: {
  open: boolean
  logs: LogEntry[]
  onClose: () => void
  onClearView: () => void
  onOpenLogsFolder: () => void
}): JSX.Element | null {
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const [levelFilter, setLevelFilter] = useState<'all' | LogLevel>('all')
  const [copied, setCopied] = useState(false)

  const filteredLogs = useMemo(() => {
    if (levelFilter === 'all') return logs
    return logs.filter((l) => l.level === levelFilter)
  }, [logs, levelFilter])

  useEffect(() => {
    if (!open) return
    bottomRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [filteredLogs.length, open])

  useEffect(() => {
    if (!open) return
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const errorCount = logs.filter((l) => l.level === 'error').length
  const warnCount = logs.filter((l) => l.level === 'warn').length

  const handleCopyAll = (): void => {
    const text = filteredLogs
      .map((l) => `${l.timestamp} [${l.level.toUpperCase()}] [${l.scope}] ${l.message}`)
      .join('\n')
    void navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="hw-card flex h-[78vh] w-full max-w-4xl flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6ECF5] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-400">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Nhật ký hệ thống ({logs.length} dòng)
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Theo dõi trạng thái kết nối, đồng bộ Realtime và chẩn đoán sự cố
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 text-xs dark:border-slate-700 dark:bg-slate-950">
              {(
                [
                  { id: 'all', label: `Tất cả (${logs.length})` },
                  { id: 'info', label: 'Info' },
                  { id: 'warn', label: `Warn (${warnCount})` },
                  { id: 'error', label: `Error (${errorCount})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLevelFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                    levelFilter === tab.id
                      ? 'bg-[#0D6EFD] text-white'
                      : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Đóng nhật ký hệ thống"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Log Stream */}
        <div className="flex-1 overflow-y-auto bg-[#F8FAFC] px-4 py-3 font-mono text-xs leading-relaxed text-[#334155] select-text">
          {filteredLogs.length === 0 ? (
            <p className="text-[#94A3B8]">Không có bản ghi nào khớp bộ lọc trong phiên làm việc này.</p>
          ) : (
            filteredLogs.map((entry) => {
              const badgeColor =
                entry.level === 'error'
                  ? 'text-rose-600'
                  : entry.level === 'warn'
                    ? 'text-amber-600'
                    : 'text-[#2580F5]'
              const timeStr = entry.timestamp.slice(11, 19)
              return (
                <div key={entry.id} className="flex gap-2.5 border-b border-[#F1F5F9] py-1 last:border-b-0">
                  <span className="shrink-0 text-[#94A3B8]">{timeStr}</span>
                  <span className={`w-12 shrink-0 font-bold uppercase ${badgeColor}`}>
                    {entry.level}
                  </span>
                  <span className="shrink-0 text-[#64748B]">[{entry.scope}]</span>
                  <span className="break-all text-[#0F172A]">{entry.message}</span>
                </div>
              )
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6ECF5] bg-[#F8FAFC] px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onOpenLogsFolder} className="hw-btn-secondary text-xs">
              <FolderOpen className="h-3.5 w-3.5 text-[#1677FF]" />
              <span>Mở thư mục Logs</span>
            </button>
            <button
              type="button"
              onClick={handleCopyAll}
              disabled={filteredLogs.length === 0}
              className="hw-btn-secondary text-xs"
            >
              <Copy className="h-3.5 w-3.5 text-[#1677FF]" />
              <span>{copied ? 'Đã sao chép!' : 'Sao chép nhật ký'}</span>
            </button>
            <button
              type="button"
              onClick={onClearView}
              disabled={logs.length === 0}
              className="hw-btn-secondary text-xs text-rose-600 hover:text-rose-700 dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa màn hình</span>
            </button>
          </div>

          <button type="button" onClick={onClose} className="hw-btn-primary text-xs">
            Đóng
          </button>
        </div>
      </div>
    </div>
  )
}
