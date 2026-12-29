import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Calendar,
  Clock,
  History,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users
} from 'lucide-react'
import {
  evaluatePackageChallengeStatus,
  getCheckinEligibilityWarning,
  resolveChallengeEndDate,
  type CheckinEligibilityWarning
} from '@shared/challenge-helpers'
import {
  addDaysToYmd,
  FIXED_TIME_SLOTS,
  formatYmdToDmy,
  getPackageCategory,
  getVnTodayDateString,
  mapTrialDbToDisplayStatus,
  mapUnifiedStatusToTrialDb,
  QUICK_CHECKIN_STATUSES,
  type QuickCheckinStatus,
  type TimeSlot
} from '@shared/checkin-constants'
import { computeMemberStatus, isChallengePackageType } from '@shared/member-helpers'
import { buildPaymentSubmittedToastTitle } from '@shared/payment-confirmation-helpers'
import { getModifierKeyLabel } from '@shared/platform'
import type {
  CoachRecord,
  MemberWithActivePackage,
  TrialConversionSource,
  UnifiedCheckinHistoryItem
} from '@shared/types'
import { ConfirmActionModal } from '@renderer/components/ConfirmActionModal'
import { ChallengeStatusBadge } from './ChallengeStatusBadge'
import { ExtraSessionWarningModal } from './ExtraSessionWarningModal'
import { QuickCreateMemberModal } from './QuickCreateMemberModal'

const MOD_KEY = getModifierKeyLabel()

