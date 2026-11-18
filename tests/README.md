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
| [integration/community-map.test.mjs](integration/community-map.test.mjs)                              | Tin cộng đồng, bản đồ, lịch ghé thăm, thông báo                                                                                                                          |
| [e2e/environment.spec.ts](e2e/environment.spec.ts)                                                    | Chromium/API thật ở 1.280/768/360 px: KB-01, đọc/đổi lô KB-02, URL/filter/page, phiên/quyền/422, upload hai minh chứng; lỗi mạng bằng chặn request rồi tiếp tục API thật |

API dùng `tsc` biên dịch trước Vitest để giữ decorator metadata như production. [vitest.config.ts](../vitest.config.ts) chạy API đã biên dịch và test web; [cấu hình tích hợp](../vitest.integration.config.ts) chạy riêng theo thứ tự file. Không chạy nhiều tiến trình integration vào cùng CSDL: test có đảo migration. `TEST_DATABASE_URL` bắt buộc trỏ tên CSDL kết thúc `_test` và khác URL phát triển; container kiểm thử có dữ liệu tạm, khác volume phát triển.

[Playwright](../playwright.config.ts) tự chạy API production local ở cổng 3100 và đóng sau kiểm thử; web và API cùng địa chỉ gốc. CSDL phát triển phải đã migrate và seed demo. E2E hiện kiểm nền/công khai; chưa kiểm luồng tạo lô, báo giá, đơn và kiểm duyệt đầy đủ. [public-review.spec.ts](e2e/public-review.spec.ts) chụp 14 màn hình mỗi viewport vào test-results, kiểm font/tràn ngang/runtime/CSP; không commit ảnh sinh tự động. Đăng ký dùng email demo có sẵn để kiểm lỗi 422/multipart mà không tạo thêm tài khoản; các bài không xóa hoặc reset dữ liệu phát triển. Viewport mobile là Chromium thu nhỏ, chưa phải kiểm tra điện thoại thật hoặc Safari/Firefox.

Kiểm thử không dùng controller hoặc dữ liệu giả thay chức năng: dữ liệu dựng bằng chính API. QR được kiểm tra là PNG và trỏ đúng địa chỉ lô; chưa quét bằng camera điện thoại thật.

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
