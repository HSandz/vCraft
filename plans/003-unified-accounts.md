# 003 — Tài khoản thành viên chung, mở nhà vườn như mở shop

- **Status** Đã triển khai trên `main`
- **Severity** HIGH (đổi mô hình tài khoản, đảo QĐ-10/QĐ-22/QT-TK-01)
- **Nguồn quyết định** Người dùng yêu cầu ngày 12/12/2026 và chọn toàn bộ phương án đề xuất.

## Mục tiêu

Mọi người dùng tự đăng ký với thông tin tối thiểu và trở thành **thành viên** (`member`). Thành viên dùng chung mọi màn hình mua hàng, tham quan, báo giá, nhắn tin, đánh giá, khiếu nại. Thành viên có thể **mở nhà vườn** (như mở shop trên Shopee); khi đó có thêm "Kênh nhà vườn" nhưng vẫn mua hàng như thường. BQL và người giao hàng vẫn là tài khoản nội bộ riêng, không mua hàng.

## Quyết định đã chốt

1. Tài khoản BQL (`admin`, `super_admin`, `moderator`, `coordinator`, `finance_admin`) và `shipper` là tài khoản nội bộ, không có quyền thành viên (tách nhiệm vụ).
2. Nhân viên vườn là thành viên bình thường được chủ vườn thêm bằng email tài khoản đã có; vẫn mua hàng như thành viên.
3. Đăng ký chỉ cần email, mật khẩu, họ tên và đồng ý chính sách (bắt buộc `true`). Số điện thoại hỏi khi lưu địa chỉ/thanh toán và khi nộp hồ sơ nhà vườn. Phải xác minh email trước khi nộp hồ sơ mở nhà vườn.
4. Mỗi tài khoản sở hữu tối đa một nhà vườn; một tài khoản chỉ thuộc tối đa một nhà vườn (chủ hoặc nhân viên).
5. Giao diện: hai không gian — "Mua hàng" (`/khach-hang`, …) và "Kênh nhà vườn" (`/quan-ly/…`) — với nút chuyển ở header.

## Hợp đồng kỹ thuật (mọi agent tuân theo)

### Dữ liệu (migration `1795906400000-unified-accounts.ts`)

- `accounts.role`: giá trị `'member' | 'admin' | 'super_admin' | 'moderator' | 'coordinator' | 'finance_admin' | 'shipper'`. Migration đổi `buyer`, `artisan`, `artisan_staff` → `member`. Kiểu TS: `Role = 'member' | StaffRole`; `StaffRole` gồm các vai trò nội bộ.
- `accounts.status`: chỉ `'active' | 'suspended'`. Migration đổi `pending`/`rejected` → `active` (trạng thái chuyển sang nhà vườn).
- `accounts.phone`: cho phép `NULL`.
- `artisan_profiles.status` varchar(16) NOT NULL: `'pending' | 'rejected' | 'active' | 'suspended'` (kiểu `FarmStatus`), có index; `artisan_profiles."statusReason"` text NULL. Backfill từ tài khoản chủ: `pending`/`rejected`/`active` giữ nguyên; tài khoản chủ `suspended` → nhà vườn `suspended` (tài khoản vẫn `suspended`, giữ lý do).
- `farm_staff` giữ nguyên; `accountId` là tài khoản `member`.

### Phiên và guard

- `AuthUser.farm: FarmMembership | null` với `FarmMembership = { id: string; slug: string; name: string; status: FarmStatus; isOwner: boolean }`. Guard nạp một lần mỗi yêu cầu: nhà vườn mình sở hữu, hoặc bản ghi `farm_staff` chưa thu hồi mà tài khoản chủ đang `active` (nếu chủ không `active` thì `farm = null` với nhân viên).
- `@Roles(...)` chỉ còn dùng cho `'member'` và vai trò nội bộ. Quy tắc `super_admin` thỏa `admin` giữ nguyên.
- Decorator mới `@FarmAccess(options?: { owner?: boolean; statuses?: FarmStatus[] })` (mặc định `statuses: ['active']`). Guard: nếu có metadata FarmAccess thì cho qua khi **hoặc** `user.role` nằm trong `@Roles` (vai trò nội bộ đi kèm) **hoặc** (`user.role === 'member'` và `user.farm` khác null và `user.farm.status` thuộc `statuses` và (không yêu cầu owner hoặc `isOwner`)). Lỗi: không có nhà vườn → 403 `FARM_REQUIRED`; sai trạng thái → 403 `FARM_NOT_ACTIVE` (thông điệp chờ duyệt/bị từ chối/tạm ngưng như cũ); không phải chủ → 403 `FORBIDDEN`.
- Bỏ `@AllowStatuses`: tài khoản `suspended` không có phiên nên mọi endpoint chỉ cần `active`.
- `apps/api/src/modules/artisans/farm-access.ts` xuất:
  - `resolveFarmProfile(manager, user)` — dùng `user.farm`, nạp `ArtisanProfile`, ném 403 nếu không có; trả `{ profile, isOwner }` như cũ.
  - `activeFarmSql(farmAlias, ownerAlias)` → chuỗi SQL `${farm}.status = 'active' AND ${owner}.status = 'active'`. Mọi truy vấn công khai/khớp nhà vườn dùng helper này thay cho `a.status = 'active'`.
  - `isOwnFarm(user, artisanId)` và `assertNotOwnFarm(user, artisanId, message?)` → 403 mã `OWN_FARM`.
