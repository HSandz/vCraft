# Danh mục và sản phẩm

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nền/công khai đã triển khai, phần quản lý chờ duyệt nhận diện** (OVR-01, ART-02, BUY-01, MED-01; [SRS](../srs.md)). API danh mục hoa, lọc/tìm/sắp xếp/phân trang, quản lý sản phẩm và ảnh. Bằng chứng frontend chỉ dùng bộ kiểm tra hiện tại, không dùng kết quả của giao diện đã reset.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn tạo sản phẩm Nháp qua API, tải ảnh và tạo lô có nhật ký. Lệnh hiển thị chỉ thành công khi đủ điều kiện. Khách gọi `GET /api/products` để lọc; backend loại sản phẩm Nháp/Tạm ẩn và hồ sơ chưa công khai ngay trong truy vấn. Ảnh được kiểm tra nội dung và resize tại backend; xem thêm [media](media.md).

## Frontend

Khách bắt đầu ở `/`: đọc câu chuyện ruộng cúc thắp đèn, xem hoa trong tháng, nhà vườn, lứa hoa mới và tin công khai. `/hoa` lọc theo tên, loại hoa, nhà vườn, dạng và giá; tất cả bộ lọc và trang hiện tại nằm trong query tiếng Việt không dấu. `/hoa/:slug` hiển thị ảnh, mô tả, quy cách, giá tham khảo có ngày cập nhật và nhật ký từng lô. Giá không phải báo giá cam kết; không có giỏ hàng hay thanh toán.

[Trang chủ](../../apps/web/src/features/catalog/home-page.tsx) gọi `/api/home`; [danh mục và sản phẩm](../../apps/web/src/features/catalog/pages.tsx) gọi API qua [catalog/api.ts](../../apps/web/src/features/catalog/api.ts). Hàm `apiParams` đổi `phan-loai/nha-vuon/dang/sap-xep/trang/tim` trong URL thành `category/artisan/form/sort/page/q`, không gửi trường lạ. Nút lùi/tiến khôi phục bộ lọc; tìm kiếm, phân trang và đổi lô cập nhật phần dữ liệu qua TanStack Query, không tải lại tài liệu.

Lưới dùng `cover.thumb`, `loading=lazy` và khung ảnh cố định để ảnh chất lượng không đều không phá bố cục. Chi tiết mới tải `large` của ảnh đang chọn; ảnh còn lại dùng thumb. Chọn lô lưu `lo` vào URL và gọi `/api/trace/:code`, nên nhật ký không trộn giữa các lứa. Nút “Yêu cầu báo giá” giữ sẵn định danh sản phẩm/nhà vườn trong query nhưng form mua sỉ sẽ làm sau khi nhận diện được duyệt.

Mọi truy vấn có tải/rỗng/lỗi kèm thử lại và nội dung thành công; 404 giữ khung chung. Nguồn ảnh được ghi tại `/nguon-anh`: 128 ảnh AI Sunburst có danh sách/kích thước/CC0 và 29 tác giả/giấy phép Wikimedia từ bản [credits gốc](../../apps/api/seed-assets/credits.json). Trang này mô tả việc resize/WebP; ảnh không được giới thiệu là ảnh đã xác minh chụp tại Tây Tựu. Font WOFF2 cùng giấy phép được tự host. Dấu “Dữ liệu demo” ở footer lấy từ `/api/health/meta`.

