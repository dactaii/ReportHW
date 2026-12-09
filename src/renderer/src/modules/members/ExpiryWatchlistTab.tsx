import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowUpCircle,
  Clock,
  Copy,
  Flame,
  Search
} from 'lucide-react'
import { formatYmdToDmy } from '@shared/checkin-constants'
import { isChallengePackageType } from '@shared/member-helpers'
import type { MemberSummaryItem } from '@shared/types'
import { ChallengeStatusBadge } from '../checkin/ChallengeStatusBadge'
import {
  formatWatchlistReason,
  getEffectiveStatusPillClass,
  getMemberPackagePillClass
} from './member-ui-helpers'

type WatchlistSegment = 'expiring' | 'challenge' | 'expired'

export function ExpiryWatchlistTab({
  members,
  onSelectMember,
  onOpenRenew,
  onCopyText
}: {
  members: MemberSummaryItem[]
  onSelectMember: (memberId: string) => void
  onOpenRenew: (member: MemberSummaryItem) => void
  onCopyText: (label: string, text: string) => void
}): JSX.Element {
  const [segment, setSegment] = useState<WatchlistSegment>('expiring')
  const [search, setSearch] = useState('')

  const expiringList = useMemo(() => {
    return members
      .filter((m) => m.effectiveStatus === 'Sắp hết hạn')
      .sort((a, b) => {
        const aDays = a.daysRemaining ?? 999
        const bDays = b.daysRemaining ?? 999
        if (aDays !== bDays) return aDays - bDays
        const aSess = a.sessionsRemaining ?? 999
        const bSess = b.sessionsRemaining ?? 999
        return aSess - bSess
      })
  }, [members])

  const challengeList = useMemo(() => {
    return members
      .filter((m) => m.isChallengeConversionCandidate)
      .sort((a, b) => {
        // Put active/expiring Challenges first, then most recently ended
        const aEnd = a.primaryPackage?.endDate ?? ''
        const bEnd = b.primaryPackage?.endDate ?? ''
        return bEnd.localeCompare(aEnd)
      })
  }, [members])

  const expiredList = useMemo(() => {
    return members
      .filter((m) => m.effectiveStatus === 'Hết hạn' || m.effectiveStatus === 'Hết buổi')
      .sort((a, b) => {
        // Most recently expired first (e.g. -1 before -30)
        const aDays = a.daysRemaining ?? -9999
        const bDays = b.daysRemaining ?? -9999
        if (aDays !== bDays) return bDays - aDays
        const aEnd = a.primaryPackage?.endDate ?? a.primaryPackage?.startDate ?? ''
        const bEnd = b.primaryPackage?.endDate ?? b.primaryPackage?.startDate ?? ''
        return bEnd.localeCompare(aEnd)
      })
  }, [members])

  const activeList = useMemo(() => {
    const source =
      segment === 'expiring'
        ? expiringList
        : segment === 'challenge'
          ? challengeList
          : expiredList
    const q = search.trim().toLowerCase()
    if (!q) return source
    return source.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.memberCode.toLowerCase().includes(q) ||
        (m.phone && m.phone.toLowerCase().includes(q)) ||
        (m.primaryPackage?.coachName && m.primaryPackage.coachName.toLowerCase().includes(q))
    )
  }, [segment, expiringList, challengeList, expiredList, search])

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* 3 Actionable Segment Chips */}
      <div className="grid shrink-0 grid-cols-1 gap-2.5 md:grid-cols-3">
        <SegmentCard
          icon={AlertTriangle}
          title="Cần gia hạn gấp (Sắp hết)"
          subtitle="Còn ≤ 7 ngày hoặc ≤ 2 buổi · ưu tiên gọi trước"
          count={expiringList.length}
          tone="amber"
          active={segment === 'expiring'}
          onClick={() => setSegment('expiring')}
        />
        <SegmentCard
          icon={Flame}
          title="Challenge cần chuyển đổi"
          subtitle="Đang tập hoặc vừa xong Challenge · chưa nâng cấp"
          count={challengeList.length}
          tone="indigo"
          active={segment === 'challenge'}
          onClick={() => setSegment('challenge')}
        />
        <SegmentCard
          icon={Clock}
          title="Đã hết hạn / Hết buổi"
          subtitle="Sắp xếp mới hết hạn lên đầu để chăm sóc lại"
          count={expiredList.length}
          tone="rose"
          active={segment === 'expired'}
          onClick={() => setSegment('expired')}
        />
      </div>

      {/* Watchlist Table Card */}
      <section className="hw-card flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F7] px-4 py-2.5 dark:border-slate-800">
          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm nhanh Tên, Mã KH, SĐT, HLV..."
              className="hw-input pl-9 text-xs"
            />
          </div>
          <p className="text-[12.5px] text-[#64748B] dark:text-slate-400">
            Chỉ theo dõi <strong>gói gần nhất</strong> của mỗi học viên — không báo nhầm người đã
            gia hạn/nâng cấp.
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {activeList.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center text-center text-xs text-[#64748B] dark:text-slate-400">
              <p className="font-semibold">Không có học viên nào trong danh sách này.</p>
              <p className="mt-0.5 text-[12.5px]">
                Mọi học viên đã được gia hạn hoặc chưa đến ngưỡng cảnh báo.
              </p>
            </div>
          ) : (
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-[#E6ECF5] bg-[#F8FAFC] text-[12px] font-bold uppercase tracking-wider text-[#64748B] dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5">Mã KH</th>
                  <th className="px-3.5 py-2.5">Họ và Tên</th>
                  <th className="px-3.5 py-2.5">Số điện thoại</th>
                  <th className="px-3.5 py-2.5">Gói gần nhất</th>
                  <th className="px-3.5 py-2.5">Lý do cảnh báo</th>
                  <th className="px-3.5 py-2.5">HLV phụ trách</th>
                  <th className="px-3.5 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2F7] dark:divide-slate-800/80">
                {activeList.map((m) => {
                  const pkg = m.primaryPackage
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

                      <td className="px-3.5 py-2.5 align-middle font-bold text-[#1E293B] dark:text-slate-100">
                        {m.fullName}
                      </td>

                      <td
                        className="px-3.5 py-2.5 align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {m.phone ? (
                          <button
                            type="button"
                            onClick={() => onCopyText('SĐT', m.phone!)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6ECF5] bg-[#F8FAFC] px-2 py-1 font-mono text-[12.5px] font-semibold text-[#1E293B] transition-colors hover:border-[#BFD6FF] hover:bg-[#EEF5FF] hover:text-[#0D6EFD] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:text-sky-400"
                            title="Nhấn để sao chép SĐT"
                          >
                            <span>{m.phone}</span>
                            <Copy className="h-3 w-3 text-slate-400" />
                          </button>
                        ) : (
                          <span className="text-[12.5px] text-slate-400">Chưa có SĐT</span>
                        )}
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
                            {pkg.endDate && (
                              <p className="mt-0.5 text-[12px] text-[#64748B] dark:text-slate-400">
                                Hạn: {formatYmdToDmy(pkg.endDate)}
                              </p>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 align-middle">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[12.5px] font-bold ${getEffectiveStatusPillClass(
                            m.effectiveStatus
                          )}`}
                        >
                          {formatWatchlistReason(m)}
                        </span>
                        {pkg && isChallengePackageType(pkg.packageType) && (
                          <div className="mt-1">
                            <ChallengeStatusBadge pkg={pkg} showResolutionHint />
                          </div>
                        )}
                      </td>

                      <td className="px-3.5 py-2.5 align-middle text-[#475569] dark:text-slate-300">
                        {pkg?.coachName || '—'}
                      </td>

                      <td
                        className="px-3.5 py-2.5 text-right align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenRenew(m)}
                          className="hw-btn-emerald px-3 py-1.5 text-[12.5px]"
                        >
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                          <span>Gia hạn / Nâng cấp</span>
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  )
}

function SegmentCard({
  icon: Icon,
  title,
  subtitle,
  count,
  tone,
  active,
  onClick
}: {
  icon: typeof AlertTriangle
  title: string
  subtitle: string
  count: number
  tone: 'amber' | 'indigo' | 'rose'
  active: boolean
  onClick: () => void
}): JSX.Element {
  const palette = {
    amber: {
      active: 'border-amber-500 bg-amber-50/60 dark:border-amber-400 dark:bg-amber-950/30',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
      icon: 'text-amber-600 dark:text-amber-400'
    },
    indigo: {
      active: 'border-indigo-500 bg-indigo-50/60 dark:border-indigo-400 dark:bg-indigo-950/30',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
      icon: 'text-indigo-600 dark:text-indigo-400'
    },
    rose: {
      active: 'border-rose-500 bg-rose-50/60 dark:border-rose-400 dark:bg-rose-950/30',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
      icon: 'text-rose-600 dark:text-rose-400'
    }
  }[tone]

  return (
    <button
      type="button"
      onClick={onClick}
      className={`hw-card flex items-start justify-between gap-2 px-4 py-3 text-left transition-all ${
        active ? palette.active : 'hover:border-[#BFD6FF] dark:hover:border-slate-600'
      }`}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <Icon className={`h-4 w-4 shrink-0 ${palette.icon}`} />
          <span className="truncate text-xs font-bold text-[#1E293B] dark:text-slate-100">
            {title}
          </span>
        </div>
        <p className="mt-0.5 truncate text-[12px] text-[#64748B] dark:text-slate-400">
          {subtitle}
        </p>
      </div>
      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-extrabold ${palette.badge}`}>
        {count}
      </span>
    </button>
  )
}
