# Thông báo trong ứng dụng

## Trạng thái và cách dùng

Hộp thông báo ở `/thong-bao` mở từ menu tài khoản trên mọi kích thước màn hình. Số chưa đọc và danh sách dùng cùng truy vấn theo phiên. Có thể đánh dấu từng mục hoặc tất cả; sau khi máy chủ xác nhận, frontend đọc lại danh sách và số chưa đọc. [Hộp thông báo](../../apps/web/src/features/notifications/page.tsx) Sau khi đăng nhập, gọi `GET /api/notifications` để nhận danh sách và số chưa đọc. `POST /api/notifications/read` với `{ "ids": ["<uuid>"] }` đánh dấu các thông báo của mình; bỏ `ids` để đánh dấu tất cả. Lệnh ghi cần header CSRF, thành công trả 204. Dùng cho thông báo kiểm duyệt, báo giá và đơn hàng; không gửi email.

## Luồng backend và dữ liệu

[NotificationsService](../../apps/api/src/modules/notifications/notifications.service.ts) được service nghiệp vụ gọi với `EntityManager`: ghi thông báo cùng giao dịch với quyết định, chào giá hoặc đơn. Nếu nghiệp vụ rollback, thông báo cũng rollback. Mỗi dòng `notifications` gắn `accountId`, loại, tiêu đề, nội dung, liên kết và mốc đã đọc. Đọc/đánh dấu luôn lọc theo tài khoản trong phiên; không nhận tài khoản từ client. [Controller](../../apps/api/src/modules/notifications/notifications.controller.ts) cho tài khoản pending/rejected/active đọc thông báo của mình.

## Kiểm tra và giới hạn

[community-map.test.mjs](../../tests/integration/community-map.test.mjs) kiểm quyền đọc/đánh dấu, [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) kiểm thông báo khi hủy đơn; chạy bằng `npm run test:integration`. Kết quả ở [development](../development.md#ket-qua). Liên kết màn hình là hợp đồng cho frontend tương lai, hiện chưa điều hướng được đến nghiệp vụ. Chưa có realtime hoặc email.
