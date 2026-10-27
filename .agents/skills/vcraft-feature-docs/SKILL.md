---
name: vcraft-feature-docs
description: Viết hoặc cập nhật Markdown sau mỗi tác vụ code vCraft, gồm frontend, backend, bugfix, refactor, test và tooling. Giải thích chi tiết dễ hiểu cho người dùng, thành viên nhóm và agent về cách dùng, cách hoạt động và luồng dữ liệu, không viết nhật ký dài dòng.
---

# Giải thích và duy trì tài liệu vCraft

## Đọc đầu vào

Đọc diff/code thực tế, docs/README.md, docs/documentation.md và docs tính năng bị ảnh hưởng. Dùng docs/templates/feature.md để tạo hoặc mở rộng trang. Các đường dẫn docs/ được tính từ gốc repo. Mẫu và quy ước dùng chung là nguồn chi tiết; không sao chép chúng vào skill.

## Cập nhật nội dung

1. Xác định người đọc cần hiểu điều gì sau tác vụ. Mở đầu bằng mục đích, vai trò, điều kiện sử dụng, thao tác và kết quả nhìn thấy; giải thích thuật ngữ bằng ngôn ngữ thông thường.
2. Cập nhật trang docs/features/<feature>.md hiện có trước khi tạo file mới. Với nhiều tính năng, sửa từng trang liên quan. Với tooling/hạ tầng, dùng docs/development.md hoặc docs/architecture.md. Không tạo file nhật ký cho mỗi lần sửa code.
3. Giải thích frontend thực tế: màn hình/thành phần chính, điều hướng, form/state, validation, nguồn dữ liệu, request và các trạng thái UI; chỉ ra vì sao giao diện thay đổi sau phản hồi.
4. Giải thích backend thực tế: API/input/output, xác thực, quyền/chủ sở hữu, validation, nghiệp vụ và chuyển trạng thái, lớp truy cập dữ liệu, giao dịch/khóa nếu có, cách trả lỗi.
5. Nối hai phía bằng một ví dụ đầu cuối từ thao tác đến request, xử lý, lưu dữ liệu, response và UI. Nếu chỉ một phía thay đổi, tập trung giải thích phía đó và tác động đến hợp đồng với phía còn lại; không bịa triển khai ở phía chưa có.
6. Giải thích dữ liệu và lý do thiết kế: thực thể/quan hệ/ràng buộc quan trọng, nơi bảo đảm tính nhất quán, đánh đổi cần biết và yêu cầu liên quan. Liên kết một số file code chính, giải thích vai trò thay vì chỉ liệt kê đường dẫn.
7. Thêm cách sử dụng/kiểm tra có thể tái hiện. Tách kết quả đã chạy, kết quả mong đợi và phần chưa kiểm tra. Dùng request/response mẫu đúng code, không ghi thông tin nhạy cảm.
8. Ghi rõ trạng thái: dự kiến, đã triển khai hoặc đã kiểm tra. Với code chưa tồn tại, chỉ mô tả phạm vi/luồng dự kiến; không tự tạo URL, schema hay lệnh như đã có.
9. Dùng tiếng Việt rõ ràng, đoạn ngắn và cấu trúc theo tính năng. Chi tiết đủ để đọc và bảo trì; tránh chép code dài, giải thích kiến thức framework chung hoặc kể lịch sử thao tác. Dùng bảng cho quyền/trạng thái; Mermaid khi có nhánh/quan hệ cần hình minh họa.
10. Cập nhật mục lục khi thêm/đổi đường dẫn; cập nhật coverage khi mức đáp ứng yêu cầu thay đổi; chạy python scripts/check_repository.py.

## Tự kiểm tra trước bàn giao

- Người dùng có thể thao tác và biết kết quả/lỗi chính không?
- Thành viên mới có lần theo frontend → backend → dữ liệu và tìm điểm bắt đầu trong code không?
- Agent khác có tiếp tục công việc mà không đoán trạng thái, endpoint hoặc quyết định chưa chốt không?
- Docs có phản ánh đúng code hiện tại và có bằng chứng kiểm tra trung thực không?

Sửa phần giải thích tương ứng cho bugfix/refactor; không cần ép mọi tác vụ thành một bài viết mới. Bàn giao tên trang docs đã cập nhật và khoảng trống đáng biết.
