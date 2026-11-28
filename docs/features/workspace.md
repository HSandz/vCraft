# Khung không gian làm việc và thành phần dùng chung

## Trạng thái và phạm vi

Áp dụng cho toàn bộ khu vực đăng nhập (`/yeu-cau-bao-gia*`, `/don-hang*`, `/quan-ly*`, `/quan-tri*`, `/thong-bao`, `/tai-khoan`), nối trực tiếp với API và kiến trúc thiết kế [architecture.md](../architecture.md). Khung này thay các danh sách/bảng dùng mặc định trình duyệt bằng bộ thành phần dùng chung trong [ui.tsx](../../apps/web/src/components/ui.tsx), [chrome.tsx](../../apps/web/src/components/chrome.tsx) và [features/workspace](../../apps/web/src/features/workspace/layout.tsx).

## Mục đích và cách sử dụng

- **Khung làm việc theo vai trò:** khách mua, nhà vườn (gồm hồ sơ chờ duyệt/bị từ chối) và Ban quản lý (BQL) đều có điều hướng phụ kèm biểu tượng, huy hiệu số lượng chờ xử lý và hai mục cá nhân (`Thông báo`, `Tài khoản`). BQL chia ba nhóm tác vụ (`Duyệt & điều phối`, `Đơn hàng & phản ánh`, `Danh mục & nội dung`) và nhóm `Cá nhân`.
- **Tổng quan mở đầu bằng 3–4 thẻ đếm:**
  - Khách mua ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx)): `Đến lượt bạn`, `Đang sản xuất`, `Trễ hạn` dẫn tới danh sách đã lọc sẵn.
  - Nhà vườn ([artisan-todo.tsx](../../apps/web/src/features/workspace/artisan-todo.tsx)): `Chờ chào giá`, `Cần giao`, `Đề nghị chờ`, `Lô nháp`; nhóm rỗng được ẩn và hiện `Mọi việc đã xong.` khi tổng bằng 0. Khối tin ghim và lịch điện/nước loại trùng giữa hai cột.
  - BQL ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx)): `Hồ sơ chờ duyệt`, `Cần điều phối`, `Trễ hạn`, `Phản ánh mở`; ẩn nhóm rỗng và hiện `Mọi việc đã xong.` khi hết việc.
- **Bộ lọc tự áp dụng:** đổi ô chọn hoặc checkbox cập nhật URL ngay; ô tìm kiếm trễ `300 ms`; các tiêu chí đang bật hiện thành chip có nút bỏ từng mục và `Xóa bộ lọc`.

## Luồng hoạt động đầu cuối

1. Khi người dùng mở một trang trong không gian, [layout.tsx](../../apps/web/src/features/workspace/layout.tsx) nạp cấu hình điều hướng từ [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) theo vai trò và trạng thái tài khoản.
2. Huy hiệu số lượng, thẻ tóm tắt tổng quan và bảng việc cần xử lý được tập trung tại [work-items.ts](../../apps/web/src/features/workspace/work-items.ts) qua các `queryOptions` dùng chung có kiểu gắn `userId` (`['overview', userId, ...]`) và tái sử dụng `GET /api/notifications`, `GET /api/my/work`, `GET /api/quotation-requests?turn=1&pageSize=1`, `GET /api/orders?late=1&pageSize=1`, `GET /api/admin/artisans?status=pending&pageSize=1`, `GET /api/admin/quotation-requests?coordination=1&pageSize=1`, `GET /api/admin/complaints?status=open&pageSize=1` qua React Query; không tạo bộ đếm lặp định kỳ trên client.
3. Khi người dùng thay đổi bộ lọc, [ListFilters](../../apps/web/src/features/workspace/data.tsx) cập nhật tham số URL tiếng Việt (`tim`, `trang-thai`, `den-luot`, `tre-han`, `tat-ca`, `vai-tro`, `chuyen-muc`); `useWorkspaceQuery` gọi API tương ứng và khóa/mở giao diện theo từng thao tác qua `QueryContent`. Mọi thao tác ghi qua `useWrite` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)) gọi `invalidateWorkspaceQueries(client)` để làm mới đồng thời danh sách (`workspace`), huy hiệu/tổng quan (`overview`) và thông báo (`notifications`).

