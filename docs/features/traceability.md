# Nhật ký sản xuất và QR theo lô

## Trạng thái và phạm vi

**Backend và giao diện truy xuất/quản lý lô cho nhà vườn và BQL đã triển khai** (TRC-01, TRC-02; [SRS](../srs.md)). Bao gồm lô, mốc có ảnh, công bố/đóng, QR, trang tra cứu công khai và công cụ BQL thu hồi/khôi phục theo QĐ-13.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn tạo lô rồi thêm mốc bằng multipart tới `POST /api/my/batches/:id/milestones`. Backend kiểm tra chủ lô/ngày/ảnh, xử lý ảnh trước giao dịch, sau đó khóa dòng lô và kiểm tra lại trạng thái trước khi ghi mốc + ảnh. Đóng/thu hồi và mọi thao tác sửa lô/mốc/ảnh mốc cùng dùng khóa này. Upload đang xử lý gặp lô vừa đóng/thu hồi nhận 409, không ghi thêm mốc/ảnh. `requestKey` được kiểm tra lại trong khóa để gửi lặp không tạo trùng. QR của mọi sản phẩm cùng lô giống nhau; `GET /api/trace/:code` trả đúng nhật ký lô.

## Frontend

Lớp dữ liệu và lỗi theo trường: lô và mốc nhật ký gọi API qua [manage-api.ts](../../apps/web/src/features/traceability/manage-api.ts) (`saveBatch`, `updateMilestone`, `createMilestone` có tiến trình tải ảnh); lỗi 422 hiện cạnh ô của form lô và form mốc. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Tại [trang tra cứu](../../apps/web/src/features/traceability/pages.tsx), màn hình rộng đặt ảnh đóng bó cạnh biểu mẫu hình tem, với chú thích “Từ bó hoa về tận luống”. Màn hình hẹp ưu tiên ô mã và nút tra cứu. Nhập mã trên tem thật của lô để mở nhật ký tương ứng. Ảnh đóng bó chỉ minh họa nghề, không phải bằng chứng của lô đang tìm.

Mở [trang truy xuất](../../apps/web/src/features/traceability/lot-page.tsx) để xem thông tin người trồng, trạng thái, cảnh báo tạm ngưng nếu có và mốc thu hoạch ngay cùng tem. Bấm **Xem nhật ký** để tới dòng thời gian. [Quản lý lô](../../apps/web/src/features/traceability/manage.tsx) mặc định dùng danh sách dưới 1.000 px và bảng giai đoạn ở màn hình rộng hơn. Có thể chuyển thủ công. Mở lô để đi thẳng tới ghi mốc khi còn được sửa hoặc tem QR khi đã công khai. Mọi sản phẩm cùng lô vẫn dùng chung mã.

`/lo/:code` mở trực tiếp không cần đăng nhập và giữ đúng đường dẫn đã in trong QR. Trang lấy `/api/trace/:code`, hiển thị mã, tên lứa, sản phẩm/nhà vườn, trạng thái, câu chuyện, giống/khu trồng/ngày/sản lượng dự kiến, ngày cập nhật và các mốc theo thứ tự backend trả. Nhật ký đầy đủ có ảnh chính large 3:2 tải trễ theo chương, ảnh phụ dùng thumb; bấm ảnh mở bản large. Lô đóng vẫn đọc được. Nhà vườn tạm ngưng hoặc sản phẩm ẩn không tạo liên kết gãy vì frontend chỉ dựng liên kết khi API trả slug.

[Trang lô](../../apps/web/src/features/traceability/lot-page.tsx) và [nhật ký ở sản phẩm](../../apps/web/src/features/traceability/pages.tsx) tách [API/kiểu dữ liệu](../../apps/web/src/features/traceability/api.ts). `BatchJournal` được trang sản phẩm dùng lại; query key gồm mã lô. Chọn lô khác gọi đúng endpoint và đổi `lo` trong URL, không giữ nhật ký cũ như dữ liệu của lô mới. `/tra-cuu` nhận mã viết tay, cắt khoảng trắng và chuyển chữ hoa rồi mở URL lô.

Ba lỗi 404 có thông điệp riêng: `BATCH_NOT_FOUND` mời kiểm tra mã, `BATCH_NOT_PUBLISHED` mời liên hệ nhà vườn, `BATCH_REVOKED` thông báo quyết định BQL. Cả ba có tra cứu mã khác/kiểm tra lại; lỗi mạng có thử lại. Dữ liệu chứng nhận hiển thị hạn và trạng thái xác minh rõ ràng.

E2E KB-02 đi từ tạo lô trên điện thoại, thêm nhiều ảnh, công bố, tải tem và mở đúng trang truy xuất. Bài kiểm tra riêng phần đọc đổi qua hai lô của cùng sản phẩm, so câu chuyện API/số mốc và kiểm ba lỗi lô. Tem CSS print đã kiểm trong Chromium; chưa kiểm bản in giấy hoặc camera điện thoại thật.

[Quản lý lô](../../apps/web/src/features/traceability/manage.tsx) cho nhà vườn tạo lô, ghi mốc có 1–10 ảnh qua multipart, sửa hoặc xóa mốc trong lô còn ghi được, công bố và đóng. Khi mạng gián đoạn, biểu mẫu giữ khóa gửi để máy chủ nhận ra thao tác lặp. Tem dùng mã lô và QR PNG máy chủ sinh; có tải tệp, in và mở trang truy xuất. E2E ở 390 px đã tạo lô, thêm hai ảnh, công bố, tải và mở trang lô. Chưa thử quét bằng camera điện thoại thật.

