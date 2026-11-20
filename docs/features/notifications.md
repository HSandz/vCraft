# Thông báo trong ứng dụng

## Trạng thái và cách dùng

Thông báo có ở menu tài khoản trên header và menu toàn màn hình trên điện thoại; `/thong-bao` mở hộp thư của phiên đang đăng nhập. Danh sách ghi rõ ngày, trạng thái chưa đọc, nội dung và liên kết liên quan. Người dùng có thể đánh dấu một mục hoặc tất cả đã đọc. Sau phản hồi máy chủ, danh sách và số chưa đọc được nạp lại.

Màn hình dùng `QueryContent` chung: đang tải có nhãn, danh sách rỗng có giải thích, lỗi có nút thử lại, dữ liệu thành công hiển thị danh sách và số chưa đọc. Khi lệnh ghi đang gửi, các nút bị khóa; lỗi được báo tại màn hình. Gặp 409, truy vấn được làm mới.

## Luồng frontend và API

[Header](../../apps/web/src/components/chrome.tsx) lấy số chưa đọc từ [notifications API](../../apps/web/src/features/notifications/api.ts), cache theo tài khoản và làm mới định kỳ. [Hộp thông báo](../../apps/web/src/features/notifications/page.tsx) gọi `GET /api/notifications`; `POST /api/notifications/read` với `{ "ids": ["<uuid>"] }` đánh dấu các mục được chọn, bỏ `ids` để đánh dấu tất cả. Lệnh ghi cần header CSRF, thành công trả 204. Liên kết của thông báo được chuẩn hóa thành đường dẫn nội bộ trước khi điều hướng.

Thông báo về kiểm duyệt, báo giá và đơn hàng được tạo cùng giao dịch nghiệp vụ. [NotificationsService](../../apps/api/src/modules/notifications/notifications.service.ts) nhận `EntityManager`; nếu nghiệp vụ rollback thì thông báo cũng rollback. Mỗi dòng `notifications` gắn `accountId`, loại, tiêu đề, nội dung, liên kết và mốc đã đọc. Đọc/đánh dấu luôn lọc theo tài khoản phiên, không nhận tài khoản từ client. Controller cho tài khoản pending/rejected/active đọc thông báo của mình.

## Kiểm tra và giới hạn

[community-map.test.mjs](../../tests/integration/community-map.test.mjs) kiểm quyền đọc/đánh dấu; [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) kiểm thông báo trong luồng đơn. E2E không gian kiểm header/trang đích và KB-03…KB-07. Chạy bằng `npm run test:integration` và `npm run test:e2e`; kết quả cuối ở [development](../development.md#ket-qua). Chưa có realtime hoặc email.
