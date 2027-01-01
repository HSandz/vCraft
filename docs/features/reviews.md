# Đánh giá đã xác minh và chỉ số uy tín nhà vườn

## Trạng thái và phạm vi

**Backend và giao diện đánh giá gắn giao dịch đã triển khai** (`FR-REV-01`…`04`, `FR-FARM-02`, `SC-01`; [SRS thương mại](../srs-commercial.md)). Bao gồm bảng tổng hợp uy tín nhà vườn `farm_metrics`, gửi đánh giá gắn phần phân bổ đã kiểm nhận trong cửa sổ 14 ngày kèm 1–5 ảnh thực tế, một phản hồi công khai của chủ hộ, kiểm duyệt ẩn/khôi phục của BQL và hiển thị trên gian hàng `/nha-vuon/:slug`.

## Mục đích và cách sử dụng

- **Khách mua (`/don-hang/:id`):** Khi một phần phân bổ của đơn đã được kiểm nhận (`confirmed`) và còn trong thời hạn **14 ngày**, khối “Đánh giá nhà vườn” xuất hiện để gửi điểm chung cùng ba tiêu chí thành phần (`Độ tươi hoa`, `Đóng gói`, `Đúng hẹn`, 1–5★), nhận xét và tối đa 5 ảnh thực tế.
- **Khách xem gian hàng (`/nha-vuon/:slug`):** Xem điểm trung bình, số đánh giá, phân bổ sao 5★…1★, lọc theo mức sao hoặc “Có ảnh thực tế”, kèm phản hồi từ nhà vườn.
- **Nhà vườn (`/quan-ly/danh-gia`):** Chủ hộ và nhân viên vườn xem danh sách đánh giá đã xác minh (lọc `Chưa phản hồi` / `Đã phản hồi`); **chỉ chủ hộ (`artisan`)** mới gửi được một phản hồi công khai cho mỗi đánh giá.
- **BQL (`/quan-tri/danh-gia`):** Lọc theo trạng thái (`Đang hiển thị` / `Đã ẩn`), ẩn đánh giá vi phạm hoặc khôi phục lại kèm lý do bắt buộc; `farm_metrics` tự động tính lại sau kiểm duyệt.

## Luồng hoạt động đầu cuối

1. Khách mua mở chi tiết đơn → điền điểm, nhận xét và ảnh thực tế → trình duyệt gọi `POST /api/reviews` kèm `Idempotency-Key` UUID v4.
2. [ReviewsService](../../apps/api/src/modules/reviews/reviews.service.ts) khóa dòng `allocations` (`pessimistic_write`), kiểm tra quyền sở hữu yêu cầu, trạng thái đã kiểm nhận, cửa sổ 14 ngày qua [review-rules.ts](../../apps/api/src/modules/reviews/review-rules.ts) (`deliveryReferenceDate`, `isWithinReviewWindow`) và tính duy nhất mỗi phân bổ.
3. Sau khi lưu `reviews`, service gọi `FarmMetricsService.recalculateRatings` cập nhật `averageRating` / `reviewCount` trên `farm_metrics` và gửi thông báo `review.created` cho chủ nhà vườn.
4. Nếu người dùng đính kèm ảnh, frontend tải lên `POST /api/media` với `ownerType = 'review'` và `ownerId = review.id` theo chính sách tối đa 5 ảnh công khai.

## Chống tự giao dịch (QT-TK-11)

Quy tắc QT-TK-11 ([SRS](../srs.md)): vì một thành viên vừa mua vừa có thể bán, chủ và nhân viên của một nhà vườn (`user.farm.id`) không được giao dịch với chính nhà vườn đó. Backend trả 403 mã `OWN_FARM` qua `assertNotOwnFarm` ([farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts)); frontend chỉ đổi nút thành ghi chú "Sản phẩm của nhà vườn bạn" ([own-farm.tsx](../../apps/web/src/features/retail/own-farm.tsx), `useFarmRelation`). Kiểm thử: đang cập nhật.

