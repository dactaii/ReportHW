import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X
} from 'lucide-react'
import type { LegacyCsvCommitResult, LegacyCsvPreviewResult } from '@shared/types'

export function CsvImportModal({
  open,
  onClose,
  onImported
}: {
  open: boolean
  onClose: () => void
  onImported: (res: LegacyCsvCommitResult) => void
}): JSX.Element | null {
  const [ttkhName, setTtkhName] = useState<string | null>(null)
  const [ttkhCsv, setTtkhCsv] = useState<string>('')
  const [checkinName, setCheckinName] = useState<string | null>(null)
  const [checkinCsv, setCheckinCsv] = useState<string>('')
  const [trialName, setTrialName] = useState<string | null>(null)
  const [trialCsv, setTrialCsv] = useState<string>('')

  const [preview, setPreview] = useState<LegacyCsvPreviewResult | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [commitResult, setCommitResult] = useState<LegacyCsvCommitResult | null>(null)

  if (!open) return null

  const readFileText = (
    file: File | undefined,
    setName: (n: string | null) => void,
    setContent: (c: string) => void
  ): void => {
    if (!file) return
    setName(file.name)
    setPreview(null)
    setCommitResult(null)
    setError(null)
    const reader = new FileReader()
    reader.onload = () => {
      setContent(typeof reader.result === 'string' ? reader.result : '')
    }
    reader.readAsText(file, 'utf-8')
  }

  const handlePreview = async (): Promise<void> => {
    setError(null)
    setCommitResult(null)
    if (!ttkhCsv && !checkinCsv && !trialCsv) {
      setError('Vui lòng chọn ít nhất 1 file CSV (TTKH.csv, CHECK_IN.csv hoặc TRIAL.csv).')
      return
    }
    setPreviewing(true)
    try {
      const res = await window.hwApi.previewLegacyCsvImport({
        ttkhCsv: ttkhCsv || undefined,
        checkinCsv: checkinCsv || undefined,
        trialCsv: trialCsv || undefined
      })
      if (!res.success || !res.data) {
        setError(res.errorMessage ?? 'Không thể phân tích file CSV.')
        return
      }
      setPreview(res.data)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setPreviewing(false)
    }
  }

  const handleCommit = async (): Promise<void> => {
    if (!preview) return
    setCommitting(true)
    setError(null)
    try {
      const res = await window.hwApi.commitLegacyCsvImport(preview)
      if (!res.success) {
        setError(res.errorMessage ?? 'Nhập dữ liệu lên Supabase thất bại.')
        return
      }
      setCommitResult(res)
      onImported(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setCommitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]">
      <div className="hw-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
            <div>
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Nhập dữ liệu CSV cũ từ Google Sheets (Admin)
              </h2>
              <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                Tự động gộp trùng Mã KH, tách lịch sử gói tập và ánh xạ giờ tập vào 8 khung giờ chuẩn.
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

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <CsvDropCard
            title="1. TTKH.csv"
            subtitle="Hội viên & Gói tập"
            fileName={ttkhName}
            onFileSelected={(f) => readFileText(f, setTtkhName, setTtkhCsv)}
            onClear={() => {
              setTtkhName(null)
              setTtkhCsv('')
              setPreview(null)
            }}
          />
          <CsvDropCard
            title="2. CHECK_IN.csv"
            subtitle="Lịch sử check-in HV"
            fileName={checkinName}
            onFileSelected={(f) => readFileText(f, setCheckinName, setCheckinCsv)}
            onClear={() => {
              setCheckinName(null)
              setCheckinCsv('')
              setPreview(null)
            }}
          />
          <CsvDropCard
            title="3. TRIAL.csv"
            subtitle="Khách tập thử"
            fileName={trialName}
            onFileSelected={(f) => readFileText(f, setTrialName, setTrialCsv)}
            onClear={() => {
              setTrialName(null)
              setTrialCsv('')
              setPreview(null)
            }}
          />
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={previewing || committing}
            onClick={() => void handlePreview()}
            className="hw-btn-secondary text-xs"
          >
            {previewing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang phân tích...</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-3.5 w-3.5 text-[#1677FF]" />
                <span>Xem trước dữ liệu (Dry-Run)</span>
              </>
            )}
          </button>
        </div>

        {preview && (
          <div className="mt-4 rounded-xl border border-[#DCE8FF] bg-[#F8FAFF] p-4 text-xs dark:border-slate-700 dark:bg-slate-950/60">
            <h3 className="font-bold text-[#0D6EFD] dark:text-sky-400">
              Kết quả phân tích trước khi nhập
            </h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <StatPill label="Hội viên duy nhất" value={preview.members.length} />
              <StatPill label="Gói tập tách được" value={preview.packages.length} />
              <StatPill label="Lượt Check-in HV" value={preview.memberCheckins.length} />
              <StatPill label="Lượt Trial" value={preview.trialCheckins.length} />
            </div>

            {preview.deduplicatedMemberRows > 0 && (
              <p className="mt-2 text-[12.5px] text-emerald-700 dark:text-emerald-400">
                ✓ Đã tự động gộp <strong>{preview.deduplicatedMemberRows}</strong> dòng trùng Mã KH
                thành lịch sử gói tập sạch.
              </p>
            )}

            {preview.warnings.length > 0 && (
              <div className="mt-3 max-h-32 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[12.5px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="mb-1 flex items-center gap-1 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Cảnh báo ({preview.warnings.length}):</span>
                </div>
                <ul className="list-disc space-y-0.5 pl-4">
                  {preview.warnings.slice(0, 20).map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                  {preview.warnings.length > 20 && (
                    <li>... và {preview.warnings.length - 20} cảnh báo khác.</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </div>
        )}

        {commitResult && commitResult.success && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-bold">Nhập dữ liệu lên Supabase thành công!</p>
              <p className="mt-0.5 text-[12.5px]">
                Đã đồng bộ: {commitResult.importedMembers} hội viên, {commitResult.importedPackages}{' '}
                gói tập, {commitResult.importedMemberCheckins} check-in HV và{' '}
                {commitResult.importedTrialCheckins} lịch Trial.
              </p>
            </div>
          </div>
        )}

        <div className="mt-5 flex justify-end gap-2 border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
          <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
            Đóng
          </button>
          {preview && !commitResult?.success && (
            <button
              type="button"
              disabled={committing}
              onClick={() => void handleCommit()}
              className="hw-btn-emerald text-xs"
            >
              {committing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang nhập lên Supabase...</span>
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  <span>Xác nhận nhập lên Supabase</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function CsvDropCard({
  title,
  subtitle,
  fileName,
  onFileSelected,
  onClear
}: {
  title: string
  subtitle: string
  fileName: string | null
  onFileSelected: (file: File | undefined) => void
  onClear: () => void
}): JSX.Element {
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        onFileSelected(e.dataTransfer.files?.[0])
      }}
      className={`flex flex-col justify-between rounded-xl border border-dashed p-3 text-xs transition-colors ${
        fileName
          ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-800 dark:bg-emerald-950/30'
          : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#1677FF] dark:border-slate-700 dark:bg-slate-950/50'
      }`}
    >
      <div>
        <p className="font-bold text-[#1E293B] dark:text-slate-100">{title}</p>
        <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">{subtitle}</p>
      </div>

      <div className="mt-3">
        {fileName ? (
          <div className="flex items-center justify-between gap-1 rounded-lg bg-white px-2 py-1 text-[12.5px] font-medium text-emerald-700 dark:bg-slate-900 dark:text-emerald-300">
            <span className="truncate">{fileName}</span>
            <button type="button" onClick={onClear} className="text-slate-400 hover:text-rose-500">
              <X className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-2 py-1.5 text-[12.5px] font-semibold text-[#1677FF] hover:bg-[#EEF5FF] dark:border-slate-700 dark:bg-slate-900 dark:text-sky-400">
            <Upload className="h-3 w-3" />
            <span>Chọn file .csv</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => onFileSelected(e.target.files?.[0])}
            />
          </label>
        )}
      </div>
    </div>
  )
}

function StatPill({ label, value }: { label: string; value: number }): JSX.Element {
  return (
    <div className="rounded-lg border border-[#E6ECF5] bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
      <p className="text-[12px] text-[#64748B] dark:text-slate-400">{label}</p>
      <p className="mt-0.5 text-base font-extrabold text-[#1E293B] dark:text-slate-100">{value}</p>
    </div>
  )
}
