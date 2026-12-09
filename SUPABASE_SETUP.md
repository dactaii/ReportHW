# Hướng dẫn cài đặt Supabase cho HW Manager (v1.3.0)

Tài liệu này hướng dẫn chủ phòng tập thiết lập máy chủ dữ liệu **Supabase (Miễn phí)** để đồng bộ **thời gian thực (Realtime)** giữa **máy tính Quản lý (Admin)**, **máy tính Lễ tân (Receptionist)** và máy tính ở nhà của Quản lý.

---

## Bước 1: Tạo Project Supabase miễn phí
1. Truy cập [https://supabase.com](https://supabase.com) và đăng nhập (có thể dùng tài khoản GitHub hoặc Google).
2. Nhấn **New Project**.
3. Điền thông tin:
   - **Name:** `hw-manager-gym` (hoặc tên phòng tập).
   - **Database Password:** Tạo một mật khẩu mạnh và lưu lại.
   - **Region:** Chọn **Southeast Asia (Singapore)** để tốc độ kết nối tại Việt Nam nhanh nhất.
4. Nhấn **Create new project** và chờ khoảng 1–2 phút để hệ thống khởi tạo xong.

---

## Bước 2: Khởi tạo cấu trúc bảng, phân quyền (RLS) và Realtime
1. Trong giao diện Supabase Project, chọn mục **SQL Editor** ở thanh menu bên trái.
2. Nhấn **New query**.
3. Mở file [`supabase/schema.sql`](./supabase/schema.sql) trong thư mục dự án, sao chép **toàn bộ nội dung** và dán vào ô SQL Editor.
4. Nhấn **Run** (hoặc `Ctrl + Enter`).
5. Kết quả hiển thị `Success. No rows returned` là đã khởi tạo thành công toàn bộ bảng (`profiles`, `coaches`, `members`, `member_packages`, `member_checkins`, `trial_checkins`), trigger trừ buổi tự động, chính sách bảo mật RLS và Realtime.

> **Lưu ý:** Script `supabase/schema.sql` có tính chất **idempotent** (chạy lại nhiều lần không gây lỗi hay mất dữ liệu).

---

## Bước 3: Tạo 2 tài khoản đăng nhập (Quản lý & Lễ tân)
1. Ở thanh menu bên trái, chọn **Authentication** → **Users**.
2. Nhấn **Add user** → **Create new user**.
3. Tạo **Tài khoản Quản lý (Admin)**:
   - **Email:** Ví dụ `admin@hwgym.vn`
   - **Password:** Đặt mật khẩu mạnh (tối thiểu 6 ký tự).
   - Tích chọn **Auto Confirm User**.
   - Nhấn **Create user**.
4. Tạo **Tài khoản Lễ tân (Receptionist)**:
   - **Email:** Ví dụ `letan@hwgym.vn`
   - **Password:** Đặt mật khẩu riêng cho quầy lễ tân.
   - Tích chọn **Auto Confirm User**.
   - Nhấn **Create user**.

---

## Bước 4: Cấp quyền Quản lý (`admin`) trong bảng `profiles`
Mặc định mọi tài khoản mới tạo sẽ có quyền `receptionist` (Lễ tân) để đảm bảo an toàn. Bạn cần nâng quyền cho tài khoản Quản lý bằng cách:
1. Vào lại **SQL Editor** → **New query**.
2. Chạy lệnh SQL sau (thay đúng email Quản lý và tên hiển thị của bạn):

```sql
-- Nâng quyền Quản lý (Admin)
UPDATE public.profiles
SET role = 'admin', full_name = 'Quản lý HW Gym'
WHERE email = 'admin@hwgym.vn';

-- Đặt tên hiển thị cho Lễ tân
UPDATE public.profiles
SET role = 'receptionist', full_name = 'Lễ tân Quầy'
WHERE email = 'letan@hwgym.vn';
```

3. Nhấn **Run**. Kiểm tra lại trong **Table Editor** → bảng `profiles` thấy cột `role` đã đúng `admin` và `receptionist`.

---

## Bước 5: Lấy `Project URL` và `Anon Key` dán vào HW Manager
1. Ở thanh menu bên trái của Supabase, chọn **Project Settings** (biểu tượng bánh răng ở góc dưới trái) → **API** (hoặc **Data API** / **API Keys**).
2. Sao chép 2 thông tin sau:
   - **Project URL:** Dạng `https://xxxxxxxxxxxx.supabase.co`
   - **Anon public key (publishable key):** Chuỗi bắt đầu bằng `eyJhbGci...` hoặc `sb_publishable_...`
3. Mở ứng dụng **HW Manager** trên máy tính:
   - Tại màn hình đăng nhập lần đầu, nhấn **"Cấu hình máy chủ Supabase"** (hoặc form cấu hình sẽ hiện sẵn nếu chưa cài).
   - Dán **Project URL** và **Anon Key**, nhấn **Kiểm tra & Lưu cấu hình**.
   - Sau đó đăng nhập bằng tài khoản **Quản lý** (trên máy Quản lý) hoặc **Lễ tân** (trên máy quầy Lễ tân).
4. Mỗi máy tính sẽ tự động **ghi nhớ phiên đăng nhập được mã hóa an toàn** (`safeStorage`) để lần sau mở app lên dùng ngay, không cần nhập lại mật khẩu.

---

## Bước 6 (Tùy chọn): Nhập dữ liệu cũ từ Google Sheets (`TTKH.csv`, `CHECK_IN.csv`, `TRIAL.csv`)
1. Đăng nhập bằng tài khoản **Quản lý (`admin`)**.
2. Vào mục **Check-in học viên** → tab **Lịch sử & Trial** → nhấn nút **Nhập dữ liệu CSV cũ** (hoặc trong **Cài đặt & Kết nối** → mục **Supabase & Di chuyển dữ liệu**).
3. Xuất 3 tab Google Sheets cũ (`TTKH`, `CHECK_IN`, `TRIAL`) dưới dạng `.csv` (UTF-8) và kéo thả vào ứng dụng để xem trước (Dry-run) trước khi xác nhận nhập lên Supabase.

---

## Nâng cấp v1.5.0: Kích hoạt Sổ quỹ "Chi và thu" (`cashflow_entries`)
Nếu bạn đã cài đặt Supabase từ phiên bản trước (`v1.3.0` / `v1.4.0`), chỉ cần chạy thêm migration cho bảng `cashflow_entries`:
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migration_v1.5.0_cashflow.sql`](./supabase/migration_v1.5.0_cashflow.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`). Kết quả `Success. No rows returned` là hoàn tất tạo bảng `cashflow_entries`, phân quyền RLS (Quản lý sửa/xóa mọi dòng; Lễ tân chỉ sửa/xóa phiếu do mình tạo trong hôm nay hoặc hôm qua) và kích hoạt đồng bộ Realtime.

