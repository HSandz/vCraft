# Nhật ký sản xuất và QR theo lô

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nền/công khai đã triển khai, phần quản lý chờ duyệt nhận diện** (TRC-01, TRC-02; [SRS](../srs.md)). Lô hoa, mốc có ảnh, công bố/đóng, QR PNG và API truy xuất công khai, thu hồi/khôi phục. Bằng chứng frontend chỉ dùng bộ kiểm tra hiện tại, không dùng kết quả của giao diện đã reset.

## Cách sử dụng và luồng dữ liệu hiện tại

Nhà vườn tạo lô rồi thêm mốc bằng multipart tới `POST /api/my/batches/:id/milestones`. Backend kiểm tra chủ lô/ngày/ảnh, xử lý ảnh trước giao dịch, sau đó khóa dòng lô và kiểm tra lại trạng thái trước khi ghi mốc + ảnh. Đóng/thu hồi và mọi thao tác sửa lô/mốc/ảnh mốc cùng dùng khóa này. Upload đang xử lý gặp lô vừa đóng/thu hồi nhận 409, không ghi thêm mốc/ảnh. `requestKey` được kiểm tra lại trong khóa để gửi lặp không tạo trùng. QR của mọi sản phẩm cùng lô giống nhau; `GET /api/trace/:code` trả đúng nhật ký lô.

## Frontend

`/lo/:code` mở trực tiếp không cần đăng nhập và giữ đúng đường dẫn đã in trong QR. Trang lấy `/api/trace/:code`, hiển thị mã, tên lứa, sản phẩm/nhà vườn, trạng thái, câu chuyện, giống/khu trồng/ngày/sản lượng dự kiến, ngày cập nhật và các mốc theo thứ tự backend trả. Nhật ký thiết kế cho điện thoại trước, mỗi mốc có ngày, mô tả và ảnh thumb tải trễ; bấm ảnh mở bản large. Lô đóng vẫn đọc được. Nhà vườn tạm ngưng hoặc sản phẩm ẩn không tạo liên kết gãy vì frontend chỉ dựng liên kết khi API trả slug.

[Trang và nhật ký dùng chung](../../apps/web/src/features/traceability/pages.tsx) tách [API/kiểu dữ liệu](../../apps/web/src/features/traceability/api.ts). `BatchJournal` được trang sản phẩm dùng lại; query key gồm mã lô. Chọn lô khác gọi đúng endpoint và đổi `lo` trong URL, không giữ nhật ký cũ như dữ liệu của lô mới. `/tra-cuu` nhận mã viết tay, cắt khoảng trắng và chuyển chữ hoa rồi mở URL lô.

Ba lỗi 404 có thông điệp riêng: `BATCH_NOT_FOUND` mời kiểm tra mã, `BATCH_NOT_PUBLISHED` mời liên hệ nhà vườn, `BATCH_REVOKED` thông báo quyết định BQL. Cả ba có tra cứu mã khác/kiểm tra lại; lỗi mạng có thử lại. Dữ liệu chứng nhận hiển thị hạn và trạng thái xác minh rõ ràng.

