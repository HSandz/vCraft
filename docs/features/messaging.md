# Hộp thư và hội thoại theo giao dịch

## Trạng thái và phạm vi

Hộp thư triển khai các yêu cầu nhắn tin của [đặc tả thương mại](../srs-commercial.md#511-in-app-messaging--negotiation-threads-messaging). Mỗi hội thoại gắn với nhà vườn, yêu cầu báo giá, đơn sỉ, đơn lẻ hoặc khiếu nại. Khách và từng vườn nhận yêu cầu có luồng riêng.

## Không bỏ sót giao dịch trong hộp thư

Chọn **Chưa đọc** hoặc **Đang tranh chấp** rồi nhập từ khóa. [Trang hộp thư](../../apps/web/src/features/messaging/pages.tsx) giữ bộ lọc bằng `loc=chua-doc` hoặc `loc=tranh-chap` khi vào hội thoại và quay lại. Mã giao dịch và trạng thái giúp phân biệt hai đơn của cùng một người. Liên kết trong luồng khiếu nại mở hồ sơ theo vai trò, kể cả đơn lẻ của vườn. Nhân viên vườn không có đường mở hồ sơ khiếu nại sỉ dành cho chủ vườn.

[Dịch vụ hội thoại](../../apps/api/src/modules/messaging/messaging.service.ts) lấy 100 luồng gần nhất trong phạm vi tài khoản và giữ thêm luồng chưa đọc hoặc hồ sơ đang chờ phản hồi, hòa giải hay đã ra quyết định chưa đóng. Điều kiện quyền được áp dụng trước khi lấy danh sách. Mở hai hội thoại của cùng một khách, lọc theo mã và kiểm tra đường về hồ sơ bằng [kiểm thử liên kết](../../apps/web/src/features/messaging/model.test.ts) và [kiểm thử hộp thư](../../tests/e2e/experience.spec.ts).

## Mục đích và cách sử dụng

Mở hội thoại từ hồ sơ vườn, yêu cầu báo giá, đơn hàng hoặc hồ sơ khiếu nại. **Hộp thư** liệt kê các cuộc trò chuyện và số tin chưa đọc. Người gửi có thể bổ sung ảnh, đính kèm thẻ sản phẩm, lô hoặc chào giá, sửa trong năm phút và thu hồi tin. Điều phối hoặc kiểm duyệt có thể đọc nội dung gốc và lịch sử sửa trong các luồng đơn và khiếu nại thuộc phạm vi hòa giải.

Các hội thoại cùng một vườn được phân biệt bằng loại việc, mã giao dịch và thời điểm gửi. Khi cần nhận diện cả hai bên, dòng phụ dành cho tên bên còn lại. Ở các hội thoại khác, dòng này trích tối đa 90 ký tự đầu của tin cuối (`lastMessage` của `GET /api/inbox`). Tin đã thu hồi chỉ ghi “Tin đã thu hồi”. API không trả nội dung cũ.

## Luồng hoạt động đầu cuối

Khi khách mở hội thoại từ yêu cầu báo giá, API kiểm tra khách sở hữu yêu cầu và vườn có lời mời. Khi vườn trả lời, API kiểm tra chủ vườn hoặc nhân viên còn hoạt động của đúng vườn. Bản ghi tin nhắn được lưu và giao dịch phát tín hiệu PostgreSQL. Các thẻ nhận SSE, kiểm tra phiên và quyền của người dùng, rồi tải lại dữ liệu hội thoại và số tin chưa đọc.

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Hộp thư: không mở hội thoại "hỏi nhà vườn", báo giá hay đơn với nhà vườn của mình khi đứng ở phía mua ([messaging.service.ts](../../apps/api/src/modules/messaging/messaging.service.ts), `open`). Vì thành viên có thể ở cả hai phía, `farm_inquiry` luôn là phía mua; với `order_thread`/`dispute_thread` mà chủ vườn là người mua, backend thử lại không lọc theo nhà vườn mình (dự phòng) rồi xét phía mua. Luồng SSE nạp lại `farm` vì không đi qua guard sau khi kết nối.

## Frontend

Tên hội thoại ở đầu khung chat là `h2` nhưng dùng `--font-body` (Momo Trust Sans) từ [nền chung](../../apps/web/src/style.css), không dùng Phudu, vì Phudu chỉ có chữ in hoa ([messaging.module.css](../../apps/web/src/features/messaging/messaging.module.css)).

Lớp dữ liệu: kiểu `Message`/`Conversation`/`Thread` (gồm `farmSlug`, `contextCode`, `contextTitle`, `retailOrder`, `retailDispute`) và các lời gọi hội thoại (`getOlderMessages`, `markConversationRead`, `sendMessage`, `editMessage`, `recallMessage`, `uploadMessageImages`) nằm trong [messaging/api.ts](../../apps/web/src/features/messaging/api.ts). Logic danh tính, lọc hội thoại, liên kết hồ sơ theo quyền và nhóm tin theo ngày/người gửi nằm tại [messaging/model.ts](../../apps/web/src/features/messaging/model.ts) (kiểm thử đơn vị tại [model.test.ts](../../apps/web/src/features/messaging/model.test.ts)). Khung nhập tin dùng `errorSummary` để lỗi 422 nêu rõ lý do theo trường. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Trong [hộp thư](../../apps/web/src/features/messaging/pages.tsx), mỗi dòng hội thoại hiển thị chữ cái đầu ổn định, tên đối tác, tên nhà vườn (với tài khoản quản trị hoặc thành viên vừa mua vừa bán), loại việc kèm mã ngắn (`YC-…` hoặc `BL-…` khi có mã nghiệp vụ) và giờ gửi gọn. Ô tìm kiếm phía trên lọc các hội thoại đã tải từ `/api/inbox` bằng phép so khớp bỏ dấu trên tên khách, tên vườn, loại hội thoại, mã hồ sơ, tiêu đề và trích tin cuối; khi không có kết quả sẽ hiện thông báo kèm nút **Xóa từ khóa**. Lọc danh sách không đóng cuộc trò chuyện đang mở hoặc làm mất bản nháp.

Trạng thái rỗng khi chưa có hội thoại phân biệt rõ theo vai trò và tình trạng hồ sơ vườn (`emptyInboxGuide`): vườn đang chờ duyệt/bị từ chối/tạm ngưng thấy nút **Xem tình trạng hồ sơ** dẫn tới `/quan-ly/ho-so` thay vì dẫn sang trang yêu cầu báo giá; vườn đang hoạt động mở `/quan-ly/yeu-cau-nhan-duoc`; kiểm duyệt viên mở `/quan-tri/duyet-nha-vuon`; điều phối mở `/quan-tri/phan-anh`; khách mua mở `/nha-vuon`.

[Màn hộp thư](../../apps/web/src/features/messaging/pages.tsx) dùng hai cột trên máy tính (từ 832 px) và tách hai màn hình trên điện thoại có nút quay lại trên thanh tiêu đề hội thoại. Thanh tiêu đề hội thoại hiển thị loại việc + mã hồ sơ, tiêu đề/tên hai bên và liên kết mở hồ sơ gốc (`threadSourceLink`) chỉ khi tài khoản hiện tại có quyền truy cập đích (tránh liên kết 403 với nhân viên vườn ở khiếu nại sỉ hoặc kiểm duyệt viên ở khiếu nại đơn). Tin cũ tải theo con trỏ. Mở một luồng sẽ đánh dấu đến tin cuối đã hiển thị. Menu tài khoản hiển thị số chưa đọc và nhận cập nhật trên cùng kết nối SSE của thẻ trình duyệt.

### Đọc hội thoại, phân biệt 3 bên và khung soạn tin

[Hội thoại](../../apps/web/src/features/messaging/pages.tsx) và [messaging.module.css](../../apps/web/src/features/messaging/messaging.module.css) dựng khung chiếm trọn chiều cao khung nhìn khả dụng với vùng tin nhắn cuộn độc lập và khung soạn ghim ở đáy. Tin nhắn tách đúng một tiêu đề ngày cho mỗi ngày Việt Nam (`Hôm nay`, `Hôm qua`, `dd/MM`) và gom các tin liên tiếp của cùng người gửi; dưới nhóm chỉ hiện giờ Việt Nam (`HH:mm`) của tin cuối, hỗ trợ bấm vào bong bóng hoặc nút đồng hồ (kể cả bằng bàn phím) để xem giờ từng tin trong nhóm nhiều tin.

Các bên trong hội thoại nhiều người (khách mua, nhà vườn, điều phối/BQL) được phân biệt cả bằng màu sắc lẫn hình khối và nhãn vai trò để nhận diện ngay cả khi bỏ màu:

- **Tin của người đang đăng nhập:** căn phải, bong bóng màu thương hiệu (`--night`).
- **Khách mua:** căn trái, ảnh chữ cái đầu tông tím nhạt, nhãn vai trò `Khách mua`, bong bóng trung tính.
- **Nhà vườn:** căn trái, ảnh chữ cái đầu tông lá, nhãn tên nhà vườn có viền riêng, bong bóng xanh nhạt kèm viền nhấn cạnh trái.
- **Điều phối / Kiểm duyệt / Ban quản lý:** dải thông báo ngang riêng màu hổ phách nhạt kèm viền trái đậm, biểu tượng khiên và nhãn vai trò (`· Điều phối`, `· Kiểm duyệt`, `· Quản trị`).

Thao tác **Sửa tin nhắn** và **Thu hồi tin nhắn** được đưa vào menu `•••` của từng tin có quyền, không bày chữ "Thu hồi" trực tiếp trong bong bóng. Menu tự đo khoảng trống trong vùng hội thoại (`MessageActionMenu`) để ưu tiên mở sang trái hoặc lên trên sao cho không che tin nhắn lân cận hay tràn mép, đóng bằng `Escape` và trả tiêu điểm về đúng nút mở. Thu hồi luôn mở hộp thoại xác nhận `ConfirmDialog` có trích nội dung tin bị ảnh hưởng trước khi gọi API. Ảnh đính kèm trong tin mở trực tiếp qua trình xem ảnh `PhotoViewer`.

Khung soạn tin hợp nhất một hàng điều khiển cao 44 px với biểu tượng căn tâm chính xác, không còn dòng nhắc phím `Enter` thường trực (vẫn giữ `Enter` gửi an toàn với bộ gõ tiếng Việt IME, `Shift+Enter` xuống dòng và mô tả ẩn cho trình đọc màn hình). Các nút đính kèm và nút gửi đặt tách hai bên ngoài khung viền của ô nhập (`.inputWrap`) để khi người dùng gõ nhiều dòng không sinh khoảng trống thừa bên trong ô nhập và giữ khoảng ngang rộng hơn cho chữ. Ô nhập tự giãn tối đa 4 dòng trên màn rộng và thu gọn trần 3 dòng (`max-block-size: 68px`, cuộn trong ô) cùng tiêu đề/thẻ đính kèm gọn trên màn thấp (`max-height: 620px`, như 320 × 568 px) để giữ khoảng đọc hội thoại rộng.

Cuộn vùng tin nhắn theo dõi trực tiếp việc người dùng có đang ở đáy hay không (`isAtBottomRef` cập nhật qua `onScroll`, kết hợp `ResizeObserver` trên `.transcript` và cờ `wasAtBottom` khi mở/đóng hộp thoại đính kèm): khi đang ở đáy, mọi lần ô nhập nở dòng hoặc hiện thẻ đính kèm đều giữ trọn tin nhắn cuối trong khung nhìn; ngược lại, khi người dùng đã cuộn lên đọc tin cũ, việc gõ nhiều dòng, thêm đính kèm hoặc có tin mới sẽ không tự cuộn ngược xuống đáy. Trên màn rộng, hai nút biểu tượng mở khay đính kèm ảnh/thẻ ngay phía trên ô nhập; trên màn hẹp hoặc thấp (như 320 × 568 px), nút `+` mở hộp thoại bảng trượt đáy (`<dialog>`) chọn thẻ sản phẩm/lô/chào giá hoặc tối đa 5 ảnh rồi trả về thẻ xem trước gọn trong khi giữ nguyên bản nháp, vị trí cuộn và con trỏ. Nút gửi tự thu gọn thành biểu tượng 44 × 44 px theo bề rộng cột hội thoại để không xuống dòng. Mỗi tin vừa gửi hiện **Đang gửi…** và khi lỗi chuyển sang **Gửi thất bại** kèm **Thử lại** và **Hủy**. Sửa và thu hồi tin báo kết quả qua toast (`notify.success`).

## Backend và dữ liệu

| API                                                       | Hành vi                                                                                                            |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /api/inbox`, `GET /api/inbox/:id`                    | Danh sách theo người dùng (kèm `farmSlug`, `contextCode`, `contextTitle`, `retailDispute`) và chi tiết phân trang. |
| `GET /api/inbox/:id/cards`                                | Danh sách nội dung người dùng có thể đính kèm trong hội thoại.                                                     |
| `POST /api/inbox`                                         | Mở hoặc lấy lại luồng theo ngữ cảnh và các bên.                                                                    |
| `POST /api/inbox/:id/messages`, `/read`                   | Gửi tin hoặc cập nhật mốc đọc.                                                                                     |
| `POST /api/inbox/:id/messages/:messageId/edit`, `/recall` | Chỉ người gửi có quyền. Lệnh mang `version` và khóa chống lặp.                                                     |
| `GET /api/inbox/stream`                                   | SSE dùng cookie phiên, nhịp duy trì 25 giây và `X-Accel-Buffering: no`.                                            |

[MessagingService](../../apps/api/src/modules/messaging/messaging.service.ts) kiểm tra bên tham gia trước khi đọc hay ghi, và ràng buộc quyền tải ảnh riêng tư với luồng chứa tin. Tối đa năm ảnh trên mỗi tin. Khi thu hồi, người tham gia thấy **Tin nhắn đã thu hồi** và ảnh bị ẩn. Phiên bản trước khi sửa được lưu trong `message_revisions`. Các liên kết đến tài khoản, nhà vườn và ngữ cảnh được ràng buộc bằng khóa ngoại PostgreSQL.

**Truy cập dữ liệu (G09).** `MessagingService` không còn SQL thô: đọc và ghi đi qua `EntityManager`/`QueryBuilder` trên các entity ở [messaging.entities.ts](../../apps/api/src/modules/messaging/messaging.entities.ts) (`Conversation`, `Message`, `MessageRevision`, `ConversationRead`) và entity của module khác (`Account`, `ArtisanProfile`, `Invitation`, `Allocation`, `RetailOrder`, `Dispute`...), nối bằng `innerJoin(Entity, alias, điều kiện)` nên không đổi schema. Điểm đáng chú ý: (1) hội thoại luôn đọc kèm `buyerName`/`farmName` qua một truy vấn nối duy nhất, khóa dòng bằng `setLock('pessimistic_write', undefined, ['c'])` khi gửi/sửa (tương đương `FOR UPDATE OF c`); các cột sinh sẵn `requestId`/`orderId`... chỉ đọc; (2) mở hội thoại dùng `insert().orIgnore()` (`ON CONFLICT DO NOTHING`) rồi đọc lại theo bốn khóa duy nhất; (3) phân trang `before` so khóa `(createdAt, id)` bằng `createdAt < mốc OR (createdAt = mốc AND id < mốc)` với mốc là truy vấn con theo id tin (không phụ thuộc cú pháp so sánh bộ giá trị), mốc không thuộc hội thoại thì trang rỗng; (4) mốc đã đọc chỉ tiến: bước `update(... lastReadAt < mốc)` rồi, nếu chưa có dòng, `insert().orIgnore()`; hai lần đọc đầu đồng thời có thể phát thừa một gợi ý SSE, vô hại vì người nhận luôn đọc lại; (5) mốc thời gian tin gửi `max(now, tin trước + 1 ms)` tính ở ứng dụng; (6) thẻ đính kèm tải bằng `findOne` theo từng loại, nhãn ghép chuỗi ở ứng dụng.

[InboxStreamService](../../apps/api/src/modules/messaging/inbox-stream.service.ts) nghe sự kiện qua giao diện `ChangeFeed` ([database/dialect](../../apps/api/src/database/dialect/database-dialect.ts)); cài đặt PostgreSQL mở một kết nối `LISTEN` riêng trên mỗi tiến trình API và `MessagingService` phát bằng `pg_notify` trong cùng giao dịch ghi. Sự kiện chỉ mang định danh hội thoại, được phát sau commit và lọc theo quyền. Khi máy chủ kết nối lại, tín hiệu đồng bộ giúp trình duyệt lấy trạng thái hiện tại. Proxy cần chuyển dữ liệu SSE theo luồng để giữ độ trễ thấp. Địa chỉ PostgreSQL của API cần hỗ trợ kết nối theo phiên để chạy `LISTEN`.

## Cách kiểm tra

[model.test.ts](../../apps/web/src/features/messaging/model.test.ts) kiểm phân loại 3 bên (khách/vườn/điều phối) và nhân viên vườn, lọc bỏ dấu theo tên khách/vườn/mã, giới hạn quyền cho liên kết hồ sơ gốc, nhóm ngày và giờ `HH:mm`, cùng hướng dẫn rỗng theo trạng thái hồ sơ nhà vườn. [Ca tích hợp lớp repository](../../tests/integration/messaging-notifications-analytics.test.mjs) mở hội thoại hỏi nhà vườn, gửi 52 tin để kiểm phân trang theo `(createdAt, id)` qua hai trang, số chưa đọc, mốc đã đọc chỉ tiến và danh sách thẻ đính kèm. [Ca tích hợp Phase 3](../../tests/integration/commercial-phase3.test.mjs) đo SSE, kiểm tra hai vườn trên cùng yêu cầu, hạn chỉnh sửa, ảnh riêng tư và quyền sau thu hồi. [Ca Playwright Phase 3](../../tests/e2e/commercial-phase3.spec.ts) có hai phiên trình duyệt và đợi tin xuất hiện trong hai giây.

## Định tuyến SSE theo người nhận hội thoại (Phase 3 fix)

- [InboxStreamService](../../apps/api/src/modules/messaging/inbox-stream.service.ts) không còn phát tán sự kiện `pg_notify('vbloom_inbox', threadId)` tới mọi kết nối SSE đang mở (`O(N)` fan-out).
- Khi nhận `pg_notify`, service gọi `MessagingService.recipientAccountIds(threadId)` ([messaging.service.ts](../../apps/api/src/modules/messaging/messaging.service.ts)) để lấy đúng danh sách tài khoản tham gia (`buyerId`, chủ hộ + `farm_staff` chưa thu hồi, và điều phối/admin chỉ khi `contextType IN ('order_thread','dispute_thread')`), kiểm tra lại hiệu lực phiên và chỉ đẩy khung SSE tới đúng các kết nối thuộc tập này. Kiểm chứng cách ly tại [inbox-stream.spec.ts](../../apps/api/src/modules/messaging/inbox-stream.spec.ts).

## Kiểm tra hộp thư có nội dung

Trong môi trường demo, mở `/hop-thu` bằng khách mua hoặc vườn liên quan đến khiếu nại đang hòa giải. [Bộ nạp](../../apps/api/src/database/seed/commercial-phase4.ts) bổ sung trao đổi giữa các tài khoản hư cấu qua dịch vụ nhắn tin cho trường hợp chưa có hội thoại tương ứng. Quyền xem và gửi dựa trên giao dịch như các hội thoại khác.

## Bố cục trang (23/12/2026)

Khi hộp thư trống, nút giữa trang dẫn đến nơi bắt đầu trao đổi theo vai trò. Trên máy tính, nếu hội thoại mới nhất còn tin chưa đọc, cột phải hiện tên, ảnh chữ cái, loại việc hoặc mã hồ sơ và số tin chưa đọc của hội thoại đầu tiên khớp bộ lọc. Phần xem trước chỉ dùng dữ liệu danh sách. Thử tìm và xóa từ khóa rồi kiểm tra số chưa đọc vẫn giữ nguyên. Bấm **Mở hội thoại** hoặc chọn một dòng để đọc tin. Nếu hội thoại mới nhất đã đọc hết, máy tính mở sẵn hội thoại đó.

[Cách hiển thị tên](../../apps/web/src/features/messaging/model.ts) phụ thuộc vào bên tham gia từng cuộc trao đổi. Với cùng một câu hỏi, bên mua thấy **Hỏi nhà vườn**, chủ vườn và nhân viên phụ trách thấy **Khách hỏi**. Khi quản trị mở đơn lẻ thiếu tiêu đề, tên khách ở dòng chính và tên vườn ở dòng phụ. [Kiểm thử hai phiên](../../tests/e2e/commercial-phase3.spec.ts) đối chiếu nhãn trên màn hình khách và vườn trước khi gửi tin.

Dưới 832 px, nút quay lại ở đầu cuộc trò chuyện đưa về danh sách. Trên màn hình hẹp hoặc cao tối đa 700 px, nút thêm mở hộp thoại đính kèm riêng cho ảnh và thẻ. Khi đóng, nội dung đã nhập và thẻ đã chọn vẫn ở khung soạn; nếu trước đó người dùng đang ở đáy thì vùng tin nhắn tiếp tục bám đáy để hiện trọn tin cuối, còn nếu đang đọc tin cũ thì giữ nguyên vị trí cuộn. Trên màn hình lớn, hai nút mở khay ngay trong khung soạn. Thử nghiệm bằng Playwright ở 320 × 568 px (kèm 390 × 844, 768 × 1024, 1440 × 900 px) xác nhận: nhập 4 dòng chữ và gắn thẻ sản phẩm giữ khoảng đọc ~259 px (tăng từ ~204 px), không cắt tin cuối, không tự cuộn khi đang đọc tin cũ, nút 44 px cân đối không tràn ngang và `Escape` trả tiêu điểm về ô nhập.
