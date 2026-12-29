import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowUpCircle,
  Calendar,
  Check,
  Clock,
  Copy,
  Edit3,
  History,
  Loader2,
  Package,
  PauseCircle,
  PlayCircle,
  Save,
  Trash2,
  User,
  X
} from 'lucide-react'
import {
  formatYmdToDmy,
  PACKAGE_STATUSES,
  type PackageStatus
} from '@shared/checkin-constants'
import { resolveChallengeEndDate } from '@shared/challenge-helpers'
import { isChallengePackageType } from '@shared/member-helpers'
import {
  buildDropdownOptionsWithCurrent,
  toSelectableCatalogOptions
} from '@shared/package-catalog-helpers'
import { canDeleteMembersOrPackages, canEditPackageAdmin } from '@shared/rbac'
import type {
  CoachRecord,
  MemberDetailResult,
  MemberPackageRecord,
  MemberSummaryItem,
  PackagePriceRecord,
  UserRole
} from '@shared/types'
import { ConfirmActionModal } from '@renderer/components/ConfirmActionModal'
import { ChallengeStatusBadge } from '../checkin/ChallengeStatusBadge'
import {
  formatDaysRemainingTag,
  formatPackageDateRange,
  getEffectiveStatusPillClass,
  getMemberPackagePillClass
} from './member-ui-helpers'

