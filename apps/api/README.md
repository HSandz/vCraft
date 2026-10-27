# Backend vCraft

**Trạng thái: chưa triển khai, chưa chọn framework hoặc CSDL.** `src/modules/` là chỗ đặt module khi code; hiện chưa có API hoặc lệnh khởi động backend.

Chia module theo [kiến trúc](../../docs/architecture.md). Giữ entry point/API, nghiệp vụ và truy cập dữ liệu tách trách nhiệm; tên lớp/file cụ thể theo stack thực tế. Không tạo tầng trừu tượng chỉ để đủ mẫu thiết kế.

Backend chịu trách nhiệm xác thực, quyền và chủ sở hữu, validation, chuyển trạng thái, giao dịch, lưu dữ liệu và xử lý ảnh. Hỗ trợ một đơn cho nhiều hộ; không tin trạng thái/quyền do client gửi. API trả dữ liệu JSON theo hợp đồng được ghi lại khi triển khai.

Khi code, cập nhật [docs tính năng](../../docs/features/README.md): endpoint thật, dữ liệu vào/ra, quy tắc, lỗi, thực thể/ràng buộc và lý do thiết kế. Giải thích cách frontend gọi và phản hồi; áp dụng [quy ước docs](../../docs/documentation.md).

Sau khi chọn stack, bổ sung lệnh chạy, CSDL/migration/seed, cấu hình môi trường, kiểm thử và mẫu request thật.
