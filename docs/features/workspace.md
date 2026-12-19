# Khung không gian làm việc và thành phần dùng chung

## Trạng thái và phạm vi

Ảnh đầu trang theo vai trò và ảnh dự phòng của vườn dùng [liên kết nguồn ảnh chung](../../apps/web/src/components/chrome.tsx) ở chân trang. Mở trang tổng quan và kiểm tra chân trang chỉ có một liên kết nguồn ảnh. Cảnh báo dữ liệu demo vẫn phụ thuộc cấu hình máy chủ.

Áp dụng cho toàn bộ khu vực đăng nhập (`/yeu-cau-bao-gia*`, `/don-hang*`, `/quan-ly*`, `/quan-tri*`, `/thong-bao`, `/tai-khoan`), nối trực tiếp với API và kiến trúc thiết kế [architecture.md](../architecture.md). Khung này thay các danh sách/bảng dùng mặc định trình duyệt bằng bộ thành phần dùng chung trong [ui.tsx](../../apps/web/src/components/ui.tsx), [chrome.tsx](../../apps/web/src/components/chrome.tsx) và [features/workspace](../../apps/web/src/features/workspace/layout.tsx).

## Mục đích và cách sử dụng

Bấm **vBloom** ở đầu trang, trong menu điện thoại hoặc ở chân trang công khai để về trang chủ. [Thành phần Brand](../../apps/web/src/components/chrome.tsx) giữ tên liên kết cho trình đọc màn hình ngay cả khi thanh công cụ hẹp chỉ đủ chỗ cho hình hoặc chữ. Ở khu mua hàng trên điện thoại 390 px, thanh đầu trang giữ phần chữ để chừa chỗ cho các nút tài khoản.

[Starlit Bloom](../../apps/web/public/vbloom.svg) có tám cánh hoa cúc xoay quanh khoảng trống hình ngôi sao bốn cánh, gợi ánh đèn trên ruộng hoa Tây Tựu. [CSS dùng chung](../../apps/web/src/components/chrome.module.css) dùng hình này làm mặt nạ để tô vàng trên nền tối và tím trên nền sáng. [Biểu tượng tab](../../apps/web/index.html) dùng cùng tệp SVG và đổi màu theo chế độ sáng hoặc tối. Trình duyệt tải tệp tĩnh, độc lập với API và tem truy xuất lô.

Đã đối chiếu ảnh ở 1.440 và 390 px bằng `npm run ui:report -- --only pub-home`, lặp lại với `pub-credits` và `buyer-dash`. Kiểm tra màu trên ảnh đầu trang, nền trắng và thanh bên của khu mua hàng. Cả sáu ảnh đều không tràn ngang.

<a id="hai-khong-gian"></a>

### Hai không gian của thành viên (plans/003)

Một thành viên có tối đa hai không gian, **cùng một tài khoản và cùng một phiên**:

| Không gian | Đường dẫn | Điều hướng | Dành cho |
| --- | --- | --- | --- |
| **Mua hàng** | mọi đường dẫn thành viên: `/khach-hang`, `/don-mua`, `/yeu-cau-bao-gia`, `/don-hang`, `/ve-tham-quan`, `/khieu-nai`, `/hop-thu`, `/thong-bao`, `/tai-khoan`, `/mo-nha-vuon`… | Tổng quan, Đơn mua lẻ, Yêu cầu báo giá, Đơn sỉ, Vé tham quan, Khiếu nại, Hộp thư, Thông báo, Tài khoản | mọi thành viên |
| **Kênh nhà vườn** | `/quan-ly…` (và `/giao-hang` khi nhà vườn `active`) | nhóm Bán hàng, Vườn, Tiền, Phản hồi như bên dưới | thành viên có nhà vườn |

Ví dụ: chị Lan là chủ một vườn cúc đã duyệt. Đang ở `/don-mua` chị thấy menu Mua hàng; bấm nút "Kênh nhà vườn" trên header, URL thành `/quan-ly` và menu đổi sang Bán hàng/Vườn/Tiền; bấm "Về mua hàng" thì quay lại `/khach-hang`. Đang chờ duyệt, nút vẫn có nhưng dẫn tới `/quan-ly/ho-so` và menu chỉ có "Hồ sơ vườn"; chưa có nhà vườn thì nút là "Mở nhà vườn" (`/mo-nha-vuon`). Tài khoản nội bộ (BQL, người giao hàng) không có nút này và giữ menu riêng.