> **Lưu ý:** Nếu bạn cài mới hoàn toàn từ `v1.5.0`, file [`supabase/schema.sql`](./supabase/schema.sql) đã bao gồm sẵn bảng `cashflow_entries`.


---

## Nâng cấp v1.6.0: Kích hoạt Kho nước, Phụ kiện & Kiểm kê tiền mặt ("Kiểm kê nước")
Nếu bạn đã cài đặt Supabase từ phiên bản trước (`v1.3.0` – `v1.5.0`), chỉ cần chạy thêm migration cho 5 bảng mới (`inventory_products`, `inventory_transactions`, `water_stocktakes`, `cash_drawer_entries`, `inventory_settings`):
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migration_v1.6.0_inventory.sql`](./supabase/migration_v1.6.0_inventory.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`). Kết quả `Success. No rows returned` là hoàn tất tạo 5 bảng, seed sẵn 4 loại nước uống (`Nước suối`, `Revive chanh muối`, `Pocari`, `Revive trắng`) và 4 phụ kiện (`Găng Fighter`, `Găng BN`, `Băng đa Everlast`, `Băng đa Fighter`), cấu hình phân quyền RLS và kích hoạt đồng bộ Realtime.

> **Lưu ý:** Nếu bạn cài mới hoàn toàn từ `v1.6.0`, file [`supabase/schema.sql`](./supabase/schema.sql) đã bao gồm đầy đủ toàn bộ bảng từ v1.3.0 đến v1.6.0.


