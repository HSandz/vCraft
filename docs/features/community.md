# Tin tức cộng đồng

## Trạng thái và phạm vi

Ở `/tin-tuc`, khi API trả danh sách ảnh trống, [thẻ tin](../../apps/web/src/features/community/news-parts.tsx) và bài chính dùng hình nét mực theo chuyên mục. Hình này chỉ trang trí, không được lưu vào bài. So sánh một bài có ảnh và một thông báo thiếu ảnh ở cùng trang để kiểm tra chiều cao hàng và ngày hiệu lực. Bảng giá dùng liên kết nguồn ảnh chung dưới chân trang.

**Backend và giao diện đọc/quản lý tin đã triển khai** (ADM-02; [SRS](../srs.md)). Bao gồm phân quyền công khai/nội bộ, lọc và chi tiết tin; BQL soạn, lưu, công bố, ghim và gỡ.

## Cách sử dụng và luồng dữ liệu hiện tại

BQL tạo và chỉnh nháp qua màn hình quản lý rồi đăng. Khách gọi `GET /api/news` chỉ nhận tin công khai; nhà vườn hoạt động và BQL thấy thêm tin nội bộ. Quyền lọc tại backend, không dựa vào ẩn giao diện; URL trực tiếp thiếu quyền nhận 404. Nội dung trả dưới dạng chuỗi và giao diện render an toàn thành text.

## Frontend

Lớp dữ liệu và lỗi theo trường: bảng giá (`getPriceBoard`, `getAdminPriceBoard`, `savePriceBoardItem`) và soạn tin (`saveAdminNews`) nằm trong [community/api.ts](../../apps/web/src/features/community/api.ts); kiểu `PriceBoardItem`/`PriceBoardResponse` cũng chuyển về đây. Form tin và bảng giá hiện lỗi 422 cạnh từng ô. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Ở trang đầu [Tin làng](../../apps/web/src/features/community/pages.tsx), khi có đủ dữ liệu, bài chính và các tin cần biết trong tuần nằm cạnh nhau trên máy tính. Trên điện thoại, bài chính đứng trước. Tại [bảng giá](../../apps/web/src/features/community/price-board.tsx), bấm tên loại hoa để mở `/hoa?kenh=wholesale&phan-loai=…`. Danh mục sẽ lấy sản phẩm bán sỉ hiện có của loại đó. Tuần tham khảo và giá từng dòng không trở thành điều kiện đặt mua. Bên cạnh nhãn xu hướng (`▲ Tăng`, `▼ Giảm`, `— Ổn định`), trang gọi song song dữ liệu các tuần liền trước từ `GET /api/price-board?week=…` để vẽ biểu đồ đường nhỏ [Sparkline](../../apps/web/src/components/sparkline.tsx) theo giá trung bình, giúp nhận diện xu hướng không chỉ dựa vào màu sắc. Trong chi tiết tin ([news-parts.tsx](../../apps/web/src/features/community/news-parts.tsx)), nút **Sao chép liên kết** báo kết quả qua toast (`notify.copied`) và bộ ảnh cuối bài mở bằng [PhotoViewer](../../apps/web/src/components/photo-lightbox.tsx).

Từ [quản lý bảng giá](../../apps/web/src/features/community/admin-price-board.tsx), mở **Thêm mục giá mới** khi cần nhập. Chọn Sửa tại một dòng sẽ mở biểu mẫu kèm bản xem trước. Trong [soạn tin](../../apps/web/src/features/community/admin.tsx), bấm **Đọc thử toàn bài** để xem cách xuống đoạn, đề mục và danh sách theo cùng trình bày với tin công khai. Xem thử không phát hành tin.

`/tin-tuc` lọc chuyên mục và trang qua URL; `/tin-tuc/:slug` hiển thị bài, ngày đăng/sửa, thời gian áp dụng, ảnh và nhãn hết hiệu lực. API nhận biết phiên nên nhà vườn/BQL có thể thấy thêm tin nội bộ, với nhãn rõ; khách không đăng nhập chỉ nhận tin công khai. `/quan-tri/tin` cho phép BQL soạn, lưu, chọn phạm vi/thời gian, tải ảnh, công bố, ghim và gỡ.

