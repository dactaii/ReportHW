import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, Grid3X3, History, RefreshCw, UserCheck } from 'lucide-react'
import type { TimeSlot } from '@shared/checkin-constants'
import type { CoachRecord, SupabaseConnectionStatus, UserRole } from '@shared/types'
import { CheckinHistoryTab } from './CheckinHistoryTab'
import { MonthlyMatrixTab } from './MonthlyMatrixTab'
import { QuickCheckinTab } from './QuickCheckinTab'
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

  const loadCoaches = useCallback(async () => {
    const res = await window.hwApi.listCoaches()
    if (res.success && res.data) {
      setCoaches(res.data)
    }
  }, [])

  useEffect(() => {
    void loadCoaches()
  }, [loadCoaches])

  const combinedRefresh = realtimePulse + manualRefresh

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
            onNotify={onNotify}
          />
        )}
      </div>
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