---

## Nâng cấp v1.6.1: Mở toàn quyền thao tác trong mục "Kiểm kê nước" cho cả Quản lý & Lễ tân
Nếu bạn đã chạy `migration_v1.6.0_inventory.sql` trước đó, hãy chạy thêm migration mở quyền RLS cho 5 bảng kho để cả **Quản lý** và **Lễ tân** đều có thể thao tác tự do toàn bộ chức năng trong mục **Kiểm kê nước**:
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migration_v1.6.1_inventory_open_rls.sql`](./supabase/migration_v1.6.1_inventory_open_rls.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`).


---

## Nâng cấp v1.7.0: Kích hoạt Bảng chấm công, Tính lương & Danh bạ nhân sự (Chỉ dành cho Quản lý — Admin)
Nếu bạn đã cài đặt Supabase từ phiên bản trước (`v1.3.0` – `v1.6.2`), hãy chạy thêm migration cho 4 bảng bảo mật mới (`employees`, `attendance_records`, `payroll_month_configs`, `payroll_adjustments`) và hàm sinh mã `next_employee_code()`:
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migration_v1.7.0_payroll.sql`](./supabase/migration_v1.7.0_payroll.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`). Kết quả `Success. No rows returned` là hoàn tất tạo 4 bảng, kích hoạt **bảo mật RLS chỉ dành riêng cho Quản lý (`public.is_admin()`)** trên toàn bộ thao tác `SELECT / INSERT / UPDATE / DELETE` và bật đồng bộ Realtime.

> **Lưu ý bảo mật:** Tài khoản Lễ tân (`receptionist`) hoàn toàn không thể đọc hay ghi dữ liệu lương, số tài khoản ngân hàng hoặc bảng chấm công ở cả giao diện, tiến trình chính (IPC) và cơ sở dữ liệu Supabase (RLS).
> Nếu bạn cài mới hoàn toàn từ `v1.7.0`, file [`supabase/schema.sql`](./supabase/schema.sql) đã bao gồm đầy đủ toàn bộ bảng từ v1.3.0 đến v1.7.0.


---

## Nâng cấp v1.8.0: Kích hoạt Báo cáo Doanh thu, Sổ đơn & Hoàn tiền Challenge ("Doanh thu" — Chỉ dành cho Quản lý — Admin)
Nếu bạn đã cài đặt Supabase từ phiên bản trước (`v1.3.0` – `v1.7.1`), hãy chạy thêm migration cho 4 bảng tài chính bảo mật mới (`package_prices`, `revenue_orders`, `refund_vouchers`, `revenue_funnel_stats`) và hàm sinh mã `next_refund_voucher_code()`:
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migration_v1.8.0_revenue.sql`](./supabase/migration_v1.8.0_revenue.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`). Kết quả `Success. No rows returned` là hoàn tất tạo 4 bảng, seed sẵn bảng giá 7 gói `MEMBER` chính thức, kích hoạt **bảo mật RLS chỉ dành riêng cho Quản lý (`public.is_admin()`)** trên toàn bộ thao tác `SELECT / INSERT / UPDATE / DELETE` và bật đồng bộ Realtime.

> **Lưu ý bảo mật:** Tài khoản Lễ tân (`receptionist`) hoàn toàn không thể xem hay thao tác với doanh thu, công nợ 2 đợt, voucher giảm giá hoặc phiếu chi hoàn tiền ở cả giao diện, tiến trình chính (IPC) và cơ sở dữ liệu Supabase (RLS).
> Nếu bạn cài mới hoàn toàn từ `v1.8.0`, file [`supabase/schema.sql`](./supabase/schema.sql) đã bao gồm đầy đủ toàn bộ bảng từ v1.3.0 đến v1.8.0.


---

