# BI - Sức khỏe siêu thị

Ứng dụng chạy cục bộ để đọc ảnh báo cáo thi đua, chọn ngành hàng và nhân viên, kiểm tra dữ liệu OCR, rồi xuất Excel theo bố cục của ảnh `2.jpg`.

## Chạy ứng dụng

**Tài khoản và lịch sử BI:** xem [hướng dẫn thiết lập Supabase](supabase/README.md). Khách vẫn có thể quét và xuất file.

**Bản web trên Vercel:** import repo và giữ cấu hình trong `vercel.json`. Lệnh `npm run build:web` tạo site tĩnh trong `dist`. Trình duyệt tải bộ OCR tiếng Việt và tiếng Anh ở lần quét đầu, rồi xử lý ảnh và tạo Excel/PNG trên thiết bị. Bảng gần nhất được lưu riêng theo trình duyệt và địa chỉ web.

**Bản desktop Windows 64-bit:** nhấp đúp `outputs\BI-Suc-khoe-sieu-thi-Desktop-62117.exe`. App chạy trong cửa sổ riêng và dùng Microsoft Edge WebView2 Runtime của Windows để hiển thị giao diện. Lần mở đầu, app giải nén bộ chạy vào `%LOCALAPPDATA%\BI-Suc-khoe-sieu-thi\Runtime`. Các lần sau dùng lại bộ chạy đó. Đóng cửa sổ để thoát. Hãy đóng bản desktop cũ trước khi mở bản mới.

**Cách dễ nhất:** nhấp đúp `Mo_BI_Suc_khoe_sieu_thi.cmd` trong `C:\BI`. App sẽ tự mở trên trình duyệt. Giữ cửa sổ lệnh mở trong lúc sử dụng; đóng cửa sổ khi dùng xong.

Nếu muốn chạy bằng lệnh, mở Terminal trong `C:\BI` và dùng `npm run dev` hoặc `npm start`, rồi mở `http://127.0.0.1:3000`.

Khi chuyển app sang máy khác, cần cài Node.js 20 trở lên và chạy `npm install` một lần trong thư mục app.

Nhập **Tên siêu thị** và **Ngày đổ báo cáo** theo dạng `dd/mm/yyyy`. Chọn ảnh bảng thi đua và quét. Kiểm tra số liệu, chọn kỳ báo cáo, ngành hàng, nhân viên và chỉ số, rồi bấm **Tải Excel** hoặc **Tải ảnh** để lưu toàn bảng dưới dạng PNG.

## Cách đọc dữ liệu

- App đọc các hàng ngành hàng, siêu thị và nhân viên trong ảnh dạng như `1.png`.
- Các ngành hàng đang thu gọn chỉ có số tổng cửa hàng. Muốn có số nhân viên, hãy mở rộng ngành hàng trong hệ thống gốc rồi quét thêm ảnh hoặc thêm dòng thủ công trong app.
- Tỷ lệ dự kiến hoàn thành lấy đúng từ ảnh, không tính lại bằng Lũy kế / Target.
- Cột **Hoàn thành dự kiến** luôn có trong bảng xem trước và Excel. Trong Excel, tỷ lệ từ 100% trở lên có chữ màu xanh, dưới 100% có chữ màu đỏ; màu tự cập nhật khi sửa giá trị.
- Bạn có thể chọn màu nền và màu chữ cho hai mức hoàn thành trong app. File Excel dùng đúng các màu đã chọn. Tiêu đề bảng bắt đầu từ cột C; ngày đổ báo cáo hiển thị ở đầu bảng.
- Excel hiển thị ô trống khi ảnh không có giá trị tương ứng.
- Dữ liệu lần quét gần nhất được lưu trong trình duyệt trên máy này để bạn mở lại và tiếp tục chỉnh sửa. Ảnh và dữ liệu OCR không được gửi ra máy chủ ngoài.

Ảnh OCR có watermark hoặc chữ nhỏ có thể nhận dạng sai. Hãy xem phần **Kiểm tra & sửa OCR** trước khi dùng báo cáo.