## Frontend

### Màn hình và thành phần chính

- [chrome.tsx](../../apps/web/src/components/chrome.tsx): `SiteFooter` hỗ trợ 3 chế độ `full` (công khai), `slim` (không gian làm việc), `minimal` (các trang xác thực).
- [layout.tsx](../../apps/web/src/features/workspace/layout.tsx) & [workspace.module.css](../../apps/web/src/features/workspace/workspace.module.css): điều hướng dính (`position: sticky` theo `--header-h`) trên desktop, dải cuộn ngang có mép mờ ở mobile ([media-query.ts](../../apps/web/src/lib/media-query.ts)), biểu tượng từ [icons.tsx](../../apps/web/src/components/icons.tsx).
- [ui.tsx](../../apps/web/src/components/ui.tsx) & [ui.module.css](../../apps/web/src/components/ui.module.css):
  - `Notice`: `success` / `info` / `warning` / `error`, kèm biểu tượng và `role="status"` hoặc `role="alert"`.
  - `StatusPill`: một bảng màu cố định cho mọi trạng thái (`draft`, `sent`, `bidding`, `pending*`, `in_production`, `accepted`, `delivered`, `published`, `active`, `visible`, `late`, `your_turn`, `unread`, v.v.), chữ luôn hiện rõ với độ tương phản tối thiểu 4,5:1.
  - `ListRow`: toàn hàng là liên kết (`.rowLink::after`) không gạch chân, trạng thái hover và `:focus-visible`, vạch trái màu cho `accent="turn"` và `accent="late"`, hỗ trợ `heading="h2" | "h3"` khi dùng cho danh sách hành động nội tuyến; `.rowNote` và `.rowAction` đặt `z-index: 1` để nút/form bên trong bấm trực tiếp được.
  - `Button`: hỗ trợ `busy` (`aria-busy="true"`, biểu tượng xoay, `cursor: progress`), trạng thái `disabled` có màu riêng và `cursor: not-allowed`.
- [style.css](../../apps/web/src/style.css) & [controls.module.css](../../apps/web/src/components/controls.module.css): token `--tone-*`, `--disabled-*`, `--focus-ring`, vòng focus `:focus-visible` và viền lỗi `:is(:user-invalid, [aria-invalid='true'])`.

### Dữ liệu và tương tác

`useSyncedState` trong [data.tsx](../../apps/web/src/features/workspace/data.tsx) giữ state cục bộ đồng bộ hai chiều với tham số URL (cập nhật ngay khi người dùng chọn và tự đặt lại khi nhấn chip hoặc `Xóa bộ lọc`), tránh lỗi kiểm soát form của React 19 khi URL chuyển đổi qua React Router. Nút chip dùng văn bản ẩn thị giác (`.srOnly`) thay cho `aria-label` để giữ đúng tên nút cho trình đọc màn hình mà không trùng bộ chọn nhãn ô nhập `Trạng thái`.

## Backend

Không thay đổi luồng nghiệp vụ; [orders.controller.ts](../../apps/api/src/modules/orders/orders.controller.ts), [orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts) và [complaints.service.ts](../../apps/api/src/modules/orders/complaints.service.ts) chỉ bổ sung tham số truy vấn `pageSize` (1–100) cho `GET /api/orders` và `GET /api/admin/complaints` để truy vấn đếm thẻ tổng quan lấy tổng qua `total` mà không tải dư bản ghi. Mọi kiểm tra vai trò, chủ sở hữu và phân trang ở máy chủ giữ nguyên.

## Cách kiểm tra và kết quả