E2E phần đọc KB-02 đổi qua hai lô của cùng sản phẩm, đối chiếu câu chuyện API và số mốc, tải lại/mở URL QR trực tiếp; kiểm ba loại lỗi qua dữ liệu demo thật. Chưa triển khai màn hình tạo lô, ghi mốc, tải QR hoặc tem CSS print; chưa kiểm camera điện thoại thật. Không đánh dấu hoàn thành KB-02.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/trace/:code` | công khai | 404 với mã riêng `BATCH_NOT_FOUND`/`BATCH_NOT_PUBLISHED`/`BATCH_REVOKED` |
| `GET/POST /api/my/batches`, `GET/PUT/DELETE …/:id`, `POST …/:id/publish|close` | nhà vườn, của mình | Bảng chuyển trạng thái ở [batch-rules.ts](../../apps/api/src/modules/traceability/batch-rules.ts) |
| `POST/PUT/DELETE …/:id/milestones…` | nhà vườn, của mình | Thêm mốc bắt buộc ảnh |
| `GET /api/my/batches/:id/qr.png?size=&download=1` | chủ lô | PNG sinh theo yêu cầu bằng gói `qrcode` |
| `GET /api/admin/batches`, `POST …/:id/revoke|restore` | BQL | Thu hồi cần lý do; lô công khai cuối của sản phẩm bị thu hồi thì sản phẩm tự Tạm ẩn |

QR mã hóa `PUBLIC_BASE_URL + /lo/ + mã lô` ([traceability.service.ts](../../apps/api/src/modules/traceability/traceability.service.ts)); vì chỉ phụ thuộc mã lô — không đổi suốt vòng đời — nên đổi tên lứa/sản phẩm/nhà vườn không làm hỏng tem đã in (QT-TX-06, QT-URL-05). Trạng thái lô đổi qua bảng chuyển tiếp (artisan: Nháp→Đã công bố→Đã đóng; BQL: →Bị thu hồi, khôi phục về trạng thái trước), có khóa dòng khi chuyển và lịch sử trong `status_history`.

## Dữ liệu và ràng buộc

`batches` (`code` duy nhất, một sản phẩm và một nhà vườn mỗi lô, `contentUpdatedAt`), `milestones` (ràng buộc duy nhất `(batchId, requestKey)` cho việc gửi lặp), ảnh mốc `ownerType = 'milestone'` (mỗi mốc luôn giữ ≥ 1 ảnh; xóa ảnh cuối bị 422). Lô, đơn hàng và phần phân bổ là ba khái niệm khác nhau; phần phân bổ chỉ **liên kết** với lô đã công bố ([orders](orders.md)).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Ngày/ảnh/quyền, QR đúng địa chỉ lô, gửi lặp, đóng/thu hồi và upload có hàng rào kiểm thử xác định; xóa hai ảnh đồng thời vẫn giữ ít nhất một ảnh. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend phần công khai/xác thực đã có; nghiệm thu người dùng và các luồng quản lý đầy đủ còn chờ. HTTPS và môi trường triển khai chưa chốt. QR vẫn mã hóa đường dẫn `/lo/:code` theo thiết kế. Frontend đã có trang đó và tra cứu; tạo lô/tem in còn chờ nên chưa hoàn thành luồng tạo → in → quét. Chưa kiểm tra camera điện thoại thật.

## Nhật ký minh họa có ảnh theo công đoạn

Bộ mở rộng bổ sung mốc cho các lô seed, giữ UUID và mã QR. Lô mới có bảy mốc; ảnh phân biệt đất, cây con, chăm sóc, nụ và đóng gói. Với cây giống, các mốc cuối là tách bầu/xếp khay; chậu giữ nguyên cây. Ảnh AI được ghi rõ trong alt và trang nguồn, không phải bằng chứng truy xuất canh tác thật. Mốc người dùng đã ghi được giữ nguyên. Lệnh/cách xác minh ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Bố cục riêng của tính năng vẫn chờ lát thiết kế tương ứng trong [brief](../frontend-redesign.md).

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

### Nội dung nhật ký mới (lát 2, 17/11/2026)

[STAGE_NOTES](../../apps/api/src/database/seed/enrichment-content.ts) tách lời mô tả theo công đoạn và loại hoa, thay đoạn CARE_NOTES lặp ở mọi mốc. Cây giống có lời riêng về rễ/bầu/khay, chậu giữ nguyên cây. [Enrich](../../apps/api/src/database/seed/enrich.ts) chỉ nâng nội dung seed một lần bằng marker mới, không đổi UUID/mã QR hoặc mốc có người ghi; ảnh nụ và thu hoạch ưu tiên đúng loài, giữ cảnh thắp đèn riêng cho cúc. Lứa giữ ngày cũ; tên lấy tháng dự kiến thu để đọc tự nhiên hơn. Trang lô chữ ký vẫn chờ lát 3.

Kiểm tra lát 2: verify đủ 175 ảnh, 53 integration qua (gồm enrich hai lần và ảnh người dùng), nạp dev giữ toàn bộ 342 mã lô và 2.400 mốc cũ. Kết quả E2E/ảnh chụp được ghi ở [development](../development.md).
