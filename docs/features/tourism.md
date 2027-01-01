# Trải nghiệm nông nghiệp và đặt lịch tham quan vườn (`TOURISM`)

> Mô tả phần đã triển khai cho Phase 4 (`FR-TOU-01…05`, `SC-09`, `SM-06`). Xem [SRS thương mại](../srs-commercial.md) và [kiến trúc](../architecture.md).

## Trạng thái và phạm vi

- Đã triển khai backend tại `apps/api/src/modules/tourism/` và tích hợp với [thanh toán & ký quỹ](payments.md), [bản đồ làng nghề](village-map.md), [đánh giá](reviews.md) và tác vụ nền.
- Đã triển khai giao diện tại `apps/web/src/features/tourism/` (trang chi tiết trải nghiệm `/trai-nghiem/:id`, ví vé `/ve-tham-quan`, chi tiết vé & thẻ QR `/ve-tham-quan/:code`, quản lý trải nghiệm & soát vé QR `/quan-ly/tham-quan`).

## Giữ chỗ đúng giá và thời lượng

Khách chọn suất, kiểm tra số người và tổng sau ưu đãi. Suất còn một chỗ mặc định một khách. [Trang đặt vé](../../apps/web/src/features/tourism/pages.tsx) gửi tổng đã xem ở `expectedTotalVnd`. [Dịch vụ tham quan](../../apps/api/src/modules/tourism/tourism.service.ts) khóa suất, kiểm tra số chỗ, thời gian và tính lại tiền. Giá đổi trả `409 TOUR_PRICE_CHANGED` để khách xem lại. Chưa tăng số người đã giữ ở bước lỗi.

Vườn không thể tạo hoặc mở lại khung ngắn hơn dịch vụ, hay tăng thời lượng làm khung đang mở không còn đủ dài. Ví dụ dịch vụ 120 phút có thể mở 08:00–10:00. Ngừng nhận đặt khi đến giờ bắt đầu. Nếu giữ lúc 07:59, hạn trả là 08:14. Trả đúng hạn sau giờ bắt đầu vẫn được xác nhận khi suất còn hiệu lực. Hạn giữ tối đa 15 phút và không vượt giờ kết thúc. Các khung cũ quá ngắn bị loại khỏi danh sách nhận đặt.

Nếu khách còn mở mã chuyển khoản của một suất cũ, [API trạng thái thanh toán](../../apps/api/src/modules/payments/payments.service.ts) kiểm tra cả giờ kết thúc và thời lượng dịch vụ. Khi khung đã hết hoặc quá ngắn, `paymentClosed` yêu cầu giao diện dừng mời chuyển tiền, kể cả khi thời gian ghi trên mã vẫn còn.

[Khi tiền đến](../../apps/api/src/modules/tourism/tourism-settlement.service.ts), máy chủ khóa suất rồi vé, kiểm tra lại cả mốc hết giờ. Khoản đến muộn hoặc khung cũ không đủ thời lượng được ghi chờ đối soát hoàn, không cấp mã vào vườn. Trả chỗ đúng một lần cho vé đang chờ đã hết hiệu lực. Từ đúng giờ kết thúc, vé đã xác nhận cũng ngừng hiển thị mã, không soát được nữa. Vẫn có thể báo vườn không đón theo hạn 24 giờ.

Hai phía thấy vé còn mở và tối đa 100 vé lịch sử gần nhất. Gom lượt đón theo mã suất để tách hai buổi cùng giờ. [Làm mới vé](../../apps/web/src/features/tourism/ticket-refresh.ts) theo khoảng thời gian máy chủ báo tới mốc kế tiếp, kể cả khi người dùng giữ nguyên trang. Thử mốc hết giờ, quá hạn, giá đổi, quyền xem mã và sự kiện lặp trong [kiểm thử bảo vệ vé](../../tests/integration/tour-protection.test.mjs).

## Mục đích và cách sử dụng