Sau rà soát vòng 6, công bố lô, đóng lô, xóa lô nháp, xóa mốc và BQL thu hồi lô đều mở hộp thoại xác nhận nêu hệ quả (QT-CH-06) trước khi gọi API; lý do thu hồi vẫn bắt buộc trong form. E2E KB-02 và ca thu hồi đi qua hộp thoại.

**Vòng 7.** “Tạo lô hoa” ([manage.tsx](../../apps/web/src/features/traceability/manage.tsx)) không còn khóa khi nhà vườn chưa có sản phẩm: nút chỉ khóa lúc đang gọi API; bấm khi chưa chọn được sản phẩm hiện thông báo riêng (chưa có sản phẩm, danh sách đang tải, hoặc tải lỗi) kèm liên kết tới trang sản phẩm và không gọi API. E2E [tec-03.spec.ts](../../tests/e2e/tec-03.spec.ts) dùng một nhà vườn mới đăng ký và được duyệt qua API (chưa có sản phẩm). Nút “Thử lại” trong khung lỗi dùng chung nay có `type="button"`: trước đó nằm trong form thì bấm sẽ gửi form (lỗi có sẵn, phát hiện khi viết E2E ở form yêu cầu báo giá).

[Quản lý lô](../../apps/web/src/features/traceability/admin.tsx) gọi `GET /api/admin/batches`, tìm theo tên/mã và lọc các trạng thái hiện có, gồm cả lô bị thu hồi. Mỗi dòng liên kết đến `/lo/:code`. BQL thu hồi lô đã công bố/đóng qua `POST /api/admin/batches/:id/revoke` với lý do bắt buộc; lý do do API trả về được hiển thị và lô được khôi phục qua `POST /api/admin/batches/:id/restore`. Dùng API hiện có theo SRS §4, §7.4 và QĐ-13; không có tính năng hay hàng đợi báo cáo lô. E2E dùng lô riêng để không thu hồi lô trên trang chủ.

### Quản lý lô theo trạng thái và nhật ký

[Chi tiết lô của nhà vườn](../../apps/web/src/features/traceability/manage.tsx) hiển thị trạng thái, mã lô và điều kiện công bố ngay đầu trang. Danh sách điều kiện đọc câu chuyện và mốc có ảnh từ API chi tiết. Khi bấm **Công bố lô**, API vẫn kiểm tra quyền, trạng thái và điều kiện công bố trước khi ghi. Thao tác xóa nháp hoặc đóng lô nằm trong menu. Nhật ký giữ ảnh và nút chỉnh mỗi mốc theo dòng thời gian.

BQL mở [bảng lô](../../apps/web/src/features/traceability/admin.tsx) để lọc theo tên, mã hoặc trạng thái. Tên lô dẫn tới trang truy xuất và menu dòng điều khiển thu hồi, khôi phục. Hộp thoại thu hồi yêu cầu lý do. API lưu lý do với trạng thái và giao diện tải lại bảng sau khi thành công.

## Backend

| Endpoint                                                                | Quyền              | Ghi chú                                                                  |
| ----------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------ |
| `GET /api/trace/:code`                                                  | công khai          | 404 với mã riêng `BATCH_NOT_FOUND`/`BATCH_NOT_PUBLISHED`/`BATCH_REVOKED` |
| `GET/POST /api/my/batches`, `GET/PUT/DELETE …/:id`, `POST …/:id/publish | close`             | nhà vườn, của mình                                                       | Bảng chuyển trạng thái ở [batch-rules.ts](../../apps/api/src/modules/traceability/batch-rules.ts) |
| `POST/PUT/DELETE …/:id/milestones…`                                     | nhà vườn, của mình | Thêm mốc bắt buộc ảnh                                                    |
| `GET /api/my/batches/:id/qr.png?size=&download=1`                       | chủ lô             | PNG sinh theo yêu cầu bằng gói `qrcode`                                  |
| `GET /api/admin/batches`, `POST …/:id/revoke                            | restore`           | BQL                                                                      | Thu hồi cần lý do; lô công khai cuối của sản phẩm bị thu hồi thì sản phẩm tự Tạm ẩn               |

Số mốc và mốc mới nhất của mỗi lô (danh sách lô của vườn, “Việc cần làm”) đọc bằng repository rồi gom trong TypeScript ở [milestone-summary.ts](../../apps/api/src/modules/traceability/milestone-summary.ts), không dùng hàm gom mảng riêng của PostgreSQL (G09).

QR mã hóa `PUBLIC_BASE_URL + /lo/ + mã lô` ([traceability.service.ts](../../apps/api/src/modules/traceability/traceability.service.ts)); vì chỉ phụ thuộc mã lô — không đổi suốt vòng đời — nên đổi tên lứa/sản phẩm/nhà vườn không làm hỏng tem đã in (QT-TX-06, QT-URL-05). Trạng thái lô đổi qua bảng chuyển tiếp (artisan: Nháp→Đã công bố→Đã đóng; BQL: →Bị thu hồi, khôi phục về trạng thái trước), có khóa dòng khi chuyển và lịch sử trong `status_history`.

## Dữ liệu và ràng buộc

`batches` (`code` duy nhất, một sản phẩm và một nhà vườn mỗi lô, `contentUpdatedAt`), `milestones` (ràng buộc duy nhất `(batchId, requestKey)` cho việc gửi lặp), ảnh mốc `ownerType = 'milestone'` (mỗi mốc luôn giữ ≥ 1 ảnh; xóa ảnh cuối bị 422). Lô, đơn hàng và phần phân bổ là ba khái niệm khác nhau; phần phân bổ chỉ **liên kết** với lô đã công bố ([orders](orders.md)).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Ngày/ảnh/quyền, QR đúng địa chỉ lô, gửi lặp, đóng/thu hồi và upload có hàng rào kiểm thử xác định; xóa hai ảnh đồng thời vẫn giữ ít nhất một ảnh. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Chưa kiểm tra bản in giấy hoặc quét QR bằng camera điện thoại thật. Lần rà local không ghi dữ liệu production; việc nạp lại demo production chờ phê duyệt riêng.

