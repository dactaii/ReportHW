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
    <div className="shrink-0 border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      {/* Compact status bar header (always visible, hidden log body by default) */}
      <div className="flex h-8 items-center justify-between px-4 text-xs">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-zinc-600 transition-colors duration-150 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <Terminal className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="font-medium">Nhật ký hoạt động ({logs.length})</span>
          {errorCount > 0 && (
            <span className="rounded bg-red-100 px-1.5 py-0.2 text-[10px] font-medium text-red-700 dark:bg-red-950/70 dark:text-red-300">
              {errorCount} lỗi
            </span>
          )}
          {latest && !expanded && (
            <span className="truncate text-zinc-400 dark:text-zinc-500">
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
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <FolderOpen className="h-3 w-3" />
                Mở thư mục Logs
              </button>
              <button
                type="button"
                onClick={onClearView}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <Trash2 className="h-3 w-3" />
                Xóa màn hình
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="rounded p-1 text-zinc-500 transition-colors duration-150 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={expanded ? 'Thu gọn nhật ký' : 'Mở rộng nhật ký'}
          >
            {expanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Expandable log stream */}
      {expanded && (
        <div className="h-44 overflow-y-auto border-t border-zinc-200 bg-zinc-950 px-4 py-2 font-mono text-[11px] leading-relaxed text-zinc-300 select-text dark:border-zinc-800">
          {logs.length === 0 ? (
            <p className="text-zinc-500">Chưa có bản ghi hoạt động nào trong phiên làm việc này.</p>
          ) : (
            logs.map((entry) => {
              const badgeColor =
                entry.level === 'error'
                  ? 'text-red-400'
                  : entry.level === 'warn'
                    ? 'text-amber-400'
                    : 'text-emerald-400'
              const timeStr = entry.timestamp.slice(11, 19)
              return (
                <div key={entry.id} className="flex gap-2 py-0.5">
                  <span className="shrink-0 text-zinc-500">{timeStr}</span>
                  <span className={`w-11 shrink-0 uppercase ${badgeColor}`}>{entry.level}</span>
                  <span className="shrink-0 text-zinc-400">[{entry.scope}]</span>
                  <span className="break-all text-zinc-200">{entry.message}</span>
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