**Cách chọn menu: theo đường dẫn, không theo trạng thái lưu.** [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) có `isFarmPath(pathname)` (đường dẫn bắt đầu bằng `/quan-ly`) và `roleLinks(user, pathname)`: thành viên có nhà vườn thấy menu nhà vườn khi `isFarmPath` đúng (hoặc ở `/giao-hang` khi nhà vườn `active`), còn lại luôn thấy menu Mua hàng. Menu nhà vườn đầy đủ khi chủ và `active`; bỏ Hồ sơ vườn và nhóm Tiền với nhân viên; chỉ "Hồ sơ vườn" + Cá nhân khi `pending`/`rejected`/`suspended`. Chọn theo đường dẫn nên tải lại trang, mở liên kết hay dùng nút Quay lại đều ra đúng menu mà không cần cờ ghi nhớ; đánh đổi là hai khu cạnh nhau (ví dụ `/giao-hang`) cần ngoại lệ như trên.

**Header** ([chrome.tsx](../../apps/web/src/components/chrome.tsx)): `spaceSwitch(user, pathname)` quyết định nút chuyển (Mở nhà vườn / Kênh nhà vườn / Về mua hàng); `workspaceTitle` hiện "Kênh nhà vườn" hoặc "Sổ đặt hoa"; menu tài khoản ghi vai trò kèm "Chủ nhà vườn"/"Nhân viên vườn" nếu có. Biểu tượng giỏ hàng hiện cho khách chưa đăng nhập và mọi thành viên, kể cả khi đang ở Kênh nhà vườn. [Thẻ ngữ cảnh](../../apps/web/src/features/workspace/layout.tsx) và breadcrumb cũng đổi theo đường dẫn (`workspaceBreadcrumbs`). Huy hiệu việc cần làm của nhà vườn chỉ tải khi `user.farm.status === 'active'` ([work-items.ts](../../apps/web/src/features/workspace/work-items.ts), tham số `hasActiveFarm`).

**`Protected`** ([auth/pages.tsx](../../apps/web/src/features/auth/pages.tsx)) nhận `roles` và `farm?: { owner?, statuses? }` theo luật OR như backend (xem [auth](auth.md#guard-roles-và-farmaccess-theo-luật-or)); các trang `/quan-ly` bọc bằng `farm`, tổng quan nhà vườn dùng `farm={{}}` (mặc định `active`). Nhà vườn chưa đủ trạng thái được chuyển tới `/quan-ly/ho-so`; thành viên chưa có nhà vườn thấy lời mời mở nhà vườn; nhân viên vào mục chủ-only thấy thông báo. Thuộc tính `active` cũ vẫn nhận nhưng không còn tác dụng (tài khoản bị khóa không có phiên).

**Chưa kiểm:** ảnh chụp và kiểm tra trực quan hai không gian bằng `npm run ui:report` đang cập nhật theo kế hoạch 003; xem [development](../development.md#ket-qua-tai-khoan-thanh-vien).

### Khung theo vai trò

- **Khung làm việc theo vai trò:** mỗi vai trò có điều hướng phụ kèm biểu tượng, huy hiệu số việc chờ xử lý và nhóm `Cá nhân` (`Hộp thư` với vai trò dùng hộp thư, `Thông báo`, `Tài khoản`).
  - Thành viên (không gian Mua hàng; trước gọi là "Khách mua"): Tổng quan, Đơn mua lẻ, Yêu cầu báo giá, Đơn sỉ, Vé tham quan, Khiếu nại. Mở Giỏ hàng từ biểu tượng túi mua hàng trên header.
  - Chủ nhà vườn (không gian Kênh nhà vườn): _Bán hàng_ (Sản phẩm, Báo giá, Phần việc, Đơn lẻ, Giao hàng), _Vườn_ (Hồ sơ vườn, Lô và nhật ký, Tham quan), _Tiền_ (Ví, Thống kê), _Phản hồi_ (Đánh giá, Khiếu nại). Nhân viên vườn không có Hồ sơ vườn và nhóm Tiền.
  - BQL: `Duyệt & điều phối`, `Đơn hàng & phản ánh`, `Danh mục & nội dung`.
- **Trên điện thoại và máy tính bảng hẹp** (dưới 1.000 px), điều hướng là một nút ghi mục đang mở và số mục khác đang có việc. Bấm nút mở bảng dưới đáy liệt kê đủ nhóm; bấm một mục thì bảng đóng.
- **Trang chi tiết** có một đường quay lại ngay trên tiêu đề (ví dụ “Danh sách lô”). Thao tác hủy, xóa hoặc gỡ nằm trong **Thao tác khác**. Khi bấm, hộp thoại nêu hệ quả, hỏi lý do nếu cần rồi mới gửi; bấm “Quay lại” không gửi gì và giữ lý do đã gõ. Quy tắc đầy đủ ở [§6.11](../frontend-redesign.md).
- **Chuông trên header** cho xem 5 thông báo mới nhất và đánh dấu đã đọc. Khách mua thấy giỏ hàng và chuông ngay trên điện thoại. Ban quản lý và người giao hàng có header gọn, mở trang công khai bằng “Xem trang công khai” trong menu tài khoản.
- **Tổng quan mở đầu bằng 3–4 thẻ đếm:**
  - Khách mua dùng [tổng quan mua hàng](../../apps/web/src/features/workspace/buyer-dashboard.tsx) tại `/khach-hang`. Trang hiển thị việc cần làm, đơn đang giao, vé kế tiếp và đơn gần đây. Danh sách yêu cầu giữ các thẻ lọc công việc ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx)): `Đến lượt bạn`, `Đang sản xuất`, `Trễ hạn` dẫn tới danh sách đã lọc sẵn.
  - Nhà vườn ([artisan-todo.tsx](../../apps/web/src/features/workspace/artisan-todo.tsx)): `Chờ chào giá`, `Cần giao`, `Đề nghị chờ`, `Lô nháp`; nhóm rỗng được ẩn và hiện `Mọi việc đã xong.` khi tổng bằng 0. Khối tin ghim và lịch điện/nước loại trùng giữa hai cột.
  - BQL ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx)): `Hồ sơ chờ duyệt`, `Cần điều phối`, `Trễ hạn`, `Phản ánh mở`; ẩn nhóm rỗng và hiện `Mọi việc đã xong.` khi hết việc.