E2E KB-01 và kiểm tra danh mục xác nhận lọc, trang, nút lùi, tải/rỗng/lỗi, đường dẫn trực tiếp và không tải ảnh large trong danh sách. Màn hình quản lý sản phẩm/upload ảnh sản phẩm chưa triển khai.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/home`, `/api/categories`, `/api/products`, `/api/products/:slug` | công khai | Chỉ sản phẩm Đang hiển thị của nhà vườn Hoạt động có hồ sơ công khai (QT-SP-03); `pageSize` tối đa 24 |
| `GET/POST/PUT /api/my/products…`, `POST …/:id/show|hide`, `DELETE` | nhà vườn Hoạt động, của mình | Quyền sở hữu kiểm tra trong service |
| `POST/PATCH/DELETE /api/admin/categories…` | BQL | Xóa bị 409 nếu có sản phẩm/nhà vườn/yêu cầu dùng |
| `POST /api/media`, `PUT /api/media/order`, `PATCH|DELETE /api/media/:id`, `GET /api/media/:id/thumb|large` | tải/sửa theo chủ sở hữu; đọc công khai (ảnh riêng tư qua kiểm tra quyền) | multipart, tối đa 10 ảnh/lần |

[catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts) dựng truy vấn công khai bằng QueryBuilder nối `products → artisan_profiles → accounts`, nên khóa nhà vườn làm sản phẩm biến mất ngay. Số `referencePrice` được chuyển từ chuỗi “3.200” bằng `ToInt` ở DTO; chữ hoặc số âm bị 422 tại trường.

**Xử lý ảnh (MED-01)** — [media.service.ts](../../apps/api/src/modules/media/media.service.ts) và [image-processor.ts](../../apps/api/src/modules/media/image-processor.ts): từng tệp tối đa 8 MB; sharp giải mã để xác nhận đúng JPEG/PNG/WebP (không tin đuôi tệp); xoay đúng chiều, bỏ metadata (gồm vị trí chụp); sinh hai bản WebP: thu nhỏ ≤ 480 px và chi tiết ≤ 1.600 px; không giữ tệp gốc; tên tệp là UUID. Giới hạn multer (30 MB) cao hơn 8 MB để từng tệp quá lớn bị từ chối riêng thay vì hỏng cả lần tải. Mỗi loại đối tượng đăng ký một **chính sách ảnh** (`MediaOwnerPolicy`: ai được quản lý, tối đa bao nhiêu ảnh, việc cần làm sau khi đổi) — mẫu Strategy giúp dịch vụ ảnh không biết gì về sản phẩm hay lô. Ảnh công khai trả `Cache-Control: public, immutable`; ảnh riêng tư `private, no-store`.

## Dữ liệu và ràng buộc

`flower_categories`, `products` (giá nguyên đồng, `priceUpdatedAt` chỉ đổi khi giá đổi, `seasonMonths` JSON), `media_files` (`ownerType`, `ownerId`, `position`, `visibility`). Thực thể liên quan ở [traceability](traceability.md) (điều kiện hiển thị) và [quotations](quotations.md) (tìm nhà vườn phù hợp).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Lọc kết hợp, ẩn sản phẩm, quyền chéo, 10 ảnh, ảnh lỗi và kích thước ảnh đã xử lý. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend phần công khai/xác thực đã có; nghiệm thu người dùng và các luồng quản lý đầy đủ còn chờ. HTTPS và môi trường triển khai chưa chốt. Chưa đo mạng toàn bộ 344 sản phẩm hoặc hiệu năng tải ảnh. Demo có 344 sản phẩm đủ 11 phân loại, 128 ảnh AI mới được chọn theo giống và dạng; ảnh Wikimedia cũ giữ nguồn/giấy phép. Công cụ bổ sung và kiểm tra ảnh ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Bố cục riêng của tính năng vẫn chờ lát thiết kế tương ứng trong [brief](../frontend-redesign.md).

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

### Ảnh và tên lứa thiết kế lại (lát 2, 17/11/2026)

Seed đổi tên “… đợt n” sang “lứa tháng MM/YYYY”, lấy tháng của lô cũ nếu có; slug/sản phẩm/lô/QR không đổi. Mô tả sản phẩm giải thích quy cách và cách chốt qua chào giá. Ảnh nhận diện/tĩnh vật là tài sản web qua [BrandImage](../../apps/web/src/components/brand-image.tsx); ảnh nghiệp vụ vẫn qua media API. Công cụ xuất dùng slug phân loại API, không dùng khóa nội bộ của kế hoạch. `/nguon-anh` tách nhóm nhận diện/tĩnh vật và bộ seed, giữ kích thước/ID/CC0, model Sunburst 2.6 cùng giấy phép Wikimedia và Fraunces. Bố cục danh mục/chi tiết vẫn chờ lát 4.

Kiểm tra lát 2: verify đủ 175 ảnh, 53 integration qua (gồm enrich hai lần và ảnh người dùng), nạp dev giữ toàn bộ 342 mã lô và 2.400 mốc cũ. Kết quả E2E/ảnh chụp được ghi ở [development](../development.md).
