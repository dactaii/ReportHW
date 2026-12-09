# HW Manager (v1.8.7)

Ứng dụng Desktop (**Windows 10/11 x64 & macOS Apple Silicon / Intel**) hỗ trợ quản lý vận hành **Happy Warriors (Kickboxing & Operations)** với giao diện **Dark Mode toàn hệ thống (`v1.8.7`)**, khởi động tối đa hóa cửa sổ mặc định, đồng bộ đám mây **thời gian thực (Supabase Realtime)** và **phân quyền vai trò (RBAC)** giữa máy tính **Quản lý (`admin`)** và máy tính **Lễ tân (`receptionist`)**.

## Tính năng nổi bật (v1.8.7)
- **Tự động hóa Chu trình Challenge 14 ngày / 7 buổi, Duyệt Thu/Chi & Cảnh báo Buổi dư (`v1.8.7`):**
  - **Tự động tính trạng thái Challenge theo ngày đăng ký (`TT thành công` / `TT thất bại`):** Khung 14 ngày được tính cố định từ `start_date` → `end_date` (`UTC+7`, không dịch theo buổi tập đầu tiên); cho phép tối đa **2 buổi hợp lệ/ngày** (sáng + chiều) tính vào mục tiêu 7 buổi; tự động đạt **`TT thành công`** khi đủ `>= 7` buổi trong 14 ngày, tự động **`TT thất bại`** khi quá hạn 14 ngày với `< 7` buổi, và tự động hoàn tác về **`Đang thử thách`** nếu xóa nhầm buổi thứ 7 khi chưa xử lý hoàn/gia hạn.
  - **Thông báo `TT thành công` trong `Check-in học viên` & hàng đợi thống nhất `Chờ xác nhận thu/chi tiền` (`Doanh thu`):** Hiển thị danh sách Realtime học viên vừa đạt `TT thành công` để Lễ tân/Quản lý chọn **`Gia hạn (-1tr)`** hoặc **`Hoàn tiền`**. Yêu cầu **`Hoàn tiền`** tự khóa trạng thái **`Đang chờ Admin duyệt hoàn tiền`** chống gửi trùng; khi Admin bấm **`Xác nhận đã chi`**, hệ thống đồng thời ghi nhận hoàn tiền trong **Doanh thu**, tự động sinh **`Phiếu chi`** trong **Chi và thu** (`[Hoàn cọc Challenge] <Tên HV> - <Tên gói>`), và đóng thông báo (nếu **Từ chối**, mở khóa lại để xử lý tiếp mà không ghi phiếu tài chính). Script SQL idempotent: [`supabase/migrations/20261209_challenge_lifecycle_and_payouts.sql`](./supabase/migrations/20261209_challenge_lifecycle_and_payouts.sql).
  - **Popup cảnh báo Check-in ngoài gói / Buổi dư (`Check-in học viên`):** Tự động cảnh báo khi học viên đã **`TT thành công`**, **`TT thất bại`**, hết hạn/hết buổi hoặc đã tập đủ 2 buổi Challenge trong ngày, cho phép **`Gia hạn / Lên gói ngay`** hoặc **`Vẫn cho Check-in (Buổi dư)`** (gắn thẻ amber `Buổi dư` không làm sai lệch tiến độ Challenge).
- **Nâng cấp Vận hành, Chấm công Lễ 3×, Phễu chuyển đổi thực tế & Quản lý Bảng giá an toàn (`v1.8.6`):**
- **Nâng cấp Vận hành, Chấm công Lễ 3×, Phễu chuyển đổi thực tế & Quản lý Bảng giá an toàn (`v1.8.6`):**
  - **Sửa lỗi nhập tiền VND & lỗi kẹt bàn phím Windows sau khi xóa học viên:** Chuẩn hóa toàn bộ ô nhập tiền VND (`min={0} step={1}`) nhận mọi số tiền chẵn/lẻ (như `7.200.000₫`, `6.200.000₫`), thay thế 100% hộp thoại `window.confirm` bằng modal React Dark Mode (`ConfirmActionModal`) kèm khôi phục focus cửa sổ.
  - **Bảng chấm công & Tính lương ngày Lễ (`Lễ`):** Mỗi ngày `Lễ` được cộng đủ **1,0 ngày công** vào Tổng công (ví dụ `25 X + 1 Lễ = 26 ngày công`) và tính hưởng **3× lương ngày** (không cộng trùng thành 4×).
  - **Phễu chuyển đổi 2 nhánh theo hành trình thực tế (`Doanh thu`):** Tự động ghi nhận và phân tách **Trial → Challenge → Gói chính thức** và **Trial → Lên thẳng gói chính thức**, loại trừ gia hạn HV cũ và hỗ trợ bấm vào từng tầng phễu để xem chi tiết SĐT/lộ trình từng học viên.
  - **Quản lý Bảng giá & Danh mục Gói tập an toàn (Admin):** Thêm gói chiến dịch mới, điều chỉnh giá kèm lịch sử thay đổi, ẩn/mở bán lại gói cũ (chỉ áp dụng cho giao dịch mới, giữ nguyên snapshot học viên & doanh thu lịch sử). Xem script SQL tại [`supabase/migrations/20261202_funnel_and_package_pricing.sql`](./supabase/migrations/20261202_funnel_and_package_pricing.sql).
