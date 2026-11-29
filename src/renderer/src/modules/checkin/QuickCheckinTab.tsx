import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Search,
  Sparkles,
  UserCheck,
  UserPlus,
  Users
} from 'lucide-react'
import {
  FIXED_TIME_SLOTS,
  formatYmdToDmy,
  getVnTodayDateString,
  MEMBER_CHECKIN_STATUSES,
  TRIAL_CHECKIN_STATUSES,
  type MemberCheckinStatus,
  type TimeSlot,
  type TrialCheckinStatus
} from '@shared/checkin-constants'
import type {
  CoachRecord,
  MemberWithActivePackage,
  UnifiedCheckinHistoryItem
} from '@shared/types'
import { QuickCreateMemberModal } from './QuickCreateMemberModal'

export function QuickCheckinTab({
  coaches,
  prefillDate,
  prefillSlot,
  refreshTrigger,
  onClearPrefill,
  onNotify
}: {
  coaches: CoachRecord[]
  prefillDate?: string
  prefillSlot?: TimeSlot
  refreshTrigger: number
  onClearPrefill: () => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const [mode, setMode] = useState<'member' | 'trial'>('member')
  const [createMemberOpen, setCreateMemberOpen] = useState(false)

  // Member search state
  const [memberQuery, setMemberQuery] = useState('')
  const [memberResults, setMemberResults] = useState<MemberWithActivePackage[]>([])
  const [searchingMembers, setSearchingMembers] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [selectedMember, setSelectedMember] = useState<MemberWithActivePackage | null>(null)

  // Shared form fields
  const todayStr = getVnTodayDateString()
  const [checkinDate, setCheckinDate] = useState(prefillDate ?? todayStr)
  const [timeSlot, setTimeSlot] = useState<TimeSlot>(prefillSlot ?? '17:15 - 18:30')
  const [arrivalTime, setArrivalTime] = useState('')
  const [coachName, setCoachName] = useState(coaches[0]?.name ?? 'HLV Việt')
  const [memberStatus, setMemberStatus] = useState<MemberCheckinStatus>('Đi đúng giờ')
  const [notes, setNotes] = useState('')

  // Trial specific fields
  const [trialName, setTrialName] = useState('')
  const [trialPhone, setTrialPhone] = useState('')
  const [trialBookingCode, setTrialBookingCode] = useState('Vãng lai')
  const [trialStatus, setTrialStatus] = useState<TrialCheckinStatus>('Chưa tới')
  const [trialEvalNote, setTrialEvalNote] = useState('')

  const [submitting, setSubmitting] = useState(false)

  // Today's check-in list
  const [todayItems, setTodayItems] = useState<UnifiedCheckinHistoryItem[]>([])
  const [loadingToday, setLoadingToday] = useState(false)
  const [todaySearch, setTodaySearch] = useState('')
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  useEffect(() => {
    if (prefillDate) setCheckinDate(prefillDate)
    if (prefillSlot) setTimeSlot(prefillSlot)
    if (prefillDate || prefillSlot) {
      onClearPrefill()
    }
  }, [prefillDate, prefillSlot, onClearPrefill])

  useEffect(() => {
    if (coaches.length > 0 && !coaches.some((c) => c.name === coachName)) {
      setCoachName(coaches[0].name)
    }
  }, [coaches, coachName])

  const loadTodayList = useCallback(async () => {
    setLoadingToday(true)
    try {
      const today = getVnTodayDateString()
      const res = await window.hwApi.listCheckinHistory({
        type: 'all',
        startDate: today,
        endDate: today
      })
      if (res.success && res.data) {
        setTodayItems(res.data)
      }
    } finally {
      setLoadingToday(false)
    }
  }, [])

  useEffect(() => {
    void loadTodayList()
  }, [loadTodayList, refreshTrigger])

  // Debounced member search
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchingMembers(true)
      void window.hwApi
        .searchMembersWithActivePackage(memberQuery)
        .then((res) => {
          if (res.success && res.data) {
            setMemberResults(res.data)
          }
        })
        .finally(() => setSearchingMembers(false))
    }, 200)
    return () => clearTimeout(timer)
  }, [memberQuery, refreshTrigger])

  const handleSubmitMemberCheckin = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!selectedMember) {
      onNotify('info', 'Chưa chọn hội viên', 'Vui lòng tìm và chọn một hội viên trước khi check-in.')
      return
    }
    setSubmitting(true)
    try {
      const res = await window.hwApi.createMemberCheckin({
        memberId: selectedMember.id,
        packageId: selectedMember.activePackage?.id ?? null,
        checkinDate,
        timeSlot,
        arrivalTime: arrivalTime || null,
        serviceContent:
          selectedMember.activePackage?.serviceType === 'PT 1:1'
            ? 'Tập PT 1:1'
            : 'Tập luyện hội viên',
        coachName,
        status: memberStatus,
        notes: notes.trim() || undefined
      })

      if (!res.success || !res.data) {
        onNotify('error', 'Check-in thất bại', res.errorMessage)
        return
      }

      onNotify(
        'success',
        `Đã check-in ${selectedMember.fullName}`,
        `${res.data.checkinCode} · ${timeSlot} · ${memberStatus}`
      )
      setNotes('')
      setArrivalTime('')
      // Refresh member package balance & today list
      const refreshed = await window.hwApi.searchMembersWithActivePackage(selectedMember.memberCode)
      if (refreshed.success && refreshed.data) {
        const updated = refreshed.data.find((m) => m.id === selectedMember.id)
        if (updated) setSelectedMember(updated)
      }
      void loadTodayList()
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmitTrial = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!trialName.trim()) {
      onNotify('info', 'Thiếu tên khách tập thử', 'Vui lòng nhập họ tên khách.')
      return
    }
    setSubmitting(true)
    try {
      const res = await window.hwApi.createTrialCheckin({
        bookingCode: trialBookingCode.trim() || 'Vãng lai',
        customerName: trialName.trim(),
        phone: trialPhone.trim() || undefined,
        checkinDate,
        timeSlot,
        arrivalTime: arrivalTime || null,
        coachName,
        status: trialStatus,
        evaluationNote: trialEvalNote.trim() || undefined
      })

      if (!res.success || !res.data) {
        onNotify('error', 'Lưu lịch Trial thất bại', res.errorMessage)
        return
      }

      onNotify(
        'success',
        `Đã lưu lịch Trial: ${res.data.customerName}`,
        `${res.data.trialCode} · ${timeSlot} · ${trialStatus}`
      )
      setTrialName('')
      setTrialPhone('')
      setTrialEvalNote('')
      setArrivalTime('')
      void loadTodayList()
    } finally {
      setSubmitting(false)
    }
  }

  const handleQuickArrive = async (item: UnifiedCheckinHistoryItem): Promise<void> => {
    setUpdatingId(item.id)
    try {
      const now = new Date()
      const hh = String(now.getHours()).padStart(2, '0')
      const mm = String(now.getMinutes()).padStart(2, '0')
      const nowHhMm = `${hh}:${mm}`

      if (item.kind === 'member') {
        const res = await window.hwApi.updateMemberCheckin(item.id, {
          status: 'Đi đúng giờ',
          arrivalTime: item.arrivalTime ?? nowHhMm
        })
        if (res.success) {
          onNotify('success', `Đã xác nhận đến: ${item.customerName}`)
          void loadTodayList()
        } else {
          onNotify('error', 'Cập nhật thất bại', res.errorMessage)
        }
      } else {
        const res = await window.hwApi.updateTrialCheckin(item.id, {
          status: 'Đã tới',
          arrivalTime: item.arrivalTime ?? nowHhMm
        })
        if (res.success) {
          onNotify('success', `Khách Trial đã tới: ${item.customerName}`)
          void loadTodayList()
        } else {
          onNotify('error', 'Cập nhật thất bại', res.errorMessage)
        }
      }
    } finally {
      setUpdatingId(null)
    }
  }

  const filteredToday = useMemo(() => {
    const q = todaySearch.trim().toLowerCase()
    const base = q
      ? todayItems.filter(
          (i) =>
            i.customerName.toLowerCase().includes(q) ||
            i.code.toLowerCase().includes(q) ||
            (i.memberCode && i.memberCode.toLowerCase().includes(q)) ||
            i.coachName.toLowerCase().includes(q)
        )
      : todayItems

    return [...base].sort((a, b) => {
      const slotDiff = FIXED_TIME_SLOTS.indexOf(a.timeSlot) - FIXED_TIME_SLOTS.indexOf(b.timeSlot)
      if (slotDiff !== 0) return slotDiff
      return a.customerName.localeCompare(b.customerName, 'vi')
    })
  }, [todayItems, todaySearch])

  const pkg = selectedMember?.activePackage ?? null

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-3.5 overflow-hidden lg:grid-cols-12">
      {/* Left Card: Fast Check-in Form */}
      <section className="hw-card flex min-h-0 flex-col overflow-hidden lg:col-span-5">
        <div className="border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          <div className="flex rounded-xl bg-[#F3F6FA] p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setMode('member')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                mode === 'member'
                  ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Hội viên</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('trial')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                mode === 'trial'
                  ? 'bg-white text-amber-600 shadow-sm dark:bg-slate-800 dark:text-amber-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Khách tập thử (Trial)</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {mode === 'member' ? (
            <form onSubmit={(e) => void handleSubmitMemberCheckin(e)} className="space-y-3.5 text-xs">
              {/* Member Combobox */}
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="font-semibold text-[#1E293B] dark:text-slate-300">
                    Tìm hội viên (Tên / Mã KH / SĐT) <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setCreateMemberOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0D6EFD] hover:underline dark:text-sky-400"
                  >
                    <UserPlus className="h-3 w-3" />
                    <span>+ Thêm nhanh HV</span>
                  </button>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={memberQuery}
                    onFocus={() => setDropdownOpen(true)}
                    onBlur={() => setTimeout(() => setDropdownOpen(false), 180)}
                    onChange={(e) => {
                      setMemberQuery(e.target.value)
                      setDropdownOpen(true)
                    }}
                    placeholder="Gõ tên, KH0001 hoặc SĐT..."
                    className="hw-input pl-9 text-xs"
                  />
                  {searchingMembers && (
                    <Loader2 className="absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" />
                  )}

                  {dropdownOpen && (
                    <div className="absolute top-full right-0 left-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[#DCE4F0] bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                      {memberResults.length === 0 ? (
                        <div className="px-3 py-3 text-center text-[11px] text-[#64748B]">
                          Không tìm thấy hội viên phù hợp.
                        </div>
                      ) : (
                        memberResults.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onMouseDown={() => {
                              setSelectedMember(m)
                              setMemberQuery(`${m.memberCode} — ${m.fullName}`)
                              if (m.activePackage?.coachName) {
                                setCoachName(m.activePackage.coachName)
                              }
                              setDropdownOpen(false)
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#F3F6FA] dark:hover:bg-slate-800"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#1E293B] dark:text-slate-100">
                                <span className="mr-1.5 font-mono text-[#0D6EFD] dark:text-sky-400">
                                  {m.memberCode}
                                </span>
                                {m.fullName}
                              </p>
                              <p className="truncate text-[10.5px] text-[#64748B] dark:text-slate-400">
                                {m.phone || 'Chưa có SĐT'}
                                {m.activePackage
                                  ? ` · ${m.activePackage.serviceType} (${m.activePackage.packageType})`
                                  : ' · Chưa có gói'}
                              </p>
                            </div>
                            {m.activePackage && (
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                  m.activePackage.isExpired
                                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                    : m.activePackage.isLowSessions || m.activePackage.isExpiringSoon
                                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                      : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                }`}
                              >
                                {m.activePackage.isUnlimited
                                  ? 'Không GH'
                                  : `Còn ${m.activePackage.remainingSessions ?? 0} buổi`}
                              </span>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Member Package Status Card */}
              {selectedMember && (
                <div
                  className={`rounded-xl border p-3 ${
                    pkg?.isExpired
                      ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30'
                      : pkg?.isLowSessions || pkg?.isExpiringSoon
                        ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'
                        : 'border-[#DCE8FF] bg-[#F8FAFF] dark:border-slate-700 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[11px] font-bold text-[#0D6EFD] dark:text-sky-400">
                        {selectedMember.memberCode}
                      </span>
                      <p className="text-[13px] font-bold text-[#1E293B] dark:text-slate-100">
                        {selectedMember.fullName}
                      </p>
                    </div>
                    {pkg && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          pkg.isExpired
                            ? 'bg-rose-600 text-white'
                            : pkg.isLowSessions || pkg.isExpiringSoon
                              ? 'bg-amber-500 text-white'
                              : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {pkg.isExpired
                          ? 'Hết hạn / Hết buổi'
                          : pkg.isLowSessions
                            ? `Sắp hết buổi (${pkg.remainingSessions})`
                            : pkg.isExpiringSoon
                              ? 'Sắp hết hạn'
                              : pkg.status}
                      </span>
                    )}
                  </div>

                  {pkg ? (
                    <div className="mt-2 grid grid-cols-3 gap-2 border-t border-black/5 pt-2 text-[11px] dark:border-white/10">
                      <div>
                        <p className="text-[#64748B] dark:text-slate-400">Gói hiện tại</p>
                        <p className="font-bold text-[#1E293B] dark:text-slate-100">
                          {pkg.serviceType} · {pkg.packageType}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B] dark:text-slate-400">Buổi còn lại</p>
                        <p className="font-bold text-[#1E293B] dark:text-slate-100">
                          {pkg.isUnlimited
                            ? 'Không giới hạn'
                            : `${pkg.remainingSessions ?? 0} / ${pkg.totalSessions ?? 0} buổi`}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#64748B] dark:text-slate-400">Hạn dùng</p>
                        <p className="font-bold text-[#1E293B] dark:text-slate-100">
                          {pkg.endDate ? formatYmdToDmy(pkg.endDate) : 'Không cố định'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Hội viên này chưa có gói tập đang hoạt động.
                    </p>
                  )}
                </div>
              )}

              {/* Date, Time Slot, Arrival Time */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Ngày tập
                  </label>
                  <input
                    type="date"
                    required
                    value={checkinDate}
                    onChange={(e) => setCheckinDate(e.target.value)}
                    className="hw-input text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Giờ đến thực tế
                  </label>
                  <input
                    type="time"
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="hw-input text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Khung giờ cố định
                  </label>
                  <select
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value as TimeSlot)}
                    className="hw-input text-xs"
                  >
                    {FIXED_TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    HLV phụ trách
                  </label>
                  <select
                    value={coachName}
                    onChange={(e) => setCoachName(e.target.value)}
                    className="hw-input text-xs"
                  >
                    {coaches.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Status Pills */}
              <div>
                <label className="mb-1.5 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Trạng thái check-in
                </label>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {MEMBER_CHECKIN_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setMemberStatus(st)}
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        memberStatus === st
                          ? 'border-[#1677FF] bg-[#EEF5FF] text-[#0D6EFD] dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'border-[#DCE4F0] bg-white text-[#64748B] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Ghi chú
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú buổi tập (nếu có)..."
                  className="hw-input text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !selectedMember}
                className="hw-btn-primary w-full py-2.5 text-[13px]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang lưu check-in...</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="h-4 w-4" />
                    <span>Xác nhận Check-in</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            /* Trial Check-in Form */
            <form onSubmit={(e) => void handleSubmitTrial(e)} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Tên khách tập thử <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={trialName}
                    onChange={(e) => setTrialName(e.target.value)}
                    placeholder="VD: Chị Lan Anh"
                    className="hw-input text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Số điện thoại
                  </label>
                  <input
                    type="text"
                    value={trialPhone}
                    onChange={(e) => setTrialPhone(e.target.value)}
                    placeholder="09..."
                    className="hw-input text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Nguồn / Mã hẹn
                  </label>
                  <input
                    type="text"
                    value={trialBookingCode}
                    onChange={(e) => setTrialBookingCode(e.target.value)}
                    placeholder="Vãng lai / Ads / Giới thiệu"
                    className="hw-input text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Ngày hẹn / tập <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={checkinDate}
                    onChange={(e) => setCheckinDate(e.target.value)}
                    className="hw-input text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Giờ đến thực tế
                  </label>
                  <input
                    type="time"
                    value={arrivalTime}
                    onChange={(e) => setArrivalTime(e.target.value)}
                    className="hw-input text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    Khung giờ <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value as TimeSlot)}
                    className="hw-input text-xs"
                  >
                    {FIXED_TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                    HLV phụ trách <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={coachName}
                    onChange={(e) => setCoachName(e.target.value)}
                    className="hw-input text-xs"
                  >
                    {coaches.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Xác nhận đến
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {TRIAL_CHECKIN_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setTrialStatus(st)}
                      className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        trialStatus === st
                          ? 'border-amber-500 bg-amber-50 text-amber-700 dark:border-amber-400 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'border-[#DCE4F0] bg-white text-[#64748B] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                  Đánh giá / Ghi chú
                </label>
                <textarea
                  rows={2}
                  value={trialEvalNote}
                  onChange={(e) => setTrialEvalNote(e.target.value)}
                  placeholder="Mục tiêu tập, cảm nhận sau buổi thử..."
                  className="hw-input text-xs"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="hw-btn-emerald w-full py-2.5 text-[13px]"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang lưu lịch Trial...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    <span>Lưu lịch Trial</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </section>

      {/* Right Card: Today's Live Schedule & 1-Click Check-in */}
      <section className="hw-card flex min-h-0 flex-col overflow-hidden lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#1E293B] dark:text-slate-100">
              <Calendar className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
              <span>Lịch &amp; Check-in hôm nay ({formatYmdToDmy(todayStr)})</span>
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
              Tổng {todayItems.length} lượt · Nhấn nút xác nhận 1 chạm khi khách bước vào phòng tập.
            </p>
          </div>

          <div className="relative w-52">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={todaySearch}
              onChange={(e) => setTodaySearch(e.target.value)}
              placeholder="Tìm nhanh hôm nay..."
              className="hw-input py-1 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {loadingToday && todayItems.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-xs text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1677FF]" />
              Đang tải lịch hôm nay...
            </div>
          ) : filteredToday.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center text-center text-xs text-[#64748B]">
              <Clock className="mb-2 h-7 w-7 text-slate-300 dark:text-slate-700" />
              <p className="font-medium">Chưa có lượt check-in nào cho hôm nay.</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Chọn hội viên hoặc tạo lịch Trial ở cột bên trái để bắt đầu.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredToday.map((item) => {
                const isPending = item.status === 'Chưa tới'
                const isArrived = item.status === 'Đi đúng giờ' || item.status === 'Đã tới'
                return (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6ECF5] bg-[#FAFCFF] px-3.5 py-2.5 transition-colors hover:border-[#BFD6FF] dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-[#EEF5FF] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-300">
                          {item.timeSlot}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            item.kind === 'trial'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                          }`}
                        >
                          {item.kind === 'trial' ? 'Trial' : item.memberCode || 'Hội viên'}
                        </span>
                        <span className="truncate text-[13px] font-bold text-[#1E293B] dark:text-slate-100">
                          {item.customerName}
                        </span>
                        {item.arrivalTime && (
                          <span className="text-[11px] text-[#64748B] dark:text-slate-400">
                            · Đến {item.arrivalTime}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-[#64748B] dark:text-slate-400">
                        {item.coachName}
                        {item.packageLabel ? ` · ${item.packageLabel}` : ''}
                        {item.notes ? ` · "${item.notes}"` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {isPending ? (
                        <button
                          type="button"
                          disabled={updatingId === item.id}
                          onClick={() => void handleQuickArrive(item)}
                          className="hw-btn-emerald px-2.5 py-1 text-[11px]"
                        >
                          {updatingId === item.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Check className="h-3 w-3" />
                          )}
                          <span>{item.kind === 'trial' ? 'Đã tới' : 'Đi đúng giờ'}</span>
                        </button>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            isArrived
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {isArrived && <CheckCircle2 className="h-3 w-3" />}
                          {item.status}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>

      <QuickCreateMemberModal
        open={createMemberOpen}
        coaches={coaches}
        onClose={() => setCreateMemberOpen(false)}
        onCreated={(m) => {
          setSelectedMember(m)
          setMemberQuery(`${m.memberCode} — ${m.fullName}`)
          onNotify('success', `Đã thêm hội viên ${m.memberCode}`, m.fullName)
        }}
      />
    </div>
  )
}
