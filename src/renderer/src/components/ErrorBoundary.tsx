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
      <div className="flex h-screen w-screen items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Giao diện gặp sự cố ngoài dự kiến
              </h1>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Dữ liệu cấu hình của bạn vẫn được lưu an toàn.
              </p>
            </div>
          </div>

          <div className="mb-5 rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs text-zinc-700 select-text dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
            {this.state.errorMessage}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button type="button" onClick={this.handleOpenLogs} className="hw-btn-secondary">
              <FolderOpen className="h-4 w-4" />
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
