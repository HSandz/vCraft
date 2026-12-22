# Chuyến giao, xe lạnh và xác nhận bàn giao

## Trạng thái và phạm vi

Luồng đơn sỉ hỗ trợ nhiều chuyến trên một phần phân bổ theo FR-ORD-01…03 và FR-LOG-01…03 của [SRS thương mại](../srs-commercial.md). Mỗi chuyến có khung giờ, cách nhận, số lượng và hồ sơ bàn giao riêng tư.

## Mục đích và cách sử dụng

Nhà vườn bắt đầu phần việc sau khi đơn đủ cọc, gắn lô hoa cần giữ chỗ và chọn **Hoàn tất đóng gói**. API đối chiếu lô, đơn vị và số lượng đã chốt theo từng dòng hợp đồng trước khi chuyển sang trạng thái đã đóng gói. Nếu dữ liệu lệch, phần việc vẫn ở trạng thái đang sản xuất để xử lý trước khi lập chuyến. Tạo một hoặc nhiều chuyến nhận tại vườn hoặc do vườn giao. BQL điều phối có thể chọn các phần đã đóng gói từ nhiều vườn trong cùng đơn để lập bảng kê xe lạnh và chỉ định người giao.

Người giao mở `/giao-hang` để xem danh sách điểm theo trạng thái, khung giờ và mã đơn. Mỗi điểm có địa chỉ, nút gọi người nhận và chỉ đường; tiến độ cho biết số điểm còn lại. Người giao bắt đầu chuyến tại đúng điểm, sau đó tải 1–5 ảnh bàn giao, nhập tên người nhận và mã nhận hàng. Khi lưu thành công, điểm hiện tên người nhận và giờ bàn giao. Khách mở chi tiết đơn để lấy mã nhận hàng 4 số. Khách có 48 giờ kể từ chuyến cuối để kiểm nhận hoặc khiếu nại.

## Luồng đầu cuối

`pending → in_production → packed → in_transit → delivered → confirmed`. Đơn phải thanh toán đủ trước khi chuyến đi. API kiểm tra người giao, trạng thái, số lượng và mã nhận. Khi tổng các chuyến đã giao bằng số lượng phân bổ, API ghi nhận số lượng lô và mở thời hạn kiểm nhận. Xác nhận của khách hoặc tác vụ nền sau thời hạn thực hiện giải ngân và cập nhật chỉ số nhà vườn. Khiếu nại chuyển phần sang `disputed` và tạm dừng xác nhận tự động.

## Frontend

Lớp dữ liệu và lỗi theo trường: bàn giao, lập chuyến và bảng kê xe lạnh gọi API qua [logistics/api.ts](../../apps/web/src/features/logistics/api.ts) (`deliverShipment`, `createShipment`, `createManifest`); các ô đều nhận lỗi 422 theo trường. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Trong [chuyến giao](../../apps/web/src/features/logistics/pages.tsx), xem điểm, giờ, địa chỉ và liên hệ trước bản đồ toàn tuyến. Khi chờ lấy hàng, ưu tiên chỉ đường tới vườn nếu có địa chỉ hoặc tọa độ. Khi đang giao, ưu tiên nơi nhận. Mở bản đồ hoặc gọi điện không xác nhận nhận hàng. Bấm **Xem bản đồ chuyến giao** để kiểm tra các điểm có tọa độ.

[Màn hình chuyến giao](../../apps/web/src/features/logistics/pages.tsx) giữ dạng thẻ theo bảng kê cho nhà vườn và BQL. Người giao nhận một run sheet xếp theo trạng thái, khung giờ và mã đơn; [run-sheet.module.css](../../apps/web/src/features/logistics/run-sheet.module.css) đặt các điểm, hành động gọi/bản đồ, tiến độ và biểu mẫu theo chiều dọc trên điện thoại. Biểu mẫu giữ mã nhận như chuỗi để giữ số 0 đầu. Sau khi bàn giao, thẻ vẫn nêu người nhận và thời gian.

