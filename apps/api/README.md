# Backend vBloom

**Trạng thái: khung môi trường đã chạy, chưa có nghiệp vụ hoặc xác thực.** NestJS 12 chạy ESM, TypeORM 1 trên PostgreSQL, TypeScript với decorator metadata. Phiên bản ở [package.json](package.json); quy ước ở [kiến trúc](../../docs/architecture.md).

## Chạy và kiểm tra

Từ **gốc repo**, chuẩn bị Node 26.13.1/npm 11.20.0 và `.env` theo [hướng dẫn phát triển](../../docs/development.md):

```bash
npm ci
npm run db:up
npm run db:migrate
npm run dev:api
```

API mặc định chỉ nghe `127.0.0.1:3000`; `HOST`, `PORT`, `DATABASE_URL`, `NODE_ENV` đọc từ `.env` ở gốc repo. Thiếu URL, sai driver hoặc port làm tiến trình từ chối khởi động. `npm run dev` chạy API cùng web; `npm run check` kiểm tra đầy đủ, cần hai CSDL đang hoạt động.

```bash
curl -i http://127.0.0.1:3000/api/health
npm run test:integration
```

Endpoint công khai duy nhất hiện có là `GET /api/health`, không nhận dữ liệu ghi. Schema sẵn sàng trả `200 {"status":"ok","database":"ready"}`; schema chưa sẵn sàng trả `503 {"code":"SERVICE_UNAVAILABLE","message":"Dịch vụ tạm thời chưa sẵn sàng."}`. URL API không tồn tại trả JSON 404. Nếu không kết nối được PostgreSQL khi khởi động, API dừng thay vì báo sẵn sàng giả.

## Cách hoạt động và dữ liệu

[main.ts](src/main.ts) đọc cấu hình, đặt UTC và khởi động [app.ts](src/app.ts). App lắp TypeORM, Helmet, tiền tố `/api`, pipe DTO và filter lỗi. [HealthController](src/infrastructure/health.controller.ts) lấy repository của `ApplicationMetadata`, đọc khóa `schema` rồi phản hồi. Không dùng dữ liệu hardcode thay cho kiểm tra kết nối.

[database/options.ts](src/database/options.ts) dùng chung cho Nest và CLI migration: entity, migration, giao dịch migration và timezone UTC; `synchronize: false`, `migrationsRun: false`. [Migration đầu](src/database/migrations/1794614400000-initialize-environment.ts) tạo bảng `application_metadata` và một dấu schema, không có tài khoản/ảnh/sản phẩm giả. TypeORM quản lý bảng lịch sử `migrations`. Thay schema bằng migration kế tiếp; đăng ký entity/migration mới trong options, biên dịch rồi chạy CLI qua script. `npm run db:revert` đảo migration gần nhất ở CSDL phát triển; không tự dùng trên dữ liệu cần giữ.

[common/http.ts](src/common/http.ts) trả lỗi theo `code`, `message`, `fields` nếu có, che chi tiết lỗi nội bộ. Pipe DTO từ chối trường lạ và trả 422 theo trường. Hiện chưa có DTO nghiệp vụ: kiểm thử controller riêng xác minh cơ chế này; controller kiểm thử không được đăng ký ở runtime. Lỗi 409 kèm dữ liệu mới nhất sẽ cần mở rộng khi có module dùng phiên bản.

`npm run build` tạo `apps/api/dist` cùng `apps/web/dist`. `NODE_ENV=production npm start` từ gốc repo phục vụ cả web và API, hỗ trợ URL trực tiếp của SPA; chưa bao gồm hosting, proxy HTTPS hoặc cấu hình demo công khai.

## Giới hạn và bước tiếp theo

Đã cài và chạy smoke test cho sharp, argon2id và qrcode. Chưa có upload, lưu ảnh, QR theo lô, tài khoản, seed BQL, session cookie, guard quyền hoặc chống giả mạo ở backend. Chưa có API ghi nghiệp vụ. Cơ chế phiên, mặc định bắt đăng nhập và quyền phải được bổ sung theo KT-03/KT-04 trước các endpoint ghi đầu tiên; không tạo phiên giả để thay CSDL.

Module nghiệp vụ nằm trong `src/modules/<feature>/`, tên khớp docs. Controller nhận dữ liệu, service xử lý ca sử dụng/giao dịch/quyền sở hữu, quy tắc thuần quyết định trạng thái, entity/repository truy cập dữ liệu. Không thêm bảng nghiệp vụ trong migration nền tảng khi chưa làm luồng liên quan. Bước tiếp theo là tài khoản và kiểm duyệt nhà vườn; cập nhật [docs tính năng](../../docs/features/README.md) trong cùng tác vụ.
