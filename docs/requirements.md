# Yêu cầu đã hợp nhất

## Cách sử dụng

Nguồn: [đề gốc](assignment/original.md), đã đối chiếu ngày 01/11/2026, và [ghi chú](assignment/notes.md). Mục 2 cho nhóm tự chọn nghề; mục 4.1 quy định nhật ký/QR theo lô và các sản phẩm cùng lô dùng chung QR. Quy định này thay cách diễn đạt QR từng sản phẩm trong ghi chú cũ. Mỗi ý trùng chỉ có một yêu cầu; các mã được giữ ổn định để tham chiếu trong PR, docs và coverage. Điều kiện nghiệm thu là cách diễn đạt kiểm tra được của nhóm, không phải trích dẫn nguyên văn giảng viên. Hướng dẫn repo/viết docs do người dùng yêu cầu nằm trong AGENTS và quy ước tài liệu.

Trang này là **danh mục mã yêu cầu**. Nhóm đã chọn làng hoa Tây Tựu; [SRS](srs.md) chi tiết hóa từng mã theo bối cảnh đó: vai trò, quyền, luồng, trạng thái, quy tắc, ngoại lệ và tiêu chí nghiệm thu (mã NT-…). Khi thêm, bỏ hoặc đổi nghĩa một mã ở đây, cập nhật SRS và coverage cùng lúc. Nếu SRS và đề gốc mâu thuẫn, đề gốc quyết định.

