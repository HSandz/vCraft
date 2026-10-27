# Quy ước viết tài liệu tính năng

## Người đọc và độ chi tiết

Viết cho người dùng cần biết thao tác, thành viên nhóm cần hiểu và bảo trì, và agent cần tiếp tục triển khai đúng. Mở đầu bằng mục đích và ví dụ cụ thể; sau đó giải thích cơ chế kỹ thuật. Giải thích thuật ngữ khi xuất hiện lần đầu. Giữ tên định danh code/API chính xác.

**Đủ chi tiết để lần theo một thao tác từ giao diện đến dữ liệu**, nhưng không chép lại code, kể từng thao tác sửa file hoặc viết lại kiến thức framework phổ thông. Chia đoạn và tiểu mục theo câu hỏi người đọc cần trả lời. Dùng mục lục khi trang dài hơn khoảng 100 dòng.

## Cập nhật sau mỗi tác vụ code

1. Đọc thay đổi thực tế và trang tính năng hiện có.
2. Cập nhật đúng phần hành vi, frontend, backend hoặc dữ liệu bị thay đổi. Sửa lỗi thì sửa mô tả quy tắc/lỗi tương ứng; refactor thì sửa phần tổ chức và trách nhiệm.
3. Nếu chỉ thay đổi một phía, giải thích phía đó và ảnh hưởng đến giao tiếp với phía còn lại. Không bịa phần backend cho một tác vụ thuần giao diện.
4. Nếu tác vụ ảnh hưởng nhiều tính năng, cập nhật từng trang liên quan. Tooling/hạ tầng dùng hướng dẫn phát triển hoặc kiến trúc.
5. Cập nhật trạng thái, kết quả kiểm tra và liên kết code. Cập nhật coverage khi điều kiện nghiệm thu thay đổi mức đáp ứng.
6. Khi tạo trang mới, thêm vào mục lục. Một tính năng có một trang chính; tách chủ đề phụ khi trang không còn dễ đọc.

## Nội dung cần giải thích

| Lớp nội dung | Điều người đọc cần hiểu |
| --- | --- |
| Mục đích và cách dùng | Ai làm gì, ở đâu, cần điều kiện gì, thấy kết quả gì |
| Frontend | Màn hình/thành phần chính, dữ liệu đầu vào, trạng thái UI, validation, request, cách cập nhật sau phản hồi |
| Backend | Endpoint thật, đầu vào/đầu ra, xác thực, quyền, validation, quy tắc, giao dịch và lỗi |
| Dữ liệu | Thực thể liên quan, quan hệ, dữ liệu nào được tạo/sửa, ràng buộc và nguồn trạng thái đáng tin cậy |
| Luồng đầu cuối | Thao tác → request → xử lý → lưu dữ liệu → response → giao diện; giải thích bằng một ví dụ |
| Lý do thiết kế | Vì sao chọn cách này, liên hệ yêu cầu nào, đánh đổi đáng biết |
| Cách kiểm tra | Lệnh hoặc thao tác thực tế, dữ liệu cần chuẩn bị, kết quả mong đợi và kết quả đã quan sát |
| Giới hạn | Phần chưa làm, chưa kiểm tra và phụ thuộc còn thiếu |

Giữ phần kỹ thuật sau hướng dẫn sử dụng để người chỉ cần thao tác có thể đọc phần đầu. Chọn mức chi tiết theo độ phức tạp; không bắt mọi mục đều dài như nhau.

## Ví dụ và sơ đồ

Với báo giá, ví dụ cần nói được: khách gửi yêu cầu; hộ nhận và chào giá; backend kiểm tra người thao tác và trạng thái; dữ liệu được cập nhật; frontend phản hồi ra sao khi thành công hoặc bị từ chối. Nếu chưa có API thật, ghi đây là luồng dự kiến, không tự đặt URL như đã tồn tại.

Dùng Mermaid khi quan hệ hoặc nhánh xử lý cần hình minh họa; dùng bảng cho quyền và trạng thái. Không thêm sơ đồ chỉ để trang trông đầy hơn. Request/response mẫu phải khớp code và không chứa dữ liệu nhạy cảm.

## Kiểm tra chất lượng trước khi bàn giao

- Thành viên mới có thể giải thích tính năng và tìm điểm bắt đầu trong code sau khi đọc.
- Người dùng biết cách thao tác và hiểu lỗi có thể tự khắc phục.
- Một thay đổi frontend hoặc backend có phần mô tả tương ứng; không chỉ có danh sách file.
- Liên kết đến vài file/thành phần chính; giải thích trách nhiệm và tương tác.
- Phần đã làm và dự kiến được tách rõ. Kết quả kiểm tra khác với hướng dẫn kiểm tra.
- Không tạo `docs/changes/YYYY-MM-DD-task.md` hoặc nhật ký dài cho mỗi tác vụ; dùng lịch sử Git cho lịch sử sửa đổi.

Khởi tạo trang từ [mẫu tính năng](templates/feature.md). Các mục không liên quan có thể bỏ, kèm lý do ngắn khi việc thiếu mục dễ gây hiểu nhầm.
