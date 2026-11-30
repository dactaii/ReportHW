import { useState } from 'react'
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react'
import type { PayrollCsvCommitResult, PayrollCsvPreviewResult } from '@shared/types'

export function PayrollCsvImportModal({
  open,
  defaultYearMonth,
  onClose,
  onImported
}: {
  open: boolean
  defaultYearMonth: string
  onClose: () => void
  onImported: (result: PayrollCsvCommitResult) => void
}): JSX.Element | null {
  const [yearMonth, setYearMonth] = useState(defaultYearMonth)
  const [employeesCsv, setEmployeesCsv] = useState('')
  const [employeesFileName, setEmployeesFileName] = useState('')
  const [attendanceCsv, setAttendanceCsv] = useState('')
  const [attendanceFileName, setAttendanceFileName] = useState('')
  const [adjustmentsCsv, setAdjustmentsCsv] = useState('')
  const [adjustmentsFileName, setAdjustmentsFileName] = useState('')

  const [preview, setPreview] = useState<PayrollCsvPreviewResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const readFileText = async (
    file: File | undefined,
    setContent: (s: string) => void,
    setName: (s: string) => void
  ): Promise<void> => {
    if (!file) return
    const text = await file.text()
    setContent(text)
    setName(file.name)
    setPreview(null)
    setError(null)
  }

  const handlePreview = async (): Promise<void> => {
    if (!employeesCsv && !attendanceCsv && !adjustmentsCsv) {
      setError('Vui lòng chọn ít nhất 1 file CSV (Nhân sự, Chấm công hoặc Bảng lương).')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const res = await window.hwApi.previewPayrollCsvImport({
        yearMonth,
        employeesCsv: employeesCsv || undefined,
        attendanceCsv: attendanceCsv || undefined,
        adjustmentsCsv: adjustmentsCsv || undefined
      })
      if (res.success && res.data) {
        setPreview(res.data)
      } else {
        setError(res.errorMessage ?? 'Không thể phân tích file CSV.')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCommit = async (): Promise<void> => {
    if (!preview) return
    setCommitting(true)
    setError(null)
    try {
      const res = await window.hwApi.commitPayrollCsvImport(preview)
      if (res.success) {
        onImported(res)
        onClose()
      } else {
        setError(res.errorMessage ?? 'Lỗi khi nhập dữ liệu lên Supabase.')
      }
    } finally {
      setCommitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="hw-card flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4.5 w-4.5 text-[#1677FF] dark:text-sky-400" />
            <div>
              <h3 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Nhập dữ liệu CSV cũ từ Google Sheets (HW Bảng chấm công)
              </h3>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Hỗ trợ Thông tin nhân sự, Bảng chấm công tháng (ngang &amp; dọc Tháng 6) và BLT.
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

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Month selector */}
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold text-[#475569] dark:text-slate-300">
              Tháng / Năm áp dụng (cho Chấm công &amp; Bảng lương):
            </label>
            <input
              type="month"
              value={yearMonth}
              onChange={(e) => {
                setYearMonth(e.target.value)
                setPreview(null)
              }}
              className="hw-input w-44 font-mono"
            />
          </div>

          {/* 3 File pickers */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <CsvPickerCard
              title="1. Thông tin nhân sự"
              hint="Thông_tin_nhân_sự.csv"
              fileName={employeesFileName}
              onPick={(f) => void readFileText(f, setEmployeesCsv, setEmployeesFileName)}
            />
            <CsvPickerCard
              title="2. Chấm công tháng"
              hint="Tháng_6..12.csv"
              fileName={attendanceFileName}
              onPick={(f) => void readFileText(f, setAttendanceCsv, setAttendanceFileName)}
            />
            <CsvPickerCard
              title="3. Bảng lương (tùy chọn)"
              hint="BLT7..10.csv"
              fileName={adjustmentsFileName}
              onPick={(f) => void readFileText(f, setAdjustmentsCsv, setAdjustmentsFileName)}
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Dry-run preview summary */}
          {preview && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>Kết quả xem trước (Dry-run) — Kỳ {preview.yearMonth}</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-slate-900">
                  <div className="text-lg font-extrabold tabular-nums text-[#0D6EFD] dark:text-sky-400">
                    {preview.employees.length}
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-slate-400">Nhân sự</div>
                </div>
                <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-slate-900">
                  <div className="text-lg font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {preview.attendanceRecords.length}
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                    Ô chấm công
                    {preview.detectedAttendanceLayout && preview.detectedAttendanceLayout !== 'unknown'
                      ? ` (${preview.detectedAttendanceLayout === 'transposed' ? 'dọc' : 'ngang'})`
                      : ''}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-slate-900">
                  <div className="text-lg font-extrabold tabular-nums text-amber-600 dark:text-amber-400">
                    {preview.adjustments.length}
                  </div>
                  <div className="text-[11px] text-[#64748B] dark:text-slate-400">
                    Điều chỉnh lương
                  </div>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                  <div className="flex items-center gap-1 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Lưu ý &amp; Chuẩn hóa tự động ({preview.warnings.length}):</span>
                  </div>
                  {preview.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#EEF2F7] px-5 py-3 dark:border-slate-800">
          <button type="button" onClick={onClose} className="hw-btn-secondary">
            Đóng
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading || committing}
              onClick={() => void handlePreview()}
              className="hw-btn-secondary"
            >
              {loading ? 'Đang đọc...' : 'Xem trước (Dry-run)'}
            </button>
            <button
              type="button"
              disabled={!preview || committing}
              onClick={() => void handleCommit()}
              className="hw-btn-emerald"
            >
              <Upload className="h-4 w-4" />
              {committing ? 'Đang nhập...' : 'Xác nhận nhập lên Supabase'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function CsvPickerCard({
  title,
  hint,
  fileName,
  onPick
}: {
  title: string
  hint: string
  fileName: string
  onPick: (file: File | undefined) => void
}): JSX.Element {
  return (
    <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-3.5 text-center transition-colors hover:border-[#1677FF] hover:bg-[#EEF5FF]/50 dark:border-slate-700 dark:bg-slate-900/60 dark:hover:border-sky-500">
      <Upload className="mb-1.5 h-5 w-5 text-[#1677FF] dark:text-sky-400" />
      <span className="text-xs font-bold text-[#1E293B] dark:text-slate-100">{title}</span>
      <span className="mt-0.5 text-[11px] text-[#64748B] dark:text-slate-400">{hint}</span>
      {fileName && (
        <span className="mt-1.5 max-w-full truncate rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
          {fileName}
        </span>
      )}
      <input
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => onPick(e.target.files?.[0])}
      />
    </label>
  )
}
