# Nhật ký sản xuất và QR theo lô

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nghiệp vụ chưa triển khai lại** (TRC-01, TRC-02; [SRS](../srs.md)). Lô hoa, mốc có ảnh, công bố/đóng, QR PNG và API truy xuất công khai, thu hồi/khôi phục. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn tạo lô rồi thêm mốc bằng multipart tới `POST /api/my/batches/:id/milestones`. Backend kiểm tra chủ lô/ngày/ảnh, xử lý ảnh trước giao dịch, sau đó khóa dòng lô và kiểm tra lại trạng thái trước khi ghi mốc + ảnh. Đóng/thu hồi và mọi thao tác sửa lô/mốc/ảnh mốc cùng dùng khóa này. Upload đang xử lý gặp lô vừa đóng/thu hồi nhận 409, không ghi thêm mốc/ảnh. `requestKey` được kiểm tra lại trong khóa để gửi lặp không tạo trùng. QR của mọi sản phẩm cùng lô giống nhau; `GET /api/trace/:code` trả đúng nhật ký lô.

## Frontend

Hiện chỉ có [khung kiểm tra kết nối](../../apps/web/src/app.tsx), chưa có màn hình của tính năng này. Có thể kiểm chứng API bằng máy khách HTTP hoặc các bài tích hợp. Khi làm frontend mới, giữ hợp đồng API, hiển thị lỗi 422 theo trường và xử lý 401/403/409; cần kiểm tra lại responsive, tải/rỗng/lỗi/thành công và luồng người dùng.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/trace/:code` | công khai | 404 với mã riêng `BATCH_NOT_FOUND`/`BATCH_NOT_PUBLISHED`/`BATCH_REVOKED` |
| `GET/POST /api/my/batches`, `GET/PUT/DELETE …/:id`, `POST …/:id/publish|close` | nhà vườn, của mình | Bảng chuyển trạng thái ở [batch-rules.ts](../../apps/api/src/modules/traceability/batch-rules.ts) |
| `POST/PUT/DELETE …/:id/milestones…` | nhà vườn, của mình | Thêm mốc bắt buộc ảnh |
| `GET /api/my/batches/:id/qr.png?size=&download=1` | chủ lô | PNG sinh theo yêu cầu bằng gói `qrcode` |
| `GET /api/admin/batches`, `POST …/:id/revoke|restore` | BQL | Thu hồi cần lý do; lô công khai cuối của sản phẩm bị thu hồi thì sản phẩm tự Tạm ẩn |

QR mã hóa `PUBLIC_BASE_URL + /lo/ + mã lô` ([traceability.service.ts](../../apps/api/src/modules/traceability/traceability.service.ts)); vì chỉ phụ thuộc mã lô — không đổi suốt vòng đời — nên đổi tên lứa/sản phẩm/nhà vườn không làm hỏng tem đã in (QT-TX-06, QT-URL-05). Trạng thái lô đổi qua bảng chuyển tiếp (artisan: Nháp→Đã công bố→Đã đóng; BQL: →Bị thu hồi, khôi phục về trạng thái trước), có khóa dòng khi chuyển và lịch sử trong `status_history`.

## Dữ liệu và ràng buộc

`batches` (`code` duy nhất, một sản phẩm và một nhà vườn mỗi lô, `contentUpdatedAt`), `milestones` (ràng buộc duy nhất `(batchId, requestKey)` cho việc gửi lặp), ảnh mốc `ownerType = 'milestone'` (mỗi mốc luôn giữ ≥ 1 ảnh; xóa ảnh cuối bị 422). Lô, đơn hàng và phần phân bổ là ba khái niệm khác nhau; phần phân bổ chỉ **liên kết** với lô đã công bố ([orders](orders.md)).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Ngày/ảnh/quyền, QR đúng địa chỉ lô, gửi lặp, đóng/thu hồi và upload có hàng rào kiểm thử xác định; xóa hai ảnh đồng thời vẫn giữ ít nhất một ảnh. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend, luồng trình duyệt và nghiệm thu người dùng còn chờ triển khai/kiểm tra. HTTPS và môi trường triển khai chưa chốt. QR vẫn mã hóa đường dẫn `/lo/:code` theo thiết kế. Hiện frontend chưa có trang đó, tem in và tra cứu; quét QR chưa tạo được luồng sử dụng hoàn chỉnh. Chưa kiểm tra camera điện thoại thật.
