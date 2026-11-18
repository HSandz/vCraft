# Tin tức cộng đồng

## Trạng thái và phạm vi

**Backend đã triển khai; frontend nền/công khai đã triển khai, phần quản lý chờ duyệt nhận diện** (ADM-02; [SRS](../srs.md)). API soạn/sửa/đăng/ghim/gỡ tin, chuyên mục, công khai/nội bộ và thời gian áp dụng. Bằng chứng frontend chỉ dùng bộ kiểm tra hiện tại, không dùng kết quả của giao diện đã reset.

## Cách sử dụng và luồng dữ liệu hiện tại

BQL tạo nháp qua API quản trị rồi đăng. Khách gọi `GET /api/news` chỉ nhận tin công khai; nhà vườn hoạt động và BQL thấy thêm tin nội bộ. Quyền lọc tại backend, không dựa vào ẩn giao diện; URL trực tiếp thiếu quyền nhận 404. Nội dung trả dưới dạng chuỗi, frontend sau này phải render an toàn thay vì chèn HTML trực tiếp.

## Frontend

`/tin-tuc` lọc chuyên mục và trang qua URL; `/tin-tuc/:slug` hiển thị bài, ngày đăng/sửa, thời gian áp dụng, ảnh và nhãn hết hiệu lực. API nhận biết phiên nên nhà vườn/BQL có thể thấy thêm tin nội bộ, với nhãn rõ; khách không đăng nhập chỉ nhận tin công khai. Chưa có màn hình BQL soạn/đăng/gỡ tin.

[Trang tin](../../apps/web/src/features/community/pages.tsx) tách [API và chuyên mục](../../apps/web/src/features/community/api.ts). TanStack Query cache theo query/slug; chọn chuyên mục không tải lại trang. Danh sách dùng thumb tải trễ; bài chi tiết dùng large. Có tải/rỗng/lỗi kèm thử lại; tin không có quyền xem nhận 404 trong khung chung theo API.

`body` và `excerpt` được render bằng text node React với `white-space: pre-wrap`; không dùng `dangerouslySetInnerHTML`. Xuống dòng được giữ, mã HTML trong nội dung không được thực thi. E2E mở tin thật và đối chiếu nội dung API; rà code xác nhận đường render văn bản an toàn. Chưa chạy bộ payload XSS đối kháng riêng và chưa kiểm KB-07 phần soạn tin.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/news[?category=&page=]`, `GET /api/news/:slug` | công khai (nhận biết phiên) | Công khai: mọi người; Nội bộ: nhà vườn Hoạt động và BQL; Nháp/Đã gỡ không bao giờ lộ |
| `GET/POST/PUT /api/admin/news…`, `POST …/:id/publish|pin|remove` | BQL | Tin Đã gỡ không sửa được; ghim chỉ với tin đã đăng; thời điểm kết thúc phải sau thời điểm bắt đầu |

[community.service.ts](../../apps/api/src/modules/community/community.service.ts): bộ lọc quyền xem nằm trong truy vấn (`visibleTo`), thứ tự `pinned DESC, publishedAt DESC`, cờ `expired` tính từ `effectiveTo` và đồng hồ tiêm. Ảnh `ownerType = 'news'` chỉ BQL tải. `slug` sinh một lần từ tiêu đề.

## Dữ liệu và ràng buộc

`news_posts` (trạng thái Nháp → Đã đăng → Đã gỡ; `scope`; `pinned`; `effectiveFrom/To`; `publishedAt`; `updatedAt` hiển thị là thời điểm sửa gần nhất, QT-TT-06).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [community-map.test.mjs](../../tests/integration/community-map.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Quyền đọc tin nội bộ/nháp/đã gỡ, quyền quản trị, chuyên mục, ghim và khoảng thời gian áp dụng. Nội dung được render dạng văn bản; chưa có bộ payload XSS đối kháng riêng. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Frontend phần công khai/xác thực đã có; nghiệm thu người dùng và các luồng quản lý đầy đủ còn chờ. HTTPS và môi trường triển khai chưa chốt. Chưa gửi thông báo khi đăng tin mới; chưa có trình soạn tin quản trị.

## Nội dung demo

Bộ dữ liệu có 27 bài gồm 26 tin đã đăng và một nháp; 20 bài bổ sung kể chuyện nghề, hướng dẫn tham quan, hồ sơ và tình huống nội bộ. Tin mới có ảnh Sunburst và mở đầu bằng nhãn nội dung minh họa, không giới thiệu lịch hoặc chính sách giả như thông báo thật đang hiệu lực. Phân quyền công khai/nội bộ và cách render văn bản an toàn giữ nguyên. Xem [công cụ bổ sung](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).

### Tin seed vòng sửa 4 (TK-25, TK-26)

Bộ [news-stories.ts](../../apps/api/src/database/seed/news-stories.ts) có 46 tin đã đăng trong bốn tháng gần nhất, tác giả là Ban quản lý làng hoa Tây Tựu: giá vật tư 8, lịch cúp điện nước 8, chính sách hỗ trợ 7, thời tiết sâu bệnh 9, thông báo chung 14 (lớn nhất 30%). Thông báo giá, điện nước, hỗ trợ và thời tiết dùng `effectiveFrom/To` tính tương đối theo hôm nay nên luôn có tin đã hết hạn, đang áp dụng và sắp diễn ra trong 10 ngày tới; ba tin ghim (rét đậm, cúp điện Xóm Giữa, giá phân tháng này) đều đang hoặc sắp áp dụng. 12 bài kể chuyện có 4–8 đoạn với tiêu đề phụ và danh sách. Mỗi bài có ảnh bìa riêng, 16 ảnh trong số đó mới tạo cho tin (ảnh `news-*`, theo quy trình ảnh §8 của kế hoạch thiết kế); không bìa nào lặp.

Thân bài vẫn là văn bản thuần. Quy ước nhẹ để dựng cấu trúc: dòng bắt đầu bằng `## ` là tiêu đề phụ, `- ` là mục danh sách, `> ` là trích dẫn; giao diện sẽ dựng chúng thành thẻ an toàn (xem phần giao diện tin sau). Đoạn đầu mỗi bài dưới 175 ký tự vì phần trích của API cắt 180 ký tự đầu. Không dùng tên tổ chức hay người có thật. Hàm [news-seed.ts](../../apps/api/src/database/seed/news-seed.ts) cập nhật bài theo khóa, giữ UUID, xóa bài seed cũ không còn và không động tới bài do quản trị viên tạo.

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm và Fraunces tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Bố cục tin và nhãn minh họa đã cập nhật ở lát 6.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.


