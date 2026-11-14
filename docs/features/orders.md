# Điều phối đơn và tiến độ sản xuất

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: OVR-02, ORD-01; phối hợp QUO-02, QUO-03. Nội dung dưới là phạm vi và thiết kế đã chốt; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp BQL phân bổ một đơn lớn cho nhiều nhà vườn cùng thực hiện và theo dõi đến giao hàng.

**Đặc tả nghiệp vụ:** [SRS mục 7.6](../srs.md#orders) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

BQL lập và gửi phương án cung ứng cho những yêu cầu khách mua đã nhờ điều phối, theo dõi mọi đơn, hủy đơn khi cần. Khách mua chấp nhận hoặc từ chối phương án và theo dõi mọi phần của đơn. Mỗi nhà vườn bắt đầu, cập nhật tiến độ và ghi nhận giao phần của mình; không thấy giá và số lượng của nhà vườn khác.

## Luồng hoạt động dự kiến

Tiếp ví dụ 5.000 cành cúc ở [quotations](quotations.md): sau khi khách nhờ điều phối, BQL lập phương án chia A 2.000, B 2.500, C 500 cành từ ba chào giá và gửi cho khách. Khách thấy từng dòng và tổng tiền rồi chấp nhận; hệ thống tạo một đơn hàng với ba phần phân bổ. Khi nhà vườn đầu tiên bắt đầu, đơn sang In Production. Mỗi nhà vườn giao phần của mình độc lập và ghi nhận ngày giao cùng số lượng thực giao một lần. Khi mọi phần chưa bị hủy đã giao, đơn sang Delivered.

Nếu một nhà vườn không giao được sau khi nhà vườn khác đã giao, BQL hủy riêng phần đó kèm lý do; đơn vẫn kết thúc được và hiển thị số lượng thiếu. Quy tắc này ở mức Nên (QT-PB-20).

## Frontend cần giải thích khi triển khai

Trình bày đơn tổng và các phần phân bổ để người dùng hiểu ai làm phần nào: số phần đã giao trên tổng số phần, số lượng thực giao trên số lượng đặt, nhãn Trễ hạn, phần bị hủy. Màn hình của nhà vườn chỉ có phần của chính nhà vườn đó. BQL có danh sách “Yêu cầu cần điều phối” và màn hình lập phương án với gợi ý chia ban đầu.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Quản lý phương án, phần phân bổ và cập nhật trạng thái; kiểm tra quyền, ràng buộc dữ liệu và cạnh tranh khi ghi.

Thiết kế đã chốt ở KT-07 của [kiến trúc](../architecture.md#quy-uoc), chưa triển khai:

- Phương án, đơn hàng và phần phân bổ thuộc cùng cụm với yêu cầu báo giá. Mọi lệnh ghi khóa dòng yêu cầu trước, nên gửi phương án, chấp nhận, bắt đầu, ghi nhận giao và hủy trên cùng một yêu cầu chạy lần lượt.
- Phương án có số phiên bản. Khách chấp nhận đúng phiên bản đã xem; phương án vừa bị BQL thay thì lệnh chấp nhận bị từ chối kèm phương án mới.
- Chấp nhận phương án tạo đơn hàng và mọi phần phân bổ trong một giao dịch. Lỗi giữa chừng thì không có gì được ghi.
- Trạng thái luồng sau khi chấp nhận được tính lại từ các phần chưa bị hủy mỗi khi một phần đổi trạng thái (QT-PB-11). Nhãn Trễ hạn được tính khi đọc, không lưu.

Thực thể cần có: phương án và các dòng phương án, đơn hàng, phần phân bổ, liên kết tùy chọn tới lô hoa. Chưa có bảng hoặc schema.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra đơn có ít nhất hai nhà vườn, cập nhật đúng quyền, thao tác lặp và cạnh tranh (TC-03, TC-08, TC-09, TC-10 của SRS), cách tổng hợp trạng thái và bất biến số lượng. Chưa có test chạy hoặc màn hình tiến độ.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Quyết định và điểm còn mở

Đã chốt tại mục 12 của SRS: điều kiện BQL lập phương án (QĐ-20); không làm điều phối lại ở phiên bản đầu (QĐ-18).

Giả định nghiệp vụ, đổi sau sẽ phải sửa mô hình dữ liệu: BQL lập phương án rồi khách chấp nhận (QĐ-01); đơn sang In Production khi phần đầu tiên bắt đầu và Delivered khi nhà vườn ghi nhận giao hết, không cần khách xác nhận (QĐ-03); hủy riêng phần không giao được (QĐ-21); không có thanh toán hay đặt cọc (QĐ-17).

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
