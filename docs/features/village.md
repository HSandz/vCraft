# Làng hoa Tây Tựu

Trang công khai `/lang-hoa` giới thiệu nghề trồng hoa, bốn dấu ấn của làng, lịch hoa theo tháng và ảnh nhật ký lô (OVR-01, UI-01). Trên điện thoại, các liên kết **Dấu ấn**, **Lịch hoa** và **Nhật ký** đưa khách đến từng mục ngay trong trang.

Mục **Một ngày ở Tây Tựu** (sáu khung giờ, ảnh ngang và dọc riêng) nằm giữa bốn dấu ấn và lịch hoa; dữ liệu là `DAY_TIMELINE` trong [moments.ts](../../apps/web/src/features/village/moments.ts). Dải ảnh có tên truy cập “Nhịp sống làng hoa”. [Trang làng hoa](../../apps/web/src/features/village/village-page.tsx) lấy lịch hoa và ảnh nhật ký đã công bố từ `GET /api/home`, dùng chung dữ liệu với trang chủ. Các ảnh nhật ký được chọn theo công đoạn. Khi chưa có ảnh nhật ký phù hợp, trang dùng bộ ảnh minh họa có sẵn. Xem [luồng dữ liệu trang chủ](catalog.md) và [cách công bố nhật ký theo lô](traceability.md).

Để kiểm tra, mở `/lang-hoa` trên điện thoại, thử ba liên kết trong trang và đối chiếu ảnh nhật ký với dữ liệu trả về từ API trang chủ. Bản chụp `pub-village` có trong báo cáo `npm run ui:report -- --only pub-village`.

## Tìm hoa theo tháng và mở nhật ký gốc

Chọn tháng bằng nút hoặc phím mũi tên trên [lịch hoa](../../apps/web/src/components/ornament/season-wheel.tsx). Trang giữ tháng trong `?thang=` và liệt kê đủ các loài có dữ liệu, kể cả khi có nhiều hơn sáu loài. Chọn một loài để mở danh mục đúng tháng và loại, hoặc xem các vườn có hoa trong tháng rồi mở bản đồ. Tháng trống vẫn có đường tới toàn bộ chợ.

[Dữ liệu trang chủ](../../apps/api/src/modules/catalog/catalog-home.service.ts) tổng hợp tháng thường có từ sản phẩm công khai, tách tình trạng lô nhận đơn ở ngày đang xem. Ngày ghi cạnh kết quả là mốc kiểm tra khả năng nhận đơn. Hãy kiểm tra nguồn và ngày giao khi mua.

Ảnh tại ruộng do vườn đăng trong nhật ký. [Cách chọn ảnh](../../apps/web/src/features/village/moments.ts) lấy tối đa bốn ảnh khác lô, ưu tiên nhiều công đoạn, sau đó bổ sung vườn khác và lô khác. Ảnh hiện tên vườn, ngày, công đoạn và đường tới đúng mã lô. Thử nhiều lô cùng công đoạn và ít ảnh trong [kiểm thử nhật ký](../../apps/web/src/features/village/moments.test.ts).

## Bố cục trang Làng (23/12/2026)

Lời trích đầu trang, tiêu đề khung dữ kiện và giờ ở mục **Một ngày ở Tây Tựu** dùng `--font-body` (Momo Trust Sans) từ [nền chung](../../apps/web/src/style.css); lời trích không còn in nghiêng ([village.module.css](../../apps/web/src/features/village/village.module.css)). Tiêu đề **Làng hoa Tây Tựu** dùng biến `--display`, cùng cỡ với hero trang chủ (khoảng 41 px ở khổ 390, 72 px ở 1.440, tối đa 78 px); lý do chọn cỡ nằm ở [danh mục hoa](catalog.md#trang-chủ-từ-ruộng-đến-tay-bạn-tk-58tk-60-29122026), mục **Cỡ chữ hero**. Cỡ này đã đo trên trang thử nạp CSS, phông và ảnh thật ở chín khổ từ 320 đến 1.920 px; chưa chạy lại `ui:report`.

Trên [dòng thời gian](../../apps/web/src/features/village/village-page.tsx), số nguồn là liên kết có tên truy cập nêu nhà xuất bản và bài viết. Mở một nguồn để xem mục tương ứng ở cuối trang, rồi dùng liên kết quay lại đúng đoạn đã đọc. [Mã nguồn và điểm quay lại](../../apps/web/src/features/village/citations.ts) tách từng vị trí trích dẫn, kể cả khi một bài được dẫn nhiều lần.

[Chân trang](../../apps/web/src/components/chrome.tsx) chia đường dẫn theo nội dung. Cột **Đến Tây Tựu** có địa chỉ và chỉ đường. Dòng dưới giữ ghi công và **Nguồn ảnh & giấy phép**. Trên điện thoại, thử mở phần nguồn và quay lại đoạn trích bằng bàn phím.

Tiêu đề phần không còn nhãn nhỏ trang trí phía trên. Dòng thời gian bốn mốc nằm ngang ở màn từ 1000px, xếp dọc ở màn hẹp ([village.module.css](../../apps/web/src/features/village/village.module.css)); nguồn trích dẫn chia hai cột trên máy tính.
