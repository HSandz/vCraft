# Nhật ký sản xuất và QR

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: TRC-01, TRC-02. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Cho khách kiểm chứng câu chuyện và quá trình làm ra một sản phẩm thông qua các mốc thời gian, hình ảnh và QR.

## Người sử dụng và thao tác dự kiến

Hộ cập nhật quá trình sản xuất; Buyer và Tourist xem nhật ký hoặc quét QR trên sản phẩm.

## Luồng hoạt động dự kiến

Với đồ gốm, hộ ghi ngày nhào đất, vuốt, nung và ảnh thành phẩm. Khách quét QR mở trang đúng sản phẩm, trang lấy và trình bày toàn bộ quá trình từ ngày đầu tiên.

## Frontend cần giải thích khi triển khai

Hiển thị nhật ký theo thời gian với ảnh chứng minh và nội dung dễ đọc trên điện thoại. Có trải nghiệm xem/nhận QR của sản phẩm theo thiết kế; quét mã phải mở đúng trang truy xuất.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Lưu mốc thời gian/ảnh gắn sản phẩm và kiểm tra quyền cập nhật. Sinh QR có thể ở frontend hoặc backend theo đề, nhưng URL trong mã phải trỏ đúng sản phẩm và nội dung được lấy từ dữ liệu thực.

Sản phẩm, mốc sản xuất và ảnh; QR gắn từng sản phẩm. Quan hệ bổ sung với lô hoặc phần đơn hàng cần được chốt, không thay thế định danh sản phẩm.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Quét bằng thiết bị hoặc trình đọc QR thực khi triển khai; kiểm tra URL đúng, dữ liệu ảnh/mốc đầy đủ, sản phẩm không tồn tại và người không có quyền sửa nhật ký.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

Cách sinh QR, URL ổn định, thứ tự mốc, phạm vi hiển thị nhật ký và liên kết giữa sản phẩm/lô/đơn.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
