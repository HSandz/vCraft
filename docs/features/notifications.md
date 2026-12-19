# Thông báo trong ứng dụng

## Trạng thái và cách dùng

Chuông trên header (cả máy tính và điện thoại) hiện số chưa đọc. Bấm chuông mở popover 5 thông báo mới nhất; bấm một mục sẽ đánh dấu đã đọc và mở liên kết liên quan, “Đánh dấu đã đọc” xử lý tất cả, “Xem tất cả thông báo” mở trang đầy đủ. Điều hướng khu làm việc cũng có mục `Thông báo`; `/thong-bao` mở hộp thư của phiên đang đăng nhập. Danh sách ghi rõ ngày, trạng thái chưa đọc, nội dung và liên kết liên quan. Người dùng có thể đánh dấu một mục hoặc tất cả đã đọc. Sau phản hồi máy chủ, danh sách và số chưa đọc được nạp lại.

Màn hình dùng `QueryContent` chung: đang tải có nhãn, danh sách rỗng có giải thích, lỗi có nút thử lại, dữ liệu thành công hiển thị danh sách và số chưa đọc. Khi lệnh ghi đang gửi, các nút bị khóa; lỗi được báo tại màn hình. Gặp 409, truy vấn được làm mới.
### Biểu tượng và thao tác đọc

[Trang thông báo](../../apps/web/src/features/notifications/page.tsx) chọn biểu tượng theo nhóm sự kiện của API, gồm báo giá, đơn, vé, tiền, khiếu nại và tin nhắn. Ngày và trạng thái chưa đọc được giữ trên từng nhóm. Mở thông báo có liên kết sẽ đánh dấu đã đọc. Nút đánh dấu riêng vẫn hiện trên màn hình cảm ứng và xuất hiện khi đưa chuột hoặc tiêu điểm vào dòng trên máy tính.


## Luồng frontend và API

Trong [danh sách thông báo](../../apps/web/src/features/notifications/page.tsx), **Cần xem** lọc các loại sự kiện chưa đọc liên quan đến yêu cầu, chào giá, phân bổ, duyệt tiền và khiếu nại. [Quy tắc nhóm](../../apps/web/src/features/notifications/grouping.ts) gom các liên kết đến cùng mã hồ sơ đã tải. Bấm **Xem thêm** để kiểm tra trang cũ hơn. Việc đánh dấu đã đọc đưa tin ra khỏi bộ lọc. Cần mở hồ sơ để xem trạng thái xử lý thực tế.

[NotificationBell](../../apps/web/src/features/notifications/bell.tsx) trên header lấy số chưa đọc từ [notifications API](../../apps/web/src/features/notifications/api.ts), cache theo tài khoản và làm mới khi SSE báo thay đổi. Danh sách trong popover chỉ được gọi và dựng khi mở chuông (`useLatestNotifications`, `GET /api/notifications?page=1&pageSize=5`, tách khỏi danh sách nhiều trang của hộp thông báo), nên trang không phát sinh thêm yêu cầu. [Hộp thông báo](../../apps/web/src/features/notifications/page.tsx) gọi `GET /api/notifications`; `POST /api/notifications/read` với `{ "ids": ["<uuid>"] }` đánh dấu các mục được chọn, bỏ `ids` để đánh dấu tất cả. Lệnh ghi cần header CSRF, thành công trả 204. Liên kết của thông báo được chuẩn hóa thành đường dẫn nội bộ trước khi điều hướng.

Thông báo về kiểm duyệt, báo giá và đơn hàng được tạo cùng giao dịch nghiệp vụ. [NotificationsService](../../apps/api/src/modules/notifications/notifications.service.ts) nhận `EntityManager`; nếu nghiệp vụ rollback thì thông báo cũng rollback. Mỗi dòng `notifications` gắn `accountId`, loại, tiêu đề, nội dung, liên kết và mốc đã đọc. Đọc/đánh dấu luôn lọc theo tài khoản phiên, không nhận tài khoản từ client. Controller cho tài khoản pending/rejected/active đọc thông báo của mình.

