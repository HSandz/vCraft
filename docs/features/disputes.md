# Khiếu nại ba bên

## Trạng thái và phạm vi

Khiếu nại ba bên áp dụng với đơn sỉ có ký quỹ theo FR-DIS-01…04 và SM-07. Phản ánh cũ của đơn lịch sử vẫn hiển thị cho khách mua và BQL theo quy trình cũ.

## Mục đích và cách sử dụng

- Khách mở phần hàng đã giao trong chi tiết đơn trước hạn kiểm nhận 48 giờ, chọn lý do và yêu cầu xử lý, viết mô tả và tải 1–6 ảnh. Có thể mở lại bản nháp sau lần tải ảnh bị gián đoạn. Đơn đã kiểm nhận không mở được khiếu nại mới.
- Chủ nhà vườn mở `/quan-ly/khieu-nai` để xem hồ sơ và phản hồi trong 24 giờ. Có thể chấp nhận yêu cầu hoặc gửi văn bản kèm ảnh đối chứng. Nếu đã bật xác thực hai bước, chủ vườn cần xác thực phiên trước khi chấp nhận. Khi quyết toán thành công, hệ thống lưu nội dung chấp nhận vào `vendorResponse` cùng giao dịch với kết quả xử lý.
- Điều phối mở `/quan-tri/phan-anh/:id` để xem ảnh của hai bên, lịch giao và lịch sử xử lý, rồi quyết định hoàn toàn bộ, hoàn một phần, giao bù hoặc bác yêu cầu. Tài chính xác thực hai bước để ghi quyết toán theo quyết định.

## Luồng hoạt động đầu cuối

`draft → awaiting_vendor_response → under_mediation → resolved → closed`. Khi khách gửi bản nháp đủ ảnh, giao dịch chuyển phần hàng sang `disputed`, ghi bút toán đóng băng và báo vườn, điều phối. Chủ vườn chấp nhận có thể đi thẳng từ chờ phản hồi sang quyết toán. Khi có đối chứng hoặc quá 24 giờ, hệ thống chuyển sang hòa giải. Quyết toán hoàn tiền tách phần khách được hoàn và phần được giải ngân cho vườn sau phí. Với giao bù, quyết định tạo chuyến riêng. Cửa sổ kiểm nhận mở lại sau khi có PoD của chuyến đó.

### Hạn giao bù

Quyết toán phán quyết giao bù đặt `replacementDueAt` = 48 giờ sau đó; hạn hiện ở hồ sơ, danh sách khiếu nại và thẻ chuyến giao bù. Chuyến giao bù giao hỏng thì về chờ để giao lại trong hạn. Quá hạn mà chuyến chưa bàn giao, tác vụ nền hủy chuyến, mở lại hồ sơ `closed → under_mediation`, xóa phán quyết, đóng băng ký quỹ lại (khóa sổ `freeze:<id>:2`, khi quyết toán `unfreeze:<id>:2`) và báo khách, vườn, điều phối. Hồ sơ mở lại chỉ còn hoàn tiền hoặc bác; chọn giao bù trả `409 REPLACEMENT_NOT_ALLOWED` và giao diện ẩn lựa chọn này. Giao diện chỉ hiện “Hạn giao bù” khi hạn còn ở phía trước: quá hạn mà chưa giao thì hồ sơ đã mở lại, nên hạn đã qua nghĩa là giao xong.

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

Danh sách dùng bảng có mã đơn, nhà vườn, vấn đề và trạng thái. Mã đơn mở hồ sơ theo vai trò hiện tại. Khi chưa có hồ sơ, trang chỉ dẫn tạo khiếu nại từ phần hàng cần kiểm nhận. Các hồ sơ và quyền xem tiếp tục đến từ API hiện có. [Giao diện khiếu nại](../../apps/web/src/features/disputes/pages.tsx).

### Chi tiết khiếu nại đơn sỉ

