import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarCheck2,
  Eraser,
  Eye,
  EyeOff,
  Lock,
  MousePointerClick,
  Paintbrush,
  Unlock
} from 'lucide-react'
import { getVnTodayDateString } from '@shared/checkin-constants'
import {
  ATTENDANCE_CODE_MAP,
  ATTENDANCE_CODES,
  getMonthDaysMeta,
  parseYearMonth,
  type AttendanceCode,
  type ComputedEmployeePayrollRow,
  type PayrollMonthConfig
} from '@shared/payroll-helpers'
import type { AttendanceRecord } from '@shared/types'

type InputMode = 'paint' | 'popover'
type PaintBrushTool = AttendanceCode | 'ERASE'

export function AttendanceMatrixTab({
  yearMonth,
  payrollRows,
  records,
  config,
  busyBulk,
  onSetCell,
  onFillSundaysOff,
  onToggleMonthLock
}: {
  yearMonth: string
  payrollRows: ComputedEmployeePayrollRow[]
  records: AttendanceRecord[]
  config: PayrollMonthConfig
  busyBulk: boolean
  onSetCell: (employeeId: string, workDate: string, code: AttendanceCode | '') => Promise<void>
  onFillSundaysOff: () => Promise<void>
  onToggleMonthLock: () => Promise<void>
}): JSX.Element {
  const [inputMode, setInputMode] = useState<InputMode>('paint')
  const [activeBrush, setActiveBrush] = useState<PaintBrushTool>('x')
  const [showInactive, setShowInactive] = useState(false)
  const [popoverCell, setPopoverCell] = useState<{
    employeeId: string
    workDate: string
    x: number
    y: number
  } | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)

  const todayStr = getVnTodayDateString()
  const { year, month } = parseYearMonth(yearMonth)
  const days = useMemo(() => getMonthDaysMeta(year, month), [year, month])

  const cellMap = useMemo(() => {
    const map = new Map<string, AttendanceCode>()
    for (const r of records) {
      map.set(`${r.employeeId}|${r.workDate}`, r.code)
    }
    return map
  }, [records])

  const visibleRows = useMemo(() => {
    return payrollRows.filter((row) => {
      if (showInactive) return true
      return row.isActive || row.hasActivity
    })
  }, [payrollRows, showInactive])

  useEffect(() => {
    if (!popoverCell) return
    const handleOutside = (e: MouseEvent): void => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverCell(null)
      }
    }
    const handleEsc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setPopoverCell(null)
    }
    window.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleEsc)
    return () => {
      window.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleEsc)
    }
  }, [popoverCell])

  const openPopoverAt = (
    e: React.MouseEvent,
    employeeId: string,
    workDate: string
  ): void => {
    if (config.isLocked) return
    e.preventDefault()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const x = Math.min(window.innerWidth - 260, Math.max(12, rect.left))
    const y = Math.min(window.innerHeight - 240, rect.bottom + 4)
    setPopoverCell({ employeeId, workDate, x, y })
  }

  const handleCellClick = (
    e: React.MouseEvent,
    employeeId: string,
    workDate: string,
    currentCode?: AttendanceCode
  ): void => {
    if (config.isLocked) return
    if (inputMode === 'popover') {
      openPopoverAt(e, employeeId, workDate)
      return
    }
    if (activeBrush === 'ERASE') {
      if (currentCode) {
        void onSetCell(employeeId, workDate, '')
      }
      return
    }
    // Single-click stamps active brush; clicking same code clears it
    const nextCode: AttendanceCode | '' = currentCode === activeBrush ? '' : activeBrush
    void onSetCell(employeeId, workDate, nextCode)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Quick-Paint Palette & Utility Toolbar */}
      <div className="hw-card flex flex-col gap-2.5 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Input Mode Toggle */}
          <div className="inline-flex items-center rounded-xl border border-[#DCE4F0] bg-[#F8FAFC] p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setInputMode('paint')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                inputMode === 'paint'
                  ? 'bg-[#1677FF] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <Paintbrush className="h-3.5 w-3.5" />
              Cọ tô nhanh
            </button>
            <button
              type="button"
              onClick={() => setInputMode('popover')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                inputMode === 'popover'
                  ? 'bg-[#1677FF] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              <MousePointerClick className="h-3.5 w-3.5" />
              Chọn từng ô
            </button>
          </div>

          {/* Utility Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={config.isLocked || busyBulk}
              onClick={() => void onFillSundaysOff()}
              className="hw-btn-secondary text-xs"
              title="Tự động điền OFF vào các ô trống ngày Chủ Nhật cho nhân sự đang làm việc"
            >
              <CalendarCheck2 className="h-3.5 w-3.5 text-[#1677FF] dark:text-sky-400" />
              Điền OFF Chủ Nhật
            </button>

            <button
              type="button"
              onClick={() => setShowInactive((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                showInactive
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                  : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {showInactive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              Hiện nhân sự đã nghỉ
            </button>

            <button
              type="button"
              onClick={() => void onToggleMonthLock()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                config.isLocked
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-[#DCE4F0] bg-white text-[#475569] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {config.isLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              {config.isLocked ? 'Đang khóa tháng' : 'Khóa tháng'}
            </button>
          </div>
        </div>

        {/* Interactive Legend / Paint Brush Palette */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#EEF2F7] pt-2.5 dark:border-slate-800">
          {ATTENDANCE_CODES.map((meta) => {
            const isSelected = inputMode === 'paint' && activeBrush === meta.code
            return (
              <button
                key={meta.code}
                type="button"
                disabled={config.isLocked}
                onClick={() => {
                  setInputMode('paint')
                  setActiveBrush(meta.code)
                }}
                title={meta.description}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11.5px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                  isSelected ? meta.activePillClass : meta.pillClass
                }`}
              >
                <span className="font-mono">{meta.shortLabel}</span>
                <span className="hidden font-medium opacity-85 xl:inline">
                  · {meta.label.replace(/\s*\([^)]*\)$/, '')}
                </span>
              </button>
            )
          })}

          <button
            type="button"
            disabled={config.isLocked}
            onClick={() => {
              setInputMode('paint')
              setActiveBrush('ERASE')
            }}
            title="Xóa ô chấm công khi bấm vào"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11.5px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
              inputMode === 'paint' && activeBrush === 'ERASE'
                ? 'border-rose-500 bg-rose-600 text-white shadow-sm ring-2 ring-rose-500/30'
                : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
            Xóa ô
          </button>

          <span className="ml-auto hidden text-[11px] text-[#64748B] 2xl:inline dark:text-slate-400">
            Mẹo: Bấm chuột trái để tô nhanh · Chuột phải vào ô bất kỳ để chọn mã khác
          </span>
        </div>
      </div>

      {/* Locked Warning */}
      {config.isLocked && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>
            Bảng chấm công tháng <strong>{yearMonth}</strong> đang được khóa. Nhấn{' '}
            <strong>&quot;Đang khóa tháng&quot;</strong> để mở khóa nếu cần chỉnh sửa.
          </span>
        </div>
      )}

      {/* Sticky-Column Attendance Matrix */}
      <div className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        {visibleRows.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center p-10 text-center">
            <p className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
              Chưa có nhân sự nào trong danh bạ
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
              Hãy thêm nhân sự trong tab &quot;Thông tin nhân sự&quot; hoặc dùng nút &quot;Nhập CSV cũ&quot;.
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-auto">
            <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-20 bg-[#F8FAFC] dark:bg-slate-900">
                <tr>
                  <th className="sticky left-0 z-30 w-10 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2 py-2 text-center font-bold text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    STT
                  </th>
                  <th className="sticky left-10 z-30 w-20 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2 py-2 text-left font-bold text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                    Mã NV
                  </th>
                  <th className="sticky left-[7.5rem] z-30 w-44 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2 text-left font-bold text-[#1E293B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                    Họ và Tên
                  </th>
                  <th className="sticky left-[18.5rem] z-30 w-24 border-r-2 border-b border-[#DCE4F0] bg-[#F8FAFC] px-2 py-2 text-left font-bold text-[#64748B] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                    Chức vụ
                  </th>

                  {days.map((d) => {
                    const isToday = d.workDate === todayStr
                    return (
                      <th
                        key={d.workDate}
                        className={`w-10 border-r border-b border-[#E6ECF5] px-1 py-1.5 text-center dark:border-slate-800 ${
                          isToday
                            ? 'bg-blue-100/80 text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-300'
                            : d.isSunday
                              ? 'bg-amber-50/90 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300'
                              : 'text-[#475569] dark:text-slate-300'
                        }`}
                      >
                        <div className="text-[11px] font-extrabold leading-tight tabular-nums">
                          {d.day}
                        </div>
                        <div className="text-[10px] font-semibold opacity-75">
                          {d.weekdayLabel}
                        </div>
                      </th>
                    )
                  })}

                  {/* Frozen right summary headers */}
                  <th className="sticky right-[16.5rem] z-30 w-12 border-b border-l-2 border-[#DCE4F0] bg-[#F8FAFC] px-1.5 py-2 text-center font-bold text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400">
                    Tổng x
                  </th>
                  <th className="sticky right-[13.5rem] z-30 w-12 border-b border-l border-[#E6ECF5] bg-[#F8FAFC] px-1.5 py-2 text-center font-bold text-sky-700 dark:border-slate-800 dark:bg-slate-900 dark:text-sky-400">
                    N
                  </th>
                  <th className="sticky right-[10.5rem] z-30 w-12 border-b border-l border-[#E6ECF5] bg-[#F8FAFC] px-1.5 py-2 text-center font-bold text-violet-700 dark:border-slate-800 dark:bg-slate-900 dark:text-violet-400">
                    OT1
                  </th>
                  <th className="sticky right-[7.5rem] z-30 w-12 border-b border-l border-[#E6ECF5] bg-[#F8FAFC] px-1.5 py-2 text-center font-bold text-amber-700 dark:border-slate-800 dark:bg-slate-900 dark:text-amber-400">
                    TC1
                  </th>
                  <th className="sticky right-[4.5rem] z-30 w-12 border-b border-l border-[#E6ECF5] bg-[#F8FAFC] px-1.5 py-2 text-center font-bold text-rose-700 dark:border-slate-800 dark:bg-slate-900 dark:text-rose-400">
                    Lễ
                  </th>
                  <th className="sticky right-0 z-30 w-[4.5rem] border-b border-l border-[#E6ECF5] bg-[#EEF5FF] px-2 py-2 text-center font-extrabold text-[#0D6EFD] dark:border-slate-800 dark:bg-sky-950/60 dark:text-sky-300">
                    Quy đổi
                  </th>
                </tr>
              </thead>

              <tbody>
                {visibleRows.map((row, idx) => (
                  <tr
                    key={row.employeeId}
                    className={`group transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40 ${
                      !row.isActive ? 'opacity-65' : ''
                    }`}
                  >
                    <td className="sticky left-0 z-10 border-r border-b border-[#EEF2F7] bg-white px-2 py-1.5 text-center font-mono text-[11px] text-[#64748B] group-hover:bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:group-hover:bg-slate-800/60">
                      {idx + 1}
                    </td>
                    <td className="sticky left-10 z-10 border-r border-b border-[#EEF2F7] bg-white px-2 py-1.5 font-mono text-[11.5px] font-bold text-[#0D6EFD] group-hover:bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-900 dark:text-sky-400 dark:group-hover:bg-slate-800/60">
                      {row.empCode}
                    </td>
                    <td className="sticky left-[7.5rem] z-10 max-w-[11rem] truncate border-r border-b border-[#EEF2F7] bg-white px-2.5 py-1.5 font-semibold text-[#1E293B] group-hover:bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:group-hover:bg-slate-800/60">
                      {row.fullName}
                    </td>
                    <td className="sticky left-[18.5rem] z-10 max-w-[6rem] truncate border-r-2 border-b border-[#DCE4F0] bg-white px-2 py-1.5 text-[11px] text-[#64748B] group-hover:bg-[#F8FAFF] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:group-hover:bg-slate-800/60">
                      {row.position}
                    </td>

                    {days.map((d) => {
                      const code = cellMap.get(`${row.employeeId}|${d.workDate}`)
                      const meta = code ? ATTENDANCE_CODE_MAP[code] : null
                      const isToday = d.workDate === todayStr

                      return (
                        <td
                          key={d.workDate}
                          onClick={(e) => handleCellClick(e, row.employeeId, d.workDate, code)}
                          onContextMenu={(e) => openPopoverAt(e, row.employeeId, d.workDate)}
                          title={`${row.fullName} · ${d.workDate}${meta ? ` · ${meta.label}` : ''}`}
                          className={`select-none border-r border-b border-[#EEF2F7] p-0.5 text-center transition-colors dark:border-slate-800/80 ${
                            config.isLocked ? 'cursor-not-allowed' : 'cursor-pointer'
                          } ${
                            isToday
                              ? 'bg-blue-50/60 dark:bg-sky-950/25'
                              : d.isSunday
                                ? 'bg-amber-50/45 dark:bg-amber-950/15'
                                : ''
                          }`}
                        >
                          {meta ? (
                            <span
                              className={`inline-flex h-7 w-full items-center justify-center rounded-md border font-mono text-[11px] font-bold ${meta.cellClass}`}
                            >
                              {meta.shortLabel}
                            </span>
                          ) : (
                            <span className="inline-flex h-7 w-full items-center justify-center rounded-md text-transparent transition-colors hover:bg-slate-100 hover:text-slate-400 dark:hover:bg-slate-800">
                              ·
                            </span>
                          )}
                        </td>
                      )
                    })}

                    {/* Frozen right live summary cells */}
                    <td className="sticky right-[16.5rem] z-10 border-b border-l-2 border-[#DCE4F0] bg-white px-1.5 py-1.5 text-center font-bold tabular-nums text-emerald-700 group-hover:bg-[#F8FAFF] dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-400 dark:group-hover:bg-slate-800/60">
                      {row.countXDisplay || '—'}
                    </td>
                    <td className="sticky right-[13.5rem] z-10 border-b border-l border-[#EEF2F7] bg-white px-1.5 py-1.5 text-center font-semibold tabular-nums text-sky-700 group-hover:bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-900 dark:text-sky-400 dark:group-hover:bg-slate-800/60">
                      {row.countN || '—'}
                    </td>
                    <td className="sticky right-[10.5rem] z-10 border-b border-l border-[#EEF2F7] bg-white px-1.5 py-1.5 text-center font-semibold tabular-nums text-violet-700 group-hover:bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-900 dark:text-violet-400 dark:group-hover:bg-slate-800/60">
                      {row.countOT1 || '—'}
                    </td>
                    <td className="sticky right-[7.5rem] z-10 border-b border-l border-[#EEF2F7] bg-white px-1.5 py-1.5 text-center font-semibold tabular-nums text-amber-700 group-hover:bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-900 dark:text-amber-400 dark:group-hover:bg-slate-800/60">
                      {row.countTC1 || '—'}
                    </td>
                    <td className="sticky right-[4.5rem] z-10 border-b border-l border-[#EEF2F7] bg-white px-1.5 py-1.5 text-center font-semibold tabular-nums text-rose-700 group-hover:bg-[#F8FAFF] dark:border-slate-800 dark:bg-slate-900 dark:text-rose-400 dark:group-hover:bg-slate-800/60">
                      {row.countHoliday || '—'}
                    </td>
                    <td className="sticky right-0 z-10 border-b border-l border-[#EEF2F7] bg-[#F8FAFF] px-2 py-1.5 text-center font-extrabold tabular-nums text-[#0D6EFD] dark:border-slate-800 dark:bg-sky-950/40 dark:text-sky-300">
                      {row.convertedWorkdays}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Right-click / Popover Code Picker */}
      {popoverCell && (
        <div
          ref={popoverRef}
          style={{ left: popoverCell.x, top: popoverCell.y }}
          className="fixed z-50 w-60 rounded-xl border border-[#DCE4F0] bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-bold text-[#64748B] dark:text-slate-400">
            <span>Chọn mã công ({popoverCell.workDate})</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {ATTENDANCE_CODES.map((meta) => (
              <button
                key={meta.code}
                type="button"
                onClick={() => {
                  const target = popoverCell
                  setPopoverCell(null)
                  void onSetCell(target.employeeId, target.workDate, meta.code)
                }}
                title={meta.label}
                className={`rounded-lg border px-2 py-1.5 font-mono text-xs font-bold transition-colors ${meta.pillClass}`}
              >
                {meta.shortLabel}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              const target = popoverCell
              setPopoverCell(null)
              void onSetCell(target.employeeId, target.workDate, '')
            }}
            className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
          >
            <Eraser className="h-3.5 w-3.5" />
            Xóa ô này
          </button>
        </div>
      )}
    </div>
  )
}
