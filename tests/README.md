# Kiểm thử ứng dụng

**Trạng thái: chưa có kiểm thử ứng dụng vì chưa có ứng dụng.**

- `integration/`: kiểm tra các thành phần làm việc cùng nhau, chẳng hạn quyền + nghiệp vụ + CSDL. Theo [kiến trúc](../docs/architecture.md), kiểm thử này gọi HTTP vào API chạy trên PostgreSQL thật, gồm cả kiểm thử đồng thời gửi hai yêu cầu song song.
- `e2e/`: kiểm tra người dùng thao tác qua trình duyệt và nhận kết quả từ hệ thống thực; dự kiến dùng Playwright, ở mức Nên.
- Unit test đặt cạnh module.

Nếu công cụ kiểm thử của NestJS buộc kiểm thử tích hợp phải nằm trong `apps/api`, phiên dựng khung ứng dụng ghi vị trí thật vào đây và vào hướng dẫn phát triển.

Ưu tiên luồng báo giá, phân bổ nhiều hộ, chuyển trạng thái, quyền/chủ sở hữu, upload và truy xuất QR theo lô (sản phẩm cùng lô dùng chung QR, trang truy xuất hiển thị đúng nhật ký/ảnh của lô). Đối chiếu [yêu cầu](../docs/requirements.md) và ghi bằng chứng thực tế vào [coverage](../docs/coverage.md).

Kiểm thử công cụ khung repo nằm riêng tại `scripts/tests/`, không phải bằng chứng rằng nghiệp vụ ứng dụng đã chạy đúng. Khi bổ sung test ứng dụng, cập nhật lệnh trong [hướng dẫn phát triển](../docs/development.md) và CI.
