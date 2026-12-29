import { useState } from 'react'
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RotateCw,
  Sparkles,
  X
} from 'lucide-react'
import type { AppUpdateStatus } from '@shared/types'
import { formatBytes, formatDownloadSpeed } from '@shared/updater-helpers'

export function UpdateBanner({
  status,
  dismissedVersion,
  onDownload,
  onQuitAndInstall,
  onOpenReleasePage,
  onDismiss
}: {
  status: AppUpdateStatus | null
  dismissedVersion: string | null
  onDownload: () => void
  onQuitAndInstall: () => void
  onOpenReleasePage: (url: string) => void
  onDismiss: (version: string) => void
}): JSX.Element | null {
  const [notesExpanded, setNotesExpanded] = useState(false)

  if (!status) return null

  const { phase, currentVersion, availableVersion, releaseNotes, releaseUrl } = status

  const isVisiblePhase =
    phase === 'available' ||
    phase === 'downloading' ||
    phase === 'downloaded' ||
    phase === 'unsupported-portable'

  if (!isVisiblePhase) return null

  if (
    phase !== 'downloading' &&
    availableVersion &&
    dismissedVersion === availableVersion &&
    phase !== 'downloaded'
  ) {
    return null
  }

  if (phase === 'downloading') {
    const percent = Math.max(0, Math.min(100, status.downloadPercent ?? 0))
    const transferred = formatBytes(status.transferredBytes ?? 0)
    const total = status.totalBytes ? formatBytes(status.totalBytes) : '…'
    const speed = formatDownloadSpeed(status.bytesPerSecond ?? 0)

    return (
      <div className="shrink-0 border-b border-sky-500/30 bg-sky-950/80 px-5 py-2.5 text-xs text-sky-100">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-400" />
            <span className="truncate font-semibold">
              Đang tải bản cập nhật <strong>v{availableVersion}</strong>…{' '}
              <span className="font-mono text-sky-300 tabular-nums">{percent.toFixed(1)}%</span>
            </span>
            <span className="hidden font-mono text-[11px] text-sky-300/90 tabular-nums sm:inline">
              ({transferred} / {total} · {speed})
            </span>
          </div>
          <span className="text-[11px] text-sky-300/80">
            Bạn vẫn có thể tiếp tục làm việc trong khi tải.
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sky-900/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-500 transition-[width] duration-200"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    )
  }

  if (phase === 'downloaded') {
    return (
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-emerald-500/35 bg-emerald-950/85 px-5 py-2.5 text-xs text-emerald-100">
        <div className="flex min-w-0 items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>
            Đã tải xong phiên bản <strong>v{availableVersion}</strong> — sẵn sàng cài đặt!{' '}
            <span className="text-emerald-200/80">
              (Nếu chọn để sau, ứng dụng sẽ tự cài khi bạn thoát.)
            </span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onQuitAndInstall}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Khởi động lại &amp; Cài đặt ngay
          </button>
          {availableVersion && (
            <button
              type="button"
              onClick={() => onDismiss(availableVersion)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-700/80 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/70"
            >
              Để sau
            </button>
          )}
        </div>
      </div>
    )
  }

  if (phase === 'unsupported-portable') {
    return (
      <div className="shrink-0 border-b border-amber-500/35 bg-amber-950/80 px-5 py-2.5 text-xs text-amber-100">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Có bản mới <strong>v{availableVersion}</strong> (hiện tại v{currentVersion}). Bạn
              đang chạy bản <strong>Portable</strong> nên chưa thể tự cài đè — hãy tải bản{' '}
              <strong>Setup</strong> 1 lần để các lần sau tự động cập nhật.
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenReleasePage(releaseUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Tải bản cài đặt (Setup) mới
            </button>
            {availableVersion && (
              <button
                type="button"
                onClick={() => onDismiss(availableVersion)}
                title="Để sau"
                className="rounded-lg p-1 text-amber-200/80 transition-colors hover:bg-amber-900/60 hover:text-amber-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="shrink-0 border-b border-blue-500/35 bg-slate-900/95 px-5 py-2.5 text-xs text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Sparkles className="h-4 w-4 shrink-0 text-sky-400" />
          <span>
            Có phiên bản mới <strong className="text-sky-300">v{availableVersion}</strong> (hiện
            tại v{currentVersion}).
          </span>
          {releaseNotes && (
            <button
              type="button"
              onClick={() => setNotesExpanded((v) => !v)}
              className="text-[11px] font-semibold text-sky-400 underline-offset-2 hover:underline"
            >
              {notesExpanded ? 'Ẩn thay đổi' : 'Xem thay đổi'}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D6EFD] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1677FF]"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Tải &amp; Cập nhật
          </button>
          <button
            type="button"
            onClick={() => onOpenReleasePage(releaseUrl)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700"
          >
            <ExternalLink className="h-3 w-3" />
            Xem chi tiết
          </button>
          {availableVersion && (
            <button
              type="button"
              onClick={() => onDismiss(availableVersion)}
              className="rounded-lg border border-slate-700/80 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800"
            >
              Để sau
            </button>
          )}
        </div>
      </div>

      {notesExpanded && releaseNotes && (
        <pre className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 font-sans text-[11.5px] leading-relaxed text-slate-300">
          {releaseNotes}
        </pre>
      )}
    </div>
  )
}
