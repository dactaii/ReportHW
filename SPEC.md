# HW Manager — Specification (`SPEC.md` · v1.2.0)

**Product:** HW Manager — Personal Kickboxing Gym Operations Desktop App  
**Target Platform:** Windows 10 / 11 (x64), Local-First Personal Application  
**Version:** `1.2.0`  
**Privileges:** Standard User Only (`perMachine: false`, zero UAC elevation, zero Registry hacks, storage strictly in `%AppData%\hw-manager\`)

---

## 1. Scope, UI Architecture & Modules (v1.2.0)

### Enterprise Bright Dashboard Shell (`v1.2.0`)
- **Light-First Bright Enterprise Theme (`theme: 'light'` default, optional Dark/System):**
  - Cool light gray-blue canvas (`#F3F6FA`), crisp floating white cards (`#FFFFFF`, `rounded-2xl`, subtle `#E6ECF5` borders), azure-to-cyan gradient active pills (`#1677FF -> #0EA5E9`), and zero heavy glassmorphism (`<= 150ms` CSS transitions).
- **3-Column Dashboard + Top Header + Contextual Breadcrumb:**
  1. **Top Navigation Bar (`TopHeader.tsx`):** 9-dot sidebar launcher, HW Manager crest, horizontal uppercase module tabs (`BÁO CÁO ADS`, `ICON ADS`, `CHECK-IN & LỊCH`, `HỌC VIÊN`, `CÀI ĐẶT`), online/offline network pill, red-badged Log bell trigger, quick scan trigger (`Ctrl+R`), and `HW` profile avatar.
  2. **Left Sidebar Card (`Sidebar.tsx`):** Collapsible grouped enterprise navigation (`CHUNG`, `QUẢN LÝ PHÒNG TẬP`, `HỆ THỐNG`) with active blue gradient pill.
  3. **Main Center Workspace (`AdsReportView.tsx`):**
     - Compact date-range + UTC+7 preset toolbar + inline live scan progress bar.
     - **6 Vibrant Solid KPI Stat Cards** (Teal `#12B5B0` *Tổng hội thoại*, Amber `#FFA000` *Có số điện thoại*, Magenta `#F50087` *Đã hẹn đến tập*, Coral `#F15A24` *Đang cân nhắc*, Royal Blue `#0B5ED7` *Khớp qua Icon Ads*, Slate `#6C757D` *Chưa hẹn / Tự nhiên*) with 1-click quick table filtering.
     - **Pure Lightweight SVG Analytics Row (`AnalyticsCharts.tsx`):** Open-bottom arc gauge (*Tỷ lệ trạng thái hẹn*) and stacked blue vertical bar chart (*Phân bổ khách theo Nguồn Ads* with hover tooltips & click-to-filter).
     - **Scannable Lead Table Card (`LeadPreviewTable.tsx`):** Sticky header, quick filter chips, `Lọc Nguồn Ads` dropdown, row highlight sync, right-click context menu, and transcript modal.
  4. **Right Contextual Panel (`RightLeadPanel.tsx`):** Collapsible Fanpage/Gym organization card + `KHÁCH HÀNG` quick list with `+ Xuất dữ liệu` popover (*Đẩy lên Google Sheets*, *Xuất file CSV*, *Quản lý Icon Ads*), Vietnamese initials avatars with booking status dots, and `Xem tất cả` reset/scroll link.

### Active Modules
1. **Báo cáo Ads Messenger (`ads-report`)**
   - Pre-flight internet reachability check (3s timeout) before any external API job.
   - Exchanges Meta `SYSTEM_USER_TOKEN` + `PAGE_ID` for a Page Access Token via Graph API `v21.0`.
   - Paginates `GET /{page_id}/conversations` (`participants,updated_time,link,labels{name},messages.limit(50){message,from,created_time}`) bounded to user-selected `[startDate, endDate]` in `Asia/Ho_Chi_Minh` (`UTC+7`), stopping early once `updated_time < startDateUtc`.
   - **Deterministic Leading Ad Marker Attribution (`v1.1.0+`):**
     - Inspects chronological messages against enabled `adMarkerRules` (`Icon/Marker -> Ad Name`) using NFC + Variation Selector-16 (`\uFE0F`) + invisible-character normalization and longest-marker-first prefix matching (`startsWith` only).
     - Locks `nguon_ads = match.adName` (`adMatchMethod: 'marker'`) so AI output cannot overwrite it, falling back to Gemini `ADS_MAPPING_HINT` (`adMatchMethod: 'ai'`) when no marker matches.
   - Analyzes each conversation with `@google/genai` (default `gemini-3.5-flash-lite`, `temperature: 0.1`, `responseMimeType: "application/json"`) with 1.5s pacing, exponential backoff retries (`5s`, `10s`, max 3 attempts) on `429` / `503`, `AbortController` cancellation (`Esc`), CSV export (UTF-8 BOM), and one-click Google Sheets push.

2. **Cài đặt hệ thống (`settings`)**
   - Persists configuration in `%AppData%\hw-manager\config.json` (100% backward-compatible with `v1.0.0` and `v1.1.0`) and Google Service Account credentials in `%AppData%\hw-manager\credentials.json`.

### Locked Placeholders (`Coming Soon`)
3. **Check-in & Lịch Coach (`checkin-schedule`)** — Locked preview shell (`v1.3+`).
4. **Học viên & Gói tập (`members-packages`)** — Locked preview shell (`v1.3+`).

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
│   │   ├── defaults.ts                # Light-first default config, quick emoji palette, hints
│   │   ├── ad-marker.ts               # Pure Unicode/VS16 marker normalization & prefix matcher
│   │   └── kpi.ts                     # 6-KPI summary, SVG chart aggregators, initials & filters
│   ├── main/
│   │   ├── index.ts                   # Electron Main entry, BrowserWindow, Tray, global handlers
│   │   ├── ipc.ts                     # IPC handlers + AbortController lifecycle + log streaming
│   │   ├── updater.ts                 # Toggleable electron-updater scaffold
│   │   └── core/                      # Untouched core pipeline, Meta, Gemini, Sheets, Config, Logs
│   ├── preload/                       # Strict contextBridge API (untouched)
│   └── renderer/src/
│       ├── App.tsx                    # Enterprise 3-column shell, breadcrumb, drawer, hotkeys
│       ├── components/
│       │   ├── TopHeader.tsx          # Enterprise top navigation bar, bell counter & quick scan
│       │   ├── Sidebar.tsx            # Floating grouped left navigation card
│       │   ├── RightLeadPanel.tsx     # Collapsible Gym card + quick customer list & export menu
│       │   ├── AdMarkerManager.tsx    # Reusable CRUD + 1-click emoji picker + live quick-test box
│       │   ├── ErrorBoundary.tsx      # Crash recovery boundary
│       │   ├── ToastHost.tsx          # Toast notifications
│       │   └── LogDrawer.tsx          # Collapsible live operational log drawer
│       └── modules/
│           ├── ads-report/            # AdsReportView + AnalyticsCharts (SVG) + LeadPreviewTable
│           ├── settings/              # SettingsView + CredentialsDropzone
│           └── coming-soon/           # ComingSoonView
└── tests/
    ├── ad-marker-matcher.test.ts      # VS16 normalization, prefix safety, compound priority, duplicates
    ├── date-and-meta.test.ts          # UTC+7 boundaries, limit(50) & pagination stop condition
    ├── gemini-analyzer.test.ts        # 503/429 backoff, malformed JSON fallback, 20-word cap
    ├── config-and-logger.test.ts      # Vietnamese paths, v1.0.0 migration, EBUSY lock, log rotation
    ├── kpi-and-ui-logic.test.ts       # 6-KPI metrics, SVG chart aggregators, initials & UTC+7 presets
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
