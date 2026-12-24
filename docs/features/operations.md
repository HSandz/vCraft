# Vận hành an toàn, Idempotency và tác vụ nền

## Trạng thái và phạm vi

**Đã triển khai và cập nhật theo rà soát Phase 0 & Phase 1** ([IdempotencyInterceptor](../../apps/api/src/modules/operations/idempotency.ts), [BackgroundJobs](../../apps/api/src/modules/operations/background.module.ts)).

## Cơ chế Idempotency và Savepoint PostgreSQL

- [IdempotencyInterceptor](../../apps/api/src/modules/operations/idempotency.ts) tuần tự hóa theo `(accountId, method, route, Idempotency-Key UUID v4)` bằng `pg_advisory_xact_lock`, kiểm tra hash JSON chuẩn và lưu kết quả trong `idempotency_keys` 24 giờ (`409 IDEMPOTENCY_KEY_REUSED` khi dùng lại khóa cho payload khác).
- Giao dịch bên ngoài ghi bộ đếm giới hạn tần suất (`rate_limit_buckets`), còn lời gọi `scope.run(innerManager, ...)` tới handler chạy trong **savepoint PostgreSQL** (`manager.transaction`). Nhờ vậy, mọi handler ném `HttpException` đều tự động hoàn tác các thay đổi CSDL nghiệp vụ bên trong savepoint ngay cả khi không đi qua `RequestLocker`, trong khi bản ghi giới hạn tần suất ở giao dịch ngoài vẫn được giữ lại.
- Các endpoint áp dụng `@Idempotent()` / `@Idempotent(true)` gồm: gửi RFQ, nộp chào giá, chấp nhận chào giá/phương án, gửi phương án của BQL (`POST /api/admin/plans/:id/send`), ghi nhận giao hàng (`POST /api/allocations/:id/deliver`), xác nhận nhận hàng (`confirm-received`), chấp nhận điều phối lại và gửi đánh giá (`POST /api/reviews`). Frontend tự động gắn UUID v4 tương ứng trong [criticalWrite](../../apps/web/src/lib/api.ts).

## Tác vụ nền và kiểm thử

- [BackgroundJobs](../../apps/api/src/modules/operations/background.module.ts) khóa advisory theo giao dịch, đóng RFQ quá hạn, hết hạn đề nghị điều phối lại và dọn phiên, token, bucket, khóa idempotency mỗi phút bằng `Clock` được tiêm. Dọn ảnh mồ côi phải duyệt cả kho ảnh nên chạy mỗi giờ (`MEDIA_GC_INTERVAL`); ảnh mồ côi chỉ bị xóa sau 24 giờ nên nhịp thưa hơn không giữ ảnh lâu đáng kể.
- Gửi thông báo (`outbox.processDue`) chạy trên nhịp riêng, ngoài khóa advisory: SMTP hay webhook chậm không hoãn việc đóng hạn và nhả chỗ. Nhiều tiến trình vẫn an toàn nhờ `SKIP LOCKED` và lease 2 phút ([background.module.spec.ts](../../apps/api/src/modules/operations/background.module.spec.ts)).
- Số đo HTTP gắn nhãn theo mẫu route đã khớp (`/api/products/:slug`); đường dẫn không khớp gộp vào `route="other"`, nên bộ nhớ không tăng theo URL tùy ý. Log vẫn ghi đường dẫn đã rút gọn. Bộ lọc dashboard nào dựa vào nhãn cũ dạng `:id` cần đổi theo.
- Kiểm tra tại [commercial-foundation.test.mjs](../../tests/integration/commercial-foundation.test.mjs) và [commercial-phase1.test.mjs](../../tests/integration/commercial-phase1.test.mjs).

## Tác vụ nền đơn sỉ Phase 2