Dải trạng thái lấy hạn `vendorResponseDueAt` từ `GET /api/disputes/:id` và đếm ngược khi hồ sơ đang chờ nhà vườn phản hồi. Nút chính đưa khách mua đến phần gửi bản nháp, nhà vườn đến phần phản hồi, điều phối đến phần ra quyết định, hoặc tài chính đến phần quyết toán tùy vào bước của hồ sơ. Nội dung hồ sơ chia thành các khối có tiêu đề ([claim-sections.tsx](../../apps/web/src/features/disputes/claim-sections.tsx), dùng chung với khiếu nại bán lẻ): **Nội dung khiếu nại** (nút hội thoại và liên kết xem đơn nằm ở đầu khối; lý do, hướng xử lý và số tiền đề nghị là các dữ kiện `FactList`; mô tả của khách là đoạn trích có nhãn), **Ảnh minh chứng** (nhóm “Khách mua gửi” và “Nhà vườn đối chứng” riêng), **Phản hồi của nhà vườn** và **Quyết định** (quyết định, hoàn tiền, ghi chú). Khối chưa có dữ liệu thì ẩn. Ảnh minh chứng mở trong khung xem ảnh, phần lịch sử đọc từ API và hiện trạng thái, thời điểm cùng lý do nếu có. Khi gửi biểu mẫu, máy chủ tiếp tục kiểm tra quyền và phiên bản hồ sơ trước khi lưu.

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

Màn chi tiết khiếu nại bán lẻ dùng cùng các khối đọc với đơn sỉ ([retail/disputes.tsx](../../apps/web/src/features/retail/disputes.tsx)); biểu mẫu gửi, phản hồi, quyết định và quyết toán nằm trong khối “Xử lý hồ sơ” riêng bên dưới. Hồ sơ bán lẻ dùng cùng bảng `disputes` với khóa ngoại riêng đến đơn lẻ và dùng đường dẫn `/khieu-nai/ban-le/:id`. Khiếu nại lẻ hỗ trợ hoàn toàn bộ, hoàn một phần và bác yêu cầu. Luồng giao bù của đơn sỉ vẫn nằm ở nhánh hậu cần sỉ.

## Truy cập dữ liệu bằng entity (19/12/2026)

`disputes.service.ts` không còn SQL thô. Khung nhìn khiếu nại nối `Dispute`, `Allocation`, `Order`, `QuotationRequest` và `ArtisanProfile` bằng query builder (hàm `loadViews`); `subtotalVnd` tính bằng `allocationSubtotal` ở TypeScript thay cho `COALESCE(...)::text`. Cập nhật trạng thái dùng `manager.update` với `version: () => 'version + 1'`; hàng chờ quét quá hạn dùng `find` có `order` và `take`. Khóa yêu cầu gốc qua `payments.withOrder` giữ nguyên.

## Nút phụ và thông báo trên luồng khiếu nại (20/12/2026)

- Trong [pages.tsx](../../apps/web/src/features/disputes/pages.tsx), gửi khiếu nại báo kết quả bằng toast (`notify.success`); các liên kết `Mở bản nháp` và `Xem đơn hàng` dùng `ActionLink tone="quiet"`.

## Khiếu nại trên bảng việc BQL (22/12/2026)

[Bảng việc BQL](orders.md#bang-viec-bql) đưa khiếu nại `under_mediation` cho điều phối và `resolved` cho tài chính, tách đơn sỉ và đơn lẻ. Bảng chỉ đọc; quyền và thao tác hòa giải, quyết toán không đổi.

## Bố cục trang khiếu nại (23/12/2026)

Trang chi tiết dùng hai cột: nội dung, minh chứng và giao bù ở cột chính; trạng thái, quyết định và lịch sử ở cột phải. Nút "Gửi khiếu nại trong thời hạn kiểm nhận" mở biểu mẫu trong `Drawer` rộng ([pages.tsx](../../apps/web/src/features/disputes/pages.tsx)). API và quyền không đổi.
