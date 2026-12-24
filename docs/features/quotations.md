# Yêu cầu báo giá và chào giá

## Trạng thái và phạm vi

**Backend và màn hình yêu cầu/chào giá cho ba vai trò đã triển khai** (BUY-02, QUO-01, QUO-02, QUO-03; [SRS](../srs.md)). Bao gồm nháp, gửi chung/chỉ định, chào giá kín, điều phối, sáu trạng thái và kiểm soát đồng thời.

## Cách sử dụng và luồng dữ liệu hiện tại

Khách tạo nháp bằng `POST /api/quotation-requests` với các trường đã có (kể cả `{}`). `PUT …/:id` chỉ cập nhật trường được gửi; `null` xóa giá trị, bỏ qua trường giữ nguyên. `POST …/:id/send` kiểm tra đầy đủ bằng DTO, quan hệ và thời hạn trước khi chốt lời mời. Thiếu dữ liệu trả 422 theo trường, vẫn giữ nháp và không tạo lời mời. Nhà vườn được mời nộp chào giá qua API; lần sửa/nộp lại phải gửi `version` hiện tại, thiếu hoặc cũ trả `409 BID_CHANGED`. Chấp nhận được mô tả tại [orders](orders.md).

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Báo giá: không gửi yêu cầu chỉ định hoặc mời nhà vườn của mình (`isRequesterFarm` trong [own-farm.ts](../../apps/api/src/modules/orders/own-farm.ts), hai chỗ trong [request-targets.ts](../../apps/api/src/modules/quotations/request-targets.ts) và [request-drafting.service.ts](../../apps/api/src/modules/quotations/request-drafting.service.ts): khi lưu danh sách nhà vườn nhận và khi gửi), và nhà vườn không chào giá yêu cầu do chính tài khoản mình tạo (`submitBid`, `request.buyerId === user.id`). Khung thông báo lỗi ở [quotations/api.ts](../../apps/web/src/features/quotations/api.ts).

## Frontend

Lớp dữ liệu và lỗi theo trường: mọi lời gọi API của nháp yêu cầu, chào giá (một dòng và nhiều dòng), phương án, tự chia đơn và đề nghị chỉnh sửa nằm trong [quotations/api.ts](../../apps/web/src/features/quotations/api.ts) (`saveRequestDraft`, `uploadRequestImages`, `sendRequest`, `saveBid`, `savePlan`, `acceptSplit`, `requestBidRevision`); component chỉ gọi hàm đó. Lỗi 422 hiện cạnh ô nhập qua `useWrite`; `draftFieldAlias` đổi `lineItems.N.*` về ô của dòng hoa trên form nháp, còn chào giá nhiều dòng và đề nghị chỉnh sửa đổi vị trí `lineItems.N`/`prices.N` về ô của đúng dòng hoa đã gửi. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Khi đi từ một quy cách hoa hoặc hồ sơ nhà vườn, [biểu mẫu](../../apps/web/src/features/quotations/draft.tsx) điền sẵn phân loại, đơn vị, quy cách và nhà vườn nhận chỉ định; dải tóm tắt “Gửi chỉ định tới nhà vườn: …” hiển thị ngay ở đầu biểu mẫu để khách xác nhận ngay từ bước 1. Biểu mẫu tạo và sửa bản nháp được tách thành 3 bước khớp với thanh tiến trình `Stepper` ([draft.module.css](../../apps/web/src/features/quotations/draft.module.css)): (1) **Hoa & số lượng** (phân loại, tiêu đề, quy cách, số lượng/đơn vị, đơn giá mong muốn, các dòng hoa bổ sung, ảnh tham khảo), (2) **Giao nhận & liên hệ** (ngày cần giao, hình thức nhận, địa chỉ, khung giờ, phạm vi gửi chung/chỉ định, liên hệ, hạn nhận chào giá) và (3) **Xem lại & gửi** (tóm tắt đầy đủ kèm nút **Chỉnh sửa** nhảy thẳng về từng bước). Chuyển bước kiểm tra lỗi theo từng bước; nút **Lưu nháp** luôn khả dụng ở mọi bước mà không ép điền đủ; lưu nháp và gửi thành công thông báo qua toast (`notify.success`). Bản nháp dùng dữ liệu đã lưu.

Với nhiều dòng, [bảng so sánh](../../apps/web/src/features/quotations/bid-comparison.tsx) và hộp xác nhận tách số chào, số cần, đơn giá, thành tiền từng loại khỏi tổng cả vườn. Bấm **Chia đơn theo loại hoa** để nhập lượng theo vườn. [Bảng phân bổ](../../apps/web/src/features/quotations/rfq-lines.tsx) tính số còn thiếu riêng theo đơn vị của dòng và tiền hoa theo lượng đang nhập. Điều phối viên xem nhu cầu ngay cạnh ngày giao. Xem gợi ý chỉ mở bản xem trước, bấm **Điền số lượng gợi ý** mới thay các ô nhập. Backend vẫn kiểm tra phiên bản, sức cung và điều kiện chấp nhận. [Kiểm thử nhiều dòng](../../tests/e2e/commercial-phase3.spec.ts) đối chiếu tiền từng dòng, số thiếu và tổng trước khi tạo đơn.

Khách mở danh sách để lọc theo trạng thái hoặc tiêu đề. Nút từ hồ sơ vườn điền phạm vi chỉ định. Nút từ sản phẩm thêm sản phẩm tham chiếu, phân loại và đơn vị. [Biểu mẫu nháp](../../apps/web/src/features/quotations/draft.tsx) lưu qua API trước khi gọi lệnh gửi. Số nhà vườn phù hợp lấy từ API và cập nhật khi đổi phân loại. [Chi tiết](../../apps/web/src/features/quotations/buyer.tsx) đọc bước cùng người thực hiện tiếp theo từ yêu cầu, đọc phương án đã gửi từ API và gửi phiên bản khi chấp nhận chào giá hoặc phương án. Máy chủ trả lỗi 422 theo trường. Xung đột 409 hiện thông báo và tải lại dữ liệu.

[Yêu cầu nhận được](../../apps/web/src/features/quotations/artisan.tsx) lấy danh sách từ `GET /api/my/invitations` và chỉ hiện chào giá của tài khoản đang xem. Biểu mẫu hiện thành tiền và gửi phiên bản khi sửa; có rút và từ chối trong thời gian nhận. Nếu được chọn, nhà vườn mở phần việc của mình.

[Điều phối](../../apps/web/src/features/quotations/admin.tsx) lấy danh sách chờ từ `coordination=1`. BQL có thể điền số lượng theo gợi ý API, chỉnh theo từng chào giá, lưu nháp và gửi với phiên bản đang xem. E2E KB-03 đi qua phương án đủ 5.000 cành và ba phần giao.

### Sửa sau rà soát vòng 6 (QT-CH-06, NT-TEC-03-3/-4)

Chỉ đổi giao diện, không đổi API hay hợp đồng. Các điểm dưới đây đã có kiểm thử trừ khi ghi khác.

