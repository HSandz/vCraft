# Kế hoạch chuyển động vBloom

Kế hoạch 001 và 002 dùng mốc mã nguồn trước khi sửa. Xem [kết quả kiểm tra và giới hạn](../docs/ui-design-review.md).

| Mã | Mục | Ưu tiên | Trạng thái |
| --- | --- | --- | --- |
| 001 | [Giữ bố cục ổn định khi cuộn](001-header-carousel.md) | HIGH | DONE |
| 002 | [Điều hướng ngay bằng bàn phím](002-keyboard.md) | HIGH | DONE |
| 003 | [Tài khoản thành viên chung, mở nhà vườn như mở shop](003-unified-accounts.md) | HIGH | IN PROGRESS |

## Đánh giá trước khi sửa

Vị trí tính từ `apps/web/src/` trong cây làm việc lúc rà soát. Hai kế hoạch trên có thể thực hiện độc lập. Ưu tiên 001 trước vì thanh điều hướng xuất hiện trên mọi trang. 002 phụ thuộc vào cách nhận diện thiết bị nhập trong khung ứng dụng.

| # | Severity | Category | Location | Finding | Fix summary |
| --- | --- | --- | --- | --- | --- |
| 1 | HIGH | Hiệu năng | `style.css:37`, `components/carousel.module.css:94` | Chuyển chiều cao và chiều rộng kích hoạt tính lại bố cục liên tục. | Dịch hàng công cụ và đổi tỷ lệ chấm bên trong nút cố định. |
| 2 | HIGH | Bàn phím | `components/card-transition.tsx:31`, `components/carousel.tsx:103` | Dùng phím vẫn chạy chuyển ảnh và cuộn mượt. | Chỉ dùng chuyển cảnh ảnh sau tương tác con trỏ, chuyển ngay khi dùng phím. |

Bốn cơ hội đã áp dụng cùng đợt gồm mở ô tìm tại chỗ, đưa ngăn trượt về đúng cạnh, nhấn rõ ngày trên vé và phối hợp thời điểm xuất hiện của chữ với ảnh đầu trang.
