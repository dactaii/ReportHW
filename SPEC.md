# HW Manager — MVP v1.0.0 Specification (`SPEC.md`)

**Product:** HW Manager — Personal Kickboxing Gym Operations Desktop App  
**Target Platform:** Windows 10 / 11 (x64), Local-First Personal Application  
**Version:** `1.0.0`  
**Privileges:** Standard User Only (`perMachine: false`, zero UAC elevation, zero Registry hacks, storage strictly in `%AppData%\hw-manager\`)

---

## 1. Scope & Modules (MVP v1.0.0)

### Active Modules
1. **Báo cáo Ads Messenger (`ads-report`)**
   - Pre-flight internet reachability check (3s timeout) before any external API job.
   - Exchanges Meta `SYSTEM_USER_TOKEN` + `PAGE_ID` for a Page Access Token via Graph API `v21.0`.
   - Paginates `GET /{page_id}/conversations` (`participants,updated_time,link,labels{name},messages.limit(30){message,from,created_time}`) bounded to user-selected `[startDate, endDate]` in `Asia/Ho_Chi_Minh` (`UTC+7`), stopping early once `updated_time < startDateUtc`.
   - Builds chronological customer-vs-page transcripts and analyzes each conversation with `@google/genai` (default `gemini-3.5-flash-lite`, `temperature: 0.1`, `responseMimeType: "application/json"`).
   - Extracts 6 structured fields:
     - `nguon_ads`: string
     - `loai_tep_khach`: string
     - `so_dien_thoai`: string
     - `da_hen_den`: `"Đã hẹn đến tập"` | `"Đang cân nhắc"` | `"Chưa hẹn"`
     - `chi_tiet_lich_hen`: string
     - `tom_tat`: string (max 20 Vietnamese words)
   - Enforces 1.5s inter-request pacing, exponential backoff retries (`5s`, `10s`, max 3 attempts) on `429` / `503 UNAVAILABLE` / transient errors, `AbortController` cancellation, and graceful mid-run error isolation (preserving already-analyzed rows).
   - Displays KPI Summary Strip (*Tổng hội thoại*, *Có SĐT*, *Đã hẹn đến tập*, *Nguồn Ads nhiều nhất*), instant search, quick filter chips (*Tất cả*, *Đã hẹn*, *Có SĐT*), right-click row context menu, live collapsible log drawer, CSV export (UTF-8 BOM for Excel), and one-click Google Sheets push (`USER_ENTERED`, auto-header initialization).

2. **Cài đặt hệ thống (`settings`)**
   - Persists configuration in `%AppData%\hw-manager\config.json` and Google Service Account credentials in `%AppData%\hw-manager\credentials.json`.
   - Configurable fields:
     - Meta: `SYSTEM_USER_TOKEN`, `PAGE_ID`
     - Gemini AI: `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `ADS_MAPPING_HINT`, `CUSTOMER_SEGMENT_HINT`
     - Google Sheets: `GOOGLE_SHEET_URL`, `WORKSHEET_NAME`, drag-and-drop `credentials.json` importer with JSON schema validation (Unicode/Vietnamese path safe)
     - Desktop preferences: Theme (`system` | `light` | `dark`), Minimize to System Tray (`minimizeToTray`), Auto-update toggle (`enableAutoUpdate`, disabled by default)
   - Troubleshooting utilities: Connection check, Open Logs Folder (`%AppData%\hw-manager\logs\`), Open AppData Folder.

### Locked Placeholders (`Coming Soon`)
3. **Check-in & Lịch HLV (`checkin-schedule`)** — Locked preview shell with roadmap summary.
4. **Hội viên & Gói tập (`members-packages`)** — Locked preview shell with roadmap summary.

---

## 2. Directory Blueprint

```text
ReportHW/
├── .github/
│   └── workflows/
│       └── release.yml                # Lint + Vitest + Windows x64 build on v*.*.* tags
├── build/
│   └── icon.ico                       # Application & NSIS/Portable icon asset
├── scripts/
│   └── generate-icon.mjs              # Deterministic icon generator for Windows packaging
├── src/
│   ├── shared/
│   │   ├── types.ts                   # Shared DTOs, config schema, IPC contracts, lead models
│   │   └── defaults.ts                # Default config, default AI prompt hints, constants
│   ├── main/
│   │   ├── index.ts                   # Electron Main entry, BrowserWindow, Tray, global error handlers
│   │   ├── ipc.ts                     # IPC handlers + AbortController job lifecycle + log/progress streaming
│   │   ├── updater.ts                 # Toggleable electron-updater scaffold (off by default)
│   │   └── core/                      # Pure Node/TS business logic (zero Electron UI coupling)
│   │       ├── logger.ts              # Rolling file logger (5MB x 3 files) + secret masking
│   │       ├── network.ts             # 3s timeout connectivity checker
│   │       ├── config-store.ts        # Atomic UTF-8 config & credentials.json store (Unicode path safe)
│   │       ├── date-range.ts          # Asia/Ho_Chi_Minh (UTC+7) bounds & formatting helpers
│   │       ├── meta-client.ts         # Graph API v21.0 token exchange, pagination & transcript builder
│   │       ├── gemini-analyzer.ts     # @google/genai JSON extractor, 1.5s pacing, 5s/10s retry & fallback
│   │       ├── sheets-exporter.ts     # googleapis Sheets v4 auto-header & row append + CSV formatter
│   │       └── report-pipeline.ts     # Orchestrates precheck -> Meta -> Gemini with partial preservation
│   ├── preload/
│   │   ├── index.ts                   # Strict contextBridge API (contextIsolation: true, nodeIntegration: false)
│   │   └── index.d.ts                 # Window.hwApi TypeScript declarations
│   └── renderer/
│       ├── index.html                 # Entry HTML (CSP locked down, Vietnamese locale)
│       └── src/
│           ├── main.tsx               # React root with ErrorBoundary
│           ├── App.tsx                # App shell, hotkeys (Ctrl+R, Ctrl+,, Esc), offline banner, toasts
│           ├── styles/
│           │   └── globals.css        # Tailwind CSS + crisp light/dark surface variables (<=150ms transitions)
│           ├── components/
│           │   ├── Sidebar.tsx        # Collapsible Linear/Notion-style navigation + Coming Soon badges
│           │   ├── ErrorBoundary.tsx  # Human-readable crash recovery boundary
│           │   ├── ToastHost.tsx      # Lightweight non-intrusive toast notifications
│           │   └── LogDrawer.tsx      # Collapsible real-time operational log drawer
│           └── modules/
│               ├── ads-report/
│               │   ├── AdsReportView.tsx      # Top bar, KPI strip, filters, progress bar, onboarding empty state
│               │   ├── LeadPreviewTable.tsx   # Sticky table, status/pill badges, search, right-click context menu
│               │   └── kpi.ts                 # Pure KPI & filtering helpers
│               ├── settings/
│               │   ├── SettingsView.tsx       # Token/Sheet/Prompt forms, credentials dropzone, tray/theme toggles
│               │   └── CredentialsDropzone.tsx# Drag & drop JSON validator
│               └── coming-soon/
│                   └── ComingSoonView.tsx     # Clean locked module preview card
├── tests/
│   ├── date-range.test.ts             # UTC+7 boundaries & pagination cutoff tests
│   ├── meta-client.test.ts            # Pagination stop condition & chronological transcript assembly
│   ├── gemini-analyzer.test.ts        # 503/429 backoff (5s, 10s), malformed JSON fallback, AbortSignal
│   ├── config-store.test.ts           # Vietnamese paths, credentials validation, EBUSY/EPERM locked file handling
│   ├── logger.test.ts                 # Token masking & 5MB x 3 rolling rotation
│   └── report-pipeline.test.ts        # Offline pre-check, mid-run disconnect & partial preservation
├── SPEC.md
├── QA_CHECKLIST.md
├── electron.vite.config.ts
├── electron-builder.yml
├── vitest.config.ts
├── tailwind.config.js
├── postcss.config.js
├── tsconfig.json
├── tsconfig.node.json
├── tsconfig.web.json
└── package.json
```

---

## 3. Data & Export Contracts

### Google Sheets Export Columns (`USER_ENTERED`)
1. `Thời gian tương tác` (`DD/MM/YYYY HH:mm` in `UTC+7`)
2. `Tên khách hàng`
3. `Số điện thoại`
4. `Nguồn Ads`
5. `Loại tệp khách`
6. `Trạng thái hẹn` (`Đã hẹn đến tập` | `Đang cân nhắc` | `Chưa hẹn`)
7. `Chi tiết lịch hẹn`
8. `Tóm tắt AI` (<= 20 Vietnamese words)

### Security & Reliability Invariants
- **Context Isolation:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: false` only as required by preload bridge while exposing strictly typed IPC wrappers.
- **Secret Hygiene:** Sensitive values (`SYSTEM_USER_TOKEN`, `GEMINI_API_KEY`, `private_key`, Page Access Tokens) are redacted by `logger.ts` before hitting disk or IPC log streams.
- **Fault Tolerance:** Mid-batch network failures or user `Esc` / **Hủy** preserve every row already analyzed in memory and return them cleanly to the preview table.
