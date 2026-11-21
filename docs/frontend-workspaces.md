# Kế hoạch vòng 6: đăng nhập, không gian theo vai trò và hoàn thiện triển lãm

> **Trạng thái: vòng 6 đã triển khai và kiểm tra.** TK-36…TK-39 đã ghi trong kiến trúc. Phần A sửa P-1…P-7 và thêm lịch mùa. Phần B hoàn tất header, đích đăng nhập, ba không gian, thông báo, cài đặt và trang sai vai trò. Phần C hoàn tất màn hình khách mua, nhà vườn và BQL trên API hiện có; không còn route StagePage. KB-01…KB-07 đã chạy qua E2E. Full-suite có 125 E2E qua và 48 ca được Playwright bỏ qua theo cấu hình dự án; kết quả rà giao diện ghi ở mục 9.

Ngày lập: 20/11/2026, sau khi vòng sửa 5 ([frontend-redesign-fixes](frontend-redesign-fixes.md#vòng-sửa-5-20112026)) lên `main` và `deploy/vbloom` (commit `9953319`).

## Mục lục

1. [Kết quả rà](#1-kết-quả-rà)
2. [Quyết định cần duyệt](#2-quyết-định-cần-duyệt)
3. [Phần A: hoàn thiện triển lãm công khai](#3-phần-a-hoàn-thiện-triển-lãm-công-khai)
4. [Phần B: khung đăng nhập và điều hướng](#4-phần-b-khung-đăng-nhập-và-điều-hướng)
5. [Phần C: màn hình theo vai trò](#5-phần-c-màn-hình-theo-vai-trò)
6. [Thứ tự làm](#6-thứ-tự-làm)
7. [Kiểm tra và tiêu chí hoàn thành](#7-kiểm-tra-và-tiêu-chí-hoàn-thành)
8. [Không làm](#8-không-làm)

## 1. Kết quả rà

Nguồn: ảnh chụp mọi trang công khai, đăng ký, đăng nhập, 404 ở 1.440 × 900 và 390 × 844 trên `localhost:5173`, khi chưa đăng nhập và khi đăng nhập bằng ba tài khoản demo (khách mua, nhà vườn, BQL); đi thử luồng “Yêu cầu báo giá” từ trang sản phẩm; đối chiếu `GET /api/home` trên production. Production chạy đúng bản vòng 5.

**Nhận xét của người dùng:** khi đăng nhập trang chủ trông xấu, hero không còn toàn màn hình, thanh trên cùng rất tệ; lịch mùa hơi đơn giản; đăng nhập xong chỉ thấy trang đổi mật khẩu.

### 1.1 Khi đã đăng nhập (vấn đề lớn nhất)

| # | Quan sát | Nguyên nhân |
| --- | --- | --- |
| L-1 | Đăng nhập xong: khách mua về `/tai-khoan`, nơi chỉ có form đổi mật khẩu; nhà vườn về `/quan-ly/ho-so`, BQL về `/quan-tri`, cả hai là trang “… đang được chuẩn bị”. SRS 7.1 bước 3 yêu cầu “đưa về màn hình phù hợp vai trò”. | `roleHome` ở [auth/api.ts](../apps/web/src/features/auth/api.ts); `AccountPage` chỉ có đổi mật khẩu. |
| L-2 | Cả 12 route theo vai trò trong [app.tsx](../apps/web/src/app.tsx) là `StagePage` giữ chỗ. Luồng mua chính bị cụt: khách bấm “Yêu cầu báo giá” → đăng nhập → quay về đúng `/yeu-cau-bao-gia/tao?san-pham=…` (phần quay lại đã đúng) nhưng chỉ thấy “đang được chuẩn bị”. Backend cho các màn hình này đã có đủ (mục 5). | Lát 4–6 ở [thứ tự triển khai](development.md#thứ-tự-triển-khai) chưa làm. |
| L-3 | Header khi đăng nhập: header đặc cộng một dải tài khoản nằm trong luồng trang (~60 px ở 1.440 px; xuống hai hàng, ~100 px ở 390 px). Hero bị đẩy xuống, ở 1.440 × 900 hai nút hero nằm dưới mép màn hình. Dải bắt đầu ở x = 56 px, lệch lề nội dung 80 px. | `overHero={heroPage && !user}` trong `Layout` ([app.tsx](../apps/web/src/app.tsx)) tắt chế độ trong suốt khi đăng nhập; dải tài khoản ở [chrome.tsx](../apps/web/src/components/chrome.tsx). |
| L-4 | Ba liên kết cùng tới `/tai-khoan`: nút “Khách mua”/“Ban quản lý” bên phải header (nhãn vai trò trông như nút), “Không gian khách mua”, “Tài khoản”. | Chưa có trang tổng quan theo vai trò. |
| L-5 | Menu điện thoại khi đăng nhập không có mục tài khoản hay đăng xuất. | Menu chỉ có năm mục triển lãm. |
| L-6 | Mở trang của vai trò khác (BQL mở `/don-hang`) chỉ thấy “Bạn không đủ quyền…”, không có lối đi tiếp. | `Protected` không đưa liên kết về không gian của mình. |

### 1.2 Triển lãm công khai

| # | Quan sát | Nguyên nhân |
| --- | --- | --- |
| P-1 | Sản phẩm nổi bật ở “Sắc hoa tháng N” hiện ảnh tĩnh vật của loại hoa thay cho ảnh sản phẩm: “Lay ơn trắng cắt cành 50 cm” hiện lay ơn đỏ. Hai ảnh tĩnh vật bàn gỗ tối liền nhau (khối mùa và sản phẩm nổi bật). | [home-page.tsx](../apps/web/src/features/catalog/home-page.tsx) dùng `${category}-still` khi có. |
| P-2 | Ảnh và tên vẫn lệch: lô “Cúc pha lê trắng” (`TT-2608-1291`) dùng ảnh bó cúc vàng ở hero trang lô và thẻ lô trang chủ. | S-2 vòng 5 chưa phủ ảnh bìa lô hoặc ảnh mốc. |
| P-3 | Khối “Tháng 11 ở Tây Tựu” quá đơn giản: tháng 11 có 9/10 loại đang rộ nên khối thành danh sách gần đủ mọi loại hoa, hai cột kia trống; một ảnh tĩnh vật bên phải. Nhãn chữ in hoa giãn rộng “THÁNG 11 Ở TÂY TỰU” (nguyên tắc 6 của [kế hoạch gốc](frontend-redesign.md#nguyên-tắc) loại bỏ) và câu ngay dưới lại mở bằng “Tháng 11,”. Ở 390 px ảnh hẹp hơn cột (296/358 px). | Dữ liệu tháng 11 gần như đều “đang rộ”; bố cục chỉ có danh sách. |
| P-4 | Trang lô 390 px: chữ trong tem tràn vòng, “Tây Tựu, Hà Nội” xuống hai dòng, tên vườn chạm mép dưới. | Tem cỡ nhỏ trên điện thoại giữ cỡ chữ cỡ lớn. |
| P-5 | “Người giữ mùa hoa”: ảnh trái căn giữa theo chiều dọc để khoảng trống phía trên; ảnh phụ 340 px trôi trong cột chữ. | Còn từ vòng 5. |
| P-6 | “Cần biết tuần này” ở `/tin-tuc` thụt vào 34 px so với lề nội dung. | Đệm trong của khối. |
| P-7 | Form đăng ký: gợi ý và lỗi mật khẩu lặp cùng một câu. | Hiện cả `hint` và lỗi. |
| P-8 | Dữ liệu production: vườn bán loài ngoài chuyên môn (“Thược dược cam đại đóa” của Đồng tiền Nhà Sáu, “Ly cam” của Vườn cúc Ông Lâm). | Seed production khác bản cục bộ; cần rà khi được phép nạp lại. |

## 2. Quyết định cần duyệt

| Mã | Đề xuất | Thay thế |
| --- | --- | --- |
| TK-36 | **Header giống nhau khi đăng nhập và chưa đăng nhập.** Bỏ dải tài khoản. Header giữ hai trạng thái của TK-29 (trong suốt trên hero, đặc khi cuộn) cho mọi người, nên hero trang chủ và trang lô luôn toàn màn hình. Bên phải: khi chưa đăng nhập là “Đăng nhập”; khi đã đăng nhập là nút tên người dùng (kèm số thông báo chưa đọc) mở menu: “Không gian của tôi”, các mục chính của vai trò (mục 4), “Tài khoản”, “Đăng xuất”. Trên điện thoại các mục này nằm trong menu toàn màn hình, dưới năm mục triển lãm. | Giữ dải tài khoản nhưng đưa vào trong header, không đẩy nội dung. |
| TK-37 | **Điểm đến sau đăng nhập.** Có `tiep-tuc` thì về đó (đã có). Không có: khách mua về trang công khai vừa đứng trước khi bấm “Đăng nhập”, nếu đến thẳng `/dang-nhap` thì về `/yeu-cau-bao-gia`; nhà vườn về tổng quan `/quan-ly` (nhà vườn chờ duyệt hoặc bị từ chối về hồ sơ đăng ký, thấy rõ trạng thái và lý do); BQL về `/quan-tri`. `/tai-khoan` chỉ còn là trang cài đặt (thông tin, đổi mật khẩu). | Mọi vai trò về tổng quan của mình. |
| TK-38 | **Giao diện không gian làm việc.** Dùng nền “ban ngày” (`--mist`, `--paper`), cùng header với triển lãm; trên desktop có cột điều hướng phụ bên trái liệt kê màn hình của vai trò, trên điện thoại thành hàng tab cuộn ngang dưới tiêu đề. Mật độ cao hơn triển lãm: danh sách/bảng có trạng thái bằng chữ và màu ngữ nghĩa, không ảnh nhận diện lớn, không giọng văn thơ. Tem lô và thẻ giá kraft dùng lại ở màn hình lô và chào giá. | Không có cột phụ; chỉ dùng menu tài khoản để chuyển màn hình. |
| TK-39 | **Khối mùa giàu hơn ở trang chủ.** Giữ câu số liệu. Thay danh sách bằng một dải 12 tháng một màu, chọn được (mặc định tháng hiện tại, dùng bàn phím được). Dưới dải là hàng ô ảnh loài cho tháng đang chọn, chia nhóm “Đang rộ”, “Bắt đầu vào mùa”, “Cuối mùa”: ảnh tĩnh vật của loài (đã có `*-still`), tên, số sản phẩm, khoảng mùa, liên kết lọc `/hoa?loai=`. Nhóm rỗng thì ẩn. Bỏ nhãn chữ in hoa. Chỉ dùng `seasonCalendar` sẵn có. | Giữ danh sách hiện tại, thêm ảnh nhỏ cho từng dòng. |

## 3. Phần A: hoàn thiện triển lãm công khai

Sửa lỗi không cần quyết định:

- **P-1** Sản phẩm nổi bật luôn dùng ảnh bìa của chính sản phẩm; ảnh tĩnh vật loài chỉ dùng trong khối mùa.
- **P-2** Mở rộng kiểm tra của S-2 sang ảnh bìa lô và ảnh mốc: màu trong tên lô hoặc sản phẩm phải khớp nhãn màu của ảnh trong `generated-assets`. Sửa ánh xạ, nạp lại seed phát triển.
- **P-4** Tem cỡ nhỏ trên điện thoại có cỡ chữ và độ dài dòng riêng; tên dài được rút gọn có chủ đích, không tràn vòng. E2E ở 360 và 390 px.
- **P-5** Ảnh trái căn đỉnh với tiêu đề; bỏ ảnh phụ hoặc ghép thành cặp ảnh bên trái.
- **P-6** Khối “Cần biết tuần này” thẳng lề nội dung.
- **P-7** Khi có lỗi mật khẩu thì ẩn gợi ý trùng nội dung.
- **P-8** Ghi lại để rà khi người dùng cho phép nạp lại production.

TK-39 dùng tháng của `GET /api/home` làm mặc định. Phím mũi tên chọn tháng khác. Với tháng được chọn, ngày đầu hoặc cuối vụ được suy từ hai tháng liền kề; mùa kéo dài một tháng được xếp vào “Cuối mùa”. Số lượng sản phẩm là tổng của loài theo `categories` trong cùng phản hồi. Bộ lọc liên kết chọn loài.

Đã chạy `--enrich-demo` trên CSDL phát triển sau khi sao lưu. P-8 vẫn chờ duyệt nạp lại production. API phát triển trả ảnh “Cúc pha lê trắng” cho mốc có hoa cuối cùng của lô TT-2608-1291. E2E tập trung qua 35 ca; lượt riêng sau chỉnh hình học tem qua 3 ca. Gate trang chủ lượt đầu còn phát hiện cần rà ở bước 6.

## 4. Phần B: khung đăng nhập và điều hướng

Theo TK-36…TK-38:

- Header và menu điện thoại như TK-36; trang chủ và trang lô giữ hero toàn màn hình cho mọi phiên.
- `roleHome` và luồng sau đăng nhập như TK-37. “Đăng nhập” từ trang công khai mang theo trang hiện tại.
- Khung không gian chung (`WorkspaceLayout`): tiêu đề, cột điều hướng phụ, vùng nội dung, bốn trạng thái tải/rỗng/lỗi/thành công (QT-CH-05). Mỗi màn hình có URL riêng (QT-URL-01).
- Trang tổng quan theo vai trò thay `StagePage`; tổng quan nhà vườn hiện tin ghim và tin lịch cúp điện (QT-TT-07).
- Thông báo trong ứng dụng (`GET /api/notifications`, `POST /api/notifications/read`): số chưa đọc trên nút tài khoản và một danh sách.
- Trang không đủ quyền có liên kết về không gian của người đang đăng nhập (L-6).
- `/tai-khoan`: thông tin tài khoản và đổi mật khẩu, bố cục không gian làm việc, không dùng ảnh trang đăng nhập.
- **Sửa sau rà soát vòng 6 (khung chung):** thao tác không hoàn tác dùng chung `Command` với `confirm` và `ConfirmDialog` (QT-CH-06; chi tiết ở [quotations](features/quotations.md#sửa-sau-rà-soát-vòng-6-qt-ch-06-nt-tec-03-3-4)); liên kết “Danh sách…” trong tiêu đề không còn đệm ngang, thẳng hàng với dòng chữ cuối của tiêu đề; menu không gian trên điện thoại (≤ 767 px) cuộn ngang có mép mờ ở phía còn mục (mặt nạ CSS theo hoạt ảnh cuộn, dự phòng `IntersectionObserver` ở [layout.tsx](../apps/web/src/features/workspace/layout.tsx) khi trình duyệt chưa hỗ trợ). Giữ nguyên nhận diện TK-xx; các dạng ngày rút gọn của TK-32 (“Áp dụng đến 30/11”) và tem lô nhỏ không có năm là quyết định thiết kế được giữ, không đổi sang `dd/mm/yyyy`.

## 5. Phần C: màn hình theo vai trò

Danh sách màn hình theo [SRS mục 3](srs.md#3-tổng-quan-sản-phẩm), làm theo kịch bản nghiệm thu [KB-01…KB-07](srs.md#102-kịch-bản-đầu-cuối). Hợp đồng API, quyền và trạng thái lấy từ trang tính năng ([quotations](features/quotations.md), [orders](features/orders.md), [artisans](features/artisans.md), [catalog](features/catalog.md), [traceability](features/traceability.md), [community](features/community.md), [media](features/media.md), [notifications](features/notifications.md)). Route đã khai báo trong [app.tsx](../apps/web/src/app.tsx) giữ nguyên; route chưa có ghi “đề xuất”, đặt tên tiếng Việt không dấu như quy ước.

| Vai trò | Màn hình | Route | Kịch bản |
| --- | --- | --- | --- |
| Khách mua | Yêu cầu báo giá của tôi | `/yeu-cau-bao-gia` | KB-03, KB-04 |
| | Tạo yêu cầu (điền sẵn sản phẩm/nhà vườn từ CTA; chung hoặc chỉ định; lưu nháp) | `/yeu-cau-bao-gia/tao` | KB-03, KB-04 |
| | Chi tiết yêu cầu: bước hiện tại trong sáu bước và ai làm tiếp (NT-QUO-02-4), chào giá, chấp nhận chào giá, nhờ BQL điều phối, phương án (chấp nhận/từ chối) | `/yeu-cau-bao-gia/:id` | KB-03, KB-04 |
| | Đơn hàng của tôi; chi tiết đơn với các phần phân bổ, nhãn “Trễ hạn”, xác nhận đã nhận | `/don-hang`, `/don-hang/:id` (đề xuất) | KB-03 |
| Nhà vườn | Tổng quan | `/quan-ly` (đề xuất) | — |
| | Hồ sơ: đăng ký, nộp lại khi bị từ chối, hồ sơ công khai, chứng nhận, vị trí, lịch tham quan | `/quan-ly/ho-so` | KB-05 |
| | Sản phẩm: danh sách, tạo/sửa, ảnh, ẩn/hiện | `/quan-ly/san-pham` (đề xuất) | — |
| | Lô hoa và nhật ký: tạo lô, thêm mốc nhiều ảnh (dùng tốt trên điện thoại ngoài ruộng), công bố, đóng lô, tải và in tem QR | `/quan-ly/lo`, `/quan-ly/lo/:id` | KB-02 |
| | Yêu cầu nhận được và chào giá của tôi: chào, sửa, rút, từ chối | `/quan-ly/yeu-cau-nhan-duoc`, `/quan-ly/yeu-cau-nhan-duoc/:id` | KB-03, KB-04 |
| | Phần việc được giao: bắt đầu, cập nhật tiến độ, liên kết lô, giao hàng | `/quan-ly/phan-viec` | KB-03 |
| BQL | Tổng quan (việc chờ: hồ sơ chờ duyệt, yêu cầu cần điều phối, đơn trễ) | `/quan-tri` | — |
| | Duyệt nhà vườn: duyệt, từ chối kèm lý do, xác minh chứng nhận | `/quan-tri/duyet-nha-vuon`, `/:id` | KB-05 |
| | Tài khoản: khóa, mở khóa, đặt lại mật khẩu | `/quan-tri/tai-khoan` (đề xuất) | KB-06 |
| | Phân loại hoa | `/quan-tri/loai-hoa` (đề xuất) | — |
| | Yêu cầu cần điều phối: gợi ý phương án, lập, sửa, gửi | `/quan-tri/dieu-phoi`, `/:id` | KB-03 |
| | Đơn hàng: lọc theo trạng thái và trễ hạn, hủy đơn hoặc phần phân bổ | `/quan-tri/don-hang`, `/:id` | KB-03 |
| | Quản lý lô: tìm theo mã/tên, lọc trạng thái, xem trang truy xuất, thu hồi có lý do và khôi phục | `/quan-tri/lo` (đề xuất) | — |
| | Tin cộng đồng: soạn, công bố, ghim, gỡ | `/quan-tri/tin` (đề xuất) | KB-07 |

BQL tra cứu danh sách lô qua API hiện có và thu hồi hoặc khôi phục theo QĐ-13 trong [SRS](srs.md#traceability). Hệ thống không có quy trình báo cáo lô.

Yêu cầu chung cho mọi màn hình: dữ liệu và quyền đến từ API thật (không mock, không state chỉ trên trình duyệt); thao tác ghi khóa nút khi đang gửi và hiển thị lỗi máy chủ theo từng trường; xung đột đồng thời (409) báo rõ và tải lại dữ liệu mới; có kiểm thử E2E cho từng kịch bản KB.

## 6. Thứ tự làm

1. **Bước 0** — Người dùng duyệt TK-36…TK-39; ghi vào [kiến trúc](architecture.md#nhận-diện-frontend-vbloom).
2. **Bước 1** — Phần A: sửa P-1…P-7 (dữ liệu và lỗi trước), rồi TK-39.
3. **Bước 2** — Phần B: header, điểm đến sau đăng nhập, khung không gian, tổng quan ba vai trò, thông báo, `/tai-khoan`. Xong bước này người dùng đăng nhập không còn gặp trang giữ chỗ ở điểm đến.
4. **Bước 3** — Khách mua (KB-04, rồi phía khách của KB-03).
5. **Bước 4** — Nhà vườn (KB-02, KB-05 phía hộ, phía nhà vườn của KB-03/KB-04).
6. **Bước 5** — BQL (KB-05, KB-03 điều phối và đơn, KB-07, KB-06).
7. **Bước 6** — Rà cuối toàn bộ; cập nhật trang tính năng, [coverage](coverage.md) và [thứ tự triển khai](development.md#thứ-tự-triển-khai). Nạp lại production chỉ khi người dùng đồng ý riêng.

Mỗi bước có commit riêng và tiếp tục theo thứ tự. Hỏi người dùng nếu gặp mâu thuẫn nghiệp vụ hoặc thiếu dữ liệu API.

## 7. Kiểm tra và tiêu chí hoàn thành

- `npm run check`, `npm run test:e2e`, `python scripts/check_repository.py` đều qua. Kiểm thử đổi vì quyết định TK ghi lý do theo mã.
- Đăng nhập bằng từng vai trò ở 390 và 1.440 px: điểm đến đúng TK-37; hero trang chủ và trang lô toàn màn hình; header không có dải thứ hai; menu điện thoại có mục tài khoản và đăng xuất.
- Không còn route nào hiện `StagePage` khi bước 5 xong.
- KB-01…KB-07 chạy được đầu cuối trên giao diện, có E2E; KB-02 thêm kiểm tra quét QR bằng điện thoại thật nếu có thể, ghi rõ nếu chưa.
- Mỗi màn hình có dữ liệu máy chủ được kiểm bốn trạng thái (QT-CH-05); thao tác sai quyền bị backend từ chối và giao diện báo rõ.
- Ảnh chụp mọi màn hình công khai và theo vai trò ở 390, 768, 1.280, 1.440 px, đã xem; không tràn ngang ở 320 px; Lighthouse hỗ trợ tiếp cận 100 ở trang chủ, danh mục, trang lô và một màn hình mỗi vai trò.

## 8. Không làm

Không đổi bảng màu, phông, bo góc TK-21, hero, tem lô; không thêm thư viện giao diện lớn; không thêm hoặc đổi endpoint trừ khi một màn hình thiếu dữ liệu (khi đó nêu rõ và hỏi trước); không đổi nghiệp vụ hay quyền trong SRS; không ghi vào CSDL production.

## 9. Kết quả vòng 6

### Hoàn thành theo thứ tự

- Bước 0: quyết định TK-36…TK-39 đã ghi ở [nhật ký kiến trúc](architecture.md#nhận-diện-frontend-vbloom).
- Bước 1: P-1…P-7 được sửa trước; khối mùa trang chủ dùng `seasonCalendar` có sẵn, 12 tháng chọn được bằng bàn phím và ảnh theo loài.
- Bước 2: một header cho hai trạng thái phiên, menu tài khoản ở header và menu điện thoại, điểm đến theo vai trò, khung dùng chung, ba trang tổng quan, thông báo, `/tai-khoan` và trang sai vai trò có liên kết về khu vực của người dùng.
- Bước 3: khách mua tạo/sửa/gửi yêu cầu, xem và nhận chào giá/phương án, xem đơn và xác nhận nhận hàng.
- Bước 4: nhà vườn sửa hồ sơ, vị trí/lịch, sản phẩm, lô/nhật ký/tem, lời mời và phần việc; tải nhiều ảnh và thao tác lô dùng được trên màn hình nhỏ.
- Bước 5: BQL duyệt hộ/chứng nhận, quản lý tài khoản và phân loại, điều phối, đơn, tin cộng đồng và lô. `/quan-tri/lo` tra cứu qua API hiện có; thu hồi cần lý do, lô thu hồi hiện lý do và có thể khôi phục. SRS không yêu cầu hàng đợi “lô bị báo cáo”, nên plan đã sửa từ cách gọi nhầm này trong cùng commit với màn hình.
- Bước 6: cập nhật docs tính năng, coverage và thứ tự triển khai; mọi màn hình dữ liệu dùng các trạng thái tải, rỗng, lỗi, thành công. Các lỗi máy chủ 422 gắn với trường; khi ghi nút bị khóa; 409 được báo và tải lại dữ liệu mới.

### Kiểm tra và bằng chứng

- `npm run check`: qua lint, format, typecheck, 63 unit, 61 integration và production build.
- `npm run test:e2e`: 125 ca qua, 48 ca được bỏ qua do mỗi dự án Playwright chỉ chạy nhóm viewport phù hợp; không có ca thất bại. KB-02 kiểm tạo lô, tải nhiều ảnh, công bố và mở truy xuất; KB-03 ba nhà vườn cùng giao một đơn; KB-04 chấp nhận chào giá tới xác nhận nhận; KB-05 duyệt hộ; KB-06 khóa phiên/mở khóa/đặt mật khẩu; KB-07 tin công khai/nội bộ. Có kiểm thử đích đăng nhập và header hai trạng thái.
- 245 ảnh chụp bao phủ 49 màn hình/URL ở 320, 390, 768, 1.280 và 1.440 px. Đã xem contact sheet ở 390, 768, 1.280 và 1.440 px; phép đo không thấy tràn ngang ở 320 px. Ảnh và dữ liệu chi tiết nằm ngoài Git tại `/tmp/vbloom-round6/visual/`.
- Lighthouse accessibility đạt 100 trên `/`, `/hoa`, `/lo/TT-2608-1291`, `/yeu-cau-bao-gia`, `/quan-ly/lo` và `/quan-tri/lo`.
- Design-taste finish gate chạy trên trang chủ và trả `GATE: FAIL 48 (round 1 of 3)`. Đây là phát hiện heuristics ở một trang SPA; có các kiểm tra thực cần rà thêm (ảnh trả 404 trong lượt gate, kích thước ảnh/focus) và các phát hiện trái bố cục/nhận diện đã chốt (hero toàn khung, dải mùa, dấu lô, chia section). Không ghi gate là đạt; các ràng buộc nhận diện TK-36…TK-39 và yêu cầu phần đầu tài liệu vẫn là chuẩn thiết kế.
- `python scripts/check_repository.py`: qua sau khi cập nhật tài liệu.

### Dữ liệu và giới hạn còn mở

Lệnh bổ sung demo chỉ chạy trên CSDL phát triển sau khi sao lưu CSDL và `uploads/` bên ngoài repo. Không có thao tác ghi hoặc nạp seed production. Việc nạp lại Neon production tiếp tục chờ người dùng phê duyệt riêng. Không có endpoint hay schema backend mới trong vòng này; riêng “Quản lý lô” dùng API hiện có và theo SRS §4, §7.4, QĐ-13.

## 10. Vòng 7: nhập liệu và việc cần làm

Vòng này sửa các điểm nhập liệu còn sót và thêm phần TEC-03 còn thiếu. Chi tiết và bằng chứng ở từng trang tính năng; bản tóm tắt:

| Hạng mục | Nội dung | Trang chi tiết |
| --- | --- | --- |
| A1 | Không khóa nút để chặn kiểm tra: “Gửi yêu cầu báo giá”, “Tạo lô hoa”, “Lưu liên kết lô” chỉ khóa lúc đang gọi API; lý do hiện ở trường hoặc cạnh nút | [quotations](features/quotations.md), [traceability](features/traceability.md), [orders](features/orders.md) |
| A2–A5 | Hộp xác nhận nêu rõ chào giá/phương án đang chấp nhận; nhãn giá “Giá bạn đã chào”; “Lý do hủy”/“Lý do” có nhãn; hạn nhận chỉ hiện khi còn nhận | [quotations](features/quotations.md) |
| A6 | Ô tiền báo lỗi cho nhóm dấu chấm sai (“3.20”, “3,5”) thay vì đổi lặng lẽ | [quotations](features/quotations.md) |
| B1 | Chọn vị trí vườn trên bản đồ (QT-BD-07) | [artisans](features/artisans.md), [village-map](features/village-map.md) |
| B2, B3 | Gợi ý khi gõ (phân loại hoa, nhà vườn) và quy đổi bó↔cành (NT-TEC-03-3) | [quotations](features/quotations.md) |
| B4 | Bảng “Việc cần làm” ở tổng quan nhà vườn, từ endpoint chỉ đọc `GET /api/my/work` | [orders](features/orders.md) |
| B5 | Nhãn “Đến lượt bạn” ở danh sách yêu cầu của khách (cần `nextStep` trong danh sách) | [quotations](features/quotations.md) |

Thay đổi hợp đồng API: một endpoint đọc mới (`GET /api/my/work`), và các trường đọc thêm vào phản hồi có sẵn (`nextStep` trong danh sách yêu cầu của khách/BQL, `referenceProduct.bundleSize` ở chi tiết khách/BQL, `referenceBundleSize` ở chi tiết nhà vườn). Không đổi schema CSDL, không migration. Mọi dữ liệu hiển thị đến từ API thật.

## 11. Vòng 9: sửa còn sót và các mục còn lại của SRS

Vòng này sửa các điểm còn sót của vòng 8 và làm nốt mục “Nên” cuối cùng cùng mọi mục “Tùy chọn” của SRS. Nhóm quyết định QĐ-18 đổi sang “Làm” và QT-TK-08 làm bằng email (QĐ-19 giữ nguyên); chi tiết ở [kiến trúc](architecture.md#nhat-ky). Chi tiết và ca nghiệm thu nằm ở từng trang tính năng.

| Hạng mục | Nội dung | Trang chi tiết |
| --- | --- | --- |
| A1 | Nhóm rỗng trong bảng “Việc cần làm” của nhà vườn chỉ còn một dòng chữ (ví dụ “Không có lời mời đang chờ chào giá.”), giữ trạng thái tải, lỗi và tiêu đề từng nhóm | [orders](features/orders.md) |
| A2 | Combobox chỉ đặt `aria-controls` khi danh sách có trên trang; `aria-expanded` đi cùng điều kiện đó | [quotations](features/quotations.md) |
| A3 | Bản đồ chọn vị trí dùng `useId()` cho id hướng dẫn, hai ô chọn trên một trang không trùng id | [village-map](features/village-map.md#diem-chung) |
| A4 | Bộ lọc “Đến lượt bạn” cho danh sách yêu cầu của khách mua, lọc ở CSDL, giữ trên URL | [quotations](features/quotations.md) |
| A5–A7 | Sửa câu trạng thái ở [requirements](requirements.md); bằng chứng production (bản đồ, header) ở [coverage](coverage.md) và [development](development.md#ket-qua-vong-9); mục “Đổi hệ quản trị CSDL” ở [kiến trúc](architecture.md#doi-he-quan-tri-csdl) | |
| B1 | Phản ánh của khách mua gửi BQL (QT-PB-17) | [orders](features/orders.md#phan-anh) |
| B2 | Gia hạn nhận chào giá (QT-BG-20) | [quotations](features/quotations.md) |
| B3 | Điểm chung của làng do BQL quản lý (QT-BD-10) | [village-map](features/village-map.md#diem-chung) |
| B4 | Điều phối lại số lượng giữa các nhà vườn (QT-PB-18, QĐ-18) | [orders](features/orders.md#dieu-phoi-lai) |
| B5 | Quên mật khẩu qua email (QT-TK-08); trang “Quên mật khẩu?” là trang **mới** (trước đó chưa có trang này) | [auth](features/auth.md#quen-mat-khau) |

**Thay đổi giao diện đáng chú ý.** Hai mục mới ở menu BQL: “Phản ánh” (`/quan-tri/phan-anh`) và “Điểm chung của làng” (`/quan-tri/diem-chung`); trang công khai `/quen-mat-khau` và `/dat-lai-mat-khau`. `Command` (nút thao tác có hộp xác nhận) nhận thêm `reasonField` (đổi tên trường, nhãn, giới hạn độ dài), `extra` (ô nhập thêm đặt **trước** ô lý do) và `collect` (đổi giá trị form thành thân yêu cầu), dùng cho gia hạn hạn nhận, phản ánh và điều phối lại. Vùng gập (`details`) có mũi tên đổi hướng khi mở, vùng chạm tối thiểu 44 px và viền bao quanh biểu mẫu khi mở. Bản đồ công khai thêm công tắc “Điểm chung của làng”, ghim riêng và mục điểm chung trong danh sách văn bản. Tên đầy đủ hiện ngoài khung bản đồ khi rê chuột hoặc đặt tiêu điểm lên ghim.

**Thay đổi hợp đồng API.** Bảng mới `order_complaints`, `village_landmarks`, `reallocation_proposals`, `password_reset_tokens`, `rate_limit_buckets` và cột `quotation_requests.originalBidDeadline`, qua năm migration chỉ thêm. Endpoint mới ghi ở từng trang tính năng; `GET /api/my/work` thêm nhóm `reallocations`; danh sách yêu cầu khách mua nhận `turn=1`; danh sách đơn của khách mua có `awaitingBuyer`; chi tiết đơn của khách mua và BQL có `reallocations` và `complaints` (nhà vườn không có hai khóa này); chào giá có `expiresBeforeDeadline`.

### Kết quả vòng 9

`npm run check` qua (80 unit, 118 integration, build); `npm run test:e2e` **200 ca qua, 48 bỏ qua theo cấu hình project (như trước, không thêm), 0 thất bại**; `python scripts/check_repository.py` qua. Đối chiếu 23 bảng phát triển trước và sau kiểm thử cho cùng số dòng. Sau khi migrate local, dữ liệu cũ giữ nguyên số dòng và năm bảng mới rỗng. Đã xem ảnh chụp ở 390 và 1.440 px cho mọi màn hình đổi. Production (chỉ GET ẩn danh): tile OSM tải đủ, không vi phạm CSP; header HTTPS đã ghi. Chi tiết, cập nhật SRS và hạn chế còn lại ở [development](development.md#ket-qua-vong-9). Còn mở: chưa gửi thư thật qua nhà cung cấp SMTP; `TRUST_PROXY_HOPS` trên Render chưa đo số lớp proxy thật; chưa kiểm điện thoại thật, Safari, Firefox; production chưa chạy năm migration mới.
