# HW Manager (v1.0.0)

Ứng dụng Desktop cục bộ (**Windows 10/11 x64**) hỗ trợ quản lý vận hành phòng tập Kickboxing cá nhân:
- **Báo cáo Ads Messenger (Active):** Quét hội thoại Fanpage theo khoảng ngày (`UTC+7`), phân tích từng hội thoại bằng **Gemini AI** (`gemini-3.5-flash-lite`), xem trước bảng KPI trực quan, xuất **CSV (UTF-8 Excel)** và đồng bộ **Google Sheets**.
- **Cài đặt hệ thống (Active):** Quản lý Token, API Key, quy tắc phân loại AI, kéo-thả `credentials.json`, giao diện Sáng/Tối, thu nhỏ xuống System Tray và nhật ký xoay vòng (`5MB x 3` file).
- **Phân hệ tương lai (`Coming Soon`):** *Check-in & Lịch HLV*, *Hội viên & Gói tập (CRUD)*.

---

## 1. Khởi chạy môi trường phát triển (Local Dev)

```bash
npm install
npm run dev
```

Kiểm tra TypeScript & chạy bộ kiểm thử tự động (`Vitest`):

```bash
npm run lint
npm test
```

---

## 2. Lưu trữ dữ liệu cục bộ & Bảo mật
Mọi cấu hình và nhật ký được lưu chuẩn theo Windows User Profile (không yêu cầu quyền Admin):
- Thư mục dữ liệu: `%AppData%\hw-manager\`
  - `config.json`: Cấu hình ứng dụng & gợi ý AI
  - `credentials.json`: Khóa Google Service Account được xác thực
  - `logs\hw-manager.log`: Nhật ký hoạt động (tự động che giấu Token / API Key nhạy cảm)

---

## 3. Đóng gói file cài đặt Windows (`.exe`)

```bash
npm run build:win
```

Kết quả xuất ra tại thư mục `dist/`:
1. `HW-Manager-Setup-1.0.0-x64.exe` — Bộ cài đặt **NSIS** chuẩn người dùng thường (`perMachine: false`, không cần quyền Admin).
2. `HW-Manager-Portable-1.0.0-x64.exe` — Bản **Portable** chạy ngay không cần cài đặt.

### Ký số Windows (Code Signing — Tùy chọn)
Mặc định lệnh build tạo bản unsigned chạy cục bộ. Khi có chứng chỉ số `.pfx`, thiết lập biến môi trường trước khi chạy `npm run build:win` (hoặc cấu hình trong GitHub Secrets cho `.github/workflows/release.yml`):
- `WIN_CSC_LINK`: Đường dẫn hoặc chuỗi Base64 của file `.pfx`
- `WIN_CSC_KEY_PASSWORD`: Mật khẩu giải mã chứng chỉ