- `admin-roles.ts`: thêm `STAFF_ROLES` (mọi vai trò nội bộ) và `isStaff(role)`.

### Quy tắc chống tự giao dịch (mới)

Áp dụng cho chủ và nhân viên của nhà vườn (`user.farm?.id`): không thêm vào giỏ/thanh toán sản phẩm của nhà vườn mình (kiểm cả lúc checkout); nhà vườn mình không được mời vào yêu cầu báo giá của mình, không gửi yêu cầu chỉ định cho nhà vườn mình, không chào giá yêu cầu của chính mình; không đánh giá, không đặt vé tham quan, không mở hội thoại "hỏi nhà vườn" với nhà vườn mình; không khiếu nại chính mình.

### Tạm khóa

- Tạm khóa **tài khoản** (`/api/admin/accounts/:id/suspend`): như cũ, hủy phiên; nhà vườn sở hữu tự ẩn vì `activeFarmSql` xét cả tài khoản chủ; phiên nhân viên của vườn đó bị đóng như cũ. Sự kiện `AccountEvents.emitSuspended(manager, account, reason)` — handler báo giá hủy yêu cầu mở của người đó **và** nếu sở hữu nhà vườn thì cho hết hiệu lực chào giá đang nộp.
- Tạm khóa **nhà vườn** (`POST /api/admin/artisans/:id/suspend` {reason}, `/unsuspend`, quyền `MODERATOR_ROLES`): chỉ đổi `artisan_profiles.status` (`active` ↔ `suspended`), ghi lịch sử, phát `AccountEvents.emitFarmSuspended(manager, profile, reason)` để hết hiệu lực chào giá. Chủ vẫn đăng nhập và mua hàng.

### API

- `POST /api/auth/register` body `{ email, password, fullName, privacyConsent: true }` (consent bắt buộc đúng `true`; `phone`, `organization` tùy chọn). Tạo `member`, `active`, email chưa xác minh, đăng nhập luôn, gộp giỏ khách như cũ.
- `GET /api/auth/me` → `{ user: PublicUser | null }`, `PublicUser` thêm `farm: FarmMembership | null`; `phone: string | null`.
- `POST /api/artisans/apply` (multipart như đăng ký cũ, 1–5 ảnh `files`; quyền `@Roles('member')`; yêu cầu `emailVerifiedAt` → 403 `EMAIL_NOT_VERIFIED`; đã có nhà vườn hoặc là nhân viên → 409 `FARM_EXISTS`). Trường: `ownerName`, `phone` (cập nhật `accounts.phone`), `name`, `address`, `mainCategoryId`, `note?`. Tạo hồ sơ `pending`. **Xóa** `POST /api/artisans/register` công khai.
- `GET /api/artisans/me`, `PUT me/registration` (`statuses: ['pending','rejected']`), `POST me/resubmit` (`['rejected']`), phần công khai/ngân hàng/nhân viên/chứng nhận: `@FarmAccess({ owner: true })`.
- `POST /api/artisans/me/staff` body `{ email, title? }`: thêm tài khoản `member` đang hoạt động, chưa thuộc nhà vườn nào, không phải chính mình; 404 `ACCOUNT_NOT_FOUND` nếu không có, 409 `ALREADY_FARM_MEMBER`. Không còn tạo tài khoản/mật khẩu hộ.
- Duyệt/từ chối hồ sơ (`/api/admin/artisans/:id/approve|reject`) đổi `artisan_profiles.status`, không đổi trạng thái tài khoản.
- `GET /api/admin/accounts?role=` chấp nhận `member`; danh sách kèm `farm` tóm tắt nếu có.

### Frontend

