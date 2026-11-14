# Yêu cầu báo giá và chào giá

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: BUY-02, QUO-01, QUO-02, QUO-03. Nội dung dưới là phạm vi và thiết kế đã chốt; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Giúp khách đặt yêu cầu mua sỉ và nhận báo giá/thời gian hoàn thành từ các nhà vườn phù hợp hoặc một nhà vườn cụ thể.

**Đặc tả nghiệp vụ:** [SRS mục 7.5](../srs.md#quotations) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Khách mua tạo và gửi yêu cầu, đóng sớm việc nhận chào giá, chấp nhận trực tiếp một chào giá đủ số lượng, hoặc nhờ BQL điều phối rồi chấp nhận phương án của BQL. Nhà vườn được nhận yêu cầu thì chào giá, sửa, rút hoặc từ chối tham gia. Việc lập phương án và theo dõi sau khi chấp nhận thuộc [orders](orders.md).

## Luồng hoạt động dự kiến

Khách đặt 5.000 cành cúc trong một tháng (tương ứng ví dụ 5.000 chiếc cốc của đề) và gửi yêu cầu chung. Hệ thống chốt danh sách nhà vườn phù hợp tại lúc gửi. Ba nhà vườn chào giá kín, không ai thấy giá của người khác. Không chào giá nào đủ 5.000 cành nên khách bấm “Nhờ BQL điều phối”; thao tác này đóng nhận chào giá và đưa yêu cầu sang cho BQL lập phương án. Nếu có một chào giá đủ số lượng, khách chấp nhận trực tiếp chào giá đó mà không cần BQL.

### Chuỗi trạng thái theo đề

| Thứ tự | Trạng thái | Ý nghĩa |
| --- | --- | --- |
| 1 | Draft Request | Bản nháp yêu cầu |
| 2 | Sent to Artisans | Đã gửi đến hộ |
| 3 | Artisans Bidding | Hộ đưa giá và thời gian |
| 4 | Buyer Accepted | Khách chấp nhận một chào giá hoặc một phương án |
| 5 | In Production | Đang sản xuất |
| 6 | Delivered | Đã giao |

Đây là các trạng thái bắt buộc của đề. SRS bổ sung hai trạng thái kết thúc là Đã hủy và Không thành, và quy định ai thực hiện từng chuyển tiếp trong bảng CT-01 đến CT-09. Yêu cầu báo giá và đơn hàng dùng chung một trạng thái luồng, lưu ở yêu cầu; sau khi chấp nhận, trạng thái được tổng hợp từ các phần phân bổ. Xem [điều phối đơn](orders.md).

## Frontend cần giải thích khi triển khai

Có form yêu cầu, danh sách yêu cầu/chào giá và thao tác theo vai trò/trạng thái. Màn hình chi tiết cho biết đang ở bước nào trong sáu bước và ai làm bước kế tiếp. Khi gửi hoặc chấp nhận, giao diện chờ kết quả backend; khi nhận lỗi xung đột, giao diện hiển thị dữ liệu mới nhất do backend trả về thay vì giữ dữ liệu cũ.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và các phản hồi UI thực tế; giải thích cho người dùng lẫn người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Kiểm tra người tạo, người nhận, dữ liệu và trạng thái hợp lệ. Phân phối yêu cầu chung tới nhà vườn phù hợp hoặc gửi nhà vườn chỉ định. Không mặc định một chào giá thắng nhận toàn bộ đơn.

Thiết kế kiểm soát đồng thời đã chốt ở KT-07 và KT-08 của [kiến trúc](../architecture.md#quy-uoc), chưa triển khai:

- Mỗi lệnh ghi là một giao dịch và trước hết khóa dòng yêu cầu báo giá, nên các lệnh chấp nhận, hủy, nộp, sửa, rút chào giá trên cùng một yêu cầu chạy lần lượt.
- Chào giá có số phiên bản. Lệnh chấp nhận gửi kèm phiên bản chào giá khách đã xem; nếu nhà vườn vừa sửa, lệnh bị từ chối kèm dữ liệu mới.
- Ràng buộc duy nhất bảo đảm mỗi nhà vườn có tối đa một chào giá cho một yêu cầu và mỗi yêu cầu có tối đa một đơn hàng.
- Giai đoạn nhận chào giá và việc chào giá hết hiệu lực được tính từ mốc thời gian đã lưu, không lưu thành trạng thái. Chuyển tiếp sang Không thành được ghi ở lần truy cập kế tiếp.

Thực thể cần có: yêu cầu, lời mời tới từng nhà vườn, chào giá, liên kết tới đơn hàng. Chưa có bảng hoặc schema.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; chỉ giải thích phần đã triển khai như hiện trạng.

## Cách kiểm tra dự kiến và kết quả

Kiểm tra thứ tự trạng thái, thiếu quyền, sai chủ sở hữu, chào giá sai yêu cầu, chấp nhận lặp và hai cập nhật cạnh tranh. Kiểm thử đồng thời gửi hai yêu cầu HTTP song song trên PostgreSQL thật cho các tình huống TC-01 đến TC-07 của SRS, rồi kiểm tra bất biến số lượng. Ghi dữ liệu chuẩn bị, request và kết quả thật sau khi có code.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Quyết định và điểm còn mở

Đã chốt tại mục 12 của SRS: trạng thái kết thúc và không sửa yêu cầu sau khi gửi (QĐ-04); chào giá kín, mỗi nhà vườn một chào giá, có ngày hết hiệu lực (QĐ-07); một yêu cầu một mặt hàng (QĐ-08); khách phải bấm nhờ điều phối thì BQL mới lập phương án (QĐ-20); quy ước ngày và hạn (QĐ-23); thời điểm hai bên thấy liên hệ của nhau (QĐ-24).

Giả định nghiệp vụ, đổi sau sẽ phải sửa mô hình dữ liệu: BQL lập phương án rồi khách chấp nhận (QĐ-01); nhà vườn phù hợp là nhà vườn có sản phẩm đang hiển thị cùng phân loại hoa (QĐ-02). Vì QĐ-02, tính năng này cần có phân loại hoa và sản phẩm đang hiển thị; khi làm trước [catalog](catalog.md), dùng dữ liệu khởi tạo.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
