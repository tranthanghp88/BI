# Thiết lập tài khoản và lịch sử BI

1. Tạo project Supabase riêng cho BI. Bật xác thực email và tắt tự đăng ký trong phần cấu hình Authentication.
2. Chạy [migration lịch sử](migrations/202612040001_scan_history.sql) và [migration danh sách & siêu thị](migrations/202612200001_account_preferences.sql) trong SQL Editor của project BI. Các migration tạo bảng riêng có RLS theo chủ tài khoản (tách danh sách NV/NH và siêu thị khỏi `user_metadata` để tránh phình JWT) và tác vụ dọn lịch sử hết hạn mỗi 15 phút.
3. Trong Authentication → Users, tạo tài khoản với email nội bộ dạng `<mã-kho>@bi.skst.vercel.app`, mật khẩu riêng và bật xác nhận email khi tạo. Mã kho có ít nhất 2 ký tự và dùng chữ cái không dấu, số, dấu gạch ngang hoặc gạch dưới. Giao mật khẩu qua kênh riêng. Người dùng nhập mã kho và mật khẩu trong app. Email nội bộ không có hộp thư. Quản trị viên xử lý đặt lại mật khẩu.
4. Thêm `BI_SUPABASE_URL` và `BI_SUPABASE_PUBLISHABLE_KEY` vào Vercel rồi triển khai lại. Dùng khóa `sb_publishable_`. Không đưa Secret key hoặc service_role key vào web, file EXE hay repo.
5. Với bản desktop, tạo `bi-cloud.local.json` ở thư mục gốc của mã nguồn theo mẫu dưới đây, rồi build lại EXE. Bản chạy cục bộ bằng npm cũng đọc file này. Web và EXE dùng cùng Project URL để mở cùng báo cáo.

```json
{
  "url": "https://PROJECT-REF.supabase.co",
  "publishableKey": "sb_publishable_..."
}
```

Báo cáo được lưu khi người dùng bấm **Lưu báo cáo**. Dữ liệu đồng bộ gồm bảng KPI đã chọn, bộ lọc và màu. Ảnh nguồn và các file Excel/PNG đã tải không được tải lên. Supabase ẩn báo cáo đúng 30 ngày sau khi lưu và xóa khỏi bảng trong lần dọn tiếp theo.

**Lưu danh sách** đồng bộ danh sách nhân viên, ngành hàng và trạng thái bộ lọc theo tài khoản BI giữa desktop và web. Khi mở bản cập nhật trên thiết bị đã lưu danh sách, app chuyển danh sách cũ vào tài khoản nếu tài khoản chưa có dữ liệu này. Mục danh sách vẫn dùng bản lưu trên thiết bị khi mất kết nối.

**Làm mới** chỉ xóa phiên quét cục bộ. Tải Excel hoặc PNG nếu muốn giữ báo cáo quá 30 ngày.
