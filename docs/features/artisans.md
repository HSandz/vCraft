# Hồ sơ xưởng và kiểm duyệt hộ

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: ART-01, ADM-01. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp khách hiểu câu chuyện xưởng và giúp BQL bảo đảm tài khoản thuộc đúng hộ trong làng.

**Đặc tả nghiệp vụ:** [SRS mục 7.2](../srs.md#artisans) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Hộ cập nhật hồ sơ; Admin kiểm duyệt/cấp tài khoản; khách xem thông tin xưởng theo phạm vi được công bố.

## Luồng hoạt động dự kiến

Admin kiểm tra thông tin hộ rồi cấp quyền theo cơ chế đã chọn. Sau đó hộ cập nhật hồ sơ, backend lưu và trang xem xưởng lấy lại dữ liệu đã được phép công bố.

## Frontend cần giải thích khi triển khai

Có phần xem/chỉnh sửa lịch sử gia đình, ảnh xưởng và chứng nhận. Form cần phản hồi lỗi rõ ràng và phản ánh kết quả backend; giao diện kiểm duyệt dành cho Admin.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Lưu hồ sơ và dữ liệu ảnh/chứng nhận, kiểm tra người chỉnh sửa và quyền phê duyệt/cấp tài khoản. Liên kết hộ với sản phẩm và vị trí xưởng thay vì nhân đôi thông tin ở nhiều module.

Hộ/xưởng, tài khoản được cấp, ảnh và chứng nhận; trạng thái phê duyệt cụ thể chưa được chốt.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra lưu và đọc lại hồ sơ, dữ liệu thiếu/sai, hộ sửa hồ sơ khác và người thường thử phê duyệt tài khoản.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

SRS đã đề xuất phương án cho các điểm dưới đây tại mục 12 (QĐ-09, QĐ-13); đó là đề xuất chờ nhóm xác nhận, chưa phải quyết định.

Thông tin cần để kiểm duyệt, trạng thái duyệt, cách cấp tài khoản và tài liệu nào hiển thị công khai.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
