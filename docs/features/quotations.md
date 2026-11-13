# Yêu cầu báo giá và chào giá

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: BUY-02, QUO-01, QUO-02, QUO-03. Nội dung dưới là phạm vi/luồng dự kiến từ đề và định hướng kỹ thuật của repo; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp khách đặt yêu cầu mua sỉ và nhận báo giá/thời gian hoàn thành từ các hộ phù hợp hoặc hộ cụ thể.

**Đặc tả nghiệp vụ:** [SRS mục 7.5](../srs.md#quotations) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Buyer tạo/gửi yêu cầu và chấp nhận báo giá; Artisan nhận và chào giá. Bước phân bổ/sản xuất phối hợp với module orders.

## Luồng hoạt động dự kiến

Khách đặt 5.000 cành cúc trong một tháng (tương ứng ví dụ 5.000 chiếc cốc của đề); gửi yêu cầu; hộ chào giá và thời gian; khách chấp nhận. Cách chuyển từ báo giá được chọn sang nhiều phần việc phải khớp thiết kế điều phối đã chốt.

### Chuỗi trạng thái theo đề

| Thứ tự | Trạng thái | Ý nghĩa |
| --- | --- | --- |
| 1 | Draft Request | Bản nháp yêu cầu |
| 2 | Sent to Artisans | Đã gửi đến hộ |
| 3 | Artisans Bidding | Hộ đưa giá và thời gian |
| 4 | Buyer Accepted | Khách chấp nhận báo giá |
| 5 | In Production | Đang sản xuất |
| 6 | Delivered | Đã giao |

Đây là các trạng thái bắt buộc tổng thể. Chủ thể được chuyển trạng thái, điều kiện và cách tổng hợp nhiều hộ cần được chốt và ghi thành bảng quyền/điều kiện khi triển khai. Xem [điều phối đơn](orders.md).

## Frontend cần giải thích khi triển khai

Có form yêu cầu, danh sách yêu cầu/báo giá và thao tác theo vai trò/trạng thái. Khi gửi hoặc chấp nhận, UI chờ kết quả backend, hiển thị lỗi xung đột nếu có và đồng bộ dữ liệu sau thành công.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Kiểm tra người tạo, người nhận, dữ liệu và trạng thái hợp lệ. Phân phối yêu cầu chung tới hộ phù hợp hoặc gửi hộ chỉ định. Xử lý chào giá/chấp nhận và cập nhật cạnh tranh bằng giao dịch/khóa phù hợp; không mặc định chỉ một hộ có thể nhận toàn đơn.

Yêu cầu, hộ nhận, báo giá và liên kết đơn/phần phân bổ; quy tắc chọn một hoặc nhiều báo giá chưa được quyết định.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra thứ tự trạng thái, thiếu quyền, sai chủ sở hữu, chào giá sai yêu cầu, chấp nhận lặp và hai cập nhật cạnh tranh. Ghi dữ liệu chuẩn bị, request và kết quả thật sau khi có code.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Điểm cần chốt

SRS đã đề xuất phương án cho các điểm dưới đây tại mục 12 (QĐ-01, QĐ-02, QĐ-04, QĐ-07, QĐ-08); đó là đề xuất chờ nhóm xác nhận, chưa phải quyết định.

Tiêu chí hộ phù hợp, cách chấp nhận nhiều báo giá, chỉnh sửa yêu cầu sau gửi và quy tắc sinh đơn.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
