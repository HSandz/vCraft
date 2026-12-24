# Chuyến giao, xe lạnh và xác nhận bàn giao

## Trạng thái và phạm vi

Luồng đơn sỉ hỗ trợ nhiều chuyến trên một phần phân bổ theo FR-ORD-01…03 và FR-LOG-01…03 của [SRS thương mại](../srs-commercial.md). Mỗi chuyến có khung giờ, cách nhận, số lượng và hồ sơ bàn giao riêng tư.

## Mục đích và cách sử dụng

Nhà vườn bắt đầu phần việc sau khi đơn đủ cọc, gắn lô hoa cần giữ chỗ và chọn **Hoàn tất đóng gói**. API đối chiếu lô, đơn vị và số lượng đã chốt theo từng dòng hợp đồng trước khi chuyển sang trạng thái đã đóng gói. Nếu dữ liệu lệch, phần việc vẫn ở trạng thái đang sản xuất để xử lý trước khi lập chuyến. Tạo một hoặc nhiều chuyến nhận tại vườn hoặc do vườn giao. BQL điều phối có thể chọn các phần đã đóng gói từ nhiều vườn trong cùng đơn để lập bảng kê xe lạnh và chỉ định người giao.

Người giao mở `/giao-hang` để xem các điểm của hôm nay (chuyến còn phải làm và chuyến vừa bàn giao trong ngày) theo trạng thái, khung giờ và mã đơn. Mỗi điểm có địa chỉ, nút gọi người nhận và chỉ đường; tiến độ và bản đồ chỉ tính các điểm này. Chuyến đã xong từ trước nằm ở bảng **Chuyến các ngày trước**, mới nhất ở trên, mười chuyến một trang. Chủ vườn thấy cùng cách chia: thẻ thao tác cho hôm nay, bảng tra cứu cho các ngày trước. Người giao bắt đầu chuyến tại đúng điểm, sau đó tải 1–5 ảnh bàn giao, nhập tên người nhận và mã nhận hàng. Khi lưu thành công, điểm hiện tên người nhận và giờ bàn giao. Khách mở chi tiết đơn để lấy mã nhận hàng 4 số. Khách có 48 giờ kể từ chuyến cuối để kiểm nhận hoặc khiếu nại.

## Luồng đầu cuối

`pending → in_production → packed → in_transit → delivered → confirmed`. Đơn phải thanh toán đủ trước khi chuyến đi. API kiểm tra người giao, trạng thái, số lượng và mã nhận. Khi tổng các chuyến đã giao bằng số lượng phân bổ, API ghi nhận số lượng lô và mở thời hạn kiểm nhận. Xác nhận của khách hoặc tác vụ nền sau thời hạn thực hiện giải ngân và cập nhật chỉ số nhà vườn. Khiếu nại chuyển phần sang `disputed` và tạm dừng xác nhận tự động.

### Khi chuyến không giao được

| Tình huống                                                                              | Ai thao tác                                                                                  | Kết quả                                                                                                                                                                                                     | Tiền                                                                                                                                 |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Chuyến `in_transit` không tới được                                                      | người thực hiện chuyến (vườn, người giao được gán) hoặc điều phối: **Giao không thành công** | Chuyến về `planned` để giao lại; mã nhận, bộ đếm nhập sai và ảnh bàn giao của lần này bị bỏ. Phần hàng về `packed` nếu không còn chuyến nào đang đi và chưa giao được cành nào, ngược lại giữ `in_transit`. | Không đổi                                                                                                                            |
| Chuyến `planned` không dùng nữa                                                         | điều phối; vườn của phần hàng với chuyến tự giao hoặc nhận tại vườn: **Hủy chuyến**          | Chuyến `cancelled`, số lượng được lập chuyến khác. Chuyến giao bù không hủy được (`409 REPLACEMENT_SHIPMENT`).                                                                                              | Không đổi                                                                                                                            |
| Đã giao một phần, phần còn lại không giao được, không còn chuyến `planned`/`in_transit` | điều phối: **Chốt giao thiếu** trên chi tiết đơn                                             | Phần hàng `delivered` với số thực giao, lý do lưu ở `shortfallReason`, lô ghi nhận số đã giao và nhả chỗ giữ còn lại, mở 48 giờ kiểm nhận.                                                                  | Khi quyết toán, khách được hoàn `tổng phần hàng × số chưa giao / số lượng` (làm tròn xuống tới đồng), phần còn lại giải ngân sau phí |