export function MemberDetailDrawer({
  memberId,
  userRole,
  coaches,
  refreshTrigger,
  onClose,
  onOpenRenew,
  onOpenPause,
  onMemberMutated,
  onCopyText,
  onNotify
}: {
  memberId: string | null
  userRole: UserRole
  coaches: CoachRecord[]
  refreshTrigger: number
  onClose: () => void
  onOpenRenew: (member: MemberSummaryItem) => void
  onOpenPause: (member: MemberSummaryItem) => void
  onMemberMutated: () => void
  onCopyText: (label: string, text: string) => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element | null {
  const isAdmin = canDeleteMembersOrPackages(userRole) && canEditPackageAdmin(userRole)

  const [detail, setDetail] = useState<MemberDetailResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Inline profile edit state
  const [editingProfile, setEditingProfile] = useState(false)
  const [editFullName, setEditFullName] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editDob, setEditDob] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  // Admin package edit state
  const [catalogPrices, setCatalogPrices] = useState<PackagePriceRecord[]>([])
  const [editingPkg, setEditingPkg] = useState<MemberPackageRecord | null>(null)
  const [pkgType, setPkgType] = useState('')
  const [pkgUnlimited, setPkgUnlimited] = useState(true)
  const [pkgTotalSessions, setPkgTotalSessions] = useState<string>('')
  const [pkgStartDate, setPkgStartDate] = useState('')
  const [pkgEndDate, setPkgEndDate] = useState('')
  const [pkgPauseDays, setPkgPauseDays] = useState<number>(0)
  const [pkgStatus, setPkgStatus] = useState<PackageStatus>('Đang hoạt động')
  const [pkgCoach, setPkgCoach] = useState('')
  const [pkgNotes, setPkgNotes] = useState('')
  const [savingPkg, setSavingPkg] = useState(false)

  // Confirmation modal for Admin delete member & delete package
  const [confirmDeleteMember, setConfirmDeleteMember] = useState(false)
  const [deletingMember, setDeletingMember] = useState(false)
  const [pendingDeletePkg, setPendingDeletePkg] = useState<MemberPackageRecord | null>(null)
  const [deletingPkgId, setDeletingPkgId] = useState<string | null>(null)
  const [promotingCheckinId, setPromotingCheckinId] = useState<string | null>(null)

  const adminPkgOptions = useMemo(
    () => buildDropdownOptionsWithCurrent(toSelectableCatalogOptions(catalogPrices), pkgType),
    [catalogPrices, pkgType]
  )

  const loadDetail = useCallback(async () => {
    if (!memberId) return
    setLoading(true)
    setError(null)
    try {
      const [res, pricesRes] = await Promise.all([
        window.hwApi.getMemberDetail(memberId),
        window.hwApi.listPackagePrices()
      ])
      if (pricesRes.success && pricesRes.data) {
        setCatalogPrices(pricesRes.data)
      }
      if (res.success && res.data) {
        setDetail(res.data)
      } else {
        setError(res.errorMessage ?? 'Không thể tải thông tin học viên.')
      }
    } finally {
      setLoading(false)
    }
  }, [memberId])

  useEffect(() => {
    if (!memberId) {
      setDetail(null)
      setEditingProfile(false)
      setEditingPkg(null)
      setConfirmDeleteMember(false)
      setPendingDeletePkg(null)
      document.body.style.pointerEvents = ''
      document.body.style.overflow = ''
      return
    }
    void loadDetail()
  }, [memberId, refreshTrigger, loadDetail])

  useEffect(() => {
    if (!memberId) return
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        if (confirmDeleteMember || pendingDeletePkg) {
          return
        } else if (editingPkg) {
          setEditingPkg(null)
        } else {
          onClose()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [memberId, confirmDeleteMember, pendingDeletePkg, editingPkg, onClose])

  if (!memberId) return null

  const startEditProfile = (): void => {
    if (!detail) return
    setEditFullName(detail.member.fullName)
    setEditPhone(detail.member.phone ?? '')
    setEditDob(detail.member.dob ?? '')
    setEditNotes(detail.member.notes ?? '')
    setEditingProfile(true)
  }

  const handleSaveProfile = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!detail) return
    setSavingProfile(true)
    try {
      const res = await window.hwApi.updateMemberProfile(detail.member.id, {
        fullName: editFullName.trim(),
        phone: editPhone.trim() || null,
        dob: editDob || null,
        notes: editNotes.trim() || null
      })
      if (!res.success) {
        onNotify('error', 'Cập nhật hồ sơ thất bại', res.errorMessage)
        return
      }
      setEditingProfile(false)
      onNotify('success', 'Đã cập nhật hồ sơ học viên')
      void loadDetail()
      onMemberMutated()
    } finally {
      setSavingProfile(false)
    }
  }

  const startEditPackage = (pkg: MemberPackageRecord): void => {
    setEditingPkg(pkg)
    setPkgType(pkg.packageType)
    setPkgUnlimited(pkg.isUnlimited)
    setPkgTotalSessions(pkg.totalSessions !== null ? String(pkg.totalSessions) : '')
    setPkgStartDate(pkg.startDate)
    setPkgEndDate(pkg.endDate ?? '')
    setPkgPauseDays(pkg.pauseDays)
    setPkgStatus(pkg.status)
    setPkgCoach(pkg.coachName ?? '')
    setPkgNotes(pkg.notes ?? '')
  }

  const handleSavePackageAdmin = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!editingPkg) return
    setSavingPkg(true)
    try {
      const res = await window.hwApi.updatePackageAdmin(editingPkg.id, {
        packageType: pkgType.trim() || editingPkg.packageType,
        isUnlimited: pkgUnlimited,
        totalSessions: pkgUnlimited ? null : Number(pkgTotalSessions) || null,
        startDate: pkgStartDate,
        endDate: pkgEndDate || null,
        pauseDays: Math.max(0, Math.floor(Number(pkgPauseDays) || 0)),
        status: pkgStatus,
        coachName: pkgCoach.trim() || null,
        notes: pkgNotes.trim() || null
      })
      if (!res.success) {
        onNotify('error', 'Sửa gói tập thất bại', res.errorMessage)
        return
      }
      setEditingPkg(null)
      onNotify('success', 'Đã cập nhật gói tập (Admin)')
      void loadDetail()
      onMemberMutated()
    } finally {
      setSavingPkg(false)
    }
  }

  const handleConfirmDeletePackageAdmin = async (): Promise<void> => {
    const pkg = pendingDeletePkg
    if (!pkg) return
    setDeletingPkgId(pkg.id)
    try {
      const res = await window.hwApi.deletePackageAdmin(pkg.id)
      if (!res.success) {
        onNotify('error', 'Xóa gói tập thất bại', res.errorMessage)
        setPendingDeletePkg(null)
        return
      }
      setPendingDeletePkg(null)
      onNotify('info', `Đã xóa gói "${pkg.packageType}"`)
      void loadDetail()
      onMemberMutated()
    } finally {
      setDeletingPkgId(null)
    }
  }

  const handlePromoteExtraCheckin = async (checkinId: string): Promise<void> => {
    setPromotingCheckinId(checkinId)
    try {
      const res = await window.hwApi.updateMemberCheckin(checkinId, {
        isExtraSession: false,
        extraSessionReason: null
      })
      if (!res.success) {
        onNotify('error', 'Không thể cập nhật buổi tập', res.errorMessage)
        return
      }
      onNotify('success', 'Đã tính buổi tập vào tiến độ gói Challenge')
      void loadDetail()
      onMemberMutated()
    } finally {
      setPromotingCheckinId(null)
    }
  }

  const handleDeleteMemberAdmin = async (): Promise<void> => {
    if (!detail) return
    setDeletingMember(true)
    try {
      const res = await window.hwApi.deleteMemberAdmin(detail.member.id)
      if (!res.success) {
        onNotify('error', 'Không thể xóa học viên', res.errorMessage)
        setConfirmDeleteMember(false)
        return
      }
      const deletedCode = detail.member.memberCode
      const deletedName = detail.member.fullName
      setConfirmDeleteMember(false)
      setPendingDeletePkg(null)
      setEditingPkg(null)
      setEditingProfile(false)
      setDetail(null)
      onClose()
      onMemberMutated()
      onNotify('info', `Đã xóa học viên ${deletedCode} — ${deletedName}`)
      window.requestAnimationFrame(() => {
        document.body.style.pointerEvents = ''
        document.body.style.overflow = ''
        if (
          document.activeElement instanceof HTMLElement &&
          !document.activeElement.isConnected
        ) {
          document.activeElement.blur()
        }
        window.focus()
      })
    } finally {
      setDeletingMember(false)
    }
  }

  const summaryForModal: MemberSummaryItem | null = detail
    ? {
        ...detail.member,
        primaryPackage: detail.primaryPackage,
        totalPackagesCount: detail.packages.length,
        effectiveStatus: detail.computedStatus.effectiveStatus,
        daysRemaining: detail.computedStatus.daysRemaining,
        sessionsRemaining: detail.computedStatus.sessionsRemaining,
        isChallengeConversionCandidate: detail.computedStatus.isChallengeConversionCandidate
      }
    : null

  const primaryPkg = detail?.primaryPackage ?? null
  const daysTag = detail
    ? formatDaysRemainingTag(
        detail.computedStatus.daysRemaining,
        detail.computedStatus.effectiveStatus
      )
    : null

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <aside className="flex h-full w-full max-w-xl flex-col border-l border-[#E6ECF5] bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Drawer Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-[#EEF2F7] px-5 py-3.5 dark:border-slate-800">
          <div className="min-w-0">
            {detail ? (
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-[#EEF5FF] px-2 py-0.5 font-mono text-xs font-bold text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-300">
                  {detail.member.memberCode}
                </span>
                <h2 className="truncate text-base font-bold text-[#1E293B] dark:text-slate-100">
                  {detail.member.fullName}
                </h2>
              </div>
            ) : (
              <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                Chi tiết học viên
              </h2>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            title="Đóng (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {loading && !detail && (
            <div className="flex items-center justify-center py-12 text-[#64748B]">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#1677FF]" />
              <span>Đang tải hồ sơ học viên...</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {detail && (
            <>
              {/* Section 1: Hồ sơ cá nhân */}
              <section className="rounded-2xl border border-[#E6ECF5] bg-[#F8FAFC] p-4 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#475569] dark:text-slate-300">
                    <User className="h-3.5 w-3.5 text-[#1677FF]" />
                    <span>Hồ sơ cá nhân</span>
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {!editingProfile && (
                      <button
                        type="button"
                        onClick={startEditProfile}
                        className="hw-btn-secondary px-2.5 py-1 text-[12.5px]"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Chỉnh sửa</span>
                      </button>
                    )}
                    {isAdmin && !editingProfile && (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteMember(true)}
                        className="hw-btn-danger px-2.5 py-1 text-[12.5px]"
                        title="Xóa học viên (Admin)"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Xóa HV</span>
                      </button>
                    )}
                  </div>
                </div>

                {editingProfile ? (
                  <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-2.5">
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[12.5px] font-semibold text-[#475569] dark:text-slate-400">
                          Họ và tên <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={editFullName}
                          onChange={(e) => setEditFullName(e.target.value)}
                          className="hw-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold text-[#475569] dark:text-slate-400">
                          Số điện thoại
                        </label>
                        <input
                          type="text"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          className="hw-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold text-[#475569] dark:text-slate-400">
                          Ngày sinh
                        </label>
                        <input
                          type="date"
                          value={editDob}
                          onChange={(e) => setEditDob(e.target.value)}
                          className="hw-input text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[12.5px] font-semibold text-[#475569] dark:text-slate-400">
                          Ghi chú
                        </label>
                        <input
                          type="text"
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          className="hw-input text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingProfile(false)}
                        className="hw-btn-secondary px-2.5 py-1 text-[12.5px]"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="hw-btn-primary px-3 py-1 text-[12.5px]"
                      >
                        {savingProfile ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Save className="h-3 w-3" />
                        )}
                        <span>Lưu thay đổi</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="grid grid-cols-2 gap-y-2.5 gap-x-4">
                    <div>
                      <p className="text-[12px] text-[#64748B] dark:text-slate-400">Mã KH</p>
                      <p className="font-mono font-bold text-[#1E293B] dark:text-slate-100">
                        {detail.member.memberCode}
                      </p>
                    </div>
                    <div>
                      <p className="text-[12px] text-[#64748B] dark:text-slate-400">
                        Số điện thoại
                      </p>
                      {detail.member.phone ? (
                        <button
                          type="button"
                          onClick={() => onCopyText('SĐT', detail.member.phone!)}
                          className="inline-flex items-center gap-1 font-semibold text-[#0D6EFD] hover:underline dark:text-sky-400"
                        >
                          <span>{detail.member.phone}</span>
                          <Copy className="h-3 w-3" />
                        </button>
                      ) : (
                        <p className="text-slate-400">Chưa cập nhật</p>
                      )}
                    </div>
                    <div>
                      <p className="text-[12px] text-[#64748B] dark:text-slate-400">Ngày sinh</p>
                      <p className="font-medium text-[#1E293B] dark:text-slate-200">
                        {detail.member.dob ? formatYmdToDmy(detail.member.dob) : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[12px] text-[#64748B] dark:text-slate-400">
                        Tổng gói đã mua
                      </p>
                      <p className="font-semibold text-[#1E293B] dark:text-slate-200">
                        {detail.packages.length} gói
                      </p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-[12px] text-[#64748B] dark:text-slate-400">Ghi chú</p>
                      <p className="mt-0.5 text-[#1E293B] dark:text-slate-200">
                        {detail.member.notes || '—'}
                      </p>
                    </div>
                  </div>
                )}
              </section>

              {/* Section 2: Gói tập hiện tại */}
              <section className="rounded-2xl border border-[#DCE8FF] bg-gradient-to-br from-[#F8FAFF] to-white p-4 dark:border-slate-700 dark:from-slate-900 dark:to-slate-950">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0D6EFD] dark:text-sky-400">
                    <Package className="h-3.5 w-3.5" />
                    <span>Gói tập hiện tại</span>
                  </h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[12.5px] font-bold ${getEffectiveStatusPillClass(
                      detail.computedStatus.effectiveStatus
                    )}`}
                  >
                    {detail.computedStatus.effectiveStatus}
                  </span>
                </div>

                {primaryPkg ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${getMemberPackagePillClass(
                            primaryPkg.packageType,
                            primaryPkg.serviceType
                          )}`}
                        >
                          {primaryPkg.packageType}
                        </span>
                        {primaryPkg.serviceType === 'PT 1:1' && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[12px] font-semibold text-slate-500 dark:bg-slate-800">
                            Lịch sử PT 1:1
                          </span>
                        )}
                      </div>
                      {daysTag && (
                        <span className="text-[12.5px] font-semibold text-[#475569] dark:text-slate-300">
                          {daysTag}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-white/80 p-3 text-[12.5px] shadow-[inset_0_0_0_1px_#E6ECF5] dark:bg-slate-900/80 dark:shadow-[inset_0_0_0_1px_#334155]">
                      <div>
                        <p className="text-[12px] text-[#64748B] dark:text-slate-400">Thời hạn</p>
                        <p className="font-semibold text-[#1E293B] dark:text-slate-100">
                          {formatPackageDateRange(primaryPkg)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-[#64748B] dark:text-slate-400">Buổi tập</p>
                        <p className="font-semibold text-[#1E293B] dark:text-slate-100">
                          {primaryPkg.isUnlimited
                            ? `Không GH (đã đi ${primaryPkg.sessionsUsed}b)`
                            : `${primaryPkg.sessionsUsed} / ${primaryPkg.totalSessions ?? 0} buổi · còn ${detail.computedStatus.sessionsRemaining ?? 0}`}
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-[#64748B] dark:text-slate-400">
                          Bảo lưu tích lũy
                        </p>
                        <p className="font-semibold text-blue-600 dark:text-blue-400">
                          {primaryPkg.pauseDays} ngày
                        </p>
                      </div>
                      <div>
                        <p className="text-[12px] text-[#64748B] dark:text-slate-400">
                          HLV phụ trách
                        </p>
                        <p className="font-semibold text-[#1E293B] dark:text-slate-100">
                          {primaryPkg.coachName || '—'}
                        </p>
                      </div>
                      {primaryPkg.notes && (
                        <div className="col-span-2 border-t border-[#EEF2F7] pt-2 dark:border-slate-800">
                          <p className="text-[12px] text-[#64748B] dark:text-slate-400">
                            Ghi chú gói
                          </p>
                          <p className="mt-0.5 whitespace-pre-line text-[12.5px] text-[#334155] dark:text-slate-300">
                            {primaryPkg.notes}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => summaryForModal && onOpenRenew(summaryForModal)}
                        className="hw-btn-emerald px-3 py-1.5 text-xs"
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                        <span>Gia hạn / Nâng cấp</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => summaryForModal && onOpenPause(summaryForModal)}
                        className="hw-btn-secondary px-3 py-1.5 text-xs"
                      >
                        {primaryPkg.status === 'Bảo lưu' ? (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                            <span>Kích hoạt lại</span>
                          </>
                        ) : (
                          <>
                            <PauseCircle className="h-3.5 w-3.5 text-blue-600" />
                            <span>Bảo lưu</span>
                          </>
                        )}
                      </button>

                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => startEditPackage(primaryPkg)}
                          className="hw-btn-secondary px-2.5 py-1.5 text-xs"
                        >
                          <Edit3 className="h-3.5 w-3.5 text-[#1677FF]" />
                          <span>Sửa gói</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between">
                    <p className="text-[#64748B] dark:text-slate-400">
                      Học viên chưa có gói tập nào.
                    </p>
                    <button
                      type="button"
                      onClick={() => summaryForModal && onOpenRenew(summaryForModal)}
                      className="hw-btn-primary px-3 py-1.5 text-xs"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      <span>Đăng ký gói mới</span>
                    </button>
                  </div>
                )}
              </section>

              {/* Inline Admin Package Editor */}
              {isAdmin && editingPkg && (
                <section className="rounded-2xl border border-amber-300 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                  <div className="mb-3 flex items-center justify-between">
                    <h4 className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      Chỉnh sửa gói tập (Admin) — {editingPkg.packageType}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setEditingPkg(null)}
                      className="rounded p-1 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <form onSubmit={(e) => void handleSavePackageAdmin(e)} className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold">Loại gói</label>
                        <select
                          value={pkgType}
                          onChange={(e) => {
                            const val = e.target.value
                            const opt = adminPkgOptions.find((o) => o.packageType === val)
                            setPkgType(val)
                            if (opt && !opt.isArchived) {
                              setPkgUnlimited(opt.isUnlimited)
                              setPkgTotalSessions(
                                opt.totalSessions !== null ? String(opt.totalSessions) : ''
                              )
                            }
                          }}
                          className="hw-input text-xs"
                        >
                          {adminPkgOptions.map((opt) => (
                            <option key={opt.packageType} value={opt.packageType}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold">Trạng thái</label>
                        <select
                          value={pkgStatus}
                          onChange={(e) => setPkgStatus(e.target.value as PackageStatus)}
                          className="hw-input text-xs"
                        >
                          {PACKAGE_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold">Ngày bắt đầu</label>
                        <input
                          type="date"
                          required
                          value={pkgStartDate}
                          onChange={(e) => setPkgStartDate(e.target.value)}
                          className="hw-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold">Ngày hết hạn</label>
                        <input
                          type="date"
                          value={pkgEndDate}
                          onChange={(e) => setPkgEndDate(e.target.value)}
                          className="hw-input text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold">
                          Tổng buổi (để trống nếu KGH)
                        </label>
                        <input
                          type="number"
                          min={0}
                          disabled={pkgUnlimited}
                          value={pkgTotalSessions}
                          onChange={(e) => setPkgTotalSessions(e.target.value)}
                          className="hw-input text-xs disabled:opacity-50"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-semibold">
                          Ngày bảo lưu
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={pkgPauseDays}
                          onChange={(e) => setPkgPauseDays(Math.max(0, Number(e.target.value) || 0))}
                          className="hw-input text-xs"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="mb-1 block text-[12.5px] font-semibold">HLV phụ trách</label>
                        <select
                          value={pkgCoach}
                          onChange={(e) => setPkgCoach(e.target.value)}
                          className="hw-input text-xs"
                        >
                          <option value="">-- Chọn HLV (tùy chọn) --</option>
                          {coaches.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-2">
                        <label className="mb-1 block text-[12.5px] font-semibold">Ghi chú gói</label>
                        <textarea
                          rows={2}
                          value={pkgNotes}
                          onChange={(e) => setPkgNotes(e.target.value)}
                          className="hw-input text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingPkg(null)}
                        className="hw-btn-secondary px-2.5 py-1 text-[12.5px]"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={savingPkg}
                        className="hw-btn-primary px-3 py-1 text-[12.5px]"
                      >
                        {savingPkg ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                        <span>Lưu gói</span>
                      </button>
                    </div>
                  </form>
                </section>
              )}

              {/* Section 3: Lịch sử các gói tập (Timeline) */}
              <section>
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#475569] dark:text-slate-300">
                  <History className="h-3.5 w-3.5 text-[#1677FF]" />
                  <span>Lịch sử các gói tập ({detail.packages.length})</span>
                </h3>
                {detail.packages.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#DCE4F0] py-4 text-center text-[#64748B] dark:border-slate-700">
                    Chưa có lịch sử gói tập.
                  </p>
                ) : (
                  <div className="relative space-y-2.5 pl-4 before:absolute before:top-2 before:bottom-2 before:left-1.5 before:w-0.5 before:bg-[#E6ECF5] dark:before:bg-slate-800">
                    {detail.packages.map((pkg) => {
                      const isPrimary = primaryPkg?.id === pkg.id
                      return (
                        <div
                          key={pkg.id}
                          className={`relative rounded-xl border p-3 ${
                            isPrimary
                              ? 'border-[#BFD6FF] bg-[#F8FAFF] dark:border-sky-900/70 dark:bg-sky-950/20'
                              : 'border-[#E6ECF5] bg-white dark:border-slate-800 dark:bg-slate-950/50'
                          }`}
                        >
                          <span
                            className={`absolute top-4 -left-[14px] h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                              isPrimary ? 'bg-[#1677FF]' : 'bg-slate-300 dark:bg-slate-600'
                            }`}
                          />
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${getMemberPackagePillClass(
                                  pkg.packageType,
                                  pkg.serviceType
                                )}`}
                              >
                                {pkg.packageType}
                              </span>
                              {isPrimary && (
                                <span className="rounded bg-[#EEF5FF] px-1.5 py-0.5 text-[9.5px] font-bold text-[#0D6EFD] dark:bg-sky-950 dark:text-sky-300">
                                  Gói chính
                                </span>
                              )}
                              <span className="text-[12px] font-semibold text-[#64748B] dark:text-slate-400">
                                · {pkg.status}
                              </span>
                            </div>

                            {isAdmin && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => startEditPackage(pkg)}
                                  title="Sửa gói (Admin)"
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-[#1677FF] dark:hover:bg-slate-800"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingPkgId === pkg.id}
                                  onClick={() => setPendingDeletePkg(pkg)}
                                  title="Xóa gói (Admin)"
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                                >
                                  {deletingPkgId === pkg.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12.5px] text-[#475569] dark:text-slate-300">
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3 text-slate-400" />
                              {formatPackageDateRange(pkg)}
                            </span>
                            <span>
                              {pkg.isUnlimited
                                ? `Đã đi ${pkg.sessionsUsed} buổi`
                                : `${pkg.sessionsUsed}/${pkg.totalSessions ?? 0} buổi`}
                            </span>
                            {pkg.pauseDays > 0 && (
                              <span className="text-blue-600 dark:text-blue-400">
                                Bảo lưu +{pkg.pauseDays} ngày
                              </span>
                            )}
                            {pkg.coachName && <span>HLV: {pkg.coachName}</span>}
                          </div>

                          {isChallengePackageType(pkg.packageType) && (
                            <div className="mt-1.5">
                              <ChallengeStatusBadge pkg={pkg} showResolutionHint />
                            </div>
                          )}

                          {pkg.notes && (
                            <p className="mt-1 whitespace-pre-line text-[12px] text-[#64748B] dark:text-slate-400">
                              {pkg.notes}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </section>

              {/* Section 4: Lịch sử Check-in gần đây */}
              <section>
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#475569] dark:text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-[#1677FF]" />
                  <span>Lịch sử Check-in gần đây ({detail.recentCheckins.length})</span>
                </h3>
                {detail.recentCheckins.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#DCE4F0] py-4 text-center text-[#64748B] dark:border-slate-700">
                    Chưa có lượt check-in nào.
                  </p>
                ) : (
                  <div className="divide-y divide-[#EEF2F7] overflow-hidden rounded-xl border border-[#E6ECF5] dark:divide-slate-800 dark:border-slate-800">
                    {detail.recentCheckins.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-2 bg-white px-3 py-2 text-[12.5px] dark:bg-slate-950/50"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#1E293B] dark:text-slate-100">
                            {formatYmdToDmy(c.checkinDate)}
                          </span>
                          <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                          <span className="font-mono text-[#475569] dark:text-slate-300">
                            {c.timeSlot}
                          </span>
                          <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-[#64748B] dark:text-slate-400">{c.coachName}</span>
                          {c.extraSessionReason && (
                            <p className="mt-0.5 text-[11.5px] italic text-amber-400">
                              Buổi dư: {c.extraSessionReason}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {c.isExtraSession &&
                            c.status === 'Đi đúng giờ' &&
                            (() => {
                              const linkedPkg =
                                detail.packages.find((p) => p.id === c.packageId) ?? null
                              if (!linkedPkg || !isChallengePackageType(linkedPkg.packageType)) {
                                return null
                              }
                              const effectiveEnd = resolveChallengeEndDate(
                                linkedPkg.startDate,
                                linkedPkg.endDate
                              )
                              const inWindow =
                                Boolean(linkedPkg.startDate && effectiveEnd) &&
                                c.checkinDate >= linkedPkg.startDate &&
                                c.checkinDate <= effectiveEnd
                              if (!inWindow) return null
                              return (
                                <button
                                  type="button"
                                  disabled={promotingCheckinId === c.id}
                                  onClick={() => void handlePromoteExtraCheckin(c.id)}
                                  title="Chuyển buổi dư này thành buổi hợp lệ trong hạn Challenge"
                                  className="inline-flex items-center gap-1 rounded-full border border-emerald-500/70 bg-emerald-950/60 px-2 py-0.5 text-[11px] font-bold text-emerald-300 transition-colors hover:bg-emerald-900/70 disabled:opacity-50"
                                >
                                  {promotingCheckinId === c.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Check className="h-3 w-3" />
                                  )}
                                  <span>Tính vào gói</span>
                                </button>
                              )
                            })()}
                          {c.isExtraSession && (
                            <span className="rounded-full border border-amber-600/70 bg-amber-950/70 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                              Buổi dư
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${
                              c.status === 'Đi đúng giờ'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : c.status === 'Chưa tới'
                                  ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                                  : c.status === 'Dời lịch'
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </aside>

      {/* Admin Delete Member Confirmation Modal */}
      <ConfirmActionModal
        open={confirmDeleteMember && Boolean(detail)}
        title="Xác nhận xóa học viên?"
        description={
          detail ? (
            <>
              Bạn chắc chắn muốn xóa hồ sơ{' '}
              <strong>
                {detail.member.memberCode} — {detail.member.fullName}
              </strong>{' '}
              và toàn bộ các gói tập thuộc học viên này?
              {'\n'}Lưu ý: Hệ thống sẽ tự động chặn xóa nếu học viên đã có lịch sử Check-in để bảo toàn
              dữ liệu điểm danh.
            </>
          ) : (
            ''
          )
        }
        confirmLabel="Xóa học viên"
        busy={deletingMember}
        onCancel={() => setConfirmDeleteMember(false)}
        onConfirm={handleDeleteMemberAdmin}
      />

      {/* Admin Delete Package Confirmation Modal */}
      <ConfirmActionModal
        open={Boolean(pendingDeletePkg)}
        title="Xác nhận xóa gói tập?"
        description={
          pendingDeletePkg
            ? `Xóa gói "${pendingDeletePkg.packageType}" (${formatYmdToDmy(pendingDeletePkg.startDate)})? Các lượt check-in liên kết sẽ được giữ lại nhưng bỏ liên kết gói.`
            : ''
        }
        confirmLabel="Xóa gói tập"
        busy={Boolean(pendingDeletePkg && deletingPkgId === pendingDeletePkg.id)}
        onCancel={() => setPendingDeletePkg(null)}
        onConfirm={handleConfirmDeletePackageAdmin}
      />
    </div>
  )
}
