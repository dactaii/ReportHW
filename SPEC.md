# HW Manager — Specification (`SPEC.md` · v1.1.0)

**Product:** HW Manager — Personal Kickboxing Gym Operations Desktop App  
**Target Platform:** Windows 10 / 11 (x64), Local-First Personal Application  
**Version:** `1.1.0`  
**Privileges:** Standard User Only (`perMachine: false`, zero UAC elevation, zero Registry hacks, storage strictly in `%AppData%\hw-manager\`)

---

## 1. Scope & Modules (v1.1.0)

### Active Modules
1. **Báo cáo Ads Messenger (`ads-report`)**
   - Pre-flight internet reachability check (3s timeout) before any external API job.
   - Exchanges Meta `SYSTEM_USER_TOKEN` + `PAGE_ID` for a Page Access Token via Graph API `v21.0`.
   - Paginates `GET /{page_id}/conversations` (`participants,updated_time,link,labels{name},messages.limit(50){message,from,created_time}`) bounded to user-selected `[startDate, endDate]` in `Asia/Ho_Chi_Minh` (`UTC+7`), stopping early once `updated_time < startDateUtc`.
   - **Deterministic Leading Ad Marker Attribution (`v1.1.0`):**
     - Before invoking Gemini, inspects chronological messages (oldest to newest) against enabled `adMarkerRules` (`Icon/Marker -> Ad Name`) using NFC + Variation Selector-16 (`\uFE0F`) + invisible-character normalization and longest-marker-first prefix matching (`startsWith` only, preventing middle/end false positives).
     - Locks `nguon_ads = match.adName` (`adMatchMethod: 'marker'`) so AI output cannot overwrite it, while passing the matched Ad name as read-only context to Gemini.
     - Falls back to Gemini `ADS_MAPPING_HINT` (`adMatchMethod: 'ai'`) when no marker matches.
   - Analyzes each conversation with `@google/genai` (default `gemini-3.5-flash-lite`, `temperature: 0.1`, `responseMimeType: "application/json"`) to extract `nguon_ads`, `loai_tep_khach`, `so_dien_thoai`, `da_hen_den` (`"Đã hẹn đến tập"` | `"Đang cân nhắc"` | `"Chưa hẹn"`), `chi_tiet_lich_hen`, and `tom_tat` (max 20 Vietnamese words).
   - Enforces 1.5s inter-request pacing, exponential backoff retries (`5s`, `10s`, max 3 attempts) on `429` / `503 UNAVAILABLE`, `AbortController` cancellation, and graceful mid-run error isolation (preserving already-analyzed rows).
   - Top bar quick **Icon Ads (N)** slide-over drawer, KPI Summary Strip, quick filter chips (*Tất cả*, *Đã hẹn*, *Có SĐT*), **Lọc Nguồn Ads** dropdown, icon-badged preview table, CSV export (UTF-8 BOM), and one-click Google Sheets push (`USER_ENTERED`, auto-header initialization).

2. **Cài đặt hệ thống (`settings`)**
   - Persists configuration in `%AppData%\hw-manager\config.json` (backward-compatible with `v1.0.0` configs) and Google Service Account credentials in `%AppData%\hw-manager\credentials.json`.
   - Configurable fields:
     - Meta: `SYSTEM_USER_TOKEN`, `PAGE_ID`
     - Ad Marker Rules (`v1.1.0`): `adMarkerRules` CRUD with 1-click emoji palette (`❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 🩷 🩵 🩶 🔥 ⭐ 🎯`), normalized duplicate guard, and live greeting quick-test box
     - Gemini AI: `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), fallback `ADS_MAPPING_HINT`, `CUSTOMER_SEGMENT_HINT`
     - Google Sheets: `GOOGLE_SHEET_URL`, `WORKSHEET_NAME`, drag-and-drop `credentials.json` importer
     - Desktop preferences: Theme (`system` | `light` | `dark`), Minimize to System Tray (`minimizeToTray`), Auto-update toggle (`enableAutoUpdate`)

### Locked Placeholders (`Coming Soon`)
3. **Check-in & Lịch HLV (`checkin-schedule`)** — Locked preview shell (`v1.2+`).
4. **Hội viên & Gói tập (`members-packages`)** — Locked preview shell (`v1.2+`).

---

## 2. Directory Blueprint

