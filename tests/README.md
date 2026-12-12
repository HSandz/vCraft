# Kiểm thử ứng dụng

**Đã có kiểm thử môi trường và kiểm thử nghiệp vụ** cho tài khoản, kiểm duyệt, danh mục, nhật ký lô/QR, báo giá, phân bổ, giao hàng, bản đồ, tin cộng đồng và phân quyền. Giới hạn đã biết (QR chưa quét bằng điện thoại thật, TC-08 chỉ thử tuần tự, chưa đo hiệu năng) ghi ở [coverage](../docs/coverage.md).

Từ gốc repo, kích hoạt Node theo [hướng dẫn phát triển](../docs/development.md), dùng `.env` local và khởi động hai CSDL bằng `npm run db:up`:

```bash
npm test
npm run test:integration
npm run db:migrate
npx playwright install chromium
npm run test:e2e
```

`npm run check` gồm lint, định dạng, kiểu, unit, tích hợp và build. Chromium có thể cần thư viện hệ thống trên Linux mới; CI dùng `npx playwright install --with-deps chromium`.

| Vị trí                                                                                                | Kiểm tra                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [API cạnh code](../apps/api/src/common/http.spec.ts) và các file `.spec.ts` khác trong `apps/api/src` | Cấu hình, DTO 422, trường lạ, lỗi 404/500 không lộ nội bộ; argon2id, sharp, QR hoạt động trên runtime thật                                                               |
| [Web cạnh fetch](../apps/web/src/lib/api.test.ts)                                                     | Header ghi, cookie cùng địa chỉ gốc, lỗi theo trường, lỗi proxy và 204                                                                                                   |
| [integration/environment.test.mjs](integration/environment.test.mjs)                                  | HTTP vào NestJS trên PostgreSQL riêng: repository/schema, migration lặp/đảo, rollback, 503 khi thiếu schema và JSON 404                                                  |
| [integration/auth-artisans.test.mjs](integration/auth-artisans.test.mjs)                              | Đăng ký, đăng nhập, phiên, CSRF, kiểm duyệt nhà vườn (khóa phiên bản, duyệt song song), phân quyền theo vai trò/trạng thái                                               |
| [integration/catalog-traceability.test.mjs](integration/catalog-traceability.test.mjs)                | Sản phẩm, lô, mốc nhật ký, QR theo lô, ảnh (kiểm tra đầu vào, resize, quyền xem ảnh riêng tư)                                                                            |
| [integration/quotations-orders.test.mjs](integration/quotations-orders.test.mjs)                      | Luồng báo giá sáu trạng thái, chấp nhận trùng/đồng thời, phân bổ nhiều hộ, giao hàng, hủy, hết hạn theo đồng hồ giả                                                      |
| [integration/artisan-work.test.mjs](integration/artisan-work.test.mjs)                                | `GET /api/my/work` (quyền, từng điều kiện, nhà vườn khác không thấy), `nextStep` ở danh sách khách mua, `referenceBundleSize`/`referenceProduct.bundleSize`              |
| [integration/community-map.test.mjs](integration/community-map.test.mjs)                              | Tin cộng đồng, bản đồ, lịch ghé thăm, thông báo                                                                                                                          |
| [e2e/environment.spec.ts](e2e/environment.spec.ts)                                                    | Chromium/API thật ở 1.280/768/360 px: KB-01, đọc/đổi lô KB-02, URL/filter/page, phiên/quyền/422, upload hai minh chứng; lỗi mạng bằng chặn request rồi tiếp tục API thật |

API dùng `tsc` biên dịch trước Vitest để giữ decorator metadata như production. [vitest.config.ts](../vitest.config.ts) chạy API đã biên dịch và test web; [cấu hình tích hợp](../vitest.integration.config.ts) chạy riêng theo thứ tự file. Không chạy nhiều tiến trình integration vào cùng CSDL: test có đảo migration. `TEST_DATABASE_URL` bắt buộc trỏ tên CSDL kết thúc `_test` và khác URL phát triển; container kiểm thử có dữ liệu tạm, khác volume phát triển.

