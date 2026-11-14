---
name: vcraft-delivery
description: Triển khai, sửa lỗi, refactor và kiểm tra code vCraft theo đề bài và tiêu chí chấm điểm. Dùng cho mọi tác vụ thay đổi frontend, backend, dữ liệu, kiểm thử hoặc tooling trong repo.
---

# Triển khai vCraft

## Đầu vào và định tuyến

Đọc AGENTS.md ở gốc repo và docs/README.md. Xác định phạm vi, mã yêu cầu trong docs/requirements.md, tiêu chí tương ứng trong docs/grading.md và trang docs/features liên quan. Với tooling, dùng docs/development.md. Xem docs/architecture.md khi thay đổi ranh giới hoặc cần quyết định nghiệp vụ. Không đọc lại toàn bộ nguồn cho một chỉnh sửa nhỏ; đối chiếu đề gốc khi có mâu thuẫn.

## Thực hiện

1. Đọc code và cấu hình thực tế; xác định hành vi trước/sau và cách kiểm tra. Stack và quy ước kỹ thuật ghi ở docs/architecture.md; trước khi có khung ứng dụng thì chưa có lệnh hay endpoint thật, không tự đặt tên như đã tồn tại.
2. Triển khai đúng lớp bị ảnh hưởng: UI, request/API, nghiệp vụ, dữ liệu. Dùng mock chỉ khi phù hợp phạm vi và ghi rõ; không coi UI mock là hoàn thành backend.
3. Kiểm tra quyền, chủ sở hữu, dữ liệu và trạng thái tại backend cho thao tác ghi. Giải thích lỗi để frontend có thể phản hồi phù hợp.
4. Với báo giá/đơn hàng, giữ luồng sáu trạng thái và khả năng nhiều hộ cùng làm. Chốt các điểm chưa rõ trước khi thay đổi hợp đồng; chọn cơ chế giao dịch/khóa theo stack và kiểm tra thao tác lặp/cạnh tranh ở nơi cần thiết.
5. Với truy xuất, dùng lô sản phẩm làm đơn vị nhật ký và QR; kiểm tra các sản phẩm cùng lô dùng chung QR, quét mở đúng nội dung của lô và không lẫn dữ liệu lô khác. Không dùng cách hiểu QR riêng từng sản phẩm từ ghi chú cũ. Với UI, kiểm tra responsive, hình ảnh/nhận diện phù hợp nghề nhóm chọn và trạng thái tải/rỗng/lỗi/thành công liên quan. Với ảnh, kiểm tra upload nhiều ảnh và tối ưu backend.
6. Đối chiếu các tiêu chí bị ảnh hưởng: API JSON và cập nhật một phần giao diện; tách UI/nghiệp vụ; nhập liệu; xác thực/phiên/quyền; URL; lớp truy cập CSDL. Không tự đánh dấu cả chín tiêu chí đạt chỉ từ một tác vụ.
7. Chạy kiểm tra có ý nghĩa và các lệnh thực trong manifest/docs. Kiểm tra luồng thành công cùng lỗi/quyền/trạng thái quan trọng. Không thêm test chỉ lặp lại code hoặc bịa kết quả chưa chạy.
8. Đọc và áp dụng ../vcraft-feature-docs/SKILL.md. Cập nhật docs ngay trong cùng tác vụ, đủ cho người dùng, thành viên nhóm và agent hiểu frontend/backend và luồng dữ liệu.
9. Cập nhật docs/coverage.md nếu mức hoàn thành yêu cầu thay đổi. Ghi bằng chứng thật và khoảng trống còn lại.
10. Chạy python scripts/check_repository.py; khi sửa công cụ kiểm tra, chạy thêm python -m unittest discover -s scripts/tests -v.

## Bàn giao

Báo ngắn hành vi thay đổi, kiểm tra đã chạy/kết quả, docs đã cập nhật và giới hạn. Chỉ kết luận hoàn thành phạm vi đã kiểm chứng; nêu rõ môi trường hoặc phụ thuộc còn thiếu. Không tự sửa đề, giảm tiêu chí hay mở rộng nghiệp vụ để hoàn thành tác vụ dễ hơn.

Các đường dẫn docs/ và AGENTS.md trong skill được tính từ gốc repo.