Đánh giá: không đánh giá nhà vườn của mình, cả đánh giá đơn sỉ/lẻ lẫn đánh giá chuyến tham quan ([reviews.service.ts](../../apps/api/src/modules/reviews/reviews.service.ts)).

## Frontend

Lớp dữ liệu và lỗi theo trường: ảnh đính kèm đánh giá gửi qua `uploadReviewImages` trong [reviews/api.ts](../../apps/web/src/features/reviews/api.ts); form đánh giá và phản hồi của vườn hiện lỗi 422 cạnh ô qua `useWrite`. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

- [api.ts](../../apps/web/src/features/reviews/api.ts), [components.tsx](../../apps/web/src/features/reviews/components.tsx) (`ReviewForm`, `StorefrontReviews`), [manage.tsx](../../apps/web/src/features/reviews/manage.tsx) (`ArtisanReviewsPage`), [admin.tsx](../../apps/web/src/features/reviews/admin.tsx) (`AdminReviewsPage`) và [reviews.module.css](../../apps/web/src/features/reviews/reviews.module.css).
- Tích hợp vào [chi tiết đơn hàng](../../apps/web/src/features/orders/pages.tsx), [gian hàng nhà vườn](../../apps/web/src/features/artisans/pages.tsx), [thẻ hoa và chi tiết hoa](../../apps/web/src/features/catalog/components.tsx) và [điều hướng không gian làm việc](../../apps/web/src/features/workspace/navigation.ts).
- **Chế độ đánh giá rút gọn trên chi tiết hoa (`/hoa/:slug`):** `StorefrontReviews` hỗ trợ thuộc tính `preview` (đặt tiêu đề **Khách mua đánh giá nhà vườn**). Khi thu gọn, khối chỉ hiển thị điểm trung bình, số đánh giá xác thực, một nhận xét tiêu biểu (ưu tiên nhận xét có nội dung chữ) và nút **Xem tất cả đánh giá** (`aria-expanded`); bấm mở sẽ hiện đủ biểu đồ phân bố sao, bộ lọc, danh sách phân trang và đổi nút thành **Thu gọn đánh giá** (đồng thời đặt lại bộ lọc và trang).

### Hàng chờ kiểm duyệt

[Bảng đánh giá](../../apps/web/src/features/reviews/admin.tsx) mở ở bộ lọc **Đang hiển thị**. Đổi bộ lọc để tìm đánh giá đã ẩn. Mỗi dòng có năm sao (đọc được bằng trình đọc màn hình), ngữ cảnh đơn một dòng, nội dung, ảnh mở lớn ở bên phải và menu ẩn hoặc khôi phục. API kiểm tra quyền kiểm duyệt, lưu lý do và cập nhật điểm tổng hợp sau khi trạng thái đổi.

## Backend

### API và quyền

