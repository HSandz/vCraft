# Rà soát thiết kế vBloom · 12/12/2026

**Kết luận.** Khách có thể xem giờ mở cửa, chọn ngày, đọc nhận xét và đi tiếp tới đặt vé mà không phải tìm nút ở cuối trang. Khu làm việc dành phần đầu màn hình cho công việc thường ngày. Giữ hướng “Tây Tựu sau hoàng hôn” với ảnh vườn, nền giấy sáng, tím đêm, vàng đèn và cặp chữ Fraunces, Be Vietnam Pro.

## Nên xem trước

| Nơi kiểm tra | Vấn đề khi sử dụng | Cách kiểm tra kết quả |
| --- | --- | --- |
| [Cúc Đèn Đêm Nhà Minh](features/artisans.md) | Cột phải cao hơn màn hình nhưng vẫn bám đầu trang. Các hành động cuối thẻ chỉ xuất hiện khi cuộn hết bộ ảnh. | Mở `/nha-vuon/cuc-den-dem-nha-minh` ở 1.302 × 640 px. Mở lịch cả tuần rồi cuộn đến chỉ đường. Cả cột di chuyển theo trang và bên dưới vẫn còn nội dung. |
| [Đặt lịch](features/tourism.md) | Suất mẫu đã cũ. Lịch chỉ lấy bảy ngày có suất đầu tiên, có thể lẫn nhiều tuần. | Vào `/trai-nghiem`, chuyển sang **Lịch tuần**, chọn tuần cuối rồi mở suất. Ngày được chọn phải khớp với ngày trên vé và liên kết đăng nhập. Khi mở rộng rồi thu gọn lịch chi tiết, ngày đang chọn vẫn hiện. |
| [Tìm hoa](features/catalog.md) và [tra cứu lô](features/traceability.md) | Khung nổi tách rời nút mở và che nội dung bên dưới. | Bấm kính lúp rồi gõ “cúc vàng”. Thử một mã sai và mã trên tem. Ô nhập thay thế điều hướng trong cùng thanh, nhận tiêu điểm ngay. Escape trả về đúng nút mở. |
| [Xác thực](features/auth.md) | Nhiều liên kết và khối phụ cạnh tranh với biểu mẫu. | So sánh `/dang-nhap`, `/dang-ky` và `/dang-ky/nha-vuon`. Máy tính đặt ảnh bên phải, điện thoại dùng dải ảnh ngắn. Chuyển vai trò ngay trong biểu mẫu. Sáu trang xác thực, kể cả khôi phục và xác minh, không có chân trang. |
| [Bản đồ](features/village-map.md) | Cuộn qua bản đồ làm lộ phần trắng bên dưới. | Trên `/ban-do`, cuộn danh sách và mở thẻ vườn. Thanh đầu và bản đồ ở trong khung nhìn. Khi sang danh mục, trang lại cuộn bình thường và có chân trang. |

## Độ đầy của dữ liệu

