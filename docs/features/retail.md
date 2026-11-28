# Giỏ hàng, đơn bán lẻ và hộp mẫu

## Trạng thái và phạm vi

Luồng mua lẻ và hộp mẫu triển khai theo [đặc tả thương mại](../srs-commercial.md#56-b2c-retail-cart-sample-boxes--direct-checkout-cart). Đơn theo từng vườn có tiến trình giao, kiểm nhận, khiếu nại và đánh giá riêng.

## Mục đích và cách sử dụng

- Trên trang hoa, chọn phiên bản bán lẻ và số lượng rồi bấm **Thêm vào giỏ**. Trên trang lứa còn hàng, chọn **Đặt mua từ lứa hoa này** để giữ đúng lô khi thanh toán.
- Mở **Giỏ hàng**, rà từng nhóm nhà vườn và sửa số lượng. Sau khi đăng nhập hoặc đăng ký tài khoản khách mua, giỏ khách được gộp vào giỏ tài khoản. Xác minh email và thêm địa chỉ trong **Tài khoản** để đặt mua.
- Trong **Thanh toán**, chọn địa chỉ, khung giờ giao và phương thức. Một lần thanh toán trực tuyến trả tiền cho tất cả nhóm đã đặt. COD chỉ mở khi tổng không quá 2.000.000 đồng và mọi vườn trong giỏ hỗ trợ.
- Nhà vườn mở **Đơn bán lẻ** để chuẩn bị và bắt đầu giao. Khách xem mã bàn giao bốn số trong **Đơn mua** và đưa mã cho người giao lúc nhận hoa. Nhà vườn ghi tên người nhận, mã và ảnh bàn giao.
- Khách kiểm nhận trong 24 giờ. Sau khi hoàn tất, khách có thể đánh giá hoặc chọn **Đặt sỉ giống hoa này** với đơn có hộp mẫu. **Tổng quan mua hàng** hiển thị yêu cầu cần quyết định, tiền đã thanh toán, các đơn đến hạn đặt cọc và hàng đang chờ kiểm nhận.

## Luồng hoạt động đầu cuối

Ví dụ giỏ có một bó hoa và một hộp mẫu của hai vườn. API lấy giá hiện hành, khóa hai biến thể và lô được chọn, sau đó tạo nhóm thanh toán và hai đơn với địa chỉ, đơn giá và phí đã chụp lại. Khi webhook khớp mã giao dịch và số tiền, hệ thống giữ ký quỹ riêng cho từng đơn và chuyển cả hai sang đã xác nhận. Nếu sau 30 phút nhóm chưa nhận tiền hợp lệ, tác vụ nền hủy các đơn và trả lượng tồn đã giữ.

Khi vườn ghi bàn giao, ảnh riêng tư và mã khách được kiểm tra trước khi bắt đầu 24 giờ kiểm nhận. Chấp nhận nhận hàng hoặc hết hạn tự động giải ngân sau khi trừ phí nền tảng 5% theo số nguyên VND. Gửi hồ sơ khiếu nại đủ ảnh trong thời gian kiểm nhận sẽ khóa giải ngân đến khi có quyết định.

## Frontend

[Trang bán lẻ](../../apps/web/src/features/retail/pages.tsx) dùng dữ liệu giỏ từ máy chủ và địa chỉ đã lưu. Các lệnh cập nhật số lượng và tạo đơn làm mới dữ liệu giỏ. Đơn đã tạo liên kết sang chi tiết, nơi tải ảnh riêng tư, nhận mã hoặc gửi thao tác theo trạng thái. Đường dẫn từ hộp mẫu đã hoàn tất lấy dữ liệu điền trước từ máy chủ và điền nhà vườn, phân loại, sản phẩm, biến thể cùng đơn vị vào bản nháp RFQ. [Bộ thêm vào giỏ](../../apps/web/src/features/retail/add-to-cart.tsx) dùng chung cho trang sản phẩm và lứa hoa.

## Backend

| API | Quyền và đầu vào |
| --- | --- |
| `GET /api/cart`, `PUT /api/cart/items` | Giỏ của khách vãng lai hoặc tài khoản khách mua. Đặt số lượng bằng 0 để bỏ dòng. |
| `POST /api/cart/checkout` | Khách mua đã xác minh email. Gửi `addressId`, `timeSlot`, `paymentMethod` và `Idempotency-Key`. |
| `GET /api/retail-orders`, `GET /api/my/retail-orders` | Danh sách đơn bên mua hoặc phía nhà vườn. |
| `GET /api/retail-orders/:id` | Chi tiết cho bên mua hoặc nhà vườn của đơn. |
| `POST /api/retail-orders/:id/prepare`, `/dispatch`, `/deliver`, `/confirm` | Lệnh theo vai trò, phiên bản và khóa chống lặp. Bàn giao cần mã và ảnh. |
| `GET /api/retail-orders/:id/sample-rfq` | Khách mua của hộp mẫu hoàn tất. |
| `GET /api/my/buyer-dashboard` | Tổng hợp dữ liệu của chính khách mua. |

[CartService](../../apps/api/src/modules/retail/cart.service.ts) lưu giá trị băm của mã cookie giỏ khách. Cookie dùng `HttpOnly`, `SameSite=Lax`, và `Secure` trên HTTPS. Khi chuyển giỏ vào tài khoản, hai giỏ được khóa trước khi gộp dòng trùng biến thể. Hai dòng trùng biến thể nhưng khác lô được gộp số lượng và bỏ lựa chọn lô.

[RetailService](../../apps/api/src/modules/retail/retail.service.ts) giữ khóa giỏ, khóa biến thể theo ID rồi khóa lô theo ID, đọc lại tồn kho và trả `409 INSUFFICIENT_STOCK` nếu thiếu. API giữ tồn lô bằng cách tăng `reservedQty` lúc đặt và giảm khi hủy chưa thanh toán. Lượng đã giao được ghi khi có bàn giao. Mọi lệnh đổi trạng thái kiểm tra vai trò và `version` trong khóa đơn. Chủ vườn bật hoặc tắt COD từ danh sách đơn.

## Dữ liệu và đối soát

`carts` và `cart_items` giữ giỏ theo tài khoản hoặc mã khách. `retail_checkout_groups` gom các `retail_orders`, mỗi đơn chụp dòng hàng vào `retail_order_items`. `payment_transactions` ghi một yêu cầu thanh toán cho cả nhóm, tiếp theo là bản ghi quyết toán hoặc chờ hoàn. Ký quỹ dùng cùng `escrow_ledger` và `farm_wallets` với đơn sỉ, với khóa ngoại riêng cho đơn bán lẻ. COD ghi nhận khoản thu hộ khi xác thực bàn giao trước khi ghi giải ngân. Đánh giá có khóa ngoại đến đơn bán lẻ, với nhãn **Đơn bán lẻ** hoặc **Hộp mẫu**.

## Cách kiểm tra

[Ca tích hợp Phase 3](../../tests/integration/commercial-phase3.test.mjs) tạo giỏ hai vườn, dùng sandbox thanh toán, kiểm ảnh, mã bàn giao, giỏ hết hạn trả tồn, tự hoàn tất và đánh giá. [Playwright Phase 3](../../tests/e2e/commercial-phase3.spec.ts) mở luồng trên trình duyệt. Dữ liệu minh họa đến từ seed demo và các ảnh đã có trong kho seed.

## Giới hạn

Phí vận chuyển đang cố định 30.000 đồng mỗi vườn, giỏ hiển thị mốc chốt 16 giờ cho chuyến hôm sau. Điều phối vùng giao, lịch giao theo năng lực, khuyến mãi và bộ đối soát COD với đơn vị thu hộ chưa có. Khoản hoàn được ghi vào hàng chờ đối soát, tiền về thực tế phụ thuộc nhà cung cấp và quy trình tài chính. Các ca tự động dùng sandbox và CSDL riêng.

## Sửa lỗi Phase 3 và tích hợp lịch tham quan trên bảng tổng quan mua (Phase 4)

- **Chặt chẽ ảnh bàn giao PoD (`AC-LOG-01`):** `RetailService.deliver()` ([retail.service.ts](../../apps/api/src/modules/retail/retail.service.ts)) truy vấn số lượng ảnh riêng tư `retail-pod` ngay trong transaction `manager` và trả `422 POD_PHOTO_REQUIRED` nếu chưa có ảnh. Khi giao thành công, gửi thông báo `retail_order.delivered` cho khách mua.
- **MoMo ngoài khóa tồn kho:** `RetailService.checkout()` chạy `completeRemoteCheckout()` sau commit; nếu cổng thanh toán thất bại, `compensateCheckoutFailure()` tự động hủy `retail_orders` ở trạng thái `pending_payment` và hoàn trả tồn `product_variants` + `batches.reservedQty`.
- **Thông báo khiếu nại bán lẻ đầy đủ (`FR-DIS-02`):** `RetailDisputeService.submit()` ([retail-disputes.service.ts](../../apps/api/src/modules/retail/retail-disputes.service.ts)) gửi thông báo cho cả **Chủ nhà vườn** và **Điều phối viên** (`COORDINATOR_ROLES`); `verdict()` thông báo **Quản trị tài chính** (`FINANCE_ROLES`) kèm liên kết `/khieu-nai/ban-le/:id`.
- **Tổng quan khách mua `/khach-hang`:** `GET /api/my/buyer-dashboard` và [retail/pages.tsx](../../apps/web/src/features/retail/pages.tsx) hiển thị thêm thẻ **Vé tham quan vườn sắp tới** (`upcomingTours`) và tổng chi tiêu bao gồm vé tham quan đã tất toán.