- **Xác nhận trước khi gọi API (QT-CH-06).** Gửi yêu cầu ([draft.tsx](../../apps/web/src/features/quotations/draft.tsx)), nhờ BQL điều phối, đóng nhận chào giá, chấp nhận chào giá, chấp nhận/từ chối phương án, hủy yêu cầu (khách và BQL), rút chào giá, từ chối tham gia và BQL gửi phương án đều mở hộp thoại xác nhận có câu nêu hệ quả (ví dụ chấp nhận chào giá: “…hệ thống tạo đơn hàng với nhà vườn này. Không hoàn tác được.”). Cơ chế dùng chung ở [forms.tsx](../../apps/web/src/features/workspace/forms.tsx): `Command` nhận `confirm` (bắt buộc khi `danger`, do kiểu TypeScript), kiểm tra bằng trình duyệt các ô bắt buộc (lý do, hộp “chấp nhận thiếu”) **trước** rồi mới mở [ConfirmDialog](../../apps/web/src/components/ui.tsx) (`<dialog>` gốc, tiêu điểm đầu ở “Quay lại”, Esc đóng). Chỉ nút xác nhận mới gọi API; thoát hộp thoại giữ nguyên dữ liệu đã nhập. E2E ([buyer-workspace.spec.ts](../../tests/e2e/buyer-workspace.spec.ts)): một ca thoát bằng “Quay lại” và Esc không gửi request ghi nào và trạng thái yêu cầu không đổi; các ca KB-03/04 và hủy xác nhận qua [confirm.ts](../../tests/e2e/confirm.ts), kiểm cả tiêu điểm ban đầu.
- **Ô tiền (NT-TEC-03-4).** Đơn giá chào giá, đơn giá mong muốn và giá tham khảo sản phẩm dùng `MoneyControl`: ô chữ có bàn phím số trên điện thoại, tự nhóm hàng nghìn (“3200” → “3.200”). Gõ “3.200” hay “3200” đều là 3.200 đồng, không bị hiểu là 3,2 như `type="number"`. Dấu chấm chỉ là ngăn cách; ký tự khác chữ số bị bỏ. Giá trị gửi đi là số nguyên trong ô ẩn cùng `name`, nên API và các form không đổi; vượt 100.000.000 hoặc bằng 0 báo lỗi tại ô. Thành tiền của chào giá tính lại theo từng lần gõ. Kiểm thử: [format.test.ts](../../apps/web/src/lib/format.test.ts) (hai cách gõ) và E2E ô tiền ở trang tạo yêu cầu; E2E chào giá gõ “60.000” và thấy “Thành tiền 18.000.000”.
- **Mặc định cho chào giá (NT-TEC-03-3).** Nhãn đơn giá và số lượng mang đơn vị của yêu cầu (“đồng/bó”, “Số lượng cung ứng (bó)”) cùng gợi ý số lượng tối đa. Ngày hết hiệu lực điền sẵn bằng **ngày của hạn nhận chào giá** theo giờ Việt Nam. Hạn mặc định là 23:59 ngày thứ ba sau khi tạo (QĐ-14, QĐ-23); ngày hết hiệu lực không được trước ngày đó (QT-BG-08) và còn hiệu lực đến hết ngày (QĐ-23), nên đây là giá trị nhỏ nhất hợp lệ. Hạn ngắn này là **mặc định nhóm chọn**; SRS không nêu số ngày riêng cho ngày hết hiệu lực, và nhà vườn chọn ngày muộn hơn để khách có thêm thời gian quyết định (gợi ý hiện ngay dưới ô). Khi sửa chào giá đã có, giữ ngày đã lưu.
- **Tiến trình sáu bước** ([progress.tsx](../../apps/web/src/features/quotations/progress.tsx)) dùng ở chi tiết khách mua, nhà vườn và BQL: bước đã xong có dấu tích và nền nhạt, bước hiện tại viền đậm kèm chữ “Đang ở bước này” (`aria-current="step"`), bước chưa tới viền đứt, chữ nhạt (“Chưa tới”); phân biệt không chỉ bằng màu. Yêu cầu Đã hủy hoặc Không thành đánh dấu bước nó dừng (“Dừng tại đây · Đã hủy”): với khách và BQL lấy trạng thái trước đó từ `history` của API chi tiết. **Hạn chế:** API chi tiết của nhà vườn không trả `history` nên bước dừng ở màn nhà vườn được suy từ dữ liệu họ thấy (có chào giá của mình → “Nhà vườn chào giá”, ngược lại “Đã gửi tới nhà vườn”) và màn hình ghi chú điều đó; có thể lệch nếu chỉ nhà vườn khác đã chào giá.
- **Danh sách của khách** hiển thị thêm “Cần giao” và “Hạn nhận chào giá” vì `GET /api/quotation-requests` đã trả `neededOn` và `bidDeadline`; không đổi API.
- **Ngày giờ** dùng một định dạng: `dd/mm/yyyy`, và `HH:mm dd/mm/yyyy` cho thời điểm có giờ (hạn nhận chào giá, thông báo) qua `date`/`dateTime` ở [format.ts](../../apps/web/src/lib/format.ts). Ô chọn ngày gốc (`type="date"`, `datetime-local`) hiện theo ngôn ngữ trình duyệt, không điều khiển được từ trang.
- **BQL “Lưu phương án”** không còn bị vô hiệu: tổng bằng 0 hoặc vượt số lượng yêu cầu hiện lỗi cạnh nút (và đưa tiêu điểm về ô số lượng) rồi mới chặn gửi; backend vẫn kiểm lại.
- **Chọn ảnh tham khảo** dùng `FilePicker` (xem [media](media.md)).

### Vòng 7: nhập liệu và các màn hình còn thiếu của TEC-03

Phần frontend là chính; backend chỉ thêm hai trường đọc vào phản hồi có sẵn (xem bảng dưới). Các điểm sau **đã có E2E** ở [tec-03.spec.ts](../../tests/e2e/tec-03.spec.ts) (390 và 1.440 px) trừ khi ghi khác.

