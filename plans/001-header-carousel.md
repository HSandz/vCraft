# 001 — Giữ bố cục ổn định khi cuộn

- **Status** DONE
- **Commit** 37710e9
- **Severity** HIGH
- **Category** Hiệu năng
- **Estimated scope** Ba tệp CSS, khoảng 35 dòng.

## Vấn đề

Ở `apps/web/src/style.css:37`, `transition: --header-h 180ms ease;` thay đổi chiều cao kế thừa mỗi khung hình. Ở `apps/web/src/components/carousel.module.css:94`, `width var(--dur-1) var(--ease-out-soft),` thay đổi kích thước chấm từ 10 thành 24 px.

## Đích và quy ước

Dùng `--dur-1: 160ms` và `--ease-out-soft: cubic-bezier(0.22, 1, 0.36, 1)` của `apps/web/src/style.css:112`. Dùng CSS Modules như `apps/web/src/components/ornament/season-wheel.module.css:59`.

## Cách làm

1. Bỏ chuyển tiếp và đăng ký @property của --header-h. Giữ mốc thu gọn, khoảng đệm cố định và chiều cao 96/64 px, 80/60 px trên điện thoại.
2. Trong `apps/web/src/components/chrome.module.css`, dùng chiều cao thực cho header. Đặt .headerInner cao bằng --header-compact và dịch dọc bằng `translateY(calc((var(--header-h) - var(--header-compact)) / 2))`. Chỉ chuyển tiếp transform 160ms theo đường cong trên khi không yêu cầu giảm chuyển động. Không dịch chính header vì có hộp thoại.
3. Trong carousel.module.css giữ chấm 10 px, thay width 24 px bằng transform scaleX(2.4) với cùng thời lượng. Khi giảm chuyển động, phân biệt bằng màu, bỏ chuyển tiếp biến hình.

## Giới hạn và xác minh

Giữ nguyên API, thư viện và DOM. Nếu mã gốc đã thay đổi, đối chiếu lại trước khi sửa. Chạy `npm run build`, `npx playwright test tests/e2e/header-hero.spec.ts` với CSDL E2E riêng. Trong DevTools ở tốc độ 10%, cuộn qua lại mốc 24 px và bấm liên tiếp các chấm. Đạt khi thanh điều hướng không nhảy, thước ngày vẫn áp sát, kích thước nút không đổi, giảm chuyển động vẫn thấy chấm được chọn.
