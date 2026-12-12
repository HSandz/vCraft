# Thanh toán, ký quỹ và ví nhà vườn

## Trạng thái và phạm vi

Luồng đơn sỉ thực hiện FR-PAY-01…04 và SM-05 của [SRS thương mại](../srs-commercial.md). Mỗi đơn mới có tỷ lệ đặt cọc, hạn cọc và phí nền tảng chụp tại thời điểm chấp nhận. Đơn lịch sử có trạng thái thương mại rỗng và tiếp tục dùng quy trình cũ.

## Mục đích và cách sử dụng

- Khách mua mở đơn ở `/don-hang/:id`, chọn VietQR, VNPay, MoMo hoặc nộp ảnh biên lai chuyển khoản. Sau khi tiền cọc được đối soát, nhà vườn có thể bắt đầu sản xuất. Thanh toán đủ trước khi chuyến đầu tiên khởi hành.
- Khách mua tải hóa đơn chiếu lệ khi có đơn và biên nhận PDF cho mỗi khoản đã đối soát. Sau khi hoàn tất, khách có hồ sơ doanh nghiệp có thể yêu cầu chứng từ GTGT và tải PDF hoặc JSON.
- Chủ nhà vườn mở `/quan-ly/vi-tien` để xem tiền khách đã ký quỹ, số dư khả dụng, phí đã trừ và yêu cầu rút tiền từ 100.000 đồng. Ví dùng thông tin ngân hàng đã được duyệt.
- Tài chính mở `/quan-tri/tai-chinh` để đối chiếu biên lai, duyệt yêu cầu rút và ghi mã giao dịch sau khi chuyển khoản. Tài khoản tài chính phải xác thực hai bước trước khi duyệt hoặc ghi chi.

## Luồng đầu cuối

Khách chấp nhận chào giá hoặc phương án. API khóa dòng yêu cầu, tạo đơn và các phần phân bổ, chụp phí 3% và lịch đặt cọc mặc định 30% trong 24 giờ hoặc 100% nếu khách chọn thanh toán toàn bộ, rồi phát hành hóa đơn chiếu lệ. Khi sự kiện thanh toán hợp lệ tới, API chèn một giao dịch đối soát mới, phân chia số tiền vào ký quỹ của từng nhà vườn và xuất biên nhận. Nhà vườn hoàn tất PoD, khách mua kiểm nhận hoặc tác vụ nền chốt khi đủ 48 giờ. Giao dịch kiểm nhận giảm khoản ký quỹ, trừ phí và cộng số dư khả dụng. Giao dịch rút tiền dành riêng số dư từ lúc yêu cầu và cập nhật số tiền đã rút sau khi BQL ghi nhận chuyển khoản.

## Frontend

Trên máy tính, [ví nhà vườn](../../apps/web/src/features/payments/wallet.tsx) tách số có thể rút, tiền đang ký quỹ và tổng đã rút trên nền tím, cạnh mẫu rút tiền khi đủ rộng. Đối chiếu ba số này với `GET /api/my/wallet` rồi dùng liên kết thống kê khi cần kiểm tra doanh thu. Thay đổi bố cục giữ nguyên điều kiện tạo yêu cầu rút tiền.

[Tài chính](../../apps/web/src/features/payments/finance.tsx) nêu điều kiện xác thực hai bước một lần trước các hàng chờ. Trên màn hình hẹp bốn mục nằm thành hai hàng để thấy cả hóa đơn và sổ giao dịch. Chọn mục cập nhật `muc` trên URL. Trạng thái phiên vẫn do máy chủ kiểm tra khi duyệt hoặc chi tiền.

[Bảng thanh toán đơn](../../apps/web/src/features/payments/pages.tsx) hiển thị giao dịch và chứng từ. Cửa sổ thanh toán hiện QR, mã tham chiếu hoặc chọn ảnh biên lai. Cổng mô phỏng hiện tùy theo cấu hình API.

[Ví nhà vườn](../../apps/web/src/features/payments/wallet.tsx) đặt số dư có thể rút cạnh khoản đang ký quỹ và đã rút. Bảng biến động ghi số tiền có dấu, số dư sau giao dịch và nguồn tiền. Mở mục **Rút tiền** để kiểm tra thông tin tài khoản nhận đã duyệt và hạn mức. API ví tính số dư theo toàn bộ lịch sử biến động rồi mới lấy 100 dòng gần nhất. Thông tin định danh tài khoản nhận trong ví dùng bốn số cuối.