## Nhật ký minh họa có ảnh theo công đoạn

Bộ mở rộng bổ sung mốc cho các lô seed, giữ UUID và mã QR. Lô mới có bảy mốc; ảnh phân biệt đất, cây con, chăm sóc, nụ và đóng gói. Với cây giống, các mốc cuối là tách bầu/xếp khay; chậu giữ nguyên cây. Ảnh AI được ghi rõ trong alt và trang nguồn, không phải bằng chứng truy xuất canh tác thật. Mốc người dùng đã ghi được giữ nguyên. Lệnh/cách xác minh ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Trang truy xuất và quản lý lô theo nhận diện đã duyệt ở [brief](../frontend-redesign.md), giữ tem tròn và đường dẫn QR theo mã lô.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

### Nội dung nhật ký mới và dữ liệu sau rà checkpoint (17–18/11/2026)

[STAGE_NOTES](../../apps/api/src/database/seed/enrichment-content.ts) tách lời mô tả theo công đoạn và loại hoa, thay đoạn `CARE_NOTES` lặp ở mọi mốc. [Enrich](../../apps/api/src/database/seed/enrich.ts) nâng cấp dữ liệu seed một lần theo marker `demo-redesign-content-v4` và đồng hồ `Clock`:

- **Tên (TK-08):** bỏ đuôi “lứa tháng …” khỏi tên sản phẩm; tên lô ghép `<tên sản phẩm> lứa tháng <m/yyyy>` từ tên sản phẩm nên cây giống và chậu giữ đúng dạng. Giống hoa giữ nguyên chữ hoa; câu chuyện dùng ngày `d/m/yyyy` và tách lời theo dạng sản phẩm (cây giống không nói “phân loại và đóng thùng”).
- **Trải ngày quanh hôm nay (TK-09):** ngày thu hoạch dự kiến `expectedHarvestOn` được băm ổn định từ mã lô vào bốn nhóm (đang lớn +15…+60 ngày, sắp thu 0…+14, vừa thu −1…−30, thu lâu −31…−120; lô đã đóng giữ trong −1…−30), rồi tìm ngày gần nhất thuộc `seasonMonths` hiện có (TK-14). Tránh hai lứa cùng sản phẩm rơi vào cùng tháng/năm và giữ `startDate = expectedHarvestOn − 73` không sau hôm nay. Lô có mốc người dùng giữ nguyên. Mốc seed có `doneOn` mới nằm sau hôm nay bị xóa kèm ảnh qua `MediaService.removeAll` để không còn tệp mồ côi.
- **Không lặp ảnh nguồn trong một lô (TK-11):** mỗi ảnh nguồn chỉ gắn tối đa một mốc trong cùng lô; cây giống chỉ có ảnh `stage-soil` (làm đất) và `<key>-seedling` (xuống giống), các mốc sau chỉ có chữ.
- **Bảo vệ dữ liệu người dùng:** giữ nguyên UUID, slug, mã lô, QR và bỏ qua toàn bộ lô có mốc `authorId` khác null hoặc ảnh có `uploaderId` khác null.

Kiểm tra bước dữ liệu: `demo-enrichment.test.mjs` qua 2/2 trên PostgreSQL riêng (bốn nhóm ngày, không mốc tương lai, không lặp ảnh nguồn, giữ nguyên lô có mốc người dùng và chạy lại không nhân đôi); chạy `--enrich-demo` trên CSDL phát triển giữ nguyên 344 sản phẩm, 342 mã lô/QR và còn 1.842 mốc không tệp mồ côi.

## Trang lô chữ ký (lát 3 và sửa sau checkpoint)

Khách quét hoặc mở `/lo/:code` thấy ảnh mốc có ảnh gần nhất toàn khổ (`lastPhoto`, hoặc ảnh sản phẩm nếu chưa có mốc có ảnh), tem mã/ngày/nhà vườn cỡ lớn và tên lứa từ API. Lớp phủ hero dùng gradient tối theo hướng ở nửa dưới sau khối chữ để giữ màu ảnh ban ngày tự nhiên mà vẫn bảo đảm tương phản (`≥ 4,5:1` thân chữ, `≥ 3:1` tiêu đề sau hiệu ứng). Câu dẫn dưới tiêu đề chọn qua [lotLeadSentence](../../apps/web/src/features/traceability/lot-phase.ts) theo dạng/trạng thái lứa (“Bạn đang cầm một bó hoa từ lứa này.” cho cắt cành/bó đã thu; “Lứa này đang lớn tại vườn của \<nhà vườn\>.” khi đang lớn; “Lứa cây giống của \<nhà vườn\>.” cho cây giống), còn nhãn trạng thái dùng [lotPhase](../../apps/web/src/features/traceability/lot-phase.ts) thay chữ nội bộ “Đã công bố”; bảng thông tin hiển thị “Mốc gần nhất” theo ngày `doneOn` cuối trong phản hồi truy xuất, có mốc mới hiện dòng này. Thông tin nguồn ảnh demo được tập trung tại `/nguon-anh`.

