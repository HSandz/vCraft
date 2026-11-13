# Tài khoản và phân quyền

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: SEC-01. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Bảo đảm mỗi người chỉ thực hiện thao tác phù hợp với tài khoản và dữ liệu mình được phép quản lý.

**Đặc tả nghiệp vụ:** [SRS mục 7.1](../srs.md#auth) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Khách dùng các chức năng công khai theo quyết định thiết kế; Buyer gửi yêu cầu của mình; Artisan quản lý xưởng/báo giá được phép; Admin kiểm duyệt và điều phối.

## Luồng hoạt động dự kiến

Khi một hộ thử sửa sản phẩm của hộ khác, frontend có thể không hiển thị nút; backend vẫn phải từ chối request trực tiếp. Cơ chế trả lỗi và thông báo UI sẽ được ghi lại khi có code.

## Frontend cần giải thích khi triển khai

Hiển thị luồng đăng nhập/phiên và thông báo thiếu quyền phù hợp. UI điều chỉnh thao tác theo vai trò, nhưng việc ẩn nút chỉ hỗ trợ trải nghiệm, không thay thế kiểm tra backend.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Xác thực, quản lý phiên và kiểm tra quyền/chủ sở hữu trên mỗi endpoint liên quan. Chọn cách lưu thông tin xác thực, bảo vệ dữ liệu và kết thúc phiên sau khi chốt stack; không tự chọn JWT hoặc cookie như đã được quyết định.

Tài khoản, vai trò, trạng thái phê duyệt hộ và phiên là các khái niệm cần xem xét; chưa có bảng hoặc schema.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra chưa đăng nhập, phiên hợp lệ/hết hạn, sai vai trò và sai chủ sở hữu; không để thông tin nhạy cảm xuất hiện trong response/log.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

SRS đã đề xuất phương án cho các điểm dưới đây tại mục 12 (QĐ-10, QĐ-14); đó là đề xuất chờ nhóm xác nhận, chưa phải quyết định.

Cơ chế phiên, quyền xem công khai của khách, cách cấp tài khoản và chi tiết bảo vệ dữ liệu.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
