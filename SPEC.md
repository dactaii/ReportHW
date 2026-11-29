# HW Manager — Specification (`SPEC.md` · v1.2.1)

**Product:** HW Manager — Personal Kickboxing Gym Operations Desktop App  
**Target Platform:** Windows 10 / 11 (x64), Local-First Personal Application  
**Version:** `1.2.1`  
**Privileges:** Standard User Only (`perMachine: false`, zero UAC elevation, zero Registry hacks, storage strictly in `%AppData%\hw-manager\`)

---

## 1. Scope, UI Architecture & Modules (v1.2.1)

### Enterprise Bright Dashboard Shell (`v1.2.1`)
- **Light-First Bright Enterprise Theme (`theme: 'light'` default, optional Dark/System):**
  - Cool light gray-blue canvas (`#F3F6FA`), crisp floating white cards (`#FFFFFF`, `rounded-2xl`, subtle `#E6ECF5` borders), azure-to-cyan gradient active pills (`#1677FF -> #0EA5E9`), and zero heavy glassmorphism (`<= 150ms` CSS transitions).
- **2-Column Full-Width Workspace + Top Header + Contextual Breadcrumb:**
  1. **Top Navigation Bar (`TopHeader.tsx`):** 9-dot sidebar launcher, HW Manager crest, clean horizontal navigation (`BÁO CÁO ADS`, `CHECK-IN`, `CHI & THU`, `KIỂM KÊ NƯỚC`, `ADMIN ▾` dropdown for *Bảng chấm công* & *Doanh thu*, `CÀI ĐẶT`), online/offline network pill, red-badged Log bell trigger, quick scan trigger (`Ctrl+R`), and `HW` profile avatar.
  2. **Left Sidebar Card (`Sidebar.tsx`):** Collapsible floating white card with 3 flat sections:
     - **CHỨC NĂNG:** `Báo cáo Ads` (Active), `Check-in học viên` (`Soon`), `Học viên & Gói tập` (`Soon`), `Chi và thu` (`Soon`), `Kiểm kê nước` (`Soon`).
     - **QUẢN TRỊ (ADMIN):** `Bảng chấm công` (`Soon`), `Doanh thu` (`Soon`).
     - **HỆ THỐNG:** `Cài đặt & Kết nối` (Active).
  3. **Full-Width Main Workspace (`AdsReportView.tsx`):**
     - Occupies 100% of remaining horizontal width next to the left sidebar for spacious Lead Preview Table review.
     - Compact date-range + UTC+7 preset toolbar with **`Biểu đồ`** (on-demand analytics modal), **`Icon Ads (N)`** (slide-over drawer), and **`Quét báo cáo (Ctrl+R)`** + inline live scan progress bar.
     - **On-Demand Analytics Modal (`AnalyticsCharts.tsx`):** Closed by default; opens via **`Biểu đồ`** button to show concise summary stats + pure SVG open-bottom arc gauge (*Tỷ lệ trạng thái hẹn*) and stacked blue vertical bar chart (*Phân bổ khách theo Nguồn Ads*) with click-to-filter support (`Esc` or outside click closes).
     - **Scannable Lead Table Card (`LeadPreviewTable.tsx`):** Full-height sticky header table, quick filter chips, `Lọc Nguồn Ads` dropdown, `Xuất CSV`, `Đẩy Google Sheets (N)`, right-click context menu, and transcript modal.

### Active Modules
1. **Báo cáo Ads (`ads-report`)**
   - Pre-flight internet reachability check (3s timeout) before any external API job.
   - Exchanges Meta `SYSTEM_USER_TOKEN` + `PAGE_ID` for a Page Access Token via Graph API `v21.0`.
   - Paginates `GET /{page_id}/conversations` (`participants,updated_time,link,labels{name},messages.limit(50){message,from,created_time}`) bounded to user-selected `[startDate, endDate]` in `Asia/Ho_Chi_Minh` (`UTC+7`), stopping early once `updated_time < startDateUtc`.
   - **Deterministic Leading Ad Marker Attribution (`v1.1.0+`):**
     - Inspects chronological messages against enabled `adMarkerRules` (`Icon/Marker -> Ad Name`) using NFC + Variation Selector-16 (`\uFE0F`) + invisible-character normalization and longest-marker-first prefix matching (`startsWith` only).
     - Locks `nguon_ads = match.adName` (`adMatchMethod: 'marker'`) so AI output cannot overwrite it, falling back to Gemini `ADS_MAPPING_HINT` (`adMatchMethod: 'ai'`) when no marker matches.
   - Analyzes each conversation with `@google/genai` (default `gemini-3.5-flash-lite`, `temperature: 0.1`, `responseMimeType: "application/json"`) with 1.5s pacing, exponential backoff retries (`5s`, `10s`, max 3 attempts) on `429` / `503`, `AbortController` cancellation (`Esc`), CSV export (UTF-8 BOM), and one-click Google Sheets push.

2. **Cài đặt & Kết nối (`settings`)**
   - Persists configuration in `%AppData%\hw-manager\config.json` (100% backward-compatible with `v1.0.0` / `v1.1.0` / `v1.2.0`) and Google Service Account credentials in `%AppData%\hw-manager\credentials.json`.

### Locked Placeholders (`Coming Soon · v1.3+`)
3. **Check-in học viên (`checkin-schedule`)**
4. **Học viên & Gói tập (`members-packages`)**
5. **Chi và thu (`finance-ledger`)**
6. **Kiểm kê nước (`water-inventory`)**
7. **Bảng chấm công (`admin-attendance`)** — *Dành riêng cho Admin*
8. **Doanh thu (`admin-revenue`)** — *Dành riêng cho Admin*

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
│   │   ├── types.ts                   # Shared DTOs, ModuleId union, AdMarkerRule, IPC contracts
│   │   ├── defaults.ts                # Light-first default config, quick emoji palette, hints
│   │   ├── ad-marker.ts               # Pure Unicode/VS16 marker normalization & prefix matcher
│   │   └── kpi.ts                     # KPI summary, SVG chart aggregators & filters
│   ├── main/
│   │   ├── index.ts                   # Electron Main entry, BrowserWindow, Tray, global handlers
│   │   ├── ipc.ts                     # IPC handlers + AbortController lifecycle + log streaming
│   │   ├── updater.ts                 # Toggleable electron-updater scaffold
│   │   └── core/                      # Untouched core pipeline, Meta, Gemini, Sheets, Config, Logs
│   ├── preload/                       # Strict contextBridge API (untouched)
│   └── renderer/src/
│       ├── App.tsx                    # 2-column full-width shell, breadcrumb, hotkeys
│       ├── components/
│       │   ├── TopHeader.tsx          # Enterprise top navigation bar w/ Admin dropdown & bell
│       │   ├── Sidebar.tsx            # Flat grouped left navigation card (Chức năng / Admin / Hệ thống)
│       │   ├── AdMarkerManager.tsx    # Reusable CRUD + 1-click emoji picker + live quick-test box
│       │   ├── ErrorBoundary.tsx      # Crash recovery boundary
│       │   ├── ToastHost.tsx          # Toast notifications
│       │   └── LogDrawer.tsx          # Collapsible live operational log drawer
│       └── modules/
│           ├── ads-report/            # AdsReportView (on-demand Biểu đồ modal + Icon Ads drawer) + AnalyticsCharts + LeadPreviewTable
│           ├── settings/              # SettingsView + CredentialsDropzone
│           └── coming-soon/           # Tailored ComingSoonView for all 6 upcoming modules
└── tests/
    ├── ad-marker-matcher.test.ts      # VS16 normalization, prefix safety, compound priority, duplicates
    ├── date-and-meta.test.ts          # UTC+7 boundaries, limit(50) & pagination stop condition
    ├── gemini-analyzer.test.ts        # 503/429 backoff, malformed JSON fallback, 20-word cap
    ├── config-and-logger.test.ts      # Vietnamese paths, v1.0.0 migration, EBUSY lock, log rotation
    ├── kpi-and-ui-logic.test.ts       # KPI metrics, SVG chart aggregators & UTC+7 presets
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
