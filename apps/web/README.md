# Frontend vBloom

**Trạng thái: nền tảng và triển lãm công khai đã triển khai, chờ duyệt nhận diện trước khi làm màn hình quản lý.** React/Vite, React Router Data, TanStack Query và CSS Modules tự viết. Không có mock nghiệp vụ, giỏ hàng hay thanh toán. Backend giữ nguyên; danh sách và form gọi API thật.

## Chạy và kiểm tra

Từ gốc repo với Node 26.13.1/npm 11.20.0 và CSDL đã migrate/nạp demo theo [development](../../docs/development.md):

```bash
npm run dev
npm run check
npm run test:e2e
python scripts/check_repository.py
```

Vite ở http://127.0.0.1:5173 chuyển `/api` tới API. `npm run test:e2e` build rồi chạy API production cổng 3100, có Helmet CSP. Cần dữ liệu demo thật để kiểm KB-01/phần đọc KB-02; không tự reset dữ liệu. E2E chạy Chromium 1.280, 768 và 360 px. [Bộ ảnh duyệt](../../tests/e2e/public-review.spec.ts) chụp 14 màn hình cho mỗi kích thước vào `test-results/`, kèm kiểm tra font, tràn ngang, lỗi runtime/CSP. Ảnh là artifact sinh lại, không commit vào Git.

## Màn hình và cách dùng

| URL                                                         | Nội dung                                                           |
| ----------------------------------------------------------- | ------------------------------------------------------------------ |
| `/`                                                         | Triển lãm, hoa trong tháng, nhà vườn, lứa hoa, tin mới             |
| `/hoa`, `/hoa/:slug`                                        | Bộ lọc trong URL, chi tiết, ảnh, giá tham khảo, chọn lô và nhật ký |
| `/nha-vuon`, `/nha-vuon/:slug`                              | Câu chuyện, chứng nhận, lịch/hoạt động tham quan, sản phẩm         |
| `/ban-do`                                                   | Leaflet, ghim trạng thái, popup, lọc và danh sách dự phòng         |
| `/lo/:code`, `/tra-cuu`                                     | Truy xuất không đăng nhập và nhập mã trên tem                      |
| `/tin-tuc`, `/tin-tuc/:slug`                                | Tin được phép xem, văn bản an toàn, thời gian áp dụng              |
| `/nguon-anh`                                                | Tác giả, nguồn, giấy phép và thay đổi ảnh demo; giấy phép font     |
| `/dang-nhap`, `/dang-ky`, `/dang-ky/nha-vuon`, `/tai-khoan` | Phiên, đăng ký hai vai trò, minh chứng, đổi mật khẩu               |

Các URL backend ghi trong thông báo đã có route bảo vệ theo vai trò. Ngoài xác thực, chúng hiện hiển thị không gian đang chuẩn bị; không được coi là màn hình nghiệp vụ đã triển khai. Nút yêu cầu báo giá từ hoa/vườn giữ tham chiếu trong query để tiếp tục sau duyệt nhận diện.

## Lần theo code và luồng dữ liệu

[app.tsx](src/app.tsx) giữ khung chung, điều hướng, trạng thái demo và khai báo route lazy. [main.tsx](src/main.tsx) đặt QueryClient/RouterProvider; 4xx không retry, mạng/5xx có thử lại hữu hạn. [api.ts](src/lib/api.ts) giữ cookie cùng origin, header `X-vCraft-Request`, lỗi `fields/current`; multipart có XHR riêng để báo tiến trình byte gửi.

Mỗi thư mục `src/features/` tách `api.ts`, trang, CSS Modules và validation khi có form. Tên theo tám tính năng trong kiến trúc; sáu tính năng đã có code ở mốc này. [components](src/components/) chứa nút, form, trạng thái, xác nhận và chọn nhiều ảnh. Ví dụ: lọc loại hoa đổi URL → catalog/api chuyển tên query → `/api/products` lọc/phân trang trong CSDL → Query cập nhật riêng lưới; chọn lô gọi `/api/trace/:code` → dùng lại nhật ký trên sản phẩm và trang QR.

[scripts/build.mjs](scripts/build.mjs) đặt `NODE_ENV=production` trước khi Vite đọc cấu hình để `.env` chung của API không đưa runtime React phát triển vào bundle. Không đổi cấu hình backend.

Token nhận diện trong [style.css](src/style.css), kế hoạch/tự rà trong [kiến trúc](../../docs/architecture.md#nhận-diện-frontend-vbloom). Phudu (tiêu đề) và Momo Trust Sans (phần chữ còn lại) có đủ dấu Việt, tự host WOFF2, kèm SIL OFL; CSS dùng qua biến `--font-heading` và `--font-body`. Leaflet chỉ tải tại route bản đồ; dùng divIcon nên không cần ảnh icon mặc định. Ảnh danh sách/lưới/popup là thumb tải trễ; large dành cho chi tiết/ảnh đang chọn. Nội dung tin dùng text node React, popup dùng textContent. Trang `/nguon-anh` ghi rõ 128 ảnh AI Sunburst/CC0 cùng nguồn Wikimedia; demo đầy đủ và lệnh nạp bổ sung ở [development](../../docs/development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Giới hạn

Chưa có UI quản lý nhà vườn/sản phẩm/lô, ghi nhật ký, tem in, yêu cầu/chào giá/phương án/đơn, BQL và thông báo. Chưa kiểm camera, điện thoại thật, HTTPS hay nghiệm thu người dùng. Tile OSM cần mạng; khi lỗi vẫn có danh sách và thử lại. Dữ liệu demo hiện tại có thể chứa lô kiểm thử của các lần chạy trước; frontend hiển thị đúng API, không lọc giấu chúng. Build nền khoảng 366,8 kB và Leaflet lazy khoảng 155,8 kB, không còn cảnh báo 500 kB; chưa có số đo hiệu năng mạng toàn bộ 344 sản phẩm.
