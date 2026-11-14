# Tiêu chí chấm điểm

## Bảng tiêu chí gốc

Giữ nguyên nội dung và hệ số từ ảnh trong đề; bảng dưới là Markdown có thể tìm kiếm và chỉnh sửa. Các mã G01–G09 chỉ phục vụ đối chiếu trong repo.

| Mã | STT | Tiêu chí chấm điểm | Hệ số |
| --- | ---: | --- | ---: |
| G01 | 1 | Chức năng và các features đã cài đặt | 0.35 |
| G02 | 2 | Thiết kế: Logic, dễ sử dụng | 0.1 |
| G03 | 3 | Giao diện: Responsive, đẹp, hiện đại, có bản sắc, đặc trưng nhận dạng thương hiệu nổi bật | 0.2 |
| G04 | 4 | Hiệu năng: Sử dụng fetch hoặc AJAX để tải bộ phận, không tải lại, backend API, sử dụng dữ liệu JSON, cập nhật DOM trên frontend. | 0.1 |
| G05 | 5 | Phong cách lập trình: Sử dụng mẫu thiết kế, tách biệt mã tạo giao diện và mã xử lý nghiệp vụ, tổ chức gói thư viện, trình bày và chú thích mã, ... | 0.05 |
| G06 | 6 | Xử lý nhập liệu: Kiểm tra hợp thức, tự động điền, gợi ý, chuyển đổi, ... | 0.05 |
| G07 | 7 | An ninh: Xác thực, quản lý phiên, điều khiển truy cập, mã hóa, ... | 0.05 |
| G08 | 8 | Viết lại và/hoặc định tuyến URL | 0.05 |
| G09 | 9 | Thao tác CSDL theo lập trình hướng đối tượng và độc lập CSDL | 0.05 |
| Tổng | | | 1.00 |

## Bằng chứng nhóm nên chuẩn bị

Bảng này là hướng dẫn kiểm tra của repo, không thay thế hoặc bổ sung hệ số của giảng viên. Bằng chứng thực tế (kiểm thử tích hợp, E2E, kết quả chạy) ghi ở [coverage](coverage.md) và [hướng dẫn phát triển](development.md); phần chưa đo hoặc chưa chạy được nêu rõ ở đó.

| Mã | Bằng chứng gợi ý |
| --- | --- |
| G01 | Demo chức năng thực, dữ liệu được lưu, kiểm tra luồng chính và trường hợp lỗi liên quan. |
| G02 | Thao tác, điều hướng và phản hồi rõ ràng; người mới thực hiện được kịch bản demo. |
| G03 | Kiểm tra các kích thước màn hình phù hợp, hình ảnh, nhận diện và trạng thái UI. |
| G04 | Quan sát request API JSON và phần UI thay đổi, không tải lại toàn trang cho các thao tác đã chọn. |
| G05 | Review cấu trúc và trách nhiệm; giải thích mẫu thiết kế thực sự dùng, code và chú thích có ích. |
| G06 | Kiểm tra dữ liệu hợp lệ/không hợp lệ và hỗ trợ nhập liệu phù hợp; backend không chỉ dựa vào frontend. |
| G07 | Kiểm tra xác thực, phiên, quyền/chủ sở hữu và bảo vệ dữ liệu theo cơ chế đã triển khai. |
| G08 | Mở URL trực tiếp, điều hướng và xử lý URL không hợp lệ theo router thực tế. |
| G09 | Review lớp truy cập dữ liệu, cách sử dụng đối tượng và sự tách biệt khỏi SQL/driver cụ thể. |

Có thể giữ hình ảnh hoặc kết quả thực trong docs tính năng khi hữu ích, nhưng không dùng ảnh thay bảng văn bản. Kiểm tra tự động repo không tự chấm đạt các tiêu chí trên.
