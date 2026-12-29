import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, Grid3X3, History, RefreshCw, UserCheck } from 'lucide-react'
import { evaluatePackageChallengeStatus } from '@shared/challenge-helpers'
import type { TimeSlot } from '@shared/checkin-constants'
import { buildPaymentSubmittedToastTitle } from '@shared/payment-confirmation-helpers'
import type {
  ChallengeNotificationItem,
  CoachRecord,
  MemberSummaryItem,
  SupabaseConnectionStatus,
  TrialConversionSource,
  UserRole
} from '@shared/types'
import { RenewPackageModal } from '../members/RenewPackageModal'
import { ChallengeNotificationsPanel } from './ChallengeNotificationsPanel'
import { CheckinHistoryTab } from './CheckinHistoryTab'
import { ConvertTrialToMemberModal } from './ConvertTrialToMemberModal'
import { MonthlyMatrixTab } from './MonthlyMatrixTab'
import { QuickCheckinTab } from './QuickCheckinTab'
import { RequestChallengeRefundModal } from './RequestChallengeRefundModal'
import { WeeklyScheduleTab } from './WeeklyScheduleTab'

type CheckinSubTab = 'quick' | 'weekly' | 'monthly' | 'history'

export function CheckinView({
  userRole,
  supabaseStatus,
  realtimePulse,
  onOpenCsvImport,
  onPaymentSubmitted,
  onNotify
}: {
  userRole: UserRole
  supabaseStatus: SupabaseConnectionStatus
  realtimePulse: number
  onOpenCsvImport: () => void
  onPaymentSubmitted?: () => void
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void
}): JSX.Element {
  const [activeTab, setActiveTab] = useState<CheckinSubTab>('quick')
  const [coaches, setCoaches] = useState<CoachRecord[]>([])
  const [manualRefresh, setManualRefresh] = useState(0)
  const [prefillSlot, setPrefillSlot] = useState<{ date?: string; slot?: TimeSlot }>({})
  const [challengeNotifications, setChallengeNotifications] = useState<ChallengeNotificationItem[]>([])
  const [loadingChallengeNotifs, setLoadingChallengeNotifs] = useState(false)
  const [refundModalItem, setRefundModalItem] = useState<ChallengeNotificationItem | null>(null)
  const [convertTrialItem, setConvertTrialItem] = useState<TrialConversionSource | null>(null)
  const [renewModalState, setRenewModalState] = useState<{
    member: MemberSummaryItem
    autoApplyChallengeDeposit: boolean
    sourceChallengePackageId: string | null
  } | null>(null)

  const loadCoaches = useCallback(async () => {
    const res = await window.hwApi.listCoaches()
    if (res.success && res.data) {
      setCoaches(res.data)
    }
  }, [])

  const loadChallengeNotifications = useCallback(async () => {
    setLoadingChallengeNotifs(true)
    try {
      const res = await window.hwApi.listChallengeNotifications()
      if (res.success && res.data) {
        setChallengeNotifications(res.data)
      }
    } finally {
      setLoadingChallengeNotifs(false)
    }
  }, [])

  useEffect(() => {
    void loadCoaches()
  }, [loadCoaches])

  const combinedRefresh = realtimePulse + manualRefresh

  useEffect(() => {
    void loadChallengeNotifications()
  }, [loadChallengeNotifications, combinedRefresh])

  const triggerCheckinRefresh = useCallback(() => {
    setManualRefresh((n) => n + 1)
    void loadChallengeNotifications()
  }, [loadChallengeNotifications])

  const handleOpenMemberRenewal = useCallback(
    async (
      memberId: string,
      autoApplyDeposit: boolean,
      sourceChallengePackageId: string | null
    ) => {
      const res = await window.hwApi.getMemberDetail(memberId)
      if (!res.success || !res.data) {
        onNotify(
          'error',
          'Không thể mở form gia hạn',
          res.errorMessage ?? 'Không tải được hồ sơ học viên.'
        )
        return
      }
      const d = res.data
      const summary: MemberSummaryItem = {
        ...d.member,
        primaryPackage: d.primaryPackage,
        totalPackagesCount: d.packages.length,
        effectiveStatus: d.computedStatus.effectiveStatus,
        daysRemaining: d.computedStatus.daysRemaining,
        sessionsRemaining: d.computedStatus.sessionsRemaining,
        isChallengeConversionCandidate: Boolean(
          d.primaryPackage &&
            evaluatePackageChallengeStatus(d.primaryPackage)?.status === 'passed'
        )
      }
      setRenewModalState({
        member: summary,
        autoApplyChallengeDeposit: autoApplyDeposit,
        sourceChallengePackageId:
          sourceChallengePackageId ??
          (d.primaryPackage &&
          (d.primaryPackage.challengeStatus === 'passed' ||
            evaluatePackageChallengeStatus(d.primaryPackage)?.status === 'passed')
            ? d.primaryPackage.id
            : null)
      })
    },
    [onNotify]
  )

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

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Sub-tab Navigation Bar + Realtime Sync Pill */}
      <header className="hw-card flex shrink-0 flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          <SubTabButton
            icon={UserCheck}
            label="Check-in nhanh"
            active={activeTab === 'quick'}
            onClick={() => setActiveTab('quick')}
          />
          <SubTabButton
            icon={CalendarDays}
            label="Thời khóa biểu tuần"
            active={activeTab === 'weekly'}
            onClick={() => setActiveTab('weekly')}
          />
          <SubTabButton
            icon={Grid3X3}
            label="Điểm danh tháng"
            active={activeTab === 'monthly'}
            onClick={() => setActiveTab('monthly')}
          />
          <SubTabButton
            icon={History}
            label="Lịch sử & Trial"
            active={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
          />
        </div>

        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E6ECF5] bg-[#F8FAFC] px-2.5 py-1 text-[12.5px] font-semibold text-[#475569] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            title="Đồng bộ tự động giữa máy Quản lý và máy Lễ tân qua Supabase Realtime"
          >
            <span className={`h-2 w-2 rounded-full ${syncDot}`} />
            <span>{syncLabel}</span>
          </span>

          <button
            type="button"
            onClick={() => setManualRefresh((n) => n + 1)}
            title="Làm mới dữ liệu"
            className="hw-btn-secondary px-2 py-1 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#1677FF]" />
          </button>
        </div>
      </header>

      {/* Challenge Completion Notification Panel (TT thành công) */}
      <div className="shrink-0">
        <ChallengeNotificationsPanel
          items={challengeNotifications}
          loading={loadingChallengeNotifs}
          onRefresh={() => void loadChallengeNotifications()}
          onRenew={(item) =>
            setRenewModalState({
              member: item.memberSummary,
              autoApplyChallengeDeposit: true,
              sourceChallengePackageId: item.packageId
            })
          }
          onRequestRefund={(item) => setRefundModalItem(item)}
        />
      </div>

      {/* Active Sub-Tab Workspace */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {activeTab === 'quick' && (
          <QuickCheckinTab
            coaches={coaches}
            prefillDate={prefillSlot.date}
            prefillSlot={prefillSlot.slot}
            refreshTrigger={combinedRefresh}
            onClearPrefill={() => setPrefillSlot({})}
            onPaymentSubmitted={onPaymentSubmitted}
            onChallengeDataChanged={triggerCheckinRefresh}
            onRequestMemberRenewal={(memberId, autoDeposit, sourceChallengePkgId) =>
              void handleOpenMemberRenewal(memberId, autoDeposit, sourceChallengePkgId)
            }
            onConvertTrial={setConvertTrialItem}
            onNotify={onNotify}
          />
        )}

        {activeTab === 'weekly' && (
          <WeeklyScheduleTab
            coaches={coaches}
            refreshTrigger={combinedRefresh}
            onQuickAddForSlot={(date, slot) => {
              setPrefillSlot({ date, slot })
              setActiveTab('quick')
            }}
            onConvertTrial={setConvertTrialItem}
            onNotify={onNotify}
          />
        )}

        {activeTab === 'monthly' && (
          <MonthlyMatrixTab refreshTrigger={combinedRefresh} onNotify={onNotify} />
        )}

        {activeTab === 'history' && (
          <CheckinHistoryTab
            coaches={coaches}
            userRole={userRole}
            refreshTrigger={combinedRefresh}
            onOpenCsvImport={onOpenCsvImport}
            onConvertTrial={setConvertTrialItem}
            onNotify={onNotify}
          />
        )}
      </div>

      <RequestChallengeRefundModal
        open={Boolean(refundModalItem)}
        item={refundModalItem}
        onClose={() => setRefundModalItem(null)}
        onSubmitted={(message) => {
          setRefundModalItem(null)
          onNotify('success', message)
          onPaymentSubmitted?.()
          triggerCheckinRefresh()
        }}
      />

      <ConvertTrialToMemberModal
        open={Boolean(convertTrialItem)}
        trialItem={convertTrialItem}
        coaches={coaches}
        refreshTrigger={combinedRefresh}
        onClose={() => setConvertTrialItem(null)}
        onConverted={(result, paymentInfo) => {
          const pkgLabel = result.member.activePackage?.packageType
          if (paymentInfo?.paymentError) {
            onNotify(
              'info',
              `Đã chuyển Trial sang ${result.member.memberCode} — ${result.member.fullName}`,
              `Chưa gửi được yêu cầu thu tiền: ${paymentInfo.paymentError}`
            )
          } else if (paymentInfo && paymentInfo.submittedAmount > 0) {
            onNotify(
              'success',
              buildPaymentSubmittedToastTitle(paymentInfo.submittedAmount),
              `${result.member.memberCode} — ${result.member.fullName}${pkgLabel ? ` · ${pkgLabel}` : ''}`
            )
            onPaymentSubmitted?.()
          } else {
            onNotify(
              'success',
              `Đã chuyển Trial sang ${result.member.memberCode} — ${result.member.fullName}`,
              pkgLabel
                ? `Gói ${pkgLabel} · ${result.memberCheckin.timeSlot}`
                : result.memberCheckin.timeSlot
            )
          }
          if (result.warningMessage) {
            onNotify('info', 'Lưu ý dọn lịch Trial cũ', result.warningMessage)
          }
          setConvertTrialItem(null)
          triggerCheckinRefresh()
        }}
      />

      <RenewPackageModal
        open={Boolean(renewModalState)}
        member={renewModalState?.member ?? null}
        coaches={coaches}
        refreshTrigger={combinedRefresh}
        autoApplyChallengeDeposit={renewModalState?.autoApplyChallengeDeposit ?? false}
        sourceChallengePackageId={renewModalState?.sourceChallengePackageId ?? null}
        onClose={() => setRenewModalState(null)}
        onRenewed={(pkg, paymentInfo) => {
          const memberName = renewModalState?.member.fullName ?? 'Học viên'
          if (paymentInfo?.paymentError) {
            onNotify(
              'info',
              `Đã gia hạn / lên gói cho ${memberName}`,
              `Chưa gửi được yêu cầu thu tiền: ${paymentInfo.paymentError}`
            )
          } else if (paymentInfo && paymentInfo.submittedAmount > 0) {
            onNotify(
              'success',
              buildPaymentSubmittedToastTitle(paymentInfo.submittedAmount),
              `${memberName} · ${pkg.packageType}`
            )
            onPaymentSubmitted?.()
          } else {
            onNotify('success', `Đã gia hạn / lên gói cho ${memberName}`, pkg.packageType)
          }
          setRenewModalState(null)
          triggerCheckinRefresh()
        }}
      />
    </div>
  )
}

function SubTabButton({
  icon: Icon,
  label,
  active,
  onClick
}: {
  icon: typeof UserCheck
  label: string
  active: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
        active
          ? 'bg-[#EEF5FF] text-[#0D6EFD] shadow-[inset_0_0_0_1px_#BFD6FF] dark:bg-sky-950/70 dark:text-sky-300 dark:shadow-[inset_0_0_0_1px_#0369A1]'
          : 'text-[#64748B] hover:bg-[#F3F6FA] hover:text-[#1E293B] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      <span>{label}</span>
    </button>
  )
}
