import { AlertCircle, ArrowRight, CheckCircle2, Info, X } from 'lucide-react'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastItem {
  id: string
  type: 'success' | 'error' | 'info'
  title: string
  description?: string
  action?: ToastAction
}

export function ToastHost({
  toasts,
  onDismiss
}: {
  toasts: ToastItem[]
  onDismiss: (id: string) => void
}): JSX.Element | null {
  if (toasts.length === 0) return null

  return (
    <div className="pointer-events-none fixed right-4 bottom-11 z-50 flex w-84 max-w-sm flex-col gap-2">
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
              ? AlertCircle
              : Info

        const iconStyle =
          toast.type === 'success'
            ? 'text-[#10B981]'
            : toast.type === 'error'
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-[#1677FF] dark:text-sky-400'

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-2xl border border-[#E6ECF5] bg-white p-3.5 shadow-[0_8px_24px_rgba(15,23,42,0.1)] transition-opacity duration-150 dark:border-slate-700 dark:bg-slate-900"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconStyle}`} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-[#1E293B] dark:text-slate-100">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-xs text-[#64748B] select-text dark:text-slate-400">
                  {toast.description}
                </p>
              )}
              {toast.action && (
                <button
                  type="button"
                  onClick={() => {
                    toast.action?.onClick()
                    onDismiss(toast.id)
                  }}
                  className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[#1677FF] px-2.5 py-1 text-[11px] font-bold text-white transition-opacity hover:opacity-90"
                >
                  <span>{toast.action.label}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="rounded-lg p-0.5 text-slate-400 transition-colors duration-150 hover:bg-[#F3F6FA] hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              aria-label="Đóng thông báo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