```text
ReportHW/
├── .github/workflows/release.yml      # Lint + Vitest + Windows x64 build on v*.*.* tags
├── build/                             # Generated icon.ico & icon.png
├── scripts/
│   ├── generate-icon.mjs              # Deterministic icon generator
│   └── after-sign.cjs                 # Windows Code Signing hook (unsigned fallback)
├── src/
│   ├── shared/
│   │   ├── types.ts                   # Shared DTOs, AdMarkerRule, AppConfig, IPC contracts
│   │   ├── defaults.ts                # Default config, quick emoji palette, default hints
│   │   ├── ad-marker.ts               # Pure Unicode/VS16 marker normalization & prefix matcher
│   │   └── kpi.ts                     # KPI summary, Ads source options & row filtering
│   ├── main/
│   │   ├── index.ts                   # Electron Main entry, BrowserWindow, Tray, global handlers
│   │   ├── ipc.ts                     # IPC handlers + AbortController lifecycle + log streaming
│   │   ├── updater.ts                 # Toggleable electron-updater scaffold
│   │   └── core/
│   │       ├── ad-marker-matcher.ts   # Core deterministic Ad marker matching module
│   │       ├── logger.ts              # Rolling file logger (5MB x 3 files) + secret masking
│   │       ├── network.ts             # 3s timeout connectivity checker
│   │       ├── config-store.ts        # Atomic UTF-8 config & credentials store (v1.0.0 compatible)
│   │       ├── date-range.ts          # Asia/Ho_Chi_Minh (UTC+7) bounds & formatting helpers
│   │       ├── meta-client.ts         # Graph API v21.0 client (messages.limit(50)) & transcripts
│   │       ├── gemini-analyzer.ts     # @google/genai extractor with locked pre-matched Ad support
│   │       ├── sheets-exporter.ts     # googleapis Sheets v4 auto-header & row append + CSV
│   │       └── report-pipeline.ts     # Orchestrates precheck -> Meta -> Marker Match -> Gemini
│   ├── preload/
│   │   ├── index.ts                   # Strict contextBridge API
│   │   └── index.d.ts                 # Window.hwApi declarations
│   └── renderer/src/
│       ├── App.tsx                    # App shell, hotkeys (Ctrl+R, Ctrl+,, Esc), offline banner
│       ├── components/
│       │   ├── AdMarkerManager.tsx    # Reusable CRUD + 1-click emoji picker + live quick-test box
│       │   ├── Sidebar.tsx            # Collapsible navigation + Coming Soon badges
│       │   ├── ErrorBoundary.tsx      # Crash recovery boundary
│       │   ├── ToastHost.tsx          # Toast notifications
│       │   └── LogDrawer.tsx          # Collapsible live operational log drawer
│       └── modules/
│           ├── ads-report/            # AdsReportView (with Icon Ads drawer & filter) + LeadPreviewTable
│           ├── settings/              # SettingsView + CredentialsDropzone
│           └── coming-soon/           # ComingSoonView
└── tests/
    ├── ad-marker-matcher.test.ts      # VS16 normalization, prefix safety, compound priority, duplicates
    ├── date-and-meta.test.ts          # UTC+7 boundaries, limit(50) & pagination stop condition
    ├── gemini-analyzer.test.ts        # 503/429 backoff, malformed JSON fallback, 20-word cap
    ├── config-and-logger.test.ts      # Vietnamese paths, v1.0.0 migration, EBUSY lock, log rotation
    ├── kpi-and-ui-logic.test.ts       # KPI cards, Ads source filter & UTC+7 presets
    └── pipeline-and-sheets.test.ts    # Marker lock vs AI fallback, offline/cancel, 8-col Sheets/CSV
```

---

## 3. Export Contract (Unchanged 8-Column Compatibility)
1. `Thời gian tương tác` (`DD/MM/YYYY HH:mm` in `UTC+7`)
2. `Tên khách hàng`
3. `Số điện thoại`
4. `Nguồn Ads` (Clean `adName` from matched icon rule, or AI fallback)
5. `Loại tệp khách`
6. `Trạng thái hẹn` (`Đã hẹn đến tập` | `Đang cân nhắc` | `Chưa hẹn`)
7. `Chi tiết lịch hẹn`
8. `Tóm tắt AI` (<= 20 Vietnamese words)
