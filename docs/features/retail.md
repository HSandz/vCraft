# Giỏ hàng, đơn bán lẻ và hộp mẫu

## Trạng thái và phạm vi

Luồng mua lẻ và hộp mẫu triển khai theo [đặc tả thương mại](../srs-commercial.md#56-b2c-retail-cart-sample-boxes--direct-checkout-cart). Đơn theo từng vườn có tiến trình giao, kiểm nhận, khiếu nại và đánh giá riêng.

## Kiểm tra đúng lô, quy cách và ngày giao

Từ QR, chọn quy cách lẻ và số lượng. Giỏ ghi mã lô bên cạnh tên hàng. Nhiều dòng cùng quy cách dùng chung tồn quy cách, nhiều quy cách từ một lô cùng dùng sản lượng còn lại của lô. [Dịch vụ giỏ](../../apps/api/src/modules/retail/cart.service.ts) tính lại hai giới hạn này cả khi thêm và khi đọc giỏ. Nếu không đủ, sửa số lượng hoặc bỏ dòng để đặt tiếp. Việc thêm vào giỏ chưa giữ tồn.

[Ngày giao](../../apps/api/src/modules/retail/retail-rules.ts) lấy theo giờ Việt Nam trên máy chủ. Đặt trước 16 giờ dự kiến giao ngày hôm sau, từ 16 giờ giao sau hai ngày. Lô đích danh phải có ngày dự kiến thu không muộn hơn ngày giao hoặc đã xác nhận thực thu dương. Ví dụ dự kiến giao ngày 2 nhưng lô tới ngày 3 mới thu thì khách chưa thể đặt lẻ lô ấy. [Thanh toán](../../apps/web/src/features/retail/checkout.tsx) hiển thị ngày, khung giờ, phí từng vườn và tổng. Khi qua giờ chốt, ngày giao trong `revision` đổi. Máy chủ từ chối bản xem cũ, yêu cầu kiểm tra lại.

[Đặt mua](../../apps/api/src/modules/retail/retail.service.ts) khóa và kiểm tra lại nguồn, giá, địa chỉ và tồn trong giao dịch. Đơn lưu số cành mỗi bó ở `bundleSizeSnapshot` cùng đơn vị và giá. Khi mua lại, xem trước món và nguồn còn hợp lệ. Bó thay quy cách cần chọn lại. Các đơn theo vườn đi thẳng vào việc bán lẻ, không sinh thêm phần phân bổ sỉ.

## Đơn đang giao nhưng khách chưa nhận

Sau hơn 24 giờ kể từ cuối khung hẹn, chủ đơn đang giao có thể **Báo chưa nhận hàng**. Gửi `POST /api/retail-orders/:id/report-missing` kèm phiên bản đơn. Vườn và điều phối nhận thông báo. BQL lọc `issue=missing`, mở đơn rồi tiếp nhận qua `POST /api/admin/retail-orders/:id/acknowledge`. Khách thấy tình trạng đang xác minh. Sau 24 giờ chưa tiếp nhận, tác vụ nền nhắc lại một lần. Ghi nhận giao không thành công đặt lại thông tin báo chưa nhận để theo dõi lần giao mới.

Báo sự cố không tự giải ngân hay hoàn tiền. Đơn đã xuất vẫn cần xác minh với người giao. Quy tắc tự hủy quá 72 giờ dành cho đơn chưa xuất. Sau bàn giao, dùng khiếu nại trong thời gian kiểm nhận. [Kiểm thử giỏ](../../tests/integration/retail-promises.test.mjs) và [kiểm thử giao nhận](../../tests/integration/retail-cancellation.test.mjs) bao gồm tranh chấp tồn, giờ chốt và quyền tiếp nhận.

## Mục đích và cách sử dụng

- Trên trang hoa, chọn phiên bản bán lẻ và số lượng rồi bấm **Thêm vào giỏ**. Trên trang lứa còn hàng, chọn **Đặt mua từ lứa hoa này** để giữ đúng lô khi thanh toán.
- Mở **Giỏ hàng**, rà từng nhóm nhà vườn và sửa số lượng. Sau khi đăng nhập hoặc đăng ký tài khoản khách mua, giỏ khách được gộp vào giỏ tài khoản. Xác minh email và thêm địa chỉ trong **Tài khoản** hoặc ngay khi thanh toán.
- Trên màn hình dưới 900 px, [thanh tổng tiền](../../apps/web/src/features/retail/cart.module.css) nằm sát đáy. Trang chừa khoảng cuộn cho cả thanh này và vùng an toàn của thiết bị. Để kiểm tra, mở giỏ nhiều vườn ở 320 × 568 px rồi nhấn Tab lần lượt qua tên hoa, ô số lượng và các nút tăng giảm. Mục đang chọn phải hiện phía trên thanh thanh toán.
- Con số trên biểu tượng giỏ và trong thông báo là **số loại hoa**, không cộng số cành: 60 cành ly và một bó hồng là 2 sản phẩm (`count` và `payableCount` của `GET /api/cart`).
- [Danh sách đơn](../../apps/web/src/features/retail/pages.tsx) lưu nhóm trạng thái và số trang trên URL. Khi chuyển nhóm, danh sách trở về trang đầu. [Dịch vụ bán lẻ](../../apps/api/src/modules/retail/retail.service.ts) đếm trên toàn bộ lịch sử của khách hoặc vườn, lọc trước khi lấy 20 đơn mỗi trang. Thử nhóm **Đang xử lý** trong [ca 501 đơn](../../tests/integration/retail-promises.test.mjs) để tìm đơn đang giao nằm sau 500 đơn đã hủy.
- Trong **Thanh toán**, chọn địa chỉ, khung giờ giao và phương thức; **Chuyển khoản QR (SePay)** là mặc định khi đã cấu hình và trang tự cập nhật khi tiền về ([chi tiết](payments.md#thanh-toan-qua-sepay)). Một lần thanh toán trực tuyến trả tiền cho tất cả nhóm đã đặt. COD chỉ mở khi tổng không quá 2.000.000 đồng và mọi vườn trong giỏ hỗ trợ.
- Nhà vườn mở **Đơn lẻ** để chuẩn bị và bắt đầu giao. Khách xem mã bàn giao bốn số trong **Đơn mua lẻ** và đưa mã cho người giao lúc nhận hoa. Nhà vườn ghi tên người nhận, mã và ảnh bàn giao.
- Hoa giao không được thì nhà vườn bấm **Giao không thành công** và ghi lý do; đơn quay về bước chuẩn bị để giao lại hoặc hủy.
- Trước khi giao, khách hoặc vườn có thể **Hủy đơn** kèm lý do (xem [Hủy đơn và hẹn giao](#hủy-đơn-và-hẹn-giao)).
- Khách kiểm nhận trong 24 giờ; chỉ khách mua bấm được **Xác nhận đã nhận hàng**. Sau khi hoàn tất, khách có thể đánh giá hoặc chọn **Đặt sỉ giống hoa này** với đơn có hộp mẫu. **Tổng quan mua hàng** hiển thị yêu cầu cần quyết định, tiền đã thanh toán, các đơn đến hạn đặt cọc và hàng đang chờ kiểm nhận.

## Luồng hoạt động đầu cuối

Ví dụ giỏ có một bó hoa và một hộp mẫu của hai vườn. API lấy giá hiện hành, khóa hai biến thể và lô được chọn, sau đó tạo nhóm thanh toán và hai đơn với địa chỉ, đơn giá và phí đã chụp lại. Khi webhook khớp mã giao dịch và số tiền, hệ thống giữ ký quỹ riêng cho từng đơn và chuyển cả hai sang đã xác nhận. Nếu sau 30 phút nhóm chưa nhận tiền hợp lệ, tác vụ nền hủy các đơn và trả lượng tồn đã giữ.

Khi vườn ghi bàn giao, ảnh riêng tư và mã khách được kiểm tra trước khi bắt đầu 24 giờ kiểm nhận. Khách mua xác nhận đã nhận hàng hoặc hết hạn kiểm nhận thì hệ thống giải ngân sau khi trừ phí nền tảng 5% theo số nguyên VND; người của vườn gọi `confirm` nhận 403. Gửi hồ sơ khiếu nại đủ ảnh trong thời gian kiểm nhận sẽ khóa giải ngân đến khi có quyết định. Chấp nhận hoàn tiền hay gửi đối chứng chỉ chủ vườn làm được (như đơn sỉ); nhân viên xem hồ sơ và thấy lời nhắc báo chủ vườn.

## Hủy đơn và hẹn giao

**Hẹn giao.** Đặt trước 16:00 giờ Việt Nam thì hẹn giao ngày hôm sau, từ 16:00 trở đi là ngày kế tiếp nữa; mốc muộn nhất là cuối khung giờ đã chọn (`promisedDeliveryEnd` trong [retail-rules.ts](../../apps/api/src/modules/retail/retail-rules.ts)). Đơn chưa giao trễ mốc đó hơn 24 giờ được coi là quá hẹn. Danh sách và chi tiết trả `expectedDeliveryEnd`, `overdue`.

| Ai                    | Hủy được khi                                    |
| --------------------- | ----------------------------------------------- |
| Khách mua             | `confirmed`; `preparing` chỉ khi đơn đã quá hẹn |
| Chủ và nhân viên vườn | `confirmed`, `preparing`                        |
| Điều phối, quản trị   | `confirmed`, `preparing`, `in_transit`          |
| Tác vụ nền            | `confirmed`, `preparing` trễ mốc hẹn hơn 72 giờ |

Hủy đơn trả lại tồn biến thể và số giữ chỗ của lô, không thu phí sàn và ghi lý do vào lịch sử. Đơn trả trước được hoàn toàn bộ: rút khỏi ký quỹ, ghi `refund_buyer` và một giao dịch `refund` trạng thái `refund_pending`, báo quản trị tài chính; chi tiết đơn hiện số tiền và thời điểm đã chuyển (`refund: { amountVnd, paidAt }`, `paidAt` trống là kế toán chưa chuyển). Đơn thu hộ chưa giao thì chưa ai cầm tiền nên không có khoản hoàn. Phía còn lại nhận thông báo; Ban quản lý hoặc hệ thống hủy thì cả khách và chủ vườn đều nhận. Đơn cũ đã quá mốc khi nâng cấp cũng bị tự hủy ở lượt quét đầu tiên.

**Giao không thành công** (`in_transit` về `preparing`) xóa mã bàn giao và số lần sai, báo khách; lần giao sau sinh mã mới. Ảnh bàn giao của lần giao hỏng bị xóa, nên lần giao sau phải có ảnh mới.

## Thu hộ (COD) và ví nhà vườn

Người giao thu tiền mặt của khách, nên nền tảng không trả lại tiền đó vào ví. Lúc bàn giao không ghi sổ và không đổi ví. Khi hoàn tất (hoặc quyết toán khiếu nại), trong một giao dịch sổ ghi `hold`, `refund_buyer` nếu có phán quyết hoàn, `commission`, `release_farm` rồi `adjustment` đúng bằng tổng đơn; số dư khả dụng chỉ giảm phần phí sàn cộng tiền hoàn, ký quỹ đang giữ không đổi. Ví được phép âm: nhà vườn nợ phí và tự cấn trừ khi có tiền về. Vườn thấy số tiền cần thu và phí sẽ trừ (`codFeeVnd`) trước khi giao. Khiếu nại đơn thu hộ ghi `freeze` với số đang giữ là 0. Đơn thu hộ tạo trước thay đổi này đã có `hold` từ lúc bàn giao thì không giữ lần nữa.

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Giỏ hàng và thanh toán: không thêm sản phẩm của nhà vườn mình vào giỏ ([cart.service.ts](../../apps/api/src/modules/retail/cart.service.ts)) và kiểm lại mọi dòng lúc checkout ([retail.service.ts](../../apps/api/src/modules/retail/retail.service.ts)), nên giỏ có sẵn dòng của nhà vườn mình cũng không thanh toán được; khiếu nại đơn lẻ với chính mình bị chặn ở [retail-disputes.service.ts](../../apps/api/src/modules/retail/retail-disputes.service.ts). Giao diện: nút mua ở [add-to-cart.tsx](../../apps/web/src/features/retail/add-to-cart.tsx) và [checkout.tsx](../../apps/web/src/features/retail/checkout.tsx) (hiện lỗi `OWN_FARM`).

## Frontend

Tiêu đề khung tóm tắt và số tổng tiền ở [giỏ hàng](../../apps/web/src/features/retail/cart.module.css) và [thanh toán](../../apps/web/src/features/retail/checkout.module.css) dùng `--font-body` (Momo Trust Sans) từ [nền chung](../../apps/web/src/style.css), không dùng phông tiêu đề Phudu.

Lớp dữ liệu và lỗi theo trường: ghi nhận bàn giao đơn bán lẻ (`deliverRetailOrder`) và các thao tác khiếu nại bán lẻ nằm trong [retail/api.ts](../../apps/web/src/features/retail/api.ts); `BuyFromBatch` đọc sản phẩm bằng `getProduct` của catalog. Giỏ hàng, thanh toán và `payment-box` vẫn theo đợt thanh toán. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Trên máy tính, [giỏ hàng](../../apps/web/src/features/retail/cart.tsx) và [thanh toán](../../apps/web/src/features/retail/checkout.tsx) dành cột phải cho tổng tiền, cột trái cho sản phẩm hoặc lựa chọn giao nhận. Thử thay số lượng rồi đối chiếu tiền từng vườn sau khi lưu. Trong lịch sử mua lẻ, bấm vào hàng sản phẩm để mở đơn tương ứng. Ở khung rộng, trạng thái và khung giờ nằm cạnh tên và mã đơn.

[Thanh toán](../../apps/web/src/features/retail/checkout.tsx) mở biểu mẫu địa chỉ ngay trong trang. Chọn giờ chiều rồi mở **Thêm địa chỉ giao hàng**. Dùng Quay lại của trình duyệt hoặc Hủy để kiểm tra giờ đã chọn vẫn còn. Khi lưu thành công, trang chọn mã địa chỉ vừa lưu, tải lại sổ địa chỉ và đợi dữ liệu mới trước khi cho đặt. Phần chốt đơn (`#order-summary`, “Đơn của bạn”) đặt ngay dòng tóm tắt tách đơn theo vườn (ví dụ `4 đơn từ 4 vườn`), phương thức thanh toán đã chọn, lưu ý `Ngày giao chờ từng vườn xác nhận` và hạn chốt đơn; bảng `FactList` dạng hàng nhắc lại người nhận (kèm điện thoại), nơi giao, khung giờ và phương thức thanh toán. Trên điện thoại, khi người mua chưa cuộn tới `#order-summary`, thanh dính ở đáy **không** tạo đơn trực tiếp mà hiển thị số đơn theo vườn, tổng tiền, phương thức đã chọn, lưu ý chờ xác nhận ngày giao và nút **Kiểm tra N đơn** (`aria-controls="order-summary"`) đưa tiêu điểm tới bản tóm tắt; nút cam kết **Đặt mua · `<tổng tiền>`** chỉ đặt tại bản tóm tắt sau khi người mua thấy đủ phí từng vườn. Mỗi món trong từng nhóm vườn hiện tên sản phẩm ở dòng chính, còn biến thể, lô và số lượng là các thẻ nhỏ ở dòng thứ hai; thẻ địa chỉ đã lưu xuống dòng riêng cho tên, số điện thoại và địa chỉ. Câu “mỗi nhà vườn là một đơn riêng” chỉ hiện khi giỏ có từ hai vườn. Chi tiết đơn bán lẻ tách thành các khối riêng: địa chỉ và khung giờ giao (`FactList`, địa chỉ trọn hàng với phường, quận ở dòng phụ), hoa trong đơn, bàn giao (mã và ảnh) và hàng thao tác; riêng đơn đang chờ thanh toán (`pending_payment`) có yêu cầu thanh toán sẽ đưa khối **Thanh toán đơn hàng** (`PaymentBox`) lên đầu cột chính trước danh sách hoa. Giờ là khung đề nghị, ngày giao còn chờ vườn xác nhận. Lựa chọn tạm thời chỉ giữ trong lần mở trang hiện tại.

[Danh sách đơn](../../apps/api/src/modules/retail/retail.service.ts) trả tên hàng tại lúc đặt trong `titles` và ảnh nhỏ hiện tại của hoa công khai nếu có. Khách chỉ xem đơn của mình, vườn chỉ xem đơn được giao. Dùng tên và ảnh để nhận ra đơn, đối soát bằng mã đầy đủ. [Kịch bản đặt lẻ](../../tests/e2e/commercial-phase3.spec.ts) kiểm tra cả quay lại, lưu địa chỉ và thanh toán thử.

[Giỏ hàng](../../apps/web/src/features/retail/cart.tsx) dùng bố cục công khai cho cả khách vãng lai và người đã đăng nhập. API trả ảnh đại diện theo sản phẩm, giá, tồn kho, hạn chốt và phí cho từng vườn. Dùng nút cộng/trừ hoặc nhập số lượng; ở màn hình dưới 560 px ([cart.module.css](../../apps/web/src/features/retail/cart.module.css)), cụm chọn số lượng, thành tiền dòng và nút xóa (vùng chạm tối thiểu 44 × 44 px) tự xuống dòng gọn trong khung nhóm nhà vườn khi giá nhiều chữ số hoặc khung hẹp để không tràn mép hay cắt ngắn giá. Mỗi thay đổi hợp lệ tự lưu sau 500 ms và các lệnh ghi được gửi tuần tự. Phản hồi làm mới giỏ và tổng tiền. [Thanh toán](../../apps/web/src/features/retail/checkout.tsx) dùng thẻ chọn địa chỉ, khung giờ và phương thức trả tiền. Bảng tóm tắt cho biết tiền hoa và phí theo từng vườn. Đơn đã tạo liên kết sang chi tiết, nơi tải ảnh riêng tư, nhận mã hoặc gửi thao tác theo trạng thái. Đường dẫn từ hộp mẫu đã hoàn tất lấy dữ liệu điền trước từ máy chủ và điền nhà vườn, phân loại, sản phẩm, biến thể cùng đơn vị vào bản nháp RFQ. [Bộ thêm vào giỏ](../../apps/web/src/features/retail/add-to-cart.tsx) dùng chung cho trang sản phẩm và lứa hoa; thanh mua nhanh dính đáy (`BuyBar`) dùng chung `<form>` và `cartSaveKey` với nút **Thêm vào giỏ** trong trang, hiển thị quy cách, số lượng/đơn vị và tổng tạm tính, đổi thành **Chọn lại số lượng** (đưa tiêu điểm về ô nhập) khi số lượng chưa hợp lệ, khóa nút **Đã hết hàng** khi hết tồn và báo lỗi qua toast khi thanh dính đang mở.

### Kiểm tra tổng tiền theo vườn

[Thanh toán](../../apps/web/src/features/retail/checkout.tsx) nhóm các món theo vườn. Khi có nhiều vườn, khách có thể mở từng nhóm hoặc xem chi tiết tất cả để đối chiếu quy cách, lô, tiền hoa và phí giao dự kiến. Tổng chung giữ riêng phần điều chỉnh nếu phát sinh. Ngày giao cần từng vườn xác nhận. Bước đặt hàng vẫn dùng dữ liệu giỏ do máy chủ kiểm tra.

### Chi tiết giao và khiếu nại lẻ

[Chi tiết đơn](../../apps/web/src/features/retail/pages.tsx) mở bằng mã đơn, trạng thái, tổng tiền và bước hiện tại. Bảng hàng và khối giao cho biết số lượng, thành tiền, giờ, địa chỉ và liên hệ. Tùy trạng thái, nhà vườn chuẩn bị, bắt đầu giao hoặc mở biểu mẫu bàn giao. Khách thấy hạn kiểm nhận và nút xác nhận. Nút hủy, giao không thành công và xác nhận hiện theo cờ `canCancel`, `canReportFailure`, `canConfirm` do API tính; hai nút đầu mở hộp xác nhận có ô lý do (5 đến 300 ký tự). Danh sách và chi tiết hiện mốc hẹn giao, nhãn **Quá hẹn giao**; đơn đã hủy hiện lý do và khoản hoàn. Các lệnh gửi `version` và giữ kiểm tra trạng thái ở API.

Ở danh sách và phần tóm tắt trên điện thoại, mã bán lẻ dài được rút gọn thành `BL-…` và tám ký tự cuối. Trong chi tiết, mở **Thông tin đơn** nếu đang thu gọn. [Nút sao chép](../../apps/web/src/features/retail/order-code.tsx) lấy toàn bộ mã do máy chủ trả về. Nếu trình duyệt từ chối, hộp thoại cho chọn mã đầy đủ để chép thủ công. Mã rút gọn chỉ dùng khi hiển thị.

Cả hai phía đọc được tiền hoa, phí giao và tổng đơn. Khi có `refund`, chi tiết hiển thị số tiền, lúc ghi nhận và thời điểm chuyển thực tế hoặc trạng thái chờ Ban quản lý chuyển. Trạng thái hoàn của đơn không đủ để suy ra ngày chuyển. Nếu thiếu thông tin, trang nói rõ và khách có thể đối chiếu ở [lịch sử hoàn tiền](payments.md).

[Chi tiết khiếu nại](../../apps/web/src/features/retail/disputes.tsx) dùng hạn phản hồi và lịch sử có sẵn trong API chi tiết. Mục bước tiếp theo dẫn tới biểu mẫu của vai trò đang xử lý. Ảnh hai bên mở được trong khung xem lớn. API tiếp tục điều khiển quyền xem ảnh, chuyển trạng thái và quyết toán.

Từ kênh nhà vườn, mở `/quan-ly/khieu-nai/ban-le/:id` để đọc đúng hồ sơ của đơn bán lẻ. Liên kết cũ được đối chiếu với người mua và vườn của người xem để đưa về đúng kênh. Nhân viên chỉ đọc và báo chủ vườn khi đến lượt phản hồi. [Dịch vụ khiếu nại lẻ](../../apps/api/src/modules/retail/retail-disputes.service.ts) kiểm quyền ngay trên máy chủ. Xem thêm [quy tắc hàng chờ](disputes.md).

## Backend

| API                                                                        | Quyền và đầu vào                                                                                                                       |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/cart`, `PUT /api/cart/items`                                     | Giỏ của khách vãng lai hoặc tài khoản khách mua. Đặt số lượng bằng 0 để bỏ dòng.                                                       |
| `POST /api/cart/checkout`                                                  | Khách mua đã xác minh email. Gửi `revision`, `addressSnapshot`, `addressId`, `timeSlot`, `paymentMethod` và tiêu đề `Idempotency-Key`. |
| `GET /api/retail-orders`, `GET /api/my/retail-orders`                      | Dùng `group`, `page` cho khách hoặc vườn. Trả `items`, `counts` theo nhóm, `total` sau lọc, `page`, `pageSize`.                                                                                              |
| `GET /api/retail-orders/:id`                                               | Chi tiết cho bên mua hoặc nhà vườn của đơn.                                                                                            |
| `POST /api/retail-orders/:id/prepare`, `/dispatch`, `/deliver`, `/confirm` | Lệnh theo vai trò, phiên bản và khóa chống lặp. Bàn giao cần mã và ảnh.                                                                |
| `POST /api/retail-orders/:id/cancel`                                       | Khách mua hoặc người của vườn bán; `version`, `reason` (5–300 ký tự), khóa chống lặp.                                                  |
| `POST /api/retail-orders/:id/delivery-failed`                              | Người của vườn bán, đơn đang giao; `version`, `reason`, khóa chống lặp.                                                                |
| `POST /api/admin/retail-orders/:id/cancel`                                 | `admin`, `super_admin`, `coordinator`; `version`, `reason`, khóa chống lặp.                                                            |
| `GET /api/retail-orders/:id/sample-rfq`                                    | Khách mua của hộp mẫu hoàn tất.                                                                                                        |
| `GET /api/my/buyer-dashboard`                                              | Tổng hợp dữ liệu của chính khách mua.                                                                                                  |

[CartService](../../apps/api/src/modules/retail/cart.service.ts) lưu giá trị băm của mã cookie giỏ khách. Cookie dùng `HttpOnly`, `SameSite=Lax`, và `Secure` trên HTTPS. Khi chuyển giỏ vào tài khoản, hai giỏ được khóa trước khi gộp các dòng trùng cả biến thể lẫn lô. Dòng không chọn lô tách riêng. Khi sửa hoặc xóa dòng có lô, gửi cả `variantId` và `batchId`. Mã lô hiện ở giỏ, bước kiểm tra và chi tiết đơn.

[RetailService](../../apps/api/src/modules/retail/retail.service.ts) giữ khóa giỏ, khóa biến thể theo ID rồi khóa lô theo ID, đọc lại tồn kho và trả `409 INSUFFICIENT_STOCK` nếu thiếu. API giữ tồn lô bằng cách tăng `reservedQty` lúc đặt và giảm khi hủy chưa thanh toán. Lượng đã giao được ghi khi có bàn giao. Mọi lệnh đổi trạng thái kiểm tra vai trò và `version` trong khóa đơn. Chủ vườn bật hoặc tắt COD từ danh sách đơn.

## Truy cập dữ liệu

Cả mô-đun `retail` và [retail-offer.ts](../../apps/api/src/modules/catalog/retail-offer.ts) không còn SQL thô: mọi thao tác đi qua entity ở [retail.entities.ts](../../apps/api/src/modules/retail/retail.entities.ts) (và entity của mô-đun khác như `ProductVariant`, `Batch`, `Dispute`, `PaymentTransaction`) bằng repository, `EntityManager` và `QueryBuilder`. Khóa dòng dùng `lock: { mode: 'pessimistic_write' }` hoặc `setLock`, giữ nguyên thứ tự đơn và nhóm thanh toán trước, biến thể và lô theo `id` sau. Giỏ dùng `orIgnore()` / `orUpdate()` thay cho `ON CONFLICT`. Các cộng/trừ tồn kho, `reservedQty`, `totalSold` dùng biểu thức `cột + :delta` trong `QueryBuilder.update`, tên cột thoát bằng `connection.driver.escape` (dấu nháy kép ở PostgreSQL, dấu huyền ở MySQL) thay cho dấu nháy kép viết tay, và đặt lại `updatedAt` về chính nó để không đổi thứ tự sắp xếp theo `updatedAt` của sản phẩm như câu SQL cũ. Chèn đơn và giao dịch thanh toán dùng `manager.insert` rồi đọc lại theo `id` (không dùng `RETURNING`); giao dịch đối soát dùng `insertIfAbsent` như các luồng thanh toán khác. Tổng quan khách mua ghép các nguồn bằng `UNION ALL` dựng từ `QueryBuilder` (hàm `union` trong `RetailService`), thay `NULLS LAST` bằng biểu thức `IS NULL` và `FILTER (WHERE …)` bằng `CASE`; ngày hiện tại và đầu tháng tính theo giờ Việt Nam từ `Clock` thay vì `now()` của CSDL.

## Dữ liệu và đối soát

`carts` và `cart_items` giữ giỏ theo tài khoản hoặc mã khách. `retail_checkout_groups` gom các `retail_orders`, mỗi đơn chụp dòng hàng vào `retail_order_items`. `payment_transactions` ghi một yêu cầu thanh toán cho cả nhóm, tiếp theo là bản ghi quyết toán hoặc chờ hoàn. Ký quỹ dùng cùng `escrow_ledger` và `farm_wallets` với đơn sỉ, với khóa ngoại riêng cho đơn bán lẻ. Đơn COD ghi nhận khoản thu hộ lúc quyết toán (xem [Thu hộ](#thu-hộ-cod-và-ví-nhà-vườn)). Migration [1796200000000-retail-cancellation](../../apps/api/src/database/migrations/1796200000000-retail-cancellation.ts) bỏ ràng buộc số dư khả dụng không âm; `down` thêm lại dạng `NOT VALID`. Tác vụ nền chạy ba việc (hết hạn thanh toán, tự hủy quá hẹn, tự hoàn tất) độc lập; một đơn lỗi không chặn đơn khác. Đánh giá có khóa ngoại đến đơn bán lẻ, với nhãn **Đơn bán lẻ** hoặc **Hộp mẫu**.

## Cách kiểm tra

[Ca hủy đơn và thu hộ](../../tests/integration/retail-cancellation.test.mjs) kiểm quyền xác nhận, sổ và ví đơn COD, hủy theo từng vai, giao không thành công và tự hủy quá hẹn. [Ca tích hợp Phase 3](../../tests/integration/commercial-phase3.test.mjs) tạo giỏ hai vườn, dùng sandbox thanh toán, kiểm ảnh, mã bàn giao, giỏ hết hạn trả tồn, tự hoàn tất và đánh giá. [Playwright Phase 3](../../tests/e2e/commercial-phase3.spec.ts) mở luồng trên trình duyệt. Dữ liệu minh họa đến từ seed demo và các ảnh đã có trong kho seed.

Seed thương mại bổ sung cho vườn cúc Ông Lâm một đơn lẻ đã hoàn tất và đánh giá xác minh, cùng một đơn đang trong hạn kiểm nhận có khiếu nại bán lẻ đã gửi. Các luồng này đi qua service giỏ hàng, thanh toán COD, quyết toán, đánh giá, ảnh minh chứng và khiếu nại để trang nhà vườn và khách mua có dữ liệu trình diễn thật; không tạo bản ghi UI giả.

## Giới hạn

Phí vận chuyển đang cố định 30.000 đồng mỗi vườn, giỏ hiển thị mốc chốt 16 giờ cho chuyến hôm sau. Điều phối vùng giao, lịch giao theo năng lực, khuyến mãi và bộ đối soát COD với đơn vị thu hộ chưa có. Khoản hoàn được ghi vào hàng chờ đối soát, tiền về thực tế phụ thuộc nhà cung cấp và quy trình tài chính; chi tiết đơn chưa biết khoản đó đã chuyển hay chưa. Lịch sử biến động ví và đối chiếu ví trong thống kê chưa tính bút toán `adjustment` của đơn COD. Các ca tự động dùng sandbox và CSDL riêng.

## Sửa lỗi Phase 3 và tích hợp lịch tham quan trên bảng tổng quan mua (Phase 4)

- **Chặt chẽ ảnh bàn giao PoD (`AC-LOG-01`):** `RetailService.deliver()` ([retail.service.ts](../../apps/api/src/modules/retail/retail.service.ts)) truy vấn số lượng ảnh riêng tư `retail-pod` ngay trong transaction `manager` và trả `422 POD_PHOTO_REQUIRED` nếu chưa có ảnh. Khi giao thành công, gửi thông báo `retail_order.delivered` cho khách mua.
- **MoMo ngoài khóa tồn kho:** `RetailService.checkout()` chạy `completeRemoteCheckout()` sau commit; nếu cổng thanh toán thất bại, `compensateCheckoutFailure()` tự động hủy `retail_orders` ở trạng thái `pending_payment` và hoàn trả tồn `product_variants` + `batches.reservedQty`. Từ Việc 4 (04/12/2026), cùng giao dịch bù đó cũng trả lại các dòng giỏ đã gỡ để khách bấm thanh toán lại được; dòng khách tự thêm lại trong lúc chờ giữ số lượng mới. Kiểm thử ở [commercial-phase3.test.mjs](../../tests/integration/commercial-phase3.test.mjs).
- **Thông báo khiếu nại bán lẻ đầy đủ (`FR-DIS-02`):** `RetailDisputeService.submit()` ([retail-disputes.service.ts](../../apps/api/src/modules/retail/retail-disputes.service.ts)) gửi thông báo cho cả **Chủ nhà vườn** và **Điều phối viên** (`COORDINATOR_ROLES`); `verdict()` thông báo **Quản trị tài chính** (`FINANCE_ROLES`) kèm liên kết `/khieu-nai/ban-le/:id`.
- **Tổng quan khách mua `/khach-hang`:** `GET /api/my/buyer-dashboard` đọc yêu cầu có chào giá, đơn chờ đặt cọc hoặc kiểm nhận, đơn đang giao, vé sắp tới và đơn gần đây của đúng người mua. [Tổng quan mua hàng](../../apps/web/src/features/workspace/buyer-dashboard.tsx) xếp việc theo hạn và tải QR từ chi tiết vé của khách. Khoản chi trong tháng lấy theo giờ Việt Nam: giao dịch đã đối soát cộng tiền mặt của đơn COD đã giao xong, trừ các khoản hoàn (tính vào tháng của khoản đã trả). Khoản hoàn của tiền đến trễ hoặc sai số tiền không bị trừ vì chưa từng tính là đã chi.

## Cập nhật giỏ, thanh toán 3 bước và tổng quan khách mua (Việc 3)

- **Ảnh đại diện nhà vườn trong giỏ ([cart.service.ts](../../apps/api/src/modules/retail/cart.service.ts), [cart.tsx](../../apps/web/src/features/retail/cart.tsx)):** `GET /api/cart` bổ sung trường chỉ đọc `farmAvatar` để từng nhóm nhà vườn trong giỏ hiển thị ảnh đại diện trực tiếp.
- **Thanh toán 3 bước ([checkout.tsx](../../apps/web/src/features/retail/checkout.tsx), [checkout.module.css](../../apps/web/src/features/retail/checkout.module.css)):** Sử dụng `RETAIL_CHECKOUT_STEPS` kết hợp `<Stepper>` dẫn hướng ba bước địa chỉ nhận, khung giờ/phương thức và xác nhận thanh toán.
- **Tổng quan khách mua `/khach-hang` ([retail.service.ts](../../apps/api/src/modules/retail/retail.service.ts), [buyer-dashboard.tsx](../../apps/web/src/features/workspace/buyer-dashboard.tsx)):** `GET /api/my/buyer-dashboard` trả thêm trường chỉ đọc `latestWholesale` và `upcomingTours[].photo` (sắp xếp theo `visitDate ASC, startTime ASC, createdAt DESC, id DESC` để ổn định khi trùng suất) cho `RoleBanner`, `Stepper` đơn sỉ và thẻ vé `<Ticket>` kèm danh sách các vé sắp tới còn lại (kiểm chứng tích hợp tại [commercial-phase3.test.mjs](../../tests/integration/commercial-phase3.test.mjs) và [commercial-phase4.test.mjs](../../tests/integration/commercial-phase4.test.mjs)).

## Cập nhật giỏ, thanh toán 4 bước và điều kiện giao dịch nhà vườn

- **Điều kiện giao dịch của nhà vườn (BR-FARM-01):** [farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts) cung cấp `tradingFarmSql`, `isFarmTradingEligible` và `farmTradingIneligibleReason` kiểm tra nhà vườn đang hoạt động, hồ sơ công khai và đã duyệt tài khoản ngân hàng. [CatalogPublicService](../../apps/api/src/modules/catalog/catalog-public.service.ts) trả `canTransact`, `retailAvailable` trên danh sách/chi tiết sản phẩm (kèm `farmCanTransact` trên từng biến thể) và lọc bỏ nhà vườn chưa đủ điều kiện khi xem kênh mua lẻ/hộp mẫu. [CartService](../../apps/api/src/modules/retail/cart.service.ts) chặn thêm vào giỏ bằng `409 FARM_NOT_ELIGIBLE` nêu rõ tên nhà vườn; nếu nhà vườn mất điều kiện sau khi đã thêm, `GET /api/cart` gắn cờ `canTransact: false` kèm `unavailableReason`, loại khỏi `totalVnd` và `payableCount`. Khi đặt mua, [RetailService](../../apps/api/src/modules/retail/retail.service.ts) tự động bỏ qua và giữ lại các dòng chưa đủ điều kiện trong giỏ (trả `skippedFarms`), chỉ thanh toán cho các nhà vườn hợp lệ; nếu không còn nhà vườn hợp lệ nào thì trả `409 FARM_NOT_ELIGIBLE` nêu rõ tên từng nhà vườn.
- **Giao diện mua lẻ & giỏ hàng ([add-to-cart.tsx](../../apps/web/src/features/retail/add-to-cart.tsx), [cart.tsx](../../apps/web/src/features/retail/cart.tsx)):** Sản phẩm của nhà vườn chưa đủ điều kiện hiện ghi chú "Nhà vườn tạm chưa nhận đơn mua lẻ." thay cho nút thêm giỏ. Trong giỏ, nhóm chưa đủ điều kiện được đánh dấu bằng nhãn cảnh báo, nêu lý do và có nút **Bỏ sản phẩm của nhà vườn này**. Nút xóa từng dòng dùng biểu tượng thùng rác có tên truy cập đầy đủ, chuyển động mờ khi bỏ dòng (tôn trọng `prefers-reduced-motion`) và hiện toast kèm nút **Hoàn tác** để thêm lại đúng biến thể, lô và số lượng. Tóm tắt giỏ chỉ hiển thị tổng tiền hoa và tổng phí giao theo số nhà vườn đủ điều kiện, không lặp lại từng dòng "Giao từ …".
- **Thanh toán 4 bước & địa chỉ nội tuyến ([checkout.tsx](../../apps/web/src/features/retail/checkout.tsx), [payment-box.tsx](../../apps/web/src/features/retail/payment-box.tsx)):** `RETAIL_CHECKOUT_STEPS` gồm 4 bước **Giỏ hàng → Giao nhận → Thanh toán → Hoàn tất**; bước 4 chỉ hoàn tất khi COD được tạo hoặc khi thanh toán trực tuyến được xác nhận. Khi người mua chưa có địa chỉ đã lưu, biểu mẫu địa chỉ dùng chung ([address-form.tsx](../../apps/web/src/features/auth/address-form.tsx)) hiển thị trực tiếp trong thẻ **Địa chỉ giao hàng** với lựa chọn **Tỉnh / Thành phố → Phường / Xã**, ô địa chỉ chi tiết và tùy chọn ghim tọa độ trên bản đồ; lý do nút **Đặt mua** bị vô hiệu nằm ngay dưới nút. Thẻ phương thức thanh toán hiển thị logo vector cục bộ của từng phương thức (SePay, VietQR, VNPay, MoMo) và huy hiệu COD ([payment-logo.tsx](../../apps/web/src/features/payments/payment-logo.tsx)). Trên máy tính, khung tóm tắt dính theo cuộn và danh sách món cuộn bên trong nên nút **Quay lại giỏ hàng** không bị cắt; trên điện thoại, thanh dính đáy dẫn tới phần tóm tắt bằng nút **Kiểm tra N đơn** trước khi bấm **Đặt mua · `<tổng tiền>`** ngay trong bản tóm tắt. Sau khi đặt mua, mỗi nhà vườn hiện thành một thẻ tóm tắt đơn kèm ảnh, món, tổng tiền, trạng thái và nút **Xem đơn**, cùng phần hướng dẫn bước tiếp theo.
- **Kiểm chứng mới:** Unit test [farm-access.spec.ts](../../apps/api/src/modules/artisans/farm-access.spec.ts) và tích hợp [retail-availability-and-recreate.test.mjs](../../tests/integration/retail-availability-and-recreate.test.mjs) (chặn thêm vào giỏ kèm tên vườn, loại khỏi tổng giỏ, bỏ qua vườn không hợp lệ khi checkout, và tạo lại yêu cầu thanh toán khi hết hạn).

## Kiểm tra trước khi đặt và xử lý ngoại lệ

[Thanh toán](../../apps/web/src/features/retail/checkout.tsx) hiển thị số đơn tách theo vườn, tổng tiền, phương thức đã chọn và nút **Kiểm tra N đơn** khi người mua đang ở trên phần tóm tắt trên điện thoại. Bấm tên một vườn để đối chiếu tiền hoa và phí giao. Nếu mua từ nhiều vườn, chọn **Xem chi tiết từng món** để mở tất cả các nhóm cùng lúc. Giờ giao là đề nghị, ngày giao chờ vườn xác nhận. `GET /api/cart` trả `revision` từ các dòng, giá và phí. Trình duyệt gửi kèm `addressSnapshot` là chuỗi JSON của mảng tên người nhận, điện thoại, địa chỉ, phường và quận. Máy chủ khóa địa chỉ, giỏ, vườn và hàng, tính lại giá và kiểm tồn cộng dồn theo cả biến thể và lô. Nếu thay giá, sửa địa chỉ hoặc thêm hàng ở tab khác, `409 CHECKOUT_CHANGED` làm trang tải lại dữ liệu. Khách cần xem và bấm đặt lại. Chưa tạo đơn hoặc trừ tồn ở lần bị từ chối.

Sau năm lần sai mã, hoặc khi máy chủ đã đổi `TWO_FACTOR_KEY` nên không đọc được mã cũ, khách đã xác minh email mở lại đơn đang giao và chọn **Cấp lại mã bàn giao**. `POST /api/retail-orders/:id/reissue` cần phiên bản đơn và khóa chống lặp. [Dịch vụ](../../apps/api/src/modules/retail/retail.service.ts) kiểm tra chủ đơn, khóa dòng, đổi mã, tăng phiên bản và ghi người thực hiện. Vườn tải lại trước khi nhập mã mới. Ảnh đã gửi được giữ lại. Bản nháp khiếu nại chỉ hiện cho khách cho đến khi gửi.

Đơn hoàn tất hiển thị lối đặt sỉ theo từng dòng mẫu. `sample-rfq?line=<id dòng>` chỉ nhận dòng mẫu thuộc đơn của người gọi. Khi có nhiều mẫu phải chọn cụ thể. Xem [ca kiểm tra](../../tests/integration/commercial-phase3.test.mjs) cho giỏ, đơn, bàn giao và khiếu nại.

## Danh sách đơn lẻ cho Ban quản lý

`GET /api/admin/retail-orders?page&pageSize&status&q` dành cho `admin`, `super_admin`, `coordinator`, `finance_admin`. Trả `{ total, items: { id, code, farmName, buyerName, totalVnd, status, createdAt, version, expectedDeliveryEnd, overdue, canCancel } }`, mới nhất trước; điều phối và quản trị thấy nút **Hủy đơn** trên dòng có `canCancel`, `finance_admin` chỉ đọc; `q` khớp mã đơn, tên nhà vườn hoặc tên khách, không phân biệt dấu. `totalVnd` là chuỗi số đồng. Phản hồi không chứa địa chỉ, số điện thoại hay mã nhận hàng. Mã: [retail-admin.service.ts](../../apps/api/src/modules/retail/retail-admin.service.ts). Kiểm thử: [admin-overhaul.test.mjs](../../tests/integration/admin-overhaul.test.mjs).

## Danh sách đơn bán lẻ (23/12/2026)

Chi tiết hiện tại của hủy đơn và quá hẹn xem [Hủy đơn và hẹn giao](#hủy-đơn-và-hẹn-giao). `/don-mua` và `/quan-ly/don-ban-le` là bảng ([pages.tsx](../../apps/web/src/features/retail/pages.tsx)); khách mua có ảnh nhỏ, tên vườn và “Mua lại” ở đơn hoàn tất. Chip lọc theo trạng thái giữ nguyên.

## Địa chỉ ở bước thanh toán (cập nhật 27/12/2026)

Thêm hoặc sửa địa chỉ mở hộp thoại rộng (`Modal size="wide"`, dùng chung [AddressForm](../../apps/web/src/features/auth/address-form.tsx)) với ba khối tách biệt: thông tin người nhận, khu vực hành chính 2 cấp (**Tỉnh / Thành phố → Phường / Xã**, tải từ `new-vn-provinces`) kèm ô địa chỉ chi tiết, và bản đồ chọn tọa độ tùy chọn. `addressSnapshot` gửi kèm `POST /api/cart/checkout` tự mở rộng thêm `province`, `lat`, `lng` khi địa chỉ có các trường này ([address-format.ts](../../apps/web/src/features/auth/address-format.ts), [retail.service.ts](../../apps/api/src/modules/retail/retail.service.ts)) và giữ nguyên mảng 5 phần tử cho địa chỉ cũ. Thanh bốn bước chỉ ghi chữ cho bước đang ở.

## Bố cục trang (23/12/2026)

Chi tiết đơn: trạng thái, tổng tiền và mọi hành động ở cột phải; hoa trong đơn, địa chỉ giao và bàn giao ở cột chính. Riêng đơn chờ thanh toán (`pending_payment`) có yêu cầu thanh toán đưa khung **Thanh toán đơn hàng** lên đầu cột chính trước phần hoa trong đơn.

Danh sách đơn mua lẻ rút gọn mã kèm nút chép. Trang thanh toán: địa chỉ trải hết bề ngang, nút "Sửa" nằm trong ô đang chọn; phương thức là một cột.