- **Bộ lọc tự áp dụng:** đổi ô chọn hoặc checkbox cập nhật URL ngay; ô tìm kiếm trễ `300 ms`; các tiêu chí đang bật hiện thành chip có nút bỏ từng mục và `Xóa bộ lọc`.

## Luồng hoạt động đầu cuối

1. Khi người dùng mở một trang trong không gian, [layout.tsx](../../apps/web/src/features/workspace/layout.tsx) nạp cấu hình điều hướng từ [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) theo vai trò và trạng thái tài khoản.
2. Huy hiệu số lượng, thẻ tóm tắt tổng quan và bảng việc cần xử lý được tập trung tại [work-items.ts](../../apps/web/src/features/workspace/work-items.ts) qua các `queryOptions` dùng chung có kiểu gắn `userId` (`['overview', userId, ...]`) và tái sử dụng `GET /api/notifications`, `GET /api/my/work`, `GET /api/quotation-requests?turn=1&pageSize=1`, `GET /api/orders?late=1&pageSize=1`, `GET /api/admin/artisans?status=pending&pageSize=1`, `GET /api/admin/quotation-requests?coordination=1&pageSize=1`, `GET /api/admin/complaints?status=open&pageSize=1` qua React Query; không tạo bộ đếm lặp định kỳ trên client.
3. Khi người dùng thay đổi bộ lọc, [ListFilters](../../apps/web/src/features/workspace/data.tsx) cập nhật tham số URL tiếng Việt (`tim`, `trang-thai`, `den-luot`, `tre-han`, `tat-ca`, `vai-tro`, `chuyen-muc`); `useWorkspaceQuery` gọi API tương ứng và khóa/mở giao diện theo từng thao tác qua `QueryContent`. Mọi thao tác ghi qua `useWrite` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)) gọi `invalidateWorkspaceQueries(client)` để làm mới đồng thời danh sách (`workspace`), huy hiệu/tổng quan (`overview`) và thông báo (`notifications`).

## Frontend

Từ 1.000 px, [thanh công cụ](../../apps/web/src/features/workspace/workspace-tools.tsx) đưa tìm nhanh và hộp thư lên đầu trang cạnh chuông. Thanh bên kéo dài từ chân đầu trang đến đáy màn hình và cuộn riêng khi có nhiều mục. Bấm nút cạnh tên để thu gọn, mở một trang khác rồi mở rộng lại. Trình duyệt chỉ lưu tùy chọn thu gọn. Các mục và số việc vẫn phụ thuộc phiên đăng nhập. Khi phóng to làm chiều rộng đầu trang còn 960 px trở xuống, tìm nhanh thu về nút kính lúp. Ở bố cục di động, tìm nhanh và hộp thư nằm ở hàng công cụ trong nội dung.

