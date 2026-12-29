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
      <div className="shrink-0 border-b border-sky-200 bg-sky-50 px-5 py-2.5 text-xs text-sky-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#2580F5]" />
            <span className="truncate font-semibold">
              Đang tải bản cập nhật <strong>v{availableVersion}</strong>…{' '}
              <span className="font-mono text-[#2580F5] tabular-nums">{percent.toFixed(1)}%</span>
            </span>
            <span className="hidden font-mono text-[11px] text-sky-700/90 tabular-nums sm:inline">
              ({transferred} / {total} · {speed})
            </span>
          </div>
          <span className="text-[11px] text-sky-700/80">
            Bạn vẫn có thể tiếp tục làm việc trong khi tải.
          </span>
        </div>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sky-200/80">
          <div
            className="h-full rounded-full bg-[#2580F5] transition-[width] duration-200"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    )
  }

  if (phase === 'downloaded') {
    return (
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50 px-5 py-2.5 text-xs text-emerald-900">
        <div className="flex min-w-0 items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Đã tải xong phiên bản <strong>v{availableVersion}</strong> — sẵn sàng cài đặt!{' '}
            <span className="text-emerald-700/85">
              (Nếu chọn để sau, ứng dụng sẽ tự cài khi bạn thoát.)
            </span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onQuitAndInstall}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-emerald-700"
          >
            <RotateCw className="h-3.5 w-3.5" />
            Khởi động lại &amp; Cài đặt ngay
          </button>
          {availableVersion && (
            <button
              type="button"
              onClick={() => onDismiss(availableVersion)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100/70"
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
      <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-5 py-2.5 text-xs text-amber-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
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
                className="rounded-lg p-1 text-amber-700 transition-colors hover:bg-amber-100 hover:text-amber-900"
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
    <div className="shrink-0 border-b border-[#DCEBFF] bg-white px-5 py-2.5 text-xs text-[#0F172A]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Sparkles className="h-4 w-4 shrink-0 text-[#2580F5]" />
          <span>
            Có phiên bản mới <strong className="text-[#2580F5]">v{availableVersion}</strong> (hiện
            tại v{currentVersion}).
          </span>
          {releaseNotes && (
            <button
              type="button"
              onClick={() => setNotesExpanded((v) => !v)}
              className="text-[11px] font-semibold text-[#2580F5] underline-offset-2 hover:underline"
            >
              {notesExpanded ? 'Ẩn thay đổi' : 'Xem thay đổi'}
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2580F5] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#1A6EE8]"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            Tải &amp; Cập nhật
          </button>
          <button
            type="button"
            onClick={() => onOpenReleasePage(releaseUrl)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E5EAF2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#334155] transition-colors hover:bg-[#F8FAFC]"
          >
            <ExternalLink className="h-3 w-3" />
            Xem chi tiết
          </button>
          {availableVersion && (
            <button
              type="button"
              onClick={() => onDismiss(availableVersion)}
              className="rounded-lg border border-[#E5EAF2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#64748B] transition-colors hover:bg-[#F8FAFC]"
            >
              Để sau
            </button>
          )}
        </div>
      </div>

      {notesExpanded && releaseNotes && (
        <pre className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#ECEFF5] bg-[#F8FAFC] px-3 py-2 font-sans text-[11.5px] leading-relaxed text-[#334155]">
          {releaseNotes}
        </pre>
      )}
    </div>
  )
}
