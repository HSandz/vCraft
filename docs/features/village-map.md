# Bản đồ làng nghề

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: MAP-01, MAP-02. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp khách tìm xưởng và biết xưởng nào mở cửa cho tham quan hoặc trải nghiệm.

**Đặc tả nghiệp vụ:** [SRS mục 7.7](../srs.md#village-map) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Buyer/Tourist mở bản đồ và chọn ghim để xem tóm tắt hộ/xưởng.

## Luồng hoạt động dự kiến

Khách mở bản đồ, frontend lấy dữ liệu các xưởng và tạo ghim. Chọn ghim sẽ thấy thông tin hộ và khả năng tham quan tại thời điểm được hiển thị.

## Frontend cần giải thích khi triển khai

Tích hợp Google Maps API hoặc Leaflet/thư viện phù hợp; hiển thị ghim theo tọa độ, popup tóm tắt và thông tin mở cửa. Xử lý lỗi tải bản đồ, thiếu vị trí hoặc chưa có xưởng.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Cung cấp dữ liệu vị trí và thông tin được phép công bố; kiểm tra tính hợp lệ của tọa độ khi có thao tác cập nhật. Phương thức cập nhật trạng thái mở cửa chưa được quyết định.

Hộ/xưởng, latitude, longitude và thông tin mở cửa; tránh lưu thông tin hồ sơ trùng với module artisans.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra tọa độ/ghim đúng, popup đúng hộ, hiển thị mở cửa, màn hình nhỏ và lỗi dịch vụ bản đồ. Dữ liệu tọa độ demo phải được đánh dấu.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

SRS đã đề xuất phương án cho các điểm dưới đây tại mục 12 (QĐ-11, QĐ-15); đó là đề xuất chờ nhóm xác nhận, chưa phải quyết định.

Nhà cung cấp bản đồ, cách quản lý key nếu cần, vị trí demo và cập nhật mở cửa thủ công/theo lịch.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