Từ 1.200 px, nếu có dữ liệu tương ứng, [tổng quan khách mua](../../apps/web/src/features/workspace/buyer-dashboard.tsx) đặt vé kế tiếp cạnh danh sách việc và giao hàng. Tổng quan vườn đặt thẻ hồ sơ cạnh việc cần làm. Khi không có vé hoặc hồ sơ, danh sách việc dùng toàn chiều rộng. [Kiểm thử trải nghiệm](../../tests/e2e/experience.spec.ts) kiểm tra cách thu gọn, chuyển trang và truy cập cài đặt.

[Khung làm việc](../../apps/web/src/features/workspace/layout.tsx) gom điều hướng và công cụ tìm nhanh theo quyền. Số trên nút chuyển mục đếm các mục khác có việc. Khách mua thấy việc cần làm trước tiến trình đơn gần nhất. Vườn thấy việc giao hàng trước thẻ hồ sơ, nhân viên có lối tắt soát vé, ghi nhật ký và chuẩn bị đơn. Ban quản lý thấy các mục trễ hạn trước trong danh sách việc. Không đổi phân quyền. Trên điện thoại, bấm dòng bước hiện tại của [thanh tiến trình](../../apps/web/src/components/stepper.tsx) để mở toàn bộ các bước.

### Màn hình và thành phần chính

- [chrome.tsx](../../apps/web/src/components/chrome.tsx): `SiteFooter` có hai chế độ `full` (công khai) và `slim` (khu làm việc). Các trang xác thực và bản đồ toàn màn hình bỏ chân trang.
- [layout.tsx](../../apps/web/src/features/workspace/layout.tsx) & [workspace.module.css](../../apps/web/src/features/workspace/workspace.module.css): thang chữ §6.11, một ô đường quay lại (`back`), thanh bên tối trên máy tính (`--ws-sidebar-bg` từ TK-54/TK-15, `position: sticky` theo `--header-h`) kèm thẻ ngữ cảnh vai trò (thêm `Seal` cho nhóm BQL), nền vàng cho mục đang chọn. Dưới 1.000 px ([media-query.ts](../../apps/web/src/lib/media-query.ts)), `WorkspaceNav` đổi sang nút chuyển mục và bảng `popover`. `currentLink` trong [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) chọn mục khớp tiền tố dài nhất. Trên [overview.tsx](../../apps/web/src/features/workspace/overview.tsx), đầu trang chủ nhà vườn hiển thị dải chào với ảnh nền theo mùa (`ws-artisan`, rơi về `dawn-mist` khi chưa gộp 1B).
- Thành phần dùng chung (bảng đầy đủ ở [§6.11](../frontend-redesign.md)): [data-table.tsx](../../apps/web/src/features/workspace/data-table.tsx), [page-status.tsx](../../apps/web/src/features/workspace/page-status.tsx), [action-menu.tsx](../../apps/web/src/features/workspace/action-menu.tsx), [disclosure.tsx](../../apps/web/src/components/disclosure.tsx), [empty-state.tsx](../../apps/web/src/components/empty-state.tsx), [quantity-stepper.tsx](../../apps/web/src/components/quantity-stepper.tsx), cùng bộ thành phần nền móng mới (`StatCard`, `Stepper`, `Ticket`, `Timeline`, `Drawer`/`BottomSheet`). `PageStatusHeader`, `DataTable` và `QuantityStepper` dùng trong các luồng mua hàng và tài chính. Xem phạm vi áp dụng theo màn hình trong [rà soát UI/UX](../ui-ux-review.md).
- Chân trang gọn dùng cùng nội dung nhận diện ở các môi trường và không gọi `/api/health/meta`. Tiền tố “Minh họa ·” cũ trong tiêu đề seed được bỏ khỏi tiêu đề trang và thẻ `<title>`.
- `Command` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)): với `danger` kèm `confirm`, ngoài trang chỉ có nút mở; lý do nằm trong `ConfirmDialog`, gắn vào `document.body` bằng portal; nút xác nhận gọi `requestSubmit()` nên trình duyệt kiểm tra trường bắt buộc trước khi gọi API. Với `confirm` không phá hủy, biểu mẫu nằm tại chỗ và hộp thoại chỉ xác nhận hệ quả sau khi biểu mẫu hợp lệ. Với thao tác phá hủy, hộp thoại chỉ đóng khi API thành công; lỗi hiện ngay trong hộp thoại. Nút trong `ActionMenu` đóng popover và đưa tiêu điểm về nút “Thao tác khác” trước khi mở hộp thoại, nên khi hộp thoại đóng, tiêu điểm trở về đúng nút. Bảng chọn neo theo nút ở màn rộng; dưới 480 px nó hiện thành tấm cố định sát đáy khung nhìn, và nhãn dài tự xuống dòng. Lý do: bảng rộng 14rem neo vào nút ba chấm sẽ tràn mép ở mọi phương án lật. Nếu nút nằm sát mép dưới (thẻ dòng cao hơn khi có cột “Nhà vườn” ở danh sách tài khoản), Chromium giữ vị trí mặc định ngoài màn hình nên không bấm được. Lời báo thành công của thao tác phá hủy do `Workspace` giữ ([announce-context.ts](../../apps/web/src/features/workspace/announce-context.ts)), hiện ở đầu nội dung trang, nên vẫn còn khi nút hay cả menu biến mất sau thao tác. Lời báo gắn với đúng mục lịch sử (đổi bản ghi hay bộ lọc là mất); thao tác chuyển trang, như xóa sản phẩm hoặc lô nháp, gửi lời báo qua `state` của lần chuyển để trang đích hiện.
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