- **Quy trình Thu tiền khép kín & Xác nhận Doanh thu (`v1.8.5`):**
  - Tự động hiển thị giá gói niêm yết, cho phép chỉnh số tiền thực thu / giảm trừ tùy chỉnh và **nút bấm 1 chạm `-1.000.000đ (Trừ cọc Challenge)`** ngay tại cả 3 điểm phát sinh (**Check-in học viên → Thêm học viên nhanh**, **Học viên & Gói tập → Đăng ký học viên**, **Gia hạn & Nâng cấp gói**), đồng thời bỏ qua phiếu 0đ cho khách tập thử Trial.
  - Tự động gửi yêu cầu **Chờ xác nhận thu** theo thời gian thực (**Supabase Realtime**) lên huy hiệu đếm số trực tiếp tại mục **Doanh thu**, menu **ADMIN**, **Trang chủ** và thông báo **Xem ngay** trên máy Quản lý (`admin`).
  - Khi Quản lý bấm **Xác nhận đã thu**, hệ thống thực thi giao dịch nguyên tử chống trùng lặp (`confirm_payment_request` RPC), tự động sinh đồng thời **Phiếu thu ở Doanh thu** (`revenue_orders`) và **Phiếu Thu ở Chi và thu** (`cashflow_entries`). Xem hướng dẫn chạy SQL migration tại [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) ([`supabase/migrations/20261201_payment_confirmations.sql`](./supabase/migrations/20261201_payment_confirmations.sql)).
- **Hỗ trợ đa nền tảng macOS `.dmg` & GitHub Actions (`v1.8.3` → `v1.8.4`):**
  - Đóng gói native **macOS `.dmg`** cho cả **Apple Silicon (`arm64`)** và **Intel (`x64`)** thông qua workflow tự động [`.github/workflows/build-mac.yml`](./.github/workflows/build-mac.yml) chạy trực tiếp từ GitHub Actions mà không cần máy Mac vật lý, giữ nguyên 100% tính năng, giao diện Dark Mode, RBAC và Supabase Realtime giống Windows.
  - Tinh chỉnh menu gốc macOS (`Edit` hỗ trợ đầy đủ `Cmd+C`/`V`/`X`/`A`/`Z`), icon Dock & Menu Bar sắc nét (`18×18`), vòng đời cửa sổ (`activate` / `Cmd+Q`), fallback `safeStorage` Keychain an toàn và hiển thị nhãn phím tắt `Cmd` tự động trên macOS (`Ctrl` trên Windows). Xem hướng dẫn chi tiết tại [`MACOS_BUILD_GUIDE.md`](./MACOS_BUILD_GUIDE.md).
- **Thương hiệu Happy Warriors & Trang chủ Visual Home Hub (`v1.8.1` → `v1.8.2`):**
  - **Đồng bộ nhận diện Happy Warriors trên toàn ứng dụng & Windows:** Logo chính thức (`icon.png`, `hw-logo-transparent.png`, `icon.ico` đa độ phân giải 16–256px) hiển thị sắc nét trên Header, Login, Taskbar, Titlebar, System Tray, Desktop shortcut và bộ cài NSIS; cửa sổ mở tối đa hóa mặc định và khóa vĩnh viễn giao diện Dark Mode.
  - **Trang chủ trung tâm điều hướng trực quan (`Trang chủ`):** Màn hình khởi động mặc định sau khi đăng nhập gồm Hero Banner chào mừng theo tên & vai trò, ngày chuẩn Việt Nam (`UTC+7`), nút tác vụ nhanh (`+ Check-in nhanh`, `+ Bán nước nhanh`), lưới thẻ vận hành (`Check-in học viên`, `Học viên & Gói tập`, `Chi và thu`, `Kiểm kê nước`, `Báo cáo Ads`) và khu vực **Quản trị hệ thống (Admin)** riêng biệt (`Bảng chấm công`, `Doanh thu` — ẩn hoàn toàn với Lễ tân).
