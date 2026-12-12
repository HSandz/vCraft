# Tài khoản và phân quyền

## Trạng thái và phạm vi

**Backend và luồng tài khoản theo vai trò đã triển khai** (SEC-01; [SRS](../srs.md)). Bao gồm đăng ký, đăng nhập/đăng xuất, đích vào theo vai trò, cài đặt mật khẩu, xử lý sai vai trò và công cụ BQL khóa/mở khóa/đặt mật khẩu.

## Cách sử dụng và luồng dữ liệu hiện tại

Máy khách gọi `POST /api/auth/login`, nhận cookie HttpOnly rồi dùng cookie cho các API riêng tư. Mọi lệnh ghi cần `X-vCraft-Request: 1`. BQL tạm khóa tài khoản qua API quản trị: service khóa dòng tài khoản, hủy phiên, ghi lịch sử và cập nhật các yêu cầu/chào giá liên quan trong giao dịch. Cookie cũ nhận 401 ở lần gọi tiếp theo. Tài khoản BQL tạo bằng `npm run db:seed`.

## Frontend

Khi vùng nội dung rộng từ 665 px, [trang tài khoản](../../apps/web/src/features/auth/pages.tsx) đặt mục lục cố định khi cuộn bên cạnh các biểu mẫu. Thử mở Quyền riêng tư rồi chọn Hồ sơ để trở về đầu trang. Mục Hóa đơn chỉ dành cho khách mua. Xác thực hai bước chỉ hiện khi phiên có quyền tương ứng. Khi vùng nội dung hẹp hơn, kể cả khi phóng to trang, các liên kết nằm trước biểu mẫu. Nhảy đến một mục giữ nguyên dữ liệu đã nhập ở các mục khác.

[Đăng nhập](../../apps/web/src/features/auth/pages.tsx) nhắc người dùng nếu đang quay lại yêu cầu báo giá, thanh toán hoặc đặt trải nghiệm. Các liên kết ở đầu đăng ký vườn và tài khoản đưa tới nhóm trường tương ứng. Mở `/tai-khoan#dia-chi` để xem sổ địa chỉ. [Biểu mẫu địa chỉ](../../apps/web/src/features/auth/account-profile.tsx) dùng chung với thanh toán và trả địa chỉ đã lưu cho trang gọi. Danh sách quản trị gom họ tên và email trong một ô để đọc dễ hơn.

Người dùng mở `/dang-nhap`, `/dang-ky` (khách mua) hoặc `/dang-ky/nha-vuon`. Đăng ký khách mua tạo phiên ngay; đăng ký nhà vườn gửi hồ sơ và minh chứng sau xác nhận, sau đó mời đăng nhập để theo dõi. `/tai-khoan` cho chỉnh hồ sơ, quản lý phiên và đổi mật khẩu; đăng xuất cần xác nhận và hủy phiên máy chủ.

[Trang xác thực](../../apps/web/src/features/auth/pages.tsx) tách [validation](../../apps/web/src/features/auth/validation.ts) và [API phiên](../../apps/web/src/features/auth/api.ts). Form giữ nội dung khi lỗi, báo 422 cạnh trường; chuẩn hóa email, số điện thoại +84/84, kiểm tra đầu số, độ dài và mật khẩu chữ/số. Đăng ký nhà vườn gửi multipart trường `files`, giới hạn 1–5 ảnh và có tiến trình XHR, giữ header `X-vCraft-Request`. Cookie HttpOnly do backend quản lý; frontend không lưu token.

[Router và khung trang](../../apps/web/src/app.tsx) dùng phiên để hiển thị điều hướng vai trò. Mở URL riêng tư chưa đăng nhập chuyển tới `/dang-nhap?tiep-tuc=...`, sau đăng nhập quay lại cả đường dẫn và query ban đầu. Lối đăng nhập từ triển lãm giữ trang nguồn qua `tu`; khách mua trở về trang đó, còn nhà vườn/BQL vào tổng quan của mình. URL quay lại chỉ nhận đường dẫn nội bộ. Trang sai vai trò báo rõ và đưa người dùng về `roleHome` của họ. TanStack Query xóa cache riêng tư khi đổi phiên hoặc đăng xuất.

Lớp API giữ `fields` và `current` của server. Các form nghiệp vụ gửi phiên bản dữ liệu khi API yêu cầu; 409 được báo và dữ liệu tải lại. HTTP 4xx không tự thử lại; lỗi mạng/5xx có nút thử lại. E2E đăng nhập đích bằng phiên thật và kiểm KB-01…KB-07 qua giao diện; các thao tác riêng quyền vẫn được backend kiểm tra.

