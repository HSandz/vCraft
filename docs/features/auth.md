# Tài khoản và phân quyền

## Trạng thái và phạm vi

**Backend và frontend xác thực đã triển khai; màn hình quản trị tài khoản chờ giai đoạn BQL** (SEC-01; [SRS](../srs.md)). Đăng ký khách mua, đăng nhập/đăng xuất, đổi mật khẩu, phiên máy chủ, tạm khóa/mở khóa và phân quyền. Bằng chứng frontend chỉ dùng bộ kiểm tra hiện tại, không dùng kết quả của giao diện đã reset.

## Cách sử dụng và luồng dữ liệu hiện tại

Máy khách gọi `POST /api/auth/login`, nhận cookie HttpOnly rồi dùng cookie cho các API riêng tư. Mọi lệnh ghi cần `X-vCraft-Request: 1`. BQL tạm khóa tài khoản qua API quản trị: service khóa dòng tài khoản, hủy phiên, ghi lịch sử và cập nhật các yêu cầu/chào giá liên quan trong giao dịch. Cookie cũ nhận 401 ở lần gọi tiếp theo. Tài khoản BQL tạo bằng `npm run db:seed`.

## Frontend

Người dùng mở `/dang-nhap`, `/dang-ky` (khách mua) hoặc `/dang-ky/nha-vuon`. Đăng ký khách mua tạo phiên ngay; đăng ký nhà vườn gửi hồ sơ và minh chứng sau xác nhận, sau đó mời đăng nhập để theo dõi. `/tai-khoan` cho đổi mật khẩu; đăng xuất cần xác nhận và hủy phiên máy chủ.

[Trang xác thực](../../apps/web/src/features/auth/pages.tsx) tách [validation](../../apps/web/src/features/auth/validation.ts) và [API phiên](../../apps/web/src/features/auth/api.ts). Form giữ nội dung khi lỗi, báo 422 cạnh trường; chuẩn hóa email, số điện thoại +84/84, kiểm tra đầu số, độ dài và mật khẩu chữ/số. Đăng ký nhà vườn gửi multipart trường `files`, giới hạn 1–5 ảnh và có tiến trình XHR, giữ header `X-vCraft-Request`. Cookie HttpOnly do backend quản lý; frontend không lưu token.

[Router và khung trang](../../apps/web/src/app.tsx) dùng phiên để hiển thị điều hướng vai trò. Mở URL riêng tư chưa đăng nhập chuyển tới `/dang-nhap?tiep-tuc=...`, sau đăng nhập quay về cả đường dẫn và query ban đầu. URL quay lại chỉ chấp nhận đường dẫn nội bộ. Sai vai trò hiện 403 trong khung chung. TanStack Query xóa cache riêng tư khi đổi phiên hoặc đăng xuất. Các URL thông báo đã được khai báo đúng nhưng màn hình công việc nhà vườn, khách mua và BQL hiện chỉ có thông báo đang chuẩn bị; đây không phải UI nghiệp vụ hoàn thành.

Lớp API giữ `fields` và `current` của server. Bản hiện tại chưa có form chào giá, phương án hoặc duyệt hồ sơ nên chưa có thao tác gửi `version`; phần đó chờ duyệt nhận diện. HTTP 4xx không tự thử lại; lỗi mạng/5xx thử lại tối đa hai lần rồi có nút thử lại. E2E dùng phiên thật, kiểm tra quay lại URL, 403 sai vai trò, đăng xuất, validation và lỗi email trùng 422 không tạo tài khoản mới.

[Quản lý tài khoản](../../apps/web/src/features/auth/admin.tsx) lọc theo tên/email, vai trò và trạng thái. BQL khóa kèm lý do, mở khóa hoặc yêu cầu mật khẩu tạm thời. API đóng phiên liên quan. Mật khẩu tạm thời chỉ nằm trong bộ nhớ của màn hình và có nút ẩn.

## Backend

| Endpoint | Quyền | Mô tả |
| --- | --- | --- |
| `POST /api/auth/register` | công khai | Tạo khách mua, đăng nhập luôn; email trùng (khác kiểu chữ) → 422 tại `email` |
| `POST /api/auth/login` | công khai | Cookie `vb_session` HttpOnly, SameSite=Lax (Secure khi `PUBLIC_BASE_URL` là https). Sai → 401 chung (QT-TK-03); 5 lần sai trong 15 phút → 429 |
| `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` | mọi trạng thái đăng nhập | Đổi mật khẩu hủy các phiên khác, giữ phiên hiện tại |
| `GET /api/admin/accounts`, `POST …/:id/suspend|unsuspend|reset-password` | BQL | Chỉ khách mua và nhà vườn; tạm khóa cần lý do |

Cơ chế ([auth.guard.ts](../../apps/api/src/modules/auth/auth.guard.ts)): guard toàn cục chạy theo thứ tự phiên → trạng thái tài khoản → vai trò (QT-CH-01); endpoint mặc định cần đăng nhập và tài khoản **Hoạt động**, endpoint công khai đánh dấu `@Public()`, nhóm endpoint phần đăng ký của nhà vườn mở thêm `@AllowStatuses('pending','rejected')`. Mỗi yêu cầu nạp lại phiên và tài khoản từ CSDL nên duyệt/khóa có hiệu lực ngay (QT-TK-10). Phiên hết hạn sau 24 giờ không hoạt động; CSDL chỉ giữ SHA-256 của mã phiên (`sessions`). Mật khẩu băm argon2id ([password.ts](../../apps/api/src/modules/auth/password.ts)). Mọi lệnh ghi thiếu header `X-vCraft-Request: 1` bị `403 CSRF_REJECTED`. Khi email không tồn tại, hệ thống vẫn băm một mật khẩu giả để thời gian phản hồi không lộ email. Mẫu Observer ([account-events.ts](../../apps/api/src/modules/auth/account-events.ts)) cho phép `quotations` phản ứng khi tạm khóa mà `auth` không biết về báo giá.

