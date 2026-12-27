# Làng hoa Tây Tựu

Trang công khai `/lang-hoa` giới thiệu nghề trồng hoa, bốn dấu ấn của làng, lịch hoa theo tháng và ảnh nhật ký lô (OVR-01, UI-01). Trên điện thoại, các liên kết **Dấu ấn**, **Lịch hoa** và **Nhật ký** đưa khách đến từng mục ngay trong trang.

Mục **Một ngày ở Tây Tựu** (sáu khung giờ, ảnh ngang và dọc riêng) nằm giữa bốn dấu ấn và lịch hoa; dữ liệu là `DAY_TIMELINE` trong [moments.ts](../../apps/web/src/features/village/moments.ts). Dải ảnh có tên truy cập “Nhịp sống làng hoa”. [Trang làng hoa](../../apps/web/src/features/village/village-page.tsx) lấy lịch hoa và ảnh nhật ký đã công bố từ `GET /api/home`, dùng chung dữ liệu với trang chủ. Các ảnh nhật ký được chọn theo công đoạn. Khi chưa có ảnh nhật ký phù hợp, trang dùng bộ ảnh minh họa có sẵn. Xem [luồng dữ liệu trang chủ](catalog.md) và [cách công bố nhật ký theo lô](traceability.md).

Để kiểm tra, mở `/lang-hoa` trên điện thoại, thử ba liên kết trong trang và đối chiếu ảnh nhật ký với dữ liệu trả về từ API trang chủ. Bản chụp `pub-village` có trong báo cáo `npm run ui:report -- --only pub-village`.

## Bố cục trang Làng (23/12/2026)

Trên [dòng thời gian](../../apps/web/src/features/village/village-page.tsx), số nguồn là liên kết có tên truy cập nêu nhà xuất bản và bài viết. Mở một nguồn để xem mục tương ứng ở cuối trang, rồi dùng liên kết quay lại đúng đoạn đã đọc. [Mã nguồn và điểm quay lại](../../apps/web/src/features/village/citations.ts) tách từng vị trí trích dẫn, kể cả khi một bài được dẫn nhiều lần.

[Chân trang](../../apps/web/src/components/chrome.tsx) chia đường dẫn theo nội dung. Cột **Đến Tây Tựu** có địa chỉ và chỉ đường. Dòng dưới giữ ghi công và **Nguồn ảnh & giấy phép**. Trên điện thoại, thử mở phần nguồn và quay lại đoạn trích bằng bàn phím.

Tiêu đề phần không còn nhãn nhỏ trang trí phía trên. Dòng thời gian bốn mốc nằm ngang ở màn từ 1000px, xếp dọc ở màn hẹp ([village.module.css](../../apps/web/src/features/village/village.module.css)); nguồn trích dẫn chia hai cột trên máy tính.