[Quản lý tài khoản](../../apps/web/src/features/auth/admin.tsx) lọc theo tên/email, vai trò và trạng thái. BQL khóa kèm lý do, mở khóa hoặc yêu cầu mật khẩu tạm thời. API đóng phiên liên quan. Mật khẩu tạm thời chỉ nằm trong bộ nhớ của màn hình và có nút ẩn.

### Trang đích sau đăng nhập và bảng tài khoản

Khách mua vào [tổng quan mua hàng](../../apps/web/src/features/workspace/buyer-dashboard.tsx) tại `/khach-hang`. Liên kết yêu cầu đăng nhập để tiếp tục vẫn đưa về trang đã yêu cầu. Khi mở `/quan-tri`, kiểm duyệt viên, điều phối viên và quản trị tài chính đi thẳng tới hàng chờ theo vai trò. Quản trị hệ thống vẫn dùng tổng quan BQL.

Trong [Quản lý tài khoản](../../apps/web/src/features/auth/admin.tsx), lọc bảng theo trạng thái, tên, email hoặc vai trò. Menu từng dòng mở chức năng khóa, mở khóa và đặt lại mật khẩu đã có. API tài khoản quản trị trả thêm ngày tạo từ bản ghi tài khoản. Phiên đăng nhập bị xóa khi người dùng đăng xuất hoặc bị thu hồi, nên bảng chưa có mốc đăng nhập gần nhất đáng tin cậy. Đổi vai trò và đặt lại 2FA từ danh sách tài khoản chưa được triển khai.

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

