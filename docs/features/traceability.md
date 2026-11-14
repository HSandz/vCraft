# Nhật ký sản xuất và QR theo lô

## Trạng thái và mục đích

**Chưa triển khai.** Yêu cầu liên quan: TRC-01, TRC-02. Nội dung dưới là phạm vi/luồng dự kiến theo mục 4.1 của [đề gốc hiện tại](../assignment/original.md), đã đối chiếu ngày 01/11/2026; chưa có endpoint, schema hoặc thành phần ứng dụng thật.

Cho khách kiểm chứng câu chuyện và quá trình sản xuất của một lô thông qua mốc thời gian, ảnh và QR. **Lô sản phẩm là đơn vị truy xuất:** mỗi lô có nhật ký và QR; các sản phẩm cùng lô dùng chung QR của lô. Quét mã mở trang kể toàn bộ quá trình làm ra lô đó từ ngày đầu tiên.

**Đặc tả nghiệp vụ:** [SRS mục 7.4](../srs.md#traceability) mô tả luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu của tính năng này cho làng hoa Tây Tựu. Trang này tóm tắt phạm vi và sẽ ghi cách triển khai thực tế khi có code.

## Người sử dụng và thao tác dự kiến

Hộ/nghệ nhân cập nhật quá trình sản xuất của lô mình được phép quản lý. Buyer và Tourist quét QR trên sản phẩm để xem câu chuyện, các mốc và ảnh của lô tương ứng. Người xem cần nhận biết mình đang xem lô nào, thay vì chỉ thấy một trang sản phẩm chung không xác định lô.

## Luồng hoạt động dự kiến

Ví dụ với làng hoa Tây Tựu: lô A là một lứa cúc, gồm nhiều bó hoa được trồng và thu hoạch cùng đợt. Nhà vườn ghi ngày làm đất, xuống giống, chăm sóc, thu hoạch và ảnh thành phẩm cho lô A. QR của lô A được dùng trên mọi bó hoa trong lô. Khách quét mã trên bó bất kỳ trong lô A sẽ đến cùng trang truy xuất lô A và thấy đúng nhật ký đó.

Theo định hướng triển khai, frontend lấy dữ liệu từ backend cho lô được URL xác định; backend đọc nhật ký và ảnh gắn lô, trả về dữ liệu, rồi frontend hiển thị theo thời gian. Nếu có lô B, nội dung truy xuất của B phải được tách khỏi A. Đây là luồng cần triển khai và kiểm tra, không phải mô tả code đã tồn tại.

## Frontend cần giải thích khi triển khai

- Màn hình/ngữ cảnh chọn lô khi nghệ nhân cập nhật nhật ký; cách hiển thị mốc, ảnh và phản hồi lưu/lỗi.
- Cách hiển thị hoặc nhận QR của lô và cách sản phẩm trong danh mục liên kết tới lô tương ứng.
- Trang truy xuất dễ đọc trên điện thoại: nhận biết lô, xem câu chuyện, mốc thời gian và ảnh chứng minh từ đầu đến thành phẩm.
- Nguồn dữ liệu, request và trạng thái tải/rỗng/lỗi/lô không tồn tại. Khi đổi lô đang xem, phải hiển thị dữ liệu đúng lô, không giữ nhầm nhật ký của lô trước.

Chưa có màn hình hoặc component. Khi có code, bổ sung đường dẫn thành phần chính, dữ liệu/state, request và phản hồi UI thực tế; giải thích cho cả người sử dụng và người bảo trì.

## Backend và dữ liệu cần giải thích khi triển khai

Backend cần lưu mốc thời gian và ảnh gắn lô, kiểm tra quyền cập nhật đúng hộ/lô và cung cấp đúng nội dung truy xuất. QR có thể được sinh ở frontend hoặc backend theo đề; URL trong mã phải dẫn tới đúng lô, không sinh bắt buộc một QR riêng cho từng sản phẩm trong cùng lô.

Các khái niệm cần phân biệt là sản phẩm/danh mục, lô sản xuất, mốc sản xuất và ảnh. Nhật ký và QR gắn lô. Quan hệ đã chốt theo QĐ-05: một sản phẩm có nhiều lô, mỗi lô thuộc đúng một sản phẩm và một nhà vườn, phần phân bổ của đơn hàng liên kết tùy chọn với lô; không mặc định một lô chính là một đơn hàng hoặc một phần phân bổ. Schema cụ thể chưa có. Đề không buộc phải bổ sung số serial riêng cho từng sản phẩm vật lý.

Chưa có API/CSDL. Khi có code, ghi endpoint, input/output, lỗi, luồng xử lý và ràng buộc thực; giải thích backend bảo đảm liên kết đúng lô và quyền truy cập thế nào. Không trình bày schema hoặc đường dẫn API dự kiến như đã triển khai.

## Cách kiểm tra dự kiến và kết quả

| Tình huống | Kết quả cần kiểm tra |
| --- | --- |
| Nhiều sản phẩm trong lô A | Dùng chung QR của lô A, quét dẫn tới cùng trang truy xuất lô A |
| Quét QR lô A và lô B | Hiển thị đúng mốc/ảnh của từng lô, không lẫn dữ liệu |
| Xem nhật ký một lô | Có câu chuyện và toàn bộ các mốc/ảnh được ghi nhận từ ngày đầu tiên |
| Người không có quyền sửa nhật ký lô | Backend từ chối, không thay đổi dữ liệu; frontend thông báo phù hợp |
| Lô/URL không tồn tại hoặc lỗi tải | Phản hồi rõ ràng, không hiển thị nhầm lô khác |

Dùng thiết bị hoặc trình đọc QR thực khi đã có ứng dụng. Các tình huống kiểm tra trên là cách nhóm chứng minh yêu cầu, không bổ sung nghiệp vụ vào đề.

**Kết quả thực tế:** chưa có kiểm thử hoặc demo ứng dụng. Cách kiểm tra ở trên là kế hoạch, không phải bằng chứng đã đạt.

## Quyết định và điểm còn mở

Việc nhật ký và QR theo lô do đề quy định. Đã chốt tại mục 12 của SRS: một sản phẩm nhiều lô, mỗi lô thuộc một sản phẩm và một nhà vườn, phần phân bổ liên kết tùy chọn với lô (QĐ-05); mỗi mốc có ít nhất một ảnh, sửa được đến khi đóng lô, lô đã công bố không xóa (QĐ-06). Đã chốt ở [kiến trúc](../architecture.md#quy-uoc): QR sinh ở backend bằng gói `qrcode` theo yêu cầu và mã hóa địa chỉ tuyệt đối của trang truy xuất theo mã lô (KT-11); tem in là một trang in bằng CSS.

Còn mở, cần nhóm xác nhận: bộ công đoạn gợi ý theo thực tế Tây Tựu (QĐ-15, không chặn triển khai); địa chỉ gốc công khai dùng trong QR, phụ thuộc môi trường demo. Tem demo chỉ nên in sau khi chốt địa chỉ này, vì đổi địa chỉ làm tem đã in dẫn sai chỗ.

Xem [kiến trúc](../architecture.md), [yêu cầu](../requirements.md) và [coverage](../coverage.md). Vị trí code dự kiến nằm dưới [frontend](../../apps/web/src/features/) và [backend](../../apps/api/src/modules/); chưa có module của tính năng này.
