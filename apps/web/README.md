# Frontend vCraft

**Trạng thái: chưa triển khai, chưa chọn framework.** `src/features/` là chỗ đặt tính năng khi bắt đầu code; hiện không có màn hình hoặc lệnh chạy web.

Tổ chức theo các tên tính năng trong [kiến trúc](../../docs/architecture.md). Mỗi tính năng giữ UI, logic tương tác và việc gọi API liên quan gần nhau; tách thành phần dùng chung khi đã có nhu cầu thực tế. Chọn cấu trúc file con theo framework được xác nhận.

Frontend chịu trách nhiệm hiển thị, form, validation hỗ trợ người dùng, request và phản hồi tải/rỗng/lỗi/thành công. Backend vẫn quyết định quyền và quy tắc nghiệp vụ. Dùng fetch/AJAX và API JSON để cập nhật phần giao diện cần thiết theo tiêu chí chấm điểm.

Khi code, cập nhật [docs tính năng](../../docs/features/README.md): cách sử dụng, màn hình/thành phần chính, dữ liệu/state, request/response thực tế và cách UI cập nhật. Giải thích các điểm nối với backend; áp dụng [quy ước docs](../../docs/documentation.md).

Sau khi chọn stack, thêm tại đây lệnh cài đặt, chạy, build, kiểm tra, biến môi trường và liên kết cấu hình thực tế.
