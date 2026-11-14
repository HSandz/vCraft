# Backend vBloom

**Trạng thái: đã triển khai nghiệp vụ, xác thực phiên và phân quyền** theo từng module trong `src/modules/`. NestJS 12 chạy ESM, TypeORM 1 trên PostgreSQL, TypeScript với decorator metadata. Phiên bản ở [package.json](package.json); quy ước ở [kiến trúc](../../docs/architecture.md).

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

Một endpoint công khai là `GET /api/health`, không nhận dữ liệu ghi. Schema sẵn sàng trả `200 {"status":"ok","database":"ready"}`; schema chưa sẵn sàng trả `503 {"code":"SERVICE_UNAVAILABLE","message":"Dịch vụ tạm thời chưa sẵn sàng."}`. URL API không tồn tại trả JSON 404. Nếu không kết nối được PostgreSQL khi khởi động, API dừng thay vì báo sẵn sàng giả.

## Cách hoạt động và dữ liệu

[main.ts](src/main.ts) đọc cấu hình, đặt UTC và khởi động [app.ts](src/app.ts). App lắp TypeORM, Helmet, tiền tố `/api`, pipe DTO và filter lỗi. [HealthController](src/infrastructure/health.controller.ts) lấy repository của `ApplicationMetadata`, đọc khóa `schema` rồi phản hồi. Không dùng dữ liệu hardcode thay cho kiểm tra kết nối.

[database/options.ts](src/database/options.ts) dùng chung cho Nest và CLI migration: entity, migration, giao dịch migration và timezone UTC; `synchronize: false`, `migrationsRun: false`. [Migration đầu](src/database/migrations/1794614400000-initialize-environment.ts) tạo bảng `application_metadata` và một dấu schema, không có tài khoản/ảnh/sản phẩm giả. TypeORM quản lý bảng lịch sử `migrations`. Thay schema bằng migration kế tiếp; đăng ký entity/migration mới trong options, biên dịch rồi chạy CLI qua script. `npm run db:revert` đảo migration gần nhất ở CSDL phát triển; không tự dùng trên dữ liệu cần giữ.

[common/http.ts](src/common/http.ts) trả lỗi theo `code`, `message`, `fields` nếu có, che chi tiết lỗi nội bộ. Pipe DTO từ chối trường lạ và trả 422 theo trường. DTO nghiệp vụ nằm trong từng module; 409 kèm `current` cho xung đột phiên bản. Nháp báo giá nhận trường tùy chọn, chỉ khi gửi mới bắt buộc đầy đủ.

`npm run build` tạo `apps/api/dist` cùng `apps/web/dist`. `NODE_ENV=production npm start` từ gốc repo phục vụ cả web và API, hỗ trợ URL trực tiếp của SPA; chưa bao gồm hosting, proxy HTTPS hoặc cấu hình demo công khai.

## Giới hạn và bước tiếp theo

Backend có phiên cookie, guard mặc định bắt đăng nhập, CSRF, upload/resize, QR theo lô và các module nghiệp vụ. Controller nhận dữ liệu; service xử lý quyền, trạng thái và giao dịch; quy tắc thuần quyết định chuyển tiếp; entity/repository truy cập CSDL. Xem [docs tính năng](../../docs/features/README.md) để gọi API và hiểu dữ liệu.

Frontend hiện chỉ còn khung, chưa thể thao tác nghiệp vụ từ trình duyệt. Chưa có HTTPS, khóa ngoại CSDL hoặc đo tải; tệp ảnh chưa nguyên tử với rollback CSDL. Migration nháp cho phép null và từ chối hoàn tác khi còn nháp thiếu trường. Kết quả kiểm tra ở [development](../../docs/development.md#ket-qua).
