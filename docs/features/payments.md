# Thanh toán, ký quỹ và ví nhà vườn

## Trạng thái và phạm vi

Luồng đơn sỉ thực hiện FR-PAY-01…04 và SM-05 của [SRS thương mại](../srs-commercial.md). Mỗi đơn mới có tỷ lệ đặt cọc, hạn cọc và phí nền tảng chụp tại thời điểm chấp nhận. Đơn lịch sử có trạng thái thương mại rỗng và tiếp tục dùng quy trình cũ.

## Mục đích và cách sử dụng

- Khách mua mở đơn ở `/don-hang/:id`, chọn **Chuyển khoản QR (SePay)** (mặc định khi đã cấu hình), VietQR, VNPay, MoMo hoặc nộp ảnh biên lai chuyển khoản. Sau khi tiền cọc được đối soát, nhà vườn có thể bắt đầu sản xuất. Thanh toán đủ trước khi chuyến đầu tiên khởi hành.
- Khách mua tải hóa đơn chiếu lệ khi có đơn và biên nhận PDF cho mỗi khoản đã đối soát. Sau khi hoàn tất, khách có hồ sơ doanh nghiệp có thể yêu cầu chứng từ GTGT và tải PDF hoặc JSON.
- Chủ nhà vườn mở `/quan-ly/vi-tien` để xem tiền khách đã ký quỹ, số dư khả dụng, phí đã trừ và yêu cầu rút tiền từ 100.000 đồng. Ví dùng thông tin ngân hàng đã được duyệt.
- Tài chính mở `/quan-tri/tai-chinh` để đối chiếu biên lai, duyệt yêu cầu rút và ghi mã giao dịch sau khi chuyển khoản. Tài khoản tài chính phải xác thực hai bước trước khi duyệt hoặc ghi chi.
- Khách có khoản hoàn khai tài khoản nhận tiền và theo dõi trạng thái ở `/tai-khoan?muc=hoan-tien`; xem [Hoàn tiền](#hoan-tien).
- Nhà vườn được thông báo khi yêu cầu rút được duyệt, đã chuyển hoặc bị từ chối (kèm lý do). Số dư khả dụng âm (phí sàn của đơn COD còn nợ) hiện là "Đang nợ vBloom …", không rút được cho tới khi tiền về sau bù đủ.

## Luồng đầu cuối

Khách chấp nhận chào giá hoặc phương án. API khóa dòng yêu cầu, tạo đơn và các phần phân bổ, chụp phí 3% và lịch đặt cọc mặc định 30% trong 24 giờ hoặc 100% nếu khách chọn thanh toán toàn bộ, rồi phát hành hóa đơn chiếu lệ. Khi sự kiện thanh toán hợp lệ tới, API chèn một giao dịch đối soát mới, phân chia số tiền vào ký quỹ của từng nhà vườn và xuất biên nhận. Nhà vườn hoàn tất PoD, khách mua kiểm nhận hoặc tác vụ nền chốt khi đủ 48 giờ. Giao dịch kiểm nhận giảm khoản ký quỹ, trừ phí và cộng số dư khả dụng. Giao dịch rút tiền dành riêng số dư từ lúc yêu cầu và cập nhật số tiền đã rút sau khi BQL ghi nhận chuyển khoản.

## Frontend

Trên máy tính, [ví nhà vườn](../../apps/web/src/features/payments/wallet.tsx) tách số có thể rút, tiền đang ký quỹ và tổng đã rút trên nền tím, cạnh mẫu rút tiền khi đủ rộng. Đối chiếu ba số này với `GET /api/my/wallet` rồi dùng liên kết thống kê khi cần kiểm tra doanh thu. Thay đổi bố cục giữ nguyên điều kiện tạo yêu cầu rút tiền.

[Tài chính](../../apps/web/src/features/payments/finance.tsx) nêu điều kiện xác thực hai bước một lần trước các hàng chờ. Trên màn hình hẹp bốn mục nằm thành hai hàng để thấy cả hóa đơn và sổ giao dịch. Chọn mục cập nhật `muc` trên URL. Trạng thái phiên vẫn do máy chủ kiểm tra khi duyệt hoặc chi tiền.

[Bảng thanh toán đơn](../../apps/web/src/features/payments/pages.tsx) hiển thị giao dịch và chứng từ. Cửa sổ thanh toán hiện QR, mã tham chiếu hoặc chọn ảnh biên lai. Cổng mô phỏng hiện tùy theo cấu hình API.

[Ví nhà vườn](../../apps/web/src/features/payments/wallet.tsx) đặt số dư có thể rút cạnh khoản đang ký quỹ và đã rút. Bảng biến động ghi số tiền có dấu, số dư sau giao dịch và nguồn tiền. Mở mục **Rút tiền** để kiểm tra thông tin tài khoản nhận đã duyệt và hạn mức. API ví tính số dư theo toàn bộ lịch sử biến động rồi mới lấy 100 dòng gần nhất. Thông tin định danh tài khoản nhận trong ví dùng bốn số cuối.

[Tài chính](../../apps/web/src/features/payments/finance.tsx) có các mục biên lai, rút tiền, hóa đơn và sổ giao dịch, trong khung [Bàn điều hành](workspace.md) của Ban quản lý. Chọn một biên lai để xem ảnh riêng tư và số tiền đối chiếu. Nút duyệt yêu cầu rút tiền đứng cạnh nút từ chối. Nếu từ chối, biểu mẫu gửi lý do lên API chuyển trạng thái. Máy chủ kiểm tra vai trò, xác thực hai bước và trạng thái trong giao dịch, ghi lý do vào lịch sử trạng thái rồi làm mới hàng chờ. Nhà vườn đọc lại lý do trong ví; từ ví nhà vườn có lối dẫn trực tiếp sang `/quan-ly/thong-ke` để đối soát kênh doanh thu.

Mọi lời gọi API của thanh toán là hàm có kiểu trong [payments/api.ts](../../apps/web/src/features/payments/api.ts) (`fetchPaymentMethods`, `fetchPaymentStatus`, `createOrderPayment`, `simulatePayment`, `requestVatInvoice`, `requestPayout`); các thành phần chỉ gọi hàm này, không gọi `apiFetch` trực tiếp. Chốt giỏ hàng nằm ở [retail/api.ts](../../apps/web/src/features/retail/api.ts) (`checkoutCart`), đặt vé ở [tourism/api.ts](../../apps/web/src/features/tourism/api.ts) (`bookTourSlot`), tải ảnh biên lai dùng `uploadEvidence` của [workspace/api.ts](../../apps/web/src/features/workspace/api.ts). URL, thân yêu cầu, khóa idempotency (do `apiFetch` gắn theo đường dẫn) và việc làm mới truy vấn không đổi so với trước khi tách.

## Backend

| API                                                                  | Quyền và nghiệp vụ                                                                                                                                                                                        |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET/POST /api/orders/:id/payments`                                  | Khách mua của đơn xem các mốc và tạo giao dịch. Tạo mới cần khóa idempotency và email đã xác minh.                                                                                                        |
| `POST /api/payments/webhooks/:provider`                              | Nguồn VietQR/ứng dụng đối soát gửi sự kiện có HMAC với thời gian Unix mili giây sai lệch tối đa 5 phút.                                                                                                   |
| Các API hoàn tiền                                                    | Xem [Hoàn tiền](#hoan-tien).                                                                                                                                                                              |
| `POST /api/payments/ipn/sepay`                                       | Webhook SePay, xác thực bằng `Authorization: Apikey <khóa>`; xem [mục SePay](#thanh-toan-qua-sepay).                                                                                                      |
| `GET /api/payments/methods`, `GET /api/payments/:id/status`          | Thành viên xem phương thức đang bật (`sepay`, `sandbox`) và trạng thái `pending/paid/expired` của yêu cầu thanh toán do chính mình tạo (đơn sỉ, nhóm đơn lẻ hoặc vé tham quan).                           |
| `GET /api/payments/ipn/vnpay`, `POST /api/payments/ipn/momo`         | Xác thực IPN gốc bằng khóa merchant, đối chiếu mã giao dịch và số tiền. Không giới hạn tuổi vì cổng gửi lại muộn; chữ ký và mã sự kiện chống giả, chống lặp; thời điểm ở tương lai quá 5 phút bị từ chối. |
| `POST /api/admin/payments/:id/verify`                                | Tài chính xác thực phiên để xác minh khoản chuyển khoản có đúng một ảnh biên lai riêng tư, kể cả sau hạn.                                                                                                 |
| `POST /api/admin/payments/:id/reject`                                | Tài chính từ chối biên lai kèm lý do; khách nộp lại được.                                                                                                                                                 |
| `GET /api/invoices/:id`, `POST /api/orders/:id/invoices/vat-request` | Khách mua sở hữu đơn và tài chính có quyền tải. Chỉ khách mua của đơn được yêu cầu chứng từ GTGT.                                                                                                         |
| `GET /api/my/wallet`, `POST /api/my/wallet/payouts`                  | Chủ nhà vườn xem ví và yêu cầu rút. Cần xác thực hai bước khi đã bật.                                                                                                                                     |
| `GET /api/admin/finance`, `POST /api/admin/payouts/:id/transition`   | Vai trò tài chính hoặc quản trị hệ thống. Chuyển trạng thái rút tiền yêu cầu xác thực phiên.                                                                                                              |

[PaymentsService](../../apps/api/src/modules/payments/payments.service.ts) dùng khóa yêu cầu báo giá trước khi thay đổi đơn, giao dịch thanh toán hoặc ký quỹ. Ảnh biên lai được kiểm tra lại dưới cùng khóa khi upload hoặc xóa. Khoản tiền về sau hạn, trùng mốc hoặc sai số tiền được ghi vào [hàng chờ hoàn](#hoan-tien) để tài chính xử lý. Cổng ngân hàng chuẩn hóa chữ ký trên mảng JSON `[provider,paymentRef,externalEventId,amountVnd,timestamp]` mã hóa UTF-8. Phần hex được gửi ở `X-Payment-Signature`. VNPay dùng SHA-512, MoMo và VietQR dùng SHA-256. Các khóa cài đặt nêu tại [hướng dẫn phát triển](../development.md#thanh-toan-phase-2). Cấu hình cổng được đọc một lần khi khởi động (`loadGateways()` trong [config.ts](../../apps/api/src/config.ts)): mỗi cổng (VietQR 2 biến, VNPay 3, MoMo 4) bỏ trống cả nhóm thì tắt, khai thiếu, địa chỉ không phải HTTPS hoặc khóa webhook dưới 16 ký tự thì API không khởi động.

## Dữ liệu và quyết định thiết kế

- `payment_transactions` ghi giao dịch khởi tạo và bản ghi đối soát riêng. Chỉ mục duy nhất theo nhà cung cấp và ID sự kiện, cùng chỉ mục theo giao dịch gốc, bảo vệ trước hai callback đồng thời.
- `escrow_ledger` lưu số dư ngay sau bút toán của từng phần. Giao dịch tài chính, bút toán, yêu cầu rút, sự kiện rút và chứng từ có trigger chặn sửa/xóa. Việc chi tiền ghi sự kiện tiếp theo, với mã tham chiếu ngân hàng duy nhất.
- Truy cập dữ liệu của module đi qua entity trong [payments.entities.ts](../../apps/api/src/modules/payments/payments.entities.ts) bằng repository, `EntityManager` và query builder; không còn SQL thô. Ghi idempotent (đối soát webhook, sự kiện rút tiền, chứng từ, phiên thanh toán) dùng `orIgnore()` qua [insert-if-absent.ts](../../apps/api/src/modules/payments/insert-if-absent.ts), trả `null` khi dòng bị bỏ qua vì trùng khóa để giữ nguyên các nhánh 409 (cả thanh toán bán lẻ và tham quan cũng dùng hàm này). Hàm **không** suy ra “đã chèn” từ `generatedMaps`/`identifiers`: PostgreSQL chỉ trả dòng khi có chèn, nhưng MySQL cho TypeORM tự sinh UUID ở ứng dụng nên dòng bị bỏ qua vẫn có `id` và sẽ bị tính hai lần. Với khóa chính UUID, hàm tự sinh `id`, chèn rồi đọc lại đúng `id` đó trong cùng giao dịch (có dòng nghĩa là đã ghi); với khóa tự tăng (`payout_events`) hàm dùng số dòng bị ảnh hưởng do driver báo (`raw` là mảng ở PostgreSQL, `affectedRows` ở MySQL). Ca tích hợp [sepay-payments.test.mjs](../../tests/integration/sepay-payments.test.mjs) kiểm tra đối soát trùng sự kiện vẫn chỉ ghi một lần (chỉ chạy trên PostgreSQL). Bảng biến động ví tính số dư cộng dồn bằng BigInt trong dịch vụ thay cho hàm cửa sổ SQL; lệnh đọc kèm thứ tự và 100 dòng gần nhất không đổi.
- [EscrowService](../../apps/api/src/modules/payments/escrow.service.ts) khóa từng dòng ví bằng khóa ghi bi quan (`SELECT … FOR UPDATE`), theo thứ tự ID khi đụng nhiều ví. Tiền dùng `BIGINT` trong PostgreSQL và chuỗi số nguyên trong JSON. Phép half-up trên số nguyên và phân phối theo tổng lũy kế bảo toàn từng đồng. Khi quyết toán, tổng tiền nhà vườn, phí và tiền hoàn bằng tiền đã giữ của phần.
- Điều phối lại chuyển ký quỹ theo số lượng, giữ đúng giá trị tối đa ở vườn mới và ghi phần dư cần hoàn. Khi giá tăng hoặc còn thiếu, bảng thanh toán hiện khoản bổ sung và chặn khởi hành cho đến khi đủ.
- [InvoicesService](../../apps/api/src/modules/payments/invoices.service.ts) lưu ảnh chụp các dòng đơn và hồ sơ tính thuế tại thời điểm phát hành. Số chứng từ tăng bằng sequence PostgreSQL. Bản PDF dùng font tiếng Việt của dự án.

## Cách kiểm tra và giới hạn

[commercial-rules.spec.ts](../../apps/api/src/modules/payments/commercial-rules.spec.ts) kiểm phép chia tiền và hoa hồng, chữ ký webhook, TOTP và mã hóa, gồm trường hợp đọc mã bàn giao bằng khóa đã đổi.

Ca tích hợp Phase 2 kiểm chứng webhook gửi đồng thời, đặt cọc 30%, thanh toán 70%, tải PDF, yêu cầu và xuất JSON hóa đơn GTGT, giá trị ví và rút tiền với xác thực hai bước. Xem [bộ ca tích hợp](../../tests/integration/commercial-phase2.test.mjs).

Bản xuất GTGT dùng cho khâu lập hóa đơn của doanh nghiệp. Tích hợp phát hành hóa đơn điện tử với cơ quan thuế và chuyển tiền hoàn/rút tự động qua ngân hàng nằm ngoài kết nối hiện có. Hoàn tiền do tài chính chuyển tay rồi ghi nhận; vBloom không gọi API hoàn tiền của cổng. COD thuộc luồng bán lẻ. Các IPN merchant dùng khóa môi trường, còn kiểm tra tự động chạy bằng bộ mô phỏng và dữ liệu thử.

Máy chủ tạo PDF bằng hai phông Be Vietnam Pro trong [tài nguyên của API](../../apps/api/assets/fonts/). Các phông được phân giải từ vị trí của [dịch vụ chứng từ](../../apps/api/src/modules/payments/invoices.service.ts), nên tiến trình khởi động từ thư mục làm việc khác vẫn tạo được PDF tiếng Việt. Gói chạy API cần giữ thư mục `apps/api/assets/` cạnh `dist/`.

## Thanh toán nhóm đơn bán lẻ

[Thanh toán bán lẻ](retail.md#dữ-liệu-và-đối-soát) dùng chung bộ tạo VietQR, VNPay, MoMo, kiểm tra chữ ký và mô phỏng sandbox. Một mã giao dịch gắn với nhóm đơn. Webhook khóa nhóm, kiểm tra số tiền và hạn thanh toán, ghi bản ghi đối soát và ký quỹ theo đơn. Tiền về quá hạn hoặc khác số tiền được ghi chờ hoàn. Khi hoàn tất, ví vườn nhận tiền sau khi trừ phí bán lẻ 5% theo số nguyên. Đơn COD không ghi sổ lúc giao; khi hoàn tất, ví chỉ bị trừ phí sàn và tiền hoàn (xem [Thu hộ và ví](retail.md#thu-hộ-cod-và-ví-nhà-vườn)).

## Tách HTTP cổng thanh toán khỏi khóa CSDL & tất toán tham quan (Phase 3 fix + Phase 4)

- **Không giữ khóa `FOR UPDATE` khi gọi MoMo ([payments.service.ts](../../apps/api/src/modules/payments/payments.service.ts)):** Bảng bổ sung `payment_checkout_sessions` (migration `1795820000000`) lưu trạng thái phiên thanh toán từ xa (`ready | failed`, kèm `checkoutJson` / `errorCode`) theo dạng append-only thay cho sửa bảng `payment_transactions`. `PaymentsService` tách `prepareLocalCheckout()` (chạy trong giao dịch, không gọi `fetch`) và `completeRemoteCheckout()` (chạy sau commit qua `registerAfterCommit`). Kiểm chứng tại [momo-checkout.spec.ts](../../apps/api/src/modules/payments/momo-checkout.spec.ts).
- **Quyết toán du lịch nông nghiệp:** `PaymentsService` tích hợp [TourismSettlementService](../../apps/api/src/modules/tourism/tourism-settlement.service.ts) qua `TourismSettlementModule` để giữ tiền ký quỹ (`hold`), hoàn tiền khi hủy miễn phí (`refund_buyer`) và giải ngân sau khi hoàn tất (`commission` 5% + `release_farm`) trên cột `tourBookingId`.
- **Liên kết lịch sử ví nhà vườn (`/quan-ly/vi-tien`):** `WalletData['ledger']` nhận thêm `tourBookingId` từ `PayoutsService.wallet`; giao diện tại [pages.tsx](../../apps/web/src/features/payments/pages.tsx) định tuyến rõ ràng theo nguồn bút toán (`retailOrderId` → `/quan-ly/don-ban-le/:id`, `tourBookingId` → `/quan-ly/tham-quan` kèm nhãn `(Tham quan vườn)`, `orderId` → `/quan-ly/phan-viec/:id`), và hiển thị văn bản thuần khi không có mã tham chiếu thay vì tạo liên kết `/quan-ly/phan-viec/null`.
- **Thông báo chi trả:** `PayoutsService` gửi `payout.approved`, `payout.paid` hoặc `payout.rejected` (kèm lý do) tới chủ vườn.
- **Hàng chờ tài chính (`GET /api/admin/finance`):** biên lai chưa được trả lời (xem [Biên lai chuyển khoản](#bien-lai-chuyen-khoan)) và yêu cầu rút còn mở được truy vấn thẳng, cũ nhất trước, tối đa 100, kèm `manualTotal`, `payoutsPendingTotal`, `refundsPendingTotal`. Giao dịch mới hơn không đẩy việc đang chờ khỏi màn hình.

<a id="hoan-tien"></a>

## Hoàn tiền

**Vì sao có bảng riêng.** Nghĩa vụ hoàn là một giao dịch `refund_pending` trong `payment_transactions`, sinh ra khi quyết toán khiếu nại, hủy phần việc hay vé, điều phối lại, hoặc khi tiền về sai hạn, sai số. Bảng này chỉ được thêm, nên việc "đã hoàn" được ghi bằng một dòng `refund_payouts` (mỗi giao dịch nhiều nhất một dòng, trigger chặn sửa/xóa). Có dòng đó thì phần thanh toán của đơn sỉ và Sổ giao dịch hiện **Đã hoàn**. Ghi nhận này không đổi ký quỹ hay ví: tiền đã ra khỏi ký quỹ khi nghĩa vụ được tạo.

**Luồng.**

1. Khách khai ngân hàng, số tài khoản, tên chủ tài khoản ở tab **Hoàn tiền** của trang tài khoản (cùng quy tắc với tài khoản nhà vườn). Khách còn khoản chờ mà chưa khai thấy lời nhắc ở trang tài khoản và ở phần thanh toán của đơn sỉ.
2. Tài chính mở mục **Hoàn tiền** của `/quan-tri/tai-chinh`: số tiền, khách và liên hệ, đơn hoặc vé, cổng khách đã trả, tài khoản nhận. Chưa có tài khoản thì bấm **Nhắc khách khai tài khoản** (mỗi khách một lần trong 24 giờ).
3. Sau khi chuyển tiền thật, tài chính bấm **Ghi nhận đã hoàn**, chọn chuyển khoản hoặc cổng, nhập mã giao dịch và xác nhận. Cần xác thực hai bước. Tài khoản nhận được chụp lại vào bản ghi. Khách nhận thông báo "Đã hoàn … đ".

| API                                                | Quyền                            | Nội dung                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`, `PUT /api/my/refund-account`                | Thành viên                       | Đọc, lưu `{ bankCode, accountNumber, accountHolder }`.                                                                                                                                                                                                                                                                                          |
| `GET /api/my/refunds?page`                         | Thành viên                       | Khoản hoàn của mình ở ba kênh, `pending` hoặc `paid`, thời điểm và mã tham chiếu; kèm `pendingTotal`, `hasAccount`.                                                                                                                                                                                                                             |
| `GET /api/admin/refunds?status=pending\|paid&page` | Tài chính                        | 20 dòng mỗi trang; chờ hoàn xếp cũ nhất trước.                                                                                                                                                                                                                                                                                                  |
| `POST /api/admin/refunds/:id/complete`             | Tài chính, 2FA, khóa idempotency | `{ method: bank_transfer\|gateway, bankReference, note?, accountNumber? }`. Gọi lại cùng cách và mã trả bản ghi cũ; khác thì `409 REFUND_ALREADY_PAID`. Chuyển khoản khi khách chưa khai: `409 REFUND_ACCOUNT_MISSING`. `accountNumber` là số tài khoản người chi đã thấy, lệch thì `409 REFUND_ACCOUNT_CHANGED`. Đơn COD không chọn được cổng. |
| `POST /api/admin/refunds/:id/request-account`      | Tài chính                        | Báo khách kèm liên kết; `429` nếu đã nhắc trong 24 giờ, `409 REFUND_ACCOUNT_EXISTS` nếu đã khai.                                                                                                                                                                                                                                                |

Mã nguồn: [refunds.service.ts](../../apps/api/src/modules/payments/refunds.service.ts), [refunds.tsx](../../apps/web/src/features/payments/refunds.tsx), migration [1796200300000-refund-payouts.ts](../../apps/api/src/database/migrations/1796200300000-refund-payouts.ts), ca kiểm thử [refund-payouts.test.mjs](../../tests/integration/refund-payouts.test.mjs).

**Giới hạn.** vBloom không tự chuyển tiền: tài chính chuyển khoản ngoài hệ thống rồi ghi mã giao dịch. Đơn lẻ đã hủy hiện số tiền hoàn và thời điểm chuyển; vé tham quan chưa có nhãn này, khách xem ở tab **Hoàn tiền** của trang tài khoản.

<a id="bien-lai-chuyen-khoan"></a>

## Biên lai chuyển khoản luôn có câu trả lời (24/12/2026)

**Vì sao.** Trước đây yêu cầu chuyển khoản tay hết hạn sau 24 giờ (cọc) hoặc 30 phút (phần còn lại). Khách nộp biên lai đúng hạn mà tài chính xem muộn thì biên lai biến khỏi hàng chờ, đơn chờ cọc tự hủy, còn tiền thật đã nằm trong tài khoản sàn mà không có chỗ ghi nhận.

**Quy tắc.** Ảnh phải nộp trong hạn của yêu cầu, nhưng sau khi nộp thì biên lai chờ đến khi tài chính trả lời, bất kể hạn hay trạng thái đơn. Điều kiện này nằm ở một chỗ, [`receiptWaiting()`](../../apps/api/src/modules/payments/bank-receipts.ts), dùng chung cho hàng chờ tài chính, bảng việc và lượt quét hạn cọc.

- **Đang chờ:** khách thấy “Đang đối soát biên lai của bạn” thay cho biểu mẫu thanh toán, để không chuyển tiền hai lần. Trang đơn cũng bỏ nút Đặt cọc và hạn cọc, Tổng quan của khách không còn liệt kê đơn này trong việc cần làm. Lượt quét hạn cọc bỏ qua đơn này.
- **Xác nhận đã nhận tiền:** tiền vào ký quỹ của đơn. Nếu đơn đã hủy hoặc số tiền phải trả đã đổi, khoản đó thành `refund_pending` và sang mục **Hoàn tiền**; khách được báo. Xác nhận lặp chỉ ghi một lần.
- **Từ chối biên lai** (`POST /api/admin/payments/:id/reject`, `{ reason }` 5–300 ký tự, tài chính, 2FA, khóa idempotency): khách nhận lý do và nộp lại được. Ảnh cũ được giữ làm bằng chứng dưới loại `payment-proof-rejected`, chỉ khách và tài chính xem. Đơn chờ cọc có thêm 24 giờ, vì thời gian chờ đối soát không phải lỗi của khách. Biên lai đã có câu trả lời thì trả `409 RECEIPT_ALREADY_ANSWERED`.

`GET /api/orders/:id/payments` trả `receipt` (`waiting` hoặc `rejected`) và `receiptRejectReason` cho từng yêu cầu chuyển khoản tay. Ca kiểm thử: nhóm “biên lai chuyển khoản luôn có câu trả lời” trong [refund-payouts.test.mjs](../../tests/integration/refund-payouts.test.mjs).

**Giới hạn.** Hệ thống không nhắc tài chính theo thời gian chờ; biên lai cũ nhất đứng đầu hàng chờ và bảng việc.

<a id="thanh-toan-qua-sepay"></a>

## Thanh toán qua SePay

**Trạng thái:** đã triển khai và kiểm thử bằng bộ ca tích hợp với PostgreSQL ([sepay-payments.test.mjs](../../tests/integration/sepay-payments.test.mjs)). Chưa thử với giao dịch thật; phải cấu hình tài khoản SePay như bên dưới trước khi bật.

[SePay](https://sepay.vn) theo dõi tài khoản ngân hàng của vBloom. Người mua chuyển khoản (quét VietQR hoặc nhập tay) với nội dung chứa mã thanh toán; khi tiền về, SePay gọi webhook của vBloom và vBloom đối soát giống mọi cổng khác (`receive()` rồi `settle()`), nên ký quỹ, sổ cái, biên nhận và thông báo vẫn đúng. Dùng được cho cọc/thanh toán đơn sỉ, nhóm đơn bán lẻ và vé tham quan.

### Cấu hình

Biến môi trường (đều tùy chọn; chỉ khi khai đủ bốn biến đầu thì phương thức `sepay` mới được mở, thiếu một biến hoặc sai định dạng thì API từ chối khởi động, xem `loadSepay()` trong [config.ts](../../apps/api/src/config.ts)):

| Biến                    | Ý nghĩa                                                                                                                                      |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `SEPAY_WEBHOOK_API_KEY` | Khóa API dán vào cấu hình webhook của SePay (tối thiểu 16 ký tự).                                                                            |
| `SEPAY_BANK_CODE`       | Tên ngân hàng theo [qr.sepay.vn](https://qr.sepay.vn), ví dụ `VPBank` (xem `short_name` trong [banks.json](https://qr.sepay.vn/banks.json)). |
| `SEPAY_ACCOUNT_NUMBER`  | Số tài khoản nhận tiền (4-22 chữ số).                                                                                                        |
| `SEPAY_ACCOUNT_NAME`    | Tên chủ tài khoản hiển thị cho người mua.                                                                                                    |
| `SEPAY_PAYMENT_PREFIX`  | Tiền tố mã thanh toán, 2-5 chữ cái; mặc định `VBL`. Phải trùng tiền tố khai trên SePay.                                                      |

Thiết lập trên bảng điều khiển SePay (theo [tài liệu cấu hình mã thanh toán](https://developer.sepay.vn/en/sepay-webhooks/cau-hinh-ma-thanh-toan) và [hướng dẫn tích hợp webhook](https://docs.sepay.vn/tich-hop-webhooks.html)):

1. **Cấu hình công ty, Nhận diện mã thanh toán, Cấu trúc mã thanh toán:** thêm mẫu tiền tố `VBL` (hoặc giá trị `SEPAY_PAYMENT_PREFIX`), phần sau là **số và chữ**, độ dài tối thiểu và tối đa đều **10**. Có thể song song với mẫu của dự án khác (ví dụ `DH`).
2. **Webhook mới:** URL `https://vbloom.shop/api/payments/ipn/sepay`, phương thức POST, định dạng JSON, kiểu chứng thực **API Key** (SePay gửi `Authorization: Apikey <khóa>`), lọc sự kiện "tiền vào", gắn đúng tài khoản; khi cần có thể lọc theo tiền tố mã thanh toán để chỉ nhận mã `VBL`. Chọn gửi lại khi lỗi máy chủ nếu muốn.
3. Nếu hạ tầng giới hạn IP, cho phép các IP gửi của SePay do SePay công bố.

### Mã thanh toán và nội dung chuyển khoản

Mã (`paymentRef`) của SePay là `VBL` + 10 ký tự chữ-số in hoa ngẫu nhiên, ví dụ `VBLK3J9X2M7QA`; không có dấu gạch hay khoảng trắng nên không bị ứng dụng ngân hàng bỏ dấu câu hay tách chữ. Nội dung chuyển khoản **chỉ là mã này**. Các cổng khác vẫn dùng mã `VBLOOM-...` cũ. Mã được sinh bằng `generateSepayCode()` ([sepay.ts](../../apps/api/src/modules/payments/sepay.ts)) với `crypto.randomBytes` (loại byte lệch bảng chữ), chỉ mục duy nhất trên `paymentRef` của yêu cầu đang chờ chặn trùng.

### Giao diện

Cả ba nơi (cửa sổ thanh toán đơn sỉ trong [pages.tsx](../../apps/web/src/features/payments/pages.tsx), [payment-box.tsx](../../apps/web/src/features/retail/payment-box.tsx) của bán lẻ và trang vé trong [tourism/pages.tsx](../../apps/web/src/features/tourism/pages.tsx)) dùng chung [SepayTransferPanel](../../apps/web/src/features/payments/sepay-transfer.tsx). Bảng hiển thị dạng thẻ hai cột căn giữa (một cột trên điện thoại, QR lên trước): cột trái có mã QR lớn (≥ 260 px) trên nền trắng, số tiền cỡ lớn và vòng tròn đếm ngược kèm một mốc hạn duy nhất; cột phải có 3 bước hướng dẫn ngắn và các trường ngân hàng, số tài khoản, chủ tài khoản, số tiền, nội dung chuyển khoản dạng chip có nút sao chép bằng biểu tượng (gọi `notify.copied` và hỗ trợ dự phòng khi Clipboard API bị chặn). Trong khi chờ, dòng trạng thái "Đang chờ ngân hàng báo…" có chấm nhịp nhẹ (tôn trọng `prefers-reduced-motion`) và gọi `GET /api/payments/:id/status` mỗi 4 giây; khi `paid`, màn hình chuyển sang trạng thái xác nhận có hoạt ảnh dấu tích, thông báo toast và nút đi tiếp (**Xem đơn** / **Tiếp tục mua hoa**), không tải lại trang. Nút mô phỏng chế độ thử nghiệm dùng `SandboxSimulateButton` (viền đứt, nhãn **Chế độ thử**) và tự ẩn khi giao dịch đã hết hạn hoặc đã thanh toán.

### Tạo lại yêu cầu thanh toán khi hết hạn (`POST /api/payments/:id/recreate`)

Khi yêu cầu SePay hết hạn, `SepayTransferPanel` hiển thị nút **Tạo yêu cầu thanh toán mới** (hoặc **Đặt lại vé mới** với vé tham quan hết hạn giữ chỗ). Endpoint `POST /api/payments/:id/recreate` ([payments.controller.ts](../../apps/api/src/modules/payments/payments.controller.ts), [payments.service.ts](../../apps/api/src/modules/payments/payments.service.ts)) yêu cầu `@Roles('member')`, email đã xác minh, `@Idempotent(true)` và kiểm tra chủ sở hữu (`403` với người khác):

- **Đơn sỉ:** ủy quyền lại cho `PaymentsService.initiate` tạo giao dịch mới theo số tiền còn phải trả.
- **Nhóm đơn bán lẻ:** khóa nhóm đơn, kiểm tra mọi đơn vẫn ở trạng thái `pending_payment` và chưa có giao dịch `settled`, tạo `RetailCheckoutGroup` mới để giữ tính append-only và chỉ mục duy nhất của `payment_transactions`, gia hạn `paymentExpiresAt` thêm 30 phút và sinh mã SePay mới. Nếu tiền về muộn theo mã cũ, webhook tự chuyển sang `refund_pending`.
- **Vé tham quan:** trả `409 BOOKING_REBOOK_REQUIRED` hướng dẫn người mua đặt lại vé mới.
- **Đã đối soát:** trả `409 PAYMENT_ALREADY_SETTLED`.

Kiểm chứng tích hợp tại [retail-availability-and-recreate.test.mjs](../../tests/integration/retail-availability-and-recreate.test.mjs). Khi `GET /api/payments/methods` báo `sepay: true`, SePay là lựa chọn mặc định ở cả ba màn hình; nếu chưa cấu hình thì không hiện. CSP của Helmet ([app.ts](../../apps/api/src/app.ts)) thêm `https://qr.sepay.vn` vào `img-src`.

### Webhook `POST /api/payments/ipn/sepay`

Đánh dấu `@ExternalWebhook()` (bỏ CSRF/phiên như MoMo). Nhận `Record<string, unknown>` vì SePay gửi nhiều trường (`gateway`, `accumulated`, `subAccount`...) mà ValidationPipe toàn cục cấm trường lạ; `parseSepayPayload()` chỉ đọc `id`, `transferType`, `transferAmount`, `code`, `content`, `accountNumber`. Các bước ở `PaymentsService.sepayWebhook()`:

| Tình huống                                                                                                                                                    | Kết quả                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thiếu/sai `Authorization: Apikey <khóa>` hoặc chưa cấu hình                                                                                                   | `401`. So sánh băm SHA-256 bằng `timingSafeEqual`.                                                                                                                                                                                                          |
| Payload thiếu `id`/`transferAmount` hoặc kiểu sai                                                                                                             | `422 INVALID_PAYMENT_EVENT`.                                                                                                                                                                                                                                |
| `transferType` khác `in`, `accountNumber` khác tài khoản cấu hình, không tìm thấy mã, hoặc mã không có yêu cầu nào đang chờ (dự án khác dùng chung tài khoản) | `200 {"success":true,"ignored":"<lý do>"}`: SePay không gửi lại, vBloom không ghi gì.                                                                                                                                                                       |
| Mã hợp lệ, đúng số tiền, còn hạn                                                                                                                              | Đối soát: `200 {"success":true,"duplicate":false}`; ký quỹ, biên nhận, thông báo và chuyển đơn/vé sang trạng thái đã trả.                                                                                                                                   |
| Cùng `id` giao dịch gửi lại hoặc đồng thời                                                                                                                    | `200 {"success":true,"duplicate":true}`; khóa duy nhất `(provider, externalEventId)` với `externalEventId = sepay-<id>` cộng khóa yêu cầu/nhóm đơn bảo đảm chỉ một lần ghi.                                                                                 |
| Thiếu hoặc thừa tiền, tiền về sau hạn, hoặc chuyển lần hai cho mã đã trả                                                                                      | Không đánh dấu đã trả. Ghi một dòng `refund_pending` và gửi thông báo cho tài chính (`payment.review` hoặc `payment.retail_refund_pending`); trả `200 {"success":true,"reviewPending":true}`. Người mua có thể chuyển lại đúng số tiền khi yêu cầu còn hạn. |
| `id` đã gắn với mã khác                                                                                                                                       | `200 {"success":false,"code":"PAYMENT_EVENT_MISMATCH"}` để SePay ghi lỗi, không tự sửa.                                                                                                                                                                     |

Mã được tìm trong `code` trước (SePay điền khi khớp mẫu), rồi trong `content` (không phân biệt hoa thường), cuối cùng trong `content` đã bỏ ký tự không phải chữ-số; chỉ lấy đúng tiền tố + 10 ký tự nên chữ dính liền phía sau không làm sai mã.

### An toàn

- `POST /api/payments/:id/simulate` vẫn chỉ hoạt động khi `PAYMENT_SANDBOX` được bật hợp lệ (bị vô hiệu ở production như trước). Không có đường nào để người mua tự đánh dấu đã trả; chỉ webhook có khóa API hoặc tài chính (biên lai) mới đối soát.
- Endpoint trạng thái yêu cầu người mua của chính yêu cầu đó (`403` với người khác).
- Webhook chuẩn hóa HMAC `/api/payments/webhooks/:provider` không nhận `sepay`.
- Migration [1796100000000-sepay-provider.ts](../../apps/api/src/database/migrations/1796100000000-sepay-provider.ts) thêm `sepay` vào hai ràng buộc CHECK (`payment_transactions.provider`, `retail_orders.paymentMethod`).

### Kiểm tra và giới hạn

Đã chạy: unit ([sepay.spec.ts](../../apps/api/src/modules/payments/sepay.spec.ts), [config.spec.ts](../../apps/api/src/config.spec.ts)) và [sepay-payments.test.mjs](../../tests/integration/sepay-payments.test.mjs) (sai khóa, tiền ra, tài khoản khác, mã lạ, thiếu/thừa tiền, trùng và đồng thời, cọc đơn sỉ, nhóm đơn bán lẻ, vé tham quan, chưa cấu hình). Có thêm E2E trình duyệt [sepay.spec.ts](../../tests/e2e/sepay.spec.ts) (19/12/2026, hai khổ 390 và 1.440 px, API và PostgreSQL thật): [playwright.config.ts](../../playwright.config.ts) cấu hình SePay cho máy chủ E2E bằng tài khoản giả `VPBank 0123456789` và khóa riêng. Người mua mới (email xác minh qua Mailpit) thêm hoa vào giỏ, mở `/thanh-toan` (SePay đã là lựa chọn mặc định), đặt mua rồi thấy ngân hàng, số tài khoản, chủ tài khoản, số tiền, nội dung `VBL…` và ảnh QR có `src` đúng `qr.sepay.vn/img?acc&bank&amount&des`. Ảnh QR ngoài được thay bằng PNG nội bộ để kiểm thử không phụ thuộc mạng. Test gọi webhook thật `POST /api/payments/ipn/sepay` với `Authorization: Apikey …`: khóa sai trả 401, sai số tiền trả `reviewPending` và trang chỉ nhắc đang đối soát (không đánh dấu đã trả), đúng số tiền thì trang tự đổi sang "Đã nhận thanh toán" nhờ thăm dò 4 giây mà không tải lại (một cờ gắn vào `window` chứng minh), gửi lại cùng giao dịch là `duplicate`, đơn bán lẻ sang `confirmed`. Vì SePay là mặc định khi đã cấu hình, hai ca [commercial-phase2.spec.ts](../../tests/e2e/commercial-phase2.spec.ts) (cọc đơn sỉ) và [commercial-phase4.spec.ts](../../tests/e2e/commercial-phase4.spec.ts) (vé tham quan) nay chọn VietQR rõ ràng để vẫn kiểm đường mô phỏng của sandbox. Chưa kiểm thử với SePay thật. SePay không gửi webhook cho QR NAPAS tĩnh; vBloom luôn dùng QR động của `qr.sepay.vn`. Khoản `refund_pending` vẫn do tài chính hoàn thủ công qua ngân hàng.

## Giao diện bàn làm việc tài chính và ví nhà vườn (20/12/2026)

- **Bàn làm việc tài chính** ([finance.tsx](../../apps/web/src/features/payments/finance.tsx)):
  - Khi tài khoản tài chính chưa bật xác thực hai bước, hiển thị banner `Notice` cảnh báo kèm nút `"Thiết lập xác thực hai bước"` dẫn tới `/tai-khoan`; khi đã bật nhưng chưa xác thực phiên, hiển thị `Notice` chứa biểu mẫu nhập mã 2FA.
  - Các tab trống (rút tiền, hóa đơn GTGT, sổ giao dịch) dùng trạng thái trống thống nhất kèm mô tả rõ nguồn dữ liệu; liên kết xem quyết định khiếu nại dùng `ActionLink tone="quiet"`.
- **Ví nhà vườn** ([wallet.tsx](../../apps/web/src/features/payments/wallet.tsx)): gửi yêu cầu rút tiền báo qua toast (`notify.success`); mã giao dịch ngân hàng trên bảng rút tiền có nút sao chép nhanh (`notify.copied`); các liên kết tới thống kê và hồ sơ ngân hàng dùng `ActionLink tone="quiet"`.

## Dữ kiện thanh toán và ví dễ đọc (20/12/2026)

Bảng tiền của một đơn ([pages.tsx](../../apps/web/src/features/payments/pages.tsx)) là `FactList` dạng hàng (tổng giá trị, đặt cọc, phần còn lại), không còn lưới `dl` 50/50. Trong "Rút tiền" của ví ([wallet.tsx](../../apps/web/src/features/payments/wallet.tsx)), tài khoản nhận tiền là một khung có thẻ "Đã duyệt" và ba hàng: ngân hàng, tài khoản (`••••` + 4 số cuối, API không trả đủ số), chủ tài khoản. Không đổi dữ liệu hay quyền.

## Sổ giao dịch phân trang (22/12/2026)

`GET /api/admin/finance/transactions?page&pageSize&status&provider&q` (chỉ `admin`, `super_admin`, `finance_admin`) trả `{ total, items }`, mới nhất trước, mỗi dòng cùng dạng với `payments` của `GET /api/admin/finance`. `q` khớp mã thanh toán; `pageSize` mặc định 20, tối đa 100.

Sổ `payment_transactions` chỉ thêm dòng: khi đối soát, yêu cầu `initiated` được giữ nguyên và có thêm dòng `settled` trỏ về nó. Vì vậy một mã từng hiện hai lần, "Chờ đối soát" và "Đã đối soát". Endpoint mới ẩn yêu cầu đã đối soát; dữ liệu không đổi và `GET /api/admin/finance` giữ nguyên nên vẫn còn cả hai dòng. Yêu cầu hết hạn mà không có tiền về vẫn hiện `initiated`. Kiểm thử: [admin-overhaul.test.mjs](../../tests/integration/admin-overhaul.test.mjs).

## Ví nhà vườn (23/12/2026)

[wallet.tsx](../../apps/web/src/features/payments/wallet.tsx) đặt số dư “Có thể rút” và biểu mẫu rút tiền ở đầu trang. Ba bảng (biến động số dư, yêu cầu rút, ký quỹ và phí) hiện 10 dòng, “Xem thêm” mở tiếp 10 dòng; phân trang này ở trình duyệt, API `/api/my/wallet` không đổi.

Biến động số dư có thêm dòng **Trừ tiền mặt vườn đã thu (COD)** (`cod_cash`, từ bút toán `adjustment` của đơn lẻ), nên số dư lũy kế khớp với ví. Báo cáo của vườn (`walletMatchesLedger`) cũng trừ phần tiền mặt này khi đối chiếu sổ với ví. Số dư âm hiện “Đang nợ vBloom”, gồm phí sàn và tiền hoàn của đơn COD.

## Bố cục trang (23/12/2026)

Ví: số dư và rút tiền ở cột phải; ba sổ (biến động số dư, yêu cầu rút tiền, ký quỹ và phí) là ba tab. Khối SePay ([sepay-transfer.tsx](../../apps/web/src/features/payments/sepay-transfer.tsx)) không tự vẽ thẻ lồng: bên trái QR, số tiền, đếm ngược; bên phải các hàng nhãn/giá trị có nút chép; phần mô phỏng của chế độ thử tách bằng đường kẻ. Logic thăm dò trạng thái không đổi.