- **Không khóa nút để chặn kiểm tra (A1).** “Gửi yêu cầu báo giá” ([draft.tsx](../../apps/web/src/features/quotations/draft.tsx)) chỉ khóa khi đang gọi API. Trước đây nút bị khóa khi số nhà vườn phù hợp đang tải hoặc bằng 0 nên người dùng không biết lý do. Nay bấm được và lý do hiện ngay ở ô phân loại (tiêu điểm chuyển tới đó, `aria-invalid`): **đang đếm** (“Chờ vài giây rồi gửi lại”), **đếm lỗi** (kèm nút “Thử lại” có sẵn dưới ô) và **0 nhà vườn** là ba thông báo riêng. Cùng nguyên tắc ở “Tạo lô hoa” khi chưa có sản phẩm ([traceability](traceability.md)) và “Lưu liên kết lô” khi chọn quá 20 lô ([orders](orders.md)).
- **Hộp xác nhận nêu rõ đang chấp nhận gì (A2).** Chấp nhận chào giá liệt kê tên nhà vườn, số lượng và đơn vị, đơn giá, thành tiền; chấp nhận phương án liệt kê số nhà vườn, tổng số lượng, phần thiếu (hoặc “Đủ số lượng yêu cầu”) và tổng giá trị, trước câu nêu hệ quả không hoàn tác. `Command` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)) nay nhận `confirm` là chuỗi hoặc nội dung React.
- **Nhãn giá đúng nghĩa (A3).** `PriceTag` ([design.tsx](../../apps/web/src/components/design.tsx)) có thuộc tính `caption`, mặc định “Giá tham khảo” (sản phẩm). Chào giá của nhà vườn dùng “Giá bạn đã chào”.
- **Lý do dừng có nhãn (A4).** [`EndReason`](../../apps/web/src/features/quotations/progress.tsx) hiện “**Lý do hủy** · …” cho yêu cầu Đã hủy và “**Lý do** · …” cho Không thành, ở chi tiết khách mua, nhà vườn và BQL. Nhãn “Lý do” của Không thành **chưa có E2E** (cần đồng hồ quá hạn; nhánh chỉ khác nhãn).
- **Hạn nhận chỉ khi còn nhận (A5).** Danh sách của khách chỉ hiện “Hạn nhận chào giá” khi `phase === 'receiving'`; luôn giữ “Cần giao”.
- **Ô tiền chặt hơn (A6).** `moneyAmount` ([format.ts](../../apps/web/src/lib/format.ts)) chỉ nhận chữ số liền hoặc nhóm đúng ba chữ số cách bằng dấu chấm (dấu phẩy được coi như dấu chấm, như trước); “3.20”, “3,5”, “1.2000” trả `null`. `MoneyControl` giữ nguyên chữ đã gõ và hiện lỗi (“…mỗi nhóm có đúng 3 chữ số”) thay vì lặng lẽ đổi thành 320; chỉ khi người dùng thêm/xóa chữ số trên chữ đã nhóm hợp lệ thì nhóm lại (“3.200” + “0” → “32.000”). Gõ từng phím “3.20” rồi “0” thành “3.200” và lỗi tự mất. Unit: [format.test.ts](../../apps/web/src/lib/format.test.ts).
- **Gợi ý khi gõ (B2, NT-TEC-03-3).** Phân loại hoa và nhà vườn nhận yêu cầu dùng [Combobox](../../apps/web/src/components/combobox.tsx) (mẫu ARIA 1.2 list-autocomplete: `role="combobox"`, `aria-activedescendant`, ↑ ↓ Enter Esc, chuột/chạm). Không dùng `<datalist>` vì datalist của trình duyệt không khớp “cuc” với “Cúc”. Khớp không phân biệt dấu và hoa thường qua `fold`/`matchOptions` ([text.ts](../../apps/web/src/lib/text.ts); unit [text.test.ts](../../apps/web/src/lib/text.test.ts)); khớp đầu tên/đầu từ xếp trước. Ô nhìn thấy chỉ chứa chữ gõ; **giá trị gửi API (id phân loại, slug nhà vườn) nằm trong ô ẩn cùng `name`** và rỗng nếu chữ gõ chưa khớp mục nào (báo “Chọn một mục trong danh sách gợi ý”). Nguồn gợi ý là các endpoint có sẵn: `GET /api/categories` và `GET /api/artisans?pageSize=48` lấy hết các trang (tham số `q` của API phân biệt dấu nên lọc làm ở trình duyệt).
- **Quy đổi bó ↔ cành (B3, NT-TEC-03-3).** Khi yêu cầu xuất phát từ sản phẩm tham chiếu có số cành mỗi bó, ô số lượng hiện ngay dưới ô “300 bó ≈ 4.500 cành · 1 bó = 15 cành” và cập nhật theo từng lần gõ hoặc đổi đơn vị (bó ↔ cành; chậu, lẵng không quy đổi) — hàm thuần [quantity.ts](../../apps/web/src/lib/quantity.ts), unit [quantity.test.ts](../../apps/web/src/lib/quantity.test.ts). Form chào giá và nội dung yêu cầu (khách, nhà vườn) hiện cùng quy đổi theo đơn vị của yêu cầu. **Chỉ hiển thị**: số lượng và đơn vị lưu không đổi (E2E kiểm chào giá 120 bó vẫn lưu 120). “Khi đơn vị khác nhau”: chào giá luôn theo đơn vị của yêu cầu nên hiểu là đơn vị còn lại của cặp bó/cành, hiện cho mọi yêu cầu có sản phẩm tham chiếu bán theo bó.
- **“Đến lượt bạn” (B5).** Danh sách yêu cầu của khách gắn nhãn khi `nextStep.actor === 'buyer'` (có chào giá cần quyết định, phương án chờ duyệt, hoặc nháp chưa gửi). API **chưa có bộ lọc theo lượt** nên chỉ có nhãn, không thêm bộ lọc.

**Trạng thái NT-TEC-03-3.** Tự động điền, gợi ý và quy đổi đều có ít nhất hai ví dụ chạy được trong E2E: tự điền (liên hệ từ tài khoản, nhà vườn và phân loại từ hồ sơ vườn/sản phẩm, ngày hết hiệu lực chào giá), gợi ý (“CUC”, “lay on”; hai tên nhà vườn gõ bỏ dấu), quy đổi (hai sản phẩm bó 15 và bó 10 cành, thêm chiều cành → bó). Xem [coverage](../coverage.md) cho kết luận và giới hạn.

### So sánh chào giá của khách mua

Trên chi tiết yêu cầu, dải trạng thái dẫn tới bước có thể làm, chẳng hạn mở bảng chào giá hoặc sang đơn đã chốt. [Bảng so sánh](../../apps/web/src/features/quotations/bid-comparison.tsx) hiển thị giá, số lượng, ngày giao, hạn giá và điểm đánh giá của nhà vườn. Dùng **Nhắn tin** ở dòng tương ứng. Yêu cầu hủy nằm trong **Thao tác khác**.

API chi tiết yêu cầu trả tóm tắt đánh giá của nhà vườn cho bên mua và BQL được phép đọc hồ sơ. Nhà vườn chưa có đánh giá hiển thị nhãn tương ứng. Khi khách chấp nhận chào giá đủ số lượng, hộp thoại gửi ID, phiên bản chào giá và lựa chọn thanh toán. Backend kiểm tra chủ sở hữu yêu cầu, số lượng, phiên bản và trạng thái trong giao dịch trước khi tạo đơn.

### Danh sách yêu cầu và bàn điều phối

Cột **Chào giá** đếm chào giá đang chờ chọn. Yêu cầu đã chốt hoặc đã đóng hiện “—” thay cho số 0.

[Bảng yêu cầu](../../apps/web/src/features/quotations/request-table.tsx) dùng chung cho khách mua và điều phối viên. Các cột tách mã, số lượng, số chào giá còn hiệu lực, ngày cần giao, hạn nhận chào và trạng thái. Dòng đến lượt khách được đánh dấu từ `nextStep.actor` do API cung cấp. Các bộ lọc giữ trên URL.

