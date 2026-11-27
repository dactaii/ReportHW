import { useState } from 'react'
import { CheckCircle2, FileKey2, Trash2, UploadCloud, AlertCircle } from 'lucide-react'
import type { ServiceAccountInfo } from '@shared/types'

export function CredentialsDropzone({
  credentials,
  onImportSuccess,
  onImportError,
  onClearCredentials
}: {
  credentials: ServiceAccountInfo
  onImportSuccess: (info: ServiceAccountInfo) => void
  onImportError: (msg: string) => void
  onClearCredentials: () => Promise<void>
}): JSX.Element {
  const [isDragging, setIsDragging] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const handleDroppedFile = async (file: File): Promise<void> => {
    setValidationError(null)
    if (!file.name.toLowerCase().endsWith('.json')) {
      const msg = 'Vui lòng chọn đúng file định dạng .json (credentials.json).'
      setValidationError(msg)
      onImportError(msg)
      return
    }

    setBusy(true)
    try {
      const nativePath = window.hwApi.getPathForFile(file)
      const result = nativePath
        ? await window.hwApi.importCredentialsFromPath(nativePath)
        : await window.hwApi.importCredentialsFromJson(await file.text(), file.name)

      if (result.success && result.credentials) {
        setValidationError(null)
        onImportSuccess(result.credentials)
      } else {
        const msg = result.errorMessage ?? 'Không thể xác thực file credentials.json.'
        setValidationError(msg)
        onImportError(msg)
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setValidationError(msg)
      onImportError(msg)
    } finally {
      setBusy(false)
    }
  }

  const handleBrowse = async (): Promise<void> => {
    setBusy(true)
    setValidationError(null)
    try {
      const result = await window.hwApi.pickAndImportCredentials()
      if (result.success && result.credentials) {
        onImportSuccess(result.credentials)
      } else if (result.errorMessage) {
        setValidationError(result.errorMessage)
        onImportError(result.errorMessage)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setIsDragging(false)
          const dropped = e.dataTransfer.files?.[0]
          if (dropped) {
            void handleDroppedFile(dropped)
          }
        }}
        className={`rounded-lg border border-dashed p-4 transition-colors duration-150 ${
          isDragging
            ? 'border-emerald-500 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
            : credentials.configured
              ? 'border-emerald-300 bg-emerald-50/30 dark:border-emerald-900/70 dark:bg-emerald-950/20'
              : 'border-zinc-300 bg-zinc-50/70 dark:border-zinc-700 dark:bg-zinc-950/60'
        }`}
      >
        {credentials.configured ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div className="min-w-0 text-xs">
                <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                  Đã cấu hình Google Service Account
                </p>
                <p className="mt-0.5 truncate font-mono text-zinc-600 select-text dark:text-zinc-300">
                  {credentials.clientEmail}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  Project: <span className="font-mono">{credentials.projectId}</span> · Hãy cấp quyền
                  Editor cho email trên vào Google Sheet của bạn.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleBrowse}
                className="hw-btn-secondary text-xs"
              >
                <FileKey2 className="h-3.5 w-3.5" />
                Thay file khác
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onClearCredentials()}
                className="hw-btn-danger text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Gỡ bỏ
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-2 text-center">
            <UploadCloud className="h-6 w-6 text-zinc-400 dark:text-zinc-500" />
            <p className="mt-2 text-xs font-medium text-zinc-700 dark:text-zinc-200">
              Kéo & thả file <code className="font-mono">credentials.json</code> vào đây
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              Hỗ trợ đầy đủ đường dẫn tiếng Việt có dấu trên Windows
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={handleBrowse}
              className="mt-3 hw-btn-secondary text-xs"
            >
              <FileKey2 className="h-3.5 w-3.5" />
              {busy ? 'Đang kiểm tra...' : 'Chọn file credentials.json từ máy tính'}
            </button>
          </div>
        )}
      </div>

      {validationError && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  )
}
