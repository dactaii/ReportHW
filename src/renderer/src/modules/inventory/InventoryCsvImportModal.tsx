import { useState } from 'react'
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react'
import type {
  InventoryCsvCommitResult,
  InventoryCsvImportFilesPayload,
  InventoryCsvPreviewResult
} from '@shared/types'

interface SlotMeta {
  key: keyof InventoryCsvImportFilesPayload
  title: string
  hint: string
}

const CSV_SLOTS: SlotMeta[] = [
  {
    key: 'waterTxCsv',
    title: 'Giao_Dịch_Nước.csv',
    hint: 'Bán lẻ chai, nhập thùng (×24), nước miễn phí'
  },
  {
    key: 'waterStocktakeCsv',
    title: 'Tổng_Kho_Kiểm_Nước.csv',
    hint: 'Lịch sử kiểm kê tồn thực tế nước uống'
  },
  {
    key: 'gearTxCsv',
    title: 'Quản_lý_găng_tay.csv',
    hint: 'Giao dịch bán/nhập Găng Fighter, Găng BN, Băng đa'
  },
  {
    key: 'cashDrawerCsv',
    title: 'Kiểm_Kê_Tiền_Mặt.csv',
    hint: 'Sổ thu chi tiền mặt & đếm két (tự bỏ qua 2 dòng tự động)'
  }
]

