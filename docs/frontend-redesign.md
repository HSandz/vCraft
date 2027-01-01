# Kế hoạch thiết kế lại frontend vBloom

> **Trạng thái: TK-01…TK-07 đã được người dùng duyệt ngày 17/11/2026; đang triển khai từng lát cắt.** Tài liệu này là “kế hoạch thiết kế” của bước 3 trong [thứ tự triển khai](development.md#thứ-tự-triển-khai). Các quyết định TK-xx ở [mục 2](#2-quyết-định-cần-người-dùng-duyệt) đã được duyệt; theo dõi triển khai tại kiến trúc. Khi một phần được làm xong, cập nhật [kiến trúc](architecture.md#nhận-diện-frontend-vbloom), trang tính năng liên quan và [coverage](coverage.md); không dùng trang này làm bằng chứng nghiệm thu.

Ngày lập: 17/11/2026. Phạm vi: toàn bộ giao diện công khai đã có, nền dùng chung cho khu quản lý sắp làm, và bộ ảnh minh họa AI.

## Mục lục

1. [Vì sao cần thiết kế lại](#1-vì-sao-cần-thiết-kế-lại)
2. [Quyết định cần người dùng duyệt](#2-quyết-định-cần-người-dùng-duyệt)
3. [Định hướng nhận diện](#3-định-hướng-nhận-diện)
4. [Hệ token: màu, chữ, khoảng cách, hình khối](#4-hệ-token-màu-chữ-khoảng-cách-hình-khối)
5. [Thành phần dùng chung](#5-thành-phần-dùng-chung)
6. [Thiết kế từng màn hình](#6-thiết-kế-từng-màn-hình)
7. [Nội dung, chữ trên giao diện và dữ liệu demo](#7-nội-dung-chữ-trên-giao-diện-và-dữ-liệu-demo)
8. [Ảnh: kiểm kê, tạo lại và tạo thêm bằng AI](#8-ảnh-kiểm-kê-tạo-lại-và-tạo-thêm-bằng-ai)
9. [Thay đổi backend/seed cần kèm](#9-thay-đổi-backendseed-cần-kèm)
10. [Lộ trình theo lát cắt](#10-lộ-trình-theo-lát-cắt)
11. [Kiểm tra và tiêu chí hoàn thành](#11-kiểm-tra-và-tiêu-chí-hoàn-thành)
12. [Giữ nguyên, không làm và rủi ro](#12-giữ-nguyên-không-làm-và-rủi-ro)

---

## 1. Vì sao cần thiết kế lại

Tiêu chí 3 của đề (hệ số 0,2, [grading](grading.md)) yêu cầu giao diện “đẹp, hiện đại, có bản sắc, đặc trưng nhận dạng thương hiệu nổi bật”; §4.4 của [đề gốc](assignment/original.md) yêu cầu giao diện tập trung vào hình ảnh. Bản hiện tại sạch, nhất quán, responsive và đủ trạng thái tải/rỗng/lỗi, nhưng khi bỏ ảnh đi thì không còn nhận ra đây là một làng hoa. Kết quả rà soát ngày 17/11/2026 trên 14 màn hình công khai ở 1.440 px và 390 px:

| Vấn đề                       | Biểu hiện hiện tại                                                                                  | Hệ quả                                                                                            |
| ---------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Chữ                          | Một họ Be Vietnam Pro, hai độ đậm, giãn chữ âm; 43 khai báo cỡ chữ 0,6–0,7 rem                      | Giống SaaS/fintech; nhiều chữ xám nhỏ như phần điều khiển                                         |
| Màu                          | Tím đêm + nền xám tím `#EEEAF4` + trắng tím                                                         | Bảng màu sản phẩm số, không lấy từ ảnh (xanh lá, đỏ, vàng, giấy kraft)                            |
| Ý tưởng “ruộng cúc thắp đèn” | Tám viên đèn CSS trên khối tím phẳng; gần như mọi ảnh là ban ngày                                   | Ý tưởng không hiện ra; ảnh đêm đẹp nhất (`scene-night-lamps`) chỉ là thumbnail 160 px ở trang tin |
| Bố cục                       | Mọi trang: tiêu đề → hộp lọc xám → lưới đều → footer                                                | Các trang khó phân biệt; hộp lọc giống màn hình quản trị                                          |
| Ảnh                          | 128 ảnh cùng bố cục (hoa giữa khung, nhà lưới phía sau, trời đục)                                   | Lưới 24 ảnh thành một mảng đồng màu                                                               |
| Trang lô (đích của QR)       | Một cột kiểu blog, cùng một đoạn mô tả lặp ở bảy mốc                                                | Trang quan trọng nhất theo §4.1 lại yếu nhất                                                      |
| Chi tiết                     | Menu mobile xếp ngang; danh sách bản đồ dài ~5.300 px còn bản đồ trôi mất; giờ mở cửa “00:00–23:59” | Thiếu chăm chút, dữ liệu demo thiếu tin cậy                                                       |

Tham khảo đã xem (chỉ lấy ý tưởng, không sao chép): Floret Flower Farm, Aoyama Flower Market, Flowers Vasette, Swallows & Damsons, Postcard Teas, Keukenhof, Flowers from the Farm. Những điểm đã chọn được ghi ngay ở mục áp dụng bên dưới.

## 2. Quyết định đã được người dùng duyệt

Bảng dưới gồm phương án đề xuất và phương án thay thế. Một số phương án đảo lại quyết định nhận diện ngày 15/11/2026 trong [kiến trúc](architecture.md#nhận-diện-frontend-vbloom), nên phải được duyệt và ghi lại thay vì âm thầm đổi.

| Mã    | Câu hỏi                                          | Đề xuất                                                                        | Thay thế                                                                                      | Ghi chú                                                                                                                   |
| ----- | ------------------------------------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| TK-01 | Phông tiêu đề                                    | **Fraunces** (biến thể SOFT 100), tự host                                      | Imbue: hẹp, cao như cành hoa, nổi bật hơn nhưng khó đọc dưới ~40 px nên cần thêm phông cho h3 | Cả hai có subset tiếng Việt; đã dựng thử “Đêm thắp đèn. Ngày nở hoa.”, “Nguyễn, Ổi, Ệ, Ỗ” không chồng dấu                 |
| TK-02 | Nền trang đọc                                    | **Sương sớm** `#F4F6F2` (trắng ngả xanh lạnh)                                  | Giữ trắng tím `#FAF9FC`                                                                       | Không dùng nền kem: kem + serif là lối mặc định dễ bị coi là “mẫu”, và kiến trúc đã loại nền kem của khung                |
| TK-03 | Màu xanh lá                                      | Chỉ dùng **lá** `#2E5B45` cho trạng thái mở cửa/đang lớn, không làm màu nền    | Không dùng xanh lá                                                                            | Kiến trúc từng loại “xanh lá của khung” ở vai trò màu chủ đạo; ở đây chỉ là màu ngữ nghĩa                                 |
| TK-04 | Ảnh nhận diện (hero, dải chuyển, đăng nhập, 404) | **Tài sản tĩnh** đóng gói cùng web, sinh từ bộ ảnh AI                          | Lấy từ dữ liệu qua API như hiện nay                                                           | Ảnh nhận diện không phải dữ liệu nghiệp vụ nên không vi phạm quy tắc “không mock”; giúp LCP ổn định, không phụ thuộc seed |
| TK-05 | Dải “Tuần này ở Tây Tựu” và lịch mùa             | **Thêm trường đọc tổng hợp** vào `GET /api/home`                               | Bỏ hai khối này                                                                               | Cần sửa backend nhỏ, chỉ đọc; xem [mục 9](#9-thay-đổi-backendseed-cần-kèm)                                                |
| TK-06 | Tên sản phẩm/lô demo                             | Đổi “đợt 1” thành tên theo lứa/tháng, ví dụ “Violet tím lứa tháng 11/2026”     | Giữ tên hiện tại                                                                              | Chỉ đổi nội dung seed; giữ slug, UUID và mã QR                                                                            |
| TK-07 | Ngân sách ảnh                                    | **Thêm 47 ảnh** (~+30 MiB JPEG trong repo) và tạo lại các ảnh trượt kiểm duyệt | Ít hơn: chỉ bộ nhận diện 8 ảnh                                                                | Xem [mục 8](#8-ảnh-kiểm-kê-tạo-lại-và-tạo-thêm-bằng-ai)                                                                   |

TK-01…TK-07 đã được duyệt ngày 17/11/2026. Phần triển khai đi theo mục 10; sửa menu mobile, bố cục bản đồ, dữ liệu giờ mở cửa và mô tả mốc lặp.

## 3. Định hướng nhận diện

### Ý tưởng: “Tây Tựu sau hoàng hôn”

Giữ hạt nhân đã chọn là ruộng cúc thắp đèn, nhưng **để ảnh mang không khí đêm** thay vì khối tím trang trí. Câu chuyện thương hiệu có hai nhịp, giống nhịp sống thật của làng hoa:

- **Đêm** (hero, dải chuyển, footer, đăng nhập, mở đầu trang lô): ảnh ruộng cúc dưới đèn, chợ hoa đêm; chữ trắng/vàng đèn trên nền ảnh tối.
- **Sáng sớm** (mọi màn hình đọc và thao tác): nền sương sớm, chữ mực, ảnh hoa ban ngày; yên tĩnh, dễ đọc.

### Một điểm nhấn duy nhất và một đồ vật thương hiệu

- **Điểm nhấn**: ảnh đêm toàn khổ ở hero, kèm một chuyển động duy nhất khi tải trang (đèn sáng dần, mục 4.6). Mọi phần khác giữ yên tĩnh.
- **Đồ vật thương hiệu: tem lô.** Một con dấu tròn “Tây Tựu · Hà Nội” (ý tưởng từ dấu bưu điện của Postcard Teas) dùng làm biểu trưng, khung mã lô, khung QR in và nhãn giá dạng thẻ treo giấy kraft. Tem lô có chức năng thật (mã lô, ngày bắt đầu, nhà vườn), không phải đồ trang trí; nó nối thẳng logo với yêu cầu truy xuất §4.1.

### Nguyên tắc

1. **Ảnh dẫn dắt, chữ phục vụ.** Mỗi trang có một ảnh chủ đạo lớn; không để hai khối ảnh cùng cỡ tranh nhau.
2. **Có người, không có mặt.** Cảnh đôi tay cắt, bó, gói hoa thay cho ảnh chân dung (không bịa người thật).
3. **Mùa là dữ liệu sống.** Trang chủ cho biết ruộng đang ở giai đoạn nào (học từ cách Keukenhof biến mùa đóng cửa thành nội dung).
4. **Nguồn gốc trong cách gọi tên.** Tên lứa gắn người trồng và thời điểm (học từ cách Postcard Teas ghi tên người làm và năm).
5. **Cấu trúc phải mang thông tin.** Đường kẻ, số thứ tự, nhãn chỉ dùng khi nội dung thật sự là trình tự hoặc phân loại; nhật ký lô là trình tự thật nên được đánh “Ngày 1, Ngày 19…”.
6. **Không dùng các lối mặc định**: nhãn chữ in hoa giãn rộng trên mọi tiêu đề, chuỗi meta nối bằng dấu “·”, mũi tên “→” gắn sau mọi liên kết, thẻ bo góc đồng loạt có cùng bóng đổ, popup đăng ký/giảm giá.

## 4. Hệ token: màu, chữ, khoảng cách, hình khối

Token đặt trong [style.css](../apps/web/src/style.css) (thay bộ hiện tại); CSS Modules của từng thành phần chỉ dùng biến, không viết mã màu trực tiếp.

### 4.1 Màu

| Token             | Giá trị   | Vai trò                                                | Tương phản đã tính (WCAG)                         |
| ----------------- | --------- | ------------------------------------------------------ | ------------------------------------------------- |
| `--night`         | `#39285A` | Màu thương hiệu, nút chính trên nền sáng, liên kết     | 11,88 trên `--mist`                               |
| `--dusk`          | `#221A38` | Nền đêm sâu: footer, lớp phủ ảnh, trang đăng nhập      | chữ trắng 16,50                                   |
| `--lamp`          | `#F1CA78` | Vàng đèn: nút chính trên nền tối, điểm sáng, vùng chọn | 10,57 trên `--dusk`; `--night` trên `--lamp` 8,28 |
| `--mist`          | `#F4F6F2` | Nền trang đọc (TK-02)                                  | —                                                 |
| `--paper`         | `#FFFFFF` | Bề mặt nổi: form, popup bản đồ, ô ảnh                  | —                                                 |
| `--ink`           | `#251E31` | Chữ chính                                              | 14,76 trên `--mist`                               |
| `--muted`         | `#625B6D` | Chữ phụ (đậm hơn `#716979` cũ)                         | 5,97 trên `--mist`, 6,49 trên trắng               |
| `--line`          | `#DCE0D8` | Đường chia                                             | —                                                 |
| `--leaf`          | `#2E5B45` | Trạng thái mở cửa, đang lớn (TK-03)                    | 7,16 trên `--mist`                                |
| `--kraft`         | `#CFA873` | Chỉ cho tem giá/tem lô dạng giấy                       | `--ink` trên kraft 7,26                           |
| `--error`         | `#A12C40` | Lỗi                                                    | 6,55 trên `--mist`                                |
| `--on-dusk-muted` | `#C9C3D6` | Chữ phụ trên nền đêm                                   | 9,63 trên `--dusk`                                |

Bỏ `--soft #EEEAF4` (nền hộp xám tím). Trạng thái “Tạm ngưng” giữ màu cam hiện có ở ghim bản đồ, kiểm lại tương phản khi làm.

### 4.2 Chữ

> Cặp phông trong mục này đã được thay bằng Phudu và Momo Trust Sans ngày 01/01/2027 ([TK-61](architecture.md#quyết-định-tk-61-cặp-phông-phudu-và-momo-trust-sans-01012027-người-dùng-duyệt)). Cỡ chữ vẫn áp dụng; phông, độ đậm và `line-height` của tiêu đề theo TK-61.

| Vai trò                  | Phông                            | Cỡ (desktop → mobile)                       | Ghi chú                                                  |
| ------------------------ | -------------------------------- | ------------------------------------------- | -------------------------------------------------------- |
| Hiển thị (hero)          | Fraunces SOFT 100, opsz 144, 400 | 88 → 44 px, `line-height` 1,02              | Không giãn chữ âm quá −0,02em, vì dấu tiếng Việt cần chỗ |
| h1 trang                 | Fraunces 400                     | 56 → 36 px                                  |                                                          |
| h2 mục                   | Fraunces 400                     | 36 → 28 px                                  |                                                          |
| h3, tên thẻ              | Be Vietnam Pro 600               | 18 → 17 px                                  | Tên sản phẩm cần quét nhanh nên dùng sans                |
| Thân                     | Be Vietnam Pro 400               | 17 → 16 px, `line-height` 1,65, tối đa 68ch | Tăng từ ~15 px hiện tại                                  |
| Phụ                      | Be Vietnam Pro 400               | 14 px tối thiểu                             | Không còn chữ 11–12 px trừ chú thích ảnh                 |
| Đoạn trích, lời nhà vườn | Fraunces 400 nghiêng             | 24 px                                       | Chỉ trên trang nhà vườn/lô                               |

**Tự host Fraunces**: lấy bản biến thiên OFL từ kho chính thức, dùng `fonttools` để cố định `SOFT=100`, `WONK=0`, giữ trục `opsz` và `wght` 300–600, cắt subset Latin + tiếng Việt, xuất WOFF2. Ngân sách ≤ 90 kB; nếu vượt, xuất hai bản tĩnh 400/600. Kiểm cmap bằng câu đã dùng: “Thược dược Tây Tựu, lứa Tết Đinh Mùi, Nguyễn, ưỡ ặ ệ ỗ”. Kèm `OFL.txt` như Be Vietnam Pro trong [assets/fonts](../apps/web/src/assets/fonts/OFL.txt). Chỉ preload phông hiển thị ở trang chủ.

### 4.3 Khoảng cách và lưới

- Thang khoảng cách 4/8/12/16/24/32/48/72/112 px (`--space-1` … `--space-9`); khoảng giữa các mục lớn là 112 px desktop, 72 px mobile.
- Khung nội dung tối đa 1.280 px, lề `clamp(16px, 4vw, 56px)`. Ảnh nhận diện được tràn hết bề ngang.
- Căn trái cho mọi nội dung đọc; chỉ căn giữa ở 404 và trang tra cứu lô.

### 4.4 Hình khối

Bỏ kiểu “một góc bo lớn” rải khắp nơi (ví dụ `4px 4px 38px 4px` ở [catalog.module.css](../apps/web/src/features/catalog/catalog.module.css)) vì ở cỡ thẻ trông như lỗi hiển thị. Thay bằng ba hình có nghĩa:

| Hình                                             | Dùng cho                                                      | Lý do                                                |
| ------------------------------------------------ | ------------------------------------------------------------- | ---------------------------------------------------- |
| Chữ nhật góc 2 px                                | Ảnh, thẻ, form                                                | Ảnh là nhân vật, khung không giành chú ý             |
| Vòm (`border-radius: 50% 50% 0 0 / 30% 30% 0 0`) | Tối đa một ảnh mỗi trang: ảnh nhà vườn, ảnh nổi bật trang chủ | Gợi cửa nhà lưới/vòm luống, dùng hiếm để còn ý nghĩa |
| Tròn + răng cưa (tem)                            | Tem lô, dấu biểu trưng, tem QR                                | Đồ vật thương hiệu, mục 3                            |

Bóng đổ chỉ dùng cho lớp nổi thật (menu, sheet, popup bản đồ): `0 12px 32px rgb(34 26 56 / 0.18)`.

### 4.5 Kết cấu

Một lớp nhiễu hạt SVG rất nhẹ (opacity 0,04) trên nền `--dusk` và trên tem kraft, để nền đêm không phẳng như màu số. Không dùng gradient trang trí.

### 4.6 Chuyển động

- **Một khoảnh khắc khi tải trang chủ**: lớp phủ tối trên ảnh hero nhạt dần 900 ms, vầng sáng quanh đèn (`radial-gradient` đặt theo vị trí đèn trong ảnh) sáng lên trễ 200 ms. Tắt hoàn toàn khi `prefers-reduced-motion`.
- Phản hồi thao tác: sheet trượt lên, popup mở, tem lô “đóng dấu” (scale 1,04 → 1) khi đổi lô. Không làm hiệu ứng xuất hiện cho từng mục khi cuộn.

## 5. Thành phần dùng chung

Đặt tại [components/](../apps/web/src/components/); thành phần riêng của một tính năng nằm trong thư mục tính năng đó.

| Thành phần       | Mô tả                                                                                                                                                                                        | Thay thế cái gì                                                |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `SiteHeader`     | Dấu tròn + chữ “vBloom” (Fraunces), điều hướng 5 mục, nút đăng nhập/tài khoản. Trong suốt trên hero trang chủ, nền `--mist` ở trang khác                                                     | Header trong [app.tsx](../apps/web/src/app.tsx)                |
| `MobileMenu`     | `<dialog>` toàn màn hình nền `--dusk`, mục chữ Fraunces 32 px, nút đóng có biểu tượng × riêng                                                                                                | Menu xếp ngang hiện tại                                        |
| `SiteFooter`     | Dải ảnh chợ hoa đêm + nền `--dusk`; dấu “Dữ liệu demo” giữ nguyên nguồn `/api/health/meta`                                                                                                   | Footer xám tím                                                 |
| `Button`         | `primary` (night trên sáng / lamp trên tối), `secondary` (viền), `quiet` (chữ gạch chân). Cao tối thiểu 44 px                                                                                | Nút hiện tại trong [ui.tsx](../apps/web/src/components/ui.tsx) |
| `Chip`           | Chip loại hoa có chấm màu đặc trưng của loài; trạng thái chọn nền `--night`                                                                                                                  | Chip hiện có                                                   |
| `Segmented`      | Chọn dạng: cắt cành / chậu / cây giống / bó                                                                                                                                                  | `<select>` “Dạng hoa”                                          |
| `Sheet`          | `<dialog>` trượt từ dưới cho bộ lọc mobile                                                                                                                                                   | Hộp lọc xám                                                    |
| `LotStamp`       | Tem lô tròn: mã lô, ngày bắt đầu, tên nhà vườn; cỡ `sm` (thẻ), `lg` (trang lô), `print` (tem in kèm QR)                                                                                      | Nhãn mã lô dạng viên thuốc                                     |
| `PriceTag`       | Thẻ treo kraft: “7.500 đ / cành”, dòng phụ “giá tham khảo, cập nhật 15/11”                                                                                                                   | Dòng giá + “cành · tham khảo”                                  |
| `StatusDot`      | Chấm + chữ: mở cửa (`--leaf`), đóng, tạm ngưng, không đón khách; luôn có chữ, không chỉ màu                                                                                                  | Các dòng trạng thái rải rác                                    |
| `Photo`          | Giữ [Photo](../apps/web/src/components/ui.tsx) hiện có, thêm `ratio` (`1/1`, `4/5`, `3/2`, `2/3`), `sizes`, `priority` (eager + `fetchpriority="high"`), chú thích “Ảnh minh họa AI” khi cần | —                                                              |
| `BrandImage`     | Ảnh nhận diện tĩnh với `srcset` 768/1280/1536 px WebP (TK-04)                                                                                                                                | Ảnh hero lấy từ sản phẩm theo mùa                              |
| `SeasonCalendar` | Lưới 12 tháng × loại hoa, ô có màu khi đang mùa, tháng hiện tại được đánh dấu (TK-05)                                                                                                        | Mới                                                            |

Trạng thái tải/rỗng/lỗi giữ hành vi hiện tại; đổi giao diện sang skeleton theo đúng tỷ lệ ảnh và câu hướng dẫn cụ thể.

## 6. Thiết kế từng màn hình

Không đổi URL, tham số query hay hợp đồng API, trừ TK-05. Mỗi màn hình phải giữ đủ hành vi đã có kiểm thử: lọc trong URL, phân trang, nút lùi, đổi lô không trộn nhật ký, đọc trực tiếp.

### 6.1 Trang chủ `/`

```text
Desktop
┌──────────────────────────────────────────────────────────┐
│ [header trong suốt trên ảnh]                             │
│ ẢNH ĐÊM TOÀN KHỔ: ruộng cúc dưới đèn (brand-hero-lamps)  │
│   Đêm thắp đèn.                                          │
│   Ngày nở hoa.          (Fraunces 88 px, căn trái dưới)  │
│   [Khám phá hoa]  Ghé thăm nhà vườn                      │
│                                   Ảnh minh họa AI  ──────│
├──────────────────────────────────────────────────────────┤
│ Tuần này ở Tây Tựu: 12 lứa đang lớn, 8 sắp thu, 5 vừa    │  ← TK-05
│ thu hoạch          [lịch mùa 12 tháng × 11 loại hoa]     │
├──────────────────────────────────────────────────────────┤
│ Sắc hoa tháng 11                                         │
│ ┌─────────────┐ ┌────┐ ┌────┐                            │
│ │ ẢNH LỚN 4:5 │ │1:1 │ │1:1 │   1 nổi bật + 4 nhỏ        │
│ │ tĩnh vật đêm│ ├────┤ ├────┤                            │
│ └─────────────┘ │1:1 │ │1:1 │                            │
├──────────────────────────────────────────────────────────┤
│ Người giữ mùa hoa: [ảnh đôi tay | lời nhà vườn | tên]    │
├──────────────────────────────────────────────────────────┤
│ Theo một lứa hoa: 3 thẻ có LotStamp chồng lên ảnh        │
├──────────────────────────────────────────────────────────┤
│ DẢI ẢNH CHỢ HOA ĐÊM: Hẹn bạn giữa mùa hoa [Mở bản đồ]    │
├──────────────────────────────────────────────────────────┤
│ Chuyện làng hoa: 1 tin có ảnh + 2 tin chữ                │
└──────────────────────────────────────────────────────────┘
Mobile: hero dùng ảnh dọc brand-hero-lamps-tall, chữ ở nửa trên vùng trời tối;
lịch mùa cuộn ngang trong khung có bóng mờ cạnh phải.
```

- Chip loại hoa chuyển xuống ngay dưới dải “Tuần này”, làm lối vào lịch mùa (bấm tháng/loài mở `/hoa` đã lọc).
- Bỏ dải vàng đặc “Hẹn bạn giữa mùa hoa”; thay bằng ảnh chợ đêm có lớp phủ `--dusk`.
- Ảnh hero dùng `BrandImage` có `priority`; mục tiêu LCP < 2,5 s trên mạng 4G mô phỏng.

### 6.2 Danh mục hoa `/hoa`

```text
[h1 Những sắc hoa Tây Tựu]          [ô tìm kiếm]
[chip loại hoa cuộn ngang ............] [Dạng: Cắt cành|Chậu|Giống|Bó] [Sắp xếp ▾] [Lọc thêm]
308 sản phẩm
┌───┐┌───┐┌───┐┌───┐   ảnh 1:1, tên (sans 600), nhà vườn, PriceTag
└───┘└───┘└───┘└───┘
```

- Bộ lọc thành một thanh ngang thay cho hộp form; “Lọc thêm” (nhà vườn, TK-16) mở `Sheet` trên mobile, popover trên desktop. Không còn nút “Tìm kiếm” riêng: chip và nút chọn đổi URL ngay; ô tìm gửi khi Enter hoặc sau 400 ms ngừng gõ, giữ cách đọc/ghi query qua `apiParams` hiện có.
- Thẻ sản phẩm chỉ còn: ảnh, tên, nhà vườn, `PriceTag`, nhãn “Đang mùa” khi tháng hiện tại nằm trong `seasonMonths`. Bỏ dòng loại hoa lặp và đơn vị lặp.
- Khi không lọc, cứ sau 12 thẻ chèn một dải tĩnh vật đêm của một loài (liên kết sang loài đó). Khi đang lọc thì không chèn, để kết quả liền mạch.

### 6.3 Chi tiết sản phẩm `/hoa/:slug`

```text
┌──────────────────────┐  Violet Cô Bích (liên kết)
│ ẢNH LỚN 4:5          │  Violet tím lứa tháng 11/2026  (Fraunces 48)
│                      │  mô tả 2–3 câu
├──┬──┬──┐             │  [PriceTag 7.500 đ / cành]
│  │  │  │ thumb       │  Quy cách | Đặt sỉ tối thiểu | Tháng có hoa (lịch 12 ô)
└──┴──┴──┘             │  [Yêu cầu báo giá] [Gặp nhà vườn]
──────────────────────────────────────────────────────────
Nhật ký lứa hoa: [LotStamp lứa 11] [LotStamp lứa 12]   ← tab tem thay cho <select>
dải thời gian ngang: Ngày 1 ● Ngày 4 ● Ngày 19 ● … ● Ngày 78
3 mốc gần nhất dạng ảnh + chữ   [Xem trọn câu chuyện lứa này] (mở /lo/:code)
```

- Đổi lô vẫn ghi `lo` vào URL và gọi `/api/trace/:code`. Tab tem phải dùng `role="tablist"` để E2E và trình đọc màn hình vẫn chọn được.
- Rút gọn nhật ký trên trang sản phẩm; nhật ký đầy đủ nằm ở trang lô để hai trang không trùng nhau.

### 6.4 Trang lô `/lo/:code`: trang chữ ký

Đây là trang khách mở sau khi quét QR trên bó hoa, nên phải là trang đẹp nhất.

```text
┌──────────────────────────────────────────────────────────┐
│ ẢNH MỐC CUỐI TOÀN KHỔ (hoa đã bó)                         │
│   (LotStamp lg: TT-DEMO-VIOLET--0201, 22/8 đến 3/11/2026) │
│   Lứa violet tím của cô Bích                              │
│   Bạn đang cầm một bó hoa từ lứa này.                     │
├──────────────────────────────────────────────────────────┤
│ Ngày 1 ─────●────────●──────────────●─────────●── Ngày 78 │  ← thước ngày, dính đầu trang khi cuộn (desktop)
├──────────────────────────────────────────────────────────┤
│ Ngày 1 (22/8/2026)         ┌──────────────────────┐       │
│ Làm đất, lên luống (Fraunces)│ ẢNH 3:2               │       │  chương xen trái/phải
│ mô tả riêng của mốc         └──────────────────────┘       │
│ … 7 chương …                                              │
├──────────────────────────────────────────────────────────┤
│ Người trồng: [ảnh đôi tay] Violet Cô Bích, 1 thế hệ [Ghé]  │
│ Chứng nhận (nếu có), tem QR có thể in, [Xem sản phẩm]     │
└──────────────────────────────────────────────────────────┘
```

- “Ngày n” tính ở frontend từ `startDate` và `doneOn` có sẵn trong `/api/trace/:code`; không cần API mới.
- Thước ngày: điểm mốc bấm được (cuộn tới chương), vị trí hôm nay nếu lứa chưa thu hoạch, đoạn từ hôm nay đến `expectedHarvestOn` vẽ nét đứt.
- Dưới 1.024 px, thước ngày nằm dưới tiêu đề nhật ký và trước chương đầu, cuộn ngang được; chương xếp dọc (ảnh rồi chữ).
- Lô đã thu hồi, chưa công khai, mã sai: giữ thông điệp và mã lỗi hiện tại, đổi giao diện sang nền đêm với tem lô “gạch chéo”.
- Tem in (`LotStamp print`) dùng CSS `@media print`, chưa phải màn hình quản lý in tem; khi làm khu nhà vườn sẽ dùng lại.

### 6.5 Tra cứu lô `/tra-cuu`

Căn giữa: một `LotStamp` lớn để trống, ô nhập mã đặt trong tem, chú thích “Mã nằm trên tem giấy buộc ở bó hoa”, kèm hình vẽ SVG đơn giản của tem treo trên cành. Giữ validation và ba lỗi đã có kiểm thử.

### 6.6 Nhà vườn `/nha-vuon` và `/nha-vuon/:slug`

- Danh sách: lưới 3 cột (2 trên tablet, 1 trên mobile), mỗi mục là ảnh luống 3:2 + ảnh đôi tay tròn nhỏ chồng góc, tên Fraunces 28 px, địa chỉ, `StatusDot`. Bỏ khung viền thẻ. Bộ lọc giống thanh lọc ở 6.2.
- Chi tiết:

```text
┌──────────────────────────────────────────────────────────┐
│ ẢNH LUỐNG TOÀN KHỔ, tên nhà vườn Fraunces 72 px trên ảnh  │
├───────────────────────────────┬──────────────────────────┤
│ Chuyện của vườn               │ Hẹn một buổi ghé vườn    │
│ “Lời trích của nhà vườn”      │ StatusDot, giờ hôm nay   │
│ (Fraunces nghiêng)            │ bảng giờ 7 ngày (gọn)    │
│ đoạn chuyện                   │ trải nghiệm, phí, gọi    │
│ [ảnh đôi tay 4:5] [ảnh vòm]   │ [Xem trên bản đồ]        │
├───────────────────────────────┴──────────────────────────┤
│ Hoa của nhà vườn (lưới như 6.2)        │
└──────────────────────────────────────────────────────────┘
```

### 6.7 Bản đồ `/ban-do`

```text
Desktop: [danh sách gọn 420 px, cuộn riêng] [bản đồ dính, cao 100vh − header]
Mobile:  [Bản đồ | Danh sách] nút chuyển; bản đồ 70vh; danh sách là các hàng gọn
```

- Hàng danh sách: ảnh tròn 48 px, tên, `StatusDot`, giờ hôm nay; bấm thì bay tới ghim và mở popup. Chi tiết trải nghiệm/chỉ đường nằm trong popup, không lặp ở hàng.
- Ghim: SVG hình giọt cánh hoa, màu theo trạng thái + ký hiệu (giữ quy tắc “không chỉ dùng màu” hiện có); popup dùng nền `--paper`, tên Fraunces.
- Giữ danh sách dự phòng khi tile lỗi, lọc “đang mở” và hành vi đã kiểm trong [village-map](features/village-map.md).

### 6.8 Tin `/tin-tuc` và `/tin-tuc/:slug`

- Danh sách: tin ghim đầu tiên dạng ảnh lớn 3:2 + tiêu đề Fraunces 36 px; các tin sau là hàng chữ với ảnh nhỏ 4:3 bên phải; bộ lọc chuyên mục là chip.
- Chi tiết: cột chữ 68ch, tiêu đề Fraunces, ảnh bìa tràn khung nội dung, phần nhãn “Nội dung minh họa” đặt một lần dưới tiêu đề.

### 6.9 Đăng nhập, đăng ký, tài khoản

Nửa trái là ảnh dọc `brand-hands-kraft` (đôi tay gói hoa) với một câu Fraunces; nửa phải là form trên `--paper`. Mobile: ảnh thành dải cao 160 px phía trên. Giữ toàn bộ validation, thông báo 422, quay lại URL và upload minh chứng của [auth](features/auth.md).

### 6.10 404, nguồn ảnh, trang “đang chuẩn bị”

- 404: ảnh lối đi giữa luống lúc chạng vạng (`brand-dusk-path`), câu “Lối này chưa có hoa.”, hai lối về.
- `/nguon-anh`: thêm nhóm ảnh nhận diện và ảnh mới vào danh sách nguồn; giữ thông tin model, kích thước, CC0 và phần Wikimedia.
- Trang “đang chuẩn bị” của các route quản lý: nền sương, `LotStamp` trống, câu nói rõ phần nào chưa có.

### 6.11 Khu quản lý (cùng hệ thiết kế, triển khai trong Phase 1–4)

Nhà vườn, khách mua và BQL dùng cùng token nhưng ở chế độ “bàn làm việc”: không hero, h1 Phudu 36 px, bảng và form trên `--paper`, mật độ cao hơn (khoảng mục 48 px). `LotStamp print` dùng cho tem in, `StatusDot` cho trạng thái báo giá/đơn. Thiết kế chi tiết từng màn hình quản lý nằm trong trang tính năng khi triển khai.

#### Thang chữ khu làm việc

| Phần               | Cỡ và phông                                                 | Nơi định nghĩa                                                                                      |
| ------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Tiêu đề trang (h1) | Phudu, 32–36 px (`clamp(2rem, 1.7rem + 0.6vw, 2.25rem)`)    | `.heading h1` trong [workspace.module.css](../apps/web/src/features/workspace/workspace.module.css) |
| Tiêu đề mục (h2)   | Momo Trust Sans 600, 19 px                                  | `.content h2`; trong hộp thoại là 20 px (`.dialog h2`)                                              |
| Tiêu đề con (h3)   | Momo Trust Sans 600, 17 px                                  | `.content h3`                                                                                       |
| Nhãn thẻ, nhãn cột | 13–14 px, `--muted`                                         | `DataTable`, `PageStatusHeader`                                                                     |

Phudu chỉ dùng cho tiêu đề trang. Không đặt h2 Phudu trong khung nội dung. Lưới `.inner` có `grid-template-rows: auto 1fr`, nên thanh bên cao hơn nội dung không tạo khoảng trống dưới tiêu đề.

#### Thành phần dùng chung

Mọi trang đăng nhập dùng các thành phần này, không viết CSS riêng cho từng trang.

| Thành phần                                             | Dùng khi                                                                                                                                                                  | File                                                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Workspace` với `back`                                 | Trang chi tiết: một đường quay lại duy nhất, nằm ngay trên tiêu đề. `actions` chỉ dành cho thao tác tạo mới                                                               | [layout.tsx](../apps/web/src/features/workspace/layout.tsx)                                                                                                                             |
| `PageStatusHeader`                                     | Dải ngay dưới tiêu đề gồm trạng thái, hạn kèm đếm ngược ([deadline.ts](../apps/web/src/lib/deadline.ts)), dữ kiện chính, một nút chính cho bước tiếp theo và `ActionMenu` | [page-status.tsx](../apps/web/src/features/workspace/page-status.tsx)                                                                                                                   |
| `ActionMenu`                                           | “Thao tác khác”: nhóm nút trong popover cho thao tác hiếm hoặc nguy hiểm                                                                                                  | [action-menu.tsx](../apps/web/src/features/workspace/action-menu.tsx)                                                                                                                   |
| `DataTable`                                            | Mọi danh sách quản trị và tài chính: đầu bảng dính, số căn phải, một liên kết mỗi dòng, thao tác theo dòng, tải/rỗng, xếp thẻ khi vùng chứa < 640 px                      | [data-table.tsx](../apps/web/src/features/workspace/data-table.tsx)                                                                                                                     |
| `EmptyState`                                           | Trạng thái rỗng căn trái: biểu tượng, một câu và bước tiếp theo (`QueryContent` dùng sẵn)                                                                                 | [empty-state.tsx](../apps/web/src/components/empty-state.tsx)                                                                                                                           |
| `Disclosure`                                           | Phần đóng/mở; không dùng `<details>` trần                                                                                                                                 | [disclosure.tsx](../apps/web/src/components/disclosure.tsx)                                                                                                                             |
| `QuantityStepper`                                      | Số lượng có nút −/＋                                                                                                                                                      | [quantity-stepper.tsx](../apps/web/src/components/quantity-stepper.tsx)                                                                                                                 |
| `FilePicker`, `WorkspaceFileInput`, `PhotoTiles`       | Mọi ô chọn ảnh (`FilePicker` hỗ trợ `cameraCapture`; `PhotoTiles` là lưới ảnh có ô “Chọn ảnh”); không hiện `<input type=file>` trần                                       | [controls.tsx](../apps/web/src/components/controls.tsx), [file-input.tsx](../apps/web/src/features/workspace/file-input.tsx), [media.tsx](../apps/web/src/features/workspace/media.tsx) |
| `RoleBanner`, `CommandSearch`, `StatCard`, `Sparkline` | Đầu trang theo vai trò kèm ảnh/lời chào/âm lịch (`RoleBanner`), tìm kiếm nhanh (`CommandSearch`), thẻ chỉ số có biểu đồ xu hướng (`StatCard`, `Sparkline`)                | `role-banner.tsx` (đã gỡ ngày 23/12/2026), [command-search.tsx](../apps/web/src/features/workspace/command-search.tsx), [stat-card.tsx](../apps/web/src/components/stat-card.tsx)       |

Các trang có số liệu giữ cùng màu workspace `--night`. Biểu đồ doanh thu dùng SVG và có bảng dữ liệu; dưới ba ngày có doanh thu thì hiện lý do chưa vẽ biểu đồ, và biểu đồ cột `RevenueBars` gắn vạch dịp lễ từ bảng âm lịch ([lunar.ts](../apps/web/src/lib/lunar.ts)). Nhà vườn không có chỉ số đánh giá, giao hàng hoặc phản hồi thì không thấy KPI rỗng. Khung `Workspace` dùng sidebar nền tối kèm dải hoa văn/tem thương hiệu và gom dải `Dữ liệu minh họa` về một dải chung trên đầu vùng làm việc. Riêng người giao hàng có run sheet theo điểm giao với bản đồ tuyến `ShipperRouteMap` và liên hệ chỉ trả về cho đúng người được phân công khi chuyến còn hoạt động; xem [logistics](features/logistics.md) và [analytics](features/analytics.md) để biết luồng dữ liệu.

Hồ sơ khiếu nại sỉ và lẻ dùng cùng dải trạng thái, hạn phản hồi và dòng thời gian. Bước tiếp theo trên dải trạng thái dẫn đến biểu mẫu tương ứng với quyền và trạng thái hiện tại; phần minh chứng mở trong khung xem ảnh dùng chung.

#### Bố cục luồng mua và tài chính

Giỏ hàng và thanh toán dùng khung công khai để người mua có cùng trải nghiệm trước và sau khi đăng nhập. Phần tóm tắt luôn gần nút đi tiếp. Ở khu làm việc, bảng dùng cùng cấu trúc cho đơn gần đây, chào giá, giao dịch và biến động ví. [Tabs](../apps/web/src/components/tabs.tsx) chuyển hàng chờ tài chính và [PhotoLightbox](../apps/web/src/components/photo-lightbox.tsx) mở ảnh bàn giao tại chỗ. Khung xem biên lai dùng hộp thoại có thể đóng bằng Escape và bấm nền.

Bảng quản trị mở chi tiết bằng tiêu đề dòng. Các lệnh ngắn như thu hồi, khôi phục và ẩn nằm trong menu của bản ghi. Đến lượt khách hoặc trễ hạn được đánh dấu trên dòng. Khu hội thoại giữ danh sách hội thoại và khung tin riêng trên máy tính, còn điện thoại mở khung đọc và soạn cùng đường quay lại.

#### Thao tác nguy hiểm

- `Command` phá hủy (`danger` kèm `confirm`) chỉ hiện một nút viền đỏ ngoài trang. Câu nêu hệ quả, lý do và nút đỏ đặc nằm trong `ConfirmDialog`. Tiêu điểm ban đầu ở “Quay lại”. Bấm “Quay lại” vẫn giữ lý do đã gõ.
- Thao tác cần xác nhận nhưng không phá hủy (gửi phản ánh, gia hạn, chấp nhận phương án, đề nghị điều phối lại) giữ biểu mẫu tại chỗ: điền, trình duyệt kiểm tra, rồi mới mở hộp thoại xác nhận. Không giấu biểu mẫu sau một nút “Gửi”. Dữ liệu gửi lên API không đổi.
- Nút đỏ đặc (`tone="danger"`) chỉ nằm trong hộp thoại. Ngoài hộp thoại dùng `dangerQuiet`: chữ và viền đỏ, nền trong suốt.
- Thao tác hủy, xóa hoặc gỡ **cả trang** (hủy đơn, yêu cầu, vé; xóa lô nháp; gỡ tin; rút hoặc từ chối tham gia) nằm trong “Thao tác khác”.
- Thao tác xóa **một mục con** (chứng nhận, ảnh, biến thể, mục giá, điểm chung) đứng cạnh mục đó, dùng `dangerQuiet`.
- Trong cặp duyệt/từ chối, nút từ chối vẫn hiện cạnh nút duyệt, dùng `dangerQuiet`, để người xử lý thấy đủ hai lựa chọn.

#### Header và điều hướng

- Chuông thông báo là nút riêng có huy hiệu số chưa đọc. Popover hiện 5 thông báo mới nhất, đánh dấu đã đọc và liên kết trang đầy đủ ([bell.tsx](../apps/web/src/features/notifications/bell.tsx)). Danh sách chỉ tải khi mở chuông. Nút tên người dùng chỉ mở menu tài khoản: không gian của tôi, hộp thư, tài khoản, đăng xuất.
- Giỏ hàng và chuông hiện trực tiếp trên điện thoại. Trang đăng nhập/đăng ký ẩn giỏ hàng.
- Ban quản lý và người giao hàng ở khu làm việc dùng header gọn: tên khu thay cho năm mục triển lãm, có “Xem trang công khai” trong menu tài khoản (TK-42).
- Điều hướng trên máy tính là thanh bên theo nhóm. Dưới 768 px là một nút “chuyển mục” ghi mục hiện tại và số mục khác đang có việc, mở bảng dưới đáy liệt kê đủ nhóm (TK-43).

#### Biểu tượng: mỗi hình một nghĩa

| Biểu tượng                   | Nghĩa duy nhất                        |
| ---------------------------- | ------------------------------------- |
| `layoutGrid`                 | Tổng quan                             |
| `shoppingBag`                | Giỏ hàng                              |
| `receipt`                    | Đơn mua lẻ                            |
| `fileText`                   | Yêu cầu báo giá, chào giá             |
| `package`                    | Đơn sỉ                                |
| `clipboardCheck`             | Phần việc được giao                   |
| `truck`                      | Giao hàng                             |
| `split`                      | Điều phối, điều phối lại              |
| `ticket`                     | Tham quan, vé                         |
| `flag`                       | Khiếu nại, phản ánh                   |
| `star`                       | Đánh giá                              |
| `wallet` / `banknote`        | Ví nhà vườn / Tài chính sàn           |
| `chart`                      | Thống kê                              |
| `flower` / `layers` / `tag`  | Sản phẩm / Phân loại hoa / Bảng giá   |
| `qrCode`                     | Lô hoa                                |
| `sprout` / `shieldCheck`     | Hồ sơ vườn / Duyệt hồ sơ              |
| `users` / `user`             | Quản lý tài khoản / Tài khoản của tôi |
| `message` / `bell` / `inbox` | Hộp thư / Thông báo / Trạng thái rỗng |
| `clock`                      | Hạn, trễ hạn                          |

## 7. Nội dung, chữ trên giao diện và dữ liệu demo

### Chữ trên giao diện

- Câu ngắn, chủ động, viết hoa đầu câu; nút nói đúng việc sẽ xảy ra (“Gửi yêu cầu báo giá”, thông báo sau đó “Đã gửi yêu cầu báo giá”).
- Bỏ chuỗi meta nối “·”: “Violet · 1 thế hệ giữ nghề” thành hai dòng hoặc một câu (“Nhà vườn thế hệ đầu, trồng violet”).
- Tuyên bố “dữ liệu minh họa” nói **một lần mỗi trang** (dưới tiêu đề hoặc chú thích ảnh), không lặp ở từng mốc/từng thẻ.
- Lỗi nói rõ chuyện gì xảy ra và làm gì tiếp, không xin lỗi chung chung.

### Dữ liệu demo cần sửa (seed, không đổi nghiệp vụ)

| Vấn đề                                                   | Nơi sinh                                                                                               | Sửa                                                                                                                                                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mọi mốc lặp cùng một đoạn `CARE_NOTES` + câu miễn trừ    | [enrich.ts](../apps/api/src/database/seed/enrich.ts) (mô tả mốc)                                       | Bảng mô tả riêng theo **công đoạn × loại hoa** trong [enrichment-content.ts](../apps/api/src/database/seed/enrichment-content.ts), 1–2 câu cụ thể (“Cắt cành lúc 5 giờ, khi nụ hé một phần ba”) |
| Giờ mở cửa “00:00–23:59”                                 | [demo.ts](../apps/api/src/database/seed/demo.ts), [enrich.ts](../apps/api/src/database/seed/enrich.ts) | Giờ hợp lý theo nhà vườn, ví dụ 7:00–11:00 và 14:00–17:30, nghỉ trưa; một vài vườn nghỉ Chủ nhật                                                                                                |
| Tên “… cắt cành đợt 1”                                   | seed sản phẩm/lô                                                                                       | TK-06: tên theo lứa/tháng; giữ slug, UUID, mã lô, QR                                                                                                                                            |
| Ảnh đại diện nhà vườn là ảnh cận hoa, trùng ảnh sản phẩm | [enrich.ts](../apps/api/src/database/seed/enrich.ts) (`artisan-avatar`)                                | Dùng ảnh đôi tay theo loài chính (mục 8)                                                                                                                                                        |
| Ảnh công đoạn mô tả cúc dùng cho mọi loài                | [demo_image_plan.py](../scripts/demo_image_plan.py) (`stage-planting`, `stage-pinching`…)              | Thêm ảnh công đoạn theo loài (mục 8) và ánh xạ lại                                                                                                                                              |
| Thiếu một câu trích của nhà vườn                         | seed hồ sơ                                                                                             | Thêm câu trích ngắn trong chuyện vườn hiện có, không cần cột mới (đoạn đầu dạng trích)                                                                                                          |

Các thay đổi này chạy qua `npm run db:seed -- --enrich-demo`, giữ tài khoản, đơn, mã lô và ảnh người dùng như [development](development.md#bổ-sung-demo-và-tái-tạo-ảnh) mô tả.

## 8. Ảnh: kiểm kê, tạo lại và tạo thêm bằng AI

### 8.1 Bộ hiện có

128 ảnh `cx/gpt-image-2.6-sunburst`, kế hoạch tại [demo_image_plan.py](../scripts/demo_image_plan.py), sinh bằng [generate_demo_images.py](../scripts/generate_demo_images.py), kiểm bằng [verify_demo_images.py](../scripts/verify_demo_images.py), nạp qua [generated-assets.ts](../apps/api/src/database/seed/generated-assets.ts). Gồm 59 ảnh giống hoa, 33 ảnh dạng sản phẩm, 11 ảnh vườn, 18 công đoạn, 7 cảnh. Mọi ảnh 1.536 × 1.024 (3:2 ngang), JPEG tối đa 1.600 px, CC0, ghi nguồn ở `/nguon-anh`.

| Thiếu hụt                                                                             | Hệ quả trên giao diện                                      |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Một kiểu ánh sáng (ban ngày đục) và một bố cục (hoa giữa khung) do `STYLE` dùng chung | Lưới đơn điệu                                              |
| Chỉ 3 ảnh đêm (`scene-night-lamps`, `scene-night-market`, `stage-lights`)             | Ý tưởng “thắp đèn” không có ảnh để đứng                    |
| Chỉ có khổ ngang                                                                      | Hero mobile và thẻ dọc phải cắt mất chủ thể                |
| Không có ảnh đôi tay theo loài                                                        | Nhà vườn không có “người”; ảnh đại diện trùng ảnh sản phẩm |
| Công đoạn trồng/tỉa/thu hoạch mô tả cúc                                               | Lứa violet, lay ơn… hiện ảnh cúc ở vài mốc                 |
| Không có ảnh nền tối cho phần nổi bật                                                 | Không có độ tương phản kiểu “tĩnh vật đêm”                 |

### 8.2 Giữ nguyên quy tắc trung thực

Mọi ảnh mới vẫn là minh họa hư cấu: không chữ, không logo, không biển số đọc được, không mặt người cận cảnh hoặc nhận diện được; ghi “Ảnh minh họa AI” ở chú thích/alt và trên `/nguon-anh`; không dùng làm minh chứng hồ sơ, chứng nhận hay vị trí thật. Không tự thêm đèn vào ruộng loài khác: **đèn chiếu sáng chỉ xuất hiện trên ruộng cúc**, vì thắp đèn là kỹ thuật điều khiển ra hoa của cúc; các loài khác dùng ánh chạng vạng hoặc sáng sớm.

### 8.3 Kiểu ảnh mới (chỉ áp dụng cho ảnh mới)

Giữ nguyên `STYLE` và prompt của 128 ảnh cũ, vì [verify_demo_images.py](../scripts/verify_demo_images.py) so prompt trong manifest với kế hoạch; ảnh cũ chỉ đổi khi chủ động tạo lại (8.6). Ảnh mới dùng `STYLE_V2` = phần nền trung thực + một **preset ánh sáng** + một **preset bố cục**:

`STYLE_V2` nền (tiếng Anh như prompt hiện có):

```text
Documentary photograph at a small fictional family flower farm in Tay Tuu, Hanoi, Vietnam,
flat Red River Delta countryside. Accurate botany and believable farm practice. No text,
no labels, no logos, no watermark, no readable signs or license plates, no faces in close-up
and no identifiable people. An AI illustration for demo data, not documentation of a real
farm or real person.
```

| Preset ánh sáng | Prompt                                                                                                                                                                                | Dùng cho            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `L-lamps`       | Blue hour, deep violet sky, rows lit by regularly spaced warm crop-control incandescent bulbs on wires, bulbs glowing amber, believable long exposure, no festival lights or lanterns | Chỉ ruộng cúc       |
| `L-market`      | 3–4 am, bare warm tungsten bulbs, dark surroundings, pools of light on paper-wrapped bundles                                                                                          | Chợ hoa đêm         |
| `L-mist`        | Early morning, low sun behind light mist, soft backlight, dew on petals                                                                                                               | Sáng sớm, luống     |
| `L-still`       | Single warm lamp from the side at night, dark weathered wooden bench, deep shadows, rich color                                                                                        | Tĩnh vật đêm        |
| `L-dusk`        | Late golden hour turning to dusk, warm low light, long shadows                                                                                                                        | Loài không thắp đèn |

| Preset bố cục | Prompt                                                                                                                         | Dùng cho          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
| `C-hero-wide` | Wide low angle along the rows, horizon in the upper third, calm empty sky on the left half for a headline                      | Hero ngang        |
| `C-hero-tall` | Vertical frame, subject in the lower half, dark open sky in the upper half for text                                            | Hero dọc mobile   |
| `C-hands`     | Close view of working hands and forearms only, cropped at the elbows, no face, natural skin and worn work gloves where fitting | Đôi tay theo loài |
| `C-still`     | A few stems or one bunch laid on the bench, generous dark negative space, overhead three-quarter view                          | Tĩnh vật          |
| `C-macro`     | Macro with shallow depth of field, one subject sharp                                                                           | Nụ, chi tiết      |

### 8.4 Danh sách ảnh cần tạo thêm (47 ảnh, TK-07)

| Bộ                             | ID                         |  Số | Khổ | Preset                      | Nội dung                                                                                                                                                                                                                              | Dùng ở                                  |
| ------------------------------ | -------------------------- | --: | --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Nhận diện                      | `brand-hero-lamps`         |   1 | 3:2 | L-lamps, C-hero-wide        | Ruộng cúc vàng dưới dãy đèn, trời tím                                                                                                                                                                                                 | Hero desktop                            |
|                                | `brand-hero-lamps-tall`    |   1 | 2:3 | L-lamps, C-hero-tall        | Như trên, khổ dọc                                                                                                                                                                                                                     | Hero mobile                             |
|                                | `brand-night-market`       |   1 | 3:2 | L-market                    | Sạp thấp, bó hoa gói giấy, bóng người xa                                                                                                                                                                                              | Dải chợ đêm, footer                     |
|                                | `brand-night-market-tall`  |   1 | 2:3 | L-market, C-hands           | Đôi tay trao một bó cúc qua sạp                                                                                                                                                                                                       | Dải chợ đêm mobile                      |
|                                | `brand-lamp-buds`          |   1 | 2:3 | L-lamps, C-macro            | Một bóng đèn sáng phía trên nụ cúc khép                                                                                                                                                                                               | Tra cứu lô, trang trống                 |
|                                | `brand-hands-kraft`        |   1 | 2:3 | L-mist, C-hands             | Đôi tay gói bó cát tường trong giấy kraft trơn                                                                                                                                                                                        | Đăng nhập/đăng ký                       |
|                                | `brand-dawn-mist`          |   1 | 3:2 | L-mist, C-hero-wide         | Ruộng phẳng trong sương, luống họa mi và cúc                                                                                                                                                                                          | Mở đầu trang nhà vườn/ tin              |
|                                | `brand-dusk-path`          |   1 | 3:2 | L-dusk                      | Lối đất hẹp giữa luống lúc chạng vạng, không người                                                                                                                                                                                    | 404                                     |
| Đôi tay theo loài              | `<key>-hands`              |  11 | 3:2 | L-mist hoặc L-dusk, C-hands | Việc đặc trưng từng loài: cúc tỉa nụ phụ; hồng cắt cành và tuốt gai; ly bọc nụ; đồng tiền nhổ cành; thược dược buộc cọc; cát tường cắt cành; lay ơn bó ngọn; họa mi bó nhỏ; violet cắt cành; loa kèn buộc bó nụ; hướng dương cắt bông | Ảnh đại diện nhà vườn, ảnh phụ trang lô |
| Tĩnh vật đêm                   | `<key>-still` (bộ `brand`) |  11 | 2:3 | L-still, C-still            | Vài cành/bó đúng giống chủ đạo của loài trên bàn gỗ tối                                                                                                                                                                               | Ô nổi bật trang chủ, dải chèn danh mục  |
| Công đoạn theo loài: nụ        | `<key>-stage-buds`         |   9 | 3:2 | L-mist, C-macro             | Nụ đúng loài, chưa nở (trừ cúc và ly đã có)                                                                                                                                                                                           | Mốc “theo dõi nụ”                       |
| Công đoạn theo loài: thu hoạch | `<key>-stage-harvest`      |   8 | 3:2 | L-mist, C-hands             | Cắt/thu đúng loài (trừ cúc, hồng, ly đã có)                                                                                                                                                                                           | Mốc “thu hoạch”                         |

`<key>` là khóa loại hoa trong `CATEGORIES` (`cuc`, `hong`, `ly`, `dong-tien`, `thuoc-duoc`, `cat-tuong`, `lay-on`, `hoa-mi`, `violet`, `loa-ken`, `hoa-khac`). Violet trong dữ liệu là hoa stock (_Matthiola incana_), không phải violet châu Phi; prompt phải ghi tên khoa học như kế hoạch cũ. Ảnh khổ dọc dùng `size="1024x1536"`.

Ước lượng dung lượng: ~0,65 MiB/ảnh JPEG như bộ cũ (82 MiB/128), tức ~+30 MiB. Nếu muốn giảm, hạ chất lượng JPEG của **ảnh mới** từ 93 xuống 88 và ghi vào manifest.

### 8.5 Thay đổi công cụ ảnh

| File                                                                                             | Thay đổi                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [demo_image_plan.py](../scripts/demo_image_plan.py)                                              | Thêm trường `size` (`1536x1024`/`1024x1536`), `set` (`seed`/`brand`), vai trò mới `hands`, `still`, `brand`, `stage` theo loài; `STYLE_V2` và các preset; giữ nguyên ID, thứ tự và prompt của 128 ảnh cũ, ảnh mới nối vào cuối                                                                                                                                                                                           |
| [generate_demo_images.py](../scripts/generate_demo_images.py)                                    | Gửi `size` của từng mục; kiểm kích thước theo hướng (`min ≥ 1024`, `max ≥ 1536`, đã đúng cho cả dọc); thêm `--set`; vẫn chỉ thu nhỏ, không kéo lớn                                                                                                                                                                                                                                                                       |
| [verify_demo_images.py](../scripts/verify_demo_images.py)                                        | Số ảnh lấy từ kế hoạch; kiểm hướng ảnh khớp `size`; `--write-credits` ghi cả bộ nhận diện                                                                                                                                                                                                                                                                                                                                |
| `scripts/build_brand_images.py` (mới)                                                            | Từ JPEG bộ `brand` (gồm `brand-*` và `<key>-still`), xuất WebP 768/1.280/1.536 px (không vượt kích thước thật) vào `apps/web/src/assets/brand/` kèm JSON kích thước; ảnh tĩnh vật được ghi theo **slug loại hoa của API** (`hoa-cuc`, `hoa-hong`, `cuc-hoa-mi`…), vì khóa kế hoạch (`cuc`, `hong`, `hoa-mi`) khác slug; frontend import qua Vite để có hash và chọn ảnh theo `category.slug`, không có ảnh thì bỏ ô chèn |
| [generated-assets.ts](../apps/api/src/database/seed/generated-assets.ts)                         | Bỏ số cứng 128: kiểm theo danh sách trong manifest với `set = seed`; mở rộng kiểu `role`                                                                                                                                                                                                                                                                                                                                 |
| [enrich.ts](../apps/api/src/database/seed/enrich.ts)                                             | `artisan-avatar` → `<key>-hands`; mốc nụ/thu hoạch chọn ảnh theo loài nếu có, rơi về ảnh chung nếu không                                                                                                                                                                                                                                                                                                                 |
| [tests/README.md](../tests/README.md), [development](development.md#bổ-sung-demo-và-tái-tạo-ảnh) | Cập nhật con số ảnh và lệnh                                                                                                                                                                                                                                                                                                                                                                                              |

Bộ `brand` (`brand-*` và `<key>-still`) không nạp vào CSDL: chúng là tài sản giao diện, đóng gói cùng web và vẫn có bản ghi nguồn/CC0 trong manifest chung.

### 8.6 Quy trình tạo, duyệt và tạo lại

1. **Kiểm kê bộ cũ**: viết trang tờ liên hệ (contact sheet) HTML tạm trong thư mục scratch, hiện 128 ảnh theo vai trò. Đánh dấu ảnh trượt theo danh sách 8.7.
2. **Model và công cụ**: mọi ảnh mới hoặc tạo lại dùng model Sunburst 2.6 `cx/gpt-image-2.6-sunburst` qua 9Router, thao tác theo skill `9router-image`. Trước khi sinh, dùng lệnh khám phá của skill (`/v1/models/image`, `/v1/models/info?id=cx/gpt-image-2.6-sunburst`) để xác nhận model còn dùng được và các khổ hỗ trợ, gồm khổ lớn hơn 1.536 px cho hero (mục 12). Ảnh vào repo phải sinh bằng script dưới đây để manifest giữ nguồn/hash/CC0; gọi trực tiếp qua skill chỉ để thử prompt, lưu ngoài repo.
3. **Sinh theo lô nhỏ**: `python scripts/generate_demo_images.py --only brand- --workers 2`, rồi `--only -hands`, `--only -still`, `--only -stage-`. Mỗi lô xem tờ liên hệ trước khi chạy lô sau. Khóa dịch vụ chỉ đặt trong môi trường (`NINEROUTER_URL`, `NINEROUTER_KEY`), không ghi vào repo.
4. **Tạo lại một ảnh trượt**: nếu prompt không đổi, xóa JPEG của ID đó trong `apps/api/seed-assets/generated/` rồi chạy `--only <id>`; script thấy thiếu file nên sinh lại và ghi bản ghi mới (hash, ngày). Nếu sửa prompt, sửa trong kế hoạch rồi làm như trên; verify sẽ đối chiếu prompt mới. Không chạy hai lệnh sinh song song.
5. **Kiểm và đồng bộ nguồn**: `python scripts/verify_demo_images.py --write-credits`, rồi `python scripts/verify_demo_images.py`.
6. **Xuất bộ nhận diện**: `python scripts/build_brand_images.py`.
7. **Nạp lại demo**: sao lưu CSDL và `uploads/`, rồi `npm run db:seed -- --enrich-demo`. Ảnh đổi hash được thay, UUID ảnh không đổi thì giữ, ảnh người dùng không bị đụng.
8. **Ghi nhận**: cập nhật số ảnh, dung lượng và kết quả verify ở [development](development.md#ket-qua); `/nguon-anh` phải liệt kê đủ.

Bước 1, 3, 4, 5 và 6 cần Python có Pillow; bước 2–4 cần mạng tới 9Router. CI và seed không gọi dịch vụ sinh ảnh.

### 8.7 Tiêu chí loại ảnh

Loại và tạo lại nếu có một trong các lỗi:

- Sai loài hoặc sai giống (violet thành violet châu Phi, ly thành loa kèn, cây giống có hoa nở).
- Có chữ, ký hiệu, nhãn, logo, biển số đọc được, chữ giả trên giấy gói hoặc thẻ.
- Tay người sai giải phẫu (thừa/thiếu ngón, ngón dính), mặt người cận cảnh hoặc nhận diện được.
- Đèn trên ruộng không phải cúc; đèn lễ hội, đèn lồng, dây đèn trang trí.
- Kiến trúc châu Âu, đồi núi (Tây Tựu là đồng bằng), cảnh cửa hàng quà tặng sang trọng.
- Ảnh hero thiếu khoảng trống cho tiêu đề như preset yêu cầu.
- Màu hoặc ánh sáng lệch hẳn khỏi preset làm bộ ảnh mất nhất quán.

## 9. Thay đổi backend/seed cần kèm

Chỉ thêm phần đọc; không đổi quyền, trạng thái hay hợp đồng ghi. TK-05 đã triển khai ở lát 3; hai trường đọc bổ sung giữ các trường cũ và cùng phạm vi danh mục công khai.

| Thay đổi                              | Mô tả                                                                                                                                                                                                                                                                                            | Kiểm thử cần thêm                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/home` thêm `fieldStatus`    | Đếm lô **Đã công bố** của nhà vườn Hoạt động có hồ sơ công khai theo nhóm: `growing` (đã bắt đầu, còn > 14 ngày tới `expectedHarvestOn`), `harvestSoon` (≤ 14 ngày), `harvested` (đã qua `expectedHarvestOn` hoặc đã đóng trong 30 ngày). Mốc ngày lấy từ `Clock` để kiểm thử đặt được thời gian | Tích hợp: lô nháp/thu hồi và nhà vườn bị khóa không được đếm; biên 14 ngày                                                          |
| `GET /api/home` thêm `seasonCalendar` | Mỗi loại hoa: hợp các `seasonMonths` của sản phẩm công khai thuộc loại đó                                                                                                                                                                                                                        | Tích hợp: sản phẩm ẩn không góp tháng                                                                                               |
| Seed nội dung                         | Mục 7 và ánh xạ ảnh ở 8.5                                                                                                                                                                                                                                                                        | [demo-enrichment.test.mjs](../tests/integration/demo-enrichment.test.mjs): giữ UUID/QR, không nhân bản, ảnh đại diện là ảnh `hands` |

Ngưỡng 14/30 ngày là đề xuất trình bày, không phải quy tắc nghiệp vụ của SRS; ghi trong [catalog](features/catalog.md) khi làm.

## 10. Lộ trình theo lát cắt

Mỗi lát cắt kết thúc bằng kiểm tra ở mục 11 và cập nhật docs liên quan. Lát 2 chạy song song lát 1.

| Lát | Nội dung                                                                                                                                                                                                                                     | Phụ thuộc | Xong khi                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------- |
| 0   | Người dùng duyệt TK-01…TK-07; dựng thử token + phông trên một trang tạm ngoài repo                                                                                                                                                           | —         | Quyết định ghi vào [kiến trúc](architecture.md#nhận-diện-frontend-vbloom)                            |
| 1   | **Đã triển khai và kiểm tra lát 1.** Nền: token, Fraunces tự host, `SiteHeader`, `MobileMenu`, `SiteFooter`, `Button`, `Chip`, `Segmented`, `Sheet`, `StatusDot`, `PriceTag`, `LotStamp`, `Photo` mở rộng                                    | 0         | Mọi trang cũ hiển thị bằng nền mới, không vỡ E2E                                                     |
| 2   | **Đã triển khai và kiểm tra lát 2.** Ảnh: kiểm kê, công cụ 8.5, sinh 47 ảnh theo lô, tạo lại ảnh trượt, `build_brand_images.py`, sửa seed mục 7, nạp lại                                                                                     | 0 (TK-07) | Verify qua; `/nguon-anh` đủ; integration enrich qua                                                  |
| 3   | **Đã duyệt hướng của lát 3, đã sửa dữ liệu, trang chủ và trang lô theo checkpoint lần 2.** [Trang chủ](../apps/web/src/features/catalog/home-page.tsx) (gồm TK-05 backend) và [trang lô](../apps/web/src/features/traceability/lot-page.tsx) | 1, 2      | Hai trang chữ ký đạt mục 11 ở 360/768/1.280/1.440 px                                                 |
| 4   | **Đã triển khai và kiểm tra.** Thanh lọc, thẻ “Đang mùa” theo TK-16, tab tem và bản xem trước nhật ký                                                                                                                                        | 1, 2      | KB-01 và phần đọc KB-02 vẫn qua                                                                      |
| 5   | **Đã triển khai và kiểm tra.** Lưới và hồ sơ nhà vườn, bản đồ dính cạnh danh sách cuộn, chuyển khung ở khổ hẹp                                                                                                                               | 1, 2      | Kiểm thử bản đồ/tile vẫn qua                                                                         |
| 6   | **Đã triển khai và kiểm tra.** Tin, tra cứu, xác thực, 404, nguồn ảnh, trang đang chuẩn bị                                                                                                                                                   | 1         | Luồng phiên/422/upload vẫn qua                                                                       |
| 7   | **Đã triển khai; chờ duyệt nhận diện.** Tiêu đề từng route, khoảng đệm tem, phối giai đoạn lứa trang chủ và rà 14 màn hình × 5 cỡ                                                                                                            | 3–6       | Người dùng duyệt nhận diện, mở khóa bước 4 của [thứ tự triển khai](development.md#thứ-tự-triển-khai) |

## 11. Kiểm tra và tiêu chí hoàn thành

| Nhóm                         | Cách kiểm                                                                                                                                                         | Ngưỡng                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Hồi quy chức năng            | `npm run test:e2e` ([environment.spec.ts](../tests/e2e/environment.spec.ts) dùng chủ yếu role/label/text nên phần lớn giữ được); sửa selector khi đổi chữ tiêu đề | Không giảm số ca; không làm yếu điều kiện                      |
| Ảnh chụp duyệt               | [public-review.spec.ts](../tests/e2e/public-review.spec.ts) 14 màn hình × 3 cỡ; thêm 1.440 px khi duyệt nhận diện                                                 | Không tràn ngang, phông tiếng Việt đúng, không lỗi runtime/CSP |
| Tương phản                   | Bảng 4.1; kiểm thêm chữ trên ảnh (lớp phủ đủ tối ở vùng chữ)                                                                                                      | Chữ thường ≥ 4,5:1, chữ lớn ≥ 3:1                              |
| Bàn phím, trình đọc màn hình | Tab qua header, menu, sheet lọc, tab tem lô, thước ngày, popup bản đồ; `:focus-visible` rõ trên cả nền đêm                                                        | Mọi thao tác làm được bằng bàn phím                            |
| Chuyển động                  | Bật `prefers-reduced-motion`                                                                                                                                      | Không còn chuyển động tự chạy                                  |
| Hiệu năng                    | Lighthouse mobile trang chủ, danh mục, trang lô trên bản build                                                                                                    | LCP < 2,5 s, CLS < 0,1; danh sách vẫn chỉ tải thumb            |
| Kích thước                   | Build web                                                                                                                                                         | Phông mới ≤ 90 kB; ảnh hero WebP ≤ 250 kB ở 1.536 px           |
| Ảnh                          | `verify_demo_images.py`, tờ liên hệ theo 8.7                                                                                                                      | Không ảnh nào trượt tiêu chí                                   |
| Repo                         | `python scripts/check_repository.py`; nếu sửa công cụ kiểm tra thì `python -m unittest discover -s scripts/tests -v`                                              | Qua                                                            |

Tiêu chí “trông có bản sắc” không đo bằng máy: người dùng duyệt ảnh chụp lát 7, đối chiếu mục 1 xem từng vấn đề đã được giải quyết chưa.

## 12. Giữ nguyên, không làm và rủi ro

**Giữ nguyên**: React/Vite, React Router, TanStack Query, CSS Modules tự viết, Leaflet; mọi URL và query tiếng Việt; hợp đồng API (trừ TK-05); quy tắc chỉ tải thumb ở danh sách; Be Vietnam Pro cho giao diện; tên tính năng và cấu trúc thư mục.

**Không làm**: thư viện giao diện dựng sẵn hoặc Tailwind; chế độ tối toàn site; popup đăng ký/khuyến mãi; carousel hero; ảnh người thật hoặc ảnh có mặt nhận diện được; hiệu ứng xuất hiện khi cuộn cho từng mục.

**Rủi ro và cách giảm**:

- _Ảnh AI 1.536 px hơi mềm khi tràn màn hình rộng_: script không kéo lớn ảnh; dùng lớp phủ tối và nhiễu hạt ở hero, giới hạn chiều cao hero 88vh. Kiểm khổ hỗ trợ của Sunburst 2.6 bằng skill `9router-image` (mục 8.6, bước 2) trước khi sinh bộ nhận diện.
- _Phông thứ hai làm tăng tải_: subset, cố định trục, chỉ preload ở trang chủ, `font-display: swap`.
- _E2E phụ thuộc chữ_: đổi chữ tiêu đề cùng lúc với test trong cùng lát cắt, không nới điều kiện.
- _Ảnh mới làm repo nặng thêm ~30 MiB_: TK-07 cho phép giảm số ảnh hoặc chất lượng JPEG của ảnh mới.
- _Dữ liệu `fieldStatus` thưa trong demo_: seed hiện có 342 lô với ngày rải theo mùa; nếu một nhóm bằng 0, khối vẫn hiện câu đúng (“Chưa có lứa nào sắp thu hoạch tuần này”) thay vì ẩn.

## Theo dõi triển khai

- Lát 1: [token/phông](../apps/web/src/style.css), [khung trang và menu](../apps/web/src/components/chrome.tsx), [thành phần thiết kế](../apps/web/src/components/design.tsx), [Photo](../apps/web/src/components/ui.tsx), [BrandImage](../apps/web/src/components/brand-image.tsx). Chưa đổi bố cục từng trang. Ảnh nhận diện tạm từ bộ cũ trong khi chờ lát 2.
- Tự rà theo skill frontend-design: giữ nguyên palette/type/layout mục 3–4. Không thêm hướng thiết kế khác; bố cục thẻ/lọc cũ còn lại sẽ xử lý đúng lát 4–6. Chưa đề xuất đổi token/layout so với brief.

- Lát 2: [kế hoạch 175 ảnh](../scripts/demo_image_plan.py), [sinh/kiểm nguồn](../scripts/generate_demo_images.py), [xuất 19 tài sản WebP](../scripts/build_brand_images.py), [nâng nội dung seed](../apps/api/src/database/seed/enrich.ts), [nguồn ảnh đầy đủ](../apps/web/src/features/catalog/credits-page.tsx). Sinh đủ 47 ảnh mới, duyệt từng lô, giữ 128 prompt gốc; verify 100,2 MiB JPEG qua. Tất cả mã lô/UUID cũ còn nguyên sau enrich. Giới hạn: lịch chỉ có một khoảng/ngày, ảnh dọc xuất 768/1.024 theo pixel thật. Chi tiết kiểm tra ở [development](development.md).

- Lát 3: [home](../apps/web/src/features/catalog/home-page.tsx), [lot](../apps/web/src/features/traceability/lot-page.tsx), [TK-05](../apps/api/src/modules/catalog/catalog.service.ts) và [kiểm thử biên ngày/phạm vi](../tests/integration/home-season.test.mjs). Header trong suốt, hero đêm có một lần sáng đèn, lịch mùa dữ liệu thật, bố cục một ảnh vòm/bốn ảnh nhỏ, lời người trồng, tem tròn răng cưa, các chương đầy đủ và QR/tem in. Fraunces dùng nhánh tĩnh 400/600 kèm italic thật, tổng 68.472 byte theo phương án dự phòng mục 4.2. Kết quả/ảnh duyệt tại [development](development.md).
- Rà lại theo frontend-design: palette và hai nhịp đêm/sáng vẫn đúng brief; điểm nhấn tập trung ở hero và trang lô, không thêm hướng mỹ thuật mới. Thước ngày dùng các nhãn giãn đều để giữ chỗ cho tên mốc thật, không phải biểu đồ tỷ lệ khoảng ngày. Giới hạn cần xem tại checkpoint: ô tháng chỉ mở loại hoa vì hợp đồng API chưa hỗ trợ lọc tháng; đề xuất giữ cách này trong phạm vi hiện tại, chỉ mở rộng khi người dùng giao thêm. Không âm thầm thêm tham số hoặc API. Các trang danh mục/bản đồ/xác thực còn bố cục cũ đến lát 4–6; chưa đánh dấu UI-01/UI-02 hoàn tất.
- **Dừng sau lát 3**, chờ người dùng xem ảnh home/lot tại 390, 768, 1.280 và 1.440 px trước khi làm lát 4–7. Lighthouse mobile ba trang để lát 7 theo yêu cầu; chưa có bằng chứng LCP/CLS đạt.
- Rà checkpoint lát 3 ngày 17/11/2026: hướng nhận diện giữ nguyên; dữ liệu demo, tem nhỏ, lịch mùa và thước ngày cần sửa trước lát 4. Kế hoạch sửa và quyết định TK-08…TK-12 ở [Sửa sau checkpoint lát 3](frontend-redesign-fixes.md). Đã hoàn tất cả 3 bước sửa (`feat(demo)`, `feat(web)`, `fix(web)`), kiểm thử lại đầy đủ và dừng ở checkpoint chờ duyệt trước khi bắt đầu lát 4–7.
- Checkpoint lần 2 ngày 18/11/2026 đã duyệt nhận diện và cho tiếp tục đến lát 7. Ghi nhận TK-13…TK-15, L-2 sửa đổi và F-1…F-10 tại [vòng sửa 2](frontend-redesign-fixes.md#vòng-sửa-2-18112026). Hai bước sửa tiếp theo được ghi bên dưới.
- Vòng sửa 2, bước dữ liệu và backend: seed v4 giữ nguyên lịch mùa và định danh. Truy vấn API trên 308 sản phẩm, 321 lô công khai cho thấy nhóm trùng tên sản phẩm 62 → 0, nhóm trùng tên lô 29 → 0, lô ngoài mùa 85 → 0, ảnh bìa dùng lại ở hai dải trang chủ 3 → 0. Ba nhóm nhịp ruộng là 102/53/112, tháng 11 có 8 sản phẩm trong phản hồi. Bước giao diện và tooling tiếp nối bên dưới.
- Vòng sửa 2, bước giao diện: thước ngày nằm trong phần nhật ký trên mọi khổ, với CSS dính từ 1.024 px. Tem nhỏ chồng góc thẻ trang chủ, tên lô bắt đầu cách mép ảnh 12 px. Thông tin lô lấy “Mốc gần nhất” từ nhật ký. Lint, định dạng, kiểm tra kiểu, 35 unit, 56 tích hợp, ba lượt Playwright 50/50, kiểm tra repo và 14 unittest Python đều qua. Đã đối chiếu ảnh ở 390, 768, 1.280 và 1.440 px tại `/tmp/vbloom-redesign/step2/`.

- Lát 4 triển khai danh mục và chi tiết sản phẩm theo §6.2–§6.3. Thẻ danh mục dùng tháng mùa theo TK-16. Bộ lọc giữ query tiếng Việt và lịch sử điều hướng. Tab tem đổi `lo`, lấy riêng nhật ký của lứa và hiển thị ba mốc mới nhất cùng đường dẫn đọc trọn câu chuyện. Lint, định dạng, kiểm tra kiểu, 35 unit, 56 tích hợp, Playwright 50/50, build và kiểm tra repo đều qua. Đã xem ảnh bốn khổ tại `/tmp/vbloom-redesign/slice-4/`.
- Lát 5 triển khai §6.6–§6.7. Hồ sơ đọc dữ liệu tham quan và hoa bằng API hiện có. Bản đồ chuyển giữa danh sách và bản đồ trên khổ hẹp, dùng ký hiệu và nhãn trạng thái ở danh sách/chú giải. “Lứa đang theo dõi” ở hồ sơ được bỏ theo TK-16. Lint, định dạng, kiểm tra kiểu, 35 unit, 56 tích hợp, Playwright 50/50, build và kiểm tra repo đều qua. Đã xem ảnh bốn khổ tại `/tmp/vbloom-redesign/slice-5/`, gồm hai ảnh chế độ danh sách ở khổ hẹp.
- Lát 6 triển khai §6.5 và §6.8–§6.10. Tin demo có một nhãn trên mỗi trang và trích câu đầu. Tra mã dùng tem nhập, lỗi lô có nét chéo. Xác thực, tài khoản, trang 404, nguồn ảnh và các màn hình chờ dùng ảnh hoặc tem đã có. Lint, định dạng, kiểm tra kiểu, 35 unit, 56 tích hợp, Playwright 50/50, build và kiểm tra repo đều qua. Đã xem ảnh bốn khổ tại `/tmp/vbloom-redesign/slice-6/`.
- Lát 7 triển khai tiêu đề theo URL, chỉnh khoảng đệm tên nhà vườn trong tem lớn và ưu tiên thêm một lứa có ngày thu ở hiện tại hoặc tương lai. Trên dữ liệu demo, trang chủ chọn một lứa sắp thu và hai lứa đã thu, với ba nhà vườn, ba sản phẩm và ảnh khác nhau. Dải sắc hoa và dải lứa không trùng ID ảnh. Phần chân trang lô không còn dịch từ trong vùng nhìn khi tải; hai phông dùng ở đầu trang được nạp bằng thẻ preload.
- Lát 7 kiểm tra lint, định dạng, kiểm tra kiểu, 35 unit, 56 tích hợp, build, Playwright 50/50 và kiểm tra repo. `public-review.spec.ts` qua ở 360, 390, 768, 1.280 và 1.440 px. Ảnh tại `/tmp/vbloom-redesign/slice-7/` có thêm các trang giữ chỗ theo vai trò, tài khoản và lỗi lô. Đã kiểm bàn phím trên nền đêm và sáng, điều hướng menu, bộ lọc, tab tem, thước ngày và popup bản đồ. Axe không báo lỗi thuộc nhóm WCAG A/AA 2.0–2.1 trên 16 đường dẫn ở 390 và 1.440 px. Tem tên “Cúc họa mi Tây Tựu Xanh” và “Cúc Đèn Đêm Nhà Minh” có khoảng đệm đo được ít nhất 24 px ở bốn khổ.
- Lighthouse 13.6.0 mobile trên bản production, Chrome headless trên WSL. Trang chủ đạt 80 hiệu năng, LCP 4,79 s, CLS 0. Danh mục đạt 74, LCP 6,99 s, CLS 0. Trang lô `TT-DEMO-BON-MUA-0251` đạt 49, LCP 7,68 s, CLS 0,0002. Cả ba đạt 100 ở mục hỗ trợ tiếp cận và CLS dưới 0,1. LCP cả ba còn trên 2,5 s. Báo cáo JSON nằm cùng ảnh; LCP là số đo mô phỏng trên máy phát triển. Tổng ba tệp Fraunces là 68.472 byte, ảnh hero ngang 1.536 px là 169.800 byte.
