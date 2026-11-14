# Frontend vCraft

**Trạng thái: chưa triển khai.** Stack đã chọn: React SPA dựng bằng Vite, React Router, TanStack Query, CSS tự viết, TypeScript; lý do ở [kiến trúc](../../docs/architecture.md). `src/features/` là chỗ đặt tính năng khi bắt đầu code; hiện không có màn hình hoặc lệnh chạy web.

Tổ chức theo các tên tính năng trong [kiến trúc](../../docs/architecture.md). Mỗi tính năng giữ UI, logic tương tác và việc gọi API liên quan gần nhau; tách thành phần dùng chung khi đã có nhu cầu thực tế. Phần dùng chung gồm lớp gọi API bằng `fetch`, định tuyến, bố cục và biến CSS của bộ nhận diện.

Frontend chịu trách nhiệm hiển thị, form, validation hỗ trợ người dùng, request và phản hồi tải/rỗng/lỗi/thành công. Backend vẫn quyết định quyền và quy tắc nghiệp vụ. Dùng fetch/AJAX và API JSON để cập nhật phần giao diện cần thiết theo tiêu chí chấm điểm.

Khi code, cập nhật [docs tính năng](../../docs/features/README.md): cách sử dụng, màn hình/thành phần chính, dữ liệu/state, request/response thực tế và cách UI cập nhật. Giải thích các điểm nối với backend; áp dụng [quy ước docs](../../docs/documentation.md).

Khi dựng khung ứng dụng theo [hướng dẫn phát triển](../../docs/development.md), thêm tại đây lệnh cài đặt, chạy, build, kiểm tra, biến môi trường và liên kết cấu hình thực tế.