Đã kiểm tra bố cục bằng `npm run ui:report` trên dữ liệu minh họa E2E ở 1.440 × 900 và 390 × 844 px. Báo cáo cục bộ ghi nhận 100 màn hình, không có trang tràn ngang. Bản đồ trong báo cáo dùng ô nền thay thế. [Kiểm thử vòng 10](../../tests/e2e/round10.spec.ts) kiểm tra thêm trang tài khoản ở mức phóng to 200%, gồm khoảng cách giữa logo và nút tìm nhanh. Số màn hình có thể thay đổi theo các bản ghi mẫu có sẵn.

- E2E: [round10.spec.ts](../../tests/e2e/round10.spec.ts) (390 và 1.440 px) kiểm điều hướng đủ mục `Thông báo`/`Tài khoản`, nhóm BQL, side nav sticky desktop, thẻ đếm 3–4 ô, chip lọc và `Xóa bộ lọc`, không lặp tin nhà vườn, bàn phím, `:focus-visible`, `prefers-reduced-motion` và phóng to 200% không tràn ngang; toàn bộ [round9.spec.ts](../../tests/e2e/round9.spec.ts), [workspaces.spec.ts](../../tests/e2e/workspaces.spec.ts), [tec-03.spec.ts](../../tests/e2e/tec-03.spec.ts) kiểm hồi quy các danh sách và bộ lọc.
- Ca đếm request trong `round10.spec.ts` mở danh sách đơn một lần sau khi tạo phiên khách mua qua API. Với nhà vườn, ca kiểm chỉ dùng lần chuyển tới tổng quan sau đăng nhập và ghi nhận request từ trước khi đăng nhập. Cả hai lần đếm chờ phản hồi từ các query cần kiểm.
- Integration: [notifications-paging.test.mjs](../../tests/integration/notifications-paging.test.mjs) kiểm `pageSize` của `/api/orders` và `/api/admin/complaints` cùng phân quyền.
- Ảnh trước/sau được chụp ngoài Git ở `/tmp/vbloom-round10/{before,after}/`.

## Hạn chế và phần tiếp theo

Số lượng trên huy hiệu và thẻ đếm cập nhật khi điều hướng hoặc sau thao tác ghi thành công theo cache React Query, chưa đẩy realtime qua WebSocket/SSE. Danh sách quản trị, sản phẩm và yêu cầu báo giá dùng `DataTable`; tổng quan việc cần làm giữ `ListRow`; trạng thái việc theo từng mục ghi trong [rà soát UI/UX](../ui-ux-review.md).

> Các mục “Vòng …” bên dưới là lịch sử. Mô tả header và dải tab cuộn ngang trong đó đã được thay bằng TK-42 và TK-43.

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
  - Khung gốc `#root` dùng cột flex `min-block-size: 100dvh` ([style.css](../../apps/web/src/style.css)) để `SiteFooter` luôn bám đáy khung nhìn trên các trang ngắn có chân trang.
  - Trên mobile (`≤ 767 px`), dải tab điều hướng cuộn ngang có mép mờ ở đầu còn nội dung (scroll-driven animation kèm dự phòng `IntersectionObserver` khi bật `prefers-reduced-motion`) và tự cuộn tab `aria-current="page"` vào khung nhìn sau khi tải xong huy hiệu và phông (tắt tự căn khi người dùng cuộn thủ công); tổng quan nhà vườn ([artisan-todo.tsx](../../apps/web/src/features/workspace/artisan-todo.tsx), `overview.tsx`) ưu tiên đưa tin cúp điện/nước đã ghim sang riêng cột `Lịch cúp điện, nước`.

  ## Vòng 10.2: điều hướng tài khoản đồng bộ, cuộn theo hash và ổn định `MoneyControl`