Worker dùng chung khóa advisory với tác vụ dọn dữ liệu. [FulfillmentService](../../apps/api/src/modules/orders/fulfillment.service.ts) tìm đơn hết hạn cọc hoặc phần đã hết thời gian kiểm nhận. [DisputesService](../../apps/api/src/modules/disputes/disputes.service.ts) chuyển các hồ sơ quá hạn phản hồi sang hòa giải. Mỗi lần xử lý khóa yêu cầu báo giá, đọc lại trạng thái và thời hạn, rồi ghi thay đổi trong một giao dịch. Các lần chạy lại bỏ qua đối tượng đã xử lý. Việc đọc đơn, chuyến, số dư hoặc khiếu nại qua GET chỉ hiển thị trạng thái; tác vụ nền mới chốt các hạn tương ứng.

Phase 3 bắt buộc khóa chống lặp cho lệnh tạo hoặc sửa bản nháp có dòng RFQ mới hay danh sách vườn chỉ định, và lệnh chào giá nhiều dòng. Payload một dòng cũ vẫn được hỗ trợ. Tác vụ nền xử lý hết hạn thanh toán lẻ, hết hạn kiểm nhận và SLA khiếu nại lẻ dưới cùng khóa điều phối PostgreSQL. [Bán lẻ](retail.md)

## Quan sát hệ thống, móc sau commit và tài liệu API OpenAPI 3.1 (Phase 4)

- **Chạy HTTP ngoài khóa giao dịch ([idempotency.ts](../../apps/api/src/modules/operations/idempotency.ts)):** Hỗ trợ `registerAfterCommit` trong `AsyncLocalStorage` của `IdempotencyInterceptor` để lời gọi `momoCheckout` chỉ chạy sau khi giao dịch `FOR UPDATE` đã commit xong, rồi ghi hoặc xóa khóa chống lặp ngoài transaction gốc.
- **Sẵn sàng & nhật ký có cấu trúc:** [HealthController](../../apps/api/src/infrastructure/health.controller.ts) thêm `GET /api/health/ready` kiểm tra `SELECT 1` và quyền ghi vào `uploadsDir`. [createRequestContextMiddleware](../../apps/api/src/infrastructure/request-context.middleware.ts) gắn/duy trì header `X-Request-Id` và ghi log JSON một dòng không chứa mật khẩu/token/PII.
- **Chỉ số Prometheus & OpenAPI:** [ObservabilityService](../../apps/api/src/infrastructure/observability.service.ts) và [MetricsController](../../apps/api/src/infrastructure/metrics.controller.ts) xuất `vbloom_http_requests_total`, `vbloom_http_request_duration_seconds`, `vbloom_background_job_failures_total`, `vbloom_outbox_pending_total` và `vbloom_escrow_balance_mismatch` tại `GET /api/metrics` (xác thực qua `METRICS_TOKEN` so khớp `timingSafeEqual` hoặc phiên `admin`/`super_admin`). [OpenApiController](../../apps/api/src/infrastructure/openapi.ts) phục vụ OpenAPI 3.1.0 tại `GET /api/openapi.json` (giới hạn `BQL_ROLES` trong `production`), đồng thời `npm run openapi:generate` xuất [openapi.json](../openapi.json).
- `BackgroundJobs` ([background.module.ts](../../apps/api/src/modules/operations/background.module.ts)) bọc từng sweep (`tourism.sweep`, `outbox.processDue`, …) bằng `trackJob` để đếm lỗi riêng mà không làm treo vòng quét khác.

## Truy cập dữ liệu bằng entity (19/12/2026)

`idempotency.ts` đọc/ghi khóa idempotency bằng `IdempotencyKey` (`findOne`, `upsert` theo khóa chính ghép, `update`, `delete`); khóa tư vấn vẫn đi qua `DatabaseDialect`. Nội dung phản hồi rỗng lưu là JSON `null` (không phải NULL của SQL). Việc dọn nền trong `background.module.ts` dùng `delete` với `LessThanOrEqual` cho mã xác minh email và khóa idempotency. Các chỉ số Prometheus ở `infrastructure/observability.service.ts` dùng query builder (số dư mới nhất của mỗi nhóm bút toán là dòng có `sequence` lớn nhất, thay cho `DISTINCT ON`), và `common/history.ts` tra vai trò người thao tác bằng repository.