Backend nghiệp vụ và giao diện theo vai trò (khách tham quan, thành viên, nhà vườn là thành viên có nhà vườn, BQL) đã triển khai theo mô hình cũ ba vai trò; mô hình tài khoản thành viên chung (SRS mục 4, 7.1; [kế hoạch 003](../plans/003-unified-accounts.md)) đã triển khai trên `main` và đã kiểm tra cục bộ (xem [kết quả](development.md#ket-qua-tai-khoan-thanh-vien)). Backend và giao diện trước đó đã triển khai trên API thật qua vòng 6 đến vòng 9; nhận diện đã được duyệt (TK-01…TK-39). Còn chờ duyệt riêng: nạp lại dữ liệu demo lên CSDL production. Mức hoàn thành và bằng chứng nằm riêng ở [coverage](coverage.md). Các điểm đề chưa quy định có phương án và trạng thái (đã chốt, giả định nghiệp vụ, cần xác nhận) tại mục 12 của SRS (QĐ-xx); triển khai theo phương án ghi ở đó và không tự đổi phương án khi ảnh hưởng mô hình dữ liệu hoặc hợp đồng API.

## Danh sách yêu cầu

| Mã | Nhóm | Nguồn | Mức độ | Điều kiện đối chiếu/nghiệm thu |
| --- | --- | --- | --- | --- |
| ORG-01 | Tổ chức | Đề §1 | Bắt buộc | Nhóm thực hiện có 3 sinh viên. |
| ORG-02 | Tổ chức | Đề §1 | Cho phép | Tự do chọn công nghệ, framework, thư viện cho frontend/backend. Stack đã chọn ngày 14/11/2026 và ghi tại kiến trúc; lệnh thực tế được ghi khi có khung ứng dụng. |
| ORG-03 | Tổ chức | Đề §1 | Bắt buộc | Demo sản phẩm trực tiếp ở thi vấn đáp theo lịch Nhà trường; không cần slide/doc thuyết trình. |
| OVR-01 | Phạm vi | Đề §2; Note showroom, Buyer/Tourist | Bắt buộc | Có triển lãm số giới thiệu xưởng, câu chuyện và sản phẩm; phục vụ khách tham quan lẫn khách mua. |
| OVR-02 | Phạm vi | Note đặt theo lô; đề §2 | Định hướng nghiệp vụ | Luồng mua đáp ứng đơn theo lô/đơn lớn; không giới hạn mô hình vào mua lẻ. |
| OVR-03 | Phạm vi | Đề §2, dòng Nghề | Quyền lựa chọn của nhóm | Nhóm tự chọn nghề/làng nghề; các nghề liệt kê trong đề là ví dụ. Đã chọn làng hoa Tây Tựu (ghi tại kiến trúc ngày 14/11/2026); quy trình sản xuất và nhận diện theo nghề trồng hoa. |
| ART-01 | Hộ gia đình | Đề §3 Artisan | Bắt buộc | Hộ quản lý hồ sơ gồm lịch sử gia đình, hình ảnh xưởng và chứng nhận chất lượng. |
| ART-02 | Sản phẩm | Đề §3 Artisan | Bắt buộc | Hộ đăng sản phẩm và giá bán; có liên kết đến nhật ký sản xuất của lô tương ứng theo mục 4.1, không chỉ một trang giá. |
| TRC-01 | Truy xuất | Đề §4.1 hiện tại; Note quá trình làm | Bắt buộc | Lưu và hiển thị vòng đời theo lô sản phẩm; mỗi lô có danh sách mốc thời gian và hình ảnh chứng minh quá trình sản xuất. |
| TRC-02 | Truy xuất | Đề §4.1 hiện tại | Bắt buộc | Sinh QR tự động cho mỗi lô sản phẩm; các sản phẩm cùng lô dùng chung QR của lô. Quét mở đúng trang kể câu chuyện và toàn bộ quy trình làm ra lô đó từ ngày đầu tiên. |
| BUY-01 | Khách hàng | Đề §3 Buyer/Tourist | Bắt buộc | Khách xem danh mục theo hộ hoặc phân loại và xem chi tiết sản phẩm. |
| BUY-02 | Khách hàng | Đề §3 Buyer/Tourist; Note gửi hộ cụ thể | Bắt buộc, có bổ sung từ note | Khách tạo yêu cầu báo giá chung tới hộ phù hợp hoặc gửi cho một hộ cụ thể. |
| QUO-01 | Báo giá | Đề §3 Artisan và Buyer | Bắt buộc | Hộ nhận và phản hồi/chào giá yêu cầu từ khách mua sỉ, gồm giá và thời gian hoàn thành. |
| QUO-02 | Báo giá | Đề §4.2 | Bắt buộc | Hỗ trợ đúng thứ tự Draft Request → Sent to Artisans → Artisans Bidding → Buyer Accepted → In Production → Delivered. |
| QUO-03 | Báo giá | Đề §4.2 | Bắt buộc | Có logic khóa bản ghi và cập nhật trạng thái bảo đảm nghiệp vụ khi xử lý đồng thời; cơ chế theo stack và có kiểm tra phù hợp. |
| ORD-01 | Điều phối | Đề §2; Note nhiều hộ cùng nhận | Bắt buộc | BQL có thể phân bổ một đơn hàng lớn cho nhiều hộ cùng thực hiện; cách chia số lượng và theo dõi tiến độ theo SRS mục 7.6 (QĐ-01, QĐ-03, QĐ-20, QĐ-21). |
| ADM-01 | Quản trị | Đề §3 Admin | Bắt buộc | Admin kiểm duyệt và cấp tài khoản hộ, bảo đảm đúng người trong làng. |
| ADM-02 | Quản trị | Đề §3 Admin | Bắt buộc | Quản lý tin cộng đồng, ví dụ giá nguyên liệu, lịch cúp điện, chính sách hỗ trợ. |
| MAP-01 | Bản đồ | Đề §4.3 | Bắt buộc | Tích hợp API/thư viện bản đồ; ghim theo latitude/longitude thực của xưởng; click mở popup thông tin hộ. |
| MAP-02 | Bản đồ | Đề §3 Buyer/Tourist | Bắt buộc | Khách biết xưởng nào đang mở cửa cho tham quan/trải nghiệm; trạng thái mở cửa tính từ lịch do nhà vườn khai, theo SRS mục 7.7 (QĐ-11). |
| UI-01 | Giao diện | Đề §4.4; tiêu chí 2–3 | Bắt buộc | Giao diện tập trung hình ảnh, đẹp, hiện đại, responsive, dễ dùng và có bản sắc thương hiệu. |
| UI-02 | Giao diện | Note CSS | Khuyến nghị | Ưu tiên CSS tự viết và tự thiết kế; không khuyến khích thư viện giao diện dựng sẵn. Không suy diễn thành cấm framework, bản đồ hoặc QR. |
| MED-01 | Ảnh | Đề §4.4 | Bắt buộc | Hỗ trợ upload nhiều ảnh và tối ưu/resize ở backend để danh sách hàng trăm sản phẩm không tải chậm. |
| TEC-01 | Kỹ thuật | Tiêu chí 4 | Bắt buộc theo tiêu chí | Dùng fetch/AJAX, backend API và JSON để cập nhật DOM/phần giao diện mà không tải lại toàn trang cho thao tác liên quan. |
| TEC-02 | Kỹ thuật | Tiêu chí 5 | Bắt buộc theo tiêu chí | Tách mã giao diện và nghiệp vụ, dùng mẫu thiết kế phù hợp, tổ chức gói và chú thích dễ hiểu. |
| TEC-03 | Kỹ thuật | Tiêu chí 6 | Bắt buộc theo tiêu chí | Kiểm tra hợp thức dữ liệu; có hỗ trợ tự động điền/gợi ý/chuyển đổi phù hợp với trường nhập. |
| SEC-01 | An ninh | Tiêu chí 7 | Bắt buộc theo tiêu chí | Có xác thực, quản lý phiên, điều khiển truy cập và bảo vệ/mã hóa theo cơ chế thực tế; kiểm tra quyền ở backend. |
| TEC-04 | Kỹ thuật | Tiêu chí 8 | Bắt buộc theo tiêu chí | Có định tuyến và/hoặc viết lại URL; kiểm tra điều hướng và mở URL trực tiếp. |
| TEC-05 | Kỹ thuật | Tiêu chí 9 | Bắt buộc theo tiêu chí | Thao tác CSDL hướng đối tượng qua lớp truy cập dữ liệu độc lập, hạn chế phụ thuộc driver/CSDL cụ thể. |

## Ví dụ luồng cần chứng minh

- Khách tham quan mở danh mục, xem câu chuyện xưởng, quá trình làm sản phẩm và ghim bản đồ.
- Quét QR trên các sản phẩm cùng một lô để mở cùng trang truy xuất của lô, có đúng câu chuyện, mốc thời gian và ảnh. Dùng thêm một lô khác để kiểm tra không lẫn nội dung giữa các lô.
- Khách đặt 5.000 cành cúc trong một tháng (tương ứng ví dụ 5.000 chiếc cốc của đề), gửi yêu cầu chung hoặc tới một hộ; hộ chào giá và thời gian; khách chấp nhận; khi không hộ nào đủ số lượng, khách nhờ BQL điều phối, BQL lập phương án chia cho nhiều hộ và khách chấp nhận phương án; theo dõi tới giao hàng.
- Thử dữ liệu không hợp lệ, người không có quyền, thao tác sai trạng thái và cập nhật cạnh tranh tại các điểm ghi nghiệp vụ quan trọng.

Kịch bản đầy đủ theo bối cảnh Tây Tựu là KB-01 đến KB-07 ở mục 10 của [SRS](srs.md). Các tình huống lỗi là bằng chứng kiểm tra do nhóm lựa chọn, không bổ sung trạng thái hoặc tính năng mới vào đề. Không tự thêm thanh toán, giỏ hàng, vận chuyển bên thứ ba hay đấu giá tăng giá nếu chưa được yêu cầu.
