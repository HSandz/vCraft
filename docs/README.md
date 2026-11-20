# Tài liệu vBloom

Repo đã có SRS 1.1, stack và khung môi trường chạy được; backend nghiệp vụ đã có; frontend nền và triển lãm công khai đã có, đang chờ duyệt nhận diện trước màn hình quản lý; mức đáp ứng và hạn chế còn lại ở [coverage](coverage.md). Đọc theo nhu cầu thay vì đọc toàn bộ trong mỗi tác vụ.

## Tìm đúng tài liệu

| Bạn cần biết | Đọc |
| --- | --- |
| Đề nói gì, ghi chú bổ sung gì | [Đề gốc](assignment/original.md), [ghi chú](assignment/notes.md) |
| Phải làm gì và nghiệm thu thế nào (danh mục mã yêu cầu) | [Yêu cầu](requirements.md) |
| Đặc tả chi tiết cho làng hoa Tây Tựu: vai trò, quyền, luồng, trạng thái, quy tắc, ngoại lệ, tiêu chí nghiệm thu; quyết định đã chốt, giả định nghiệp vụ và điểm cần xác nhận | [SRS](srs.md) |
| Chấm điểm và chứng minh kết quả | [Tiêu chí](grading.md), [mức hoàn thành](coverage.md) |
| Stack đã chọn, cách tổ chức và phân lớp, quy ước kỹ thuật (KT-…), điểm còn cần xác nhận | [Kiến trúc](architecture.md) |
| Cài đặt, chạy, kiểm tra và đóng góp; thứ tự triển khai, luồng làm đầu tiên và cách kiểm chứng | [Hướng dẫn phát triển](development.md) |
| Hiểu một chức năng từ màn hình đến dữ liệu | [Tài liệu theo tính năng](features/README.md) |
| Thiết kế lại giao diện và bộ ảnh AI (đã duyệt, đang triển khai) | [Kế hoạch thiết kế lại frontend](frontend-redesign.md) |
| Sửa trang chủ và trang lô sau checkpoint lát 3; các vòng sửa sau, vòng 5 đã hoàn tất TK-30…TK-35 và S-1…S-14 trên CSDL phát triển (chờ duyệt nạp production) | [Sửa sau checkpoint lát 3](frontend-redesign-fixes.md) |
| Vòng 6: đăng nhập, không gian theo vai trò và hoàn thiện triển lãm (kế hoạch, chờ duyệt) | [Kế hoạch vòng 6](frontend-workspaces.md) |
| Viết hoặc cập nhật docs | [Quy ước tài liệu](documentation.md), [mẫu tính năng](templates/feature.md) |
| Quy tắc dành cho agent | [AGENTS.md](../AGENTS.md) |

## Cách đọc trạng thái

- **Chưa triển khai**: chỉ có phạm vi/yêu cầu hoặc thiết kế dự kiến.
- **Đang làm**: đã có một phần code, chưa đủ điều kiện nghiệm thu.
- **Đã triển khai, chưa kiểm tra**: có code nhưng chưa có bằng chứng phù hợp.
- **Đã kiểm tra**: có kết quả, cách tái hiện và giới hạn cụ thể.

Các trang tính năng phải phân biệt phần hiện có với dự kiến. Không dùng ảnh chụp thay thế cho bảng yêu cầu, trạng thái hoặc tiêu chí cần tìm kiếm và chỉnh sửa.
