# Hộp thư và hội thoại theo giao dịch

## Trạng thái và phạm vi

Hộp thư triển khai các yêu cầu nhắn tin của [đặc tả thương mại](../srs-commercial.md#511-in-app-messaging--negotiation-threads-messaging). Mỗi hội thoại gắn với nhà vườn, yêu cầu báo giá, đơn sỉ, đơn lẻ hoặc khiếu nại. Khách và từng vườn nhận yêu cầu có luồng riêng.

## Mục đích và cách sử dụng

Mở hội thoại từ hồ sơ vườn, yêu cầu báo giá, đơn hàng hoặc hồ sơ khiếu nại. **Hộp thư** liệt kê các cuộc trò chuyện và số tin chưa đọc. Người gửi có thể bổ sung ảnh, đính kèm thẻ sản phẩm, lô hoặc chào giá, sửa trong năm phút và thu hồi tin. Điều phối hoặc kiểm duyệt có thể đọc nội dung gốc và lịch sử sửa trong các luồng đơn và khiếu nại thuộc phạm vi hòa giải.

Mỗi dòng trong danh sách có ngày và trích 90 ký tự đầu của tin cuối (`lastMessage` của `GET /api/inbox`), để phân biệt nhiều hội thoại với cùng một vườn. Tin cuối đã thu hồi chỉ ghi “Tin đã thu hồi”, API không trả nội dung cũ.

## Luồng hoạt động đầu cuối

Khi khách mở hội thoại từ yêu cầu báo giá, API kiểm tra khách sở hữu yêu cầu và vườn có lời mời. Khi vườn trả lời, API kiểm tra chủ vườn hoặc nhân viên còn hoạt động của đúng vườn. Bản ghi tin nhắn được lưu và giao dịch phát tín hiệu PostgreSQL. Các thẻ nhận SSE, kiểm tra phiên và quyền của người dùng, rồi tải lại dữ liệu hội thoại và số tin chưa đọc.

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Hộp thư: không mở hội thoại "hỏi nhà vườn", báo giá hay đơn với nhà vườn của mình khi đứng ở phía mua ([messaging.service.ts](../../apps/api/src/modules/messaging/messaging.service.ts), `open`). Vì thành viên có thể ở cả hai phía, `farm_inquiry` luôn là phía mua; với `order_thread`/`dispute_thread` mà chủ vườn là người mua, backend thử lại không lọc theo nhà vườn mình (dự phòng) rồi xét phía mua. Luồng SSE nạp lại `farm` vì không đi qua guard sau khi kết nối.

## Frontend

Lớp dữ liệu: kiểu `Message`/`Conversation` và các lời gọi hội thoại (`getOlderMessages`, `markConversationRead`, `sendMessage`, `editMessage`, `recallMessage`, `uploadMessageImages`) nằm trong [messaging/api.ts](../../apps/web/src/features/messaging/api.ts). Khung nhập tin dùng `errorSummary` để lỗi 422 nêu rõ lý do theo trường. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Trong [hộp thư](../../apps/web/src/features/messaging/pages.tsx), nhập tên đối tác hoặc loại hội thoại vào ô tìm bên trên danh sách. Thử gõ “vuon cuc” để tìm “Vườn cúc”, sau đó xóa từ khóa để hiện lại toàn bộ. Bộ lọc áp dụng cho các hội thoại đã tải từ `/api/inbox` bằng phép so khớp bỏ dấu, không tìm trong nội dung tin nhắn. Lọc danh sách không đóng cuộc trò chuyện đang mở hoặc làm mất bản nháp.

[Hộp thư](../../apps/web/src/features/messaging/pages.tsx) chỉ mời chọn hội thoại khi có tin. Nếu chưa có, điều phối viên được hướng dẫn mở từ khiếu nại. Trong hội thoại, mở **Đính kèm ảnh** để chọn tệp. Khung nhập trên điện thoại được thu gọn để đọc được tin gần nhất trong khi soạn.

[Màn hộp thư](../../apps/web/src/features/messaging/pages.tsx) dùng hai cột trên máy tính và các vùng xếp dọc trên điện thoại. Tin cũ tải theo con trỏ. Mở một luồng sẽ đánh dấu đến tin cuối đã hiển thị. Menu tài khoản hiển thị số chưa đọc và nhận cập nhật trên cùng kết nối SSE của thẻ trình duyệt. Ảnh đính kèm dùng ô chọn ảnh chung (`FilePicker`); sau khi gửi, form được `reset()` để xóa tệp đã chọn. Khi đính kèm thẻ, hộp thư chỉ đưa ra sản phẩm, lô hoặc chào giá thuộc nhà vườn và ngữ cảnh hiện tại. API chụp tiêu đề, liên kết cùng dữ liệu được phép xem.

### Đọc hội thoại trên máy tính và điện thoại

[Hội thoại](../../apps/web/src/features/messaging/pages.tsx) và [messaging.module.css](../../apps/web/src/features/messaging/messaging.module.css) dựng khung chiếm trọn chiều cao khung nhìn (trừ header) với vùng tin nhắn cuộn độc lập và khung soạn ghim ở đáy. Tin nhắn phân tách theo ngày Việt Nam (`Hôm nay`, `Hôm qua`, `dd/MM`) và hiển thị thời gian tương đối (di chuột thấy giờ đầy đủ). Tin của người đang xem căn phải với bong bóng màu thương hiệu (`--night`); tin đối tác căn trái với bong bóng trung tính. Ảnh đính kèm trong tin mở trực tiếp qua trình xem ảnh `PhotoViewer`.

Trong khung soạn, **Đính kèm ảnh** và **Đính kèm thẻ** là hai nút biểu tượng kèm huy hiệu số lượng, bấm để mở khay chọn ngay phía trên ô nhập. Phím `Enter` gửi tin ngay, `Shift+Enter` xuống dòng (có dòng gợi ý ngay dưới ô nhập). Mỗi tin vừa gửi hiển thị trạng thái **Đang gửi…** ngay trên luồng; nếu lỗi mạng hoặc tải ảnh thất bại sẽ chuyển sang **Gửi thất bại** kèm nút **Thử lại** và **Hủy** ngay tại bong bóng. Sửa và thu hồi tin báo kết quả qua toast (`notify.success`). Trên điện thoại, danh sách và nội dung hội thoại tách thành hai màn hình riêng có nút quay lại trên thanh tiêu đề hội thoại. Khi gửi, API vẫn kiểm tra quyền trong hội thoại trước khi ghi tin và nhận ảnh; trình duyệt cập nhật qua tải lại và SSE.

## Backend và dữ liệu

| API                                                       | Hành vi                                                                 |
| --------------------------------------------------------- | ----------------------------------------------------------------------- |
| `GET /api/inbox`, `GET /api/inbox/:id`                    | Danh sách theo người dùng và chi tiết phân trang.                       |
| `GET /api/inbox/:id/cards`                                | Danh sách nội dung người dùng có thể đính kèm trong hội thoại.          |
| `POST /api/inbox`                                         | Mở hoặc lấy lại luồng theo ngữ cảnh và các bên.                         |
| `POST /api/inbox/:id/messages`, `/read`                   | Gửi tin hoặc cập nhật mốc đọc.                                          |
| `POST /api/inbox/:id/messages/:messageId/edit`, `/recall` | Chỉ người gửi có quyền. Lệnh mang `version` và khóa chống lặp.          |
| `GET /api/inbox/stream`                                   | SSE dùng cookie phiên, nhịp duy trì 25 giây và `X-Accel-Buffering: no`. |

[MessagingService](../../apps/api/src/modules/messaging/messaging.service.ts) kiểm tra bên tham gia trước khi đọc hay ghi, và ràng buộc quyền tải ảnh riêng tư với luồng chứa tin. Tối đa năm ảnh trên mỗi tin. Khi thu hồi, người tham gia thấy **Tin nhắn đã thu hồi** và ảnh bị ẩn. Phiên bản trước khi sửa được lưu trong `message_revisions`. Các liên kết đến tài khoản, nhà vườn và ngữ cảnh được ràng buộc bằng khóa ngoại PostgreSQL.

**Truy cập dữ liệu (G09).** `MessagingService` không còn SQL thô: đọc và ghi đi qua `EntityManager`/`QueryBuilder` trên các entity ở [messaging.entities.ts](../../apps/api/src/modules/messaging/messaging.entities.ts) (`Conversation`, `Message`, `MessageRevision`, `ConversationRead`) và entity của module khác (`Account`, `ArtisanProfile`, `Invitation`, `Allocation`, `RetailOrder`, `Dispute`...), nối bằng `innerJoin(Entity, alias, điều kiện)` nên không đổi schema. Điểm đáng chú ý: (1) hội thoại luôn đọc kèm `buyerName`/`farmName` qua một truy vấn nối duy nhất, khóa dòng bằng `setLock('pessimistic_write', undefined, ['c'])` khi gửi/sửa (tương đương `FOR UPDATE OF c`); các cột sinh sẵn `requestId`/`orderId`... chỉ đọc; (2) mở hội thoại dùng `insert().orIgnore()` (`ON CONFLICT DO NOTHING`) rồi đọc lại theo bốn khóa duy nhất; (3) phân trang `before` so khóa `(createdAt, id)` bằng `createdAt < mốc OR (createdAt = mốc AND id < mốc)` với mốc là truy vấn con theo id tin (không phụ thuộc cú pháp so sánh bộ giá trị), mốc không thuộc hội thoại thì trang rỗng; (4) mốc đã đọc chỉ tiến: bước `update(... lastReadAt < mốc)` rồi, nếu chưa có dòng, `insert().orIgnore()`; hai lần đọc đầu đồng thời có thể phát thừa một gợi ý SSE, vô hại vì người nhận luôn đọc lại; (5) mốc thời gian tin gửi `max(now, tin trước + 1 ms)` tính ở ứng dụng; (6) thẻ đính kèm tải bằng `findOne` theo từng loại, nhãn ghép chuỗi ở ứng dụng.

[InboxStreamService](../../apps/api/src/modules/messaging/inbox-stream.service.ts) nghe sự kiện qua giao diện `ChangeFeed` ([database/dialect](../../apps/api/src/database/dialect/database-dialect.ts)); cài đặt PostgreSQL mở một kết nối `LISTEN` riêng trên mỗi tiến trình API và `MessagingService` phát bằng `pg_notify` trong cùng giao dịch ghi. Sự kiện chỉ mang định danh hội thoại, được phát sau commit và lọc theo quyền. Khi máy chủ kết nối lại, tín hiệu đồng bộ giúp trình duyệt lấy trạng thái hiện tại. Proxy cần chuyển dữ liệu SSE theo luồng để giữ độ trễ thấp. Địa chỉ PostgreSQL của API cần hỗ trợ kết nối theo phiên để chạy `LISTEN`.

## Cách kiểm tra

[Ca tích hợp lớp repository](../../tests/integration/messaging-notifications-analytics.test.mjs) mở hội thoại hỏi nhà vườn, gửi 52 tin để kiểm phân trang theo `(createdAt, id)` qua hai trang, số chưa đọc, mốc đã đọc chỉ tiến và danh sách thẻ đính kèm. [Ca tích hợp Phase 3](../../tests/integration/commercial-phase3.test.mjs) đo SSE, kiểm tra hai vườn trên cùng yêu cầu, hạn chỉnh sửa, ảnh riêng tư và quyền sau thu hồi. [Ca Playwright Phase 3](../../tests/e2e/commercial-phase3.spec.ts) có hai phiên trình duyệt và đợi tin xuất hiện trong hai giây.

## Định tuyến SSE theo người nhận hội thoại (Phase 3 fix)

- [InboxStreamService](../../apps/api/src/modules/messaging/inbox-stream.service.ts) không còn phát tán sự kiện `pg_notify('vbloom_inbox', threadId)` tới mọi kết nối SSE đang mở (`O(N)` fan-out).
- Khi nhận `pg_notify`, service gọi `MessagingService.recipientAccountIds(threadId)` ([messaging.service.ts](../../apps/api/src/modules/messaging/messaging.service.ts)) để lấy đúng danh sách tài khoản tham gia (`buyerId`, chủ hộ + `farm_staff` chưa thu hồi, và điều phối/admin chỉ khi `contextType IN ('order_thread','dispute_thread')`), kiểm tra lại hiệu lực phiên và chỉ đẩy khung SSE tới đúng các kết nối thuộc tập này. Kiểm chứng cách ly tại [inbox-stream.spec.ts](../../apps/api/src/modules/messaging/inbox-stream.spec.ts).

## Kiểm tra hộp thư có nội dung

Trong môi trường demo, mở `/hop-thu` bằng khách mua hoặc vườn liên quan đến khiếu nại đang hòa giải. [Bộ nạp](../../apps/api/src/database/seed/commercial-phase4.ts) bổ sung trao đổi giữa các tài khoản hư cấu qua dịch vụ nhắn tin cho trường hợp chưa có hội thoại tương ứng. Quyền xem và gửi dựa trên giao dịch như các hội thoại khác.

## Bố cục trang (23/12/2026)

Chưa có hội thoại: một trạng thái rỗng giữa trang với nút tới nơi bắt đầu trao đổi theo vai trò. Máy tính mở sẵn hội thoại mới nhất chỉ khi nó không còn tin chưa đọc (mở hội thoại là đánh dấu đã đọc).

Điện thoại chỉ còn một nút quay lại (của trang); nút gửi là biểu tượng, tên vẫn là "Gửi tin nhắn".
