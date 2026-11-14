# Tin tức cộng đồng

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: ADM-02. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp BQL công bố thông tin chung của làng nghề như giá nguyên liệu, lịch cúp điện và chính sách hỗ trợ.

**Đặc tả nghiệp vụ:** [SRS mục 7.8](../srs.md#community) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

BQL quản lý tin cộng đồng. Tin phạm vi Nội bộ dành cho nhà vườn Hoạt động và BQL; tin phạm vi Công khai ai cũng xem được.

## Luồng hoạt động dự kiến

Admin đăng thông báo cúp điện; backend kiểm tra quyền và lưu nội dung. Người được phép xem mở danh sách, chọn tin và đọc thông tin đã lưu.

## Frontend cần giải thích khi triển khai

Hiển thị danh sách/chi tiết tin và giao diện quản lý cho Admin. Có phản hồi dữ liệu rỗng, lỗi nhập và kết quả lưu; nội dung dài phải dễ đọc trên màn hình nhỏ.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Lưu và cung cấp nội dung tin; kiểm tra quyền quản lý và dữ liệu đầu vào. Cách soạn/thể hiện nội dung phải xử lý an toàn theo stack, không tin nội dung HTML tùy ý.

Tin cộng đồng có chuyên mục, phạm vi xem, thời gian áp dụng và trạng thái Nháp, Đã đăng, Đã gỡ theo SRS mục 7.8; chưa có schema.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra người thường không quản lý được tin, dữ liệu nhập sai, lưu/đọc lại đúng và thể hiện nội dung an toàn.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Quyết định và điểm còn mở

Đã chốt tại mục 12 của SRS: mỗi tin có phạm vi Nội bộ làng nghề hoặc Công khai (QĐ-12); tin nội bộ chỉ nhà vườn Hoạt động và BQL xem, nhà vườn chưa được duyệt không xem được (QĐ-22). Chuyên mục, trạng thái Nháp, Đã đăng, Đã gỡ và quy tắc hiển thị nằm ở SRS mục 7.8.

Còn mở: cách soạn và lưu nội dung có định dạng để hiển thị an toàn (QT-TT-04) được chọn khi làm tính năng và ghi vào trang này.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
