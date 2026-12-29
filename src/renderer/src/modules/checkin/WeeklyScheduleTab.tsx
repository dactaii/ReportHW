import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Save,
  Trash2,
  X
} from 'lucide-react'
import {
  addDaysToYmd,
  FIXED_TIME_SLOTS,
  formatYmdToDmy,
  getMondayOfWeek,
  getPackageCategory,
  getVnTodayDateString,
  QUICK_CHECKIN_STATUSES,
  TRIAL_CHECKIN_STATUSES,
  type MemberCheckinStatus,
  type TimeSlot,
  type TrialCheckinStatus
} from '@shared/checkin-constants'
import type {
  CoachRecord,
  TrialConversionSource,
  WeeklyScheduleData,
  WeeklyScheduleItem
} from '@shared/types'
import { ConfirmActionModal } from '@renderer/components/ConfirmActionModal'

function getStatusDotClass(status: string): string {
  if (status === 'Đi đúng giờ' || status === 'Đã tới') return 'bg-emerald-500'
  if (status === 'Chưa tới') return 'bg-sky-500'
  if (status === 'Dời lịch') return 'bg-amber-500'
  return 'bg-rose-500'
}

function getSchedulePkgBadgeClass(packageType?: string | null): string {
  const cat = getPackageCategory(packageType)
  if (cat === 'challenge') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
  }
  if (cat === 'time') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
  }
  return 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
}

