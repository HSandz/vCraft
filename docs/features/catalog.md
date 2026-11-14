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

Sản phẩm, phân loại, hộ và tài nguyên ảnh; một sản phẩm có nhiều lô và chỉ hiển thị công khai khi có lô đã công bố (QĐ-05). Nhật ký và QR được quản lý theo lô tại [traceability](traceability.md); các sản phẩm cùng lô dùng chung QR của lô. Ảnh lưu trên đĩa qua một giao diện lưu trữ, tên tệp do hệ thống sinh (KT-10 ở kiến trúc); chưa triển khai.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra nhiều ảnh, ảnh không hợp lệ, quyền sửa, lọc danh mục, trạng thái rỗng/lỗi và màn hình nhỏ. Quan sát payload ảnh và thời gian tải với dữ liệu lớn khi có ứng dụng.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Quyết định và điểm còn mở

Đã chốt tại mục 12 của SRS: một sản phẩm nhiều lô và sản phẩm chỉ hiển thị khi có lô đã công bố (QĐ-05); giới hạn và kích thước ảnh (QĐ-14). Đã chốt ở [kiến trúc](../architecture.md#quy-uoc): ảnh xử lý bằng sharp ở backend, sinh bản 480 px và 1.600 px, lưu trên đĩa qua một giao diện lưu trữ, không giữ tệp gốc (KT-10); CSS tự viết, không dùng bộ giao diện dựng sẵn.

Còn mở: nội dung bộ nhận diện (bảng màu, kiểu chữ, biểu trưng) do nhóm thiết kế; danh sách phân loại hoa theo thực tế Tây Tựu và nguồn ảnh demo có quyền sử dụng (QĐ-15, cần nhóm xác nhận, không chặn triển khai).

[Quotations](quotations.md) cần phân loại hoa và sản phẩm đang hiển thị để tìm nhà vườn phù hợp, nên hai thực thể này cần được thống nhất sớm dù màn hình quản lý làm sau.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
