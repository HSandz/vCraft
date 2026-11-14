# Tài khoản và phân quyền

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nghiệp vụ chưa triển khai lại** (SEC-01; [SRS](../srs.md)). Đăng ký khách mua, đăng nhập/đăng xuất, đổi mật khẩu, phiên máy chủ, tạm khóa/mở khóa và phân quyền. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

Máy khách gọi `POST /api/auth/login`, nhận cookie HttpOnly rồi dùng cookie cho các API riêng tư. Mọi lệnh ghi cần `X-vCraft-Request: 1`. BQL tạm khóa tài khoản qua API quản trị: service khóa dòng tài khoản, hủy phiên, ghi lịch sử và cập nhật các yêu cầu/chào giá liên quan trong giao dịch. Cookie cũ nhận 401 ở lần gọi tiếp theo. Tài khoản BQL tạo bằng `npm run db:seed`.

## Frontend

Hiện chỉ có [khung kiểm tra kết nối](../../apps/web/src/app.tsx), chưa có màn hình của tính năng này. Có thể kiểm chứng API bằng máy khách HTTP hoặc các bài tích hợp. Khi làm frontend mới, giữ hợp đồng API, hiển thị lỗi 422 theo trường và xử lý 401/403/409; cần kiểm tra lại responsive, tải/rỗng/lỗi/thành công và luồng người dùng.

## Backend

| Endpoint | Quyền | Mô tả |
| --- | --- | --- |
| `POST /api/auth/register` | công khai | Tạo khách mua, đăng nhập luôn; email trùng (khác kiểu chữ) → 422 tại `email` |
| `POST /api/auth/login` | công khai | Cookie `vb_session` HttpOnly, SameSite=Lax (Secure khi `PUBLIC_BASE_URL` là https). Sai → 401 chung (QT-TK-03); 5 lần sai trong 15 phút → 429 |
| `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` | mọi trạng thái đăng nhập | Đổi mật khẩu hủy các phiên khác, giữ phiên hiện tại |
| `GET /api/admin/accounts`, `POST …/:id/suspend|unsuspend|reset-password` | BQL | Chỉ khách mua và nhà vườn; tạm khóa cần lý do |

Cơ chế ([auth.guard.ts](../../apps/api/src/modules/auth/auth.guard.ts)): guard toàn cục chạy theo thứ tự phiên → trạng thái tài khoản → vai trò (QT-CH-01); endpoint mặc định cần đăng nhập và tài khoản **Hoạt động**, endpoint công khai đánh dấu `@Public()`, nhóm endpoint phần đăng ký của nhà vườn mở thêm `@AllowStatuses('pending','rejected')`. Mỗi yêu cầu nạp lại phiên và tài khoản từ CSDL nên duyệt/khóa có hiệu lực ngay (QT-TK-10). Phiên hết hạn sau 24 giờ không hoạt động; CSDL chỉ giữ SHA-256 của mã phiên (`sessions`). Mật khẩu băm argon2id ([password.ts](../../apps/api/src/modules/auth/password.ts)). Mọi lệnh ghi thiếu header `X-vCraft-Request: 1` bị `403 CSRF_REJECTED`. Khi email không tồn tại, hệ thống vẫn băm một mật khẩu giả để thời gian phản hồi không lộ email. Mẫu Observer ([account-events.ts](../../apps/api/src/modules/auth/account-events.ts)) cho phép `quotations` phản ứng khi tạm khóa mà `auth` không biết về báo giá.

## Dữ liệu và ràng buộc

`accounts` (email duy nhất, lưu chữ thường; vai trò `buyer|artisan|admin`; trạng thái `pending|rejected|active|suspended`; đếm lần đăng nhập sai) và `sessions` (băm mã phiên duy nhất, `lastActiveAt`). Lịch sử đổi trạng thái ghi ở `status_history` dùng chung. Chỉ mục duy nhất ở CSDL là chốt chặn cuối cho email trùng khi hai đăng ký chạy song song.

## Quyết định thiết kế

Phiên ở máy chủ thay JWT để hủy ngay khi đăng xuất/khóa/đổi mật khẩu (QT-TK-04, [kiến trúc](../architecture.md)). Không bật CORS: web và API cùng địa chỉ gốc, cookie SameSite=Lax cộng header tùy biến ngăn giả mạo yêu cầu.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [auth-artisans.test.mjs](../../tests/integration/auth-artisans.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Đăng nhập sai, CSRF, hủy phiên, vai trò, trạng thái chờ duyệt và kiểm duyệt đồng thời. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend, luồng trình duyệt và nghiệm thu người dùng còn chờ triển khai/kiểm tra. HTTPS và môi trường triển khai chưa chốt. Chưa có quên mật khẩu qua email; giới hạn đăng nhập sai theo tài khoản, chưa theo IP.
