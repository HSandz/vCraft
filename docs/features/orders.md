# Điều phối đơn và tiến độ sản xuất

## Trạng thái và phạm vi

**Backend và màn hình đơn cho khách mua, nhà vườn và BQL đã triển khai** (ORD-01, OVR-02; [SRS](../srs.md)). Hỗ trợ chấp nhận trực tiếp/phương án, đơn nhiều hộ, tiến độ, giao hàng, xác nhận nhận và hủy có lý do. **Vòng 9** thêm phản ánh của khách mua gửi BQL (QT-PB-17, [mục dưới](#phan-anh)) và điều phối lại số lượng giữa các nhà vườn sau khi khách đã chấp nhận (QT-PB-18, QĐ-18, [mục dưới](#dieu-phoi-lai)).

## Cách sử dụng và luồng dữ liệu hiện tại

Khách nhờ BQL điều phối yêu cầu 5.000 cành có ba chào giá. BQL gọi API gợi ý rồi lưu phương án 2.000 + 2.500 + 500. Sửa phương án bắt buộc `version`; thiếu/cũ trả `409 PLAN_CHANGED`. Khách chỉ xem được phương án có `sentAt`, kể cả sau khi phương án bị thay thế: nháp chưa từng gửi luôn kín. Chấp nhận chạy dưới khóa yêu cầu, tạo đơn và các phần phân bổ cùng giao dịch. Nhà vườn bắt đầu/giao phần của mình; backend tổng hợp trạng thái. API danh sách và chi tiết không trả tổng giá trị đơn cho nhà vườn, số lượng, số phần và bộ lọc trễ hạn trong danh sách chỉ tính phần của họ.

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Điều phối: khi lập phương án cung ứng và gợi ý chuyển phân bổ, nhà vườn của chính khách mua bị loại khỏi ứng viên (`requesterFarmIds` trong [own-farm.ts](../../apps/api/src/modules/orders/own-farm.ts), dùng ở [supply-plan.service.ts](../../apps/api/src/modules/orders/supply-plan.service.ts) và [reallocations.service.ts](../../apps/api/src/modules/orders/reallocations.service.ts)); chuyển phần việc sang nhà vườn của khách mua bị 403 `OWN_FARM`. Tính trong SQL (không phụ thuộc yêu cầu HTTP) để tác vụ nền cũng áp dụng. Ngoài ra `GET /api/orders?as=farm` cho một thành viên có nhà vườn xem đơn theo góc nhìn nhà vườn (mặc định là góc nhìn người mua), vì cùng một tài khoản có thể là cả hai phía.

## Frontend

Lớp dữ liệu và lỗi theo trường: ghi tiến độ/giao hàng và liên kết lô của phần việc gọi qua [orders/api.ts](../../apps/web/src/features/orders/api.ts) (`submitAllocationUpdate`, `linkAllocationBatches`); lỗi 422 hiện cạnh ô, riêng `batchIds`/`items` hiện dưới danh sách lô. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

[Danh sách và chi tiết đơn](../../apps/web/src/features/orders/pages.tsx) lấy dữ liệu từ `GET /api/orders` và `GET /api/orders/:id`. Mỗi phần hiện số lượng, ngày giao, trạng thái, lý do thiếu hoặc hủy, liên hệ và liên kết lô khi có. Khách xác nhận đã nhận từng phần qua API sau khi nhà vườn giao. Nút khóa khi gửi và dữ liệu được tải lại khi lưu hoặc gặp 409.

[Phần việc nhà vườn](../../apps/web/src/features/orders/artisan.tsx) dùng từ cùng API đọc đơn, chỉ hiện phần do backend cấp cho hộ. Sau khi bắt đầu, hộ ghi tiến độ, liên kết lô đã công bố hoặc ghi số lượng thực giao và ngày giao. KB-04 đã chạy qua giao hàng và xác nhận nhận hàng trên Chromium.

BQL dùng chung [danh sách và chi tiết đơn](../../apps/web/src/features/orders/pages.tsx) với quyền quản lý. Bộ lọc trạng thái và trễ hạn gửi sang API. Khi hủy đơn hoặc phần đang làm, lý do được gửi vào lệnh tương ứng; máy chủ tính lại trạng thái và phần thiếu.

Sau rà soát vòng 6, các thao tác không hoàn tác ở màn đơn đều hỏi xác nhận có nêu hệ quả (QT-CH-06) trước khi gọi API: nhà vườn ghi nhận đã giao ([artisan.tsx](../../apps/web/src/features/orders/artisan.tsx), hộp thoại đọc lại là phần việc chuyển sang Đã giao và khách được báo), khách xác nhận đã nhận, BQL hủy đơn và hủy phần phân bổ (lý do vẫn bắt buộc trong form). Hộp thoại mở với tiêu điểm ở “Quay lại”; xem cơ chế ở [quotations](quotations.md#sửa-sau-rà-soát-vòng-6-qt-ch-06-nt-tec-03-3-4). E2E KB-03/04 đi qua các hộp thoại này. Ngày hiển thị theo `dd/mm/yyyy`.

**Vòng 7.** “Lưu liên kết lô” không còn khóa khi chọn quá 20 lô: nút chỉ khóa lúc đang gọi API; bấm khi vượt giới hạn hiện lỗi “Chỉ liên kết tối đa 20 lô… Bỏ chọn bớt n lô” (tiêu điểm chuyển tới thông báo) và không gọi API. Phần này **chưa có E2E** (cần nhà vườn có hơn 20 lô đã công bố và một phần việc đang làm; bộ demo không có); chỉ kiểm bằng typecheck và đọc mã. Tổng quan nhà vườn thêm bảng “Việc cần làm” từ `GET /api/my/work` (bên dưới).

### Bước tiếp theo trên chi tiết đơn sỉ

[Dải trạng thái](../../apps/web/src/features/orders/pages.tsx) đặt hạn đặt cọc hoặc kiểm nhận ngay dưới tiêu đề. Khi đến lượt khách, nút chính dẫn tới bảng thanh toán hoặc mở xác nhận nhận đủ cho phần giao tương ứng. Khách kiểm nhận nhiều phần từ danh sách các phần giao. Các chứng từ xuất hiện theo từng dòng có biểu tượng tệp. Có thể mở ảnh bàn giao cỡ lớn ngay trên trang.

API chi tiết đơn và các lệnh đặt cọc, xác nhận nhận đủ vẫn kiểm tra vai trò, chủ sở hữu và trạng thái. Sau khi lệnh thành công, giao diện tải lại đơn và các khoản thanh toán liên quan để hiển thị bước tiếp theo.

### Danh sách giám sát và phản ánh của BQL

[Bảng đơn sỉ quản trị](../../apps/web/src/features/orders/pages.tsx) hiển thị mã, số lượng, số phần đã giao, ngày cần giao và trạng thái. Dòng trễ hạn dùng dấu hiệu nổi bật. Bộ lọc và thứ tự đến từ API đơn hàng. [Bảng phản ánh](../../apps/web/src/features/orders/complaints.tsx) liên kết sang đơn và giữ nội dung, lịch sử phản hồi cùng thao tác đóng trong từng dòng. Khi gửi phản hồi, API kiểm tra vai trò, phiên bản và trạng thái phản ánh rồi ghi lịch sử và thông báo cho khách.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/admin/quotation-requests/:id/plan-suggestion`, `POST …/plans`, `PUT /api/admin/plans/:id`, `POST …/plans/:id/send` | BQL | Chỉ khi khách đã nhờ điều phối (QT-PB-01) |
| `GET /api/quotation-requests/:id/plans`, `POST /api/plans/:id/reject` | khách mua (của mình, không thấy nháp) / BQL | |
| `POST /api/quotation-requests/:id/accept-bid|accept-plan` | khách mua, của mình | 409 kèm dữ liệu hiện tại khi lệch |
| `GET /api/my/work` | nhà vườn Hoạt động | **Mới (vòng 7), chỉ đọc.** Việc cần làm của chính nhà vườn: yêu cầu chờ chào giá, phần việc chờ bắt đầu/đang làm, lô nháp. Xem dưới bảng |
| `GET /api/orders[?status=&late=1]`, `GET /api/orders/:id` | khách mua/nhà vườn/BQL theo phạm vi | Nhà vườn chỉ nhận phần của mình, không có đơn giá/số lượng của hộ khác, không có tổng giá trị |
| `POST /api/allocations/:id/start|progress|deliver`, `PUT …/batches` | nhà vườn, phần của mình | |
| `POST /api/allocations/:id/confirm-received` | khách mua | Không chặn Delivered |
| `POST /api/admin/orders/:id/cancel`, `POST /api/admin/allocations/:id/cancel` | BQL | Lý do bắt buộc |

**`GET /api/my/work` (vòng 7).** Phục vụ bảng “Việc cần làm” ở [tổng quan nhà vườn](../../apps/web/src/features/workspace/artisan-todo.tsx) bằng một lần gọi, thay vì nhiều lần: các endpoint có sẵn không đủ vì danh sách yêu cầu nhận được chỉ lọc một trạng thái mỗi lần, cố định 20 mục mỗi trang và không biết “chưa có chào giá còn hiệu lực”, còn phần việc chỉ lấy được bằng một lần gọi chi tiết cho từng đơn. Trả `{ today, awaitingBid, allocations, reallocations, draftBatches }` (nhóm `reallocations` thêm ở vòng 9, xem [điều phối lại](#dieu-phoi-lai)), mỗi nhóm là `{ total, items }` với tối đa 5 mục gần hạn nhất (`OrdersService.artisanWork`, [orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts)):

| Nhóm | Điều kiện | Sắp theo |
| --- | --- | --- |
| `awaitingBid` | được mời và chưa từ chối; yêu cầu Đã gửi hoặc Nhà vườn chào giá; còn nhận chào giá (chưa đóng sớm, chưa quá hạn); không có chào giá `submitted` của chính nhà vườn (rút chào giá thì quay lại danh sách) | hạn nhận chào giá |
| `allocations` | phần việc của nhà vườn ở trạng thái chờ bắt đầu hoặc đang sản xuất; kèm `late` theo ngày Việt Nam | ngày giao cam kết |
| `draftBatches` | lô nháp của nhà vườn | mới tạo nhất trước |

Quyền và chủ sở hữu: chỉ `@Roles('artisan')` (đã Hoạt động); hồ sơ lấy từ tài khoản đang đăng nhập, **không nhận tham số định danh**, nên không xem được việc của người khác. Kiểm thử tích hợp [artisan-work.test.mjs](../../tests/integration/artisan-work.test.mjs): 401/403 cho người chưa đăng nhập, khách mua và BQL; từng điều kiện ở bảng trên; nhà vườn khác không thấy mục của nhau (lô nháp, phần việc, yêu cầu chỉ định); bắt đầu và giao phần việc đổi kết quả.

[plan-rules.ts](../../apps/api/src/modules/orders/plan-rules.ts) là các hàm thuần gợi ý và kiểm tra dòng phương án, nhãn trễ hạn, đồng thời ủy quyền tổng hợp trạng thái đơn sang [fulfillment.ts](../../apps/api/src/modules/orders/fulfillment.ts). [valuation.ts](../../apps/api/src/modules/orders/valuation.ts) tập trung toàn bộ phép tính định giá tiền đồng nguyên (thành tiền từng dòng, tổng giá trị phương án/đơn, đơn giá bình quân, chênh lệch điều phối lại, cộng dồn an toàn) và bộ chuyển đổi cột `bigint` (`vndBigInt`) bảo đảm các đơn giá trị lớn (như 30.000 bó × 80.000 đ = 2.400.000.000 đ, vượt ngưỡng integer 32 bit 2.147.483.647) được tính và lưu chính xác qua cả chấp nhận trực tiếp, chấp nhận phương án và điều phối lại. [orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts) chạy mọi lệnh ghi dưới `RequestLocker` ([quotations](quotations.md)) và đọc lại phần phân bổ ngay trong khóa, nên ghi nhận giao hai lần đồng thời chỉ một lần có hiệu lực (TC-10). `OrdersModule` phụ thuộc `QuotationsModule` một chiều để tránh vòng phụ thuộc: các lệnh chấp nhận sống ở `orders` vì chúng tạo đơn.

### Kết quả giao đơn hàng dùng chung ([fulfillment.ts](../../apps/api/src/modules/orders/fulfillment.ts))

Chi tiết đơn (`GET /api/orders/:id`) và thông báo kết thúc đơn (`order.delivered` từ `RequestLocker.resyncOrder`) dùng chung hàm thuần `summarizeOrderFulfillment` và `buildDeliveredNotification`:

- **Trạng thái (QT-PB-11, QĐ-21):** đơn chuyển sang `delivered` khi có ít nhất một phần phân bổ chưa bị hủy và mọi phần chưa bị hủy đều ở trạng thái `delivered`; không lùi từ `in_production` về `accepted`.
- **Lượng đã giao và lượng thiếu (QT-PB-12):** `deliveredQty` cộng lượng thực giao các phần đã giao; `missingQty = cancelledQty + shortfallQty` (phần hủy do điều phối lại toàn bộ có `quantity = 0` nên không tính là thiếu).
- **Thông báo nhất quán:** chỉ ghi `"đã giao đủ"` khi `missingQty === 0`; khi giao thiếu hoặc hủy một phần (ví dụ thiếu 400/1.000 cành), tiêu đề và nội dung thông báo ghi đúng lượng đã giao/đặt và lượng thiếu khớp với chi tiết đơn, liên kết trực tiếp tới `/don-hang/:id`. Vì `resyncOrder` chạy dưới khóa YCBG gốc và chỉ gửi thông báo khi trạng thái chuyển từ khác `delivered` sang `delivered`, thao tác lặp hoặc đồng thời chỉ tạo một sự kiện `Delivered` và một thông báo.

## Dữ liệu và ràng buộc

`supply_plans` + `supply_plan_lines` (chụp đơn giá/ngày giao), `orders` (duy nhất theo `requestId`, `totalValue` kiểu `bigint`), `allocations` (số lượng, đơn giá, ngày cam kết, trạng thái, ngày giao thực tế, số lượng thực giao, lý do thiếu), `allocation_notes`, `allocation_batches`, và từ vòng 9 `order_complaints`, `reallocation_proposals` (`valueDelta` kiểu `bigint`). Bất biến: tổng phần phân bổ (kể cả phần đã hủy) = số lượng đặt; số lượng thực giao ≤ số phân bổ; phần bị hủy giữ số lượng để tính phần thiếu, **trừ phần đã chuyển hết sang nhà vườn khác theo QT-PB-18, có số lượng 0** (ngoại lệ của QT-DT-06, xem dưới).

### Quy tắc tiền đồng và migration `bigint`

- **Giới hạn nghiệp vụ & kiểu PostgreSQL:** đơn giá chào giá `1..100.000.000` đồng (QT-BG-07, QĐ-14) và số lượng `1..1.000.000` (DTO) giữ nguyên hợp đồng JSON `number`; tích lớn nhất (`10^14`) nằm trong phạm vi số nguyên an toàn của JavaScript (`Number.isSafeInteger`).
- **Transformer `vndBigInt`:** driver `pg` trả cột PostgreSQL `bigint` dạng chuỗi, nên entity `Order.totalValue` và `ReallocationProposal.valueDelta` dùng `vndBigInt` để chuyển sang `number` an toàn khi đọc và chuỗi số nguyên khi ghi, tránh lỗi cộng chuỗi hoặc mất chính xác.
- **Migration [1795304800000-widen-order-valuation-bigint.ts](../../apps/api/src/database/migrations/1795304800000-widen-order-valuation-bigint.ts):** mở rộng `orders.totalValue` và `reallocation_proposals.valueDelta` từ `integer` sang `bigint` mà vẫn giữ nguyên dữ liệu cũ. Khi hoàn tác (`down`), migration kiểm tra cả hai bảng **trước** khi đổi schema; nếu có dòng nào ngoài phạm vi `[-2.147.483.648, 2.147.483.647]`, hoàn tác từ chối bằng lỗi rõ ràng và không thu hẹp bất kỳ cột nào.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Đơn ba hộ tới Delivered, thiếu/cũ phiên bản, nháp bị thay vẫn kín, dữ liệu danh sách không lộ tổng giá trị, quyền chéo, đồng thời và rollback. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

KB-03 và KB-04 đã đi hết luồng trên giao diện; integration bao phủ khóa, 409, giao lặp và rollback. HTTPS và môi trường triển khai chưa được kiểm trong lượt local. Điều phối lại (QT-PB-18) và phản ánh (QT-PB-17) đã làm ở vòng 9; mô tả và bằng chứng ở hai mục dưới. Chưa kiểm trên điện thoại thật, Safari hay Firefox.

## Dữ liệu demo bổ sung

Ghi chú tiến độ và lý do giao thiếu trong dữ liệu khởi tạo chỉ mô tả công việc và số lượng. Tình huống demo bổ sung có đơn vừa chấp nhận, đang thực hiện và đã giao; có ghi tiến độ, liên kết lô, xác nhận nhận và một lần giao thiếu 40 cành có lý do. Các bước gọi service thật và không sửa đơn cũ. Giao diện theo vai trò và KB-03/04 hiện được kiểm bằng E2E. Cách nạp và kiểm tra ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

<a id="phan-anh"></a>

## Phản ánh của khách mua gửi BQL (QT-PB-17, vòng 9 B1)

**Trạng thái: đã triển khai và kiểm tra** (integration [complaints.test.mjs](../../tests/integration/complaints.test.mjs), 8 ca; E2E [round9.spec.ts](../../tests/e2e/round9.spec.ts) ở 390 và 1440 px). SRS chưa có tiêu chí NT cho mã này; các ca nghiệm thu của nhóm nằm ở bảng dưới. Khách mua gửi phản ánh về **một phần phân bổ** của đơn mình; việc này **không đổi trạng thái đơn hay phần** và Delivered không bao giờ bị chặn (QĐ-03). Nút “Đã nhận hàng” (`confirm-received`) giữ nguyên.

**Ai, khi nào.** Trên đơn lịch sử, chỉ khách mua sở hữu đơn, trên phần chưa bị hủy, khi đơn chưa Đã hủy (mọi trạng thái còn lại, kể cả Đã giao). Mỗi phần chỉ có một phản ánh đang mở; gửi lần hai khi phản ánh đầu còn mở nhận `409 COMPLAINT_OPEN`; sau khi BQL đóng thì gửi mới được. Nội dung bắt buộc, cắt khoảng trắng, 10–1.000 ký tự; chưa có ảnh.

**Ai thấy.** Khách mua (của mình) và BQL. **Nhà vườn không thấy**: chi tiết đơn dành cho nhà vườn không có khóa `complaints`, không có endpoint đọc nào mở cho nhà vườn, và thông báo chỉ gửi cho BQL và khách mua. Lý do: SRS gửi phản ánh tới BQL.

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `POST /api/allocations/:id/complaints` `{ content }` | khách mua của đơn | 201; 409 `COMPLAINT_OPEN` / `COMPLAINT_NOT_ALLOWED` (đơn hoặc phần đã hủy); 422 nội dung |
| `GET /api/admin/complaints?status=open|closed&page=` | BQL | Đang mở xếp cũ nhất trước, Đã xử lý xếp mới đóng trước; mỗi dòng có mã đơn, khách, nhà vườn, số lượng phần |
| `POST /api/admin/complaints/:id/close` `{ version, reply }` | BQL | Phản hồi 3–1.000 ký tự, bắt buộc. 409 `COMPLAINT_CHANGED` kèm dữ liệu mới khi sai phiên bản hoặc đã đóng |
| `GET /api/orders/:id` | khách mua / BQL | Mỗi phần có thêm `complaints[]` (nội dung, trạng thái, phản hồi) |

**Cơ chế.** [complaints.service.ts](../../apps/api/src/modules/orders/complaints.service.ts): gửi chạy dưới khóa dòng yêu cầu gốc (`RequestLocker.run`, cùng khóa với giao hàng và hủy phần), kiểm tra chủ sở hữu và trạng thái trong khóa rồi mới ghi; chỉ mục duy nhất từng phần (`status = 'open'`) là chốt chặn cuối. Đóng khóa dòng phản ánh (`pessimistic_write`) rồi kiểm tra phiên bản: hai phiên BQL đóng cùng một phản ánh cho một 200 và một 409. Thông báo ghi cùng giao dịch: BQL khi có phản ánh mới (`complaint.created`, liên kết `/quan-tri/phan-anh`), khách mua khi đóng (`complaint.closed`, liên kết `/don-hang/:id`).

**Giao diện.** Khách mua: dưới từng phần trong [chi tiết đơn](../../apps/web/src/features/orders/pages.tsx) hiện tiêu đề “Phản ánh gửi BQL” và danh sách kèm phản hồi của BQL (dải nhãn đậm) khi đã có phản ánh ([complaints.tsx](../../apps/web/src/features/orders/complaints.tsx)). Vùng gập “Gửi phản ánh về phần này” vẫn hiện khi có quyền gửi, kể cả khi chưa có phản ánh. Mũi tên cạnh nhãn đổi hướng khi mở. Thao tác gửi dùng `Command` với `confirm` (QT-CH-06: phản ánh không rút lại được). Dưới 10 ký tự bị trình duyệt chặn; toàn khoảng trắng đi tới máy chủ và nhận lỗi 422 cạnh ô. BQL: màn `/quan-tri/phan-anh` (mục “Phản ánh” ở menu) lọc Đang mở / Đã xử lý bằng `?trang-thai=closed`, mỗi dòng liên kết tới `/quan-tri/don-hang/:id` và có ô phản hồi bắt buộc kèm nút “Đóng phản ánh”. Đủ trạng thái tải, rỗng, lỗi (nút Thử lại) và thành công.

| Mã ca (nhóm đặt) | Điều kiện nghiệm thu | Bằng chứng |
| --- | --- | --- |
| AC-PB17-1 | Chỉ khách mua sở hữu gửi được; khách khác 403, nhà vườn 403, BQL 403, chưa đăng nhập 401, phần không tồn tại 404; không có dòng nào được ghi | integration |
| AC-PB17-2 | Nội dung 10–1.000 ký tự sau khi cắt; rỗng, 9 ký tự, 1.001 ký tự và trường lạ bị 422; nội dung đúng 10 ký tự (sau cắt) được nhận | integration |
| AC-PB17-3 | Gửi xong: trạng thái đơn và mọi phần không đổi; BQL được báo; nhà vườn không có khóa `complaints`, không có thông báo, không gọi được endpoint BQL | integration, E2E |
| AC-PB17-4 | Phản ánh thứ hai cho cùng phần khi còn mở: 409 `COMPLAINT_OPEN`; phần khác của đơn vẫn gửi được; bốn yêu cầu đồng thời cho cùng phần chỉ tạo một | integration |
| AC-PB17-5 | BQL lọc Đang mở / Đã xử lý; đóng cần phản hồi và đúng phiên bản; khách thấy phản hồi và được báo; sau khi đóng khách gửi phản ánh mới được | integration, E2E |
| AC-PB17-6 | Hai phiên BQL đóng cùng phản ánh: một 200, một 409 | integration |
| AC-PB17-7 | Đơn đã giao đủ vẫn phản ánh được và Delivered không bị chặn; đơn hoặc phần đã hủy: 409 `COMPLAINT_NOT_ALLOWED` | integration |

<a id="dieu-phoi-lai"></a>

## Điều phối lại số lượng giữa các nhà vườn (QT-PB-18, QĐ-18, vòng 9 B4)

**Trạng thái: đã triển khai và kiểm tra** (unit [reallocation-rules.spec.ts](../../apps/api/src/modules/orders/reallocation-rules.spec.ts); integration [reallocation.test.mjs](../../tests/integration/reallocation.test.mjs), 15 ca; E2E [round9.spec.ts](../../tests/e2e/round9.spec.ts)). Nhóm đã chốt thực hiện theo QT-PB-18 trong [SRS](../srs.md#quyet-dinh). Điều kiện nghiệm thu bên dưới là của nhóm.

**Luồng.** (1) BQL mở một phần **Chờ bắt đầu** hoặc **Đang sản xuất** của đơn **Buyer Accepted** hoặc **In Production**, chọn nhà vườn nhận, số lượng và lý do bắt buộc. Nhà vườn nhận phải đã chào giá cho cùng yêu cầu, tài khoản Hoạt động, hồ sơ công khai, chào giá còn trong hạn hiệu lực (như QT-BG-08) và khác nhà vườn nguồn. Số lượng ≥ 1, ≤ số lượng của phần nguồn và ≤ số nhà vườn nhận đã chào trừ **tổng số họ đang giữ trong đơn trên mọi phần chưa hủy** (QT-DT-06). Phần mới dùng giá và ngày giao của chào giá nhận. (2) Hệ thống tạo đề nghị **Chờ xác nhận**; nhà vườn nhận phải chấp nhận, khách mua cũng phải chấp nhận **chỉ khi tổng giá trị đơn tăng** (số lượng × (giá nhận − giá phần nguồn) > 0). Người phải xác nhận được báo và thấy đề nghị ở khu vực làm việc. (3) Khi đủ xác nhận, áp dụng trong **một giao dịch**: khóa yêu cầu, khóa phần nguồn, kiểm tra lại mọi điều kiện bước 1 trên dữ liệu hiện tại, rồi giảm phần nguồn (về 0 thì **Đã hủy** với lý do “Đã điều phối sang nhà vườn khác”, số lượng 0, nên không tính là thiếu), tạo phần mới Chờ bắt đầu cho nhà vườn nhận, chuyển chào giá nhận từ Không được chọn sang Được chọn, cộng chênh lệch vào tổng giá trị đơn và tổng hợp lại trạng thái đơn (QT-PB-11). **Số lượng đặt của đơn không đổi.** (4) Đề nghị kết thúc ở Bị từ chối (nhà vườn nhận hoặc khách mua, lý do tùy chọn), Đã rút (BQL) hoặc Hết hiệu lực. Mỗi phần nguồn có tối đa một đề nghị đang chờ. (5) Khi áp dụng, báo khách mua, nhà vườn nguồn và nhà vườn nhận; chi tiết đơn của khách mua và BQL có dòng lịch sử kèm lý do.

```mermaid
stateDiagram-v2
    state "Chờ xác nhận" as Pending
    state "Đã áp dụng" as Applied
    state "Bị từ chối" as Declined
    state "Đã rút" as Withdrawn
    state "Hết hiệu lực" as Expired
    [*] --> Pending: BQL lập đề nghị (kiểm tra điều kiện bước 1)
    Pending --> Pending: một bên xác nhận, còn thiếu bên kia
    Pending --> Applied: đủ xác nhận và điều kiện còn đúng
    Pending --> Declined: nhà vườn nhận hoặc khách mua từ chối
    Pending --> Withdrawn: BQL rút
    Pending --> Expired: phần nguồn đã giao hoặc hủy; đơn bị hủy; chào giá nhận quá hạn; điều kiện không còn đúng khi áp dụng
    Applied --> [*]
    Declined --> [*]
    Withdrawn --> [*]
    Expired --> [*]
```

**Ai thấy gì.** Khách mua thấy nhà vườn nguồn, nhà vườn nhận, số lượng, **chỉ giá của phần mới**, chênh lệch tổng giá trị và lý do; không thấy thêm thông tin chào giá nào của nhà vườn nhận (không có số lượng đã chào, ngày hiệu lực, ghi chú). Nhà vườn nhận chỉ thấy số lượng, giá và ngày giao của chính chào giá mình, mã và tên yêu cầu; **không** thấy nhà vườn nguồn, giá nguồn, lý do của BQL hay việc khách có phải xác nhận (giữ QT-BG-11 kín phía nhà vườn). Nhà vườn nguồn không thấy gì cho tới khi áp dụng. Chi tiết đơn của nhà vườn không có khóa `reallocations`.

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/admin/allocations/:id/reallocation-candidates` | BQL | Nhà vườn đủ điều kiện và `maxQuantity` từng người; `eligible:false` kèm lý do khi phần hoặc đơn không còn điều phối được |
| `POST /api/admin/allocations/:id/reallocations` `{ bidId, quantity, reason }` | BQL | 201. 422 `bidId` (nhà vườn nhận) hoặc `quantity` (kèm giới hạn còn lại) hoặc `reason`; 409 `ORDER_CLOSED`, `ALLOCATION_NOT_REALLOCATABLE`, `REALLOCATION_OPEN` |
| `POST /api/admin/reallocations/:id/withdraw` `{ version }` | BQL | Đề nghị còn hiệu lực chuyển sang Đã rút và báo nhà vườn nhận (và khách nếu cần xác nhận). Nếu đề nghị vừa hết hiệu lực, ghi Hết hiệu lực và trả 409 `REALLOCATION_LAPSED`. |
| `POST /api/reallocations/:id/accept` · `decline` `{ version, reason? }` | nhà vườn nhận **hoặc** khách mua của đơn, xác định theo từng đề nghị | 403 với người khác; khách mua gọi khi không cần xác nhận: 409 `BUYER_NOT_REQUIRED`; điều kiện không còn đúng: 409 `REALLOCATION_LAPSED` |
| `GET /api/my/reallocations` | nhà vườn Hoạt động | Đề nghị đang chờ chính nhà vườn xác nhận |
| `GET /api/orders` (khách mua) | | Mỗi đơn có `awaitingBuyer` cho nhãn “Đến lượt bạn” |
| `GET /api/orders/:id` (khách mua, BQL) | | `reallocations[]` mọi trạng thái, mới nhất trước |

**Cơ chế và vòng đời thống nhất.** [reallocations.service.ts](../../apps/api/src/modules/orders/reallocations.service.ts) chạy mọi lệnh ghi dưới `RequestLocker.run` (khóa dòng yêu cầu gốc, cũng là khóa của bắt đầu, giao, hủy phần) và khóa thêm dòng đề nghị và phần nguồn. Quy tắc hiệu lực thuần nằm ở [reallocation-rules.ts](../../apps/api/src/modules/orders/reallocation-rules.ts) (`checkReallocation`), được gọi qua một hàm đánh giá tập trung (`evaluateOrExpire` / `settleRequests`) cho worker định kỳ và lệnh lập/rút/xác nhận/từ chối. Danh sách đơn, chi tiết đơn và việc cần làm đọc trạng thái đã ghi. Mọi lệnh có `version`: lệch phiên bản hoặc đề nghị đã kết thúc trả 409 `REALLOCATION_CHANGED` kèm dữ liệu mới nhất **theo quyền của người gọi**. Khi điều kiện không còn đúng (nhà vườn nhận hết hoạt động, chào giá quá hạn, đã giữ đủ do đề nghị khác áp dụng trước, phần nguồn đã đổi), `expire` chỉ chuyển từ `pending` sang `expired` một lần dưới khóa YCBG gốc rồi ghi đúng một dòng lịch sử và một thông báo `reallocation.expired` cho BQL — worker bỏ nhãn “Đến lượt bạn” ở lượt cập nhật trạng thái tiếp theo, và việc đọc các danh sách không ghi lịch sử hay thông báo, và lệnh xác nhận đến muộn nhận 409 (`REALLOCATION_LAPSED` nếu hết hạn ngay lúc xác nhận, hoặc `REALLOCATION_CHANGED` nếu đã hết hạn từ lượt đọc trước). Ghi nhận giao hoặc hủy phần làm đề nghị của phần đó hết hiệu lực dưới cùng khóa. Khi BQL hủy cả đơn (CT-09), `OrdersService.cancelOrder` làm hết hiệu lực mọi đề nghị đang chờ của đơn và ghi thông báo cho BQL, khách mua và nhà vườn nhận trong cùng giao dịch. Tổng hợp trạng thái đơn chuyển vào `RequestLocker.resyncOrder` để hai dịch vụ dùng chung.

**Thao tác từ màn hình BQL.** Nếu BQL để chi tiết đơn mở qua hạn chào giá rồi bấm Rút, backend kiểm lại hiệu lực dưới khóa YCBG gốc. Backend lưu trạng thái Hết hiệu lực cùng lịch sử và thông báo trước khi trả 409. Giao diện làm mới chi tiết và bỏ nút Rút. Khi BQL lập đề nghị thay thế, backend cập nhật đề nghị cũ trước khi kiểm tra điều kiện nghiệp vụ của chào giá và số lượng trong đề nghị mới. Lỗi nghiệp vụ của đề nghị mới được trả sau khi đã lưu lần chuyển hết hiệu lực. BQL có thể sửa trường bị báo lỗi và gửi lại.

**Giá trị đơn.** `orders.totalValue` được cộng `reallocationDelta(quantity, sourcePrice, receiverPrice)` qua `applyReallocationDelta` trong [valuation.ts](../../apps/api/src/modules/orders/valuation.ts), không tính lại từ đầu, để giữ nguyên cách ghi nhận hiện có với phần hủy theo QT-PB-20 (hủy phần không trừ giá trị đơn). Cả `orders.totalValue` và `reallocation_proposals.valueDelta` lưu bằng `bigint` để hỗ trợ chênh lệch dương/âm và tổng đơn vượt ngưỡng integer 32 bit.

**Giao diện.** BQL: ở [chi tiết đơn](../../apps/web/src/features/orders/pages.tsx), mỗi phần đủ điều kiện có vùng gập “Điều phối lại sang nhà vườn khác”, có mũi tên đổi hướng khi mở và vùng chạm tối thiểu 44 px ([reallocation.tsx](../../apps/web/src/features/orders/reallocation.tsx)): chọn nhà vườn nhận (kèm giá và mức nhận thêm tối đa), số lượng có `max`, dòng báo chênh lệch tổng giá trị và có cần khách xác nhận không, lý do bắt buộc, `Command` có `confirm`. Rỗng: “Chưa có nhà vườn nào đủ điều kiện nhận”; lỗi tải ứng viên có nút Thử lại. Khối “Điều phối lại số lượng” liệt kê lịch sử và cho BQL rút đề nghị còn chờ. Khách mua: cùng khối, kèm “Đồng ý / Từ chối điều phối lại” khi cần xác nhận; danh sách đơn có nhãn “Đến lượt bạn”. Nhà vườn nhận: nhóm “Đề nghị nhận thêm số lượng” ở bảng [Việc cần làm](../../apps/web/src/features/workspace/artisan-todo.tsx) và mục cùng tên ở đầu màn Phần việc, mỗi đề nghị có “Chấp nhận nhận thêm” và “Từ chối”.

**Dữ liệu.** `reallocation_proposals` (migration [1795132000000-order-reallocations.ts](../../apps/api/src/database/migrations/1795132000000-order-reallocations.ts)): phần nguồn, nhà vườn và chào giá nhận, số lượng, đơn giá và ngày giao chụp từ chào giá, lý do, trạng thái, `buyerRequired`, `valueDelta`, mốc xác nhận của hai bên, phần mới đã tạo, `version`. Chỉ mục duy nhất từng phần `WHERE status = 'pending'` bảo đảm tối đa một đề nghị đang chờ cho mỗi phần nguồn (tính năng riêng của PostgreSQL, ghi ở [architecture](../architecture.md#doi-he-quan-tri-csdl)).

| Mã ca (nhóm đặt) | Điều kiện nghiệm thu | Bằng chứng |
| --- | --- | --- |
| AC-PB18-1 | Quyền: chỉ BQL lập, rút và xem ứng viên; chỉ nhà vườn nhận và khách mua của đơn xác nhận hoặc từ chối; nhà vườn khác, nhà vườn nguồn, khách khác, BQL gọi xác nhận đều bị 403/401 | integration |
| AC-PB18-2 | Mọi lý do từ chối ở bước 1: phần không tồn tại, chào giá của yêu cầu khác, chào giá không tồn tại hoặc sai định dạng, chuyển cho chính nhà vườn nguồn, số lượng 0/âm/lẻ/vượt phần/vượt giới hạn nhận, lý do thiếu/ngắn/dài, đơn đã hủy, phần đã giao, phần đã hủy, chào giá đã rút, nhà vườn nhận bị tạm khóa; mọi trường hợp không ghi đề nghị nào | integration, unit |
| AC-PB18-3 | Giới hạn nhà vườn nhận tính trên mọi phần họ giữ trong đơn, kể cả phần mới có từ lần điều phối trước (B giữ 400/500: nhận tối đa 100; sau khi nhận 60 thì tối đa 40) | integration, unit |
| AC-PB18-4 | Khách mua chỉ phải xác nhận khi tổng giá trị tăng; khi không tăng, khách xác nhận/từ chối bị 409 `BUYER_NOT_REQUIRED` và một mình nhà vườn nhận xác nhận là áp dụng; khi tăng, thứ tự xác nhận nào cũng được và chưa đủ thì chưa áp dụng | integration, E2E |
| AC-PB18-5 | Áp dụng đúng: phần nguồn giảm, phần mới Chờ bắt đầu theo giá và ngày giao của chào giá nhận, chào giá nhận thành Được chọn, tổng giá trị cộng chênh lệch, **số lượng đặt không đổi và tổng số lượng các phần vẫn bằng số lượng đặt** | integration, E2E |
| AC-PB18-6 | Chuyển hết: phần nguồn Đã hủy, lý do “Đã điều phối sang nhà vườn khác”, số lượng 0, số lượng thiếu không tăng; phần nguồn đang sản xuất chuyển hết thì đơn vẫn In Production; phần nhận làm tiếp và đơn Delivered khi mọi phần chưa hủy đã giao | integration |
| AC-PB18-7 | Hai phiên BQL lập cho cùng một phần: một 201, một 409; hai phiên cùng rút: một 200, một 409; hai lần xác nhận lặp của nhà vườn nhận chỉ tạo một phần mới; hai bên xác nhận tranh nhau không áp dụng quá một lần | integration |
| AC-PB18-8 | Xác nhận tranh với nhà vườn nguồn ghi nhận đã giao: giao trước thì đề nghị Hết hiệu lực và xác nhận 409; xác nhận trước thì phần nguồn còn bớt và giao quá số lượng mới bị 422; kết quả nhất quán ở cả hai thứ tự (kiểm cả thứ tự xác định và chạy tranh) | integration |
| AC-PB18-9 | Hết hiệu lực khi phần nguồn đã giao, phần nguồn bị hủy, đơn bị hủy, chào giá nhận quá hạn trước khi áp dụng (xác nhận trả 409 và đề nghị được ghi Hết hiệu lực; chỉ đọc cũng đưa về Hết hiệu lực); hai đề nghị cho cùng nhà vườn nhận mà tổng vượt số đã chào thì đề nghị áp dụng sau bị Hết hiệu lực | integration |
| AC-PB18-10 | Khách mua không thấy thêm thông tin chào giá ngoài giá phần mới; nhà vườn nhận không thấy nhà vườn nguồn, lý do, giá nguồn; chi tiết đơn của nhà vườn không có `reallocations`; thông báo đủ ba bên khi áp dụng | integration |
| AC-PB18-11 | Giao diện ở 390 và 1440 px: lập đề nghị (chỉ hai ứng viên hợp lệ, `max`, dòng chênh lệch, hộp xác nhận), nhà vườn nhận xác nhận, danh sách đơn có “Đến lượt bạn”, khách đồng ý, dòng lịch sử “Đã áp dụng” kèm lý do, rút đề nghị, lỗi tải ứng viên | E2E |

Hai ca hồi quy trong [reallocation.test.mjs](../../tests/integration/reallocation.test.mjs) đặt đồng hồ qua hạn và gửi lệnh trực tiếp trước khi mở lại chi tiết đơn. Hai lệnh rút đồng thời chỉ ghi một lần hết hiệu lực. Đề nghị cũ vẫn hết hiệu lực sau khi thay thế bị từ chối 422 và lần thử lại với chào giá còn hiệu lực tạo được đề nghị mới.

## Vòng 10: `ListRow`, `StatusPill`, bộ lọc tự áp dụng và `pageSize` (22/11/2026)

Danh sách đơn hàng/phần việc ([pages.tsx](../../apps/web/src/features/orders/pages.tsx)) và danh sách phản ánh ([complaints.tsx](../../apps/web/src/features/orders/complaints.tsx)) dùng `ListRow` (vạch trái `late`/`turn`), `StatusPill`, `Notice` và bộ lọc tự áp dụng (`useSyncedState`, chip bộ lọc + `Xóa bộ lọc`). Ở backend, `GET /api/orders` ([orders.controller.ts](../../apps/api/src/modules/orders/orders.controller.ts)) và `GET /api/admin/complaints` ([orders.dto.ts](../../apps/api/src/modules/orders/orders.dto.ts), [complaints.service.ts](../../apps/api/src/modules/orders/complaints.service.ts)) hỗ trợ tham số `pageSize` (1–100) để các thẻ đếm tổng quan lấy tổng qua `total` không cần thêm endpoint riêng; phân quyền và giới hạn `pageSize` được kiểm trong [notifications-paging.test.mjs](../../tests/integration/notifications-paging.test.mjs). Vòng 10.1 bổ sung khóa phụ `id` trong `ORDER BY` của danh sách đơn ([orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts)) và danh sách phản ánh ([complaints.service.ts](../../apps/api/src/modules/orders/complaints.service.ts)), đồng thời đồng bộ tìm kiếm giữ khoảng trắng + thay lịch sử của `ListFilters`.

## Vòng 10.2: sắp xếp danh sách đơn trễ hạn theo ngày cần giao sớm nhất (23/11/2026)

- **Thứ tự `GET /api/orders?late=1` ([orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts)):** khi `late=1`, truy vấn chọn thêm `r.neededOn` (để tương thích bước phân trang `SELECT DISTINCT` của TypeORM khi `skip`/`take` qua join) và sắp xếp theo `r.neededOn ASC, o.id ASC`. Nhờ đó đơn có ngày cần giao sớm nhất (quá hạn lâu nhất) luôn đứng đầu ở danh sách đơn trễ hạn của khách mua, nhà vườn, BQL và ở dòng `Đơn trễ hạn lâu nhất` trên tổng quan BQL (`?late=1&pageSize=1`). Mọi truy vấn `GET /api/orders` không bật `late=1` giữ nguyên thứ tự `o.createdAt DESC, o.id DESC`.
- **Kiểm tra:** ca tích hợp mới trong [notifications-paging.test.mjs](../../tests/integration/notifications-paging.test.mjs) tạo các đơn trễ hạn với đơn tạo sau có `neededOn` sớm hơn và hai đơn trùng `neededOn`, xác nhận cả ba vai trò (khách mua, nhà vườn, BQL) nhận đúng thứ tự `(r.neededOn ASC, o.id ASC)`, phân trang `pageSize=1` ổn định không trùng/sót và danh sách thường vẫn giữ `createdAt DESC`.

## Gắn lô đã đóng, truy vấn hàng loạt và liên kết thông báo

- **Gắn lô công khai kể cả lô Đã đóng ([artisan.tsx](../../apps/web/src/features/orders/artisan.tsx)):** Khối `LinkLots` trên chi tiết phần việc gọi `/api/my/batches?status=public` thay cho `status=published` và hiện kèm nhãn trạng thái (`Đã công bố` / `Đã đóng`), giúp nhà vườn vẫn gắn được lô đã thu hoạch xong cho phần việc đang giao.
- **Loại N+1 truy vấn ở điều phối và phương án ([orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts), [reallocations.service.ts](../../apps/api/src/modules/orders/reallocations.service.ts)):** `listPlans` nạp gộp `PlanLine`, `Bid` và thẻ `ArtisanProfile` một lượt theo mảng ID qua `formatPlanView`; `candidates` kiểm tra điều kiện đơn/phần nguồn trước rồi nạp gộp `ArtisanProfile`, `Account` và phân bổ hiện có của đơn thay cho truy vấn lặp từng chào giá.
- **Liên kết thông báo đúng tuyến vai trò:** `bid.chosen` và thông báo hủy phần việc cho nhà vườn dẫn tới `/quan-ly/phan-viec/:orderId`; `allocation.started`, `allocation.delivered`, `allocation.cancelled` (phía khách mua) và `reallocation.withdrawn` (khi `buyerRequired`) dẫn tới `/don-hang/:orderId`; `reallocation.withdrawn` cho nhà vườn nhận dẫn tới `/quan-ly/phan-viec`. Kiểm thử tại [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs), [reallocation.test.mjs](../../tests/integration/reallocation.test.mjs) và [review-fixes.spec.ts](../../tests/e2e/review-fixes.spec.ts).


Chấp nhận chào giá, phương án, điều phối lại và xác nhận nhận hàng yêu cầu `Idempotency-Key` UUID v4. Xem [luồng báo giá](quotations.md#đơn-vị-ảnh-và-gửi-lệnh-trong-phase-0).

## Giữ chỗ lô hoa theo phân bổ & cập nhật Phase 1

- **Khóa bi quan giữ chỗ (`SC-03`):** Bảng `allocation_batches` bổ sung `allocatedQty`. Khi liên kết lô (`PUT /api/allocations/:id/batches`), hàm [applyBatchLinks](../../apps/api/src/modules/orders/batch-capacity.ts) khóa các dòng `Batch` liên quan theo thứ tự `id ASC` (`SELECT ... FOR UPDATE`) để tránh deadlock, cập nhật `reservedQty`, và trả `409 INSUFFICIENT_BATCH_CAPACITY` nếu tổng giữ chỗ vượt `COALESCE(harvestedQty, expectedQty)`. Trên UI [artisan.tsx](../../apps/web/src/features/orders/artisan.tsx), nhà vườn thấy tồn khả dụng của từng lô và nhập số lượng giữ chỗ tương ứng.
- **Trả chỗ và ghi nhận sản lượng đã giao:** Hủy đơn/phần phân bổ gọi `releaseBatchLinks`, điều phối giảm số lượng gọi `trimBatchLinksToQuantity`, và giao hàng gọi `recordBatchDelivery` để tăng `batches.deliveredQty` và `products.totalSold`. Chỉ số `farm_metrics` cập nhật sau kiểm nhận.
- **Idempotency & đánh giá sau nhận hàng:** Lệnh `POST /api/admin/plans/:id/send` và `POST /api/allocations/:id/deliver` hỗ trợ `@Idempotent()` kèm savepoint trong [IdempotencyInterceptor](../../apps/api/src/modules/operations/idempotency.ts) và [criticalWrite](../../apps/web/src/lib/api.ts). Khách mua mở `/don-hang/:id` xem `allocatedQty` của lô liên kết và gửi [đánh giá đã xác minh](reviews.md) cho từng phần đã kiểm nhận. Nhân viên vườn (`artisan_staff`) xử lý đơn qua `resolveFarmProfile`.

## Đơn sỉ thương mại Phase 2

Chấp nhận chào giá hoặc phương án vẫn dùng cùng endpoint. Đơn mới chuyển sang `awaiting_deposit`, có hóa đơn chiếu lệ và hạn cọc 24 giờ. Giao dịch thanh toán mở khóa bắt đầu sản xuất. Nhà vườn đóng gói, đề xuất chuyến và giữ chỗ cho các lô đã công bố. Khách kiểm nhận sau khi mọi chuyến giao đủ bằng PoD. Sau 48 giờ, tác vụ nền xác nhận phần chưa có khiếu nại. Xem [thanh toán](payments.md), [chuyến giao](logistics.md) và [khiếu nại](disputes.md).

[SupplyPlanService](../../apps/api/src/modules/orders/supply-plan.service.ts) xử lý vòng đời phương án. [OrdersService](../../apps/api/src/modules/orders/orders.service.ts) nhận chào giá, tạo đơn, giữ lịch sử API cũ và tổng hợp danh sách. [FulfillmentService](../../apps/api/src/modules/orders/fulfillment.service.ts) xác nhận, hoàn tất và hủy đơn hết hạn cọc. Đơn được lưu trước migration giữ quy trình giao lịch sử; nút ghi nhận giao cũ dành cho các đơn đó.

Khi giao theo lô có quản lý sản lượng, API từ chối số lượng vượt tổng phân bổ lô bằng `409 INSUFFICIENT_BATCH_CAPACITY`. Trong giao dịch, lô được khóa theo thứ tự ID, số lượng giữ dư được trả lại, số đã giao luôn nhỏ hơn hoặc bằng số giữ chỗ và sản lượng khả dụng. Liên kết lịch sử thiếu số liệu sản lượng vẫn dùng để truy xuất. Migration ghi lịch sử các bộ đếm cũ cần đối chiếu.

BQL hủy từng phần việc qua `POST /api/admin/allocations/:id/cancel`. Trong khóa của yêu cầu, API bỏ qua các phần đã hủy và phần nguồn đã được điều phối hết. Nếu chỉ còn phần đang thao tác, API trả về `409 LAST_ALLOCATION` và BQL có thể dùng thao tác hủy toàn đơn. Bộ ca tích hợp Phase 2 kiểm tra tình huống này sau hai lần điều phối toàn bộ.

## Khách tự chia đơn trong Phase 3

Khi khách tự chia yêu cầu nhiều dòng hoặc chấp nhận một nhà vườn có đủ các dòng, [dịch vụ tự chia](../../apps/api/src/modules/orders/self-split.service.ts) kiểm tra mức chào, tổng theo dòng, phiên bản của từng chào giá, hiệu lực và quyền nhà vườn trong cùng khóa yêu cầu. Số lượng đặt từ lô được giữ theo thứ tự ID lô. API tạo một đơn chờ cọc, một phần việc cho mỗi vườn và hóa đơn chiếu lệ trong cùng giao dịch. Mỗi phần lưu bảng dòng đã chốt và giá trị nguyên VND dùng cho ký quỹ.

Luồng điều phối lại theo số lượng của một mặt hàng vẫn áp dụng cho đơn cũ. Các phần việc nhiều dòng ghi đủ số lượng khi kết thúc bàn giao. Điều phối lại và bàn giao thiếu theo từng dòng vẫn cần luồng riêng. Xem [đơn lẻ](retail.md) cho giỏ và tiến trình giao riêng.

## Dữ liệu chỉ đọc cho tổng quan nhà vườn (Việc 3)

- `artisanWork` trong [orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts) trả thêm các trường chỉ đọc `farm`, `todayToursCount` và `activeBatches` cho `/api/my/work`, cho phép tổng quan `/quan-ly` hiển thị thẻ vườn, số lượt tham quan trong ngày và các lô đang theo dõi trong cùng một yêu cầu tải trang. Trường `visitSettings` kiểm tra điều kiện `isOwner` trước khi trả về để nhân viên vườn (`artisan_staff`) không đọc hoặc thay đổi cấu hình đón khách của chủ hộ (kiểm tra tích hợp tại [artisan-work.test.mjs](../../tests/integration/artisan-work.test.mjs)).

## Giữ lô theo hợp đồng

Khi chốt từng dòng, [dịch vụ chia đơn](../../apps/api/src/modules/orders/self-split.service.ts) cộng số lượng theo lô và giữ trong giao dịch tạo đơn. [Quy tắc lô](../../apps/api/src/modules/orders/batch-capacity.ts) đối chiếu các liên kết với dòng đã chốt khi sửa, đóng gói và giao. Ví dụ hai dòng cùng lô 30 và 70 cành phải giữ đủ 100 cành đúng lô. Đổi lô hoặc giảm còn 99 trả `409 CONTRACT_BATCH_MISMATCH` và không giải phóng phần cũ. [Nhà vườn](../../apps/web/src/features/orders/artisan.tsx) chỉ sửa liên kết tự do trên phần việc không có bảng dòng hợp đồng. Không hỗ trợ tự thay lô đã cam kết. Xem [SC-05](../../tests/integration/commercial-phase3.test.mjs).