function formatRelativeTime(isoString: string): string {
  const ts = Date.parse(isoString)
  if (!Number.isFinite(ts)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return 'Vừa xong'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin} phút trước`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr} giờ trước`
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

function getPackagePillClass(packageType?: string | null): string {
  const cat = getPackageCategory(packageType)
  if (cat === 'challenge') {
    return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
  }
  if (cat === 'time') {
    return 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300'
  }
  return 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
}

function extractCleanPackageType(packageLabel?: string | null): string | null {
  if (!packageLabel) return null
  const parts = packageLabel.split('·').map((s) => s.trim())
  const candidate = parts.length > 1 ? parts[parts.length - 1] : parts[0]
  if (!candidate || candidate === 'Tập luyện hội viên' || candidate.startsWith('Trial')) {
    return null
  }
  return candidate
}

function getDisplayStatus(item: UnifiedCheckinHistoryItem): {
  status: QuickCheckinStatus | 'Dời lịch'
  cleanNote: string | null
} {
  if (item.kind === 'trial') {
    return mapTrialDbToDisplayStatus(item.status, item.notes)
  }
  if (item.status === 'Dời lịch') {
    return { status: 'Dời lịch', cleanNote: item.notes }
  }
  const s: QuickCheckinStatus =
    item.status === 'Chưa tới'
      ? 'Chưa tới'
      : item.status === 'Vắng'
        ? 'Vắng'
        : 'Đi đúng giờ'
  return { status: s, cleanNote: item.notes }
}

function getStatusBadgeClass(status: QuickCheckinStatus | 'Dời lịch'): string {
  if (status === 'Đi đúng giờ') {
    return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
  }
  if (status === 'Chưa tới') {
    return 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/50 dark:text-sky-300'
  }
  if (status === 'Dời lịch') {
    return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300'
  }
  return 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300'
}

export function QuickCheckinTab({
  coaches,
  prefillDate,
  prefillSlot,
  refreshTrigger,
  onClearPrefill,
  onPaymentSubmitted,
  onChallengeDataChanged,
  onRequestMemberRenewal,
  onConvertTrial,
  onNotify
}: {
  coaches: CoachRecord[]
  prefillDate?: string
  prefillSlot?: TimeSlot
  refreshTrigger: number
  onClearPrefill: () => void
  onPaymentSubmitted?: () => void
  onChallengeDataChanged?: () => void
  onRequestMemberRenewal?: (
    memberId: string,
    autoApplyChallengeDeposit: boolean,
    sourceChallengePackageId: string | null
  ) => void
  onConvertTrial?: (trial: TrialConversionSource) => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const todayStr = getVnTodayDateString()
  const yesterdayStr = addDaysToYmd(todayStr, -1)

  const [customerType, setCustomerType] = useState<'member' | 'trial'>('member')
  const [createMemberOpen, setCreateMemberOpen] = useState(false)

  // Customer inputs + refs for rapid batch-entry focus return
  const memberInputRef = useRef<HTMLInputElement | null>(null)
  const trialInputRef = useRef<HTMLInputElement | null>(null)

  const [memberQuery, setMemberQuery] = useState('')
  const [memberResults, setMemberResults] = useState<MemberWithActivePackage[]>([])
  const [searchingMembers, setSearchingMembers] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [selectedMember, setSelectedMember] = useState<MemberWithActivePackage | null>(null)
  const [trialName, setTrialName] = useState('')

  // Default Ngày tập = Today (Hôm nay, UTC+7); sticky across consecutive check-ins
  const [checkinDate, setCheckinDate] = useState(prefillDate ?? todayStr)
  const [timeSlot, setTimeSlot] = useState<TimeSlot>(prefillSlot ?? '17:15 - 18:30')
  // Never pre-select a default coach — must be explicitly chosen
  const [coachName, setCoachName] = useState('')
  const [coachError, setCoachError] = useState<string | null>(null)
  const [status, setStatus] = useState<QuickCheckinStatus>('Đi đúng giờ')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Right panel: Lịch & Check-in vừa thêm
  const [rightFilter, setRightFilter] = useState<'recent' | 'selected-date'>('recent')
  const [recentItems, setRecentItems] = useState<UnifiedCheckinHistoryItem[]>([])
  const [loadingList, setLoadingList] = useState(false)
  const [listSearch, setListSearch] = useState('')
  const [busyItemId, setBusyItemId] = useState<string | null>(null)
  const [confirmDeleteItem, setConfirmDeleteItem] =
    useState<UnifiedCheckinHistoryItem | null>(null)
  const [extraWarningState, setExtraWarningState] = useState<{
    member: MemberWithActivePackage
    warning: CheckinEligibilityWarning
  } | null>(null)

  useEffect(() => {
    if (prefillDate) setCheckinDate(prefillDate)
    if (prefillSlot) setTimeSlot(prefillSlot)
    if (prefillDate || prefillSlot) {
      onClearPrefill()
    }
  }, [prefillDate, prefillSlot, onClearPrefill])

  const loadRightList = useCallback(async () => {
    setLoadingList(true)
    try {
      const res =
        rightFilter === 'recent'
          ? await window.hwApi.listRecentCheckins(30)
          : await window.hwApi.listCheckinHistory({
              type: 'all',
              startDate: checkinDate,
              endDate: checkinDate
            })
      if (res.success && res.data) {
        setRecentItems(res.data)
      }
    } finally {
      setLoadingList(false)
    }
  }, [checkinDate, rightFilter])

  useEffect(() => {
    void loadRightList()
  }, [loadRightList, refreshTrigger])

  // Debounced member search
  useEffect(() => {
    if (customerType !== 'member') return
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
    }, 180)
    return () => clearTimeout(timer)
  }, [customerType, memberQuery, refreshTrigger])

  const focusCustomerInput = useCallback(() => {
    setTimeout(() => {
      if (customerType === 'member') {
        memberInputRef.current?.focus()
      } else {
        trialInputRef.current?.focus()
      }
    }, 30)
  }, [customerType])

  const performMemberCheckin = useCallback(
    async (
      targetMember: MemberWithActivePackage,
      options?: { isExtraSession?: boolean; extraSessionReason?: string }
    ) => {
      setSubmitting(true)
      try {
        const res = await window.hwApi.createMemberCheckin({
          memberId: targetMember.id,
          packageId: targetMember.activePackage?.id ?? null,
          checkinDate,
          timeSlot,
          arrivalTime: null,
          serviceContent: 'Tập luyện hội viên',
          coachName,
          status,
          notes: notes.trim() || undefined,
          isExtraSession: options?.isExtraSession ?? false,
          extraSessionReason: options?.extraSessionReason || undefined
        })

        if (!res.success || !res.data) {
          onNotify('error', 'Lưu Check-in thất bại', res.errorMessage)
          return
        }

        const extraTag = options?.isExtraSession ? ' · Buổi dư' : ''
        onNotify(
          'success',
          `Đã lưu: ${targetMember.fullName}${extraTag}`,
          `${formatYmdToDmy(checkinDate)} · ${timeSlot} · ${status}`
        )
        setExtraWarningState(null)
        setSelectedMember(null)
        setMemberQuery('')
        setNotes('')
        setStatus('Đi đúng giờ')
        void loadRightList()
        onChallengeDataChanged?.()
        focusCustomerInput()
      } finally {
        setSubmitting(false)
      }
    },
    [
      checkinDate,
      coachName,
      focusCustomerInput,
      loadRightList,
      notes,
      onChallengeDataChanged,
      onNotify,
      status,
      timeSlot
    ]
  )

  const submitCheckin = useCallback(async () => {
    if (submitting) return

    if (!coachName.trim()) {
      setCoachError('Vui lòng chọn HLV phụ trách')
      return
    }
    setCoachError(null)

    if (customerType === 'member') {
      if (!selectedMember) {
        onNotify('info', 'Chưa chọn hội viên', 'Vui lòng tìm và chọn hội viên trước khi lưu.')
        memberInputRef.current?.focus()
        return
      }
      if (status === 'Đi đúng giờ') {
        const challengeEval = evaluatePackageChallengeStatus(
          selectedMember.activePackage,
          todayStr
        )
        const warning = getCheckinEligibilityWarning(
          selectedMember,
          selectedMember.activePackage,
          challengeEval,
          todayStr,
          checkinDate
        )
        if (warning) {
          setExtraWarningState({ member: selectedMember, warning })
          return
        }
      }
      await performMemberCheckin(selectedMember)
    } else {
      const cleanName = trialName.trim()
      if (!cleanName) {
        onNotify('info', 'Thiếu tên khách Trial', 'Vui lòng nhập tên khách tập thử.')
        trialInputRef.current?.focus()
        return
      }
      setSubmitting(true)
      try {
        const mapped = mapUnifiedStatusToTrialDb(status, notes)
        const res = await window.hwApi.createTrialCheckin({
          bookingCode: 'Vãng lai',
          customerName: cleanName,
          checkinDate,
          timeSlot,
          arrivalTime: null,
          coachName,
          status: mapped.dbStatus,
          evaluationNote: mapped.evaluationNote ?? undefined
        })

        if (!res.success || !res.data) {
          onNotify('error', 'Lưu Check-in Trial thất bại', res.errorMessage)
          return
        }

        onNotify(
          'success',
          `Đã lưu Trial: ${cleanName}`,
          `${formatYmdToDmy(checkinDate)} · ${timeSlot} · ${status}`
        )
        setTrialName('')
        setNotes('')
        setStatus('Đi đúng giờ')
        void loadRightList()
        focusCustomerInput()
      } finally {
        setSubmitting(false)
      }
    }
  }, [
    checkinDate,
    coachName,
    customerType,
    focusCustomerInput,
    loadRightList,
    notes,
    onNotify,
    selectedMember,
    status,
    submitting,
    timeSlot,
    trialName
  ])

  const handleFormSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    void submitCheckin()
  }

  const handleFormKeyDown = (e: React.KeyboardEvent): void => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      void submitCheckin()
    }
  }

  const handleInlineStatusChange = async (
    item: UnifiedCheckinHistoryItem,
    nextStatus: QuickCheckinStatus
  ): Promise<void> => {
    setBusyItemId(item.id)
    try {
      if (item.kind === 'member') {
        const res = await window.hwApi.updateMemberCheckin(item.id, { status: nextStatus })
        if (!res.success) {
          onNotify('error', 'Cập nhật trạng thái thất bại', res.errorMessage)
          return
        }
      } else {
        const mapped = mapUnifiedStatusToTrialDb(nextStatus, item.notes)
        const res = await window.hwApi.updateTrialCheckin(item.id, {
          status: mapped.dbStatus,
          evaluationNote: mapped.evaluationNote
        })
        if (!res.success) {
          onNotify('error', 'Cập nhật trạng thái thất bại', res.errorMessage)
          return
        }
      }
      onNotify('success', `${item.customerName} → ${nextStatus}`)
      void loadRightList()
      if (item.kind === 'member') {
        onChallengeDataChanged?.()
      }
    } finally {
      setBusyItemId(null)
    }
  }

  const handleConfirmDeleteItem = async (): Promise<void> => {
    const item = confirmDeleteItem
    if (!item) return
    setBusyItemId(item.id)
    try {
      const res =
        item.kind === 'member'
          ? await window.hwApi.deleteMemberCheckin(item.id)
          : await window.hwApi.deleteTrialCheckin(item.id)
      if (!res.success) {
        onNotify('error', 'Xóa thất bại', res.errorMessage)
        return
      }
      setRecentItems((prev) => prev.filter((r) => !(r.id === item.id && r.kind === item.kind)))
      setConfirmDeleteItem(null)
      onNotify('info', `Đã xóa check-in của ${item.customerName}`)
      if (item.kind === 'member') {
        onChallengeDataChanged?.()
      }
    } finally {
      setBusyItemId(null)
    }
  }

  const filteredList = useMemo(() => {
    const q = listSearch.trim().toLowerCase()
    if (!q) return recentItems
    return recentItems.filter(
      (i) =>
        i.customerName.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q) ||
        (i.memberCode && i.memberCode.toLowerCase().includes(q)) ||
        i.coachName.toLowerCase().includes(q)
    )
  }, [listSearch, recentItems])

  const pkg = selectedMember?.activePackage ?? null
  const pkgStatus = useMemo(
    () => (pkg ? computeMemberStatus(pkg, todayStr) : null),
    [pkg, todayStr]
  )
  const hasCustomer = customerType === 'member' ? Boolean(selectedMember) : Boolean(trialName.trim())

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-3.5 overflow-hidden lg:grid-cols-12">
      {/* Left Card: Unified & Streamlined Check-in Form */}
      <section className="hw-card flex min-h-0 flex-col overflow-hidden lg:col-span-5">
        <div className="border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          {/* 1. Loại khách (Hội viên | Khách Trial) */}
          <div className="flex rounded-xl bg-[#F3F6FA] p-1 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setCustomerType('member')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                customerType === 'member'
                  ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>Hội viên</span>
            </button>
            <button
              type="button"
              onClick={() => setCustomerType('trial')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition-all ${
                customerType === 'trial'
                  ? 'bg-white text-amber-600 shadow-sm dark:bg-slate-800 dark:text-amber-400'
                  : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Khách Trial</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleFormSubmit}
          onKeyDown={handleFormKeyDown}
          className="flex-1 space-y-3.5 overflow-y-auto p-4 text-xs"
        >
          {/* 2. Tên khách hàng */}
          {customerType === 'member' ? (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="font-semibold text-[#1E293B] dark:text-slate-300">
                  Tên khách hàng (Hội viên) <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setCreateMemberOpen(true)}
                  className="inline-flex items-center gap-1 text-[12.5px] font-bold text-[#0D6EFD] hover:underline dark:text-sky-400"
                >
                  <UserPlus className="h-3 w-3" />
                  <span>+ Thêm nhanh HV</span>
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={memberInputRef}
                  type="text"
                  value={memberQuery}
                  onFocus={() => setDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setDropdownOpen(false), 180)}
                  onChange={(e) => {
                    setMemberQuery(e.target.value)
                    if (selectedMember) setSelectedMember(null)
                    setDropdownOpen(true)
                  }}
                  placeholder="Tìm theo Tên, Mã KH hoặc SĐT..."
                  className="hw-input pl-9 text-xs"
                />
                {searchingMembers && (
                  <Loader2 className="absolute top-1/2 right-3 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" />
                )}

                {dropdownOpen && (
                  <div className="absolute top-full right-0 left-0 z-20 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[#DCE4F0] bg-white py-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                    {memberResults.length === 0 ? (
                      <div className="px-3 py-3 text-center text-[12.5px] text-[#64748B]">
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
                            // Only pre-fill coach if it belongs to active selectable coaches
                            if (
                              m.activePackage?.coachName &&
                              coaches.some((c) => c.name === m.activePackage?.coachName)
                            ) {
                              setCoachName(m.activePackage.coachName)
                              setCoachError(null)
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
                            <p className="truncate text-[12px] text-[#64748B] dark:text-slate-400">
                              {m.phone || 'Chưa có SĐT'}
                            </p>
                          </div>
                          {m.activePackage && (() => {
                            if (isChallengePackageType(m.activePackage.packageType)) {
                              return (
                                <ChallengeStatusBadge
                                  pkg={m.activePackage}
                                  todayYmd={todayStr}
                                  compact
                                />
                              )
                            }
                            const mStatus = computeMemberStatus(m.activePackage, todayStr)
                            return (
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-bold ${
                                  mStatus.isPaused
                                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                                    : mStatus.isExpired
                                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                      : getPackagePillClass(m.activePackage.packageType)
                                }`}
                              >
                                {m.activePackage.packageType}
                                {mStatus.isPaused
                                  ? ' · Đang bảo lưu'
                                  : !m.activePackage.isUnlimited &&
                                      mStatus.sessionsRemaining !== null
                                    ? ` · còn ${mStatus.sessionsRemaining}/${m.activePackage.totalSessions ?? 0}`
                                    : ''}
                              </span>
                            )
                          })()}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Compact Member Package Status Card */}
              {selectedMember && (
                <div
                  className={`mt-2.5 rounded-xl border p-2.5 ${
                    pkgStatus?.isPaused
                      ? 'border-blue-200 bg-blue-50/70 dark:border-blue-900/60 dark:bg-blue-950/30'
                      : pkgStatus?.isExpired
                        ? 'border-rose-200 bg-rose-50/70 dark:border-rose-900/60 dark:bg-rose-950/30'
                        : pkgStatus?.isLowSessions || pkgStatus?.isExpiringSoon
                          ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'
                          : 'border-[#DCE8FF] bg-[#F8FAFF] dark:border-slate-700 dark:bg-slate-950/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 truncate">
                      <span className="mr-1.5 font-mono text-[12.5px] font-bold text-[#0D6EFD] dark:text-sky-400">
                        {selectedMember.memberCode}
                      </span>
                      <span className="font-bold text-[#1E293B] dark:text-slate-100">
                        {selectedMember.fullName}
                      </span>
                    </div>
                    {pkg && pkgStatus && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-bold ${
                          pkgStatus.isPaused
                            ? 'bg-blue-600 text-white'
                            : pkgStatus.isExpired
                              ? 'bg-rose-600 text-white'
                              : getPackagePillClass(pkg.packageType)
                        }`}
                      >
                        {pkg.packageType}
                        {pkgStatus.isPaused
                          ? ' · Bảo lưu'
                          : pkgStatus.isExpired
                            ? ` · ${pkgStatus.effectiveStatus}`
                            : pkg.isUnlimited
                              ? ' · Không GH'
                              : ` · còn ${pkgStatus.sessionsRemaining ?? 0}/${pkg.totalSessions ?? 0} buổi`}
                      </span>
                    )}
                  </div>
                  {pkg && pkgStatus ? (
                    <div className="mt-1 space-y-1">
                      {isChallengePackageType(pkg.packageType) && (
                        <div className="pt-0.5">
                          <ChallengeStatusBadge
                            pkg={pkg}
                            todayYmd={todayStr}
                            showResolutionHint
                          />
                        </div>
                      )}
                      <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
                        {pkg.endDate
                          ? `Hạn dùng: ${formatYmdToDmy(pkg.endDate)}`
                          : 'Không giới hạn hạn dùng'}
                        {pkgStatus.isLowSessions && !pkgStatus.isExpired && !pkgStatus.isPaused
                          ? ' · Sắp hết buổi!'
                          : ''}
                        {pkgStatus.isExpiringSoon && !pkgStatus.isExpired && !pkgStatus.isPaused
                          ? ' · Sắp hết hạn!'
                          : ''}
                      </p>
                      {pkgStatus.isPaused && (
                        <p className="flex items-center gap-1 text-[12.5px] font-semibold text-blue-700 dark:text-blue-300">
                          <AlertTriangle className="h-3 w-3 shrink-0 text-amber-600 dark:text-amber-400" />
                          <span>
                            Gói đang bảo lưu (vẫn cho phép lưu check-in nếu cần xử lý ngoại lệ).
                          </span>
                        </p>
                      )}
                      {isChallengePackageType(pkg.packageType) &&
                        checkinDate < todayStr &&
                        (() => {
                          const effectiveEnd = resolveChallengeEndDate(pkg.startDate, pkg.endDate)
                          const targetSessions =
                            pkg.challengeTargetSessions ?? pkg.totalSessions ?? 7
                          const inWindow =
                            Boolean(pkg.startDate && effectiveEnd) &&
                            checkinDate >= pkg.startDate &&
                            checkinDate <= effectiveEnd
                          if (!inWindow || pkg.sessionsUsed >= targetSessions) return null
                          return (
                            <p className="flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2 py-1 text-[12px] font-medium text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300">
                              <Clock className="h-3.5 w-3.5 shrink-0 text-sky-500" />
                              <span>
                                Check-in bù ngày <strong>{formatYmdToDmy(checkinDate)}</strong> nằm
                                trong hạn thử thách ({formatYmdToDmy(pkg.startDate)} →{' '}
                                {formatYmdToDmy(effectiveEnd)}) — sẽ được tính vào tiến độ Challenge.
                              </span>
                            </p>
                          )
                        })()}
                    </div>
                  ) : (
                    <p className="mt-1 flex items-center gap-1 text-[12.5px] text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      Chưa có gói tập đang hoạt động.
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div>
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Tên khách Trial <span className="text-rose-500">*</span>
              </label>
              <input
                ref={trialInputRef}
                type="text"
                value={trialName}
                onChange={(e) => setTrialName(e.target.value)}
                placeholder="Nhập tên khách Trial..."
                className="hw-input text-xs"
              />
            </div>
          )}

          {/* 3. Ngày tập (default: Hôm nay; sticky across consecutive check-ins) */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-semibold text-[#1E293B] dark:text-slate-300">
                Ngày tập <span className="text-rose-500">*</span>
              </label>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCheckinDate(todayStr)}
                  className={`rounded-lg px-2 py-0.5 text-[12px] font-bold transition-colors ${
                    checkinDate === todayStr
                      ? 'bg-[#0D6EFD] text-white'
                      : 'bg-[#F3F6FA] text-[#64748B] hover:text-[#1E293B] dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => setCheckinDate(yesterdayStr)}
                  className={`rounded-lg px-2 py-0.5 text-[12px] font-bold transition-colors ${
                    checkinDate === yesterdayStr
                      ? 'bg-[#0D6EFD] text-white'
                      : 'bg-[#F3F6FA] text-[#64748B] hover:text-[#1E293B] dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  Hôm qua
                </button>
              </div>
            </div>
            <input
              type="date"
              required
              value={checkinDate}
              onChange={(e) => setCheckinDate(e.target.value)}
              className="hw-input text-xs"
            />
          </div>

          {/* 4. Khung giờ tập & 5. HLV phụ trách (No default coach pre-selected) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
                Khung giờ tập <span className="text-rose-500">*</span>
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
                onChange={(e) => {
                  setCoachName(e.target.value)
                  if (e.target.value) setCoachError(null)
                }}
                className={`hw-input text-xs ${
                  coachError ? 'border-rose-400 focus:border-rose-500' : ''
                }`}
              >
                <option value="">-- Chọn HLV --</option>
                {coaches.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              {coachError && (
                <p className="mt-1 flex items-center gap-1 text-[12.5px] font-semibold text-rose-600 dark:text-rose-400">
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  <span>{coachError}</span>
                </p>
              )}
            </div>
          </div>

          {/* 6. Trạng thái Check-in (Strictly 3 clean pills: Đi đúng giờ, Chưa tới, Vắng) */}
          <div>
            <label className="mb-1.5 block font-semibold text-[#1E293B] dark:text-slate-300">
              Trạng thái Check-in
            </label>
            <div className="grid grid-cols-3 gap-2">
              {QUICK_CHECKIN_STATUSES.map((st) => {
                const active = status === st
                const activeClass =
                  st === 'Đi đúng giờ'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : st === 'Chưa tới'
                      ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-300'
                      : 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-400 dark:bg-rose-950/60 dark:text-rose-300'
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`rounded-xl border px-2 py-2 text-[12.5px] font-bold transition-colors ${
                      active
                        ? activeClass
                        : 'border-[#DCE4F0] bg-white text-[#64748B] hover:bg-[#F8FAFC] dark:border-slate-700 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    {st}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 7. Ghi chú */}
          <div>
            <label className="mb-1 block font-semibold text-[#1E293B] dark:text-slate-300">
              Ghi chú
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ghi chú thêm nếu có..."
              className="hw-input text-xs"
            />
          </div>

          {/* 8. Submit Action */}
          <button
            type="submit"
            disabled={submitting || !hasCustomer}
            className="hw-btn-primary w-full py-2.5 text-[13px]"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang lưu...</span>
              </>
            ) : (
              <>
                <UserCheck className="h-4 w-4" />
                <span>Lưu Check-in</span>
                <span className="ml-1 rounded bg-white/20 px-1.5 py-0.5 font-mono text-[12px]">
                  {MOD_KEY}+Enter
                </span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* Right Card: Lịch & Check-in vừa thêm */}
      <section className="hw-card flex min-h-0 flex-col overflow-hidden lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] px-4 py-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[#1E293B] dark:text-slate-100">
              <History className="h-4 w-4 text-[#1677FF] dark:text-sky-400" />
              <span>Lịch &amp; Check-in vừa thêm</span>
            </h2>

            {/* 2-option Filter Toggle */}
            <div className="flex rounded-lg bg-[#F3F6FA] p-0.5 text-[12.5px] dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setRightFilter('recent')}
                className={`rounded-md px-2.5 py-1 font-bold transition-colors ${
                  rightFilter === 'recent'
                    ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                    : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
                }`}
              >
                Vừa thêm
              </button>
              <button
                type="button"
                onClick={() => setRightFilter('selected-date')}
                className={`rounded-md px-2.5 py-1 font-bold transition-colors ${
                  rightFilter === 'selected-date'
                    ? 'bg-white text-[#0D6EFD] shadow-sm dark:bg-slate-800 dark:text-sky-400'
                    : 'text-[#64748B] hover:text-[#1E293B] dark:text-slate-400'
                }`}
              >
                Theo ngày chọn ({formatYmdToDmy(checkinDate)})
              </button>
            </div>
          </div>

          <div className="relative w-44">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={listSearch}
              onChange={(e) => setListSearch(e.target.value)}
              placeholder="Lọc nhanh..."
              className="hw-input py-1 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {loadingList && recentItems.length === 0 ? (
            <div className="flex h-40 items-center justify-center text-xs text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1677FF]" />
              Đang tải danh sách check-in...
            </div>
          ) : filteredList.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center text-center text-xs text-[#64748B]">
              <Clock className="mb-2 h-7 w-7 text-slate-300 dark:text-slate-700" />
              <p className="font-medium">
                {rightFilter === 'recent'
                  ? 'Chưa có lượt check-in nào được ghi nhận.'
                  : `Chưa có lượt check-in nào cho ngày ${formatYmdToDmy(checkinDate)}.`}
              </p>
              <p className="mt-0.5 text-[12.5px] text-slate-400">
                Nhập thông tin bên trái và nhấn Lưu Check-in ({MOD_KEY}+Enter).
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredList.map((item) => {
                const { status: displayStatus, cleanNote } = getDisplayStatus(item)
                const cleanPkg =
                  item.kind === 'member' ? extractCleanPackageType(item.packageLabel) : null
                const isBusy = busyItemId === item.id
                return (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6ECF5] bg-[#FAFCFF] px-3.5 py-2.5 transition-colors hover:border-[#BFD6FF] dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-[13px] font-bold text-[#1E293B] dark:text-slate-100">
                          {item.customerName}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${
                            item.kind === 'trial'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300'
                          }`}
                        >
                          {item.kind === 'trial' ? 'Trial' : 'Hội viên'}
                        </span>
                        {cleanPkg && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${getPackagePillClass(cleanPkg)}`}
                          >
                            {cleanPkg}
                          </span>
                        )}
                        {item.isExtraSession && (
                          <span
                            title={item.extraSessionReason || 'Check-in ngoài gói / Buổi dư'}
                            className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800"
                          >
                            Buổi dư
                          </span>
                        )}
                        {item.memberCode && (
                          <span className="font-mono text-[12px] font-semibold text-[#64748B] dark:text-slate-400">
                            {item.memberCode}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[#475569] dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#1E293B] dark:text-slate-200">
                          <Calendar className="h-3 w-3 text-[#1677FF]" />
                          {formatYmdToDmy(item.checkinDate)}
                        </span>
                        <span className="rounded bg-[#EEF5FF] px-1.5 py-0 font-mono text-[12px] font-bold text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-300">
                          {item.timeSlot}
                        </span>
                        <span className="font-medium">{item.coachName}</span>
                        <span className="text-[12px] text-slate-400">
                          · {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>

                      {(cleanNote || item.extraSessionReason) && (
                        <p className="mt-0.5 truncate text-[12.5px] text-[#64748B] italic dark:text-slate-400">
                          {item.extraSessionReason ? `[Buổi dư: ${item.extraSessionReason}] ` : ''}
                          {cleanNote ? `“${cleanNote}”` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {item.kind === 'trial' && onConvertTrial && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            onConvertTrial({
                              id: item.id,
                              trialCode: item.code,
                              customerName: item.customerName,
                              phone: item.phone,
                              checkinDate: item.checkinDate,
                              timeSlot: item.timeSlot,
                              arrivalTime: item.arrivalTime,
                              coachName: item.coachName,
                              status: item.status,
                              notes: item.notes
                            })
                          }
                          title="Chuyển khách Trial sang Gói tập / Thử thách"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[12px] font-bold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50 dark:border-amber-700/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60"
                        >
                          <ArrowRightLeft className="h-3 w-3" />
                          <span>Lên gói</span>
                        </button>
                      )}

                      <select
                        disabled={isBusy}
                        value={displayStatus}
                        onChange={(e) =>
                          void handleInlineStatusChange(item, e.target.value as QuickCheckinStatus)
                        }
                        title="Đổi trạng thái nhanh"
                        className={`cursor-pointer rounded-lg border px-2 py-1 text-[12.5px] font-bold focus:outline-none ${getStatusBadgeClass(displayStatus)}`}
                      >
                        {displayStatus === 'Dời lịch' && (
                          <option value="Dời lịch" disabled>
                            Dời lịch (cũ)
                          </option>
                        )}
                        {QUICK_CHECKIN_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteItem(item)}
                        title="Xóa check-in này"
                        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
        refreshTrigger={refreshTrigger}
        onClose={() => setCreateMemberOpen(false)}
        onCreated={(m, paymentInfo) => {
          setSelectedMember(m)
          setMemberQuery(`${m.memberCode} — ${m.fullName}`)
          if (paymentInfo?.paymentError) {
            onNotify(
              'info',
              `Đã thêm hội viên ${m.memberCode} — ${m.fullName}`,
              `Chưa gửi được yêu cầu thu tiền: ${paymentInfo.paymentError}`
            )
          } else if (paymentInfo && paymentInfo.submittedAmount > 0) {
            onNotify(
              'success',
              buildPaymentSubmittedToastTitle(paymentInfo.submittedAmount),
              `${m.memberCode} — ${m.fullName}${m.activePackage ? ` · ${m.activePackage.packageType}` : ''}`
            )
            onPaymentSubmitted?.()
          } else {
            onNotify('success', `Đã thêm hội viên ${m.memberCode}`, m.fullName)
          }
        }}
      />

      <ConfirmActionModal
        open={Boolean(confirmDeleteItem)}
        title="Xác nhận xóa check-in?"
        description={
          confirmDeleteItem
            ? `Xóa lượt check-in "${confirmDeleteItem.customerName}" (${formatYmdToDmy(confirmDeleteItem.checkinDate)} · ${confirmDeleteItem.timeSlot})?`
            : ''
        }
        confirmLabel="Xóa check-in"
        busy={Boolean(confirmDeleteItem && busyItemId === confirmDeleteItem.id)}
        onCancel={() => setConfirmDeleteItem(null)}
        onConfirm={handleConfirmDeleteItem}
      />

      <ExtraSessionWarningModal
        open={Boolean(extraWarningState)}
        memberName={extraWarningState?.member.fullName ?? ''}
        memberCode={extraWarningState?.member.memberCode}
        packageName={extraWarningState?.member.activePackage?.packageType}
        warning={extraWarningState?.warning ?? null}
        busy={submitting}
        onClose={() => setExtraWarningState(null)}
        onProceedExtra={(extraReason) => {
          if (!extraWarningState) return
          void performMemberCheckin(extraWarningState.member, {
            isExtraSession: true,
            extraSessionReason: extraReason
          })
        }}
        onOpenRenewal={(autoDeposit) => {
          const targetMember = extraWarningState?.member
          setExtraWarningState(null)
          if (!targetMember) return
          const activePkg = targetMember.activePackage
          const sourceChallengePkgId =
            activePkg &&
            (activePkg.challengeStatus === 'passed' ||
              evaluatePackageChallengeStatus(activePkg, todayStr)?.status === 'passed')
              ? activePkg.id
              : null
          onRequestMemberRenewal?.(targetMember.id, autoDeposit, sourceChallengePkgId)
        }}
      />
    </div>
  )
}