- **Doanh thu, Sổ đơn học viên, Hoàn tiền Challenge & Phễu chuyển đổi (`v1.8.0` — Chỉ dành riêng cho Quản lý `admin`, thay thế 6 tab Google Sheets `HW Doanh thu`):**
  - **Bảo mật tuyệt đối 3 lớp (UI + IPC `requireAdmin()` + Supabase RLS `public.is_admin()`):** Toàn bộ doanh thu, hoa hồng, công nợ 2 đợt, voucher và phiếu chi hoàn tiền hoàn toàn ẩn và bị khóa khỏi tài khoản Lễ tân.
  - **3 Tab tài chính chuyên sâu đồng bộ Realtime:**
    - *Báo cáo Doanh thu:* 6 thẻ KPI (`DT Hoa hồng`, `Chi phí hoàn tiền`, `DT Thực nhận`, `Số đơn`, `Voucher`, `DT TB/Đơn`), thanh cảnh báo công nợ Đợt 2 & phiếu chờ chi 1 chạm, bảng tổng hợp đa tháng (nhấn chọn nhanh từng tháng) và biểu đồ **Phễu chuyển đổi 4 bước** (`Mess → Trial → Challenge → Lên gói chính thức`, tự đếm Trial từ Check-in).
    - *Sổ đơn & Công nợ:* Bộ lọc đa tiêu chí (`Tháng đang chọn` / `Tất cả`, `Chỉ Challenge`, `Còn nợ Đợt 2`, `Đã Pass`, `Có Voucher`, theo gói), nút **Thu Đợt 2** 1 chạm, hỗ trợ đồng bộ 1 chạm tạo hồ sơ & gói tập vào mục *Học viên & Gói tập* khi ghi nhận đơn mới.
    - *Phiếu chi hoàn tiền:* Tự động sinh mã `PC-xxx` an toàn (RPC `next_refund_voucher_code`), nút **Xác nhận đã chi** 1 chạm kèm tùy chọn đồng bộ tự động tạo phiếu Chi sang sổ *Chi và thu*, và bảng tổng hợp hoàn tiền theo tháng.
  - **Bảng giá 7 gói chính thức (`MEMBER`), Xuất CSV & Nhập CSV cũ:** Chỉnh sửa trực tiếp bảng giá 7 gói `MEMBER`, xuất CSV UTF-8 BOM, và nhập dữ liệu cũ từ `TTKH_TongHop.csv` & `PhieuChi_HoanTien.csv` (tự động sửa ngày serial Excel `46325`/`46350`, bỏ dòng trống `FALSE`, upsert mã `PC-xxx` không trùng lặp).