- E2E: [round10.spec.ts](../../tests/e2e/round10.spec.ts) (390 và 1.440 px) kiểm điều hướng đủ mục `Thông báo`/`Tài khoản`, nhóm BQL, side nav sticky desktop, thẻ đếm 3–4 ô, chip lọc và `Xóa bộ lọc`, không lặp tin nhà vườn, bàn phím, `:focus-visible`, `prefers-reduced-motion` và phóng to 200% không tràn ngang; toàn bộ [round9.spec.ts](../../tests/e2e/round9.spec.ts), [workspaces.spec.ts](../../tests/e2e/workspaces.spec.ts), [tec-03.spec.ts](../../tests/e2e/tec-03.spec.ts) kiểm hồi quy các danh sách và bộ lọc.
- Ca đếm request trong `round10.spec.ts` mở danh sách đơn một lần sau khi tạo phiên khách mua qua API. Với nhà vườn, ca kiểm chỉ dùng lần chuyển tới tổng quan sau đăng nhập và ghi nhận request từ trước khi đăng nhập. Cả hai lần đếm chờ phản hồi từ các query cần kiểm.
- Integration: [notifications-paging.test.mjs](../../tests/integration/notifications-paging.test.mjs) kiểm `pageSize` của `/api/orders` và `/api/admin/complaints` cùng phân quyền.
- Ảnh trước/sau được chụp ngoài Git ở `/tmp/vbloom-round10/{before,after}/`.

## Hạn chế và phần tiếp theo

Số lượng trên huy hiệu và thẻ đếm cập nhật khi điều hướng hoặc sau thao tác ghi thành công theo cache React Query, chưa đẩy realtime qua WebSocket/SSE.

## Vòng 10.1: sửa lỗi bộ lọc, trạng thái lỗi thẻ đếm và hoàn thiện UX/trợ năng (23/11/2026)

- **Tìm kiếm giữ khoảng trắng và không làm rác lịch sử trình duyệt ([data.tsx](../../apps/web/src/features/workspace/data.tsx)):** `ListFilters` giữ bản nháp `draftSearch` độc lập khi người dùng đang gõ (không ghi đè ngược từ giá trị đã `.trim()` của URL khi đang gõ dấu cách rồi gõ tiếp sau 300 ms); ô tìm chỉ đồng bộ lại từ URL khi thay đổi đến từ bên ngoài như lùi/tiến trình duyệt, bỏ chip hoặc `Xóa bộ lọc`. Khi bộ lọc tìm kiếm tự gửi sau debounce hoặc nhấn Enter, component truyền tùy chọn `{ replace: true }` để `setParams` thay thế mục lịch sử hiện tại thay vì tạo một mục lịch sử mới cho mỗi lần dừng gõ, trong khi đổi ô chọn, checkbox, bỏ chip và `Xóa bộ lọc` vẫn ghi lịch sử bình thường.
- **Trạng thái lỗi từng thẻ đếm & nút Thử lại ([work-items.ts](../../apps/web/src/features/workspace/work-items.ts), [overview.tsx](../../apps/web/src/features/workspace/overview.tsx)):** Thay vì hiển thị `0` khi một truy vấn đếm lỗi (HTTP 500 hoặc mạng), từng thẻ trả trạng thái lỗi riêng: thẻ hiện dấu `–` kèm nhãn truy cập `Không tải được`, huy hiệu trên thanh điều hướng bị ẩn khi nguồn lỗi. Trên tổng quan BQL, khi chỉ một phần nguồn lỗi (`allFailed === false`), các thẻ và mục chờ lâu nhất từ các nguồn khỏe mạnh vẫn hiển thị bình thường, kèm thông báo lỗi `Notice` và nút `Thử lại`; chỉ khi toàn bộ 4 nguồn đều lỗi mới thay vùng danh sách bằng `ErrorState`. Khi bấm `Thử lại` ở khách mua hoặc BQL, `retryFailed` chỉ gọi lại các query đang lỗi thay vì tải lại mọi nguồn khỏe mạnh.
- **Tập trung dữ liệu & số lượng request ([work-items.ts](../../apps/web/src/features/workspace/work-items.ts), [layout.tsx](../../apps/web/src/features/workspace/layout.tsx), [artisan-todo.tsx](../../apps/web/src/features/workspace/artisan-todo.tsx)):**
  - `useWorkspaceNavBadges` chỉ bật query phục vụ huy hiệu điều hướng của đúng vai trò: khách mua khi mở `/don-hang`, `/tai-khoan` hoặc `/thong-bao` chỉ gọi `notifications`, `turn=1` và `late=1` (giảm từ 5 xuống 4 request tổng quan/danh sách khi không hiển thị `BuyerOverviewTiles`, bỏ gọi thừa `/api/orders?status=in_production&pageSize=1`). Khi mở `/yeu-cau-bao-gia`, `BuyerOverviewTiles` dùng `useBuyerWorkOverview` và chia sẻ cùng `queryOptions` theo `userId` nên mỗi endpoint chỉ gọi đúng 1 lần.
  - Nhà vườn dùng chung một `artisanWorkQueryOptions(userId)` (`GET /api/my/work`) cho cả huy hiệu thanh điều hướng (`useWorkspaceNavBadges`) lẫn 4 thẻ và 4 danh sách trong `ArtisanTodo` (`useArtisanWorkOverview`), phát sinh đúng 1 request `/api/my/work`.
  - BQL dùng chung 4 `queryOptions` có kiểu cho huy hiệu, thẻ tổng quan và danh sách `Việc cần xử lý` (`buildAdminOverview` giữ nguyên thứ tự nghiệp vụ do backend trả về). Khi 1 trong 4 nguồn lỗi và bấm `Thử lại`, số request phát sinh giảm từ 4 xuống 1 (chỉ nguồn lỗi).
