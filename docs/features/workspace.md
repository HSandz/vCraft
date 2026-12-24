# Khung không gian làm việc và thành phần dùng chung

## Trạng thái và phạm vi

Ảnh đầu trang theo vai trò và ảnh dự phòng của vườn dùng [liên kết nguồn ảnh chung](../../apps/web/src/components/chrome.tsx) ở chân trang. Mở trang tổng quan và kiểm tra chân trang chỉ có một liên kết nguồn ảnh. Cảnh báo dữ liệu demo vẫn phụ thuộc cấu hình máy chủ.

Áp dụng cho toàn bộ khu vực đăng nhập (`/yeu-cau-bao-gia*`, `/don-hang*`, `/quan-ly*`, `/quan-tri*`, `/thong-bao`, `/tai-khoan`), nối trực tiếp với API và kiến trúc thiết kế [architecture.md](../architecture.md). Khung này thay các danh sách/bảng dùng mặc định trình duyệt bằng bộ thành phần dùng chung trong [ui.tsx](../../apps/web/src/components/ui.tsx), [chrome.tsx](../../apps/web/src/components/chrome.tsx) và [features/workspace](../../apps/web/src/features/workspace/layout.tsx).

## Mục đích và cách sử dụng

Bấm **vBloom** ở đầu trang, trong menu điện thoại hoặc ở chân trang công khai để về trang chủ. Trong khu làm việc, logo của Ban quản lý đưa về `/quan-tri`; trang công khai mở bằng “Xem trang công khai” trong menu tài khoản. [Thành phần Brand](../../apps/web/src/components/chrome.tsx) giữ tên liên kết cho trình đọc màn hình ngay cả khi thanh công cụ hẹp chỉ đủ chỗ cho hình hoặc chữ. Ở khu mua hàng trên điện thoại 390 px, thanh đầu trang giữ phần chữ để chừa chỗ cho các nút tài khoản.

[Starlit Bloom](../../apps/web/public/vbloom.svg) có tám cánh hoa cúc xoay quanh khoảng trống hình ngôi sao bốn cánh, gợi ánh đèn trên ruộng hoa Tây Tựu. [CSS dùng chung](../../apps/web/src/components/chrome.module.css) dùng hình này làm mặt nạ để tô vàng trên nền tối và tím trên nền sáng. [Biểu tượng tab](../../apps/web/index.html) dùng cùng tệp SVG và đổi màu theo chế độ sáng hoặc tối. Trình duyệt tải tệp tĩnh, độc lập với API và tem truy xuất lô.

Đã đối chiếu ảnh ở 1.440 và 390 px bằng `npm run ui:report -- --only pub-home`, lặp lại với `pub-credits` và `buyer-dash`. Kiểm tra màu trên ảnh đầu trang, nền trắng và thanh bên của khu mua hàng. Cả sáu ảnh đều không tràn ngang.

<a id="hai-khong-gian"></a>

### Hai không gian của thành viên (plans/003)

Một thành viên có tối đa hai không gian, **cùng một tài khoản và cùng một phiên**:

| Không gian        | Đường dẫn                                                                                                                                                                    | Điều hướng                                                                                             | Dành cho               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------- |
| **Mua hàng**      | mọi đường dẫn thành viên: `/khach-hang`, `/don-mua`, `/yeu-cau-bao-gia`, `/don-hang`, `/ve-tham-quan`, `/khieu-nai`, `/hop-thu`, `/thong-bao`, `/tai-khoan`, `/mo-nha-vuon`… | Tổng quan, Đơn mua lẻ, Yêu cầu báo giá, Đơn sỉ, Vé tham quan, Khiếu nại, Hộp thư, Thông báo, Tài khoản | mọi thành viên         |
| **Kênh nhà vườn** | `/quan-ly…` (và `/giao-hang` khi nhà vườn `active`)                                                                                                                          | nhóm Bán hàng, Vườn, Tiền, Phản hồi như bên dưới                                                       | thành viên có nhà vườn |

Ví dụ: chị Lan là chủ một vườn cúc đã duyệt. Đang ở `/don-mua` chị thấy menu Mua hàng; bấm nút "Kênh nhà vườn" trên header, URL thành `/quan-ly` và menu đổi sang Bán hàng/Vườn/Tiền; bấm "Về mua hàng" thì quay lại `/khach-hang`. Đang chờ duyệt, nút vẫn có nhưng dẫn tới `/quan-ly/ho-so` và menu chỉ có "Hồ sơ vườn"; chưa có nhà vườn thì nút là "Mở nhà vườn" (`/mo-nha-vuon`). Tài khoản nội bộ (BQL, người giao hàng) không có nút này và giữ menu riêng.

**Cách chọn menu: theo đường dẫn, không theo trạng thái lưu.** [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) có `isFarmPath(pathname)` (đường dẫn bắt đầu bằng `/quan-ly`) và `roleLinks(user, pathname)`: thành viên có nhà vườn thấy menu nhà vườn khi `isFarmPath` đúng (hoặc ở `/giao-hang` khi nhà vườn `active`), còn lại luôn thấy menu Mua hàng. Menu nhà vườn đầy đủ khi chủ và `active`; bỏ Hồ sơ vườn và nhóm Tiền với nhân viên; chỉ "Hồ sơ vườn" + Cá nhân khi `pending`/`rejected`/`suspended`. Chọn theo đường dẫn nên tải lại trang, mở liên kết hay dùng nút Quay lại đều ra đúng menu mà không cần cờ ghi nhớ; đánh đổi là hai khu cạnh nhau (ví dụ `/giao-hang`) cần ngoại lệ như trên.

**Header** ([chrome.tsx](../../apps/web/src/components/chrome.tsx)): `spaceSwitch(user, pathname)` quyết định nút chuyển (Mở nhà vườn / Kênh nhà vườn / Về mua hàng); `workspaceTitle` hiện "Kênh nhà vườn" hoặc "Sổ đặt hoa"; menu tài khoản ghi vai trò kèm "Chủ nhà vườn"/"Nhân viên vườn" nếu có. Biểu tượng giỏ hàng hiện cho khách chưa đăng nhập và mọi thành viên, kể cả khi đang ở Kênh nhà vườn. [Thẻ ngữ cảnh](../../apps/web/src/features/workspace/layout.tsx) và breadcrumb cũng đổi theo đường dẫn (`workspaceBreadcrumbs`). Huy hiệu việc cần làm của nhà vườn chỉ tải khi `user.farm.status === 'active'` ([work-items.ts](../../apps/web/src/features/workspace/work-items.ts), tham số `hasActiveFarm`).