Lý do bắt buộc 5–300 ký tự, được ghi vào lịch sử và thông báo cho khách, vườn, điều phối. Công thức hoàn nằm ở [short-delivery.ts](../../apps/api/src/modules/orders/short-delivery.ts) và được áp trong `FulfillmentService.settle`, nên khách xác nhận, hết hạn kiểm nhận và phán quyết khiếu nại đều dùng chung; tiền hoàn cuối cùng là số lớn hơn giữa phán quyết và phần chưa giao. BQL hủy phần chưa giao hoặc cả đơn: xem [đơn hàng](orders.md#huy-giao-thieu).

Khách thấy hàng quá hẹn chưa tới thì gửi phản ánh ngay ở phần hàng đang giao trên trang đơn; khiếu nại theo phần hàng chỉ mở sau khi hệ thống ghi đã giao.

## Frontend

Lớp dữ liệu và lỗi theo trường: bàn giao, lập chuyến và bảng kê xe lạnh gọi API qua [logistics/api.ts](../../apps/web/src/features/logistics/api.ts) (`deliverShipment`, `createShipment`, `createManifest`); các ô đều nhận lỗi 422 theo trường. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Trong [chuyến giao](../../apps/web/src/features/logistics/pages.tsx), xem điểm, giờ, địa chỉ và liên hệ trước bản đồ toàn tuyến. Khi chờ lấy hàng, ưu tiên chỉ đường tới vườn nếu có địa chỉ hoặc tọa độ. Khi đang giao, ưu tiên nơi nhận. Mở bản đồ hoặc gọi điện không xác nhận nhận hàng. Trên điện thoại, công tắc **Bản đồ / Danh sách** chọn khung đang xem; từ 1.000 px danh sách điểm và bản đồ tuyến đặt cạnh nhau, bản đồ đứng yên khi cuộn.

[Màn hình chuyến giao](../../apps/web/src/features/logistics/pages.tsx) giữ dạng thẻ theo bảng kê cho nhà vườn và BQL. Người giao nhận một run sheet xếp theo trạng thái, khung giờ và mã đơn; [run-sheet.module.css](../../apps/web/src/features/logistics/run-sheet.module.css) đặt các điểm, hành động gọi/bản đồ, tiến độ và biểu mẫu theo chiều dọc trên điện thoại. Biểu mẫu giữ mã nhận như chuỗi để giữ số 0 đầu. Sau khi bàn giao, thẻ vẫn nêu người nhận và thời gian.

Thẻ chuyến trên chi tiết đơn (“Lịch giao và ảnh bàn giao”, [shipment-card.module.css](../../apps/web/src/features/logistics/shipment-card.module.css)) có hàng tiêu đề gồm mã đơn, tên vườn và huy hiệu trạng thái. Bên dưới là lưới `FactList`: hình thức, khung giờ, số lượng, địa điểm (trọn hàng), mã nhận hàng (chữ lớn nổi bật, chỉ hiện cho người được xem mã), người nhận và giờ nhận sau khi bàn giao. Ảnh bàn giao nằm dưới tiêu đề nhỏ riêng. Ở run sheet của người giao, mỗi điểm dùng `FactList` dạng hàng: “Lấy hàng” và “Giao đến” chiếm trọn hàng, tiếp theo là số lượng và người nhận; mã bàn giao vẫn là dòng nổi bật riêng.

## Backend

| API                                                                     | Hành vi                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/allocations/:id/pack`, `POST /api/allocations/:id/shipments` | Nhà vườn đóng gói và lên chuyến của mình. Điều phối có thể chỉ định người giao bên thứ ba.                                                                                                                                                                                                                                                                                                                                                        |
| `POST /api/orders/:id/manifests`                                        | Điều phối gộp các phần đã đóng gói của ít nhất hai vườn cùng một đơn; lưu một mã bảng kê cho các chuyến.                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/shipments/:id/dispatch`, `POST /api/shipments/:id/deliver`   | Người giao được phân công hoặc nhà vườn có quyền bàn giao. Giao thiếu ảnh trả `422 POD_PHOTO_REQUIRED`.                                                                                                                                                                                                                                                                                                                                           |
| `POST /api/shipments/:id/fail` `{ reason }`                             | Người thực hiện chuyến hoặc điều phối; chuyến phải đang giao. Có khóa idempotency.                                                                                                                                                                                                                                                                                                                                                                |
| `POST /api/shipments/:id/cancel` `{ reason }`                           | Điều phối, hoặc vườn với chuyến tự giao/nhận tại vườn; chuyến phải đang chờ. Có khóa idempotency.                                                                                                                                                                                                                                                                                                                                                 |
| `POST /api/admin/allocations/:id/close-short` `{ reason }`              | Điều phối; `409 SHIPMENT_STILL_OPEN` khi còn chuyến mở. Có khóa idempotency.                                                                                                                                                                                                                                                                                                                                                                      |
| `GET /api/orders/:id/shipments`, `GET /api/my/shipments`                | Các bên chỉ thấy chuyến thuộc phạm vi của mình; mã nhận dành cho khách mua. Máy chủ đổi `TWO_FACTOR_KEY` thì mã cũ không đọc được: chuyến vẫn hiện, không kèm mã; ghi **Giao không thành công** rồi xuất phát lại để có mã mới. `/api/my/shipments` bổ sung tên và số điện thoại người nhận cho người giao được chỉ định khi chuyến đang `planned` hoặc `in_transit`. Thông tin liên hệ không được trả sau khi giao hoặc cho tài khoản giao khác. |
| `POST /api/orders/:id/allocations/:allocationId/confirm`                | Khách mua xác nhận với khóa idempotency và phần chưa vướng khiếu nại.                                                                                                                                                                                                                                                                                                                                                                             |

[ShipmentsService](../../apps/api/src/modules/logistics/shipments.service.ts) khóa yêu cầu báo giá đầu tiên. Thông tin liên hệ lấy từ yêu cầu báo giá và chỉ được nối vào phản hồi người giao sau khi kiểm tra đúng người được phân công và trạng thái còn hoạt động. Phân quyền ảnh dùng cùng khóa khi thêm hoặc xóa, nên không thể bỏ ảnh giữa lúc kiểm tra và lúc ghi bàn giao. PIN được lưu bản băm HMAC và bản mã phục vụ khách mua, giới hạn số lần thử và xóa khi giao thành công. [FulfillmentService](../../apps/api/src/modules/orders/fulfillment.service.ts) thực hiện xác nhận, hết hạn và cập nhật ví, trạng thái, chỉ số trong một giao dịch. [BackgroundJobs](../../apps/api/src/modules/operations/background.module.ts) chạy dưới advisory lock để chỉ một tiến trình điều phối tác vụ đến hạn.

## Dữ liệu và ràng buộc

Mỗi chuyến tham chiếu phần phân bổ và tùy chọn tham chiếu bảng kê và tài khoản người giao. Tổng số lượng dự kiến và đã giao của chuyến thường không vượt hạn mức phân bổ. Chuyến giao bù giữ riêng liên kết tới khiếu nại và không cộng lần nữa vào số lượng của hợp đồng; danh sách chuyến trả `replacementDueAt` để hiện hạn giao bù. Phần đã chốt giao thiếu chỉ giao bù đúng số đã giao. Mỗi mã bảng kê thuộc đúng một đơn. Ảnh bàn giao đi qua API ảnh riêng tư.

## Cách kiểm tra và giới hạn

[wholesale-recovery.test.mjs](../../tests/integration/wholesale-recovery.test.mjs) kiểm giao không thành công, hủy chuyến, chốt giao thiếu, quá hạn giao bù, quyền, gọi lặp và đối chiếu ví với sổ ký quỹ. [Bộ ca tích hợp Phase 2](../../tests/integration/commercial-phase2.test.mjs) chạy hai chuyến, lỗi thiếu ảnh, theo dõi của khách, xe lạnh ba nhà vườn và xác nhận tự động. [Playwright Phase 2](../../tests/e2e/commercial-phase2.spec.ts) đi qua màn hình người giao có ảnh và mã nhận. Phương thức `3pl` dùng phân công tài khoản giao hàng trong hệ thống. Kết nối mạng theo dõi vận đơn bên thứ ba cần cấu hình và adapter của nhà vận chuyển.

[Đơn bán lẻ](retail.md) có luồng bàn giao riêng trong module bán lẻ. Người giao thuộc vườn ghi tên người nhận và ảnh riêng tư, dùng mã bốn số của khách để chuyển đơn vào 24 giờ kiểm nhận. Với phần việc sỉ nhiều dòng đã giữ lô, khi giao đủ, lượng giao từng lô khớp số đã giữ cho lô đó.

## Cập nhật màn hình người giao hàng (Việc 3)

- **Dữ liệu tuyến điểm chỉ đọc ([shipments.service.ts](../../apps/api/src/modules/logistics/shipments.service.ts)):** `list` (`GET /api/my/shipments`) trả thêm `farmAddress`, `farmLat` và `farmLng` để xác định tọa độ điểm lấy hàng tại vườn mà không thay đổi quyền truy cập thông tin liên hệ người nhận (kiểm chứng trong [commercial-phase2.test.mjs](../../tests/integration/commercial-phase2.test.mjs)).
- **Bản đồ tuyến và thao tác chạm ([route-map.tsx](../../apps/web/src/features/logistics/route-map.tsx), [route-map-canvas.tsx](../../apps/web/src/features/logistics/route-map-canvas.tsx), [logistics/pages.tsx](../../apps/web/src/features/logistics/pages.tsx), [run-sheet.module.css](../../apps/web/src/features/logistics/run-sheet.module.css)):** Bổ sung `RoleBanner`, bản đồ Leaflet tải lười `ShipperRouteMap` hiển thị điểm lấy/giao, các nút chạm lớn cho thao tác gọi điện, mở chỉ đường điểm lấy/điểm giao, và bật `cameraCapture` trên ô ảnh bằng chứng bàn giao (PoD).

## Truy cập dữ liệu bằng entity (19/12/2026)

`shipments.service.ts` không còn SQL thô: danh sách chuyến giao nối `Shipment`, `Allocation`, `Order`, `QuotationRequest`, `ArtisanProfile` bằng query builder với tham số có tên; tổng số lượng dự kiến/đã giao dùng `SUM` trong query builder; tạo chuyến và bảng kê dùng `manager.insert` (đọc lại khóa sinh bởi CSDL); đếm ảnh bàn giao dùng `countBy(MediaFile, ...)`. Khóa yêu cầu gốc và kiểm tra OTP giữ nguyên.

## Giao diện bảng chuyến giao hàng của shipper (20/12/2026)

- **Phân cấp nút thao tác theo điểm giao** ([pages.tsx](../../apps/web/src/features/logistics/pages.tsx), [run-sheet.module.css](../../apps/web/src/features/logistics/run-sheet.module.css)): nút đổi trạng thái (`"Nhận hàng và bắt đầu giao"`, `"Xác nhận bàn giao"`) là nút chính (`primary`); các liên kết `"Chỉ đường lấy hoa"`, `"Chỉ đường giao"` và `"Gọi người nhận"` là nút phụ có viền.
- **Thanh tiến độ thực**: hiển thị tỷ lệ hoàn thành (`completed / total đã bàn giao (X%)`) với thanh điền màu theo phần trăm và đủ thuộc tính `role="progressbar"` (`aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `aria-valuetext`).
- **Tối ưu điện thoại (`<= 720 px`)**: đưa bản đồ tuyến lên trước danh sách điểm và bổ sung công tắc chuyển nhanh `"Bản đồ / Danh sách"`.
- **Thông báo nổi**: xác nhận bàn giao, lập chuyến giao và gộp bảng kê xe lạnh báo kết quả bằng toast (`notify.success`).

## Đơn vị của số lượng trên chuyến giao (22/12/2026)

`GET /api/my/shipments` và `GET /api/orders/:id/shipments` trả thêm `unit` cạnh `plannedQty`: mã đơn vị của yêu cầu (`canh`, `bo`, `chau`, `lang`, `cay`, `hop`), hoặc `null` khi các dòng hàng của yêu cầu khác đơn vị. Khi `null`, giao diện không nên tự gán đơn vị.

## Bố cục chuyến giao (23/12/2026)

- Người giao trên điện thoại mở vào "Danh sách"; "Bản đồ" là lựa chọn thứ hai. Máy tính giữ bản đồ dính bên phải, cao theo màn hình.
- Điểm trên bản đồ mang số thứ tự khớp danh sách ([route-map-canvas.tsx](../../apps/web/src/features/logistics/route-map-canvas.tsx)).
- Nút "Nhận hàng và bắt đầu giao" rộng hết thẻ. Tên người nhận và mã nhận hàng cùng hàng khi đủ rộng. Luồng, mã bàn giao và API không đổi.
- Thẻ chuyến trên trang đơn chia dữ kiện ba cột, ảnh bàn giao ở bên phải.
