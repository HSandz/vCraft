# Kiến trúc vCraft

## Trạng thái và lựa chọn ban đầu

Đã khởi tạo cấu trúc repo. Chưa có framework, ứng dụng, API, schema hay môi trường triển khai. Tài liệu này phân biệt lựa chọn tổ chức đã dùng với thiết kế nghiệp vụ còn cần chốt.

| Chủ đề | Trạng thái | Định hướng |
| --- | --- | --- |
| Repo | Đã chọn cho khung hiện tại | Một repo chung cho nhóm 3 người |
| Tổ chức code | Đã chọn cho khung hiện tại | Chia theo tính năng; frontend và backend có ranh giới trách nhiệm |
| Nghề/làng nghề | Nhóm chưa xác nhận lựa chọn | Đề §2 cho nhóm tự chọn; các ví dụ không giới hạn lựa chọn |
| Runtime/framework/package manager | Chưa chọn | Ghi phiên bản, lệnh và lý do khi bắt đầu cài đặt |
| CSDL và lớp truy cập dữ liệu | Chưa chọn | Phù hợp nghiệp vụ giao dịch, hướng đối tượng và hạn chế phụ thuộc CSDL |
| Xác thực và quản lý phiên | Chưa chọn | Phân quyền trên backend; không chỉ kiểm tra ở UI |
| Ảnh, bản đồ, QR | Chưa chọn | Có upload nhiều ảnh, resize backend, ghim bản đồ; sinh QR cho từng lô, các sản phẩm cùng lô dùng chung QR |
| CI ban đầu | Đã có cấu hình | Kiểm tra khung repo và docs, chưa kiểm tra ứng dụng |

## Ranh giới trách nhiệm

Frontend hiển thị thông tin, nhận thao tác, phản hồi lỗi và cập nhật phần giao diện cần thay đổi. Backend nhận yêu cầu, xác thực, kiểm tra dữ liệu và quyền, xử lý nghiệp vụ rồi truy cập dữ liệu qua lớp riêng. CSDL là nơi lưu trạng thái đáng tin cậy của sản phẩm, lô sản xuất, nhật ký theo lô, báo giá và phân bổ đơn; client không tự quyết định các trạng thái nghiệp vụ quan trọng.

`apps/web/src/features/<feature>/` và `apps/api/src/modules/<feature>/` là vị trí tổ chức dự kiến. Chỉ tạo module khi triển khai. Nếu chọn framework fullstack, có thể gộp ứng dụng nhưng vẫn giữ các trách nhiệm trên và cập nhật tài liệu đường dẫn.

## Các nhóm tính năng

| Tên dùng trong code/docs | Phạm vi |
| --- | --- |
| `auth` | Tài khoản, phiên, phân quyền |
| `artisans` | Hồ sơ xưởng, kiểm duyệt hộ |
| `catalog` | Danh mục, sản phẩm, ảnh |
| `traceability` | Lô sản xuất, nhật ký và QR/trang truy xuất theo lô |
| `quotations` | Yêu cầu báo giá, chào giá, chấp nhận |
| `orders` | Phân bổ nhiều hộ, sản xuất, giao hàng |
| `village-map` | Tọa độ, ghim, thông tin tham quan |
| `community` | Tin tức và thông báo cộng đồng |

## Ràng buộc truy xuất đã được đề xác định

Mục 4.1 của đề hiện tại xác định **lô sản phẩm** là đơn vị lưu nhật ký và sinh QR. Mỗi lô có các mốc thời gian/ảnh; các sản phẩm cùng lô dùng chung QR. Đây là ràng buộc của đề, không còn là lựa chọn giữa QR theo từng sản phẩm và QR theo lô.

Frontend phải giúp người đọc nhận biết lô đang xem; backend phải cung cấp đúng nhật ký/ảnh của lô mà QR dẫn tới. Không mặc định một đơn hàng hoặc phần phân bổ tương đương một lô: quan hệ giữa các khái niệm đó vẫn cần được thiết kế. Chưa có schema, API hay triển khai thực tế.

## Những quyết định nghiệp vụ cần chốt

| Câu hỏi | Điều đã biết từ đề | Chưa được tự mặc định |
| --- | --- | --- |
| Buyer và Tourist | Một nhóm vai trò khách hàng; có trải nghiệm mua và tham quan | Không tự tạo vai trò đăng nhập thứ tư hoặc bắt khách đăng nhập để xem mọi trang |
| Lô gắn với sản phẩm, hộ và phần đơn thế nào | Nhật ký và QR bắt buộc theo lô; sản phẩm cùng lô dùng chung QR | Cấu trúc định danh, quan hệ giữa sản phẩm/lô/đơn và cách nhóm ghi nhận lô; không tự đồng nhất các đối tượng |
| Hộ phù hợp nhận yêu cầu chung | Hệ thống phải gửi đến hộ phù hợp | Tiêu chí phù hợp: loại sản phẩm, khả năng làm hay điều kiện khác |
| Chấp nhận báo giá và chia đơn | Buyer chấp nhận; BQL có thể chia đơn cho nhiều hộ | Số báo giá được chọn, ai phân bổ, giá và số lượng từng phần |
| Trạng thái khi nhiều hộ làm | Có 6 trạng thái tổng thể theo đề | Quy tắc tổng hợp tiến độ và giao hàng từng phần |
| Hủy, từ chối, sửa yêu cầu đã gửi | Đề chưa quy định chi tiết | Không coi trạng thái/phạm vi mở rộng là yêu cầu gốc |
| Xưởng đang mở cửa | Khách cần nhận biết trên bản đồ | Cập nhật thủ công hay tính theo lịch; chưa có quyết định |

Tiếp tục được những phần độc lập như danh mục hoặc hồ sơ xưởng; cần hỏi nhóm/người giao việc trước khi chốt quyết định ảnh hưởng hợp đồng nghiệp vụ.

## Ghi quyết định khi có lựa chọn thực tế

Thêm một mục ngắn tại đây: quyết định, ngày, lý do, phương án khác đã cân nhắc và ảnh hưởng đến frontend/backend/dữ liệu/kiểm tra. Tách thành tài liệu riêng chỉ khi nội dung thực sự dài. Không ghi suy đoán thành quyết định đã được xác nhận.