Thẻ chuyến trên chi tiết đơn (“Lịch giao và ảnh bàn giao”, [shipment-card.module.css](../../apps/web/src/features/logistics/shipment-card.module.css)) có hàng tiêu đề gồm mã đơn, tên vườn và huy hiệu trạng thái. Bên dưới là lưới `FactList`: hình thức, khung giờ, số lượng, địa điểm (trọn hàng), mã nhận hàng (chữ lớn nổi bật, chỉ hiện cho người được xem mã), người nhận và giờ nhận sau khi bàn giao. Ảnh bàn giao nằm dưới tiêu đề nhỏ riêng. Ở run sheet của người giao, mỗi điểm dùng `FactList` dạng hàng: “Lấy hàng” và “Giao đến” chiếm trọn hàng, tiếp theo là số lượng và người nhận; mã bàn giao vẫn là dòng nổi bật riêng.

## Backend

| API                                                                     | Hành vi                                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/allocations/:id/pack`, `POST /api/allocations/:id/shipments` | Nhà vườn đóng gói và lên chuyến của mình. Điều phối có thể chỉ định người giao bên thứ ba.                                                                                                                                                                                                    |
| `POST /api/orders/:id/manifests`                                        | Điều phối gộp các phần đã đóng gói của ít nhất hai vườn cùng một đơn; lưu một mã bảng kê cho các chuyến.                                                                                                                                                                                      |
| `POST /api/shipments/:id/dispatch`, `POST /api/shipments/:id/deliver`   | Người giao được phân công hoặc nhà vườn có quyền bàn giao. Giao thiếu ảnh trả `422 POD_PHOTO_REQUIRED`.                                                                                                                                                                                       |
| `GET /api/orders/:id/shipments`, `GET /api/my/shipments`                | Các bên chỉ thấy chuyến thuộc phạm vi của mình; mã nhận dành cho khách mua. `/api/my/shipments` bổ sung tên và số điện thoại người nhận cho người giao được chỉ định khi chuyến đang `planned` hoặc `in_transit`. Thông tin liên hệ không được trả sau khi giao hoặc cho tài khoản giao khác. |
| `POST /api/orders/:id/allocations/:allocationId/confirm`                | Khách mua xác nhận với khóa idempotency và phần chưa vướng khiếu nại.                                                                                                                                                                                                                         |

[ShipmentsService](../../apps/api/src/modules/logistics/shipments.service.ts) khóa yêu cầu báo giá đầu tiên. Thông tin liên hệ lấy từ yêu cầu báo giá và chỉ được nối vào phản hồi người giao sau khi kiểm tra đúng người được phân công và trạng thái còn hoạt động. Phân quyền ảnh dùng cùng khóa khi thêm hoặc xóa, nên không thể bỏ ảnh giữa lúc kiểm tra và lúc ghi bàn giao. PIN được lưu bản băm HMAC và bản mã phục vụ khách mua, giới hạn số lần thử và xóa khi giao thành công. [FulfillmentService](../../apps/api/src/modules/orders/fulfillment.service.ts) thực hiện xác nhận, hết hạn và cập nhật ví, trạng thái, chỉ số trong một giao dịch. [BackgroundJobs](../../apps/api/src/modules/operations/background.module.ts) chạy dưới advisory lock để chỉ một tiến trình điều phối tác vụ đến hạn.

## Dữ liệu và ràng buộc

Mỗi chuyến tham chiếu phần phân bổ và tùy chọn tham chiếu bảng kê và tài khoản người giao. Tổng số lượng dự kiến và đã giao của chuyến thường không vượt hạn mức phân bổ. Chuyến giao bù giữ riêng liên kết tới khiếu nại và không cộng lần nữa vào số lượng của hợp đồng. Mỗi mã bảng kê thuộc đúng một đơn. Ảnh bàn giao đi qua API ảnh riêng tư.

## Cách kiểm tra và giới hạn

[Bộ ca tích hợp Phase 2](../../tests/integration/commercial-phase2.test.mjs) chạy hai chuyến, lỗi thiếu ảnh, theo dõi của khách, xe lạnh ba nhà vườn và xác nhận tự động. [Playwright Phase 2](../../tests/e2e/commercial-phase2.spec.ts) đi qua màn hình người giao có ảnh và mã nhận. Phương thức `3pl` dùng phân công tài khoản giao hàng trong hệ thống. Kết nối mạng theo dõi vận đơn bên thứ ba cần cấu hình và adapter của nhà vận chuyển.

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
