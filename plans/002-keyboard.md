# 002 — Điều hướng ngay bằng bàn phím

- **Status** DONE
- **Commit** 37710e9
- **Severity** HIGH
- **Category** Tần suất và khả năng tiếp cận
- **Estimated scope** Bốn tệp React và CSS, khoảng 40 dòng.

## Vấn đề

`apps/web/src/components/card-transition.tsx:31` truyền `viewTransition` vô điều kiện. `apps/web/src/components/carousel.tsx:103` dùng `behavior: reduced ? 'auto' : 'smooth',` dù nhấn Enter. Điều hướng liên tục có thể phải đợi chuyển cảnh.

## Đích và quy ước

Không có thời gian chờ khi dùng phím. Giữ hiệu ứng ảnh cho con trỏ nếu không bật `(prefers-reduced-motion: reduce)`. Theo cách dọn listener trong useEffect tại `apps/web/src/app.tsx:73`. Không thêm thư viện.

## Cách làm

1. Trong Layout của app.tsx, lắng nghe keydown và pointerdown ở pha capture. Đặt data-input trên html là keyboard hoặc pointer, gỡ khi unmount.
2. Trong `apps/web/src/style.css` tắt transition, animation và scroll-behavior smooth khi html[data-input=keyboard]. Không tắt vòng focus.
3. Trong card-transition.tsx chỉ bật viewTransition từ pointerdown thật khi không giảm chuyển động, đặt lại khi nhấn phím. Giữ warm, focusHeading và tên chuyển cảnh hiện tại.
4. Trong carousel.tsx dùng cuộn instant khi giảm chuyển động hoặc nhập bằng bàn phím, vẫn cập nhật thông báo và vị trí focus.

## Giới hạn và xác minh

Không thay đích liên kết, phím tắt hay dữ liệu. Khi mã gốc đã đổi, đối chiếu lại trước khi sửa. Chạy `npm run typecheck` và `npm run ui:report -- --only pub-catalog`. Trên /hoa và /nha-vuon, thử Tab, Enter, Back rồi nhấp ảnh. Trong DevTools ở tốc độ 10% chỉ lần nhấp có chuyển cảnh. Bật giảm chuyển động, kiểm tra cả hai cách đều đi ngay. Thử tiếp bộ ảnh ở /lang-hoa. Đạt khi phím di chuyển ngay, focus đúng và không cuộn qua mục kế cận.
