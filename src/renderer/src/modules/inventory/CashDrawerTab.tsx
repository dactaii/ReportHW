import { useState } from 'react'
import {
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Pencil,
  Trash2,
  X
} from 'lucide-react'
import { formatVnd } from '@shared/cashflow-helpers'
import { formatYmdToDmy, getVnTodayDateString } from '@shared/checkin-constants'
import {
  CASH_DRAWER_QUICK_PRESETS,
  type CashDrawerLedgerResult
} from '@shared/inventory-helpers'
import { canEditInventoryRecord, canManageInventoryCatalog } from '@shared/rbac'
import type {
  AuthUserProfile,
  CashDrawerEntryRecord,
  CreateCashDrawerEntryPayload
} from '@shared/types'

type QuickCashMode = 'audit' | 'in' | 'out'

export function CashDrawerTab({
  ledger,
  currentUser,
  creating,
  onCreate,
  onEdit,
  onDelete,
  onUpdateOpeningCash
}: {
  ledger: CashDrawerLedgerResult<CashDrawerEntryRecord>
  currentUser: AuthUserProfile
  creating: boolean
  onCreate: (payload: CreateCashDrawerEntryPayload) => Promise<boolean>
  onEdit: (entry: CashDrawerEntryRecord) => void
  onDelete: (entry: CashDrawerEntryRecord) => void
  onUpdateOpeningCash: (openingBalance: number) => Promise<boolean>
}): JSX.Element {
  const isAdmin = canManageInventoryCatalog(currentUser.role)
  const todayStr = getVnTodayDateString()

  // Admin opening balance inline editor
  const [editingOpening, setEditingOpening] = useState(false)
  const [openingInput, setOpeningInput] = useState(String(ledger.openingBalance))
  const [savingOpening, setSavingOpening] = useState(false)

  // Quick Cash Entry state
  const [mode, setMode] = useState<QuickCashMode>('audit')
  const [entryDate, setEntryDate] = useState(todayStr)
  const [description, setDescription] = useState('Kiểm kê cuối ngày')
  const [cashIn, setCashIn] = useState('')
  const [cashOut, setCashOut] = useState('')
  const [countedCash, setCountedCash] = useState('')
  const [notes, setNotes] = useState('')

  const numCashIn = mode === 'in' ? Math.max(0, Math.round(Number(cashIn) || 0)) : 0
  const numCashOut = mode === 'out' ? Math.max(0, Math.round(Number(cashOut) || 0)) : 0
  const projectedBalance = ledger.currentBookBalance + numCashIn - numCashOut
  const parsedCounted =
    countedCash.trim() === '' ? null : Math.max(0, Math.round(Number(countedCash) || 0))
  const liveVariance = parsedCounted !== null ? parsedCounted - projectedBalance : null

  const handleModeChange = (nextMode: QuickCashMode): void => {
    setMode(nextMode)
    if (nextMode === 'audit') {
      setDescription('Kiểm kê cuối ngày')
      setCashIn('')
      setCashOut('')
    } else if (nextMode === 'in') {
      setDescription('Thu học phí')
      setCashOut('')
    } else {
      setDescription('Đưa tiền cho anh Sỹ')
      setCashIn('')
    }
  }

  const handleSaveOpening = async (): Promise<void> => {
    setSavingOpening(true)
    try {
      const ok = await onUpdateOpeningCash(Math.round(Number(openingInput) || 0))
      if (ok) setEditingOpening(false)
    } finally {
      setSavingOpening(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!description.trim() || creating) return
    const ok = await onCreate({
      entryDate: entryDate || todayStr,
      description: description.trim(),
      cashIn: numCashIn,
      cashOut: numCashOut,
      countedCash: parsedCounted,
      notes: notes.trim() || null
    })
    if (ok) {
      setCashIn('')
      setCashOut('')
      setCountedCash('')
      setNotes('')
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
      {/* 1. 4 Prominent KPI Cards */}
      <div className="grid shrink-0 grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Số Dư Đầu Kỳ */}
        <div className="hw-card px-4 py-3">
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-slate-400">
              Số Dư Đầu Kỳ
            </p>
            {isAdmin && !editingOpening && (
              <button
                type="button"
                onClick={() => {
                  setOpeningInput(String(ledger.openingBalance))
                  setEditingOpening(true)
                }}
                title="Chỉnh sửa Số dư tiền mặt đầu kỳ"
                className="rounded-lg p-1 text-slate-400 hover:bg-blue-50 hover:text-[#0D6EFD] dark:hover:bg-slate-800"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {editingOpening ? (
            <div className="mt-1.5 flex items-center gap-1.5">
              <input
                type="number"
                step={1000}
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                className="hw-input py-1 font-mono text-xs font-bold tabular-nums"
                autoFocus
              />
              <button
                type="button"
                disabled={savingOpening}
                onClick={() => void handleSaveOpening()}
                className="rounded-lg bg-[#0D6EFD] p-1.5 text-white hover:opacity-90"
              >
                {savingOpening ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setEditingOpening(false)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <p className="mt-1 font-mono text-lg font-extrabold text-[#1E293B] tabular-nums dark:text-slate-100">
              {formatVnd(ledger.openingBalance)}
            </p>
          )}
          <p className="mt-0.5 text-[12px] text-[#64748B] dark:text-slate-400">
            Tiền mặt trong két ban đầu
          </p>
        </div>

        {/* Card 2: Thu Bán Hàng (TM) */}
        <div
          className="hw-card px-4 py-3"
          title={`Nước (TM): ${formatVnd(ledger.autoWaterCashTotal)} · Găng/Băng đa (TM): ${formatVnd(ledger.autoGearCashTotal)}`}
        >
          <p className="text-[12.5px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Thu Bán Hàng (TM tự động)
          </p>
          <p className="mt-1 font-mono text-lg font-extrabold text-emerald-600 tabular-nums dark:text-emerald-400">
            {formatVnd(ledger.autoSalesCashTotal)}
          </p>
          <p className="mt-0.5 truncate text-[12px] text-[#64748B] dark:text-slate-400">
            Nước: {formatVnd(ledger.autoWaterCashTotal)} · Phụ kiện:{' '}
            {formatVnd(ledger.autoGearCashTotal)}
          </p>
        </div>

        {/* Card 3: Tổng Đã Chi / Rút */}
        <div className="hw-card px-4 py-3">
          <p className="text-[12.5px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
            Tổng Đã Chi / Rút
          </p>
          <p className="mt-1 font-mono text-lg font-extrabold text-rose-600 tabular-nums dark:text-rose-400">
            {formatVnd(ledger.totalCashOut)}
          </p>
          <p className="mt-0.5 text-[12px] text-[#64748B] dark:text-slate-400">
            Thu thủ công khác: {formatVnd(ledger.totalManualCashIn)}
          </p>
        </div>

        {/* Card 4: Số Dư Sổ Sách Hiện Tại */}
        <div className="hw-card px-4 py-3">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[12.5px] font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
              Số Dư Sổ Sách Hiện Tại
            </p>
            {ledger.latestVariance !== null && (
              <span
                className={`rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums ${
                  ledger.latestVariance === 0
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : ledger.latestVariance > 0
                      ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                }`}
              >
                {ledger.latestVariance === 0
                  ? 'Khớp quỹ'
                  : `Lệch ${formatVnd(ledger.latestVariance, { showSign: true })}`}
              </span>
            )}
          </div>
          <p
            className={`mt-1 font-mono text-lg font-extrabold tabular-nums ${
              ledger.currentBookBalance >= 0
                ? 'text-[#0D6EFD] dark:text-sky-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatVnd(ledger.currentBookBalance)}
          </p>
          <p className="mt-0.5 text-[12px] text-[#64748B] dark:text-slate-400">
            {ledger.latestCountedCash !== null
              ? `Đếm gần nhất: ${formatVnd(ledger.latestCountedCash)}`
              : 'Chưa có lần đếm thực tế'}
          </p>
        </div>
      </div>

      {/* 2. Compact Quick Cash / Audit Entry Bar */}
      <form onSubmit={(e) => void handleSubmit(e)} className="hw-card shrink-0 space-y-2.5 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 dark:border-slate-700 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => handleModeChange('audit')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                mode === 'audit'
                  ? 'bg-[#0D6EFD] text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Kiểm quỹ (Đếm thực tế)
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('in')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                mode === 'in'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Thu tiền mặt (+)
            </button>
            <button
              type="button"
              onClick={() => handleModeChange('out')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-all ${
                mode === 'out'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              Chi / Rút tiền mặt (-)
            </button>
          </div>

          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1">
            {CASH_DRAWER_QUICK_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setMode(preset.mode)
                  setDescription(preset.label)
                  if (preset.mode !== 'in') setCashIn('')
                  if (preset.mode !== 'out') setCashOut('')
                }}
                className="rounded-full border border-[#DCE4F0] bg-[#F8FAFC] px-2.5 py-0.5 text-[12.5px] font-semibold text-[#475569] transition-colors hover:border-[#1677FF] hover:text-[#0D6EFD] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12 md:items-end">
          <div className="md:col-span-2">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Ngày
            </label>
            <input
              type="date"
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="hw-input py-1.5 text-xs"
            />
          </div>

          <div className="md:col-span-4">
            <label className="mb-1 block text-[12.5px] font-bold text-[#64748B] dark:text-slate-400">
              Nội dung giao dịch / Kiểm quỹ
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Kiểm kê cuối ngày, Đưa tiền cho anh Sỹ..."
              className="hw-input py-1.5 text-xs"
            />
          </div>

          {mode === 'in' && (
            <div className="md:col-span-2">
              <label className="mb-1 block text-[12.5px] font-bold text-emerald-700 dark:text-emerald-400">
                Thu TM (+)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                required
                value={cashIn}
                onChange={(e) => setCashIn(e.target.value)}
                placeholder="0"
                className="hw-input py-1.5 font-mono text-xs font-bold tabular-nums"
              />
            </div>
          )}

          {mode === 'out' && (
            <div className="md:col-span-2">
              <label className="mb-1 block text-[12.5px] font-bold text-rose-700 dark:text-rose-400">
                Chi / Rút TM (-)
              </label>
              <input
                type="number"
                min={0}
                step={1000}
                required
                value={cashOut}
                onChange={(e) => setCashOut(e.target.value)}
                placeholder="0"
                className="hw-input py-1.5 font-mono text-xs font-bold tabular-nums"
              />
            </div>
          )}

          <div className={mode === 'audit' ? 'md:col-span-3' : 'md:col-span-2'}>
            <label className="mb-1 block text-[12.5px] font-bold text-[#0D6EFD] dark:text-sky-400">
              Tiền đếm thực tế {mode !== 'audit' && '(tùy chọn)'}
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              required={mode === 'audit'}
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
              placeholder="Nhập số tiền đếm..."
              className="hw-input py-1.5 font-mono text-xs font-bold tabular-nums"
            />
          </div>

          <div className={mode === 'audit' ? 'md:col-span-3' : 'md:col-span-2'}>
            <button type="submit" disabled={creating} className="hw-btn-primary w-full py-1.5 text-xs">
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>Lưu phiếu</span>
            </button>
          </div>
        </div>

        {/* Live variance preview */}
        {liveVariance !== null && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F8FAFC] px-3 py-1.5 text-xs dark:bg-slate-950">
            <span className="text-[#64748B] dark:text-slate-400">
              Số dư sổ sách dự kiến:{' '}
              <strong className="font-mono text-[#1E293B] dark:text-slate-100">
                {formatVnd(projectedBalance)}
              </strong>
            </span>
            <span
              className={`font-mono font-extrabold tabular-nums ${
                liveVariance === 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : liveVariance > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              Chênh lệch so với sổ sách: {formatVnd(liveVariance, { showSign: true })} (
              {liveVariance === 0 ? 'Khớp quỹ' : liveVariance > 0 ? 'Thừa quỹ' : 'Thiếu quỹ'})
            </span>
          </div>
        )}
      </form>

      {/* 3. Cash Drawer Ledger Table */}
      <div className="hw-card flex min-h-[260px] flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#EEF2F7] px-3.5 py-2 dark:border-slate-800">
          <span className="text-xs font-bold text-[#1E293B] dark:text-slate-100">
            Sổ Kiểm Kê Tiền Mặt (Liên kết tự động với bán nước &amp; phụ kiện)
          </span>
          <span className="text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
            {ledger.rows.length} phiếu thủ công
          </span>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC] text-[12.5px] font-bold uppercase tracking-wider text-[#64748B] dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2">Ngày</th>
                <th className="px-3 py-2">Nội dung giao dịch / Kiểm quỹ</th>
                <th className="px-3 py-2 text-right">Thu TM (+)</th>
                <th className="px-3 py-2 text-right">Chi TM (-)</th>
                <th className="px-3 py-2 text-right">Số dư sổ sách</th>
                <th className="px-3 py-2 text-right">Tiền đếm thực tế</th>
                <th className="px-3 py-2 text-right">Chênh lệch</th>
                <th className="px-3 py-2">Người nhập</th>
                <th className="w-20 px-3 py-2 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800">
              {/* Top 2 pinned auto-sync rows */}
              {ledger.autoRows.map((autoRow) => (
                <tr
                  key={autoRow.id}
                  className="bg-[#F0F7FF]/70 font-medium dark:bg-sky-950/25"
                >
                  <td className="whitespace-nowrap px-3 py-2 text-[12.5px] font-bold text-[#0D6EFD] dark:text-sky-400">
                    Tự động
                  </td>
                  <td className="px-3 py-2 font-semibold text-[#0F172A] dark:text-slate-100">
                    {autoRow.description}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                    +{formatVnd(autoRow.cashIn)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-slate-400">
                    —
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold text-[#0D6EFD] tabular-nums dark:text-sky-400">
                    {formatVnd(autoRow.bookBalance)}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-400">—</td>
                  <td className="px-3 py-2 text-right text-slate-400">—</td>
                  <td className="whitespace-nowrap px-3 py-2 text-[12.5px] text-[#64748B] dark:text-slate-400">
                    Hệ thống
                  </td>
                  <td className="px-3 py-2 text-right">
                    <span
                      title="Dòng tự động đồng bộ từ Sổ Giao Dịch"
                      className="inline-flex text-slate-400"
                    >
                      <Lock className="h-3.5 w-3.5" />
                    </span>
                  </td>
                </tr>
              ))}

              {/* Chronological manual entries */}
              {ledger.rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-xs text-[#64748B]">
                    Chưa có phiếu thu/chi hoặc kiểm quỹ thủ công nào.
                  </td>
                </tr>
              ) : (
                ledger.rows.map(({ entry, bookBalance, variance, varianceStatus }) => {
                  const canEdit = canEditInventoryRecord(
                    currentUser,
                    { createdBy: entry.createdBy, recordDate: entry.entryDate },
                    todayStr
                  )
                  return (
                    <tr
                      key={entry.id}
                      className="transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[12.5px] text-[#475569] tabular-nums dark:text-slate-300">
                        {formatYmdToDmy(entry.entryDate)}
                      </td>
                      <td className="px-3 py-2 font-semibold text-[#1E293B] dark:text-slate-100">
                        <div>{entry.description}</div>
                        {entry.notes && (
                          <div className="text-[12px] font-normal text-[#64748B] dark:text-slate-400">
                            {entry.notes}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                        {entry.cashIn > 0 ? `+${formatVnd(entry.cashIn)}` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-rose-600 tabular-nums dark:text-rose-400">
                        {entry.cashOut > 0 ? `-${formatVnd(entry.cashOut)}` : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold text-[#1E293B] tabular-nums dark:text-slate-100">
                        {formatVnd(bookBalance)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold text-[#0D6EFD] tabular-nums dark:text-sky-400">
                        {entry.countedCash !== null ? formatVnd(entry.countedCash) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        {variance !== null ? (
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 font-mono text-[12px] font-bold tabular-nums ${
                              variance >= 0
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                            title={varianceStatus ?? undefined}
                          >
                            {variance === 0
                              ? '0đ · Khớp'
                              : `${formatVnd(variance, { showSign: true })}`}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[12.5px] text-[#64748B] dark:text-slate-400">
                        {entry.createdByName ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right">
                        {canEdit ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onEdit(entry)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-blue-50 hover:text-[#0D6EFD] dark:hover:bg-slate-800"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDelete(entry)}
                              className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-slate-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[12px] text-slate-300 dark:text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
