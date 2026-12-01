# Hướng dẫn đóng gói & cài đặt HW Manager trên macOS (`.dmg`)

Tài liệu này hướng dẫn đội ngũ **Happy Warriors** tự động tạo bộ cài **macOS (`.dmg`)** ngay từ máy **Windows** thông qua **GitHub Actions** (`macos-latest`), sau đó cài đặt và đồng bộ dữ liệu thời gian thực (Realtime) với hệ thống Windows hiện tại.

---

## 1. Đóng gói file `.dmg` từ máy Windows qua GitHub Actions

Không cần mượn máy Mac để build — GitHub cung cấp runner `macos-latest` đóng gói tự động trong vài phút:

1. **Tạo repository Private trên GitHub:**
   - Truy cập GitHub → **New repository**, đặt chế độ **Private** (để bảo mật mã nguồn nội bộ của Happy Warriors).
   - Tại máy Windows trong thư mục dự án, đẩy mã nguồn lên nhánh `main`:
     ```powershell
     git remote add origin https://github.com/<ten-tai-khoan>/<ten-repo>.git
     git push -u origin main
     ```
2. **Chạy workflow tạo bộ cài macOS:**
   - Trên trình duyệt, mở repository vừa push → chọn tab **Actions**.
   - Ở danh sách bên trái, chọn **Build macOS (.dmg)** → bấm nút **Run workflow**.
   - Ở mục chọn kiến trúc (`arch`):
     - `both` *(mặc định)*: tạo cả 2 bộ cài cho mọi dòng Mac.
     - `arm64`: chỉ tạo cho Mac chip Apple Silicon (M1 / M2 / M3 / M4).
     - `x64`: chỉ tạo cho Mac chip Intel.
   - Bấm **Run workflow** và chờ khoảng 3–5 phút để CI chạy `lint`, `test` và đóng gói `.dmg`.
3. **Tải file cài đặt `.dmg`:**
   - Khi workflow báo tích xanh, cuộn xuống mục **Artifacts** ở cuối trang và tải gói **`HW-Manager-macOS-dmg`**.
   - Giải nén file `.zip` vừa tải để lấy đúng file cho máy Mac của bạn:
     - **`HW-Manager-1.8.6-arm64.dmg`** → dành cho Mac dùng chip **Apple Silicon (M1, M2, M3, M4)**.
     - **`HW-Manager-1.8.6-x64.dmg`** → dành cho Mac dùng chip **Intel**.

---

## 2. Cài đặt trên máy Mac & bỏ cảnh báo Gatekeeper (chỉ làm 1 lần)

1. Mở file `.dmg` tương ứng với máy Mac của bạn.
2. Kéo biểu tượng **HW Manager** thả vào thư mục **Applications** (như cài ứng dụng Mac thông thường).
3. Vì đây là bộ cài nội bộ chưa ký chứng chỉ Apple Developer trả phí (unsigned), macOS Gatekeeper sẽ chặn ở lần mở đầu tiên. Hãy mở ứng dụng **Terminal** trên Mac và chạy **1 lệnh duy nhất**:
   ```bash
   xattr -cr "/Applications/HW Manager.app"
   ```
4. Sau đó mở **HW Manager** từ **Applications** hoặc **Launchpad**.

> **Mẹo xử lý nhanh (nếu cần):**
> - Trên một số máy Mac chip M1–M4 chạy macOS mới, nếu vẫn báo *"is damaged and can't be opened"* sau lệnh trên, chạy thêm lệnh cấp chữ ký cục bộ (ad-hoc):
>   ```bash
>   codesign --force --deep --sign - "/Applications/HW Manager.app"
>   ```
> - Nếu macOS hỏi quyền truy cập **Keychain** ở lần đăng nhập đầu tiên, bấm **Always Allow** (hoặc **Allow**) để lưu phiên đăng nhập an toàn.

---

## 3. Kết nối Supabase lần đầu để đồng bộ Realtime với máy Windows

1. Tại màn hình đăng nhập của **HW Manager**, bấm mở mục **Cấu hình máy chủ Supabase**.
2. Dán (`Cmd + V`) **Project URL** (`https://<project-ref>.supabase.co`) và **Anon / Publishable Key** giống hệt thông số đang dùng trên máy tính Windows tại phòng tập.
3. Bấm **Kiểm tra kết nối** → **Lưu cấu hình**.
4. Đăng nhập bằng tài khoản **Quản lý (`admin`)** hoặc **Lễ tân (`receptionist`)**. Mọi dữ liệu Check-in, Học viên & Gói tập, Chi và thu, Kiểm kê nước, Chấm công và Doanh thu sẽ tự động đồng bộ **thời gian thực (Realtime)** giữa máy Mac và các máy Windows.

> **Lưu ý dữ liệu cục bộ trên macOS:** Cấu hình (`config.json`), phiên đăng nhập (`auth-session.enc`) và nhật ký (`logs/hw-manager.log`) được lưu riêng tại:
> `~/Library/Application Support/hw-manager/`