- `User` (`apps/web/src/features/auth/api.ts`): `role: 'member' | StaffRole`, `status: 'active' | 'suspended'`, `phone: string | null`, `farm: FarmMembership | null`. Helper: `isStaff(user)`, `isMember(user)`, `farmAccess(user, { owner?, statuses? })`, `canBuyFrom(user, artisanId)`.
- `roleHome`: thành viên → `/khach-hang`; vai trò nội bộ như cũ. Sau đăng nhập về `tiep-tuc`/`tu` nếu có.
- `Protected` nhận `roles?` và `farm?: { owner?: boolean; statuses?: FarmStatus[] }` với cùng luật OR như backend.
- `/dang-ky`: một form (email, mật khẩu, họ tên, đồng ý). `/dang-ky/nha-vuon` chuyển hướng tới `/mo-nha-vuon`. `/mo-nha-vuon`: cần đăng nhập thành viên; nhắc xác minh email; nếu đã có nhà vườn chuyển `/quan-ly/ho-so`.
- Điều hướng: đường dẫn `/quan-ly…` dùng menu "Kênh nhà vườn" (đủ mục nếu chủ & `active`; bớt mục chủ nếu nhân viên; chỉ "Hồ sơ đăng ký" nếu `pending`/`rejected`/`suspended`); mọi đường dẫn thành viên khác dùng menu "Mua hàng". Header có nút "Kênh nhà vườn" (có nhà vườn) hoặc "Mở nhà vườn" (thành viên chưa có), và trong kênh nhà vườn có "Về mua hàng".
- Bỏ các chặn `role !== 'buyer'`; trên sản phẩm/vườn/tour của nhà vườn mình hiện "Sản phẩm của nhà vườn bạn" thay cho nút mua/đặt/báo giá.

## Điểm đã triển khai khác hợp đồng ban đầu

Ghi theo mã trên `main`; tài liệu tính năng ở [auth](../docs/features/auth.md), [artisans](../docs/features/artisans.md), [workspace](../docs/features/workspace.md).

- **Vai trò nội bộ nằm ngay trong `accounts.role`** (đã gộp `buyer`/`artisan`/`artisan_staff` thành `member`); không có cột `staffRole` riêng. `StaffRole` chỉ là kiểu TypeScript.
- **Tạm khóa tài khoản chỉ `admin`/`super_admin`** (`AccountsAdminController` `@Roles('admin')`, bỏ nhánh `farmOnly`). Kiểm duyệt viên xử lý vi phạm bằng tạm ngưng nhà vườn (`/api/admin/artisans/:id/suspend|unsuspend`); `GET /api/admin/accounts` cũng chỉ hai vai trò đó.
- **`GET /api/orders?as=farm`**: một thành viên vừa mua vừa bán chọn góc nhìn rõ ràng; mặc định là người mua.
- **Hội thoại phía mua của chủ vườn:** `MessagingService.open` luôn coi `farm_inquiry` là phía mua và có truy vấn dự phòng không lọc theo nhà vườn mình cho `order_thread`/`dispute_thread` khi chủ vườn là người mua.
- **`accountStatus` giữ tạm** trong `GET /api/artisans/me` (cùng giá trị `status` của nhà vườn) cho giao diện chưa chuyển; cần bỏ sau.
- **Chống tự giao dịch ngoài `assertNotOwnFarm`:** phần điều phối đơn dùng [own-farm.ts](../apps/api/src/modules/orders/own-farm.ts) (`isRequesterFarm`, `requesterFarmIds`) tính trong SQL để loại nhà vườn của chính khách mua khỏi phương án cung ứng/chuyển phân bổ.
- **Quota nộp hồ sơ** `artisan-apply` tính theo tài khoản (5 lần/giờ), không theo IP như `register` cũ.
- **Đồng ý chính sách:** DTO đăng ký bắt buộc `true`; `createAccount` vẫn ghi `privacyConsentAt` cho tài khoản BQL tạo hộ.

## Các đợt thực hiện

| Đợt | Phạm vi |
| --- | --- |
| 0 | Ghi quyết định vào SRS, kiến trúc; kế hoạch này |
| 1 | Lõi backend: migration, entity, guard, decorator, auth, artisans, farm-access |
| 2 | Chuyển từng module backend + quy tắc chống tự giao dịch; sửa lỗi quyền ảnh tin/điểm chung và tin nội bộ cho kiểm duyệt viên |
| 3 | Frontend lõi (phiên, router, điều hướng, đăng ký, mở nhà vườn) rồi các trang tính năng |
| 4 | Seed demo, integration, E2E, báo cáo UI |
| 5 | Docs tính năng, coverage, kiểm tra cuối |

## Xác minh

Trạng thái: đã triển khai đủ 5 đợt; integration, E2E và báo cáo UI đã chạy ngày 12/12/2026, kết quả ghi ở [development](../docs/development.md#ket-qua-tai-khoan-thanh-vien). Còn `foundation.spec.ts:24` hỏng, lỗi có sẵn từ trước nhánh này.

`npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run test:integration`, `npm run test:e2e`, `npm run ui:report`, `python scripts/check_repository.py`.