- **Bảng chấm công, Tính lương & Danh bạ nhân sự (`v1.7.0` / `v1.7.1` — Chỉ dành riêng cho Quản lý `admin`, thay thế 14 tab Google Sheets `HW Bảng chấm công`):**
  - **Bảo mật tuyệt đối 3 lớp (UI + IPC `requireAdmin()` + Supabase RLS `public.is_admin()`):** Tài khoản Lễ tân hoàn toàn không thấy và không thể truy vấn/ghi dữ liệu lương, số tài khoản ngân hàng hay bảng chấm công.
  - **3 Tab chuyên sâu đồng bộ Realtime:**
    - *Bảng chấm công tháng:* Ma trận cố định cột trái (`STT`, `Mã NV`, `Họ và Tên`, `Chức vụ`) × ngày 1..31 (tô nổi Chủ Nhật & Hôm nay) × cột tổng hợp sống bên phải (`Tổng x`, `N`, `OT1`, `TC1`, `Lễ`, `Công quy đổi`). Hỗ trợ 2 chế độ nhập siêu nhanh (`Cọ tô nhanh` 1 chạm + `Chọn từng ô` / chuột phải), nút `Điền OFF Chủ Nhật` 1 chạm, lọc nhân sự đã nghỉ và `Khóa tháng`.
    - *Bảng lương & Phiếu lương:* 4 thẻ KPI tổng quỹ lương/nhân sự/tăng ca & Lễ/tạm ứng & tiến độ trả lương, bảng lương có hàng tổng cộng, nút đánh dấu đã trả 1 chạm (hoặc `Trả tất cả`), modal **Điều chỉnh lương** (lương riêng theo tháng, phụ cấp, KPI, Lễ/Tết, bonus, BHXH, thuế, vi phạm, tạm ứng với xem trước thực nhận tức thì) và **Phiếu lương cá nhân** (mô phỏng thẻ BLT kèm Copy STK & `In / Xuất phiếu lương`).
    - *Thông tin nhân sự:* Quản lý danh bạ, mức lương thỏa thuận, thông tin ngân hàng (copy SĐT & STK 1 chạm), tự động sinh mã `NVxxx` an toàn qua RPC `next_employee_code()`, ẩn nhân sự nghỉ việc mà không mất lịch sử lương.
  - **Nhập CSV cũ & Xuất CSV:** Hỗ trợ nhập `Thông_tin_nhân_sự.csv` (chuẩn hóa SĐT, số khoa học), bảng chấm công tháng (tự nhận diện bảng ngang `Tháng 7..11` lẫn bảng dọc `Tháng 6`), và `BLT7..10.csv`; xuất CSV UTF-8 BOM theo từng tab.
- **Kiểm kê nước — Kho nước, Găng tay/Băng đa & Kiểm kê tiền mặt (`v1.6.0` — thay thế hoàn toàn 6 tab Google Sheets `HW - Bảng kê nước`):**
  - **4 Tab vận hành đồng bộ thời gian thực:**
    - *Bán & Nhập nước:* 6 thẻ KPI doanh thu/lợi nhuận/lượt bán, thanh nhập nhanh 1 chạm (chọn `Bán hàng (chai)` / `Nhập hàng (thùng ×24)`, 4 chip loại nước kèm tồn kho sống, nút `Miễn phí` tự về `0₫`, `Ctrl+Enter` lưu nhanh) & sổ giao dịch có bộ lọc đa tiêu chí.
    - *Tổng kho & Kiểm nước:* Bảng tồn kho tự tính theo thời gian thực (tồn đầu, nhập, bán kèm số chai miễn phí, điều chỉnh, tồn sổ sách cảnh báo tồn thấp, giá trị tồn theo giá vốn), nút **+ Kiểm kho định kỳ** nhập đếm thực tế 4 loại nước cùng lúc (kèm tùy chọn Admin tự động tạo phiếu điều chỉnh tồn kho) và lịch sử kiểm kê kèm thống kê lệch kho.
    - *Găng tay & Băng đa:* 6 thẻ KPI, bảng kho 4 sản phẩm (`Găng Fighter`, `Găng BN`, `Băng đa Everlast`, `Băng đa Fighter`), form bán/nhập có nút 1 chạm **Giá vốn** cho HLV/ưu đãi học viên.
    - *Kiểm kê tiền mặt:* 4 thẻ KPI (`Số Dư Đầu Kỳ`, `Thu Bán Hàng (TM tự động)` liên kết trực tiếp với bán nước & phụ kiện, `Tổng Đã Chi / Rút`, `Số Dư Sổ Sách Hiện Tại`), thanh nhập phiếu kiểm quỹ/thu/chi nhanh với 5 nút mẫu, hiển thị chênh lệch thừa/thiếu trực tiếp.
  - **Bảo mật & Nhập CSV cũ (Admin):** Phân quyền RLS & RBAC chặt chẽ (Admin cấu hình giá/tồn đầu/số dư đầu kỳ, tạo điều chỉnh kho, sửa/xóa mọi dòng; Lễ tân chỉ sửa/xóa phiếu tự tạo trong hôm nay/hôm qua), xuất CSV UTF-8 BOM cho từng tab và trình **Nhập CSV cũ** hỗ trợ 4 file (`Giao_Dịch_Nước.csv`, `Tổng_Kho_Kiểm_Nước.csv`, `Quản_lý_găng_tay.csv`, `Kiểm_Kê_Tiền_Mặt.csv`).