Thước ngày ([DayRuler](../../apps/web/src/features/traceability/lot-page.tsx)) nằm trong phần nhật ký tại mọi khổ màn hình. Trên desktop (`≥ 1.024 px`), cao `≤ 72 px` (khoảng `66 px`) và dính ở đầu khung nhìn khi đọc nhật ký nên tự thôi dính trước phần “Người trồng lứa hoa này”; dưới `1.024 px`, thước nằm dưới tiêu đề nhật ký ngay trước chương đầu, không dính (`position: relative`) và cuộn ngang. Mỗi điểm hiển thị “Ngày n” và tên mốc cắt gọn một dòng bằng dấu ba chấm (`text-overflow: ellipsis`, tên đầy đủ nằm ở chương); bấm hoặc nhấn Enter chuyển focus rồi cuộn tới chương (tắt cuộn mượt khi `prefers-reduced-motion`). `IntersectionObserver` tự động đánh dấu chương đang đọc bằng `aria-current="step"` (chấm vàng đèn viền mực, chữ mực), và trả về mốc đầu khi cuộn ngược lên phần mở đầu. Với lứa chưa thu có ngày dự kiến ([isLotOngoing](../../apps/web/src/features/traceability/lot-phase.ts)), thước thêm nút “Hôm nay” (chấm xanh) sau mốc cuối đã làm, nối nét đứt tới điểm cuối “Dự kiến thu \<ngày\>”. [timeline.ts](../../apps/web/src/features/traceability/timeline.ts) tính ngày bằng lịch UTC từ hai trường date-only, không dùng khoảng cách giữa nhãn làm phép đo số ngày.

Các chương giữ đầy đủ mốc và thứ tự API: khoảng cách `64 px` trên desktop, `40 px` trên mobile; ảnh rộng `≤ 520 px` (`≤ 560 px`), tỷ lệ `3:2`, xen trái/phải trên desktop và ảnh trước chữ trên mobile; chương không có ảnh (D-5/TK-11) dùng bố cục chữ một cột gọn có viền mảnh bên trái, không chừa ô ảnh trống. Bảy chương dài khoảng `3,12` màn hình (`2.811 px` ≤ `3,5` màn hình `1.440 × 900`). Lô không có mốc có trạng thái rỗng; chờ tải có khung tĩnh. Ba lỗi mã lô giữ nguyên tên/mã lỗi và hướng xử lý, với tem gạch chéo trên nền đêm.

Phần người trồng lấy ảnh đôi tay/thế hệ từ API nhà vườn theo slug. Nếu nhà vườn tạm ngưng, truy xuất vẫn giữ thông báo và không tạo liên kết khi slug null. Chứng nhận giữ ngày hết hạn và trạng thái xác minh, không coi ảnh demo là chứng nhận canh tác thật.

### In tem và QR

“In tem lô” chỉ bật sau khi `qrcode` 1.5.4 nạp trễ vẽ QR thành công. QR công khai mã hóa origin hiện tại + `/lo/<code>`; điều này giữ nguyên API và không cần quyền truy cập endpoint QR quản lý. QR backend theo `PUBLIC_BASE_URL` không đổi. Cần mở origin công khai đúng trước khi in tem dùng ngoài máy; QR localhost chỉ phục vụ máy đang chạy. Khi thư viện lỗi, trang báo tải lại trước khi in, không in QR trắng.

CSS print ẩn header/footer, hero và các chương, chỉ giữ tem và QR với quiet zone trắng. Tem ghi mã/ngày/nhà vườn, cùng mã cho mọi sản phẩm trong lô. Không ghi dữ liệu, không đổi trạng thái lô khi in. Kiểm bằng trình duyệt ở [signature.spec.ts](../../tests/e2e/signature.spec.ts): đúng tên/số mốc theo API, Enter ở điểm cuối chuyển focus đúng chương, `aria-current="step"` cập nhật khi cuộn qua chương, thước ngày cao `≤ 72 px`, hết dính trước “Giữ lại câu chuyện lứa hoa” ở `1.440 px`, không dính ở `390 px`, lứa đang lớn có điểm “Hôm nay”, canvas có QR và chế độ print chỉ giữ tem. Kiểm ngày qua năm/ngày nhuận, mốc trước bắt đầu, ngưỡng 14/15 ngày và câu dẫn trang lô trong [timeline.test.ts](../../apps/web/src/features/traceability/timeline.test.ts) và [lot-phase.test.ts](../../apps/web/src/features/traceability/lot-phase.test.ts). Chưa kiểm máy in, bản giấy hoặc quét camera thật; không nâng trạng thái hoàn thành KB-02.

## Xem trước nhật ký trong trang hoa (lát 4)

Chọn tab tem trên `/hoa/:slug` ghi `lo` vào URL. [BatchJournal](../../apps/web/src/features/traceability/pages.tsx) gọi cùng API đọc `GET /api/trace/:code` với trang lô và dùng mã lô làm khóa truy vấn. Câu trạng thái dùng `lotPhase` theo ngày Việt Nam. Dải ngày cho biết các ngày có cập nhật, sau đó là ba mốc mới nhất. Khi cần cả câu chuyện, ảnh và chứng nhận, khách mở “Xem trọn câu chuyện lứa này”. E2E KB-02 kiểm tra dữ liệu riêng của hai tab, điều hướng bằng bàn phím và mở URL QR trực tiếp.

## Tra mã và lỗi truy xuất (lát 6)

Khách nhập mã trong tem trên `/tra-cuu`. API tạo mã thật dạng `TT-YYMM-NNNN`, trong đó `YYMM` lấy theo tháng tạo ở Việt Nam và `NNNN` là bốn chữ số. Ví dụ `TT-2611-0001`. Ô nhập cũng nhận mã mẫu có tiền tố `TT-DEMO-`, bỏ khoảng trắng ở đầu/cuối, đổi sang chữ hoa và mở `/lo/:code`.

[TraceError](../../apps/web/src/features/traceability/trace-error.tsx) dùng mã lỗi từ API để chọn tiêu đề riêng cho mã không tồn tại, lô nháp hoặc lô thu hồi. Tem có nét chéo, phần dưới có một câu hướng dẫn hoặc lý do thu hồi từ máy chủ và nút “Tra cứu mã khác”. Lỗi mạng vẫn có “Thử lại”.

