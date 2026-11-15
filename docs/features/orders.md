# Điều phối đơn và tiến độ sản xuất

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nghiệp vụ chưa triển khai lại** (ORD-01, OVR-02; [SRS](../srs.md)). Phương án BQL, chấp nhận trực tiếp/phương án, đơn nhiều hộ, tiến độ, giao hàng và hủy. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

Khách nhờ BQL điều phối yêu cầu 5.000 cành có ba chào giá. BQL gọi API gợi ý rồi lưu phương án 2.000 + 2.500 + 500. Sửa phương án bắt buộc `version`; thiếu/cũ trả `409 PLAN_CHANGED`. Khách chỉ xem được phương án có `sentAt`, kể cả sau khi phương án bị thay thế: nháp chưa từng gửi luôn kín. Chấp nhận chạy dưới khóa yêu cầu, tạo đơn và các phần phân bổ cùng giao dịch. Nhà vườn bắt đầu/giao phần của mình; backend tổng hợp trạng thái. API danh sách và chi tiết không trả tổng giá trị đơn cho nhà vườn, số lượng, số phần và bộ lọc trễ hạn trong danh sách chỉ tính phần của họ.

## Frontend

Hiện chỉ có [khung kiểm tra kết nối](../../apps/web/src/app.tsx), chưa có màn hình của tính năng này. Có thể kiểm chứng API bằng máy khách HTTP hoặc các bài tích hợp. Khi làm frontend mới, giữ hợp đồng API, hiển thị lỗi 422 theo trường và xử lý 401/403/409; cần kiểm tra lại responsive, tải/rỗng/lỗi/thành công và luồng người dùng.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/admin/quotation-requests/:id/plan-suggestion`, `POST …/plans`, `PUT /api/admin/plans/:id`, `POST …/plans/:id/send` | BQL | Chỉ khi khách đã nhờ điều phối (QT-PB-01) |
| `GET /api/quotation-requests/:id/plans`, `POST /api/plans/:id/reject` | khách mua (của mình, không thấy nháp) / BQL | |
| `POST /api/quotation-requests/:id/accept-bid|accept-plan` | khách mua, của mình | 409 kèm dữ liệu hiện tại khi lệch |
| `GET /api/orders[?status=&late=1]`, `GET /api/orders/:id` | khách mua/nhà vườn/BQL theo phạm vi | Nhà vườn chỉ nhận phần của mình, không có đơn giá/số lượng của hộ khác, không có tổng giá trị |
| `POST /api/allocations/:id/start|progress|deliver`, `PUT …/batches` | nhà vườn, phần của mình | |
| `POST /api/allocations/:id/confirm-received` | khách mua | Không chặn Delivered |
| `POST /api/admin/orders/:id/cancel`, `POST /api/admin/allocations/:id/cancel` | BQL | Lý do bắt buộc |

[plan-rules.ts](../../apps/api/src/modules/orders/plan-rules.ts) là các hàm thuần: gợi ý phương án, kiểm tra dòng (mỗi nhà vườn một dòng, số lượng ≤ số đã chào, tổng ≤ số yêu cầu, chỉ chào giá còn hiệu lực), tổng hợp trạng thái đơn không lùi (QT-PB-11) và nhãn trễ hạn. [orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts) chạy mọi lệnh ghi dưới `RequestLocker` ([quotations](quotations.md)) và đọc lại phần phân bổ ngay trong khóa, nên ghi nhận giao hai lần đồng thời chỉ một lần có hiệu lực (TC-10). `OrdersModule` phụ thuộc `QuotationsModule` một chiều để tránh vòng phụ thuộc: các lệnh chấp nhận sống ở `orders` vì chúng tạo đơn.

## Dữ liệu và ràng buộc

`supply_plans` + `supply_plan_lines` (chụp đơn giá/ngày giao), `orders` (duy nhất theo `requestId`), `allocations` (số lượng, đơn giá, ngày cam kết, trạng thái, ngày giao thực tế, số lượng thực giao, lý do thiếu), `allocation_notes`, `allocation_batches`. Bất biến: tổng phần phân bổ = số lượng đặt; số lượng thực giao ≤ số phân bổ; phần bị hủy giữ số lượng để tính phần thiếu.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Đơn ba hộ tới Delivered, thiếu/cũ phiên bản, nháp bị thay vẫn kín, dữ liệu danh sách không lộ tổng giá trị, quyền chéo, đồng thời và rollback. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend, luồng trình duyệt và nghiệm thu người dùng còn chờ triển khai/kiểm tra. HTTPS và môi trường triển khai chưa chốt. Chưa có điều phối lại sau khi đã chấp nhận (Tùy chọn).

## Dữ liệu demo bổ sung

Tình huống demo bổ sung có đơn vừa chấp nhận, đang thực hiện và đã giao; có ghi tiến độ, liên kết lô, xác nhận nhận và một lần giao thiếu 40 cành có lý do. Các bước gọi service thật và không sửa đơn cũ. Tính năng giao diện chưa được mở rộng trong đợt bổ sung dữ liệu này. Cách nạp và kiểm tra ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).