- **Trải nghiệm.** Ở CSDL phát triển khi kiểm tra có 72 suất sắp tới, mỗi loại 18 suất. Tham quan đoàn có 4 nhận xét, cắm hoa ly 5, cắt hồng 4, chụp ảnh 4. Đây là số tại thời điểm rà soát, có tính cả dữ liệu cũ. Khi nạp mới, bộ seed tạo 16 nhận xét. [API](../apps/api/src/modules/tourism/tourism.service.ts) tính điểm từ nhận xét đã công bố gắn với vé hoàn tất. Khách thấy tối đa sáu nhận xét mới nhất và điểm của toàn bộ nhận xét hợp lệ.
- **Khách mua và nhà vườn.** Bổ sung vé đã thanh toán thử, vé đã hoàn tất, lịch có chỗ đã đặt và trao đổi trong [hộp thư](features/messaging.md). [Bảng giá](features/community.md) có tám mặt hàng trong bốn tuần. Giữ nguyên quy mô danh mục hoa, số vườn và tin làng.
- **Nhận diện dữ liệu.** Không gắn nhãn “Minh họa” vào từng nội dung mới. Chân trang có “Dữ liệu demo” theo cấu hình môi trường. Giữ nguồn ảnh và cảnh báo vị trí chưa kiểm chứng trên bản đồ. Lệnh bổ sung không viết lại nội dung các giao dịch cũ.
- **Vận hành.** Làm mới bằng `npm run db:seed -- --refresh-demo` khi cần trên CSDL demo cục bộ. [Hướng dẫn](development.md#giữ-lịch-tham-quan-còn-đặt-được) nêu điều kiện và cách kiểm tra. Không có lịch tự nạp hằng ngày.

## Rà soát theo vai trò

Đã xem ảnh máy tính 1.440 × 900 và điện thoại 390 × 844 cho 100 màn hình. Con số dưới đây đếm màn hình, mỗi màn hình có hai ảnh. Báo cáo tạo tại `reports/ui-review/index.html` bằng `npm run ui:report`. Có thể lọc theo vai trò, mở ảnh đầy đủ và xem cảnh báo của từng trang.

| Nhóm | Số màn hình | Điều cần chú ý khi duyệt |
| --- | ---: | --- |
| Công khai | 17 | Ảnh mở đầu, bộ lọc, danh mục, hồ sơ, lịch, bản đồ, giỏ và trang lỗi. Trên điện thoại bộ lọc lịch ưu tiên ngày và số chỗ. |
| Xác thực | 6 | Kiểm tra chuyển vai trò, lỗi đăng nhập, liên kết hết hạn và nhánh chưa bật email. |
| Khách mua | 20 | Từ tổng quan tới báo giá, đơn, thanh toán, ví vé, khiếu nại, hộp thư và tài khoản. Nút tìm nhanh thu về biểu tượng khi phóng to trên máy tính. |
| Chủ vườn | 22 | Xem hồ sơ, lô, đơn, ví, chuyến, nhận xét và lịch. Gấp biểu mẫu tạo trải nghiệm và lịch dài để dễ tới danh sách vé. |
| Nhân viên vườn | 6 | Soát vé nằm trước lịch. Không hiện biểu mẫu tạo của chủ vườn. Kiểm tra thêm sản phẩm, lô và đơn lẻ. |
| Giao hàng | 3 | Xem chuyến, thông báo và tài khoản. Giữ trạng thái rỗng khi chưa có thông báo. |
| Kiểm duyệt | 9 | Hàng chờ hồ sơ, nhận xét, giá, phân loại, điểm chung, lô và tin. Menu thao tác dùng hàng cao ít nhất 44 px. |
| Điều phối | 8 | Phương án, đơn, khiếu nại và hộp thư. Không tự tạo tin nhắn của điều phối viên để lấp trạng thái rỗng. |
| Tài chính | 4 | Tổng quan, đối soát, thống kê và khiếu nại. Bảng rộng cuộn bên trong vùng nội dung. |
| Quản trị toàn hệ thống | 5 | Tổng quan, tài khoản, thống kê, tài chính và phản ánh. Đường vào tổng quan của tài khoản quản trị chung còn được kiểm bằng Playwright. |

Các thay đổi nằm ở [khung làm việc](features/workspace.md) và [CSS chung](../apps/web/src/style.css). Thanh cuộn có màu theo nền, ô chọn, nút tải tệp, công tắc, nút mở rộng, dấu chọn và trạng thái tiêu điểm dùng chung quy ước. Trình duyệt hỗ trợ `appearance: base-select` nhận cả danh sách tùy biến. Giữ điều khiển gốc cho bàn phím, chế độ màu tương phản cao và cửa sổ chọn do hệ điều hành quản lý.

## Rà soát chuyển động

Các đường dẫn rút gọn dưới đây tính từ `apps/web/src/`. Hai kế hoạch ưu tiên cao có thể đọc độc lập trong [001](../plans/001-header-carousel.md) và [002](../plans/002-keyboard.md).

| Before | After | Why |
| --- | --- | --- |
| Chiều cao đầu trang đổi từng khung hình, chấm ảnh đổi chiều rộng. | `components/chrome.module.css:42` dịch phần điều hướng. `components/carousel.module.css:98` dùng `scaleX(2.4)` trên chấm có kích thước cố định. | Giữ nguyên vùng bấm, tránh tính lại bố cục liên tục. |
| Enter mở ảnh cũng chạy chuyển cảnh, cuộn ảnh phải đợi. | `components/card-transition.tsx:32`, `components/carousel.tsx:103` và `style.css:652` tách con trỏ khỏi bàn phím. | Đi thẳng tới tiêu đề hoặc ảnh được chọn khi dùng phím. |
| Khung tìm kiếm xuất hiện ngoài thanh. | `components/chrome.module.css:790` mở dần từ phía nút trong 250 ms, thay đổi độ đậm trong 200 ms. | Thấy điểm bắt đầu, có thể gõ hoặc đóng ngay giữa chuyển động. |
| Các bảng nổi xuất hiện rời rạc. | `style.css:595` và `style.css:624` dùng chuyển tiếp hai chiều. Menu neo góc, ngăn trượt đi theo cạnh mở. | Giữ hướng khi đóng. Tìm nhanh trong khu làm việc mở tức thì. |
| Ảnh và chữ mở đầu thiếu nhịp chung, trạng thái chọn ngày khó nhận thấy. | `features/catalog/home.module.css:1427` đưa tiêu đề, lời dẫn, nút vào lần lượt cách 50 ms. `features/tourism/tourism.module.css:446` làm rõ ngày vừa chọn. | Giúp người xem đọc theo thứ tự và nhận biết ngày trên vé vừa đổi. |
| Nút chưa phản hồi nhất quán. | `components/ui.module.css:25` thu nhẹ khi nhấn bằng con trỏ. `style.css:557` làm hiện danh sách chọn trong 160 ms nếu hỗ trợ. | Phản hồi tại chỗ và giữ vùng bấm ổn định. |

### Kết luận chuyển động

1. **Hiệu năng.** Hai điểm thay đổi kích thước liên tục đã được xử lý. Vùng cắt khi tìm chỉ giới hạn ở thanh nhập. Chưa có số đo tốc độ khung hình trên điện thoại cấu hình thấp.
2. **Ngắt giữa chừng.** Đã kiểm tra mở bằng chuột rồi Escape khi hiệu ứng đang chạy. Tiêu điểm trở về nút mở. Chọn ảnh bằng chuột có chuyển cảnh, bằng Enter đi ngay tới tiêu đề.
3. **Khả năng tiếp cận.** Khi bật giảm chuyển động, ô tìm bỏ hiệu ứng cắt, ảnh ngừng chuyển cảnh. Nút, viền và màu vẫn biểu thị lựa chọn. Kiểm tra lại trên trình duyệt di động thực khi có thiết bị.

**Approve** cho các chuyển động đã kiểm tra trên Chromium.

## Bằng chứng và việc tiếp theo

- [Ca kiểm tra giao diện](../tests/e2e/site-polish.spec.ts) bao gồm chiều cao 640 px, phím tắt, tiêu điểm, tuần xa và thu gọn lịch. [Kiểm tra nghiệp vụ](../tests/integration/commercial-phase4.test.mjs) đối chiếu điểm và nhận xét. Dùng CSDL riêng cho kiểm thử và báo cáo, thanh toán chạy trong môi trường thử.
- Hai đợt Playwright có phạm vi giao nhau lần lượt qua 54 và 37 ca. Đợt đầu bỏ qua 14 lượt lặp do bộ kiểm tra đầu trang chỉ chạy ở dự án Chromium chính. Đã kiểm tra riêng ở 320 px và mức phóng to 200%. Chín ca đơn vị và năm ca tích hợp đã qua. Cả năm cấu hình kiểm tra ảnh công khai và xác thực đều qua sau khi sửa độ nét ảnh đóng bó trên trang tra cứu. Môi trường chạy Node 24.23.0, khác phiên bản 26.13.1 trong cấu hình dự án.
- Báo cáo không ghi nhận tràn ngang toàn trang, ảnh hỏng, yêu cầu mạng thất bại hay lỗi JavaScript ở hai kích thước. Ảnh bản đồ dùng ô nền thay thế. Kiểm tra ảnh không xác nhận được mọi thao tác ghi hay độ chính xác của vị trí ngoài thực địa.
- **Ưu tiên tiếp theo.** Đo trên điện thoại thật các vùng chạm nhỏ ở liên kết trang chủ và bảng công việc. Bộ đếm dưới 40 px tính cả ô chọn bên trong nhãn lớn và liên kết trong câu. Xem từng trường hợp trước khi tăng khoảng cách. Kiểm tra thêm Safari, Firefox, trình chọn ngày hệ thống, thanh cuộn tự ẩn và bàn phím ảo.
- **Cần quyết định nghiệp vụ.** [Tài liệu tham quan](features/tourism.md) ghi riêng giới hạn giờ soát vé và điều kiện công khai hồ sơ. Đợt này giữ nguyên các quy tắc đó.

## Độ trễ và bộ lọc gian hàng

**Tìm hoa.** Trước khi sửa, trên Vite, gõ liên tục `cuc vang` cách nhau 80 ms tạo tám yêu cầu sản phẩm, kể cả truy vấn lặp khi gõ dấu cách. Trong lượt gõ và 600 ms sau đó, Chromium ghi nhận ba tác vụ dài 51–64 ms trên luồng chính. Sau khi dùng [ô tìm của danh mục](../apps/web/src/features/catalog/components.tsx), cùng phép thử trên Vite và bản build đều gửi một yêu cầu, không ghi nhận tác vụ từ 50 ms trong khoảng này. Nhấn Enter để bỏ qua thời gian chờ 400 ms. Nút Quay lại khôi phục từ khóa trước đó.

**Bố cục.** Lề dưới 1 rem của nhóm ô chọn đẩy bốn ô lên 17 px so với ô tìm. [Lưới gian hàng](../apps/web/src/features/artisans/artisans.module.css) đặt lại lề trong phạm vi thanh lọc. [Kiểm thử](../tests/e2e/site-polish.spec.ts) so sánh tọa độ, kiểm tra mũi tên nền, yêu cầu tìm, kết quả và Quay lại. Sáu lượt kiểm tra gian hàng qua ở 1.280, 768 và 360 px trên bản build. Đã thử riêng danh sách rỗng, đang tải, lỗi HTTP 400 giả lập và thử lại thành công trên API demo. Ảnh đúng vườn Cúc Đèn Đêm Nhà Minh nằm tại `reports/ui-review/store-1329.png` và `reports/ui-review/store-390.png`.

### Tải lần đầu và cuộn

Một lượt mỗi đường dẫn trên Chromium headless, ngữ cảnh mới, 390 × 844 px, DPR 2, không giới hạn CPU hay mạng. Đọc tổng `transferSize` của các tài nguyên và mốc vẽ nội dung lớn nhất (LCP) sau sự kiện tải 1,2 giây. Vite dùng dữ liệu phát triển, bản build production chạy cục bộ trên CSDL E2E. Dữ liệu hai bên có thể khác nhau.

| Trang | Vite, tài nguyên / LCP | Bản build, tài nguyên / LCP |
| --- | ---: | ---: |
| Trang chủ | 9,11 MB / 708 ms | 1,26 MB / 160 ms |
| Danh mục hoa | 8,72 MB / 352 ms | 1,14 MB / 124 ms |
| Cúc Đèn Đêm Nhà Minh | 8,61 MB / 368 ms | 1,09 MB / 152 ms |
| Trải nghiệm | 8,28 MB / 284 ms | 0,99 MB / 124 ms |

Hai tệp JavaScript lớn nhất ở chế độ phát triển cộng lại khoảng 4,83 MB. Khi đánh giá lần mở đầu, nên đối chiếu bản build trước khi kết luận do máy. Ở 1.329 × 820 px trên bản build, cuộn 35 px mỗi khung trong 100 nhịp `requestAnimationFrame` trên bốn trang trên và danh bạ vườn, khoảng cách lớn nhất giữa hai nhịp là 17 ms. Gian hàng đo sau khi tìm. Phép đo này không bao quát thao tác kéo trên điện thoại thật, tiện ích trình duyệt, bản đồ trực tuyến hay độ trễ máy chủ triển khai.

### Ưu tiên UX sau rà soát

1. **Duyệt hoa trên điện thoại.** Ở 390 px, từ ô tìm đến cuối phần sắp xếp chiếm khoảng 400 px. Thử giữ tìm kiếm và thu bốn tiêu chí vào nút Lọc có số tiêu chí đang dùng, giống danh mục. Giữ lối tắt Lọc hoa ở đầu hồ sơ để khách không phải cuộn qua cả bộ ảnh.
2. **Vùng chạm.** Trang chủ có 33 phần tử tương tác dưới 40 px ở ít nhất một chiều, tổng quan chủ vườn có 10. Ưu tiên thử tên vườn cao 22 px và liên kết công việc cao 20 px bằng ngón tay, kiểm tra cả phần tử cha có nhận chạm hay không. Đây là cảnh báo sàng lọc.
3. **Thông tin lặp.** Gian hàng đã xác minh hiển thị cả dấu “BQL xác nhận” và nhãn “BQL đã xác minh” gần nhau. Đề xuất giữ dấu và thử thu gọn nhãn lặp để dành chỗ cho thông tin giao đúng hạn. Chưa đổi nhận diện hay quy tắc huy hiệu.