[Tài chính](../../apps/web/src/features/payments/finance.tsx) có các mục biên lai, rút tiền, hóa đơn và sổ giao dịch, kèm `BqlRoleHeader` ([bql-role-header.tsx](../../apps/web/src/features/workspace/bql-role-header.tsx)) cho ngữ cảnh tài chính BQL. Chọn một biên lai để xem ảnh riêng tư và số tiền đối chiếu. Nút duyệt yêu cầu rút tiền đứng cạnh nút từ chối. Nếu từ chối, biểu mẫu gửi lý do lên API chuyển trạng thái. Máy chủ kiểm tra vai trò, xác thực hai bước và trạng thái trong giao dịch, ghi lý do vào lịch sử trạng thái rồi làm mới hàng chờ. Nhà vườn đọc lại lý do trong ví; từ ví nhà vườn có lối dẫn trực tiếp sang `/quan-ly/thong-ke` để đối soát kênh doanh thu.

## Backend

| API | Quyền và nghiệp vụ |
| --- | --- |
| `GET/POST /api/orders/:id/payments` | Khách mua của đơn xem các mốc và tạo giao dịch. Tạo mới cần khóa idempotency và email đã xác minh. |
| `POST /api/payments/webhooks/:provider` | Nguồn VietQR/ứng dụng đối soát gửi sự kiện có HMAC với thời gian Unix mili giây sai lệch tối đa 5 phút. |
| `GET /api/payments/ipn/vnpay`, `POST /api/payments/ipn/momo` | Xác thực IPN gốc bằng khóa merchant, đối chiếu mã giao dịch và số tiền. |
| `POST /api/admin/payments/:id/verify` | Tài chính xác thực phiên để xác minh khoản chuyển khoản có đúng một ảnh biên lai riêng tư. |
| `GET /api/invoices/:id`, `POST /api/orders/:id/invoices/vat-request` | Khách mua sở hữu đơn và tài chính có quyền tải. Chỉ khách mua của đơn được yêu cầu chứng từ GTGT. |
| `GET /api/my/wallet`, `POST /api/my/wallet/payouts` | Chủ nhà vườn xem ví và yêu cầu rút. Cần xác thực hai bước khi đã bật. |
| `GET /api/admin/finance`, `POST /api/admin/payouts/:id/transition` | Vai trò tài chính hoặc quản trị hệ thống. Chuyển trạng thái rút tiền yêu cầu xác thực phiên. |

