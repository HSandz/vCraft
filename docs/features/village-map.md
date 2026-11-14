# Bản đồ làng nghề

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nghiệp vụ chưa triển khai lại** (MAP-01, MAP-02; [SRS](../srs.md)). API tọa độ, lịch tham quan, trạng thái theo giờ Việt Nam và lọc nhà vườn. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn gọi API cập nhật vị trí/lịch. Backend kiểm tra tọa độ, xác nhận khi ngoài khu vực và giờ đóng sau giờ mở, lưu vào hồ sơ. `GET /api/map/artisans` chỉ trả nhà vườn hoạt động, đủ hồ sơ và có tọa độ; trạng thái tham quan tính khi đọc theo UTC+7. Leaflet và màn hình chọn vị trí chưa được triển khai lại.

## Frontend

Hiện chỉ có [khung kiểm tra kết nối](../../apps/web/src/app.tsx), chưa có màn hình của tính năng này. Có thể kiểm chứng API bằng máy khách HTTP hoặc các bài tích hợp. Khi làm frontend mới, giữ hợp đồng API, hiển thị lỗi 422 theo trường và xử lý 401/403/409; cần kiểm tra lại responsive, tải/rỗng/lỗi/thành công và luồng người dùng.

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

Frontend, luồng trình duyệt và nghiệm thu người dùng còn chờ triển khai/kiểm tra. HTTPS và môi trường triển khai chưa chốt. Bán kính khu vực đang dùng là giả định QĐ-15. Chưa có nền bản đồ/popup, danh sách dự phòng hoặc kiểm tra điện thoại ở frontend hiện tại.