## Tiêu đề và khoảng đệm tem (lát 7)

Tiêu đề thẻ trình duyệt theo tên lứa hoặc lỗi truy xuất. Tem lớn và tem in bẻ dòng tên nhà vườn trong một khung hẹp để giữ khoảng cách tới mép tròn. Khung tải dành đủ chiều cao cho phần mở đầu, tránh đẩy footer đang hiện khỏi khung nhìn khi API trả nhật ký.

### Mã lô seed vòng sửa 3

Seed v5 dùng mã `TT-YYMM-NNNN` với `YYMM` theo ngày bắt đầu. Seed kiểm tra mã đã dùng trong CSDL trước khi lưu. API tạo lô tiếp tục tự chọn hậu tố số chưa dùng, CSDL giữ ràng buộc duy nhất cho cả hai nguồn. Lô có mốc do người dùng ghi giữ nguyên kể cả khi có mã cũ. Ô tra cứu tiếp tục nhận tiền tố cũ `TT-DEMO-` nếu vẫn có bản ghi tương ứng.

### Ảnh đầu trang lô

Trình duyệt ưu tiên ảnh của mốc gần nhất. Trên điện thoại, tệp lớn nhất được chọn là `medium` và chiều cao khung ảnh được giới hạn. Nhật ký dưới ảnh đầu chọn theo khung của từng mốc.

Ô mã lô dùng kiểu chữ, đường viền và vòng focus của ô nhập chung. Ảnh đầu sử dụng văn bản thay thế mô tả hình ảnh. Tem, QR và hướng dẫn khi mã không hợp lệ tiếp tục sử dụng dữ liệu và quy tắc hiện có.

Mã tem nhỏ dùng cỡ 11 px. Trên tem nhỏ, ngày dùng dạng ngày/tháng để lọt trong đường viền. Tem ở trang lô và bản in vẫn hiển thị đủ năm. Dải ngày cuộn trong chi tiết sản phẩm có thể nhận focus bàn phím.

## Trang lô vòng sửa 4 (TK-27, TK-29)

Tiêu đề h1 là loài và giống (“Ly Sorbonne hồng”); “Lứa tháng 10/2026” đặt phía trên làm dòng phụ; quy cách (“cắt cành 45 cm”) là một dòng “Quy cách” trong danh sách thông tin cạnh “Giống hoa”. Thẻ trình duyệt ghi “<loài giống>, lứa tháng …”. Tên trong CSDL và API (`name`) không đổi; việc tách tên nằm ở frontend ([lot-name.ts](../../apps/web/src/features/traceability/lot-name.ts)). Các tab lô trong trang sản phẩm hiện tên lứa vì mọi tab cùng một sản phẩm.

Header cố định ở mọi trang. Trang lô có ảnh mở đầu toàn khổ nên header trong suốt trên ảnh cho đến khi cuộn qua 24 px (trang lỗi hoặc đang tải dùng header đặc). Thước ngày dính từ 1.024 px với `top: var(--header-h)`, nên mép trên của thước trùng mép dưới của header ở cả hai chiều cao (96 và 64 px); mỗi chương có `scroll-margin-top` bằng chiều cao thước cộng 8 px và `html` có `scroll-padding-top` theo `--header-h`, nên bấm một ngày trên thước đưa tiêu đề chương xuống ngay dưới thước, không bị che. Kiểm thử [header-hero.spec.ts](../../tests/e2e/header-hero.spec.ts).

## Vòng sửa 5 (20/11/2026 — S-4, S-5, S-10, S-11, S-14, TK-33, TK-34, TK-35)

- **Thống nhất ngưỡng câu dẫn và tem trên điện thoại (S-4, S-5, S-14):** [lotLeadSentence](../../apps/web/src/features/traceability/lot-phase.ts) dùng cùng ngưỡng 14 ngày với `lotPhase` (“đang lớn” khi > 14 ngày, “sắp được cắt” khi 0–14 ngày; kiểm thử tại [lot-phase.test.ts](../../apps/web/src/features/traceability/lot-phase.test.ts)). Đệm trên hero trang lô tính từ `--header-h` ([lot.module.css](../../apps/web/src/features/traceability/lot.module.css)) và mở rộng tem nhỏ trên mobile (`108 px` trong [design.module.css](../../apps/web/src/components/design.module.css)) để tem không giao header ở `360/390/768 px` và chữ không chạm vòng trong ở `390 px` (kiểm E2E trong [header-hero.spec.ts](../../tests/e2e/header-hero.spec.ts)).
- **Chuẩn hóa tiêu đề, câu chuyện lô và canh lề (S-10, S-11, TK-33):** `/tra-cuu` đổi tiêu đề sang “Tra cứu mã lô”; `/lo/:code` dùng “Câu chuyện”, “Người trồng”, “Tem lô và mã QR”; trang sản phẩm dùng “Các lứa gần đây” và hiển thị tem cạnh mốc khi chỉ có một lứa ([pages.tsx](../../apps/web/src/features/traceability/pages.tsx), S-10). Liên kết “Ghé thăm nhà vườn” căn thẳng lề cột (S-11). Seed `enrich.ts` (`demo-redesign-content-v8`) bỏ ngày bắt đầu/thu khỏi đoạn văn `story` vì ngày đã nằm trong bảng thông tin ([demo-enrichment.test.mjs](../../tests/integration/demo-enrichment.test.mjs)).
- **Nhật ký một trục dọc và nhãn thước đầy đủ (TK-34, TK-35):** [lot-page.tsx](../../apps/web/src/features/traceability/lot-page.tsx) và [lot.module.css](../../apps/web/src/features/traceability/lot.module.css) chuyển các chương sang một trục dọc gồm cột trái hẹp (“Ngày N” `Fraunces` + ngày lịch) và cột phải chứa tiêu đề, mô tả, ảnh ngang tối đa `720 px`. Thước ngày dính hiển thị “Ngày N” cùng tên công đoạn xuống dòng đầy đủ không cắt “…”; `ResizeObserver` cập nhật `--ruler-h` lên khối nhật ký để `scroll-margin-top` luôn đặt tiêu đề chương ngay dưới thước. Thang cỡ chữ chuẩn hóa theo token từ [style.css](../../apps/web/src/style.css) (TK-35). Kiểm E2E tại [signature.spec.ts](../../tests/e2e/signature.spec.ts).