[PaymentsService](../../apps/api/src/modules/payments/payments.service.ts) dùng khóa yêu cầu báo giá trước khi thay đổi đơn, giao dịch thanh toán hoặc ký quỹ. Ảnh biên lai được kiểm tra lại dưới cùng khóa khi upload hoặc xóa. Khoản tiền về sau hạn, trùng mốc hoặc sai số tiền được ghi vào hàng đợi hoàn để tài chính đối soát và xử lý. Cổng ngân hàng chuẩn hóa chữ ký trên mảng JSON `[provider,paymentRef,externalEventId,amountVnd,timestamp]` mã hóa UTF-8. Phần hex được gửi ở `X-Payment-Signature`. VNPay dùng SHA-512, MoMo và VietQR dùng SHA-256. Các khóa cài đặt nêu tại [hướng dẫn phát triển](../development.md#thanh-toan-phase-2).

## Dữ liệu và quyết định thiết kế

- `payment_transactions` ghi giao dịch khởi tạo và bản ghi đối soát riêng. Chỉ mục duy nhất theo nhà cung cấp và ID sự kiện, cùng chỉ mục theo giao dịch gốc, bảo vệ trước hai callback đồng thời.
- `escrow_ledger` lưu số dư ngay sau bút toán của từng phần. Giao dịch tài chính, bút toán, yêu cầu rút, sự kiện rút và chứng từ có trigger chặn sửa/xóa. Việc chi tiền ghi sự kiện tiếp theo, với mã tham chiếu ngân hàng duy nhất.
- [EscrowService](../../apps/api/src/modules/payments/escrow.service.ts) khóa từng dòng ví bằng `FOR UPDATE`, theo thứ tự ID khi đụng nhiều ví. Tiền dùng `BIGINT` trong PostgreSQL và chuỗi số nguyên trong JSON. Phép half-up trên số nguyên và phân phối theo tổng lũy kế bảo toàn từng đồng. Khi quyết toán, tổng tiền nhà vườn, phí và tiền hoàn bằng tiền đã giữ của phần.
- Điều phối lại chuyển ký quỹ theo số lượng, giữ đúng giá trị tối đa ở vườn mới và ghi phần dư cần hoàn. Khi giá tăng hoặc còn thiếu, bảng thanh toán hiện khoản bổ sung và chặn khởi hành cho đến khi đủ.
- [InvoicesService](../../apps/api/src/modules/payments/invoices.service.ts) lưu ảnh chụp các dòng đơn và hồ sơ tính thuế tại thời điểm phát hành. Số chứng từ tăng bằng sequence PostgreSQL. Bản PDF dùng font tiếng Việt của dự án.

## Cách kiểm tra và giới hạn

Ca tích hợp Phase 2 kiểm chứng webhook gửi đồng thời, đặt cọc 30%, thanh toán 70%, tải PDF, giá trị ví và rút tiền với xác thực hai bước. Xem [bộ ca tích hợp](../../tests/integration/commercial-phase2.test.mjs).

Bản xuất GTGT dùng cho khâu lập hóa đơn của doanh nghiệp. Tích hợp phát hành hóa đơn điện tử với cơ quan thuế và chuyển tiền hoàn/rút tự động qua ngân hàng nằm ngoài kết nối hiện có. Tiền hoàn được ghi là khoản chờ chi qua ngân hàng. COD thuộc luồng bán lẻ. Các IPN merchant dùng khóa môi trường, còn kiểm tra tự động chạy bằng bộ mô phỏng và dữ liệu thử.

Máy chủ tạo PDF bằng hai phông Be Vietnam Pro trong [tài nguyên của API](../../apps/api/assets/fonts/). Các phông được phân giải từ vị trí của [dịch vụ chứng từ](../../apps/api/src/modules/payments/invoices.service.ts), nên tiến trình khởi động từ thư mục làm việc khác vẫn tạo được PDF tiếng Việt. Gói chạy API cần giữ thư mục `apps/api/assets/` cạnh `dist/`.

## Thanh toán nhóm đơn bán lẻ

[Thanh toán bán lẻ](retail.md#dữ-liệu-và-đối-soát) dùng chung bộ tạo VietQR, VNPay, MoMo, kiểm tra chữ ký và mô phỏng sandbox. Một mã giao dịch gắn với nhóm đơn. Webhook khóa nhóm, kiểm tra số tiền và hạn thanh toán, ghi bản ghi đối soát và ký quỹ theo đơn. Tiền về quá hạn hoặc khác số tiền được ghi chờ hoàn. Khi hoàn tất, ví vườn nhận tiền sau khi trừ phí bán lẻ 5% theo số nguyên. Đơn COD ghi nhận khoản phải đối soát thu hộ khi có mã và ảnh bàn giao.

## Tách HTTP cổng thanh toán khỏi khóa CSDL & tất toán tham quan (Phase 3 fix + Phase 4)

- **Không giữ khóa `FOR UPDATE` khi gọi MoMo ([payments.service.ts](../../apps/api/src/modules/payments/payments.service.ts)):** Bảng bổ sung `payment_checkout_sessions` (migration `1795820000000`) lưu trạng thái phiên thanh toán từ xa (`ready | failed`, kèm `checkoutJson` / `errorCode`) theo dạng append-only thay cho sửa bảng `payment_transactions`. `PaymentsService` tách `prepareLocalCheckout()` (chạy trong giao dịch, không gọi `fetch`) và `completeRemoteCheckout()` (chạy sau commit qua `registerAfterCommit`). Kiểm chứng tại [momo-checkout.spec.ts](../../apps/api/src/modules/payments/momo-checkout.spec.ts).
- **Quyết toán du lịch nông nghiệp:** `PaymentsService` tích hợp [TourismSettlementService](../../apps/api/src/modules/tourism/tourism-settlement.service.ts) qua `TourismSettlementModule` để giữ tiền ký quỹ (`hold`), hoàn tiền khi hủy miễn phí (`refund_buyer`) và giải ngân sau khi hoàn tất (`commission` 5% + `release_farm`) trên cột `tourBookingId`.
- **Liên kết lịch sử ví nhà vườn (`/quan-ly/vi-tien`):** `WalletData['ledger']` nhận thêm `tourBookingId` từ `PayoutsService.wallet`; giao diện tại [pages.tsx](../../apps/web/src/features/payments/pages.tsx) định tuyến rõ ràng theo nguồn bút toán (`retailOrderId` → `/quan-ly/don-ban-le/:id`, `tourBookingId` → `/quan-ly/tham-quan` kèm nhãn `(Tham quan vườn)`, `orderId` → `/quan-ly/phan-viec/:id`), và hiển thị văn bản thuần khi không có mã tham chiếu thay vì tạo liên kết `/quan-ly/phan-viec/null`.
- **Thông báo chi trả:** `PayoutsService` gửi thông báo `payout.paid` tới chủ vườn và xếp hàng outbox khi BQL tài chính xác nhận đã chuyển khoản chi trả.