**`Protected`** ([auth/pages.tsx](../../apps/web/src/features/auth/pages.tsx)) nhận `roles` và `farm?: { owner?, statuses? }` theo luật OR như backend (xem [auth](auth.md#guard-roles-và-farmaccess-theo-luật-or)); các trang `/quan-ly` bọc bằng `farm`, tổng quan nhà vườn dùng `farm={{}}` (mặc định `active`). Nhà vườn chưa đủ trạng thái được chuyển tới `/quan-ly/ho-so`; thành viên chưa có nhà vườn thấy lời mời mở nhà vườn; nhân viên vào mục chủ-only thấy thông báo. Thuộc tính `active` cũ vẫn nhận nhưng không còn tác dụng (tài khoản bị khóa không có phiên).

**Chưa kiểm:** ảnh chụp và kiểm tra trực quan hai không gian bằng `npm run ui:report` đang cập nhật theo kế hoạch 003; xem [development](../development.md#ket-qua-tai-khoan-thanh-vien).

### Khung theo vai trò

- **Khung làm việc theo vai trò:** mỗi vai trò có điều hướng phụ kèm biểu tượng, huy hiệu số việc chờ xử lý. Thành viên, nhà vườn và người giao hàng có thêm nhóm `Cá nhân`; Ban quản lý dùng hộp thư, chuông và menu tài khoản trên đầu trang.
  - Thành viên (không gian Mua hàng; trước gọi là "Khách mua"): Tổng quan, Đơn mua lẻ, Yêu cầu báo giá, Đơn sỉ, Vé tham quan, Khiếu nại. Mở Giỏ hàng từ biểu tượng túi mua hàng trên header.
  - Chủ nhà vườn (không gian Kênh nhà vườn): _Bán hàng_ (Sản phẩm, Báo giá, Phần việc kèm tab Giao hàng, Đơn lẻ), _Vườn_ (Hồ sơ vườn, Lô và nhật ký, Tham quan), _Tiền_ (Ví, Thống kê), _Phản hồi_ (Đánh giá, Khiếu nại). Nhân viên vườn không có Hồ sơ vườn và nhóm Tiền.
  - BQL: 9 mục phẳng, xem [Khu Ban quản lý](#khu-ban-quan-ly).
- **Trên điện thoại và máy tính bảng hẹp** (dưới 1.000 px), điều hướng là thanh tab cố định ở đáy màn hình (`bottomBar`, tôn trọng `env(safe-area-inset-bottom)`) gồm 4 mục chính theo vai trò và nút **Thêm** mở bảng đáy liệt kê toàn bộ các mục còn lại (vai trò chỉ có tối đa 4 mục như người giao hàng hoặc nhà vườn chờ duyệt hiện thẳng không cần nút Thêm). Ô tìm nhanh thu thành nút biểu tượng kính lúp cạnh hộp thư.
- **Đầu trang và breadcrumb:** trang cấp 1 (tổng quan và danh sách chính trong thanh điều hướng) chỉ hiển thị `<h1>`, không lặp breadcrumb hay nút "Xem trang công khai" (đã chuyển vào menu tài khoản). Breadcrumb chỉ hiện từ cấp 2 (trang chi tiết, trang tạo mới), kết hợp đường quay lại ngay trên tiêu đề.
- **Dải chào theo vai trò (`RoleBanner`):** chỉ còn ở tổng quan khách mua và nhà vườn (`/khach-hang`, `/quan-ly`), rút gọn một dòng trên máy tính, hai dòng trên điện thoại. Ban quản lý thay bằng dòng thứ, ngày và âm lịch dưới H1.
- **Thanh bên trên máy tính:** thẻ ngữ cảnh tối đa hai dòng (không gian/vườn và vai trò, không lặp tên người dùng hay vai trò kép; Ban quản lý chỉ có một dòng vai trò, không có dấu `BQL`). Các nhóm điều hướng có nút thu gọn/mở rộng lưu vào `localStorage` (`vbloom.ws.sidebar-groups`, nhóm chứa trang đang mở luôn mở), vùng cuộn có lớp mờ chân trang khi còn mục phía dưới để chủ vườn và quản trị hệ thống dễ cuộn tới mục cuối (`Tài khoản`). Huy hiệu dùng một kiểu thống nhất (màu nhấn thương hiệu `--lamp`, màu đỏ `--son` chỉ cho cảnh báo cần xử lý ngay như đơn trễ hạn).
- **Trang chi tiết** có một đường quay lại ngay trên tiêu đề (ví dụ “Danh sách lô”). Thao tác hủy, xóa hoặc gỡ nằm trong **Thao tác khác**. Khi bấm, hộp thoại nêu hệ quả, hỏi lý do nếu cần rồi mới gửi; bấm “Quay lại” không gửi gì và giữ lý do đã gõ. Quy tắc đầy đủ ở [§6.11](../frontend-redesign.md).
- **Chuông trên header** cho xem 5 thông báo mới nhất và đánh dấu đã đọc. Khách mua thấy giỏ hàng và chuông ngay trên điện thoại. Ban quản lý và người giao hàng có header gọn, mở trang công khai bằng “Xem trang công khai” trong menu tài khoản.
- **Tổng quan và thẻ đếm (`OverviewTileRow`):** ẩn các thẻ đếm bằng `0` (hoặc gộp thành một dải gọn “Mọi thứ đã xong” khi toàn bộ thẻ đếm đều bằng `0`) và hiển thị khung xương (`Skeleton`) trong lúc tải.
  - Khách mua dùng [tổng quan mua hàng](../../apps/web/src/features/workspace/buyer-dashboard.tsx) tại `/khach-hang`. Số lượng `Cần bạn xử lý` và `Đơn sỉ trễ hạn` đồng bộ với huy hiệu thanh bên bằng cách dùng chung cache `buyerTurnQueryOptions` và `buyerLateOrdersQueryOptions` (không phát sinh thêm request). Thẻ `Chi tiêu tháng này` chỉ hiện dòng `Tổng đã chi` khi hai giá trị khác nhau. Bảng `Đơn gần đây` gồm cả đơn lẻ lẫn đơn sỉ, toàn hàng bấm được kèm mũi tên điều hướng và gom màu trạng thái về 4 nhóm (`success`, `info`, `warn`, `danger`/`neutral`).
  - Nhà vườn ([artisan-todo.tsx](../../apps/web/src/features/workspace/artisan-todo.tsx), [overview.tsx](../../apps/web/src/features/workspace/overview.tsx)): `Chờ chào giá`, `Cần giao`, `Đề nghị chờ`, `Lô nháp`; trạng thái mở/đóng đón khách chỉ hiện một lần trên thẻ hồ sơ vườn. Thẻ `Lô hoa đang theo dõi` dùng nền trắng thống nhất và tối đa một nút phụ `Ghi mốc` mỗi thẻ.
  - BQL: bảng việc theo nhóm, xem [Khu Ban quản lý](#khu-ban-quan-ly).
- **Bộ lọc tự áp dụng:** đổi ô chọn hoặc checkbox cập nhật URL ngay; ô tìm kiếm trễ `300 ms`; các tiêu chí đang bật hiện thành chip có nút bỏ từng mục và `Xóa bộ lọc`.

<a id="khu-ban-quan-ly"></a>

## Khu Ban quản lý: menu 9 mục và Tổng quan (22/12/2026)

**Trạng thái: đã triển khai.** Đã chạy lint, typecheck và unit test của `apps/web`; E2E và `ui:report` cho đợt này chưa chạy trong lúc viết.

Mọi vai trò BQL (`admin`, `super_admin`, `moderator`, `coordinator`, `finance_admin`) đăng nhập vào `/quan-tri`. Menu gom các trang cùng việc; địa chỉ cũ giữ nguyên nên liên kết đã lưu vẫn mở được.

| Mục           | Trang trong mục (tab)                                                                                                                         | Vai trò ngoài quản trị thấy                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Tổng quan     | Tổng quan `/quan-tri`, Số liệu `/quan-tri/thong-ke`                                                                                           | mọi vai trò BQL                                                           |
| Nhà vườn      | `/quan-tri/duyet-nha-vuon`                                                                                                                    | kiểm duyệt                                                                |
| Điều phối     | `/quan-tri/dieu-phoi`                                                                                                                         | điều phối                                                                 |
| Đơn hàng      | Đơn sỉ `/quan-tri/don-hang`, Đơn bán lẻ `/quan-tri/don-ban-le`, Giao hàng `/giao-hang`                                                        | điều phối; tài chính (không có Giao hàng)                                 |
| Khiếu nại     | Đơn sỉ `/quan-tri/phan-anh`, Bán lẻ `/khieu-nai/ban-le`, Vé tham quan `/quan-tri/ve-tham-quan`, Phản ánh của khách `/quan-tri/phan-anh-khach` | điều phối (không có Phản ánh của khách); tài chính (chỉ Đơn sỉ và Bán lẻ) |
| Tài chính     | `/quan-tri/tai-chinh`                                                                                                                         | tài chính                                                                 |
| Nội dung      | Tin `/quan-tri/tin`, Bảng giá sỉ `/quan-tri/gia-hoa`, Đánh giá `/quan-tri/danh-gia`                                                           | kiểm duyệt                                                                |
| Danh mục làng | Loại hoa `/quan-tri/loai-hoa`, Điểm chung `/quan-tri/diem-chung`, Lô hoa `/quan-tri/lo`                                                       | kiểm duyệt                                                                |
| Tài khoản     | `/quan-tri/tai-khoan`                                                                                                                         | không                                                                     |

- **Mô hình:** [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) khai mỗi mục một danh sách trang kèm vai trò; `roleLinks` lọc theo vai trò và bỏ mục không còn trang nào. Menu, breadcrumb, thanh tab điện thoại, tìm nhanh và tải trước mã trang đều đọc từ đây. Ẩn mục chỉ là giao diện; API vẫn tự kiểm tra quyền.
- **Tab của mục** do khung [layout.tsx](../../apps/web/src/features/workspace/layout.tsx) vẽ một lần: liên kết thật trong `nav`, `aria-current="page"` ở trang đang mở, chỉ hiện ở trang cấp 1 khi mục có từ hai trang. Tiêu đề H1 của các trang này lấy theo nhãn tab (khiếu nại ghi rõ “đơn sỉ” hoặc “bán lẻ”). Mục trên menu vẫn được đánh dấu ở trang con và trang chi tiết; huy hiệu của mục là tổng huy hiệu các trang con.
- **Tổng quan** ([admin-overview.tsx](../../apps/web/src/features/workspace/admin-overview.tsx)) và huy hiệu dùng chung một truy vấn `GET /api/admin/work` ([work-items.ts](../../apps/web/src/features/workspace/work-items.ts), hợp đồng ở [orders.md](orders.md)).
  - Đầu trang: thứ, ngày dương lịch và âm lịch ([admin-date-line.ts](../../apps/web/src/features/workspace/admin-date-line.ts)), chọn kỳ 7, 30, 90 ngày (lưu ở URL `?ky=`), nút “Xem số liệu”.
  - Vai trò được xem tài chính (`admin`, `super_admin`, `finance_admin`): doanh số kỳ kèm thay đổi so với kỳ trước, biểu đồ cột chồng theo kênh và bốn số (đơn hàng, vé, đang ký quỹ, nhà vườn hoạt động); cạnh danh sách việc là năm nhà vườn bán chạy. Vai trò khác: một hàng bốn số không có tiền. Dữ liệu từ `GET /api/admin/analytics?period=…` ([analytics.md](analytics.md)).
  - “Việc cần xử lý” ([admin-work-list.tsx](../../apps/web/src/features/workspace/admin-work-list.tsx)) là một danh sách cho mọi nhóm, việc trễ hạn đứng trước, cả dòng là liên kết. Chip lọc theo mục (Đơn trễ hạn, Điều phối, Hồ sơ vườn, Khiếu nại, Tài chính). Mỗi nhóm hiện tối đa 5 việc; “Xem tất cả (n)” hiện dưới “Tất cả” cho nhóm bị cắt và luôn hiện khi đã chọn chip của nhóm.
  - Lỗi tải hiện nút Thử lại và ẩn huy hiệu; không còn việc thì báo “Mọi việc đã xong.”. Bản đồ làng nằm ở cột phải trang Điểm chung.
- **Ví dụ đầu cuối:** điều phối viên đăng nhập, thấy nhóm “Đơn trễ hạn” ở đầu; bấm một dòng mở `/quan-tri/don-hang/:id`, menu “Đơn hàng” sáng, breadcrumb là Tổng quan / Đơn hàng / Đơn sỉ / tên đơn.
- **Danh sách đơn:** Đơn sỉ có ô tìm (`?tim=`, gửi `q` tới `/api/orders`: mã, tên đơn, người mua). Đơn bán lẻ là trang chỉ xem, lọc trạng thái và tìm theo mã, nhà vườn, người mua qua `GET /api/admin/retail-orders`.
- **Điều phối:** nút chọn Cần xử lý / Chờ khách duyệt (`?cho-duyet=1`) / Tất cả (`?tat-ca=1`).
- **Khiếu nại:** khiếu nại đơn sỉ dùng nhãn trạng thái màu và chi tiết có đường quay lại. Liên kết cũ `/quan-tri/phan-anh?trang-thai=…` chuyển sang `/quan-tri/phan-anh-khach`.

<a id="chuan-ban-dieu-hanh"></a>

## Chuẩn hình thức: Bàn điều hành

**Trạng thái: đã triển khai** cho khu Ban quản lý (22/12/2026), Kênh nhà vườn, khu mua hàng và người giao (23/12/2026). Trang công khai giữ hình thức riêng. Khung làm việc và header gắn `data-console` bằng `board`, `farm`, `buyer` hoặc `shipper` (`consoleTone` trong [navigation.ts](../../apps/web/src/features/workspace/navigation.ts)); CSS chọn theo `[data-console]` nên hai khu dùng một bộ quy tắc, nhà vườn chỉ thêm nét vàng ở mục đang mở và ảnh vườn thật. token ở [console.css](../../apps/web/src/console.css), phần riêng của thành phần dùng chung nằm cuối mỗi CSS Module dưới dấu đó. Trang BQL mới phải dùng lại thành phần chung, không tự đặt kiểu riêng.

| Token                       | Giá trị                                                 |
| --------------------------- | ------------------------------------------------------- |
| Nền trang, khung            | `#f7f7f9`, `#fff`                                       |
| Viền khung, viền ô nhập     | `#e8e6ec`, `#d3cfda`                                    |
| Chữ, chữ phụ, chữ mờ        | `#1f1a29`, `#5d5769`, `#686273`                         |
| Màu thương hiệu, thanh bên  | `#4b3480`, `#221a38`                                    |
| Kênh bán (luôn đúng thứ tự) | Đơn sỉ `#6246a8`, Bán lẻ `#c98316`, Tham quan `#1f8f6b` |
| Bo góc                      | khung 10 px, ô nhập và nút 6 px, nhãn trạng thái 5 px   |
| Chiều cao ô nhập, nút       | 36 px; 44 px dưới 1.000 px hoặc thiết bị chạm           |
| Thanh bên, header           | 232 px (thu gọn 72 px), 56 px                           |

- Chữ Be Vietnam Pro cho mọi nội dung, Fraunces chỉ ở logo. H1 24/32, H2 khung 16/24, thân và bảng 14/20, chữ phụ 13; chữ số đều cột. Chỉ dùng độ đậm 400 và 600.
- Không lồng khung trong khung, không đổ bóng khung. Bảng chạy sát mép khung; thanh lọc là hàng đầu của khung. Tiêu đề danh sách trùng H1 gắn `data-list-title` để chỉ còn cho trình đọc màn hình.
- Số liệu chính cỡ lớn (doanh số 36 px), có so sánh kỳ trước; kỳ trước bằng 0 ghi “Kỳ trước chưa có doanh số”. Có chuỗi thời gian thì vẽ biểu đồ bằng [thành phần chung](../../apps/web/src/features/analytics/charts/revenue-chart.tsx).
- Bảng có phân trang dùng một chân chung: kẻ trên, số trang bên trái, “Trang trước/Trang sau” bên phải. “Xóa bộ lọc” đứng ngay sau ô lọc cuối; không hiện chip chỉ lặp lại một ô chọn đang hiện.
- Dữ kiện nhãn/giá trị dùng lưới cột tối thiểu 200 px (email, địa chỉ và ghi chú chiếm hai cột). Khoảng cách giữa các khung là 16 px, 20 px trên máy tính. Trong hàng danh sách, hai dữ kiện đi thành hai cột hoặc hai dòng, không nối bằng dấu “·”.
- Chân biểu mẫu (tổng và nút lưu) nằm trong luồng, không dính đè lên ô nhập. Phương án cung ứng xếp mỗi nhà vườn một hàng. Trục tiền của biểu đồ dùng vạch tròn (bước 1, 2, 5).
- Điểm chung của làng là một bảng; “Sửa”, “Ẩn khỏi bản đồ”, “Xóa điểm” nằm trong menu “…” của dòng, khi thêm hoặc sửa chỉ còn biểu mẫu hai cột (thông tin và ảnh bên trái, vị trí trên bản đồ bên phải), danh sách và bản đồ làng tạm ẩn; lúc xem, bản đồ làng nằm ở cột phải của danh sách. Tọa độ chỉ có trong biểu mẫu.
- Bộ lọc giữ tên cho trình đọc màn hình; nhãn được ẩn khi chữ gợi ý hoặc lựa chọn đang chọn đã nói đủ.
- Nhãn trạng thái nền màu nhạt, không viền, luôn kèm chữ. Không liên kết nào gạch chân, kể cả khi trỏ hoặc focus: trỏ vào đổi màu (`--link-hover`) hoặc nền; liên kết trong câu nhận ra bằng màu thương hiệu và chữ đậm.
- Không dải lời chào, không nhãn viết hoa toàn bộ, không biểu tượng tròn cho từng con số; xác nhận của BQL là nhãn chữ, không phải con triện.

### Kênh nhà vườn

- **Tổng quan** ([farm-overview.tsx](../../apps/web/src/features/workspace/farm-overview.tsx)): tiêu đề và ngày; một khung doanh số đã tất toán theo ngày (biểu đồ Recharts dùng chung, 7/30/90 ngày) kèm số dư khả dụng và bốn số việc chờ; một danh sách “Việc cần làm” lọc theo nhóm; khung vườn với ảnh, giờ mở cửa và thao tác đón khách. API nhà vườn chưa có kỳ trước nên không so sánh. Nhân viên vườn không thấy doanh số.
- **Thanh bên** không cần cuộn ở 1440 × 900: “Giao hàng” là tab của “Phần việc”; Hộp thư và Thông báo chỉ ở đầu trang. `/giao-hang` giữ ngữ cảnh nhà vườn (header, thanh bên) khi thành viên có vườn đang hoạt động, kể cả sau khi tải lại (`inFarmChannel`).
- **Danh sách** phần việc, yêu cầu báo giá, đơn lẻ, lô và sản phẩm là bảng; điện thoại là thẻ dòng.
- **Ví**: bảng dài hiện 10 dòng và nút “Xem thêm”. **Đánh giá**: lọc Tất cả / Chưa trả lời / Đã trả lời, ô phản hồi chỉ mở khi bấm “Trả lời”.
- **Lô hoa** mở ở danh sách; bảng giai đoạn nằm ở `?xem=bang`, mỗi cột hiện 5 lô rồi “Xem thêm”.
- **Trang cá nhân** (`/tai-khoan`, `/hop-thu`, `/thong-bao`) giữ ngữ cảnh nhà vườn nếu vừa đi từ Kênh nhà vườn sang (nhớ trong phiên trình duyệt).
- **Hai ngày giao**: “Hạn cam kết” là ngày nhà vườn hứa trong chào giá; “Khách cần” là hạn của đơn.
- **Hồ sơ vườn** đã duyệt chia mục theo `?muc=` (liên kết `#ngan-hang` cũ vẫn mở đúng mục). Mục đã mở được giữ nguyên nên đổi mục không mất chữ đang nhập; rời trang khi chưa lưu vẫn phải xác nhận.

### Khu mua hàng và người giao

- Cùng khung, bảng, thanh lọc và nhãn như Ban quản lý, chỉ dùng màu tím thương hiệu. Bốn số việc ở Tổng quan và Yêu cầu báo giá là một dải trong một khung; dải chào có ảnh đã gỡ, ngày ghi dưới tiêu đề.
- Việc cần làm: hạn ở cột giữa, nút luôn ở cột phải. Yêu cầu báo giá, đơn sỉ và đơn mua lẻ đều là `DataTable`, điện thoại là thẻ dòng.
- Tự chia đơn dùng dạng “mỗi nhà vườn một hàng” của màn Điều phối. Trang vé tham quan là một khung trắng duy nhất, thông tin và mã QR đặt cạnh nhau (điện thoại: mã QR lên trước). Công tắc chuyển chế độ xem (bảng giai đoạn, bản đồ) dùng `Segmented`; vạch "Đến lượt bạn" chỉ nằm ở mép dòng.
- Chip bộ lọc vẫn hiện ở khu mua hàng để bỏ lọc nhanh.

## Bố cục trang (23/12/2026)

- Khu làm việc dùng hết bề ngang, lề 32 px, tối đa 1.760 px rồi căn giữa.
- Trang chi tiết dùng `DetailLayout` ([detail-layout.tsx](../../apps/web/src/features/workspace/detail-layout.tsx)): cột chính và cột phải 340–380 px từ 960 px bề ngang nội dung; điện thoại đưa trạng thái lên trước. Trang tạo, sửa dùng `FormLayout`.
- Có đường dẫn thì máy tính ẩn liên kết quay lại; điện thoại giữ liên kết quay lại.
- `ActionMenu`: mỗi mục một hàng 44 px có biểu tượng, mục nguy hiểm ở cuối sau đường kẻ, chọn xong tự đóng. Mục không phải `Command` dùng `MenuItem`.
- Thêm hoặc sửa nhanh từ danh sách mở trong `Drawer` hoặc hộp thoại, không đẩy danh sách.
- Tiến trình yêu cầu báo giá là dải ngang đầu trang; thanh toán và chứng từ của đơn nằm ở cột chính. Cột phải chỉ giữ trạng thái, thao tác và thông tin liên hệ.
- Khung hẹp dưới 420 px: `FactList` thành hàng nhãn trái, giá trị phải; tiến trình xếp dọc, chỉ bước hiện tại có dòng phụ.
- Thanh lưu của `FormLayout` đứng trên thanh điều hướng đáy (`--bottom-bar-h`); màn thấp hơn 500 px thì nằm cuối biểu mẫu.
- Tổng quan điều phối và kiểm duyệt đặt bản đồ làng bên phải danh sách việc.
- Tổng quan mua hàng của tài khoản chưa có gì: ba lối bắt đầu (mua lẻ, đặt sỉ theo báo giá, tham quan vườn) và khối "Hoa đang mùa" lấy từ `GET /api/home` (không gồm cây giống); API lỗi hoặc không có hoa thì ẩn khối. API này chỉ được gọi ở trạng thái đó.

## Luồng hoạt động đầu cuối

1. Khi người dùng mở một trang trong không gian, [layout.tsx](../../apps/web/src/features/workspace/layout.tsx) nạp cấu hình điều hướng từ [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) theo vai trò và trạng thái tài khoản.
2. Huy hiệu số lượng, thẻ tóm tắt tổng quan và bảng việc cần xử lý được tập trung tại [work-items.ts](../../apps/web/src/features/workspace/work-items.ts) qua các `queryOptions` dùng chung có kiểu gắn `userId` (`['overview', userId, ...]`) và tái sử dụng `GET /api/notifications`, `GET /api/my/work`, `GET /api/quotation-requests?turn=1&pageSize=1`, `GET /api/orders?late=1&pageSize=1`, `GET /api/admin/artisans?status=pending&pageSize=1`, `GET /api/admin/quotation-requests?coordination=1&pageSize=1`, `GET /api/admin/complaints?status=open&pageSize=1` qua React Query; không tạo bộ đếm lặp định kỳ trên client.
3. Khi người dùng thay đổi bộ lọc, [ListFilters](../../apps/web/src/features/workspace/data.tsx) cập nhật tham số URL tiếng Việt (`tim`, `trang-thai`, `den-luot`, `tre-han`, `tat-ca`, `vai-tro`, `chuyen-muc`); `useWorkspaceQuery` gọi API tương ứng và khóa/mở giao diện theo từng thao tác qua `QueryContent`. Mọi thao tác ghi qua `useWrite` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)) gọi `invalidateWorkspaceQueries(client)` để làm mới đồng thời danh sách (`workspace`), huy hiệu/tổng quan (`overview`) và thông báo (`notifications`).

## Frontend

Từ 1.000 px, header chung ([chrome.tsx](../../apps/web/src/components/chrome.tsx)) có ô tìm nhanh mục ([command-search.tsx](../../apps/web/src/features/workspace/command-search.tsx)) và nút hộp thư cạnh chuông. Thanh bên kéo dài từ chân đầu trang đến đáy màn hình và cuộn riêng khi có nhiều mục. Bấm nút cạnh tên để thu gọn, mở một trang khác rồi mở rộng lại. Trình duyệt chỉ lưu tùy chọn thu gọn. Các mục và số việc vẫn phụ thuộc phiên đăng nhập. Khi phóng to làm chiều rộng đầu trang còn 960 px trở xuống, tìm nhanh thu về nút kính lúp. Ở bố cục di động, hộp thư nằm trên header, còn nút kính lúp tìm nhanh mục nằm ở cuối hàng tiêu đề trang; không còn hàng công cụ riêng.

Từ 1.200 px, nếu có dữ liệu tương ứng, [tổng quan khách mua](../../apps/web/src/features/workspace/buyer-dashboard.tsx) đặt vé kế tiếp cạnh danh sách việc và giao hàng. Tổng quan vườn đặt thẻ hồ sơ cạnh việc cần làm. Khi không có vé hoặc hồ sơ, danh sách việc dùng toàn chiều rộng. [Kiểm thử trải nghiệm](../../tests/e2e/experience.spec.ts) kiểm tra cách thu gọn, chuyển trang và truy cập cài đặt.

[Khung làm việc](../../apps/web/src/features/workspace/layout.tsx) gom điều hướng và công cụ tìm nhanh theo quyền. Số trên nút chuyển mục đếm các mục khác có việc. Khách mua thấy việc cần làm trước tiến trình đơn gần nhất. Vườn thấy việc giao hàng trước thẻ hồ sơ, nhân viên có lối tắt soát vé, ghi nhật ký và chuẩn bị đơn. Ban quản lý thấy các mục trễ hạn trước trong danh sách việc. Không đổi phân quyền. Trên điện thoại, bấm dòng bước hiện tại của [thanh tiến trình](../../apps/web/src/components/stepper.tsx) để mở toàn bộ các bước.

### Màn hình và thành phần chính

- [chrome.tsx](../../apps/web/src/components/chrome.tsx): `SiteFooter` có hai chế độ `full` (công khai) và `slim` (khu làm việc). Các trang xác thực và bản đồ toàn màn hình bỏ chân trang.
- [layout.tsx](../../apps/web/src/features/workspace/layout.tsx) & [workspace.module.css](../../apps/web/src/features/workspace/workspace.module.css): thang chữ §6.11, một ô đường quay lại (`back`), thanh bên tối trên máy tính (`--ws-sidebar-bg` từ TK-54/TK-15, `position: sticky` theo `--header-h`) kèm thẻ ngữ cảnh vai trò, nền vàng cho mục đang chọn (khu Ban quản lý dùng [Bàn điều hành](#chuan-ban-dieu-hanh)). Dưới 1.000 px ([media-query.ts](../../apps/web/src/lib/media-query.ts)), `WorkspaceNav` đổi sang nút chuyển mục và bảng `popover`. `currentLink` trong [navigation.ts](../../apps/web/src/features/workspace/navigation.ts) chọn mục khớp tiền tố dài nhất. Trên [overview.tsx](../../apps/web/src/features/workspace/overview.tsx), đầu trang chủ nhà vườn hiển thị dải chào với ảnh nền theo mùa (`ws-artisan`, rơi về `dawn-mist` khi chưa gộp 1B).
- **Khung dựng một lần khi chuyển mục (20/12/2026).** Trước đây mỗi trang tự bọc `<Workspace>` nên mỗi lần bấm mục trên thanh bên, cả thanh bên bị gỡ rồi dựng lại: thẻ ngữ cảnh chạy lại hiệu ứng xuất hiện (`@starting-style`), ảnh vườn tải lại, danh sách mục mất vị trí cuộn, trông như một phần thanh bên đang tải. Nay [app.tsx](../../apps/web/src/app.tsx) gom mọi route khớp `isWorkspacePath` ([workspace-path.ts](../../apps/web/src/lib/workspace-path.ts), dùng chung với header) dưới một route khung không đường dẫn `WorkspaceShell` trong [layout.tsx](../../apps/web/src/features/workspace/layout.tsx). Khung giữ nền, lưới và `WorkspaceNav`; `<Workspace>` của từng trang chỉ vẽ breadcrumb, tiêu đề và nội dung trong một hộp `display: contents` (`.page`), nên lưới CSS giữ nguyên như cũ. Trang khu làm việc mở ngoài route khung vẫn tự có khung đầy đủ (dự phòng qua `ShellContext`).
  - **Chỉ phần cần vẽ mới hiện trạng thái tải.** Khi mã trang kế tiếp còn tải lâu hơn 160 ms (`useDelayedFlag`), khung thay riêng vùng nội dung bằng `Loading` “Đang mở trang…”; thanh bên (máy tính) và thanh tab dưới (điện thoại) vẫn dùng được, mục vừa bấm sáng ngay nhờ lớp `pending` của `NavLink`. Sau đó dữ liệu của trang tải theo từng khối qua `QueryContent` như trước. Lúc phiên còn đang tải ở lần mở đầu, khung giữ chỗ thanh bên đúng bề rộng (`NavPlaceholder`) để nội dung không bị đẩy ngang.
  - **Tải trước mã trang.** Lúc trình duyệt rảnh, thanh bên tải trước mã của các mục nó liệt kê ([route-preload.ts](../../apps/web/src/lib/route-preload.ts)); nên phần lớn lần bấm mục mở trang trong khoảng 10–110 ms (đo trên máy dev), không chờ mạng cho phần mã.
  - Kiểm tra: Playwright trên dev server (tài khoản chủ vườn mẫu) bấm 10 mục thanh bên liên tiếp và xác nhận vẫn đúng một phần tử thanh bên, không bị dựng lại; khi làm chậm mã trang đích 2,5 s, ở 1.440 px và 390 px chỉ vùng nội dung có `role="status"`, thanh bên/thanh tab giữ nguyên. Ở lần tải đầu `/don-hang`, thanh bên đã có khi tiêu đề trang xuất hiện. [workspace-path.test.ts](../../apps/web/src/lib/workspace-path.test.ts) kiểm quy tắc đường dẫn.
- Thành phần dùng chung (bảng đầy đủ ở [§6.11](../frontend-redesign.md)): [data-table.tsx](../../apps/web/src/features/workspace/data-table.tsx), [page-status.tsx](../../apps/web/src/features/workspace/page-status.tsx), [action-menu.tsx](../../apps/web/src/features/workspace/action-menu.tsx), [disclosure.tsx](../../apps/web/src/components/disclosure.tsx), [empty-state.tsx](../../apps/web/src/components/empty-state.tsx), [quantity-stepper.tsx](../../apps/web/src/components/quantity-stepper.tsx), cùng bộ thành phần nền móng mới (`StatCard`, `Stepper`, `Ticket`, `Timeline`, `Drawer`/`BottomSheet`). `PageStatusHeader`, `DataTable` và `QuantityStepper` dùng trong các luồng mua hàng và tài chính. Xem phạm vi áp dụng theo màn hình trong [rà soát UI/UX](../ui-ux-review.md).
- Chân trang gọn dùng cùng nội dung nhận diện ở các môi trường và không gọi `/api/health/meta`. Tiền tố “Minh họa ·” cũ trong tiêu đề seed được bỏ khỏi tiêu đề trang và thẻ `<title>`.
- `Command` ([forms.tsx](../../apps/web/src/features/workspace/forms.tsx)): với `danger` kèm `confirm`, ngoài trang chỉ có nút mở; lý do nằm trong `ConfirmDialog`, gắn vào `document.body` bằng portal; nút xác nhận gọi `requestSubmit()` nên trình duyệt kiểm tra trường bắt buộc trước khi gọi API. Với `confirm` không phá hủy, biểu mẫu nằm tại chỗ và hộp thoại chỉ xác nhận hệ quả sau khi biểu mẫu hợp lệ. Với thao tác phá hủy, hộp thoại chỉ đóng khi API thành công; lỗi hiện ngay trong hộp thoại. Nút trong `ActionMenu` đóng popover và đưa tiêu điểm về nút “Thao tác khác” trước khi mở hộp thoại, nên khi hộp thoại đóng, tiêu điểm trở về đúng nút. Bảng chọn neo theo nút ở màn rộng; dưới 480 px nó hiện thành tấm cố định sát đáy khung nhìn, và nhãn dài tự xuống dòng. Lý do: bảng rộng 14rem neo vào nút ba chấm sẽ tràn mép ở mọi phương án lật. Nếu nút nằm sát mép dưới (thẻ dòng cao hơn khi có cột “Nhà vườn” ở danh sách tài khoản), Chromium giữ vị trí mặc định ngoài màn hình nên không bấm được. Lời báo thành công của thao tác phá hủy do `Workspace` giữ ([announce-context.ts](../../apps/web/src/features/workspace/announce-context.ts)), hiện ở đầu nội dung trang, nên vẫn còn khi nút hay cả menu biến mất sau thao tác. Lời báo gắn với đúng mục lịch sử (đổi bản ghi hay bộ lọc là mất); thao tác chuyển trang, như xóa sản phẩm hoặc lô nháp, gửi lời báo qua `state` của lần chuyển để trang đích hiện.
- [ui.tsx](../../apps/web/src/components/ui.tsx) & [ui.module.css](../../apps/web/src/components/ui.module.css):
  - `Notice`: `success` / `info` / `warning` / `error`, kèm biểu tượng và `role="status"` hoặc `role="alert"`.
  - `StatusPill`: bảng màu cố định cho mọi trạng thái, hỗ trợ `tone` tùy chọn khi bảng cần gom nhóm màu.
  - `ListRow`: toàn hàng là liên kết (`.rowLink::after`) không gạch chân, trạng thái hover và `:focus-visible`, vạch trái màu cho `accent="turn"` và `accent="late"`, hỗ trợ `heading="h2" | "h3"`; `.rowNote` và `.rowAction` đặt `z-index: 1` để nút/form bên trong bấm trực tiếp được.
  - `Button`: hỗ trợ `busy` (`aria-busy="true"`, biểu tượng xoay, `cursor: progress`), trạng thái `disabled` mờ nhẹ (`opacity: 0.45`) và `disabledReason?: string` hiển thị lý do ngay dưới nút kèm `aria-describedby` khi nút đang tắt.
  - `Skeleton`, `SkeletonText`, `SkeletonCard`, `SkeletonTable`: khung tải xương có hiệu ứng shimmer nhẹ (tắt khi bật `prefers-reduced-motion`), dùng cho `DataTable` và các trang tổng quan (`QueryContent` nhận prop `skeleton`).
  - `Empty`: hỗ trợ `illustration` (`InkIllustration`), `compact` cho trạng thái rỗng bên trong panel và `action?: { label; to }` cho một hành động gợi ý.
- **Thông báo kết quả thao tác (`notify`):** các thao tác thành công trong khu làm việc (`AnnounceContext`, `location.state.notice`, `Command`, `MediaEditor`, nút bật/tắt đón khách tại tổng quan nhà vườn) hiển thị qua toast dùng chung [notify.tsx](../../apps/web/src/lib/notify.tsx) thay cho dòng thông báo tĩnh trong trang.
- [style.css](../../apps/web/src/style.css) & [controls.module.css](../../apps/web/src/components/controls.module.css): token `--tone-*`, `--disabled-*`, `--focus-ring`, vòng focus `:focus-visible` và viền lỗi `:is(:user-invalid, [aria-invalid='true'])`.

### Dữ liệu và tương tác

`useSyncedState` trong [data.tsx](../../apps/web/src/features/workspace/data.tsx) giữ state cục bộ đồng bộ hai chiều với tham số URL (cập nhật ngay khi người dùng chọn và tự đặt lại khi nhấn chip hoặc `Xóa bộ lọc`), tránh lỗi kiểm soát form của React 19 khi URL chuyển đổi qua React Router. Nút chip dùng văn bản ẩn thị giác (`.srOnly`) thay cho `aria-label` để giữ đúng tên nút cho trình đọc màn hình mà không trùng bộ chọn nhãn ô nhập `Trạng thái`.

## Backend

Không thay đổi luồng nghiệp vụ; [orders.controller.ts](../../apps/api/src/modules/orders/orders.controller.ts), [orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts) và [complaints.service.ts](../../apps/api/src/modules/orders/complaints.service.ts) chỉ bổ sung tham số truy vấn `pageSize` (1–100) cho `GET /api/orders` và `GET /api/admin/complaints` để truy vấn đếm thẻ tổng quan lấy tổng qua `total` mà không tải dư bản ghi. Mọi kiểm tra vai trò, chủ sở hữu và phân trang ở máy chủ giữ nguyên.

## Cách kiểm tra và kết quả

Đã kiểm tra bố cục bằng `npm run ui:report` trên dữ liệu minh họa E2E ở 1.440 × 900 và 390 × 844 px. Báo cáo cục bộ ghi nhận 100 màn hình, không có trang tràn ngang. Bản đồ trong báo cáo dùng ô nền thay thế. [Kiểm thử vòng 10](../../tests/e2e/round10.spec.ts) kiểm tra thêm trang tài khoản ở mức phóng to 200%, gồm khoảng cách giữa logo và nút tìm nhanh. Số màn hình có thể thay đổi theo các bản ghi mẫu có sẵn.

- E2E: [round10.spec.ts](../../tests/e2e/round10.spec.ts) (390 và 1.440 px) kiểm điều hướng đủ mục `Thông báo`/`Tài khoản` của khách mua, 9 mục BQL vừa màn hình 1366 × 768, side nav sticky desktop, thẻ đếm của khách mua, bảng việc BQL, chip lọc và `Xóa bộ lọc`, không lặp tin nhà vườn, bàn phím, `:focus-visible`, `prefers-reduced-motion` và phóng to 200% không tràn ngang; toàn bộ [round9.spec.ts](../../tests/e2e/round9.spec.ts), [workspaces.spec.ts](../../tests/e2e/workspaces.spec.ts), [tec-03.spec.ts](../../tests/e2e/tec-03.spec.ts) kiểm hồi quy các danh sách và bộ lọc.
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

- **Khung làm việc chung ([layout.tsx](../../apps/web/src/features/workspace/layout.tsx), [command-search.tsx](../../apps/web/src/features/workspace/command-search.tsx)):** Thanh bên dùng nền tối kèm thẻ ngữ cảnh theo vai trò (với nhà vườn hiển thị ảnh/trạng thái vườn từ `artisanWorkQueryOptions`). Thanh đầu trang gồm breadcrumb, ô tìm kiếm nhanh `CommandSearch` (`⌘K`/`Ctrl+K`), chuông thông báo và liên kết hộp thư. Dải chào `RoleBanner` đã gỡ ngày 23/12/2026; các trang tổng quan ghi ngày dương/âm lịch ở dòng phụ dưới tiêu đề.
- **Chuyển đổi âm lịch TK-14 ([lunar.ts](../../apps/web/src/lib/lunar.ts)):** Cung cấp hàm quy đổi ngày dương lịch sang ngày/tháng/năm âm lịch Việt Nam (`UTC+7`, hỗ trợ tháng nhuận) và tính các dịp hoa/lễ sắp tới cho `RoleBanner` cùng `ArtisanLunarCalendar`, kiểm chứng bởi [lunar.test.ts](../../apps/web/src/lib/lunar.test.ts) (6/6 test pass đối chiếu bảng ngày Tết, Rằm và năm nhuận).
- **Tổng quan nhà vườn, khách mua và Ban quản lý ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx), [buyer-dashboard.tsx](../../apps/web/src/features/workspace/buyer-dashboard.tsx), [admin-overview.tsx](../../apps/web/src/features/workspace/admin-overview.tsx), [bql-village-map.tsx](../../apps/web/src/features/workspace/bql-village-map.tsx)):**
  - Nhà vườn và nhân viên vườn dùng `ArtisanOverview` với `RoleBanner`, `ArtisanFarmCard` (chia sẻ cache `artisanWorkQueryOptions`, cho phép riêng chủ vườn bật/tắt nhanh `PUT /api/artisans/me/visit`), khối `Lô hoa đang theo dõi` (`ArtisanActiveBatches`) và `ArtisanLunarCalendar` đếm ngược hạn chào giá/giao hàng. Backend bổ sung trường chỉ đọc `farm`, `todayToursCount`, `activeBatches` trên `artisanWork` ([orders.service.ts](../../apps/api/src/modules/orders/orders.service.ts)), giữ nguyên kiểm tra `isOwner` trước khi trả `visitSettings` (16/16 test trong `artisan-work.test.mjs` và `catalog-traceability.test.mjs`).
  - Khách mua trên `/khach-hang` hiển thị `RoleBanner`, tiến trình đơn sỉ `Stepper` theo máy trạng thái, và thẻ vé `<Ticket>` kèm ảnh vườn từ `latestWholesale` và `upcomingTours[].photo` của `GET /api/my/buyer-dashboard`.
  - Ban quản lý dùng `AdminOverview` theo [Chuẩn hình thức: Bàn điều hành](#chuan-ban-dieu-hanh), không còn dải lời chào; bản đồ làng hoa (`BqlVillageMap`) nằm ở trang Điểm chung.
- **Sửa lỗi sticky header của `DataTable` ([data-table.module.css](../../apps/web/src/features/workspace/data-table.module.css), [data-table.tsx](../../apps/web/src/features/workspace/data-table.tsx)):** Bỏ `overflow-x: auto` trên `.wrapper` (vì thẻ bảng tự chuyển sang bố cục thẻ dọc dưới `640 px` qua container query) để `thead th` không dính bên trong khung cuộn và che thao tác nhấp hàng đầu tiên.

## Hoàn thiện khung làm việc (Việc 4, 04/12/2026)

- Trong khu làm việc, header hiển thị tên khu vực thay cho menu công khai; thanh trên của khu làm việc không còn nút chuông lặp với header.
- Trên điện thoại, công cụ tìm nhanh có nhãn ngắn. Khi phóng to giao diện máy tính và thanh đầu trang còn tối đa 960 px, nút dùng biểu tượng và giữ tên cho trình đọc màn hình để tránh chồng logo. Hộp tìm nhanh mở ngay bằng Ctrl+K hoặc ⌘K. Bảng giữ vùng cuộn riêng, menu thao tác có vùng bấm lớn hơn.
- [DataTable](../../apps/web/src/features/workspace/data-table.tsx) nhận `nowrap` cho cột mã, ngày giờ để mã đơn và ngày không gãy dòng.
- `DataTable` nhận `pageSize` để chia trang trên trình duyệt cho danh sách API trả về một lần (đơn mua lẻ, đơn bán lẻ, vé tham quan, khiếu nại sỉ và lẻ, chuyến giao, yêu cầu rút tiền). Danh sách có bộ lọc đặt `key` theo bộ lọc để về trang đầu khi đổi lọc; đổi trang thì cuộn về đầu bảng. Danh sách do API phân trang vẫn dùng `Pagination` như cũ và không đặt `pageSize`.
- Trợ năng: bước chưa tới trong thanh tiến trình đạt tương phản; vùng bảng cuộn ngang ở trang thống kê focus được; trang giỏ và thanh toán có tiêu đề tab riêng.
- Ở dạng thẻ (vùng chứa hẹp), ô tiêu đề của `DataTable` đủ cao để nút “…” không đè lên dòng dữ liệu đầu.
- Thẻ “Lô hoa đang theo dõi” ở tổng quan nhà vườn: liên kết trên ảnh trùng đích với tên lô nên được ẩn khỏi bàn phím và trình đọc màn hình; trước đó lô chưa có ảnh tạo ra một liên kết không tên.

## Nâng cấp header, menu tài khoản và chân trang (20/12/2026)

- **Bố cục header ba vùng ([chrome.tsx](../../apps/web/src/components/chrome.tsx), [chrome.module.css](../../apps/web/src/components/chrome.module.css)):** Cả biến thể công khai và khu làm việc của `SiteHeader` gom về ba vùng rõ ràng: **thương hiệu + điều hướng/tên khu** | **một ô tìm kiếm** | **hành động** (giỏ hàng, hộp thư, chuông thông báo, ảnh đại diện). Trên biến thể khu làm việc, `SiteHeader` dùng trực tiếp `CommandSearch` (`⌘K`/`Ctrl+K`) và hiển thị đúng một nút chuyển không gian nổi bật cho thành viên (**Mở nhà vườn** / **Kênh nhà vườn** / **Về mua hàng**), đồng thời mang màu nhận diện phân hệ Ban quản lý vào đường viền mảnh dưới header cùng nhãn vai trò (`Kiểm duyệt viên`, `Điều phối viên`, `Quản trị tài chính`, `Quản trị hệ thống`).
- **Gộp tìm hoa và tra cứu lô (`HeaderLookup`):** Một nút tìm duy nhất trên header công khai tự nhận diện mã lô bắt đầu bằng `TT-` để gợi ý **Tra cứu lô `<mã>`** lên đầu (kiểm tra định dạng `TT-XXXX-XXXX` hoặc `TT-DEMO-…` trước khi mở `/lo/:code`), ngược lại tìm hoa theo `/hoa?tim=…`. Khi mở ô tìm, nút kích hoạt ẩn đi để tránh hai thành phần cùng ở trạng thái đang bật. Riêng tại `/hoa`, bấm nút tìm ở header sẽ đưa tiêu điểm vào ô tìm sẵn có của trang danh mục thay vì mở ô thứ hai.
- **Thống nhất nút biểu tượng, huy hiệu và menu tài khoản:** Các nút giỏ hàng, hộp thư và chuông ([bell.module.css](../../apps/web/src/features/notifications/bell.module.css)) dùng chung kích thước `40 × 40 px`, không viền; huy hiệu mặc định dùng màu nhấn thương hiệu (`--lamp`), chỉ hộp thư chưa đọc dùng màu đỏ (`--son`). Huy hiệu giỏ hàng nảy nhẹ (`prefers-reduced-motion: no-preference`) khi số sản phẩm tăng. Nút tên dài được thay bằng ảnh đại diện tròn hiển thị chữ cái đầu (riêng chủ nhà vườn đang hoạt động dùng ảnh vườn từ `artisanWorkQueryOptions` nếu tải được); menu popover hiện đủ họ tên, vai trò, email, dòng chuyển không gian nổi bật, **Tổng quan mua hàng** (đúng đích `/khach-hang`), lối tắt gọn, **Xem trang công khai** (tới gian hàng `/nha-vuon/:slug` với chủ vườn đang hoạt động hoặc `/` trong khu làm việc), **Nguồn ảnh & giấy phép** và **Đăng xuất** kèm hộp thoại xác nhận.
- **Menu di động và chân trang đầy đủ:** Nút đóng menu di động căn giữa biểu tượng SVG `close`; khách chưa đăng nhập thấy hai nút toàn chiều rộng **Đăng nhập** và **Đăng ký** ngay đầu menu thay vì liên kết nhỏ ở cuối. Chân trang đầy đủ bổ sung năm hiện tại (`new Date().getFullYear()`) và nhóm liên kết nhanh tới các trang hiện có (`/lang-hoa`, `/ban-do`, `/tra-cuu`, `/nguon-anh`).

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

## Dữ kiện nhãn/giá trị thay cho dòng chữ ghép (20/12/2026)

Các nơi từng ghép nhiều dữ kiện thành một dòng ("A · B · C") hoặc dùng lưới `dl` 50/50 chuyển sang [FactList](../../apps/web/src/components/fact-list.tsx); lớp `.stats` của `workspace.module.css` đã bỏ vì không còn nơi dùng. Tổng quan nhà vườn ([overview.tsx](../../apps/web/src/features/workspace/overview.tsx)): thẻ vườn có hai dữ kiện (lượt đặt hôm nay, trạng thái hiển thị công khai); thẻ lô có mã dạng thẻ nhỏ và số mốc cạnh trạng thái; "Tin ghim & lịch điện, nước" mỗi nhóm tối đa 3–4 tin (ngày là thẻ nhỏ) kèm "Xem tất cả" tới `/tin-tuc` (lịch điện, nước lọc theo `?chuyen-muc=lich-cup-dien-nuoc`). Vé tham quan phụ ở tổng quan khách mua ([buyer-dashboard.tsx](../../apps/web/src/features/workspace/buyer-dashboard.tsx)) tách mã vé, nhà vườn, ngày, giờ. Các nhóm dữ kiện trong chi tiết dùng `.briefGroup` (tiêu đề nhỏ + danh sách).

Tổng quan mua hàng của tài khoản chưa có đơn, yêu cầu hay vé chỉ hiện một khối "Bắt đầu mua hoa"; thẻ số chỉ hiện khi có số khác 0.

Nút xem mật khẩu nằm trọn trong viền ô, nền trong suốt. Bảng số liệu dưới biểu đồ doanh thu cuộn ngang trong khung riêng, không làm rộng trang trên điện thoại.