- **Tổng quan BQL, điều hướng và chân trang ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx), [wait-time.ts](../../apps/web/src/features/workspace/wait-time.ts), [navigation.ts](../../apps/web/src/features/workspace/navigation.ts), [layout.tsx](../../apps/web/src/features/workspace/layout.tsx), [style.css](../../apps/web/src/style.css)):**
  - Danh sách `Việc cần xử lý` ở BQL giữ 4 thẻ đếm phía trên nhưng thay nội dung lặp số bằng mục chờ lâu nhất của từng nhóm đang có việc (hồ sơ chờ duyệt lâu nhất, yêu cầu chờ điều phối lâu nhất, đơn trễ hạn lâu nhất, phản ánh mở lâu nhất) kèm thời gian chờ/quá hạn tính từ dữ liệu API sẵn có (`wait-time.ts`, unit [wait-time.test.ts](../../apps/web/src/features/workspace/wait-time.test.ts)); vẫn hiện `Mọi việc đã xong.` khi cả 4 số đều 0. Dòng đơn trễ hạn lấy phần tử đầu của `GET /api/orders?late=1&pageSize=1`; từ vòng 10.2 truy vấn `late=1` sắp theo `r.neededOn ASC, o.id ASC` (ngày cần giao sớm nhất / trễ hạn lâu nhất lên đầu, nhãn dòng `Đơn trễ hạn lâu nhất · …`) thay cho `createdAt DESC`.
  - Mục `Tổng quan` của BQL đứng riêng trên đầu trước nhóm `Duyệt & điều phối`; mỗi nhóm điều hướng là một `<ul aria-labelledby>` riêng trỏ vào nhãn nhóm nhìn thấy (`navigation.ts`, `layout.tsx`). Huy hiệu `Đơn hàng` của khách mua dùng tông `danger` kèm văn bản ẩn `n đơn trễ hạn` trong liên kết (cùng cơ chế cho nút tài khoản ở [chrome.tsx](../../apps/web/src/components/chrome.tsx), bỏ `aria-label` trên thẻ `<span>`/`<small>`).
  - Khung gốc `#root` dùng cột flex `min-block-size: 100dvh` ([style.css](../../apps/web/src/style.css)) để `SiteFooter` luôn bám đáy khung nhìn trên các trang ngắn như đăng nhập, quên mật khẩu và không gian làm việc.
  - Trên mobile (`≤ 767 px`), dải tab điều hướng cuộn ngang có mép mờ ở đầu còn nội dung (scroll-driven animation kèm dự phòng `IntersectionObserver` khi bật `prefers-reduced-motion`) và tự cuộn tab `aria-current="page"` vào khung nhìn sau khi tải xong huy hiệu và phông (tắt tự căn khi người dùng cuộn thủ công); tổng quan nhà vườn ([artisan-todo.tsx](../../apps/web/src/features/workspace/artisan-todo.tsx), `overview.tsx`) ưu tiên đưa tin cúp điện/nước đã ghim sang riêng cột `Lịch cúp điện, nước`.
  ## Vòng 10.2: điều hướng tài khoản đồng bộ, cuộn theo hash và ổn định `MoneyControl`

