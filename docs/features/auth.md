# Tài khoản và phân quyền

## Trạng thái và phạm vi

**Mô hình tài khoản thành viên chung đã triển khai trên `main` (SEC-01; [SRS](../srs.md) QĐ-10, QĐ-22, QT-TK-01, QT-TK-11; [kế hoạch 003](../../plans/003-unified-accounts.md)). Đã chạy kiểm thử tích hợp và E2E cục bộ (xem [kết quả](../development.md#ket-qua-tai-khoan-thanh-vien)).** Bao gồm đăng ký tối thiểu, đăng nhập/đăng xuất, phiên mang theo nhà vườn, cổng `@FarmAccess`, tạm khóa tài khoản và công cụ BQL khóa/mở khóa/đặt mật khẩu.

Các đoạn lịch sử bên dưới (các vòng 5–10, Phase 4…) viết khi còn các vai trò `buyer`/`artisan`/`artisan_staff`. Từ nay các vai trò đó không còn trong CSDL: đọc "khách mua" là thành viên đang mua hàng, "chủ vườn/nhân viên vườn" là thành viên có nhà vườn.

## Đọc nội dung đồng ý và yêu cầu liên hệ

Trên form đăng ký, mở [thông tin xử lý dữ liệu và giao dịch](../../apps/web/src/features/auth/registration-notice.tsx), đọc mục đích sử dụng, bên được chia sẻ và cách thực hiện quyền cá nhân. Đóng bảng để tiếp tục điền. Mở nội dung không tự chọn ô đồng ý. Máy chủ vẫn kiểm tra khi đăng ký.

Thành viên đang hoạt động có thể chọn **Nhờ Ban quản lý liên hệ** và xác nhận. `POST /api/auth/me/contact-request` nhận chủ đề `privacy` cho hỗ trợ dữ liệu hoặc `suspended_farm` cho chủ vườn tạm ngưng. [Dịch vụ hồ sơ](../../apps/api/src/modules/auth/profile.service.ts) lấy danh tính từ phiên, kiểm tra quyền và trạng thái vườn. Thông báo riêng tư dẫn quản trị viên tới tài khoản, thông báo vườn dẫn người xét duyệt tới hồ sơ. BQL chủ động liên hệ qua thông tin đã lưu.

Cùng chủ đề và hồ sơ trong một giờ chỉ báo một lần. API giới hạn bốn lượt mỗi giờ trên tài khoản và kiểm tra khóa chống lặp. Thiếu người nhận hợp lệ thì trả lỗi để thử lại. Yêu cầu liên hệ không tự xóa dữ liệu, mở khóa hay duyệt vườn. Xem [kiểm thử tài khoản và nhà vườn](../../tests/integration/auth-artisans.test.mjs).

## Mô hình thành viên (plans/003)

**Ý tưởng.** Mọi người tự đăng ký với email, mật khẩu, họ tên và đồng ý chính sách, trở thành **thành viên** (`accounts.role = 'member'`). Thành viên dùng chung mọi chức năng mua hàng, tham quan, báo giá, nhắn tin, đánh giá và khiếu nại. Muốn bán hoa, thành viên **mở nhà vườn** như mở shop trên một sàn thương mại: nộp hồ sơ, BQL duyệt, rồi có thêm "Kênh nhà vườn" (chi tiết ở [artisans](artisans.md#mo-nha-vuon)). Họ vẫn mua hàng như cũ. BQL (`admin`, `super_admin`, `moderator`, `coordinator`, `finance_admin`) và `shipper` là **tài khoản nội bộ**, không có quyền thành viên, để tách nhiệm vụ.

**Vì sao.** Trước đây một người muốn vừa mua vừa bán phải có hai tài khoản và hai email. Gộp thành một vai trò làm đăng ký nhẹ hơn, và chuyển trạng thái duyệt hồ sơ sang `artisan_profiles.status` (một thành viên có thể đang chờ duyệt mà vẫn mua hàng bình thường).

| Khái niệm              | Nơi lưu                                                | Giá trị                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vai trò tài khoản      | `accounts.role`                                        | `member` hoặc vai trò nội bộ (`admin`, `super_admin`, `moderator`, `coordinator`, `finance_admin`, `shipper`). Không có cột `staffRole` riêng: vai trò nội bộ nằm ngay trong `role` |
| Trạng thái tài khoản   | `accounts.status`                                      | chỉ `active` hoặc `suspended`                                                                                                                                                       |
| Nhà vườn của tài khoản | `artisan_profiles` (chủ) hoặc `farm_staff` (nhân viên) | tối đa một nhà vườn mỗi tài khoản                                                                                                                                                   |
| Trạng thái nhà vườn    | `artisan_profiles.status`, `statusReason`              | `pending`, `rejected`, `active`, `suspended`                                                                                                                                        |

Migration [1795906400000-unified-accounts.ts](../../apps/api/src/database/migrations/1795906400000-unified-accounts.ts) đổi `buyer`, `artisan`, `artisan_staff` thành `member`; chép trạng thái duyệt từ tài khoản chủ sang `artisan_profiles.status` (chủ đang `suspended` thì nhà vườn thành `suspended` và giữ lý do); đổi tài khoản `pending`/`rejected` thành `active`; cho phép `accounts.phone` rỗng. Có `down()` khôi phục gần đúng.

### Đăng ký tối thiểu và đồng ý chính sách

`POST /api/auth/register` nhận `{ email, password, fullName, privacyConsent }`; `phone` và `organization` tùy chọn. [RegisterDto](../../apps/api/src/modules/auth/auth.dto.ts) dùng `@Equals(true)` nên **thiếu hoặc `false` đều bị 422 tại `privacyConsent`**. Đây là sửa lỗi: trước đây `createAccount` chỉ chặn `false` nên yêu cầu bỏ trống trường này vẫn được ghi `privacyConsentAt`. Đăng ký tạo thành viên `active`, email chưa xác minh, đăng nhập luôn và gộp giỏ khách. Số điện thoại hỏi khi lưu địa chỉ/thanh toán và khi nộp hồ sơ nhà vườn. Xác minh email dùng chung cho mọi thành viên (trước chỉ áp cho `buyer` nên chủ vườn không xác minh được); chủ vườn cần email đã xác minh mới nộp hồ sơ.

### Phiên, `GET /api/auth/me` và nhà vườn

[AuthGuard](../../apps/api/src/modules/auth/auth.guard.ts) nạp lại tài khoản mỗi yêu cầu (QT-TK-10) và, với thành viên, nạp **một lần** nhà vườn qua [loadFarmMembership](../../apps/api/src/modules/artisans/farm-access.ts): nhà vườn mình sở hữu, hoặc nhà vườn có bản ghi `farm_staff` chưa thu hồi **mà tài khoản chủ đang `active`** (chủ bị khóa thì nhân viên có `farm = null`). Kết quả gắn vào `AuthUser.farm` và được `GET /api/auth/me` (và `POST /api/auth/login`) trả trong `user.farm`:

```
farm: { id, slug, name, status: 'pending'|'rejected'|'active'|'suspended', isOwner } | null
```

Ví dụ: thành viên vừa nộp hồ sơ nhận `farm.status = 'pending'`; frontend hiện nút "Kênh nhà vườn" nhưng chỉ mở được trang hồ sơ. Khi BQL duyệt, yêu cầu kế tiếp của họ (hoặc lần tải lại phiên) có `status = 'active'` mà không cần đăng nhập lại, vì không có gì trong cookie phản ánh nhà vườn.

### Guard: `@Roles` và `@FarmAccess` theo luật OR

Thứ tự vẫn là phiên → trạng thái tài khoản → quyền (QT-CH-01). Tài khoản `suspended` không có phiên (guard bỏ qua), nên **`@AllowStatuses` đã bị xóa**: mọi endpoint chỉ cần tài khoản `active`. Quyền gồm hai decorator ở [auth.decorators.ts](../../apps/api/src/modules/auth/auth.decorators.ts):

- `@Roles(...)` chỉ còn `'member'` và vai trò nội bộ; `super_admin` thỏa `admin`.
- `@FarmAccess({ owner?, statuses? })` (mặc định `statuses: ['active']`) cho phép thành viên có nhà vườn đúng trạng thái và, nếu `owner`, là chủ.

Khi một endpoint có cả hai, guard cho qua nếu **hoặc** người gọi mang một vai trò **nội bộ** liệt kê trong `@Roles` **hoặc** là thành viên thỏa `@FarmAccess` (ví dụ `@Roles(...MODERATOR_ROLES) @FarmAccess()` cho cả BQL và nhà vườn). Trong nhánh này `'member'` trong `@Roles` không tự mở cửa: thành viên phải qua cổng nhà vườn. Chỉ có `@Roles` thì chỉ xét vai trò (`'member'` hợp lệ như một vai trò). Quyền sở hữu từng đối tượng vẫn do service kiểm tra, vì cần đọc dữ liệu; service nhà vườn dùng `resolveFarmProfile` dựa trên `user.farm`.

| Lỗi                                      | Khi nào                                                                                  |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| 403 `FARM_REQUIRED`                      | thành viên chưa có nhà vườn gọi endpoint `@FarmAccess`                                   |
| 403 `FARM_NOT_ACTIVE`                    | nhà vườn sai trạng thái; thông điệp tiếng Việt nêu chờ duyệt, cần bổ sung hoặc tạm ngưng |
| 403 `FORBIDDEN`                          | không phải chủ khi yêu cầu `owner: true`, hoặc sai vai trò                               |
| 403 `OWN_FARM`                           | tự giao dịch với nhà vườn của mình (QT-TK-11, xem các trang tính năng)                   |
| 403 `EMAIL_NOT_VERIFIED`                 | chưa xác minh email khi nộp hồ sơ nhà vườn, gửi RFQ, thanh toán, đặt vé                  |
| 409 `FARM_EXISTS`, `ALREADY_FARM_MEMBER` | đã thuộc một nhà vườn (xem [artisans](artisans.md))                                      |

### Tạm khóa tài khoản và tạm ngưng nhà vườn

|          | Tài khoản                                                                                                                                                                                                          | Nhà vườn                                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Endpoint | `POST /api/admin/accounts/:id/suspend`, `…/unsuspend`                                                                                                                                                              | `POST /api/admin/artisans/:id/suspend`, `…/unsuspend`                                                                                                                  |
| Ai làm   | **chỉ `admin`/`super_admin`** (controller `@Roles('admin')`)                                                                                                                                                       | kiểm duyệt viên và quản trị (`MODERATOR_ROLES`)                                                                                                                        |
| Hiệu lực | hủy mọi phiên của người đó; nhà vườn họ sở hữu tự ẩn (`activeFarmSql` xét cả tài khoản chủ); phiên nhân viên của vườn đó cũng bị đóng; phát `emitSuspended` để báo giá hủy yêu cầu mở và cho hết hiệu lực chào giá | chỉ đổi `artisan_profiles.status` (`active` ↔ `suspended`), ghi lịch sử, phát `emitFarmSuspended` để hết hiệu lực chào giá đang nộp; **chủ vẫn đăng nhập và mua hàng** |

Lý do tách: kiểm duyệt viên xử lý vi phạm bán hàng bằng tạm ngưng nhà vườn; khóa cả tài khoản (mất cả quyền mua) là quyết định nặng hơn nên chỉ BQL cấp cao. Hệ quả: `GET /api/admin/accounts` cũng chỉ `admin`/`super_admin`. Danh sách chấp nhận `role=member` và trả kèm `farm` tóm tắt (tên, vai trò chủ/nhân viên, trạng thái nhà vườn). Mẫu Observer [account-events.ts](../../apps/api/src/modules/auth/account-events.ts) có hai sự kiện: `emitSuspended` và `emitFarmSuspended`.

### Frontend

Lớp dữ liệu và lỗi theo trường: đăng nhập/đăng ký (`authenticate`), hồ sơ, địa chỉ, hóa đơn, phiên, quyền riêng tư, xác minh email, đặt lại mật khẩu, xác thực hai bước và đặt mật khẩu tạm cho tài khoản đều nằm trong [auth/api.ts](../../apps/web/src/features/auth/api.ts); các trang chỉ gọi hàm đó. Lỗi 422 đi qua `fieldErrorsFrom` ([lib/field-errors.ts](../../apps/web/src/lib/field-errors.ts)) rồi hiện cạnh ô với `aria-invalid`/`aria-describedby`. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

[auth/api.ts](../../apps/web/src/features/auth/api.ts) định kiểu `User` (`role: 'member' | StaffRole`, `farm: FarmMembership | null`) và các hàm `isStaff`, `isMember`, `farmAccess(user, { owner?, statuses? })`, `canBuyFrom(user, artisanId)`. `roleHome`: thành viên về `/khach-hang`, vai trò nội bộ về khu của mình. [Protected](../../apps/web/src/features/auth/pages.tsx) nhận `roles` và `farm` với cùng luật OR như backend; thiếu nhà vườn thì hiện trang mời mở nhà vườn, nhà vườn chưa đủ trạng thái thì chuyển tới `/quan-ly/ho-so`, nhân viên vào mục chỉ dành chủ thì nhận thông báo. `/dang-ky` là một biểu mẫu duy nhất (email, mật khẩu, họ tên, đồng ý); `/dang-ky/nha-vuon` chuyển hướng tới `/mo-nha-vuon`. Đăng ký nhà vườn công khai (`POST /api/artisans/register`) **đã bị xóa**. Frontend chỉ ẩn/hiện; backend vẫn kiểm tra mọi thao tác ghi.

Phần "Thẻ chọn vai trò" và ba nhóm trường đăng ký nhà vườn trong các mục lịch sử bên dưới không còn trên `/dang-ky`; biểu mẫu mở nhà vườn nay là [apply.tsx](../../apps/web/src/features/artisans/apply.tsx).

## Cách sử dụng và luồng dữ liệu hiện tại

Máy khách gọi `POST /api/auth/login`, nhận cookie HttpOnly rồi dùng cookie cho các API riêng tư. Mọi lệnh ghi cần `X-vCraft-Request: 1`. Quản trị hệ thống (`admin`/`super_admin`) tạm khóa tài khoản qua API quản trị; kiểm duyệt viên tạm ngưng nhà vườn qua [artisans](artisans.md): service khóa dòng tài khoản, hủy phiên, ghi lịch sử và cập nhật các yêu cầu/chào giá liên quan trong giao dịch. Cookie cũ nhận 401 ở lần gọi tiếp theo. Tài khoản BQL tạo bằng `npm run db:seed`.

## Frontend

[Trang tài khoản](../../apps/web/src/features/auth/pages.tsx) tổ chức thành các tab ngang (`role="tablist"`, hỗ trợ phím mũi tên trái/phải/`Home`/`End` và cuộn ngang trên điện thoại) đồng bộ với URL qua tham số `?muc=` (`ho-so`, `dia-chi`, `hoa-don`, `hoan-tien`, `bao-mat`, `thong-bao`, `rieng-tu`), đồng thời vẫn nhận các neo cũ (`#xac-thuc-hai-buoc`, `#dia-chi`, `#mat-khau`…). Tab **Hóa đơn** và **Hoàn tiền** (tài khoản nhận hoàn, khoản hoàn của tôi, xem [thanh toán](payments.md#hoan-tien)) chỉ hiện cho thành viên; mục **Xác thực hai bước** nằm trong tab **Bảo mật** cùng đổi mật khẩu và danh sách phiên đăng nhập. Mỗi biểu mẫu có nút lưu riêng, báo kết quả thành công qua toast (`notify.success`) thay cho dòng chữ nội tuyến. Khi có thay đổi chưa lưu, chuyển tab hoặc rời trang đều bật hộp thoại xác nhận (`useBlocker` và `beforeunload`) để tránh mất dữ liệu. Trên tab **Quyền riêng tư**, hai nút **Tải dữ liệu cá nhân (JSON)** và **Yêu cầu ẩn danh tài khoản** (`dangerQuiet` + `ConfirmDialog`) được tách khoảng cách rõ ràng. API tài khoản hiện chưa có endpoint ảnh đại diện người dùng nên trang không dựng ô tải avatar.

[Đăng nhập](../../apps/web/src/features/auth/pages.tsx) nhắc người dùng nếu đang quay lại yêu cầu báo giá, thanh toán hoặc đặt trải nghiệm. Các liên kết ở đầu đăng ký vườn và tài khoản đưa tới nhóm trường tương ứng. Mở `/tai-khoan#dia-chi` để xem sổ địa chỉ. [Biểu mẫu địa chỉ](../../apps/web/src/features/auth/account-profile.tsx) dùng chung với thanh toán và trả địa chỉ đã lưu cho trang gọi. Danh sách quản trị gom họ tên và email trong một ô để đọc dễ hơn.

Người dùng mở `/dang-nhap` hoặc `/dang-ky`. Đăng ký tạo thành viên và phiên ngay; muốn bán hoa thì mở `/mo-nha-vuon` sau khi đăng nhập (`/dang-ky/nha-vuon` chuyển hướng tới đó). `/tai-khoan` cho chỉnh hồ sơ, quản lý phiên và đổi mật khẩu; đăng xuất cần xác nhận và hủy phiên máy chủ.

[Trang xác thực](../../apps/web/src/features/auth/pages.tsx) tách [validation](../../apps/web/src/features/auth/validation.ts) và [API phiên](../../apps/web/src/features/auth/api.ts). Form giữ nội dung khi lỗi, báo 422 cạnh trường; chuẩn hóa email, số điện thoại +84/84, kiểm tra đầu số, độ dài và mật khẩu chữ/số. Đăng ký nhà vườn gửi multipart trường `files`, giới hạn 1–5 ảnh và có tiến trình XHR, giữ header `X-vCraft-Request`. Cookie HttpOnly do backend quản lý; frontend không lưu token.

[Router và khung trang](../../apps/web/src/app.tsx) dùng phiên để hiển thị điều hướng vai trò. Mở URL riêng tư chưa đăng nhập chuyển tới `/dang-nhap?tiep-tuc=...`, sau đăng nhập quay lại cả đường dẫn và query ban đầu. Lối đăng nhập từ triển lãm giữ trang nguồn qua `tu`; khách mua trở về trang đó, còn nhà vườn/BQL vào tổng quan của mình. URL quay lại chỉ nhận đường dẫn nội bộ. Trang sai vai trò báo rõ và đưa người dùng về `roleHome` của họ. TanStack Query xóa cache riêng tư khi đổi phiên hoặc đăng xuất.

Lớp API giữ `fields` và `current` của server. Các form nghiệp vụ gửi phiên bản dữ liệu khi API yêu cầu; 409 được báo và dữ liệu tải lại. HTTP 4xx không tự thử lại; lỗi mạng/5xx có nút thử lại. E2E đăng nhập đích bằng phiên thật và kiểm KB-01…KB-07 qua giao diện; các thao tác riêng quyền vẫn được backend kiểm tra.

[Quản lý tài khoản](../../apps/web/src/features/auth/admin.tsx) lọc theo tên/email, vai trò và trạng thái. BQL khóa kèm lý do, mở khóa hoặc yêu cầu mật khẩu tạm thời. API đóng phiên liên quan. Mật khẩu tạm thời chỉ nằm trong bộ nhớ của màn hình và có nút ẩn. **Đặt lại mật khẩu cần phiên đã xác thực hai bước** (như tạo tài khoản nội bộ): form hiện khối xác thực hai bước ngay trên nút; chưa xác thực thì API trả 403 `TWO_FACTOR_REQUIRED` và form hiển thị thông báo đó. Xác thực có hiệu lực 10 phút. E2E KB-06 ([admin-workspace.spec.ts](../../tests/e2e/admin-workspace.spec.ts), 19/12/2026) đi đủ đường: chưa bật 2FA thì UI báo "Hãy xác thực hai bước…" và mật khẩu cũ còn dùng được; bật 2FA ở `/tai-khoan` bằng mã TOTP tính từ khóa hiển thị ([totp.ts](../../tests/e2e/totp.ts)) rồi đặt lại thành công và người dùng đăng nhập bằng mật khẩu tạm.

### Trang đích sau đăng nhập và bảng tài khoản

Khách mua vào [tổng quan mua hàng](../../apps/web/src/features/workspace/buyer-dashboard.tsx) tại `/khach-hang`. Liên kết yêu cầu đăng nhập để tiếp tục vẫn đưa về trang đã yêu cầu. Khi mở `/quan-tri`, Ban quản lý vào Bàn điều hành. Hàng chờ và liên kết thao tác phụ thuộc quyền của từng vai trò.

Trong [Quản lý tài khoản](../../apps/web/src/features/auth/admin.tsx), lọc bảng theo trạng thái, tên, email hoặc vai trò. Địa chỉ dài nằm trên một dòng. Dùng nút sao chép bên cạnh để lấy địa chỉ đầy đủ. Nếu trình duyệt chặn sao chép, dòng này mở ra để chọn và chép thủ công. Menu từng dòng mở chức năng khóa, mở khóa và đặt lại mật khẩu đã có. API tài khoản quản trị trả thêm ngày tạo từ bản ghi tài khoản. Phiên đăng nhập bị xóa khi người dùng đăng xuất hoặc bị thu hồi, nên bảng chưa có mốc đăng nhập gần nhất đáng tin cậy. Đổi vai trò và đặt lại 2FA từ danh sách tài khoản chưa được triển khai.

## Backend

| Endpoint                                                                      | Quyền                                                    | Mô tả                                                                                                                                                                            |
| ----------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/register`                                                     | công khai                                                | Tạo thành viên (`email`, `password`, `fullName`, `privacyConsent: true`), đăng nhập luôn; email trùng (khác kiểu chữ) → 422 tại `email`; thiếu đồng ý → 422 tại `privacyConsent` |
| `POST /api/auth/login`                                                        | công khai                                                | Cookie `vb_session` HttpOnly, SameSite=Lax (Secure khi `PUBLIC_BASE_URL` là https). Sai → 401 chung (QT-TK-03); 5 lần sai trong 15 phút → 429                                    |
| `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` | đã đăng nhập (`me` công khai, trả `user: null` nếu chưa) | `me` trả kèm `farm`; đổi mật khẩu hủy các phiên khác, giữ phiên hiện tại                                                                                                         |
| `GET /api/admin/accounts`, `POST …/:id/suspend                                | unsuspend                                                | reset-password`                                                                                                                                                                  | `admin`/`super_admin` | Chỉ tài khoản thành viên (lọc `role=member`); tạm khóa cần lý do; danh sách kèm `farm`; `reset-password` bắt buộc xác thực hai bước (403 `TWO_FACTOR_REQUIRED`) |

Cơ chế ([auth.guard.ts](../../apps/api/src/modules/auth/auth.guard.ts)): guard toàn cục chạy theo thứ tự phiên → trạng thái tài khoản → vai trò (QT-CH-01); endpoint mặc định cần đăng nhập và tài khoản **Hoạt động**, endpoint công khai đánh dấu `@Public()`; quyền theo nhà vườn dùng `@FarmAccess` (mục [Guard](#guard-roles-và-farmaccess-theo-luật-or)). Mỗi yêu cầu nạp lại phiên và tài khoản từ CSDL nên duyệt/khóa có hiệu lực ngay (QT-TK-10). Phiên hết hạn sau 24 giờ không hoạt động; CSDL chỉ giữ SHA-256 của mã phiên (`sessions`). Mật khẩu băm argon2id ([password.ts](../../apps/api/src/modules/auth/password.ts)). Mọi lệnh ghi thiếu header `X-vCraft-Request: 1` bị `403 CSRF_REJECTED`. Khi email không tồn tại, hệ thống vẫn băm một mật khẩu giả để thời gian phản hồi không lộ email. Mẫu Observer ([account-events.ts](../../apps/api/src/modules/auth/account-events.ts)) cho phép `quotations` phản ứng khi tạm khóa mà `auth` không biết về báo giá.

## Dữ liệu và ràng buộc

`accounts` (email duy nhất, lưu chữ thường; vai trò `member` hoặc nội bộ; trạng thái `active|suspended`; `phone` có thể rỗng; đếm lần đăng nhập sai) và `sessions` (băm mã phiên duy nhất, `lastActiveAt`). Lịch sử đổi trạng thái ghi ở `status_history` dùng chung. Chỉ mục duy nhất ở CSDL là chốt chặn cuối cho email trùng khi hai đăng ký chạy song song.

## Quyết định thiết kế

Phiên ở máy chủ thay JWT để hủy ngay khi đăng xuất/khóa/đổi mật khẩu (QT-TK-04, [kiến trúc](../architecture.md)). Không bật CORS: web và API cùng địa chỉ gốc, cookie SameSite=Lax cộng header tùy biến ngăn giả mạo yêu cầu.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [auth-artisans.test.mjs](../../tests/integration/auth-artisans.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Đăng nhập sai, CSRF, hủy phiên, vai trò, trạng thái chờ duyệt và kiểm duyệt đồng thời. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

**Mô hình thành viên (plans/003): kiểm thử đang cập nhật.** Các bộ integration/E2E cũ viết cho `buyer`/`artisan` đang được sửa theo mô hình mới; chưa có kết quả để ghi. Cần kiểm: đăng ký thiếu `privacyConsent` → 422; `GET /api/auth/me` trả `farm` đúng trạng thái; luật OR của `@FarmAccess` (nhân viên bị chặn ở endpoint `owner`, nhà vườn `pending` nhận `FARM_NOT_ACTIVE`); kiểm duyệt viên không gọi được `/api/admin/accounts/:id/suspend`; tạm ngưng nhà vườn không đóng phiên chủ. Kết quả sẽ ghi ở [development](../development.md#ket-qua-tai-khoan-thanh-vien).

## Hạn chế và phần tiếp theo

Quên mật khẩu qua email đã làm ở vòng 9 ([mục dưới](#quen-mat-khau)); giới hạn đăng nhập sai nay theo cặp (tài khoản, IP), xem [mục dưới](#khoa-dang-nhap-sai). Kiểm thử trên production/HTTPS không thuộc lượt triển khai local này.

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm, phông Phudu và Momo Trust Sans tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Đăng nhập, đăng ký, cài đặt tài khoản và trang không gian theo vai trò dùng chung header.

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

| Endpoint (công khai)                                             | Ghi chú                                                                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /api/auth/password-reset/status`                            | `{ emailEnabled }`                                                                                                 |
| `POST /api/auth/password-reset/request` `{ email }`              | 202 cùng một nội dung dù email có tồn tại hay không; 429 khi vượt giới hạn; 503 khi chưa cấu hình                  |
| `POST /api/auth/password-reset/confirm` `{ token, newPassword }` | 204; 400 `RESET_TOKEN_INVALID` (hết hạn, đã dùng, bị thay, sai, tài khoản bị khóa: cùng một lỗi); 422 mật khẩu yếu |

**Bảo mật** ([password-reset.service.ts](../../apps/api/src/modules/auth/password-reset.service.ts)):

- **Không lộ email nào tồn tại.** Mọi nhánh (có, không, tạm khóa, BQL) trả cùng phản hồi. Chỉ tài khoản không tạm khóa và không phải BQL nhận thư (BQL do bộ cài đặt tạo; mật khẩu BQL không đặt lại qua email, như `resetPassword` của BQL cũng loại BQL). Thư gửi **sau** khi giao dịch ghi mã, không chờ kết quả, để thời gian phản hồi ít lộ việc có thư hay không; lỗi SMTP chỉ được ghi log, không kèm địa chỉ.
- **Mã**: 32 byte ngẫu nhiên (`base64url`, 43 ký tự), CSDL chỉ giữ SHA-256; sống 30 phút (đúng 30 phút là hết hạn), dùng một lần, mỗi tài khoản một mã đang dùng (yêu cầu mới xóa mã cũ). Khóa dòng mã khi dùng: hai lần dùng đồng thời chỉ một thành công. Mã nằm trong `?token=` của liên kết; trang đọc rồi xóa khỏi thanh địa chỉ ngay, và `Referrer-Policy: no-referrer` của trang giữ mã khỏi bên ngoài.
- **Giới hạn tần suất lưu trong CSDL** (bảng `rate_limit_buckets`, khóa là SHA-256 của `email:…` hoặc `ip:…`, không lưu email hay IP rõ): theo email 3 lần mỗi giờ, theo IP 20 lần mỗi giờ, cửa sổ cố định. Bước xác nhận (`confirm`) cũng giới hạn 20 lần mỗi giờ theo IP, và chỉ băm mật khẩu (argon2) sau khi mã hợp lệ; mã được kiểm lại dưới khóa. Tính theo chuỗi email dù có tài khoản hay không nên 429 không tiết lộ gì. Lần bị từ chối không ghi gì, nên kẻ gửi hàng loạt không kéo dài thời gian chặn quá một cửa sổ; đổi lại một người có thể làm cạn hạn mức email của người khác trong một giờ (BQL cấp mật khẩu tạm vẫn là đường dự phòng). Khóa dòng bộ đếm nên yêu cầu đồng thời không lọt qua giới hạn; còn nguyên sau khi API khởi động lại. IP lấy từ `req.ip`; sau proxy phải đặt `TRUST_PROXY_HOPS` đúng số lớp, nếu không mọi người dùng chung một IP.
- **Đặt lại thành công**: đổi mật khẩu theo luật QĐ-14 (8–128 ký tự, có chữ và số; mật khẩu yếu bị 422 và mã còn dùng được), **đóng mọi phiên** của tài khoản (QT-TK-04), gỡ khóa đăng nhập sai nhiều lần, ghi dấu mã đã dùng.
- **Liên kết lấy từ `PUBLIC_BASE_URL`**, không bao giờ từ header `Host` hay `X-Forwarded-*` (có ca kiểm thử gửi `X-Forwarded-Host: evil.example`).

**Cấu hình** (xem [development](../development.md#cau-hinh-email)): `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`/`SMTP_PASSWORD`, `SMTP_FROM`, `PUBLIC_BASE_URL`, `TRUST_PROXY_HOPS`. Production dùng Resend qua SMTP ở `send.vbloom.shop`; các tên biến được đặt trong Render là `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` và `PUBLIC_BASE_URL`. Khóa giới hạn quyền gửi theo miền; luân chuyển bằng cách tạo khóa Sending mới cho miền trong Resend, cập nhật `SMTP_PASSWORD` ở Render, chờ deploy chạy khỏe rồi thu hồi khóa cũ. Để tắt email, bỏ `SMTP_HOST` khỏi Render; giao diện trở lại hướng dẫn nhờ BQL. Không đưa giá trị khóa vào repo hoặc tài liệu. Gửi bằng `nodemailer` ([mailer.ts](../../apps/api/src/modules/auth/mailer.ts)); phát triển và E2E dùng Mailpit trong `compose.yaml`. Bộ gửi thư được tiêm qua token `MAIL_TRANSPORT`, nên kiểm thử tích hợp đọc thư từ bộ ghi trong bộ nhớ, còn E2E đọc từ API của Mailpit.

**Dữ liệu**: `password_reset_tokens` (băm mã, hạn, dấu đã dùng) và `rate_limit_buckets`, migration [1795218400000-password-reset.ts](../../apps/api/src/database/migrations/1795218400000-password-reset.ts).

| Mã ca (nhóm đặt) | Điều kiện nghiệm thu                                                                                                                                         | Bằng chứng                                                                |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| AC-TK08-1        | Email không tồn tại, tồn tại, tạm khóa, BQL: cùng phản hồi; chỉ tài khoản hợp lệ có thư và mã; email viết hoa/khoảng trắng vẫn khớp                          | integration, E2E                                                          |
| AC-TK08-2        | Mã 43 ký tự, CSDL chỉ có SHA-256, hạn 30 phút, liên kết dùng địa chỉ cấu hình dù có header Host/Forwarded giả                                                | integration                                                               |
| AC-TK08-3        | Đặt lại: mật khẩu mới đăng nhập được, cũ không, mọi phiên cũ bị đóng, khóa đăng nhập sai được gỡ                                                             | integration, E2E                                                          |
| AC-TK08-4        | Mật khẩu yếu bị 422 và mã còn dùng                                                                                                                           | integration, E2E                                                          |
| AC-TK08-5        | Mã hết hạn (đúng ranh 30 phút), đã dùng, bị thay, sai, tài khoản bị khóa sau khi xin mã: cùng lỗi, mật khẩu không đổi; hai lần dùng đồng thời một thành công | integration, E2E                                                          |
| AC-TK08-6        | Giới hạn email 3/giờ kể cả email lạ và dạng viết khác, hết cửa sổ dùng lại được; IP 20/giờ; 8 yêu cầu đồng thời cùng email chỉ 3 qua                         | integration                                                               |
| AC-TK08-7        | Giới hạn nằm trong CSDL, không lưu email/IP rõ, còn nguyên khi một tiến trình API khác khởi động                                                             | integration                                                               |
| AC-TK08-8        | Chưa cấu hình SMTP: `emailEnabled:false`, yêu cầu 503 không ghi gì, trang chỉ hiện hướng dẫn nhờ BQL; SMTP lỗi vẫn trả 202                                   | integration, E2E (nhánh giao diện kiểm bằng cách đổi phản hồi trạng thái) |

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
- **Dọn bucket giới hạn tần suất ([password-reset.service.ts](../../apps/api/src/modules/auth/password-reset.service.ts)):** Phase 0 chuyển dọn các bản ghi `rate_limit_buckets` cũ hơn 24 giờ sang worker. Cách đếm đăng nhập sai hiện hành ở [mục dưới](#khoa-dang-nhap-sai) (thay `recordFailure` khóa dòng tài khoản cũ).
- **Thoát ký tự đại diện tìm kiếm:** Truy vấn tìm kiếm tài khoản BQL `GET /api/admin/accounts?q=` thoát ký tự `\`, `%`, `_` bằng `escapeLike` ([dto.ts](../../apps/api/src/common/dto.ts)) để tìm chuỗi chứa ký tự đặc biệt không khớp nhầm toàn bộ bảng. Kiểm thử tại [review-fixes.test.mjs](../../tests/integration/review-fixes.test.mjs).

## Xác minh email, hồ sơ và phiên

Thành viên mới vào được `/tai-khoan` ngay sau khi đăng ký. Trong email vBloom, mở liên kết `/xac-minh-email` rồi bấm **Xác minh địa chỉ email**. `POST /api/auth/verify-email/confirm` khóa tài khoản, kiểm mã băm còn hạn và tiêu thụ mã cùng lúc ghi `emailVerifiedAt`. Mã dùng một lần trong 24 giờ. **Gửi lại thư xác minh** gọi `POST /api/auth/verify-email/resend` bằng phiên thành viên, thay mã cũ, giới hạn 3 lần/giờ. Khách vẫn lưu nháp bình thường. Gửi RFQ trước khi xác minh nhận 403 `EMAIL_NOT_VERIFIED`.

Tại **Tài khoản**, phần thông tin cá nhân lưu họ tên, số điện thoại chuẩn hóa và tổ chức qua `PUT /api/auth/profile`. Sổ địa chỉ dùng `GET/POST /api/auth/addresses` và `PUT/DELETE /api/auth/addresses/:id` với quyền chủ sở hữu. Địa chỉ mặc định có thể điền sẵn khi tạo RFQ chọn giao tới địa chỉ. Thành viên lưu hoặc xóa thông tin xuất hóa đơn qua `GET/PUT/DELETE /api/auth/business-profile`. Mã số thuế là chuỗi 10 hoặc 13 chữ số để giữ số 0 đầu.

**Phiên đăng nhập** lấy các phiên còn hiệu lực từ `GET /api/auth/sessions` và đánh dấu thiết bị hiện tại. **Đăng xuất các thiết bị khác** gọi `DELETE /api/auth/sessions/others` để thu hồi mọi phiên khác của cùng tài khoản. Cookie dùng cùng cửa sổ 24 giờ không hoạt động với phiên máy chủ; ngoài ra mỗi phiên chết sau 30 ngày kể từ lúc cấp (`sessions.createdAt`, hằng `SESSION_ABSOLUTE_MS`) dù người dùng dùng liên tục, nên phiên bị lộ không sống mãi nhờ gia hạn trượt. `AuthGuard.attachUser` kiểm điều này ở mỗi yêu cầu; tác vụ dọn nền xóa các phiên quá hạn tuyệt đối. Luồng SSE (tin nhắn, thông báo) chỉ kiểm hạn không hoạt động khi kiểm lại phiên giữa chừng, nhưng chỉ mở được qua guard nên không mở mới sau 30 ngày.

[Guard](../../apps/api/src/modules/auth/auth.guard.ts) áp quota 5 lần/giờ/IP cho từng loại đăng ký, 30 lần/15 phút/IP cho đăng nhập và 10 lần/15 phút/tài khoản cho `POST /api/auth/change-password`, ngoài bộ đếm đăng nhập sai ở mục dưới. Bộ đếm lưu trong PostgreSQL và được worker dọn định kỳ. Đăng ký (`POST /api/auth/register`) cấp phiên trực tiếp trong giao dịch tạo tài khoản thông qua `issueSession`, tránh băm `argon2id` hai lần.

## Nhân viên nhà vườn (FR-AUTH-07)

Nhân viên **không còn là một loại tài khoản**. Chủ nhà vườn thêm một thành viên đã có tài khoản bằng email (`POST /api/artisans/me/staff { email, title? }`, xem [artisans](artisans.md#nhan-vien-vuon)); người đó vẫn là `member`, vẫn mua hàng như thường, và guard nạp `farm = { …, isOwner: false }` cho họ. Nhân viên vào Kênh nhà vườn, dùng sản phẩm, lô, báo giá, phần việc, đánh giá (đọc) và tin nội bộ; không vào `/quan-ly/ho-so`, ngân hàng, danh sách nhân viên hay phản hồi đánh giá (`@FarmAccess({ owner: true })` → 403). Thu hồi (`DELETE /api/artisans/me/staff/:staffId`) chỉ đặt `revokedAt`: **không còn khóa tài khoản hay xóa phiên**, vì người đó chỉ mất quyền nhà vườn ở yêu cầu kế tiếp (guard nạp lại). Chủ bị tạm khóa tài khoản thì phiên nhân viên của vườn đó bị đóng. Xem [ProfileController](../../apps/api/src/modules/auth/profile.controller.ts) cho phần hồ sơ cá nhân.

## Vai trò BQL và xác thực hai bước

Kiểm duyệt viên quản lý hồ sơ nhà vườn, lô, nội dung và đánh giá. Điều phối viên xử lý phương án cung ứng, chuyển phân bổ, bảng kê xe lạnh và hòa giải. Tài chính xử lý đối soát, chứng từ, duyệt/chi rút tiền và quyết toán khiếu nại. Quản trị hệ thống kế thừa các quyền BQL. Vai trò `admin` hiện có tương đương quản trị hệ thống. Người giao chỉ xử lý chuyến được phân công.

Chủ nhà vườn (`@FarmAccess({ owner: true })`), tài chính và quản trị hệ thống mở `/tai-khoan`, nhập mật khẩu để tạo cấu hình TOTP, quét QR bằng ứng dụng xác thực rồi nhập mã 6 số. Sau khi bật, có thể dùng mã một lần gửi tới email đã xác minh nếu có cấu hình SMTP. Mã email hết hạn sau 5 phút. Phiên xác thực thêm có hiệu lực 10 phút và mã TOTP đã dùng không dùng lại được. Tài chính và quản trị hệ thống bắt buộc bật xác thực trước khi duyệt hoặc ghi chi. Khi chủ vườn đã bật xác thực thì thao tác đổi thông tin ngân hàng và yêu cầu rút cũng cần xác thực phiên.

[TwoFactorService](../../apps/api/src/modules/auth/two-factor.service.ts) lưu khóa TOTP mã hóa AES-256-GCM theo ID tài khoản. [factor-crypto.ts](../../apps/api/src/modules/auth/factor-crypto.ts) còn giữ mã bàn giao của đơn lẻ và chuyến giao: `open()` báo lỗi khi không giải mã được và dùng cho xác thực; `reveal()` trả `undefined`, chỉ dùng để hiển thị mã, nên đổi `TWO_FACTOR_KEY` không làm hỏng trang đơn. Cấu hình, bật, kiểm tra, gửi mã email và tắt dùng `/api/auth/2fa/*`. Khi tạm khóa chủ vườn, giao dịch xóa phiên của chủ và nhân viên còn hiệu lực. Đăng nhập nhân viên kiểm tra tài khoản chủ dưới khóa giao dịch, và các API nhà vườn còn kiểm tra lại quyền tại thời điểm sử dụng.

Khi đăng nhập hoặc đăng ký tài khoản thành viên, API kiểm tra cookie giỏ khách và gộp giỏ trong giao dịch trước khi trả phiên. Trình duyệt nhận giỏ tài khoản sau khi đổi phiên. [Chi tiết giỏ hàng](retail.md)

## Quyền riêng tư và bảo vệ dữ liệu cá nhân NĐ 13/2023 (Phase 4)

- **Đồng ý thu thập dữ liệu (`RegisterDto` nay dùng chung, [auth.service.ts](../../apps/api/src/modules/auth/auth.service.ts)):** `accounts."privacyConsentAt"` và `"anonymizedAt"` thêm ở migration `1795820100000`. Giao diện `/dang-ky` ([auth/pages.tsx](../../apps/web/src/features/auth/pages.tsx), [validation.ts](../../apps/web/src/features/auth/validation.ts)) yêu cầu tick xác nhận đồng ý NĐ 13/2023 (`privacyConsent: true`); API từ chối `privacyConsent: false` bằng `422` và ghi dấu thời gian đồng ý khi tạo tài khoản.
- **Xuất dữ liệu cá nhân (`GET /api/auth/me/privacy-export`):** [PrivacyService](../../apps/api/src/modules/auth/privacy.service.ts) trả JSON tổng hợp tài khoản, địa chỉ lưu, hồ sơ doanh nghiệp/nhà vườn, tùy chọn thông báo, tóm tắt đơn sỉ/lẻ/vé tham quan và đánh giá đã viết, kèm header `Cache-Control: private, no-store` và tuyệt đối loại bỏ `passwordHash`, token phiên hay bí mật TOTP.
- **Ẩn danh tài khoản (`POST /api/auth/me/anonymize`, `@Idempotent(true)`):** Yêu cầu mật khẩu hiện tại, `confirm: true` (và bước xác thực 2FA nếu đã bật), khóa hàng `accounts` `FOR UPDATE`. Nếu còn đơn sỉ/lẻ, vé tham quan đang mở, số dư (kể cả âm) hoặc ký quỹ trên `farm_wallets`, khoản hoàn chưa trả cho khách, lệnh rút chưa chốt hoặc khiếu nại chưa đóng (`status <> 'closed'`, bao gồm trạng thái `resolved` chờ tài chính quyết toán) sẽ chặn bằng `409 ACTIVE_OBLIGATIONS`; khi sạch nghĩa vụ, ẩn danh email (`deleted-<id>@anonymized.vbloom.invalid`), số điện thoại, họ tên, thu hồi toàn bộ phiên/2FA/giỏ hàng/outbox chờ, xóa mã xác minh email và tài khoản nhận hoàn. Yêu cầu báo giá không thành đơn được thay tên, điện thoại, email, địa chỉ giao bằng giá trị trung tính. **Giữ lại cho chứng từ kế toán:** sổ cái, hóa đơn và dữ liệu (tên, địa chỉ, liên hệ, tài khoản đã nhận tiền hoàn) ghi trên đơn đã giao dịch; hộp xác nhận trên giao diện nói rõ điều này. Với tài khoản chủ nhà vườn, hệ thống đồng thời đặt `artisan_profiles."publicReady" = false` để ẩn gian hàng, chuyển các `tour_experiences` đang `active` sang `paused`, đặt `revokedAt` cho toàn bộ `farm_staff` của vườn và xóa ngay các phiên đang hoạt động của nhân viên đó. [ProfileController](../../apps/api/src/modules/auth/profile.controller.ts) gọi `res.clearCookie(SESSION_COOKIE, { path: '/' })` khi ẩn danh thành công.
- Giao diện tự phục vụ nằm trong `PrivacyPanel` và `NotificationPrefsPanel` tại `/tai-khoan` ([account-profile.tsx](../../apps/web/src/features/auth/account-profile.tsx)). Kiểm thử tại [commercial-phase4.test.mjs](../../tests/integration/commercial-phase4.test.mjs) và [commercial-phase4.spec.ts](../../tests/e2e/commercial-phase4.spec.ts).

## Bố cục chia đôi bản sắc v2 và trạng thái lỗi/404 (Việc 2, 02/12/2026)

- **Bố cục xác thực chia đôi ([auth/pages.tsx](../../apps/web/src/features/auth/pages.tsx), [password-reset.tsx](../../apps/web/src/features/auth/password-reset.tsx), [pages.module.css](../../apps/web/src/features/auth/pages.module.css)):** Cả nhóm đăng nhập, đăng ký, quên mật khẩu, đặt lại mật khẩu và xác minh email chạy dưới khung chia đôi `AuthFrame` (`splitIdentity`) kèm header chế độ `authOnly` (chỉ còn logo, `Về trang chủ` và nút chuyển `Đăng nhập`/`Đăng ký`), cột ảnh `BrandImage` (`brand-auth-login-tall` với dự phòng `hero-lamps-tall`) và `PaperTexture variant="giay-do"` ở phần biểu mẫu.
- **Thẻ chọn vai trò & quy trình 4 bước:** `/dang-ky` và `/dang-ky/nha-vuon` đặt hai thẻ chọn vai trò có minh họa (`brand-auth-register-buyer`, `brand-auth-register-farm` qua `hasBrandImage()`) ở đầu biểu mẫu; `/dang-ky/nha-vuon` hiển thị `Stepper` 4 bước (`Tài khoản → Nhà vườn → Minh chứng → BQL duyệt`) phía trên ba nhóm `<fieldset>`/`<legend>` hiện có.
- **Trang 404 và trạng thái rỗng/lỗi ([ui.tsx](../../apps/web/src/components/ui.tsx)):** `NotFound`, `Empty` và `ErrorState` bổ sung minh họa nét mực `InkIllustration` (`bicycle`, `lamp-post` hoặc tên truyền vào) trên nền `PaperTexture`.

## Trang xác thực sau rà soát (Việc 4, 04/12/2026)

Ảnh đăng nhập và chọn vai trò thuộc bộ 1B, có thông tin nguồn tại `/nguon-anh`.

Trong **Tài khoản → Phiên đăng nhập**, [Devices](../../apps/web/src/features/auth/account-profile.tsx) lấy danh sách từ `GET /api/auth/sessions`, hiện ba phiên đầu và luôn giữ thiết bị hiện tại. Chọn **Xem tất cả** rồi **Thu gọn** để kiểm tra khi có nhiều phiên. Thao tác đăng xuất thiết bị khác vẫn áp dụng cho mọi phiên khác, kể cả phiên ẩn.

Ở máy tính, cột ảnh của đăng ký nhà vườn đứng yên dưới header khi biểu mẫu dài ([pages.module.css](../../apps/web/src/features/auth/pages.module.css)).

**Đã sửa một phần (plans/003):** đăng ký công khai nay bắt buộc `privacyConsent: true` ở DTO (xem [mô hình thành viên](#đăng-ký-tối-thiểu-và-đồng-ý-chính-sách)). Còn lại: `createAccount` vẫn ghi `privacyConsentAt` cho tài khoản BQL do `provision` tạo hộ, và migration `1795820100000` điền ngược từ `createdAt`; cần chốt cách ghi nhận đồng ý cho các trường hợp đó.

## Trình bày biểu mẫu

[Khung xác thực](../../apps/web/src/features/auth/pages.tsx) đặt biểu mẫu bên trái, ảnh vườn cùng lời dẫn bên phải. Ở màn hình hẹp, ảnh được thu gọn để khách đến ngay các trường nhập. Đổi vai trò ngay đầu trang đăng ký, thử gửi thiếu trường và dùng Tab để kiểm tra vị trí lỗi. Thanh điều hướng vẫn cho về trang chủ và chuyển giữa đăng nhập, đăng ký. Quy tắc xác minh, tải minh chứng và đường dẫn tiếp tục sau đăng nhập giữ nguyên.

<a id="khoa-dang-nhap-sai"></a>

## Giới hạn đăng nhập sai (QT-TK-06, rà soát bảo mật 19/12/2026)

**Vấn đề đã sửa.** Trước đây 5 lần sai khóa cả tài khoản 15 phút, nên người lạ có thể khóa BQL hoặc tài khoản demo bất cứ lúc nào chỉ bằng vài yêu cầu sai (từ chối dịch vụ). Lý do và đánh đổi nằm ở [nhật ký quyết định](../architecture.md#nhat-ky).

**Hành vi hiện nay** ([auth.service.ts](../../apps/api/src/modules/auth/auth.service.ts) `login`, [rate-limit.ts](../../apps/api/src/modules/auth/rate-limit.ts)):

| Bộ đếm                   | Khóa (băm SHA-256 trong `rate_limit_buckets`) | Ngưỡng             | Hệ quả                                                                                         |
| ------------------------ | --------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------- |
| Theo cặp (tài khoản, IP) | `login-fail:<email>\|<ip>`                    | 5 lần sai/15 phút  | IP đó nhận 429 `TOO_MANY_ATTEMPTS` với tài khoản đó; IP khác và tài khoản khác không ảnh hưởng |
| Theo tài khoản (mọi IP)  | `login-fail-account:<email>`                  | 50 lần sai/15 phút | Mọi IP nhận 429 với tài khoản đó; chặn đoán mật khẩu phân tán                                  |

- Bộ đếm tính theo chuỗi email dù có tài khoản hay không, nên 429 không tiết lộ email có đăng ký; thông báo 401 vẫn chung chung và có băm giả để cân bằng thời gian (QT-TK-03). Email và IP không được lưu rõ.
- Kiểm tra chặn diễn ra **trước** khi băm mật khẩu: IP bị chặn không tốn CPU argon2. Lần đúng xóa bộ đếm của cặp (tài khoản, IP) đó; hết cửa sổ cố định 15 phút (tính từ lần sai đầu) thì tự mở.
- Đặt lại mật khẩu bằng email xóa bộ đếm của cặp (tài khoản, IP) đang gửi yêu cầu và bộ đếm cả tài khoản; các IP khác tự mở sau tối đa 15 phút.
- Cột cũ `failedLogins`, `failedWindowStart`, `lockedUntil` còn trong bảng `accounts` nhưng không còn ghi hay đọc khi đăng nhập (giữ để không có migration phá hủy; việc xóa cột nên làm ở đợt dọn sau).
- Phụ thuộc `TRUST_PROXY_HOPS`: IP lấy từ `req.ip`. Sai giá trị này làm mọi người chung IP hoặc cho phép giả IP; cách chẩn đoán qua trường `xffEntries` ở [development](../development.md#chan-doan-proxy).

**Kiểm thử đã chạy.** [auth-artisans.test.mjs](../../tests/integration/auth-artisans.test.mjs): IP bị chặn không cản IP khác và tài khoản khác, email không tồn tại bị chặn giống hệt, hết cửa sổ thì mở, đăng nhập đúng xóa bộ đếm, trần 50 lần phân tán, phiên hết hạn tuyệt đối 30 ngày, đổi mật khẩu 10 lần/15 phút, đặt lại mật khẩu tạm cần xác thực hai bước. [password-reset.test.mjs](../../tests/integration/password-reset.test.mjs) kiểm đặt lại bằng email gỡ chặn.

## Truy cập dữ liệu bằng entity (19/12/2026)

`auth.service.ts`, `privacy.service.ts`, `two-factor.service.ts` và `email-verification.service.ts` không còn SQL thô: dùng repository/`EntityManager` trên các entity `Account`, `Session`, `AccountFactor`, `EmailVerificationToken`, `PasswordResetToken`... Các điểm đáng chú ý: tạm khóa tài khoản thu hồi phiên nhân viên bằng hai bước (tìm nhà vườn sở hữu, tìm nhân viên chưa thu hồi, xóa phiên theo `In(...)`) thay cho `DELETE ... USING`; danh sách tài khoản gộp hai truy vấn (nhà vườn sở hữu, nhân viên) trong TypeScript thay cho `UNION ALL`; mã xác minh email và khóa TOTP ghi bằng `upsert`; kiểm tra nghĩa vụ trước khi ẩn danh dùng `exists`/`getExists`; xuất dữ liệu cá nhân chọn đúng cột bằng `select`. Khóa dòng vẫn là `pessimistic_write`, thứ tự khóa và ranh giới giao dịch giữ nguyên.

## Giao diện quản lý tài khoản Super Admin (20/12/2026)

- **Bộ lọc một hàng & phân trang rõ trạng thái** ([admin.tsx](../../apps/web/src/features/auth/admin.tsx), [admin.module.css](../../apps/web/src/features/auth/admin.module.css)): ô tìm kiếm (có `placeholder`), bộ lọc trạng thái, bộ lọc vai trò và nút `"Xóa bộ lọc"` (`tone="quiet"`) xếp trên một hàng trên máy tính và tự xuống dòng gọn trên màn hẹp. Phân trang dùng nút `Button tone="secondary"` để trạng thái vô hiệu mờ tự nhiên thay vì nền đặc xám.
- **Thẻ gọn trên điện thoại (`<= 720 px`)**: thay bảng nhiều cột bằng danh sách thẻ gồm họ tên, email, nhãn vai trò, nhãn nhà vườn (nếu có), trạng thái và `ActionMenu`.
- **Đặt lại mật khẩu**: hộp thoại nêu họ tên và email của tài khoản đang đặt lại; khi tạo mật khẩu tạm thời, màn kết quả nhắc mật khẩu chỉ hiện một lần và nút thoát là "Đóng", báo toast (`notify.success`) và có nút `"Chép mật khẩu"` (`notify.copied`).

## Quản lý tài khoản dùng bộ lọc và phân trang chung (22/12/2026)

`/quan-tri/tai-khoan` dùng `ListFilters` và `ListPager` như các danh sách khác ([admin.tsx](../../apps/web/src/features/auth/admin.tsx)): tìm theo tên, email, số điện thoại; lọc trạng thái và vai trò; chip bộ lọc đang bật và "Xóa bộ lọc". Tham số URL `tim`, `trang-thai`, `vai-tro`, `trang` và API không đổi.

## Bố cục trang (23/12/2026)

Ở [trang tài khoản](../../apps/web/src/features/auth/pages.tsx), mở thẳng `/tai-khoan?muc=rieng-tu` trên điện thoại để thấy mục đang chọn ngay trong khung. Khi đổi mục, thanh chỉ cuộn ngang vừa đủ để thấy nhãn. Các phím mũi tên di chuyển tiêu điểm và Enter chọn mục.

Hồ sơ có cột tóm tắt. Người dùng thêm, sửa hoặc xóa địa chỉ trong ngăn trượt. Khi bấm **Đóng** rồi mở ngay địa chỉ khác, [biểu mẫu](../../apps/web/src/features/auth/account-profile.tsx) lấy dữ liệu của địa chỉ vừa chọn. Đóng ngăn không lưu bản nháp.

Thẻ tóm tắt tách Nhà vườn, Vai trò ở vườn, Trạng thái ở vườn; lời nhắc xác minh email nằm đầu trang. Danh sách địa chỉ là các hàng cách nhau bằng đường kẻ.

## Điều hướng tài khoản, tùy chọn thông báo theo vai trò và phiên đăng nhập (26/12/2026)

Phần cập nhật chỉ thay đổi giao diện và mô hình trạng thái ở frontend (`apps/web/src/features/auth/`), không thay đổi endpoint, quyền hay dịch vụ gửi thông báo ở backend.

- **Điều hướng mục tài khoản trên màn hẹp (BUY-08, [pages.tsx](../../apps/web/src/features/auth/pages.tsx), [pages.module.css](../../apps/web/src/features/auth/pages.module.css)):**
  - Trên điện thoại (`< 640 px`), ngay trên dải tab ngang có thanh mục hiện tại (`Mục X/Y · Tên mục`) kèm nút **Tất cả N mục** mở bảng trượt `BottomSheet` liệt kê đầy đủ các mục (Hồ sơ, Địa chỉ, Hóa đơn, Hoàn tiền, Bảo mật, Thông báo, Quyền riêng tư) kèm mô tả ngắn và dấu mục đang chọn.
  - Dải `role="tablist"` giữ vạch trượt `useTabStrip`, tự theo dõi trạng thái tràn hai phía (`data-scroll-left` / `data-scroll-right`) để hiện nút cuộn trái/phải tách khỏi vùng chạm của từng tab và chỉ làm mờ đúng mép còn mục khuất. Khi đổi mục bằng tab, bảng trượt hay bàn phím (`ArrowLeft`/`ArrowRight`/`Home`/`End`), URL `?muc=...` được đẩy vào lịch sử để nút **Quay lại** của trình duyệt trở về đúng mục trước đó, đồng thời vẫn kích hoạt hộp xác nhận khi có thay đổi chưa lưu.
- **Tùy chọn nhận thông báo theo kênh và trạng thái nhà vườn (ACCT-01, [account-profile.tsx](../../apps/web/src/features/auth/account-profile.tsx), [account-profile-model.ts](../../apps/web/src/features/auth/account-profile-model.ts)):**
  - Email bảo mật tài khoản (xác minh email, đặt lại mật khẩu, 2FA) được tách thành một hàng khóa cố định mang nhãn **Luôn bật**, không trộn vào danh sách hộp kiểm.
  - Các tùy chọn được gom thành hai nhóm chính **Qua email** và **Qua Zalo / SMS**. Nhóm **Kênh nhà vườn** (`emailPayouts` — email giải ngân ví nhà vườn) chỉ hiển thị khi tài khoản là chủ nhà vườn (`user.farm?.isOwner === true`), không làm nhiễu khách mua chưa mở vườn hay nhân viên vườn.
  - Khi gửi `PUT /api/notifications/preferences`, `buildNotificationPrefsPayload` chỉ cập nhật các khóa đang hiển thị và giữ nguyên giá trị đã lưu ở máy chủ cho các khóa bị ẩn, tránh ghi đè mất tùy chọn cũ khi đổi vai trò.
- **Danh sách phiên đăng nhập trong tab Bảo mật (ACCT-02, [account-profile.tsx](../../apps/web/src/features/auth/account-profile.tsx), [account-profile-model.ts](../../apps/web/src/features/auth/account-profile-model.ts)):**
  - `partitionAccountSessions` luôn tách **Thiết bị này** (`Đang dùng`) lên đầu khối riêng và sắp các phiên khác theo `lastActiveAt` giảm dần.
  - Tiêu đề **Các phiên khác (N)** đi kèm nút **Đăng xuất N phiên khác** và dòng giải thích thao tác chỉ đóng các phiên bên dưới, giữ nguyên thiết bị hiện tại. Mỗi dòng nhấn thời điểm **Hoạt động gần nhất**, gom chi tiết mốc đăng nhập vào vùng mở **Xem mốc đăng nhập**, và chỉ dùng nhãn trung tính **Phiên khác** (không suy đoán tên thiết bị khi API chỉ trả mốc thời gian).

**Kiểm tra đã chạy:** unit test [account-profile-model.test.ts](../../apps/web/src/features/auth/account-profile-model.test.ts) (4 ca kiểm tra ẩn/hiện `emailPayouts` theo vai trò, bảo toàn giá trị ẩn khi lưu và phân tách/sắp xếp phiên), ESLint, Prettier, và kiểm tra trực quan trên ứng dụng chạy thật ở `320 px`, `390 px` và `1.440 px` với khách mua, chủ nhà vườn và nhân viên vườn (không tràn ngang, mở bảng chọn mục cuối và quay lại bằng nút trình duyệt). Chưa chạy kiểm thử ghi thực tế lên dịch vụ gửi email/Zalo hay thu hồi phiên thật.

## Sổ địa chỉ hành chính 2 cấp và tọa độ tùy chọn (27/12/2026)

- **Cách dùng và giao diện ([address-form.tsx](../../apps/web/src/features/auth/address-form.tsx), [vn-locations.ts](../../apps/web/src/features/auth/vn-locations.ts), [delivery-map-picker.tsx](../../apps/web/src/features/auth/delivery-map-picker.tsx)):** Biểu mẫu địa chỉ dùng chung giữa tab **Địa chỉ** của `/tai-khoan` (ngăn trượt rộng) và trang `/thanh-toan` (hộp thoại rộng `Modal size="wide"` và biểu mẫu nội tuyến khi chưa có địa chỉ). Các trường chia thành ba phần rõ ràng: (1) thông tin người nhận kèm gợi ý nhanh tên địa chỉ (`Nhà riêng`, `Cửa hàng`, `Văn phòng`), (2) chọn khu lớn trước (**Tỉnh / Thành phố**, 34 đơn vị từ gói `new-vn-provinces`) rồi mới mở khóa khu bé (**Phường / Xã** thuộc tỉnh/thành đã chọn) và ô **Địa chỉ chi tiết (số nhà, ngõ, tên đường)** kèm dòng xem trước địa chỉ hoàn chỉnh, (3) mục **Tọa độ trên bản đồ (Không bắt buộc)** tải lười Leaflet/OSM khi người dùng mở để bấm/kéo ghim hoặc lấy vị trí hiện tại.
- **Backend và dữ liệu ([profile.entity.ts](../../apps/api/src/modules/auth/profile.entity.ts), [profile.dto.ts](../../apps/api/src/modules/auth/profile.dto.ts), [profile.service.ts](../../apps/api/src/modules/auth/profile.service.ts), [1796300000000-address-province-and-coords.ts](../../apps/api/src/database/migrations/1796300000000-address-province-and-coords.ts)):** Bảng `saved_addresses` bổ sung cột `province varchar(100) NOT NULL DEFAULT ''`, `lat decimal(9,6)`, `lng decimal(9,6)` (kèm ràng buộc `CHECK` cặp tọa độ cùng rỗng hoặc cùng hợp lệ trong `[-90, 90]` / `[-180, 180]`), và đặt mặc định `''` cho `district`. `POST/PUT /api/auth/addresses` yêu cầu có ít nhất `province` hoặc `district` (giữ tương thích ngược cho địa chỉ cũ) và kiểm tra tính đầy đủ cặp tọa độ. Xuất dữ liệu cá nhân ([privacy.service.ts](../../apps/api/src/modules/auth/privacy.service.ts)) bao gồm cả `province`, `lat`, `lng`.
