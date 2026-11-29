import { useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, FolderOpen, Terminal, Trash2 } from 'lucide-react'
import type { LogEntry } from '@shared/types'

export function LogDrawer({
  logs,
  expanded,
  onToggle,
  onClearView,
  onOpenLogsFolder
}: {
  logs: LogEntry[]
  expanded: boolean
  onToggle: () => void
  onClearView: () => void
  onOpenLogsFolder: () => void
}): JSX.Element {
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (expanded) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' })
    }
  }, [logs.length, expanded])

  const latest = logs[logs.length - 1]
  const errorCount = logs.filter((l) => l.level === 'error').length

  return (
    <div className="shrink-0 border-t border-[#E6ECF5] bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Compact status bar header */}
      <div className="flex h-8 items-center justify-between px-4 text-xs">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-[#64748B] transition-colors duration-150 hover:text-[#0D6EFD] dark:text-slate-400 dark:hover:text-sky-400"
        >
          <Terminal className="h-3.5 w-3.5 shrink-0 text-[#1677FF] dark:text-sky-400" />
          <span className="font-semibold text-[#1E293B] dark:text-slate-200">
            Nhật ký hệ thống ({logs.length})
          </span>
          {errorCount > 0 && (
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
              {errorCount} lỗi
            </span>
          )}
          {latest && !expanded && (
            <span className="truncate text-[#64748B] dark:text-slate-500">
              — [{latest.scope}] {latest.message}
            </span>
          )}
        </button>

        <div className="flex items-center gap-2">
          {expanded && (
            <>
              <button
                type="button"
                onClick={onOpenLogsFolder}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[#475569] transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-[#0D6EFD] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-sky-400"
              >
                <FolderOpen className="h-3 w-3 text-[#1677FF]" />
                Mở thư mục Logs
              </button>
              <button
                type="button"
                onClick={onClearView}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[#475569] transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-rose-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" />
                Xóa màn hình
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="rounded-lg p-1 text-[#64748B] transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-[#0D6EFD] dark:hover:bg-slate-800"
            aria-label={expanded ? 'Thu gọn nhật ký' : 'Mở rộng nhật ký'}
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable log stream */}
      {expanded && (
        <div className="h-44 overflow-y-auto border-t border-[#E6ECF5] bg-[#0F172A] px-4 py-2 font-mono text-[11px] leading-relaxed text-slate-300 select-text dark:border-slate-800">
          {logs.length === 0 ? (
            <p className="text-slate-500">Chưa có bản ghi hoạt động nào trong phiên làm việc này.</p>
          ) : (
            logs.map((entry) => {
              const badgeColor =
                entry.level === 'error'
                  ? 'text-rose-400'
                  : entry.level === 'warn'
                    ? 'text-amber-400'
                    : 'text-sky-400'
              const timeStr = entry.timestamp.slice(11, 19)
              return (
                <div key={entry.id} className="flex gap-2 py-0.5">
                  <span className="shrink-0 text-slate-500">{timeStr}</span>
                  <span className={`w-11 shrink-0 font-bold uppercase ${badgeColor}`}>
                    {entry.level}
                  </span>
                  <span className="shrink-0 text-slate-400">[{entry.scope}]</span>
                  <span className="break-all text-slate-200">{entry.message}</span>
                </div>
              )
            })
          )}
          <div ref={bottomRef} />
        </div>
      )}
    </div>
  )
}