[Chi tiết điều phối](../../apps/web/src/features/quotations/admin.tsx) dùng cùng bảng so sánh với khách mua. Bước chính dẫn tới biểu mẫu lập phương án đang có hoặc đơn đã tạo. Hủy yêu cầu nằm trong menu và yêu cầu lý do. Gửi phương án vẫn dùng phiên bản và kiểm tra trạng thái ở API.

## Backend

| Endpoint                                                                                            | Quyền     | Ghi chú                        |
| --------------------------------------------------------------------------------------------------- | --------- | ------------------------------ |
| `GET /api/quotation-requests/suitable-artisans?categoryId=`                                         | khách mua | Số nhà vườn phù hợp (QT-BG-02) |
| `GET/POST /api/quotation-requests`, `GET/PUT/DELETE …/:id`, `POST …/:id/send                        | cancel    | close-bidding                  | request-coordination                                                                                                                            | duplicate` | khách mua, của mình | Gửi chốt danh sách nhận; nội dung khóa sau khi gửi. Mỗi mục danh sách có `nextStep` (cùng quy tắc với chi tiết, tính trong `listItems`); chi tiết có `referenceProduct.bundleSize` |
| `GET /api/my/invitations`, `GET …/:id`, `PUT …/:id/bid`, `POST …/:id/withdraw                       | decline`  | nhà vườn Hoạt động, được nhận  | Không được nhận → 403. Chi tiết có `referenceBundleSize` (số cành mỗi bó của sản phẩm tham chiếu hoặc `null`; không lộ tên/trạng thái sản phẩm) |
| `GET /api/admin/quotation-requests[?coordination=1 hoặc waiting]`, `GET …/:id`, `POST …/:id/cancel` | BQL       | Hủy cần lý do                  |

Cấu trúc: [quotations.controller.ts](../../apps/api/src/modules/quotations/quotations.controller.ts) → [quotations.service.ts](../../apps/api/src/modules/quotations/quotations.service.ts) (cửa vào mỏng, không chứa logic, giữ chữ ký cũ cho controller và seed) → bốn dịch vụ theo ca sử dụng, mỗi tệp dưới 450 dòng: [request-drafting.service.ts](../../apps/api/src/modules/quotations/request-drafting.service.ts) (khách soạn, gửi, sao chép; đếm nhà vườn phù hợp), [request-lifecycle.service.ts](../../apps/api/src/modules/quotations/request-lifecycle.service.ts) (hủy, đóng sớm, nhờ BQL điều phối, gia hạn, quyền ảnh, phản ứng khi khóa tài khoản), [bidding.service.ts](../../apps/api/src/modules/quotations/bidding.service.ts) (nhà vườn chào giá, rút, từ chối) và [request-query.service.ts](../../apps/api/src/modules/quotations/request-query.service.ts) (danh sách, chi tiết cho khách, BQL, nhà vườn; chỉ đọc). Phần dùng chung là hàm thuần: [request-guards.ts](../../apps/api/src/modules/quotations/request-guards.ts) (kiểm tra chủ sở hữu và giai đoạn), [request-targets.ts](../../apps/api/src/modules/quotations/request-targets.ts), [request-views.ts](../../apps/api/src/modules/quotations/request-views.ts) (hình dạng JSON), [request-format.ts](../../apps/api/src/modules/quotations/request-format.ts). Dữ liệu qua repository và query builder của TypeORM: [rfq-lines.ts](../../apps/api/src/modules/quotations/rfq-lines.ts) (dòng yêu cầu/chào giá, `upsert` bằng `orUpdate`) và [bid-revision.service.ts](../../apps/api/src/modules/quotations/bid-revision.service.ts) (đề nghị chỉnh sửa, ghép giá mục tiêu trong bộ nhớ) không còn SQL thô → [bid-deadline.ts](../../apps/api/src/modules/quotations/bid-deadline.ts) (quy tắc thời điểm nhận chào giá dùng chung giữa danh sách, bảng việc nhà vườn, truy vấn `sweep` và lệnh gửi chào giá) + [request-rules.ts](../../apps/api/src/modules/quotations/request-rules.ts) (bảng chuyển tiếp CT-01…CT-09 dạng hàm thuần, `bidIsExpired`, hạn mặc định, “bước kế tiếp”) → [request-locker.ts](../../apps/api/src/modules/quotations/request-locker.ts) (khóa gốc, `settle`, `sweep`) → entity.

Vườn rút chào giá thì khách mua được báo (`bid.withdrawn`). Chấp nhận chào giá, tự chia và chấp nhận phương án đều yêu cầu email đã xác minh (`403 EMAIL_NOT_VERIFIED`). Lượt quét nền xử lý từng yêu cầu riêng, nên một bản ghi lỗi không chặn các yêu cầu còn lại.

## Kiểm soát đồng thời và thời gian (QUO-03, KT-07, KT-08)

1. Mỗi lệnh ghi là một giao dịch.
2. **Khóa bản ghi gốc**: yêu cầu là gốc của cụm lời mời, chào giá, phương án, đơn, phần phân bổ; mọi lệnh ghi khóa dòng yêu cầu bằng `pessimistic_write` trước khi đọc lại trạng thái (QT-DT-02), nên các lệnh trên cùng yêu cầu chạy lần lượt và không có khóa chéo.
3. **Số phiên bản** trên chào giá và phương án: lệnh dựa trên bản đã xem bị 409 kèm dữ liệu mới (QT-DT-03).
4. **Ràng buộc duy nhất** là chốt chặn cuối: `bids(requestId, artisanId)`, `orders(requestId)`.
5. **Trạng thái theo thời gian không lưu**: giai đoạn nhận chào giá tính từ `bidDeadline` và `bidsClosedAt` trong [bid-deadline.ts](../../apps/api/src/modules/quotations/bid-deadline.ts); theo TC-07 của SRS, yêu cầu vẫn còn nhận chào giá tại **đúng thời điểm hạn** (`now <= bidDeadline` trên bộ nhớ và `bidDeadline >= :now` ở SQL) và đồng bộ giữa danh sách của khách/nhà vườn/BQL, `GET /api/my/work` (`orders.service.ts`) lẫn lệnh `PUT /api/my/invitations/:id/bid`. Chào giá hết hiệu lực khi quá ngày hết hiệu lực hoặc ngày giao được (theo ngày Việt Nam). Chuyển tiếp do hệ thống (Không thành, chào giá/phương án hết hiệu lực) được ghi ở lần truy cập kế tiếp (KT-08): mỗi lần đọc danh sách/bảng việc gọi `RequestLocker.sweep(scope?)`, dùng `findDueRequestIds` chỉ lọc các bản ghi thực sự đến hạn cần quyết toán (bỏ qua yêu cầu đã đóng nhận khi vẫn còn chào giá hợp lệ) và xả hết theo từng lô 200 dòng (`SWEEP_BATCH_SIZE = 200`) để không bỏ sót khi quá 200 bản ghi đến hạn đồng thời vẫn giữ nguyên bộ lọc, thứ tự và phân trang; mỗi lần ghi `settle` dưới khóa gốc. Đồng hồ được tiêm (`Clock`) nên kiểm thử đặt được thời gian. Nhà vườn bị tạm khóa → chào giá còn hiệu lực thành Hết hiệu lực; khách mua bị khóa → yêu cầu chưa chấp nhận bị hủy (qua `AccountEvents`).

