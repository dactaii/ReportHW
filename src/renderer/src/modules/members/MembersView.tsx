import { useCallback, useEffect, useState } from 'react'
import {
  BellRing,
  Download,
  RefreshCw,
  Tag,
  UserPlus,
  Users
} from 'lucide-react'
import { buildPaymentSubmittedToastTitle } from '@shared/payment-confirmation-helpers'
import { isAdminRole } from '@shared/rbac'
import type {
  CoachRecord,
  MemberAggregateStats,
  MemberSummaryItem,
  SupabaseConnectionStatus,
  UserRole
} from '@shared/types'
import { ExpiryWatchlistTab } from './ExpiryWatchlistTab'
import { MemberDetailDrawer } from './MemberDetailDrawer'
import { MemberListTab } from './MemberListTab'
import { PackageCatalogModal } from './PackageCatalogModal'
import { PausePackageModal } from './PausePackageModal'
import { RegisterMemberModal } from './RegisterMemberModal'
import { RenewPackageModal } from './RenewPackageModal'

type MembersSubTab = 'list' | 'watchlist'

const EMPTY_STATS: MemberAggregateStats = {
  totalMembers: 0,
  activeCount: 0,
  expiringSoonCount: 0,
  expiredCount: 0,
  pausedCount: 0,
  challengeCandidatesCount: 0
}

