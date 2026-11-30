import { useCallback, useEffect, useMemo, useState } from 'react'
import { Award, CalendarCheck, Download, Loader2, Search, TrendingUp, Users } from 'lucide-react'
import {
  extractSlotStartTime,
  getVnTodayDateString,
  getVnWeekdayShort,
  isWeekendDate
} from '@shared/checkin-constants'
import type { MonthlyAttendanceMatrix } from '@shared/types'

export function MonthlyMatrixTab({
  refreshTrigger,
  onNotify
}: {
  refreshTrigger: number
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()
  const [todayYear, todayMonth, todayDay] = todayStr.split('-').map(Number)

  const [year, setYear] = useState(todayYear)
  const [month, setMonth] = useState(todayMonth)
  const [search, setSearch] = useState('')
  const [matrix, setMatrix] = useState<MonthlyAttendanceMatrix | null>(null)
  const [loading, setLoading] = useState(false)

  const loadMatrix = useCallback(async () => {
    setLoading(true)
    try {
      const res = await window.hwApi.getMonthlyAttendanceMatrix(year, month)
      if (res.success && res.data) {
        setMatrix(res.data)
      } else if (res.errorMessage) {
        onNotify('error', 'Không thể tải bảng điểm danh tháng', res.errorMessage)
      }
    } finally {
      setLoading(false)
    }
  }, [month, onNotify, year])

  useEffect(() => {
    void loadMatrix()
  }, [loadMatrix, refreshTrigger])

  const filteredRows = useMemo(() => {
    if (!matrix) return []
    const q = search.trim().toLowerCase()
    if (!q) return matrix.rows
    return matrix.rows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.memberCode.toLowerCase().includes(q) ||
        r.serviceSummary.toLowerCase().includes(q)
    )
  }, [matrix, search])

  const handleExportCsv = async (): Promise<void> => {
    if (!matrix) return
    const res = await window.hwApi.exportMonthlyMatrixCsv(matrix)
    if (res.canceled) return
    if (res.success) {
      onNotify('success', `Đã xuất điểm danh tháng ${month}/${year}`, res.filePath)
    } else {
      onNotify('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const dayNumbers = useMemo(() => {
    const count = matrix?.daysInMonth ?? 31
    return Array.from({ length: count }, (_, i) => i + 1)
  }, [matrix?.daysInMonth])

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Top Bar + KPI Cards */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiCard
          icon={Users}
          label="Tổng học viên"
          value={matrix ? String(matrix.kpis.totalMembers) : '—'}
          accent="text-[#0D6EFD] bg-[#EEF5FF] dark:bg-sky-950/60 dark:text-sky-400"
        />
        <KpiCard
          icon={CalendarCheck}
          label="Tổng lượt check-in"
          value={matrix ? String(matrix.kpis.totalCheckins) : '—'}
          accent="text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-400"
        />
        <KpiCard
          icon={TrendingUp}
          label="TB buổi / HV"
          value={matrix ? String(matrix.kpis.avgSessionsPerMember) : '—'}
          accent="text-violet-600 bg-violet-50 dark:bg-violet-950/50 dark:text-violet-400"
        />
        <KpiCard
          icon={Award}
          label="Chuyên cần (≥ 8 buổi)"
          value={matrix ? String(matrix.kpis.diligentMembersCount) : '—'}
          accent="text-amber-600 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-400"
        />
      </div>

      {/* Main Matrix Card */}
      <div className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EEF2F7] px-4 py-2.5 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="hw-input w-28 py-1 text-xs font-bold"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  Tháng {m}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="hw-input w-24 py-1 font-mono text-xs font-bold"
            >
              {[todayYear - 1, todayYear, todayYear + 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-[#1677FF]" />}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm Mã KH / Tên..."
                className="hw-input py-1 pl-8 text-xs"
              />
            </div>

            <button
              type="button"
              disabled={!matrix || matrix.rows.length === 0}
              onClick={() => void handleExportCsv()}
              className="hw-btn-secondary py-1 text-xs"
            >
              <Download className="h-3.5 w-3.5 text-[#1677FF]" />
              <span>Xuất CSV</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {!matrix ? (
            <div className="flex h-44 items-center justify-center text-xs text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1677FF]" />
              Đang tải ma trận điểm danh...
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="flex h-44 items-center justify-center text-xs text-[#64748B]">
              Không có dữ liệu học viên cho tháng {month}/{year}.
            </div>
          ) : (
            <table className="w-max min-w-full border-collapse text-[12.5px]">
              <thead className="sticky top-0 z-20 bg-[#F8FAFC] dark:bg-slate-950">
                <tr>
                  <th className="sticky left-0 z-30 w-10 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2 py-2 text-center font-bold text-[#475569] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    STT
                  </th>
                  <th className="sticky left-10 z-30 w-20 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2 py-2 text-left font-bold text-[#475569] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    Mã KH
                  </th>
                  <th className="sticky left-[120px] z-30 w-40 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2 text-left font-bold text-[#475569] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    Họ và Tên
                  </th>
                  <th className="sticky left-[280px] z-30 w-36 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2 text-left font-bold text-[#475569] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                    Gói Dịch Vụ
                  </th>
                  <th className="sticky left-[424px] z-30 w-16 border-r-2 border-b border-[#CBD5E1] bg-[#F8FAFC] px-2 py-2 text-center font-bold text-[#0D6EFD] dark:border-slate-700 dark:bg-slate-950 dark:text-sky-400">
                    Tổng
                  </th>

                  {dayNumbers.map((d) => {
                    const isToday = year === todayYear && month === todayMonth && d === todayDay
                    const weekend = isWeekendDate(year, month, d)
                    return (
                      <th
                        key={d}
                        className={`w-11 border-r border-b border-[#E6ECF5] px-1 py-1.5 text-center dark:border-slate-800 ${
                          isToday
                            ? 'bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-300'
                            : weekend
                              ? 'bg-slate-100/80 text-slate-600 dark:bg-slate-900 dark:text-slate-400'
                              : 'text-[#475569] dark:text-slate-300'
                        }`}
                      >
                        <div className="font-mono font-bold">{d}</div>
                        <div className="text-[9.5px] font-medium opacity-75">
                          {getVnWeekdayShort(year, month, d)}
                        </div>
                      </th>
                    )
                  })}
                </tr>
              </thead>

              <tbody>
                {filteredRows.map((row, idx) => (
                  <tr
                    key={row.memberId}
                    className="hover:bg-[#F8FAFF] dark:hover:bg-slate-800/40"
                  >
                    <td className="sticky left-0 z-10 border-r border-b border-[#EEF2F7] bg-white px-2 py-1.5 text-center font-mono text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                      {idx + 1}
                    </td>
                    <td className="sticky left-10 z-10 border-r border-b border-[#EEF2F7] bg-white px-2 py-1.5 font-mono font-bold text-[#0D6EFD] dark:border-slate-800 dark:bg-slate-900 dark:text-sky-400">
                      {row.memberCode}
                    </td>
                    <td className="sticky left-[120px] z-10 max-w-[160px] truncate border-r border-b border-[#EEF2F7] bg-white px-2.5 py-1.5 font-semibold text-[#1E293B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100">
                      {row.fullName}
                    </td>
                    <td className="sticky left-[280px] z-10 max-w-[144px] truncate border-r border-b border-[#EEF2F7] bg-white px-2.5 py-1.5 text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                      {row.serviceSummary}
                    </td>
                    <td className="sticky left-[424px] z-10 border-r-2 border-b border-[#CBD5E1] bg-white px-2 py-1.5 text-center font-mono font-extrabold text-[#1E293B] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                      <span
                        className={`inline-block min-w-[24px] rounded-full px-1.5 py-0.5 ${
                          row.totalSessionsInMonth >= 8
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {row.totalSessionsInMonth}
                      </span>
                    </td>

                    {dayNumbers.map((d) => {
                      const cells = row.days[d]
                      const isToday = year === todayYear && month === todayMonth && d === todayDay
                      const weekend = isWeekendDate(year, month, d)
                      const tooltip = cells
                        ? cells
                            .map(
                              (c) =>
                                `${c.timeSlot}${c.arrivalTime ? ` (${c.arrivalTime})` : ''} · ${c.coachName} · ${c.status}`
                            )
                            .join('\n')
                        : undefined

                      return (
                        <td
                          key={d}
                          title={tooltip}
                          className={`border-r border-b border-[#EEF2F7] px-1 py-1 text-center dark:border-slate-800 ${
                            isToday
                              ? 'bg-[#F5F9FF] dark:bg-sky-950/20'
                              : weekend
                                ? 'bg-slate-50/70 dark:bg-slate-950/40'
                                : ''
                          }`}
                        >
                          {cells && cells.length > 0 && (
                            <div className="flex flex-col items-center justify-center gap-0.5">
                              {cells.map((c) => {
                                const present = c.status === 'Đi đúng giờ'
                                const displayTime = c.arrivalTime || extractSlotStartTime(c.timeSlot)
                                return displayTime ? (
                                  <span
                                    key={c.checkinId}
                                    className={`rounded px-1 py-0.5 font-mono text-[9.5px] font-bold ${
                                      present
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                    }`}
                                  >
                                    {displayTime}
                                  </span>
                                ) : (
                                  <span
                                    key={c.checkinId}
                                    className={`h-2.5 w-2.5 rounded-full ${
                                      present ? 'bg-emerald-500' : 'bg-amber-400'
                                    }`}
                                  />
                                )
                              })}
                            </div>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}

function KpiCard({
  icon: Icon,
  label,
  value,
  accent
}: {
  icon: typeof Users
  label: string
  value: string
  accent: string
}): JSX.Element {
  return (
    <div className="hw-card flex items-center gap-3 px-4 py-3">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accent}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[12.5px] font-medium text-[#64748B] dark:text-slate-400">
          {label}
        </p>
        <p className="text-lg font-extrabold text-[#1E293B] dark:text-slate-100">{value}</p>
      </div>
    </div>
  )
}