## Danh sách và bài tin (lát 6)

Tin ghim đầu danh sách dùng ảnh 3:2 cạnh tiêu đề lớn. Các tin khác là hàng ngang với thumb 4:3 bên phải. Chip chuyên mục tiếp tục cập nhật `chuyen-muc` trong URL. Bài chi tiết đặt ảnh bìa trước nội dung và đọc trong khung 68ch.

Nhãn “Nội dung minh họa” xuất hiện một lần trên danh sách demo và một lần dưới tiêu đề bài demo. Dòng xác định nội dung minh họa vẫn được lưu trong CSDL. Frontend bỏ đúng dòng tiền tố khi trình bày và lấy câu đầu bằng phân đoạn câu tiếng Việt. Khi API danh sách cắt ngay trong câu đầu, frontend dùng endpoint chi tiết hiện có để lấy trọn câu và dùng lại cache nếu khách mở bài. Cả phần xem trước và bài tin vẫn render bằng văn bản.

Tiêu đề thẻ trình duyệt là “Chuyện làng hoa” ở danh sách và tiêu đề bài ở trang chi tiết.

### Tin seed vòng sửa 3

Seed trải ngày đăng trong tám tuần, giữ trạng thái công khai hoặc nội bộ và bổ sung hai tin công khai cho mỗi chuyên mục giá vật tư và điện nước. Bài ghi tên Ban quản lý làng hoa Tây Tựu trên trang chi tiết. Bài về điện, nước và hỗ trợ mô tả việc chuẩn bị của nhà vườn bằng nội dung hư cấu. Seed đổi slug tin cũ lấy tên bài, giữ trường đọc hiện có.

### Cỡ ảnh tin

Tin mở đầu trang chủ và danh sách tin dùng bản vừa khi độ rộng yêu cầu vượt bản thu nhỏ. Khung lead có giới hạn rộng để ảnh dọc vẫn đủ pixel. Trang chi tiết cân nhắc bản lớn theo khung đọc.

Danh sách và chi tiết tin dùng nội dung từ API sau khi cập nhật seed. Chân trang hiển thị nhãn “Dữ liệu demo”, cạnh liên kết nguồn ảnh.