[Playwright](../playwright.config.ts) tự chạy API production local ở cổng 3100 và đóng sau kiểm thử; web và API cùng địa chỉ gốc. **API chạy trên CSDL E2E riêng** (`E2E_DATABASE_URL`, container `db-e2e`, mặc định cổng 5435) và thư mục ảnh `.e2e/uploads/`, không phải CSDL phát triển hay CSDL integration: [e2e-prepare.mjs](../scripts/e2e-prepare.mjs) migrate và seed demo từ đầu mỗi lần chạy, và [e2e-database.mjs](../scripts/e2e-database.mjs) từ chối nếu đích không phải CSDL cục bộ `_e2e`. Cần `npm run db:up` trước. E2E gồm các luồng KB-01…KB-07 tạo lô, yêu cầu, chào giá, đơn, tin và tài khoản bằng giao diện thật (dữ liệu tạo ra nằm ở CSDL E2E và bị dựng lại ở lần sau), hộp xác nhận thao tác không hoàn tác ([confirm.ts](e2e/confirm.ts)), ô tiền, tiến trình yêu cầu, NT-ADM-02-5 (tin chứa script) và menu cuộn ngang trên điện thoại. [tec-03.spec.ts](e2e/tec-03.spec.ts) chạy riêng ở 390 và 1.440 px (project `tec03-390`, `tec03-1440`): nút không khóa để chặn kiểm tra, ô tiền, hộp xác nhận nêu chi tiết, nhãn giá và lý do hủy, chọn vị trí vườn trên bản đồ (chuột, chạm, bàn phím, nền lỗi), gợi ý không dấu, quy đổi bó↔cành, tự động điền, bảng “Việc cần làm” và “Đến lượt bạn”; dùng ảnh tile kiểm thử cho nền bản đồ, còn API và dữ liệu là thật. Tình huống chờ/lỗi/đếm 0 của số nhà vườn phù hợp được dựng bằng chặn mạng có chủ đích (trạng thái 0 vì demo mọi phân loại đều có vườn). [combobox.ts](e2e/combobox.ts) là hàm chọn gợi ý dùng chung. Đặt `E2E_SHOTS=<thư mục>` để lưu ảnh từng màn hình. [public-review.spec.ts](e2e/public-review.spec.ts) chụp 13 màn hình mỗi viewport (`/dang-ky/nha-vuon` đã thành chuyển hướng) vào test-results, kiểm font/tràn ngang/runtime/CSP; không commit ảnh sinh tự động. Viewport mobile là Chromium thu nhỏ, chưa phải kiểm tra điện thoại thật hoặc Safari/Firefox.

Kiểm thử không dùng controller hoặc dữ liệu giả thay chức năng: dữ liệu dựng bằng chính API. QR được kiểm tra là PNG và trỏ đúng địa chỉ lô; chưa quét bằng camera điện thoại thật.

**Vòng 9.** Integration thêm [complaints](integration/complaints.test.mjs) (QT-PB-17), [bid-extension](integration/bid-extension.test.mjs) (QT-BG-20), [landmarks](integration/landmarks.test.mjs) (QT-BD-10), [reallocation](integration/reallocation.test.mjs) (QT-PB-18, gồm cuộc đua xác nhận với giao hàng), [password-reset](integration/password-reset.test.mjs) (QT-TK-08, thư đi qua bộ gửi thư giả tiêm bằng `boot({ mail })`; `boot({ mail: false })` mô phỏng chưa cấu hình SMTP) và [buyer-turn](integration/buyer-turn.test.mjs) (bộ lọc “Đến lượt bạn”); `helpers.mjs` có thêm `openRequest`, `placeBid`, `makeOrder`. CSDL kiểm thử giữ dữ liệu giữa các lần chạy nên các ca đếm toàn bảng dọn bảng của mình trước; ca nào tạo nháp thiếu trường phải xóa lại để migration hoàn tác ở `environment.test.mjs` chạy được. E2E: [round9.spec.ts](e2e/round9.spec.ts) chạy ở 390 và 1.440 px (project `round9-390`, `round9-1440`), [password-reset.spec.ts](e2e/password-reset.spec.ts) chạy ở 390 px (project `reset-390`) qua Mailpit thật của Compose, đọc liên kết từ API HTTP của Mailpit (cần `npm run db:up`). Ca “chưa cấu hình SMTP” ở giao diện đổi phản hồi của `/api/auth/password-reset/status` (phía máy chủ được integration kiểm); các điểm khác dùng API và dữ liệu thật, bản đồ dùng ảnh tile giả như trước. Phép đếm ghim vườn ở `environment.spec.ts` nay loại ghim điểm chung bằng `:not(.landmark-marker)`; ý nghĩa giữ nguyên.

Công cụ kiểm tra repo nằm ở `scripts/tests/`. Chạy riêng bằng `python scripts/check_repository.py` và `python -m unittest discover -s scripts/tests -v`; đây là bằng chứng về cấu trúc/docs, không phải nghiệp vụ. Cập nhật [coverage](../docs/coverage.md) khi có bằng chứng đáp ứng yêu cầu.

