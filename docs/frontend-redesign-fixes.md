# Sửa sau checkpoint lát 3: trang chủ và trang lô

Kế hoạch sửa sau khi rà checkpoint lát 3 của [kế hoạch thiết kế lại frontend](frontend-redesign.md), ngày 17/11/2026. Bằng chứng là ảnh chụp trang chủ `/` và trang lô `/lo/TT-DEMO-LY-HUON-0332` ở 390, 768, 1.280 và 1.440 px trên nhánh `redesign/frontend` (commit `65277a3`), cùng dữ liệu đọc từ `GET /api/home` và `GET /api/trace/:code`.

Trạng thái: **đã hoàn tất bước 1–3 tại checkpoint sau lát 3** (D-1…D-6, B-1, C-1…C-4, H-1…H-8, L-1…L-5 đã triển khai và kiểm thử). Dừng chờ người dùng duyệt ảnh chụp checkpoint trước khi chuyển sang lát 4–7 của kế hoạch gốc.

## Mục lục

1. [Kết quả rà soát](#1-kết-quả-rà-soát)
2. [Quyết định mới](#2-quyết-định-mới)
3. [Dữ liệu demo](#3-dữ-liệu-demo)
4. [Backend đọc](#4-backend-đọc)
5. [Thành phần dùng chung](#5-thành-phần-dùng-chung)
6. [Trang chủ](#6-trang-chủ)
7. [Trang lô](#7-trang-lô)
8. [Thứ tự làm](#8-thứ-tự-làm)
9. [Kiểm tra và tiêu chí hoàn thành](#9-kiểm-tra-và-tiêu-chí-hoàn-thành)
10. [Không làm trong đợt này](#10-không-làm-trong-đợt-này)
11. [Vòng sửa 3](#vòng-sửa-3-18112026)
12. [Vòng sửa 4](#vòng-sửa-4-18112026)

## 1. Kết quả rà soát

**Giữ nguyên.** Hướng nhận diện đã có bản sắc. Không đổi token, phông, bảng màu hay bố cục tổng thể của:

- hero đêm, tiêu đề Fraunces và chú thích “Ảnh minh họa AI”;
- thẻ giá kraft, tem lô răng cưa kèm QR ở cuối trang lô;
- ảnh vòm “Sắc hoa tháng 11”, câu trích nhà vườn in nghiêng, dải chợ đêm.

Không trang nào tràn ngang ở bốn khổ. Lô cắt cành (ví dụ `TT-DEMO-CUC-MIN-0292`) có ảnh riêng theo loài cho từng mốc.

**Cần sửa.** Phần lớn lỗi nằm ở dữ liệu demo; chúng làm hỏng đúng hai trang chữ ký.

| # | Vấn đề | Nguyên nhân |
| --- | --- | --- |
| R1 | Mọi lô cùng bắt đầu 22/8 và dự kiến thu 3/11. Cả 308 sản phẩm mang đuôi “lứa tháng 11/2026”. Dải “Tuần này” hiện 6 / “Chưa có lứa sắp thu hoạch” / 315. | [enrich.ts](../apps/api/src/database/seed/enrich.ts): `cycleStart = today - 85`, thu = `cycleStart + 73` cho mọi lô; tên sản phẩm lấy tháng từ `today - 12` |
| R2 | Lứa nổi bật đầu tiên là lô cây giống. Tên lô mất chữ “cây giống”. Sáu trên bảy mốc dùng cùng một ảnh khay cây con. Hero trang lô là ảnh cây con. | Tên lô lấy `flower.title` của ảnh cắt cành. Ánh xạ công đoạn cây giống trỏ cùng ảnh `seedling`. Trang chủ lấy ba lô mới công bố nhất, không lọc dạng sản phẩm. |
| R3 | Lịch mùa gần như kín: 8/11 loại hoa có đủ 12 tháng; bảng chiếm khoảng 1,5 màn hình. Trên mobile, tháng hiện tại nằm ngoài khung. | `seasonCalendar` hợp mọi `seasonMonths`. Sản phẩm demo ở [demo.ts](../apps/api/src/database/seed/demo.ts) có tháng ngẫu nhiên, không theo `SEASONS` trong [enrichment-content.ts](../apps/api/src/database/seed/enrichment-content.ts). |
| R4 | Câu chuyện lứa có ngày ISO “2026-08-22” và tên giống bị viết thường (“ly sorbonne hồng”). | Mẫu `batch.story` trong [enrich.ts](../apps/api/src/database/seed/enrich.ts) chèn `batch.startDate` thô và gọi `toLocaleLowerCase` |
| R5 | Khách thấy chữ trạng thái nội bộ: “Đã công bố, theo dõi nhật ký tại vườn”. | Frontend in nhãn trạng thái quản lý |
| R6 | Tem lô trên thẻ che khoảng 30% ảnh, tràn xuống dưới ảnh. Mã lô gãy giữa đoạn (“TT-DEMO-LY-” / “HUON-0332”); tên vườn xuống ba dòng. | Tem dùng một cỡ cho cả thẻ và trang lô |
| R7 | Thước ngày dính suốt trang, kể cả trên phần kết và footer. Cao khoảng 140 px, dính cả trên mobile. Không đánh dấu chương đang đọc, không có “hôm nay”. | Phần tử dính đặt ở cấp trang, không theo khổ màn hình |
| R8 | Bảy chương nhật ký dài khoảng 5 màn hình ở 1.440 × 900 vì khoảng trống lớn. Ảnh chưa tải hiện trống cùng màu nền. | Khoảng cách chương và ảnh lớn; `Photo` không có nền giữ chỗ |
| R9 | Trên trang chủ: <ul><li>Dải “Tuần này” lệch: chấm thấp hơn dòng chữ, mục giữa không có số và khác kiểu.</li><li>Chip loại hoa để “Hoa khác” lẻ một hàng.</li><li>Ảnh tin chính gần trùng ảnh hero.</li><li>Cột tin chữ có khoảng trống lớn.</li><li>“Hẹn bạn giữa mùa hoa.” để “hoa.” lẻ dòng.</li><li>Footer lệch lưới: 56 px so với 80 px.</li><li>Thẻ giá lặp “Giá tham khảo”.</li><li>Hero mobile phủ tím đặc ở nửa trên, đèn gần như không thấy.</li></ul> | CSS/bố cục trang chủ và dữ liệu ảnh tin |

## 2. Quyết định mới

Các quyết định trình bày và dữ liệu demo dưới đây không đổi nghiệp vụ SRS, quyền hay hợp đồng ghi. Người dùng duyệt khi giao kế hoạch này cho agent. Agent ghi chúng vào nhật ký quyết định ở [architecture](architecture.md) khi triển khai.

| Mã | Quyết định | Lý do |
| --- | --- | --- |
| TK-08 | Tên **sản phẩm** demo không mang tháng. Tháng chỉ nằm trong tên **lứa** (theo tháng dự kiến thu). Giữ slug, UUID, mã lô và QR. Thay một phần TK-06. | Sản phẩm sống qua nhiều lứa. Đuôi tháng giống nhau trên 308 sản phẩm không mang thông tin và làm tên xuống ba dòng. |
| TK-09 | Ngày của lứa demo trải đều quanh hôm nay theo `Clock`, có lứa đang lớn, sắp thu, vừa thu và đã thu lâu. Lứa đang lớn chỉ có các mốc đã qua. | “Mùa là dữ liệu sống” (nguyên tắc 3 của brief) cần số thật khác 0. Thước ngày cần lứa chưa thu để có “hôm nay”. |
| TK-10 | Ba lứa ở “Theo một lứa hoa” lấy từ lô Đã công bố của sản phẩm dạng cắt cành hoặc bó. Mỗi lứa khác sản phẩm và khác nhà vườn. Đây là quy tắc trình bày. | Trang chủ kể chuyện “từ luống tới bó hoa”. Lô cây giống/chậu vẫn mở được bằng mã và QR. |
| TK-11 | Một tệp ảnh nguồn chỉ gắn vào một mốc trong cùng một lứa. Mốc không có ảnh riêng hiển thị dạng chữ gọn. | Ảnh lặp sáu lần trông như lỗi. Chương chỉ có chữ vẫn trung thực. |
| TK-12 | Bỏ hàng chip loại hoa trên trang chủ. Tên loại hoa trong lịch mùa là liên kết sẵn có; số sản phẩm hiển thị cạnh tên. | Tránh hai lối vào trùng nhau; sửa hàng lẻ “Hoa khác”; rút ngắn trang. |

## 3. Dữ liệu demo

> **Trạng thái bước 1 (D-1…D-6): Đã triển khai.** Thực thi qua [enrich.ts](../apps/api/src/database/seed/enrich.ts), [enrichment-content.ts](../apps/api/src/database/seed/enrichment-content.ts), [demo.ts](../apps/api/src/database/seed/demo.ts) và [generated-assets.ts](../apps/api/src/database/seed/generated-assets.ts); kiểm chứng trong [demo-enrichment.test.mjs](../tests/integration/demo-enrichment.test.mjs).

Mọi thay đổi chạy qua `npm run db:seed -- --enrich-demo`. Dùng marker nội dung mới `demo-redesign-content-v3` (theo mẫu `CONTENT_MARKER` trong [enrich.ts](../apps/api/src/database/seed/enrich.ts)) để CSDL đã enrich áp dụng lại **một lần**. Lứa có mốc do người dùng ghi (`authorId` khác null) không bị đổi ngày, tên hay mốc.

**D-1. Trải ngày lứa (TK-09).** Gán theo băm ổn định của mã lô (không ngẫu nhiên mỗi lần chạy). Gọi `d` là số ngày từ hôm nay tới `expectedHarvestOn`:

| Nhóm | Tỷ lệ gần đúng | `d` |
| --- | --- | --- |
| Đang lớn | 35% | 15 đến 60 |
| Sắp thu | 15% | 0 đến 14 |
| Vừa thu | 30% | −1 đến −30 |
| Thu lâu | 20% | −31 đến −120 |

- `startDate = expectedHarvestOn − 73` cho cắt cành/bó, giữ các độ lệch mốc hiện có (0, 3, 18, 40, 65, 73, 78).
- Không có mốc nào sau hôm nay. Với lứa chỉ do seed tạo, xóa mốc seed có `doneOn` mới nằm trong tương lai, kèm liên kết ảnh của mốc đó. Dọn ảnh theo cách dịch vụ ảnh hiện có, không để tệp mồ côi.
- Trạng thái lô giữ nguyên; chỉ đổi ngày.

**D-2. Tên (TK-08).**

- Sản phẩm: bỏ đuôi “lứa tháng mm/yyyy”, giữ phần mô tả dạng (“Violet tím cắt cành”, “Ly Sorbonne hồng cây giống”).
- Lứa: `<tên sản phẩm> lứa tháng <m/yyyy của expectedHarvestOn>`, lấy từ tên sản phẩm chứ không từ `flower.title`. Nhờ đó lô cây giống giữ chữ “cây giống” và lô chậu giữ chữ “chậu”.

**D-3. Mùa hoa.** Đặt `seasonMonths` của sản phẩm demo theo `SEASONS[loại hoa]`. Cho phép thêm hoặc bớt tối đa một tháng ở biên theo băm ổn định để không giống hệt nhau. Chỉ sửa sản phẩm do seed tạo, không sửa sản phẩm người dùng đã chỉnh. Sau đó “Sắc hoa tháng 11” vẫn phải đủ ít nhất 4 sản phẩm.

**D-4. Câu chuyện lứa.**

- Định dạng ngày kiểu Việt Nam (22/8/2026).
- Giữ nguyên chữ hoa của tên giống.
- Mở đầu bằng câu trích nhà vườn như hiện có, rồi một câu theo dạng sản phẩm. Cây giống không được nói “phân loại và đóng thùng hoa”.

**D-5. Ảnh mốc không lặp (TK-11).**

- Khi ánh xạ công đoạn, nếu ảnh nguồn đã dùng cho mốc trước trong cùng lứa thì mốc sau không gắn ảnh đó.
- Ưu tiên ảnh công đoạn hợp loài còn lại; không có thì để trống.
- Với cây giống: mốc “Làm đất” dùng `stage-soil`, “Xuống giống” dùng ảnh `seedling` theo loài, các mốc sau chỉ có chữ.

**D-6. Ảnh tin.** Tin “Một đêm theo ánh đèn ruộng cúc” không dùng cảnh ruộng cúc dưới đèn trùng hero. Đổi sang `brand-lamp-buds` (cận cảnh đèn trên nụ cúc), sửa trong `EXTRA_NEWS` ở [enrichment-content.ts](../apps/api/src/database/seed/enrichment-content.ts).

## 4. Backend đọc

> **Trạng thái bước 1 (B-1, B-2): Đã triển khai.** Cập nhật `homeBatches` trong [catalog.service.ts](../apps/api/src/modules/catalog/catalog.service.ts); kiểm chứng trong [home-season.test.mjs](../tests/integration/home-season.test.mjs).

Chỉ đổi phần đọc trong [catalog.service.ts](../apps/api/src/modules/catalog/catalog.service.ts); không thêm endpoint, không đổi hình dạng JSON.

- **B-1 (TK-10).** `GET /api/home` trường `batches` vẫn trả ba phần tử cùng dạng.
  - Lọc theo `status = published`, sản phẩm dạng cắt cành hoặc bó, nhà vườn hoạt động, sản phẩm công khai: cùng phạm vi danh mục công khai.
  - Ba phần tử khác `productId` và khác `artisanId`.
  - Sắp theo `publishedAt` giảm dần.
  - Không đủ ba thì trả ít hơn, không nới điều kiện.
- **B-2.** `seasonCalendar` giữ định nghĩa hợp các tháng. Sửa ở dữ liệu (D-3), không đổi thuật toán.

## 5. Thành phần dùng chung

> **Trạng thái bước 2 (C-1…C-4): Đã triển khai.** Thực thi qua [design.tsx](../apps/web/src/components/design.tsx), [design.module.css](../apps/web/src/components/design.module.css), [ui.module.css](../apps/web/src/components/ui.module.css), [chrome.tsx](../apps/web/src/components/chrome.tsx), [style.css](../apps/web/src/style.css) và [lot-phase.ts](../apps/web/src/features/traceability/lot-phase.ts); kiểm chứng unit ở [lot-phase.test.ts](../apps/web/src/features/traceability/lot-phase.test.ts).

Sửa trong [design.tsx](../apps/web/src/components/design.tsx), [ui.tsx](../apps/web/src/components/ui.tsx) và [chrome.tsx](../apps/web/src/components/chrome.tsx).

**C-1. `LotStamp` cỡ nhỏ** dùng trên thẻ:

- Đường kính ≤ 112 px ở desktop và ≤ 96 px ở mobile. Chỉ có mã lô và ngày; tên vườn để dưới thẻ.
- Mã lô không bao giờ gãy giữa một đoạn. Chỉ cho xuống dòng sau tiền tố `TT-DEMO-` (chèn `<wbr>` đúng chỗ, phần còn lại `white-space: nowrap`).
- Tem chồng góc ảnh tối đa một phần tư đường kính, không đè chữ của thẻ.
- Tem cỡ lớn ở trang lô giữ nguyên.

**C-2. Trạng thái lứa cho khách.** Thêm hàm dùng chung (ví dụ `features/traceability/lot-phase.ts`, có unit test). Hàm tính câu trạng thái từ `expectedHarvestOn`, `closedAt` và hôm nay theo giờ Việt Nam, cùng ngưỡng 14 ngày với `fieldStatus`:

| Điều kiện | Câu hiển thị |
| --- | --- |
| Còn hơn 14 ngày tới ngày thu | “Đang lớn, dự kiến thu 3/12/2026” |
| Còn 0 đến 14 ngày | “Sắp thu hoạch, dự kiến 3/12/2026” |
| Đã qua ngày thu hoặc đã đóng | “Đã thu hoạch 3/11/2026” |
| Không có ngày thu | “Đang chăm tại vườn” |

Không hiển thị “Đã công bố” ở trang công khai. Thông điệp lô thu hồi/không tìm thấy giữ nguyên.

**C-3. `Photo`.** Nền giữ chỗ có tông (ví dụ `--line`) khi ảnh chưa tải, giữ `aspect-ratio` để không nhảy bố cục.

**C-4. Chữ.**

- Thêm `text-wrap: balance` cho h1–h3 để tiêu đề không còn chữ lẻ dòng.
- Footer dùng cùng container và lề với nội dung trang.

## 6. Trang chủ

> **Trạng thái bước 2 (H-1…H-8): Đã triển khai.** Thực thi qua [home-page.tsx](../apps/web/src/features/catalog/home-page.tsx) và [home.module.css](../apps/web/src/features/catalog/home.module.css); kiểm chứng E2E ở [signature.spec.ts](../tests/e2e/signature.spec.ts) và ảnh chụp 4 kích thước (`390, 768, 1.280, 1.440 px`).

Sửa trong [home-page.tsx](../apps/web/src/features/catalog/home-page.tsx) và [home.module.css](../apps/web/src/features/catalog/home.module.css).

- **H-1. Dải “Tuần này”.**
  - Ba mục cùng kiểu: chấm `StatusDot` canh giữa theo số, số Fraunces, nhãn.
  - Số 0 vẫn hiện (“0 lứa sắp thu hoạch”), dùng màu chữ phụ. Không thay bằng câu khác kiểu.
- **H-2. Bỏ hàng chip (TK-12).** Tên loại hoa trong lịch có số sản phẩm màu chữ phụ (“Hoa cúc 46”).
- **H-3. Lịch mùa.**
  - Hàng cao ≤ 36 px. Tháng trái mùa để trống, không in dấu “–”. Cột tháng hiện tại giữ nền nhấn.
  - Trên mobile và tablet, khi tải trang khung cuộn tự đặt sao cho tháng hiện tại nằm trong tầm nhìn (đặt `scrollLeft`, không cuộn có hiệu ứng). Mép phải có bóng mờ như brief §6.1.
  - Mục tiêu: cả khối lịch ≤ 1 màn hình ở 1.440 × 900.
- **H-4. Sắc hoa.**
  - Tên sản phẩm ngắn nhờ TK-08.
  - Thẻ giá trên trang chủ chỉ một dòng (“7.500 đ / cành”). Phụ đề mục đã nói “Giá tham khảo”, nên tên truy cập của thẻ giá vẫn phải đọc đủ “Giá tham khảo 7.500 đồng một cành”.
- **H-5. Theo một lứa hoa.**
  - Dùng `LotStamp` cỡ nhỏ.
  - Tiêu đề là tên lứa; dòng phụ là câu trạng thái C-2 và tên nhà vườn.
- **H-6. Dải chợ đêm.** Tiêu đề không lẻ chữ (C-4); giữ lớp phủ và độ tương phản.
- **H-7. Tin.**
  - Ảnh tin chính khác cảnh hero (D-6).
  - Hai tin chữ xếp sát đầu cột (`align-content: start`), không kéo giãn theo chiều cao ảnh.
- **H-8. Hero mobile.**
  - Giảm lớp phủ để thấy đèn và ruộng; chỉ đậm phần sau khối chữ.
  - Kiểm tra trạng thái **sau** hiệu ứng sáng đèn: chữ thân ≥ 4,5:1, tiêu đề ≥ 3:1, đo trên vùng sáng nhất sau chữ.

## 7. Trang lô

> **Trạng thái bước 3 (L-1…L-5): Đã triển khai.** Thực thi qua [lot-page.tsx](../apps/web/src/features/traceability/lot-page.tsx), [lot.module.css](../apps/web/src/features/traceability/lot.module.css) và [lot-phase.ts](../apps/web/src/features/traceability/lot-phase.ts); kiểm chứng unit ở [lot-phase.test.ts](../apps/web/src/features/traceability/lot-phase.test.ts), E2E ở [signature.spec.ts](../tests/e2e/signature.spec.ts) và ảnh chụp 4 kích thước (`390, 768, 1.280, 1.440 px`) cho ba loại lô.

Sửa trong [lot-page.tsx](../apps/web/src/features/traceability/lot-page.tsx) và [lot.module.css](../apps/web/src/features/traceability/lot.module.css). Mọi dữ liệu lấy từ `/api/trace/:code` sẵn có.

- **L-1. Mở đầu.**
  - Ảnh hero là ảnh đầu của mốc gần nhất đã có ảnh; không có thì dùng ảnh sản phẩm.
  - Dòng dẫn theo trạng thái:
    - Lứa cắt cành/bó đã thu: “Bạn đang cầm một bó hoa từ lứa này.”
    - Lứa đang lớn: “Lứa này đang lớn tại vườn của <nhà vườn>.”
    - Cây giống: “Lứa cây giống của <nhà vườn>.”
  - Lớp phủ chỉ là gradient sau khối chữ, giữ màu ảnh tự nhiên (brief §3: đêm cho phần mở đầu, nhưng ảnh ban ngày không bị nhuộm tím).
- **L-2. Thước ngày, vị trí.**
  - Chỉ dính ở ≥ 1.024 px và chỉ trong phạm vi phần nhật ký: phần tử dính nằm trong khối nhật ký, nên tự thôi dính trước “Người trồng lứa hoa này”.
  - Cao ≤ 72 px: “Ngày n” và tên mốc một dòng, cắt bằng dấu ba chấm; tên đầy đủ ở chương.
  - Dưới 1.024 px: không dính, cuộn ngang, đặt ngay dưới phần mở đầu.
- **L-3. Thước ngày, trạng thái.**
  - Chương đang đọc được đánh dấu (`aria-current="step"`, chấm vàng đèn, chữ mực), cập nhật khi cuộn bằng `IntersectionObserver`.
  - Bấm hoặc nhấn Enter trên mốc thì cuộn tới chương (tắt hiệu ứng cuộn khi `prefers-reduced-motion`).
  - Lứa chưa thu: thêm điểm “Hôm nay” sau mốc cuối đã làm, nét đứt tới điểm cuối “Dự kiến thu 3/12/2026” (brief §6.4). Giữ khoảng cách đều giữa các nhãn như lát 3 đã chọn.
- **L-4. Chương.**
  - Khoảng cách giữa chương 64 px ở desktop, 40 px ở mobile. Ảnh rộng ≤ 560 px, tỷ lệ 3:2, vẫn xen trái/phải.
  - Chương không có ảnh (D-5) dùng bố cục chữ một cột, không chừa ô ảnh trống.
  - Mục tiêu: bảy chương ≤ 3,5 màn hình ở 1.440 × 900.
- **L-5.** Câu trạng thái dưới tiêu đề dùng C-2. Bảng thông tin lứa giữ nguyên.

## 8. Thứ tự làm

Mỗi bước là một commit riêng gồm code, kiểm thử và docs. Dừng sau bước 3 để người dùng duyệt lại.

1. **Dữ liệu và backend:** D-1 đến D-6, B-1, kiểm thử tích hợp. Sao lưu CSDL và `uploads/` trước khi chạy enrich.
2. **Thành phần chung và trang chủ:** C-1 đến C-4, H-1 đến H-8.
3. **Trang lô:** L-1 đến L-5.

## 9. Kiểm tra và tiêu chí hoàn thành

**Kiểm thử cần thêm hoặc sửa.** Không làm yếu khẳng định cũ.

- **[demo-enrichment.test.mjs](../tests/integration/demo-enrichment.test.mjs)**, với `Clock` cố định:
  - Cả bốn nhóm ở D-1 đều có lứa.
  - Không mốc nào sau hôm nay.
  - Không sản phẩm nào có “lứa tháng” trong tên.
  - Lứa của sản phẩm cây giống có “cây giống” trong tên.
  - Không lứa nào gắn cùng một ảnh nguồn cho hai mốc.
  - Lứa có mốc do người dùng ghi giữ nguyên ngày, tên và mốc.
  - UUID, mã lô và QR giữ nguyên.
  - Chạy enrich hai lần cho cùng kết quả.
- **[home-season.test.mjs](../tests/integration/home-season.test.mjs):**
  - Ba lứa trang chủ khác sản phẩm, khác nhà vườn, không phải cây giống/chậu.
  - Sản phẩm ẩn và nhà vườn bị khóa vẫn bị loại.
- **Unit test** cho hàm trạng thái lứa (C-2): biên 14/15 ngày, nửa đêm giờ Việt Nam, lứa đã đóng, lứa không có ngày thu.
- **[signature.spec.ts](../tests/e2e/signature.spec.ts):**
  - Ở 1.440 px, thước ngày không còn dính khi cuộn tới phần “Giữ lại câu chuyện lứa hoa”.
  - `aria-current` đổi khi cuộn qua chương.
  - Lứa đang lớn có điểm “Hôm nay”.
  - Ở 390 px, thước ngày không dính.
  - Lịch mùa ở 390 px thấy tháng hiện tại không cần cuộn tay.

**Ảnh chụp.** Chụp ở 390, 768, 1.280 và 1.440 px cho:

- trang chủ;
- một lứa cắt cành đã thu;
- một lứa đang lớn;
- một lứa cây giống.

Chụp theo từng màn hình, cuộn chậm để ảnh lười tải kịp hiện. Xem từng ảnh trước khi báo.

**Tiêu chí hoàn thành:**

| Hạng mục | Đạt khi |
| --- | --- |
| Dải “Tuần này” | Ba số khác 0 với dữ liệu demo, cùng kiểu, canh thẳng |
| Lịch mùa | ≤ 1 màn hình ở 1.440 × 900; violet, loa kèn, cúc họa mi có mùa rõ; tháng hiện tại hiện ngay ở 390 px |
| Tên | Không sản phẩm nào mang tháng; tên thẻ ≤ 2 dòng ở 390 px |
| Tem nhỏ | Mã không gãy giữa đoạn; không đè chữ thẻ |
| Trang lô | Hero là ảnh mốc gần nhất; không ảnh lặp; thước ngày hết dính sau nhật ký và không dính trên mobile; bảy chương ≤ 3,5 màn hình |
| Chữ công khai | Không có “Đã công bố”, ngày ISO hay tên giống bị viết thường |
| Chung | Lint, format, typecheck, unit, integration, E2E và `python scripts/check_repository.py` đều qua; không tràn ngang ở bốn khổ |

## 10. Không làm trong đợt này

- Không thêm endpoint, tham số lọc theo tháng hay trường JSON mới.
- Không vẽ thước ngày theo tỷ lệ ngày thật.
- Không sinh thêm ảnh AI. Bộ 175 ảnh hiện có đủ cho các sửa đổi trên; mốc thiếu ảnh hợp lệ thì hiển thị dạng chữ.
- Không bắt đầu lát 4–7 trước khi người dùng duyệt lại.

## Vòng sửa 2 (18/11/2026)

Người dùng duyệt hướng “Tây Tựu sau hoàng hôn”, hệ token, Fraunces, nhịp đêm/sáng và tem lô. Giữ các quyết định TK-08…TK-12 và quy tắc vòng đầu. Các dòng dưới đây cập nhật C-1, L-2 và cách áp dụng D-1, D-2.

| Mã | Quyết định đã duyệt |
| --- | --- |
| TK-13 | Tên sản phẩm duy nhất trong từng nhà vườn. Dùng độ dài cành, quy cách, số cành mỗi bó hoặc dạng bán để phân biệt. Tên không có tháng hay số thứ tự. Giữ slug, UUID, mã lô và QR. |
| TK-14 | Tháng của ngày dự kiến thu phải thuộc mùa của sản phẩm. Giữ nguyên `seasonMonths` và lịch mùa trang chủ. |
| TK-15 | Thẻ lô ở trang chủ, chi tiết sản phẩm và nhà vườn lấy ảnh đầu của mốc gần nhất có ảnh. Dùng ảnh bìa sản phẩm khi không có mốc nào có ảnh. |
| TK-16 | Danh mục đọc `seasonMonths` từ `GET /api/products` để ghi “Đang mùa” theo thời gian Việt Nam. “Lọc thêm” chỉ lọc nhà vườn. Chi tiết nhà vườn bỏ mục “Lứa đang theo dõi” vì API hồ sơ hiện không trả lô. |

| Mã | Quan sát ngày 18/11/2026 | Cách sửa |
| --- | --- | --- |
| F-1 | 62 nhóm trùng tên trong từng vườn, liên quan 173/308 sản phẩm và 29 nhóm lô trùng tên. Seed nền còn có tên “Cát tường hồng phấn cắt cành loại 1 loại 13”. | Áp dụng TK-13 ở seed nền và enrich. |
| F-2 | 85/321 lô có ngày dự kiến thu ngoài mùa, gồm `TT-DEMO-LOA-KEN-0225` và `TT-DEMO-LY-HUON-0321`. | Rải ngày theo D-1 trong các tháng hợp lệ theo TK-14. |
| F-3 | Cả ba thẻ lô nổi bật trùng ID ảnh với ba trong năm thẻ sắc hoa. | Áp dụng TK-15 cho `batches[].cover` của API trang chủ. Ưu tiên sản phẩm ngoài năm thẻ sắc hoa, giữ ba lô khác sản phẩm và khác vườn. |
| F-4 | Các sản phẩm bó tại vườn cùng giá 101.000 đ, các chậu cùng giá 91.000 đ. | Biến thiên ổn định theo loại hoa, dạng bán và quy cách bó trong các khoảng giá seed nền. |
| F-5 | Hồng Sớm Cô Liên dùng chung ảnh bìa với Hồng Tây Tựu Bà Hạnh. | Đổi bìa một vườn sang ảnh hoa sẵn có của vườn đó. |
| F-6 | Tem nhỏ chừa khoảng trống khoảng 70 px, mã chạm viền và tiêu đề giữa hẹp hơn. | Chồng khoảng nửa đường kính lên góc ảnh. Cách ảnh đến tiêu đề tối đa 16 px, phần đệm quanh mã tối thiểu 6 px và các tiêu đề cùng bề rộng. |
| F-7 | “Cập nhật gần nhất” hiện ngày seed 18/11 dù mốc gần nhất là 5/11. | Hiện “Mốc gần nhất” theo ngày mốc trong phản hồi truy xuất hiện có. |
| F-8 | Thước ngày mobile nằm trước câu chuyện. | Áp dụng L-2 sửa đổi và cập nhật assertion vị trí. |
| F-9 | Kiểm tra repo quét lịch sử cục bộ VS Code và báo lỗi liên kết. | Bỏ qua `.history/` trong Git và bộ kiểm tra. Giữ thư mục trên đĩa và chạy bộ unittest của công cụ. |
| F-10 | Một lượt Playwright lỗi 37 ca, hai lượt sau qua 50/50. | Chạy ba lượt đầy đủ. Nếu tái hiện, tìm nguyên nhân và giữ điều kiện kiểm tra. |

**L-2 sửa đổi.** Dưới 1.024 px, đặt thước ngày dưới tiêu đề “Nhật ký từ ngày đầu tiên”, ngay trước chương đầu. Thước cuộn ngang và không dính. Từ 1.024 px, giữ thước dính trong phần nhật ký.

Nâng marker lên `demo-redesign-content-v4` và sao lưu CSDL cùng `uploads/` trước khi enrich. Giữ nguyên lô có mốc do người dùng ghi. Ngày mốc không vượt hôm nay. Kiểm lại ba nhóm `fieldStatus` có số dương, ít nhất bốn sản phẩm tháng 11, ảnh không lặp trong từng lô và ba lô nổi bật khác sản phẩm lẫn vườn. Xác minh F-1…F-3 bằng API và kiểm thử tích hợp.


**Bước 1 đã triển khai.** Sao lưu PostgreSQL và `uploads/` trước khi nạp v4. Kết quả API trước/sau và điểm tiếp tục nằm ở [theo dõi triển khai](frontend-redesign.md#theo-dõi-triển-khai).


**Bước 2 đã triển khai.** Tem chồng khoảng nửa đường kính lên góc ảnh, tiêu đề cách ảnh 12 px. Trang lô lấy ngày mốc gần nhất và đặt một thước ngày chung trong nhật ký. E2E kiểm thứ tự tiêu đề, thước, chương đầu và chiều cuộn ngang trên mobile. Kiểm tra repo và 14 unittest Python qua, giữ `.history/` trên đĩa. Ba lượt Playwright đầy đủ trên bản cuối đều qua 50/50. F-10 chưa tái hiện nên chưa xác định được nguyên nhân lượt lỗi ban đầu.

## Vòng sửa 3 (18/11/2026)

Giữ nhận diện “Tây Tựu sau hoàng hôn”, nhịp đêm và sáng, Fraunces cho tiêu đề, Be Vietnam Pro cho nội dung và tem truy xuất lô. Lớp ảnh đêm vẫn là điểm nhấn chính. Lịch mùa dùng các dải màu của bảng màu đã có, căn với lưới tháng. Trên điện thoại, danh sách đọc từ trái sang phải theo tên hoa và dải 12 tháng.

### Kết quả rà

| Quan sát | Hướng xử lý |
| --- | --- |
| Ảnh tin mở đầu dùng tệp thu nhỏ, ảnh thẻ thiếu pixel trên điện thoại DPR 2, ảnh lô và ảnh chân trang bị phóng lớn. Banner cúc cắt mất bông. | Thêm ảnh 960 px, chọn tệp theo vùng hiển thị và chỉnh khung cắt. Đo ảnh đã giải mã và chạy Lighthouse trên bản production. |
| Nhãn minh họa lặp trên ảnh, tin và dữ liệu. Tên, giá, lịch, địa chỉ và mã seed chưa giống thông tin người xem thường tra cứu. | Đặt nhãn ở chân trang, giữ trang nguồn ảnh và làm lại nội dung seed có bảo vệ dữ liệu người dùng. |
| Bộ lọc chiếm không gian đầu trang. Kiểu điều khiển, góc bo, chữ và cách trình bày giá khác nhau giữa các màn hình. | Dùng điều khiển HTML gốc với cùng kiểu. Gom bộ lọc nâng cao vào Sheet và đưa hàng sản phẩm đầu lên trên màn hình 390 × 844. |
| Dải trạng thái khó quét. Lịch mùa trên điện thoại cần cuộn ngang và các tháng liền nhau chưa thể hiện được một mùa. | Dùng ba thẻ trạng thái và lịch có dải liên tục, cột tháng hiện tại và danh sách riêng theo mùa trên điện thoại. |

### Quyết định được duyệt

| Mã | Quyết định |
| --- | --- |
| TK-17 | Ảnh có thêm bản `medium` cạnh dài tối đa 960 px. Ảnh cũ bổ sung từ `large`. Danh sách dùng `thumb` và `medium`, chi tiết ưu tiên `medium` và `large` theo khung ảnh. Kiểm tra danh sách và trang lô trên điện thoại không tải `large`. |
| TK-18 | Nhãn “Dữ liệu demo” chỉ ở chân trang. Giữ liên kết `/nguon-anh` và dữ liệu ghi công trong repo. Văn bản thay thế mô tả ảnh. |
| TK-19 | Vườn, người và nội dung tin là hư cấu. Kiểm địa danh và vị trí đất trồng theo OpenStreetMap. Mỗi vườn có 8–12 sản phẩm, tối thiểu 80% thuộc loại chính. Dùng tên, giá, lịch ghé hợp lý, che số điện thoại công khai và có tối thiểu hai tin mỗi chuyên mục từ tám tuần gần nhất. |
| TK-20 | Bản ghi seed dùng slug tự nhiên và mã lô `TT-YYMM-NNNN` theo tháng bắt đầu. Quy tắc thay slug và mã này thay phần tương ứng của TK-06, TK-08 và TK-13 cho dữ liệu seed. Nhận diện dữ liệu seed bằng tài khoản hoặc marker, giữ lô có mốc người dùng. |
| TK-21 | Điều khiển, nút và chip bo 8 px. Thẻ và ảnh bo 12 px. Hình tròn dành cho tem, chấm trạng thái và ảnh đại diện. Chữ tối thiểu 14 px, điều hướng 15 px, thân 16 px trên điện thoại và 17 px trên desktop, mã tem nhỏ tối thiểu 11 px. Giá trên thẻ hiển thị bằng chữ kèm đơn vị. |
| TK-22 | Ba thẻ trạng thái có biểu tượng SVG dùng chung, số và gợi ý. Lịch mùa dùng dải màu liền, phân biệt cao điểm, biên mùa và tháng hiện tại. Dưới 768 px hiển thị hoa đang mùa và sắp vào mùa. |

### Tiến độ

- Bước 0 — Đã ghi kết quả rà và quyết định.
- Bước 1 — Đã sao lưu PostgreSQL và uploads, cập nhật seed v5 và kiểm tra qua API cục bộ. Địa danh và ghim cần xác minh vị trí.
- Bước 2 — Đã thêm ảnh 960 px và kiểm tra lựa chọn tệp theo độ phân giải màn hình.
- Bước 3 — Đã đồng bộ điều khiển, chữ và hình khối. Bộ lọc chi tiết mở trong Sheet. Nhãn demo hiển thị ở chân trang.
- Bước 4 — Đã làm lại thẻ trạng thái và lịch mùa. Tháng đầu và cuối dải dùng màu biên vì phản hồi trang chủ trả hợp tháng.
- Bước 5 — Đã rà ảnh chụp, khả năng tiếp cận và hiệu năng trên bản cuối. Chưa đạt mục tiêu LCP dưới 2,5 giây.

### Kết quả kiểm tra và giới hạn

- Bản cuối qua lint, format, TypeScript, build, 35 unit, 57 integration, 53 Playwright và trình kiểm tra repo. Lượt bước 4 có ba ca KB-01 dùng tên đọc và URL lịch cũ. Bước 5 cập nhật cách tìm liên kết lịch và kiểm trạng thái lọc như trước.
- 64 ảnh toàn trang tại `/tmp/vbloom-redesign/round-3/ban-cuoi/`, gồm 16 màn hình ở 390, 768, 1.280 và 1.440 px. Cuộn qua ảnh tải trễ trước khi chụp. 64 lượt axe WCAG 2.0/2.1 A và AA không báo vi phạm. Mẫu chữ trên nền ảnh đạt ngưỡng tương phản AA. Playwright kiểm focus, Escape, điều khiển gốc, hàng đầu danh mục và giảm chuyển động.
- Trước và sau khi đổi ảnh, số ảnh thiếu pixel ở 390 px DPR 2 là 39 → 0. Ở 1.440 px là 7 → 0. Đo số pixel thật của tệp `currentSrc`. Cho phép hệ số tối đa 1,15 ở khung dùng `cover`. Không tính ảnh tile bản đồ của OpenStreetMap.
- Kiểm kê phản hồi API công khai lấy 509 chuỗi khác nhau có marker trước khi nạp lại và 0 sau khi nạp. Trên bản cuối mỗi chân trang có một nhãn “Dữ liệu demo”. Trang nguồn ảnh giữ nội dung ghi công. Seed giữ tám sản phẩm hợp mùa tháng 11 và ba nhóm lứa lần lượt là 52, 27 và 64 tại thời điểm kiểm kê.
- Số sản phẩm công khai là 308 → 154. Mỗi vườn công khai có 11 sản phẩm. Xem [giới hạn xác minh địa danh và ghim](features/village-map.md#địa-danh-và-vị-trí-seed-vòng-sửa-3).
- Số tin công khai theo chuyên mục trước → sau là giá vật tư 0 → 2, điện nước 0 → 2, chính sách hỗ trợ 2 → 2, thời tiết và sâu bệnh 2 → 2, thông báo chung 13 → 13.

| Trang | LCP điện thoại trước → sau | Điểm hiệu năng trước → sau |
| --- | --- | --- |
| Trang chủ | 4,79 → 5,02 giây | 80 → 80 |
| Danh mục | 6,99 → 5,78 giây | 74 → 60 |
| Trang lô | 7,68 → 6,38 giây | 49 → 78 |

Lượt xác nhận dùng Lighthouse 13.6.0 trên build production cục bộ. Báo cáo JSON ở `/tmp/vbloom-redesign/round-3/lighthouse-xac-nhan/`. Điểm hiệu năng gồm nhiều chỉ số ngoài LCP. Dữ liệu và mã lô khác nhau do nạp lại seed.

| Mã nhà vườn | Sản phẩm công khai trước | Sau |
| --- | --- | --- |
| `cat-tuong-hoa-mai` | 23 | 11 |
| `cuc-den-dem-nha-minh` | 22 | 11 |
| `cuc-hoa-mi-tay-tuu-xanh` | 21 | 11 |
| `dong-tien-nha-sau` | 20 | 11 |
| `hong-som-co-lien` | 22 | 11 |
| `hong-tay-tuu-ba-hanh` | 22 | 11 |
| `lay-on-gia-bao` | 23 | 11 |
| `loa-ken-nha-thanh` | 22 | 11 |
| `ly-nha-luoi-huong` | 22 | 11 |
| `thuoc-duoc-chu-bay` | 22 | 11 |
| `violet-co-bich` | 22 | 11 |
| `vuon-bon-mua-an` | 22 | 11 |
| `vuon-cuc-ong-lam` | 22 | 11 |
| `vuon-ly-co-thu` | 23 | 11 |

## Vòng sửa 4 (18/11/2026)

Giữ nhận diện “Tây Tựu sau hoàng hôn”, token, Fraunces + Be Vietnam Pro, nhịp đêm/sáng, tem lô và hệ hình khối TK-21. Vòng này cải thiện cái đã có, không đổi hướng. Không thêm endpoint hay trường phản hồi mới; chỉ thêm middleware phục vụ tệp tĩnh cho TK-24.

### Kết quả rà (bản `4ec2f3d`, 18/11/2026)

Lint, typecheck, 35 unit, 57 integration, 53 Playwright và kiểm tra repo đều qua. Không ảnh nào bị phóng lớn. Điều khiển, thẻ trạng thái và lịch mùa mới đã được chấp nhận. Còn lại:

| # | Quan sát | Hướng xử lý |
| --- | --- | --- |
| V4-1 | Hero trang chủ cao `88svh`, tối đa 900 px nên lộ 108 px mục sau ở 1.440×900 và 101 px ở 390×844. | TK-23 |
| V4-2 | Máy chủ production gửi gói JS chính 376 KB không nén; trang không vẽ gì cho tới khi tải xong. LCP điện thoại 5,0 s (trang chủ), 5,8 s (danh mục), 6,4 s (trang lô). | TK-24 |
| V4-3 | Địa chỉ nhà vườn ở dạng “Phường Tây Tựu, Hà Nội”; ghim bản đồ xếp theo vòng; mọi vườn đúng 11 sản phẩm. | TK-25 |
| V4-4 | Giá theo dạng bán, không theo loài: ly 5.000 đ/cành bằng cúc, hướng dương 2.000 đ, violet 5.000–15.000 đ. | TK-25 |
| V4-5 | Vườn dùng để thử “đang đóng cửa” chỉ mở thứ Bảy 06:30–11:00, trông giả. Ảnh vườn và câu chuyện còn ít. | TK-25 |
| V4-6 | Tin tức: 2–13 bài mỗi chuyên mục, bài thông báo thiếu cửa sổ hiệu lực, trang danh sách thiếu phân cấp, trang chi tiết là một cột chữ, ô “Chuyện làng hoa” ở trang chủ có cột phải trống. | TK-26 |
| V4-7 | Tiêu đề trang lô là tên lô kèm quy cách; số và đơn vị tách dòng (“50 / cm”). | TK-27 |
| V4-8 | “Theo một lứa hoa” hiện lô đã thu từ 30/4 và 1/9. | TK-28 |
| V4-9 | Header cuộn mất; thước ngày, cột bản đồ và neo chương không biết chiều cao header. | TK-29 |
| V4-10 | Biểu tượng thẻ trạng thái chỉ ~16 px trong ô 44 px; dải 12 chấm lịch mùa trên điện thoại không có nhãn tháng; nhóm “Sắp vào mùa tháng 12” hiện cả khi rỗng; trạng thái tạm ngưng dùng ký tự “II”; “Người giữ mùa hoa” chọn vườn đang tạm ngưng đón khách. | Bước 4 |

### Quyết định được duyệt

| Mã | Quyết định |
| --- | --- |
| TK-23 | Hero trang chủ phủ trọn màn hình đầu ở mọi khổ: `100svh` (dự phòng `100vh`) dưới header trong suốt, bỏ `max-height`, chỉ giữ `min-height` cho màn hình ngang rất thấp. Thêm gợi ý “cuộn xuống” ở mép dưới, tĩnh khi giảm chuyển động. Không phóng ảnh; dùng `object-position` giữ đèn và ruộng trong khung. |
| TK-24 | Nén và cache không thêm thư viện: bước sau build nén sẵn Brotli + gzip bằng `zlib` của Node; máy chủ trả tệp nén theo `Accept-Encoding` với `Content-Encoding`, `Content-Type`, `Vary`; `/assets/*` có hash gửi `public, max-age=31536000, immutable`, `index.html` gửi `no-cache`. Sau đó đưa phần chỉ một route cần ra khỏi chunk vào. Mục tiêu LCP điện thoại dưới 2,5 s ở trang chủ, danh mục và trang lô; báo số đo thật. |
| TK-25 | Sửa TK-19 và bỏ bước kiểm OpenStreetMap: dữ liệu bịa nhưng đọc như làng thật, không cần tồn tại ngoài đời. Mọi nhà vườn có địa chỉ cùng kiểu (“Ngõ 18, Xóm Giữa, phường Tây Tựu, Hà Nội”), dùng một bộ nhỏ tên xóm và ngõ bịa nhất quán; không viết “Phường Tây Tựu, Hà Nội” trơn. Ghim rải không đều trong vùng ruộng khoảng 1,5 × 1 km quanh trung tâm phường, dồn nhẹ theo xóm; không xếp vòng hay lưới. Không dùng tên doanh nghiệp, người thật hay bắt chước tổ chức thật (điện lực, UBND phường, công ty). |
| TK-26 | Làm lại trang tin (danh sách, chi tiết, khối trang chủ) và thêm nội dung; tối đa 16 ảnh mới bằng skill `9router-image`, model `cx/gpt-image-2.6-sunburst`, theo §8.3, §8.6, §8.7 của kế hoạch. Mỗi ảnh ghi vào dữ liệu ghi công như trước. Nếu skill hoặc khóa không có, dùng lại ảnh sẵn có, không lặp ảnh bìa trong hai trang đầu của danh sách. |
| TK-27 | Tiêu đề trang lô là loài và giống (“Ly Sorbonne hồng”); “Lứa tháng 10/2026” đặt trên làm dòng phụ; quy cách (“cắt cành 45 cm”) nằm trong danh sách thông tin. Tiêu đề thẻ theo cùng ý. Số và đơn vị luôn dính nhau bằng khoảng trắng không ngắt (“50 cm”, “20 cành”, “5.000 đ”). Dữ liệu `name` của lô giữ nguyên nếu phần hiển thị xử lý được; cách chọn ghi ở trang tính năng. |
| TK-28 | “Theo một lứa hoa” ở trang chủ chỉ hiện lô đang lớn hoặc sắp thu (một lô) cộng lô đã thu trong 30 ngày gần nhất; sản phẩm, nhà vườn và ảnh vẫn khác nhau. |
| TK-29 | Header theo trang: `position: sticky` (hoặc `fixed` trên hero), luôn hiện, không ẩn khi cuộn xuống. Trên hero bắt đầu trong suốt, chữ sáng; qua khoảng 24 px (hoặc hero rời khung, dùng `IntersectionObserver`) chuyển sang nền `--paper`, viền mảnh, chữ tối. Khi cuộn thu từ ~95 px xuống ~64 px, chuyển ngắn, tức thì khi giảm chuyển động. Chiều cao hiện tại nằm trong biến `--header-h`, dùng cho thước ngày trang lô, cột dính bản đồ, `scroll-margin-top` của neo và chương nhật ký, và menu di động (vẫn toàn chiều cao, giữ focus, đóng bằng Escape). In ẩn header. Tương phản AA ở cả hai trạng thái. |

### Tiến độ

- Bước 0 — Đã ghi kết quả rà và TK-23…TK-29.
- Bước 1 — Đã nén sẵn và cache (TK-24). Kết quả đo Lighthouse 13.6.0 mobile trên bản production cục bộ (`NODE_ENV=production`, cổng 3200), một lượt mỗi trang; điểm LCP dao động khoảng ±0,3 s giữa các lượt:

| Trang | LCP trước → sau | Điểm hiệu năng | CLS | Tổng byte truyền |
| --- | --- | --- | --- | --- |
| Trang chủ | 4.7 → 3.2 s | 64 → 90 | 0.000 → 0.000 | 687 → 375 KiB |
| Danh mục | 5.3 → 2.9 s | 62 → 94 | 0.306 → 0.000 | 971 → 649 KiB |
| Trang lô | 5.6 → 3.7 s | 76 → 82 | 0.000 → 0.000 | 898 → 564 KiB |

  Gói JS chính: 384.633 B thô, 120.264 B gzip, 103.971 B Brotli (trước đó gửi 376 KB thô). Tổng 28 tệp văn bản build: 752 KB → 205 KB Brotli. Ngoài nén còn ba thay đổi: dữ liệu của `/`, `/hoa`, `/lo/:code` tải ngay khi gói chính chạy ([early-data.ts](../apps/web/src/lib/early-data.ts)); mỗi nhóm route có trang HTML riêng kèm `modulepreload` cho chunk của nó; màn hình tải giữ chỗ 70svh nên chân trang không nhảy (CLS danh mục 0,306 → 0). Gói chính gần như chỉ gồm React DOM, React Router và TanStack Query (mã ứng dụng khoảng 24 KB nguồn), nên không có phần chỉ một route cần để tách ra; chunk theo route đã tách sẵn.
  **Mục tiêu LCP dưới 2,5 s chưa đạt** ở ba trang (2,9–3,7 s). Mô phỏng mạng của Lighthouse (RTT 150 ms, 1,6 Mbps, CPU chậm 4 lần) cộng chuỗi HTML → gói chính 104 KB → dữ liệu → ảnh; muốn xuống dưới 2,5 s cần giảm chuỗi này (xem đề xuất ở báo cáo cuối). Đo trực tiếp Chrome giả lập CPU chậm 4 lần không giới hạn mạng cho LCP 0,6–1,1 s.
  F-10 đã có nguyên nhân: Playwright mặc định dùng 16 tiến trình trên máy 32 lõi, một API production phục vụ tất cả nên hàng loạt ca hết hạn (35–37 ca lỗi, tái hiện được); với 4 tiến trình cả 57 ca qua. `playwright.config.ts` đặt `workers` 4 (2 trên CI). Không sửa hay bỏ ca kiểm thử nào.
- Bước 2 — Đã nạp seed v6 trên CSDL phát triển (sao lưu trước tại `/tmp/vbloom-redesign/round-4/backup/`) và thêm kiểm thử. Địa chỉ cùng kiểu và ghim rải trong vùng ruộng (gần nhất 164 m); 14 vườn công khai có 8–12 sản phẩm; giá theo loài; 5 ảnh vườn mỗi vườn, ảnh đầu khác nhau; câu chuyện 3–5 câu; một vườn tạm ngưng, một vườn không đón khách, giờ mở khác nhau; 46 tin (8/8/7/9/14 theo chuyên mục) với 18 tin hết hạn, 12 đang hoặc sắp áp dụng, 16 bài kể chuyện; 16 ảnh bìa tin mới. TK-28 vào truy vấn trang chủ kèm kiểm thử. Frontend chưa đổi trong bước này, nên tin vẫn hiển thị theo bố cục cũ.
  Kiểm thử đổi quy tắc do quyết định TK (mỗi ca nêu lý do): `demo-enrichment` — tin ghim đầu là tin rét đậm thay vì tin đèn nụ cúc (TK-26, bộ tin mới); độ tuổi tin tối đa 56 → 125 ngày và mỗi chuyên mục ≥ 2 → ≥ 6 tin (TK-26, tin trải bốn tháng); `environment.spec` — số ảnh dùng trong dữ liệu ở `/nguon-anh` 156 → 172 (TK-26, thêm 16 ảnh).
- Bước 3 — Đã làm lại trang tin theo TK-26: danh sách (dải “Cần biết tuần này”, tin chính, lưới 3/2/1 cột, phân trang bằng liên kết, khung chờ, rỗng, lỗi), chi tiết (thân bài dựng khối, hộp thời gian áp dụng, sao chép liên kết, bộ ảnh, tin cùng chuyên mục, quay lại giữ bộ lọc) và khối “Chuyện làng hoa” ở trang chủ. Chỉ dùng API hiện có. Thêm 9 kiểm thử đơn vị và 4 ca E2E (nhân ba khổ). Kiểm thử đổi quy tắc: `environment.spec` “tin an toàn” — trước đây yêu cầu câu đầu của tin đầu tiên hiện nguyên văn trên danh sách và cả thân bài khớp nguyên văn trên trang chi tiết; nay tin ghim đầu hiện bằng tiêu đề trong dải “Cần biết tuần này” và thân bài đối chiếu từng dòng sau khi bỏ ký hiệu `##`, `-`, `>` (TK-26: danh sách bỏ dòng trích riêng cho tin ghim, chi tiết dựng khối). Quy tắc không có script trong bài, không nhãn minh họa/demo và nhãn “Dữ liệu demo” một lần vẫn giữ.
- Bước 4 — Đã làm hero toàn màn hình (TK-23), header theo trang (TK-29), tên lô và đơn vị (TK-27) và các mục giao diện còn lại. Header cố định ở mọi trang: 96 → 64 px ở 1.440 px và 80 → 60 px ở 390 px, trong suốt trên ảnh mở đầu của trang chủ và trang lô cho đến khi cuộn qua 24 px, nền đặc và chữ tối sau đó; `--header-h` cấp vị trí cho thước ngày, cột bản đồ và `scroll-padding-top`. Hero cao đúng bằng khung nhìn ở 1280×720, 1440×900, 1536×864, 1920×1080, 390×844, 360×740 và 768×1024 (khoảng hở trước 108 px ở 1.440×900 và 101 px ở 390×844, nay 0 px); mục sau bắt đầu đúng dưới màn hình đầu. Icon thẻ trạng thái 28 px trong ô 52 px; danh sách mùa trên điện thoại có nhãn đầu/cuối mùa từng hàng và ẩn nhóm “Sắp vào mùa” khi rỗng; trạng thái tạm ngưng dùng biểu tượng hai thanh dọc vẽ bằng SVG (cả trong ghim bản đồ); “Người giữ mùa hoa” ưu tiên vườn đang mở cửa. Kiểm thử mới [header-hero.spec.ts](../tests/e2e/header-hero.spec.ts) (15 ca): header còn thấy ở 1.440 và 390 px sau khi cuộn 2.000 px trên trang chủ, danh mục, trang lô và tin; trang chủ đặc sau 24 px; đỉnh thước ngày đúng bằng đáy header; bấm một ngày để tiêu đề chương nằm dưới header và thước; focus bàn phím không nằm dưới header; menu di động đủ chiều cao, giữ focus và đóng bằng Escape; in ẩn header; giảm chuyển động tắt chuyển tiếp; đáy hero tại bảy khổ.
  Kiểm thử đổi quy tắc do quyết định TK: `signature.spec` (a) h1 trang lô không còn là tên lô đầy đủ mà là loài và giống, kiểm thêm dòng phụ lứa và dòng “Quy cách” (TK-27); (b) nhóm “Sắp vào mùa” trên điện thoại chỉ hiện khi có loài sắp vào mùa và không còn câu đệm (bước 4); (c) thước ngày dính ngay dưới header đã thu gọn thay vì ở mép trên khung nhìn, và sau nhật ký thước trôi lên dưới đáy header (TK-29).
  Hạn chế: người đã đăng nhập luôn thấy header đặc kèm dải “Không gian cá nhân” trong luồng, nên đáy hero trang chủ của họ nằm dưới đáy khung nhìn một đoạn bằng chiều cao phần đệm và dải đó (TK-23 chỉ được kiểm ở khách chưa đăng nhập); menu di động không đổi.
- Bước 5 — Rà cuối. Sửa lỗi có từ trước: hồ sơ nhà vườn hiện nguyên đoạn mã `/^\d+$/.test(a.phone) ? …` thay vì số điện thoại (JSX bị dán thành chữ). Ảnh chụp 17 màn hình công khai, đăng nhập, đăng ký, lỗi lô và 404 ở 390, 768, 1.280 và 1.440 px tại `/tmp/vbloom-redesign/round-4/final/`, đã xem. Lighthouse 13.6.0 mobile trên bản cuối (báo cáo JSON ở `/tmp/vbloom-redesign/round-4/lighthouse/`): trang chủ LCP 0,9 s, điểm 81; danh mục LCP 3,5 s, điểm 82; trang lô LCP 3,9 s, điểm 71, CLS 0,097; hỗ trợ tiếp cận 100 cả ba trang. Mục tiêu LCP dưới 2,5 s còn chưa đạt ở danh mục và trang lô. Chưa chạy lượt axe riêng trên 16 trang (không có `axe-core` trong repo); phần hỗ trợ tiếp cận dựa vào điểm Lighthouse 100, kiểm bàn phím, giảm chuyển động và in trong E2E.
