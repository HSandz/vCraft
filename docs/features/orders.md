# Điều phối đơn và tiến độ sản xuất

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: OVR-02, ORD-01; phối hợp QUO-02, QUO-03. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp BQL phân bổ một đơn lớn cho nhiều hộ cùng thực hiện và theo dõi đến giao hàng.

**Đặc tả nghiệp vụ:** [SRS mục 7.6](../srs.md#orders) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

BQL điều phối; các hộ thực hiện phần được phân bổ; Buyer theo dõi kết quả theo quyền được thiết kế.

## Luồng hoạt động dự kiến

Sau bước chấp nhận báo giá, BQL chia công việc cho nhiều hộ theo thiết kế đã xác nhận. Mỗi cập nhật được backend kiểm tra và lưu trước khi UI hiển thị tiến độ mới; trạng thái tổng đi tới In Production và Delivered theo đề.

## Frontend cần giải thích khi triển khai

Trình bày đơn tổng và các hộ/phần việc liên quan để người dùng hiểu ai làm phần nào. Khi có tiến độ nhiều hộ, UI phải thể hiện quan hệ giữa phần việc và đơn tổng theo quy tắc được chốt.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Quản lý phân bổ và cập nhật trạng thái; kiểm tra quyền, ràng buộc dữ liệu và cạnh tranh khi ghi. Không để các lần phân bổ đồng thời tạo dữ liệu mâu thuẫn; số lượng và cách tổng hợp trạng thái phải được thiết kế trước.

Đơn hàng tổng, các phần phân bổ gắn hộ và tiến độ; schema/chính sách giao từng phần chưa có.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra đơn có ít nhất hai hộ, cập nhật đúng quyền, phân bổ lặp/cạnh tranh và cách tổng hợp trạng thái. Chưa được khẳng định có test chạy hoặc màn hình tiến độ.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

SRS đã đề xuất phương án cho các điểm dưới đây tại mục 12 (QĐ-01, QĐ-03, QĐ-18); đó là đề xuất chờ nhóm xác nhận, chưa phải quyết định.

Ai được chia/sửa phần việc, số lượng/giá từng phần, chấp nhận nhiều báo giá và giao hàng từng phần.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
