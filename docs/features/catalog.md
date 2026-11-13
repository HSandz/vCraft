# Danh mục và sản phẩm

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: OVR-01, ART-02, BUY-01, UI-01, UI-02, MED-01. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Tạo showroom số tập trung hình ảnh để khách tìm sản phẩm theo hộ hoặc phân loại và xem thông tin sản phẩm.

**Đặc tả nghiệp vụ:** [SRS mục 7.3 (danh mục), 7.9 (ảnh) và 8.1 (giao diện)](../srs.md#catalog) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Khách mở danh mục và xem sản phẩm; hộ đăng sản phẩm, giá và ảnh trong phạm vi của mình.

## Luồng hoạt động dự kiến

Hộ đăng sản phẩm kèm nhiều ảnh; backend xác thực và xử lý ảnh rồi lưu dữ liệu. Khách lọc danh mục theo hộ hoặc loại, mở sản phẩm rồi xem câu chuyện và truy xuất nhật ký của lô tương ứng. Khi có nhiều lô, cách hiển thị/chọn lô cần được thiết kế rõ để không lấy nhầm dữ liệu.

## Frontend cần giải thích khi triển khai

Có danh mục theo hộ/phân loại và trang chi tiết, giao diện responsive mang bản sắc làng nghề. Form tải nhiều ảnh hiển thị tiến trình/kết quả/lỗi phù hợp; dữ liệu lấy từ API và cập nhật phần UI cần thiết.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Lưu sản phẩm, giá, phân loại và liên kết hộ; kiểm tra quyền đăng/sửa. Nhận nhiều ảnh, kiểm tra đầu vào và tối ưu/resize ảnh tại backend để danh sách lớn không bị tải chậm.

Sản phẩm, phân loại, hộ và tài nguyên ảnh; quan hệ với lô sản xuất cần được thiết kế. Nhật ký và QR được quản lý theo lô tại [traceability](traceability.md); các sản phẩm cùng lô dùng chung QR của lô. Cách lưu file và đường dẫn ảnh chưa được chọn.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra nhiều ảnh, ảnh không hợp lệ, quyền sửa, lọc danh mục, trạng thái rỗng/lỗi và màn hình nhỏ. Quan sát payload ảnh và thời gian tải với dữ liệu lớn khi có ứng dụng.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

SRS đã đề xuất phương án cho các điểm dưới đây tại mục 12 (QĐ-05, QĐ-14, QĐ-15); đó là đề xuất chờ nhóm xác nhận, chưa phải quyết định.

Thiết kế nhận diện, cấu trúc phân loại, giới hạn/định dạng ảnh, nơi lưu ảnh và cách tối ưu danh sách theo stack.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
