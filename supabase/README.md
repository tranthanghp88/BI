# Thiết lập tài khoản và lịch sử BI

1. Tạo project Supabase riêng cho BI. Bật xác thực email và tắt tự đăng ký trong phần cấu hình Authentication.
2. Chạy [migration](migrations/202612040001_scan_history.sql) trong SQL Editor của project BI. Migration tạo bảng riêng, quyền truy cập theo chủ báo cáo và tác vụ dọn dữ liệu hết hạn mỗi 15 phút.
3. Trong Authentication → Users, tạo tài khoản với email nội bộ dạng `<mã-nhân-viên>@bi.skst.vercel.app`, mật khẩu riêng và bật xác nhận email khi tạo. Giao mật khẩu qua kênh riêng. Người dùng nhập mã nhân viên và mật khẩu trong app. Email nội bộ không có hộp thư. Quản trị viên xử lý đặt lại mật khẩu.
4. Thêm `BI_SUPABASE_URL` và `BI_SUPABASE_PUBLISHABLE_KEY` vào Vercel rồi triển khai lại. Dùng khóa `sb_publishable_`. Không đưa Secret key hoặc service_role key vào web, file EXE hay repo.
5. Với bản desktop, tạo `bi-cloud.local.json` ở thư mục gốc của mã nguồn theo mẫu dưới đây, rồi build lại EXE. Bản chạy cục bộ bằng npm cũng đọc file này. Web và EXE dùng cùng Project URL để mở cùng báo cáo.

```json
{
  "url": "https://PROJECT-REF.supabase.co",
  "publishableKey": "sb_publishable_..."
}
```

Báo cáo được lưu khi người dùng bấm **Lưu báo cáo**. Dữ liệu đồng bộ gồm bảng KPI đã chọn, bộ lọc và màu. Ảnh nguồn và các file Excel/PNG đã tải không được tải lên. Supabase ẩn báo cáo đúng 30 ngày sau khi lưu và xóa khỏi bảng trong lần dọn tiếp theo.

**Làm mới** chỉ xóa phiên quét cục bộ. Tải Excel hoặc PNG nếu muốn giữ báo cáo quá 30 ngày.