| Endpoint                                                         | Quyền                                               | Ghi chú                                                                                                                                                |
| ---------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/reviews`                                              | Khách mua (`@Idempotent(true)`)                     | Kiểm tra mua hàng thật (`403 VERIFIED_PURCHASE_REQUIRED`), hạn 14 ngày (`403 REVIEW_WINDOW_EXPIRED`), 1 đánh giá/phân bổ (`409 REVIEW_ALREADY_EXISTS`) |
| `GET /api/artisans/:slug/reviews`                                | Công khai                                           | Phân trang, `rating=1..5`, `withPhotos=1`, trả thêm `averageRating`, `reviewCount`, histogram `distribution`                                           |
| `GET /api/my/reviews`                                            | Chủ hộ (`artisan`) hoặc nhân viên (`artisan_staff`) | Lọc `reply=unreplied\|replied`, kèm tổng hợp `metrics`                                                                                                 |
| `POST /api/my/reviews/:id/reply`                                 | Chỉ chủ hộ (`artisan`)                              | Tối đa 1 phản hồi (`409 REVIEW_ALREADY_REPLIED`)                                                                                                       |
| `GET /api/admin/reviews`, `POST /api/admin/reviews/:id/moderate` | Kiểm duyệt và quản trị hệ thống                     | Ẩn/khôi phục với lý do bắt buộc, ghi `status_history` và tính lại `farm_metrics`                                                                       |

### Xử lý nghiệp vụ

- [FarmMetricsService](../../apps/api/src/modules/reviews/farm-metrics.service.ts) duy trì số liệu sống cho từng nhà vườn: `recalculateRatings` chạy khi tạo đánh giá hoặc BQL ẩn/khôi phục đánh giá; `recalculateOperations` cập nhật `completedOrdersCount`, `totalUnitsSold`, `onTimeDeliveryRate` và `medianResponseMinutes` mỗi khi kiểm nhận hoặc nộp chào giá.
- Hàm thuần [deriveFarmBadges](../../apps/api/src/modules/reviews/review-rules.ts) tính huy hiệu `verified` (đã duyệt), `onTime` (`onTimeDeliveryRate >= 95` với ít nhất 1 đơn hoàn tất) và `topRated` (`reviewCount > 0 && averageRating >= 4.5`).

## Dữ liệu và ràng buộc

- Bảng `farm_metrics` (`artisanId` PK + FK `artisan_profiles(id) ON DELETE CASCADE`) và `reviews` (`artisanId`, `buyerId`, `orderId`, `allocationId` có FK chuẩn; `uq_reviews_allocation` chỉ mục duy nhất từng phần bảo đảm tối đa một đánh giá mỗi phân bổ; các cột điểm 1–5 có ràng buộc `CHECK`), tạo trong [migration Phase 1](../../apps/api/src/database/migrations/1795564000000-phase1-commercial.ts).
- Chính sách ảnh `review` trong [ReviewsService](../../apps/api/src/modules/reviews/reviews.service.ts): `maxImages: 5`, `visibility: 'public'`, chủ sở hữu là `buyerId`, và đã đăng ký dọn rác định kỳ trong [MediaService.collectGarbage](../../apps/api/src/modules/media/media.service.ts).

## Cách kiểm tra và kết quả

- Unit test: [review-rules.spec.ts](../../apps/api/src/modules/reviews/review-rules.spec.ts).
- Integration test trên PostgreSQL thật: [commercial-phase1.test.mjs](../../tests/integration/commercial-phase1.test.mjs).
- E2E Playwright 390/1.440 px: [commercial-phase1.spec.ts](../../tests/e2e/commercial-phase1.spec.ts).
- Kết quả chạy tổng hợp sau cùng được ghi tại [development](../development.md#chay-va-kiem-tra-phase-1).

## Kiểm nhận và thời hạn cập nhật ảnh

Đơn thương mại mở quyền đánh giá sau khi phần hàng ở `confirmed` do khách kiểm nhận hoặc hệ thống chốt sau thời hạn. Số đơn hoàn tất, sản lượng và tỷ lệ đúng hẹn của nhà vườn cũng dùng trạng thái này. Kết quả giao và ảnh bàn giao vẫn theo dõi được ngay khi ở `delivered`.

Chỉ khách mua của đánh giá đang công bố có thể tải, xóa, sắp xếp hoặc đổi chú thích ảnh trong 14 ngày kể từ thời điểm tham chiếu của phần hàng. Đánh giá bị kiểm duyệt ẩn trả `403`. Hết cửa sổ trả `409 REVIEW_WINDOW_EXPIRED`. Backend kiểm tra lại dưới khóa đánh giá khi ghi ảnh để xử lý yêu cầu kiểm duyệt và tải ảnh đồng thời. Xem [ReviewsService](../../apps/api/src/modules/reviews/reviews.service.ts) và [ca hồi quy Phase 1](../../tests/integration/commercial-phase1.test.mjs).

## Đánh giá đơn bán lẻ và hộp mẫu

Khách gửi từ chi tiết [đơn bán lẻ](retail.md) đã hoàn tất trong 14 ngày kể từ bàn giao. `POST /api/reviews` nhận `retailOrderId` thay cho định danh phân bổ sỉ. Máy chủ khóa đơn, kiểm tra chủ sở hữu và trạng thái, rồi dùng chỉ mục duy nhất để giữ một đánh giá mỗi đơn. Đánh giá hiện nhãn **Đơn bán lẻ** hoặc **Hộp mẫu** và được tính vào điểm trung bình của vườn. Chỉ số số đơn và sản lượng hoàn tất có thêm đơn lẻ.

Seed demo thương mại tạo một đơn cúc Ông Lâm đã hoàn tất bằng COD rồi gửi đánh giá xác minh qua `ReviewsService`. Trang đánh giá nhà vườn và dải uy tín công khai đọc cùng `farm_metrics`; khi chưa có mẫu, các KPI tương ứng được ẩn thay vì hiển thị số 0.

## Đánh giá xác minh cho chuyến tham quan vườn (Phase 4)

- Bảng `reviews` mở rộng cột khóa ngoại `tourBookingId` (duy nhất một đánh giá cho mỗi vé đã hoàn tất) qua migration `1795820000000`.
- Khách mua sau khi vé chuyển sang `completed` gửi đánh giá tại `/ve-tham-quan/:code` qua [ReviewForm](../../apps/web/src/features/reviews/components.tsx) và [ReviewsService](../../apps/api/src/modules/reviews/reviews.service.ts); đánh giá hiển thị nhãn `"Tham quan vườn"` thay vì ngữ cảnh đơn hàng.
- [FarmMetricsService](../../apps/api/src/modules/reviews/farm-metrics.service.ts) gộp số chuyến tham quan đã `completed` vào `completedOrdersCount` của nhà vườn.

## Nhận xét theo trải nghiệm

[Dịch vụ tham quan](../../apps/api/src/modules/tourism/tourism.service.ts) chỉ tính nhận xét đã công bố gắn với vé hoàn tất của chính trải nghiệm đang xem. Danh sách và chi tiết trả `rating` làm tròn một chữ số và `reviewCount`. Chưa có nhận xét thì điểm là `null`. Chi tiết chỉ gửi sáu nhận xét mới nhất cùng ngày tham quan, tên hiển thị và lời đáp nếu có, không gửi mã vé hay mã tài khoản trong nhận xét. Bấm điểm ở đầu trang để tới phần nhận xét. [Kiểm thử tích hợp](../../tests/integration/commercial-phase4.test.mjs) đối chiếu kết quả sau khi đánh giá vé.

## Truy cập dữ liệu bằng entity (19/12/2026)

`reviews.service.ts` và `farm-metrics.service.ts` không còn SQL thô. Đơn lẻ và đặt tour được khóa bằng `lock: { mode: 'pessimistic_write' }`; phân bố sao dùng `GROUP BY` trong query builder. Chỉ số nhà vườn: điểm trung bình và tỷ lệ đúng hạn tính từ `SUM`/`COUNT` rồi làm tròn nửa lên bằng số nguyên (khớp `ROUND` của SQL); đếm số đơn bán lẻ hoàn tất (`COUNT(DISTINCT …)`) và tổng sản lượng bán lẻ được gộp trong một truy vấn tổng hợp trên đơn hàng; thời gian phản hồi trung vị (`PERCENTILE_CONT` trước đây, chỉ có ở PostgreSQL) nay tính ở TypeScript từ các cặp thời điểm gửi yêu cầu và nộp chào giá.

## Thông báo phản hồi đánh giá (20/12/2026)

- Trong [manage.tsx](../../apps/web/src/features/reviews/manage.tsx), kết quả gửi phản hồi công khai của nhà vườn hiển thị bằng toast (`notify.success`) thay cho dòng trạng thái nội tuyến.

## Thẻ đánh giá tách thành khối (20/12/2026)

[ReviewContent](../../apps/web/src/features/reviews/components.tsx) là phần thân dùng chung cho gian hàng công khai và trang [quản lý đánh giá](../../apps/web/src/features/reviews/manage.tsx): tên người đánh giá cùng năm sao, ngữ cảnh (đơn/vé) là nhãn, ba điểm Độ tươi/Đóng gói/Đúng hẹn là ba nhãn điểm nhỏ, nhận xét, ảnh, rồi khối “Phản hồi từ nhà vườn” có ngày và viền riêng. Chủ vườn bấm **Trả lời** để mở biểu mẫu cho đánh giá chưa phản hồi. Sau khi gửi, phần trả lời công khai thay cho biểu mẫu.

Trang quản lý lấy `metrics` từ `GET /api/my/reviews` và hiển thị điểm trung bình, số đơn hoàn tất và sản lượng đã bán trong một [dải số liệu](../../apps/web/src/features/analytics/kpi.tsx). Khi vùng nội dung dưới 365 px, điểm và số lượt đánh giá nằm trên hàng riêng. Hai số liệu còn lại chia đều hàng tiếp theo. [Kiểm thử đánh giá](../../tests/e2e/commercial-phase1.spec.ts) đối chiếu vị trí nhãn và giá trị với cột tương ứng ở 320 px.

## Đơn vị tiếng Việt trong nhãn ngữ cảnh (22/12/2026)

Nhãn `contextLabel` của đánh giá đơn sỉ dùng tên đơn vị tiếng Việt (`300 bó`, `1.300 cành`), kể cả dữ liệu demo tạo mới. Nhãn đã lưu trong CSDL không được sửa lại: CSDL demo đã seed cần nạp lại (`npm run db:seed:demo -- --force`, xóa dữ liệu hiện có) mới thấy nhãn mới.

## Danh sách kiểm duyệt gọn (22/12/2026, cập nhật 26/12/2026)

Trên `/quan-tri/danh-gia`, mỗi đánh giá gộp nhà vườn, người mua và ngày; ảnh thu nhỏ; mã nguồn tại [admin.tsx](../../apps/web/src/features/reviews/admin.tsx). Bình luận dùng `-webkit-line-clamp` và đo trực tiếp chiều cao tràn thực tế (`scrollHeight > clientHeight + 1` cùng `ResizeObserver`) để chỉ hiển thị nút **Đọc đủ** / **Thu gọn** khi đoạn chữ thật sự bị cắt ở độ rộng hiện tại. Bộ lọc mở mặc định ở **Đang hiển thị** không hiện nút **Xóa bộ lọc** thừa; nút chỉ xuất hiện khi người kiểm duyệt chuyển sang trạng thái khác mặc định (**Đã ẩn** hoặc **Tất cả trạng thái**).

## Phản hồi đánh giá trong Kênh nhà vườn (23/12/2026)

`/quan-ly/danh-gia` lọc Tất cả / Chưa trả lời / Đã trả lời qua tham số `phan-hoi`; chủ vườn bấm “Trả lời” để mở ô phản hồi ([manage.tsx](../../apps/web/src/features/reviews/manage.tsx)). Quyền và API không đổi.

Gian hàng chưa có đánh giá chỉ hiện một dòng “Chưa có đánh giá”, không vẽ phân bố sao và bộ lọc.

## Bố cục trang (23/12/2026)

Đánh giá của vườn: trên máy tính người mua và loại đơn ở trái, nội dung, ảnh và phản hồi ở phải; điện thoại xếp một cột.

Trên [StorefrontReviews](../../apps/web/src/features/reviews/components.tsx) ([reviews.module.css](../../apps/web/src/features/reviews/reviews.module.css)), truy vấn danh sách đánh giá dùng `placeholderData: keepPreviousData` để giữ nguyên danh sách và thanh lọc (`inert`, mờ nhẹ sau `120 ms` kèm trạng thái `Đang cập nhật đánh giá…`) khi đổi số sao, lọc có ảnh hoặc chuyển trang.
