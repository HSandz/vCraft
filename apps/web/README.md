# Frontend vBloom

**Trạng thái: khung môi trường đã chạy, chưa triển khai nghiệp vụ.** React SPA, Vite, React Router chế độ Data, TanStack Query, CSS Modules và TypeScript. Không có thư viện giao diện dựng sẵn. Phiên bản thật trong [package.json](package.json); lý do ở [kiến trúc](../../docs/architecture.md).

## Chạy và kiểm tra

Từ **gốc repo**, dùng Node 26.13.1/npm 11.20.0, cài `npm ci`, chuẩn bị `.env`, PostgreSQL và migration theo [hướng dẫn phát triển](../../docs/development.md):

```bash
npm run dev
npm run typecheck
npm run build
npm test
npm run test:e2e
```

`npm run dev` chạy cả API và web; `npm run dev:web` chỉ chạy Vite. Web mặc định ở http://127.0.0.1:5173; `WEB_PORT` đổi cổng web, `PORT` đổi đích proxy API trong [vite.config.ts](vite.config.ts). Không đưa bí mật vào biến `VITE_*` vì biến này có thể được gửi tới trình duyệt.

## Màn hình và luồng dữ liệu hiện có

[app.tsx](src/app.tsx) có bố cục chung, trang `/` kiểm tra môi trường và trang “không tìm thấy” cho URL khác. Trang chủ giải thích rõ tính năng chưa có, sau đó hiển thị trạng thái kết nối. TanStack Query gọi [apiFetch](src/lib/api.ts) với `/api/health`; Vite proxy sang API, hoặc gọi cùng địa chỉ gốc khi API phục vụ bản build production.

Backend đọc schema PostgreSQL và trả JSON. UI hiển thị đang tải, thành công hoặc lỗi, có nút thử lại; nút bị vô hiệu trong lúc tải. Không có danh sách nên trạng thái rỗng không áp dụng ở màn hình này. Thử lại cập nhật phần trạng thái, không tải lại tài liệu trang. CSS tự viết có focus bàn phím và bố cục co giãn; đã kiểm tra viewport 360 px và desktop bằng Chromium.

`apiFetch` giữ cookie cùng địa chỉ gốc, gắn `Accept: application/json`, chuyển lỗi thành `ApiError` để màn hình lấy mã HTTP và lỗi từng trường. Lệnh ghi JSON được gắn `Content-Type` và `X-vCraft-Request: 1`; FormData để trình duyệt tự đặt boundary multipart. Backend đã có endpoint ghi, phiên và chống giả mạo; frontend chưa có quản lý phiên hoặc màn hình nghiệp vụ để sử dụng chúng.

[main.tsx](src/main.tsx) gắn QueryClient và router vào React. Build nằm tại `dist/`, được API phục vụ khi `NODE_ENV=production`; `vite preview` chỉ phục vụ web nên không thay kiểm tra cả hai phía. Leaflet đã cài nhưng chưa có bản đồ, ghim hoặc yêu cầu tới OpenStreetMap.

## Tiếp tục triển khai

Đặt tính năng tại `src/features/<feature>/` theo tên trong kiến trúc; hiện chưa có code tính năng. Tách UI khỏi nghiệp vụ backend, dùng fetch chung và bổ sung validation giao diện theo form thật. Khi làm tính năng, cập nhật [docs tương ứng](../../docs/features/README.md), mô tả thao tác, dữ liệu, lỗi và kết quả kiểm tra. Trang môi trường chưa thay thế thiết kế showroom cuối cùng.