[Trang tin](../../apps/web/src/features/community/pages.tsx) tách [API và chuyên mục](../../apps/web/src/features/community/api.ts). TanStack Query cache theo query/slug; chọn chuyên mục không tải lại trang. Danh sách dùng thumb/medium tải trễ; bài chi tiết dùng medium và large theo khung. Có tải/rỗng/lỗi kèm thử lại; tin không có quyền xem nhận 404 trong khung chung theo API.

`body` và `excerpt` được render bằng text node React với `white-space: pre-wrap`; không dùng `dangerouslySetInnerHTML`. Xuống dòng được giữ, mã HTML trong nội dung không được thực thi. E2E KB-07 kiểm BQL phát hành tin công khai và nội bộ, khách không thể mở tin nội bộ; công bố và gỡ tin hỏi xác nhận trước khi gọi API. E2E NT-ADM-02-5 ([admin-workspace.spec.ts](../../tests/e2e/admin-workspace.spec.ts)) đăng tin có `<script>` và `<img onerror>` trong nội dung, rồi mở trang tin và danh sách: mã hiện nguyên văn như chữ, không có thẻ `script`/`img` được dựng, biến toàn cục do mã gán vẫn `undefined` và không có hộp thoại. Đây là một payload kiểm thử, chưa phải bộ payload XSS đối kháng đầy đủ.

[Quản lý tin cộng đồng](../../apps/web/src/features/community/admin.tsx) cho BQL soạn, chọn phạm vi, lưu nháp, tải ảnh, công bố, ghim và gỡ. Danh sách tin và tổng quan nhà vườn dùng dữ liệu đã lọc quyền từ API. E2E KB-07 kiểm khách mua chỉ mở được tin công khai.

### Danh sách quản trị tin và bảng giá

[Bảng tin quản trị](../../apps/web/src/features/community/admin.tsx) giữ bộ lọc URL và đặt chuyên mục, phạm vi, trạng thái công bố và ghim vào các cột riêng. Mở tiêu đề để tới trang chỉnh sửa. [Bảng giá quản trị](../../apps/web/src/features/community/admin-price-board.tsx) hiển thị quy cách, tuần áp dụng, khoảng giá và xu hướng. Menu dòng mở sửa hoặc xóa. Sau khi ghi, giao diện tải lại bảng quản trị và bảng giá công khai. Các API hiện có vẫn kiểm tra vai trò và dữ liệu từng dòng giá.

## Backend

| Endpoint                                                 | Quyền                       | Ghi chú                                                                              |
| -------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------ |
| `GET /api/news[?category=&page=]`, `GET /api/news/:slug` | công khai (nhận biết phiên) | Công khai: mọi người; Nội bộ: nhà vườn Hoạt động và BQL; Nháp/Đã gỡ không bao giờ lộ |
| `GET/POST/PUT /api/admin/news…`, `POST …/:id/publish     | pin                         | remove`                                                                              | BQL | Tin Đã gỡ không sửa được; ghim chỉ với tin đã đăng; thời điểm kết thúc phải sau thời điểm bắt đầu |

[community.service.ts](../../apps/api/src/modules/community/community.service.ts): bộ lọc quyền xem nằm trong truy vấn (`visibleTo`), thứ tự `pinned DESC, publishedAt DESC`, cờ `expired` tính từ `effectiveTo` và đồng hồ tiêm. Ảnh `ownerType = 'news'` chỉ BQL tải. `slug` sinh một lần từ tiêu đề.

## Dữ liệu và ràng buộc

