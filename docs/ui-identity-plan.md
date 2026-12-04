# Kế hoạch nâng cấp giao diện: bản sắc làng hoa Tây Tựu

> **Trạng thái: Việc 1, 1B (bộ ảnh + SVG + WebP), 2 và 3 đã hoàn tất và gộp trên nhánh `main` (03/12/2026); còn phần chạy nạp CSDL `--enrich-demo` + integration test trên PostgreSQL và Việc 4.** Trang này nối tiếp [kế hoạch thiết kế lại frontend](frontend-redesign.md) (TK-01…TK-07, đã duyệt) và [rà soát UI/UX ngày 28/11](ui-ux-review.md). Nó không thay hai trang đó. Các quyết định mới mang mã TK-08…TK-18 ở [mục 3](#3-quyết-định-cần-duyệt) đã được ghi nhận tại [kiến trúc](architecture.md#nhận-diện-frontend-vbloom) với mã TK-47…TK-57 (để tránh trùng với TK-08…TK-46 của các vòng trước). Không dùng trang này làm bằng chứng nghiệm thu.

## Mục lục

1. [Rà soát hiện trạng](#1-rà-soát-hiện-trạng)
2. [Định hướng: “Làng hoa sống”](#2-định-hướng-làng-hoa-sống)
3. [Quyết định cần duyệt](#3-quyết-định-cần-duyệt)
4. [Nền tảng hệ thiết kế v2](#4-nền-tảng-hệ-thiết-kế-v2)
5. [Trang công khai](#5-trang-công-khai)
6. [Không gian làm việc theo vai trò](#6-không-gian-làm-việc-theo-vai-trò)
7. [Bộ ảnh tạo thêm](#7-bộ-ảnh-tạo-thêm)
8. [Lộ trình và thứ tự ưu tiên](#8-lộ-trình-và-thứ-tự-ưu-tiên)
9. [Kiểm tra và tiêu chí hoàn thành](#9-kiểm-tra-và-tiêu-chí-hoàn-thành)
10. [Ngoài phạm vi và rủi ro](#10-ngoài-phạm-vi-và-rủi-ro)

---

## 1. Rà soát hiện trạng

### Cách rà soát

- Trang công khai: chụp trực tiếp từ `https://vbloom.shop` ngày 02/12/2026 bằng Playwright (Chromium headless) ở 1.440×900 và 390×844. Các trang đã chụp: trang chủ, danh mục hoa, sản phẩm, danh sách nhà vườn, trang nhà vườn, bản đồ, trang lô, tra cứu lô, tin tức, bảng giá và đăng nhập.
- Trang sau đăng nhập: dùng ảnh trong báo cáo `npm run ui:report` gần nhất (29/11/2026, dữ liệu seed, chạy cục bộ). Lần này không đăng nhập vào production.
- Tham khảo: HoaLang (`hoalang.site/vi`: trang chủ, bản đồ, danh sách làng, đăng nhập) và nhận xét ở tab “Review” của tài liệu đề. Chỉ lấy ý tưởng, không chép bố cục hay nội dung.

### Điểm mạnh nên giữ

- Ý tưởng “Tây Tựu sau hoàng hôn” và ảnh hero ruộng cúc thắp đèn rất riêng. Đây là ảnh đẹp nhất trên site.
- **Tem lô** (dấu tròn kraft có mã lô) là đồ vật thương hiệu có chức năng thật. Nó nối logo với yêu cầu truy xuất §4.1.
- Trang lô (`/lo/:code`) đã kể chuyện tốt: hero ảnh, tem, dải mốc “Ngày 1 → Ngày 79”, nhật ký có ảnh.
- Cặp Fraunces và Be Vietnam Pro hiển thị tiếng Việt tốt. Bộ token màu đã kiểm tra tương phản.

### Vì sao site vẫn có cảm giác “website cơ bản”

| # | Vấn đề | Thấy ở đâu | Hệ quả |
| --- | --- | --- | --- |
| A1 | Bản sắc chỉ nằm trong ảnh. Bỏ ảnh đi thì chỉ còn nền sương, khối trắng và tiêu đề serif. Không có hoa văn, kết cấu, minh họa hay chi tiết thủ công nào. | Mọi trang, rõ nhất ở khu đăng nhập và ba không gian làm việc | Không ra chất “làng nghề”; trông như mẫu thương mại điện tử |
| A2 | Nhịp trang đơn điệu. Hầu như mục nào cũng là tiêu đề, lưới ảnh đều cỡ, rồi liên kết “Xem tất cả”. | Trang chủ, danh mục, tin tức | Cuộn trang không có cao trào; các trang khó phân biệt |
| A3 | Chưa có câu chuyện ở cấp làng. Menu “Chuyện làng hoa” dẫn tới `/tin-tuc` (tin cộng đồng), không phải trang về làng. | Header, footer | Thiếu lịch sử, niên đại, quy mô, hoa chủ lực, khoảnh khắc. Tab Review và HoaLang đều nêu điểm này |
| A4 | Trải nghiệm và tham quan bị giấu. Có `/trai-nghiem/:id` nhưng không có trang danh sách, không có mục trên menu hay trang chủ, hero không có nút “Đặt trải nghiệm”. | Toàn site công khai | Bỏ phí phần “du lịch làng nghề”, vốn là nửa còn lại của đề (Tourist) |
| A5 | Bản đồ là Leaflet với lớp nền OSM mặc định: màu không khớp thương hiệu, danh sách dài bên trái đẩy bản đồ xuống dưới, popup đơn giản. Không có ngăn chi tiết, nút “Chỉ đường” hay lộ trình. Khi chụp bằng Chromium headless, cả 1.440 px lẫn 390 px đều báo “Chưa tải được nền bản đồ”, bản đồ chỉ còn ghim trên nền xám. | `/ban-do` | Bản đồ là tiêu chí §4.3 và là màn hình dễ gây ấn tượng khi demo, nhưng đang yếu nhất trong nhóm trang công khai |
| A6 | Trang đăng nhập dùng thẻ chia đôi, ảnh nhỏ, trang vẫn có header đầy đủ, phía dưới để trống nhiều. | `/dang-nhap`, `/dang-ky` | Cảm giác như form quản trị, không giống “cửa vào làng” |
| A7 | Không gian làm việc là các hộp trắng xếp chồng. Ba vai trò dùng cùng một khuôn và không có ảnh. Dưới mọi h1 đều có dòng “Dữ liệu minh họa”. Sidebar sáng, gần như trùng màu nền. | `/khach-hang`, `/quan-ly/*`, `/quan-tri/*` | Đúng chức năng nhưng trông như bảng quản trị chung; nhà vườn hay BQL không thấy “vườn của mình” hay “làng của mình” |
| A8 | Footer mỏng: thiếu liên hệ BQL, số điện thoại bấm để gọi, giờ làm việc, liên kết nhanh và đăng ký nhận tin. | Mọi trang công khai | Site không có vẻ của một đơn vị chính thức |
| A9 | Chi tiết chưa chăm chút: bộ chọn tháng gồm 12 nút đều nhau và nặng; ô “Giờ đón khách” trên trang nhà vườn bị dính chữ (“Không đón khách tham quanLịch theo giờ Việt Nam”); trang chủ chưa có gallery khoảnh khắc và chưa có cảm nhận khách. | Trang chủ, `/nha-vuon/:slug` | Từng lỗi nhỏ cộng lại làm giảm độ tin cậy |

### HoaLang làm tốt điểm nào, nên lấy ý gì

| HoaLang có | Lấy ý tưởng gì cho vBloom | Không lấy |
| --- | --- | --- |
| Đăng nhập chia đôi màn hình: ảnh nghệ nhân toàn chiều cao, câu trích, vài con số | Trang đăng nhập/đăng ký dạng “cửa làng”: ảnh đêm toàn chiều cao, lời người trồng, tem làng | Nhãn song ngữ “Credentials gateway”, chữ in hoa giãn rộng khắp nơi |
| Bản đồ toàn màn hình, bảng lọc nổi, ngăn chi tiết bên phải | Bản đồ chiếm trọn khung nhìn, có bảng lọc nổi và ngăn chi tiết (trên điện thoại là bottom sheet) | Bản đồ 3D toàn quốc (vBloom chỉ có một làng) |
| Trang làng có ô thông tin (tỉnh, tọa độ, niên đại, quy mô) và gallery | Trang mới “Làng hoa Tây Tựu” | Số liệu không có nguồn |
| Thẻ workshop có thời lượng, giá/người và nút đặt chỗ | Trang danh sách trải nghiệm, khối trải nghiệm trên trang chủ và trang vườn | Bịa workshop. Chỉ hiển thị trải nghiệm thật do nhà vườn tạo |
| Khối tối xen giữa các khối sáng, viền mảnh, góc khung trang trí | Nhịp sáng/tối có chủ đích và một bộ hoa văn riêng của làng hoa | Màu nâu đỏ và kiểu chữ nghiêng toàn trang của HoaLang |

Tham khảo thêm để lấy ý (chỉ ý tưởng): trang di sản kiểu Google Arts & Culture (dòng thời gian, ảnh lớn có chú thích), các trang làng nghề Nhật như Arita hay Kyoto craft (tiết chế, có triện đỏ), Keukenhof (mùa là nội dung), Floret Flower Farm (ảnh tay người làm, giọng kể ngôi thứ nhất).

---

## 2. Định hướng: “Làng hoa sống”

Giữ hạt nhân đã duyệt (đêm thắp đèn, sáng sớm, tem lô) và thêm **lớp truyền thống** cùng **lớp sống động**. Mục tiêu: mỗi màn hình, kể cả màn hình quản trị, nhìn vào là biết đây là làng hoa Tây Tựu.

### Ba lớp nhận diện

1. **Lớp ảnh** (đã có): ảnh đêm ở các điểm chuyển, ảnh ban ngày ở màn hình đọc.
2. **Lớp thủ công** (mới):
   - **Hoa văn hoa cúc**: một họa tiết hoa cúc tám cánh, nét mảnh, dựng hình học từ logo hiện có. Dùng làm dải viền, đường chia mục và nền chìm.
   - **Triện son** (dấu đỏ vuông) cho những gì BQL xác nhận: nhà vườn đã duyệt, bảng giá chính thức, đánh giá đã xác thực. Tem lô (tròn, kraft) thuộc về nhà vườn; triện son (vuông, đỏ) thuộc về BQL. Hai con dấu có hai nghĩa rõ ràng.
   - **Minh họa nét mực** cho cảnh quen của Tây Tựu: xe đạp chở hoa, gánh hoa, nhà lưới, cột đèn ruộng cúc, chợ hoa đêm. Dùng ở trạng thái rỗng, 404, trang đăng ký, footer và bản đồ minh họa.
   - **Kết cấu giấy**: giấy dó hoặc kraft rất nhẹ, chỉ ở các khối “câu chuyện” và tem.
3. **Lớp sống động** (mới): làng có nhịp thời gian thật.
   - **Vòng mùa hoa**: lịch tròn 12 tháng thay cho 12 nút.
   - **“Hôm nay ở Tây Tựu”**: số vườn đang mở cửa, số lứa sắp cắt, phiên chợ đêm. Tất cả lấy từ dữ liệu thật.
   - **Lịch âm** trong khu làm việc: rằm, mùng một, Tết, 8/3, 20/10, 20/11 là các đỉnh nhu cầu hoa. Đây là chi tiết vừa truyền thống vừa hữu ích cho nhà vườn.

### Nguyên tắc (bổ sung cho §3 của frontend-redesign)

- Hoa văn **có liều lượng**: tối đa một dải hoa văn trên mỗi khung nhìn. Không phủ họa tiết lên ảnh.
- Mỗi chi tiết trang trí phải gắn một nghĩa: tem là lô, triện là BQL xác nhận, hoa văn là ranh giới mục, minh họa là trạng thái hoặc khoảng trống.
- Hiện đại ở bố cục, chuyển động và tương tác (bento, sticky, drawer, view transition, scroll reveal). Truyền thống ở chất liệu, hoa văn, dấu và giọng kể.
- Không dùng biểu tượng sáo rỗng như rồng phượng, trống đồng hay nón lá rải khắp nơi. Không mượn tranh Đông Hồ (đó là bản sắc của làng nghề khác).

---

## 3. Quyết định cần duyệt

Nhóm đã duyệt TK-01…TK-46 ở các vòng trước. Mười một quyết định dưới đây đã được người dùng duyệt ngày 02/12/2026 và ghi vào [kiến trúc](architecture.md#nhận-diện-frontend-vbloom) theo mã TK-47…TK-57 (tránh trùng dãy TK-08…TK-46 hiện có).

| Mã | Mã kiến trúc & trạng thái | Câu hỏi | Phương án đã duyệt | Thay thế | Ghi chú |
| --- | --- | --- | --- | --- | --- |
| TK-08 | **TK-47 (Đã duyệt)** | Thêm màu truyền thống | **Son** `#A3362B` (đỏ triện) chỉ dùng cho triện BQL và một điểm nhấn mỗi trang | Không thêm màu | Kiểm tương phản: chữ trắng trên son đạt 6,73:1 (≥ 4,5:1) |
| TK-09 | **TK-48 (Đã duyệt)** | Nền giấy cho khối câu chuyện | Nền **giấy dó** `#F3EEE4` kèm kết cấu nhẹ, **chỉ** ở khối câu chuyện/làng | Giữ toàn bộ nền sương `#F4F6F2` | Nới một phần TK-02 (đã loại nền kem làm nền mặc định). Nền trang đọc vẫn là sương |
| TK-10 | **TK-49 (Đã duyệt)** | Lớp nền bản đồ | Đổi sang lớp nền tiết chế có ghi công (ví dụ CARTO Positron/Voyager) và tô lại bằng CSS filter theo tông thương hiệu; vẫn dùng Leaflet | MapLibre GL cùng vector tiles và style tự thiết kế (đẹp nhất nhưng thêm thư viện và cần nhà cung cấp tile/khóa) | Cần đọc điều khoản nhà cung cấp tile. Không phụ thuộc `tile.openstreetmap.org` cho production **Đổi lại ngày 04/12/2026 theo yêu cầu người dùng:** mọi bản đồ dùng ô `tile.openstreetmap.org` (CARTO đã đòi khóa API); giữ bộ lọc CSS. |
| TK-11 | **TK-50 (Đã duyệt)** | Bản đồ minh họa vẽ tay | Thêm lớp **bản đồ minh họa** Tây Tựu (SVG/ảnh, ghim tọa độ thật), bật/tắt cạnh bản đồ thật | Không làm | Tốn công vẽ. Đây là chi tiết “đáng nhớ” nhất khi demo |
| TK-12 | **TK-51 (Đã duyệt)** | Cấu trúc menu | Menu: **Hoa · Nhà vườn · Trải nghiệm · Bản đồ · Làng Tây Tựu**; đổi “Chuyện làng hoa” thành “Tin làng”, đặt trong “Làng Tây Tựu”; “Tra cứu lô” làm nút tem ở header | Giữ menu hiện tại | Thêm route `/lang-hoa` và `/trai-nghiem` |
| TK-13 | **TK-52 (Đã duyệt)** | Nội dung trang làng | Nội dung tĩnh do nhóm biên soạn, có nguồn. Số liệu chưa có nguồn thì không hiển thị | BQL sửa được qua khu quản trị (cần backend) | Không bịa số hộ, diện tích hay niên đại |
| TK-14 | **TK-53 (Đã duyệt)** | Lịch âm trong khu làm việc | Linh hoạt kết hợp giữa hàm tự viết (thuật toán Hồ Ngọc Đức) và/hoặc thư viện có sẵn phù hợp nhất, kèm unit test theo bảng ngày đã biết | Chỉ tự viết hoặc chỉ dùng thư viện | Đây là tính toán thật, không phải dữ liệu giả |
| TK-15 | **TK-54 (Đã duyệt)** | Khu làm việc | Sidebar **tối** (`--dusk`), có tem logo và thẻ “vườn của tôi”/“làng” ở đầu; bỏ dòng “Dữ liệu minh họa” dưới mỗi h1, thay bằng một dải demo chung | Giữ sidebar sáng | Sửa §6.11 frontend-redesign |
| TK-16 | **TK-55 (Đã duyệt)** | Nhãn nhỏ trên tiêu đề (eyebrow) | Cho phép **một** kiểu eyebrow (chữ thường, có hoa văn nhỏ phía trước) ở mục lớn trang công khai | Giữ quy tắc cấm | Nguyên tắc 6 cũ cấm “chữ in hoa giãn rộng”; đề xuất này không dùng in hoa |
| TK-17 | **TK-56 (Đã duyệt)** | Đăng ký nhận tin ở footer | Hoãn: chỉ làm khi có backend lưu email, xác nhận và hủy đăng ký | Làm ngay | Không làm form giả lưu trên trình duyệt |
| TK-18 | **TK-57 (Đã duyệt)** | Ngân sách bộ ảnh mới ([mục 7](#7-bộ-ảnh-tạo-thêm)) | **Khoảng 190 ảnh** (61 nhận diện, 16 nét mực, khoảng 116 dữ liệu demo); lưu trong Git như bộ hiện có; JPEG chất lượng 88 cho ảnh mới; ảnh nhận diện xuất WebP | Ít hơn: chỉ nhận diện và nét mực (77 ảnh), không thêm ảnh dữ liệu demo | Ước tính thêm khoảng 85–110 MiB vào repo (bộ hiện có là 118 MiB). Nếu repo quá nặng, cân nhắc Git LFS; đó là quyết định riêng vì ảnh hưởng CI và triển khai |

---

## 4. Nền tảng hệ thiết kế v2

Làm phần này trước. Nó sửa được nhiều trang cùng lúc.

### 4.1 Token (thêm vào [style.css](../apps/web/src/style.css))

- Màu: `--son` (TK-08), `--paper-warm` (TK-09), `--dusk-2` cho sidebar và các bề mặt tối, `--lamp-glow` để làm vầng sáng.
- Hình: thêm `--radius-arch` (vòm, đã có trong spec), `--frame-corner` (độ dài góc khung trang trí).
- Chuyển động: `--ease-out-soft`, `--dur-1/2/3`; mọi hiệu ứng đều tắt khi `prefers-reduced-motion`.
- Bề mặt tối cho khu làm việc: `--ws-sidebar-bg`, `--ws-sidebar-ink`, `--ws-sidebar-active`.

### 4.2 Bộ hoa văn và minh họa (thư mục đề xuất `apps/web/src/components/ornament/`)

| Thành phần | Mô tả | Dùng ở |
| --- | --- | --- |
| `FlowerRule` | Đường chia có hoa cúc tám cánh ở giữa | Ranh giới mục lớn, đầu footer |
| `PatternBand` | Dải hoa văn hoa cúc lặp, cao 12–16 px, SVG `pattern` | Đầu footer, mép khối tối, đầu sidebar |
| `CornerFrame` | Bốn góc khung mảnh (gợi khung ảnh thờ, khung tranh) | Ảnh chân dung nhà vườn, ô trích dẫn, vé tham quan |
| `Seal` | Triện son vuông, chữ khắc ngắn (“BQL xác nhận”, “Giá chính thức”) | Huy hiệu xác minh, bảng giá, đánh giá đã xác thực |
| `LotStamp` | Đã có; thêm biến thể nhỏ cho thẻ danh sách | Giữ nguyên vai trò |
| `InkIllustration` | Bộ 8–10 minh họa nét mực SVG: xe đạp chở hoa, gánh hoa, nhà lưới, đèn ruộng, chợ đêm, bình tưới, kéo cắt cành, bó kraft | Trạng thái rỗng, 404, đăng ký, thẻ vai trò, footer |
| `SeasonWheel` | Vòng 12 tháng; mỗi loại hoa là một cung màu theo mùa; kim chỉ tháng hiện tại; bấm tháng để lọc | Trang chủ, trang làng, danh mục |
| `PaperTexture` | Lớp nhiễu và sợi giấy, opacity 0,04–0,06 | Khối câu chuyện, tem |

Minh họa phải là SVG nét đơn sắc dùng `currentColor`, để tô theo nền sáng hoặc tối. Bản nháp được sinh bằng AI (bộ `ink`, [mục 7](#7-bộ-ảnh-tạo-thêm)), vector hóa, làm sạch nét, rồi ghi nguồn ở `/nguon-anh`.

### 4.3 Thành phần tương tác cần thêm hoặc chuẩn hóa

- `Drawer` / `BottomSheet`: xem nhanh sản phẩm, chi tiết vườn trên bản đồ, bộ lọc trên điện thoại.
- `Carousel` dùng `scroll-snap`, không thêm thư viện: nhà vườn, trải nghiệm, gallery.
- `StatCard` có sparkline SVG và mức thay đổi; `Stepper` theo máy trạng thái báo giá (Draft → Sent → Bidding → Accepted → In Production → Delivered).
- `Ticket` (vé tham quan dạng giấy có răng cưa, tem, QR); `Timeline` dọc/ngang dùng chung cho lô, lịch sử làng và đơn hàng.
- `CommandSearch` (Ctrl/⌘ + K) trong khu làm việc.
- Bộ icon: rà lại theo §1.4 của ui-ux-review, nét 1,5 px thống nhất; thêm vài icon riêng (bó hoa, luống, nhà lưới, tem).

### 4.4 Chuyển động

- Hero: giữ hiệu ứng đèn sáng dần; thêm parallax nhẹ hoặc Ken Burns 20 giây trên ảnh hero.
- Cuộn trang: các khối hiện dần bằng CSS scroll-driven animations; trình duyệt không hỗ trợ thì hiện ngay.
- Chuyển trang: View Transitions API cho ảnh thẻ sản phẩm/vườn sang ảnh hero trang chi tiết.
- Vi tương tác: tem lô xoay nhẹ khi hover, đèn ghim bản đồ “thở” với vườn đang mở cửa.

---

## 5. Trang công khai

Thứ tự trong mục này cũng là thứ tự ưu tiên.

### 5.1 Header và footer

- **Header**: trong suốt trên hero, chuyển nền khi cuộn (đã có cơ chế header thu gọn). Menu theo TK-12. Nút tem “Tra cứu lô” mở ô nhập mã lô hoặc quét QR. Thêm ô tìm kiếm thu gọn. Trên điện thoại, menu toàn màn hình nền đêm, có minh họa và các liên kết lớn.
- **Footer** (nền `--dusk`, dải `PatternBand` ở mép trên):
  - Cột 1: logo tem và câu “Tinh hoa làng nghề, muôn phương lan tỏa”.
  - Cột 2: Khám phá (Hoa, Nhà vườn, Trải nghiệm, Bản đồ, Tra cứu lô).
  - Cột 3: Làng (Về Tây Tựu, Tin làng, Bảng giá, Nguồn ảnh).
  - Cột 4: Liên hệ BQL: địa chỉ, số điện thoại dạng `tel:`, giờ làm việc, nút “Chỉ đường” mở Google Maps. Chỉ dùng thông tin thật hoặc ghi rõ là dữ liệu demo.
  - Cuối footer: minh họa xe đạp chở hoa, nhãn “Dữ liệu demo”, bản quyền.

### 5.2 Trang chủ: một ngày ở Tây Tựu

Sắp lại thành một mạch kể, xen kẽ sáng và tối:

1. **Hero đêm** (giữ ảnh hiện có): hai nút “Khám phá hoa” và “Đặt trải nghiệm”. Dưới hero là dải “Hôm nay ở Tây Tựu”: số vườn đang mở cửa, số lứa sắp cắt trong 14 ngày, số lứa vừa rời vườn. Dữ liệu từ `GET /api/home`, thêm trường nếu cần.
2. **Giới thiệu làng** (nền giấy): một đoạn mở đầu có chữ hoa đầu đoạn, ảnh vòm và 3–4 con số có nguồn (TK-13), liên kết “Câu chuyện làng hoa”.
3. **Vòng mùa hoa** (`SeasonWheel`) thay cho 12 nút tháng. Bên cạnh là các loại hoa đang rộ, đầu mùa và cuối mùa.
4. **Sắc hoa tháng này**: lưới bento (một ảnh lớn, bốn ảnh nhỏ) như hiện nay, thêm nút **Xem nhanh** mở ngăn kéo (theo tab Review).
5. **Một ngày ở Tây Tựu** (khối tối, cuộn ngang hoặc sticky): 3h chợ hoa đêm, 6h cắt hoa, 10h đóng bó, 17h chăm luống, 19h thắp đèn. Mỗi mốc có ảnh và một câu. Đây là khối “văn hóa” chính, lấy cảm hứng từ góp ý “khoảnh khắc” trong tab Review.
6. **Người giữ mùa hoa**: carousel 3–5 nhà vườn, ảnh có `CornerFrame`, câu nói, số năm làm nghề và triện “BQL xác nhận”.
7. **Trải nghiệm & workshop**: thẻ có tên, thời lượng, giá/người, ngày gần nhất còn chỗ, nút đặt. Dữ liệu thật từ tính năng [tourism](features/tourism.md).
8. **Theo một lứa hoa**: giữ khối tem lô hiện có.
9. **Bản đồ thu nhỏ**: bản đồ minh họa (TK-11) hoặc ảnh tĩnh của bản đồ, ghim vườn đang mở; bấm vào thì sang `/ban-do`.
10. **Khoảnh khắc**: gallery masonry lấy ảnh nhật ký lô và ảnh trải nghiệm thật, có chú thích nghiêng.
11. **Khách nói gì**: 3 đánh giá đã xác thực, kèm triện.
12. **Tin làng** (giữ), rồi footer.

### 5.3 Trang mới “Làng hoa Tây Tựu” (`/lang-hoa`, TK-12/TK-13)

- Hero ảnh bình minh sương, kèm câu trích mở đầu.
- Ô thông tin bên phải: vị trí (phường Tây Tựu, Hà Nội), tọa độ, các loại hoa chủ lực, mùa cao điểm. Niên đại và quy mô chỉ hiển thị khi có nguồn.
- **Dòng thời gian lịch sử** (`Timeline` dọc, nền giấy): từ làng trồng rau/hoa truyền thống đến làng hoa hiện đại. Nội dung phải có nguồn và ghi nguồn ở cuối trang.
- “Nét đặc sắc”: ruộng cúc thắp đèn (giải thích vì sao thắp đèn: kéo dài ngày để cúc không ra nụ sớm), nhà lưới, chợ hoa đêm, nghề bó kraft.
- Vòng mùa hoa, gallery và lời mời “Ghé thăm” dẫn sang bản đồ và trải nghiệm.

### 5.4 Trang mới “Trải nghiệm” (`/trai-nghiem`)

- Bộ lọc theo loại (tham quan, workshop cắm hoa, chụp ảnh), ngày, thời lượng, giá, số chỗ còn.
- Thẻ dạng vé (`Ticket`). Có chế độ lịch tuần để xem các khung giờ.
- Trang chi tiết `/trai-nghiem/:id` (đã có): hero rộng hơn, khối “Bạn sẽ làm gì” theo các bước có minh họa, thông tin vườn kèm bản đồ nhỏ, cột đặt vé dính bên phải.

### 5.5 Bản đồ (`/ban-do`)

- Bản đồ **chiếm trọn khung nhìn** dưới header. Bảng lọc nổi ở góc trái gồm loại hoa, “Đang mở cửa”, “Có workshop”, điểm chung của làng.
- Danh sách vườn nằm trong ngăn trái thu gọn được, không còn đẩy bản đồ xuống. Trên điện thoại: bản đồ ở trên, **bottom sheet** kéo được ở dưới.
- **Ghim tùy biến**: hoa cúc nhỏ, màu theo trạng thái (mở, đóng, tạm ngưng, không đón khách). Ghim vườn đang mở có hiệu ứng đèn “thở”. Gom cụm khi thu nhỏ.
- **Ngăn chi tiết** khi bấm ghim: ảnh vườn, trạng thái và giờ hôm nay, hoa chính, trải nghiệm sắp tới, các nút “Chỉ đường” (Google Maps theo tọa độ), “Gọi” (`tel:`), “Xem vườn”, “Đặt tham quan”.
- **Lớp nền** theo TK-10, bật/tắt **bản đồ minh họa** theo TK-11.
- **Lộ trình gợi ý** (làm ở việc 4): 2–3 tuyến đi bộ hoặc xe đạp nối các vườn đang mở, ví dụ “Sáng sớm chợ hoa” hay “Chiều ruộng cúc thắp đèn”. Tuyến do BQL định nghĩa từ các điểm thật.
- Sửa lỗi tải nền bản đồ ở A5 và kiểm tra lại trên trình duyệt thật.

### 5.6 Danh mục, sản phẩm, nhà vườn, lô

- **Danh mục `/hoa`**: dải đầu trang có ảnh theo mùa; một hàng chip cuộn ngang (đã nêu ở ui-ux-review); khi hover thẻ thì hiện ảnh thứ hai; huy hiệu nhỏ “Đang mùa”, “Có nhật ký lô”; có xem nhanh; bộ lọc trên điện thoại mở dạng bottom sheet.
- **Sản phẩm `/hoa/:slug`**: gallery lớn; cột mua hàng dính bên phải; thẻ “Từ vườn” có ảnh chân dung nhỏ và triện; tem lô dẫn sang nhật ký. Bảng giá lẻ và giá sỉ theo bậc số lượng, nếu nhóm chốt nghiệp vụ ở [mục 10](#10-ngoài-phạm-vi-và-rủi-ro).
- **Nhà vườn `/nha-vuon/:slug`**: hero ảnh với chân dung vòm và `CornerFrame`; dải số liệu của vườn (chỉ hiển thị khi có dữ liệu); “Chuyện của vườn” trên nền giấy; gallery; trải nghiệm của vườn; cột bên có trạng thái, giờ, “Chỉ đường”, “Gọi”, “Yêu cầu báo giá”. Sửa lỗi dính chữ ở A9.
- **Danh sách nhà vườn**: thẻ chân dung kèm ảnh ruộng, triện xác nhận, trạng thái mở cửa; có chuyển nhanh sang xem trên bản đồ.
- **Lô `/lo/:code`**: giữ bố cục. Thêm thanh tiến trình theo giai đoạn (icon luống, nụ, nở, cắt, bó) để khách quét QR biết ngay lô đang ở đâu; thêm nút chia sẻ và in tem.

### 5.7 Đăng nhập, đăng ký, khôi phục mật khẩu

- Bố cục chia đôi toàn màn hình. Nửa trái là ảnh đêm ruộng cúc toàn chiều cao, kèm lời người trồng, tem làng và `PatternBand`. Nửa phải là form trên nền giấy.
- Ẩn menu chính; chỉ giữ logo và nút quay lại trang chủ.
- Đăng ký: chọn vai trò bằng hai thẻ minh họa (“Tôi đến mua hoa” có giỏ hoa, “Tôi là nhà vườn Tây Tựu” có nhà lưới). Đăng ký nhà vườn chia thành các bước có `Stepper` và giải thích quy trình BQL duyệt.
- Trên điện thoại: ảnh thu thành dải 30% chiều cao, form ở dưới.

### 5.8 Trang phụ

- 404: minh họa xe đạp chở hoa “lạc đường”, có liên kết về trang chủ hoặc bản đồ.
- Trạng thái rỗng và lỗi: dùng `InkIllustration` thay cho icon trơn.
- Tin làng: bài nổi bật lớn, nhãn chuyên mục có màu ngữ nghĩa (giá vật tư, lịch cúp điện, chính sách). Lịch cúp điện hiển thị dạng lịch.

---

## 6. Không gian làm việc theo vai trò

Ba vai trò dùng chung **một khung**, nhưng **mỗi vai trò có một trang chủ riêng** để người dùng thấy đúng thứ của mình.

### 6.1 Khung chung (TK-15)

- **Sidebar tối** (`--dusk`): `PatternBand` ở đầu; tem logo; thẻ ngữ cảnh (ảnh và tên vườn với nhà vườn; “Ban quản lý làng hoa” và triện son với BQL; tên và hạng với khách mua). Mục đang chọn dùng vạch vàng đèn. Trên desktop thu gọn được thành cột icon; trên điện thoại là ngăn trượt.
- **Thanh trên**: breadcrumb, `CommandSearch`, chuông thông báo, hộp thư, menu người dùng. Bỏ menu công khai khỏi thanh trên của khu làm việc, chỉ giữ liên kết “Xem trang công khai”.
- **Đầu trang chủ vai trò**: lời chào theo giờ (“Chào buổi sáng, anh Lâm”), ngày dương và **âm lịch** (TK-14), dịp sắp tới (“Còn 9 ngày đến Rằm tháng Mười Một”), một ảnh nền mỏng theo mùa.
- **Thẻ số liệu** `StatCard`: icon riêng, sparkline 30 ngày, mức thay đổi. Không hiện thẻ khi không có dữ liệu (§1.8 ui-ux-review).
- Dữ liệu demo: bỏ dòng “Dữ liệu minh họa” dưới mỗi h1, thay bằng một dải mỏng cố định ở thanh trên.
- Trạng thái rỗng có minh họa và một hành động chính.

### 6.2 Nhà vườn: “Vườn của tôi”

- **Trang chủ**: thẻ lớn có ảnh bìa vườn, công tắc nhanh trạng thái đón khách hôm nay, giờ mở cửa. Bên dưới là “Việc hôm nay” (báo giá sắp hết hạn, phần việc trễ, đơn cần giao) dạng danh sách gọn có hạn chót đếm ngược. Kèm “Lô đang trên luống” (thẻ ảnh có thanh giai đoạn) và lịch âm với các dịp cao điểm.
- **Lô và nhật ký**: thêm chế độ xem bảng theo giai đoạn (Làm đất, Xuống giống, Chăm sóc, Nở, Thu hoạch, Đã bán), mỗi lô là thẻ có ảnh mốc gần nhất. Trên điện thoại, form “Ghi mốc nhật ký” ưu tiên mở camera, nút lớn, chọn nhanh công đoạn thường dùng, vì nhà vườn ghi ngay ngoài ruộng.
- **Hồ sơ vườn**: chỉnh sửa có xem trước trang công khai cạnh bên.
- **Ví và thống kê**: biểu đồ doanh thu theo tháng, kèm vạch đánh dấu các dịp lễ trên trục thời gian.

### 6.3 Khách mua: “Sổ đặt hoa”

- **Trang chủ**: “Việc cần làm” (đặt cọc, kiểm nhận, xem chào giá) với hạn đếm ngược. Mỗi đơn sỉ có `Stepper` theo máy trạng thái báo giá.
- **So sánh chào giá**: bảng đặt cạnh nhau (giá, thời gian hoàn thành, số lượng nhận, đánh giá vườn), có triện “BQL xác nhận” cho vườn đã duyệt, nút chấp nhận rõ ràng và hộp xác nhận. Một đơn có thể do nhiều vườn cùng nhận, nên hiển thị phần phân bổ theo từng vườn.
- **Ví vé tham quan**: vé dạng `Ticket` có QR, ảnh vườn, giờ và nút chỉ đường.
- **Giỏ và thanh toán**: thanh tiến trình 3 bước; nhóm sản phẩm theo vườn, có ảnh chân dung nhỏ của vườn.

### 6.4 Ban quản lý: “Phòng điều hành làng”

- **Trang chủ** gồm:
  - Bản đồ làng thu nhỏ với trạng thái các vườn.
  - Hàng đợi: hồ sơ chờ duyệt, đánh giá chờ kiểm, phản ánh.
  - Đơn lớn cần điều phối.
  - Lịch cúp điện và tin sắp đăng.
  - Mỗi nhóm vai trò BQL (kiểm duyệt, điều phối, tài chính, quản trị) có bố cục ưu tiên riêng (§1.12 ui-ux-review).
- **Duyệt nhà vườn**: thẻ ưu tiên ảnh (ảnh vườn, giấy tờ, vị trí trên bản đồ nhỏ). Khi duyệt, đóng triện son vào hồ sơ; triện này hiển thị trên trang công khai của vườn.
- **Điều phối đơn lớn**: bảng phân bổ có thanh năng lực theo từng hộ (đã nhận / có thể nhận), tổng phân bổ so với số lượng yêu cầu. Cảnh báo ngay trên giao diện khi phân bổ vượt, còn backend vẫn là nơi kiểm tra cuối.
- **Bảng giá sỉ, tin cộng đồng, điểm chung của làng**: dùng form, có xem trước đúng như trang công khai.

### 6.5 Người giao hàng

Giữ hướng “phiếu chạy” trên điện thoại (Phase 4). Thêm bản đồ tuyến, nút gọi và chỉ đường, và chụp ảnh bằng chứng giao hàng với nút lớn.

---

## 7. Bộ ảnh tạo thêm

### 7.1 Vì sao cần thêm ảnh

Thiết kế ở mục 5–6 thêm nhiều chỗ cần ảnh mà bộ hiện có không phủ được: hero theo mùa, trang `/lang-hoa` và `/trai-nghiem`, khối “Một ngày ở Tây Tựu”, gallery khoảnh khắc, chân dung “Người giữ mùa hoa”, gallery của từng vườn, đầu trang khu làm việc, kết cấu giấy và bản nháp minh họa nét mực. Hiện repo có 211 ảnh sinh (118 MiB) và 20 ảnh nhận diện (5,1 MiB). Nếu không có ảnh mới, các khối mới sẽ phải dùng lại ảnh cũ, và bộ ảnh vốn đã bị nhận xét là đơn điệu ([frontend-redesign §8.1](frontend-redesign.md#81-bộ-hiện-có)) sẽ càng lặp.

Mục tiêu là đủ ảnh để **không khối nào phải dùng lại một ảnh đã xuất hiện trên cùng trang**, và mỗi vườn demo có bộ ảnh riêng.

### 7.2 Model, công cụ và quy tắc

- **Model:** mọi ảnh mới dùng Sunburst 2.6 `cx/gpt-image-2.6-sunburst` qua 9Router, thao tác theo skill `9router-image`. Trước khi sinh, chạy lệnh khám phá của skill (`/v1/models/image`, `/v1/models/info?id=cx/gpt-image-2.6-sunburst`) để xác nhận model còn dùng được và các khổ hỗ trợ. Nếu có khổ lớn hơn 1.536 px thì dùng cho hero.
- **Pipeline:** ảnh vào repo phải đi qua [demo_image_plan.py](../scripts/demo_image_plan.py) → [generate_demo_images.py](../scripts/generate_demo_images.py) → [verify_demo_images.py](../scripts/verify_demo_images.py) để manifest giữ prompt, hash, ngày và CC0. Gọi thẳng skill chỉ để thử prompt, lưu ngoài repo. Khóa (`NINEROUTER_URL`, `NINEROUTER_KEY`) chỉ đặt trong môi trường.
- **Giữ nguyên** mọi quy tắc trung thực ở [frontend-redesign §8.2](frontend-redesign.md#82-giữ-nguyên-quy-tắc-trung-thực) và tiêu chí loại ảnh ở [§8.7](frontend-redesign.md#87-tiêu-chí-loại-ảnh). Nhấn mạnh: đèn chỉ có trên ruộng cúc; không chữ, logo hay biển số; không mặt người nhận diện được; mọi ảnh ghi “Ảnh minh họa AI”.
- **Quy tắc bổ sung:**
  - Không ảnh giả tư liệu lịch sử: không ảnh đen trắng hay ảnh “cũ” giả làm ảnh xưa của làng. Trang `/lang-hoa` dùng ảnh minh họa hiện tại; lịch sử chỉ kể bằng chữ có nguồn.
  - Người chỉ xuất hiện từ phía sau, nhìn nghiêng với mặt bị che, ở xa, hoặc chỉ thấy tay. Khách trong ảnh trải nghiệm là nhóm nhỏ ở xa, không nhận diện được.
  - Không dựng lại địa điểm có thật có thể nhận ra (đình làng, chợ hay cổng có tên).
  - Ảnh trải nghiệm chỉ minh họa cho trải nghiệm có trong dữ liệu demo. Không tạo trải nghiệm mới chỉ vì đã có ảnh.
  - Hero theo mùa phải khớp tháng ra hoa trong `CATEGORIES` của kế hoạch ảnh và dữ liệu loại hoa.
  - Ảnh của một vườn phải khớp loài chính của vườn đó.

### 7.3 Preset mới

Ghép theo `STYLE_V2` + một preset ánh sáng + một preset bố cục như [frontend-redesign §8.3](frontend-redesign.md#83-kiểu-ảnh-mới-chỉ-áp-dụng-cho-ảnh-mới). Giữ các preset cũ (`L-lamps`, `L-market`, `L-mist`, `L-still`, `L-dusk`, `C-hero-wide`, `C-hero-tall`, `C-hands`, `C-still`, `C-macro`) và thêm:

| Preset | Prompt (tiếng Anh, như các preset cũ) | Dùng cho |
| --- | --- | --- |
| `L-greenhouse` | Bright diffuse daylight through white shade netting inside a greenhouse, soft even shadows, fine mist in the air | Trong nhà lưới |
| `C-aerial` | High vantage from a low rooftop over a patchwork of flower plots, net houses and low village houses, flat delta horizon, no drone distortion | Toàn cảnh làng |
| `C-back-figure` | One person seen from behind or in profile, face hidden by a conical hat or turned away, working, figure in the lower third | Chân dung người giữ mùa hoa, đăng nhập |
| `C-banner` | Wide calm composition, subject in the lower right third, quiet upper half for overlay text, still reads after a 3:1 crop | Đầu trang khu làm việc, dải trang |
| `C-object` | A single everyday object as the subject at eye level, no people, simple background | Xe đạp, kéo, giỏ, thùng hoa |
| `C-texture` | Flat macro of a surface texture filling the frame, even light, no objects, no vignette, tileable feel | Giấy dó, kraft |

Bộ nét mực dùng nền riêng `INK_STYLE`, không dùng `STYLE_V2`:

```text
Black ink line illustration on plain white paper, single consistent line weight, clean closed
contours, no shading, no hatching, no gray tones, no text or letters, one centered subject with
generous white margin, simple enough to trace into a vector drawing.
```

### 7.4 Danh mục ảnh

Khổ: `3:2` = `1536x1024`, `2:3` = `1024x1536`, `1:1` = `1024x1024`. `<key>` là khóa loại hoa trong `CATEGORIES` (11 loại). Bộ `brand` đóng gói cùng web, bộ `seed` nạp vào CSDL làm dữ liệu demo, bộ `ink` chỉ là bản nháp để vector hóa. *(Đính chính Việc 4 — 04/12/2026: ghi chú Việc 2 rằng mọi ảnh 1B của khối công khai đã nối sẵn là chưa đúng; nhiều khối gọi tên ảnh không tồn tại nên vẫn hiện ảnh cũ. Việc 4 đã sửa và cho kiểm tên ảnh bằng kiểu. Việc 4 thêm 3 ảnh `seed` `<key>-hands-2` cho vườn thứ hai cùng loài, và không đóng vào web 16 ảnh `brand` chưa trang nào dùng.)*

| Bộ | ID | Số | Khổ | Preset | Nội dung | Dùng ở |
| --- | --- | --: | --- | --- | --- | --- |
| `brand` | `brand-hero-season-{dong,xuan,he,thu}` và `-tall` | 8 | 3:2, 2:3 | Đông: `L-lamps`; xuân: `L-mist`; hè: `L-dusk`; thu: `L-mist`; `C-hero-wide`/`C-hero-tall` | Ruộng của loài đang rộ theo mùa: đông là cúc vàng thắp đèn trước Tết, xuân là hồng và ly trong sương, hè là hướng dương và đồng tiền lúc chạng vạng, thu là lay ơn và họa mi đầu mùa | Hero trang chủ theo tháng, dải đầu danh mục, đầu trang khu làm việc |
| `brand` | `brand-page-{village,experience}` và `-tall`; `brand-page-{farms,catalog,news}` | 7 | 3:2, 2:3 | `C-hero-wide`/`C-hero-tall`, ánh sáng theo cảnh | Làng lúc bình minh; bàn workshop trong vườn; dãy vườn; luống nhiều loài; bàn tin dưới mái lán | Hero `/lang-hoa`, `/trai-nghiem`, `/nha-vuon`, `/hoa`, `/tin-tuc` |
| `brand` | `brand-auth-login-tall`, `brand-auth-register-{buyer,farm}` | 3 | 2:3, 1:1, 1:1 | `L-lamps` + `C-back-figure`; `L-mist` + `C-hands` | Người trồng nhìn từ sau giữa ruộng cúc thắp đèn; tay nhận bó hoa kraft; tay đặt cây giống xuống luống | Đăng nhập, thẻ chọn vai trò khi đăng ký |
| `brand` | `brand-day-{0300-market,0530-harvest,0800-bundling,1100-greenhouse,1600-delivery,1830-lamps}` và `-tall` | 12 | 3:2, 2:3 | `L-market`, `L-mist`, `L-mist`, `L-greenhouse`, `L-dusk`, `L-lamps` | Chợ hoa đêm; cắt hoa trong sương; bó hoa trong lán; tưới phun sương trong nhà lưới; xe máy chở thùng hoa rời làng; thắp đèn ruộng cúc | Khối “Một ngày ở Tây Tựu” |
| `brand` | `brand-village-{aerial,lane,greenhouse,nursery,bicycle,motorbike,kraft}`; `brand-village-{aerial,bicycle}-tall` | 9 | 3:2, 2:3 | `C-aerial`, `C-hero-wide`, `L-greenhouse`, `C-macro`, `C-object`, `L-dusk`, `L-still` | Toàn cảnh ô ruộng xen nhà lưới; đường làng giữa ruộng; bên trong nhà lưới; khay cây giống; xe đạp chở hoa dựng bên ruộng, không người; xe máy chở hoa nhìn từ sau; chồng bó hoa kraft | `/lang-hoa` (nét đặc sắc, gallery), trang chủ |
| `brand` | `brand-moment-01` … `brand-moment-16` | 16 | trộn 3:2, 2:3, 1:1 | trộn | Sương trên cánh hồng; hàng xô hoa trong lán; tay buộc lạt bó hoa; phun sương tưới; thùng xốp đóng hoa; giỏ tre đựng hoa cắt; xe rùa giữa luống; mưa trên mái nhà lưới; hoàng hôn trên ruộng lay ơn; kéo và găng tay trên bàn; bó thược dược trên yên xe đạp; chậu nước ngâm cành; hàng cọc tre và dây đỡ; ruộng họa mi trắng sương; nụ ly vừa hé; bó hướng dương trên bàn gỗ | Gallery khoảnh khắc ở trang chủ và `/lang-hoa` |
| `brand` | `brand-ws-{artisan,buyer,board,shipper}` | 4 | 3:2 | `C-banner` | Bình minh trên ruộng; bàn đóng gói bó hoa giao khách; toàn cảnh làng lúc chiều; thùng hoa xếp trên xe máy | Đầu trang chủ khu làm việc theo vai trò |
| `brand` | `brand-texture-{giay-do,kraft}` | 2 | 1:1 | `C-texture` | Sợi giấy dó; giấy kraft | Nền khối câu chuyện, tem (`PaperTexture`) |
| `ink` | `ink-{bicycle,carry-pole,greenhouse,lamp-post,night-market,watering-can,shears,kraft-bunch,seedling-tray,chrysanthemum-8}` | 10 | 1:1 | `INK_STYLE` | Xe đạp chở hoa, gánh hoa, nhà lưới, cột đèn ruộng cúc, sạp chợ đêm, bình tưới, kéo cắt cành, bó kraft, khay giống, hoa cúc tám cánh nhìn chính diện | `InkIllustration`, `FlowerRule`, `PatternBand`, logo phụ |
| `ink` | `ink-map-{cartouche,compass,greenhouse-cluster,market,lamp-field,lane}` | 6 | 1:1 | `INK_STYLE` | Khung tiêu đề bản đồ, la bàn hoa cúc, cụm nhà lưới, chợ, ruộng đèn, đường làng | Bản đồ minh họa (TK-11) |
| `seed` | `<key>-keeper` | 11 | 2:3 | `C-back-figure`, `L-mist`/`L-dusk` | Người làm vườn nhìn từ sau hoặc nghiêng, đang làm việc đặc trưng của loài | Chân dung nhà vườn, carousel “Người giữ mùa hoa” |
| `seed` | `farm-<slug>-{wide,shed,detail}` | 3 × số vườn demo (khoảng 42 với 14 vườn) | 3:2 | theo loài chính của vườn | Toàn cảnh vườn; lán hoặc góc làm việc; chi tiết đặc trưng | Gallery và hero trang vườn, ngăn chi tiết bản đồ |
| `seed` | `<key>-stage-<stage>` | Phần còn thiếu của 11 loài × 7 công đoạn chuẩn (ước khoảng 40) | 3:2 | `L-mist`/`L-greenhouse`, `C-hands`/`C-macro` | Làm đất, xuống giống, chăm sóc, nụ, nở, thu hoạch, phân loại-đóng gói, đúng loài | Nhật ký lô; xóa các chỗ đang dùng ảnh cúc cho loài khác |
| `seed` | `tour-{arrange,kraft,group,photo,dawn-cut,lamp-night}-{cover,activity}` | 12 | 3:2 | theo loại | Workshop cắm hoa; workshop bó kraft; tham quan theo đoàn (nhìn từ sau); chụp ảnh ruộng hoa; cắt hoa lúc sáng sớm; ngắm ruộng cúc thắp đèn | Ảnh bìa và ảnh hoạt động của trải nghiệm demo, khớp theo loại |
| `seed` | `<key>-lifestyle` | 11 | 3:2 | `L-mist`/`L-dusk` | Bó hoa của loài trong bình gốm ở nhà, quầy hoặc sự kiện | Ảnh thứ hai trong gallery sản phẩm, ảnh khi hover thẻ |

Tổng thực tế đã sinh ở Việc 1B: **193 ảnh mới** (`61` `brand`, `16` `ink`, `116` `seed`: `11` `*-keeper`, `42` `farm-*`, `40` `*-stage-*`, `12` `tour-*`, `11` `*-lifestyle`; nâng tổng bộ Sunburst trong repo từ `209` lên **`402` ảnh**, tổng JPEG `201.6 MiB`, tăng `+84.4 MiB` so với `117.2 MiB` trước đó). Trong quá trình rà từng lô (6 lô), **0 ảnh** bị loại hay phải sinh lại. Toàn bộ 16 bản nháp `ink` đã vector hóa thành 16 SVG `currentColor` tại `apps/web/src/components/ornament/ink/` (`247 KB` tổng cộng), và 80 ảnh `brand` đã xuất thành `197` tệp WebP (`0` nguồn tạm) tại `apps/web/src/assets/brand/`.

### 7.5 Quy trình

1. **Mở rộng kế hoạch ảnh:** thêm một hàm mới (ví dụ `identity_plan()`) nối vào cuối `image_plan()` trong [demo_image_plan.py](../scripts/demo_image_plan.py). Thêm bộ `ink`, preset mục 7.3 và `INK_STYLE`. Giữ nguyên ID, thứ tự và prompt của mọi ảnh cũ để `verify_demo_images.py` không báo lệch. Cho phép `--set ink` trong `generate_demo_images.py`.
2. **Hiệu chỉnh preset:** thử 3–5 prompt trực tiếp qua skill, lưu trong thư mục scratch, để chỉnh preset trước khi sinh hàng loạt.
3. **Sinh theo lô** bằng script, `--workers 2`, theo thứ tự: `brand-hero-season`, `brand-day`, `brand-village`, `brand-auth`, rồi các bộ `brand` còn lại, `ink`, `<key>-keeper`, `farm-`, `-stage-`, `tour-`, `-lifestyle`. Sau mỗi lô, dựng tờ liên hệ HTML tạm trong scratch để xem. Ảnh trượt tiêu chí thì xóa file và sinh lại; không chạy hai lệnh sinh song song.
4. **Hai điểm dừng duyệt:** sau lô hero theo mùa và “Một ngày ở Tây Tựu”, gửi tờ liên hệ để người dùng duyệt hướng ảnh. Sau khi đủ mọi bộ, gửi tờ liên hệ toàn bộ trước khi nạp seed.
5. **Nét mực:** vector hóa bản nháp `ink` (potrace nếu có; không có thì tự vẽ lại SVG theo bản nháp), làm sạch nét, đặt `stroke`/`fill` là `currentColor`, tối ưu kích thước, đặt cạnh thành phần `ornament`. Bản nháp PNG vẫn nằm trong manifest để ghi nguồn.
6. **Xuất bộ nhận diện:** mở rộng `scripts/build_brand_images.py` cho các ID mới, khổ dọc và vuông. Xuất WebP 768/1.280/1.536 px (thêm 2.048 px nếu model có khổ lớn), không kéo lớn ảnh. Kết cấu xuất một khổ nhỏ, nén mạnh.
7. **Nạp dữ liệu demo:** mở rộng [enrich.ts](../apps/api/src/database/seed/enrich.ts) để gắn `keeper` vào vườn theo loài chính, `farm-*` vào gallery vườn, `stage-*` vào mốc nhật ký theo loài, `tour-*` vào trải nghiệm theo loại, `lifestyle` vào gallery sản phẩm. Chỉ dùng các trường ảnh đã có; cần trường mới thì dừng lại hỏi. Sao lưu CSDL và `uploads/`, rồi chạy `npm run db:seed -- --enrich-demo`.
8. **Kiểm và ghi nguồn:** chạy `python scripts/verify_demo_images.py --write-credits`, rồi `python scripts/verify_demo_images.py`. `/nguon-anh` phải liệt kê đủ. Cập nhật số ảnh, dung lượng và kết quả verify ở [development.md](development.md#bổ-sung-demo-và-tái-tạo-ảnh).

---

## 8. Lộ trình và thứ tự ưu tiên

Prompt cho coding agent thực hiện từng việc nằm ở [ui-identity-prompts.md](ui-identity-prompts.md).

Lộ trình gồm bốn việc lớn và một việc ảnh (1B). Mỗi việc là một đợt bàn giao trọn vẹn: một nhánh, chạy đủ kiểm tra, cập nhật docs, rồi người dùng duyệt ảnh trước khi sang việc sau.

Thứ tự:

1. Việc 1 chốt các quyết định TK trước tiên.
2. Có quyết định rồi thì việc 1B (bộ ảnh) chạy song song với phần còn lại của việc 1, vì 1B chỉ chạm vào công cụ ảnh, tài sản và seed.
3. Việc 1 chỉ xong khi 1B đã gộp, vì ba màn hình mẫu phải dùng ảnh và minh họa thật.
4. Sau đó việc 2 và việc 3 làm song song, vì chúng chạm vào các phần khác nhau của frontend.
5. Việc 4 làm sau cùng.

### Việc 1: Hệ thiết kế bản sắc (nền móng)

> **Tiến độ (02/12/2026):** Đã hoàn tất Bước 0 (`TK-47…TK-57`), dựng toàn bộ token v2, thư mục `ornament/`, các thành phần tương tác (`Drawer`/`BottomSheet`, `Carousel`, `StatCard`, `Stepper`, `Ticket`, `Timeline`, `SeasonWheel`), 4 icon mới và áp thử lên ba màn hình mẫu trên nhánh `ui/identity-1-foundation`. Đang chờ gộp bộ ảnh từ việc 1B để thay ảnh thật (`brand-hero-season-*`, `brand-auth-login-tall`, `brand-ws-artisan`, `brand-texture-*`, `ink/*.svg`) và duyệt cuối ba màn hình mẫu.

- **Phạm vi:** chốt TK-08…TK-17 ([mục 3](#3-quyết-định-cần-duyệt)), rồi dựng toàn bộ [mục 4](#4-nền-tảng-hệ-thiết-kế-v2). Gồm token v2, bộ hoa văn và triện, minh họa nét mực, thành phần tương tác (`Drawer`/`BottomSheet`, `Carousel`, `StatCard`, `Stepper`, `Ticket`, `Timeline`, `SeasonWheel`), bộ icon và quy ước chuyển động.
- **Áp thử** lên ba màn hình mẫu (trang chủ, đăng nhập, trang chủ nhà vườn) để duyệt liều lượng hoa văn trước khi dùng rộng. Ba màn hình này dùng ảnh và minh họa nét mực thật từ việc 1B.
- **Xong khi:**
  - Quyết định đã ghi vào [architecture.md](architecture.md#nhận-diện-frontend-vbloom). *(Đã xong)*
  - Màu mới đạt tương phản AA. *(Đã kiểm tra: son 6,73:1, giấy dó 13,88:1, sidebar tối 15,17:1 / active 9,21:1)*
  - Thành phần mới dùng được bằng bàn phím và tôn trọng giảm chuyển động. *(Đã kiểm tra)*
  - Việc 1B đã gộp. *(Đã gộp lên `main` ngày 03/12/2026)*
  - Người dùng đã duyệt ba màn hình mẫu. *(Chờ duyệt)*

### Việc 1B: Bộ ảnh bản sắc

> **Tiến độ (03/12/2026 — Hoàn tất sinh ảnh, vector hóa, xuất WebP và cập nhật seed trên `main`):** Đã sinh đủ `193/193` ảnh bản sắc qua `cx/gpt-image-2.6-sunburst` (tổng `402/402` ảnh Sunburst, `201.6 MiB` JPEG; `0` ảnh bị loại/sinh lại), vector hóa `16` SVG nét mực tại `apps/web/src/components/ornament/ink/`, xuất `80` ảnh nhận diện WebP (`197` tệp, `0` nguồn tạm), đồng bộ `402` bản ghi nguồn vào `apps/web/src/features/catalog/generated-credits.json`, và mở rộng `enrich.ts` / `generated-assets.ts` / `commercial-phase4.ts` để nạp `*-keeper`, `farm-*`, `*-stage-*`, `tour-*`, `*-lifestyle`. `python3 scripts/verify_demo_images.py`, `scripts/tests`, `check_repository.py`, `lint`, `format:check`, `typecheck`, `npm test` và `npm run build` đều đạt. *Chưa chạy `npm run db:seed -- --enrich-demo` và `npm run test:integration` do môi trường WSL hiện không có Docker/PostgreSQL.*

- **Phạm vi:** toàn bộ [mục 7](#7-bộ-ảnh-tạo-thêm), khoảng 193 ảnh sinh bằng Sunburst 2.6 qua 9Router.
  - Mở rộng công cụ ảnh: kế hoạch, preset, bộ `ink`, xuất WebP.
  - Sinh theo lô; có hai điểm dừng để người dùng duyệt.
  - Vector hóa minh họa nét mực.
  - Nạp ảnh `seed` vào dữ liệu demo.
  - Cập nhật `/nguon-anh`.
- **Bắt đầu khi:** TK-18 và các TK ảnh hưởng đến ảnh (TK-09, TK-11) đã được chốt.
- **Xong khi:**
  - `verify_demo_images.py` đạt.
  - Mọi ảnh có trong manifest và trên `/nguon-anh`.
  - Không ảnh nào trượt tiêu chí loại ảnh.
  - Seed enrich chạy được và integration test liên quan đến seed vẫn đạt.
  - Người dùng đã duyệt tờ liên hệ cuối.

### Việc 2: Trải nghiệm công khai (làng hoa cho khách)

> **Tiến độ (02/12/2026):** Đã hoàn thành toàn bộ phạm vi mục 5 trên nhánh `ui/identity-2-public`: header/footer TK-12 kèm route `/lang-hoa` (có nguồn `[1]..[8]`, TK-13) và `/trai-nghiem`; trang chủ 12 khối + `ProductQuickView` + mở rộng trường chỉ đọc `GET /api/home`; bản đồ toàn khung nhìn CARTO Voyager (`https://*.basemaps.cartocdn.com` trong Helmet CSP), gom cụm `zoom <= 13`, ngăn chi tiết + phím `Escape` và **Bản đồ minh họa** (TK-11); bố cục chia đôi trang xác thực + `InkIllustration` cho 404/rỗng/lỗi; danh mục, sản phẩm, nhà vườn (đã sửa lỗi dính chữ giờ đón khách), thanh giai đoạn 5 chặng ở trang lô và Tin làng. Kiểm tra tự động, `ui:report` 1.440/390 px, tải tile CARTO trực tiếp trên Chromium có giao diện (`xvfb-run`), bàn phím và `prefers-reduced-motion` đều đạt; chờ gộp bộ ảnh 1B để thay ảnh fallback sang bộ `brand-*/ink-*` đầy đủ.

- **Phạm vi:** toàn bộ [mục 5](#5-trang-công-khai).
  - Header, footer, trang chủ theo mạch “Một ngày ở Tây Tựu”.
  - Hai trang mới `/lang-hoa` và `/trai-nghiem`.
  - Bản đồ toàn màn hình: lớp nền mới, ghim, ngăn chi tiết, chỉ đường, bản đồ minh họa.
  - Danh mục có xem nhanh; trang sản phẩm, trang vườn, thanh giai đoạn lô.
  - Đăng nhập, đăng ký, 404 và trạng thái rỗng.
- **Ưu tiên bên trong:** làm trang chủ, bản đồ và đăng nhập trước, vì đây là ba màn hình hay được demo nhất.
- **Xong khi:**
  - Mọi trang công khai đạt [mục 9](#9-kiểm-tra-và-tiêu-chí-hoàn-thành) ở 1.440 và 390 px.
  - E2E auth, đặt vé và bán lẻ vẫn đạt.
  - Bản đồ tải được lớp nền trên trình duyệt thật.

### Việc 3: Không gian làm việc theo vai trò

- **Phạm vi:** toàn bộ [mục 6](#6-không-gian-làm-việc-theo-vai-trò).
  - Khung chung: sidebar tối, thanh trên, lời chào và lịch âm, thẻ số liệu, dải demo chung.
  - Trang chủ riêng của nhà vườn, khách mua và BQL.
  - Lô và nhật ký dạng bảng giai đoạn, ghi mốc bằng điện thoại.
  - So sánh chào giá, bảng phân bổ đơn lớn, duyệt nhà vườn kèm đóng triện.
  - Phiếu chạy cho người giao hàng.
- **Xong khi:**
  - Có unit test cho hàm âm lịch.
  - E2E báo giá, điều phối và tài chính vẫn đạt.
  - Báo cáo ảnh của mọi vai trò không có lỗi console, ảnh hỏng hay tràn ngang.
- **Trạng thái (nhánh `ui/identity-3-workspace`):** Đã hoàn thành toàn bộ phạm vi mục 6 trên cả năm nhóm (khung chung, nhà vườn, khách mua, BQL, người giao hàng) mà không thêm ảnh sinh mới (bảng §7.4 giữ nguyên); `npm run check` (47 file unit / 154 test gồm `lunar.test.ts` và `stage-board.test.ts`, 23 file tích hợp / 174 test, lint, format, typecheck, build), Playwright (`17/17` luồng không gian làm việc trên Chromium và `28/28` ở `round10` + `phase2/3/4`) và `npm run ui:report` (`100` màn hình ở `1440×900` & `390×844`, `0` lỗi console/ảnh hỏng/tràn ngang) đều đạt.

### Việc 4: Hoàn thiện và kiểm chứng

- **Phạm vi:**
  - Phần đánh bóng: view transitions, scroll reveal, lộ trình gợi ý trên bản đồ.
  - Rà lại toàn site sau các việc trên: nhất quán hoa văn, icon, giọng chữ.
  - Rà ảnh: không khối nào lặp ảnh đã có trên cùng trang, không còn ảnh nhận diện thừa trong bundle, ảnh đúng loài và đúng mùa.
  - Hiệu năng (LCP, kích thước ảnh và SVG), khả năng truy cập.
  - Chạy lại toàn bộ E2E và `npm run ui:report`.
  - Cập nhật [ui-ux-review.md](ui-ux-review.md), [coverage.md](coverage.md) và các trang tính năng.
- **Xong khi:**
  - Toàn bộ kiểm tra đạt.
  - Người ngoài nhóm xem ảnh trước/sau và nhận ra đây là website làng hoa Tây Tựu.

- **Trạng thái (04/12/2026, nhánh `ui/identity-4-polish`):** Đã làm xong phần đánh bóng (view transitions, scroll reveal, đèn ghim), rà nhất quán, rà ảnh, hiệu năng, trợ năng và kịch bản demo; số đo và kết quả kiểm tra ở [development](development.md#ket-qua-viec-4). Nền bản đồ đã đổi về OpenStreetMap theo yêu cầu người dùng. Còn mở: lộ trình gợi ý (chưa có dữ liệu tuyến); ảnh đầu trang riêng của `/nha-vuon`, `/hoa`, `/tin-tuc`; tiêu chí “người ngoài nhóm xem ảnh trước/sau” chưa thực hiện.

Nếu sát ngày demo mà chưa làm hết, giữ việc 1, làm phần ưu tiên của việc 2 (trang chủ, bản đồ, đăng nhập) và khung chung của việc 3. Như vậy đã đủ để bản sắc hiện ra ở mọi vai trò. Ở việc 1B, giữ các bộ `brand` và `ink`; bộ `seed` có thể cắt bớt theo thứ tự `lifestyle`, `stage`, `farm`. Phần đánh bóng của việc 4 có thể bỏ.

### Kịch bản demo gợi ý (để chọn màn hình ưu tiên)

1. Trang chủ: hero đèn sáng dần, dải “Hôm nay ở Tây Tựu”, vòng mùa hoa, “Một ngày ở Tây Tựu”.
2. Bản đồ: lọc “Đang mở cửa”, bấm ghim, mở ngăn chi tiết, bấm “Chỉ đường”.
3. Quét QR tem lô trên điện thoại để mở trang lô có nhật ký.
4. Khách mua tạo yêu cầu báo giá; nhà vườn chào giá; khách so sánh và chấp nhận; BQL phân bổ cho nhiều hộ.
5. Nhà vườn ghi mốc nhật ký bằng điện thoại.

---

## 9. Kiểm tra và tiêu chí hoàn thành

- `npm run ui:report` cho mọi vai trò ở 1.440 và 390 px: không lỗi console, không ảnh hỏng, không tràn ngang. Thêm `/lang-hoa` và `/trai-nghiem` vào [capture-ui-report.mjs](../scripts/capture-ui-report.mjs).
- Tương phản WCAG AA cho mọi cặp màu mới (son, giấy dó, sidebar tối). Mọi tương tác mới dùng được bằng bàn phím: ngăn kéo, bottom sheet, vòng mùa hoa (dùng nút mũi tên), ghim bản đồ.
- `prefers-reduced-motion`: tắt parallax, scroll reveal và đèn “thở”.
- Hiệu năng: ảnh hoa văn là SVG inline hoặc sprite; ảnh mới đi qua pipeline resize hiện có; LCP trang chủ trên 4G giả lập không tệ hơn mức hiện tại.
- Ảnh: `python scripts/verify_demo_images.py` đạt; `/nguon-anh` đủ; ảnh nhận diện có `srcset`, `width`/`height` và tải lười khi không ở màn hình đầu.
- E2E hiện có (auth, báo giá, điều phối, bán lẻ, tham quan) phải đạt lại. Không sửa test để “cho qua”.
- Mỗi việc lớn cập nhật `docs/features/*.md` liên quan, [architecture.md](architecture.md#nhận-diện-frontend-vbloom) (quyết định TK mới) và [ui-ux-review.md](ui-ux-review.md) (trạng thái các mục đã sửa).
- Kiểm tra cảm quan, không tự chấm điểm: chụp ảnh trước/sau, để vài người ngoài nhóm xem và hỏi “đây là website gì, của làng nào”.

---

## 10. Ngoài phạm vi và rủi ro

### Không thuộc kế hoạch giao diện, cần quyết định nghiệp vụ riêng

Các góp ý dưới đây trong tab Review là thay đổi nghiệp vụ hoặc dữ liệu, không chỉ là giao diện. Cần làm theo quy trình SRS và hỏi lại trước khi triển khai:

- Giá lẻ và giá sỉ theo bậc số lượng tối thiểu.
- Thay “tháng có hoa” bằng thời hạn sử dụng theo lô (lô có n bó, hạn dùng bao lâu).
- Ngày bắt đầu lô có được ở tương lai không (lô kế hoạch).
- Mã giảm giá, đối soát COD, đăng ký nhận tin (TK-17).

### Rủi ro

| Rủi ro | Cách giảm |
| --- | --- |
| Hoa văn quá tay thành “sến” hoặc giống mẫu du lịch | Liều lượng ở §2 (một dải trên mỗi khung nhìn); duyệt ba màn hình mẫu ở việc 1 trước khi dùng rộng |
| Nội dung trang làng thiếu nguồn | TK-13: chỉ đăng nội dung có nguồn; phần còn thiếu để trống thay vì bịa |
| Nhà cung cấp tile bản đồ đổi điều khoản hoặc chặn | Giữ ghi công, có lớp dự phòng; bản đồ minh họa vẫn dùng được khi tile lỗi |
| Khối lượng lớn, sát ngày thi | Làm theo bốn việc lớn; thứ tự cắt giảm ghi ở cuối mục 8 |
| Hồi quy E2E do đổi bố cục | Giữ `data-testid` và nhãn ARIA; chạy E2E sau mỗi việc lớn |
| Ảnh AI lặp bố cục (đã nêu ở frontend-redesign §1) | Preset ánh sáng và bố cục mới (mục 7.3); minh họa nét mực là vector, khác chất liệu ảnh; thêm ảnh “khoảnh khắc” có người làm |
| Repo nặng thêm khoảng 100 MiB vì ảnh mới | TK-18: JPEG chất lượng 88, WebP cho ảnh nhận diện; cân nhắc Git LFS như một quyết định riêng |
| 9Router hoặc model Sunburst 2.6 ngừng phục vụ giữa chừng | Sinh theo lô và commit từng lô; manifest cho biết lô nào đã xong; giao diện không phụ thuộc ảnh chưa sinh |
| Ảnh sai loài, có chữ hoặc tay dị dạng | Tờ liên hệ sau mỗi lô, tiêu chí loại ảnh ở frontend-redesign §8.7, hai điểm dừng duyệt |
