# Tên tính năng

> Mẫu cấu trúc, không phải mô tả một tính năng đã triển khai. Thay hướng dẫn trong ngoặc bằng nội dung thực; bỏ mục không liên quan. Viết tiếng Việt cho cả người đọc và agent.

## Trạng thái và phạm vi

(Mã yêu cầu; phần đã có; phần chỉ mới thiết kế; liên kết đến tài liệu liên quan.)

## Mục đích và cách sử dụng

(Giải thích bằng ví dụ: ai sử dụng, cần điều kiện gì, thao tác trên màn hình nào, kết quả nhìn thấy. Nêu lỗi mà người dùng có thể gặp và cách xử lý.)

## Luồng hoạt động đầu cuối

(Lần theo một tình huống thực: người dùng → frontend → API → xử lý nghiệp vụ → dữ liệu → phản hồi → cập nhật UI. Giải thích vai trò từng bước và nhánh lỗi quan trọng. Có thể thêm Mermaid nếu cần.)

## Frontend

### Màn hình và thành phần chính

(Liên kết code thực, vai trò của các thành phần, điều hướng và responsive.)

### Dữ liệu và tương tác

(Dữ liệu lấy từ đâu, form/state, khi nào gửi request, loading/rỗng/lỗi/thành công, validation phía client và cách UI đồng bộ sau thao tác.)

## Backend

### API và quyền

(Endpoint thực, phương thức, input/output, xác thực và quyền/chủ sở hữu. Có thể dùng bảng ngắn. Ví dụ request/response phải khớp code.)

### Xử lý nghiệp vụ

(Luồng xử lý từ entry point đến service và lớp truy cập dữ liệu; validation, chuyển trạng thái, giao dịch/khóa nếu có; lỗi và cách trả về. Giải thích lý do, không chỉ kể tên hàm.)

## Dữ liệu và ràng buộc

(Thực thể, quan hệ, trường quan trọng, dữ liệu tạo/sửa, ràng buộc toàn vẹn; điều gì được bảo đảm ở backend/CSDL.)

## Quyết định thiết kế

(Lý do chọn cách triển khai, yêu cầu liên quan, đánh đổi hoặc giới hạn cần biết. Dẫn đến kiến trúc nếu đã giải thích ở đó.)

## Cách kiểm tra và kết quả

(Điều kiện chuẩn bị, lệnh hoặc thao tác, kết quả mong đợi. Tách kết quả đã chạy và phần chưa kiểm tra; liên kết test. Kiểm tra lỗi/quyền/trạng thái quan trọng.)

## Hạn chế và phần tiếp theo

(Chỉ ghi khoảng trống thực tế hoặc quyết định còn chờ; không tự mở rộng phạm vi bài tập.)
