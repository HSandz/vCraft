# Tài khoản và phân quyền

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: SEC-01. Tính năng này cùng phần kiểm duyệt của [artisans](artisans.md) là luồng được làm đầu tiên; phạm vi và cách kiểm chứng nằm ở [hướng dẫn phát triển](../development.md#luong-dau-tien). Nội dung dưới là phạm vi và thiết kế đã chốt; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Bảo đảm mỗi người chỉ thực hiện thao tác phù hợp với tài khoản và dữ liệu mình được phép quản lý.

**Đặc tả nghiệp vụ:** [SRS mục 7.1](../srs.md#auth) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Khách tham quan xem các trang công khai mà không cần tài khoản. Khách mua tự đăng ký và dùng được ngay. Nhà vườn đăng ký rồi chờ BQL duyệt. BQL dùng tài khoản được tạo sẵn khi khởi tạo dữ liệu.

Tài khoản nhà vườn chưa được duyệt vẫn đăng nhập được, nhưng chỉ để xem trạng thái hồ sơ, đọc lý do từ chối và sửa phần đăng ký. Mọi chức năng nhà vườn khác bị backend từ chối cho đến khi tài khoản Hoạt động; bảng quyền theo trạng thái nằm ở SRS mục 7.1.

## Luồng hoạt động dự kiến

Khi một hộ thử sửa sản phẩm của hộ khác, frontend có thể không hiển thị nút; backend vẫn phải từ chối yêu cầu gửi trực tiếp. Tương tự, khi một hộ đang Chờ duyệt gọi thẳng thao tác tạo sản phẩm, backend trả lỗi “không đủ quyền” dù giao diện không có lối vào. Ngay sau khi BQL duyệt, cùng phiên đăng nhập đó dùng được chức năng nhà vườn mà không cần đăng nhập lại, vì backend đọc trạng thái tài khoản ở mỗi yêu cầu.

## Frontend cần giải thích khi triển khai

Hiển thị luồng đăng ký, đăng nhập và thông báo thiếu quyền phù hợp. Giao diện điều chỉnh thao tác theo vai trò và trạng thái tài khoản, nhưng việc ẩn nút chỉ hỗ trợ trải nghiệm, không thay thế kiểm tra backend. Khi nhận lỗi “chưa đăng nhập”, lớp gọi API dùng chung chuyển người dùng tới trang đăng nhập và đưa họ về trang đang làm sau khi đăng nhập.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Thiết kế đã chốt ở [kiến trúc](../architecture.md#quy-uoc), chưa triển khai:

- **Phiên (KT-03)**: phiên lưu ở máy chủ, mã phiên nằm trong cookie HttpOnly, CSDL chỉ giữ giá trị băm của mã phiên. Phiên hết hạn sau 24 giờ không hoạt động và bị xóa khi đăng xuất, khi tài khoản bị tạm khóa hoặc đổi mật khẩu. Không dùng JWT, vì SRS yêu cầu thu hồi phiên có hiệu lực ngay.
- **Mật khẩu**: băm bằng argon2id; không xuất hiện trong phản hồi, log hay dữ liệu demo.
- **Phân quyền (KT-04)**: mọi endpoint mặc định yêu cầu đăng nhập; endpoint của nhà vườn mặc định yêu cầu tài khoản Hoạt động. Vai trò và trạng thái tài khoản kiểm tra ở guard; chủ sở hữu và trạng thái đối tượng kiểm tra trong service.
- **Lỗi (KT-02)**: 401 khi chưa đăng nhập, 403 khi không đủ quyền, theo một hình dạng lỗi chung.

Tài khoản, vai trò, trạng thái tài khoản và phiên là các thực thể cần có; chưa có bảng hoặc schema.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra chưa đăng nhập, phiên hợp lệ/hết hạn, sai vai trò, sai chủ sở hữu và tài khoản nhà vườn chưa được duyệt; không để thông tin nhạy cảm xuất hiện trong response/log. Danh sách kiểm thử của luồng đầu tiên, gắn với mã NT-SEC-01-…, nằm ở [hướng dẫn phát triển](../development.md#luong-dau-tien).

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Quyết định và điểm còn mở

Đã chốt tại mục 12 của SRS: khách tham quan không cần tài khoản, khách mua tự đăng ký và đăng nhập bằng email (QĐ-10); quyền của nhà vườn trước khi được duyệt (QĐ-22); các ngưỡng mật khẩu và thời hạn phiên (QĐ-14). Cơ chế phiên và phân quyền đã chốt ở kiến trúc.

Còn mở: buổi demo có chạy trên HTTPS hay không (QT-TK-09), phụ thuộc môi trường demo mà nhóm chưa xác nhận.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
