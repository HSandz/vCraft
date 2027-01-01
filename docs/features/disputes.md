# Khiếu nại ba bên

## Trạng thái và phạm vi

Khiếu nại ba bên áp dụng với đơn sỉ có ký quỹ theo FR-DIS-01…04 và SM-07. Phản ánh cũ của đơn lịch sử vẫn hiển thị cho khách mua và BQL theo quy trình cũ.

## Kiểm nhận và mức hoàn khi giao thiếu

Mỗi phần hàng đã giao có hạn kiểm nhận riêng. Từ trang đơn hoặc thông báo, mở đúng hồ sơ để xem yêu cầu và nhắn tin trong ngữ cảnh giao dịch đó (neo `#phan-` dẫn về đúng phần hàng trên đơn). Khiếu nại sỉ của vườn dành cho chủ vườn; nhân viên vườn chỉ thấy hạn và lời nhắc báo chủ vườn trên phần việc và bị từ chối khi mở hồ sơ (403). Với đơn lẻ, nhân viên cũng thấy hạn và lời nhắc báo chủ vườn, chỉ chủ vườn phản hồi.

[Dịch vụ khiếu nại](../../apps/api/src/modules/disputes/disputes.service.ts) dùng chi tiết đã giao và đơn giá hợp đồng để trả `shortRefundVnd`. [Quyết toán](../../apps/api/src/modules/orders/fulfillment.service.ts) lấy mức cao hơn giữa khoản hoàn theo quyết định và giá trị hàng chưa giao. Ví dụ đã thiếu 5 chậu giá 20.000đ thì bác yêu cầu bồi thường vẫn phải hoàn 100.000đ. Nếu lịch sử nhiều dòng không đủ dữ kiện để tính, máy chủ chặn quyết định, chấp nhận và quyết toán giao bù với mã `DELIVERY_ITEMS_REQUIRED` (không ghi đè sổ cũ, cần đối chiếu riêng); [giao diện khiếu nại](../../apps/web/src/features/disputes/pages.tsx) tránh ép kiểu số lớn từ giá trị rỗng, hiển thị cảnh báo, khóa nút chấp nhận yêu cầu khi chưa đủ dữ kiện nhưng vẫn cho chủ vườn gửi đối chứng. Khi chủ vườn bật xác thực hai bước và bấm chấp nhận yêu cầu, bước xác thực hiển thị ngay trên biểu mẫu mà không tự gửi lại yêu cầu cũ. Xem [đối chiếu chuyến](logistics.md#đối-chiếu-chuyến-và-chốt-giao-thiếu) và [kiểm thử giao thiếu, giao bù](../../tests/integration/wholesale-recovery.test.mjs).

## Mục đích và cách sử dụng

- Khách mở phần hàng đã giao trong chi tiết đơn trước hạn kiểm nhận 48 giờ, chọn lý do và yêu cầu xử lý, viết mô tả và tải 1–6 ảnh. Có thể mở lại bản nháp sau lần tải ảnh bị gián đoạn. Đơn đã kiểm nhận không mở được khiếu nại mới.
- Chủ nhà vườn mở `/quan-ly/khieu-nai` để xem hồ sơ và phản hồi trong 24 giờ. Có thể chấp nhận yêu cầu hoặc gửi văn bản kèm ảnh đối chứng. Nếu đã bật xác thực hai bước, chủ vườn cần xác thực phiên trước khi chấp nhận. Khi quyết toán thành công, hệ thống lưu nội dung chấp nhận vào `vendorResponse` cùng giao dịch với kết quả xử lý.
- Điều phối mở `/quan-tri/phan-anh/:id` để xem ảnh của hai bên, lịch giao và lịch sử xử lý, rồi quyết định hoàn toàn bộ, hoàn một phần, giao bù hoặc bác yêu cầu. Tài chính xác thực hai bước để ghi quyết toán theo quyết định.

## Luồng hoạt động đầu cuối

`draft → awaiting_vendor_response → under_mediation → resolved → closed`. Khi khách gửi bản nháp đủ ảnh, giao dịch chuyển phần hàng sang `disputed`, ghi bút toán đóng băng và báo vườn, điều phối. Chủ vườn chấp nhận có thể đi thẳng từ chờ phản hồi sang quyết toán. Khi có đối chứng hoặc quá 24 giờ, hệ thống chuyển sang hòa giải. Quyết toán hoàn tiền tách phần khách được hoàn và phần được giải ngân cho vườn sau phí. Với giao bù, quyết định tạo chuyến riêng. Cửa sổ kiểm nhận mở lại sau khi có PoD của chuyến đó.

Khi [hồ sơ sỉ được quyết toán](../../apps/api/src/modules/disputes/disputes.service.ts), mỗi bên nhận [liên kết đến chính hồ sơ](notifications.md#mở-đúng-giao-dịch-từ-chuông-và-danh-sách) trong kênh tương ứng. Từ tài khoản khách và chủ vườn, mở chuông và kiểm tra cả hai thấy cùng kết quả, đúng quyền phản hồi của mình.

### Hạn giao bù

Quyết toán phán quyết giao bù đặt `replacementDueAt` = 48 giờ sau đó; hạn hiện ở hồ sơ, danh sách khiếu nại và thẻ chuyến giao bù. Chuyến giao bù giao hỏng thì về chờ để giao lại trong hạn. Quá hạn mà chuyến chưa bàn giao, tác vụ nền hủy chuyến, mở lại hồ sơ `closed → under_mediation`, xóa phán quyết, đóng băng ký quỹ lại (khóa sổ `freeze:<id>:2`, khi quyết toán `unfreeze:<id>:2`) và báo khách, vườn, điều phối. Hồ sơ mở lại chỉ còn hoàn tiền hoặc bác; chọn giao bù trả `409 REPLACEMENT_NOT_ALLOWED` và giao diện ẩn lựa chọn này. Khi chuyến còn mở, bên giao cần xem hạn trên chính chuyến. Từ thời điểm hết hạn, [kiểm tra điều kiện giao](../../apps/api/src/modules/orders/delivery-readiness.ts) chặn xuất và xác nhận bàn giao với `409 REPLACEMENT_EXPIRED`, kể cả trước lượt xử lý nền kế tiếp. Nếu lô gốc bị thu hồi trong thời hạn, cả hai thao tác trả `409 BATCH_REVOKED`. Khôi phục lô không gia hạn phán quyết.

Phần đã [chốt giao thiếu](logistics.md) luôn được hoàn ít nhất tiền của số chưa giao (`shortRefundVnd` trong phản hồi khiếu nại), kể cả khi bác hồ sơ.

Lý do `never_arrived` hiển thị là “Hệ thống ghi đã giao nhưng tôi không nhận được hàng”.

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Khiếu nại: không khiếu nại nhà vườn của mình ([disputes.service.ts](../../apps/api/src/modules/disputes/disputes.service.ts) cho đơn sỉ, [retail-disputes.service.ts](../../apps/api/src/modules/retail/retail-disputes.service.ts) cho đơn lẻ).

## Frontend

Lớp dữ liệu và lỗi theo trường: khiếu nại sỉ gọi API qua [disputes/api.ts](../../apps/web/src/features/disputes/api.ts) (`createDispute`, `submitDispute`, `respondToDispute`, `issueDisputeVerdict`), khiếu nại bán lẻ qua [retail/api.ts](../../apps/web/src/features/retail/api.ts); ảnh minh chứng dùng `uploadEvidence` ở [workspace/api.ts](../../apps/web/src/features/workspace/api.ts). Mọi ô của các form mở, phản hồi và quyết định đều nhận lỗi 422 theo trường. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

[Chi tiết khiếu nại theo phần hàng](../../apps/web/src/features/disputes/pages.tsx) cho biết bên xử lý tiếp theo dựa trên trạng thái, hạn phản hồi khi đang chờ vườn và lối tắt đến ảnh của hai bên. Khi hồ sơ đóng, trang không yêu cầu xử lý tiếp. Quyền phản hồi, hòa giải và quyết toán vẫn theo vai trò.

[Màn hình khiếu nại](../../apps/web/src/features/disputes/pages.tsx) dùng chung trạng thái theo quyền ở danh sách của khách, nhà vườn và BQL. Ảnh riêng tư được tải trước khi gửi bản nháp hoặc đối chứng. Trang đơn chỉ hiện thao tác khi phần hàng còn ở bước kiểm nhận. Tài chính thấy quyết định và thao tác quyết toán.

### Danh sách khiếu nại theo phần hàng

[Hàng chờ sỉ và lẻ](../../apps/web/src/features/disputes/claim-queue.tsx) hiển thị 15 hồ sơ mỗi trang, đưa hồ sơ đến lượt người xem lên trước và cho lọc riêng. Khách thấy bản nháp cần gửi. Vườn thấy hồ sơ chờ phản hồi hoặc cần giao bù. Điều phối thấy việc cần quyết định, tài chính thấy việc cần quyết toán. [Thứ tự ưu tiên](../../apps/web/src/features/disputes/claim-priority.ts) dùng hạn đang áp dụng hoặc thời điểm tạo, tránh dùng hạn phản hồi của vòng đã kết thúc.

Thành viên có thể vừa mua vừa bán. `GET /api/disputes` và `GET /api/retail-disputes` nhận `as=buyer` hoặc `as=farm` để thu hẹp danh sách sau kiểm quyền, trước giới hạn 100 hồ sơ mới nhất. Các số đếm trong bộ lọc tính trên danh sách trả về. Bỏ tham số vẫn xem được tập hợp mà tài khoản có quyền đọc. Giá trị khác bị từ chối với 422. Chỉ người lập thấy bản nháp. Phía bán sỉ yêu cầu chủ vườn đang hoạt động. [Đơn lẻ](retail.md) cho nhân viên vườn đang hoạt động xem hồ sơ đã gửi nhưng chỉ chủ vườn được phản hồi.

### Chi tiết khiếu nại đơn sỉ

Dải trạng thái lấy hạn `vendorResponseDueAt` từ `GET /api/disputes/:id` và đếm ngược khi hồ sơ đang chờ nhà vườn phản hồi. Liên kết phụ đưa người đang xử lý đến đúng biểu mẫu gửi bản nháp, phản hồi, quyết định hoặc quyết toán. Chỉ nút trong biểu mẫu mới thực hiện thao tác.

[Các khối đọc hồ sơ](../../apps/web/src/features/disputes/claim-sections.tsx) dùng chung cho đơn sỉ và bán lẻ. **Nội dung khiếu nại** đặt lý do, hướng xử lý và số tiền đề nghị cạnh mô tả của khách. Từ đây có thể mở hội thoại khi có quyền và xem đơn sỉ. **Ảnh minh chứng** tách ảnh khách gửi và ảnh vườn đối chứng, bấm ảnh để xem lớn. **Phản hồi của nhà vườn** và **Quyết định** hiện khi có dữ liệu. Lịch sử lấy trạng thái, thời điểm và lý do từ API. Khi gửi biểu mẫu, máy chủ kiểm tra quyền và phiên bản hồ sơ trước khi lưu.

Chi tiết giao bù dùng `replacementStatus` của chuyến thực. Chỉ nhắc hạn khi chuyến ở `planned` hoặc `in_transit`. Khi đã giao, hồ sơ hiển thị kết quả thay cho lời nhắc quá hạn. Nút ở bản nháp dẫn đến mục bổ sung ảnh và gửi, không tự gửi khi bấm liên kết.

## Backend

[DisputesService](../../apps/api/src/modules/disputes/disputes.service.ts) kiểm tra quyền theo người mua, nhà vườn sở hữu hoặc vai trò BQL. Các API ghi nhận `version` của hồ sơ và trả `409` cùng trạng thái mới khi xung đột.

| API                                                                                               | Quyền                                                                 |
| ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `POST /api/orders/:orderId/allocations/:allocationId/disputes` và `POST /api/disputes/:id/submit` | Khách mua tạo bản nháp và gửi sau khi đính kèm ảnh.                   |
| `POST /api/disputes/:id/respond`                                                                  | Chủ nhà vườn phản hồi khi còn hạn.                                    |
| `POST /api/disputes/:id/verdict`                                                                  | Điều phối hoặc quản trị hệ thống ra quyết định.                       |
| `POST /api/disputes/:id/settle`                                                                   | Tài chính hoặc quản trị hệ thống có xác thực hai bước ghi quyết toán. |
| `GET /api/disputes`, `GET /api/disputes/:id`                                                      | Các bên truy cập hồ sơ thuộc quyền.                                   |

## Dữ liệu và ràng buộc

Trạng thái phần hàng, khiếu nại, bút toán ký quỹ, lịch sử và thông báo ghi trong cùng giao dịch dưới khóa của yêu cầu báo giá. Mỗi phần có tối đa một hồ sơ chưa đóng. Ảnh của từng bên không sửa được sau khi gửi. Khiếu nại đã gửi ngăn tác vụ xác nhận tự động. Sau khi quyết toán, tiền hoàn được lưu dưới dạng bản ghi chờ chi qua ngân hàng. Cột `disputes.replacementDueAt` thêm ở migration `1796200100000-wholesale-recovery`.

## Cách kiểm tra và kết quả

Hạn giao bù và phần giao thiếu được kiểm ở [wholesale-recovery.test.mjs](../../tests/integration/wholesale-recovery.test.mjs). [Bộ ca tích hợp](../../tests/integration/commercial-phase2.test.mjs) kiểm tra quyền đọc ảnh, ảnh bắt buộc, đối chứng hoặc quá hạn SLA, đóng băng sau 48 giờ và quyết toán 10.000.000 đồng với hoàn tiền 3.000.000 đồng. Nhà vườn nhận 6.790.000 đồng, phí nền tảng 210.000 đồng. [Playwright Phase 2](../../tests/e2e/commercial-phase2.spec.ts) kiểm tra khách gửi ảnh, vườn phản hồi, điều phối ra quyết định và tài chính thực hiện.

## Khiếu nại đơn bán lẻ

Trong 24 giờ kiểm nhận, khách tạo hồ sơ từ [chi tiết đơn bán lẻ](retail.md) và tải ảnh riêng tư. Khi gửi hồ sơ, API khóa đơn, đóng băng ký quỹ và chuyển sang đang xử lý khiếu nại. Nhà vườn chấp nhận hoặc gửi ảnh đối chứng trong 24 giờ. Hồ sơ có đối chứng hoặc quá hạn đi đến điều phối để hòa giải, sau đó tài chính xác thực hai bước để quyết toán. Kết quả hoàn toàn bộ hoặc hoàn một phần được ghi vào sổ tiền và hàng chờ đối soát.

Từ [hồ sơ bán lẻ](../../apps/web/src/features/retail/disputes.tsx), khách mở `/khieu-nai/ban-le/:id`, nhà vườn mở `/quan-ly/khieu-nai/ban-le/:id`. Một liên kết cũ từ thông báo được điều hướng theo quan hệ thực của tài khoản với đơn sau khi API cho phép đọc. Nhân viên vườn chỉ đọc. Biểu mẫu trong **Xử lý hồ sơ** dành cho bên có quyền ở bước hiện tại. Khiếu nại lẻ có thể hoàn toàn bộ, hoàn một phần hoặc bác yêu cầu. Cả hai luồng dùng bảng `disputes` với khóa ngoại riêng đến đơn lẻ. Chỉ đơn sỉ có giao bù.

Chủ vườn đã bật xác thực hai bước cần phiên còn hiệu lực khi **Chấp nhận hoàn tiền**. **Gửi đối chứng** cần ảnh và không yêu cầu bước xác thực này. [Dịch vụ bán lẻ](../../apps/api/src/modules/retail/retail-disputes.service.ts) kiểm tra lại trong giao dịch. Nếu máy chủ trả `403 TWO_FACTOR_REQUIRED`, trang giữ nội dung, cập nhật phiên và cho xác thực ngay tại chỗ. Sau đó chủ vườn kiểm tra lại và bấm **Gửi phản hồi**. Trang không tự gửi lại. Tài chính xác thực khi quyết toán. [Kiểm thử khôi phục phiên](../../tests/e2e/factor-recovery.spec.ts) dùng hồ sơ mẫu và mô phỏng phiên hết hạn để kiểm tra số lần gửi.

## Truy cập dữ liệu bằng entity (19/12/2026)

`disputes.service.ts` không còn SQL thô. Khung nhìn khiếu nại nối `Dispute`, `Allocation`, `Order`, `QuotationRequest` và `ArtisanProfile` bằng query builder (hàm `loadViews`); `subtotalVnd` tính bằng `allocationSubtotal` ở TypeScript thay cho `COALESCE(...)::text`. Cập nhật trạng thái dùng `manager.update` với `version: () => 'version + 1'`; hàng chờ quét quá hạn dùng `find` có `order` và `take`. Khóa yêu cầu gốc qua `payments.withOrder` giữ nguyên.

## Nút phụ và thông báo trên luồng khiếu nại (20/12/2026)

- Trong [pages.tsx](../../apps/web/src/features/disputes/pages.tsx), gửi khiếu nại báo kết quả bằng thông báo ngắn. **Mở bản nháp** nằm cạnh nút gửi. **Xem đơn hàng** là liên kết phụ trong nội dung hồ sơ sỉ.

## Khiếu nại trên bảng việc BQL (22/12/2026)

[Bảng việc BQL](orders.md#bang-viec-bql) đưa khiếu nại `under_mediation` cho điều phối và `resolved` cho tài chính, tách đơn sỉ và đơn lẻ. Bảng chỉ đọc; quyền và thao tác hòa giải, quyết toán không đổi.

## Bố cục trang khiếu nại (23/12/2026)

Trên máy tính, nội dung, minh chứng và giao bù ở cột chính. Trạng thái, quyết định và lịch sử ở cột phải. Khi còn một cột, trạng thái và quyết định đứng trước nội dung. Lịch sử nằm sau biểu mẫu. Ở bản nháp và bước chờ vườn phản hồi, bấm **Thông tin đơn** hoặc dùng Enter hay phím cách để xem các bên, mã đầy đủ, ngày lập và giá trị. Hạn phản hồi luôn hiện. Với hồ sơ đã có quyết định hoặc đang giao bù, các dữ kiện vẫn mở. Nút **Gửi khiếu nại trong thời hạn kiểm nhận** mở biểu mẫu trong [ngăn bên của trang đơn sỉ](../../apps/web/src/features/disputes/pages.tsx).
