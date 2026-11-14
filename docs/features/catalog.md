# Danh mục và sản phẩm

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nghiệp vụ chưa triển khai lại** (OVR-01, ART-02, BUY-01, MED-01; [SRS](../srs.md)). API danh mục hoa, lọc/tìm/sắp xếp/phân trang, quản lý sản phẩm và ảnh. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn tạo sản phẩm Nháp qua API, tải ảnh và tạo lô có nhật ký. Lệnh hiển thị chỉ thành công khi đủ điều kiện. Khách gọi `GET /api/products` để lọc; backend loại sản phẩm Nháp/Tạm ẩn và hồ sơ chưa công khai ngay trong truy vấn. Ảnh được kiểm tra nội dung và resize tại backend; xem thêm [media](media.md).

## Frontend

Hiện chỉ có [khung kiểm tra kết nối](../../apps/web/src/app.tsx), chưa có màn hình của tính năng này. Có thể kiểm chứng API bằng máy khách HTTP hoặc các bài tích hợp. Khi làm frontend mới, giữ hợp đồng API, hiển thị lỗi 422 theo trường và xử lý 401/403/409; cần kiểm tra lại responsive, tải/rỗng/lỗi/thành công và luồng người dùng.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/home`, `/api/categories`, `/api/products`, `/api/products/:slug` | công khai | Chỉ sản phẩm Đang hiển thị của nhà vườn Hoạt động có hồ sơ công khai (QT-SP-03); `pageSize` tối đa 24 |
| `GET/POST/PUT /api/my/products…`, `POST …/:id/show|hide`, `DELETE` | nhà vườn Hoạt động, của mình | Quyền sở hữu kiểm tra trong service |
| `POST/PATCH/DELETE /api/admin/categories…` | BQL | Xóa bị 409 nếu có sản phẩm/nhà vườn/yêu cầu dùng |
| `POST /api/media`, `PUT /api/media/order`, `PATCH|DELETE /api/media/:id`, `GET /api/media/:id/thumb|large` | tải/sửa theo chủ sở hữu; đọc công khai (ảnh riêng tư qua kiểm tra quyền) | multipart, tối đa 10 ảnh/lần |

[catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts) dựng truy vấn công khai bằng QueryBuilder nối `products → artisan_profiles → accounts`, nên khóa nhà vườn làm sản phẩm biến mất ngay. Số `referencePrice` được chuyển từ chuỗi “3.200” bằng `ToInt` ở DTO; chữ hoặc số âm bị 422 tại trường.

**Xử lý ảnh (MED-01)** — [media.service.ts](../../apps/api/src/modules/media/media.service.ts) và [image-processor.ts](../../apps/api/src/modules/media/image-processor.ts): từng tệp tối đa 8 MB; sharp giải mã để xác nhận đúng JPEG/PNG/WebP (không tin đuôi tệp); xoay đúng chiều, bỏ metadata (gồm vị trí chụp); sinh hai bản WebP: thu nhỏ ≤ 480 px và chi tiết ≤ 1.600 px; không giữ tệp gốc; tên tệp là UUID. Giới hạn multer (30 MB) cao hơn 8 MB để từng tệp quá lớn bị từ chối riêng thay vì hỏng cả lần tải. Mỗi loại đối tượng đăng ký một **chính sách ảnh** (`MediaOwnerPolicy`: ai được quản lý, tối đa bao nhiêu ảnh, việc cần làm sau khi đổi) — mẫu Strategy giúp dịch vụ ảnh không biết gì về sản phẩm hay lô. Ảnh công khai trả `Cache-Control: public, immutable`; ảnh riêng tư `private, no-store`.

## Dữ liệu và ràng buộc

`flower_categories`, `products` (giá nguyên đồng, `priceUpdatedAt` chỉ đổi khi giá đổi, `seasonMonths` JSON), `media_files` (`ownerType`, `ownerId`, `position`, `visibility`). Thực thể liên quan ở [traceability](traceability.md) (điều kiện hiển thị) và [quotations](quotations.md) (tìm nhà vườn phù hợp).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Lọc kết hợp, ẩn sản phẩm, quyền chéo, 10 ảnh, ảnh lỗi và kích thước ảnh đã xử lý. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend, luồng trình duyệt và nghiệm thu người dùng còn chờ triển khai/kiểm tra. HTTPS và môi trường triển khai chưa chốt. Chưa đo mạng 200 sản phẩm hoặc hiệu năng tải ảnh. Dữ liệu demo dùng lại 29 ảnh có giấy phép.
