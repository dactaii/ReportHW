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
      return 'border-emerald-700/70 bg-emerald-950/70 text-emerald-300'
    case 'failed':
      return 'border-rose-700/70 bg-rose-950/70 text-rose-300'
    case 'in_progress':
      return 'border-amber-700/70 bg-amber-950/70 text-amber-300'
  }
}

function getResolutionPillStyles(resolution: ChallengeResolution | null): string {
  switch (resolution) {
    case 'pending_refund':
      return 'border-amber-700/70 bg-amber-950/60 text-amber-300'
    case 'pending_renewal':
      return 'border-sky-700/70 bg-sky-950/60 text-sky-300'
    case 'renewed':
      return 'border-emerald-800/70 bg-emerald-950/50 text-emerald-400'
    case 'refunded':
      return 'border-purple-700/70 bg-purple-950/60 text-purple-300'
    case 'pending':
    default:
      return 'border-emerald-600/70 bg-emerald-900/40 text-emerald-200'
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