- **Menu tài khoản đồng bộ theo nhóm vai trò ([chrome.tsx](../../apps/web/src/components/chrome.tsx), [chrome.module.css](../../apps/web/src/components/chrome.module.css)):** `AccountLinks` trong popover header và ngăn điều hướng mobile dùng chung `roleLinkGroups(user)` và `useWorkspaceNavBadges(user)` để hiển thị đầy đủ nhóm liên kết, trạng thái trang hiện tại (`aria-current="page"`) và huy hiệu số việc/cảnh báo; sửa vị trí menu tài khoản desktop (`right: 100%` thay `100vw`) và bấm logo `<Brand />` trong `MobileMenu` đóng ngăn điều hướng trước khi về `/`.
- **Giữ vị trí `#hash` khi chuyển trang ([app.tsx](../../apps/web/src/app.tsx)):** `App` kiểm tra `hash` khi đổi đường dẫn để cuộn tới phần tử neo nếu có (ví dụ `#theo-mot-lua-hoa`) thay vì luôn cuộn về đỉnh trang.
- **Ổn định hiệu ứng `MoneyControl` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)):** `MoneyControl` giữ ref đồng bộ cho `onAmount` và chỉ báo giá trị mới khi `[local, amount]` thay đổi, tránh gọi callback thừa ở mọi lần render. Kiểm chứng qua E2E tại [review-fixes.spec.ts](../../tests/e2e/review-fixes.spec.ts).
- **Mở rộng điều hướng Phase 1 ([navigation.ts](../../apps/web/src/features/workspace/navigation.ts), [work-items.ts](../../apps/web/src/features/workspace/work-items.ts), [icons.tsx](../../apps/web/src/components/icons.tsx)):** Bổ sung biểu tượng `star`, mục điều hướng `/quan-ly/danh-gia` (nhà vườn) và `/quan-tri/danh-gia` (BQL), và bảng liên kết riêng cho nhân viên vườn (nay là thành viên có `farm.isOwner = false`, khóa `farm_staff` trong `workspaceLinks`; truy cập tổng quan, sản phẩm, lô hoa, yêu cầu, phần việc, đánh giá và thông báo/tài khoản, ẩn `/quan-ly/ho-so` chỉ dành cho chủ hộ).

Khách có thêm **Tổng quan mua hàng** và **Đơn mua lẻ**. Thành viên nhà vườn có **Đơn lẻ**. Menu tài khoản mở hộp thư và hiển thị số chưa đọc từ SSE. [Tổng quan và đơn lẻ](retail.md) · [Hộp thư](messaging.md)

## Điều hướng và trang không gian làm việc Phase 4

- Bổ sung nhóm route `ve-tham-quan` vào khung không gian làm việc tại [app.tsx](../../apps/web/src/app.tsx) cùng các màn hình `/trai-nghiem/:id`, `/ve-tham-quan`, `/ve-tham-quan/:code`, `/quan-ly/tham-quan`, `/quan-ly/thong-ke`, `/gia-hoa`, `/quan-tri/gia-hoa` và `/quan-tri/thong-ke`.
- Cập nhật bảng liên kết theo vai trò tại [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) (`member` thêm `/ve-tham-quan`; chủ và nhân viên vườn thêm `/quan-ly/tham-quan`; chủ vườn thêm `/quan-ly/thong-ke`; `moderator` thêm `/quan-tri/gia-hoa`; `BQL_ROLES` thêm `/quan-tri/thong-ke`) và liên kết chân trang + `useNotificationStream` tại [chrome.tsx](../../apps/web/src/components/chrome.tsx).

## Không gian làm việc theo vai trò (Việc 3, TK-14, TK-15)

