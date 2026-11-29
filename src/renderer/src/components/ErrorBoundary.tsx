import React from 'react'
import { AlertTriangle, FolderOpen, RotateCcw } from 'lucide-react'

interface ErrorBoundaryState {
  hasError: boolean
  errorMessage: string
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Lỗi giao diện không xác định.'
    }
  }

  componentDidCatch(error: Error): void {
    console.error('[ErrorBoundary]', error)
  }

  private handleReload = (): void => {
    this.setState({ hasError: false, errorMessage: '' })
    window.location.reload()
  }

  private handleOpenLogs = (): void => {
    void window.hwApi?.openLogsFolder()
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children
    }

    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#F3F6FA] p-6 dark:bg-slate-950">
        <div className="hw-card w-full max-w-md p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-[#1E293B] dark:text-slate-100">
                Giao diện gặp sự cố ngoài dự kiến
              </h1>
              <p className="text-xs text-[#64748B] dark:text-slate-400">
                Dữ liệu cấu hình của bạn vẫn được lưu an toàn.
              </p>
            </div>
          </div>

          <div className="mb-5 rounded-xl border border-[#E6ECF5] bg-[#F8FAFC] p-3 font-mono text-xs text-[#1E293B] select-text dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
            {this.state.errorMessage}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={this.handleOpenLogs} className="hw-btn-secondary">
              <FolderOpen className="h-4 w-4 text-[#1677FF]" />
              Mở thư mục Logs
            </button>
            <button type="button" onClick={this.handleReload} className="hw-btn-primary">
              <RotateCcw className="h-4 w-4" />
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      </div>
    )
  }
}