export function WeeklyScheduleTab({
  coaches,
  refreshTrigger,
  onQuickAddForSlot,
  onConvertTrial,
  onNotify
}: {
  coaches: CoachRecord[]
  refreshTrigger: number
  onQuickAddForSlot: (date: string, slot: TimeSlot) => void
  onConvertTrial?: (trial: TrialConversionSource) => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(getVnTodayDateString()))
  const [coachFilter, setCoachFilter] = useState<string>('')
  const [typeFilter, setTypeFilter] = useState<'all' | 'member' | 'trial'>('all')
  const [schedule, setSchedule] = useState<WeeklyScheduleData | null>(null)
  const [loading, setLoading] = useState(false)

  // Edit modal state for clicked pill
  const [editingItem, setEditingItem] = useState<WeeklyScheduleItem | null>(null)
  const [editStatus, setEditStatus] = useState<string>('')
  const [editCoach, setEditCoach] = useState<string>('')
  const [editNotes, setEditNotes] = useState<string>('')
  const [savingEdit, setSavingEdit] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const loadSchedule = useCallback(async () => {
    setLoading(true)
    try {
      const res = await window.hwApi.getWeeklySchedule(weekStart, {
        coachName: coachFilter || undefined,
        type: typeFilter
      })
      if (res.success && res.data) {
        setSchedule(res.data)
      } else if (res.errorMessage) {
        onNotify('error', 'Không thể tải thời khóa biểu tuần', res.errorMessage)
      }
    } finally {
      setLoading(false)
    }
  }, [coachFilter, onNotify, typeFilter, weekStart])

  useEffect(() => {
    void loadSchedule()
  }, [loadSchedule, refreshTrigger])

  const openEditModal = (item: WeeklyScheduleItem): void => {
    setEditingItem(item)
    setEditStatus(item.status)
    setEditCoach(item.coachName)
    setEditNotes(item.notes ?? '')
  }

  const handleSaveEdit = async (): Promise<void> => {
    if (!editingItem) return
    setSavingEdit(true)
    try {
      if (editingItem.kind === 'member') {
        const res = await window.hwApi.updateMemberCheckin(editingItem.id, {
          status: editStatus as MemberCheckinStatus,
          coachName: editCoach,
          notes: editNotes
        })
        if (!res.success) {
          onNotify('error', 'Cập nhật thất bại', res.errorMessage)
          return
        }
      } else {
        const res = await window.hwApi.updateTrialCheckin(editingItem.id, {
          status: editStatus as TrialCheckinStatus,
          coachName: editCoach,
          evaluationNote: editNotes
        })
        if (!res.success) {
          onNotify('error', 'Cập nhật thất bại', res.errorMessage)
          return
        }
      }
      onNotify('success', `Đã cập nhật lịch của ${editingItem.displayName}`)
      setEditingItem(null)
      void loadSchedule()
    } finally {
      setSavingEdit(false)
    }
  }

  const handleConfirmDeleteItem = async (): Promise<void> => {
    if (!editingItem) return
    setSavingEdit(true)
    try {
      const res =
        editingItem.kind === 'member'
          ? await window.hwApi.deleteMemberCheckin(editingItem.id)
          : await window.hwApi.deleteTrialCheckin(editingItem.id)
      if (!res.success) {
        onNotify('error', 'Xóa thất bại', res.errorMessage)
        return
      }
      onNotify('info', `Đã xóa lượt check-in ${editingItem.code}`)
      setConfirmDeleteOpen(false)
      setEditingItem(null)
      void loadSchedule()
    } finally {
      setSavingEdit(false)
    }
  }

  const weekEnd = addDaysToYmd(weekStart, 6)

  return (
    <div className="hw-card flex h-full min-h-0 flex-col overflow-hidden">
      {/* Top Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
        {/* Week Navigator */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDaysToYmd(w, -7))}
            className="hw-btn-secondary px-2 py-1 text-xs"
            title="Tuần trước"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Tuần trước</span>
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(getMondayOfWeek(getVnTodayDateString()))}
            className="hw-btn-secondary px-2.5 py-1 text-xs font-bold text-[#0D6EFD] dark:text-sky-400"
          >
            Tuần này
          </button>
          <button
            type="button"
            onClick={() => setWeekStart((w) => addDaysToYmd(w, 7))}
            className="hw-btn-secondary px-2 py-1 text-xs"
            title="Tuần sau"
          >
            <span className="hidden sm:inline">Tuần sau</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          <span className="ml-1 rounded-lg bg-[#F3F6FA] px-2.5 py-1 font-mono text-[12.5px] font-bold text-[#1E293B] dark:bg-slate-800 dark:text-slate-200">
            {formatYmdToDmy(weekStart)} — {formatYmdToDmy(weekEnd)}
          </span>
        </div>

        {/* Type Filter & Summary Badges */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-[#F3F6FA] p-0.5 text-[12.5px] dark:bg-slate-950">
            {(['all', 'member', 'trial'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                  typeFilter === t
                    ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                    : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
                }`}
              >
                {t === 'all' ? 'Tất cả' : t === 'member' ? 'Hội viên' : 'Trial'}
              </button>
            ))}
          </div>

          {schedule && (
            <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                Tổng: {schedule.summary.totalCount}
              </span>
              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                HV: {schedule.summary.memberCount}
              </span>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                Trial: {schedule.summary.trialCount}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Coach Filter Chips */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#EEF2F7] bg-[#FAFCFF] px-4 py-2 text-[12.5px] dark:border-slate-800 dark:bg-slate-950/50">
        <button
          type="button"
          onClick={() => setCoachFilter('')}
          className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
            coachFilter === ''
              ? 'bg-[#0D6EFD] text-white'
              : 'bg-white text-[#64748B] ring-1 ring-[#DCE4F0] hover:text-[#1E293B] dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700'
          }`}
        >
          Tất cả HLV
        </button>
        {coaches.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setCoachFilter(c.name)}
            className={`rounded-full px-2.5 py-0.5 font-semibold transition-colors ${
              coachFilter === c.name
                ? 'bg-[#0D6EFD] text-white'
                : 'bg-white text-[#64748B] ring-1 ring-[#DCE4F0] hover:text-[#1E293B] dark:bg-slate-900 dark:text-slate-400 dark:ring-slate-700'
            }`}
          >
            {c.name}
          </button>
        ))}
        {loading && <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin text-[#1677FF]" />}
      </div>

      {/* 8 Fixed Time Slots × 7 Days Grid */}
      <div className="flex-1 overflow-auto">
        {!schedule ? (
          <div className="flex h-48 items-center justify-center text-xs text-[#64748B]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1677FF]" />
            Đang tải thời khóa biểu...
          </div>
        ) : (
          <table className="w-full min-w-[960px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-white dark:bg-slate-900">
              <tr>
                <th className="w-28 border-r border-b border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-2.5 text-left text-[12.5px] font-bold text-[#475569] dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  Khung giờ
                </th>
                {schedule.days.map((day) => (
                  <th
                    key={day.date}
                    className={`border-r border-b border-[#E6ECF5] px-2 py-2 text-center dark:border-slate-800 ${
                      day.isToday
                        ? 'bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/60 dark:text-sky-300'
                        : 'bg-[#F8FAFC] text-[#1E293B] dark:bg-slate-950 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-[12.5px] font-bold">{day.weekdayLabel}</div>
                    <div className="font-mono text-[12px] font-medium opacity-75">
                      {formatYmdToDmy(day.date)}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {FIXED_TIME_SLOTS.map((slot) => (
                <tr key={slot} className="align-top">
                  <td className="border-r border-b border-[#E6ECF5] bg-[#FAFCFF] px-2.5 py-2 font-mono text-[12.5px] font-bold whitespace-nowrap text-[#334155] dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                    {slot}
                  </td>
                  {schedule.days.map((day) => {
                    const items = schedule.slots[slot]?.[day.date] ?? []
                    return (
                      <td
                        key={`${slot}-${day.date}`}
                        className={`group relative min-h-[64px] border-r border-b border-[#E6ECF5] p-1.5 align-top dark:border-slate-800 ${
                          day.isToday ? 'bg-[#F7FAFF] dark:bg-sky-950/15' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onQuickAddForSlot(day.date, slot)}
                          title={`Đặt lịch / Check-in ${formatYmdToDmy(day.date)} (${slot})`}
                          className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-md bg-white/90 text-[#1677FF] opacity-0 shadow-sm ring-1 ring-[#DCE4F0] transition-opacity group-hover:opacity-100 hover:bg-[#EEF5FF] dark:bg-slate-800 dark:text-sky-400 dark:ring-slate-700"
                        >
                          <Plus className="h-3 w-3" />
                        </button>

                        <div className="space-y-1">
                          {items.map((item) => {
                            const isTrial = item.kind === 'trial'
                            return (
                              <button
                                key={`${item.kind}-${item.id}`}
                                type="button"
                                onClick={() => openEditModal(item)}
                                title={`${item.displayName}${item.phone ? ` (${item.phone})` : ''} · ${item.coachName} · ${item.status}${item.notes ? ` · ${item.notes}` : ''}`}
                                className={`flex w-full flex-col rounded-xl border px-2 py-1.5 text-left transition-all hover:shadow-sm ${
                                  isTrial
                                    ? 'border-amber-200/90 bg-amber-50/85 text-amber-950 hover:border-amber-300'
                                    : 'border-sky-200/80 bg-[#F0F7FF] text-[#0F172A] hover:border-sky-300'
                                }`}
                              >
                                <div className="flex items-center gap-1">
                                  <span
                                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${getStatusDotClass(item.status)}`}
                                  />
                                  <span className="truncate text-[12.5px] font-bold">
                                    {item.displayName}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex items-center justify-between gap-1 text-[9.5px] opacity-80">
                                  <span className="truncate">{item.coachName}</span>
                                  <span className="flex shrink-0 items-center gap-1">
                                    {item.isExtraSession && (
                                      <span className="rounded border border-amber-200 bg-amber-50 px-1 font-bold text-amber-800">
                                        Buổi dư
                                      </span>
                                    )}
                                    {!isTrial && item.packageType && (
                                      <span
                                        className={`max-w-[78px] truncate rounded px-1 font-bold ${getSchedulePkgBadgeClass(item.packageType)}`}
                                      >
                                        {item.packageType}
                                      </span>
                                    )}
                                    {isTrial && (
                                      <span className="rounded bg-amber-200/80 px-1 font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-200">
                                        Trial
                                      </span>
                                    )}
                                  </span>
                                </div>
                              </button>
                            )
                          })}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Edit Pill Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[1px]">
          <div className="hw-card w-full max-w-md p-5 text-xs">
            <div className="flex items-start justify-between border-b border-[#EEF2F7] pb-3 dark:border-slate-800">
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[12.5px] font-bold text-[#0D6EFD] dark:text-sky-400">
                    {editingItem.code}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${
                      editingItem.kind === 'trial'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {editingItem.kind === 'trial' ? 'Trial' : editingItem.memberCode || 'Hội viên'}
                  </span>
                </div>
                <h3 className="mt-0.5 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  {editingItem.displayName}
                </h3>
                <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                  {formatYmdToDmy(editingItem.checkinDate)} · {editingItem.timeSlot}
                  {editingItem.phone ? ` · SĐT: ${editingItem.phone}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Trạng thái
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                  className="hw-input text-xs"
                >
                  {editingItem.kind === 'member' && editStatus === 'Dời lịch' && (
                    <option value="Dời lịch" disabled>
                      Dời lịch (cũ)
                    </option>
                  )}
                  {(editingItem.kind === 'member'
                    ? QUICK_CHECKIN_STATUSES
                    : TRIAL_CHECKIN_STATUSES
                  ).map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  HLV phụ trách
                </label>
                <select
                  value={editCoach}
                  onChange={(e) => setEditCoach(e.target.value)}
                  className="hw-input text-xs"
                >
                  <option value="">-- Chọn HLV --</option>
                  {editCoach && !coaches.some((c) => c.name === editCoach) && (
                    <option value={editCoach}>{editCoach} (cũ)</option>
                  )}
                  {coaches.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  {editingItem.kind === 'trial' ? 'Đánh giá / Ghi chú' : 'Ghi chú'}
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="hw-input text-xs"
                />
              </div>

              {editingItem.kind === 'trial' && onConvertTrial && (
                <div className="rounded-xl border border-amber-300/80 bg-amber-50/90 p-3 dark:border-amber-700/70 dark:bg-amber-950/35">
                  <p className="text-[12px] font-semibold text-amber-900 dark:text-amber-200">
                    Khách chốt gói ngay trong ngày?
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-amber-800/90 dark:text-amber-300/85">
                    Chuyển trực tiếp lịch Trial này thành hội viên &amp; gói tập (Challenge / gói
                    chính thức), giữ nguyên ngày &amp; khung giờ và gửi phiếu thu sang Doanh thu.
                  </p>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => {
                      const trialSource: TrialConversionSource = {
                        id: editingItem.id,
                        trialCode: editingItem.code,
                        customerName: editingItem.displayName,
                        phone: editingItem.phone,
                        checkinDate: editingItem.checkinDate,
                        timeSlot: editingItem.timeSlot,
                        arrivalTime: editingItem.arrivalTime,
                        coachName: editCoach || editingItem.coachName,
                        status: editStatus || editingItem.status,
                        notes: editNotes
                      }
                      setEditingItem(null)
                      onConvertTrial(trialSource)
                    }}
                    className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-60"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>Chuyển sang Gói tập / Thử thách</span>
                  </button>
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
              <button
                type="button"
                disabled={savingEdit}
                onClick={() => setConfirmDeleteOpen(true)}
                className="hw-btn-danger px-2.5 py-1.5 text-xs"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="hw-btn-secondary text-xs"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => void handleSaveEdit()}
                  className="hw-btn-primary text-xs"
                >
                  {savingEdit ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Lưu thay đổi</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={confirmDeleteOpen && Boolean(editingItem)}
        title="Xác nhận xóa lượt check-in?"
        description={
          editingItem
            ? `Xóa lượt check-in "${editingItem.displayName}" (${editingItem.code})?`
            : ''
        }
        confirmLabel="Xóa"
        busy={savingEdit}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={handleConfirmDeleteItem}
      />
    </div>
  )
}
