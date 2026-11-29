# HW Manager — Specification (`SPEC.md` · v1.3.0)

**Product:** HW Manager — Kickboxing Gym Operations Desktop App  
**Target Platform:** Windows 10 / 11 (x64), Multi-PC Cloud Sync via Supabase  
**Version:** `1.3.0`  
**Privileges:** Standard User Only (`perMachine: false`, zero UAC elevation, storage strictly in `%AppData%\hw-manager\`)

---

## 1. Scope, Architecture & Modules (v1.3.0)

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
1. **Check-in học viên (`checkin-schedule` — NEW in v1.3.0)**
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
4. **Học viên & Gói tập (`members-packages`)**
5. **Chi và thu (`finance-ledger`)**
6. **Kiểm kê nước (`water-inventory`)**
7. **Bảng chấm công (`admin-attendance`)** — *Admin only*
8. **Doanh thu (`admin-revenue`)** — *Admin only*