- **Chi và thu — Sổ quỹ Thu / Chi (`v1.5.0` — thay thế hoàn toàn Google Sheets `Phiếu chi — Tháng 6..11`):**
  - **Tổng quan tháng & Nhập nhanh 1 chạm:** Điều hướng tháng/năm (`Tháng trước`, `Tháng sau`, `Tháng này`), 3 thẻ KPI (`TỔNG THU`, `TỔNG CHI`, `DOANH THU THUẦN` kèm tỷ lệ Chi/Thu), thanh nhập nhanh với 6 nút mẫu (`Doanh thu`, `Giặt khăn`, `3 bình nước`, `Hoàn tiền thử thách`, `Camera / Cloud`, `Tiền nhà`), tự động gợi ý danh mục theo nội dung, tự format dấu chấm hàng nghìn khi gõ (`Ctrl+Enter` lưu nhanh).
  - **2 Tab phân tích chuyên sâu:**
    - *Sổ Thu - Chi tháng:* Lọc theo tìm kiếm / Thu-Chi / Danh mục / Nguồn tiền, cột `Doanh thu theo ngày` nhóm trực quan theo từng ngày, thanh tổng chân bảng, xuất CSV UTF-8 BOM.
    - *Cơ cấu Chi & Theo ngày:* Biểu đồ thanh ngang xếp hạng cơ cấu khoản Chi & Thu theo danh mục + bảng tổng hợp dòng tiền theo từng ngày phát sinh.
  - **Bảo mật & Nhập CSV cũ (Admin):** Phân quyền RLS & RBAC chặt chẽ (Quản lý sửa/xóa mọi dòng; Lễ tân chỉ sửa/xóa phiếu tự tạo trong hôm nay/hôm qua), đồng bộ Realtime tức thì giữa 2 máy, và trình **Nhập CSV cũ** hỗ trợ cả định dạng gộp (`Tháng 9–11`) lẫn bảng 2 cột trái-phải cũ (`Tháng 6–8` với tùy chọn `×1.000` và kế thừa ngày trống).
- **Học viên & Gói tập (`v1.4.0` — thay thế hoàn toàn `TTKH`, `THEO_DÕI_HẾT_HẠN` & `NHẬP_LIỆU`):**
  - **Danh sách học viên:** 4 thẻ KPI lọc nhanh 1 chạm (`Tổng học viên`, `Đang hoạt động`, `Sắp hết hạn / buổi`, `Challenge đang theo dõi`), bảng gọn 1 dòng/Mã KH duy nhất (không bao giờ báo nhầm hết hạn khi học viên đã nâng cấp gói), xuất CSV chuẩn UTF-8 BOM.
  - **Theo dõi hết hạn & Gia hạn:** 3 phân nhóm hành động (`Cần gia hạn gấp`, `Challenge cần chuyển đổi`, `Đã hết hạn / Hết buổi`) với nút copy SĐT & nút **Gia hạn / Nâng cấp** 1 chạm.
  - **Ngăn kéo Chi tiết & 3 Modal tập trung:** Đăng ký học viên mới (tự cấp `KHxxxx`, cảnh báo mềm trùng SĐT, 7 gói chính thức không có `PT 1:1`), Gia hạn / Nâng cấp giữ nguyên `Mã KH`, Bảo lưu / Kích hoạt lại tự cộng dồn ngày hạn, lịch sử gói tập & 30 lượt Check-in gần nhất; phân quyền Admin sửa/xóa gói & xóa học viên an toàn.
- **Đồng bộ đám mây thời gian thực (Supabase PostgreSQL + Auth + Realtime):**
  - 2 máy tính tại phòng tập (Quản lý & Lễ tân) dùng chung 1 bộ cài `.exe`, mọi lượt check-in / lịch Trial / cập nhật gói tập đồng bộ tức thì; Quản lý có thể theo dõi từ xa tại nhà.
  - Phiên đăng nhập được mã hóa cục bộ an toàn bằng Electron `safeStorage` (`%AppData%\hw-manager\auth-session.enc`).
  - Xem hướng dẫn thiết lập chi tiết tại [`SUPABASE_SETUP.md`](./SUPABASE_SETUP.md) và script SQL tại [`supabase/schema.sql`](./supabase/schema.sql).
