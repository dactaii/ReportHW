import {
  evaluatePackageChallengeStatus,
  formatChallengeBadgeText,
  getChallengeResolutionLabel,
  type ChallengeAwarePackageInput,
  type ChallengeEvaluation
} from '@shared/challenge-helpers'
import type { ChallengeResolution, ChallengeStatus } from '@shared/types'

interface ChallengeStatusBadgeProps {
  pkg?: ChallengeAwarePackageInput | null
  evaluation?: ChallengeEvaluation | null
  todayYmd?: string
  showResolutionHint?: boolean
  compact?: boolean
  className?: string
}

function getStatusPillStyles(status: ChallengeStatus): string {
  switch (status) {
    case 'passed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700'
    case 'failed':
      return 'border-rose-200 bg-rose-50 text-rose-700'
    case 'in_progress':
      return 'border-amber-200 bg-amber-50 text-amber-700'
  }
}

function getResolutionPillStyles(resolution: ChallengeResolution | null): string {
  switch (resolution) {
    case 'pending_refund':
      return 'border-amber-200 bg-amber-50 text-amber-700'
    case 'pending_renewal':
      return 'border-sky-200 bg-sky-50 text-[#2580F5]'
    case 'renewed':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700'
    case 'refunded':
      return 'border-purple-200 bg-purple-50 text-purple-700'
    case 'pending':
    default:
      return 'border-emerald-200 bg-emerald-50 text-emerald-700'
  }
}

export function ChallengeStatusBadge({
  pkg,
  evaluation,
  todayYmd,
  showResolutionHint = false,
  compact = false,
  className = ''
}: ChallengeStatusBadgeProps): JSX.Element | null {
  const evalResult = evaluation ?? evaluatePackageChallengeStatus(pkg, todayYmd)
  if (!evalResult) return null

  const label = compact
    ? `${evalResult.statusLabel} · ${evalResult.validSessions}/${evalResult.targetSessions}`
    : formatChallengeBadgeText(evalResult)

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <span
        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11.5px] font-bold leading-none ${getStatusPillStyles(
          evalResult.status
        )}`}
      >
        {label}
      </span>
      {showResolutionHint && evalResult.status === 'passed' && (
        <span
          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-none ${getResolutionPillStyles(
            evalResult.resolution
          )}`}
        >
          {getChallengeResolutionLabel(evalResult.resolution)}
        </span>
      )}
    </span>
  )
}
