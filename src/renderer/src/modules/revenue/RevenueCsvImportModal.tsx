import { useState } from 'react'
import { AlertCircle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from 'lucide-react'
import { formatRevenueVnd } from '@shared/revenue-helpers'
import type { RevenueCsvCommitResult, RevenueCsvPreviewResult } from '@shared/types'

export function RevenueCsvImportModal({
  open,
  onClose,
  onImported
}: {
  open: boolean
  onClose: () => void
  onImported: (result: RevenueCsvCommitResult) => void
}): JSX.Element | null {
  const [ordersCsv, setOrdersCsv] = useState('')
  const [ordersFileName, setOrdersFileName] = useState('')
  const [refundsCsv, setRefundsCsv] = useState('')
  const [refundsFileName, setRefundsFileName] = useState('')

  const [preview, setPreview] = useState<RevenueCsvPreviewResult | null>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  if (!open) return null

  const handleFileChange = (
    file: File | null,
    target: 'orders' | 'refunds'
  ): void => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : ''
      if (target === 'orders') {
        setOrdersCsv(content)
        setOrdersFileName(file.name)
      } else {
        setRefundsCsv(content)
        setRefundsFileName(file.name)
      }
      setPreview(null)
      setErrorMsg(null)
    }
    reader.readAsText(file, 'utf-8')
  }

  const handlePreview = async (): Promise<void> => {
    if (!ordersCsv.trim() && !refundsCsv.trim()) {
      setErrorMsg('Vui lòng chọn ít nhất 1 file CSV (TTKH_TongHop.csv hoặc PhieuChi_HoanTien.csv).')
      return
    }
    setLoadingPreview(true)
    setErrorMsg(null)
    try {
      const res = await window.hwApi.previewRevenueCsvImport({
        ordersCsv: ordersCsv || undefined,
        refundsCsv: refundsCsv || undefined
      })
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
      const res = await window.hwApi.commitRevenueCsvImport(preview)
      if (res.success) {
        onImported(res)
        onClose()
      } else {
        setErrorMsg(res.errorMessage ?? 'Nhập dữ liệu thất bại.')
      }
    } finally {
      setCommitting(false)
    }
  }

  const totalOrdersRevenue = preview
    ? preview.orders.reduce((s, o) => s + o.finalAmount, 0)
    : 0
  const totalRefundsAmount = preview
    ? preview.refunds.reduce((s, r) => s + r.refundAmount, 0)
    : 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
            <div>
              <h2 className="text-base font-bold text-[#1E293B] dark:text-slate-100">
                Nhập dữ liệu Doanh thu cũ từ Google Sheets (.csv)
              </h2>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Hỗ trợ TTKH_TongHop.csv &amp; PhieuChi_HoanTien.csv — tự sửa ngày Excel &amp; bỏ dòng trống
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

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-center transition-colors hover:border-[#1677FF] dark:border-slate-700 dark:bg-slate-800/50">
              <Upload className="h-5 w-5 text-[#1677FF]" />
              <span className="font-bold text-[#1E293B] dark:text-slate-100">
                1. TTKH_TongHop.csv
              </span>
              <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                {ordersFileName || 'Chọn file Sổ đơn học viên (.csv)'}
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null, 'orders')}
              />
            </label>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-center transition-colors hover:border-[#1677FF] dark:border-slate-700 dark:bg-slate-800/50">
              <Upload className="h-5 w-5 text-emerald-600" />
              <span className="font-bold text-[#1E293B] dark:text-slate-100">
                2. PhieuChi_HoanTien.csv
              </span>
              <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                {refundsFileName || 'Chọn file Phiếu chi hoàn tiền (.csv)'}
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null, 'refunds')}
              />
            </label>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {preview && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span>Kết quả xem trước (Dry-run)</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                  <div className="text-[11px] text-[#64748B]">Đơn học viên hợp lệ</div>
                  <div className="text-base font-extrabold tabular-nums text-[#1677FF] dark:text-sky-400">
                    {preview.orders.length} đơn
                  </div>
                  <div className="text-[11px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    Tổng DT: {formatRevenueVnd(totalOrdersRevenue)}
                  </div>
                </div>
                <div className="rounded-lg bg-white p-2.5 dark:bg-slate-900">
                  <div className="text-[11px] text-[#64748B]">Phiếu chi hoàn tiền (PC-xxx)</div>
                  <div className="text-base font-extrabold tabular-nums text-rose-600 dark:text-rose-400">
                    {preview.refunds.length} phiếu
                  </div>
                  <div className="text-[11px] font-semibold tabular-nums text-rose-700 dark:text-rose-400">
                    Tổng hoàn: {formatRevenueVnd(totalRefundsAmount)}
                  </div>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <div className="mb-1 font-bold">
                    Cảnh báo &amp; Tự động chuẩn hóa ({preview.warnings.length}):
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {preview.warnings.slice(0, 30).map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                    {preview.warnings.length > 30 && (
                      <li>... và {preview.warnings.length - 30} mục khác.</li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#EEF2F7] px-5 py-3 dark:border-slate-800">
          <button type="button" onClick={onClose} className="hw-btn-secondary text-xs">
            Đóng
          </button>
          <button
            type="button"
            disabled={loadingPreview || (!ordersCsv && !refundsCsv)}
            onClick={() => void handlePreview()}
            className="hw-btn-secondary text-xs"
          >
            {loadingPreview && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Xem trước (Dry-run)
          </button>
          <button
            type="button"
            disabled={
              committing ||
              !preview ||
              (preview.orders.length === 0 && preview.refunds.length === 0)
            }
            onClick={() => void handleCommit()}
            className="hw-btn-emerald text-xs"
          >
            {committing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Xác nhận nhập lên Supabase
          </button>
        </div>
      </div>
    </div>
  )
}