`news_posts` (trạng thái Nháp → Đã đăng → Đã gỡ; `scope`; `pinned`; `effectiveFrom/To`; `publishedAt`; `updatedAt` hiển thị là thời điểm sửa gần nhất, QT-TT-06).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [community-map.test.mjs](../../tests/integration/community-map.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Quyền đọc tin nội bộ/nháp/đã gỡ, quyền quản trị, chuyên mục, ghim và khoảng thời gian áp dụng. Nội dung được render dạng văn bản; NT-ADM-02-5 có E2E với script và `onerror`, chưa có bộ payload XSS đối kháng đầy đủ. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Chưa gửi thông báo tự động khi đăng tin mới. HTTPS và môi trường triển khai chưa được kiểm trong lượt local.

## Nội dung demo

Bộ dữ liệu có 27 bài gồm 26 tin đã đăng và một nháp; 20 bài bổ sung kể chuyện nghề, hướng dẫn tham quan, hồ sơ và tình huống nội bộ. Tin mới có ảnh Sunburst và mở đầu bằng nhãn nội dung minh họa, không giới thiệu lịch hoặc chính sách giả như thông báo thật đang hiệu lực. Phân quyền công khai/nội bộ và cách render văn bản an toàn giữ nguyên. Xem [công cụ bổ sung](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

### Tin seed vòng sửa 4 (TK-25, TK-26)

Bộ [news-stories.ts](../../apps/api/src/database/seed/news-stories.ts) có 46 tin đã đăng trong bốn tháng gần nhất, tác giả là Ban quản lý làng hoa Tây Tựu: giá vật tư 8, lịch cúp điện nước 8, chính sách hỗ trợ 7, thời tiết sâu bệnh 9, thông báo chung 14 (lớn nhất 30%). Thông báo giá, điện nước, hỗ trợ và thời tiết dùng `effectiveFrom/To` tính tương đối theo hôm nay nên luôn có tin đã hết hạn, đang áp dụng và sắp diễn ra trong 10 ngày tới; ba tin ghim (rét đậm, cúp điện Xóm Giữa, giá phân tháng này) đều đang hoặc sắp áp dụng. Bộ trình diễn `--showcase` thêm tin mới và bỏ ghim những tin seed đã hết thời gian áp dụng, để đầu danh sách là tin còn hiệu lực. 12 bài kể chuyện có 4–8 đoạn với tiêu đề phụ và danh sách. Mỗi bài có ảnh bìa riêng, 16 ảnh trong số đó mới tạo cho tin (ảnh `news-*`, theo quy trình ảnh §8 của kế hoạch thiết kế); không bìa nào lặp.

Thân bài vẫn là văn bản thuần. Quy ước nhẹ để dựng cấu trúc: dòng bắt đầu bằng `## ` là tiêu đề phụ, `- ` là mục danh sách, `> ` là trích dẫn; giao diện sẽ dựng chúng thành thẻ an toàn (xem phần giao diện tin sau). Đoạn đầu mỗi bài dưới 175 ký tự vì phần trích của API cắt 180 ký tự đầu. Không dùng tên tổ chức hay người có thật. Hàm [news-seed.ts](../../apps/api/src/database/seed/news-seed.ts) cập nhật bài theo khóa, giữ UUID, xóa bài seed cũ không còn và không động tới bài do quản trị viên tạo.

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm, phông Phudu và Momo Trust Sans tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Bố cục tin và nhãn minh họa đã cập nhật ở lát 6.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

## Danh sách và bài tin (vòng sửa 4, TK-26)

Trang tin dùng API hiện có (`GET /api/news` với `category`, `page`, `pageSize`; `GET /api/news/:slug`) và các trường `pinned`, `effectiveFrom`, `effectiveTo`, `expired`, `excerpt`, `images`; không thêm endpoint hay trường. API sắp ghim trước rồi theo ngày đăng mới nhất, nên mọi tin ghim nằm ở trang 1. Mã nằm ở [community/](../../apps/web/src/features/community/): [pages.tsx](../../apps/web/src/features/community/pages.tsx) (hai trang), [news-parts.tsx](../../apps/web/src/features/community/news-parts.tsx) (thẻ, huy hiệu, phân trang, bộ ảnh, sao chép liên kết), [news-format.ts](../../apps/web/src/features/community/news-format.ts) (ngày tương đối, trạng thái thông báo, dựng thân bài, chọn tin nổi bật; có [kiểm thử đơn vị](../../apps/web/src/features/community/news-format.test.ts)) và [news.module.css](../../apps/web/src/features/community/news.module.css).

### Tin làng tại `/tin-tuc`

- **Tin làng** hiển thị địa danh, ngày tại Tây Tựu và các chuyên mục đồng bộ với `chuyen-muc`. Dấu **Nội bộ làng nghề** chỉ xuất hiện trên tin nội bộ mà API đã cho người xem đọc.
- **Lịch cần biết** nằm trước tin chính trên trang đầu. Từ tối đa 50 tin được phép đọc, [news-format.ts](../../apps/web/src/features/community/news-format.ts) chọn tối đa ba lịch đang hiệu lực hoặc bắt đầu trong mười ngày tới, ưu tiên tin ghim và lọc theo chuyên mục. Ngày, tháng và thứ lấy theo giờ Việt Nam, kể cả sự kiện bắt đầu ngay sau nửa đêm. Chỉ tiêu đề chung có biểu tượng lịch. Mỗi dòng cho biết khoảng giờ, trạng thái và tên sự kiện. Khi cuối tiêu đề đã có đúng khoảng giờ, thứ và ngày trùng với thời gian hiệu lực cùng ngày, `scheduleTitle` chỉ giữ thông tin đó ở dòng lịch. Nếu giờ hoặc ngày khác nhau, giao diện giữ nguyên tiêu đề. Nội dung bài, tiêu đề gốc và kết quả tìm kiếm vẫn dùng dữ liệu từ máy chủ. Không có lịch phù hợp thì ẩn cả phần.
- **Tin chính** nằm ở trang đầu của Tất cả và Thông báo chung. Bài kể chuyện mới nhất không có thời hạn hiệu lực được trình bày với ảnh, tên bài và đoạn dẫn. Bài đã xuất hiện ở lịch hoặc tin chính được loại khỏi lưới trên cùng trang.
- **Tin mới đăng** hoặc tiêu đề chuyên mục có tổng số bài từ API. Mỗi thẻ dành hàng riêng cho mốc hiệu lực và trích dẫn để nội dung dài không đè lên nhau. Nhãn ngày trên ảnh lịch điện nước và ngày trong bài dùng cùng ngày Việt Nam.
- **Phân trang** dùng [liên kết theo chuyên mục và số trang](../../apps/web/src/features/community/news-parts.tsx). Khi đổi chuyên mục, giữ đồng bộ lịch, bài dẫn và lưới đang đọc đến khi có kết quả mới, tạm ngăn tương tác với dữ liệu cũ. Chỉ khi đổi số trang trong cùng chuyên mục mới chuyển tiêu điểm về danh sách. Nút Quay lại giữ được vị trí đọc.
- **Trạng thái**: khung chờ cùng bố cục (tin chính + sáu thẻ), trạng thái rỗng theo chuyên mục kèm liên kết “Xem tất cả tin”, lỗi kèm nút thử lại. Danh sách chỉ dùng ảnh `thumb`/`medium`.

### `/tin-tuc/:slug`

Đường dẫn chữ, thẻ chuyên mục, h1, dòng tác giả (Ban quản lý làng hoa Tây Tựu), ngày đăng, ngày cập nhật khi khác ngày đăng và số phút đọc (khoảng 180 từ mỗi phút). Thông báo có hộp “Thời gian áp dụng” với trạng thái và thời gian; thông báo đã kết thúc ghi rõ. Ảnh bìa rộng tối đa 960 px (không phóng lớn). Thân bài rộng khoảng 68 ký tự: đoạn, tiêu đề phụ (`## `, `### `), danh sách (`- `) và trích dẫn (`> `) được dựng từ văn bản thuần bằng text node, nên mã HTML trong bài không được thực thi. Ảnh bổ sung thành bộ ảnh nhỏ, bấm mở bản lớn trong `<dialog>` (Escape đóng và trả focus). Cuối bài: “Sao chép liên kết” dùng `navigator.clipboard` và báo kết quả bằng chữ có `role="status"`; “Tin cùng chuyên mục” lấy ba tin từ `GET /api/news?category=…` loại bài đang đọc; liên kết “Về danh sách tin” và đường dẫn đầu trang mang lại đúng bộ lọc cũ nhờ `state.from` của liên kết từ danh sách (mở thẳng vào bài thì về `/tin-tuc`).

### Trang chủ

Khối “Chuyện làng hoa” hiện một bài kể chuyện nổi bật (ảnh 16:9, thẻ, ngày, tiêu đề) và ba tin gọn có ảnh nhỏ, thẻ chuyên mục và ngày, lấy từ `GET /api/news?pageSize=12` thay vì danh sách ba tiêu đề của `/api/home`.

### Kiểm tra

[news.spec.ts](../../tests/e2e/news.spec.ts) (ba khổ): dải cần biết và trạng thái, tin chính, bộ lọc trong URL không tải lại tài liệu, phân trang và nút lùi/tiến, không tải ảnh `large`, chi tiết (thân bài dựng khối, sao chép liên kết, tin cùng chuyên mục, quay lại giữ bộ lọc, hộp thông báo sắp diễn ra và đã kết thúc), bộ ảnh bằng bàn phím và trạng thái rỗng/lỗi/thử lại. [environment.spec.ts](../../tests/e2e/environment.spec.ts) giữ kiểm tra an toàn nội dung (không có nhãn minh họa/demo ngoài chân trang, không có script trong bài).

### Tin seed vòng sửa 3

Seed trải ngày đăng trong tám tuần, giữ trạng thái công khai hoặc nội bộ và bổ sung hai tin công khai cho mỗi chuyên mục giá vật tư và điện nước. Bài ghi tên Ban quản lý làng hoa Tây Tựu trên trang chi tiết. Bài về điện, nước và hỗ trợ mô tả việc chuẩn bị của nhà vườn bằng nội dung hư cấu. Seed đổi slug tin cũ lấy tên bài, giữ trường đọc hiện có.

### Cỡ ảnh tin

Danh sách tin dùng bản vừa khi độ rộng yêu cầu vượt bản thu nhỏ. Khung lead có giới hạn rộng để ảnh dọc vẫn đủ pixel. Trang chi tiết cân nhắc bản lớn theo khung đọc.

Danh sách và chi tiết tin dùng nội dung từ API sau khi cập nhật seed. Chân trang dẫn tới thông tin nguồn ảnh và giấy phép.

## Vòng sửa 5 (20/11/2026 — S-8, S-14, TK-32, TK-35)

- **Tin và nhãn yên hơn (TK-32):** [CategoryTag](../../apps/web/src/features/community/news-parts.tsx) bỏ pill màu và biểu tượng chuyên mục, hiển thị chữ màu `--muted` cùng dòng ngày (ngăn cách bằng `·`). Hàm `effectiveLine` trong [news-format.ts](../../apps/web/src/features/community/news-format.ts) (kiểm thử tại [news-format.test.ts](../../apps/web/src/features/community/news-format.test.ts)) rút gọn `NoticeBadge` thành một dòng chữ thường (“Áp dụng đến dd/mm”, “Từ hh:mm thứ …”) dùng màu `--leaf` khi đang áp dụng và `--muted` cho trạng thái khác.
- Trên trang tin, các chuyên mục có thể cuộn ngang trên màn hẹp. Mốc áp dụng trong bài và ngày trên ảnh lịch dùng giờ Việt Nam. [Kiểm thử trình duyệt](../../tests/e2e/news.spec.ts) kiểm tra bộ lọc và bố cục.

## Khối tin cần biết (P-6)

Khi lỗi tải tin, [trang chủ](../../apps/web/src/features/catalog/home-page.tsx) có nút **Thử lại**. Cuối trang chủ có một tin trong 14 ngày gần nhất, không lấy chuyên mục giá vật tư và lịch cúp điện nước. Khi không có tin phù hợp, trang hiện liên kết **Đọc tin làng**.

## Vòng 10: quản lý tin BQL và khử trùng lặp trên tổng quan nhà vườn (22/11/2026)

Màn hình quản lý tin của BQL ([community/admin.tsx](../../apps/web/src/features/community/admin.tsx)) dùng `ListRow`, `StatusPill` và bộ lọc tự áp dụng đồng bộ URL qua `useSyncedState` kèm chip + `Xóa bộ lọc`. Trên tổng quan nhà vườn ([artisan-todo.tsx](../../apps/web/src/features/workspace/artisan-todo.tsx)), khối `Tin ghim & lịch điện, nước` ưu tiên tin cúp điện/nước đã ghim chỉ hiển thị ở cột `Lịch cúp điện, nước` để không lặp nội dung (kiểm E2E tại [round10.spec.ts](../../tests/e2e/round10.spec.ts)). Vòng 10.1 cập nhật kiểu phân trang dùng token disabled ([news.module.css](../../apps/web/src/features/community/news.module.css)), giữ dấu cách khi gõ tìm kiếm ở `ListFilters`, và bổ sung khóa phụ `id DESC` cho phân trang tin ([community.service.ts](../../apps/api/src/modules/community/community.service.ts)).

## Tối ưu truy vấn ảnh danh sách tin và chuyên mục một bài

- **Nạp gộp ảnh & tìm kiếm an toàn ([community.service.ts](../../apps/api/src/modules/community/community.service.ts)):** Cả `list` và `listAdmin` dùng hàm `viewList` nạp gộp ảnh `news` một lần theo danh sách ID bài thay cho vòng lặp gọi từng bài; `listAdmin` thoát ký tự `LIKE` qua `escapeLike`.
- **Trạng thái chuyên mục có đúng một bài ([community/pages.tsx](../../apps/web/src/features/community/pages.tsx)):** Khối rỗng “Chưa có tin trong chuyên mục này” và tiêu đề lưới chỉ hiển thị phù hợp theo `query.data.total`: khi chuyên mục chỉ có 1 bài đã hiện ở `LeadStory`, trang không hiện nhầm khối thông báo rỗng bên dưới.

Tìm tin theo tiêu đề dùng chuỗi con đã bỏ dấu trong PostgreSQL, ví dụ `tay tuu` khớp `Tây Tựu`. API công khai và API quản trị dùng cùng quy tắc trong [CommunityService](../../apps/api/src/modules/community/community.service.ts). Quyền đọc tin nội bộ (`internal`) nay tính trong `internalAllowed` của [CommunityService](../../apps/api/src/modules/community/community.service.ts): vai trò `MODERATOR_ROLES` (kiểm duyệt viên, quản trị) hoặc thành viên có nhà vườn **`active`** (chủ hoặc nhân viên; nhà vườn chờ duyệt, bị từ chối hay tạm ngưng chỉ thấy tin công khai). Thành viên chưa có nhà vườn chỉ thấy tin công khai. **Sửa lỗi (plans/003):** trước đây điều kiện chỉ nhận `admin` nên kiểm duyệt viên (vai trò được giao soạn tin) lại không thấy tin nội bộ, và chính sách tải ảnh tin (`news`) cũng chỉ cho `admin`; nay [chính sách ảnh](../../apps/api/src/modules/community/community.service.ts) cho cả `MODERATOR_ROLES`, nên kiểm duyệt viên tải ảnh cho tin được. Kiểm thử: đang cập nhật.

## Bảng giá sỉ tham khảo làng hoa Tây Tựu (`FR-COM-02`, Phase 4)

- Bảng `wholesale_price_entries` (migration `1795820100000`) lưu tên hoa, phân hạng, đơn vị, khoảng giá `minPriceVnd`–`maxPriceVnd` (`BIGINT`), xu hướng (`up | down | flat`), tuần áp dụng (`effectiveWeek`) và ghi chú BQL.
- Backend: [PriceBoardService](../../apps/api/src/modules/community/price-board.service.ts) và [PriceBoardController](../../apps/api/src/modules/community/price-board.controller.ts) cung cấp `GET /api/price-board` (lọc theo `category`, `week`) cùng CRUD `MODERATOR_ROLES` tại `/api/admin/price-board`.
- Frontend: `/gia-hoa` ([price-board.tsx](../../apps/web/src/features/community/price-board.tsx)) hiển thị bảng giá responsive kèm biểu tượng `▲`/`▼`/`—`; `/quan-tri/gia-hoa` ([admin-price-board.tsx](../../apps/web/src/features/community/admin-price-board.tsx)) phục vụ cập nhật tuần giá; trang chủ gắn thẻ tóm tắt `HomePriceSnapshot`. Kiểm thử tại [commercial-phase4.test.mjs](../../tests/integration/commercial-phase4.test.mjs) và [commercial-phase4.spec.ts](../../tests/e2e/commercial-phase4.spec.ts).

## Hoàn thiện giao diện Tin làng và thẻ lịch cúp điện/nước (Việc 2, 02/12/2026)

- **Tiêu đề và điều hướng TK-12 ([community/pages.tsx](../../apps/web/src/features/community/pages.tsx), [chrome.tsx](../../apps/web/src/components/chrome.tsx)):** Trang công khai `/tin-tuc` đổi tiêu đề chính sang **“Tin làng”** và đặt lối vào trong mục **Làng Tây Tựu** của menu và footer.
- **Thẻ chuyên mục ngữ nghĩa và lịch cúp điện/nước ([news-parts.tsx](../../apps/web/src/features/community/news-parts.tsx), [news.module.css](../../apps/web/src/features/community/news.module.css)):** `CategoryTag` dùng cặp biến màu dịu theo chuyên mục (`--tone-info-*`, `--tone-warn-*`, `--tone-neutral-*`, `--tone-success-*`) giữ tương phản trên nền sương/giấy; thẻ bài viết thuộc chuyên mục `lich-cup-dien-nuoc` trích ngày áp dụng và hiển thị huy hiệu tờ lịch HTML/CSS gọn ở góc ảnh bìa; khối `HomePriceSnapshot` trên trang chủ có khoảng đệm trên tách khỏi tiêu đề bài tin mở đầu.

## Ảnh trong bài tin (Việc 4, 04/12/2026)

Lưới ảnh trong bài giữ đúng khung 3:2 (`height: auto`), không còn bị thuộc tính kích thước gốc kéo cao.

## Bảng giá trên điện thoại (Việc 4, 04/12/2026)

Khi vùng chứa hẹp hơn 600 px, bảng giá xếp thành thẻ; chú thích bảng cũng là khối nên đọc trên một dòng thay vì gãy từng chữ ([price-board.module.css](../../apps/web/src/features/community/price-board.module.css)).

## Xem bảng giá theo tuần

[Bảng giá](../../apps/web/src/features/community/price-board-week.ts) diễn giải tuần ISO bằng khoảng ngày và số tuần, kể cả tuần nối hai năm. Trong [trang quản lý](../../apps/web/src/features/community/admin-price-board.tsx), chọn tuần áp dụng khi tạo hoặc sửa giá. Nếu chưa có bảng, mặc định là tuần hiện tại ở Tây Tựu. Dữ liệu gửi API vẫn theo dạng `YYYY-Www`.

Từ `/gia-hoa`, đổi tuần để so sánh các mức giá và xu hướng. [Seed thương mại](../../apps/api/src/database/seed/commercial-phase4.ts) bù các mặt hàng còn thiếu ở tuần hiện tại và ba tuần trước, giữ nguyên giá đã có theo nhãn hoa trong từng tuần. Giá này phục vụ trình diễn, không dùng để tính tiền đơn hàng.

## Truy cập dữ liệu bằng entity (19/12/2026)

`price-board.service.ts` không còn SQL thô: các dòng bảng giá được đọc qua một query builder nối `WholesalePriceEntry` với `FlowerCategory` (dùng chung cho danh sách và chi tiết); tạo, sửa, xóa dùng `insert`/`update`/`delete` với khóa `pessimistic_write` khi sửa hoặc xóa; tuần hiệu lực lấy bằng `DISTINCT` trong query builder.

## Thông báo quản trị bản tin và bảng giá sỉ (20/12/2026)

- Trong [admin.tsx](../../apps/web/src/features/community/admin.tsx) và [admin-price-board.tsx](../../apps/web/src/features/community/admin-price-board.tsx), kết quả lưu bản tin và cập nhật bảng giá hiển thị qua toast (`notify.success`); liên kết phụ (`Soạn bản tin mới`, `Mở bài đã công bố`) dùng `ActionLink`.

## Bộ lọc tin và nút thêm mục giá (22/12/2026)

- `/quan-tri/tin`: tìm kiếm, trạng thái, chuyên mục và "Xóa bộ lọc" đứng một hàng trên máy tính (bộ lọc dùng chung [ListFilters](../../apps/web/src/features/workspace/data.tsx)); tham số URL không đổi.
- Trên `/quan-tri/gia-hoa`, **Thêm mục giá** và **Sửa** cùng mở [ngăn nhập và xem trước](../../apps/web/src/features/community/admin-price-board.tsx). Ô tuần dùng giá trị `YYYY-Www` của mục đang sửa, tuần của bảng hoặc [tuần Việt Nam hiện tại](../../apps/web/src/features/community/price-board-week.ts) khi bảng trống. Danh sách, bản xem trước, xác nhận xóa và bảng công khai dùng [khoảng ngày từ thứ Hai đến Chủ nhật](../../apps/web/src/features/community/price-board-week.ts), kể cả khi tuần giao năm. API vẫn dùng mã tuần ISO.

## Bảng giá và bài tin (23/12/2026)

Hai bộ lọc của bảng giá nằm cùng hàng với tiêu đề bảng. Thời gian áp dụng của thông báo là một dòng dữ kiện dưới tiêu đề bài, không còn là hộp riêng.

## Danh sách tin trong khu quản lý (23/12/2026)

Tin ghim có nhãn "Ghim" cạnh tiêu đề. Cột "Ngày đăng" đọc `publishedAt`; tin chưa công bố hiện "Chưa đăng". Soạn tin dùng `FormLayout`: biểu mẫu bên trái, xem trước bên phải ([admin.tsx](../../apps/web/src/features/community/admin.tsx)). Khi mở màn soạn tin (`?tao=1`) hoặc chi tiết/chỉnh sửa tin (`?id=…`) từ danh sách đang lọc (`trang-thai`, `tim`, `chuyen-muc`, `trang`), [admin.tsx](../../apps/web/src/features/community/admin.tsx) gắn chuỗi lọc vào tham số `?ve=` (qua `adminNewsFilterSearch`, `adminNewsSubRoute` và `adminNewsBackTo` dựa trên [listBack](../../apps/web/src/lib/list-navigation.ts)) để breadcrumb **Tin làng** trên máy tính, liên kết quay lại **Danh sách tin** trên điện thoại, nút **Hủy** trong biểu mẫu và cả bước lưu nháp mới (`?tao=1` → `?id=…`) đều giữ đúng bộ lọc trang trước. Đường dẫn mở trực tiếp không có `?ve=`, tham số lạ ngoài nội bộ hoặc tự chứa `id`/`tao` rơi an toàn về `/quan-tri/tin`; kiểm chứng đơn vị tại [admin.test.ts](../../apps/web/src/features/community/admin.test.ts). Thêm mục bảng giá mở trong `Drawer`.

Xem [bố cục và trạng thái hiện tại của Tin làng](#tin-làng-tại-tin-tuc). Truy vấn giữ dữ liệu trước khi đổi chuyên mục và phân trang, báo “Đang cập nhật tin…” sau 120 ms. [Kiểm tra chuyển động](../../tests/e2e/public-motion.spec.ts) và [kiểm tra nội dung](../../tests/e2e/news.spec.ts) bao gồm lịch, liên kết và bộ lọc.