- **Khung làm việc chung ([layout.tsx](../../apps/web/src/features/workspace/layout.tsx), [command-search.tsx](../../apps/web/src/features/workspace/command-search.tsx), [role-banner.tsx](../../apps/web/src/features/workspace/role-banner.tsx)):** Thanh bên dùng nền tối kèm thẻ ngữ cảnh theo vai trò (với nhà vườn hiển thị ảnh/trạng thái vườn từ `artisanWorkQueryOptions`). Thanh đầu trang gồm breadcrumb, ô tìm kiếm nhanh `CommandSearch` (`⌘K`/`Ctrl+K`), chuông thông báo và liên kết hộp thư. Khối `RoleBanner` dùng ảnh bìa mùa hoặc `brand-ws-*` làm lớp trang trí (`alt=""`, `loading="lazy"`), lời chào theo khung giờ, ngày dương lịch/âm lịch kèm đếm ngược dịp hoa gần nhất; thẻ trạng thái `badgeWrap` đặt trên nền giấy sáng để giữ độ tương phản.
- **Chuyển đổi âm lịch TK-14 ([lunar.ts](../../apps/web/src/lib/lunar.ts)):** Cung cấp hàm quy đổi ngày dương lịch sang ngày/tháng/năm âm lịch Việt Nam (`UTC+7`, hỗ trợ tháng nhuận) và tính các dịp hoa/lễ sắp tới cho `RoleBanner` cùng `ArtisanLunarCalendar`, kiểm chứng bởi [lunar.test.ts](../../apps/web/src/lib/lunar.test.ts) (6/6 test pass đối chiếu bảng ngày Tết, Rằm và năm nhuận).
- **Tổng quan nhà vườn, khách mua và Ban quản lý ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx), [buyer-dashboard.tsx](../../apps/web/src/features/workspace/buyer-dashboard.tsx), [bql-role-header.tsx](../../apps/web/src/features/workspace/bql-role-header.tsx), [bql-village-map.tsx](../../apps/web/src/features/workspace/bql-village-map.tsx)):**
  - Nhà vườn và nhân viên vườn dùng `ArtisanOverview` với `RoleBanner`, `ArtisanFarmCard` (chia sẻ cache `artisanWorkQueryOptions`, cho phép riêng chủ vườn bật/tắt nhanh `PUT /api/artisans/me/visit`), khối `Lô hoa đang theo dõi` (`ArtisanActiveBatches`) và `ArtisanLunarCalendar` đếm ngược hạn chào giá/giao hàng. Backend bổ sung trường chỉ đọc `farm`, `todayToursCount`, `activeBatches` trên `artisanWork` ([orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts)), giữ nguyên kiểm tra `isOwner` trước khi trả `visitSettings` (16/16 test trong `artisan-work.test.mjs` và `catalog-traceability.test.mjs`).
  - Khách mua trên `/khach-hang` hiển thị `RoleBanner`, tiến trình đơn sỉ `Stepper` theo máy trạng thái, và thẻ vé `<Ticket>` kèm ảnh vườn từ `latestWholesale` và `upcomingTours[].photo` của `GET /api/my/buyer-dashboard`.
  - Ban quản lý có `BqlRoleHeader` phân tách ngữ cảnh theo từng nhóm vai trò (`moderator`, `coordinator`, `finance_admin`, `super_admin`) trên `/quan-tri` và các hàng đợi chuyên trách, kèm bản đồ làng hoa tải lười `BqlVillageMap` và cơ chế giữ nguyên chuyển hướng theo vai trò / nút `Thử lại` khi lỗi từng phần.
- **Sửa lỗi sticky header của `DataTable` ([data-table.module.css](../../apps/web/src/features/workspace/data-table.module.css), [data-table.tsx](../../apps/web/src/features/workspace/data-table.tsx)):** Bỏ `overflow-x: auto` trên `.wrapper` (vì thẻ bảng tự chuyển sang bố cục thẻ dọc dưới `640 px` qua container query) để `thead th` không dính bên trong khung cuộn và che thao tác nhấp hàng đầu tiên.

## Hoàn thiện khung làm việc (Việc 4, 04/12/2026)

