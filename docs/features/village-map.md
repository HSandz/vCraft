# Bản đồ làng nghề

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nền/công khai đã triển khai, phần quản lý chờ duyệt nhận diện** (MAP-01, MAP-02; [SRS](../srs.md)). API tọa độ, lịch tham quan, trạng thái theo giờ Việt Nam và lọc nhà vườn. Bằng chứng frontend chỉ dùng bộ kiểm tra hiện tại, không dùng kết quả của giao diện đã reset.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn gọi API cập nhật vị trí/lịch. Backend kiểm tra tọa độ, xác nhận khi ngoài khu vực và giờ đóng sau giờ mở, lưu vào hồ sơ. `GET /api/map/artisans` chỉ trả nhà vườn hoạt động, đủ hồ sơ và có tọa độ; trạng thái tham quan tính khi đọc theo UTC+7. Leaflet công khai đã có; màn hình chọn vị trí của chủ vườn chưa có.

## Frontend

`/ban-do` tải `/api/map/artisans`; lọc loại hoa lưu `phan-loai` vào URL, lọc đang mở cửa lưu `dang-mo=1`, chọn vườn lưu `vuon=:slug`. Leaflet chỉ được import trong [route bản đồ lazy](../../apps/web/src/features/village-map/page.tsx); không nằm trong chunk của trang chủ hoặc danh mục. Ghim dùng `divIcon` tự vẽ, giữ tọa độ server, có cả màu và ký hiệu cho mở/đóng/tạm ngưng/không đón khách.

Popup dựng tên, trạng thái, loại hoa, giờ hôm nay, địa chỉ và liên kết bằng DOM `textContent`; không đưa nội dung API vào HTML. Ảnh popup chỉ dùng thumb tải trễ. Có thể kéo/zoom và chọn bằng bàn phím. Lọc thay lớp ghim, giữ đối tượng bản đồ/nền hiện có để tránh callback hoạt ảnh chạm bản đồ đã bị hủy. Chọn từ danh sách mở đúng popup, kể cả các vườn gần nhau.

Từ 1.024 px, danh sách bên trái cuộn riêng và bản đồ bên phải dính với khung cao gần bằng cửa sổ. Ở khổ hẹp, chọn “Bản đồ” hoặc “Danh sách”. Hàng vườn có thumb, tên, ký hiệu và chữ trạng thái, giờ hôm nay nếu có. Kích hoạt hàng sẽ đổi `vuon` trong URL, mở bản đồ cùng popup và đưa focus đến liên kết hồ sơ trong popup. Escape đóng popup và trả focus về ghim.

Khi tile OSM lỗi, danh sách vẫn đọc được qua nút “Mở danh sách nhà vườn” trên mobile hoặc cột bên trái trên desktop. Có thể đọc địa chỉ, hoạt động, lưu ý và mở chỉ đường từ popup ngay cả khi nền không tải. Các tile lỗi được theo dõi riêng. Lọc rỗng gợi ý bỏ lọc. Dữ liệu trạng thái được tải lại mỗi phút và do backend tính.

KB-01 kiểm số ghim theo API, lọc vườn mở cửa và mở popup. Ca lỗi mạng chủ động chặn tile xác nhận danh sách vẫn thao tác được. Bán kính trung tâm dùng mặc định backend QĐ-15 (ước lượng 4 km); chưa thêm tọa độ hoặc địa điểm làng ngoài API. Chưa có UI cập nhật vị trí/lịch của nhà vườn.

### Nguồn tile và lỗi kết nối

Nền lấy trực tiếp từ `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, không đi qua API nghiệp vụ. CSP production đã cho phép nguồn này. Leaflet 1.9.4 mặc định không đặt chính sách Referer cho ảnh; trang production lại có header Helmet `Referrer-Policy: no-referrer`. Vì [chính sách OSM](https://operations.osmfoundation.org/policies/tiles/) yêu cầu Referer hợp lệ, lớp tile đặt riêng `referrerPolicy: strict-origin-when-cross-origin`: OSM chỉ nhận origin, không nhận đường dẫn/query; chính sách chung của các request khác vẫn giữ nguyên. Giữ attribution và cache trình duyệt, không thêm proxy, IP cố định hoặc nguồn tile ngoài CSP.

Nếu báo lỗi nền, xem request tile trong Network của trình duyệt. `ERR_CONNECTION_REFUSED` cần kiểm DNS/kết nối; lỗi CSP hoặc HTTP 403 cần kiểm nguồn ảnh và chính sách máy chủ tương ứng. Ngày 15/11/2026, máy local và Windows đều phân giải tên miền tile về loopback (`127.0.0.1`, `::1`). Hỏi trực tiếp DNS router `192.168.0.1` cũng trả loopback, trong khi DNS công khai trả IP Fastly. Dùng đúng IP để chẩn đoán vẫn gặp reset HTTPS. Đây là bằng chứng lỗi DNS/đường mạng, chưa xác định thành phần chặn và chưa chứng minh Tailscale là nguyên nhân. Không thay DNS/hosts/Tailscale của máy trong repo.

Để kiểm tra trên Windows, chạy `Resolve-DnsName tile.openstreetmap.org -Type A`, rồi so với `Resolve-DnsName tile.openstreetmap.org -Type A -Server 1.1.1.1`. Nếu DNS hiện tại trả loopback, kiểm DNS/bộ lọc của router hoặc nhà cung cấp mạng. Thử một mạng khác (ví dụ hotspot điện thoại) giúp phân biệt lỗi mạng local; cho phép `tile.openstreetmap.org` và `www.openstreetmap.org` trong bộ lọc nếu có. Sau khi đường mạng hoạt động, bấm “Thử tải nền lại”. Chỉ đổi DNS có thể chưa đủ nếu HTTPS vẫn bị reset; chưa có bằng chứng nền thật đã tải được trên mạng đang dùng.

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

Frontend phần công khai/xác thực đã có; nghiệm thu người dùng và các luồng quản lý đầy đủ còn chờ. HTTPS và môi trường triển khai chưa chốt. Bán kính khu vực đang dùng là giả định QĐ-15. Có nền bản đồ/popup và danh sách dự phòng; chưa kiểm thiết bị di động thật.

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

