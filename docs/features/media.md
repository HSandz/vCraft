# Ảnh dùng chung

## Trạng thái và cách dùng

Backend và trình tải ảnh giao diện đã triển khai (MED-01). Biểu mẫu yêu cầu báo giá tải ảnh khi nháp đã có ID; trình quản lý dùng chung phục vụ sản phẩm, hồ sơ, chứng nhận, ảnh vườn và bài tin. Khi gặp lỗi ảnh, bản nháp vẫn được giữ để sửa và gửi lại. Chủ đối tượng gửi multipart `POST /api/media` với `ownerType`, `ownerId` và `files`, cookie phiên và header CSRF. Kết quả có `saved` và `failed` theo từng tệp; ảnh sai không thay ảnh hợp lệ bằng dữ liệu giả. Các loại sở hữu đăng ký chính sách riêng cho sản phẩm, hồ sơ, minh chứng, chứng nhận, mốc và tin.

Ô chọn ảnh trong form ([FilePicker](../../apps/web/src/components/controls.tsx), dùng qua [file-input.tsx](../../apps/web/src/features/workspace/file-input.tsx)) vẫn là `<input type="file">` gốc nhưng ẩn bằng kỹ thuật chỉ ẩn thị giác để không hiện chữ tiếng Anh “Choose Files / No file chosen” của trình duyệt. Nút “Chọn ảnh” và dòng trạng thái tiếng Việt (“Chưa chọn ảnh nào”, tên tệp hoặc “Đã chọn N ảnh…”) do component vẽ, dòng trạng thái được liên kết `aria-describedby`; bàn phím, `FormData`, `required`/`aria-invalid` và vòng tiêu điểm hoạt động như trước. Nút xóa ảnh hỏi xác nhận (QT-CH-06). Hạn chế: hộp thoại chọn tệp của hệ điều hành vẫn theo ngôn ngữ trình duyệt/hệ điều hành.

[Trình quản lý ảnh](../../apps/web/src/features/workspace/media.tsx) dùng chung cho sản phẩm, minh chứng, chân dung, ảnh vườn và chứng nhận. Giao diện báo tiến trình upload, hiển thị kết quả theo từng tệp và tải lại ảnh từ máy chủ. Mốc nhật ký gửi ảnh cùng nội dung bằng API riêng.

## Backend và dữ liệu

[MediaService](../../apps/api/src/modules/media/media.service.ts) kiểm tra quyền, chuẩn bị ảnh rồi ghi `media_files` qua repository. [ImageProcessor](../../apps/api/src/modules/media/image-processor.ts) giải mã JPEG/PNG/WebP, giới hạn đầu vào, sinh WebP thu nhỏ tối đa 480 px/100 KB và bản lớn tối đa 1.600 px; [ImageStore](../../apps/api/src/modules/media/image-store.ts) lưu ngoài source. `GET /api/media/:id/thumb|large` trả ảnh; minh chứng riêng tư yêu cầu đúng chủ/BQL, người khác nhận 404.

`PUT /api/media/order` nhận toàn bộ ID theo thứ tự; `PATCH /api/media/:id` sửa `alt`; `DELETE /api/media/:id` xóa. Chính sách ảnh mốc khóa dòng lô trong giao dịch, kiểm tra lại chủ/trạng thái sau xử lý ảnh; đóng/thu hồi trước khi upload ghi thì nhận 409. Chính sách ảnh sản phẩm (`product`) cũng khóa dòng sản phẩm trong giao dịch và truyền `manager` vào `beforeRemove`/`countFor`. Đếm ảnh và xóa dưới cùng khóa bảo đảm hai lệnh xóa đồng thời không xóa hết ảnh mốc hoặc ảnh cuối của sản phẩm đang hiển thị. Xem [traceability](traceability.md) và [catalog](catalog.md).

## Kiểm tra và giới hạn