## Kiểm tải nền bản đồ

[e2e/map-tiles.spec.ts](e2e/map-tiles.spec.ts) dùng PNG kiểm thử ở lớp request ảnh ngoài để tái hiện ổn định lỗi một phần và phục hồi, đồng thời kiểm `Referer` chỉ có origin dưới CSP production. API và dữ liệu nhà vườn vẫn thật. Chạy bằng `npx playwright test tests/e2e/map-tiles.spec.ts` sau build, hoặc chạy cùng `npm run test:e2e`. Không dùng bài này làm bằng chứng tải thành công tile thật; chẩn đoán mạng local ở [tính năng bản đồ](../docs/features/village-map.md#nguồn-tile-và-lỗi-kết-nối).

## Kiểm bộ demo mở rộng

[demo-enrichment.test.mjs](integration/demo-enrichment.test.mjs) tạo PostgreSQL tạm có tên riêng kết thúc `_test`, seed đầy đủ, bổ sung hai lần rồi xóa CSDL/thư mục ảnh tạm. Kiểm đủ nhóm/dạng, giữ mã QR, sáu trạng thái qua service, thumb thật và tính lặp không nhân bản/không đụng sản phẩm người dùng. Cần tài khoản CSDL test có quyền tạo CSDL; Compose local/CI đã dùng tài khoản này. Không chạy trên CSDL phát triển. `python scripts/verify_demo_images.py` (cần Pillow) kiểm 175 JPEG/pixel/hash/nguồn (156 ảnh seed, 19 ảnh nhận diện/tĩnh vật); không gọi 9Router trong kiểm thử.

## Nền thiết kế lại frontend

Lát 1 giữ bộ 128 ảnh AI và 29 nguồn Wikimedia. Lát 2 nối 47 ảnh Sunburst mới: 8 cảnh nhận diện, 11 đôi tay, 11 tĩnh vật và 17 công đoạn theo loài. Tổng 175 ảnh AI, trong đó 156 dùng cho seed và 19 đóng gói tĩnh cùng web; 29 nguồn Wikimedia vẫn giữ. Bài nguồn ảnh kiểm cả hai nhóm và đủ ID. `public-review.spec.ts` giữ 14 trang ở 360/768/1.280 px và thêm 390/1.440 px (70 ảnh mỗi lượt). Kiểm thêm Fraunces tiếng Việt và menu native bằng bàn phím/Escape/điều hướng trong [foundation.spec.ts](e2e/foundation.spec.ts). Kết quả triển khai ở [development](../docs/development.md).

Kiểm thử enrich còn đối chiếu tên theo tháng, mô tả riêng của bảy mốc, giờ ghé vườn hợp lý và snapshot nội dung qua hai lần nạp; giữ cả UUID ảnh, mã lô/QR và ảnh người dùng tải. Công cụ Python kiểm prompt gốc không đổi, bộ ảnh 175 mục, khổ dọc không kéo lớn và srcset ngang.

## Hai trang chữ ký (lát 3)

[home-season.test.mjs](integration/home-season.test.mjs) bổ sung hai ca TK-05 trên PostgreSQL thật: biên hôm nay/14/15/30/31 ngày, chuyển ngày Việt Nam qua Clock, loại lô nháp/thu hồi/chưa bắt đầu và các sản phẩm/hồ sơ/tài khoản không công khai. Tháng là hợp duy nhất, sắp tăng. Dữ liệu cũ của CSDL test được tạm ẩn rồi khôi phục để số đếm không phụ thuộc thứ tự file; không tác động CSDL dev.

[signature.spec.ts](e2e/signature.spec.ts) kiểm lịch 12 tháng theo API, tháng hiện tại, priority ảnh mở đầu, preload phông chỉ ở home, reduced motion, focus thước ngày, số chương theo API, QR có dữ liệu và print ẩn nội dung khác. Ca lỗi mạng chặn riêng home rồi thử lại API thật, bảo đảm hero vẫn hiển thị. [timeline.test.ts](../apps/web/src/features/traceability/timeline.test.ts) kiểm ngày lịch qua năm/ngày nhuận và mốc chuẩn bị trước bắt đầu. Số ảnh vẫn **175 AI + 29 nguồn Wikimedia**, ảnh duyệt vẫn **70 ảnh/14 trang/5 viewport**; ảnh checkpoint home/lot chọn bốn viewport theo brief. Kết quả thực chạy ở [development](../docs/development.md).
