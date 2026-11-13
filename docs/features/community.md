# Tin tức cộng đồng

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: ADM-02. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp BQL công bố thông tin chung của làng nghề như giá nguyên liệu, lịch cúp điện và chính sách hỗ trợ.

**Đặc tả nghiệp vụ:** [SRS mục 7.8](../srs.md#community) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Admin quản lý tin cộng đồng; đối tượng được xem tin và phạm vi công khai cần chốt theo thiết kế.

## Luồng hoạt động dự kiến

Admin đăng thông báo cúp điện; backend kiểm tra quyền và lưu nội dung. Người được phép xem mở danh sách, chọn tin và đọc thông tin đã lưu.

## Frontend cần giải thích khi triển khai

Hiển thị danh sách/chi tiết tin và giao diện quản lý cho Admin. Có phản hồi dữ liệu rỗng, lỗi nhập và kết quả lưu; nội dung dài phải dễ đọc trên màn hình nhỏ.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Lưu và cung cấp nội dung tin; kiểm tra quyền quản lý và dữ liệu đầu vào. Cách soạn/thể hiện nội dung phải xử lý an toàn theo stack, không tin nội dung HTML tùy ý.

Tin cộng đồng, người quản lý và thông tin thời gian phù hợp; schema, quy trình xuất bản và phạm vi hiển thị chưa được chọn.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra người thường không quản lý được tin, dữ liệu nhập sai, lưu/đọc lại đúng và thể hiện nội dung an toàn.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

SRS đã đề xuất phương án cho các điểm dưới đây tại mục 12 (QĐ-12); đó là đề xuất chờ nhóm xác nhận, chưa phải quyết định.

Nhóm người xem, dạng nội dung, vòng đời xuất bản và có cần phân loại tin hay không.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