## Dữ liệu và ràng buộc

`accounts` (email duy nhất, lưu chữ thường; vai trò `buyer|artisan|admin`; trạng thái `pending|rejected|active|suspended`; đếm lần đăng nhập sai) và `sessions` (băm mã phiên duy nhất, `lastActiveAt`). Lịch sử đổi trạng thái ghi ở `status_history` dùng chung. Chỉ mục duy nhất ở CSDL là chốt chặn cuối cho email trùng khi hai đăng ký chạy song song.

## Quyết định thiết kế

Phiên ở máy chủ thay JWT để hủy ngay khi đăng xuất/khóa/đổi mật khẩu (QT-TK-04, [kiến trúc](../architecture.md)). Không bật CORS: web và API cùng địa chỉ gốc, cookie SameSite=Lax cộng header tùy biến ngăn giả mạo yêu cầu.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [auth-artisans.test.mjs](../../tests/integration/auth-artisans.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Đăng nhập sai, CSRF, hủy phiên, vai trò, trạng thái chờ duyệt và kiểm duyệt đồng thời. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend phần công khai/xác thực đã có; nghiệm thu người dùng và các luồng quản lý đầy đủ còn chờ. HTTPS và môi trường triển khai chưa chốt. Chưa có quên mật khẩu qua email; giới hạn đăng nhập sai theo tài khoản, chưa theo IP.

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Bố cục đăng nhập, đăng ký, tài khoản và trang chờ đã có ở lát 6.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.


## Màn hình xác thực và tài khoản (lát 6)

Ảnh đôi tay gói hoa nằm cạnh form đăng nhập, đăng ký và đổi mật khẩu. Trên điện thoại ảnh thành dải 160 px ở trên. Header ẩn lối đăng nhập trên các URL xác thực khi chưa có phiên, để khách dùng form hoặc lối chuyển đăng ký ngay bên dưới. Lỗi 422, dữ liệu đang nhập, xác nhận ảnh, tiến trình upload và chuyển về URL ban đầu vẫn đi qua luồng mô tả ở trên.

Trang giữ chỗ dùng nền sương và tem trống. Nội dung nêu phần công việc đang chuẩn bị theo URL. `Protected` vẫn kiểm tra phiên và vai trò trước khi hiển thị.

Tiêu đề thẻ trình duyệt phân biệt đăng nhập, hai loại đăng ký, tài khoản và từng route giữ chỗ theo vai trò.

Ảnh đôi tay trong khung đăng nhập và đăng ký có khai báo kích cỡ phù hợp khi khung desktop cao, tránh chọn ảnh nguồn thấp hơn vùng hiển thị.

Ô mật khẩu có nút hiện mật khẩu, dùng giá trị và autocomplete đang có. Ô chọn loại hoa là select gốc có chevron riêng. Vùng ảnh minh chứng nhận tệp qua nút chọn hoặc kéo thả, cùng qua bước kiểm loại, kích cỡ và số lượng trước khi gửi. Các lỗi kiểm tra từ API vẫn gắn với trường tương ứng.

## Vòng sửa 5 (20/11/2026 — S-12, S-14, TK-35)

- **Ổn định thanh điều hướng header (S-12):** [chrome.module.css](../../apps/web/src/components/chrome.module.css) bố trí header desktop theo lưới ba cột cố định (`1fr auto 1fr`) nên khi `SiteHeader` ẩn nút “Đăng nhập” ở `/dang-nhap`, `/dang-ky` và `/dang-ky/nha-vuon`, cụm liên kết chính vẫn giữ nguyên vị trí giữa trang (E2E trong [header-hero.spec.ts](../../tests/e2e/header-hero.spec.ts)).
- **Cân dòng tiêu đề ảnh và token chữ (S-14, TK-35):** Dòng chữ trên ảnh minh họa của màn hình xác thực dùng `text-wrap: balance` và [pages.module.css](../../apps/web/src/features/auth/pages.module.css) sử dụng các biến cỡ chữ định nghĩa tại [style.css](../../apps/web/src/style.css).

## Gợi ý mật khẩu khi đăng ký (P-7)

[Biểu mẫu đăng ký](../../apps/web/src/features/auth/pages.tsx) hiện gợi ý độ dài và định dạng dưới mật khẩu. Khi trường có lỗi, biểu mẫu thay gợi ý bằng lỗi và cập nhật mô tả truy cập của trường.

## Không gian làm việc và cài đặt (TK-36…TK-38)

Liên kết đăng nhập trong header mang theo URL công khai qua `tu` cho khách mua. URL bảo vệ tiếp tục dùng `tiep-tuc` và được ưu tiên sau xác thực. Nếu vào thẳng, khách mua mở danh sách yêu cầu. Nhà vườn hoạt động và BQL mở tổng quan riêng; hồ sơ chờ duyệt hoặc bị từ chối mở màn hình hồ sơ với trạng thái/lý do do phiên API trả về.

[Khung không gian](../../apps/web/src/features/workspace/layout.tsx) dùng điều hướng bên trái hoặc dải liên kết cuộn ngang trên điện thoại. Trang sai vai trò có liên kết về không gian của tài khoản. Màn hình `/tai-khoan` đọc thông tin từ phiên và gửi mật khẩu qua `POST /api/auth/change-password`. Sau khi đổi, biểu mẫu xóa giá trị nhập và làm mới phiên.
