# Tài liệu vBloom

Repo có SRS 1.1, stack và khung môi trường chạy được; backend và giao diện công khai, khách mua, nhà vườn, BQL đã triển khai theo [vòng 6](frontend-workspaces.md); [vòng 9](frontend-workspaces.md#11-vòng-9-sửa-còn-sót-và-các-mục-còn-lại-của-srs) làm nốt phản ánh, gia hạn nhận chào giá, điểm chung của làng, điều phối lại và quên mật khẩu qua email. Mức đáp ứng và phần còn mở được ghi tại [coverage](coverage.md). Đọc theo nhu cầu thay vì đọc toàn bộ trong mỗi tác vụ.

Cập nhật 19/12/2026 (vòng cải thiện theo tiêu chí chấm): [an ninh](features/auth.md#giới-hạn-đăng-nhập-sai-qt-tk-06-rà-soát-bảo-mật-19122026) (G07), [thanh toán chuyển khoản SePay](features/payments.md#thanh-toán-qua-sepay), tách lớp dữ liệu frontend và lỗi theo trường (G05/G06), và độc lập CSDL (G09): mọi bảng có entity, service dùng repository/QueryBuilder, SQL thô chỉ ở migration/seed/lớp cách ly và có kiểm thử chặn tái phát; xem [kiến trúc mục 8](architecture.md#doi-he-quan-tri-csdl). Chưa chạy thử trên hệ quản trị thứ hai.

## Tìm đúng tài liệu

| Bạn cần biết | Đọc |
| --- | --- |
| Đề nói gì, ghi chú bổ sung gì | [Đề gốc](assignment/original.md), [ghi chú](assignment/notes.md) |
| Phải làm gì và nghiệm thu thế nào (danh mục mã yêu cầu) | [Yêu cầu](requirements.md) |
| Đặc tả chi tiết cho làng hoa Tây Tựu: vai trò, quyền, luồng, trạng thái, quy tắc, ngoại lệ, tiêu chí nghiệm thu; quyết định đã chốt, giả định nghiệp vụ và điểm cần xác nhận | [SRS](srs.md) |
| Đặc tả sản phẩm thương mại đầy đủ (v2.0, tiếng Anh): mở rộng từ SRS v1.1 với thanh toán/ký quỹ, giỏ hàng & hộp mẫu, logistics/PoD, đánh giá xác thực, nhắn tin, khiếu nại 3 bên, đặt lịch tham quan và vận hành production | [SRS Thương mại 2.0 (English)](srs-commercial.md) |
| Chấm điểm và chứng minh kết quả | [Tiêu chí](grading.md), [mức hoàn thành](coverage.md) |
| Stack đã chọn, cách tổ chức và phân lớp, quy ước kỹ thuật (KT-…), điểm còn cần xác nhận | [Kiến trúc](architecture.md) |
| Cài đặt, chạy, kiểm tra và đóng góp; thứ tự triển khai, luồng làm đầu tiên và cách kiểm chứng | [Hướng dẫn phát triển](development.md) |
| Hiểu một chức năng từ màn hình đến dữ liệu | [Tài liệu theo tính năng](features/README.md) |
| Rà soát giao diện, chuyển động, kiểm tra trên điện thoại và máy tính theo vai trò | [Đánh giá thiết kế vBloom](ui-design-review.md) |
| Thiết kế lại giao diện và bộ ảnh AI (đã duyệt, đang triển khai) | [Kế hoạch thiết kế lại frontend](frontend-redesign.md) |
| Sửa trang chủ/lô sau checkpoint lát 3; vòng 5 hoàn tất TK-30…TK-35/S-1…S-14; vòng 6 triển khai đủ Part A/B/C (nạp production chờ duyệt) | [Sửa sau checkpoint lát 3](frontend-redesign-fixes.md), [kế hoạch vòng 6](frontend-workspaces.md) |
| Vòng 6: đăng nhập, không gian theo vai trò và hoàn thiện triển lãm (đã duyệt) | [Kế hoạch vòng 6](frontend-workspaces.md) |
| Kế hoạch nâng cấp giao diện theo bản sắc làng hoa cho mọi vai trò (đề xuất 02/12/2026, chưa duyệt; gồm bộ ảnh tạo thêm) | [Kế hoạch bản sắc làng hoa](ui-identity-plan.md), [prompt cho agent](ui-identity-prompts.md) |
| Tài khoản thành viên chung, mở nhà vườn như mở shop (QĐ-10, QĐ-22; đã triển khai trên `main`) | [Kế hoạch 003](../plans/003-unified-accounts.md), [tài khoản](features/auth.md), [nhà vườn](features/artisans.md), [không gian làm việc](features/workspace.md) |
| Rà soát UI/UX toàn trang theo vai trò (2026-11-28, tiếng Anh) và báo cáo ảnh `npm run ui:report` | [Rà soát UI/UX](ui-ux-review.md) |
| Kiểm tra chi tiết UI/UX mọi trang và luồng (20/12/2026, tiếng Anh): toast, header, khu làm việc, thanh toán, lỗi luồng giỏ/thanh toán, thư viện đề xuất | [Kiểm tra UI/UX 20/12](ui-ux-audit-2026-12-20.md) |
| Viết hoặc cập nhật docs | [Quy ước tài liệu](documentation.md), [mẫu tính năng](templates/feature.md) |
| Quy tắc dành cho agent | [AGENTS.md](../AGENTS.md) |

## Cách đọc trạng thái

- **Chưa triển khai**: chỉ có phạm vi/yêu cầu hoặc thiết kế dự kiến.
- **Đang làm**: đã có một phần code, chưa đủ điều kiện nghiệm thu.
- **Đã triển khai, chưa kiểm tra**: có code nhưng chưa có bằng chứng phù hợp.
- **Đã kiểm tra**: có kết quả, cách tái hiện và giới hạn cụ thể.

Các trang tính năng phải phân biệt phần hiện có với dự kiến. Không dùng ảnh chụp thay thế cho bảng yêu cầu, trạng thái hoặc tiêu chí cần tìm kiếm và chỉnh sửa.
