# HW Manager (v1.2.1)

Ứng dụng Desktop cục bộ (**Windows 10/11 x64**) hỗ trợ quản lý vận hành phòng tập Kickboxing cá nhân với giao diện **Enterprise Bright Dashboard (`v1.2.1`)**:
- **Bố cục 2 cột rộng thoáng & phân cấp điều hướng gọn (`v1.2.1`):**
  - Thiết kế sáng hiện đại (`#F3F6FA` canvas + thẻ trắng nổi bo góc `rounded-2xl`), thanh điều hướng trên cùng (`TopHeader`) gọn gàng kèm menu thả xuống **`ADMIN ▾`**, thanh đường dẫn `Breadcrumb` đồng bộ mọi phân hệ và danh mục bên trái thu gọn được (`Sidebar`) gồm 3 nhóm rõ ràng: **Chức năng**, **Quản trị (Admin)** và **Hệ thống**.
  - Không gian làm việc chính mở rộng **100% chiều ngang** còn lại để bảng danh sách khách hàng hiển thị đầy đủ các cột *Chi tiết lịch hẹn* và *Tóm tắt AI*.
  - **Biểu đồ phân tích mở theo nhu cầu (`Biểu đồ`):** 2 biểu đồ SVG thuần (*Tỷ lệ trạng thái hẹn* dạng vòng cung và *Phân bổ khách theo Nguồn Ads* dạng cột chồng) được đặt gọn trong cửa sổ popup mở bằng nút **`Biểu đồ`** ngay trong thanh công cụ *Báo cáo Ads*.
- **Báo cáo Ads (Active):**
  - Quét hội thoại Fanpage theo khoảng ngày (`UTC+7`, tối đa 50 tin nhắn/hội thoại).
  - **Nhận diện nguồn Ads chính xác qua Icon mở đầu:** Gán trực tiếp câu chào tự động bắt đầu bằng icon (`❤️`, `🧡`, `💙`...) vào đúng tên bài Ad mà không cần Webhook; tự động chuyển sang Gemini AI dự phòng khi hội thoại không có icon.
  - Phân tích hội thoại bằng **Gemini AI** (`gemini-3.5-flash-lite`), lọc nhanh theo từng bài Ad, xuất **CSV (UTF-8 Excel)** và đồng bộ **Google Sheets** (giữ nguyên cấu trúc 8 cột chuẩn).
- **Cài đặt & Kết nối (Active):** Quản lý quy tắc `Icon -> Tên bài Ad` (kèm ô *Thử kiểm tra nhanh*), Token, API Key, kéo-thả `credentials.json`, giao diện Sáng (mặc định) / Tối / Theo hệ thống, System Tray và nhật ký xoay vòng (`5MB x 3` file).
- **Phân hệ sắp ra mắt (`Coming Soon`):**
  - Vận hành hằng ngày: *Check-in học viên*, *Học viên & Gói tập*, *Chi và thu*, *Kiểm kê nước*.
  - Quản trị (*Admin*): *Bảng chấm công*, *Doanh thu*.

---

## 1. Khởi chạy môi trường phát triển (Local Dev)

```powershell
npm.cmd install
npm.cmd run dev
```

Kiểm tra TypeScript & chạy bộ kiểm thử tự động (`Vitest`):

```powershell
npm.cmd run lint
npm.cmd test
```

---

## 2. Lưu trữ dữ liệu cục bộ & Tương thích ngược
Mọi cấu hình và nhật ký được lưu chuẩn theo Windows User Profile (không yêu cầu quyền Admin):
- Thư mục dữ liệu: `%AppData%\hw-manager\`
  - `config.json`: Cấu hình ứng dụng, danh sách `adMarkerRules` & gợi ý AI (tương thích ngược hoàn toàn từ `v1.0.0` / `v1.1.0` / `v1.2.0` mà không mất Token/Key cũ)
  - `credentials.json`: Khóa Google Service Account được xác thực
  - `logs\hw-manager.log`: Nhật ký hoạt động (tự động che giấu Token / API Key nhạy cảm)

---

## 3. Đóng gói file cài đặt Windows (`.exe`)

```powershell
npm.cmd run build:win
```

Kết quả xuất ra tại thư mục `dist/`:
1. `HW-Manager-Setup-1.2.1-x64.exe` — Bộ cài đặt **NSIS** chuẩn người dùng thường (`perMachine: false`, không cần quyền Admin).
2. `HW-Manager-Portable-1.2.1-x64.exe` — Bản **Portable** chạy ngay không cần cài đặt.

### Ký số Windows (Code Signing — Tùy chọn)
Mặc định lệnh build tạo bản unsigned chạy cục bộ. Khi có chứng chỉ số `.pfx`, thiết lập biến môi trường trước khi chạy `npm run build:win`:
- `WIN_CSC_LINK`: Đường dẫn hoặc chuỗi Base64 của file `.pfx`
- `WIN_CSC_KEY_PASSWORD`: Mật khẩu giải mã chứng chỉ