- **Phân quyền vai trò (RBAC — Quản lý & Lễ tân):**
  - **Quản lý (`admin`):** Toàn quyền truy cập mọi phân hệ bao gồm `QUẢN TRỊ (ADMIN)`, toàn bộ khóa API (Meta, Gemini, Google Sheets, Supabase) và công cụ **Nhập dữ liệu CSV cũ**.
  - **Lễ tân (`receptionist`):** Ẩn hoàn toàn khu vực `QUẢN TRỊ (ADMIN)` và các khóa API nhạy cảm trong Cài đặt; tập trung thao tác vận hành hằng ngày (Check-in, Thời khóa biểu tuần, Điểm danh tháng, Báo cáo Ads).
- **Check-in học viên (Active — thay thế hoàn toàn quy trình 12 tab Google Sheets):**
  - **Check-in nhanh:** 2 chế độ *Hội viên* (tìm nhanh theo Tên / Mã KH / SĐT, thẻ trạng thái gói & cảnh báo sắp hết buổi/hết hạn, nút `+ Thêm nhanh HV`) và *Khách tập thử (Trial)* + cột *Lịch & Check-in hôm nay* xác nhận đến 1 chạm.
  - **Thời khóa biểu tuần:** Lưới 8 khung giờ cố định × Thứ Hai → Chủ Nhật (`UTC+7`), lọc theo HLV & loại khách, thêm lịch trực tiếp tại ô, nhấn thẻ học viên để đổi trạng thái / HLV / ghi chú.
  - **Điểm danh tháng:** 4 KPI tổng quan (`Tổng học viên`, `Tổng lượt check-in`, `TB buổi / HV`, `Chuyên cần ≥ 8 buổi`), bảng ma trận cố định cột trái × ngày 1..31, xuất CSV.
  - **Lịch sử & Trial:** Bộ lọc đa tiêu chí, cập nhật trạng thái trực tiếp, lịch sử người nhập, xuất CSV và công cụ **Nhập dữ liệu CSV cũ** (`TTKH.csv`, `CHECK_IN.csv`, `TRIAL.csv` — tự động gộp trùng Mã KH).
- **Báo cáo Ads (Giữ nguyên 100% tính năng v1.2.1):**
  - Quét hội thoại Fanpage (`UTC+7`), nhận diện nguồn Ads chính xác qua `Icon Ads`, phân tích bằng Gemini AI, cửa sổ `Biểu đồ` mở theo nhu cầu, xuất CSV & đồng bộ Google Sheets 8 cột chuẩn.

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
  - `config.json`: Cấu hình ứng dụng (`Meta`, `Gemini`, `Google Sheets`, `Supabase`, `adMarkerRules`, giao diện) — tương thích ngược hoàn toàn từ `v1.0.0` → `v1.3.0`
  - `auth-session.enc`: Phiên đăng nhập Supabase được mã hóa bằng Windows DPAPI (`safeStorage`)
  - `credentials.json`: Khóa Google Service Account được xác thực
  - `logs\hw-manager.log`: Nhật ký hoạt động (tự động che giấu Token / API Key / Supabase Anon Key)

---

## 3. Đóng gói file cài đặt Windows (`.exe`)

```powershell
npm.cmd run build:win
```

Kết quả xuất ra tại thư mục `dist/`:
1. `HW-Manager-Setup-1.8.6-x64.exe` — Bộ cài đặt **NSIS** chuẩn người dùng thường (`perMachine: false`, không cần quyền Admin).
2. `HW-Manager-Portable-1.8.6-x64.exe` — Bản **Portable** chạy ngay không cần cài đặt.

---

## 4. Đóng gói & cài đặt trên macOS (`.dmg`)

- **Build tự động từ Windows qua GitHub Actions:** Chạy workflow **Build macOS (.dmg)** ([`.github/workflows/build-mac.yml`](./.github/workflows/build-mac.yml)) để xuất ra:
  - `HW-Manager-1.8.6-arm64.dmg` (Mac chip Apple Silicon M1–M4)
  - `HW-Manager-1.8.6-x64.dmg` (Mac chip Intel)
- **Build trực tiếp trên máy Mac (nếu có):** `npm run build:mac` (cả 2 kiến trúc), `npm run build:mac:arm64` hoặc `npm run build:mac:x64`.
- Xem chi tiết từng bước cài đặt & xử lý Gatekeeper tại [`MACOS_BUILD_GUIDE.md`](./MACOS_BUILD_GUIDE.md).
