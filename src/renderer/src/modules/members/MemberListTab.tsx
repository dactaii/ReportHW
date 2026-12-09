import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Copy,
  Eye,
  Flame,
  Loader2,
  PauseCircle,
  PlayCircle,
  Search,
  Users
} from 'lucide-react'
import { PACKAGE_PRESETS } from '@shared/checkin-constants'
import { isChallengePackageType } from '@shared/member-helpers'
import type { MemberAggregateStats, MemberSummaryItem } from '@shared/types'
import { ChallengeStatusBadge } from '../checkin/ChallengeStatusBadge'
import {
  formatDaysRemainingTag,
  formatPackageDateRange,
  getEffectiveStatusPillClass,
  getMemberPackagePillClass
} from './member-ui-helpers'

type StatusFilter = 'all' | 'active' | 'expiring' | 'expired' | 'paused' | 'challenge'

export function MemberListTab({
  members,
  stats,
  loading,
  onFilteredRowsChange,
  onSelectMember,
  onOpenRenew,
  onOpenPause,
  onCopyText
}: {
  members: MemberSummaryItem[]
  stats: MemberAggregateStats
  loading: boolean
  onFilteredRowsChange: (rows: MemberSummaryItem[]) => void
  onSelectMember: (memberId: string) => void
  onOpenRenew: (member: MemberSummaryItem) => void
  onOpenPause: (member: MemberSummaryItem) => void
  onCopyText: (label: string, text: string) => void
}): JSX.Element {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [packageFilter, setPackageFilter] = useState<string>('all')

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase()
    return members.filter((m) => {
      if (q) {
        const hit =
          m.fullName.toLowerCase().includes(q) ||
          m.memberCode.toLowerCase().includes(q) ||
          (m.phone && m.phone.toLowerCase().includes(q)) ||
          (m.primaryPackage?.coachName && m.primaryPackage.coachName.toLowerCase().includes(q))
        if (!hit) return false
      }

      if (statusFilter === 'active') {
        if (m.effectiveStatus !== 'Đang hoạt động' && m.effectiveStatus !== 'Sắp hết hạn') {
          return false
        }
      } else if (statusFilter === 'expiring') {
        if (m.effectiveStatus !== 'Sắp hết hạn') return false
      } else if (statusFilter === 'expired') {
        if (m.effectiveStatus !== 'Hết hạn' && m.effectiveStatus !== 'Hết buổi') return false
      } else if (statusFilter === 'paused') {
        if (m.effectiveStatus !== 'Bảo lưu') return false
      } else if (statusFilter === 'challenge') {
        if (!m.isChallengeConversionCandidate) return false
      }

      if (packageFilter !== 'all') {
        if ((m.primaryPackage?.packageType ?? '') !== packageFilter) return false
      }

      return true
    })
  }, [members, search, statusFilter, packageFilter])

  useEffect(() => {
    onFilteredRowsChange(filteredMembers)
  }, [filteredMembers, onFilteredRowsChange])

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* 4 Compact KPI Summary Cards (1-click quick filter) */}
      <div className="grid shrink-0 grid-cols-2 gap-2.5 lg:grid-cols-4">
        <KpiCard
          icon={Users}
          label="Tổng học viên"
          value={stats.totalMembers}
          subtext="Mã KH duy nhất"
          tone="blue"
          active={statusFilter === 'all' && packageFilter === 'all'}
          onClick={() => {
            setStatusFilter('all')
            setPackageFilter('all')
          }}
        />
        <KpiCard
          icon={CheckCircle2}
          label="Đang hoạt động"
          value={stats.activeCount}
          subtext="Gói còn hiệu lực"
          tone="emerald"
          active={statusFilter === 'active'}
          onClick={() => {
            setStatusFilter(statusFilter === 'active' ? 'all' : 'active')
            setPackageFilter('all')
          }}
        />
        <KpiCard
          icon={AlertTriangle}
          label="Sắp hết hạn / buổi"
          value={stats.expiringSoonCount}
          subtext="≤ 7 ngày hoặc ≤ 2 buổi"
          tone="amber"
          active={statusFilter === 'expiring'}
          onClick={() => {
            setStatusFilter(statusFilter === 'expiring' ? 'all' : 'expiring')
            setPackageFilter('all')
          }}
        />
        <KpiCard
          icon={Flame}
          label="Challenge đang theo dõi"
          value={stats.challengeCandidatesCount}
          subtext="Chưa nâng cấp hội viên"
          tone="indigo"
          active={statusFilter === 'challenge'}
          onClick={() => {
            setStatusFilter(statusFilter === 'challenge' ? 'all' : 'challenge')
            setPackageFilter('all')
          }}
        />
      </div>

      {/* Main Card: Filter Toolbar + Table */}
      <section className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Filter Toolbar */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#EEF2F7] px-4 py-2.5 dark:border-slate-800">
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo Tên, Mã KH, SĐT..."
              className="hw-input pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'active', label: 'Đang hoạt động' },
                { id: 'expiring', label: 'Sắp hết hạn' },
                { id: 'expired', label: 'Hết hạn / Hết buổi' },
                { id: 'paused', label: 'Bảo lưu' }
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`rounded-full px-2.5 py-1 text-[12.5px] font-bold transition-colors ${
                  statusFilter === pill.id
                    ? 'bg-[#0D6EFD] text-white shadow-sm'
                    : 'bg-[#F3F6FA] text-[#475569] hover:bg-[#E6ECF5] dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {pill.label}
              </button>
            ))}

            <select
              value={packageFilter}
              onChange={(e) => setPackageFilter(e.target.value)}
              className="hw-input w-auto py-1 text-[12.5px] font-semibold"
            >
              <option value="all">Tất cả gói</option>
              {PACKAGE_PRESETS.map((p) => (
                <option key={p.packageType} value={p.packageType}>
                  {p.packageType}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="min-h-0 flex-1 overflow-auto">
          {loading && members.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#1677FF]" />
              <span>Đang tải danh sách học viên...</span>
            </div>
          ) : filteredMembers.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-[#64748B] dark:text-slate-400">
              <Users className="mb-2 h-7 w-7 text-slate-300 dark:text-slate-600" />
              <p className="font-semibold">Không tìm thấy học viên phù hợp.</p>
              <p className="mt-0.5 text-[12.5px]">
                Thử xóa bộ lọc hoặc đăng ký học viên mới ở góc trên bên phải.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-[#E6ECF5] bg-[#F8FAFC] text-[12px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5">Mã KH</th>
                  <th className="px-3.5 py-2.5">Họ và Tên</th>
                  <th className="px-3.5 py-2.5">Gói hiện tại</th>
                  <th className="px-3.5 py-2.5">Thời hạn</th>
                  <th className="px-3.5 py-2.5">Buổi tập</th>
                  <th className="px-3.5 py-2.5">Trạng thái</th>
                  <th className="px-3.5 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800/80">
                {filteredMembers.map((m) => {
                  const pkg = m.primaryPackage
                  const daysTag = formatDaysRemainingTag(m.daysRemaining, m.effectiveStatus)
                  const isPaused = pkg?.status === 'Bảo lưu'

                  return (
                    <tr
                      key={m.id}
                      onClick={() => onSelectMember(m.id)}
                      className="cursor-pointer transition-colors hover:bg-[#F8FAFF] dark:hover:bg-slate-800/50"
                    >
                      <td className="px-3.5 py-2.5 align-middle">
                        <span className="inline-block rounded-md bg-[#EEF5FF] px-2 py-0.5 font-mono text-[12.5px] font-bold text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-300">
                          {m.memberCode}
                        </span>
                      </td>

                      <td className="px-3.5 py-2.5 align-middle">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#1E293B] dark:text-slate-100">
                            {m.fullName}
                          </span>
                          {m.totalPackagesCount > 1 && (
                            <span
                              title={`Đã mua ${m.totalPackagesCount} gói tập`}
                              className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                            >
                              {m.totalPackagesCount} gói
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[12.5px] text-[#64748B] dark:text-slate-400">
                          <span>{m.phone || 'Chưa có SĐT'}</span>
                          {m.phone && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onCopyText('SĐT', m.phone!)
                              }}
                              title="Sao chép SĐT"
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-[#0D6EFD] dark:hover:bg-slate-700"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="px-3.5 py-2.5 align-middle">
                        {pkg ? (
                          <div>
                            <span
                              className={`inline-block rounded-full px-2.5 py-0.5 text-[12.5px] font-bold ${getMemberPackagePillClass(
                                pkg.packageType,
                                pkg.serviceType
                              )}`}
                            >
                              {pkg.packageType}
                            </span>
                            {pkg.coachName && (
                              <p className="mt-0.5 text-[12px] text-[#64748B] dark:text-slate-400">
                                {pkg.coachName}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[12.5px] text-slate-400">Chưa có gói</span>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 align-middle">
                        <p className="font-medium text-[#1E293B] dark:text-slate-200">
                          {formatPackageDateRange(pkg)}
                        </p>
                        {daysTag && (
                          <p
                            className={`mt-0.5 text-[12px] font-semibold ${
                              m.daysRemaining !== null && m.daysRemaining < 0
                                ? 'text-rose-600 dark:text-rose-400'
                                : m.effectiveStatus === 'Sắp hết hạn'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : m.effectiveStatus === 'Bảo lưu'
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-[#64748B] dark:text-slate-400'
                            }`}
                          >
                            {daysTag}
                          </p>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 align-middle">
                        {!pkg ? (
                          <span className="text-slate-400">—</span>
                        ) : pkg.isUnlimited ? (
                          <span className="text-[12.5px] font-medium text-[#475569] dark:text-slate-300">
                            Không GH{' '}
                            <span className="text-[#64748B] dark:text-slate-400">
                              (đã đi {pkg.sessionsUsed}b)
                            </span>
                          </span>
                        ) : (
                          <div>
                            <p className="font-semibold text-[#1E293B] dark:text-slate-100">
                              {pkg.sessionsUsed} / {pkg.totalSessions ?? 0} buổi{' '}
                              <span
                                className={
                                  (m.sessionsRemaining ?? 0) <= 2
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }
                              >
                                · còn {m.sessionsRemaining ?? 0}
                              </span>
                            </p>
                            {pkg.totalSessions && pkg.totalSessions > 0 && (
                              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className={`h-full rounded-full ${
                                    (m.sessionsRemaining ?? 0) === 0
                                      ? 'bg-rose-500'
                                      : (m.sessionsRemaining ?? 0) <= 2
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                  }`}
                                  style={{
                                    width: `${Math.min(
                                      100,
                                      Math.round((pkg.sessionsUsed / pkg.totalSessions) * 100)
                                    )}%`
                                  }}
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 align-middle">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[12px] font-bold ${getEffectiveStatusPillClass(
                            m.effectiveStatus
                          )}`}
                        >
                          {m.effectiveStatus}
                        </span>
                        {pkg && isChallengePackageType(pkg.packageType) && (
                          <div className="mt-1">
                            <ChallengeStatusBadge pkg={pkg} showResolutionHint />
                          </div>
                        )}
                      </td>

                      <td
                        className="px-3.5 py-2.5 text-right align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onOpenRenew(m)}
                            title="Gia hạn / Nâng cấp gói"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[12.5px] font-bold text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:hover:bg-emerald-950/70"
                          >
                            <ArrowUpCircle className="h-3 w-3" />
                            <span>Gia hạn</span>
                          </button>

                          {pkg && (
                            <button
                              type="button"
                              onClick={() => onOpenPause(m)}
                              title={isPaused ? 'Mở lại gói' : 'Bảo lưu gói'}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE4F0] bg-white px-2 py-1 text-[12.5px] font-semibold text-[#475569] transition-colors hover:bg-[#F3F6FA] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              {isPaused ? (
                                <>
                                  <PlayCircle className="h-3 w-3 text-emerald-600" />
                                  <span>Mở lại</span>
                                </>
                              ) : (
                                <>
                                  <PauseCircle className="h-3 w-3 text-blue-600" />
                                  <span>Bảo lưu</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => onSelectMember(m.id)}
                            title="Xem chi tiết học viên"
                            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:hover:bg-slate-800 dark:hover:text-sky-400"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer Count */}
        <div className="flex shrink-0 items-center justify-between border-t border-[#EEF2F7] bg-[#F8FAFC] px-4 py-1.5 text-[12.5px] text-[#64748B] dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
          <span>
            Hiển thị <strong>{filteredMembers.length}</strong> / {members.length} học viên
          </span>
          <span>Nhấn vào một dòng để xem lịch sử gói &amp; điểm danh chi tiết</span>
        </div>
      </section>
    </div>
  )
}

