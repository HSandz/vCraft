# Chuyến giao, xe lạnh và xác nhận bàn giao

## Trạng thái và phạm vi

Luồng đơn sỉ hỗ trợ nhiều chuyến trên một phần phân bổ theo FR-ORD-01…03 và FR-LOG-01…03 của [SRS thương mại](../srs-commercial.md). Mỗi chuyến có khung giờ, cách nhận, số lượng và hồ sơ bàn giao riêng tư.

## Mục đích và cách sử dụng

Nhà vườn bắt đầu phần việc sau khi đơn đủ cọc, gắn lô hoa cần giữ chỗ và chọn **Hoàn tất đóng gói**. Tạo một hoặc nhiều chuyến nhận tại vườn hoặc do vườn giao. BQL điều phối có thể chọn các phần đã đóng gói từ nhiều vườn trong cùng đơn để lập bảng kê xe lạnh và chỉ định người giao.

Người giao mở `/giao-hang`, tìm bảng kê được giao và bắt đầu chuyến. Khách mở chi tiết đơn để lấy mã nhận hàng 4 số và đưa người giao khi nhận. Người giao tải 1–5 ảnh bàn giao, nhập tên người nhận và mã nhận hàng. Khách có 48 giờ kể từ chuyến cuối để kiểm nhận hoặc khiếu nại.

## Luồng đầu cuối

`pending → in_production → packed → in_transit → delivered → confirmed`. Đơn phải thanh toán đủ trước khi chuyến đi. API kiểm tra người giao, trạng thái, số lượng và mã nhận. Khi tổng các chuyến đã giao bằng số lượng phân bổ, API ghi nhận số lượng lô và mở thời hạn kiểm nhận. Xác nhận của khách hoặc tác vụ nền sau thời hạn thực hiện giải ngân và cập nhật chỉ số nhà vườn. Khiếu nại chuyển phần sang `disputed` và tạm dừng xác nhận tự động.

## Frontend

[Màn hình chuyến giao](../../apps/web/src/features/logistics/pages.tsx) hiển thị theo bảng kê và phần phân bổ. Ở chiều rộng nhỏ, các thẻ và form xếp dọc. Biểu mẫu giữ mã nhận như chuỗi để giữ số 0 đầu. Khách thấy mã của từng chuyến khi đang giao; ảnh và dấu thời gian bàn giao hiện trong chi tiết đơn.

## Backend

| API | Hành vi |
| --- | --- |
| `POST /api/allocations/:id/pack`, `POST /api/allocations/:id/shipments` | Nhà vườn đóng gói và lên chuyến của mình. Điều phối có thể chỉ định người giao bên thứ ba. |
| `POST /api/orders/:id/manifests` | Điều phối gộp các phần đã đóng gói của ít nhất hai vườn cùng một đơn; lưu một mã bảng kê cho các chuyến. |
| `POST /api/shipments/:id/dispatch`, `POST /api/shipments/:id/deliver` | Người giao được phân công hoặc nhà vườn có quyền bàn giao. Giao thiếu ảnh trả `422 POD_PHOTO_REQUIRED`. |
| `GET /api/orders/:id/shipments`, `GET /api/my/shipments` | Các bên thấy phần thuộc quyền mình; mã nhận chỉ có trong phản hồi dành cho khách mua của đơn. |
| `POST /api/orders/:id/allocations/:allocationId/confirm` | Khách mua xác nhận với khóa idempotency và phần chưa vướng khiếu nại. |

[ShipmentsService](../../apps/api/src/modules/logistics/shipments.service.ts) khóa yêu cầu báo giá đầu tiên. Phân quyền ảnh dùng cùng khóa khi thêm hoặc xóa, nên không thể bỏ ảnh giữa lúc kiểm tra và lúc ghi bàn giao. PIN được lưu bản băm HMAC và bản mã phục vụ khách mua, giới hạn số lần thử và xóa khi giao thành công. [FulfillmentService](../../apps/api/src/modules/orders/fulfillment.service.ts) thực hiện xác nhận, hết hạn và cập nhật ví, trạng thái, chỉ số trong một giao dịch. [BackgroundJobs](../../apps/api/src/modules/operations/background.module.ts) chạy dưới advisory lock để chỉ một tiến trình điều phối tác vụ đến hạn.

## Dữ liệu và ràng buộc

Mỗi chuyến tham chiếu phần phân bổ và tùy chọn tham chiếu bảng kê và tài khoản người giao. Tổng số lượng dự kiến và đã giao của chuyến thường không vượt hạn mức phân bổ. Chuyến giao bù giữ riêng liên kết tới khiếu nại và không cộng lần nữa vào số lượng của hợp đồng. Mỗi mã bảng kê thuộc đúng một đơn. Ảnh bàn giao đi qua API ảnh riêng tư.

## Cách kiểm tra và giới hạn

[Bộ ca tích hợp Phase 2](../../tests/integration/commercial-phase2.test.mjs) chạy hai chuyến, lỗi thiếu ảnh, theo dõi của khách, xe lạnh ba nhà vườn và xác nhận tự động. [Playwright Phase 2](../../tests/e2e/commercial-phase2.spec.ts) đi qua màn hình người giao có ảnh và mã nhận. Phương thức `3pl` dùng phân công tài khoản giao hàng trong hệ thống. Kết nối mạng theo dõi vận đơn bên thứ ba cần cấu hình và adapter của nhà vận chuyển.

[Đơn bán lẻ](retail.md) có luồng bàn giao riêng trong module bán lẻ. Người giao thuộc vườn ghi tên người nhận và ảnh riêng tư, dùng mã bốn số của khách để chuyển đơn vào 24 giờ kiểm nhận. Với phần việc sỉ nhiều dòng đã giữ lô, khi giao đủ, lượng giao từng lô khớp số đã giữ cho lô đó.
