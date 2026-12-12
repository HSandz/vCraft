# Bản đồ làng nghề

## Trạng thái và phạm vi

**Backend, bản đồ công khai và biểu mẫu vị trí/lịch nhà vườn đã triển khai** (MAP-01, MAP-02; [SRS](../srs.md)). API tọa độ, lịch tham quan, trạng thái theo giờ Việt Nam và lọc nhà vườn; quyền và xác nhận vùng do máy chủ kiểm tra. **Vòng 9** thêm điểm chung của làng do BQL quản lý (QT-BD-10, [mục dưới](#diem-chung)).

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn cập nhật vị trí và lịch tại hồ sơ. Backend kiểm tra tọa độ, xác nhận khi ngoài khu vực và giờ đóng sau giờ mở, lưu vào hồ sơ. `GET /api/map/artisans` chỉ trả nhà vườn hoạt động, đủ hồ sơ và có tọa độ; trạng thái tham quan tính khi đọc theo UTC+7.

## Frontend

[Ô tìm vườn](../../apps/web/src/features/village-map/page.tsx) khớp tên có hoặc không dấu ngay trên tập ghim được phép hiển thị. Trên điện thoại có thể bật **Đang mở** ngay ở bản đồ. Khi đổi qua danh sách, tên tìm kiếm được giữ trong trang và vườn đã chọn vẫn lấy theo `vuon` nếu còn khớp. Liên kết `/ban-do?dang-mo=1` mở sẵn bộ lọc giờ. [Kịch bản bản đồ](../../tests/e2e/experience.spec.ts) kiểm tra tên không dấu và số ghim so với danh sách.

`/ban-do` tải `/api/map/artisans`; lọc loại hoa lưu `phan-loai` vào URL, lọc đang mở cửa lưu `dang-mo=1`, chọn vườn lưu `vuon=:slug`. Leaflet chỉ được import trong [route bản đồ lazy](../../apps/web/src/features/village-map/page.tsx); không nằm trong chunk của trang chủ hoặc danh mục. Ghim dùng `divIcon` tự vẽ, giữ tọa độ server, có cả màu và ký hiệu cho mở/đóng/tạm ngưng/không đón khách.

Popup dựng tên, trạng thái, loại hoa, giờ hôm nay, địa chỉ và liên kết bằng DOM `textContent`; không đưa nội dung API vào HTML. Ảnh popup chỉ dùng thumb tải trễ. Có thể kéo/zoom và chọn bằng bàn phím. Lọc thay lớp ghim, giữ đối tượng bản đồ/nền hiện có để tránh callback hoạt ảnh chạm bản đồ đã bị hủy. Chọn từ danh sách mở đúng popup, kể cả các vườn gần nhau.

Từ 1.024 px, danh sách bên trái cuộn riêng và bản đồ bên phải dính với khung cao gần bằng cửa sổ. Ở khổ hẹp, chọn “Bản đồ” hoặc “Danh sách”. Hàng vườn có thumb, tên, ký hiệu và chữ trạng thái, giờ hôm nay nếu có. Kích hoạt hàng sẽ đổi `vuon` trong URL, mở bản đồ cùng popup và đưa focus đến liên kết hồ sơ trong popup. Escape đóng popup và trả focus về ghim.

Khi tile OSM lỗi, danh sách vẫn đọc được qua nút “Mở danh sách nhà vườn” trên mobile hoặc cột bên trái trên desktop. Có thể đọc địa chỉ, hoạt động, lưu ý và mở chỉ đường từ popup ngay cả khi nền không tải. Các tile lỗi được theo dõi riêng. Lọc rỗng gợi ý bỏ lọc. Dữ liệu trạng thái được tải lại mỗi phút và do backend tính.

KB-01 kiểm số ghim theo API, lọc vườn mở cửa và mở popup. Hồ sơ nhà vườn lưu vị trí/lịch qua các API hiện có; backend từ chối tọa độ ngoài vùng nếu chưa xác nhận. Ca lỗi mạng chủ động chặn tile xác nhận danh sách vẫn thao tác được. Bán kính trung tâm dùng mặc định backend QĐ-15 (ước lượng 4 km); chưa thêm tọa độ hoặc địa điểm làng ngoài API.

### Nguồn tile và lỗi kết nối

Nền lấy trực tiếp từ `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, không đi qua API nghiệp vụ. CSP production đã cho phép nguồn này. Leaflet 1.9.4 mặc định không đặt chính sách Referer cho ảnh; trang production lại có header Helmet `Referrer-Policy: no-referrer`. Vì [chính sách OSM](https://operations.osmfoundation.org/policies/tiles/) yêu cầu Referer hợp lệ, lớp tile đặt riêng `referrerPolicy: strict-origin-when-cross-origin`: OSM chỉ nhận origin, không nhận đường dẫn/query; chính sách chung của các request khác vẫn giữ nguyên. Giữ attribution và cache trình duyệt, không thêm proxy, IP cố định hoặc nguồn tile ngoài CSP.

Nếu báo lỗi nền, xem request tile trong Network của trình duyệt. `ERR_CONNECTION_REFUSED` cần kiểm DNS/kết nối; lỗi CSP hoặc HTTP 403 cần kiểm nguồn ảnh và chính sách máy chủ tương ứng. Ngày 15/11/2026, máy local và Windows đều phân giải tên miền tile về loopback (`127.0.0.1`, `::1`). Hỏi trực tiếp DNS router `192.168.0.1` cũng trả loopback, trong khi DNS công khai trả IP Fastly. Dùng đúng IP để chẩn đoán vẫn gặp reset HTTPS. Đây là bằng chứng lỗi DNS/đường mạng, chưa xác định thành phần chặn và chưa chứng minh Tailscale là nguyên nhân. Không thay DNS/hosts/Tailscale của máy trong repo.

Để kiểm tra trên Windows, chạy `Resolve-DnsName tile.openstreetmap.org -Type A`, rồi so với `Resolve-DnsName tile.openstreetmap.org -Type A -Server 1.1.1.1`. Nếu DNS hiện tại trả loopback, kiểm DNS/bộ lọc của router hoặc nhà cung cấp mạng. Thử một mạng khác (ví dụ hotspot điện thoại) giúp phân biệt lỗi mạng local; cho phép `tile.openstreetmap.org` và `www.openstreetmap.org` trong bộ lọc nếu có. Sau khi đường mạng hoạt động, bấm “Thử tải nền lại”. Chỉ đổi DNS có thể chưa đủ nếu HTTPS vẫn bị reset; chưa có bằng chứng nền thật đã tải được trên mạng đang dùng.

Cấu hình Leaflet, tile OSM, Referer riêng và theo dõi tile lỗi trên được dùng lại cho ô chọn vị trí trong hồ sơ nhà vườn ([artisans](artisans.md#chọn-vị-trí-vườn-trên-bản-đồ-vòng-7-qt-bd-07)); `center` của `GET /api/map/artisans` đặt tâm khi vườn chưa có tọa độ.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/map/artisans[?category=]` | công khai | Chỉ nhà vườn Hoạt động, `publicReady`, có tọa độ; trả vị trí, trạng thái tham quan, hoạt động, lưu ý |
| `PUT /api/artisans/me/location {lat,lng,confirmOutside?}` | nhà vườn Hoạt động | Vĩ độ −90…90, kinh độ −180…180 (422 theo trường); ngoài khu vực → `409 LOCATION_OUTSIDE_AREA` trừ khi `confirmOutside` |
| `PUT /api/artisans/me/visit` | nhà vườn Hoạt động | Lịch 7 ngày, hoạt động trong danh sách cố định |

Khu vực làng hoa là hình tròn bán kính 4 km quanh 21,07°B 105,73°Đ (ước lượng theo QĐ-15, cần nhóm kiểm lại). Dữ liệu tham quan nằm trong `artisan_profiles` (xem [artisans](artisans.md)).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [community-map.test.mjs](../../tests/integration/community-map.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Tọa độ sai/ngoài khu vực, lịch, tạm ngưng, vai trò và điều kiện công khai; unit test kiểm các mốc giờ mở/đóng. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

[map-tiles.spec.ts](../../tests/e2e/map-tiles.spec.ts) chạy với CSP production ở ba viewport: chặn một tile, cho các tile khác thành công, kiểm lỗi vẫn hiện, thử lại rồi kiểm ảnh được decode/cảnh báo biến mất. Bài kiểm tra kiểm header Referer chỉ có origin và không có lỗi CSP. Chỉ phản hồi ảnh tile được kiểm soát bằng PNG kiểm thử; API nhà vườn thật. Kết quả này không chứng minh OSM ngoài Internet đã truy cập được.

## Hạn chế và phần tiếp theo

Bán kính khu vực đang dùng là giả định QĐ-15. Có nền bản đồ/popup và danh sách dự phòng; tile OSM chưa tải được trong môi trường kết nối hiện tại, nhưng E2E kiểm danh sách dự phòng và nút thử lại. Chưa kiểm thiết bị di động vật lý.

## Dữ liệu demo bổ sung

Bộ mở rộng đưa số nhà vườn hoạt động lên 14, thêm Violet, Loa kèn và Hoa khác. Điểm quanh Tây Tựu, tên, lịch và ảnh đều là minh họa, không dùng để tìm hộ thật. Các trạng thái mở/lịch hẹn/tạm ngưng/chưa đón khách tiếp tục do backend tính; không đổi cơ chế ghim hoặc nguồn nền bản đồ. Cách nạp và kiểm tra ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Bố cục bản đồ và danh sách được cập nhật ở lát 5.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

Tiêu đề thẻ trình duyệt là “Bản đồ làng hoa · vBloom”.

### Địa danh và vị trí seed vòng sửa 3

Đã thay bằng quyết định TK-25 ở mục dưới; không còn bước đối chiếu OpenStreetMap cho địa danh và ghim.

### Địa chỉ và ghim seed vòng sửa 4 (TK-25)

Dữ liệu bịa nhưng đọc như một ngôi làng thật, không cần tồn tại ngoài đời. Mọi nhà vườn có địa chỉ cùng kiểu “Ngõ 18, Xóm Giữa, phường Tây Tựu, Hà Nội” (có thể thêm “Số …” hoặc “ngách …”), lấy từ bốn xóm bịa là Giữa, Đồng, Bãi, Mới. Không còn dòng “Phường Tây Tựu, Hà Nội” trơn. Bảng nằm ở [village.ts](../../apps/api/src/database/seed/village.ts).

Ghim đặt rải không đều trong vùng ruộng khoảng 1,5 km × 1 km quanh tâm phường (vĩ độ 21,0655–21,0745; kinh độ 105,7228–105,7372), dồn nhẹ theo xóm: khoảng cách gần nhất giữa hai ghim là khoảng 160 m, không xếp vòng hay lưới. Kiểm thử [demo-enrichment.test.mjs](../../tests/integration/demo-enrichment.test.mjs) kiểm kiểu địa chỉ, khung vùng, khoảng cách tối thiểu 40 m và độ lệch bán kính. Tâm bản đồ vẫn là `VILLAGE_CENTER` của API.

Giờ đón khách seed khác nhau theo vườn (vườn chỉ mở buổi chiều tối để xem đèn ruộng cúc, vườn mở từ 05:30, vườn nghỉ thứ Hai, thứ Ba hoặc thứ Tư). Mỗi ngày vẫn một khoảng giờ vì lược đồ chưa hỗ trợ tách ca. Chỉ một vườn tạm ngưng và một vườn không đón khách; trạng thái “đã đóng cửa” ở thời điểm kiểm thử đến từ đồng hồ (giờ đóng cửa 16:00–16:30 và đồng hồ cố định 17:00 giờ Việt Nam), không từ lịch bất thường.

Điều khiển bản đồ dùng select gốc để chọn loại hoa và checkbox hiển thị kiểu công tắc cho “Chỉ hiện vườn đang mở cửa”. Cả hai cập nhật URL như trước. Công tắc nhận phím Space và được đọc với tên cùng trạng thái.

## Bản đồ vòng sửa 4 (TK-29)

Cột bản đồ dính ở màn hình rộng đặt `top` bằng `--header-h + 1rem` và chiều cao bằng khung nhìn trừ header, nên không bị header cố định che. Biểu tượng trạng thái trong ghim và danh sách vẽ bằng SVG, không dùng ký tự: chấm đặc là đang mở, đồng hồ là đã đóng, hai thanh dọc là tạm ngưng, vòng rỗng là không đón khách ([design.tsx](../../apps/web/src/components/design.tsx)). Mỗi hình khác nhau nên trạng thái không phụ thuộc màu.

## Vòng sửa 5 (20/11/2026 — S-3, S-14, TK-33, TK-35)

- **Ẩn giờ hôm nay khi tạm ngưng (S-3):** [visitStatus](../../apps/api/src/modules/village-map/visit-status.ts) trả `todayHours: null` khi `visitPaused` là `true`, bỏ qua khung giờ thứ trong ngày đó (kiểm thử đơn vị tại [visit-status.spec.ts](../../apps/api/src/modules/village-map/visit-status.spec.ts)). [page.tsx](../../apps/web/src/features/village-map/page.tsx) kiểm đồng bộ nên hàng danh sách và popup không hiện dòng “Giờ hôm nay” cho vườn tạm ngưng.
- **Tiêu đề, công tắc và thang chữ (TK-33, S-14, TK-35):** Đổi tiêu đề `/ban-do` sang “Bản đồ nhà vườn” (TK-33). Công tắc lọc vườn đang mở cửa bổ sung viền và nút nổi rõ ở trạng thái tắt trong [controls.module.css](../../apps/web/src/components/controls.module.css) (S-14); [map.module.css](../../apps/web/src/features/village-map/map.module.css) dùng token cỡ chữ từ [style.css](../../apps/web/src/style.css) (TK-35).


<a id="diem-chung"></a>

## Điểm chung của làng (QT-BD-10, vòng 9 B3)

**Trạng thái: đã triển khai và kiểm tra** (integration [landmarks.test.mjs](../../tests/integration/landmarks.test.mjs), 8 ca; E2E [round9.spec.ts](../../tests/e2e/round9.spec.ts) ở 390 và 1440 px). BQL quản lý các điểm chung như chợ hoa đêm, đình làng, bãi đỗ xe; khách thấy chúng trên bản đồ công khai.

**Dữ liệu** (`village_landmarks`, migration [1795045600000-village-landmarks.ts](../../apps/api/src/database/migrations/1795045600000-village-landmarks.ts), entity [landmark.entity.ts](../../apps/api/src/modules/village-map/landmark.entity.ts)): tên (2–120), loại (chợ hoa, đình/chùa, bãi đỗ xe, điểm khác), mô tả ngắn (5–500), vĩ độ/kinh độ, giờ hoạt động (tùy chọn, ≤ 200 ký tự), ảnh (tùy chọn, tối đa một, qua dịch vụ ảnh với loại chủ sở hữu `village-landmark`: resize và bỏ metadata ở máy chủ, xem [media](media.md)), trạng thái Hiển thị / Ẩn, `version`, cờ `isDemo`. Tọa độ theo đúng luật QT-BD-02: vĩ độ −90…90, kinh độ −180…180; **ngoài khu vực làng hoa thì 409 `LOCATION_OUTSIDE_AREA` cho tới khi BQL gửi `confirmOutside: true`**, khi đó điểm được đánh dấu `outsideArea` để kiểm tra.

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/map/landmarks` | công khai | Chỉ điểm Hiển thị, chỉ trường công khai (không có `version`, trạng thái) |
| `GET /api/admin/landmarks` | BQL | Mọi điểm kèm trạng thái, phiên bản |
| `POST /api/admin/landmarks` | BQL | 201; 422 theo trường; 409 ngoài khu vực |
| `PUT /api/admin/landmarks/:id` `{…, version, verified?}` | BQL | 409 `LANDMARK_CHANGED` kèm dữ liệu mới khi lệch phiên bản; `verified: true` bỏ cờ minh họa |
| `POST /api/admin/landmarks/:id/hide|show` `{ version }` | BQL | 409 khi đã ở trạng thái đó hoặc lệch phiên bản |
| `DELETE /api/admin/landmarks/:id` `{ version }` | BQL | 204, xóa luôn ảnh; 409 khi lệch phiên bản |

Mọi lệnh ghi khóa dòng điểm (`pessimistic_write`) trong giao dịch rồi mới kiểm tra phiên bản: hai BQL sửa, ẩn hay xóa cùng một điểm thì một thắng và một nhận 409.

**Bản đồ công khai** ([page.tsx](../../apps/web/src/features/village-map/page.tsx), [landmarks.tsx](../../apps/web/src/features/village-map/landmarks.tsx)). Điểm chung có **ghim riêng**: ô vuông bo góc có biểu tượng theo loại, phân biệt bằng hình dáng với ghim giọt nước của vườn (QT-BD-04). Khi rê chuột hoặc đặt tiêu điểm lên ghim, tên đầy đủ hiện bên dưới khung bản đồ để ghim vườn vẫn nhìn thấy và chọn được. Bấm hoặc chạm ghim để xem tên đầy đủ trong popup. Danh sách cũng hiển thị đầy đủ tên. Công tắc “Điểm chung của làng” (mặc định bật, giữ trên URL bằng `?diem-chung=0` khi tắt). Bộ lọc “Chỉ hiện vườn đang mở cửa” và bộ lọc loại hoa **không** ẩn điểm chung; chỉ công tắc của chúng ẩn chúng. Điểm chung là nguồn dữ liệu riêng: lỗi tải không làm mất ghim vườn, hiện khung lỗi nhỏ với “Thử tải lại điểm chung”. **Danh sách văn bản** (QT-BD-08) có mục “Điểm chung của làng” bên dưới danh sách vườn, mỗi dòng có loại, giờ, mô tả, ảnh nếu có, “Xem điểm trên bản đồ” và **“Chỉ đường”** (QT-BD-09, mở OpenStreetMap), dùng được khi nền bản đồ lỗi và ở chế độ “Danh sách” trên điện thoại. Điểm minh họa ghi “Dữ liệu minh họa, vị trí và giờ cần kiểm chứng với thực tế”. Phép đếm ghim vườn trong E2E cũ dùng `.leaflet-marker-icon:not(.landmark-marker)` vì ghim điểm chung cũng là marker Leaflet; ý nghĩa phép kiểm giữ nguyên.

**Quản lý của BQL** ([admin.tsx](../../apps/web/src/features/village-map/admin.tsx), mục “Điểm chung của làng” ở menu BQL, `/quan-tri/diem-chung`): danh sách (tải/rỗng/lỗi), thêm, sửa, tải ảnh bằng `MediaEditor`, ẩn/hiện, xóa có xác nhận (`Command` với `confirm`, gợi ý “Ẩn khỏi bản đồ” khi chỉ muốn tạm gỡ). Form dùng lại bản đồ chọn vị trí của vòng 8 (`LocationMap`, QT-BD-07); form thêm và form sửa mở được cùng lúc, mỗi form có bản đồ riêng.

**Sửa A3.** `LocationMap` dùng `useId()` cho id của đoạn hướng dẫn (trước là chuỗi cố định `location-map-help`), nên hai ô chọn vị trí trên một trang không trùng id; E2E mở form thêm và form sửa cùng lúc và kiểm không có id trùng.

**Dữ liệu demo.** [landmarks.ts](../../apps/api/src/database/seed/landmarks.ts) thêm ba điểm (chợ hoa đêm, đình làng, bãi đỗ xe) với tọa độ và giờ **ước lượng, không khảo sát** (QĐ-15), cờ `isDemo`; chạy lại không tạo trùng. Chạy trong `db:seed -- --demo` và `--enrich-demo`; lệnh seed không chạy trên CSDL dùng chung nào trong lượt này, E2E nhận chúng qua `scripts/e2e-prepare.mjs`.

| Mã ca (nhóm đặt) | Điều kiện nghiệm thu | Bằng chứng |
| --- | --- | --- |
| AC-BD10-1 | Chỉ BQL ghi được; khách, nhà vườn 403, chưa đăng nhập 401; dữ liệu không đổi | integration |
| AC-BD10-2 | Kiểm tra tên, loại, mô tả, vĩ/kinh độ (95, −91, thiếu, chữ), giờ, trường lạ; ngoài khu vực 409 rồi lưu khi xác nhận và đánh dấu | integration, E2E |
| AC-BD10-3 | Sửa theo phiên bản; hai BQL sửa/ẩn cùng lúc một thắng một 409 | integration |
| AC-BD10-4 | Điểm Ẩn không có ở API công khai; hiện lại thì có; API công khai không lộ `version` hay trạng thái | integration, E2E |
| AC-BD10-5 | Ảnh: chỉ BQL tải, tối đa một, đã resize, hiện ở API công khai, xóa điểm xóa ảnh | integration, E2E |
| AC-BD10-6 | Bản đồ: ghim riêng có nhãn chữ, công tắc bật/tắt chỉ ảnh hưởng điểm chung, bộ lọc “đang mở cửa” không ẩn điểm chung, danh sách văn bản có “Chỉ đường”, lỗi tải điểm chung không mất ghim vườn | E2E |
| AC-BD10-7 | Dữ liệu demo thêm đúng ba điểm minh họa, chạy lại không trùng, BQL bỏ cờ minh họa khi kiểm chứng | integration |

## Vòng 10: đồng bộ danh sách điểm chung của BQL (22/11/2026)

Danh sách quản trị điểm chung ([village-map/admin.tsx](../../apps/web/src/features/village-map/admin.tsx)) giữ tiêu đề mục `<h2>Danh sách điểm chung</h2>` và hiển thị từng điểm bằng `<ListRow heading="h3">` kèm `StatusPill` (`Đang hiển thị`/`Đang ẩn`, `Ngoài khu vực`) và `Notice` cảnh báo vị trí, giữ các nút thao tác trực tiếp trên vùng `rowNote` ([workspace.md](workspace.md)).

## Đồng bộ lựa chọn ghim vườn và điểm chung

- **Tham số URL loại trừ lẫn nhau và chọn trực tiếp trên bản đồ ([village-map/page.tsx](../../apps/web/src/features/village-map/page.tsx)):** Chọn một ghim vườn (`?vuon=`) xóa tham số điểm chung (`?diem=`) và trang; ngược lại chọn một điểm chung từ danh sách hoặc bấm/Enter trực tiếp vào ghim điểm chung trên `MapCanvas` đặt `?diem=` và xóa `?vuon=` để popup và trạng thái chọn trên URL luôn nhất quán.
- **Dọn ảnh sau commit:** Xóa điểm chung trong [landmarks.service.ts](../../apps/api/src/modules/village-map/landmarks.service.ts) xóa bản ghi ảnh trong giao dịch rồi xóa tệp vật lý sau commit qua `MediaService.purgeFiles`.
- **Hậu kiểm đổi vị trí vườn (`FR-FARM-04`, Phase 1):** Trong [VillageMapService.setLocation](../../apps/api/src/modules/village-map/village-map.service.ts), nhà vườn chưa từng ghim tọa độ (`lat IS NULL && lng IS NULL`) được lưu thẳng vị trí đầu tiên để hoàn thiện điều kiện công khai; khi vườn đã có ghim mà thay đổi tọa độ, thay đổi được xếp vào `farm_change_requests` để BQL duyệt trước khi cập nhật bản đồ công khai ([artisans](artisans.md)).


## Thẻ trải nghiệm tham quan trên bản đồ (Phase 4)

- `VillageMapService` ([village-map.service.ts](../../apps/api/src/modules/village-map/village-map.service.ts)) nạp kèm tối đa danh sách trải nghiệm `tour_experiences` đang mở có suất còn chỗ cho từng ghim nhà vườn; popup trên `/ban-do` ([village-map/page.tsx](../../apps/web/src/features/village-map/page.tsx)) gắn nút `"Đặt lịch tham quan"` dẫn thẳng tới `/trai-nghiem/:slug`. Xem thêm [tourism.md](tourism.md).

## Bản đồ toàn khung nhìn, CARTO Voyager và bản đồ minh họa (Việc 2, 02/12/2026)

- **Nền bản đồ CARTO Voyager & CSP ([page.tsx](../../apps/web/src/features/village-map/page.tsx), [app.ts](../../apps/api/src/app.ts)):** Thay lớp tile OSM mặc định bằng `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png` kèm bộ lọc CSS tông ấm áp (TK-10), bổ sung `https://*.basemaps.cartocdn.com` vào `img-src` của Helmet CSP và ghi công OpenStreetMap + CARTO; trình theo dõi lỗi chỉ giữ cảnh báo `"Chưa tải được nền bản đồ"` khi còn ô tile đang lỗi, và đã kiểm tải thực tế 135 HTTP 200 (0 lỗi CSP/JS) trên trình duyệt có giao diện (`xvfb-run`).
- **Bố cục toàn khung nhìn & gom cụm ([map.module.css](../../apps/web/src/features/village-map/map.module.css), [cluster.ts](../../apps/web/src/features/village-map/cluster.ts)):** `/ban-do` chiếm trọn chiều cao khung nhìn dưới header cố định; bảng lọc nổi thu gọn được bên trái trên desktop (`panelCollapsed`), giữ dải chuyển **Bản đồ / Danh sách** và bảng chi tiết neo phía dưới trên màn hình hẹp. Hàm thuần `clusterPins` ([cluster.test.ts](../../apps/web/src/features/village-map/cluster.test.ts)) giữ nguyên từng ghim ở `zoom >= 14` và gom cụm ở `zoom <= 13`.
- **Ghim tùy biến, ngăn chi tiết và phím `Escape`:** Ghim nhà vườn dùng vector SVG giọt nước kèm icon trạng thái đồng nhất với chú giải; khi chọn một vườn, ngăn `FarmDetailSheet` hiển thị ảnh vườn (`cover` từ API), giờ đón khách, loại hoa chính, địa chỉ, số điện thoại liên hệ (`tel:` hoặc số minh họa), nút **Chỉ đường** (Google Maps), **Xem vườn** và **Đặt tham quan**; nhấn `Escape` (bắt ở pha capture) đóng cả popup Leaflet lẫn `FarmDetailSheet`.
- **Bản đồ minh họa TK-11 ([illustrated-map.tsx](../../apps/web/src/features/village-map/illustrated-map.tsx)):** Nút bật/tắt **Bản đồ minh họa** ↔ **Bản đồ thực địa** dựng mặt bằng Tây Tựu theo tỷ lệ tọa độ thật của ghim và điểm chung trên nền `PaperTexture`, tự gắn minh họa SVG `ink-map-*` qua `InkIllustration` khi bộ 1B được gộp.

## Lớp nền bản đồ và đèn ghim (Việc 4, 04/12/2026)

- **Nền OpenStreetMap:** theo yêu cầu người dùng, mọi bản đồ dùng ô `tile.openstreetmap.org`, không cần khóa; thay cho lớp CARTO Voyager mô tả ở mục Việc 2 (CARTO đã đòi khóa API, không có khóa thì ô nền chỉ in “API KEY REQUIRED”). [base-tiles.ts](../../apps/web/src/components/base-tiles.ts) là chỗ duy nhất tạo lớp nền cho bản đồ làng, bản đồ chọn vị trí, tuyến lấy hoa và bản đồ ở tổng quan BQL; mỗi ô chỉ gửi origin làm Referer vì OSM yêu cầu. Kiểm thử: [map-tiles.spec.ts](../../tests/e2e/map-tiles.spec.ts).
- **Báo rỗng trên điện thoại:** lọc ra không còn vườn nào thì chế độ **Bản đồ** hiện thông báo (và nút **Xem cả vườn đang đóng cửa**) ngay dưới bản đồ; trước đó thông báo chỉ nằm ở chế độ Danh sách.
- **Đèn “thở”:** ghim vườn đang mở sáng nhịp 2 lần rồi dừng, thở lại khi trỏ chuột hoặc focus; giảm chuyển động thì đứng yên.
- **Giới hạn:** trên máy tính, bấm ghim mở cả popup Leaflet và ngăn chi tiết với thông tin trùng nhau (thiết kế của Việc 2, E2E đang dựa vào popup). Lọc “đang mở cửa” ngoài giờ đón khách cho danh sách rỗng, nên demo trong giờ mở cửa. Lộ trình gợi ý chưa làm vì chưa có dữ liệu tuyến.