## Nâng cấp v1.8.5: Kích hoạt Quy trình Thu tiền khép kín & Xác nhận Doanh thu (`payment_confirmations`)
Nếu bạn đã cài đặt Supabase từ phiên bản trước (`v1.8.0` – `v1.8.4`), chỉ cần chạy thêm **1 script duy nhất**:
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migrations/20261201_payment_confirmations.sql`](./supabase/migrations/20261201_payment_confirmations.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`). Script hoàn toàn **idempotent** và sẽ:
   - Tạo bảng `payment_confirmations` kèm RLS & kích hoạt Supabase Realtime.
   - Mở quyền đọc bảng giá (`package_prices`) cho Lễ tân khi thêm mới / gia hạn / nâng cấp gói.
   - Tạo 2 hàm RPC nguyên tử chống trùng lặp (`confirm_payment_request` & `reject_payment_request`) để Admin bấm **Xác nhận đã thu** là tự động sinh đồng bộ phiếu thu ở cả **Doanh thu** (`revenue_orders`) lẫn **Chi và thu** (`cashflow_entries`).

> Nếu bạn cài mới hoàn toàn từ `v1.8.5`, file [`supabase/schema.sql`](./supabase/schema.sql) đã tích hợp sẵn phần này.


---

## Nâng cấp v1.8.6: Phễu chuyển đổi thực tế (`member_lifecycle_events`) & Quản lý Bảng giá an toàn (`package_prices`, `package_price_history`)
Nếu bạn đã cài đặt Supabase từ phiên bản trước (`v1.8.5` trở về trước), hãy chạy thêm **1 script duy nhất**:
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migrations/20261202_funnel_and_package_pricing.sql`](./supabase/migrations/20261202_funnel_and_package_pricing.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`). Script hoàn toàn **idempotent** và sẽ:
   - Mở rộng an toàn bảng `package_prices` (thêm cột `category`, `is_unlimited`, `notes`, seed sẵn gói `Trial` 0đ và bật Realtime cho Lễ tân).
   - Tạo bảng `package_price_history` lưu nhật ký thay đổi giá/gói của Quản lý (Admin).
   - Tạo bảng `member_lifecycle_events` (bật RLS + Realtime) và tự động backfill dữ liệu chuyển đổi thực tế `Trial → Challenge → Gói chính thức` và `Trial → Gói chính thức` từ dữ liệu lịch sử.

> Nếu bạn cài mới hoàn toàn từ `v1.8.6`, file [`supabase/schema.sql`](./supabase/schema.sql) đã tích hợp sẵn toàn bộ phần này.


---

## Nâng cấp v1.8.7: Tự động hóa Challenge 14 ngày / 7 buổi, Thông báo Check-in, Duyệt Thu/Chi & Cảnh báo Buổi dư
Nếu bạn đã cài đặt Supabase từ phiên bản trước (`v1.8.6` trở về trước), hãy chạy thêm **1 script duy nhất**:
1. Trong Supabase Project, chọn **SQL Editor** → **New query**.
2. Mở file [`supabase/migrations/20261209_challenge_lifecycle_and_payouts.sql`](./supabase/migrations/20261209_challenge_lifecycle_and_payouts.sql), sao chép toàn bộ nội dung và dán vào SQL Editor.
3. Nhấn **Run** (hoặc `Ctrl + Enter`). Script hoàn toàn **idempotent** và sẽ:
   - Mở rộng `member_packages` (`challenge_status`, `challenge_resolution`, `challenge_completed_at`, `challenge_target_sessions`) và `member_checkins` (`is_extra_session`, `extra_session_reason`).
   - Nâng cấp trigger `recalculate_package_sessions`: tính chính xác cửa sổ 14 ngày từ `start_date`, tối đa 2 buổi hợp lệ/ngày (UTC+7), tự động chốt `TT thành công` / `TT thất bại` và hỗ trợ hoàn tác an toàn khi xóa nhầm check-in thứ 7 ở trạng thái chờ xử lý.
   - Mở rộng `payment_confirmations` hỗ trợ cả **Phiếu Thu** (`income`) lẫn **Phiếu Chi Hoàn cọc Challenge** (`expense`), nâng cấp RPC `confirm_payment_request` & `reject_payment_request` tự động ghi đồng thời vào **Doanh thu** (`refund_vouchers`, `revenue_orders`) và **Chi và thu** (`cashflow_entries`), và bật Realtime trên toàn bộ bảng liên quan.

> Nếu bạn cài mới hoàn toàn từ `v1.8.7`, file [`supabase/schema.sql`](./supabase/schema.sql) đã tích hợp sẵn toàn bộ phần này.
