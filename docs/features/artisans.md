# Hồ sơ nhà vườn và kiểm duyệt hộ

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: ART-01, ADM-01. Phần đăng ký và kiểm duyệt của tính năng này, cùng với [auth](auth.md), là luồng được làm đầu tiên; phạm vi và cách kiểm chứng nằm ở [hướng dẫn phát triển](../development.md#luong-dau-tien). Nội dung dưới là phạm vi và thiết kế đã chốt; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp khách hiểu câu chuyện của nhà vườn và giúp BQL bảo đảm tài khoản thuộc đúng hộ trong làng.

**Đặc tả nghiệp vụ:** [SRS mục 7.2](../srs.md#artisans) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Hộ trồng hoa đăng ký và theo dõi hồ sơ; BQL duyệt, từ chối, tạm khóa; nhà vườn đã được duyệt cập nhật phần công khai của hồ sơ; khách xem trang nhà vườn.

Một hồ sơ nhà vườn gồm hai phần. *Phần đăng ký* (thông tin chủ hộ, tên và địa chỉ vườn, loại hoa chính, một đến năm ảnh minh chứng) là thứ BQL duyệt, và là phần duy nhất hộ sửa được trước khi được duyệt. *Phần công khai* (câu chuyện, ảnh vườn, chứng nhận, vị trí, thông tin tham quan) chỉ sửa được khi tài khoản Hoạt động.

## Luồng hoạt động dự kiến

Hộ nộp form đăng ký kèm ảnh minh chứng; tài khoản được tạo ở trạng thái Chờ duyệt. BQL mở danh sách chờ, xem hồ sơ và minh chứng, rồi duyệt hoặc từ chối kèm lý do. Hộ bị từ chối đăng nhập, đọc lý do, sửa và nộp lại. Sau khi được duyệt, nhà vườn hoàn thiện phần công khai; khi đủ trường bắt buộc, hồ sơ xuất hiện ở danh sách nhà vườn và bản đồ.

## Frontend cần giải thích khi triển khai

Form đăng ký nhà vườn có chọn nhiều ảnh minh chứng và báo lỗi theo trường. Tài khoản chưa được duyệt thấy một trang trạng thái hồ sơ thay cho khu quản lý nhà vườn. BQL có danh sách chờ duyệt và màn hình xem hồ sơ; khi nhận lỗi xung đột, màn hình tải lại hồ sơ mới nhất và báo cho BQL biết hồ sơ đã thay đổi hoặc đã được xử lý. Phần xem và sửa câu chuyện, ảnh vườn, chứng nhận thuộc lát cắt sau.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Thiết kế đã chốt, chưa triển khai:

- **Đăng ký là một yêu cầu duy nhất** gồm thông tin tài khoản, phần đăng ký và các ảnh minh chứng, được ghi trong một giao dịch. Một ảnh không hợp lệ làm cả yêu cầu bị từ chối và chỉ rõ tệp lỗi, nên không tồn tại tài khoản Chờ duyệt thiếu minh chứng. Cách này khác trình tải ảnh chung, vốn báo kết quả theo từng ảnh.
- **Ảnh minh chứng là ảnh riêng tư**: chỉ BQL và chính hộ đọc được, qua endpoint có kiểm tra quyền (KT-10 ở [kiến trúc](../architecture.md#quy-uoc)).
- **Quyết định của BQL** khóa dòng hồ sơ và so số phiên bản hồ sơ BQL đã xem (KT-07). Hai BQL cùng quyết định, hoặc hộ vừa sửa hồ sơ, thì quyết định đến sau nhận lỗi xung đột kèm dữ liệu hiện tại (QT-HS-04).
- **Trạng thái tài khoản** đổi qua bảng chuyển tiếp: Chờ duyệt, Bị từ chối, Hoạt động, Tạm khóa (KT-06). Tạm khóa xóa mọi phiên của tài khoản.

Hồ sơ liên kết với tài khoản, sản phẩm và vị trí vườn thay vì nhân đôi thông tin ở nhiều module. Chưa có bảng hoặc schema.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra lưu và đọc lại hồ sơ, dữ liệu thiếu/sai, hộ sửa hồ sơ khác, người thường thử phê duyệt tài khoản, hai BQL quyết định cùng lúc và quyền đọc ảnh minh chứng. Danh sách kiểm thử của luồng đầu tiên, gắn với mã NT-ADM-01-…, nằm ở [hướng dẫn phát triển](../development.md#luong-dau-tien).

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Quyết định và điểm còn mở

Đã chốt tại mục 12 của SRS: hộ tự nộp hồ sơ kèm ảnh minh chứng và BQL duyệt (QĐ-09); quyền trước khi được duyệt và cách chia hồ sơ thành hai phần (QĐ-22); hệ quả khi tạm khóa, BQL không ẩn riêng từng hồ sơ hay sản phẩm (QĐ-13).

Còn mở: không có điểm nào chặn triển khai.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
