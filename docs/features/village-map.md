# Bản đồ làng nghề

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nền/công khai đã triển khai, phần quản lý chờ duyệt nhận diện** (MAP-01, MAP-02; [SRS](../srs.md)). API tọa độ, lịch tham quan, trạng thái theo giờ Việt Nam và lọc nhà vườn. Bằng chứng frontend chỉ dùng bộ kiểm tra hiện tại, không dùng kết quả của giao diện đã reset.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn gọi API cập nhật vị trí/lịch. Backend kiểm tra tọa độ, xác nhận khi ngoài khu vực và giờ đóng sau giờ mở, lưu vào hồ sơ. `GET /api/map/artisans` chỉ trả nhà vườn hoạt động, đủ hồ sơ và có tọa độ; trạng thái tham quan tính khi đọc theo UTC+7. Leaflet công khai đã có; màn hình chọn vị trí của chủ vườn chưa có.

## Frontend

`/ban-do` tải `/api/map/artisans`; lọc loại hoa lưu `phan-loai` vào URL, lọc đang mở cửa lưu `dang-mo=1`, chọn vườn lưu `vuon=:slug`. Leaflet chỉ được import trong [route bản đồ lazy](../../apps/web/src/features/village-map/page.tsx); không nằm trong chunk của trang chủ hoặc danh mục. Ghim dùng `divIcon` tự vẽ, giữ tọa độ server, có cả màu và ký hiệu cho mở/đóng/tạm ngưng/không đón khách.

Popup dựng tên, trạng thái, loại hoa, giờ hôm nay, địa chỉ và liên kết bằng DOM `textContent`; không đưa nội dung API vào HTML. Ảnh popup chỉ dùng thumb tải trễ. Có thể kéo/zoom và chọn bằng bàn phím. Lọc thay lớp ghim, giữ đối tượng bản đồ/nền hiện có để tránh callback hoạt ảnh chạm bản đồ đã bị hủy. Chọn từ danh sách mở đúng popup, kể cả các vườn gần nhau.

Danh sách song song luôn có địa chỉ, hoạt động, lưu ý, giờ/trạng thái, “Xem ghim”, “Xem nhà vườn” và chỉ đường OpenStreetMap. Danh sách vẫn dùng được khi nền OSM lỗi; cảnh báo có thử tải nền lại. Khung bản đồ xếp trước danh sách trên điện thoại. Lọc rỗng gợi ý bỏ lọc; dữ liệu trạng thái được tải lại mỗi phút. Trạng thái/giờ do backend quyết định, không tự tính khác trên client.

KB-01 kiểm số ghim theo API, lọc vườn mở cửa và mở popup. Ca lỗi mạng chủ động chặn tile xác nhận danh sách vẫn thao tác được. Bán kính trung tâm dùng mặc định backend QĐ-15 (ước lượng 4 km); chưa thêm tọa độ hoặc địa điểm làng ngoài API. Chưa có UI cập nhật vị trí/lịch của nhà vườn.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/map/artisans[?category=]` | công khai | Chỉ nhà vườn Hoạt động, `publicReady`, có tọa độ; trả vị trí, trạng thái tham quan, hoạt động, lưu ý |
| `PUT /api/artisans/me/location {lat,lng,confirmOutside?}` | nhà vườn Hoạt động | Vĩ độ −90…90, kinh độ −180…180 (422 theo trường); ngoài khu vực → `409 LOCATION_OUTSIDE_AREA` trừ khi `confirmOutside` |
| `PUT /api/artisans/me/visit` | nhà vườn Hoạt động | Lịch 7 ngày, hoạt động trong danh sách cố định |

Khu vực làng hoa là hình tròn bán kính 4 km quanh 21,07°B 105,73°Đ (ước lượng theo QĐ-15, cần nhóm kiểm lại). Dữ liệu tham quan nằm trong `artisan_profiles` (xem [artisans](artisans.md)).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [community-map.test.mjs](../../tests/integration/community-map.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Tọa độ sai/ngoài khu vực, lịch, tạm ngưng, vai trò và điều kiện công khai; unit test kiểm các mốc giờ mở/đóng. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend phần công khai/xác thực đã có; nghiệm thu người dùng và các luồng quản lý đầy đủ còn chờ. HTTPS và môi trường triển khai chưa chốt. Bán kính khu vực đang dùng là giả định QĐ-15. Có nền bản đồ/popup và danh sách dự phòng; chưa kiểm thiết bị di động thật.

## Dữ liệu demo bổ sung

Bộ mở rộng đưa số nhà vườn hoạt động lên 14, thêm Violet, Loa kèn và Hoa khác. Điểm quanh Tây Tựu, tên, lịch và ảnh đều là minh họa, không dùng để tìm hộ thật. Các trạng thái mở/lịch hẹn/tạm ngưng/chưa đón khách tiếp tục do backend tính; không đổi cơ chế ghim hoặc nguồn nền bản đồ. Cách nạp và kiểm tra ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).