- Nhà vườn đang hoạt động (`artisan`) tạo trải nghiệm (`photo_pass`, `self_cut`, `workshop`, `group_tour`), tải 1–5 ảnh bìa công khai, khai báo giá mỗi khách, ưu đãi nhóm và thời hạn hủy miễn phí (`freeCancelHours`), sau đó mở các khung giờ (`tour_slots`) theo ngày giờ Việt Nam (`Asia/Ho_Chi_Minh`).
- Khách mua đã xác minh email xem các trải nghiệm từ `/ban-do` hoặc `/nha-vuon/:slug`, chọn khung giờ tại `/trai-nghiem/:id`, đặt chỗ và thanh toán qua SePay (mặc định khi đã cấu hình; tiêu đề khu vực là **Chuyển khoản giữ chỗ** dùng chung thẻ chuyển khoản hai cột `SepayTransferPanel`, nút mô phỏng chế độ thử viền đứt và lối **Đặt lại vé mới** khi hết hạn, xem [payments](payments.md#thanh-toan-qua-sepay)) / VietQR / VNPay / MoMo.
- Khi tới vườn, chủ vườn hoặc nhân viên (`artisan_staff`) mở `/quan-ly/tham-quan` quét mã QR trên camera (`BarcodeDetector`) hoặc nhập cả chuỗi dưới QR do khách xuất trình để check-in.

## Luồng hoạt động đầu cuối

1. Khách gửi `POST /api/tour-slots/:slotId/bookings` kèm `Idempotency-Key`.
2. Backend khóa hàng `tour_slots` bằng khóa bi quan của TypeORM (`lock: { mode: 'pessimistic_write' }`, tương đương `SELECT ... FOR UPDATE`), kiểm tra `bookedGuests + guests <= maxGuests` (nếu thiếu chỗ trả `409 SLOT_FULL`), tính `BigInt` VND kèm chiết khấu nhóm nửa-làm-tròn lên, tăng `bookedGuests`, tạo `tour_bookings` ở trạng thái `pending_payment` (giữ tối đa 15 phút, chậm nhất tới giờ kết thúc) và sinh giao dịch `payment_transactions`.
3. Khi tiền đến đúng hạn và suất còn hợp lệ, `TourismSettlementService.receive()` ghi `hold` vào `escrow_ledger`, cộng `farm_wallets.pendingEscrowVnd` và chuyển vé sang `confirmed`, mở thẻ QR vào cổng.
4. Nếu khách hủy trước `slotStart - freeCancelHours`, vé chuyển `cancelled`, hoàn lại `bookedGuests` vào suất và ghi `refund_buyer`/`refund_pending`.
5. Tại cổng vườn, `POST /api/tour-bookings/:code/check-in` chuyển `confirmed -> checked_in`; quét lặp lại trả `409 ALREADY_CHECKED_IN`.
6. Sau giờ kết thúc khung giờ (`Asia/Ho_Chi_Minh`), worker `TourismService.sweep()` giải ngân `checked_in -> completed` (trừ 5% hoa hồng sàn vào `farm_wallets.availableBalanceVnd`, mở đánh giá `"Tham quan vườn"`). Vé còn `confirmed` chưa bị tính không đến ngay, xem mục dưới.

## Vườn hủy buổi hoặc không đón khách

### Ngừng nhận khách và hủy buổi

Ở `/quan-ly/tham-quan`, chủ vườn mở nút ba chấm trên khung giờ chưa bắt đầu.

| Thao tác                           | Khung giờ | Vé đã đặt                                              | Tiền                                               |
| ---------------------------------- | --------- | ------------------------------------------------------ | -------------------------------------------------- |
| **Ngừng nhận khách** (mở lại được) | `closed`  | giữ nguyên, vườn vẫn phải đón                          | không đổi                                          |
| **Hủy buổi**                       | `closed`  | mọi vé chờ thanh toán và đã xác nhận thành `cancelled` | vé đã trả được hoàn đủ, không áp hạn hủy của khách |

Hủy buổi cần lý do 5 đến 300 ký tự, gửi tới từng khách kèm thông báo. Hộp xác nhận nêu số vé và tổng tiền hoàn (API tính sẵn trên từng khung). Bị từ chối `409` khi buổi đã bắt đầu (`SLOT_STARTED`), đã có vé check-in (`SLOT_HAS_CHECK_IN`) hoặc khung vừa thay đổi (`VERSION_CONFLICT`, ví dụ có khách mới đặt). Nhân viên vườn không hủy được.

Khoản hoàn đi theo đường của hủy vé: ký quỹ về 0, sổ ghi `refund_buyer`, giao dịch hoàn ở trạng thái `refund_pending` chờ kế toán. Khách chuyển khoản sau khi vé đã hủy cũng vào hàng chờ hoàn.

### Khách báo vườn không đón

1. Buổi kết thúc mà vé chưa check-in, khách nhận đúng một thông báo nhắc báo trong 24 giờ.
2. Từ giờ bắt đầu đến hết 24 giờ sau giờ kết thúc (`NO_SHOW_GRACE_HOURS`), khách mua bấm **Vườn không đón tôi** trên vé `confirmed`, mỗi vé một lần. Điều phối viên, quản trị và chủ vườn được báo.
3. Khi đang chờ xử lý, tiền nằm nguyên ở ký quỹ, sweep bỏ qua vé, vườn không check-in được và khách không tự hủy được (`REPORT_PENDING`); mã vào vườn bị ẩn.
4. Điều phối viên hoặc quản trị xử lý ở `/quan-tri/ve-tham-quan`, ghi căn cứ 5 đến 400 ký tự mà hai bên đều đọc được:
   - **Hoàn tiền cho khách**: vé `cancelled`, trả lại chỗ, hoàn đủ.
   - **Trả tiền cho vườn**: vé `no_show`, quyết toán trừ 5% hoa hồng.
5. Không ai báo thì qua mốc 24 giờ vé thành `no_show` và vườn nhận tiền.

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Tham quan: không đặt vé trải nghiệm của nhà vườn mình ([tourism.service.ts](../../apps/api/src/modules/tourism/tourism.service.ts), lúc giữ chỗ trong giao dịch).

## Frontend

Lớp dữ liệu và lỗi theo trường: chi tiết trải nghiệm (`getTourExperience`), soát vé (`checkInBooking`), tạo trải nghiệm (`createTourExperience`) và thêm khung giờ (`addTourSlot`) nằm trong [tourism/api.ts](../../apps/web/src/features/tourism/api.ts); các form quản lý hiện lỗi 422 cạnh ô. Phần đặt chỗ và thanh toán vé vẫn dùng `post` của `payments/commercial.tsx` và thuộc đợt thanh toán. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Trên [trang trải nghiệm](../../apps/web/src/features/tourism/list-page.tsx), bộ lọc nằm ngay dưới tiêu đề, chồng lên chân ảnh ở màn hình rộng. Từ 1.301 px, chế độ danh sách xếp hai vé mỗi hàng để so sánh ảnh, giá mỗi người, chỗ còn lại và giờ tham quan. Thử đổi ngày rồi mở vé bằng Đặt giữ chỗ để kiểm tra đúng khung giờ. Chế độ lịch tuần vẫn dùng cùng dữ liệu.

Trên màn hình dưới 1.024 px, [danh sách](../../apps/web/src/features/tourism/list-page.tsx) ưu tiên ngày và số chỗ. Mở **Lọc thêm** để chọn loại, thời lượng và giá. Trang chi tiết đưa ngày, giờ, số chỗ còn và giá của khung đang chọn lên gần tên trải nghiệm. Giá, ngày và số chỗ phải khớp cùng một khung. Danh sách vé và lịch tuần chuyển mã khung qua `khung`, kể cả khi cần đăng nhập. Nếu khung đó hết chỗ, trang báo chọn lại. Bấm **Chọn giờ** để đổi. [Vé có QR](../../apps/web/src/features/tourism/pages.tsx) đưa mã lên đầu trên điện thoại cùng thông tin vườn và lượt khách. Vé chờ thanh toán vẫn nêu hạn giữ chỗ. Hủy vé vẫn cần xác nhận.

Ở [trang vé bị báo](../../apps/web/src/features/tourism/admin.tsx) `/quan-tri/ve-tham-quan`, chọn **Hoàn tiền cho khách** hoặc **Trả tiền cho vườn**. Trước khi gửi, kiểm tra người nhận, mã vé, giá trị vé và lưu ý phí sàn khi chi cho vườn. Chỉ kết quả đã chọn mới có nút xác nhận. Đổi lựa chọn hoặc hủy xác nhận chưa ghi quyết định. Máy chủ vẫn kiểm tra quyền và phiên bản vé khi nhận yêu cầu.

- `apps/web/src/features/tourism/list-page.tsx` ([list.module.css](../../apps/web/src/features/tourism/list.module.css)): trang công khai `/trai-nghiem` (đặt trong menu chính TK-12) với hero `BrandImage` (`page-experience`), bộ lọc theo loại trải nghiệm, ngày tham quan, thời lượng, mức giá/người và số chỗ tối thiểu, cùng chế độ chuyển đổi **Danh sách vé** (thẻ trải nghiệm hai cột gọn gàng đặt giá cạnh tên trải nghiệm, dòng ngày giờ và số chỗ trống ngay dưới tên, hàng nút **Đặt giữ chỗ** / **Xem vườn** căn thẳng đáy để cả hai thẻ đầu hiển thị trọn vẹn trong màn hình `1.440 × 900` và thẻ đầu gọn trong `390 × 844`) và **Lịch tuần** nhóm theo tuần từ thứ hai đến chủ nhật. Dùng **Tuần có lịch** để chuyển tới các tuần khác còn suất phù hợp. Chọn ngày cụ thể sẽ đưa về tuần chứa ngày đó.
- `apps/web/src/features/tourism/pages.tsx`: `TourExperiencePage` (`/trai-nghiem/:id`, giữ cụm ảnh mosaic và lịch chọn khung giờ gọn gàng; trong khối **Đặt vé tham quan**, đặt khung tóm tắt gồm ngày giờ đã chọn, số chỗ còn lại, giá/tổng thanh toán và chính sách hủy miễn phí ngay sát nút **Đặt giữ chỗ & thanh toán** hoặc **Đăng nhập để đặt lịch**), `TourBookingsPage` (`/ve-tham-quan`), `TourBookingDetailPage` (`/ve-tham-quan/:code`, hiện QR, thanh toán/mô phỏng thanh toán, hủy miễn phí, form đánh giá sau tham quan).
- `apps/web/src/features/tourism/manage.tsx`: `FarmTourismPage` (`/quan-ly/tham-quan`) chia hai mục qua `?muc=` (**Đón khách & Soát vé** mặc định và **Chương trình & Lịch đón** `?muc=lich`). Mục soát vé đặt khung **Soát vé QR tại cổng vườn** (camera + nhập mã thủ công) ngay cạnh **Danh sách khách cần đón** có chọn buổi theo ngày/giờ Việt Nam (ưu tiên buổi đang diễn ra hoặc sắp tới, giữ tham số `?buoi=`, `?tim=`, `?trang-thai=`), tìm tên khách/mã vé và lọc theo trạng thái máy chủ; mục chương trình tách riêng danh sách trải nghiệm, khung giờ và thao tác tạo/ngừng nhận/hủy buổi theo đúng quyền chủ vườn (`isOwner` và cờ `canStop`/`canReopen`/`canCancel` từ API). Logic phân buổi và lọc nằm ở [gate-sessions.ts](../../apps/web/src/features/tourism/gate-sessions.ts) (unit test tại [gate-sessions.test.ts](../../apps/web/src/features/tourism/gate-sessions.test.ts)).
- Tích hợp CTA đặt lịch vào `apps/web/src/features/village-map/page.tsx`, `apps/web/src/features/artisans/pages.tsx`, trang chủ `/`, `/lang-hoa` và lịch vé sắp tới trên `/khach-hang` (`apps/web/src/features/retail/pages.tsx`).

### Vé tham quan

Trên biểu mẫu đặt lịch, khách chọn cách thanh toán từ danh sách hoặc các nút logo SePay, VietQR, VNPay và MoMo. Hai bộ điều khiển cùng cập nhật phương thức gửi trong yêu cầu đặt chỗ. [Trang trải nghiệm](../../apps/web/src/features/tourism/pages.tsx) chỉ hiện SePay khi cấu hình phương thức của máy chủ bật lựa chọn này.

[Chi tiết vé](../../apps/web/src/features/tourism/pages.tsx) đặt mã, ngày, giờ và số khách trong dải trạng thái. Vé giữ chỗ dẫn tới phần thanh toán. Vé đã xác nhận có mã QR, liên kết chỉ đường theo địa chỉ vườn và tệp lịch `.ics` được trình duyệt tạo từ giờ Việt Nam. Menu hủy hiển thị cửa sổ hủy miễn phí của trải nghiệm. API kiểm tra chủ vé, phiên bản và hạn hủy trước khi ghi hoàn tiền.

## Backend

### API và quyền

- `GET /api/tour-experiences` và `GET /api/tour-experiences/:id` (`@Public()`): danh sách và chi tiết trải nghiệm đang mở kèm ảnh công khai và danh sách suất còn chỗ (`nextSlot` và mảng `slots` phục vụ lọc và lịch tuần ở `/trai-nghiem`; giữ tương thích trường hiện có trong `apps/api/src/modules/tourism/tourism.service.ts` và `docs/openapi.json`).
- `GET /api/my/tour-experiences` (`artisan`, `artisan_staff`): quản lý trải nghiệm, suất và danh sách vé của nhà vườn.
- `POST /api/my/tour-experiences`, `PUT /api/my/tour-experiences/:id`, `POST /api/my/tour-experiences/:id/slots`, `PUT /api/my/tour-slots/:slotId` (`artisan`): quản lý lịch tham quan theo chủ sở hữu.
- `POST /api/tour-slots/:slotId/cancel` `{ version, reason }` (chủ vườn, `@Idempotent(true)`): hủy buổi, trả `{ cancelledBookings, refundedVnd }`.
- `POST /api/tour-bookings/:code/report` `{ version, reason }` (khách mua, `@Idempotent(true)`): báo vườn không đón.
- `GET /api/admin/tour-bookings/reports?status=open|resolved&page` (`COORDINATOR_ROLES`): danh sách báo cáo, 20 dòng mỗi trang.
- `POST /api/admin/tour-bookings/:id/resolve` `{ decision: 'refund'|'release', note }` (`COORDINATOR_ROLES`, `@Idempotent(true)`): phán quyết.
- `POST /api/tour-slots/:slotId/bookings` (`buyer`, `@Idempotent(true)`): giữ chỗ có khóa bi quan và thanh toán.
- `GET /api/tour-bookings`, `GET /api/tour-bookings/:code`, `POST /api/tour-bookings/:code/cancel` (`buyer`, `@Idempotent(true)`): xem ví vé, thẻ QR và hủy miễn phí trước hạn.
- `POST /api/tour-bookings/:code/check-in` (`artisan`, `artisan_staff`, `@Idempotent(true)`): soát vé cổng vườn.
- Tác vụ nền xử lý mỗi vé trong một giao dịch riêng; vé không quyết toán được (ví dụ lệch sổ ký quỹ) được báo vào bộ đếm lỗi tác vụ và không chặn các vé sau ([tourism.sweep.spec.ts](../../apps/api/src/modules/tourism/tourism.sweep.spec.ts)).

Trang chi tiết yêu cầu vườn công khai. Khi đặt, [TourismService](../../apps/api/src/modules/tourism/tourism.service.ts) kiểm tra cả điều kiện giao dịch và chụp `freeCancelHours` vào vé. Ví dụ vườn đổi từ 24 sang 72 giờ thì vé cũ vẫn được hủy trước 24 giờ. Vé trước migration lấy chính sách tại thời điểm chuyển đổi vì không có lịch sử điều kiện lúc đặt.

Chỉ khách mua có vé `confirmed` thấy `gateCode` và QR. [Màn soát vé](../../apps/web/src/features/tourism/manage.tsx) tách mã vé và phần xác nhận `proof` sau dấu chấm. API kiểm tra đúng vườn, khóa suất và vé, đối chiếu phần xác nhận theo vé với khóa máy chủ và kiểm tra giờ Việt Nam từ lúc bắt đầu đến trước giờ kết thúc. Ngoài giờ trả `409 OUTSIDE_VISIT_WINDOW`, sai phần xác nhận trả 403. Khi đổi khóa, khách mở lại vé để có mã mới. Ca SC-09 trong [kiểm thử tích hợp](../../tests/integration/commercial-phase4.test.mjs) kiểm tra trước giờ, đúng giờ, hết giờ, sai mã, quét lại và quyết toán.

## Truy cập dữ liệu (G09)

[TourismService](../../apps/api/src/modules/tourism/tourism.service.ts) và [TourismSettlementService](../../apps/api/src/modules/tourism/tourism-settlement.service.ts) không còn câu SQL thô nào: mọi thao tác đi qua repository và query builder của các entity trong [tourism.entities.ts](../../apps/api/src/modules/tourism/tourism.entities.ts) (cùng `PaymentTransaction`, `EscrowLedgerEntry`, `FarmWallet`, `Review`, `ArtisanProfile`, `Account`). Các điểm cần nhớ khi bảo trì:

- **Thứ tự khóa không đổi**: khung giờ (`lockSlot`) trước, vé (`lockBooking`) sau, rồi ví nhà vườn ở `EscrowService.wallet`. Đặt chỗ, hủy vé, soát vé, báo cáo, phán quyết và tác vụ nền đều theo thứ tự này (hủy buổi khóa các vé của khung theo `id`); `shiftBooked` cộng/trừ `bookedGuests` và tăng `version` khi đang giữ khóa dòng nên không mất cập nhật khi đặt đồng thời.
- **Mã vé trùng**: chèn bằng `insert().orIgnore()` với `id` tự sinh ở ứng dụng; đọc lại theo `id` để biết có chèn được không, thử tối đa 5 mã (trước đây là `ON CONFLICT (code) DO NOTHING RETURNING`). Giao dịch thanh toán từ cổng chèn qua `insertIfAbsent` (cùng cách: `id` tự sinh, đọc lại theo `id`) nên một sự kiện trùng vẫn trả `409 PAYMENT_EVENT_MISMATCH` mà không phụ thuộc cách PostgreSQL hay MySQL báo dòng bị bỏ qua.
- **Truy vấn có nối bảng** (danh sách công khai, chi tiết, ví vé, đánh giá) dùng `createQueryBuilder` nối bằng `innerJoin(Entity, alias, điều kiện)` rồi `getRawAndEntities` để trả thực thể cùng cột phụ; hình dạng JSON giữ nguyên. Điểm số sao và đếm đánh giá lấy từ truy vấn con gom nhóm (`AVG`/`COUNT` chuẩn ANSI); chi tiết dùng hàm cửa sổ `AVG(...) OVER ()`, `COUNT(*) OVER ()` rồi ép số ở TypeScript.
- **Ngày tham quan** là cột `date` đọc về chuỗi `YYYY-MM-DD`; số tiền `bigint` đọc về chuỗi; hai điểm này không đổi so với trước.
- Kiểm thử đơn vị [tourism.sweep.spec.ts](../../apps/api/src/modules/tourism/tourism.sweep.spec.ts) giả lập repository; luồng đặt chỗ, thanh toán, hủy, soát vé, quyết toán chạy thật trên PostgreSQL ở [commercial-phase4.test.mjs](../../tests/integration/commercial-phase4.test.mjs).

## Dữ liệu và ràng buộc

- Bảng `tour_experiences`, `tour_slots` (`CHECK ("bookedGuests" >= 0 AND "bookedGuests" <= "maxGuests")`), `tour_bookings` (`TTV-YYMM-XXXX` duy nhất) tại migration `1795820000000-phase4-checkout-and-tourism.ts`.
- Migration `1796200200000-tour-protection.ts` thêm vào `tour_bookings` cột nhắc khách (`noShowNoticeAt`) và cột báo cáo (`reportedAt`, `reportReason`, `reportResolution`, `reportResolvedAt`, `reportResolvedById`, `reportNote`). Báo cáo đang mở là `reportedAt` có giá trị và `reportResolution` trống.
- Bổ sung cột khóa ngoại tùy chọn `"tourBookingId"` vào `payment_transactions`, `escrow_ledger` và `reviews` để giữ một ngữ cảnh cho mỗi giao dịch/đánh giá.

## Giới hạn

- Ân hạn 24 giờ tính từ giờ kết thúc buổi, không tính từ lúc khách nhận nhắc: nếu tác vụ nền ngừng quá 24 giờ, vé được quyết toán ngay mà không có nhắc.
- Báo cáo chưa được điều phối viên xử lý thì tiền giữ vô thời hạn.
- Báo cáo không kèm ảnh; điều phối viên xác minh ngoài hệ thống.

## Cách kiểm tra và kết quả

- Unit test: `apps/api/src/modules/tourism/tourism-rules.spec.ts` (tính giá nhóm, hạn hủy miễn phí, mốc giờ `Asia/Ho_Chi_Minh`).
- Integration test: `tests/integration/commercial-phase4.test.mjs` (`409 SLOT_FULL`, `409 ALREADY_CHECKED_IN`, hủy miễn phí, sweep hoàn tất, đánh giá `"Tham quan vườn"`).
- [tour-protection.test.mjs](../../tests/integration/tour-protection.test.mjs): hủy buổi, báo vườn không đón, ân hạn 24 giờ, hai hướng phán quyết, quyền, gọi lặp, sổ ký quỹ và ví.
- E2E Playwright: `tests/e2e/commercial-phase4.spec.ts` (`360px` và `1280px`).

## Cập nhật ví vé dạng `Ticket` (Việc 3)

- Backend [tourism.service.ts](../../apps/api/src/modules/tourism/tourism.service.ts) trả thêm trường chỉ đọc `photo` trên `listMineBookings` (`GET /api/tour-bookings`) và `detail` (`GET /api/tour-bookings/:code`), kiểm chứng trong [commercial-phase4.test.mjs](../../tests/integration/commercial-phase4.test.mjs).
- Frontend [tourism/pages.tsx](../../apps/web/src/features/tourism/pages.tsx) dùng bảng `DataTable` chung cho danh sách `/ve-tham-quan` (ảnh nhỏ và tên kèm dòng phụ mã vé, vườn; ngày giờ, số khách, tổng tiền, trạng thái, "Mở vé & QR"; điện thoại thành thẻ dòng) và thẻ `<Ticket>` cho trang chi tiết: một khung duy nhất, dữ kiện bên trái, mã QR bên phải, "Hủy vé tham quan" ở chân khung; trang công khai `TourExperiencePage` giữ nguyên không chỉnh sửa.

## Trợ năng danh sách trải nghiệm (Việc 4, 04/12/2026)

Ở mục **Ghé thăm nhà vườn** trên [trang chủ](../../apps/web/src/features/catalog/home-sections.tsx), khách so sánh thời lượng, chi phí, khung giờ gần nhất và số chỗ trước khi bấm **Đặt tham quan**. Trải nghiệm đầu là thẻ lớn, hai trải nghiệm sau là thẻ gọn. Điện thoại cũng hiện đủ ba.

[Kiểm thử giao diện](../../tests/e2e/public-review.spec.ts) kiểm đủ ba thẻ, ba dòng thông tin và nút đặt nằm sát đáy, không tràn khỏi thẻ. Để kiểm tra trực quan, mở trang chủ ở 390, 768 và 1.440 px.

`/trai-nghiem` có tiêu đề ẩn “Danh sách trải nghiệm” để thứ bậc tiêu đề liền mạch cho trình đọc màn hình. Ảnh ở danh sách và trang chi tiết giữ mô tả nội dung, nguồn ảnh được ghi chung tại `/nguon-anh`. Không đổi API hay quy tắc đặt chỗ.

## Từ ngày tham quan đến vé

[Danh sách](../../apps/web/src/features/tourism/list-page.tsx) lấy lịch từ hôm nay đến hết ngày thứ 42. [Trang chi tiết](../../apps/web/src/features/tourism/pages.tsx) nhận tối đa 60 khung giờ mở và [nhóm lịch](../../apps/web/src/features/tourism/slot-schedule.ts) theo tuần từ thứ Hai, ngày rồi giờ bắt đầu. Chọn tuần hoặc ngày để xem các giờ tương ứng. **Xem lịch đầy đủ** mở hộp thoại, giữ nguyên vị trí biểu mẫu trong trang.

Tham số `khung` giữ lựa chọn khi tải lại hoặc quay về sau đăng nhập. Ngày đã hết chỗ vẫn xem được, nhưng biểu mẫu đặt vé chỉ dùng khung còn chỗ của ngày đang chọn. Có thể kiểm tra bằng cách chuyển từ ngày còn chỗ sang ngày kín, tải lại rồi chọn ngày còn chỗ khác. Khi kín chỗ, không được xuất hiện nút thanh toán cho ngày cũ.

Biểu mẫu đứng ngay sau lịch trong thứ tự Tab. Trên máy tính, cột vé chỉ cao tối đa bằng khoảng trống dưới đầu trang và tự cuộn khi cần. Trên điện thoại biểu mẫu nằm trước phần hướng dẫn và nhận xét. Trong [khu nhà vườn](../../apps/web/src/features/tourism/manage.tsx), soát vé ở đầu trang. Mở **Tạo trải nghiệm tham quan mới** hoặc **Lịch đón khách** khi cần, nhân viên vẫn chỉ dùng các thao tác được phân quyền.

Xem [dữ liệu demo](../development.md#giữ-lịch-tham-quan-còn-đặt-được) và [kiểm thử trình duyệt](../../tests/e2e/site-polish.spec.ts).

## Thông báo quản lý trải nghiệm và check-in (20/12/2026)

- Trong [manage.tsx](../../apps/web/src/features/tourism/manage.tsx), kết quả xác nhận check-in vé tham quan và tạo trải nghiệm mới hiển thị qua toast (`notify.success`).

## Tách dữ kiện khỏi dòng chữ (20/12/2026)

Các màn hình tham quan đọc theo nhãn và giá trị thay vì một dòng ghép bằng dấu “·”, dùng chung [FactList](../../apps/web/src/components/fact-list.tsx). Chỉ đổi cách trình bày, không đổi dữ liệu hay API.

- **Chi tiết trải nghiệm** ([pages.tsx](../../apps/web/src/features/tourism/pages.tsx)): đầu trang chỉ còn điểm sao + tên vườn và địa chỉ ở dòng dưới. Khung xanh liệt kê Ngày giờ, Giá mỗi khách, Còn chỗ (của khung đang chọn), Loại hình, Thời lượng, Hủy miễn phí và một nút **Chọn giờ**. Khi chưa chọn được khung còn chỗ, khung vẫn hiện ba dữ kiện cố định của trải nghiệm. Thẻ đặt vé trình bày giá cơ bản và giảm giá nhóm thành hàng, còn lời nhắc đăng nhập là `Notice`.
- **Thẻ vé** ([ticket.tsx](../../apps/web/src/components/ticket.tsx)): Vườn, Ngày, Giờ và Số khách (hoặc `guestsHeading`, ví dụ “Chỗ trống”) xếp lưới hai cột; tổng tiền tách thành dòng riêng (`total`), phần giảm giá nhóm là dòng phụ (`totalHint`). Dùng ở ví vé, chi tiết vé và vé sắp tới trên `/khach-hang`.
- **Quản lý tham quan** ([manage.tsx](../../apps/web/src/features/tourism/manage.tsx)): mỗi trải nghiệm có tên, nhãn loại hình/thời lượng và `PriceTag`; “Danh sách đặt vé gần đây” là `DataTable` (Mã vé/Khách, Trải nghiệm, Ngày và khung giờ, Số khách, Tiền, Trạng thái) trên điện thoại tự xếp thành thẻ; giờ check-in là dòng phụ dưới nhãn trạng thái.

## Trang trải nghiệm: một nơi cho ngày giờ và giá (23/12/2026)

Đầu trang chỉ nêu loại hình, thời lượng và hạn hủy miễn phí; ngày giờ, giá và chỗ còn nằm ở lịch và khung đặt vé (dính khi cuộn trên máy tính). Nút “Chọn giờ” chỉ hiện khi trang một cột.

Trang chi tiết đặt khung đặt vé và thông tin vườn tổ chức trong cùng cột phải; ở điện thoại thông tin vườn nằm sau lịch và đánh giá.

Trên `/trai-nghiem` ([list-page.tsx](../../apps/web/src/features/tourism/list-page.tsx), [list.module.css](../../apps/web/src/features/tourism/list.module.css)), thẻ trải nghiệm tách rõ loại hình, thời lượng (biểu tượng đồng hồ), đánh giá (thẻ sao hổ phách) và số chỗ còn lại thành các thẻ chỉ số độc lập thay cho chuỗi ghép dấu chấm.

## Tách màn soát vé và lịch đón trên `/quan-ly/tham-quan` (26/12/2026)

Trên điện thoại, mở `/quan-ly/tham-quan?muc=lich` sẽ đưa mục **Chương trình & Lịch đón** vào vùng nhìn thấy. Với quyền chủ vườn, bấm **Tạo trải nghiệm tham quan mới** hoặc **Thêm khung giờ** để mở ngăn từ bên phải. Đóng ngăn trả tiêu điểm ngay. Chỉ phần hình ảnh còn lại trong lúc thu ngăn. [Ca kiểm tra mở lại](../../tests/e2e/panel-motion.spec.ts) xác nhận biểu mẫu mới không giữ chữ của bản nháp vừa bỏ.

- **Hai mục có deep link ([manage.tsx](../../apps/web/src/features/tourism/manage.tsx), [gate-sessions.ts](../../apps/web/src/features/tourism/gate-sessions.ts), [tourism.module.css](../../apps/web/src/features/tourism/tourism.module.css)):** Trang `/quan-ly/tham-quan` dùng `role="tablist"` gồm **Đón khách & Soát vé** (mặc định, `?muc=soat-ve`) và **Chương trình & Lịch đón** (`?muc=lich`, hỗ trợ phím mũi tên Trái/Phải, `Home`, `End`). Trên màn hình rộng giữ nguyên nhãn dài trên một hàng; từ `540 px` trở xuống hai mục tự chia hai cột đều, xuống dòng cân bằng để hiển thị trọn nhãn mà không cắt chữ hay tràn ngang và giữ tên truy cập khớp đúng chữ hiển thị (vẫn giữ gạch chân trượt của `useTabStrip` và tuân thủ `prefers-reduced-motion`). Nhân viên cổng vườn mở trang thấy ngay ô quét/nhập mã QR và danh sách khách của buổi đang đón mà không phải cuộn qua toàn bộ lịch các trải nghiệm. Ô nhập **Mã vé tham quan** giữ gợi ý định dạng chuỗi đầy đủ (`TTV-2612-AB12.9F3A...`) và hướng dẫn nhập đủ cả chuỗi gồm dấu chấm dưới mã QR khớp đúng quy tắc tách `code.proof` của [checkInBooking](../../apps/web/src/features/tourism/api.ts) và `TourismService.checkIn`.
- **Ưu tiên buổi đang diễn ra / sắp tới & bộ lọc theo dữ liệu máy chủ:** [buildGateSessions](../../apps/web/src/features/tourism/gate-sessions.ts) gom vé theo đúng `visitDate`, `startTime`, `endTime` và `experienceTitle`, phân nhóm thời gian theo giờ Việt Nam (`UTC+7`, không thay đổi trạng thái vé máy chủ trả về) để mặc định chọn buổi đang diễn ra hoặc sắp tới gần nhất (khi mọi vé đều đã qua thì mở `all`). Bộ chọn **Buổi đón khách** (`?buoi=`) và khung tóm tắt buổi luôn hiển thị đầy đủ ngày (`dd/mm/yyyy`), khung giờ (`HH:mm–HH:mm`), tên trải nghiệm và số khách chờ/đã check-in; ô **Tìm tên khách hoặc mã vé** (`?tim=`) tìm không dấu theo tên khách, mã `TTV-…` hoặc tên trải nghiệm; dải chip **Lọc vé theo trạng thái** (`?trang-thai=`) lọc đúng theo `status` và cờ báo cáo mở (`reportedAt && !reportResolution`). Cảnh báo vé bị khách báo có nút **Xem vé bị báo** mở nhanh danh sách liên quan.
- **Giữ nguyên quyền và thao tác:** Mục **Chương trình & Lịch đón** giữ nguyên danh sách trải nghiệm, ảnh, gom khung giờ theo tháng (`NEAR_SLOTS = 8`, mục đóng cho khung xa và đã qua), tạo trải nghiệm, thêm khung giờ, ngừng nhận/mở lại và hủy buổi chỉ cho chủ vườn (`isOwner` và cờ `canStop`/`canReopen`/`canCancel` từ API). Kiểm thử đơn vị tại [gate-sessions.test.ts](../../apps/web/src/features/tourism/gate-sessions.test.ts).

## Bố cục trang (23/12/2026)

Ở `/ve-tham-quan`, lọc theo trạng thái ngay trên danh sách. [Cách sắp xếp vé](../../apps/web/src/features/tourism/booking-priority.ts) đưa vé chờ thanh toán và sắp dùng lên đầu, mỗi trang tối đa sáu vé trong mục Tất cả. Lịch sử nhóm các vé cùng trạng thái và buổi đón, vẫn mở được từng mã. Lịch sử phân trang theo 15 nhóm. Khi lọc riêng vé sắp tới hoặc chờ thanh toán, mỗi trang có tối đa 15 vé.

Tại cổng, chủ vườn và nhân viên có thể chọn buổi, tìm khách theo tên hoặc mã vé, rồi dùng **Xác nhận soát vé**. Nhãn ngày giờ nằm ở đầu nhóm để mỗi dòng dành chỗ cho tên khách, mã và trạng thái. Quyền quản lý lịch vẫn thuộc chủ vườn. [Kiểm thử trình duyệt](../../tests/e2e/commercial-phase4.spec.ts) bao gồm đặt vé, thanh toán thử và từ chối soát vé ngoài giờ.

Danh sách vé của khách có chip Sắp tới, Chờ thanh toán, Đã qua, Đã hủy (lọc trên tối đa 100 vé API trả về). Nút theo trạng thái: "Thanh toán", "Mở vé & QR" (chỉ khi còn mã), "Xem vé". Trang vé chỉ còn một thẻ vé chứa trạng thái, nút và hủy vé.
