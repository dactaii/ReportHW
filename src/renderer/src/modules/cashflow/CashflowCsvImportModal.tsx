import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import { formatYmdToDmy } from '@shared/checkin-constants'
import type {
  CashflowCsvCommitResult,
  CashflowCsvImportFile,
  CashflowCsvPreviewResult
} from '@shared/types'

export function CashflowCsvImportModal({
  open,
  defaultYear,
  defaultMonth,
  onClose,
  onImported
}: {
  open: boolean
  defaultYear: number
  defaultMonth: number
  onClose: () => void
  onImported: (result: CashflowCsvCommitResult) => void
}): JSX.Element | null {
  const [files, setFiles] = useState<CashflowCsvImportFile[]>([])
  const [fallbackMonth, setFallbackMonth] = useState(defaultMonth)
  const [fallbackYear, setFallbackYear] = useState(defaultYear)
  const [multiplyBy1000, setMultiplyBy1000] = useState(false)
  const [multiplyTouched, setMultiplyTouched] = useState(false)
  const [skipDuplicates, setSkipDuplicates] = useState(true)
  const [preview, setPreview] = useState<CashflowCsvPreviewResult | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setFallbackMonth(defaultMonth)
      setFallbackYear(defaultYear)
    } else {
      setFiles([])
      setPreview(null)
      setMultiplyBy1000(false)
      setMultiplyTouched(false)
      setErrorMsg(null)
    }
  }, [open, defaultMonth, defaultYear])

  const runPreview = useCallback(
    async (
      targetFiles: CashflowCsvImportFile[],
      opts: { year: number; month: number; multiply: boolean; autoApplySuggest: boolean }
    ) => {
      if (targetFiles.length === 0) {
        setPreview(null)
        return
      }
      setLoadingPreview(true)
      setErrorMsg(null)
      try {
        const res = await window.hwApi.previewCashflowCsvImport({
          files: targetFiles,
          fallbackYear: opts.year,
          fallbackMonth: opts.month,
          multiplyBy1000: opts.multiply
        })
        if (!res.success || !res.data) {
          setErrorMsg(res.errorMessage ?? 'Không thể đọc file CSV.')
          setPreview(null)
          return
        }

        // Auto-apply x1000 suggestion on initial upload of legacy T6-T8 files
        if (opts.autoApplySuggest && res.data.suggestMultiplyBy1000 && !opts.multiply) {
          setMultiplyBy1000(true)
          const res2 = await window.hwApi.previewCashflowCsvImport({
            files: targetFiles,
            fallbackYear: opts.year,
            fallbackMonth: opts.month,
            multiplyBy1000: true
          })
          if (res2.success && res2.data) {
            setPreview(res2.data)
            return
          }
        }

        setPreview(res.data)
      } finally {
        setLoadingPreview(false)
      }
    },
    []
  )

  useEffect(() => {
    if (!open || files.length === 0) return
    void runPreview(files, {
      year: fallbackYear,
      month: fallbackMonth,
      multiply: multiplyBy1000,
      autoApplySuggest: !multiplyTouched
    })
  }, [open, files, fallbackYear, fallbackMonth, multiplyBy1000, multiplyTouched, runPreview])

  if (!open) return null

  const handleFilePick = async (fileList: FileList | null): Promise<void> => {
    if (!fileList || fileList.length === 0) return
    const loaded: CashflowCsvImportFile[] = []
    for (const f of Array.from(fileList)) {
      const content = await f.text()
      loaded.push({ fileName: f.name, content })
    }
    setMultiplyTouched(false)
    setFiles((prev) => {
      const existingNames = new Set(prev.map((x) => x.fileName))
      const merged = [...prev]
      for (const item of loaded) {
        if (!existingNames.has(item.fileName)) {
          merged.push(item)
        }
      }
      return merged
    })
  }

  const handleRemoveFile = (fileName: string): void => {
    setFiles((prev) => prev.filter((f) => f.fileName !== fileName))
  }

  const handleCommit = async (): Promise<void> => {
    if (!preview || preview.entries.length === 0 || committing) return
    setCommitting(true)
    setErrorMsg(null)
    try {
      const res = await window.hwApi.commitCashflowCsvImport(preview.entries, {
        skipDuplicates
      })
      if (res.success) {
        onImported(res)
        onClose()
      } else {
        setErrorMsg(res.errorMessage ?? 'Nhập dữ liệu CSV thất bại.')
      }
    } finally {
      setCommitting(false)
    }
  }

  const previewRows = preview?.entries.slice(0, 50) ?? []

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="hw-card flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#1677FF] dark:bg-sky-950/60 dark:text-sky-400">
              <FileSpreadsheet className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Nhập sổ Chi &amp; Thu cũ từ CSV (Admin)
              </h2>
              <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                Hỗ trợ tự động cả bảng gộp (Tháng 9–11 / Export App) và bảng 2 cột trái-phải cũ (Tháng 6–8)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Upload Zone */}
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-5 text-center transition-colors hover:border-[#1677FF] hover:bg-[#EEF5FF]/40 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-sky-500">
            <Upload className="h-6 w-6 text-[#1677FF] dark:text-sky-400" />
            <span className="mt-2 font-semibold text-[#1E293B] dark:text-slate-100">
              Chọn 1 hoặc nhiều file CSV (Phiếu_chi_Tháng_6..11.csv)
            </span>
            <span className="mt-0.5 text-[11px] text-[#64748B] dark:text-slate-400">
              Hệ thống tự bỏ qua dòng tổng kết, đọc đúng số khoa học (5.0537e+07) và tự phân loại danh mục
            </span>
            <input
              type="file"
              accept=".csv,text/csv"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleFilePick(e.target.files)
                e.target.value = ''
              }}
            />
          </label>

          {/* Uploaded File Chips */}
          {files.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {files.map((f) => {
                  const rep = preview?.fileReports.find((r) => r.fileName === f.fileName)
                  const formatBadge =
                    rep?.detectedFormat === 'unified'
                      ? 'Định dạng gộp (T9–T11)'
                      : rep?.detectedFormat === 'side-by-side'
                        ? 'Định dạng 2 cột cũ (T6–T8)'
                        : 'Chưa nhận diện'
                  return (
                    <div
                      key={f.fileName}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#DCE4F0] bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span className="font-semibold text-[#1E293B] dark:text-slate-100">
                        {f.fileName}
                      </span>
                      {rep && (
                        <span className="rounded-full bg-[#EEF5FF] px-2 py-0.5 text-[10px] font-semibold text-[#0D6EFD] dark:bg-sky-950/60 dark:text-sky-300">
                          {formatBadge} · {rep.rowCount} dòng
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(f.fileName)}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div>

              {/* Options Bar */}
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/70">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#475569] dark:text-slate-300">
                    Tháng/Năm mặc định (khi cột Ngày chỉ ghi số ngày):
                  </span>
                  <select
                    value={fallbackMonth}
                    onChange={(e) => setFallbackMonth(Number(e.target.value))}
                    className="hw-input w-24 py-1 text-xs"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        Tháng {m}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={2020}
                    max={2099}
                    value={fallbackYear}
                    onChange={(e) => setFallbackYear(Number(e.target.value) || defaultYear)}
                    className="hw-input w-20 py-1 font-mono text-xs"
                  />
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-[#1E293B] dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={multiplyBy1000}
                    onChange={(e) => {
                      setMultiplyTouched(true)
                      setMultiplyBy1000(e.target.checked)
                    }}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#1677FF] focus:ring-[#1677FF]"
                  />
                  <span>Nhân 1.000 (file ghi theo nghìn đồng)</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-[#475569] dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#1677FF] focus:ring-[#1677FF]"
                  />
                  <span>Bỏ qua dòng trùng lặp</span>
                </label>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {loadingPreview && (
            <div className="flex items-center justify-center gap-2 py-8 text-[#64748B]">
              <Loader2 className="h-4 w-4 animate-spin text-[#1677FF]" />
              <span>Đang phân tích dữ liệu CSV...</span>
            </div>
          )}

          {/* Dry-run Preview Summary */}
          {preview && !loadingPreview && (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                  <div className="text-[10.5px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                    Tổng Thu ({preview.incomeCount})
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-emerald-700 tabular-nums dark:text-emerald-300">
                    {formatVnd(preview.totalIncome)}
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-3 py-2 dark:border-rose-900/60 dark:bg-rose-950/30">
                  <div className="text-[10.5px] font-bold uppercase text-rose-700 dark:text-rose-400">
                    Tổng Chi ({preview.expenseCount})
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-rose-700 tabular-nums dark:text-rose-300">
                    {formatVnd(preview.totalExpense)}
                  </div>
                </div>
                <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 px-3 py-2 dark:border-blue-900/60 dark:bg-blue-950/30">
                  <div className="text-[10.5px] font-bold uppercase text-blue-700 dark:text-blue-400">
                    Doanh thu thuần
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-blue-700 tabular-nums dark:text-blue-300">
                    {formatVnd(preview.netCashflow, { showSign: true })}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-[10.5px] font-bold uppercase text-slate-600 dark:text-slate-400">
                    Tổng số phiếu / Trùng
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-extrabold text-[#1E293B] dark:text-slate-100">
                    {preview.entries.length}{' '}
                    {preview.duplicateCount > 0 && (
                      <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                        ({preview.duplicateCount} trùng)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {preview.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Preview Table (first 50 rows) */}
              {previewRows.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-[#E6ECF5] dark:border-slate-800">
                  <div className="max-h-60 overflow-auto">
                    <table className="w-full border-collapse text-left text-[11.5px]">
                      <thead className="sticky top-0 bg-[#F8FAFC] text-[10.5px] font-bold uppercase text-[#64748B] dark:bg-slate-900 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2">Ngày</th>
                          <th className="px-3 py-2">Loại</th>
                          <th className="px-3 py-2">Nội dung</th>
                          <th className="px-3 py-2">Danh mục gợi ý</th>
                          <th className="px-3 py-2 text-right">Số tiền</th>
                          <th className="px-3 py-2">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
                        {previewRows.map((row, idx) => (
                          <tr
                            key={idx}
                            className={
                              row.isDuplicate
                                ? 'bg-amber-50/50 dark:bg-amber-950/20'
                                : ''
                            }
                          >
                            <td className="px-3 py-1.5 font-mono">{formatYmdToDmy(row.entryDate)}</td>
                            <td className="px-3 py-1.5">
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                  row.entryType === 'Thu'
                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                                }`}
                              >
                                {row.entryType}
                              </span>
                            </td>
                            <td className="px-3 py-1.5 font-medium text-[#1E293B] dark:text-slate-100">
                              {row.description}
                            </td>
                            <td className="px-3 py-1.5 text-[#64748B] dark:text-slate-400">
                              {row.category}
                            </td>
                            <td className="px-3 py-1.5 text-right font-mono font-bold tabular-nums">
                              {formatVnd(row.amount)}
                            </td>
                            <td className="px-3 py-1.5">
                              {row.isDuplicate ? (
                                <span className="text-[10.5px] font-semibold text-amber-600 dark:text-amber-400">
                                  Trùng lặp
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3 w-3" /> Hợp lệ
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {preview.entries.length > 50 && (
                    <div className="border-t border-[#EEF2F7] bg-[#F8FAFC] px-3 py-1.5 text-center text-[11px] text-[#64748B] dark:border-slate-800 dark:bg-slate-900">
                      Đang hiển thị 50 / {preview.entries.length} dòng đầu tiên.
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between border-t border-[#EEF2F7] bg-[#F8FAFC] px-5 py-3 dark:border-slate-800 dark:bg-slate-900/80">
          <span className="text-[11px] text-[#64748B] dark:text-slate-400">
            Dữ liệu sẽ được chèn trực tiếp vào bảng <code>cashflow_entries</code> trên Supabase.
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="hw-btn-secondary">
              Đóng
            </button>
            <button
              type="button"
              disabled={!preview || preview.entries.length === 0 || committing}
              onClick={() => void handleCommit()}
              className="hw-btn-primary"
            >
              {committing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>
                Nhập{' '}
                {preview
                  ? skipDuplicates
                    ? preview.entries.length - preview.duplicateCount
                    : preview.entries.length
                  : 0}{' '}
                phiếu lên Supabase
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
