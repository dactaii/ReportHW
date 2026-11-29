import { useEffect, useState } from 'react'
import {
  Eye,
  EyeOff,
  FolderOpen,
  RotateCcw,
  Save,
  Wifi
} from 'lucide-react'
import {
  DEFAULT_ADS_MAPPING_HINT,
  DEFAULT_CUSTOMER_SEGMENT_HINT,
  DEFAULT_GEMINI_MODEL
} from '@shared/defaults'
import type {
  AdMarkerRule,
  AppConfig,
  ServiceAccountInfo,
  SettingsSnapshot
} from '@shared/types'
import { AdMarkerManager } from '@renderer/components/AdMarkerManager'
import { CredentialsDropzone } from './CredentialsDropzone'

export function SettingsView({
  settings,
  onSaveConfig,
  onSaveAdMarkerRules,
  onCredentialsChanged,
  onClearCredentials,
  onCheckConnection,
  onOpenLogsFolder,
  onOpenUserDataFolder
}: {
  settings: SettingsSnapshot | null
  onSaveConfig: (config: Partial<AppConfig>) => Promise<void>
  onSaveAdMarkerRules: (rules: AdMarkerRule[]) => Promise<void>
  onCredentialsChanged: (info: ServiceAccountInfo) => void
  onClearCredentials: () => Promise<void>
  onCheckConnection: () => Promise<void>
  onOpenLogsFolder: () => void
  onOpenUserDataFolder: () => void
}): JSX.Element {
  const [form, setForm] = useState<AppConfig | null>(settings?.config ?? null)
  const [showMetaToken, setShowMetaToken] = useState(false)
  const [showGeminiKey, setShowGeminiKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [checkingNet, setCheckingNet] = useState(false)

  useEffect(() => {
    if (settings?.config) {
      setForm(settings.config)
    }
  }, [settings])

  if (!form || !settings) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-zinc-500">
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
      await onSaveConfig(form)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex h-full flex-col overflow-hidden">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Cài đặt hệ thống
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Cấu hình kết nối Meta Graph API, Gemini AI, Google Sheets và tùy chọn vận hành cục bộ.
          </p>
        </div>
        <button type="submit" disabled={saving} className="hw-btn-primary">
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? 'Đang lưu...' : 'Lưu cài đặt'}</span>
        </button>
      </header>

      {/* Scrollable Sections */}
      <div className="flex-1 space-y-5 overflow-y-auto p-6">
        <div className="mx-auto max-w-3xl space-y-5">
          {/* 1. Meta Graph API */}
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              1. Kết nối Meta Fanpage (Graph API v21.0)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Ứng dụng tự động đổi System User Token sang Page Access Token khi quét hội thoại.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    aria-label="Hiện/ẩn Meta Token"
                  >
                    {showMetaToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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

          {/* 2. Deterministic Ad Icon Mapping + Gemini AI */}
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                2. Nhận diện nguồn Ads bằng Icon
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Ánh xạ trực tiếp Icon mở đầu câu chào tự động (VD: ❤️, 🧡) sang tên bài Ad chính xác
                trước khi gửi hội thoại sang Gemini AI. Mọi thay đổi quy tắc Icon được lưu tự động.
              </p>
            </div>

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

          {/* 2B. Gemini AI & Fallback Prompt Rules */}
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  3. Phân tích AI (Google Gemini & Quy tắc dự phòng)
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Trích xuất SĐT, tệp khách, lịch hẹn với nhiệt độ 0.1 và phân loại Nguồn Ads dự
                  phòng cho các hội thoại không gắn Icon.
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
                <RotateCcw className="h-3.5 w-3.5" />
                Khôi phục gợi ý AI mặc định
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    aria-label="Hiện/ẩn Gemini Key"
                  >
                    {showGeminiKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Quy tắc Nguồn Ads dự phòng bằng AI (ADS_MAPPING_HINT — dùng khi tin nhắn không khớp Icon)
                </label>
                <textarea
                  rows={4}
                  value={form.adsMappingHint}
                  onChange={(e) => updateField('adsMappingHint', e.target.value)}
                  className="hw-input font-mono text-xs leading-relaxed"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              4. Đồng bộ Google Sheets
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Tự động tạo dòng tiêu đề nếu trang tính trống và nối thêm các dòng được duyệt.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
                <label className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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
              <label className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300">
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

          {/* 5. Desktop Preferences & Diagnostics */}
          <section className="rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              5. Tùy chọn Desktop & Chẩn đoán hệ thống
            </h2>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-zinc-800 dark:text-zinc-200">Giao diện hiển thị</p>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    Tự động đồng bộ theo giao diện Windows hoặc cố định Sáng / Tối.
                  </p>
                </div>
                <select
                  value={form.theme}
                  onChange={(e) =>
                    updateField('theme', e.target.value as AppConfig['theme'])
                  }
                  className="hw-input w-40 text-xs"
                >
                  <option value="system">Theo hệ thống</option>
                  <option value="light">Sáng (Light)</option>
                  <option value="dark">Tối (Dark)</option>
                </select>
              </div>

              <label className="flex cursor-pointer items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <div>
                  <p className="font-medium text-zinc-800 dark:text-zinc-200">
                    Thu nhỏ xuống khay hệ thống (System Tray) khi bấm nút Đóng (X)
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    Giúp mở lại ứng dụng tức thì từ góc phải thanh Taskbar Windows.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.minimizeToTray}
                  onChange={(e) => updateField('minimizeToTray', e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 dark:accent-emerald-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between border-t border-zinc-100 pt-3 dark:border-zinc-800">
                <div>
                  <p className="font-medium text-zinc-800 dark:text-zinc-200">
                    Bật kiểm tra cập nhật tự động (Auto-Update)
                  </p>
                  <p className="text-zinc-500 dark:text-zinc-400">
                    Mặc định tắt cho bản cá nhân cục bộ; chỉ hoạt động khi cấu hình nguồn phát hành.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={form.enableAutoUpdate}
                  onChange={(e) => updateField('enableAutoUpdate', e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 accent-zinc-900 dark:accent-emerald-500"
                />
              </label>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="min-w-0 text-[11px] text-zinc-500 select-text dark:text-zinc-400">
                Thư mục dữ liệu cục bộ: <code className="font-mono">{settings.userDataPath}</code>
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
                  <Wifi className="h-3.5 w-3.5" />
                  {checkingNet ? 'Đang kiểm tra...' : 'Kiểm tra mạng'}
                </button>
                <button
                  type="button"
                  onClick={onOpenLogsFolder}
                  className="hw-btn-secondary text-xs"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Mở thư mục Logs
                </button>
                <button
                  type="button"
                  onClick={onOpenUserDataFolder}
                  className="hw-btn-secondary text-xs"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Mở thư mục AppData
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </form>
  )
}
