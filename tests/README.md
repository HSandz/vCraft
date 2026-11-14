# Kiểm thử ứng dụng

**Đã có kiểm thử môi trường, chưa có kiểm thử nghiệp vụ.** Các kết quả này kiểm chứng nền tảng và dependency, không thay bằng chứng cho tài khoản, báo giá, đơn hàng, ảnh hay QR theo lô.

Từ gốc repo, kích hoạt Node theo [hướng dẫn phát triển](../docs/development.md), dùng `.env` local và khởi động hai CSDL bằng `npm run db:up`:

```bash
npm test
npm run test:integration
npm run db:migrate
npx playwright install chromium
npm run test:e2e
```

`npm run check` gồm lint, định dạng, kiểu, unit, tích hợp và build. Chromium có thể cần thư viện hệ thống trên Linux mới; CI dùng `npx playwright install --with-deps chromium`.

| Vị trí | Kiểm tra |
| --- | --- |
| [API cạnh code](../apps/api/src/common/http.spec.ts) và các file `.spec.ts` khác trong `apps/api/src` | Cấu hình, DTO 422, trường lạ, lỗi 404/500 không lộ nội bộ; argon2id, sharp, QR hoạt động trên runtime thật |
| [Web cạnh fetch](../apps/web/src/lib/api.test.ts) | Header ghi, cookie cùng địa chỉ gốc, lỗi theo trường, lỗi proxy và 204 |
| [integration/environment.test.mjs](integration/environment.test.mjs) | HTTP vào NestJS trên PostgreSQL riêng: repository/schema, migration lặp/đảo, rollback, 503 khi thiếu schema và JSON 404 |
| [e2e/environment.spec.ts](e2e/environment.spec.ts) | Chromium với API/CSDL thật: readiness, thử lại tại chỗ, URL trực tiếp/404, không tràn ngang ở desktop và 360 px; mô phỏng lỗi mạng bằng cách chặn request health |

API dùng `tsc` biên dịch trước Vitest để giữ decorator metadata như production. [vitest.config.ts](../vitest.config.ts) chạy API đã biên dịch và test web; [cấu hình tích hợp](../vitest.integration.config.ts) chạy riêng theo thứ tự file. Không chạy nhiều tiến trình integration vào cùng CSDL: test có đảo migration. `TEST_DATABASE_URL` bắt buộc trỏ tên CSDL kết thúc `_test` và khác URL phát triển; container kiểm thử có dữ liệu tạm, khác volume phát triển.

[Playwright](../playwright.config.ts) tự chạy API production local ở cổng 3100 và đóng sau kiểm thử; web và API cùng địa chỉ gốc. CSDL phát triển phải đã migrate; các ca E2E hiện chỉ đọc dữ liệu nền tảng. Viewport mobile là Chromium thu nhỏ, chưa phải kiểm tra điện thoại thật hoặc Safari/Firefox.

Không dùng controller hoặc dữ liệu thử nghiệm để thay chức năng. Kiểm thử quyền/chủ sở hữu, khóa và phiên bản cạnh tranh, nhiều hộ cùng nhận đơn, validation nghiệp vụ, upload và truy xuất lô sẽ được thêm cùng từng lát cắt. Kiểm thử QR hiện chỉ chứng minh thư viện sinh được PNG, chưa giải mã QR hoặc xác minh nội dung đúng lô.

Công cụ kiểm tra repo nằm ở `scripts/tests/`. Chạy riêng bằng `python scripts/check_repository.py` và `python -m unittest discover -s scripts/tests -v`; đây là bằng chứng về cấu trúc/docs, không phải nghiệp vụ. Cập nhật [coverage](../docs/coverage.md) khi có bằng chứng đáp ứng yêu cầu.
