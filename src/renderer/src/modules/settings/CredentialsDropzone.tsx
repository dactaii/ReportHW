import { useState } from 'react'
import { AlertCircle, CheckCircle2, FileKey2, Trash2, UploadCloud } from 'lucide-react'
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
        className={`rounded-2xl border border-dashed p-4 transition-colors duration-150 ${
          isDragging
            ? 'border-[#1677FF] bg-[#EEF5FF]/70 dark:border-sky-400 dark:bg-sky-950/30'
            : credentials.configured
              ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-900/70 dark:bg-emerald-950/20'
              : 'border-[#CBD5E1] bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-950/60'
        }`}
      >
        {credentials.configured ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              <div className="min-w-0 text-xs">
                <p className="font-bold text-[#1E293B] dark:text-slate-100">
                  Đã cấu hình Google Service Account
                </p>
                <p className="mt-0.5 truncate font-mono text-[#0D6EFD] select-text dark:text-sky-300">
                  {credentials.clientEmail}
                </p>
                <p className="mt-0.5 text-[12.5px] text-[#64748B] dark:text-slate-400">
                  Project: <span className="font-mono">{credentials.projectId}</span> · Hãy cấp quyền
                  Editor cho email trên vào Google Sheet của bạn.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleBrowse()}
                className="hw-btn-secondary text-xs"
              >
                <FileKey2 className="h-3.5 w-3.5 text-[#1677FF]" />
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
          <div className="flex flex-col items-center justify-center py-2.5 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EEF5FF] text-[#1677FF] dark:bg-slate-800 dark:text-sky-400">
              <UploadCloud className="h-5 w-5" />
            </div>
            <p className="mt-2 text-xs font-semibold text-[#1E293B] dark:text-slate-200">
              Kéo &amp; thả file <code className="font-mono text-[#0D6EFD]">credentials.json</code>{' '}
              vào đây
            </p>
            <p className="mt-0.5 text-[12.5px] text-[#64748B] dark:text-slate-400">
              Hỗ trợ đầy đủ đường dẫn tiếng Việt có dấu trên Windows
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBrowse()}
              className="mt-3 hw-btn-secondary text-xs"
            >
              <FileKey2 className="h-3.5 w-3.5 text-[#1677FF]" />
              {busy ? 'Đang kiểm tra...' : 'Chọn file credentials.json từ máy tính'}
            </button>
          </div>
        )}
      </div>

      {validationError && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}
    </div>
  )
}