export function MembersView({
  userRole,
  supabaseStatus,
  realtimePulse,
  onCopyText,
  onPaymentSubmitted,
  onNotify
}: {
  userRole: UserRole
  supabaseStatus: SupabaseConnectionStatus
  realtimePulse: number
  onCopyText: (label: string, text: string) => void
  onPaymentSubmitted?: () => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const [activeTab, setActiveTab] = useState<MembersSubTab>('list')
  const [members, setMembers] = useState<MemberSummaryItem[]>([])
  const [filteredRows, setFilteredRows] = useState<MemberSummaryItem[]>([])
  const [stats, setStats] = useState<MemberAggregateStats>(EMPTY_STATS)
  const [coaches, setCoaches] = useState<CoachRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [manualRefresh, setManualRefresh] = useState(0)

  // Modals & Slide-over Drawer
  const [registerOpen, setRegisterOpen] = useState(false)
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [catalogRefresh, setCatalogRefresh] = useState(0)
  const [detailMemberId, setDetailMemberId] = useState<string | null>(null)
  const [renewTarget, setRenewTarget] = useState<MemberSummaryItem | null>(null)
  const [pauseTarget, setPauseTarget] = useState<MemberSummaryItem | null>(null)
  const isAdmin = isAdminRole(userRole)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [membersRes, coachesRes] = await Promise.all([
        window.hwApi.listMembersWithSummary(),
        window.hwApi.listCoaches()
      ])
      if (membersRes.success && membersRes.data) {
        setMembers(membersRes.data.members)
        setStats(membersRes.data.stats)
      } else if (membersRes.errorMessage) {
        onNotify('error', 'Không thể tải danh sách học viên', membersRes.errorMessage)
      }
      if (coachesRes.success && coachesRes.data) {
        setCoaches(coachesRes.data)
      }
    } finally {
      setLoading(false)
    }
  }, [onNotify])

  const combinedRefresh = realtimePulse + manualRefresh

  useEffect(() => {
    void loadData()
  }, [loadData, combinedRefresh])

  const handleExportCsv = async (): Promise<void> => {
    const targetRows = activeTab === 'list' ? filteredRows : members
    if (targetRows.length === 0) {
      onNotify('info', 'Không có dữ liệu', 'Danh sách học viên hiện đang trống.')
      return
    }
    const res = await window.hwApi.exportMembersCsv(targetRows)
    if (res.canceled) return
    if (res.success) {
      onNotify(
        'success',
        `Đã xuất ${res.exportedCount ?? targetRows.length} học viên ra CSV`,
        res.filePath
      )
    } else {
      onNotify('error', 'Xuất CSV thất bại', res.errorMessage)
    }
  }

  const syncLabel =
    supabaseStatus === 'connected'
      ? 'Realtime đã kết nối'
      : supabaseStatus === 'reconnecting'
        ? 'Đang đồng bộ lại...'
        : 'Chưa kết nối Realtime'

  const syncDot =
    supabaseStatus === 'connected'
      ? 'bg-emerald-500'
      : supabaseStatus === 'reconnecting'
        ? 'bg-amber-400 animate-pulse'
        : 'bg-slate-400'

  const urgentCount = stats.expiringSoonCount + stats.challengeCandidatesCount

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Header Bar: 2 Sub-tabs + Primary Actions + Realtime Pill */}
      <header className="hw-card flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
              activeTab === 'list'
                ? 'bg-[#EEF5FF] text-[#0D6EFD] shadow-[inset_0_0_0_1px_#BFD6FF] dark:bg-sky-950/70 dark:text-sky-300 dark:shadow-[inset_0_0_0_1px_#0369A1]'
                : 'text-[#64748B] hover:bg-[#F3F6FA] hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Danh sách học viên</span>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[12px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {stats.totalMembers}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('watchlist')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
              activeTab === 'watchlist'
                ? 'bg-[#EEF5FF] text-[#0D6EFD] shadow-[inset_0_0_0_1px_#BFD6FF] dark:bg-sky-950/70 dark:text-sky-300 dark:shadow-[inset_0_0_0_1px_#0369A1]'
                : 'text-[#64748B] hover:bg-[#F3F6FA] hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>Theo dõi hết hạn &amp; Gia hạn</span>
            {urgentCount > 0 && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[12px] font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                {urgentCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className="hidden items-center gap-1.5 rounded-full border border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-1 text-[12.5px] font-semibold text-[#475569] xl:inline-flex dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            title="Tự động đồng bộ giữa máy Quản lý và máy Lễ tân qua Supabase Realtime"
          >
            <span className={`h-2 w-2 rounded-full ${syncDot}`} />
            <span>{syncLabel}</span>
          </span>

          <button
            type="button"
            onClick={() => setManualRefresh((n) => n + 1)}
            title="Làm mới dữ liệu"
            className="hw-btn-secondary px-2 py-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#1677FF] ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="hw-btn-secondary px-3 py-1.5 text-xs"
          >
            <Download className="h-3.5 w-3.5 text-[#1677FF]" />
            <span>Xuất CSV</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="hw-btn-secondary px-3 py-1.5 text-xs"
              title="Quản lý bảng giá & danh mục gói tập (chỉ Admin)"
            >
              <Tag className="h-3.5 w-3.5 text-sky-400" />
              <span>Quản lý bảng giá &amp; Gói tập</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setRegisterOpen(true)}
            className="hw-btn-primary px-3 py-1.5 text-xs"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>+ Đăng ký học viên</span>
          </button>
        </div>
      </header>

      {/* Active Sub-Tab Body */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'list' ? (
          <MemberListTab
            members={members}
            stats={stats}
            loading={loading}
            onFilteredRowsChange={setFilteredRows}
            onSelectMember={(id) => setDetailMemberId(id)}
            onOpenRenew={(m) => setRenewTarget(m)}
            onOpenPause={(m) => setPauseTarget(m)}
            onCopyText={onCopyText}
          />
        ) : (
          <ExpiryWatchlistTab
            members={members}
            onSelectMember={(id) => setDetailMemberId(id)}
            onOpenRenew={(m) => setRenewTarget(m)}
            onCopyText={onCopyText}
          />
        )}
      </div>

      {/* Slide-Over Detail Drawer */}
      <MemberDetailDrawer
        memberId={detailMemberId}
        userRole={userRole}
        coaches={coaches}
        refreshTrigger={combinedRefresh + catalogRefresh}
        onClose={() => setDetailMemberId(null)}
        onOpenRenew={(m) => setRenewTarget(m)}
        onOpenPause={(m) => setPauseTarget(m)}
        onMemberMutated={() => setManualRefresh((n) => n + 1)}
        onCopyText={onCopyText}
        onNotify={onNotify}
      />

      {/* Focused Modals */}
      <RegisterMemberModal
        open={registerOpen}
        coaches={coaches}
        refreshTrigger={combinedRefresh + catalogRefresh}
        onClose={() => setRegisterOpen(false)}
        onCreated={(created, paymentInfo) => {
          if (paymentInfo?.paymentError) {
            onNotify(
              'info',
              `Đã đăng ký ${created.memberCode} — ${created.fullName}`,
              `Chưa gửi được yêu cầu thu tiền: ${paymentInfo.paymentError}`
            )
          } else if (paymentInfo && paymentInfo.submittedAmount > 0) {
            onNotify(
              'success',
              buildPaymentSubmittedToastTitle(paymentInfo.submittedAmount),
              `${created.memberCode} — ${created.fullName}${created.primaryPackage ? ` · ${created.primaryPackage.packageType}` : ''}`
            )
            onPaymentSubmitted?.()
          } else {
            onNotify(
              'success',
              `Đã đăng ký ${created.memberCode} — ${created.fullName}`,
              created.primaryPackage ? `Gói: ${created.primaryPackage.packageType}` : undefined
            )
          }
          setManualRefresh((n) => n + 1)
        }}
      />

      <RenewPackageModal
        open={Boolean(renewTarget)}
        member={renewTarget}
        coaches={coaches}
        refreshTrigger={combinedRefresh + catalogRefresh}
        onClose={() => setRenewTarget(null)}
        onRenewed={(pkg, paymentInfo) => {
          const memberLabel = renewTarget
            ? `${renewTarget.memberCode} — ${renewTarget.fullName}`
            : undefined
          if (paymentInfo?.paymentError) {
            onNotify(
              'info',
              `Đã lưu gói mới: ${pkg.packageType}`,
              `Chưa gửi được yêu cầu thu tiền: ${paymentInfo.paymentError}`
            )
          } else if (paymentInfo && paymentInfo.submittedAmount > 0) {
            onNotify(
              'success',
              buildPaymentSubmittedToastTitle(paymentInfo.submittedAmount),
              memberLabel ? `${memberLabel} · ${pkg.packageType}` : pkg.packageType
            )
            onPaymentSubmitted?.()
          } else {
            onNotify('success', `Đã lưu gói mới: ${pkg.packageType}`, memberLabel)
          }
          setManualRefresh((n) => n + 1)
        }}
      />

      <PausePackageModal
        open={Boolean(pauseTarget)}
        member={pauseTarget}
        onClose={() => setPauseTarget(null)}
        onUpdated={(pkg) => {
          onNotify(
            'success',
            pkg.status === 'Bảo lưu' ? 'Đã bảo lưu gói tập' : 'Đã kích hoạt lại gói tập',
            pauseTarget ? `${pauseTarget.memberCode} — ${pauseTarget.fullName}` : undefined
          )
          setManualRefresh((n) => n + 1)
        }}
      />

      <PackageCatalogModal
        open={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onCatalogChanged={() => {
          setCatalogRefresh((n) => n + 1)
          setManualRefresh((n) => n + 1)
        }}
        onNotify={onNotify}
      />
    </div>
  )
}