## Kiểm tra và giới hạn

[community-map.test.mjs](../../tests/integration/community-map.test.mjs) kiểm quyền đọc/đánh dấu; [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) kiểm thông báo trong luồng đơn. E2E không gian kiểm header/trang đích và KB-03…KB-07. Chạy bằng `npm run test:integration` và `npm run test:e2e`; kết quả cuối ở [development](../development.md#ket-qua). Chưa có realtime hoặc email.

## Loại thông báo thêm ở vòng 9

| Loại | Người nhận | Khi nào |
| --- | --- | --- |
| `complaint.created` | BQL | Khách mua gửi phản ánh (QT-PB-17) |
| `complaint.closed` | khách mua | BQL đóng phản ánh kèm phản hồi |
| `request.bid_extended` | mọi nhà vườn được mời, kể cả người đã từ chối | Khách gia hạn nhận chào giá (QT-BG-20) |
| `request.bid_extended_stale` | nhà vườn có chào giá hết hiệu lực trước hạn mới | Như trên; thay cho thông báo chung |
| `reallocation.proposed` | nhà vườn nhận | BQL lập đề nghị điều phối lại (QT-PB-18) |
| `reallocation.needs_buyer` | khách mua | Đề nghị làm tăng tổng giá trị đơn nên cần khách xác nhận |
| `reallocation.declined`, `reallocation.expired` | BQL | Đề nghị bị từ chối hoặc hết hiệu lực |
| `reallocation.expired` khi hủy cả đơn | khách mua và nhà vườn nhận | CT-09 ghi thông báo cùng giao dịch hủy đơn, dẫn đến chi tiết đơn của khách và danh sách Phần việc của nhà vườn |
| `reallocation.withdrawn` | nhà vườn nhận (và khách mua nếu cần xác nhận) | BQL rút đề nghị |
| `reallocation.applied`, `reallocation.source`, `reallocation.receiver` | khách mua, nhà vườn nguồn, nhà vườn nhận | Đề nghị đã áp dụng |

## Vòng 10: nhóm theo ngày, tab bàn phím, đánh dấu khi mở và phân trang (22/11/2026)

- **API phân trang & lọc chưa đọc ([notifications.controller.ts](../../apps/api/src/modules/notifications/notifications.controller.ts), [notifications.service.ts](../../apps/api/src/modules/notifications/notifications.service.ts)):** `GET /api/notifications` nhận thêm `page` (mặc định `1`), `pageSize` (`1`–`50`, mặc định `20`) và `unread=1`; phản hồi gồm `{ unread, total, page, pageSize, hasMore, items }`. Dữ liệu luôn lọc theo `req.user.id` và kiểm tra đầu vào bằng DTO (trả 422 khi vượt ngưỡng). Kiểm thử tích hợp tại [notifications-paging.test.mjs](../../tests/integration/notifications-paging.test.mjs) xác nhận phân trang không trùng/sót, lọc `unread=1` và cách ly giữa hai tài khoản.
- **Bỏ polling trên client ([notifications/api.ts](../../apps/web/src/features/notifications/api.ts)):** bỏ `refetchInterval: 60_000`; số lượng chưa đọc chỉ làm mới qua cache React Query khi truy cập hoặc sau thao tác ghi.
- **Giao diện hộp thông báo ([notifications/page.tsx](../../apps/web/src/features/notifications/page.tsx), [grouping.ts](../../apps/web/src/features/notifications/grouping.ts)):** dùng `useNotificationFeed` (nút `Xem thêm` nối trang tiếp theo khi `hasMore: true`), tab `Tất cả` và `Chưa đọc (<số>)` hỗ trợ điều hướng phím mũi tên / `Home` / `End` theo WAI-ARIA tabs, nhóm theo ngày Việt Nam (`Hôm nay`, `Hôm qua`, `dd/MM`), chấm chưa đọc + tiêu đề đậm + `ListRow`. Bấm mở một thông báo chưa đọc sẽ gọi đánh dấu đã đọc trước khi chuyển trang; nút `Đánh dấu tất cả` giữ ở góc phải. Kiểm thử đơn vị tại [grouping.test.ts](../../apps/web/src/features/notifications/grouping.test.ts) và E2E tại [round10.spec.ts](../../tests/e2e/round10.spec.ts).

## Vòng 10.1: ổn định phân trang trùng mốc giờ và nút đánh dấu từng dòng (23/11/2026)

- **Thứ tự phân trang xác định ([notifications.service.ts](../../apps/api/src/modules/notifications/notifications.service.ts)):** Truy vấn `GET /api/notifications` sắp theo `(createdAt DESC, id DESC)` thay vì chỉ `createdAt DESC`, tránh lặp hoặc sót bản ghi khi nhiều thông báo được chèn trong cùng một giao dịch có chung `now()`. [notifications-paging.test.mjs](../../tests/integration/notifications-paging.test.mjs) kiểm 45 thông báo trùng `createdAt` đi qua 3 trang (`pageSize=20`) trả đủ 45 ID duy nhất không trùng lặp.
- **Hiển thị chưa đọc gọn và nút biểu tượng đạt 44 px ([notifications/page.tsx](../../apps/web/src/features/notifications/page.tsx), [workspace.module.css](../../apps/web/src/features/workspace/workspace.module.css)):** Bỏ nhãn pill `Chưa đọc` trên từng dòng (chỉ giữ chấm chưa đọc + tiêu đề đậm + văn bản ẩn trình đọc màn hình; tab lọc vẫn giữ `Chưa đọc (<số>)`). Liên kết chữ `Đánh dấu đã đọc` từng dòng được thay bằng nút biểu tượng dấu tích gọn có vùng chạm tối thiểu 44 × 44 px và `aria-label="Đánh dấu đã đọc: <tiêu đề>"`.

## Vòng 10.2: phản hồi trạng thái đang xử lý trên từng dòng thông báo (23/11/2026)

- **Hiển thị bận theo từng dòng ([notifications/page.tsx](../../apps/web/src/features/notifications/page.tsx), [workspace.module.css](../../apps/web/src/features/workspace/workspace.module.css)):** khi `POST /api/notifications/read` đang chạy cho một thông báo (`write.isPending && write.variables === notice.id`), **chỉ nút của dòng đó** đổi nền/viền/màu sang token `--disabled-*`, đặt `aria-busy="true"` và `aria-disabled="true"` (không dùng `disabled` để giữ focus bàn phím), hiển thị con quay `.notifSpinner` (tôn trọng `prefers-reduced-motion: reduce` với viền chấm tĩnh và `forced-colors: active` với `CanvasText`), đồng thời chặn kích hoạt lặp trong `onClick`. Các dòng khác giữ trạng thái bình thường và nút `Đánh dấu tất cả` chỉ bận khi `write.variables === null`.
- **Kiểm tra:** ca E2E trong [round10.spec.ts](../../tests/e2e/round10.spec.ts) trì hoãn `POST /api/notifications/read` bằng `page.route`, xác nhận nút vừa bấm có `aria-disabled="true"`, `aria-busy="true"`, giữ focus, đổi màu nền và hiện spinner trong khi nút dòng kế tiếp cùng nút `Đánh dấu tất cả` vẫn ở trạng thái bình thường, và bấm lần hai không gửi thêm request nào.
- **Định tuyến liên kết thông báo đúng vai trò:** Các thông báo kết thúc yêu cầu (`request.cancelled`, `request.unfulfilled`), chọn chào giá (`bid.chosen`, `bid.not_chosen`), tiến độ giao (`allocation.started`, `allocation.delivered`, `allocation.cancelled`) và rút điều phối lại (`reallocation.withdrawn`) trỏ đúng tới màn hình của từng vai trò (`/yeu-cau-bao-gia/:id` và `/don-hang/:id` cho khách mua; `/quan-ly/yeu-cau-nhan-duoc/:id` và `/quan-ly/phan-viec/:orderId` hoặc `/quan-ly/phan-viec` cho nhà vườn). Kiểm thử trong [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) và [reallocation.test.mjs](../../tests/integration/reallocation.test.mjs).


## Thông báo đa kênh (Outbox), tùy chọn kênh & đẩy SSE thời gian thực (Phase 4)

**Truy cập dữ liệu (G09).** [NotificationOutboxService](../../apps/api/src/modules/notifications/notification-outbox.service.ts) và [NotificationStreamService](../../apps/api/src/modules/notifications/notification-stream.service.ts) không còn SQL thô; chúng dùng repository/query builder trên các entity `NotificationOutbox`, `NotificationPreference` ([outbox.entities.ts](../../apps/api/src/modules/notifications/outbox.entities.ts)), `Notification`, `Account`, `Session`. Lưu tùy chọn là `insert().orUpdate(...)` (upsert theo `accountId`, ghi cả `updatedAt` theo đồng hồ ứng dụng); `enqueue` đọc tài khoản và tùy chọn bằng hai `find`, ghép ở ứng dụng; số chưa đọc của luồng SSE là truy vấn con `COUNT(*)` trong cùng câu kiểm tra phiên. Ca tích hợp [messaging-notifications-analytics](../../tests/integration/messaging-notifications-analytics.test.mjs) kiểm tùy chọn gộp từng phần, hàng đợi đúng kênh và `processDue` chuyển dòng sang `sent`.

- **Tùy chọn người dùng (`FR-COM-03`):** Bảng `notification_preferences` lưu bật/tắt `emailOrders`, `emailDisputes`, `emailPayouts`, `emailMarketing`, `zaloOrders`, `zaloUrgent` (email bảo mật tài khoản luôn bắt buộc); đọc/sửa qua `GET`/`PUT /api/notifications/preferences` và `NotificationPrefsPanel` tại `/tai-khoan`.
- **Hàng đợi giao dịch (`notification_outbox`):** Khi phát sinh sự kiện trong giao dịch nghiệp vụ (hồ sơ, đơn hàng, khiếu nại, giải ngân chi trả `payout.paid`, vé tham quan), [NotificationOutboxService](../../apps/api/src/modules/notifications/notification-outbox.service.ts) xếp việc đồng bộ vào `notification_outbox`; `BackgroundJobs` xử lý theo quy trình hai pha để không giữ khóa CSDL khi gọi I/O ngoài:
  1. **Nhận lô ngắn:** giao dịch ngắn dùng query builder với `setLock('pessimistic_write')` và `setOnLocked('skip_locked')` (tức `FOR UPDATE SKIP LOCKED`) lấy tối đa `limit` dòng `pending` đến hạn và gia hạn `nextAttemptAt` thêm 2 phút (lease) rồi commit ngay.
  2. **Gửi độc lập từng mục:** gọi `Mailer` hoặc [ZaloSmsAdapter](../../apps/api/src/modules/notifications/zalo-sms.adapter.ts) bên ngoài giao dịch CSDL, sau đó cập nhật `sent` hoặc lùi lịch thử lại theo lũy thừa bậc 2 (`30s` → `480s`, tối đa 5 lần tới trạng thái `failed`) bằng câu lệnh độc lập cho từng dòng; lỗi ở mục thứ N không bao giờ làm rollback các mục 1..N-1 đã gửi thành công.
- **SSE trong ứng dụng:** [NotificationStreamService](../../apps/api/src/modules/notifications/notification-stream.service.ts) mở `GET /api/notifications/stream` nghe kênh `vbloom_notifications` theo `accountId` qua giao diện `ChangeFeed` (cài đặt PostgreSQL dùng `LISTEN`/`NOTIFY`, xem [kiến trúc](../architecture.md#doi-he-quan-tri-csdl)); `useNotificationStream` tại [chrome.tsx](../../apps/web/src/components/chrome.tsx) cập nhật huy hiệu chuông tức thì trong `< 2s`. Kiểm thử tại `outbox-rules.spec.ts`, `notification-outbox.service.spec.ts` và [commercial-phase4.test.mjs](../../tests/integration/commercial-phase4.test.mjs).