function KpiCard({
  icon: Icon,
  label,
  value,
  subtext,
  tone,
  active,
  onClick
}: {
  icon: typeof Users
  label: string
  value: number
  subtext: string
  tone: 'blue' | 'emerald' | 'amber' | 'indigo'
  active: boolean
  onClick: () => void
}): JSX.Element {
  const toneStyles = {
    blue: {
      iconBg: 'bg-sky-50 text-[#0D6EFD] dark:bg-sky-950/60 dark:text-sky-400',
      ring: 'border-[#1677FF] ring-2 ring-[#1677FF]/15 dark:border-sky-400'
    },
    emerald: {
      iconBg: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
      ring: 'border-emerald-500 ring-2 ring-emerald-500/15 dark:border-emerald-400'
    },
    amber: {
      iconBg: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
      ring: 'border-amber-500 ring-2 ring-amber-500/15 dark:border-amber-400'
    },
    indigo: {
      iconBg: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
      ring: 'border-indigo-500 ring-2 ring-indigo-500/15 dark:border-indigo-400'
    }
  }[tone]

  return (
    <button
      type="button"
      onClick={onClick}
      className={`hw-card flex items-center gap-3 px-3.5 py-2.5 text-left transition-all hover:border-[#BFD6FF] dark:hover:border-slate-600 ${
        active ? toneStyles.ring : ''
      }`}
    >
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${toneStyles.iconBg}`}>
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-[12.5px] font-semibold text-[#64748B] dark:text-slate-400">
          {label}
        </p>
        <p className="text-lg leading-tight font-extrabold text-[#1E293B] dark:text-slate-100">
          {value}
        </p>
        <p className="truncate text-[12px] text-[#64748B] dark:text-slate-500">{subtext}</p>
      </div>
    </button>
  )
}
