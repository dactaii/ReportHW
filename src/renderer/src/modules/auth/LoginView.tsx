import { useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Server,
  ShieldCheck
} from 'lucide-react'
import type { AuthSessionState } from '@shared/types'
import hwLogoIcon from '@renderer/assets/icon.png'

export function LoginView({
  initialSupabaseUrl,
  initialSupabaseAnonKey,
  isConfigured,
  appVersion,
  onLoginSuccess,
  onSupabaseConfigured
}: {
  initialSupabaseUrl: string
  initialSupabaseAnonKey: string
  isConfigured: boolean
  appVersion: string
  onLoginSuccess: (session: AuthSessionState) => void
  onSupabaseConfigured: (url: string, anonKey: string) => Promise<void>
}): JSX.Element {
  const [showSetup, setShowSetup] = useState(!isConfigured)

  // Login form state
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loggingIn, setLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)

  // Supabase config state
  const [supabaseUrl, setSupabaseUrl] = useState(initialSupabaseUrl)
  const [supabaseAnonKey, setSupabaseAnonKey] = useState(initialSupabaseAnonKey)
  const [showAnonKey, setShowAnonKey] = useState(false)
  const [testingServer, setTestingServer] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [serverSuccess, setServerSuccess] = useState<string | null>(null)

  const handleLogin = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setLoginError(null)
    if (!email.trim() || !password) {
      setLoginError('Vui lòng nhập đầy đủ Email và Mật khẩu.')
      return
    }
    setLoggingIn(true)
    try {
      const res = await window.hwApi.signIn(email.trim(), password)
      if (!res.success || !res.session) {
        setLoginError(res.errorMessage ?? 'Đăng nhập thất bại. Vui lòng thử lại.')
        return
      }
      onLoginSuccess(res.session)
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoggingIn(false)
    }
  }

  const handleSaveServer = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setServerError(null)
    setServerSuccess(null)
    setTestingServer(true)
    try {
      const testRes = await window.hwApi.testSupabaseConnection(supabaseUrl, supabaseAnonKey)
      if (!testRes.success) {
        setServerError(testRes.errorMessage ?? 'Không thể kết nối tới Supabase.')
        return
      }
      await onSupabaseConfigured(supabaseUrl.trim(), supabaseAnonKey.trim())
      setServerSuccess('Kết nối máy chủ Supabase thành công! Bạn có thể đăng nhập ngay.')
      setTimeout(() => {
        setShowSetup(false)
      }, 600)
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err))
    } finally {
      setTestingServer(false)
    }
  }

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-[#F3F6FA] p-4 text-[#1E293B] dark:bg-slate-950 dark:text-slate-100">
      <div className="hw-card w-full max-w-[440px] overflow-hidden p-7">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-slate-200/90 bg-[#0B0F14] shadow-[0_8px_22px_rgba(15,23,42,0.22)] dark:border-slate-700/80 dark:shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
            <img
              src={hwLogoIcon}
              alt="Happy Warriors"
              className="h-full w-full object-cover"
              draggable={false}
            />
          </div>
          <div className="mt-3 flex items-baseline gap-1">
            <span className="text-xl font-extrabold tracking-tight text-[#0D6EFD] dark:text-sky-400">
              HW
            </span>
            <span className="text-xl font-extrabold tracking-tight text-[#F59E0B]">Manager</span>
          </div>
          <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
            Hệ thống quản lý vận hành Happy Warriors · Kickboxing &amp; Operations
          </p>
        </div>

        {/* Inline Supabase Server Setup Form */}
        {showSetup ? (
          <form onSubmit={(e) => void handleSaveServer(e)} className="mt-6 space-y-4">
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/70 px-3.5 py-2.5 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200">
              <div className="flex items-center gap-1.5 font-semibold">
                <Database className="h-3.5 w-3.5 text-[#0D6EFD] dark:text-sky-400" />
                <span>Cấu hình máy chủ Supabase</span>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-sky-800/90 dark:text-sky-300/90">
                Nhập <strong>Project URL</strong> và <strong>Anon Key</strong> từ Supabase Project
                Settings → API (xem file <code>SUPABASE_SETUP.md</code>).
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                Supabase Project URL
              </label>
              <input
                type="url"
                required
                value={supabaseUrl}
                onChange={(e) => setSupabaseUrl(e.target.value)}
                placeholder="https://xxxxxxxxxxxx.supabase.co"
                className="hw-input font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                Supabase Anon Public Key
              </label>
              <div className="relative">
                <input
                  type={showAnonKey ? 'text' : 'password'}
                  required
                  value={supabaseAnonKey}
                  onChange={(e) => setSupabaseAnonKey(e.target.value)}
                  placeholder="sb_publishable_... hoặc eyJhbGciOi..."
                  className="hw-input pr-9 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowAnonKey((s) => !s)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-[#1677FF]"
                  aria-label="Hiện/ẩn Anon Key"
                >
                  {showAnonKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {serverError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            {serverSuccess && (
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{serverSuccess}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              {isConfigured && (
                <button
                  type="button"
                  onClick={() => setShowSetup(false)}
                  className="hw-btn-secondary flex-1 py-2 text-xs"
                >
                  Quay lại đăng nhập
                </button>
              )}
              <button
                type="submit"
                disabled={testingServer}
                className="hw-btn-primary flex-1 py-2 text-xs"
              >
                {testingServer ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang kiểm tra...</span>
                  </>
                ) : (
                  <>
                    <Server className="h-3.5 w-3.5" />
                    <span>Kiểm tra &amp; Lưu cấu hình</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* Standard Login Form */
          <form onSubmit={(e) => void handleLogin(e)} className="mt-6 space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                Email đăng nhập
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  autoFocus
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@hwgym.vn hoặc letan@hwgym.vn"
                  className="hw-input pl-9 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="hw-input pr-9 pl-9 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-[#1677FF]"
                  aria-label="Hiện/ẩn mật khẩu"
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {loginError && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="hw-btn-primary w-full py-2.5 text-[13px]"
            >
              {loggingIn ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Đang xác thực...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" />
                  <span>Đăng nhập hệ thống</span>
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-2 text-[12.5px] text-[#64748B] dark:text-slate-400">
              <span>Phiên đăng nhập được mã hóa tự động</span>
              <button
                type="button"
                onClick={() => {
                  setServerError(null)
                  setServerSuccess(null)
                  setShowSetup(true)
                }}
                className="font-medium text-[#0D6EFD] hover:underline dark:text-sky-400"
              >
                Cấu hình máy chủ Supabase
              </button>
            </div>
          </form>
        )}

        <div className="mt-6 border-t border-[#EEF2F7] pt-3 text-center text-[12px] text-slate-400 dark:border-slate-800 dark:text-slate-500">
          HW Manager Desktop v{appVersion} · Bảo mật phân quyền Quản lý &amp; Lễ tân
        </div>
      </div>
    </div>
  )
}