Khi cấu hình `MEDIA_S3_BUCKET`, API lưu WebP trong bucket riêng của Neon qua [S3ImageStore](../../apps/api/src/modules/media/s3-image-store.ts). Trình duyệt vẫn đọc qua `/api/media/:id/:variant`. API tra metadata và kiểm quyền trước khi tải tệp từ Neon, rồi trả ảnh với chính sách cache theo mức công khai. Cách này giữ ảnh qua lần Render khởi động lại, kể cả ảnh minh chứng riêng tư. Máy phát triển vẫn dùng thư mục ảnh khi không đặt bucket. Xem [cấu hình triển khai](../development.md#triển-khai-render-và-neon).

**Giới hạn bộ nhớ khi tải lên.** multer giữ cả tệp trong bộ nhớ, nên [imageUpload](../../apps/api/src/modules/media/media.controller.ts) (dùng chung cho media, hồ sơ nhà vườn và mốc truy xuất) đặt mỗi tệp tối đa 10 MB và 10 tệp mỗi yêu cầu (tối đa 100 MB bộ nhớ, cộng hạn mức 30 lần/10 phút/tài khoản). Ảnh 8-10 MB vẫn bị từ chối riêng, báo theo tên (422, QT-ANH-02/05); tệp quá 10 MB bị multer cắt và API trả 413 `PAYLOAD_TOO_LARGE` kèm thông điệp tiếng Việt "Mỗi ảnh tối đa 8 MB", không phải 500. sharp giới hạn đầu vào 60 triệu điểm ảnh (`MAX_INPUT_PIXELS`, trước đây 120 triệu) để chặn ảnh nén cực nhỏ nhưng giải nén rất lớn.

`npm run test:integration` chạy [catalog-traceability](../../tests/integration/catalog-traceability.test.mjs) và [auth-artisans](../../tests/integration/auth-artisans.test.mjs): ảnh lớn, giả đuôi, quá dung lượng, định dạng sai, quyền chéo/ảnh riêng, kết quả một phần và cạnh tranh đóng lô/xóa ảnh mốc lẫn ảnh sản phẩm. E2E KB-02 tải nhiều ảnh mốc trên điện thoại và kiểm tiến trình/kết quả. Kết quả ở [development](../development.md#ket-qua). Tệp vật lý và giao dịch CSDL chưa nguyên tử khi lỗi ổ đĩa/rollback. Khóa đồng thời áp dụng cho ảnh mốc, ảnh sản phẩm và minh chứng hồ sơ, chưa khóa toàn bộ các loại ảnh khác.

## Ảnh minh họa AI trong demo

405 ảnh Sunburst (209 ảnh nền + 193 ảnh bản sắc 1B + 3 ảnh đôi tay của Việc 4) gồm 309 ảnh seed, 80 ảnh nhận diện `brand` (64 ảnh được đóng vào web) và 16 bản nháp `ink` đã vector hóa (`16` SVG tại `apps/web/src/components/ornament/ink/`). Phần ảnh seed đi qua chính ImageProcessor/MediaService/ImageStore để tạo thumb/medium/large; không hotlink hoặc thêm nguồn CSP. [Manifest](../../apps/api/seed-assets/generated/manifest.json) ghi prompt, model, kích thước thực và hash; quyền có thể cấp được dành theo [CC0](../../apps/api/seed-assets/generated/LICENSE.txt), đồng bộ ra [generated-credits.json](../../apps/web/src/features/catalog/generated-credits.json) cho `/nguon-anh`. Ảnh AI không thay giấy tờ/chứng nhận thật. Công cụ chỉ thay ảnh seed có uploaderId null, giữ ảnh do tài khoản tải lên, xóa file cũ sau commit nhóm ảnh; giới hạn nguyên tử CSDL/ổ đĩa vẫn còn. Trong [enrich.ts](../../apps/api/src/database/seed/enrich.ts), [generated-assets.ts](../../apps/api/src/database/seed/generated-assets.ts) và [commercial-phase4.ts](../../apps/api/src/database/seed/commercial-phase4.ts), các ảnh `farm-*` và `*-keeper` được gắn vào `artisan-garden`, `*-stage-*` theo đúng loài vào mốc nhật ký, `tour-*` vào `tour-experience`, và `*-lifestyle` được lưu ở vị trí thứ hai trong bộ ảnh demo. Khi đọc sản phẩm công khai, [MediaService](../../apps/api/src/modules/media/media.service.ts) cho phép bên gọi chọn ảnh trước khi tạo phản hồi. [Quy tắc danh mục](../../apps/api/src/modules/catalog/product-photos.ts) nhận diện cặp ảnh seed qua `uploaderId` rỗng và chú thích bình gốm, vì dữ liệu cũ không lưu mã tài nguyên trên từng ảnh. Chỉ cặp đã đối chiếu mới hiện bình hoa. Ảnh luống, hộp mẫu và bó chung đi kèm được bỏ khỏi thư viện công khai của bộ này. Tệp gốc, thứ tự quản lý và ảnh do tài khoản tải lên được giữ nguyên. Nếu thay tên hoặc nội dung bộ ảnh, cần đối chiếu lại bảng cặp và chạy [kiểm thử theo manifest](../../apps/api/src/database/seed/generated-assets.spec.ts). Xem [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

### Văn bản thay thế trên ảnh seed

Trình nạp ảnh dùng tiêu đề mô tả nội dung làm `alt`. Giá trị cũ cùng nguồn được sửa tại chỗ theo dấu băm, giữ UUID ảnh. Thông tin nguồn và quyền ảnh vẫn nằm trong manifest và trên trang nguồn ảnh.

### Ba kích cỡ ảnh (TK-17)

Upload tạo WebP `thumb` tối đa 480 px, `medium` tối đa 960 px và `large` tối đa 1.600 px theo cạnh dài. API thêm URL `medium` cạnh hai URL cũ. Quyền đọc và bộ nhớ đệm dùng cùng quy tắc cho cả ba bản. Ảnh đã nạp có thể bổ sung từ bản `large` bằng lệnh trong [hướng dẫn phát triển](../development.md#bổ-sung-bản-ảnh-960-px). Lượt đọc bản vừa của ảnh cũ cũng tự sinh tệp khi còn thiếu.

[Photo](../../apps/web/src/components/ui.tsx) dùng bề rộng thực của từng biến thể trong `srcSet`, kể cả ảnh dọc. Danh sách chọn giữa bản nhỏ và bản vừa. Khung chi tiết có thể chọn bản lớn. Trang lô trên điện thoại giới hạn tới bản vừa.

### Chống trùng ảnh trang chủ và khớp màu/loài trong seed (S-1, S-2, vòng sửa 5)

- [MediaService](../../apps/api/src/modules/media/media.service.ts) thêm phương thức `thumbDigest` đọc SHA-256 của tệp biến thể `.thumb.webp` (trả `null` nếu tệp chưa tồn tại), giúp [CatalogService](../../apps/api/src/modules/catalog/catalog.service.ts) phát hiện và tránh chọn hai sản phẩm có ảnh bìa giống nội dung dù khác ID bản ghi trong khối “Sắc hoa tháng N”.
- [generated-assets.ts](../../apps/api/src/database/seed/generated-assets.ts) gán nhãn màu `ASSET_COLORS` cho ảnh seed và lọc theo loài cùng màu từ tên sản phẩm (`extractColor` loại tiền tố loài “Hồng …” khỏi tên màu để không nhầm thành màu hồng), đồng thời chia slot không trùng ảnh bìa trong cùng một nhà vườn. Các ảnh và sản phẩm có `uploaderId` khác null tiếp tục được bảo toàn.

## Ảnh điểm chung của làng (vòng 9)

Loại chủ sở hữu `village-landmark` (QT-BD-10): công khai, tối đa một ảnh, chỉ BQL tải và xóa (`assertManage` kiểm vai trò và điểm có tồn tại). Đi qua đúng đường xử lý chung (kiểm tra đầu vào, resize và bỏ metadata ở máy chủ). Xóa điểm xóa luôn ảnh theo cơ chế dọn tệp sau commit. Chi tiết ở [village-map](village-map.md#diem-chung).

## Dọn tệp sau commit và bộ nhớ đệm mã băm ảnh

- **Xóa tệp vật lý sau commit (`purgeFiles`) ([media.service.ts](../../apps/api/src/modules/media/media.service.ts)):** `removeAll(manager, ownerType, ownerId)` chỉ xóa bản ghi trong `media_files` ngay trong giao dịch và trả về danh sách ID đã xóa; mọi điểm gọi (`upload` thay ảnh cũ, `remove`, xóa chứng nhận, sản phẩm, lô, mốc, nháp báo giá, điểm chung và `deleteSeedMilestones` trong [enrich.ts](../../apps/api/src/database/seed/enrich.ts)) gọi `purgeFiles(ids)` sau khi giao dịch thành công để rollback không bao giờ làm mất tệp của bản ghi còn hiệu lực.
- **Cache `thumbDigest` giới hạn dung lượng:** `MediaService` giữ map `digests` (tối đa `2.000` mục) được điền khi đọc hoặc `attach`, và xóa ngay mục tương ứng khi `purgeFiles` chạy.
- **Khóa hồ sơ khi sửa minh chứng:** Chính sách `OWNER.evidence` khóa dòng `ArtisanProfile` (`pessimistic_write`), chặn sửa khi hồ sơ đã hoạt động và tăng `version` hồ sơ trong cùng giao dịch.

## Ảnh tham khảo báo giá và thu gom tệp

Ảnh có chủ thể `quotation-request` dùng quyền riêng tư ở cả metadata và khi phục vụ. Người không có phiên phù hợp nhận 404 cho mọi kích thước. Phản hồi thành công của ảnh riêng tư dùng `Cache-Control: private, no-store`. Metadata hiện hữu được cập nhật qua migration. Bản sao đã lưu từ trước khi chuyển quyền có thể tồn tại ngoài máy chủ.

`POST /api/media` có quota 30 lần/10 phút/tài khoản. Ảnh đã xử lý có dấu `pending_uploads` trước giao dịch ghi metadata. Nếu giao dịch hoàn tác, dấu vẫn còn để worker dọn blob. Xóa ảnh ghi dấu dọn trong giao dịch rồi mới xóa tệp sau commit. Worker cũng dọn metadata mất chủ sở hữu ở các loại đã biết (gồm cả ảnh đánh giá `ownerType = 'review'`, tối đa 5 ảnh công khai) và tệp đĩa cũ không có metadata, với thời gian chờ 24 giờ tính hoàn toàn qua `Clock` được tiêm thay vì `Date.now()` / `now()` của hệ thống. Xem [MediaService](../../apps/api/src/modules/media/media.service.ts).

Ảnh tin nhắn, ảnh bàn giao đơn lẻ và minh chứng khiếu nại lẻ dùng chính sách riêng tư theo quyền sở hữu hội thoại hoặc giao dịch. Người tham gia không mở được ảnh của tin nhắn đã thu hồi. Điều phối và kiểm duyệt xem ảnh theo quyền hòa giải của hội thoại. [Hộp thư](messaging.md) · [Bán lẻ](retail.md)

## Truy cập dữ liệu bằng entity (19/12/2026)

`media.service.ts` không còn SQL thô. Hàng chờ dọn `pending_uploads` ghi bằng `insert(...).orIgnore()` theo đợt 1000 dòng; dọn ảnh mồ côi tìm theo từng loại chủ sở hữu bằng `NOT EXISTS` trong query builder trên các entity (`ArtisanProfile`, `Product`, `Review`...) rồi xóa và xếp vào hàng chờ; vòng xóa lấy tối đa 50 dòng bằng `lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' }`.
