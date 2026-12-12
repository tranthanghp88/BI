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
- Dữ liệu lần quét gần nhất được lưu trong trình duyệt trên máy này để bạn mở lại và tiếp tục chỉnh sửa. OCR chạy trên thiết bị. Khi người dùng chọn xác minh bằng Gemini, trình duyệt gửi riêng vùng ô đã chọn.

### Duyệt OCR trong Báo cáo tổng quan

- Quét ảnh, mở bảng **Kiểm tra kết quả OCR**, rồi chọn **Nhập ô đã duyệt**. Xanh là ô đủ tin cậy, vàng cần đối chiếu, đỏ là ô thiếu hoặc có lỗi kiểm tra. Ô để trống được giữ trống. Số 0 phải xuất hiện trong nguồn hoặc được nhập rõ ràng.
- Bấm tên trường để thấy vùng ảnh nguồn. Có thể sửa trực tiếp, chọn **Khoanh vùng**, quét lại ô hoặc quét lại các ô lỗi có vùng đã xác định. Chọn kết quả đọc lại rồi tích **Duyệt**. Duyệt mã và tên trước khi nhập số liệu của nhân viên đó.
- Ngưỡng mặc định là 95% để chấp nhận và dưới 85% để thử lại cục bộ. Có thể đổi trong **Cài đặt OCR** cho lượt tiếp theo. Ô không có confidence từ engine hiển thị dấu gạch ngang. Công thức Thực hiện/Target dùng để đối chiếu cột hoàn thành thực tế khi có đủ dữ liệu. Cột dự kiến lấy từ ảnh nguồn.
- Khi lưu vùng tùy chỉnh, trình duyệt chỉ lưu tọa độ theo mẫu, vị trí dòng và trường. Dùng lại vùng khi ảnh có cùng bố cục. Kiểm tra vị trí trước khi quét. Cache OCR theo hash ảnh và ngưỡng chỉ tồn tại trong phiên app.

### Xác minh tùy chọn bằng Gemini trên web

Đặt `BI_GEMINI_API_KEY` và `BI_GEMINI_MODEL` trong biến môi trường phía máy chủ Vercel. Dùng model có hỗ trợ ảnh và JSON Schema, được bật cho tài khoản. Endpoint dùng cấu hình Supabase hiện có để kiểm tra phiên đăng nhập BI. Đặt thêm hạn mức trên tài khoản Gemini vì giới hạn theo người dùng ở endpoint chỉ áp dụng trong từng tiến trình máy chủ.

Khi được cấu hình, chọn ô nghi ngờ, tích đồng ý gửi vùng ảnh và bấm **Xác minh với Gemini**. Chỉ vùng đã chọn được gửi. Kết quả là một đề xuất để người dùng xác nhận. Gemini mặc định tắt, khóa API nằm phía máy chủ và trình duyệt giữ kết quả xác minh lặp lại trong lượt duyệt hiện tại. Khách và bản desktop tiếp tục dùng OCR cục bộ.

### Kết quả kiểm thử OCR

Đo cục bộ với cùng bộ Tesseract tiếng Việt và tiếng Anh, gồm sáu ảnh nguồn từng dùng để nghiệm thu. Đối chiếu trực tiếp 37 ô số và 13 ánh xạ dòng với ảnh. Mẫu này chưa được người dùng duyệt làm bộ chuẩn chính thức.

| Chỉ số | Trước | Sau |
| --- | ---: | ---: |
| Ô số khớp tuyệt đối | 34/37 | 37/37 |
| Ánh xạ đúng dòng được kiểm tra | 12/13 | 13/13 |
| Ký tự sai trong tên đã đối chiếu | 0/56 | 0/56 |
| OCR trung bình mỗi ảnh trong một lượt đo cục bộ | 6,48 giây | 5,75 giây |
| Lượt gọi Gemini | 0 | 0 |

Tesseract từng đọc mã có thêm một chữ số ở đầu dòng. Bản mới quét riêng mã trong ảnh để xác nhận trước khi ghép. Trong lượt thử, 209/373 ô được đưa vào diện cần kiểm tra hoặc còn lỗi. Đây là tỷ lệ cần duyệt, chưa phải tỷ lệ người dùng phải sửa. Thời gian của một lượt đo chưa đủ để suy rộng sang thiết bị hoặc mẫu ảnh khác. Chưa hiệu chỉnh ngưỡng bằng tập dữ liệu lớn đã được xác nhận.