- Trong khu làm việc, header hiển thị tên khu vực thay cho menu công khai; thanh trên của khu làm việc không còn nút chuông lặp với header.
- Trên điện thoại, công cụ tìm nhanh có nhãn ngắn. Khi phóng to giao diện máy tính và thanh đầu trang còn tối đa 960 px, nút dùng biểu tượng và giữ tên cho trình đọc màn hình để tránh chồng logo. Hộp tìm nhanh mở ngay bằng Ctrl+K hoặc ⌘K. Bảng giữ vùng cuộn riêng, menu thao tác có vùng bấm lớn hơn.
- [DataTable](../../apps/web/src/features/workspace/data-table.tsx) nhận `nowrap` cho cột mã, ngày giờ để mã đơn và ngày không gãy dòng.
- Trợ năng: bước chưa tới trong thanh tiến trình đạt tương phản; vùng bảng cuộn ngang ở trang thống kê focus được; trang giỏ và thanh toán có tiêu đề tab riêng.
- Ở dạng thẻ (vùng chứa hẹp), ô tiêu đề của `DataTable` đủ cao để nút “…” không đè lên dòng dữ liệu đầu.
- Thẻ “Lô hoa đang theo dõi” ở tổng quan nhà vườn: liên kết trên ảnh trùng đích với tên lô nên được ẩn khỏi bàn phím và trình đọc màn hình; trước đó lô chưa có ảnh tạo ra một liên kết không tên.

## Tác vụ mua hàng trên điện thoại

Trong [tổng quan khách mua](../../apps/web/src/features/workspace/buyer-dashboard.tsx), liên kết trong danh sách việc cần làm có vùng bấm cao tối thiểu 44 px trên màn hình nhỏ. Mở một việc để xem chi tiết hoặc dùng nút thao tác bên cạnh. Dữ liệu và quyền xử lý giữ nguyên.

## Lớp dữ liệu và lỗi theo trường (G05, G06)

Mục này giải thích cách khung làm việc tách giao diện khỏi truy cập dữ liệu và cách form báo lỗi do máy chủ trả về. Quy tắc chung ở [architecture.md](../architecture.md#3-tổ-chức-repo-và-phân-lớp).

**Truy cập dữ liệu.** [workspace/api.ts](../../apps/web/src/features/workspace/api.ts) giữ các lời gọi của khung chung: `getWorkspaceData` cho `useWorkspaceQuery`, `runCommand` cho nút `Command`, `setVisitPaused` (tạm dừng đón khách trên tổng quan vườn), `uploadMedia` (tải ảnh, có tiến trình) và `uploadEvidence` (ảnh minh chứng khiếu nại, giao hàng). Các tính năng khác có `api.ts` riêng và component chỉ gọi hàm trong đó. Hàm `json(method, data)` chuyển từ `workspace/forms.tsx` về [lib/api.ts](../../apps/web/src/lib/api.ts) vì nó không phải giao diện; `forms.tsx` vẫn xuất lại để mã cũ không đổi. Tiêu đề `Idempotency-Key` vẫn do `criticalWrite` trong `lib/api.ts` gắn tự động theo URL, nên việc chuyển lời gọi sang `api.ts` không đổi hành vi gửi lặp.

**Lỗi theo trường.** API trả 422 dạng `{ "fields": { "lines.0.quantity": ["Số lượng phải từ 1."] } }`. Luồng hiển thị:

1. `useWrite` (và `useFieldErrors` cho form dùng `useMutation` trực tiếp như đăng nhập, mở nhà vườn) gọi `fieldErrorsFrom(error, alias)` ở [lib/field-errors.ts](../../apps/web/src/lib/field-errors.ts): bỏ thông báo rỗng, chuẩn hóa khóa `lines[0].quantity` thành `lines.0.quantity`, và nếu form có tham số `alias` thì đổi khóa của API sang tên ô thực tế (ví dụ nháp yêu cầu báo giá đổi `lineItems.1.title` thành `title-0`, chào giá nhiều dòng đổi `lineItems.N.unitPrice` thành `price-<mã dòng>`).
2. `Control`, `MoneyControl` và `Combobox` nhận `errors` và dựng `aria-invalid` cùng `aria-describedby` trỏ tới thông báo của `Field`; `useWrite` đưa tiêu điểm về ô sai đầu tiên.
3. Sau khi hiển thị, `useWrite` kiểm tra DOM của form: khóa nào không có ô nhập đang đánh dấu lỗi thì lý do của nó được nối vào `error.message`, để `Feedback` (lỗi chung) vẫn nói được nguyên nhân thay vì chỉ "Vui lòng kiểm tra dữ liệu đã nhập". Nơi không có ô nhập (khung nhắn tin) dùng `errorSummary(error)`.

Kiểm thử: [field-errors.test.ts](../../apps/web/src/lib/field-errors.test.ts) (8 ca) cho chuẩn hóa khóa lồng, đổi tên khóa, tách lỗi theo dòng, `aria-*`, tìm trường không hiển thị và `errorSummary`. Hành vi trên trình duyệt thuộc các kịch bản E2E của từng form (liệt kê ở từng trang tính năng); chưa chạy lại E2E sau thay đổi này.