## Dữ liệu và ràng buộc

`quotation_requests` (trạng thái luồng chung với đơn hàng, `version`, các mốc `sentAt/bidsClosedAt/coordinationRequestedAt`), `quotation_invitations` (danh sách nhận chốt lúc gửi, `declinedAt`), `bids` (đơn giá, số lượng, ngày, `status`, `version`), lịch sử ở `status_history`. Tiền là số nguyên đồng; ngày lịch là kiểu `date`; thời điểm lưu UTC.

## Cách kiểm tra và kết quả

Chạy `npm run test` và `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) gọi HTTP vào API và PostgreSQL thật (Nháp thiếu trường và sửa từng phần, yêu cầu đã gửi bị khóa, chào giá kín, thiếu/cũ phiên bản, chấp nhận/sửa/rút/hủy đồng thời và rollback). Quy tắc hạn nhận chào giá được kiểm riêng bằng [bid-deadline.spec.ts](../../apps/api/src/modules/quotations/bid-deadline.spec.ts) (unit) và [bid-deadline.test.mjs](../../tests/integration/bid-deadline.test.mjs) (integration với đồng hồ cố định ngay trước, đúng và sau hạn trên các danh sách/lệnh gửi chào giá, cộng ca trên 200 bản ghi gồm yêu cầu đã đóng nhận còn chào giá hợp lệ). Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

KB-03 và KB-04 đã đi qua UI giữa khách mua, nhà vườn và BQL; kiểm đồng thời còn được bao phủ bởi bộ integration, không có E2E riêng cho TC-08. HTTPS và môi trường triển khai chưa được kiểm trong lượt local. Gia hạn hạn nhận chào giá (QT-BG-20) đã làm ở vòng 9, xem mục dưới; Phase 0 chuyển quét hết hạn sang tác vụ nền định kỳ. Nháp có cột nullable; ràng buộc CSDL buộc dữ liệu đầy đủ khi `sentAt` có giá trị. Migration hoàn tác từ chối nếu còn nháp thiếu trường để tránh mất dữ liệu.

## Dữ liệu demo bổ sung

Bộ mở rộng tạo thêm 12 yêu cầu ở đủ sáu trạng thái thông qua QuotationsService/OrdersService, thêm ba khách mua demo và các chào giá có số lượng/quy cách/ngày cụ thể. Không INSERT trực tiếp trạng thái đích. Lệnh bổ sung nhận diện cả tiêu đề cũ có tiền tố và tiêu đề mới theo loài hoa, mục đích để không tạo trùng; không sửa các yêu cầu đang có. Nhãn “(demo)”, “minh họa” do bộ khởi tạo cũ ghi vào dữ liệu được sửa một lần trong CSDL bởi migration [clean-demo-copy](../../apps/api/src/database/migrations/1796200400000-clean-demo-copy.ts), kể cả tiêu đề đã sao chép vào đánh giá và thông báo; trình duyệt không còn sửa chữ trong phản hồi API. Migration chỉ khớp nguyên câu do bộ khởi tạo sinh ra, nên mã tra cứu, địa chỉ đăng nhập và nội dung trao đổi giữ nguyên. Ca kiểm thử: [clean-demo-copy.test.mjs](../../tests/integration/clean-demo-copy.test.mjs). Các màn hình nghiệp vụ hiện đã triển khai; cách nạp dữ liệu phát triển và giới hạn production ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Lọc “Đến lượt bạn” ở danh sách của khách mua (vòng 9, A4)

Danh sách `GET /api/quotation-requests` nhận thêm `turn=1`: chỉ yêu cầu đang đến lượt khách mua quyết định. Điều kiện lọc **nằm ở CSDL**, không lọc sau khi lấy trang, nên tổng (`total`) và phân trang luôn khớp danh sách. Điều kiện đúng bằng điều kiện đặt `nextStep.actor = 'buyer'`: nháp; hoặc đang Nhà vườn chào giá mà khách chưa nhờ BQL điều phối; hoặc có phương án đang chờ khách duyệt. Hai bản của cùng quy tắc nằm cạnh nhau ở [request-rules.ts](../../apps/api/src/modules/quotations/request-rules.ts) (`isBuyerTurn` và `buyerTurnWhere`, bản sau dựng bằng truy vấn con của query builder nên không phụ thuộc cách đặt dấu nháy của một hệ quản trị); kiểm thử tích hợp [buyer-turn.test.mjs](../../tests/integration/buyer-turn.test.mjs) so kết quả lọc với nhãn `nextStep` của danh sách không lọc ở nhiều trạng thái, và so `total` với số dòng khi phân trang. Giao diện ([buyer.tsx](../../apps/web/src/features/quotations/buyer.tsx)): ô “Chỉ yêu cầu đến lượt bạn” trong form bộ lọc, giữ trên URL (`?den-luot=1`, kết hợp được với `tim` và `trang-thai`), nên tải lại hay chia sẻ liên kết vẫn còn bộ lọc. E2E ở [round9.spec.ts](../../tests/e2e/round9.spec.ts).

## Gia hạn hạn nhận chào giá (QT-BG-20, vòng 9 B2)

**Trạng thái: đã triển khai và kiểm tra** (integration [bid-extension.test.mjs](../../tests/integration/bid-extension.test.mjs), 7 ca; E2E [round9.spec.ts](../../tests/e2e/round9.spec.ts) ở 390 và 1440 px). Khách mua dời hạn nhận chào giá khi yêu cầu còn **Đang nhận**.

**Khi nào.** `POST /api/quotation-requests/:id/extend-bidding` `{ bidDeadline }` chỉ cho khách mua sở hữu, khi trạng thái Đã gửi hoặc Nhà vườn chào giá, chưa đóng sớm và giờ máy chủ còn trước hạn hiện tại. Sau hạn, sau đóng sớm hoặc nhờ điều phối: 409 `BIDDING_CLOSED`; trạng thái khác (nháp, đã hủy, Không thành, đã chấp nhận…): 409 `REQUEST_CLOSED` — đúng các lỗi giai đoạn mà nộp chào giá đang dùng, vì cùng gọi `assertAcceptingBids`. Hạn mới phải **muộn hơn hạn hiện tại** và qua cùng quy tắc như lúc tạo yêu cầu (sau thời điểm hiện tại, không muộn hơn hết ngày cần giao): hàm dùng chung `bidDeadlineError` ở [request-rules.ts](../../apps/api/src/modules/quotations/request-rules.ts), không sao chép. Gia hạn nhiều lần được; hạn ban đầu (`originalBidDeadline`, cột mới) ghi một lần ở lần đầu.

**Đồng thời (TC-07).** Lệnh chạy dưới khóa dòng yêu cầu như mọi lệnh ghi. Một chào giá phút chót và một lần gia hạn tuần tự hóa: bên ghi trước thắng, bên sau đọc lại hạn đã chốt. Không dùng `version` của yêu cầu cho lệnh này vì mỗi chào giá mới cũng tăng nó và sẽ làm lần gia hạn hợp lệ bị 409 oan; “phiên bản” ở đây là chính hạn đã chốt (hạn mới phải muộn hơn nó, nên bấm hai lần cùng một hạn thì lần hai bị 422).

**Chào giá đã nộp** giữ nguyên trạng thái, số liệu và ngày hết hiệu lực riêng. Chào giá có ngày hết hiệu lực **trước ngày của hạn mới** mang nhãn “Giá hết hiệu lực trước hạn mới” (`expiresBeforeDeadline`, tính khi đọc, không lưu); khách mua vẫn chấp nhận được đến hết ngày hiệu lực của nó, còn nhà vườn được báo để cập nhật (sửa chào giá với ngày muộn hơn thì hết nhãn; ngày cũ bị 422 như luật nộp chào giá). **Thông báo** (cùng giao dịch): mọi nhà vườn được mời, kể cả người đã từ chối (QT-BG-12), nhận `request.bid_extended`; nhà vườn có chào giá bị nhãn nhận `request.bid_extended_stale` thay cho thông báo chung.

**Giao diện.** Chi tiết yêu cầu của khách ([buyer.tsx](../../apps/web/src/features/quotations/buyer.tsx)): vùng gập “Gia hạn nhận chào giá” có mũi tên đổi hướng khi mở, vùng chạm tối thiểu 44 px và ô `datetime-local` (giờ Việt Nam, có `min` và `max`) và `Command` có `confirm` (không rút ngắn lại được), chỉ hiện khi còn Đang nhận. Cả khách mua và nhà vườn thấy “Đã gia hạn từ HH:mm dd/mm/yyyy” ngay dưới hạn nhận (`DeadlineValue` ở [progress.tsx](../../apps/web/src/features/quotations/progress.tsx)). Ô “Ngày hết hiệu lực” của nhà vườn mặc định theo ngày hạn mới khi chào giá cũ bị nhãn.

| Mã ca (nhóm đặt) | Điều kiện nghiệm thu                                                                                                                                                                      | Bằng chứng       |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| AC-BG20-1        | Chỉ khách mua sở hữu gia hạn; khách khác, nhà vườn, BQL 403, chưa đăng nhập 401, yêu cầu không tồn tại 404; hạn không đổi                                                                 | integration      |
| AC-BG20-2        | Thành công: hạn mới lưu, hạn gốc giữ từ lần đầu qua nhiều lần gia hạn, có dòng lịch sử, nhà vườn thấy cả hai hạn                                                                          | integration, E2E |
| AC-BG20-3        | Hạn mới không muộn hơn hạn hiện tại, không sau thời điểm hiện tại, quá hết ngày cần giao, sai định dạng hoặc thiếu: 422 theo trường; đúng cuối ngày cần giao được                         | integration      |
| AC-BG20-4        | Sau hạn, sau đóng sớm, đã hủy, nháp, đã chấp nhận, hết hạn không chào giá: bị từ chối bằng lỗi giai đoạn sẵn có                                                                           | integration, E2E |
| AC-BG20-5        | Chào giá đã nộp giữ nguyên; nhãn đúng chỗ ở cả hai phía; mọi nhà vườn được mời (kể cả đã từ chối) được báo, người có nhãn nhận thông báo riêng; sửa với ngày cũ bị 422, ngày mới hết nhãn | integration, E2E |
| AC-BG20-6        | Gia hạn tranh chào giá phút chót: cả hai thứ tự cho kết quả nhất quán; hai lần gia hạn đồng thời cho hạn muộn nhất, hạn gốc đúng                                                          | integration      |

Sửa kèm theo: `NotificationsService.notify` cắt tiêu đề và nội dung theo độ dài cột (160 và 400) để tiêu đề yêu cầu dài không làm hỏng giao dịch gốc.

## Vòng 10: đồng bộ danh sách, thẻ đếm và bộ lọc tự áp dụng (22/11/2026)

Các danh sách yêu cầu của khách mua ([buyer.tsx](../../apps/web/src/features/quotations/buyer.tsx)), lời mời của nhà vườn ([artisan.tsx](../../apps/web/src/features/quotations/artisan.tsx)) và điều phối của BQL ([admin.tsx](../../apps/web/src/features/quotations/admin.tsx)) dùng chung `ListRow` (`accent="turn"`, `StatusPill`), `Notice` và bộ lọc tự áp dụng không cần nút “Áp dụng bộ lọc” (ô chọn và checkbox `useSyncedState` cập nhật ngay, ô tìm kiếm debounce 300 ms, chip bộ lọc + `Xóa bộ lọc`). Màn hình khách mua mở đầu bằng dải 3 thẻ đếm `BuyerOverviewTiles` dẫn thẳng tới danh sách đã lọc ([workspace.md](workspace.md)). Vòng 10.1 bổ sung giữ dấu cách khi gõ và thay thế mục lịch sử trình duyệt (`replace: true`) cho ô tìm kiếm `ListFilters`, cùng khóa phụ `id DESC` trong phân trang báo giá ([quotations.service.ts](../../apps/api/src/modules/quotations/quotations.service.ts)). Kiểm E2E tại [round9.spec.ts](../../tests/e2e/round9.spec.ts) và [round10.spec.ts](../../tests/e2e/round10.spec.ts).

## Hoàn thiện nháp, chi tiết báo giá và liên kết thông báo

- **Lưu nháp thiếu trường & trải nghiệm chi tiết yêu cầu ([draft.tsx](../../apps/web/src/features/quotations/draft.tsx), [buyer.tsx](../../apps/web/src/features/quotations/buyer.tsx), [artisan.tsx](../../apps/web/src/features/quotations/artisan.tsx)):** Nút `Lưu nháp` gắn `formNoValidate` để khách mua lưu bản nháp dở dang dù chưa điền hết các trường bắt buộc lúc gửi. Trên trang chi tiết khách mua, thông báo `?da-gui=1` đặt lên đầu ngay trên thanh tiến trình; ảnh tham khảo hiển thị dạng lưới thumbnail (`Photo`) mở ảnh gốc ở tab mới (`target="_blank" rel="noreferrer"`, đồng bộ với màn hình nhà vườn); các chào giá còn hiệu lực nhưng thiếu số lượng (`!coversRequest`) có dòng giải thích lý do chưa chấp nhận trực tiếp; biểu mẫu gia hạn hạn nhận kiểm tra rỗng trước khi đổi sang ISO.
- **Lập phương án điều phối BQL ([admin.tsx](../../apps/web/src/features/quotations/admin.tsx)):** Các ô số lượng chưa gán (`0`) dùng tên trường `unused.<bidId>` thay vì `lines.-1.quantity` và khi tổng bằng `0` hoặc vượt yêu cầu, form chuyển tiêu điểm về `input[type="number"]` đầu tiên.
- **Liên kết thông báo theo vai trò, dọn tệp và tìm kiếm ([request-locker.ts](../../apps/api/src/modules/quotations/request-locker.ts), [request-drafting.service.ts](../../apps/api/src/modules/quotations/request-drafting.service.ts), [request-query.service.ts](../../apps/api/src/modules/quotations/request-query.service.ts)):** `RequestLocker.end` tách thông báo `request.cancelled` / `request.unfulfilled` với `link: /yeu-cau-bao-gia/:id` cho khách mua và `/quan-ly/yeu-cau-nhan-duoc/:id` cho nhà vườn. Xóa bản nháp dọn tệp ảnh sau commit qua `purgeFiles`; tìm kiếm thoát ký tự `LIKE` qua `escapeLike`. Kiểm thử trong [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) và [review-fixes.spec.ts](../../tests/e2e/review-fixes.spec.ts).

## Đơn vị, ảnh và gửi lệnh trong Phase 0

Từ chi tiết sản phẩm, **Yêu cầu báo giá** điền sẵn một trong sáu đơn vị `canh`, `bo`, `chau`, `lang`, `cay` và `hop`. Ô chọn nhà vườn nhận dữ liệu tìm không dấu từ API gợi ý. Ảnh tham khảo chỉ mở được với khách sở hữu, nhà vườn đang hoạt động có lời mời chưa từ chối và BQL. Xem [chính sách ảnh](media.md).

Frontend gắn UUID v4 vào `Idempotency-Key` khi gửi RFQ, nộp chào giá, chấp nhận chào giá/phương án, xác nhận nhận hàng hoặc chấp nhận điều phối lại. API yêu cầu header với các lệnh chấp nhận và xác nhận. Gửi RFQ và nộp chào giá hỗ trợ header cho các trình gọi cũ. Lặp cùng khóa và nội dung trả lại phản hồi thành công trong 24 giờ. Cùng khóa khác nội dung trả 409 `IDEMPOTENCY_KEY_REUSED`. Quota gửi RFQ là 10 lần/giờ/khách mua. Phát lại một phản hồi đã lưu không tính thêm quota.

## Cập nhật Phase 0 & Phase 1

- **Quyền xem ảnh RFQ của nhà vườn đã từ chối (`QT-BG-12`):** Chính sách đọc ảnh `quotation-request` trong [RequestLifecycleService](../../apps/api/src/modules/quotations/request-lifecycle.service.ts) giữ quyền xem ảnh mẫu khi nhà vườn được mời xem lại yêu cầu dù đã chọn từ chối lời mời (`declinedAt IS NOT NULL`), nhưng vẫn chặn khi yêu cầu còn ở trạng thái `draft`.
- **Nhân viên vườn & thời gian phản hồi:** Nhân viên vườn (`artisan_staff`) được mời xử lý báo giá cho nhà vườn mình qua `resolveFarmProfile`. Khi nộp chào giá (`submitBid`), hệ thống tính lại `medianResponseMinutes` trên `farm_metrics` ([reviews](reviews.md)).

## Yêu cầu nhiều dòng và thương lượng trong Phase 3

Khách thêm đến 20 dòng hoa trong bản nháp và chọn khung giờ nhận. Cả sáu đơn vị đều được dùng theo [đặc tả thương mại](../srs-commercial.md#55-b2b-wholesale-multi-line-rfq--bidding-rfq). Với yêu cầu gửi chung, hệ thống mời các nhà vườn đủ điều kiện theo phân loại của từng dòng. Khách có thể gửi chỉ định từ một đến năm vườn. Mỗi vườn báo giá các dòng có thể đáp ứng và chỉ đọc giá của chính mình. Yêu cầu nhận tối đa mười ảnh tham khảo riêng tư.

[Chuyển đổi dữ liệu RFQ](../../apps/api/src/database/migrations/1795736900000-commercial-rfq-lines.ts) tạo dòng cho yêu cầu và báo giá cũ đủ trường. Các trường tóm tắt tiếp tục phục vụ API một dòng và danh sách hiện có. Các dòng mới giữ phân loại, số lượng, biến thể tham chiếu nếu có và quy cách. Bên mua có thể đề nghị sửa giá theo dòng hoặc ngày giao một lần trong hạn. Khi vườn chấp nhận, phiên bản chào giá tăng. Cả hai thao tác lưu lịch sử và gửi thông báo.

Trong **Tự chia đơn cho các nhà vườn**, khách nhập số lượng theo từng dòng và vườn. Thiếu hàng ở bất kỳ dòng nào cần khách xác nhận rõ. Yêu cầu `POST /api/quotation-requests/:id/accept-split` cần khóa chống lặp và kiểm tra lại phiên bản chào giá trong giao dịch tạo đơn. Xem [xử lý phần việc](orders.md) và [hộp thư theo yêu cầu](messaging.md).

Khách có thể nhờ BQL điều phối yêu cầu gửi chung. BQL nhập số lượng từng dòng theo nhà vườn và gửi phương án có phiên bản chào giá. Nếu thiếu một dòng, khách xác nhận chấp nhận thiếu trước khi tạo đơn. Việc chấp nhận vẫn dùng khóa yêu cầu và cơ chế giữ lô chung với tự chia.

## So sánh chào giá, thanh năng lực phân bổ và tiến trình máy trạng thái (Việc 3)

- **Tiến trình máy trạng thái ([progress.tsx](../../apps/web/src/features/quotations/progress.tsx)):** `Stepper` đồng bộ nhãn bước kết thúc khi đơn hàng đạt trạng thái `delivered` (`Hoàn tất`), thống nhất giữa tổng quan khách mua và chi tiết yêu cầu/đơn hàng.
- **Bảng so sánh chào giá & tự chia nhiều hộ ([bid-comparison.tsx](../../apps/web/src/features/quotations/bid-comparison.tsx)):** Hiển thị triện `<Seal>` cho nhà vườn đã xác minh, thanh tỷ lệ đáp ứng theo dòng và ma trận `BuyerSplitMatrix` tính trực tiếp mức phân bổ so với nhu cầu để hỗ trợ chia nhiều hộ mà vẫn giữ khóa/chống lặp và kiểm tra tại backend.
- **Thanh năng lực phân bổ trên màn hình điều phối BQL ([quotations/admin.tsx](../../apps/web/src/features/quotations/admin.tsx), [allocation-capacity.module.css](../../apps/web/src/features/quotations/allocation-capacity.module.css)):** Khi lập phương án điều phối đơn lớn, giao diện hiển thị thanh năng lực theo từng vườn và tổng mức đáp ứng theo dòng kèm cảnh báo trực quan khi vượt ngưỡng chào hoặc thiếu nhu cầu; nút `"Lưu phương án"` vẫn mở để không chặn quy trình xử lý và mọi kiểm tra ràng buộc vẫn do API thực thi (E2E tại [buyer-workspace.spec.ts](../../tests/e2e/buyer-workspace.spec.ts) và [admin-workspace.spec.ts](../../tests/e2e/admin-workspace.spec.ts)).

## Kiểm tra khi chào và chia đơn

[Gửi chào giá](../../apps/api/src/modules/quotations/bidding.service.ts) và chốt đơn đều kiểm tra [điều kiện giao dịch](artisans.md#điều-kiện-nhận-giao-dịch). [Màn điều phối](../../apps/web/src/features/quotations/admin.tsx) đặt hạn hiệu lực, số lượng tối đa và giá ngay tại ô chia. Khi nhập, phần tổng cập nhật tiền tạm tính và lượng còn thiếu hoặc vượt theo đơn vị từng dòng. Máy chủ vẫn kiểm tra lại khi lưu và chốt.

## Giao diện phân bổ điều phối và chào giá nhà vườn (20/12/2026)

- **Lập phương án điều phối** ([admin.tsx](../../apps/web/src/features/quotations/admin.tsx), [allocation-capacity.module.css](../../apps/web/src/features/quotations/allocation-capacity.module.css)):
  - Ô nhập số lượng cho từng nhà vườn bắt đầu rỗng với `placeholder="0"` thay vì điền sẵn số `0`; giữ nguyên toàn bộ kiểm tra đầu vào và kiểm tra phía máy chủ.
  - Nút `"Điền gợi ý phân bổ"` gọi trực tiếp `/api/admin/requests/:id/plan-suggestion` và điền ngay số lượng gợi ý vào các ô nhập để điều phối viên sửa lại trước khi lưu, kèm nút `"Xóa số đã nhập"` và thông báo toast.
  - Thanh năng lực theo từng vườn và từng dòng hoa chỉ hiển thị khi số lượng phân bổ lớn hơn 0.
  - Hợp nhất hai vùng tóm tắt thành một thanh tóm tắt dính cuối bảng (`"X / Y đơn vị · Z đ"`) kèm nút `"Lưu phương án"`.
- **Chào giá nhà vườn** ([artisan.tsx](../../apps/web/src/features/quotations/artisan.tsx)): kết quả lưu chào giá hiển thị qua toast (`notify.success`) thay cho dòng chữ nội tuyến.

## Tách dữ kiện thành nhóm dễ đọc ở chi tiết yêu cầu (20/12/2026)

Chi tiết yêu cầu không còn là một khối chữ liền: "Nội dung yêu cầu" (khách mua, BQL và nhà vườn nhận lời mời, ở [buyer.tsx](../../apps/web/src/features/quotations/buyer.tsx) và [artisan.tsx](../../apps/web/src/features/quotations/artisan.tsx)) chia thành hai nhóm có tiêu đề nhỏ: **Hàng cần** (các dòng hoa, quy cách, phân loại, số lượng, đơn giá mong muốn) và **Giao nhận & liên hệ** (ngày cần giao, hạn chào giá, khung giờ, nơi nhận, người liên hệ, điện thoại bấm gọi, email bấm gửi). Mỗi nhóm dùng [FactList](../../apps/web/src/components/fact-list.tsx) (nhãn nhỏ nhạt trên, giá trị đậm dưới) thay cho lưới `dl` 50/50 và dòng "tên · điện thoại · email". Quy cách chỉ in một lần dưới dạng khối trích dẫn, bỏ khi nó lặp lại ghi chú của dòng hoa đã hiện ngay trên (yêu cầu nhiều dòng tự lấy quy cách dòng đầu làm quy cách chung). Nút "Nhắn tin với khách mua" nằm ở hàng tiêu đề panel; dòng mã yêu cầu/trạng thái lặp đã bỏ vì đầu trang đã có.

- "Tiến trình": thanh sáu bước đứng trước, rồi một `Notice` "Bước tiếp theo" (người thực hiện in đậm + một câu); dải trạng thái đầu trang vẫn có dạng gọn của cùng nội dung.
- Ô số lượng phân bổ của điều phối viên và khách tự chia đơn: mức tối đa, đơn giá và hạn hiệu lực là ba dữ kiện nhỏ ngay dưới ô nhập (`BidTerms` trong [rfq-lines.tsx](../../apps/web/src/features/quotations/rfq-lines.tsx)) thay cho chuỗi hint dài; form phương án nhóm lại thành "Phân bổ theo nhà vườn" và "Ghi chú". Chỉ đổi trình bày, không đổi API hay kiểm tra khi lưu.

## Tách lượt điều phối của BQL (22/12/2026)

`GET /api/admin/quotation-requests` phân biệt hai hàng chờ của yêu cầu đã nhờ điều phối và còn mở:

| Tham số                | Ý nghĩa                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `coordination=1`       | BQL phải làm: chưa có phương án nào đang chờ khách (gồm chưa lập, đang nháp, khách đã từ chối) |
| `coordination=waiting` | Phương án đã gửi, đang chờ khách quyết định                                                    |

Cả hai xếp theo lúc khách nhờ điều phối, cũ trước. Điều kiện nằm ở CSDL (`coordinationWhere` trong [request-rules.ts](../../apps/api/src/modules/quotations/request-rules.ts)) và dùng chung với [bảng việc BQL](orders.md#bang-viec-bql). Kiểm thử: [admin-overhaul.test.mjs](../../tests/integration/admin-overhaul.test.mjs).

## Tự chia đơn (23/12/2026)

Trang yêu cầu của khách mua hiện mỗi nhà vườn một hàng (số lượng, tối đa, đơn giá, hiệu lực), cùng kiểu với màn Điều phối ([rfq-lines.tsx](../../apps/web/src/features/quotations/rfq-lines.tsx)). Quy tắc kiểm tra và API không đổi.

## Bố cục trang (23/12/2026)

Chi tiết yêu cầu (khách mua) và yêu cầu nhận được (vườn): tiến trình là dải ngang ở đầu cột chính; trạng thái, hạn và hành động ở cột phải. Ghi chú của vườn và đề nghị sửa chào giá mở trong ngăn kéo từ nút trên từng dòng. Tạo yêu cầu có cột "Tóm tắt yêu cầu" cập nhật theo ô đang nhập và thanh nút dính đáy.

Danh sách của khách mua: "Đến lượt bạn" là chip bật/tắt trong thanh lọc; số đơn sỉ trễ hạn là liên kết sang trang Đơn sỉ, đặt tách bên phải; chưa có yêu cầu thì mời "Tạo yêu cầu", đang lọc mà không có kết quả thì có nút bỏ lọc. Chào giá hiển thị mỗi vườn một khối (tổng tiền, ngày giao, nút; bên dưới từng loại hoa với phép tính).

Khách chưa có yêu cầu nào thấy ba bước đặt sỉ và nút "Tạo yêu cầu" ngay bên dưới, không có thanh lọc; rỗng do lọc thì chỉ có câu ngắn và nút bỏ lọc.
