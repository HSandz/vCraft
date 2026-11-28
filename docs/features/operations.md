# Vận hành an toàn, Idempotency và tác vụ nền

## Trạng thái và phạm vi

**Đã triển khai và cập nhật theo rà soát Phase 0 & Phase 1** ([IdempotencyInterceptor](../../apps/api/src/modules/operations/idempotency.ts), [BackgroundJobs](../../apps/api/src/modules/operations/background.module.ts)).

## Cơ chế Idempotency và Savepoint PostgreSQL

- [IdempotencyInterceptor](../../apps/api/src/modules/operations/idempotency.ts) tuần tự hóa theo `(accountId, method, route, Idempotency-Key UUID v4)` bằng `pg_advisory_xact_lock`, kiểm tra hash JSON chuẩn và lưu kết quả trong `idempotency_keys` 24 giờ (`409 IDEMPOTENCY_KEY_REUSED` khi dùng lại khóa cho payload khác).
- Giao dịch bên ngoài ghi bộ đếm giới hạn tần suất (`rate_limit_buckets`), còn lời gọi `scope.run(innerManager, ...)` tới handler chạy trong **savepoint PostgreSQL** (`manager.transaction`). Nhờ vậy, mọi handler ném `HttpException` đều tự động hoàn tác các thay đổi CSDL nghiệp vụ bên trong savepoint ngay cả khi không đi qua `RequestLocker`, trong khi bản ghi giới hạn tần suất ở giao dịch ngoài vẫn được giữ lại.
- Các endpoint áp dụng `@Idempotent()` / `@Idempotent(true)` gồm: gửi RFQ, nộp chào giá, chấp nhận chào giá/phương án, gửi phương án của BQL (`POST /api/admin/plans/:id/send`), ghi nhận giao hàng (`POST /api/allocations/:id/deliver`), xác nhận nhận hàng (`confirm-received`), chấp nhận điều phối lại và gửi đánh giá (`POST /api/reviews`). Frontend tự động gắn UUID v4 tương ứng trong [criticalWrite](../../apps/web/src/lib/api.ts).

## Tác vụ nền và kiểm thử

- [BackgroundJobs](../../apps/api/src/modules/operations/background.module.ts) khóa advisory theo giao dịch, đóng RFQ quá hạn, hết hạn đề nghị điều phối lại và dọn phiên, token, bucket, khóa idempotency, tệp ảnh cũ mỗi phút bằng `Clock` được tiêm.
- Kiểm tra tại [commercial-foundation.test.mjs](../../tests/integration/commercial-foundation.test.mjs) và [commercial-phase1.test.mjs](../../tests/integration/commercial-phase1.test.mjs).

## Tác vụ nền đơn sỉ Phase 2

Worker dùng chung khóa advisory với tác vụ dọn dữ liệu. [FulfillmentService](../../apps/api/src/modules/orders/fulfillment.service.ts) tìm đơn hết hạn cọc hoặc phần đã hết thời gian kiểm nhận. [DisputesService](../../apps/api/src/modules/disputes/disputes.service.ts) chuyển các hồ sơ quá hạn phản hồi sang hòa giải. Mỗi lần xử lý khóa yêu cầu báo giá, đọc lại trạng thái và thời hạn, rồi ghi thay đổi trong một giao dịch. Các lần chạy lại bỏ qua đối tượng đã xử lý. Việc đọc đơn, chuyến, số dư hoặc khiếu nại qua GET chỉ hiển thị trạng thái; tác vụ nền mới chốt các hạn tương ứng.

Phase 3 bắt buộc khóa chống lặp cho lệnh tạo hoặc sửa bản nháp có dòng RFQ mới hay danh sách vườn chỉ định, và lệnh chào giá nhiều dòng. Payload một dòng cũ vẫn được hỗ trợ. Tác vụ nền xử lý hết hạn thanh toán lẻ, hết hạn kiểm nhận và SLA khiếu nại lẻ dưới cùng khóa điều phối PostgreSQL. [Bán lẻ](retail.md)
