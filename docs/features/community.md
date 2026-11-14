# Tin tức cộng đồng

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nghiệp vụ chưa triển khai lại** (ADM-02; [SRS](../srs.md)). API soạn/sửa/đăng/ghim/gỡ tin, chuyên mục, công khai/nội bộ và thời gian áp dụng. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

BQL tạo nháp qua API quản trị rồi đăng. Khách gọi `GET /api/news` chỉ nhận tin công khai; nhà vườn hoạt động và BQL thấy thêm tin nội bộ. Quyền lọc tại backend, không dựa vào ẩn giao diện; URL trực tiếp thiếu quyền nhận 404. Nội dung trả dưới dạng chuỗi, frontend sau này phải render an toàn thay vì chèn HTML trực tiếp.

## Frontend

Hiện chỉ có [khung kiểm tra kết nối](../../apps/web/src/app.tsx), chưa có màn hình của tính năng này. Có thể kiểm chứng API bằng máy khách HTTP hoặc các bài tích hợp. Khi làm frontend mới, giữ hợp đồng API, hiển thị lỗi 422 theo trường và xử lý 401/403/409; cần kiểm tra lại responsive, tải/rỗng/lỗi/thành công và luồng người dùng.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/news[?category=&page=]`, `GET /api/news/:slug` | công khai (nhận biết phiên) | Công khai: mọi người; Nội bộ: nhà vườn Hoạt động và BQL; Nháp/Đã gỡ không bao giờ lộ |
| `GET/POST/PUT /api/admin/news…`, `POST …/:id/publish|pin|remove` | BQL | Tin Đã gỡ không sửa được; ghim chỉ với tin đã đăng; thời điểm kết thúc phải sau thời điểm bắt đầu |

[community.service.ts](../../apps/api/src/modules/community/community.service.ts): bộ lọc quyền xem nằm trong truy vấn (`visibleTo`), thứ tự `pinned DESC, publishedAt DESC`, cờ `expired` tính từ `effectiveTo` và đồng hồ tiêm. Ảnh `ownerType = 'news'` chỉ BQL tải. `slug` sinh một lần từ tiêu đề.

## Dữ liệu và ràng buộc

`news_posts` (trạng thái Nháp → Đã đăng → Đã gỡ; `scope`; `pinned`; `effectiveFrom/To`; `publishedAt`; `updatedAt` hiển thị là thời điểm sửa gần nhất, QT-TT-06).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [community-map.test.mjs](../../tests/integration/community-map.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Quyền đọc tin nội bộ/nháp/đã gỡ, quyền quản trị, chuyên mục, ghim và khoảng thời gian áp dụng. XSS khi render chưa có bằng chứng trên frontend hiện tại. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend, luồng trình duyệt và nghiệm thu người dùng còn chờ triển khai/kiểm tra. HTTPS và môi trường triển khai chưa chốt. Chưa gửi thông báo khi đăng tin mới; chưa có trình hiển thị nội dung.
