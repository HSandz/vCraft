# Hồ sơ nhà vườn và kiểm duyệt hộ

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nghiệp vụ chưa triển khai lại** (ART-01, ADM-01; [SRS](../srs.md)). Đăng ký nhà vườn kèm ảnh minh chứng riêng tư, duyệt/từ chối/nộp lại, hồ sơ công khai và chứng nhận. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn gửi hồ sơ multipart; backend kiểm tra và xử lý ảnh trước khi tạo tài khoản. BQL xem minh chứng và gửi quyết định kèm phiên bản đã đọc. Service khóa hồ sơ, kiểm tra phiên bản, lưu quyết định và thông báo. Hồ sơ chỉ xuất hiện qua API công khai khi đủ điều kiện và tài khoản hoạt động.

## Frontend

Hiện chỉ có [khung kiểm tra kết nối](../../apps/web/src/app.tsx), chưa có màn hình của tính năng này. Có thể kiểm chứng API bằng máy khách HTTP hoặc các bài tích hợp. Khi làm frontend mới, giữ hợp đồng API, hiển thị lỗi 422 theo trường và xử lý 401/403/409; cần kiểm tra lại responsive, tải/rỗng/lỗi/thành công và luồng người dùng.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `POST /api/artisans/register` (multipart) | công khai | Xử lý ảnh trước, rồi tạo tài khoản + hồ sơ + ảnh trong một giao dịch |
| `GET/PUT /api/artisans/me…`, `POST me/resubmit` | nhà vườn Chờ duyệt/Bị từ chối/Hoạt động tùy endpoint | Phần đăng ký chỉ sửa khi chưa duyệt |
| `PUT me/public`, `…/certificates` | nhà vườn Hoạt động | Phần công khai; tính lại `publicReady` |
| `GET /api/artisans`, `GET /api/artisans/:slug` | công khai | Chỉ tài khoản Hoạt động và `publicReady` |
| `GET /api/admin/artisans`, `GET …/:id`, `POST …/:id/approve|reject` | BQL | Gửi kèm `version` đã xem |

[artisans.service.ts](../../apps/api/src/modules/artisans/artisans.service.ts) giữ nghiệp vụ; [profile-rules.ts](../../apps/api/src/modules/artisans/profile-rules.ts) là hàm thuần (điều kiện công khai QT-HS-01, khu vực làng hoa, tạo slug). `publicReady` được tính lại mỗi khi hồ sơ hoặc ảnh đổi (qua chính sách ảnh) và cùng với trạng thái tài khoản quyết định hiển thị, nên khóa/mở khóa có hiệu lực tức thì mà không cần tính lại.

## Dữ liệu và ràng buộc

`artisan_profiles` (một hồ sơ mỗi tài khoản; `slug` duy nhất, sinh một lần và không đổi khi đổi tên; `version` tăng khi phần đăng ký hoặc minh chứng đổi; vị trí, thông tin tham quan), `certificates`, ảnh trong `media_files` với `ownerType` `artisan-evidence` (riêng tư, chỉ BQL và chủ hồ sơ đọc qua endpoint có kiểm tra quyền; người khác nhận 404), `artisan-avatar`, `artisan-garden`, `certificate`.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [auth-artisans.test.mjs](../../tests/integration/auth-artisans.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Minh chứng riêng tư, ảnh giả, quyền sở hữu, quyết định trên bản cũ và hai quyết định đồng thời. Bộ community-map kiểm thêm điều kiện công khai và chứng nhận hết hạn. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend, luồng trình duyệt và nghiệm thu người dùng còn chờ triển khai/kiểm tra. HTTPS và môi trường triển khai chưa chốt. Chưa có BQL tạo trực tiếp nhà vườn (Nên). Chứng nhận có API xác minh, chưa có giao diện.