export function InventoryCsvImportModal({
  open,
  onClose,
  onImported
}: {
  open: boolean
  onClose: () => void
  onImported: (result: InventoryCsvCommitResult) => void
}): JSX.Element | null {
  const [files, setFiles] = useState<InventoryCsvImportFilesPayload>({})
  const [fileNames, setFileNames] = useState<Partial<Record<keyof InventoryCsvImportFilesPayload, string>>>({})
  const [preview, setPreview] = useState<InventoryCsvPreviewResult | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (!open) return null

  const hasAnyFile = Boolean(
    files.waterTxCsv || files.waterStocktakeCsv || files.gearTxCsv || files.cashDrawerCsv
  )

  const handleFilePick = async (
    slot: keyof InventoryCsvImportFilesPayload,
    file: File | undefined
  ): Promise<void> => {
    if (!file) return
    const text = await file.text()
    setFiles((prev) => ({ ...prev, [slot]: text }))
    setFileNames((prev) => ({ ...prev, [slot]: file.name }))
    setPreview(null)
    setErrorMsg(null)
  }

  const handlePreview = async (): Promise<void> => {
    setLoadingPreview(true)
    setErrorMsg(null)
    try {
      const res = await window.hwApi.previewInventoryCsvImport(files)
      if (res.success && res.data) {
        setPreview(res.data)
      } else {
        setErrorMsg(res.errorMessage ?? 'Không thể phân tích file CSV.')
      }
    } finally {
      setLoadingPreview(false)
    }
  }

  const handleCommit = async (): Promise<void> => {
    if (!preview) return
    setCommitting(true)
    setErrorMsg(null)
    try {
      const res = await window.hwApi.commitInventoryCsvImport(preview)
      if (res.success) {
        onImported(res)
        setFiles({})
        setFileNames({})
        setPreview(null)
        onClose()
      } else {
        setErrorMsg(res.errorMessage ?? 'Nhập dữ liệu lên Supabase thất bại.')
      }
    } finally {
      setCommitting(false)
    }
  }

  const totalPreviewRows = preview
    ? preview.waterTransactions.length +
      preview.gearTransactions.length +
      preview.stocktakes.length +
      preview.cashDrawerEntries.length
    : 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]">
      <div className="hw-card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E6ECF5] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-400">
              <Upload className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Nhập dữ liệu CSV cũ từ Google Sheets
              </h3>
              <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                Chọn 1 hoặc nhiều file CSV xuất từ bảng <strong>HW - Bảng kê nước</strong> để xem trước &amp; đồng bộ lên Supabase
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CSV_SLOTS.map((slot) => {
              const pickedName = fileNames[slot.key]
              return (
                <label
                  key={slot.key}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    void handleFilePick(slot.key, e.dataTransfer.files?.[0])
                  }}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border border-dashed p-3.5 transition-colors ${
                    pickedName
                      ? 'border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30'
                      : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#1677FF] dark:border-slate-700 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#1E293B] dark:text-slate-100">
                      <FileSpreadsheet className="h-3.5 w-3.5 text-[#0D6EFD] dark:text-sky-400" />
                      {slot.title}
                    </span>
                    {pickedName && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault()
                          setFiles((prev) => ({ ...prev, [slot.key]: undefined }))
                          setFileNames((prev) => ({ ...prev, [slot.key]: undefined }))
                          setPreview(null)
                        }}
                        className="rounded px-1.5 py-0.5 text-[12px] font-semibold text-rose-600 hover:bg-rose-100 dark:text-rose-400"
                      >
                        Gỡ
                      </button>
                    )}
                  </div>
                  <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">{slot.hint}</p>
                  <p className="truncate text-[12.5px] font-semibold text-[#0D6EFD] dark:text-sky-400">
                    {pickedName ? `Đã chọn: ${pickedName}` : 'Kéo thả hoặc nhấn để chọn file .csv'}
                  </p>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => void handleFilePick(slot.key, e.target.files?.[0])}
                  />
                </label>
              )
            })}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {preview && (
            <div className="space-y-3 rounded-xl border border-[#DCE8FF] bg-[#F8FAFF] p-4 dark:border-slate-700 dark:bg-slate-950/70">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0D6EFD] dark:text-sky-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>Kết quả kiểm tra trước khi nhập (Dry-run): {totalPreviewRows} bản ghi hợp lệ</span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-white p-2.5 text-center shadow-sm dark:bg-slate-900">
                  <div className="font-mono text-lg font-extrabold text-[#1E293B] dark:text-slate-100">
                    {preview.waterTransactions.length}
                  </div>
                  <div className="text-[12.5px] text-[#64748B] dark:text-slate-400">GD Nước uống</div>
                </div>
                <div className="rounded-lg bg-white p-2.5 text-center shadow-sm dark:bg-slate-900">
                  <div className="font-mono text-lg font-extrabold text-[#1E293B] dark:text-slate-100">
                    {preview.stocktakes.length}
                  </div>
                  <div className="text-[12.5px] text-[#64748B] dark:text-slate-400">Lịch sử kiểm nước</div>
                </div>
                <div className="rounded-lg bg-white p-2.5 text-center shadow-sm dark:bg-slate-900">
                  <div className="font-mono text-lg font-extrabold text-[#1E293B] dark:text-slate-100">
                    {preview.gearTransactions.length}
                  </div>
                  <div className="text-[12.5px] text-[#64748B] dark:text-slate-400">GD Găng / Băng đa</div>
                </div>
                <div className="rounded-lg bg-white p-2.5 text-center shadow-sm dark:bg-slate-900">
                  <div className="font-mono text-lg font-extrabold text-[#1E293B] dark:text-slate-100">
                    {preview.cashDrawerEntries.length}
                  </div>
                  <div className="text-[12.5px] text-[#64748B] dark:text-slate-400">Phiếu tiền mặt</div>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[12.5px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <div className="mb-1 flex items-center gap-1.5 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>Lưu ý &amp; tự động chuẩn hóa ({preview.warnings.length}):</span>
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {preview.warnings.slice(0, 40).map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                    {preview.warnings.length > 40 && (
                      <li>...và {preview.warnings.length - 40} cảnh báo khác.</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#E6ECF5] bg-[#F8FAFC] px-5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
          <button type="button" onClick={onClose} className="hw-btn-secondary">
            Đóng
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hasAnyFile || loadingPreview || committing}
              onClick={() => void handlePreview()}
              className="hw-btn-secondary"
            >
              {loadingPreview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Kiểm tra &amp; Xem trước</span>
            </button>
            <button
              type="button"
              disabled={!preview || totalPreviewRows === 0 || committing}
              onClick={() => void handleCommit()}
              className="hw-btn-primary"
            >
              {committing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>Xác nhận nhập lên Supabase ({totalPreviewRows})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