Quên mật khẩu qua email đã làm ở vòng 9 ([mục dưới](#quen-mat-khau)); giới hạn đăng nhập sai vẫn theo tài khoản, chưa theo IP. Kiểm thử trên production/HTTPS không thuộc lượt triển khai local này.

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Đăng nhập, đăng ký, cài đặt tài khoản và trang không gian theo vai trò dùng chung header.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.


## Màn hình xác thực và tài khoản (lát 6)

Ảnh đôi tay gói hoa nằm cạnh form đăng nhập, đăng ký và đổi mật khẩu. Trên điện thoại ảnh thành dải 160 px ở trên. Header ẩn lối đăng nhập trên các URL xác thực khi chưa có phiên, để khách dùng form hoặc lối chuyển đăng ký ngay bên dưới. Lỗi 422, dữ liệu đang nhập, xác nhận ảnh, tiến trình upload và chuyển về URL ban đầu vẫn đi qua luồng mô tả ở trên.

Các route BQL và nhà vườn được bảo vệ bởi `Protected`; tài khoản chưa hoạt động chỉ được tới trang hồ sơ theo quyền backend. Trang tổng quan và điều hướng hiện dùng cùng khung `Workspace`.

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

<a id="quen-mat-khau"></a>

## Quên mật khẩu qua email (QT-TK-08, vòng 9 B5)

**Trạng thái: đã triển khai, kiểm tra local và production** (integration [password-reset.test.mjs](../../tests/integration/password-reset.test.mjs), 11 ca; E2E [password-reset.spec.ts](../../tests/e2e/password-reset.spec.ts) qua Mailpit ở 390 px). Production gửi qua Resend SMTP từ `send.vbloom.shop`; trang đã hiện biểu mẫu, thư thử nghiệm của Resend được giao và yêu cầu ẩn danh với email không tồn tại trả phản hồi chung mà không tạo thư. Chưa thử đặt lại mật khẩu tài khoản thật. Đây là thư an ninh của tài khoản, không phải thông báo, nên QĐ-19 (không gửi email thông báo) giữ nguyên. Lưu ý: trước vòng 9 **không có** trang “Quên mật khẩu?” nào trong giao diện (chỉ BQL đặt mật khẩu tạm ở màn tài khoản); vòng này thêm trang và lối vào từ trang đăng nhập.

**Cách dùng.** Ở `/dang-nhap` bấm “Quên mật khẩu?” → `/quen-mat-khau`. Nếu máy chủ có SMTP (`GET /api/auth/password-reset/status` trả `emailEnabled: true`) trang hiện form email; gửi xong luôn hiện cùng một thông báo “Nếu email này có tài khoản…”. Người dùng mở liên kết trong thư → `/dat-lai-mat-khau`, nhập mật khẩu mới hai lần → đăng nhập lại. **Nếu chưa cấu hình SMTP**, trang chỉ hiện hướng dẫn liên hệ BQL để được cấp mật khẩu tạm và không có form (phía máy chủ: yêu cầu bị 503 `EMAIL_NOT_CONFIGURED`, không ghi gì).

| Endpoint (công khai) | Ghi chú |
| --- | --- |
| `GET /api/auth/password-reset/status` | `{ emailEnabled }` |
| `POST /api/auth/password-reset/request` `{ email }` | 202 cùng một nội dung dù email có tồn tại hay không; 429 khi vượt giới hạn; 503 khi chưa cấu hình |
| `POST /api/auth/password-reset/confirm` `{ token, newPassword }` | 204; 400 `RESET_TOKEN_INVALID` (hết hạn, đã dùng, bị thay, sai, tài khoản bị khóa: cùng một lỗi); 422 mật khẩu yếu |

**Bảo mật** ([password-reset.service.ts](../../apps/api/src/modules/auth/password-reset.service.ts)):

- **Không lộ email nào tồn tại.** Mọi nhánh (có, không, tạm khóa, BQL) trả cùng phản hồi. Chỉ tài khoản không tạm khóa và không phải BQL nhận thư (BQL do bộ cài đặt tạo; mật khẩu BQL không đặt lại qua email, như `resetPassword` của BQL cũng loại BQL). Thư gửi **sau** khi giao dịch ghi mã, không chờ kết quả, để thời gian phản hồi ít lộ việc có thư hay không; lỗi SMTP chỉ được ghi log, không kèm địa chỉ.
- **Mã**: 32 byte ngẫu nhiên (`base64url`, 43 ký tự), CSDL chỉ giữ SHA-256; sống 30 phút (đúng 30 phút là hết hạn), dùng một lần, mỗi tài khoản một mã đang dùng (yêu cầu mới xóa mã cũ). Khóa dòng mã khi dùng: hai lần dùng đồng thời chỉ một thành công. Mã nằm trong `?token=` của liên kết; trang đọc rồi xóa khỏi thanh địa chỉ ngay, và `Referrer-Policy: no-referrer` của trang giữ mã khỏi bên ngoài.
- **Giới hạn tần suất lưu trong CSDL** (bảng `rate_limit_buckets`, khóa là SHA-256 của `email:…` hoặc `ip:…`, không lưu email hay IP rõ): theo email 3 lần mỗi giờ, theo IP 20 lần mỗi giờ, cửa sổ cố định. Tính theo chuỗi email dù có tài khoản hay không nên 429 không tiết lộ gì. Lần bị từ chối không ghi gì, nên kẻ gửi hàng loạt không kéo dài thời gian chặn quá một cửa sổ; đổi lại một người có thể làm cạn hạn mức email của người khác trong một giờ (BQL cấp mật khẩu tạm vẫn là đường dự phòng). Khóa dòng bộ đếm nên yêu cầu đồng thời không lọt qua giới hạn; còn nguyên sau khi API khởi động lại. IP lấy từ `req.ip`; sau proxy phải đặt `TRUST_PROXY_HOPS` đúng số lớp, nếu không mọi người dùng chung một IP.
- **Đặt lại thành công**: đổi mật khẩu theo luật QĐ-14 (8–128 ký tự, có chữ và số; mật khẩu yếu bị 422 và mã còn dùng được), **đóng mọi phiên** của tài khoản (QT-TK-04), gỡ khóa đăng nhập sai nhiều lần, ghi dấu mã đã dùng.
- **Liên kết lấy từ `PUBLIC_BASE_URL`**, không bao giờ từ header `Host` hay `X-Forwarded-*` (có ca kiểm thử gửi `X-Forwarded-Host: evil.example`).

**Cấu hình** (xem [development](../development.md#cau-hinh-email)): `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`/`SMTP_PASSWORD`, `SMTP_FROM`, `PUBLIC_BASE_URL`, `TRUST_PROXY_HOPS`. Production dùng Resend qua SMTP ở `send.vbloom.shop`; các tên biến được đặt trong Render là `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` và `PUBLIC_BASE_URL`. Khóa giới hạn quyền gửi theo miền; luân chuyển bằng cách tạo khóa Sending mới cho miền trong Resend, cập nhật `SMTP_PASSWORD` ở Render, chờ deploy chạy khỏe rồi thu hồi khóa cũ. Để tắt email, bỏ `SMTP_HOST` khỏi Render; giao diện trở lại hướng dẫn nhờ BQL. Không đưa giá trị khóa vào repo hoặc tài liệu. Gửi bằng `nodemailer` ([mailer.ts](../../apps/api/src/modules/auth/mailer.ts)); phát triển và E2E dùng Mailpit trong `compose.yaml`. Bộ gửi thư được tiêm qua token `MAIL_TRANSPORT`, nên kiểm thử tích hợp đọc thư từ bộ ghi trong bộ nhớ, còn E2E đọc từ API của Mailpit.

**Dữ liệu**: `password_reset_tokens` (băm mã, hạn, dấu đã dùng) và `rate_limit_buckets`, migration [1795218400000-password-reset.ts](../../apps/api/src/database/migrations/1795218400000-password-reset.ts).

| Mã ca (nhóm đặt) | Điều kiện nghiệm thu | Bằng chứng |
| --- | --- | --- |
| AC-TK08-1 | Email không tồn tại, tồn tại, tạm khóa, BQL: cùng phản hồi; chỉ tài khoản hợp lệ có thư và mã; email viết hoa/khoảng trắng vẫn khớp | integration, E2E |
| AC-TK08-2 | Mã 43 ký tự, CSDL chỉ có SHA-256, hạn 30 phút, liên kết dùng địa chỉ cấu hình dù có header Host/Forwarded giả | integration |
| AC-TK08-3 | Đặt lại: mật khẩu mới đăng nhập được, cũ không, mọi phiên cũ bị đóng, khóa đăng nhập sai được gỡ | integration, E2E |
| AC-TK08-4 | Mật khẩu yếu bị 422 và mã còn dùng | integration, E2E |
| AC-TK08-5 | Mã hết hạn (đúng ranh 30 phút), đã dùng, bị thay, sai, tài khoản bị khóa sau khi xin mã: cùng lỗi, mật khẩu không đổi; hai lần dùng đồng thời một thành công | integration, E2E |
| AC-TK08-6 | Giới hạn email 3/giờ kể cả email lạ và dạng viết khác, hết cửa sổ dùng lại được; IP 20/giờ; 8 yêu cầu đồng thời cùng email chỉ 3 qua | integration |
| AC-TK08-7 | Giới hạn nằm trong CSDL, không lưu email/IP rõ, còn nguyên khi một tiến trình API khác khởi động | integration |
| AC-TK08-8 | Chưa cấu hình SMTP: `emailEnabled:false`, yêu cầu 503 không ghi gì, trang chỉ hiện hướng dẫn nhờ BQL; SMTP lỗi vẫn trả 202 | integration, E2E (nhánh giao diện kiểm bằng cách đổi phản hồi trạng thái) |

## Vòng 10: bố cục xác thực, mẫu email HTML và `/tai-khoan` (22/11/2026)

- **Hai bố cục và điều hướng xác thực ([pages.tsx](../../apps/web/src/features/auth/pages.tsx), [password-reset.tsx](../../apps/web/src/features/auth/password-reset.tsx), [pages.module.css](../../apps/web/src/features/auth/pages.module.css)):** đăng nhập và đăng ký giữ bố cục chia ảnh; ảnh ở `/dang-ky/nha-vuon` cố định trượt theo khung nhìn trên desktop (`position: sticky`) và các trường gom thành ba `<fieldset>`/`<legend>` (`Tài khoản`, `Nhà vườn`, `Minh chứng`). Quên mật khẩu, màn hình đã gửi, đặt lại mật khẩu, liên kết hết hạn và đổi thành công dùng thẻ một cột hẹp (`AuthCard`) kèm biểu tượng từ [icons.tsx](../../apps/web/src/components/icons.tsx). Header dùng `authAction` đồng nhất (`Đăng ký` trên `/dang-nhap`, `Đăng nhập` ở các route xác thực khác). [Khung trang](../../apps/web/src/app.tsx) bỏ chân trang trên cả sáu đường dẫn xác thực, kể cả đường dẫn có dấu gạch chéo cuối.
- **Tiêu điểm, thông báo lỗi và luồng khôi phục mật khẩu:** mỗi trạng thái chỉ render một `<h1>` khớp ngữ cảnh và tự động chuyển tiêu điểm khi đổi trạng thái (`Kiểm tra hộp thư`, `Liên kết đã hết hạn`, `Đã đổi mật khẩu`). Màn hình đăng nhập đặt `Quên mật khẩu?` cùng hàng nhãn mật khẩu, dòng đăng ký gọn bên dưới, ô lỗi sai mật khẩu dùng `Notice` nhận tiêu điểm kèm liên kết `Quên mật khẩu?` và hiển thị thông điệp 429 thật từ máy chủ. Màn hình đã gửi che email trên trình duyệt (`maskEmail` trong [validation.ts](../../apps/web/src/features/auth/validation.ts)), giữ nút `Gửi lại` với đếm ngược 60 giây (hiện thông báo 429 khi vượt ngưỡng 3 lần/giờ), `Dùng email khác` giữ email vừa nhập và nút chính về `/dang-nhap`. Màn hình đặt lại kiểm tra trực tiếp 4 quy tắc (`8–128 ký tự`, `chữ`, `số`, `khớp nhau`) qua danh sách `aria-live="polite"` (biểu tượng + chữ) và truyền lại email về `/dang-nhap` qua Router `state` / `sessionStorage`.
- **Trang `/tai-khoan` và điều hướng:** chi tiết tài khoản hiển thị dạng lưới 2 cột `<dl>` kèm `StatusPill` và thông báo dùng `Notice`; mọi vai trò (kể cả nhà vườn chờ duyệt/từ chối) đều có liên kết `Thông báo` và `Tài khoản` trong khung làm việc.
- **Mẫu email đặt lại mật khẩu ([mail-templates.ts](../../apps/api/src/modules/auth/mail-templates.ts), [password-reset.service.ts](../../apps/api/src/modules/auth/password-reset.service.ts)):** hàm dùng lại `renderEmail({ preheader, heading, paragraphs, action, footnote })` sinh cả `{ html, text }`: bố cục bảng 600 px chỉ dùng CSS nội tuyến, dải đầu màu dusk `#221A38` kèm wordmark `vBloom`, preheader ẩn, `<meta name="color-scheme" content="light dark">` chịu được đảo màu nền tối, nút `<a>` nền night/viền lamp kèm URL thô dự phòng ngắt dòng bên dưới, thoát HTML toàn bộ giá trị động (`escapeHtml`) và hiển thị giờ hết hạn theo `Asia/Ho_Chi_Minh` (`hết hạn lúc HH:mm ngày dd/MM/yyyy` qua `formatVietnamClock`). Kiểm thử bằng [mail-templates.spec.ts](../../apps/api/src/modules/auth/mail-templates.spec.ts), [validation.test.ts](../../apps/web/src/features/auth/validation.test.ts), [password-reset.spec.ts](../../tests/e2e/password-reset.spec.ts), [round10.spec.ts](../../tests/e2e/round10.spec.ts) và chụp xem trước HTML Mailpit ở 900 px / 390 px.

### Vòng 10.1: sửa lỗi trạng thái lỗi biểu mẫu, trợ năng và phân trang ổn định (23/11/2026)

- **Xóa sạch khóa lỗi khi sửa trường ([password-reset.tsx](../../apps/web/src/features/auth/password-reset.tsx), [pages.tsx](../../apps/web/src/features/auth/pages.tsx), [ui.tsx](../../apps/web/src/components/ui.tsx)):** Trước đây việc gán mảng rỗng `[]` vào `errors.newPassword` / `errors.confirm` khiến `Boolean([])` giữ `aria-invalid="true"` và `Object.keys(errors).length` vẫn khác 0 nên `Notice` lỗi máy chủ (429/500) bị ẩn sau khi người dùng đã sửa dữ liệu nhập. Nay khi người dùng chỉnh sửa trường (kể cả `images` ở đăng ký nhà vườn), giao diện xóa hẳn khóa khỏi state `errors` (hoặc lọc bỏ mảng rỗng từ phản hồi 422 của API), `aria-invalid` và `aria-describedby` kiểm tra `errors.<trường>?.length`, còn `Notice` lỗi máy chủ dựa vào `Object.values(errors).some((list) => list.length > 0)`.
- **Trợ năng quy tắc mật khẩu và nút đang gửi ([password-reset.tsx](../../apps/web/src/features/auth/password-reset.tsx), [ui.tsx](../../apps/web/src/components/ui.tsx)):** Danh sách `#password-rules` giữ tham chiếu qua `aria-describedby` nhưng bỏ `aria-live` để trình đọc màn hình không đọc lại cả 4 dòng sau từng phím gõ; thay bằng một vùng `aria-live="polite"` ẩn thị giác thông báo ngắn kết quả tổng hợp (`Mật khẩu đã đạt yêu cầu` hoặc `Còn n điều kiện chưa đạt`). Thành phần `Button` khi `busy` dùng `aria-disabled="true"` thay vì thuộc tính `disabled` và chặn sự kiện nhấp/submit trong JS để giữ tiêu điểm bàn phím tại nút trong lúc gửi yêu cầu.
- **Đường ngăn đồng nhất ở đăng ký nhà vườn & phân trang BQL ([pages.module.css](../../apps/web/src/features/auth/pages.module.css), [auth.service.ts](../../apps/api/src/modules/auth/auth.service.ts)):** Đầu mục `Tài khoản` có cùng đường ngăn đầu nhóm với `Nhà vườn` và `Minh chứng`; danh sách tài khoản BQL `GET /api/admin/accounts` sắp thêm `a.id DESC` sau `a.createdAt DESC` để phân trang `skip/take` không lặp dòng khi trùng thời điểm tạo. Kiểm tra E2E hồi quy tại [round10.spec.ts](../../tests/e2e/round10.spec.ts).

## Củng cố phiên, tìm kiếm và khóa đăng nhập sai

- **Cookie phiên và xoay vòng phiên khi đổi mật khẩu ([auth.guard.ts](../../apps/api/src/modules/auth/auth.guard.ts), [auth.service.ts](../../apps/api/src/modules/auth/auth.service.ts), [auth.controller.ts](../../apps/api/src/modules/auth/auth.controller.ts)):** Hàm `readCookie` bọc `decodeURIComponent` trong `try/catch` và trả `null` khi gặp chuỗi percent-encoding hỏng thay vì ném lỗi 500. Lệnh `POST /api/auth/change-password` thu hồi toàn bộ phiên cũ, tạo phiên mới trong cùng giao dịch và ghi cookie phiên mới ngay trên phản hồi `204` để người dùng đang đăng nhập tiếp tục thao tác liền mạch.
- **Đếm lần đăng nhập sai nguyên tử & dọn bucket giới hạn tần suất ([auth.service.ts](../../apps/api/src/modules/auth/auth.service.ts), [password-reset.service.ts](../../apps/api/src/modules/auth/password-reset.service.ts)):** `recordFailure` chạy trong giao dịch với khóa bi quan `pessimistic_write` trên dòng tài khoản trước khi tăng bộ đếm và áp ngưỡng khóa tạm. Phase 0 chuyển dọn các bản ghi `rate_limit_buckets` cũ hơn 24 giờ sang worker.
- **Thoát ký tự đại diện tìm kiếm:** Truy vấn tìm kiếm tài khoản BQL `GET /api/admin/accounts?q=` thoát ký tự `\`, `%`, `_` bằng `escapeLike` ([dto.ts](../../apps/api/src/common/dto.ts)) để tìm chuỗi chứa ký tự đặc biệt không khớp nhầm toàn bộ bảng. Kiểm thử tại [review-fixes.test.mjs](../../tests/integration/review-fixes.test.mjs).


## Xác minh email, hồ sơ và phiên

Khách mua mới vào được `/tai-khoan` ngay sau khi đăng ký. Trong email vBloom, mở liên kết `/xac-minh-email` rồi bấm **Xác minh địa chỉ email**. `POST /api/auth/verify-email/confirm` khóa tài khoản, kiểm mã băm còn hạn và tiêu thụ mã cùng lúc ghi `emailVerifiedAt`. Mã dùng một lần trong 24 giờ. **Gửi lại thư xác minh** gọi `POST /api/auth/verify-email/resend` bằng phiên của khách mua, thay mã cũ, giới hạn 3 lần/giờ. Khách vẫn lưu nháp bình thường. Gửi RFQ trước khi xác minh nhận 403 `EMAIL_NOT_VERIFIED`.

Tại **Tài khoản**, phần thông tin cá nhân lưu họ tên, số điện thoại chuẩn hóa và tổ chức qua `PUT /api/auth/profile`. Sổ địa chỉ dùng `GET/POST /api/auth/addresses` và `PUT/DELETE /api/auth/addresses/:id` với quyền chủ sở hữu. Địa chỉ mặc định có thể điền sẵn khi tạo RFQ chọn giao tới địa chỉ. Khách mua lưu hoặc xóa thông tin xuất hóa đơn qua `GET/PUT/DELETE /api/auth/business-profile`. Mã số thuế là chuỗi 10 hoặc 13 chữ số để giữ số 0 đầu.

**Phiên đăng nhập** lấy các phiên còn hiệu lực từ `GET /api/auth/sessions` và đánh dấu thiết bị hiện tại. **Đăng xuất các thiết bị khác** gọi `DELETE /api/auth/sessions/others` để thu hồi mọi phiên khác của cùng tài khoản. Cookie dùng cùng cửa sổ 24 giờ với phiên máy chủ.

[Guard](../../apps/api/src/modules/auth/auth.guard.ts) áp quota 5 lần/giờ/IP cho từng loại đăng ký và 30 lần/15 phút/IP cho đăng nhập, ngoài khóa đăng nhập sai 5 lần theo tài khoản. Bộ đếm lưu trong PostgreSQL và được worker dọn định kỳ. Đăng ký khách mua (`POST /api/auth/register`) cấp phiên trực tiếp trong giao dịch tạo tài khoản thông qua `issueSession`, tránh băm `argon2id` hai lần.

## Vai trò nhân viên nhà vườn (`artisan_staff`, FR-AUTH-07)

- Tài khoản `artisan_staff` được chủ nhà vườn (`artisan`) tạo và thu hồi tại `/quan-ly/ho-so` (tối đa 10 nhân viên đang hoạt động mỗi vườn).
- Trong giao diện ([auth/api.ts](../../apps/web/src/features/auth/api.ts), [navigation.ts](../../apps/web/src/features/workspace/navigation.ts)), `artisan_staff` đăng nhập vào `/quan-ly`, truy cập sản phẩm, lô hoa, yêu cầu báo giá, phần việc, đọc đánh giá và đọc tin nội bộ; không truy cập `/quan-ly/ho-so`, ngân hàng KYC, danh sách nhân viên hay phản hồi đánh giá (`403`).
- Khi chủ hộ thu hồi nhân viên (`DELETE /api/artisans/me/staff/:staffId`), hệ thống đặt `revokedAt`, tạm khóa tài khoản và xóa toàn bộ phiên hiện hành (`revokeSessions`), khiến cookie cũ mất hiệu lực ngay ở yêu cầu tiếp theo. Xem thêm [artisans](artisans.md) và [ProfileController](../../apps/api/src/modules/auth/profile.controller.ts).

## Vai trò BQL và xác thực hai bước

Kiểm duyệt viên quản lý hồ sơ nhà vườn, lô, nội dung và đánh giá. Điều phối viên xử lý phương án cung ứng, chuyển phân bổ, bảng kê xe lạnh và hòa giải. Tài chính xử lý đối soát, chứng từ, duyệt/chi rút tiền và quyết toán khiếu nại. Quản trị hệ thống kế thừa các quyền BQL. Vai trò `admin` hiện có tương đương quản trị hệ thống. Người giao chỉ xử lý chuyến được phân công.

Chủ vườn, tài chính và quản trị hệ thống mở `/tai-khoan`, nhập mật khẩu để tạo cấu hình TOTP, quét QR bằng ứng dụng xác thực rồi nhập mã 6 số. Sau khi bật, có thể dùng mã một lần gửi tới email đã xác minh nếu có cấu hình SMTP. Mã email hết hạn sau 5 phút. Phiên xác thực thêm có hiệu lực 10 phút và mã TOTP đã dùng không dùng lại được. Tài chính và quản trị hệ thống bắt buộc bật xác thực trước khi duyệt hoặc ghi chi. Khi chủ vườn đã bật xác thực thì thao tác đổi thông tin ngân hàng và yêu cầu rút cũng cần xác thực phiên.

[TwoFactorService](../../apps/api/src/modules/auth/two-factor.service.ts) lưu khóa TOTP mã hóa AES-256-GCM theo ID tài khoản. Cấu hình, bật, kiểm tra, gửi mã email và tắt dùng `/api/auth/2fa/*`. Khi tạm khóa chủ vườn, giao dịch xóa phiên của chủ và nhân viên còn hiệu lực. Đăng nhập nhân viên kiểm tra tài khoản chủ dưới khóa giao dịch, và các API nhà vườn còn kiểm tra lại quyền tại thời điểm sử dụng.

Khi đăng nhập hoặc đăng ký tài khoản khách mua, API kiểm tra cookie giỏ khách và gộp giỏ trong giao dịch trước khi trả phiên. Trình duyệt nhận giỏ tài khoản sau khi đổi phiên. [Chi tiết giỏ hàng](retail.md)

## Quyền riêng tư và bảo vệ dữ liệu cá nhân NĐ 13/2023 (Phase 4)

- **Đồng ý thu thập dữ liệu (`RegisterBuyerDto`, `RegisterArtisanDto`, [auth.service.ts](../../apps/api/src/modules/auth/auth.service.ts)):** `accounts."privacyConsentAt"` và `"anonymizedAt"` thêm ở migration `1795820100000`. Giao diện `/dang-ky` và `/dang-ky/nha-vuon` ([auth/pages.tsx](../../apps/web/src/features/auth/pages.tsx), [validation.ts](../../apps/web/src/features/auth/validation.ts)) yêu cầu tick xác nhận đồng ý NĐ 13/2023 (`privacyConsent: true`); API từ chối `privacyConsent: false` bằng `422` và ghi dấu thời gian đồng ý khi tạo tài khoản.
- **Xuất dữ liệu cá nhân (`GET /api/auth/me/privacy-export`):** [PrivacyService](../../apps/api/src/modules/auth/privacy.service.ts) trả JSON tổng hợp tài khoản, địa chỉ lưu, hồ sơ doanh nghiệp/nhà vườn, tùy chọn thông báo, tóm tắt đơn sỉ/lẻ/vé tham quan và đánh giá đã viết, kèm header `Cache-Control: private, no-store` và tuyệt đối loại bỏ `passwordHash`, token phiên hay bí mật TOTP.
- **Ẩn danh tài khoản (`POST /api/auth/me/anonymize`, `@Idempotent(true)`):** Yêu cầu mật khẩu hiện tại, `confirm: true` (và bước xác thực 2FA nếu đã bật), khóa hàng `accounts` `FOR UPDATE`. Nếu còn đơn sỉ/lẻ, vé tham quan đang mở, số dư/ký quỹ trên `farm_wallets`, lệnh rút chưa chốt hoặc khiếu nại chưa đóng (`status <> 'closed'`, bao gồm trạng thái `resolved` chờ tài chính quyết toán) sẽ chặn bằng `409 ACTIVE_OBLIGATIONS`; khi sạch nghĩa vụ, ẩn danh email (`deleted-<id>@anonymized.vbloom.invalid`), số điện thoại, họ tên, thu hồi toàn bộ phiên/2FA/giỏ hàng/outbox chờ và giữ nguyên sổ cái/hóa đơn kế toán. Với tài khoản chủ nhà vườn (`artisan`), hệ thống đồng thời đặt `artisan_profiles."publicReady" = false` để ẩn gian hàng, chuyển các `tour_experiences` đang `active` sang `paused`, đặt `revokedAt` cho toàn bộ `farm_staff` của vườn và xóa ngay các phiên đang hoạt động của nhân viên đó. [ProfileController](../../apps/api/src/modules/auth/profile.controller.ts) gọi `res.clearCookie(SESSION_COOKIE, { path: '/' })` khi ẩn danh thành công.
- Giao diện tự phục vụ nằm trong `PrivacyPanel` và `NotificationPrefsPanel` tại `/tai-khoan` ([account-profile.tsx](../../apps/web/src/features/auth/account-profile.tsx)). Kiểm thử tại [commercial-phase4.test.mjs](../../tests/integration/commercial-phase4.test.mjs) và [commercial-phase4.spec.ts](../../tests/e2e/commercial-phase4.spec.ts).

## Bố cục chia đôi bản sắc v2 và trạng thái lỗi/404 (Việc 2, 02/12/2026)

- **Bố cục xác thực chia đôi ([auth/pages.tsx](../../apps/web/src/features/auth/pages.tsx), [password-reset.tsx](../../apps/web/src/features/auth/password-reset.tsx), [pages.module.css](../../apps/web/src/features/auth/pages.module.css)):** Cả nhóm đăng nhập, đăng ký, quên mật khẩu, đặt lại mật khẩu và xác minh email chạy dưới khung chia đôi `AuthFrame` (`splitIdentity`) kèm header chế độ `authOnly` (chỉ còn logo, `Về trang chủ` và nút chuyển `Đăng nhập`/`Đăng ký`), cột ảnh `BrandImage` (`brand-auth-login-tall` với dự phòng `hero-lamps-tall`) và `PaperTexture variant="giay-do"` ở phần biểu mẫu.
- **Thẻ chọn vai trò & quy trình 4 bước:** `/dang-ky` và `/dang-ky/nha-vuon` đặt hai thẻ chọn vai trò có minh họa (`brand-auth-register-buyer`, `brand-auth-register-farm` qua `hasBrandImage()`) ở đầu biểu mẫu; `/dang-ky/nha-vuon` hiển thị `Stepper` 4 bước (`Tài khoản → Nhà vườn → Minh chứng → BQL duyệt`) phía trên ba nhóm `<fieldset>`/`<legend>` hiện có.
- **Trang 404 và trạng thái rỗng/lỗi ([ui.tsx](../../apps/web/src/components/ui.tsx)):** `NotFound`, `Empty` và `ErrorState` bổ sung minh họa nét mực `InkIllustration` (`bicycle`, `lamp-post` hoặc tên truyền vào) trên nền `PaperTexture`.

## Trang xác thực sau rà soát (Việc 4, 04/12/2026)

Ảnh đăng nhập và chọn vai trò thuộc bộ 1B, có thông tin nguồn tại `/nguon-anh`.

Trong **Tài khoản → Phiên đăng nhập**, [Devices](../../apps/web/src/features/auth/account-profile.tsx) lấy danh sách từ `GET /api/auth/sessions`, hiện ba phiên đầu và luôn giữ thiết bị hiện tại. Chọn **Xem tất cả** rồi **Thu gọn** để kiểm tra khi có nhiều phiên. Thao tác đăng xuất thiết bị khác vẫn áp dụng cho mọi phiên khác, kể cả phiên ẩn.

Ở máy tính, cột ảnh của đăng ký nhà vườn đứng yên dưới header khi biểu mẫu dài ([pages.module.css](../../apps/web/src/features/auth/pages.module.css)).

**Còn cần quyết định (phát hiện khi rà soát 04/12/2026, chưa đổi):** `createAccount` ghi `privacyConsentAt` cả khi yêu cầu không gửi `privacyConsent` hoặc tài khoản do người khác tạo hộ, và migration `1795820100000` điền ngược từ `createdAt`. Cần chốt cách ghi nhận đồng ý trước khi sửa.

## Trình bày biểu mẫu

[Khung xác thực](../../apps/web/src/features/auth/pages.tsx) đặt biểu mẫu bên trái, ảnh vườn cùng lời dẫn bên phải. Ở màn hình hẹp, ảnh được thu gọn để khách đến ngay các trường nhập. Đổi vai trò ngay đầu trang đăng ký, thử gửi thiếu trường và dùng Tab để kiểm tra vị trí lỗi. Thanh điều hướng vẫn cho về trang chủ và chuyển giữa đăng nhập, đăng ký. Quy tắc xác minh, tải minh chứng và đường dẫn tiếp tục sau đăng nhập giữ nguyên.
