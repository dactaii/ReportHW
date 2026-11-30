# HW Manager — Specification (`SPEC.md` · v1.6.2)

**Product:** HW Manager — Kickboxing Gym Operations Desktop App  
**Target Platform:** Windows 10 / 11 (x64), Multi-PC Cloud Sync via Supabase  
**Version:** `1.6.2`  
**Privileges:** Standard User Only (`perMachine: false`, zero UAC elevation, storage strictly in `%AppData%\hw-manager\`)

---

## 1. Scope, Architecture & Modules (v1.6.2)

### Cloud Sync, Auth & Role-Based Access Control (`v1.3.0`)
- **Supabase Backend (`supabase/schema.sql`, `SUPABASE_SETUP.md`):**
  - Idempotent PostgreSQL schema with `profiles`, `coaches`, `members` (strict 1 row per unique `member_code`), `member_packages`, `member_checkins`, and `trial_checkins`.
  - Atomic PostgreSQL trigger (`trg_member_checkins_sessions`) recalculating `member_packages.sessions_used` on INSERT/UPDATE/DELETE and transitioning `status` between `'Đang hoạt động'` and `'Hết buổi'` safely without 2-PC race conditions.
  - Collision-safe sequential code RPCs (`next_member_code`, `next_checkin_code`, `next_trial_code`) using transaction advisory locks.
  - Strict Row Level Security (RLS) powered by `public.is_active_user()` and `public.is_admin()`.
  - `supabase_realtime` publication enabled for `members`, `member_packages`, `member_checkins`, and `trial_checkins`.
- **Encrypted Main-Process Auth & Realtime (`src/main/core/supabase/`):**
  - `SupabaseClientManager`, `SupabaseAuthService` (persisting tokens encrypted via Electron `safeStorage` at `%AppData%\hw-manager\auth-session.enc`), `SupabaseRealtimeService` (300ms debounced IPC push to Renderer), `CheckinService`, and `csv-importer.ts`.
- **RBAC UI & IPC Guards (`src/shared/rbac.ts`):**
  - `admin` (Quản lý): Full module access, `QUẢN TRỊ (ADMIN)` section, all API credentials, Supabase setup, and Legacy CSV Importer.
  - `receptionist` (Lễ tân): `QUẢN TRỊ (ADMIN)` hidden in `Sidebar` & `TopHeader` with route guards; sensitive API keys & CSV Importer hidden in `SettingsView` and write-protected in `hw:save-config`.

### Active Modules
1. **Kiểm kê nước (`water-inventory` — v1.6.0 → v1.6.2)**
   - **Multi-Product POS Cart (`v1.6.2`):** `computeBatchOrderPreview` + atomic `inventory:create-batch-transactions` single-insert RPC (zero DB migration) powering a 4-card quick-tap POS grid in `Bán & Nhập nước` for recording multiple water types simultaneously (both `Bán hàng` and `Nhập hàng`, live grand total, inline editable prices, `Miễn phí` 0₫ mode, `Ctrl+Enter`).
   - **Supabase Schema (`supabase/migration_v1.6.0_inventory.sql`, `supabase/migration_v1.6.1_inventory_open_rls.sql` & `supabase/schema.sql`):** 5 tables (`inventory_products` seeded with 4 water + 4 gear items, `inventory_transactions`, `water_stocktakes`, `cash_drawer_entries`, `inventory_settings` seeded with `cash_drawer_opening_balance`), indexes, `updated_at` triggers, `supabase_realtime` publication, and open RLS (`public.is_active_user()`) granting full CRUD access inside `Kiểm kê nước` to all active authenticated users (`admin` and `receptionist`).
   - **UX & Typography (`v1.6.1`):** +1 step global typography scale (`17.5px` root + upgraded badge/label sizes), cleaner `TopHeader` (removed Log Bell & Quick Scan buttons), and on-demand `Nhật ký hệ thống` modal moved inside `Cài đặt & Kết nối` (`SettingsView.tsx`) to free full vertical workspace height.
   - **Shared Domain Engine & CSV Importer (`src/shared/inventory-helpers.ts`, `src/main/core/supabase/inventory-csv-importer.ts`):** `computeProductStockSummaries` (case-to-bottle ×24 imports, paid + free sales, adjustments, inventory valuation at cost, low-stock flags), `computeCategoryKpis`, `computeStocktakeStatus` & `computeStocktakeStats`, `computeCashDrawerLedger` (auto-linked water + gear cash sales, running book balance, physical count variance), and 4-file legacy CSV parser with date sanitization (`7-8/10/2026`, `226-11-09`, `1899-12-30`), `k` suffix prices, blank template row skipping, and auto-row skipping.
   - **Main Service, IPC & Realtime (`src/main/core/supabase/inventory-service.ts`, `realtime-service.ts`):** `inventory:get-overview`, `inventory:create/update/delete-transaction`, `inventory:create-batch-stocktake` (with Admin-only auto-adjust), `inventory:delete-stocktake`, `inventory:create/update/delete-cash-drawer-entry`, Admin-only `inventory:update-product-admin` & `inventory:update-opening-cash-admin`, `inventory:export-csv`, Admin-only `inventory:preview/commit-csv-import`, and 300ms-debounced `inventory:realtime-update`.
   - **UI (`src/renderer/src/modules/inventory/`):** 4 focused sub-tabs (`Bán & Nhập nước`, `Tổng kho & Kiểm nước`, `Găng tay & Băng đa`, `Kiểm kê tiền mặt`) + `BatchStocktakeModal`, `EditProductModal`, `EditInventoryTxModal`, `EditCashDrawerModal`, and Admin-only `InventoryCsvImportModal`.
2. **Chi và thu (`finance-ledger` — v1.5.0)**
   - **Supabase Schema (`supabase/migration_v1.5.0_cashflow.sql` & `supabase/schema.sql`):** `public.cashflow_entries` table (exact integer VND `BIGINT > 0`, `entry_type IN ('Thu', 'Chi')`, `category`, `payment_source`, audit fields), indexes on `(entry_date DESC, created_at DESC)` and `(entry_type, entry_date)`, `updated_at` trigger, `supabase_realtime` publication, and RLS (all active users `SELECT`/`INSERT`; `UPDATE`/`DELETE` for Admin or active owner within today/yesterday).
   - **Shared Domain Engine & CSV Importer (`src/shared/cashflow-helpers.ts`, `src/main/core/supabase/cashflow-csv-importer.ts`):** Gym-tailored Thu/Chi categories, 6 quick-fill presets, `computeDailyNetMap`, `computeCashflowSummary`, `inferCategoryFromDescription`, `formatVnd`/`parseVndInput` (supports thousand separators and scientific notation), plus dual-format legacy CSV parser (Format A unified T9–T11 / App export + Format B side-by-side T6–T8 with inherited blank dates, fallback Month/Year, `×1.000` detection & duplicate flagging).
   - **Main Service, IPC & Realtime (`src/main/core/supabase/cashflow-service.ts`, `realtime-service.ts`):** `cashflow:list-month`, `cashflow:create`, `cashflow:update`, `cashflow:delete`, `cashflow:export-csv`, Admin-only `cashflow:preview-csv-import` & `cashflow:commit-csv-import`, and 300ms-debounced `cashflow:realtime-update`.
   - **UI (`src/renderer/src/modules/cashflow/`):** Month/Year navigator, 3 KPI cards (`TỔNG THU`, `TỔNG CHI`, `DOANH THU THUẦN`), `QuickCashflowForm` (presets, live VND formatting, `Ctrl+Enter`), `CashflowLedgerTab` (filters, grouped daily net column, sticky summary footer, role-aware edit/delete), `CashflowBreakdownTab` (ranked category progress bars + daily cashflow table), `EditCashflowModal`, and Admin-only `CashflowCsvImportModal`.
2. **Học viên & Gói tập (`members-packages` — v1.4.0)**
   - **Shared Domain Engine (`src/shared/member-helpers.ts`):** Deterministic `resolvePrimaryPackage` (prefers valid active/paused package, falls back to newest historical), `computeMemberStatus` (`Đang hoạt động` | `Sắp hết hạn` | `Bảo lưu` | `Hết buổi` | `Hết hạn` | `Chưa có gói`, `isChallengeConversionCandidate`), and UTC+7-safe date math (`calculatePackageEndDate`, `calculateRenewalStartDate`, `calculatePausedEndDate`).
   - **Main Service & IPC (`src/main/core/supabase/member-service.ts`):** Zero manual DB migrations — operates strictly on existing `members`, `member_packages`, `member_checkins`, `coaches`, `next_member_code` RPC, and `supabase_realtime`. Enforces Admin-only RBAC on package edit/delete and member deletion (with friendly FK protection message).
   - **UI (`src/renderer/src/modules/members/`):** `Danh sách học viên` (4 quick-filter KPI cards, search/status/package filters, 1 row per unique `Mã KH`, UTF-8 BOM CSV export), `Theo dõi hết hạn & Gia hạn` (3 actionable sales segments: `Cần gia hạn gấp`, `Challenge cần chuyển đổi`, `Đã hết hạn / Hết buổi`), slide-over `MemberDetailDrawer` (profile inline edit, current package highlight, package timeline, 30 recent check-ins), and 3 focused modals (`RegisterMemberModal`, `RenewPackageModal`, `PausePackageModal`). Strictly uses the 7 official `MEMBER` packages (no `PT 1:1` creation) and excludes `HLV Thắng` from coach dropdowns.
2. **Check-in học viên (`checkin-schedule` — v1.3.0 / v1.3.4, synced with v1.4.0 shared status helpers)**
   - **8 Fixed Time Slots:** `06:30 - 07:45`, `08:15 - 09:30`, `10:00 - 12:00`, `14:00 - 16:00`, `16:00 - 17:00`, `17:15 - 18:30`, `18:30 - 19:45`, `20:15 - 21:30`.
   - **Sub-Tab 1 (`Check-in nhanh` — Refined in v1.3.3):** Streamlined retrospective camera check-in form (unified `Hội viên` | `Khách Trial` toggle, member combobox + `+ Thêm nhanh HV` + package status card or fast Trial name input, sticky `Ngày tập` defaulting to `Hôm qua` with `Hôm qua`/`Hôm nay` pills, 8 fixed slots, Coach, strictly 3 statuses `Đi đúng giờ`/`Dời lịch`/`Vắng`, optional notes, `Ctrl+Enter` submit) + right-hand **`Lịch & Check-in vừa thêm`** panel (`Vừa thêm` newest-first `created_at DESC` or `Theo ngày chọn`, inline status edit, relative timestamp, delete undo, live Realtime).
   - **Sub-Tab 2 (`Thời khóa biểu tuần`):** Mon–Sun UTC+7 schedule grid × 8 fixed slots, coach & type filters, cell `+` quick booking, and click-to-edit pill modal.
   - **Sub-Tab 3 (`Điểm danh tháng`):** 4 KPI cards (`Tổng học viên`, `Tổng lượt check-in`, `TB buổi / HV`, `Chuyên cần ≥ 8 buổi`), sticky-column monthly matrix (days 1..31), and UTF-8 BOM CSV export.
   - **Sub-Tab 4 (`Lịch sử & Trial`):** Unified filterable log with inline status update, audit trail (`Người nhập`), delete action, CSV export, and Admin-only **Legacy CSV Importer** (`TTKH.csv`, `CHECK_IN.csv`, `TRIAL.csv`).
2. **Báo cáo Ads (`ads-report` — 100% preserved from v1.2.1)**
   - Meta Graph API v21.0 conversation scan (`UTC+7`), deterministic leading Icon Ads matching (`AdMarkerManager`), Gemini AI analysis, on-demand `Biểu đồ` modal, UTF-8 BOM CSV export, and 8-column Google Sheets sync.
3. **Cài đặt & Kết nối (`settings`)**
   - Backward-compatible `config.json` extended with `supabaseUrl` and `supabaseAnonKey` (masked in logs), plus RBAC-aware view for Admin vs Receptionist.

### Upcoming Placeholders (`Coming Soon`)
7. **Bảng chấm công (`admin-attendance`)** — *Admin only*
8. **Doanh thu (`admin-revenue`)** — *Admin only*