- **Menu tài khoản đồng bộ theo nhóm vai trò ([chrome.tsx](../../apps/web/src/components/chrome.tsx), [chrome.module.css](../../apps/web/src/components/chrome.module.css)):** `AccountLinks` trong popover header và ngăn điều hướng mobile dùng chung `roleLinkGroups(user)` và `useWorkspaceNavBadges(user)` để hiển thị đầy đủ nhóm liên kết, trạng thái trang hiện tại (`aria-current="page"`) và huy hiệu số việc/cảnh báo; sửa vị trí menu tài khoản desktop (`right: 100%` thay `100vw`) và bấm logo `<Brand />` trong `MobileMenu` đóng ngăn điều hướng trước khi về `/`.
- **Giữ vị trí `#hash` khi chuyển trang ([app.tsx](../../apps/web/src/app.tsx)):** `App` kiểm tra `hash` khi đổi đường dẫn để cuộn tới phần tử neo nếu có (ví dụ `#theo-mot-lua-hoa`) thay vì luôn cuộn về đỉnh trang.
- **Ổn định hiệu ứng `MoneyControl` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)):** `MoneyControl` giữ ref đồng bộ cho `onAmount` và chỉ báo giá trị mới khi `[local, amount]` thay đổi, tránh gọi callback thừa ở mọi lần render. Kiểm chứng qua E2E tại [review-fixes.spec.ts](../../tests/e2e/review-fixes.spec.ts).
- **Mở rộng điều hướng Phase 1 ([navigation.ts](../../apps/web/src/features/workspace/navigation.ts), [work-items.ts](../../apps/web/src/features/workspace/work-items.ts), [icons.tsx](../../apps/web/src/components/icons.tsx)):** Bổ sung biểu tượng `star`, mục điều hướng `/quan-ly/danh-gia` (nhà vườn) và `/quan-tri/danh-gia` (BQL), và bảng liên kết riêng cho vai trò `artisan_staff` (truy cập tổng quan, sản phẩm, lô hoa, yêu cầu, phần việc, đánh giá và thông báo/tài khoản, ẩn `/quan-ly/ho-so` chỉ dành cho chủ hộ).

Khách có thêm **Tổng quan mua hàng** và **Đơn mua**. Thành viên nhà vườn có **Đơn bán lẻ**. Menu tài khoản mở hộp thư và hiển thị số chưa đọc từ SSE. [Tổng quan và đơn lẻ](retail.md) · [Hộp thư](messaging.md)

## Điều hướng và trang không gian làm việc Phase 4

- Bổ sung nhóm route `ve-tham-quan` vào khung không gian làm việc tại [app.tsx](../../apps/web/src/app.tsx) cùng các màn hình `/trai-nghiem/:id`, `/ve-tham-quan`, `/ve-tham-quan/:code`, `/quan-ly/tham-quan`, `/quan-ly/thong-ke`, `/gia-hoa`, `/quan-tri/gia-hoa` và `/quan-tri/thong-ke`.
- Cập nhật bảng liên kết theo vai trò tại [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) (`buyer` thêm `/ve-tham-quan`; `artisan` và `artisan_staff` thêm `/quan-ly/tham-quan`; `artisan` thêm `/quan-ly/thong-ke`; `moderator` thêm `/quan-tri/gia-hoa`; `BQL_ROLES` thêm `/quan-tri/thong-ke`) và liên kết chân trang + `useNotificationStream` tại [chrome.tsx](../../apps/web/src/components/chrome.tsx).
