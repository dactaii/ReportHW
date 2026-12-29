import { useEffect, useRef, type ReactNode } from 'react'
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react'

/**
 * Clean confirmation dialog replacing native window.confirm().
 * Avoids Chromium/Windows Electron input focus freeze caused by blocking OS modal dialogs.
 */
export function ConfirmActionModal({
  open,
  title,
  description,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  variant = 'danger',
  busy = false,
  onConfirm,
  onCancel
}: {
  open: boolean
  title: string
  description: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'danger' | 'primary'
  busy?: boolean
  onConfirm: () => void | Promise<void>
  onCancel: () => void
}): JSX.Element | null {
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (!open) return

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const focusTimer = window.setTimeout(() => {
      cancelBtnRef.current?.focus()
    }, 0)

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault()
        e.stopPropagation()
        onCancel()
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', onKeyDown, true)
      document.body.style.pointerEvents = ''
      document.body.style.overflow = ''
      const prev = previousFocusRef.current
      previousFocusRef.current = null
      window.requestAnimationFrame(() => {
        document.body.style.pointerEvents = ''
        document.body.style.overflow = ''
        if (prev && prev.isConnected && typeof prev.focus === 'function') {
          prev.focus()
        } else {
          window.focus()
        }
      })
    }
  }, [open, busy, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onCancel()
        }
      }}
    >
      <div className="hw-card w-full max-w-md border border-[#ECEFF5] bg-white p-5 shadow-[0_20px_50px_rgba(15,23,42,0.14)]">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              variant === 'danger'
                ? 'bg-rose-50 text-rose-600'
                : 'bg-[#EFF6FF] text-[#2580F5]'
            }`}
          >
            <AlertTriangle className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3
              id="confirm-action-modal-title"
              className={`text-sm font-bold ${
                variant === 'danger'
                  ? 'text-rose-600'
                  : 'text-[#0F172A]'
              }`}
            >
              {title}
            </h3>
            <div className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-[#475569]">
              {description}
            </div>
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="hw-btn-secondary text-xs disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className={`${variant === 'danger' ? 'hw-btn-danger' : 'hw-btn-primary'} text-xs`}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : variant === 'danger' ? (
              <Trash2 className="h-3.5 w-3.5" />
            ) : null}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
