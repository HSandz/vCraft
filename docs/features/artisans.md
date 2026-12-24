# Hồ sơ nhà vườn và kiểm duyệt hộ

## Trạng thái và phạm vi

**Backend và giao diện hồ sơ đã triển khai; luồng "Mở nhà vườn" của thành viên (plans/003) đã triển khai trên `main` và [đã kiểm tra cục bộ](../development.md#ket-qua-tai-khoan-thanh-vien)** (ART-01, ADM-01; [SRS](../srs.md) QĐ-10, QĐ-22, QT-TK-01). Bao gồm mở nhà vườn có minh chứng riêng tư, sửa/nộp lại hồ sơ, thông tin công khai, chứng nhận, vị trí/lịch tham quan, BQL duyệt/từ chối/tạm ngưng/xác minh và nhân viên theo email.

Các đoạn lịch sử bên dưới viết khi nhà vườn còn là một loại tài khoản (`artisan`, `artisan_staff`, đăng ký ở `/dang-ky/nha-vuon`). Nay nhà vườn là **hồ sơ gắn với tài khoản thành viên** (xem [auth](auth.md#mô-hình-thành-viên-plans003)); đọc "tài khoản nhà vườn" là thành viên có nhà vườn.

<a id="mo-nha-vuon"></a>

## Mở nhà vườn (thành viên → chủ nhà vườn)

**Cách dùng.** Thành viên đã đăng nhập bấm "Mở nhà vườn" ở header (chỉ hiện khi chưa có nhà vườn) hoặc vào `/mo-nha-vuon`. Trang [apply.tsx](../../apps/web/src/features/artisans/apply.tsx) yêu cầu phiên thành viên (`Protected roles=['member']`). Nếu email **chưa xác minh**, trang chỉ hiện hướng dẫn và nút "Gửi lại thư xác minh" (`POST /api/auth/verify-email/resend`); khi đã xác minh mới hiện biểu mẫu: họ tên chủ vườn, số điện thoại, tên vườn, địa chỉ, loại hoa chủ lực, ghi chú và 1–5 ảnh minh chứng (kiểm tra ở [validation.ts](../../apps/web/src/features/auth/validation.ts), `validateFarmApply`). Gửi xong, frontend làm mới phiên và chuyển tới `/quan-ly/ho-so` với hồ sơ `Chờ duyệt`. Ai đã có nhà vườn (chủ hoặc nhân viên) mở `/mo-nha-vuon` bị chuyển thẳng tới `/quan-ly/ho-so`; `/dang-ky/nha-vuon` cũ chuyển hướng về đây.

**Luồng dữ liệu.** `POST /api/artisans/apply` (multipart: `ownerName`, `phone`, `name`, `address`, `mainCategoryId`, `note?`, 1–5 tệp `files`; `@Roles('member')`):

1. Backend kiểm tra loại hoa và **xử lý ảnh trước** khi ghi CSDL; một ảnh lỗi thì không tạo gì.
2. Trong một giao dịch, khóa dòng `accounts` của người gọi (`pessimistic_write`) để hai lần nộp song song không tạo hai nhà vườn. Kiểm: tài khoản `active` và `member`; `emailVerifiedAt` có (nếu không: 403 `EMAIL_NOT_VERIFIED`); chưa có `artisan_profiles` hay `farm_staff` chưa thu hồi (nếu có: 409 `FARM_EXISTS`; ràng buộc duy nhất ở CSDL cũng được dịch thành `FARM_EXISTS`).
3. Cập nhật `accounts.phone`, tạo `artisan_profiles` với `status = 'pending'`, hàng `farm_metrics`, đính kèm ảnh riêng tư `artisan-evidence`, ghi lịch sử và thông báo BQL (`artisan.submitted`).
4. Trả `{ accountId, profileId }`. Họ tên tài khoản **không** bị đổi bởi `ownerName`; số điện thoại thì có.

**Vì sao yêu cầu email đã xác minh.** BQL cần liên hệ chủ vườn khi duyệt hoặc đòi bổ sung. Trước đây trường hợp này không đạt được vì dịch vụ xác minh email chỉ nhận vai trò `buyer`; nay áp dụng cho mọi `member`.

**Trạng thái nhà vườn** (`artisan_profiles.status`, độc lập với `accounts.status`):

| Trạng thái  | Ý nghĩa                         | Chủ làm được                                                       | Công khai             |
| ----------- | ------------------------------- | ------------------------------------------------------------------ | --------------------- |
| `pending`   | Chờ BQL duyệt                   | xem và sửa phần đăng ký/minh chứng; mua hàng bình thường           | không                 |
| `rejected`  | Cần bổ sung (có `statusReason`) | sửa rồi **nộp lại** (`POST /api/artisans/me/resubmit` → `pending`) | không                 |
| `active`    | Đang hoạt động                  | toàn bộ Kênh nhà vườn                                              | có, nếu `publicReady` |
| `suspended` | BQL tạm ngưng (có lý do)        | chỉ xem hồ sơ; vẫn đăng nhập và mua hàng                           | không                 |

BQL duyệt/từ chối ở `/api/admin/artisans/:id/approve|reject` (gửi kèm `version`): chỉ đổi `artisan_profiles.status` và `statusReason`, **không đổi** trạng thái tài khoản. `PUT me/registration` chỉ khi `pending`/`rejected`, và service chặn thêm lần nữa (409 `FARM_NOT_ACTIVE`) khi hồ sơ đã duyệt.

**Lọc và đếm theo trạng thái.** `GET /api/admin/artisans` trả `{ items, total, statusCounts }`. `q` tìm theo tên nhà vườn, tên chủ hộ và email tài khoản chủ hộ. `statusCounts` là số hồ sơ `pending`, `active`, `rejected`, `suspended` (không có thì 0), đếm bằng một truy vấn `GROUP BY` theo đúng từ khóa `q` nhưng không theo `status` đang chọn, nên tổng bốn số bằng số ở chip "Tất cả". Màn duyệt hiện năm chip kèm số (chip đang chọn có `aria-pressed`), ghi trạng thái vào tham số URL `trang-thai`; đang tải từ khóa mới hoặc lỗi thì chip không hiện số.

**Tạm ngưng nhà vườn.** `POST /api/admin/artisans/:id/suspend { reason }` và `…/unsuspend` (kiểm duyệt viên và quản trị): chỉ khi `active` ↔ `suspended`, khóa dòng hồ sơ, ghi lịch sử, thông báo chủ và phát `AccountEvents.emitFarmSuspended` để module báo giá cho hết hiệu lực chào giá đang nộp. Giao diện ở mục "Tạm ngưng nhà vườn" của [admin.tsx](../../apps/web/src/features/artisans/admin.tsx) (lý do bắt buộc, có hộp thoại xác nhận). Khác với khóa tài khoản (chỉ `admin`/`super_admin`): chủ vẫn đăng nhập và mua hàng.

**Điều kiện hiển thị công khai.** Mọi truy vấn công khai/khớp nhà vườn (danh bạ, bản đồ, sản phẩm, tham quan, hội thoại, tìm nhà vườn nhận báo giá…) dùng helper `activeFarmSql(farmAlias, ownerAlias)` trong [farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts) (mảnh điều kiện ANSI theo đường dẫn thuộc tính, ghép vào query builder hoặc câu lệnh còn lại của module khác), tức `nhà vườn.status = 'active' AND tài khoản chủ.status = 'active'`. Nhờ đó khóa tài khoản chủ **hoặc** tạm ngưng nhà vườn đều ẩn vườn ngay, không cần tính lại `publicReady`.

<a id="nhan-vien-vuon"></a>

## Nhân viên nhà vườn theo email

Chủ nhà vườn `active` thêm nhân viên ở mục "Thêm nhân viên bằng email" của [manage.tsx](../../apps/web/src/features/artisans/manage.tsx): nhập email của một **thành viên đã có tài khoản** và chức danh tùy chọn. `POST /api/artisans/me/staff { email, title? }` (`@FarmAccess({ owner: true })`) khóa hồ sơ chủ và dòng tài khoản đích, rồi từ chối: không tìm thấy thành viên `active` (404 `ACCOUNT_NOT_FOUND`, kể cả tài khoản BQL hoặc đã ẩn danh), là chính chủ (422 tại `email`), đã là chủ hoặc nhân viên nhà vườn khác (409 `ALREADY_FARM_MEMBER`), quá 10 nhân viên đang hoạt động (409 `STAFF_LIMIT_REACHED`). Không còn tạo tài khoản hay mật khẩu hộ. `farm_staff.accountId` duy nhất kể cả bản ghi đã thu hồi, nên thêm lại người từng bị thu hồi thì dùng lại bản ghi cũ. Thu hồi (`DELETE /api/artisans/me/staff/:staffId`) chỉ đặt `revokedAt`; người đó là thành viên bình thường và mất quyền nhà vườn ở yêu cầu kế tiếp.

**Kiểm thử:** đang cập nhật; chưa có kết quả cho luồng `/api/artisans/apply`, tạm ngưng nhà vườn và nhân viên theo email (xem [development](../development.md#ket-qua-tai-khoan-thanh-vien)).

## Cách sử dụng và luồng dữ liệu hiện tại

Thành viên gửi hồ sơ multipart; backend kiểm tra và xử lý ảnh trước khi tạo hồ sơ. BQL xem minh chứng và gửi quyết định kèm phiên bản đã đọc. Service khóa hồ sơ, kiểm tra phiên bản, lưu quyết định và thông báo. Hồ sơ chỉ xuất hiện qua API công khai khi đủ điều kiện, nhà vườn `active` và tài khoản chủ hoạt động.

## Frontend

Lớp dữ liệu và lỗi theo trường: hồ sơ, vị trí, ngân hàng, nhân viên, lịch tham quan và chứng nhận gọi API qua [manage-api.ts](../../apps/web/src/features/artisans/manage-api.ts) (`saveOwnerProfile`, `saveOwnerLocation`, `saveOwnerBank`, `addFarmStaff`, `saveVisitSettings`, `saveCertificate`); danh sách hoa của gian hàng dùng `getFarmProducts` trong [api.ts](../../apps/web/src/features/artisans/api.ts). Form mở nhà vườn dùng `useFieldErrors` với bí danh `files → images` để lỗi ảnh hiện ở bộ chọn ảnh. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Tại `/nha-vuon`, ảnh đầu trang có liên kết sang bản đồ làng. Trên máy tính, [danh sách vườn](../../apps/web/src/features/artisans/pages.tsx) dùng chung cột loại hoa với danh mục, giữ ô tìm theo tên và hiển thị ảnh bìa, thông tin đón khách cùng liên kết bản đồ của từng hộ. Thử lọc theo hoa cúc rồi chọn **Xem trên bản đồ** trên thẻ để mở đúng vườn theo slug.

Đầu [trang vườn](../../apps/web/src/features/artisans/pages.tsx) có thanh điều hướng nội trang bám dính (**Hoa · Trải nghiệm · Lứa · Đánh giá**), tự đánh dấu mục đang nằm trong tầm nhìn qua `IntersectionObserver` và cuộn mượt tới từng phần. Các phần dài như **Chuyện của vườn**, danh sách hoa (mặc định hiện 8 sản phẩm đầu khi chưa lọc) và danh sách lứa hoa (mặc định hiện 4 lứa đầu) có nút **Đọc thêm / Xem thêm** để rút gọn chiều cao trang; bấm ảnh không gian vườn mở trình xem toàn màn hình [PhotoViewer](../../apps/web/src/components/photo-lightbox.tsx). Hoa nổi bật nhận cùng thông tin quy cách bán lẻ như danh mục. Chủ vườn đã được duyệt có thể nhảy thẳng tới ảnh, vị trí, ngân hàng, nhân viên, lịch và chứng nhận trong [hồ sơ](../../apps/web/src/features/artisans/manage.tsx). Mỗi phần vẫn lưu theo quy trình duyệt riêng.

`/nha-vuon` cho tìm theo tên, loại hoa và trang; `/nha-vuon/:slug` kể chuyện gia đình, năm bắt đầu/thế hệ, ảnh vườn, chứng nhận, lịch/hoạt động/phí/lưu ý tham quan và hoa của hộ. Số điện thoại chỉ hiển thị nếu API công khai cho phép. Chứng nhận hiện rõ nguồn tự cung cấp hay đã được BQL xác minh, cùng hạn sử dụng. Trạng thái tham quan lấy nguyên kết quả backend theo giờ Việt Nam.

[Trang nhà vườn](../../apps/web/src/features/artisans/pages.tsx) tách [API và kiểu dữ liệu](../../apps/web/src/features/artisans/api.ts). Danh sách gọi `/api/artisans`; chi tiết gọi `/api/artisans/:slug`; danh mục riêng gọi `/api/products?artisan=:slug&page=...`. Bộ lọc và phân trang ở URL, dữ liệu được cache theo slug/query. Hoa của vườn có tải/rỗng/lỗi riêng để lỗi phần này không làm mất câu chuyện và lịch. Danh sách và ảnh phụ chỉ tải thumb trễ; ảnh chính của chi tiết dùng large.

Mở nhà vườn ở `/mo-nha-vuon` (mục [Mở nhà vườn](#mo-nha-vuon)): kiểm tra client, thêm/bỏ nhiều ảnh, gửi multipart `files` và tiến trình thật. Dữ liệu lỗi 422 giữ nguyên; gửi cần xác nhận vì hồ sơ và minh chứng sẽ chuyển đến BQL.

KB-01 đi từ sản phẩm sang đúng hộ, đọc lịch và mở đúng ghim từ “Xem trên bản đồ”. KB-05 E2E đi từ đăng ký hộ qua BQL từ chối có lý do, nhà vườn nộp lại, BQL duyệt và mở hồ sơ trên bản đồ. Trạng thái tải/rỗng/lỗi/thành công được trình bày riêng cho các truy vấn hồ sơ và danh sách.

[Hồ sơ nhà vườn](../../apps/web/src/features/artisans/manage.tsx) lấy trạng thái, lý do duyệt và danh sách mục còn thiếu từ `GET /api/artisans/me`. Hộ chưa duyệt sửa phần đăng ký và minh chứng. Hộ bị từ chối có thể nộp lại sau khi lưu. Khi hoạt động, hộ sửa thông tin công khai, ảnh, chứng nhận, tọa độ và lịch tham quan theo từng biểu mẫu chuyên biệt. Máy chủ tính lại điều kiện mở hồ sơ khi lưu; frontend tải lại từ cùng API.

### Chọn vị trí vườn trên bản đồ (vòng 7, QT-BD-07)

Ở “Vị trí vườn” của hồ sơ ([manage.tsx](../../apps/web/src/features/artisans/manage.tsx), `LocationForm`), nhà vườn bấm hoặc chạm vào bản đồ để điền **vĩ độ và kinh độ**; ghim hiện đúng điểm đã chọn và kéo được. Gõ tay vào hai ô vẫn dùng được và ghim di chuyển theo (tọa độ rỗng, không phải số hoặc ngoài khoảng −90…90 / −180…180 thì không có ghim; khoảng này vẫn do ô nhập và API kiểm tra, form không gửi được). Hai ô nhập là nguồn dữ liệu duy nhất: bản đồ chỉ ghi vào chúng, nên giá trị gửi `PUT /api/artisans/me/location` vẫn là hai ô đó, không đổi API và không đổi quy tắc “ngoài khu làng hoa cần xác nhận”.

- **Bàn phím:** chọn bản đồ rồi dùng mũi tên và `+`/`−` của Leaflet để di chuyển, **Enter** hoặc nút “Đặt ghim ở giữa bản đồ” đặt ghim tại dấu thập ở giữa. **Cảm ứng:** chạm để đặt, kéo ghim để chỉnh.
- **Nền bản đồ lỗi:** dùng lại đúng cấu hình tile OSM, chính sách Referer và cách theo dõi tile lỗi của [bản đồ công khai](village-map.md#nguồn-tile-và-lỗi-kết-nối); khi lỗi hiện thông báo kèm “Thử tải nền lại”, hai ô tọa độ vẫn nhập và lưu được.
- **Mã:** [location-map.tsx](../../apps/web/src/features/artisans/location-map.tsx) (Leaflet có sẵn, tải lười bằng `React.lazy` nên không vào bó của trang hồ sơ), [location-point.ts](../../apps/web/src/features/artisans/location-point.ts) (`parsePoint`, `formatCoordinate` thuần; unit [location-point.test.ts](../../apps/web/src/features/artisans/location-point.test.ts)). Tâm bản đồ lấy từ `center` của `GET /api/map/artisans` khi vườn chưa có tọa độ (dự phòng Tây Tựu nếu API chưa tải).
- **Kiểm tra:** E2E [tec-03.spec.ts](../../tests/e2e/tec-03.spec.ts) ở 390 và 1.440 px: bấm điền tọa độ và chân ghim trùng điểm bấm (sai số ≤ 3 px), gõ tay làm ghim di chuyển rồi lưu và đọc lại từ API, bàn phím (Enter và nút) đặt ghim ở dấu thập, chạm bằng cảm ứng, tọa độ ngoài khoảng bị chặn và không gọi API, nền lỗi vẫn lưu được rồi thử lại. Nền trong E2E là ảnh tile kiểm thử (như [map-tiles.spec.ts](../../tests/e2e/map-tiles.spec.ts)) nên không chứng minh OSM ngoài Internet đã tải được. **Chưa kiểm** trên điện thoại thật.

[BQL duyệt nhà vườn](../../apps/web/src/features/artisans/admin.tsx) xem minh chứng riêng tư và lịch sử xét duyệt. Nút duyệt và từ chối gửi phiên bản hồ sơ; từ chối cần lý do. BQL xác minh chứng nhận qua API riêng. Từ chối hồ sơ mở hộp thoại xác nhận nêu hệ quả trước khi gọi API (QT-CH-06); lý do vẫn bắt buộc trong form, và E2E KB-05 đi qua hộp thoại.

## Backend

| Endpoint                                                          | Quyền                                                   | Ghi chú                                                                                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/artisans/apply` (multipart)                            | thành viên, email đã xác minh                           | Xử lý ảnh trước, rồi tạo hồ sơ `pending` + ảnh trong một giao dịch có khóa tài khoản. Thay `POST /api/artisans/register` (đã xóa)                        |
| `GET /api/artisans/me`, `PUT me/registration`, `POST me/resubmit` | chủ nhà vườn (`@FarmAccess({ owner: true, statuses })`) | `me` mọi trạng thái; `registration` khi `pending`/`rejected`; `resubmit` khi `rejected`. `me` trả `status` và bí danh tạm `accountStatus` (cùng giá trị) |
| `PUT me/public`, `me/bank`, `…/certificates`, `…/staff`           | chủ nhà vườn `active`                                   | Phần công khai, ngân hàng, chứng nhận, nhân viên; tính lại `publicReady`                                                                                 |
| `GET /api/artisans`, `GET /api/artisans/:slug`                    | công khai                                               | Chỉ nhà vườn `active`, tài khoản chủ `active` và `publicReady`                                                                                           |
| `GET /api/admin/artisans`, `GET …/:id`, `POST …/:id/approve       | reject`                                                 | kiểm duyệt viên, quản trị                                                                                                                                | Gửi kèm `version` đã xem; lọc `status` là trạng thái nhà vườn |
| `POST /api/admin/artisans/:id/suspend                             | unsuspend`                                              | kiểm duyệt viên, quản trị                                                                                                                                | Tạm ngưng/mở lại nhà vườn, không đụng tới tài khoản chủ       |

[artisans.service.ts](../../apps/api/src/modules/artisans/artisans.service.ts) là cửa vào mỏng (không chứa logic, giữ chữ ký cũ cho controller, module khác và seed) chuyển cho sáu dịch vụ theo ca sử dụng, mỗi tệp dưới 350 dòng: [artisan-registration.service.ts](../../apps/api/src/modules/artisans/artisan-registration.service.ts) (mở nhà vườn, sửa/nộp lại hồ sơ đăng ký, chính sách ảnh QT-ANH-07, điều kiện công khai `refreshReadiness`), [artisan-profile.service.ts](../../apps/api/src/modules/artisans/artisan-profile.service.ts) (sửa hồ sơ công khai, ngân hàng, vị trí qua yêu cầu thay đổi), [artisan-certificates.service.ts](../../apps/api/src/modules/artisans/artisan-certificates.service.ts), [farm-staff.service.ts](../../apps/api/src/modules/artisans/farm-staff.service.ts), [artisan-public.service.ts](../../apps/api/src/modules/artisans/artisan-public.service.ts) (danh sách, gợi ý, chi tiết, thẻ công khai) và [artisan-moderation.service.ts](../../apps/api/src/modules/artisans/artisan-moderation.service.ts) (BQL duyệt, tạm ngưng, xác thực chứng nhận, duyệt yêu cầu thay đổi); [artisan-views.service.ts](../../apps/api/src/modules/artisans/artisan-views.service.ts) dựng hình dạng hồ sơ dùng chung và [artisan-guards.ts](../../apps/api/src/modules/artisans/artisan-guards.ts) giữ hằng số và `mineOrThrow`. Mọi truy cập dữ liệu đi qua repository và query builder của TypeORM, kể cả [farm-access.ts](../../apps/api/src/modules/artisans/farm-access.ts) (`loadFarmMembership` đọc chủ trước, nhân viên sau; `assertTradingFarms` khóa `FOR SHARE` bằng `setLock('pessimistic_read')`); [profile-rules.ts](../../apps/api/src/modules/artisans/profile-rules.ts) là hàm thuần (điều kiện công khai QT-HS-01, khu vực làng hoa, tạo slug). `publicReady` được tính lại mỗi khi hồ sơ hoặc ảnh đổi (qua chính sách ảnh) và cùng với trạng thái tài khoản quyết định hiển thị, nên khóa/mở khóa có hiệu lực tức thì mà không cần tính lại.

## Dữ liệu và ràng buộc

`artisan_profiles` (một hồ sơ mỗi tài khoản; `status` và `statusReason` là trạng thái duyệt/tạm ngưng; `slug` duy nhất, sinh một lần và không đổi khi đổi tên; `version` tăng khi phần đăng ký hoặc minh chứng đổi; vị trí, thông tin tham quan), `certificates`, ảnh trong `media_files` với `ownerType` `artisan-evidence` (riêng tư, chỉ BQL và chủ hồ sơ đọc qua endpoint có kiểm tra quyền; người khác nhận 404), `artisan-avatar`, `artisan-garden`, `certificate`.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [auth-artisans.test.mjs](../../tests/integration/auth-artisans.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Minh chứng riêng tư, ảnh giả, quyền sở hữu, quyết định trên bản cũ và hai quyết định đồng thời. Bộ community-map kiểm thêm điều kiện công khai và chứng nhận hết hạn. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Chưa có BQL tạo trực tiếp nhà vườn (Nên). Kiểm thử production/HTTPS không thuộc lượt này. Backend vẫn là nguồn quyết định hồ sơ đủ điều kiện công khai; UI không tự cấp quyền bằng trạng thái trình duyệt.

## Hồ sơ minh họa bổ sung

Demo có thêm sáu hộ với câu chuyện riêng, mùa hoa, vị trí và trạng thái tham quan; đủ 11 phân loại, gồm Violet, Loa kèn và Hoa khác. Ảnh vườn và hoa được sinh bằng Sunburst; tên, vị trí và lịch đều hư cấu. Không dùng ảnh AI làm bằng chứng cho giấy chứng nhận. Lệnh bổ sung giữ nguyên hồ sơ/ảnh do người dùng tải; cách chạy ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Bố cục danh sách và hồ sơ được cập nhật ở lát 5.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

### Nội dung và ảnh nhà vườn mới (lát 2, 17/11/2026)

Avatar seed ưu tiên ảnh đôi tay đúng loài chính thay ảnh cận hoa trùng sản phẩm. Phần đầu câu chuyện gốc có một câu trích; người đọc sẽ thấy câu này như lời nhà vườn trong demo, không phải trích dẫn người thật. Lịch seed bỏ mở cả ngày, có ngày nghỉ và dùng khoảng 07:00–17:30; schema một khoảng/ngày chưa hỗ trợ tách ca nghỉ trưa. Công cụ giữ ảnh có uploaderId và câu chuyện đã khác nội dung seed gốc. Xem [quy trình ảnh/backup](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

Kiểm tra lát 2: verify đủ 175 ảnh, 53 integration qua (gồm enrich hai lần và ảnh người dùng), nạp dev giữ toàn bộ 342 mã lô và 2.400 mốc cũ. Kết quả E2E/ảnh chụp được ghi ở [development](../development.md).

### Bìa nhà vườn demo

Hồng Sớm Cô Liên dùng ảnh hoa hồng sẵn có làm bìa thay cho ảnh luống dùng chung với Hồng Tây Tựu Bà Hạnh. Seed cập nhật liên kết `artisan-garden`; API nhà vườn và trang chủ vẫn đọc ảnh đầu theo thứ tự của bộ ảnh. Ảnh người dùng đã tải được giữ nguyên.

## Danh sách và hồ sơ nhà vườn (lát 5)

Danh sách dùng chung thanh tìm và chip loại hoa với danh mục. Thẻ dùng ảnh luống và avatar từ hồ sơ, cả hai tải thumb, cùng địa chỉ và trạng thái có biểu tượng và chữ. Bộ lọc tiếp tục ánh xạ `tim/phan-loai/trang` sang `q/category/page` của API nhà vườn.

[Chi tiết](../../apps/web/src/features/artisans/pages.tsx) dùng ảnh vườn đầu tiên cho phần mở đầu. Nếu đoạn đầu câu chuyện là một câu trích có dấu ngoặc kép, giao diện tách đoạn đó ra để đọc trước phần còn lại. Khung tham quan hiển thị trạng thái theo giờ Việt Nam, giờ hôm nay, lịch tuần, trải nghiệm, phí, số điện thoại công khai và liên kết tới ghim khi có tọa độ. Lưới hoa dùng `GET /api/products?artisan=…` với phân trang và nhãn mùa theo TK-16. SRS không yêu cầu danh sách lô đang theo dõi trên hồ sơ công khai; API chi tiết nhà vườn cũng không trả danh sách lô, nên giao diện không tự ghép thêm dữ liệu và vòng này không thay endpoint.

Tiêu đề thẻ trình duyệt là “Nhà vườn” ở danh sách và tên vườn từ API ở hồ sơ.

### Lịch và liên hệ của hồ sơ seed

Seed v5 cập nhật câu chuyện, lịch theo từng ngày và lý do tạm nghỉ trên các hồ sơ thuộc tài khoản seed. Lịch đọc vẫn dùng một khoảng giờ mỗi ngày. Khách xem số dạng `09xx xxx 123` qua trường `phone` hiện có của API hồ sơ seed. Giao diện hiển thị chuỗi che số dưới dạng chữ, còn số gọi được giữ liên kết điện thoại.

Ảnh khu trồng trên hồ sơ chi tiết có thể chọn `medium` hoặc `large` theo khung. Thẻ nhà vườn chỉ chọn bản nhỏ hoặc vừa.

Danh sách nhà vườn dùng ô tìm và dải chip phân loại hoa cùng hàng (từ 768 px xếp lưới 2 cột `search chips` không hiện nút “Lọc” thừa vì toàn bộ tiêu chí lọc của danh bạ đã nằm trên thanh chính); khi có nhu cầu gửi báo giá trực tiếp, nút “Yêu cầu báo giá nhà vườn” trên chi tiết `/nha-vuon/:slug` chỉ hiển thị cho khách chưa đăng nhập hoặc khách mua (`!role || role === 'buyer'`). Ô tìm, lựa chọn và thông báo lỗi dùng kiểu điều khiển chung.

### Hồ sơ seed vòng sửa 4 (TK-25)

Bảng [village.ts](../../apps/api/src/database/seed/village.ts) cho từng nhà vườn: địa chỉ, ghim, số sản phẩm cần giữ (8–12), giờ đón khách, hoạt động (1–3 trong năm hoạt động có sẵn), phí và câu chuyện 3–5 câu bằng giọng người trồng kể. Sau câu trích đầu trang, giao diện đọc phần còn lại như trước.

Ở `/nha-vuon`, [API danh sách](../../apps/api/src/modules/artisans/artisan-public.service.ts) (hàm chọn ảnh ở [garden-preview.ts](../../apps/api/src/modules/artisans/garden-preview.ts)) chọn ảnh lán bó hoa hoặc cận cảnh từ chính bộ ảnh demo của năm vườn có toàn cảnh tương tự. Mở Hồng Sớm Cô Liên để so sánh ảnh lán trên thẻ và toàn cảnh ở đầu hồ sơ. Ảnh do người dùng tải và thứ tự thư viện chi tiết giữ nguyên. [Lưới nhiều cột](../../apps/web/src/features/artisans/artisans.module.css) cân chiều cao các thẻ và căn hàng trạng thái xuống đáy. Trên trang có hoa nổi bật, chọn **Lọc hoa** để tới bộ lọc phía dưới. Tổ chức cấp chứng nhận trong dữ liệu bịa đổi sang tên không trùng cơ quan có thật. Kết quả: 14 vườn công khai có 8–12 sản phẩm (8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 12), mỗi vườn năm ảnh vườn.

## Vòng sửa 5 (20/11/2026 — S-3, S-6, S-8, S-9, S-13, TK-33, TK-35)

- **Giờ tạm ngưng và tiêu đề trang (S-3, TK-33):** `/nha-vuon` đổi tiêu đề sang “Nhà vườn Tây Tựu”; cột phải hồ sơ đổi sang “Giờ đón khách”. Khi `visitPaused` bật, `visitStatus` trả `todayHours: null` nên [pages.tsx](../../apps/web/src/features/artisans/pages.tsx) không in dòng “Giờ hôm nay”.
- **Hero, lưới ảnh vườn và lọc (S-6, S-8, S-9, S-13, TK-35):** Chuyển `data-theme="dark"` lên `.hero` ở [pages.tsx](../../apps/web/src/features/artisans/pages.tsx) kết hợp `useHeroHeader()` để lớp gradient tối hiện đầy đủ trên ảnh vườn và bỏ khoảng hở 24 px dưới header (S-6). Khối ảnh vườn truyền `data-count` vào [artisans.module.css](../../apps/web/src/features/artisans/artisans.module.css) tạo bố cục khít cho 1, 3 và 5 ảnh (ảnh đầu toàn chiều rộng, không chừa ô trống cuối hàng, S-9). Thanh chip loại hoa xuống dòng từ `1.024 px` và cuộn ngang có mép mờ ở khổ hẹp nhờ [media-query.ts](../../apps/web/src/lib/media-query.ts) (S-8); thẻ hoa dưới `768 px` dùng tên vườn chữ thường (S-13); thang cỡ chữ đồng nhất theo token ở [style.css](../../apps/web/src/style.css) (TK-35).

## Vòng 10: đồng bộ danh sách duyệt hộ của BQL (22/11/2026)

Màn hình duyệt nhà vườn của BQL ([artisans/admin.tsx](../../apps/web/src/features/artisans/admin.tsx)) chuyển danh sách hồ sơ sang `ListRow`, `StatusPill` và bộ lọc tự áp dụng kèm chip (`Xóa bộ lọc`), dùng khung [workspace.md](workspace.md). Tài khoản nhà vườn ở mọi trạng thái (kể cả `Chờ duyệt` / `Bị từ chối`) có lối vào `Thông báo` và `Tài khoản` trên điều hướng phụ. Vòng 10.1 bổ sung khóa phụ `id DESC` trong phân trang `listPending`/`listPublic` ([artisans.service.ts](../../apps/api/src/modules/artisans/artisans.service.ts)) và đồng bộ hành vi giữ dấu cách / thay thế lịch sử của `ListFilters` khi gõ tìm kiếm. API danh sách duyệt `GET /api/admin/artisans` ([artisan-moderation.service.ts](../../apps/api/src/modules/artisans/artisan-moderation.service.ts)) trả `status` cho từng hồ sơ (trước đây một `addSelect` đặt bí danh làm mất trường này, khiến nhãn trạng thái trống); kiểm thử tích hợp NT-ADM-01-3 khóa hành vi này.

## Khóa phiên bản minh chứng và lọc an toàn

- **Tăng `version` có khóa khi sửa minh chứng ([artisan-registration.service.ts](../../apps/api/src/modules/artisans/artisan-registration.service.ts)):** Chính sách ảnh `artisan-evidence` chạy bên trong giao dịch có khóa bi quan `pessimistic_write` trên `ArtisanProfile`, kiểm tra hồ sơ chưa ở trạng thái `active` và tăng `profile.version` cùng lúc với ghi/xóa tệp ảnh (xóa vật lý chạy sau commit qua `purgeFiles`). Nhờ đó thao tác duyệt/từ chối của BQL dựa trên phiên bản cũ luôn nhận `409 PROFILE_CHANGED` (kiểm tra trong [review-fixes.test.mjs](../../tests/integration/review-fixes.test.mjs)).
- **Thoát ký tự đại diện `LIKE`:** `listPublic` và `listForAdmin` dùng `escapeLike` cho từ khóa `q` trước truy vấn `LIKE ... ESCAPE '\\'`.

## Gợi ý nhà vườn và quota đăng ký

`GET /api/artisans/options?q=...` trả tối đa 20 cặp `{ slug, name }` cho tài khoản Hoạt động có hồ sơ sẵn sàng công khai. Truy vấn không dấu áp dụng cả với `đ/Đ`. Danh mục và form báo giá dùng chung ô gợi ý trên nguồn dữ liệu này. Endpoint nộp hồ sơ nhà vườn (trước là `register`, nay `apply`) kiểm tra quota 5 lần/giờ **theo tài khoản** (trước là theo IP) từ guard, trước khi nhận multipart, xử lý ảnh bằng sharp hoặc băm mật khẩu bằng Argon2id. Xem [ArtisansController](../../apps/api/src/modules/artisans/artisans.controller.ts).

## Gian hàng thương mại, hậu kiểm, ngân hàng KYC và nhân viên (Phase 1)

- **Gian hàng `/nha-vuon/:slug` ([artisans/pages.tsx](../../apps/web/src/features/artisans/pages.tsx), `ArtisansService.detailPublic`):** Bổ sung dải chỉ số uy tín (`farm_metrics`: điểm đánh giá, số đánh giá, đơn hoàn tất, sản lượng đã giao, tỷ lệ đúng hẹn, trung vị phản hồi báo giá) kèm huy hiệu (`BQL đã xác minh`, `Đúng hạn >= 95%`, `Đánh giá cao`), khu **Hoa nổi bật tại vườn** (`featuredProducts`, tối đa 6 sản phẩm `featured`), thanh tìm kiếm/lọc kênh/sắp xếp trong gian hàng, danh sách **Lứa hoa đang mở truy xuất** (`activeBatches` có `availableQty`) và khối đánh giá đã xác minh ([reviews](reviews.md)). Danh bạ `/nha-vuon` cũng hiển thị điểm đánh giá và số đơn hoàn tất.
- **Hậu kiểm thông tin nhạy cảm (`FR-FARM-04`, `SC-02`):** Sau khi nhà vườn ở trạng thái Hoạt động, chỉnh sửa **tên nhà vườn, địa chỉ, tọa độ đã ghim hoặc thông tin ngân hàng** không áp dụng trực tiếp lên bản công khai mà tạo/cập nhật bản ghi chờ duyệt `farm_change_requests` (`version` lạc quan). BQL xem chênh lệch trường cũ/mới và duyệt/từ chối tại `/quan-tri/duyet-nha-vuon` ([admin.tsx](../../apps/web/src/features/artisans/admin.tsx)).
- **Tài khoản ngân hàng KYC & nhân viên vườn:** `PUT /api/artisans/me/bank` chỉ mở cho chủ hộ (`@FarmAccess({ owner: true })`), ghi nhận thông qua `farm_change_requests` và **không bao giờ** trả `bankAccountNumber` trên endpoint công khai `/api/artisans*`. Chủ hộ quản lý tối đa 10 nhân viên (`GET/POST/DELETE /api/artisans/me/staff`) qua bảng `farm_staff` và trợ giúp phân quyền [resolveFarmProfile](../../apps/api/src/modules/artisans/farm-access.ts).

## Bộ lọc gian hàng, quyền nhân viên và thông tin chi trả

Trong mục hoa của vườn, gõ “cuc vang” rồi dừng 400 ms hoặc nhấn Enter để tìm ngay. [Ô tìm dùng chung với danh mục](../../apps/web/src/features/catalog/components.tsx) giữ phần đang gõ tại chỗ, chỉ đưa từ khóa đã chốt lên URL để tránh gọi API và tạo một bước Quay lại cho mỗi ký tự. Kiểm tra bằng cách nhấn Quay lại một lần sau khi gõ liên tục. Từ 1.160 px, ô tìm thẳng hàng với bốn ô chọn. Ở khung hẹp hơn, ô tìm chiếm một hàng, các bộ lọc xếp hai cột và chuyển thành một cột từ 650 px trở xuống.

Gian hàng đọc từ khóa `q`, loại hoa `loai`, dạng sản phẩm `hinh-thuc`, kênh `kenh` và sắp xếp `sap-xep` từ URL. Khi đổi tiêu chí, trình duyệt giữ vị trí cuộn và các tham số khác, đưa phân trang về trang đầu và tải lại danh mục chỉ của nhà vườn hiện tại. Có thể sao chép URL để mở đúng bộ lọc. [Màn hình gian hàng](../../apps/web/src/features/artisans/pages.tsx).

Chủ vườn có quyền xem ví, gửi yêu cầu rút và phản hồi khiếu nại. Nhân viên có thể đóng gói và thực hiện chuyến giao do vườn phụ trách theo quyền. Nếu chủ vườn bị tạm khóa, phiên của nhân viên đang hoạt động bị thu hồi ngay. Chủ vườn đã bật xác thực hai bước cần xác thực phiên khi gửi thay đổi tài khoản ngân hàng; yêu cầu này vẫn đi qua hàng đợi kiểm duyệt.

## Tích hợp trải nghiệm tham quan trên gian hàng (Phase 4)

- `ArtisansService.detailPublic` truy vấn thêm danh sách `tour_experiences` đang hoạt động (kèm số khung giờ mở và ảnh bìa công khai) và hiển thị mục **Trải nghiệm tham quan** cùng liên kết `"Đặt lịch tham quan"` tới `/trai-nghiem/:slug` trên [artisans/pages.tsx](../../apps/web/src/features/artisans/pages.tsx). Xem thêm [tourism.md](tourism.md).

## Hoàn thiện bản sắc danh bạ `/nha-vuon` và trang gian hàng `/nha-vuon/:slug` (Việc 2, 02/12/2026)

- **Danh bạ `/nha-vuon` ([artisans/pages.tsx](../../apps/web/src/features/artisans/pages.tsx), [artisans.module.css](../../apps/web/src/features/artisans/artisans.module.css)):** Thẻ nhà vườn dùng khung vòm và tỷ lệ ảnh ngang 3:2 cho ảnh bìa vườn kèm ảnh đại diện/chân dung `keeper`, triện `Seal` BQL, đánh giá xác thực và liên kết **Xem trên bản đồ** (`/ban-do?vuon=<slug>`).
- **Trang gian hàng `/nha-vuon/:slug`:** Hero bo vòm kèm `CornerFrame` và `Seal`; câu chuyện nhà vườn đặt trên `PaperTexture variant="giay-do"`; sửa lỗi A9 dính chữ ở khối **Giờ đón khách** bằng lưới `<dt>`/`<dd>` tách rõ từng ngày trong tuần, bổ sung nút **Chỉ đường (Google Maps)** cạnh nút **Xem trên bản đồ** và khối đặt lịch tham quan ngay dưới giờ đón khách.
- **Tương thích dữ liệu:** `GET /api/artisans` và `GET /api/artisans/:slug` giữ nguyên luồng ghi; khi bộ ảnh 1B (`farm-*`, `*-keeper`) được gộp và seed lại, giao diện tự nhận ảnh mới từ trường `cover`/`photos`/`avatar` hiện có.

## Xem trước hồ sơ và duyệt nhà vườn kèm triện (Việc 3)

- **Xem trước hồ sơ tại vườn ([profile-preview.tsx](../../apps/web/src/features/artisans/profile-preview.tsx), [manage.tsx](../../apps/web/src/features/artisans/manage.tsx)):** Khi chỉnh sửa thông tin tại `/quan-ly/ho-so`, chủ hộ xem trực tiếp bản xem trước thẻ vườn. Triện xác minh `<Seal>` chỉ xuất hiện trên hồ sơ có `accountStatus === 'active'`.
- **Duyệt nhà vườn ưu tiên ảnh và triện BQL ([artisans/admin.tsx](../../apps/web/src/features/artisans/admin.tsx)):** Màn hình `/quan-tri/duyet-nha-vuon` và chi tiết hồ sơ đưa ảnh vườn, ảnh minh chứng lên đầu để người duyệt đối chiếu nhanh cùng bản đồ vị trí tải lười ở chế độ chỉ đọc; trạng thái đã duyệt (`active`) hiển thị `<Seal>` nhất quán với trang công khai (E2E tại [admin-workspace.spec.ts](../../tests/e2e/admin-workspace.spec.ts)).

## Hoàn thiện gian hàng và danh bạ (Việc 4, 04/12/2026)

- Khi gian hàng chưa đặt bộ lọc hay cách sắp xếp, sản phẩm đã ở khối **Hoa nổi bật tại vườn** không lặp lại ở lưới dưới; tiêu đề lưới đổi thành “Hoa khác của nhà vườn”. Nếu vườn không còn sản phẩm nào khác, trang ghi “Vườn đang bày đủ hoa ở mục nổi bật phía trên.”. Đặt bộ lọc thì lưới trở lại đủ kết quả.
- Gallery vườn bỏ ảnh đã dùng làm ảnh mở đầu và ảnh đại diện.
- Trong dữ liệu demo, vườn thứ hai cùng loài dùng ảnh đôi tay riêng (`<loài>-hands-2`, [enrich.ts](../../apps/api/src/database/seed/enrich.ts)), nên danh bạ không có hai thẻ cùng ảnh. Cần seed lại để thấy thay đổi.
- Ảnh thẻ danh bạ chuyển cảnh sang ảnh mở đầu gian hàng, tương tự thẻ sản phẩm.
- Dải giờ đón khách và triện “BQL đã xác minh” không xuống dòng giữa chữ.

## Đọc giờ đón khách khi xem ảnh

Ở [hồ sơ nhà vườn](../../apps/web/src/features/artisans/pages.tsx), cột thông tin đi theo luồng cuộn của trang để khách dùng được cả liên kết cuối thẻ trên màn hình thấp. Trạng thái và giờ hôm nay luôn ở ngoài mục **Giờ mở cửa cả tuần**. Mở mục này để so sánh bảy ngày, sau đó dùng bản đồ, chỉ đường hoặc yêu cầu báo giá ngay dưới thông tin ghé vườn. Dữ liệu giờ mở và quyền đặt dịch vụ giữ nguyên. [Kiểm thử](../../tests/e2e/site-polish.spec.ts) dùng vườn Cúc Đèn Đêm Nhà Minh ở 1.302 × 640 px.

## Điều kiện nhận giao dịch

Hồ sơ đã công khai vẫn có thể được tìm thấy khi chưa có ngân hàng. Chủ vườn bổ sung mã ngân hàng, số tài khoản và chủ tài khoản rồi chờ BQL duyệt. [Kiểm tra chung](../../apps/api/src/modules/artisans/farm-access.ts) khóa đọc hồ sơ cùng tài khoản chủ khi chào giá, tạo đơn, nhận điều phối lại hoặc bán vé. Chỉ dùng thông tin đã áp dụng trên hồ sơ. Thay đổi đang chờ không thay thế ngân hàng đã duyệt. Thiếu điều kiện trả `409 FARM_NOT_ELIGIBLE`. Đây là duyệt hồ sơ nội bộ, không xác minh qua ngân hàng bên ngoài.

## Giao diện hồ sơ nhà vườn, mở vườn và duyệt hồ sơ BQL (20/12/2026)

- **Hồ sơ nhà vườn & mở nhà vườn** ([manage.tsx](../../apps/web/src/features/artisans/manage.tsx), [apply.tsx](../../apps/web/src/features/artisans/apply.tsx), [manage.module.css](../../apps/web/src/features/artisans/manage.module.css)):
  - Chia form dài thành các mục có tiêu đề kèm thanh điều hướng mục dính bên trái trên máy tính (tự đánh dấu mục đang xem bằng `IntersectionObserver`, hiển thị chấm cam ở mục có thay đổi chưa lưu; trên màn hẹp chuyển thành thanh cuộn ngang).
  - **Thanh lưu dính cuối trang**: xuất hiện ngay khi người dùng sửa bất kỳ trường nào ở Gian hàng, Vị trí, Ngân hàng hoặc Lịch tham quan (hoặc thay thế nút gửi cuối biểu mẫu khi đang nhập hồ sơ mở nhà vườn để chỉ giữ một nút gửi duy nhất), gồm nút `"Lưu thay đổi"` / `"Gửi hồ sơ nhà vườn"` và `"Hoàn tác"`.
  - **Cảnh báo khi rời trang**: bật `beforeunload` và `useBlocker` + `ConfirmDialog` khi còn thay đổi chưa lưu; kết quả lưu báo bằng toast (`notify.success`).
- **Màn hình kiểm duyệt nhà vườn** ([admin.tsx](../../apps/web/src/features/artisans/admin.tsx), [admin.module.css](../../apps/web/src/features/artisans/admin.module.css)):
  - Ô tìm kiếm có gợi ý nhập (`placeholder`), kèm nút `"Xóa bộ lọc"` dạng `quiet`.
  - Mỗi thẻ hồ sơ hiển thị ảnh đại diện vườn hoặc ký tự viết tắt của tên vườn (44×44 px) thay cho vòng tròn rỗng, cùng nút phụ `"Xem hồ sơ"` (`ActionLink tone="quiet"`).
  - Ảnh minh chứng, ảnh vườn công khai và ảnh chứng nhận trên trang chi tiết duyệt mở trong `PhotoViewer`.

## Dữ kiện hồ sơ dễ đọc (20/12/2026)

- Trang duyệt của BQL ([admin.tsx](../../apps/web/src/features/artisans/admin.tsx)): panel "Hồ sơ đăng ký" dùng `FactList` cho chủ hộ, điện thoại (liên kết `tel:`), email (`mailto:`), địa chỉ, ngân hàng (mã, số, chủ tài khoản) và ghi chú; phiên bản hồ sơ là chữ phụ cạnh tiêu đề, trạng thái đã có ở panel ảnh phía trên.
- Hồ sơ của chủ vườn ([manage.tsx](../../apps/web/src/features/artisans/manage.tsx)): lý do và ngày xem xét là hai dữ kiện nhãn/giá trị; ảnh vườn hiển thị lưới ô nhỏ với nút "Xóa ảnh" (cùng hộp thoại xác nhận) ngay dưới từng ảnh; mỗi chứng nhận có tên, thẻ trạng thái (BQL đã xác minh/tự cung cấp, hết hạn) và `FactList` đơn vị cấp, ngày cấp, hết hạn.
- Trang cửa hàng công khai ([pages.tsx](../../apps/web/src/features/artisans/pages.tsx)): cột "Giờ đón khách", chứng nhận và thẻ lô dùng `FactList`; mô tả chi tiết ở [catalog](catalog.md#dữ-kiện-tách-khỏi-dòng-chữ-trên-trang-công-khai-20122026).

## Duyệt hồ sơ: thao tác ở đầu trang (22/12/2026)

- Trang chi tiết `/quan-tri/duyet-nha-vuon/:id` có dải trạng thái đầu trang: trạng thái, phiên bản và, với hồ sơ chờ duyệt, nút "Duyệt hồ sơ" (chính) cạnh "Từ chối hồ sơ" (bắt buộc lý do). Trạng thái không còn lặp ở các khung bên dưới.
- Danh sách dùng hàng lọc chung `ListFilters`; không có `trang-thai` nghĩa là mọi trạng thái, hồ sơ chờ duyệt xếp đầu trang đang xem. Khối đề nghị cập nhật chỉ hiện khi có đề nghị.
- Khi không có đề nghị cập nhật chờ duyệt, khung đó chỉ còn một dòng; phần chưa có chứng nhận/minh chứng dùng trạng thái rỗng gọn.

## Hồ sơ vườn chia mục (23/12/2026)

`/quan-ly/ho-so` của vườn đã duyệt có các mục theo `?muc=`: `gian-hang` (mặc định), `anh`, `vi-tri`, `ngan-hang`, `nhan-vien`, `lich`, `chung-nhan`. Một mục chỉ được dựng khi mở lần đầu rồi giữ lại, nên đổi mục không mất dữ liệu đang nhập; “Lưu thay đổi” lưu mọi mục đã sửa và mở mục đầu tiên bị lỗi. Trên điện thoại, dải mục cuộn ngang tự đưa mục đang mở vào tầm nhìn ([use-active-in-view.ts](../../apps/web/src/lib/use-active-in-view.ts)). Vườn chờ duyệt hoặc bị từ chối vẫn thấy thông tin đăng ký và ảnh minh chứng trên một trang.

## Thẻ vườn và trang gian hàng (23/12/2026)

Thẻ ở `/nha-vuon` giữ địa chỉ một dòng và có nút biểu tượng bản đồ (tên đọc “Xem trên bản đồ”) cạnh trạng thái đón khách. Ở trang vườn, “Yêu cầu báo giá nhà vườn” và “Nhắn tin với nhà vườn” là nút trên ảnh bìa; hoa nổi bật hiện một hàng bốn, mọi thẻ hoa có Xem nhanh; mục đang xem trên thanh mục đi theo vị trí cuộn.

## Bố cục trang (23/12/2026)

Hồ sơ vườn ([manage.tsx](../../apps/web/src/features/artisans/manage.tsx)): vườn đã duyệt có nhãn trạng thái cạnh tiêu đề; vườn chờ duyệt, bị từ chối hoặc tạm ngưng có khối đầu trang (tiêu đề trạng thái, lý do, việc cần làm, nút "Nộp lại hồ sơ" khi bị từ chối). Mỗi mục theo `?muc=`. Ảnh đại diện và ảnh vườn chia hai cột, ảnh vườn sáu ô một hàng trên máy tính. Thêm nhân viên và thêm/sửa chứng nhận mở trong ngăn kéo. Lịch đón khách mỗi ngày một hàng, hoạt động là chip chọn. Mở nhà vườn ([apply.tsx](../../apps/web/src/features/artisans/apply.tsx)) là một biểu mẫu với cột phải "Sau khi gửi hồ sơ".

Ô thêm ảnh dùng chung ([media.tsx](../../apps/web/src/features/workspace/media.tsx)): cả ô là vùng chọn, chọn xong mới hiện ảnh xem trước và nút **Thêm ảnh**; nút thùng rác ở góc ảnh vẫn có tên "Xóa ảnh N".

Hồ sơ chờ duyệt và bị từ chối: khối trạng thái có việc cần làm bên trái, ba bước duyệt bên phải. Ngày gửi lấy từ `submittedAt` của `GET /api/artisans/me` (lần nộp đầu, nộp lại không đổi), ngày từ chối lấy từ `review.reviewedAt`. Ảnh minh chứng đặt cạnh ghi chú ảnh được dùng để xét duyệt.
