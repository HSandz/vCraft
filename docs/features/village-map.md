# Bản đồ làng nghề

## Trạng thái và phạm vi

**Backend, bản đồ công khai và biểu mẫu vị trí/lịch nhà vườn đã triển khai** (MAP-01, MAP-02; [SRS](../srs.md)). API tọa độ, lịch tham quan, trạng thái theo giờ Việt Nam và lọc nhà vườn; quyền và xác nhận vùng do máy chủ kiểm tra. **Vòng 9** thêm điểm chung của làng do BQL quản lý (QT-BD-10, [mục dưới](#diem-chung)).

[Tìm và chọn nhà vườn](#tìm-và-chọn-nhà-vườn) · [Frontend](#frontend-và-luồng-dữ-liệu) · [Backend](#backend) · [Kiểm tra](#cách-kiểm-tra-và-kết-quả) · [Điểm chung](#diem-chung) · [Trải nghiệm](#trải-nghiệm-tại-vườn)

## Từ lịch hoa tới vị trí vườn

Chọn tháng ở trang làng rồi mở danh bạ và **Khám phá bản đồ**. Từ khóa, tháng và loại hoa được mang theo. [Màn bản đồ](../../apps/web/src/features/village-map/page.tsx) cho đổi tháng trong bộ lọc, tìm tên không dấu và chuyển sang danh sách. Khi mở một ghim, tên vườn, đường tới hồ sơ và lịch đón nằm cùng vùng. Có thể mở lịch trải nghiệm nếu vườn cung cấp. Quay lại từ hồ sơ rồi đóng chi tiết để lấy lại từ khóa, vị trí cuộn và tiêu điểm ở danh sách ban đầu.

`GET /api/map/artisans` nhận `month` từ 1 đến 12 và `category`. [Truy vấn dùng chung](../../apps/api/src/modules/artisans/garden-filters.ts) áp dụng cùng quy tắc với danh bạ, bản đồ còn cần tọa độ. Giờ mở cửa và suất còn đặt được là hai thông tin riêng. Lịch đề xuất bỏ các khung ngắn hơn thời lượng dịch vụ. Khi nền bản đồ lỗi, có thể tiếp tục bằng danh sách.

[Kiểm thử trình duyệt](../../tests/e2e/experience.spec.ts) mở hồ sơ rồi quay lại bằng lịch sử, kiểm tra bàn phím và kích thước hai nút phóng. [Kiểm thử nền](../../tests/e2e/map-tiles.spec.ts) mô phỏng lỗi và khôi phục. Ảnh chụp báo cáo dùng nền thay thế, không xác minh nhà cung cấp ô bản đồ.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn cập nhật vị trí và lịch tại hồ sơ. Backend kiểm tra tọa độ, xác nhận khi ngoài khu vực và giờ đóng sau giờ mở, lưu vào hồ sơ. `GET /api/map/artisans` chỉ trả nhà vườn hoạt động, đủ hồ sơ và có tọa độ; trạng thái tham quan tính khi đọc theo UTC+7.

## Tìm và chọn nhà vườn

Khách mở [bản đồ](../../apps/web/src/features/village-map/page.tsx) tại `/ban-do`, nhập tên có hoặc không dấu và bật **Đang mở** nếu muốn đi ngay. Mở **Bộ lọc** để chọn loại hoa chính hoặc **Có trải nghiệm**. Số trên nút cho biết có bao nhiêu điều kiện trong bảng đang bật. Công tắc **Điểm chung** (`role="switch"`, `aria-checked`, nhãn trạng thái **Đang bật / Đang tắt**) bật hoặc ẩn các địa danh riêng của làng. **Chú giải** giải thích trạng thái ghim.

Trang bản đồ vừa một màn hình bên dưới thanh điều hướng. [Khung ứng dụng](../../apps/web/src/app.tsx) bỏ chân trang riêng cho tuyến bản đồ công khai, kể cả khi mở liên kết trực tiếp đến vườn. Chuyển sang trang khác sẽ có lại chân trang và cuộn trang như bình thường.

- Trên bản đồ thực địa, cuộn lên để phóng to quanh con trỏ, cuộn xuống để thu nhỏ. Có thể dùng nút +/− hoặc chụm hai ngón tay trên màn hình cảm ứng. Cuộn trong danh sách chỉ di chuyển danh sách.
- Từ 1.024 px, cột trái cuộn riêng. Dừng chuột 160 ms trên một nhà vườn hoặc điểm chung để đưa ghim vào giữa bản đồ. Có thể lướt qua nhiều hàng mà không mở thẻ hay đổi URL. Bấm để xem chi tiết. Bàn phím chỉ làm nổi ghim khi lấy tiêu điểm, Enter mở chi tiết. Nút ở góc trái bản đồ thu hoặc mở lại cột này.
- Trên điện thoại, chọn **Danh sách** để duyệt toàn bộ hoặc kéo thanh ở đáy lên một nấc để xem cùng bản đồ. Có thể bấm thanh hoặc dùng bàn phím để thay đổi chiều cao. Khi không có kết quả, trang hiển thị cách bỏ điều kiện ngay trong ngăn dưới. Ở khổ ngang rộng 660–1.023 px và cao tối đa 510 px, danh sách và bản đồ đặt cạnh nhau để giữ đủ chiều cao thao tác.
- Chọn ghim hoặc một hàng để làm nổi ghim kèm nhãn tên gọn trên bản đồ và mở duy nhất thẻ chi tiết vườn ở cột bên (máy tính) hoặc ngăn dưới (điện thoại), không mở thêm popup lặp trên bản đồ. Thẻ hiện đủ tên vườn, trạng thái, nút **Chỉ đường** (Google Maps), **Xem hồ sơ** (`/nha-vuon/:slug?muc=lich-don`), **Đặt lịch tham quan** (khi có lịch còn chỗ), ảnh vườn, địa chỉ, hoạt động, lưu ý, liên hệ công khai và trải nghiệm. Khi mở bằng thao tác chọn trực tiếp hoặc bàn phím từ danh sách hay ghim, tiêu điểm chuyển vào nút **Đóng chi tiết nhà vườn** mà không cuộn trang; khi mở trực tiếp URL `/ban-do?vuon=…` hoặc tải lại trang, tiêu điểm không bị cướp. Nhấn `Escape` hoặc nút đóng bỏ lựa chọn, trả tiêu điểm về đúng dòng danh sách hoặc ghim đã chọn và giữ nguyên vị trí cuộn danh sách. Điểm chung của làng vẫn dùng popup riêng trên bản đồ.

## Frontend và luồng dữ liệu

Lớp dữ liệu và lỗi theo trường: thêm/sửa điểm chung (`saveLandmark`) nằm trong [village-map/api.ts](../../apps/web/src/features/village-map/api.ts); form điểm chung hiện lỗi 422 cạnh từng ô. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

[Khung chính](../../apps/web/src/app.module.css) trừ khoảng đệm cố định của đầu trang khỏi chiều cao khả dụng `100dvh`. [Vùng kết quả](../../apps/web/src/features/village-map/map.module.css) là mốc định vị của các nhãn ẩn trong danh sách. Nhờ vậy các hàng cuối vẫn cuộn được bên trong cột mà không tạo khoảng trắng phía dưới bản đồ. Ngăn chi tiết và vùng báo lỗi dài cuộn riêng.

Ví dụ, chọn Hoa cúc cập nhật `phan-loai` trên URL và gọi `GET /api/map/artisans?category=hoa-cuc`. Máy chủ chọn vườn đủ điều kiện, tính giờ đón khách theo giờ Việt Nam và trả về ghim kèm trải nghiệm. Trang áp dụng tên tìm kiếm trong phiên, `dang-mo=1` và `workshop=1` lên cùng tập kết quả cho danh sách và hai kiểu bản đồ. Bộ lọc trải nghiệm nhận cả vườn có trải nghiệm công khai và vườn có hoạt động học bó, cắm hoa. Trạng thái được tải lại mỗi phút. Lỗi API vườn có nút thử lại.

[MapCanvas](../../apps/web/src/features/village-map/map-canvas.tsx) dùng Leaflet. Chọn một vườn làm nổi ghim (`aria-pressed="true"`), gắn nhãn tên cố định trên ghim (`.selectedPinTip`, không tương tác, không tạo `.leaflet-popup`), căn bản đồ và mở duy nhất thẻ chi tiết trong cột bên hoặc ngăn dưới ([page.tsx](../../apps/web/src/features/village-map/page.tsx)). Chỉ điểm chung dùng popup riêng trên bản đồ (`landmarkPopup`), có chuyển tiêu điểm vào liên kết khi mở tương tác và không cướp tiêu điểm khi tải trực tiếp URL. [MapPage](../../apps/web/src/features/village-map/page.tsx) lưu nguồn mở (dòng danh sách hoặc ghim), vị trí cuộn của vùng danh sách và chỉ chuyển tiêu điểm tới nút đóng của thẻ khi chọn tương tác (`preventScroll: true`); khi đóng, trang khôi phục lại đúng vị trí cuộn danh sách rồi trả tiêu điểm về đúng dòng hoặc ghim (qua `focusMarkerRef`). Đóng chi tiết đưa bản đồ về vùng kết quả. Thao tác bàn phím, liên kết trực tiếp và chế độ giảm chuyển động đặt khung ngay. Từ mức thu phóng 14, mỗi vườn có ghim riêng; ở khung bản đồ hẹp (`< 500 px`), kích thước ghim gọn hơn (`28×34 px` cho vườn, `26×26 px` cho điểm chung, vẫn đạt chuẩn vùng chạm `>= 24 px`). Với các ghim có khung chạm giao nhau theo mức zoom hiện tại, [separatePins](../../apps/web/src/features/village-map/pin-spread.ts) chỉ dịch nhẹ phần hiển thị (`left`/`top` tính theo pixel chiếu, không đổi tọa độ địa lý thật hay số ghim) kèm đường nối mảnh và chấm neo (`.pinStem`, không tương tác) về đúng tọa độ gốc khi dịch `>= 4 px`. Ghim đang chọn hoặc đang xem trước từ danh sách (sau 160 ms dừng chuột) luôn neo đúng `(0, 0)` tại vị trí thật; kéo bản đồ hay rê trực tiếp lên ghim không tính lại vị trí tách để tránh nhảy ghim. Ở mức thu phóng thấp hơn (`<= 13`), [clusterPins](../../apps/web/src/features/village-map/cluster.ts) gom các vườn gần nhau, trừ vườn đang chọn.

Khi nền OpenStreetMap lỗi, có thể thử tải nền lại hoặc dùng danh sách. Dữ liệu nhà vườn và điểm chung đến từ hai API độc lập với nền. Nếu lỗi điểm chung, các ghim vườn vẫn hoạt động.

### Nguồn tile và lỗi kết nối

Nền lấy trực tiếp từ `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, không đi qua API nghiệp vụ. CSP production đã cho phép nguồn này. Leaflet 1.9.4 mặc định không đặt chính sách Referer cho ảnh; trang production lại có header Helmet `Referrer-Policy: no-referrer`. Vì [chính sách OSM](https://operations.osmfoundation.org/policies/tiles/) yêu cầu Referer hợp lệ, lớp tile đặt riêng `referrerPolicy: strict-origin-when-cross-origin`: OSM chỉ nhận origin, không nhận đường dẫn/query; chính sách chung của các request khác vẫn giữ nguyên. Giữ attribution và cache trình duyệt, không thêm proxy, IP cố định hoặc nguồn tile ngoài CSP.

Nếu báo lỗi nền, xem request tile trong Network của trình duyệt. `ERR_CONNECTION_REFUSED` cần kiểm DNS/kết nối; lỗi CSP hoặc HTTP 403 cần kiểm nguồn ảnh và chính sách máy chủ tương ứng. Ngày 15/11/2026, máy local và Windows đều phân giải tên miền tile về loopback (`127.0.0.1`, `::1`). Hỏi trực tiếp DNS router `192.168.0.1` cũng trả loopback, trong khi DNS công khai trả IP Fastly. Dùng đúng IP để chẩn đoán vẫn gặp reset HTTPS. Đây là bằng chứng lỗi DNS/đường mạng, chưa xác định thành phần chặn và chưa chứng minh Tailscale là nguyên nhân. Không thay DNS/hosts/Tailscale của máy trong repo.

Để kiểm tra trên Windows, chạy `Resolve-DnsName tile.openstreetmap.org -Type A`, rồi so với `Resolve-DnsName tile.openstreetmap.org -Type A -Server 1.1.1.1`. Nếu DNS hiện tại trả loopback, kiểm DNS/bộ lọc của router hoặc nhà cung cấp mạng. Thử một mạng khác (ví dụ hotspot điện thoại) giúp phân biệt lỗi mạng local; cho phép `tile.openstreetmap.org` và `www.openstreetmap.org` trong bộ lọc nếu có. Sau khi đường mạng hoạt động, bấm “Thử tải nền lại”. Chỉ đổi DNS có thể chưa đủ nếu HTTPS vẫn bị reset.

Cấu hình Leaflet, tile OSM, Referer riêng và theo dõi tile lỗi trên được dùng lại cho ô chọn vị trí trong hồ sơ nhà vườn ([artisans](artisans.md#chọn-vị-trí-vườn-trên-bản-đồ-vòng-7-qt-bd-07)); `center` của `GET /api/map/artisans` đặt tâm khi vườn chưa có tọa độ.

## Backend

| Endpoint                                                  | Quyền              | Ghi chú                                                                                                                |
| --------------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `GET /api/map/artisans[?category=]`                       | công khai          | Chỉ nhà vườn Hoạt động, `publicReady`, có tọa độ; trả vị trí, trạng thái tham quan, hoạt động, lưu ý                   |
| `PUT /api/artisans/me/location {lat,lng,confirmOutside?}` | nhà vườn Hoạt động | Vĩ độ −90…90, kinh độ −180…180 (422 theo trường); ngoài khu vực → `409 LOCATION_OUTSIDE_AREA` trừ khi `confirmOutside` |
| `PUT /api/artisans/me/visit`                              | nhà vườn Hoạt động | Lịch 7 ngày, hoạt động trong danh sách cố định                                                                         |

Dữ liệu ghim và khe tham quan gần nhất ([village-map.service.ts](../../apps/api/src/modules/village-map/village-map.service.ts)) đọc qua repository và QueryBuilder của TypeORM (trải nghiệm `TourExperience`, khe `TourSlot` có điều kiện `bookedGuests < maxGuests` giữa hai cột), không còn SQL thô; `DISTINCT`, so sánh ngày và thứ tự đều là ANSI nên chuyển hệ quản trị không cần đổi.

Khu vực làng hoa là hình tròn bán kính 4 km quanh 21,07°B 105,73°Đ (ước lượng theo QĐ-15, cần nhóm kiểm lại). Dữ liệu tham quan nằm trong `artisan_profiles` (xem [artisans](artisans.md)).

## Cách kiểm tra và kết quả

Chạy `npm run test:e2e -- tests/e2e/map-explorer.spec.ts tests/e2e/map-tiles.spec.ts` trên môi trường E2E cô lập. [Kịch bản duyệt vườn](../../tests/e2e/map-explorer.spec.ts) kiểm chiều cao tài liệu, cuộn đến vườn cuối và giữ vị trí cuộn khi đóng, chân trang khi quay lại trang chủ, thẻ chi tiết duy nhất không có popup lặp, nhãn tên trên ghim nằm trong khung bản đồ, đủ tên vườn và hành động chính trong viewport ở máy tính lẫn điện thoại, chuyển tiêu điểm bàn phím vào nút đóng khi chọn tương tác và không cướp tiêu điểm khi mở thẳng URL hoặc tải lại, trả tiêu điểm về đúng dòng hoặc ghim khi bấm đóng/`Escape`/bật-tắt ghim, kéo ngăn, thu cột, lọc hoa, tìm kiếm rỗng, vị trí ghim khi rê chuột và giá, lịch theo API. Chạy `npm run ui:report -- --only pub-map` để xem hai khổ ảnh. Báo cáo thay ô nền, cần mở thêm `/ban-do` để xem nhãn đường và độ tương phản thực.

Lượt kiểm tra tập trung ngày 12/12/2026 đạt 31/31 ca Playwright liên quan tới bản đồ và 2/2 ca gom cụm. Đã xem ảnh với nền OpenStreetMap thật trên Chromium cục bộ từ 320 đến 1.440 px. Khi mô phỏng lỗi tải danh sách ở 390 px, trang hiện trạng thái đang tìm vị trí rồi cho thử lại. Sau khi cho phép yêu cầu đi đến API, 14 ghim vườn demo hiện lại. Khi chặn ảnh nền, vẫn mở được danh sách và chi tiết.

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [community-map.test.mjs](../../tests/integration/community-map.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Tọa độ sai/ngoài khu vực, lịch, tạm ngưng, vai trò và điều kiện công khai; unit test kiểm các mốc giờ mở/đóng, gom cụm ([cluster.test.ts](../../apps/web/src/features/village-map/cluster.test.ts)) và tách nhẹ ghim sát nhau ([pin-spread.test.ts](../../apps/web/src/features/village-map/pin-spread.test.ts)). Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

[map-tiles.spec.ts](../../tests/e2e/map-tiles.spec.ts) chạy với CSP production ở ba viewport: chặn một tile, cho các tile khác thành công, kiểm lỗi vẫn hiện, thử lại rồi kiểm ảnh được decode/cảnh báo biến mất. Bài kiểm tra kiểm header Referer chỉ có origin và không có lỗi CSP. Chỉ phản hồi ảnh tile được kiểm soát bằng PNG kiểm thử; API nhà vườn thật. Kết quả này không chứng minh OSM ngoài Internet đã truy cập được. Ca cuộn chuột đo mức phóng thật (cấp ảnh nền cộng tỷ lệ kéo giãn lớp ảnh) thay vì riêng cấp ảnh nền, vì Leaflet chia độ cuộn theo hệ điều hành: cùng một nấc, trên Mac bản đồ phóng ít hơn trên Linux.

## Hạn chế và phần tiếp theo

Bán kính khu vực đang dùng là giả định QĐ-15. Nền thật tải được trong lượt kiểm tra Chromium cục bộ. Mạng khác có thể chặn máy chủ ảnh. Chưa kiểm thiết bị di động vật lý.

## Dữ liệu demo bổ sung

Bộ mở rộng đưa số nhà vườn hoạt động lên 14, thêm Violet, Loa kèn và Hoa khác. Điểm quanh Tây Tựu, tên, lịch và ảnh đều là minh họa, không dùng để tìm hộ thật. Các trạng thái mở/lịch hẹn/tạm ngưng/chưa đón khách tiếp tục do backend tính; không đổi cơ chế ghim hoặc nguồn nền bản đồ. Cách nạp và kiểm tra ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm, phông Phudu và Momo Trust Sans tự host từ [nền chung](../../apps/web/src/style.css). Đầu trang, chân trang dùng chung và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; các trang có chân trang vẫn giữ dấu demo từ API. Bố cục bản đồ và danh sách được cập nhật ở lát 5.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

Tiêu đề thẻ trình duyệt là “Bản đồ làng hoa · vBloom”.

### Địa danh và vị trí seed vòng sửa 3

Đã thay bằng quyết định TK-25 ở mục dưới; không còn bước đối chiếu OpenStreetMap cho địa danh và ghim.

### Địa chỉ và ghim seed vòng sửa 4 (TK-25)

Dữ liệu bịa nhưng đọc như một ngôi làng thật, không cần tồn tại ngoài đời. Mọi nhà vườn có địa chỉ cùng kiểu “Ngõ 18, Xóm Giữa, phường Tây Tựu, Hà Nội” (có thể thêm “Số …” hoặc “ngách …”), lấy từ bốn xóm bịa là Giữa, Đồng, Bãi, Mới. Không còn dòng “Phường Tây Tựu, Hà Nội” trơn. Bảng nằm ở [village.ts](../../apps/api/src/database/seed/village.ts).

Ghim đặt rải không đều trong vùng ruộng khoảng 1,5 km × 1 km quanh tâm phường (vĩ độ 21,0655–21,0745; kinh độ 105,7228–105,7372), dồn nhẹ theo xóm: khoảng cách gần nhất giữa hai ghim là khoảng 160 m, không xếp vòng hay lưới. Kiểm thử [demo-enrichment.test.mjs](../../tests/integration/demo-enrichment.test.mjs) kiểm kiểu địa chỉ, khung vùng, khoảng cách tối thiểu 40 m và độ lệch bán kính. Khi không có điểm nào, bản đồ dùng tâm do API trả về.

Giờ đón khách seed khác nhau theo vườn (vườn chỉ mở buổi chiều tối để xem đèn ruộng cúc, vườn mở từ 05:30, vườn nghỉ thứ Hai, thứ Ba hoặc thứ Tư). Mỗi ngày vẫn một khoảng giờ vì lược đồ chưa hỗ trợ tách ca. Chỉ một vườn tạm ngưng và một vườn không đón khách; trạng thái “đã đóng cửa” ở thời điểm kiểm thử đến từ đồng hồ (giờ đóng cửa 16:00–16:30 và đồng hồ cố định 17:00 giờ Việt Nam), không từ lịch bất thường.

Điều khiển bản đồ dùng select gốc để chọn loại hoa và checkbox hiển thị kiểu công tắc cho “Chỉ hiện vườn đang mở cửa”. Cả hai cập nhật URL như trước. Công tắc nhận phím Space và được đọc với tên cùng trạng thái.

## Bản đồ vòng sửa 4 (TK-29)

Trên màn hình rộng, [bố cục](../../apps/web/src/features/village-map/map.module.css) dành phần chiều cao dưới đầu trang cho hai cột riêng. Biểu tượng trạng thái trong ghim và danh sách vẽ bằng SVG, không dùng ký tự: chấm đặc là đang mở, đồng hồ là đã đóng, hai thanh dọc là tạm ngưng, vòng rỗng là không đón khách ([design.tsx](../../apps/web/src/components/design.tsx)). Mỗi hình khác nhau nên trạng thái không phụ thuộc màu.

## Vòng sửa 5 (20/11/2026 — S-3, S-14, TK-33, TK-35)

- **Ẩn giờ hôm nay khi tạm ngưng (S-3):** [visitStatus](../../apps/api/src/modules/village-map/visit-status.ts) trả `todayHours: null` khi `visitPaused` là `true`, bỏ qua khung giờ thứ trong ngày đó (kiểm thử đơn vị tại [visit-status.spec.ts](../../apps/api/src/modules/village-map/visit-status.spec.ts)). [page.tsx](../../apps/web/src/features/village-map/page.tsx) kiểm đồng bộ nên hàng danh sách và popup không hiện dòng “Giờ hôm nay” cho vườn tạm ngưng.
- **Tới ngày mở lại thì hết tạm ngưng:** nếu vườn khai ngày mở lại, từ ngày đó lịch mở cửa thường tự có hiệu lực (`visitPausedNow` trong [visit-status.ts](../../apps/api/src/modules/village-map/visit-status.ts)), khách không còn thấy “mở lại” một ngày đã qua. Vườn không khai ngày thì vẫn tạm ngưng tới khi tự bật lại.
- **Tiêu đề, công tắc và thang chữ (TK-33, S-14, TK-35):** Cột danh sách hiển thị “Vườn hoa Tây Tựu”. Công tắc lọc vườn đang mở cửa bổ sung viền và nút nổi rõ ở trạng thái tắt trong [controls.module.css](../../apps/web/src/components/controls.module.css) (S-14); [map.module.css](../../apps/web/src/features/village-map/map.module.css) dùng token cỡ chữ từ [style.css](../../apps/web/src/style.css) (TK-35).

<a id="diem-chung"></a>

## Điểm chung của làng (QT-BD-10, vòng 9 B3)

**Trạng thái: đã triển khai và kiểm tra** (integration [landmarks.test.mjs](../../tests/integration/landmarks.test.mjs), 8 ca; E2E [round9.spec.ts](../../tests/e2e/round9.spec.ts) ở 390 và 1440 px). BQL quản lý các điểm chung như chợ hoa đêm, đình làng, bãi đỗ xe; khách thấy chúng trên bản đồ công khai.

**Sửa lỗi quyền ảnh (plans/003):** chính sách ảnh `village-landmark` ([landmarks.service.ts](../../apps/api/src/modules/village-map/landmarks.service.ts)) trước chỉ cho `admin`, trong khi điểm chung do kiểm duyệt viên quản lý; nay cho cả `MODERATOR_ROLES` (kiểm duyệt viên tải được ảnh điểm chung). Bản đồ công khai và danh sách nhà vườn lọc bằng `activeFarmSql` (nhà vườn `active` và tài khoản chủ `active`); `PUT /api/artisans/me/location|visit` nay là `@FarmAccess({ owner: true })`. Kiểm thử: đang cập nhật.

**Dữ liệu** (`village_landmarks`, migration [1795045600000-village-landmarks.ts](../../apps/api/src/database/migrations/1795045600000-village-landmarks.ts), entity [landmark.entity.ts](../../apps/api/src/modules/village-map/landmark.entity.ts)): tên (2–120), loại (chợ hoa, đình/chùa, bãi đỗ xe, điểm khác), mô tả ngắn (5–500), vĩ độ/kinh độ, giờ hoạt động (tùy chọn, ≤ 200 ký tự), ảnh (tùy chọn, tối đa một, qua dịch vụ ảnh với loại chủ sở hữu `village-landmark`: resize và bỏ metadata ở máy chủ, xem [media](media.md)), trạng thái Hiển thị / Ẩn, `version`, cờ `isDemo`. Tọa độ theo đúng luật QT-BD-02: vĩ độ −90…90, kinh độ −180…180; **ngoài khu vực làng hoa thì 409 `LOCATION_OUTSIDE_AREA` cho tới khi BQL gửi `confirmOutside: true`**, khi đó điểm được đánh dấu `outsideArea` để kiểm tra.

| Endpoint                                                 | Quyền               | Ghi chú                                                                                    |
| -------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------ |
| `GET /api/map/landmarks`                                 | công khai           | Chỉ điểm Hiển thị, chỉ trường công khai (không có `version`, trạng thái)                   |
| `GET /api/admin/landmarks`                               | BQL                 | Mọi điểm kèm trạng thái, phiên bản                                                         |
| `POST /api/admin/landmarks`                              | BQL                 | 201; 422 theo trường; 409 ngoài khu vực                                                    |
| `PUT /api/admin/landmarks/:id` `{…, version, verified?}` | BQL                 | 409 `LANDMARK_CHANGED` kèm dữ liệu mới khi lệch phiên bản; `verified: true` bỏ cờ minh họa |
| `POST /api/admin/landmarks/:id/hide                      | show` `{ version }` | BQL                                                                                        | 409 khi đã ở trạng thái đó hoặc lệch phiên bản |
| `DELETE /api/admin/landmarks/:id` `{ version }`          | BQL                 | 204, xóa luôn ảnh; 409 khi lệch phiên bản                                                  |

Mọi lệnh ghi khóa dòng điểm (`pessimistic_write`) trong giao dịch rồi mới kiểm tra phiên bản: hai BQL sửa, ẩn hay xóa cùng một điểm thì một thắng và một nhận 409.

**Bản đồ công khai** ([page.tsx](../../apps/web/src/features/village-map/page.tsx), [landmarks.tsx](../../apps/web/src/features/village-map/landmarks.tsx)). Điểm chung có **ghim riêng**: ô vuông bo góc có biểu tượng theo loại, phân biệt bằng hình dáng với ghim giọt nước của vườn (QT-BD-04). Khi rê chuột hoặc đặt tiêu điểm lên ghim, tên đầy đủ hiện trên một lớp phủ ở đáy bản đồ. Nhãn không chiếm chỗ trong bố cục và cho phép bấm xuyên qua để giữ nguyên vị trí và khả năng chọn ghim. Bấm hoặc chạm ghim để xem tên đầy đủ trong popup. Danh sách cũng hiển thị đầy đủ tên. Công tắc “Điểm chung của làng” (mặc định bật, giữ trên URL bằng `?diem-chung=0` khi tắt). Bộ lọc “Chỉ hiện vườn đang mở cửa” và bộ lọc loại hoa **không** ẩn điểm chung; chỉ công tắc của chúng ẩn chúng. Điểm chung là nguồn dữ liệu riêng: lỗi tải không làm mất ghim vườn, hiện khung lỗi nhỏ với “Thử tải lại điểm chung”. **Danh sách văn bản** (QT-BD-08) có mục “Điểm chung của làng” bên dưới danh sách vườn, mỗi dòng có loại, giờ, mô tả, ảnh nếu có, “Xem điểm trên bản đồ” và **“Chỉ đường”** (QT-BD-09, mở OpenStreetMap), dùng được khi nền bản đồ lỗi và ở chế độ “Danh sách” trên điện thoại. BQL theo dõi trạng thái xác nhận vị trí và giờ hoạt động ở trang quản lý. Phép đếm ghim vườn trong E2E cũ dùng `.leaflet-marker-icon:not(.landmark-marker)` vì ghim điểm chung cũng là marker Leaflet; ý nghĩa phép kiểm giữ nguyên.

**Quản lý của BQL** ([admin.tsx](../../apps/web/src/features/village-map/admin.tsx), mục “Điểm chung của làng” ở menu BQL, `/quan-tri/diem-chung`): danh sách (tải/rỗng/lỗi), thêm, sửa, tải ảnh bằng `MediaEditor`, ẩn/hiện, xóa có xác nhận (`Command` với `confirm`, gợi ý “Ẩn khỏi bản đồ” khi chỉ muốn tạm gỡ). Form dùng lại bản đồ chọn vị trí của vòng 8 (`LocationMap`, QT-BD-07). Trang chỉ mở **một** vùng soạn thảo và một bản đồ tại một thời điểm (`idle` / `create` / `edit`), hiển thị rõ tên điểm ở tiêu đề khi sửa; nếu người dùng bấm chuyển sang Thêm điểm hoặc Đóng khi đang có thay đổi chưa lưu, hộp thoại `ConfirmDialog` hỏi xác nhận bỏ thay đổi hay tiếp tục sửa; khi đóng biểu mẫu, tiêu điểm bàn phím quay lại đúng dòng điểm chung hoặc nút Thêm điểm.

**Sửa A3.** `LocationMap` dùng `useId()` cho id của đoạn hướng dẫn (trước là chuỗi cố định `location-map-help`), nên hai ô chọn vị trí trên một trang không trùng id; E2E mở form thêm và form sửa cùng lúc và kiểm không có id trùng.

**Dữ liệu demo.** [landmarks.ts](../../apps/api/src/database/seed/landmarks.ts) thêm ba điểm (chợ hoa đêm, đình làng, bãi đỗ xe) với tọa độ và giờ **ước lượng, không khảo sát** (QĐ-15), cờ `isDemo`; chạy lại không tạo trùng. Chạy trong `db:seed -- --demo` và `--enrich-demo`; lệnh seed không chạy trên CSDL dùng chung nào trong lượt này, E2E nhận chúng qua `scripts/e2e-prepare.mjs`.

| Mã ca (nhóm đặt) | Điều kiện nghiệm thu                                                                                                                                                                          | Bằng chứng       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| AC-BD10-1        | Chỉ BQL ghi được; khách, nhà vườn 403, chưa đăng nhập 401; dữ liệu không đổi                                                                                                                  | integration      |
| AC-BD10-2        | Kiểm tra tên, loại, mô tả, vĩ/kinh độ (95, −91, thiếu, chữ), giờ, trường lạ; ngoài khu vực 409 rồi lưu khi xác nhận và đánh dấu                                                               | integration, E2E |
| AC-BD10-3        | Sửa theo phiên bản; hai BQL sửa/ẩn cùng lúc một thắng một 409                                                                                                                                 | integration      |
| AC-BD10-4        | Điểm Ẩn không có ở API công khai; hiện lại thì có; API công khai không lộ `version` hay trạng thái                                                                                            | integration, E2E |
| AC-BD10-5        | Ảnh: chỉ BQL tải, tối đa một, đã resize, hiện ở API công khai, xóa điểm xóa ảnh                                                                                                               | integration, E2E |
| AC-BD10-6        | Bản đồ: ghim riêng có nhãn chữ, công tắc bật/tắt chỉ ảnh hưởng điểm chung, bộ lọc “đang mở cửa” không ẩn điểm chung, danh sách văn bản có “Chỉ đường”, lỗi tải điểm chung không mất ghim vườn | E2E              |
| AC-BD10-7        | Dữ liệu demo thêm đúng ba điểm minh họa, chạy lại không trùng, BQL bỏ cờ minh họa khi kiểm chứng                                                                                              | integration      |

## Vòng 10: đồng bộ danh sách điểm chung của BQL (22/11/2026)

Danh sách quản trị điểm chung ([village-map/admin.tsx](../../apps/web/src/features/village-map/admin.tsx)) giữ tiêu đề mục `<h2>Danh sách điểm chung</h2>` và hiển thị từng điểm bằng `<ListRow heading="h3">` kèm `StatusPill` (`Đang hiển thị`/`Đang ẩn`, `Ngoài khu vực`) và `Notice` cảnh báo vị trí, giữ các nút thao tác trực tiếp trên vùng `rowNote` ([workspace.md](workspace.md)).

## Đồng bộ lựa chọn ghim vườn và điểm chung

- **Tham số URL loại trừ lẫn nhau và chọn trực tiếp trên bản đồ ([village-map/page.tsx](../../apps/web/src/features/village-map/page.tsx)):** Chọn một ghim vườn (`?vuon=`) xóa tham số điểm chung (`?diem=`) và trang; ngược lại chọn một điểm chung từ danh sách hoặc bấm/Enter trực tiếp vào ghim điểm chung trên `MapCanvas` đặt `?diem=` và xóa `?vuon=` để popup và trạng thái chọn trên URL luôn nhất quán.
- **Dọn ảnh sau commit:** Xóa điểm chung trong [landmarks.service.ts](../../apps/api/src/modules/village-map/landmarks.service.ts) xóa bản ghi ảnh trong giao dịch rồi xóa tệp vật lý sau commit qua `MediaService.purgeFiles`.
- **Hậu kiểm đổi vị trí vườn (`FR-FARM-04`, Phase 1):** Trong [VillageMapService.setLocation](../../apps/api/src/modules/village-map/village-map.service.ts), nhà vườn chưa từng ghim tọa độ (`lat IS NULL && lng IS NULL`) được lưu thẳng vị trí đầu tiên để hoàn thiện điều kiện công khai; khi vườn đã có ghim mà thay đổi tọa độ, thay đổi được xếp vào `farm_change_requests` để BQL duyệt trước khi cập nhật bản đồ công khai ([artisans](artisans.md)).

## Trải nghiệm tại vườn

[VillageMapService](../../apps/api/src/modules/village-map/village-map.service.ts) trả các trải nghiệm đang hoạt động. Mỗi thẻ dùng giá niêm yết theo người từ `pricePerGuestVnd`. Nếu còn suất trong tương lai, `nextSlot` cho biết ngày, giờ và số chỗ. **Đặt lịch tham quan** dẫn đến trải nghiệm có suất gần nhất. Khi chưa có lịch, khách vẫn mở được từng trang `/trai-nghiem/:slug` để xem nội dung. Việc kiểm tra chỗ và đặt lịch do [tính năng tham quan](tourism.md) xử lý.

## Danh sách điểm chung gọn (22/12/2026)

Trên `/quan-tri/diem-chung`, danh sách là một bảng: tên kèm mô tả ngắn, loại, giờ hoạt động, trạng thái, ngày cập nhật. "Sửa", "Ẩn khỏi bản đồ"/"Hiển thị lại" và "Xóa điểm" (vẫn hỏi xác nhận) nằm trong menu ba chấm của dòng; biểu mẫu sửa mở phía trên bảng. Tọa độ chỉ có trong biểu mẫu. API không đổi ([admin.tsx](../../apps/web/src/features/village-map/admin.tsx)).

Trên `/ban-do`, đầu trang dùng hết bề ngang để thẳng mép với danh sách vườn. Khay **Bộ lọc** ([page.tsx](../../apps/web/src/features/village-map/page.tsx), [map.module.css](../../apps/web/src/features/village-map/map.module.css)) mở/đóng mượt (`opacity` + `translateY`, `160 ms var(--ease-out-soft)`) và gắn `inert` khi đóng (tức thì khi thao tác bằng bàn phím hoặc bật giảm chuyển động); kiểm chứng tại [public-motion.spec.ts](../../tests/e2e/public-motion.spec.ts).
