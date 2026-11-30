import { useEffect, useState } from 'react'
import {
  Database,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  Lock,
  RotateCcw,
  Save,
  Terminal,
  Upload,
  UserCheck,
  Wifi
} from 'lucide-react'
import {
  DEFAULT_ADS_MAPPING_HINT,
  DEFAULT_CUSTOMER_SEGMENT_HINT,
  DEFAULT_GEMINI_MODEL
} from '@shared/defaults'
import { canViewSensitiveSettings, getRoleDisplayName } from '@shared/rbac'
import type {
  AdMarkerRule,
  AppConfig,
  AuthUserProfile,
  LogEntry,
  ServiceAccountInfo,
  SettingsSnapshot
} from '@shared/types'
import { AdMarkerManager } from '@renderer/components/AdMarkerManager'
import { LogViewerModal } from '@renderer/components/LogDrawer'
import { CredentialsDropzone } from './CredentialsDropzone'

export function SettingsView({
  settings,
  currentUser,
  logs,
  onClearLogs,
  onSaveConfig,
  onSaveAdMarkerRules,
  onCredentialsChanged,
  onClearCredentials,
  onCheckConnection,
  onOpenLogsFolder,
  onOpenUserDataFolder,
  onOpenChangePassword,
  onOpenCsvImport,
  onTestSupabase
}: {
  settings: SettingsSnapshot | null
  currentUser: AuthUserProfile
  logs: LogEntry[]
  onClearLogs: () => void
  onSaveConfig: (config: Partial<AppConfig>) => Promise<void>
  onSaveAdMarkerRules: (rules: AdMarkerRule[]) => Promise<void>
  onCredentialsChanged: (info: ServiceAccountInfo) => void
  onClearCredentials: () => Promise<void>
  onCheckConnection: () => Promise<void>
  onOpenLogsFolder: () => void
  onOpenUserDataFolder: () => void
  onOpenChangePassword: () => void
  onOpenCsvImport: () => void
  onTestSupabase: (url: string, anonKey: string) => Promise<void>
}): JSX.Element {
  const [form, setForm] = useState<AppConfig | null>(settings?.config ?? null)
  const [showMetaToken, setShowMetaToken] = useState(false)
  const [showGeminiKey, setShowGeminiKey] = useState(false)
  const [showSupabaseKey, setShowSupabaseKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [checkingNet, setCheckingNet] = useState(false)
  const [testingSupabase, setTestingSupabase] = useState(false)
  const [logModalOpen, setLogModalOpen] = useState(false)

  const canSeeSensitive = canViewSensitiveSettings(currentUser.role)

  useEffect(() => {
    if (settings?.config) {
      setForm(settings.config)
    }
  }, [settings])

  if (!form || !settings) {
    return (
      <div className="hw-card flex h-full items-center justify-center text-xs text-[#64748B]">
        Đang tải cấu hình hệ thống...
      </div>
    )
  }

  const updateField = <K extends keyof AppConfig>(key: K, value: AppConfig[K]): void => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev))
  }

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    setSaving(true)
    try {
      if (canSeeSensitive) {
        await onSaveConfig(form)
      } else {
        await onSaveConfig({
          theme: form.theme,
          minimizeToTray: form.minimizeToTray
        })
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="flex h-full flex-col gap-3.5 overflow-hidden"
    >
      {/* Floating Top Header Card */}
      <header className="hw-card flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div>
          <h1 className="text-[15px] font-bold text-[#1E293B] dark:text-slate-100">
            {canSeeSensitive ? 'Cài đặt & Kết nối hệ thống' : 'Tùy chọn giao diện & Tài khoản'}
          </h1>
          <p className="text-xs text-[#64748B] dark:text-slate-400">
            {canSeeSensitive
              ? 'Cấu hình Meta Graph API, quy tắc Icon Ads, Gemini AI, Google Sheets, Supabase và tùy chọn vận hành.'
              : 'Quản lý giao diện hiển thị, khay hệ thống và mật khẩu tài khoản của bạn.'}
          </p>
        </div>
        <button type="submit" disabled={saving} className="hw-btn-primary">
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? 'Đang lưu...' : 'Lưu cài đặt'}</span>
        </button>
      </header>

      {/* Scrollable Floating White Section Cards */}
      <div className="flex-1 space-y-4 overflow-y-auto pr-0.5 pb-3">
        <div className="mx-auto max-w-4xl space-y-4">
          {/* Receptionist Notice + Account Card */}
          {!canSeeSensitive && (
            <section className="hw-card p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="hw-section-title text-teal-600 dark:text-teal-400">
                    TÀI KHOẢN ĐANG ĐĂNG NHẬP
                  </span>
                  <h2 className="mt-1 flex items-center gap-2 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                    <UserCheck className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                    <span>{currentUser.fullName}</span>
                    <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[12px] font-bold text-teal-700 dark:bg-teal-950/70 dark:text-teal-300">
                      {getRoleDisplayName(currentUser.role)}
                    </span>
                  </h2>
                  <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                    Email: <span className="font-mono">{currentUser.email}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenChangePassword}
                  className="hw-btn-secondary text-xs"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#1677FF]" />
                  <span>Đổi mật khẩu</span>
                </button>
              </div>

              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-[#64748B] dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  Các cấu hình khóa API bảo mật (Meta Token, Gemini API Key, Google Sheets
                  Service Account, Supabase và Nhập CSV cũ) được ẩn tự động đối với vai trò{' '}
                  <strong>Lễ tân</strong>. Vui lòng liên hệ <strong>Quản lý</strong> nếu cần thay
                  đổi.
                </span>
              </div>
            </section>
          )}

          {/* Admin-only Sensitive Configuration Sections */}
          {canSeeSensitive && (
            <>
              {/* 1. Meta Graph API */}
              <section className="hw-card p-5">
                <span className="hw-section-title text-[#0D6EFD] dark:text-sky-400">
                  KẾT NỐI FANPAGE
                </span>
                <h2 className="mt-1 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  1. Kết nối Meta Fanpage (Graph API v21.0)
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                  Ứng dụng tự động đổi System User Token sang Page Access Token khi quét hội thoại.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      SYSTEM_USER_TOKEN
                    </label>
                    <div className="relative">
                      <input
                        type={showMetaToken ? 'text' : 'password'}
                        value={form.systemUserToken}
                        onChange={(e) => updateField('systemUserToken', e.target.value)}
                        placeholder="EAAG..."
                        className="hw-input pr-9 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowMetaToken((s) => !s)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-[#1677FF] dark:hover:text-slate-200"
                        aria-label="Hiện/ẩn Meta Token"
                      >
                        {showMetaToken ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      PAGE_ID
                    </label>
                    <input
                      type="text"
                      value={form.pageId}
                      onChange={(e) => updateField('pageId', e.target.value)}
                      placeholder="VD: 1048291049281"
                      className="hw-input font-mono text-xs"
                    />
                  </div>
                </div>
              </section>

              {/* 2. Deterministic Ad Icon Mapping */}
              <section className="hw-card p-5">
                <span className="hw-section-title text-[#0D6EFD] dark:text-sky-400">
                  ÁNH XẠ CHÍNH XÁC 100%
                </span>
                <h2 className="mt-1 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  2. Nhận diện nguồn Ads bằng Icon đầu tin nhắn
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                  Ánh xạ trực tiếp Icon mở đầu câu chào tự động (VD: ❤️, 🧡) sang tên bài Ad chính
                  xác trước khi gửi hội thoại sang Gemini AI. Mọi thay đổi quy tắc Icon được lưu tự
                  động.
                </p>

                <div className="mt-4">
                  <AdMarkerManager
                    rules={form.adMarkerRules}
                    onChangeRules={async (nextRules) => {
                      updateField('adMarkerRules', nextRules)
                      await onSaveAdMarkerRules(nextRules)
                    }}
                  />
                </div>
              </section>

              {/* 3. Gemini AI & Fallback Prompt Rules */}
              <section className="hw-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="hw-section-title text-[#0D6EFD] dark:text-sky-400">
                      TRÍ TUỆ NHÂN TẠO
                    </span>
                    <h2 className="mt-1 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                      3. Phân tích AI (Google Gemini &amp; Quy tắc dự phòng)
                    </h2>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                      Trích xuất SĐT, tệp khách, lịch hẹn với nhiệt độ 0.1 và phân loại Nguồn Ads
                      dự phòng cho các hội thoại không gắn Icon.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      updateField('geminiModel', DEFAULT_GEMINI_MODEL)
                      updateField('adsMappingHint', DEFAULT_ADS_MAPPING_HINT)
                      updateField('customerSegmentHint', DEFAULT_CUSTOMER_SEGMENT_HINT)
                    }}
                    className="hw-btn-secondary text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-[#1677FF]" />
                    Khôi phục gợi ý AI mặc định
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      GEMINI_API_KEY
                    </label>
                    <div className="relative">
                      <input
                        type={showGeminiKey ? 'text' : 'password'}
                        value={form.geminiApiKey}
                        onChange={(e) => updateField('geminiApiKey', e.target.value)}
                        placeholder="AIzaSy..."
                        className="hw-input pr-9 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowGeminiKey((s) => !s)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-[#1677FF] dark:hover:text-slate-200"
                        aria-label="Hiện/ẩn Gemini Key"
                      >
                        {showGeminiKey ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      Model Gemini
                    </label>
                    <input
                      type="text"
                      value={form.geminiModel}
                      onChange={(e) => updateField('geminiModel', e.target.value)}
                      placeholder={DEFAULT_GEMINI_MODEL}
                      className="hw-input font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="mt-4 space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      Quy tắc Nguồn Ads dự phòng bằng AI (ADS_MAPPING_HINT — dùng khi tin nhắn
                      không khớp Icon)
                    </label>
                    <textarea
                      rows={4}
                      value={form.adsMappingHint}
                      onChange={(e) => updateField('adsMappingHint', e.target.value)}
                      className="hw-input font-mono text-xs leading-relaxed"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      Quy tắc phân loại Loại tệp khách (CUSTOMER_SEGMENT_HINT)
                    </label>
                    <textarea
                      rows={4}
                      value={form.customerSegmentHint}
                      onChange={(e) => updateField('customerSegmentHint', e.target.value)}
                      className="hw-input font-mono text-xs leading-relaxed"
                    />
                  </div>
                </div>
              </section>

              {/* 4. Google Sheets Export */}
              <section className="hw-card p-5">
                <span className="hw-section-title text-[#0D6EFD] dark:text-sky-400">
                  BÁO CÁO ĐÁM MÂY
                </span>
                <h2 className="mt-1 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                  4. Đồng bộ Google Sheets
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                  Tự động tạo dòng tiêu đề 8 cột chuẩn nếu trang tính trống và nối thêm các dòng
                  được duyệt.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      GOOGLE_SHEET_URL
                    </label>
                    <input
                      type="text"
                      value={form.googleSheetUrl}
                      onChange={(e) => updateField('googleSheetUrl', e.target.value)}
                      placeholder="https://docs.google.com/spreadsheets/d/..."
                      className="hw-input font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      WORKSHEET_NAME (Tên tab)
                    </label>
                    <input
                      type="text"
                      value={form.worksheetName}
                      onChange={(e) => updateField('worksheetName', e.target.value)}
                      placeholder="Leads"
                      className="hw-input text-xs"
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label className="mb-1.5 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                    Service Account (credentials.json)
                  </label>
                  <CredentialsDropzone
                    credentials={settings.credentials}
                    onImportSuccess={onCredentialsChanged}
                    onImportError={() => undefined}
                    onClearCredentials={onClearCredentials}
                  />
                </div>
              </section>

              {/* 5. Supabase Cloud Sync & Legacy CSV Importer */}
              <section className="hw-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="hw-section-title text-[#0D6EFD] dark:text-sky-400">
                      ĐỒNG BỘ THỜI GIAN THỰC
                    </span>
                    <h2 className="mt-1 text-sm font-bold text-[#1E293B] dark:text-slate-100">
                      5. Máy chủ Supabase &amp; Nhập dữ liệu CSV cũ
                    </h2>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                      Đồng bộ Check-in, Hội viên và phân quyền Quản lý / Lễ tân giữa các máy tính.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenCsvImport}
                    className="hw-btn-secondary text-xs"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#1677FF]" />
                    <span>Nhập dữ liệu CSV cũ</span>
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      SUPABASE_URL
                    </label>
                    <input
                      type="url"
                      value={form.supabaseUrl}
                      onChange={(e) => updateField('supabaseUrl', e.target.value)}
                      placeholder="https://xxxxxxxxxxxx.supabase.co"
                      className="hw-input font-mono text-xs"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#1E293B] dark:text-slate-300">
                      SUPABASE_ANON_KEY
                    </label>
                    <div className="relative">
                      <input
                        type={showSupabaseKey ? 'text' : 'password'}
                        value={form.supabaseAnonKey}
                        onChange={(e) => updateField('supabaseAnonKey', e.target.value)}
                        placeholder="eyJhbGci..."
                        className="hw-input pr-9 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSupabaseKey((s) => !s)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-[#1677FF]"
                        aria-label="Hiện/ẩn Supabase Anon Key"
                      >
                        {showSupabaseKey ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    disabled={testingSupabase}
                    onClick={() => {
                      setTestingSupabase(true)
                      void onTestSupabase(form.supabaseUrl, form.supabaseAnonKey).finally(() =>
                        setTestingSupabase(false)
                      )
                    }}
                    className="hw-btn-secondary text-xs"
                  >
                    <Database className="h-3.5 w-3.5 text-[#1677FF]" />
                    <span>{testingSupabase ? 'Đang kiểm tra...' : 'Kiểm tra kết nối Supabase'}</span>
                  </button>
                </div>
              </section>
            </>
          )}

          {/* Desktop Preferences & Diagnostics */}
          <section className="hw-card p-5">
            <span className="hw-section-title text-[#0D6EFD] dark:text-sky-400">
              VẬN HÀNH DESKTOP
            </span>
            <h2 className="mt-1 text-sm font-bold text-[#1E293B] dark:text-slate-100">
              {canSeeSensitive
                ? '6. Tùy chọn Giao diện & Chẩn đoán hệ thống'
                : 'Tùy chọn Giao diện & Vận hành'}
            </h2>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-semibold text-[#1E293B] dark:text-slate-200">
                    Giao diện hiển thị
                  </p>
                  <p className="text-[#64748B] dark:text-slate-400">
                    Mặc định giao diện Sáng (Enterprise Bright); có thể chuyển sang Tối hoặc Theo hệ
                    thống.
                  </p>
                </div>
                <select
                  value={form.theme}
                  onChange={(e) =>
                    updateField('theme', e.target.value as AppConfig['theme'])
                  }
                  className="hw-input w-44 text-xs"
                >
                  <option value="light">Sáng (Enterprise Light)</option>
                  <option value="dark">Tối (Dark)</option>
                  <option value="system">Theo hệ thống Windows</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center justify-between border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
                <div>
                  <p className="font-semibold text-[#1E293B] dark:text-slate-200">
                    Thu nhỏ xuống khay hệ thống (System Tray) khi bấm nút Đóng (X)
                  </p>
                  <p className="text-[#64748B] dark:text-slate-400">
                    Giúp mở lại ứng dụng tức thì từ góc phải thanh Taskbar Windows.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.minimizeToTray}
                  onChange={(e) => updateField('minimizeToTray', e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-[#0D6EFD]"
                />
              </label>

              {canSeeSensitive && (
                <label className="flex cursor-pointer items-center justify-between border-t border-[#EEF2F7] pt-3 dark:border-slate-800">
                  <div>
                    <p className="font-semibold text-[#1E293B] dark:text-slate-200">
                      Bật kiểm tra cập nhật tự động (Auto-Update)
                    </p>
                    <p className="text-[#64748B] dark:text-slate-400">
                      Mặc định tắt cho bản cá nhân cục bộ; chỉ hoạt động khi cấu hình nguồn phát
                      hành.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={form.enableAutoUpdate}
                    onChange={(e) => updateField('enableAutoUpdate', e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 accent-[#0D6EFD]"
                  />
                </label>
              )}
            </div>

            {canSeeSensitive && (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2F7] pt-4 dark:border-slate-800">
                <div className="min-w-0 text-[12.5px] text-[#64748B] select-text dark:text-slate-400">
                  Thư mục dữ liệu cục bộ:{' '}
                  <code className="rounded bg-[#F3F6FA] px-1.5 py-0.5 font-mono text-[#1E293B] dark:bg-slate-800 dark:text-slate-200">
                    {settings.userDataPath}
                  </code>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={checkingNet}
                    onClick={() => {
                      setCheckingNet(true)
                      void onCheckConnection().finally(() => setCheckingNet(false))
                    }}
                    className="hw-btn-secondary text-xs"
                  >
                    <Wifi className="h-3.5 w-3.5 text-[#1677FF]" />
                    {checkingNet ? 'Đang kiểm tra...' : 'Kiểm tra mạng'}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenUserDataFolder}
                    className="hw-btn-secondary text-xs"
                  >
                    <FolderOpen className="h-3.5 w-3.5 text-[#1677FF]" />
                    Mở thư mục AppData
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Compact On-Demand System Logs Utility Card */}
          <section className="hw-card flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EEF5FF] text-[#0D6EFD] dark:bg-sky-950/70 dark:text-sky-400">
                <Terminal className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-bold text-[#1E293B] dark:text-slate-100">
                    Nhật ký hệ thống
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {logs.length} bản ghi
                  </span>
                  {logs.filter((l) => l.level === 'error').length > 0 && (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                      {logs.filter((l) => l.level === 'error').length} lỗi
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                  Xem chi tiết hoạt động nền, đồng bộ Supabase Realtime và lỗi kỹ thuật khi cần chẩn đoán.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setLogModalOpen(true)}
              className="hw-btn-secondary text-xs"
            >
              <Terminal className="h-3.5 w-3.5 text-[#1677FF]" />
              <span>Mở nhật ký hệ thống</span>
            </button>
          </section>
        </div>
      </div>

      <LogViewerModal
        open={logModalOpen}
        logs={logs}
        onClose={() => setLogModalOpen(false)}
        onClearView={onClearLogs}
        onOpenLogsFolder={onOpenLogsFolder}
      />
    </form>
  )
}