## Ảnh công đoạn và tem trên điện thoại (P-2, P-4)

[Seed ảnh công đoạn](../../apps/api/src/database/seed/enrich.ts) đối chiếu nhãn ảnh với màu trong tên lô (hoặc tên sản phẩm). Ảnh hợp màu hoặc ảnh công đoạn không lộ màu hoa có thể vào nhật ký; ảnh mới nhất của nhật ký có thể làm ảnh bìa. Tem hero trên điện thoại dùng chữ nhỏ theo kích cỡ tem và giới hạn tên vườn ở hai dòng. Tên đầy đủ vẫn có trong nội dung lô.

## Vòng 10: đồng bộ danh sách lô trong không gian quản lý (22/11/2026)

Danh sách lô của nhà vườn ([manage.tsx](../../apps/web/src/features/traceability/manage.tsx)) và danh sách quản lý lô của BQL ([traceability/admin.tsx](../../apps/web/src/features/traceability/admin.tsx)) dùng `ListRow`, `StatusPill` và bộ lọc tự áp dụng kèm chip + `Xóa bộ lọc` ([workspace.md](workspace.md)). Vòng 10.1 cập nhật `ListFilters` giữ dấu cách và thay thế lịch sử khi gõ tìm kiếm, đồng thời bổ sung khóa phụ `id DESC` cho truy vấn phân trang lô ([traceability.service.ts](../../apps/api/src/modules/traceability/traceability.service.ts)).

## Sửa ảnh công đoạn, bộ lọc lô công khai và thử lại QR

- **Sửa ảnh công đoạn trên mốc đã tạo ([manage.tsx](../../apps/web/src/features/traceability/manage.tsx)):** Bên trong form sửa mốc (`MilestoneForm`), khi chỉnh sửa mốc đang tồn tại của lô còn chỉnh sửa được (`Nháp`/`Đã công bố`), giao diện nhúng trực tiếp `MediaEditor` (`ownerType="milestone"`, tối đa 10 ảnh) giúp nhà vườn thêm hoặc xóa từng ảnh của công đoạn mà không cần xóa mốc.
- **Lọc `status=public` & tham số thử lại QR ([traceability.dto.ts](../../apps/api/src/modules/traceability/traceability.dto.ts), [traceability.controller.ts](../../apps/api/src/modules/traceability/traceability.controller.ts), [traceability.service.ts](../../apps/api/src/modules/traceability/traceability.service.ts)):** `GET /api/my/batches` chấp nhận thêm `status=public` để trả đồng thời cả lô `published` lẫn `closed` của nhà vườn (dùng khi gắn lô vào phần việc đơn hàng). `QrPanel` khi tải lại tem lỗi dùng tham số cache-bust `&t=<attempt>` (DTO `QrQuery` cho phép `t?: string`) thay cho `&download=1` để ảnh vẫn hiển thị inline.
- **Dọn tệp sau commit & tìm kiếm an toàn:** Xóa lô nháp hoặc xóa mốc nhật ký xóa tệp vật lý sau commit qua `MediaService.purgeFiles`; `listForAdmin` thoát ký tự `LIKE` qua `escapeLike`. Kiểm thử tại [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs) và [review-fixes.spec.ts](../../tests/e2e/review-fixes.spec.ts).

Tìm lô theo tên hoặc mã ở danh sách quản lý dùng hàm PostgreSQL chuẩn hóa dấu, gồm `đ/Đ`. Quan hệ lô → sản phẩm và nhật ký → lô có khóa ngoại. Xem [TraceabilityService](../../apps/api/src/modules/traceability/traceability.service.ts) và [kiến trúc Phase 0](../architecture.md#nền-tảng-thương-mại-phase-0).

## Sổ cái tồn kho lô hoa theo thời gian thực (Phase 1, `FR-TRC-02`, `SC-03`)

- Thực thể `Batch` bổ sung `harvestedQty`, `reservedQty` (`>= 0`), `deliveredQty` (`>= 0`) kèm ràng buộc `CHECK` trong PostgreSQL bảo đảm `reservedQty <= COALESCE(harvestedQty, expectedQty)` ([1795564000000-phase1-commercial.ts](../../apps/api/src/database/migrations/1795564000000-phase1-commercial.ts)).
- Hàm thuần `batchCapacity` trong [batch-rules.ts](../../apps/api/src/modules/traceability/batch-rules.ts) (unit test tại [batch-capacity.spec.ts](../../apps/api/src/modules/traceability/batch-capacity.spec.ts)) tính `availableQty = COALESCE(harvestedQty, expectedQty) - reservedQty` và trả đồng nhất trên `/api/my/batches`, `/api/trace/:code` và danh sách lô công khai của gian hàng. Trang `/lo/:code` ([lot-page.tsx](../../apps/web/src/features/traceability/lot-page.tsx)) hiển thị tồn khả dụng và điểm đánh giá nhà vườn.
- Khi nhà vườn cập nhật `expectedQty` hoặc `harvestedQty` nhỏ hơn `reservedQty` hiện đang giữ cho đơn sỉ, [TraceabilityService](../../apps/api/src/modules/traceability/traceability.service.ts) khóa dòng lô và từ chối bằng `409 BATCH_CAPACITY_BELOW_RESERVED`. Cả `artisan` và `artisan_staff` đang hoạt động đều quản lý được lô của vườn.

## Thanh giai đoạn 5 chặng và nút chia sẻ trên `/lo/:code` (Việc 2, 02/12/2026)

- [lot-page.tsx](../../apps/web/src/features/traceability/lot-page.tsx) và [lot.module.css](../../apps/web/src/features/traceability/lot.module.css) bổ sung thanh 5 giai đoạn ngay dưới hero trang lô (`Làm đất & trồng → Đóng nụ & thắp đèn → Nở hoa → Cắt cành → Đóng bó & rời vườn`), suy diễn tiến độ từ trạng thái lô và các mốc `milestones` thực tế, đánh dấu giai đoạn hiện tại và đặt bằng thẻ `<ul>` (không làm lệch cấu trúc `<ol> > li` của nhật ký chính).
- Khối **Tem lô và mã QR** ở cuối `/lo/:code` bổ sung nút **Chia sẻ nhật ký** sao chép liên kết truy xuất công khai vào clipboard (hoặc mở Web Share API khi trình duyệt hỗ trợ). Kết quả hiện bằng thông báo nổi: “Đã chép liên kết nhật ký lô”, hoặc hiện nguyên liên kết để chép tay khi trình duyệt chặn clipboard.

Lô có tồn khả dụng và sản phẩm có biến thể bán lẻ cùng đơn vị hiển thị **Đặt mua từ lứa hoa này**. API giỏ kiểm tra lô thuộc sản phẩm và giữ số lượng trên lô trong giao dịch thanh toán. [Luồng mua lẻ](retail.md)

## Bảng 6 giai đoạn và ghi mốc ưu tiên điện thoại (Việc 3)

- **Chế độ bảng 6 giai đoạn ([stage-board.ts](../../apps/web/src/features/traceability/stage-board.ts), [stage-board.module.css](../../apps/web/src/features/traceability/stage-board.module.css), [manage.tsx](../../apps/web/src/features/traceability/manage.tsx)):** Trên `/quan-ly/lo`, nhà vườn và nhân viên có thể chuyển giữa danh sách chuẩn và bảng 6 giai đoạn sinh trưởng kèm ảnh mốc gần nhất. Dữ liệu bổ sung chỉ đọc từ `batchSummaries` trong [traceability.service.ts](../../apps/api/src/modules/traceability/traceability.service.ts) trả `expectedHarvestOn`, `latestStage`, `latestMilestoneOn` và `latestPhoto` trên `/api/my/batches`; logic gom nhóm được kiểm chứng qua [stage-board.test.ts](../../apps/web/src/features/traceability/stage-board.test.ts).
- **Form ghi mốc tối ưu thao tác di động ([file-input.tsx](../../apps/web/src/features/workspace/file-input.tsx), [manage.tsx](../../apps/web/src/features/traceability/manage.tsx)):** Hỗ trợ chọn nhanh giai đoạn theo chip trên màn hình hẹp và bật `cameraCapture` (`capture="environment"`) ở ô tải ảnh mốc để chụp ảnh trực tiếp tại luống hoa. Kiểm E2E tại [artisan-workspace.spec.ts](../../tests/e2e/artisan-workspace.spec.ts).

## Trình bày trang lô (Việc 4, 04/12/2026)

Các chương nhật ký ở `/lo/:code` hiện dần khi cuộn (`.reveal`, tắt khi giảm chuyển động hoặc trình duyệt không hỗ trợ). Ảnh mở đầu là ảnh mốc mới nhất nên vẫn xuất hiện lại trong chương của mốc đó; đây là chủ ý. Header trong suốt trên ảnh ngay từ khung đầu để trang không nhảy.

## Mở mã ngay trên đầu trang

Bấm **Tra cứu lô** ở [thanh điều hướng](../../apps/web/src/components/chrome.tsx) rồi nhập mã. Biểu mẫu bỏ khoảng trắng hai đầu, đổi sang chữ hoa và báo sai định dạng ngay tại chỗ. Enter với mã hợp lệ mở `/lo/:code` để API kiểm tra lô. Escape đóng ô nhập, trả tiêu điểm về nút mở. Trang `/tra-cuu` và mã QR vẫn hoạt động độc lập.

Ở màn hình rộng từ 1.000 px, [ảnh đóng bó](../../apps/web/src/features/traceability/pages.tsx) dùng gợi ý 960 px cho ảnh ngang phủ kín cột cao. Cách này tính cả phần bị cắt theo chiều ngang để trình duyệt không kéo giãn bản 768 px. Cột ảnh ẩn trên màn hình nhỏ.

## Nhà vườn tạm ngưng trên trang truy xuất (plans/003)

Trang truy xuất công khai báo "nhà vườn đang tạm ngưng" khi **nhà vườn không ở `active` hoặc tài khoản chủ không `active`** ([traceability.service.ts](../../apps/api/src/modules/traceability/traceability.service.ts), `suspended = artisan.status !== 'active' || account.status !== 'active'`). Trước đây chỉ xét trạng thái tài khoản chủ, nên tạm ngưng nhà vườn (BQL) mà chủ vẫn hoạt động sẽ không hiện cảnh báo. Quyền theo nhà vườn của `/my/batches` nay là `@FarmAccess()` (chủ và nhân viên của nhà vườn `active`). `qrFor` nay chỉ dùng `ownBatch` (nhánh `admin` cũ không bao giờ chạy được vì endpoint `/my/batches/:id/qr.png` vốn chỉ dành cho nhà vườn). Kiểm thử: đang cập nhật.

## Đơn vị của lô đã giữ chỗ

Khi vườn sửa lô đang giữ hàng, [dịch vụ truy xuất](../../apps/api/src/modules/traceability/traceability.service.ts) khóa lô và từ chối đổi đơn vị đã khai báo bằng `409 BATCH_UNIT_RESERVED`. Ví dụ 100 cành đã giữ không thể chuyển thành 100 bó. Khi chốt và đóng gói, [dịch vụ đơn](../../apps/api/src/modules/orders/batch-capacity.ts) kiểm tra lại đơn vị và phân loại của từng lô so với dòng yêu cầu. Xem [ca đổi đơn vị trước khi nhận chào giá](../../tests/integration/commercial-phase3.test.mjs).

## Giao diện chi tiết lô hoa và nhật ký (20/12/2026)

- **Tab chuẩn truy cập** ([manage.tsx](../../apps/web/src/features/traceability/manage.tsx), [stage-board.module.css](../../apps/web/src/features/traceability/stage-board.module.css)): khu vực `Ghi nhật ký · Xem nhật ký · Tem QR` dùng `role="tablist"` / `role="tab"` / `role="tabpanel"` với đường gạch chân nổi bật và hỗ trợ phím mũi tên Trái/Phải, `Home`, `End`. Lô đã có mốc nhật ký mở mặc định ở tab `"Xem nhật ký"`; lô mới chưa có mốc mở ở `"Ghi nhật ký"`.
- **Menu thao tác trên từng mốc**: thay hộp mở rộng `"Sửa hoặc xóa mốc …"` bằng `ActionMenu` thu gọn (`⋯`) với hai lệnh `"Sửa"` (mở form sửa ngay dưới mốc) và `"Xóa"` (hộp thoại xác nhận).
- **Xem ảnh phóng to & sao chép liên kết**: ảnh trong từng mốc mở trực tiếp trong `PhotoViewer` (vuốt, phóng to, nhấn `Esc` đóng); khu vực Tem QR có thêm nút sao chép liên kết truy xuất (`notify.copied`) và dùng `ActionLink tone="quiet"`.
- **Thông báo nổi**: lưu thông tin lô và thêm/cập nhật mốc nhật ký báo kết quả qua toast (`notify.success`); sau khi thêm mốc mới, giao diện tự chuyển sang tab `"Xem nhật ký"`; sau khi bấm `"Công bố lô"`, giao diện tự chuyển sang tab `"Tem QR"` để tải hoặc in tem ngay.

## Dữ kiện lô dễ đọc (20/12/2026)

Trong [manage.tsx](../../apps/web/src/features/traceability/manage.tsx): "Thông tin lô" đặt Dự kiến, Thực thu, Đã giữ chỗ, Đã giao, Còn lại thành `FactList` cạnh con dấu lô thay cho chuỗi ghép bằng dấu "·". Thẻ lô ở bảng giai đoạn gọn hơn: mã lô là thẻ nhỏ, bỏ tên sản phẩm khi tên lô đã chứa nó, số mốc và ngày dự kiến thu là hai dữ kiện cùng một hàng.

Trang truy xuất công khai ([lot-page.tsx](../../apps/web/src/features/traceability/lot-page.tsx)): chứng nhận và khối "Người trồng" dùng `FactList`; xem [catalog](catalog.md#dữ-kiện-tách-khỏi-dòng-chữ-trên-trang-công-khai-20122026).

## Bộ lọc lô của BQL (22/12/2026)

Trang quản lý lô của BQL dùng hàng lọc chung [ListFilters](../../apps/web/src/features/workspace/data.tsx): ô tìm (gợi ý "Tên lô hoặc mã lô…"), trạng thái và "Xóa bộ lọc" trên một hàng ở máy tính. Tham số `tim`, `trang-thai`, `trang` không đổi.

## Danh sách và bảng giai đoạn (23/12/2026)

`/quan-ly/lo` mở ở bảng danh sách; `?xem=bang` mở bảng giai đoạn (mỗi cột 5 lô, “Xem thêm”). Thẻ lô chỉ ghi nhãn trạng thái khi khác “Đã công bố” ([manage.tsx](../../apps/web/src/features/traceability/manage.tsx)).

## Bố cục trang truy xuất (23/12/2026)

Từ 1024 px mỗi mốc nhật ký đặt chữ bên trái, ảnh lớn bên phải. Lối tới vườn và nhật ký trên ảnh bìa là nút viền.

## Bố cục trang (23/12/2026)

Danh sách lô và bảng giai đoạn dùng chung một hàng công cụ (tiêu đề "Danh sách lô" chỉ dành cho trình đọc màn hình); bảng sáu cột vừa khung ở 1440 px. Trang chi tiết lô: nhật ký ở cột chính; thông tin lô, lượng còn lại và tem QR (tải, in, chép liên kết) ở cột phải. Tạo lô, sửa thông tin lô và sửa mốc mở trong ngăn kéo.

Bìa trang lô cao bằng màn hình ở mọi bề rộng (TK-36). Ở điện thoại, ảnh bám đỉnh màn hình và tem lô đè lên mép dưới ảnh. Ảnh cao tối đa 360px để bản ảnh vừa không bị phóng mờ; trên máy cao hơn, phần còn dư chia cho tem, cỡ tên lô và khoảng cách, hai nút nằm ở đáy màn hình đầu. Ảnh dọc chỉ rộng tới 365px vì cùng lý do; trên máy rộng hơn, hai bên được lấp bằng bản thu nhỏ của chính ảnh đó làm mờ nên không hở nền tối.
