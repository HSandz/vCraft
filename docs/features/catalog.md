# Danh mục và sản phẩm

## Trạng thái và phạm vi

**Backend và giao diện công khai/quản lý sản phẩm đã triển khai** (OVR-01, ART-02, BUY-01, UI-01, UI-02, MED-01; [SRS](../srs.md)). Khách lọc hoa theo API; nhà vườn quản lý sản phẩm/ảnh; BQL quản lý phân loại; trang chủ theo bố cục [TK-58…TK-60](#trang-chủ-từ-ruộng-đến-tay-bạn-tk-58tk-60-29122026).

## Phân biệt mùa, giá tham khảo và hàng có thể mua

Ở trang chủ, người mua số lượng lớn có lối tới yêu cầu báo giá. [Thẻ hoa](../../apps/web/src/features/catalog/components.tsx) ghi kênh cạnh giá để khách phân biệt mức sỉ tham khảo với quy cách lẻ. Trang chi tiết có lối đến phần hỏi sỉ. Nếu đi từ nhật ký lô, dùng đường mua đúng lô để giữ mã nguồn và xem giá theo lựa chọn, ngày giao, lý do chưa đặt được.

Khi BQL khôi phục lô mà sản phẩm vẫn tạm ẩn, mở thông báo **BQL đã khôi phục lô** để đến đúng sản phẩm tại `/quan-ly/san-pham?id=…`. Kiểm tra các quy cách, giá, lượng có thể bán và nhật ký rồi chọn **Hiển thị sản phẩm** khi vườn sẵn sàng. Khôi phục nhật ký chỉ khôi phục trạng thái lô. Quyền và điều kiện công bố sản phẩm vẫn được máy chủ kiểm tra riêng.

Trong [quản lý sản phẩm](../../apps/web/src/features/catalog/manage.tsx), trường số cành xuất hiện với đơn vị bó ở cả sản phẩm và phiên bản. Chuyển sang cành hoặc chậu rồi lưu sẽ gửi giá trị trống cho số cành mỗi bó. Kiểm tra lại các đơn vị sau khi đổi để tránh nhập sai giá hay tồn. Khi vườn đang có đơn giữ lô của sản phẩm, [dịch vụ sản phẩm](../../apps/api/src/modules/catalog/farm-products.service.ts) chặn đổi loại hoa hoặc đơn vị làm sai hàng đã chốt (kể cả lô cũ dùng đơn vị của sản phẩm), nhưng vẫn cho sửa tên, mô tả và giá. Xóa ảnh và bật hiển thị dùng chung khóa dòng sản phẩm trong giao dịch để hai lệnh xóa đồng thời không làm sản phẩm đang bán mất hết ảnh.

`seasonMonths` mô tả các tháng thường có hoa. [Truy vấn danh mục](../../apps/api/src/modules/catalog/catalog-public.service.ts) dùng lịch này để lọc và gợi ý. Chọn tháng ở [làng hoa](village.md), mở một loại, đổi quy cách rồi so giá ở [giỏ](retail.md). Vẫn có thể gửi yêu cầu sỉ ngoài mùa. Tháng có hoa không thay thế tồn của phiên bản, hạn nhận đơn hoặc ngày thu của lô.

## Cách sử dụng và luồng dữ liệu hiện tại

Trên [gian hàng](../../apps/web/src/features/artisans/pages.tsx) `/nha-vuon/:slug`, tên, địa chỉ, đánh giá và các thao tác theo quyền nằm trên ảnh vườn. Mục Hoa đặt ô tìm và nút **Lọc** ngay trên lưới. Có thể đổi thứ tự, xóa điều kiện hoặc mở danh mục đầy đủ. Trên màn hẹp, kiểm tra các nút báo giá, nhắn tin và bản đồ cùng nằm trong bề rộng màn hình và nhãn quy cách trên ảnh đọc được.

Khi đổi kênh ở [Chợ hoa](../../apps/web/src/features/catalog/pages.tsx), lưới giữ các thẻ cũ trong lúc chờ kết quả. [Thẻ sản phẩm](../../apps/web/src/features/catalog/components.tsx) dành chỗ cho dòng quy cách ngay cả khi tạm ẩn nhãn, tránh đẩy ảnh hàng sau lên xuống. Chạm ảnh hoặc tên hoa để xem sản phẩm, chạm tên vườn để mở đúng gian hàng.

Nhà vườn tạo sản phẩm Nháp qua API, tải ảnh và tạo lô có nhật ký. Lệnh hiển thị chỉ thành công khi đủ điều kiện. Khách gọi `GET /api/products` để lọc; backend loại sản phẩm Nháp/Tạm ẩn và hồ sơ chưa công khai ngay trong truy vấn. Ảnh được kiểm tra nội dung và resize tại backend; xem thêm [media](media.md).

## Frontend

Ở [đầu trang](../../apps/web/src/components/chrome.tsx), nút tìm trên Chợ hoa đưa tiêu điểm tới ô lọc ngay trong trang. Ở trang công khai khác, nút mở ô tìm hoa hoặc mã lô. Trên thiết bị cảm ứng hoặc màn hình dưới 1.024 px, ô nhập dùng chữ 16 px, ô nhập và nút **Tìm** đều cao ít nhất 44 px. Bấm Esc để đóng và quay lại nút mở.

Lớp dữ liệu và lỗi theo trường: lưu sản phẩm (`saveProduct`) và phân loại (`saveCategory`) nằm trong [catalog/api.ts](../../apps/web/src/features/catalog/api.ts); form sản phẩm, biến thể và phân loại hiện lỗi 422 cạnh từng ô qua `useWrite`. Xem [workspace.md](workspace.md#lớp-dữ-liệu-và-lỗi-theo-trường-g05-g06).

Trên [trang chủ](../../apps/web/src/features/catalog/home-page.tsx), bốn cảnh trong ngày chỉ đổi khi khách bấm hoặc dùng Tab và Enter. Tên nút cho trình đọc màn hình khớp với giờ và nhãn đang thấy. Từ 980 px trở xuống, nhãn được rút gọn thành **Lên đèn**, **Chợ đêm**, **Cắt hoa**, **Đóng bó**. Tên đầy đủ luôn có trong `title`. Chỉ ảnh chính được ưu tiên tải; cảnh minh họa dùng tài nguyên có sẵn, độc lập với số liệu mùa vụ từ `GET /api/home`. Phần mở đầu nêu số nhà vườn và có hai nút **Khám phá hoa**, **Đặt trải nghiệm**. Các mục bên dưới được mô tả ở [Trang chủ “Từ ruộng đến tay bạn”](#trang-chủ-từ-ruộng-đến-tay-bạn-tk-58tk-60-29122026).

Ở mục **Sắc hoa tháng N**, nút **Xem nhanh** là hình tròn với biểu tượng mắt ở tâm. [Kiểm thử ở 320 px](../../tests/e2e/experience.spec.ts) đối chiếu tâm biểu tượng với vùng bấm 44 px để tránh ảnh hưởng từ khoảng đệm dùng cho nút có chữ.

Trên trang chủ, rê chuột hoặc dùng Tab đến **Đăng nhập** ở đầu trang và **Chỉ đường đến Tây Tựu** ở chân trang. Các liên kết dạng nút dùng chữ tím đậm trên nền vàng ở trạng thái này. Quy tắc màu của nút trong [bố cục dùng chung](../../apps/web/src/components/chrome.module.css) được ưu tiên hơn màu rê chuột của liên kết văn bản trên nền tối.

[Ô chọn dùng chung](../../apps/web/src/components/controls.module.css) hiển thị một mũi tên SVG thay cho mũi tên vẽ bằng nền CSS của ô chọn thông thường. Khi hệ điều hành ép màu tương phản cao, ẩn SVG để dùng dấu mở danh sách của trình duyệt. Kiểm tra ở bộ lọc gian hàng trên cả máy chủ phát triển và bản build vì thứ tự nạp CSS có thể khác nhau.

Ở đầu danh mục `/hoa` ([pages.tsx](../../apps/web/src/features/catalog/pages.tsx), [components.tsx](../../apps/web/src/features/catalog/components.tsx)), trang bỏ banner ảnh mùa (nên `build.mjs` không còn nạp trước `hero-preload-*.js` cho `/hoa`), thay bằng phần đầu chữ **Chợ hoa** kèm nhóm chọn kênh nhanh (**Tất cả**, **Mua lẻ**, **Mua sỉ**, **Hộp mẫu**). Thanh công cụ gồm ô tìm (`id="catalog-search"` để thanh đầu trang đưa tiêu điểm vào), nút **Loại hoa** (`aria-haspopup="dialog"`, hiển thị tên loại đang chọn khi đã lọc) mở hộp thoại **Chọn loại hoa** chứa đầy đủ phân loại có ảnh thu nhỏ (thay cho dải chip cuộn ngang dễ che khuất loại hoa ở mép; danh bạ `/nha-vuon` vẫn giữ dải chip), ô sắp xếp ở máy tính và nút **Lọc** mở ngăn chọn chi tiết. Kênh đang chọn chỉ hiển thị một lần ở nhóm chọn kênh (không lặp lại thành chip đang lọc hay cộng vào bộ đếm **Lọc**). Mọi tham số lọc trên URL (`tim`, `phan-loai`/`loai`, `nha-vuon`, `dang`, `kenh`, `danh-gia`, `con-hang`, `thang`, `thu-hoach`, `sap-xep`, `trang`) được kiểm tra và làm sạch ở [filters.ts](../../apps/web/src/features/catalog/filters.ts) (`sanitizeCatalogParams`, `toProductApiParams`; unit test tại [filters.test.ts](../../apps/web/src/features/catalog/filters.test.ts)): giá trị không hợp lệ như `/hoa?kenh=le` bị loại bỏ ngay trước khi gọi API và URL được chuẩn hóa lặng lẽ bằng `replace: true`, tránh lỗi 422. Trên mỗi thẻ hoa (`ProductCard`), tiêu đề tách quy cách gọn bằng `lotNameParts`, tôn trọng `retailAvailable ?? canTransact`, nhãn `Có nhật ký lô` và `Có bán sỉ` hiển thị dạng chip gọn; sản phẩm bán lẻ còn hàng có **một biến thể** (`variantCount === 1`) hiện nút **Thêm vào giỏ** trực tiếp (gọi `saveCartItem` qua `cartSaveKey` thêm 1 đơn vị và bật toast kèm **Xem giỏ** / **Thanh toán**), sản phẩm nhiều biến thể hiện nút **Chọn loại** (mở Xem nhanh), còn lại hiện **Xem nhanh**. Khi bấm Quay lại của trình duyệt từ chi tiết sản phẩm về `/hoa`, [usePagePosition](../../apps/web/src/lib/page-position.ts) khôi phục đúng vị trí cuộn và tiêu điểm thẻ đã mở sau khi lưới dựng đủ chiều cao (ở cả chế độ thường lẫn giảm chuyển động).

[Xem nhanh](../../apps/web/src/features/catalog/quick-view.tsx) trên máy tính là hộp thoại hai cột (ảnh bên trái, có ảnh nhỏ khi nhiều ảnh), trên điện thoại là tấm từ đáy; khung `MediaDialog` giữ xuyên suốt từ lúc đang tải đến khi hiện nội dung để nhấn `Esc` luôn trả tiêu điểm về đúng thẻ đã mở. Bên phải gồm vườn và điểm đánh giá, giá của quy cách đang chọn, chip quy cách kèm số còn lại, mùa hoa, quy cách bó, mức đặt sỉ tối thiểu; chân dính chứa số lượng và “Thêm vào giỏ” (truyền `retailAvailable`, hoa chỉ bán sỉ hiện nút báo giá), nhật ký lô và “Xem chi tiết sản phẩm” (trên điện thoại hai lối này nằm cuối thân). Hoa hết hàng khóa nút; thành viên của chính vườn thấy ghi chú thay cho nút mua.

Ở [lưới Chợ hoa](../../apps/web/src/features/catalog/market.module.css), khoảng cách quanh tiêu đề và chiều cao ảnh hàng đầu thay đổi theo chiều cao màn hình. Khách vẫn đọc đủ tên hoa dài, giá và quy cách. Ảnh cùng hàng cao bằng nhau khi lưới chuyển giữa hai, ba và bốn cột. [Kịch bản danh mục](../../tests/e2e/public-review.spec.ts) kiểm tra cả hàng đầu ở 1.440 × 900 px với chỗ dành cho tên ba dòng và vị trí nút mua ở 390 × 844 px.

Trên trang chi tiết sản phẩm `/hoa/:slug` ([pages.tsx](../../apps/web/src/features/catalog/pages.tsx)):

- **Thư viện ảnh và xem phóng to**: từ 701 px, mô tả, quy cách và thẻ nhà vườn nằm dưới ảnh ở cột trái để hai cột cân nhau (điện thoại giữ thứ tự ảnh, mua, mô tả); bấm ảnh chính mở [PhotoViewer](../../apps/web/src/components/photo-lightbox.tsx) (vuốt, phóng to, Esc đóng), dải ảnh nhỏ bên dưới đổi ảnh đang xem.
- **Bảng giá sỉ theo bậc**: [normalizeWholesaleTiers](../../apps/web/src/features/catalog/tiers.ts) (unit test tại [tiers.test.ts](../../apps/web/src/features/catalog/tiers.test.ts)) ẩn các bậc thấp hơn `minWholesaleQty` (hoặc gộp thành bậc đầu tiên từ mức tối thiểu) để không mâu thuẫn với ghi chú đặt sỉ tối thiểu.
- **Lứa hoa, đánh giá và sản phẩm liên quan**: thẻ lứa dùng `BatchJournal` rút gọn chỉ hiển thị **mốc gần nhất** (ảnh thu nhỏ nếu có, ngày, số ngày và mô tả) kèm liên kết trực tiếp tới `/lo/:code`; liên kết sao đánh giá ở đầu trang cuộn tới khối đánh giá xác thực chế độ thu gọn (`<StorefrontReviews preview />`, đọc `GET /api/artisans/:slug/reviews`, hiện một nhận xét tiêu biểu và nút **Xem tất cả đánh giá**); cuối trang có khối **Cùng nhà vườn** / **Hoa tương tự** (`RelatedProducts`).
- **Thanh mua nhanh trên điện thoại**: ở khung nhìn `≤ 767 px`, `BuyBar` đặt ngay bên trong cùng `<form>` của [AddToCart](../../apps/web/src/features/retail/add-to-cart.tsx) và chỉ hiện khi khung mua chính đã cuộn khỏi tầm nhìn (`IntersectionObserver`). Thanh hiển thị quy cách, số lượng/đơn vị, tổng tạm tính và dùng cùng thao tác **Thêm vào giỏ** như nút trong trang; nếu số lượng không hợp lệ, nút đổi nhãn thành **Chọn lại số lượng** và đưa tiêu điểm về ô số lượng; khi hết hàng khóa nút **Đã hết hàng**; sản phẩm chỉ bán sỉ giữ giá sỉ tham khảo và nút **Yêu cầu báo giá**.

[Truy vấn quy cách](../../apps/api/src/modules/catalog/retail-offer.ts) dùng chung cho danh sách, chi tiết, hoa trên trang chủ và sản phẩm nổi bật của vườn. `retailOffer` có `id`, `label`, `unit`, `price` hoặc bằng `null`. Sản phẩm phải mở bán lẻ hoặc là hộp mẫu. Quy cách phải hoạt động, còn hàng và có giá dương sau khi lấy giá riêng hoặc giá lẻ của sản phẩm. Thứ tự ưu tiên theo vị trí, ngày tạo rồi mã, không hứa giá thấp nhất. Bộ lọc lẻ và mẫu loại sản phẩm không có quy cách mua được **trước khi phân trang**. Sắp xếp giá dùng giá quy cách hiển thị, riêng kênh sỉ dùng giá tham khảo. Giỏ vẫn kiểm tra lại giá và tồn.

[Kiểm thử trải nghiệm](../../tests/e2e/experience.spec.ts) kiểm tra thứ tự giá qua nhiều trang, chuyển tiêu điểm khi đổi trang và giữ lựa chọn tới biểu mẫu sau đăng nhập.

Khách bắt đầu ở `/`: đọc câu chuyện ruộng cúc thắp đèn, xem hoa trong tháng, nhà vườn, lứa hoa mới và tin công khai. `/hoa` lọc theo tên, loại hoa, nhà vườn và dạng, có sắp xếp theo giá; tất cả bộ lọc và trang hiện tại nằm trong query tiếng Việt không dấu. `/hoa/:slug` hiển thị ảnh, mô tả, quy cách, giá tham khảo có ngày cập nhật và nhật ký từng lô. Giá sỉ là giá tham khảo. Sản phẩm có quy cách bán lẻ còn hàng cho phép [thêm vào giỏ](retail.md).

[Trang chủ](../../apps/web/src/features/catalog/home-page.tsx) gọi `/api/home`; [danh mục và sản phẩm](../../apps/web/src/features/catalog/pages.tsx) gọi API qua [catalog/api.ts](../../apps/web/src/features/catalog/api.ts). Hàm `apiParams` đổi `phan-loai/nha-vuon/dang/sap-xep/trang/tim` trong URL thành `category/artisan/form/sort/page/q`, không gửi trường lạ. Nút lùi/tiến khôi phục bộ lọc; tìm kiếm, phân trang và đổi lô cập nhật phần dữ liệu qua TanStack Query, không tải lại tài liệu.

Lưới dùng `cover.thumb`, `loading=lazy` và khung ảnh cố định để ảnh chất lượng không đều không phá bố cục. Chi tiết mới tải `large` của ảnh đang chọn; ảnh còn lại dùng thumb. Tab tem lưu `lo` vào URL và gọi `/api/trace/:code`. Mỗi truy vấn dùng mã lô riêng để bản xem trước không trộn dữ liệu giữa các lứa. Nút “Yêu cầu báo giá” giữ sẵn định danh sản phẩm/nhà vườn trong query nhưng form mua sỉ sẽ làm sau khi nhận diện được duyệt.

Mọi truy vấn có tải/rỗng/lỗi kèm thử lại và nội dung thành công; 404 giữ khung chung. Nguồn ảnh được ghi tại `/nguon-anh`: 175 ảnh AI Sunburst có danh sách/kích thước/CC0 và 29 tác giả/giấy phép Wikimedia từ bản [credits gốc](../../apps/api/seed-assets/credits.json). Trang này mô tả việc resize/WebP; ảnh không được giới thiệu là ảnh đã xác minh chụp tại Tây Tựu. Font WOFF2 cùng giấy phép được tự host.

E2E KB-01 và kiểm tra danh mục xác nhận lọc, trang, nút lùi, tải/rỗng/lỗi, đường dẫn trực tiếp và không tải ảnh large trong danh sách. Nhà vườn tạo/sửa/ẩn/hiện/xóa sản phẩm và sắp xếp ảnh tại `/quan-ly/san-pham`; BQL thêm/sửa/ẩn phân loại tại `/quan-tri/loai-hoa`. Màn hình dùng trình quản lý ảnh chung và chỉ hiện trạng thái thành công sau khi API trả lời.

[Sản phẩm nhà vườn](../../apps/web/src/features/catalog/manage.tsx) dùng `GET /api/my/products`, phân trang và lọc trạng thái. Nhà vườn tạo/sửa sản phẩm, tải ảnh qua API ảnh, xem số lô công khai và yêu cầu hiện/ẩn. Điều kiện hiển thị được máy chủ xác nhận.

[Phân loại hoa](../../apps/web/src/features/catalog/admin-categories.tsx) đọc danh mục hiện có; BQL thêm, đổi tên hoặc xóa. API từ chối xóa nếu phân loại còn được dùng.

### Chọn hoa để mua lẻ hoặc yêu cầu báo giá

Trên [chi tiết sản phẩm](../../apps/web/src/features/catalog/pages.tsx), chọn một biến thể để xem thông tin của cả hai kênh. Khu **Mua lẻ** hiển thị giá, tồn và số lượng để thêm vào giỏ. Khu **Mua sỉ** hiển thị bậc giá có sẵn và dẫn đến yêu cầu báo giá. Máy chủ kiểm tồn và điều kiện bán khi nhận lệnh thêm vào giỏ.

### Sản phẩm và phân loại trong khu quản lý

[Danh sách sản phẩm của nhà vườn](../../apps/web/src/features/catalog/manage.tsx) hiển thị ảnh thu nhỏ, dạng hoa, số biến thể, tồn theo từng đơn vị, giá tham khảo của hai kênh và trạng thái. Mở tên sản phẩm để sửa, hoặc mở menu dòng để ẩn sản phẩm đang hiển thị. `GET /api/my/products` tổng hợp tồn của các biến thể đang hoạt động theo từng sản phẩm và đơn vị trong trang hiện tại. Backend xác định nhà vườn của người dùng trước khi đọc dữ liệu và kiểm tra chủ sở hữu trước khi ẩn.

[Quản lý phân loại](../../apps/web/src/features/catalog/admin-categories.tsx) dùng lưới thẻ gọn có ảnh vuông 64 px, tên và số sản phẩm công khai; bấm tên mở danh mục công khai đã lọc. Mở menu trên thẻ để đổi tên hoặc xóa. Khi phân loại còn được sử dụng, API trả lỗi xung đột để giao diện giữ dữ liệu và báo lý do.

## Backend

| Endpoint                                                                   | Quyền                                             | Ghi chú                                                                                               |
| -------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `GET /api/home`, `/api/categories`, `/api/products`, `/api/products/:slug` | công khai                                         | Chỉ sản phẩm Đang hiển thị của nhà vườn Hoạt động có hồ sơ công khai (QT-SP-03); `pageSize` tối đa 24 |
| `GET/POST/PUT /api/my/products…`, `POST …/:id/show                         | hide`, `DELETE`                                   | nhà vườn Hoạt động, của mình                                                                          | Quyền sở hữu kiểm tra trong service                                      |
| `POST/PATCH/DELETE /api/admin/categories…`                                 | BQL                                               | Xóa bị 409 nếu có sản phẩm/nhà vườn/yêu cầu dùng                                                      |
| `POST /api/media`, `PUT /api/media/order`, `PATCH                          | DELETE /api/media/:id`, `GET /api/media/:id/thumb | large`                                                                                                | tải/sửa theo chủ sở hữu; đọc công khai (ảnh riêng tư qua kiểm tra quyền) | multipart, tối đa 10 ảnh/lần |

[catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts) là cửa vào mỏng (không chứa logic, giữ `PRODUCT_OWNER` và chữ ký cũ cho controller, module khác) chuyển cho các dịch vụ theo ca sử dụng, mỗi tệp dưới 400 dòng: [catalog-categories.service.ts](../../apps/api/src/modules/catalog/catalog-categories.service.ts) (phân loại), [catalog-public.service.ts](../../apps/api/src/modules/catalog/catalog-public.service.ts) (danh sách và chi tiết công khai), [catalog-home.service.ts](../../apps/api/src/modules/catalog/catalog-home.service.ts) với [catalog-home-sections.service.ts](../../apps/api/src/modules/catalog/catalog-home-sections.service.ts) (trang chủ và các khối tham quan, khoảnh khắc, đánh giá, tình trạng ruộng), [farm-products.service.ts](../../apps/api/src/modules/catalog/farm-products.service.ts) (nhà vườn quản lý sản phẩm, chính sách ảnh sản phẩm) và [product-variants.service.ts](../../apps/api/src/modules/catalog/product-variants.service.ts) (biến thể). [catalog-queries.ts](../../apps/api/src/modules/catalog/catalog-queries.ts) giữ truy vấn nền sản phẩm hiển thị. Mọi truy vấn dùng repository và QueryBuilder: thứ tự “chưa có giá trị xếp cuối” viết bằng cột `CASE WHEN … IS NULL` thay cho `NULLS LAST`, điều kiện còn hàng dùng truy vấn con `EXISTS`, và lọc theo tháng vào mùa đi qua `dialect.jsonArrayContains`. Truy vấn công khai dựng bằng QueryBuilder nối `products → artisan_profiles → accounts`, nên khóa nhà vườn làm sản phẩm biến mất ngay. Số `referencePrice` được chuyển từ chuỗi “3.200” bằng `ToInt` ở DTO; chữ hoặc số âm bị 422 tại trường. Form sản phẩm của nhà vườn nhập giá bằng `MoneyControl` (nhóm hàng nghìn, “3.200” và “3200” cùng là 3.200 đồng; xem [quotations](quotations.md#sửa-sau-rà-soát-vòng-6-qt-ch-06-nt-tec-03-3-4)). Chưa có E2E riêng cho form sản phẩm; kiểm bằng unit ở [format.test.ts](../../apps/web/src/lib/format.test.ts) và E2E ô tiền ở form yêu cầu.

**Xử lý ảnh (MED-01)** — [media.service.ts](../../apps/api/src/modules/media/media.service.ts) và [image-processor.ts](../../apps/api/src/modules/media/image-processor.ts): từng tệp tối đa 8 MB; sharp giải mã để xác nhận đúng JPEG/PNG/WebP (không tin đuôi tệp); xoay đúng chiều, bỏ metadata (gồm vị trí chụp); sinh hai bản WebP: thu nhỏ ≤ 480 px và chi tiết ≤ 1.600 px; không giữ tệp gốc; tên tệp là UUID. Giới hạn multer (30 MB) cao hơn 8 MB để từng tệp quá lớn bị từ chối riêng thay vì hỏng cả lần tải. Mỗi loại đối tượng đăng ký một **chính sách ảnh** (`MediaOwnerPolicy`: ai được quản lý, tối đa bao nhiêu ảnh, việc cần làm sau khi đổi) — mẫu Strategy giúp dịch vụ ảnh không biết gì về sản phẩm hay lô. Ảnh công khai trả `Cache-Control: public, immutable`; ảnh riêng tư `private, no-store`.

## Dữ liệu và ràng buộc

`flower_categories`, `products` (giá nguyên đồng, `priceUpdatedAt` chỉ đổi khi giá đổi, `seasonMonths` JSON), `media_files` (`ownerType`, `ownerId`, `position`, `visibility`). Thực thể liên quan ở [traceability](traceability.md) (điều kiện hiển thị) và [quotations](quotations.md) (tìm nhà vườn phù hợp).

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Lọc kết hợp, ẩn sản phẩm, quyền chéo, 10 ảnh, ảnh lỗi và kích thước ảnh đã xử lý. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Lighthouse accessibility đạt 100 trên trang chủ và danh mục trong lần rà vòng 6; kiểm tra trình duyệt thực bao phủ 49 URL ở năm kích thước. Chưa đo mạng thật cho toàn bộ sản phẩm. Demo/nguồn ảnh và công cụ bổ sung ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh); nạp lại production chờ phê duyệt của người dùng.

## Nền nhận diện mới (lát 1, 17/11/2026)

Trang dùng token sương/đêm, phông Phudu và Momo Trust Sans tự host từ [nền chung](../../apps/web/src/style.css). Header/footer và menu mobile nằm ở [chrome](../../apps/web/src/components/chrome.tsx), không đổi request, quyền hoặc URL của tính năng. Menu mở thành dialog toàn màn hình, giữ focus native, có nút đóng và Escape; footer giữ dấu demo từ API. Trang chủ, lịch mùa, danh mục, chi tiết và màn hình quản lý dùng cùng nhận diện đã duyệt ở [brief](../frontend-redesign.md) và TK-36…TK-39.

Kiểm tra nền: lint, format, TypeScript, 29 unit và E2E toàn bộ luồng cũ qua; ảnh 14 trang ở 390/768/1.280/1.440 px đã chụp và xem, không tràn ngang hoặc lỗi runtime/CSP. Kiểm thử menu bàn phím được bổ sung. Đây là bằng chứng hồi quy nền, chưa phải nghiệm thu UI-01/UI-02.

### Ảnh và tên lứa thiết kế lại (lát 2, 17/11/2026)

Seed đổi tên “… đợt n” sang “lứa tháng MM/YYYY”, lấy tháng của lô cũ nếu có; slug/sản phẩm/lô/QR không đổi. Mô tả sản phẩm giải thích quy cách và cách chốt qua chào giá. Ảnh nhận diện/tĩnh vật là tài sản web qua [BrandImage](../../apps/web/src/components/brand-image.tsx); ảnh nghiệp vụ vẫn qua media API. Công cụ xuất dùng slug phân loại API, không dùng khóa nội bộ của kế hoạch. `/nguon-anh` tách nhóm nhận diện/tĩnh vật và bộ seed, giữ kích thước/ID/CC0, model Sunburst 2.6 cùng giấy phép Wikimedia và phông chữ. Bố cục danh mục và chi tiết được cập nhật ở lát 4.

Kiểm tra lát 2: verify đủ 175 ảnh, 53 integration qua (gồm enrich hai lần và ảnh người dùng), nạp dev giữ toàn bộ 342 mã lô và 2.400 mốc cũ. Kết quả E2E/ảnh chụp được ghi ở [development](../development.md).

## Trang chủ chữ ký và lịch mùa (lát 3 và sửa sau checkpoint)

> Phần hero và API dưới đây còn hiệu lực. Bố cục các mục dưới hero đã được thay bằng [TK-58…TK-60](#trang-chủ-từ-ruộng-đến-tay-bạn-tk-58tk-60-29122026).

Trang `/` mở ngay ảnh ruộng cúc đêm tĩnh, bản dọc trên mobile, trước khi API về. Trên desktop dùng lớp phủ tối theo mảng chữ; trên mobile (`≤ 767 px`), hero dùng gradient có hướng phủ đậm sau phần chữ và mờ dần xuống dưới để giữ rõ ánh đèn và luống hoa mà vẫn bảo đảm tương phản (`≥ 4,5:1` thân chữ, `≥ 3:1` tiêu đề sau hiệu ứng sáng đèn). Hoạt ảnh sáng đèn chạy một lần và tắt hoàn toàn khi `prefers-reduced-motion`. Phần dưới chờ `/api/home`: tải dùng khung tĩnh, lỗi vẫn giữ hero và có “Thử lại”; không có sản phẩm/lô/tin thì hiện hướng dẫn rõ ràng. Dấu dữ liệu demo ở chân trang vẫn lấy từ health. Tệp HTML trang chủ nạp trước nguồn ảnh ngang hoặc dọc theo khổ màn hình. Các trang khác dùng HTML chung. `Photo` dùng nền `--line` và giữ đúng tỷ lệ khung hình khi ảnh chưa tải; tiêu đề `h1–h3` bật `text-wrap: balance`.

Trước TK-22, “Tuần này ở Tây Tựu” đọc `fieldStatus` với ba mục thống kê đồng nhất: chấm `StatusDot` canh giữa, số `Fraunces` cỡ lớn và nhãn kế bên; khi giá trị bằng `0` vẫn giữ nguyên cấu trúc với chữ màu dịu thay cho câu khác kiểu. Hàng chip loại hoa tách riêng đã bỏ (TK-12); tên loại hoa ngay trong lịch mùa giữ nguyên liên kết tới `/hoa?phan-loai=<slug>` kèm số lượng sản phẩm công khai màu chữ phụ (ví dụ “Hoa cúc 46”).

Bố cục lịch trước TK-22 đọc `seasonCalendar`: hàng cao `35 px` (`≤ 36 px`), ô trái mùa để trống (giữ nhãn ẩn cho trình đọc màn hình, không in dấu “–”), ô đang mùa và cột tháng hiện tại tô nhấn. Trên mobile và tablet (`≤ 1.024 px`), tiêu đề và câu giải thích lịch đặt tách trên khung cuộn ngang để không trôi khuất khi cuộn, cột loại hoa giữ dính bên trái, mép phải có bóng mờ báo hiệu cuộn tiếp và mã trang đặt ngay `scrollLeft` lúc mở trang để cột tháng hiện tại nằm trọn trong vùng nhìn mà không cần cuộn tay. **Giới hạn:** API danh mục chưa có bộ lọc tháng; ô tháng hiện chỉ mở `/hoa?phan-loai=<slug>`, câu hướng dẫn không hứa lọc tháng.

“Sắc hoa tháng…” dùng một tĩnh vật lớn dạng vòm và bốn ảnh thumb nhỏ; tên sản phẩm ngắn không còn đuôi tháng (TK-08), trước TK-21, thẻ giá kraft dùng biến thể gọn một dòng (`compact`) kèm văn bản ẩn đọc đủ “Giá tham khảo \<số\> đồng một \<đơn vị\>”. Phần người trồng gọi chi tiết nhà vườn để lấy ảnh đôi tay và lời kể thật.

“Theo một lứa hoa” hiển thị tối đa ba lô cắt cành/bó từ API; mỗi thẻ gọi truy xuất theo mã lô và dùng `LotStamp` cỡ nhỏ (`--stamp-size` `104 px` kèm viền răng cưa `4 px`, đường kính ngoài tối đa `112 px` desktop và `96 px` mobile, chồng góc ảnh khoảng nửa đường kính và tiêu đề cách ảnh 12 px). Mã có tiền tố `TT-DEMO-` chỉ xuống dòng sau tiền tố nhờ `<wbr>` và `.stampTail` (`white-space: nowrap`), không gãy giữa đoạn. Phần đệm quanh mã tối thiểu 6 px và các tiêu đề dùng cùng bề rộng để tránh chồng lên tem. Dòng phụ dưới tên lứa dùng hàm [lotPhase](../../apps/web/src/features/traceability/lot-phase.ts) theo giờ Việt Nam thay cho nhãn nội bộ “Đã công bố”, kèm tên nhà vườn. Tin đầu dùng ảnh khác hero (tải từ API chi tiết tin, có khung giữ chỗ `--line` khi chờ); hai tin chữ xếp sát đầu cột (`align-content: start`). Bộ tĩnh vật là tài sản thiết kế; thông tin sản phẩm, nhà vườn, lô và tin đều từ API.

### Hợp đồng đọc TK-05

Trong [CatalogHomeService](../../apps/api/src/modules/catalog/catalog-home.service.ts), cả hai trường mới tái sử dụng truy vấn danh mục: sản phẩm Đang hiển thị, hồ sơ công khai và tài khoản Hoạt động. `seasonCalendar` trả `{slug, name, months}` cho từng phân loại; tháng được hợp, bỏ trùng và sắp tăng từ toàn bộ sản phẩm phù hợp, không chỉ tám sản phẩm nổi bật. Dữ liệu demo của [demo.ts](../../apps/api/src/database/seed/demo.ts) và [enrich.ts](../../apps/api/src/database/seed/enrich.ts) gán `seasonMonths` theo bảng mùa [SEASONS](../../apps/api/src/database/seed/enrichment-content.ts) (chỉ bớt tối đa một tháng ở biên theo băm ổn định của slug), nhờ đó lịch mùa thể hiện rõ các loài theo mùa như violet, loa kèn và cúc họa mi.

`batches` của `GET /api/home` (TK-10) chỉ lấy tối đa ba lô ở trạng thái `published`, thuộc sản phẩm dạng `cut` hoặc `arrangement` đang hiển thị của nhà vườn Hoạt động có hồ sơ công khai, ưu tiên sản phẩm ngoài năm thẻ đầu của dải sắc hoa (TK-15). Trong mỗi nhóm ưu tiên, sắp theo `publishedAt` giảm dần (phụ theo mã lô tăng dần), bảo đảm khác `productId` và khác `artisanId`. Nếu không đủ ba lô thỏa điều kiện, API trả ít hơn mà không nới điều kiện hay lấy lô cây giống/chậu.

`fieldStatus` trả ba số nguyên. Lô Đã công bố phải đã bắt đầu: `growing` khi ngày thu dự kiến sau hôm nay hơn 14 ngày; `harvestSoon` gồm hôm nay đến ngày thứ 14; `harvested` gồm ngày thu đã qua trong 30 ngày lịch gần đây hoặc lô Đã đóng có `closedAt` trong cùng cửa sổ đến hiện tại. Lô không có ngày thu không tự suy đoán; nháp/thu hồi không góp số. Ngày lịch theo `Clock` và múi giờ Việt Nam; mốc đóng truyền vào PostgreSQL bằng Date UTC để không mất offset ở cột timestamp. Các ngưỡng phục vụ trình bày, không bổ sung quy tắc nghiệp vụ SRS.

Ví dụ: khách mở trang chủ → API lọc phạm vi công khai → đếm lô, hợp tháng và chọn ba lô cắt cành/bó khác nhà vườn, không ghi CSDL → frontend tô các ô mùa và hiện số → khách bấm “Hoa cúc” → danh mục đọc query cũ và gọi products API. Khóa tài khoản nhà vườn hoặc ẩn sản phẩm loại cả số lô, tháng và lô nổi bật của họ ở lần đọc tiếp theo.

[home-season.test.mjs](../../tests/integration/home-season.test.mjs) kiểm HTTP/PostgreSQL thật tại nửa đêm Việt Nam, biên 0/14/15 và 30/31 ngày, lô chưa bắt đầu/nháp/thu hồi, sản phẩm ẩn/nháp, hồ sơ chưa công khai, khóa tài khoản và điều kiện chọn ba lô trang chủ TK-10. [signature.spec.ts](../../tests/e2e/signature.spec.ts) kiểm lịch, tháng hiện tại, hero ưu tiên, preload chỉ trang chủ, reduced motion và thử lại API thật sau lỗi mạng. Kết quả đầy đủ và ảnh checkpoint ở [development](../development.md).

`batches[].cover` giữ cấu trúc ảnh hiện có. Service đọc các mốc theo ngày giảm dần và chọn ảnh đầu của mốc mới nhất có ảnh. Lô chưa có ảnh mốc dùng bìa sản phẩm. Trang chủ vẫn dùng bản thumb của ảnh này. [CatalogService](../../apps/api/src/modules/catalog/catalog.service.ts) xử lý thứ tự chọn lô và ảnh trước khi gửi kết quả.

Seed v4 phân biệt tên trong từng nhà vườn bằng quy cách (chẳng hạn độ dài cành, số cành trong bó hoặc đường kính chậu), giữ slug và UUID cũ. Giá bó và chậu được tính ổn định theo ảnh giống, dạng và kích cỡ từ các khoảng giá của seed nền. Đây là giá tham khảo của dữ liệu demo.

## Danh mục và chi tiết (lát 4)

Trên [thẻ hoa](../../apps/web/src/features/catalog/components.tsx), hai góc chụp dùng cùng thuộc tính `sizes` theo khung ảnh. Dưới 768 px, ảnh đầu [Chợ hoa](../../apps/web/src/features/catalog/market.module.css) chiếm trọn chiều rộng thẻ kể cả khi đã chạm giới hạn chiều cao. Trên màn 390 px có mật độ 2×, ảnh rộng 358 px nên cần bản 960 px nếu có. Ảnh phụ tải khi gần vùng nhìn, chỉ ảnh chính đầu danh mục được ưu tiên. Dùng Tab hoặc rê chuột vào ảnh đều đổi được góc. Khi bật giảm chuyển động, ảnh đổi ngay, không phóng hay mờ dần.

Ô tìm kiếm dùng chung chỉ có một nút **Xóa từ khóa**. [Kiểu của ô tìm](../../apps/web/src/components/controls.module.css) ẩn nút xóa mặc định trên WebKit để tránh hai dấu x cạnh nhau. Xóa xong, con trỏ trở về ô nhập.

Trên `/hoa`, chip phân loại và nhóm dạng hoa cập nhật URL ngay. Ô tìm cập nhật sau 400 ms ngừng gõ hoặc khi nhấn Enter. Mở “Lọc” để chọn nhà vườn và các điều kiện khác. “Xóa bộ lọc” về danh mục đầy đủ. Ở danh mục chưa lọc, [trang danh mục](../../apps/web/src/features/catalog/pages.tsx) chỉ chèn một ảnh tĩnh vật sau thẻ thứ 12 khi còn sản phẩm phía dưới. Ảnh dẫn đến phân loại tương ứng. Khi rê chuột, tên loại hoa giữ chữ trắng và ảnh phóng nhẹ nếu người dùng cho phép chuyển động. [Lưới](../../apps/web/src/features/catalog/catalog.module.css) dành một hàng riêng cho ảnh, cân chiều cao các hàng sản phẩm và chừa hai dòng cho tên hoa.

Rê chuột lên **ảnh** hoặc dùng Tab tới liên kết ảnh để xem góc thứ hai nếu có. Trỏ vào giá hoặc nút Xem nhanh giữ nguyên ảnh chính. [API danh mục](../../apps/api/src/modules/catalog/catalog.service.ts) dùng cùng [quy tắc chọn ảnh](../../apps/api/src/modules/catalog/product-photos.ts) cho `hoverCover` và thư viện chi tiết. Ví dụ, Hồng phấn giữ ảnh bìa vì bình hoa đỏ không khớp. Hồng đỏ cắt cành có ảnh bình đỏ. Mở từng sản phẩm để đối chiếu ảnh thứ hai nếu có. Xem [cách nhận diện bộ demo](media.md).

Trên điện thoại, trang chủ có liên kết tới hoa theo mùa, trải nghiệm và tin làng. [Trang làng hoa](../../apps/web/src/features/village/village-page.tsx) cho phép đến thẳng dấu ấn, lịch hoa hoặc nhật ký. Kiểm tra từng liên kết ở 390 px để bảo đảm tiêu đề nằm dưới thanh điều hướng.

[Kiểm thử danh mục](../../tests/e2e/public-review.spec.ts) kiểm tra chiều cao thẻ, số sản phẩm sau dải ảnh, màu chữ khi rê chuột, liên kết nguồn ảnh và việc ẩn dải sau khi lọc. Đã chạy ca này ở 1.440 và 390 px. Trên bộ E2E cục bộ ngày 12/12/2026, đối chiếu danh sách với 134 trang chi tiết qua API cho thấy 25 sản phẩm có cặp ảnh phù hợp và 109 sản phẩm chỉ hiện ảnh bìa. Số lượng phụ thuộc dữ liệu từng môi trường.

Theo TK-16, `GET /api/products` trả `items[].seasonMonths` là mảng tháng 1–12, hoặc `[]` khi chưa có lịch. [catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts) đọc cột có sẵn. [ProductCard](../../apps/web/src/features/catalog/components.tsx) dùng `vnToday` để so với tháng hiện tại ở Việt Nam và thêm nhãn “Đang mùa”. Lưới hoa trong hồ sơ nhà vườn cũng dùng phản hồi này để hiện nhãn mùa. Hợp đồng hiện tại hỗ trợ sắp xếp theo giá. “Lọc” chứa bộ lọc nhà vườn.

Trên trang chi tiết, giá và đơn vị nằm cùng dòng. Lịch 12 ô đánh dấu tháng có hoa. Tab tem cho phép dùng phím trái/phải hoặc Home/End để tìm lứa, rồi Enter/Space để chọn. Trang chỉ mở phần xem trước cho tab đang chọn. Dải ngày dùng ngày bắt đầu và ngày các mốc, ba mốc gần nhất dùng ảnh thumb đầu tiên của mỗi mốc. “Xem trọn câu chuyện lứa này” mở trang truy xuất tương ứng.

## Nguồn ảnh và trang 404 (lát 6)

[Mục phông chữ và biểu trưng](../../apps/web/src/features/catalog/credits-page.tsx) ghi nguồn phác thảo AI của [Starlit Bloom](workspace.md#mục-đích-và-cách-sử-dụng) và tách riêng tem lô do nhóm vẽ.

`/nguon-anh` chia phần Sunburst, Wikimedia Commons và giấy phép phông/biểu trưng. Danh sách Sunburst giữ nhóm nhận diện/tĩnh vật và nhóm ảnh dữ liệu. Trang 404 chung dùng ảnh lối hoa lúc chạng vạng và hai lối trở lại trang chủ hoặc danh mục, kể cả khi API sản phẩm, hồ sơ hoặc tin trả 404.

## Tiêu đề, tải lần đầu và lứa nổi bật (lát 7)

Trang chủ, danh mục, chi tiết và nguồn ảnh có tiêu đề thẻ trình duyệt riêng. Phần `<head>` nạp trước hai phông đọc chính. Thanh chip phân loại dành sẵn chiều cao trong lúc chờ API.

Truy vấn trang chủ giữ ứng viên đã công bố thuộc nhóm cắt cành hoặc bó/lẵng, ưu tiên sản phẩm ngoài dải sắc hoa. Khi các lô đã chọn chưa có lứa đang lớn hoặc sắp thu, truy vấn ưu tiên bổ sung một lứa đã bắt đầu và còn ngày thu theo giờ Việt Nam. Thay lô cùng nhà vườn nếu đã xuất hiện trong dải để giữ các vườn và sản phẩm khác nhau. Ảnh thẻ lấy từ mốc gần nhất có ảnh theo TK-15. API giữ cấu trúc cũ.

### Danh mục seed vòng sửa 3

Seed v5 chọn 8–12 quy cách ở mỗi nhà vườn và ưu tiên loại hoa chính. Mỗi quy cách có giá và đơn vị riêng. Sản phẩm dư được dọn cùng lô và ảnh seed, ngoại trừ bản ghi liên quan đơn hàng, lô do người dùng tạo, lô có ghi chép người dùng hoặc ảnh do người dùng tải. Phản hồi `GET /api/products` giữ cấu trúc hiện có. Đơn vị `cay` dùng cho giá cây giống trong dữ liệu seed.

### Cỡ ảnh theo khung đọc

Lưới hoa và thẻ trang chủ nhận URL `medium` từ đối tượng ảnh. `Photo` cho trình duyệt chọn giữa bản 480 và 960 px theo bề rộng và mật độ điểm ảnh. Banner cúc lấy vùng bông cao hơn trong ảnh gốc. Ảnh chi tiết có thể chọn bản lớn hơn.

### Lọc gọn và giá trên thẻ (TK-21)

Tìm kiếm có nút xóa từ khóa, chip loại hoa cuộn ngang và nút “Lọc” mở hộp thoại hai cột chứa dạng, kênh, đánh giá, nhà vườn và còn hàng (thứ tự chỉ hiện trong hộp thoại trên điện thoại vì máy tính đã có ô ngoài trang). Giá trên thẻ kèm đơn vị và dùng màu mực. Chi tiết sản phẩm giữ thẻ giá kraft. Người dùng có thể đổi bộ lọc từ bàn phím, đóng Sheet bằng Escape và quay lại nút đã mở. Query và API danh mục tiếp tục dùng cùng tham số. Khối “Người giữ mùa hoa” đọc thêm ảnh vườn, loại hoa chính và trạng thái ghé từ phản hồi hồ sơ đang dùng.

### Thẻ trạng thái và lịch mùa (TK-22)

Trang chủ đặt số `fieldStatus` vào ba thẻ liên kết, kèm biểu tượng và ý nghĩa của khoảng 14 hoặc 30 ngày. Số 0 vẫn hiển thị. Các thẻ mở danh mục hoặc tra cứu lô qua đường dẫn hiện có.

TK-39 thay danh sách mùa cũ bằng dải chọn 12 tháng và ảnh sản phẩm nhóm theo trạng thái mùa. Thông tin tháng và loài lấy từ `seasonCalendar` hiện có; màn hình không suy đoán mùa mới hay gọi endpoint lọc tháng.

Mỗi dòng là một điểm dừng bàn phím và đọc tên hoa cùng khoảng tháng. Liên kết dùng `/hoa?phan-loai=<slug>&thang=<tháng>`. Danh mục vẫn nhận URL cũ dùng `loai`.

Bản production ưu tiên ảnh mở đầu và tải trước nguồn phù hợp với độ rộng. Danh mục ưu tiên ảnh sản phẩm đầu tiên trong kết quả. [Kết quả đo](../frontend-redesign-fixes.md#vòng-sửa-3-18112026) dùng Lighthouse cấu hình điện thoại.

### Giá và trang chủ seed vòng sửa 4 (TK-25, TK-28)

Giá tham khảo theo **loài hoa**, không theo dạng bán. [village.ts](../../apps/api/src/database/seed/village.ts) giữ ba bảng khoảng giá (một cành, một chậu, một cây giống) cho mười một loại; mỗi giống nằm ở một vị trí riêng trong khoảng, bó và chậu tính từ giá cành và số cành mỗi bó. Cành ly khoảng 26.000–29.500 đ, cúc 3.500–6.500 đ, hồng 6.500–12.500 đ, họa mi 2.500–3.500 đ; cây giống và chậu có khoảng riêng. Kiểm thử đối chiếu từng giá với bảng và so trung vị giữa các loài.

`GET /api/home` chọn ba lứa nổi bật như TK-10 nhưng chỉ trong số lứa đã bắt đầu và chưa có ngày thu hoặc ngày thu không sớm hơn 30 ngày trước (TK-28), nên dải “Theo một lứa hoa” không còn lô thu từ nhiều tháng trước. Vẫn luôn thay một lứa bằng lứa đang lớn hoặc sắp thu khi bộ ba chưa có lứa nào như vậy. Cấu trúc phản hồi không đổi. Kiểm thử [home-season.test.mjs](../../tests/integration/home-season.test.mjs) đặt lứa thu 31 ngày (loại), 30 ngày (còn) và kiểm khi sang ngày hôm sau.

### Trang chủ vòng sửa 4 (TK-23, TK-27, TK-28)

- **Hero toàn màn hình** ([home.module.css](../../apps/web/src/features/catalog/home.module.css)): cao `100svh` (dự phòng `100vh`) ở mọi khổ, bỏ `max-height`, chỉ giữ `min-height: 520px` cho màn hình ngang rất thấp. Header trong suốt nằm đè lên hero nên đáy hero là đáy khung nhìn và mục “Tuần này ở Tây Tựu” bắt đầu ngay dưới màn hình đầu. Ảnh luôn phủ kín chiều ngang (`object-fit: cover`) kể cả màn hình rộng hơn 1.536 px: chấp nhận phóng nhẹ ảnh để không còn lề tím hai bên (trước đây ảnh bị giới hạn 1.536 px và mờ mép; đã bỏ theo phản hồi người dùng). Khổ hẹp giữ nguyên. `object-position` giữ dãy đèn và luống cúc trong khung ở ảnh dọc và ảnh ngang. Ở đáy hero có gợi ý “Cuộn xuống” (liên kết tới mục kế tiếp, mũi tên nhún nhẹ, đứng yên khi giảm chuyển động, ẩn ở màn hình thấp hơn 560 px).
- **Thẻ trạng thái và lịch mùa**: biểu tượng vẽ 28 px trong ô 52 px. Danh sách mùa trên điện thoại ghi đầu và cuối mùa từng hàng (“Th.10–Th.3”, “Quanh năm”); nhóm “Sắp vào mùa” ẩn khi không có loài nào thay vì hiện câu đệm.
- **Người giữ mùa hoa** chọn trong sáu vườn của `GET /api/home` vườn đang **mở cửa lúc này** (trạng thái từ `GET /api/map/artisans`), nếu không có thì vườn có lịch nhưng đang đóng; không chọn vườn tạm ngưng hay không đón khách.
- **Tên lô và đơn vị**: thẻ “Theo một lứa hoa” lấy loài và giống làm tiêu đề, “Lứa tháng 10/2026” làm dòng phụ. Dữ liệu `name` của lô giữ nguyên; [lot-name.ts](../../apps/web/src/features/traceability/lot-name.ts) tách tên theo mẫu “<loài giống> <quy cách> lứa tháng m/yyyy” khi hiển thị (có kiểm thử đơn vị), tên không theo mẫu dùng nguyên văn. [text.ts](../../apps/web/src/lib/text.ts) nối số và đơn vị (cm, cành, bó, chậu, đ, tháng…) bằng khoảng trắng không ngắt cho tên sản phẩm, giá và tên lô; `money()` cũng dùng khoảng trắng không ngắt trước “đ”.
- “Theo một lứa hoa” chỉ gồm lô đang lớn/sắp thu và lô đã thu trong 30 ngày (xem mục TK-28 ở trên).

## Vòng sửa 5 (20/11/2026 — S-1, S-2, S-7, S-8, S-10, S-11, S-13, TK-30, TK-31, TK-33, TK-35)

- **Khối mùa trên trang chủ:** TK-30 ban đầu thay ba ô KPI và bảng lịch nhiều màu bằng câu số liệu từ `fieldStatus`. TK-39 thay phần liệt kê cũ bằng dải chọn 12 tháng và ô ảnh loài nhóm theo mùa. [home-page.tsx](../../apps/web/src/features/catalog/home-page.tsx) chỉ dùng `seasonCalendar`, `seasonMonths`, sản phẩm và ảnh tĩnh vật sẵn có; đường dẫn mở bộ lọc phân loại đã có, không thêm API lọc tháng.
- **Đa dạng sắc hoa và khớp ảnh seed (S-1, S-2):** [CatalogHomeService](../../apps/api/src/modules/catalog/catalog-home.service.ts) (`pickSeasonalProducts`) chia vòng mỗi vườn tối đa một sản phẩm trước khi lấy lượt hai, ưu tiên khác phân loại và loại ảnh bìa trùng nội dung nhờ `MediaService.thumbDigest`. Bộ tạo/nạp seed ([generated-assets.ts](../../apps/api/src/database/seed/generated-assets.ts), [village.ts](../../apps/api/src/database/seed/village.ts)) khớp màu và loài sản phẩm (`extractColor` tách riêng tiền tố loài “Hồng …” khỏi tên màu), gán ảnh không trùng trong từng vườn; kiểm thử tại [home-season.test.mjs](../../tests/integration/home-season.test.mjs), [generated-assets.spec.ts](../../apps/api/src/database/seed/generated-assets.spec.ts) và [demo-enrichment.test.mjs](../../tests/integration/demo-enrichment.test.mjs).
- **Mùa hoa gọn và bố cục danh mục/sản phẩm (TK-31, TK-33, TK-35, S-7, S-8, S-10, S-11, S-13):** Thẻ hoa ([components.tsx](../../apps/web/src/features/catalog/components.tsx)) bỏ nhãn phủ “Đang mùa”, chỉ hiện dòng chữ dịu “Ngoài mùa” bên dưới giá khi trái mùa; chi tiết `/hoa/:slug` ([pages.tsx](../../apps/web/src/features/catalog/pages.tsx)) thay bảng 12 ô tháng bằng một dòng “Mùa hoa” (`formatProductSeason` trong [season.ts](../../apps/web/src/features/catalog/season.ts), kèm [season.test.ts](../../apps/web/src/features/catalog/season.test.ts)). Mục lô trên `/hoa/:slug` đổi tiêu đề sang “Các lứa gần đây” (TK-33), một lứa đặt tem và mốc nằm ngang (S-10), thông báo vườn căn thẳng lề (S-11). Banner tĩnh vật danh mục phủ kín khung (S-7), chip lọc xuống dòng từ `1.024 px` và cuộn ngang có mép mờ dưới ngưỡng qua [media-query.ts](../../apps/web/src/lib/media-query.ts) (S-8), tên vườn dưới `768 px` trong thẻ hiển thị chữ thường (S-13), thang cỡ chữ dùng token trong [style.css](../../apps/web/src/style.css) (TK-35).

## Lịch mùa và ảnh sản phẩm (TK-39, P-1 và P-5)

Trang chủ không còn lịch chọn tháng ([TK-58](#trang-chủ-từ-ruộng-đến-tay-bạn-tk-58tk-60-29122026)); hàng loại hoa đang mùa mở danh mục với `phan-loai` và tháng hiện tại. Vòng mùa cả năm ở [`/lang-hoa`](village.md). Sản phẩm nổi bật dùng ảnh bìa từ API.

## Vòng 10: đồng bộ danh sách sản phẩm và phân loại quản trị (22/11/2026)

Danh sách sản phẩm của nhà vườn ([catalog/manage.tsx](../../apps/web/src/features/catalog/manage.tsx)) và màn hình phân loại hoa của BQL ([admin-categories.tsx](../../apps/web/src/features/catalog/admin-categories.tsx)) dùng `ListRow`, `StatusPill`, `Notice` và bộ lọc tự áp dụng kèm chip + `Xóa bộ lọc` ([workspace.md](workspace.md)). Vòng 10.1 thống nhất kiểu nút phân trang ở `/hoa` ([pages.tsx](../../apps/web/src/features/catalog/pages.tsx)) qua `Pagination`, giữ bản nháp tìm kiếm + `replace: true` ở `ListFilters`, và bổ sung khóa phụ `id DESC` trong phân trang `listMyProducts` ([catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts)).

## Tối ưu trang chủ, bộ lọc `/hoa` và thao tác sản phẩm nháp

- **`GET /api/home` không còn waterfall trên trình duyệt ([catalog.controller.ts](../../apps/api/src/modules/catalog/catalog.controller.ts), [catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts), [home-page.tsx](../../apps/web/src/features/catalog/home-page.tsx)):** Controller đặt `Cache-Control: public, max-age=15, stale-while-revalidate=60`. Service chỉ select các cột cần thiết, lọc cửa sổ ngày của lứa nổi bật trực tiếp trong SQL, dùng `COALESCE(SUM(CASE WHEN ... THEN 1 ELSE 0 END), 0)` thay cú pháp PostgreSQL-only `FILTER` trong `homeFieldStatus`, và trả thêm trường bổ trợ `featuredArtisan` cùng `startDate`, `expectedHarvestOn`, `closedAt`, `artisan` trên từng phần tử `batches`. Nhờ đó trang `/` hiển thị mục “Người giữ mùa hoa” và “Theo một lứa hoa” từ một lần gọi `/api/home` mà không phải gọi thêm `/api/trace/:code`, `/api/artisans/:slug` hay `/api/map/artisans` (chỉ dự phòng khi thiếu dữ liệu).
- **Liên kết và bộ lọc `/hoa` ([home-page.tsx](../../apps/web/src/features/catalog/home-page.tsx), [components.tsx](../../apps/web/src/features/catalog/components.tsx), [pages.tsx](../../apps/web/src/features/catalog/pages.tsx)):** Trên trang chủ, phụ đề “Gửi yêu cầu báo giá” ở khối “Sắc hoa tháng N” và CTA “Yêu cầu báo giá” trên trang chi tiết `/hoa/:slug` chỉ mở liên kết cho khách mua / khách chưa đăng nhập; hai thẻ trạng thái lô đang trồng/sắp cắt dẫn về `/hoa?dang=cut`, còn thẻ đã thu dẫn tới `#theo-mot-lua-hoa` (hoặc `/tra-cuu` khi không có lô nổi bật). Thanh lọc `/hoa` nạp đủ mọi trang danh sách nhà vườn (`pageSize=48`, tối đa 10 trang) thay vì chỉ 48 vườn đầu, đồng thời hiển thị hàng chip bộ lọc đang bật (`Dạng`, `Nhà vườn`, `Sắp xếp`) có nút gỡ từng tiêu chí và “Xóa bộ lọc”. Đường dẫn breadcrumb phân loại trên `/hoa/:slug` bấm mở `/hoa?phan-loai=...`.
- **Quản lý sản phẩm nháp/tạm ẩn ([catalog/manage.tsx](../../apps/web/src/features/catalog/manage.tsx), [catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts)):** Sản phẩm chưa hiển thị và có `publicBatches === 0` hiển thị lối tắt “Tạo lô hoa mới” (`/quan-ly/lo?tao=1`) và nút `Xóa sản phẩm` (`DELETE /api/my/products/:id` có hộp thoại xác nhận). Khi xóa sản phẩm, service gỡ bản ghi ảnh trong giao dịch rồi xóa tệp vật lý sau commit qua `purgeFiles`. Tìm kiếm công khai/riêng tư thoát ký tự `LIKE` bằng `escapeLike`. Kiểm tra qua [review-fixes.test.mjs](../../tests/integration/review-fixes.test.mjs) và [review-fixes.spec.ts](../../tests/e2e/review-fixes.spec.ts).

## Bộ lọc mùa và tìm kiếm tiếng Việt

Bấm loại hoa đang mùa trên trang chủ để mở `/hoa?phan-loai=<slug>&thang=<tháng>`. Danh mục gửi `category` và `month` tới `GET /api/products`. API lọc đúng tháng trong `seasonMonths` và nhận cả `thang` hoặc tham số cũ `loai` khi gọi trực tiếp. Tham số `thu-hoach=growing` và `thu-hoach=harvest-soon` trên `/hoa` lọc sản phẩm theo lô công bố và mốc 14 ngày từ ngày Việt Nam. Tên nhà vườn trên thẻ hoa mở trang cửa hàng ở mọi kích thước màn hình.

Từ khóa có dấu và không dấu dùng cùng hàm PostgreSQL. Trong bộ lọc **Nhà vườn**, gõ để gọi `GET /api/artisans/options?q=...`. Giao diện chờ ngắn sau khi gõ rồi hiện dữ liệu từ máy chủ. Xem [CatalogService](../../apps/api/src/modules/catalog/catalog.service.ts).

## Danh mục hai kênh, bậc giá sỉ và biến thể sản phẩm (Phase 1)

- **Hai kênh & hộp mẫu (`FR-CAT-01..03`):** Thực thể `Product` ([catalog.entities.ts](../../apps/api/src/modules/catalog/catalog.entities.ts)) hỗ trợ `wholesaleEnabled`, `retailEnabled`, `retailPrice`, `isSampleBox`, bảng bậc giá sỉ `wholesaleTiers` (`{ minQty, unitPrice }[]`, chuẩn hóa và chặn trùng bậc qua [catalog-rules.ts](../../apps/api/src/modules/catalog/catalog-rules.ts)), cùng `totalSold` và đơn vị `cay`, `hop`.
- **Biến thể SKU (`product_variants`):** Nhà vườn (`artisan` hoặc `artisan_staff`) quản lý quy cách/biến thể qua `/api/my/products/:id/variants` (`GET/POST/PUT/DELETE`) tại `/quan-ly/san-pham` ([catalog/manage.tsx](../../apps/web/src/features/catalog/manage.tsx)). Trang chi tiết `/hoa/:slug` ([catalog/pages.tsx](../../apps/web/src/features/catalog/pages.tsx)) cho phép chọn biến thể (cập nhật giá, SKU, quy cách, tồn kho), xem bảng giá sỉ theo bậc số lượng, nhãn kênh bán lẻ/hộp mẫu và điểm đánh giá nhà vườn.
- **Lọc và sắp xếp mở rộng trên `/hoa` (`GET /api/products`):** Hỗ trợ `channel=wholesale|retail|sample` (`?kenh=`), `minRating` (`?danh-gia=`), `inStockOnly=1` (`?con-hang=1`), và sắp xếp `best_selling` (`Bán chạy`), `top_rated` (`Đánh giá cao`, nối `farm_metrics`) trong [components.tsx](../../apps/web/src/features/catalog/components.tsx).

Trên chi tiết hoa, khách có thể chọn biến thể bán lẻ đang hoạt động, số lượng và thêm vào giỏ. Giá và tồn trong giỏ được tính từ dữ liệu hiện hành khi đọc hoặc đặt mua. [Luồng mua lẻ](retail.md)

## Tóm tắt bảng giá sỉ trên trang chủ (Phase 4)

- Khối **Mua sỉ cho cửa hàng, sự kiện** trên trang chủ hiển thị bốn khung giá (`HomePriceSnapshot`) của tuần mới nhất từ `GET /api/price-board`, kèm liên kết tới `/gia-hoa`. Giá chỉ hiện khi bảng thuộc tuần này hoặc tuần liền trước. Dữ liệu mẫu mở rộng tại `seed/commercial-phase4.ts`. Xem [community.md](community.md).

## Trải nghiệm công khai v2: trang chủ theo nhu cầu, `/lang-hoa` và xem nhanh (Việc 2, 02/12/2026)

- **Trang chủ ([home-page.tsx](../../apps/web/src/features/catalog/home-page.tsx)):**
  - Ảnh lên đèn thay đổi theo mùa tính theo ngày Việt Nam (`brand-hero-season-{xuan,he,thu,dong}` và biến thể `-tall` qua `BrandImage`). Cả máy tính và điện thoại đều cho chọn bốn cảnh theo giờ. Mỗi ảnh có mô tả riêng, tên địa điểm chỉ đọc một lần. Hiệu ứng chuyển ảnh (`img.animate`, 420 ms) chỉ chạy khi thao tác bằng con trỏ; khi đổi cảnh bằng bàn phím (`Tab` + `Enter`/`Space`) hoặc bật giảm chuyển động, hiệu ứng đang chạy được hủy và ảnh mới hiển thị tức thì.
  - Thứ tự các mục dưới hero theo [TK-58…TK-60](#trang-chủ-từ-ruộng-đến-tay-bạn-tk-58tk-60-29122026). “Một ngày ở Tây Tựu” nằm ở [trang làng](village.md).
  - Ô lớn và các ô đầu của “Sắc hoa” không lấy cây giống khi còn hoa: `bloomsFirst` trong [season.ts](../../apps/web/src/features/catalog/season.ts) đưa sản phẩm `form = seedling` xuống cuối, giữ thứ tự còn lại của API. `seasonal.products` của `GET /api/home` cũng không gồm cây giống ([catalog-home.service.ts](../../apps/api/src/modules/catalog/catalog-home.service.ts), kiểm tra ở [home-season.test.mjs](../../tests/integration/home-season.test.mjs)); điều kiện “đủ bốn sản phẩm đang mùa” chỉ đếm hoa.
  - Danh mục `GET /api/products` không kèm `sort` (mục **Mới nhất** mặc định) xếp cây giống sau mọi dạng hoa, trong mỗi nhóm mới nhất trước. Gửi `sort=newest` vẫn xếp thuần theo ngày tạo. Kiểm tra ở [catalog-traceability.test.mjs](../../tests/integration/catalog-traceability.test.mjs).
  - Trong [style.css](../../apps/web/src/style.css), `.reveal` giữ `opacity: 0.94 -> 1` kết hợp `translateY(14px -> 0)` khi cuộn để mọi khối dưới nếp gấp vẫn hiển thị đầy đủ trên ảnh chụp toàn trang, máy in hoặc khi nhảy neo, và tắt hoàn toàn chuyển động khi bật `prefers-reduced-motion: reduce`.
- **Trang `/lang-hoa` có nguồn trích dẫn TK-13 ([village-page.tsx](../../apps/web/src/features/village/village-page.tsx), [village-content.ts](../../apps/web/src/features/village/village-content.ts)):** Trình bày lịch sử làng nghề bằng `Timeline`, hộp thông tin hành chính/tọa độ, bốn nét đặc sắc (cúc thắp đèn ban đêm, nhà lưới trồng hoa ly, chợ hoa đêm, bó giấy kraft), `SeasonWheel`, khoảnh khắc nhật ký thật từ `GET /api/home` và mục `#nguon` ghi rõ 8 nguồn đối chiếu `[1]..[8]` (VTV, Báo Hà Nội Mới, Báo Nhân Dân, Dân Trí, Tuổi Trẻ/PLO, VietNamNet, VOV, Nghị quyết 1656/NQ-UBTVQH15). Số liệu không có nguồn xác thực được lược bỏ.
- **Danh mục `/hoa` & chi tiết `/hoa/:slug` ([components.tsx](../../apps/web/src/features/catalog/components.tsx), [pages.tsx](../../apps/web/src/features/catalog/pages.tsx)):** Phần đầu `/hoa` dùng dải hero gọn theo mùa; thẻ sản phẩm hiển thị ảnh bìa kèm ảnh hover `hoverCover` khi di chuột trên thiết bị hỗ trợ hover, nhãn `'Có nhật ký lô'` khi `hasBatch` đúng và nút `Xem nhanh` mở `ProductQuickView` ngay không rời trang danh mục; chi tiết `/hoa/:slug` giữ cột mua dính và thẻ **Từ vườn** có triện `Seal` BQL.
- **Mở rộng API chỉ đọc & OpenAPI ([catalog.service.ts](../../apps/api/src/modules/catalog/catalog.service.ts), [openapi.json](../openapi.json)):** `GET /api/home` trả thêm `openFarms`, `artisans` (`story`, `mainCategory`, `visit`, `verified`), `experiences`, `moments`, `reviews`; `GET /api/products` trả thêm `hoverCover` và `hasBatch`. Dữ liệu giữ nguyên quyền công khai và kiểm tra tương thích với seed qua [demo-enrichment.test.mjs](../../tests/integration/demo-enrichment.test.mjs) và [home-season.test.mjs](../../tests/integration/home-season.test.mjs).

## Hoàn thiện trang công khai (Việc 4, 04/12/2026)

- **Từ thẻ sang trang sản phẩm:** bấm ảnh thẻ ở trang chủ hoặc danh mục thì ảnh phóng sang ảnh lớn của trang chi tiết (trình duyệt hỗ trợ View Transitions). [ProductPhotoLink](../../apps/web/src/features/catalog/product-photo-link.tsx) nạp trước `GET /api/products/:slug` bằng cùng [productQuery](../../apps/web/src/features/catalog/api.ts) với trang đích (`staleTime` 30 giây), nên không gọi hai lần. Giảm chuyển động thì chuyển trang tức thì.
- **Ảnh khoảnh khắc:** trang chủ và `/lang-hoa` không dùng trùng ảnh, mỗi công đoạn nhật ký chỉ lấy một ảnh ([moments.ts](../../apps/web/src/features/village/moments.ts), [moments.test.ts](../../apps/web/src/features/village/moments.test.ts)). Hero đúng mùa được preload.
- **Danh mục:** dải đầu trang dùng ảnh hero theo mùa.
- **Khoảnh khắc ở `/lang-hoa`:** dải ảnh giữ khung 4:3; trước đó ảnh bị kéo cao theo thuộc tính `height` nên phóng nhòe.
- **Chân trang:** cả hai biến thể dùng liên kết “Nguồn ảnh & giấy phép” dẫn tới `/nguon-anh`.
- **Tiền:** [format.ts](../../apps/web/src/lib/format.ts) giữ số và ký hiệu ₫ không bị tách dòng.
- Kiểm tra: `typecheck`, unit test và kịch bản demo ở 1.440/390 px; kết quả tại [development](../development.md#ket-qua-viec-4).

## Tìm từ thanh điều hướng

Bấm kính lúp để mở ô tìm ngay trong [thanh điều hướng](../../apps/web/src/components/chrome.tsx). Nhấn Enter để mở `/hoa?tim=…`, chuỗi rỗng mở danh mục. Escape trả tiêu điểm cho nút vừa mở. Tìm hoa và mã lô giữ hai giá trị riêng trong lúc thanh còn gắn trên trang. Ảnh đầu trang và lời dẫn xuất hiện lần lượt, ảnh thẻ sang trang chi tiết chỉ dùng chuyển cảnh khi bấm bằng con trỏ và không bật giảm chuyển động. Dùng Tab rồi Enter để đến tiêu đề chi tiết ngay.

## Phân biệt mẫu thử và hàng thường

Ở [quản lý sản phẩm](../../apps/web/src/features/catalog/manage.tsx), bật hộp mẫu trên sản phẩm và đánh dấu từng quy cách mẫu. Cùng một hoa có thể bán bó thường và hộp thử. [Truy vấn thẻ hoa](../../apps/api/src/modules/catalog/retail-offer.ts) dùng đúng giá và đơn vị của quy cách mẫu khi lọc hộp mẫu. Xem nhanh và mở chi tiết giữ lựa chọn mẫu. Giỏ và đơn ghi nhận mẫu khi cả hai cờ đều bật. Trên điện thoại, trang chủ có lối tắt tới lứa hoa và các dãy thẻ có thể vuốt ngang.

## Giao diện quản lý sản phẩm và phân loại (20/12/2026)

- **Bảng sản phẩm nhà vườn** ([manage.tsx](../../apps/web/src/features/catalog/manage.tsx), [manage.module.css](../../apps/web/src/features/catalog/manage.module.css)): hỗ trợ sắp xếp theo tên sản phẩm, giá bán, tồn kho và trạng thái trực tiếp trên tiêu đề cột (`aria-sort`) kết hợp phân trang `ListPager`.
- **Cảnh báo thiếu phân loại**: sản phẩm ở trạng thái `visible` nhưng chưa có biến thể hoạt động (`variantCount === 0`) hiển thị nhãn cảnh báo `"Chưa có phân loại để bán"` thay vì `"Đang hiển thị"` để chủ vườn nhận biết sản phẩm chưa thể đặt mua.
- **Hiển thị trên điện thoại (`<= 720 px`)**: thay thẻ 9 dòng bằng thẻ gọn gồm ảnh, tên sản phẩm, khoảng giá sỉ/lẻ, dạng hoa, số phân loại, tồn kho, trạng thái và menu thao tác (`ActionMenu`), kèm thanh chọn tiêu chí và chiều sắp xếp.
- **Thông báo và nút thao tác**: kết quả lưu sản phẩm, biến thể và phân loại hoa ([admin-categories.tsx](../../apps/web/src/features/catalog/admin-categories.tsx)) hiển thị bằng toast (`notify.success`); liên kết phụ (xem triển lãm, tạo lô hoa mới) dùng `ActionLink tone="quiet"` và nút xóa bậc giá dùng `tone="dangerQuiet"`.

## Dữ kiện tách khỏi dòng chữ trên trang công khai (20/12/2026)

Chỉ thay cách trình bày (dùng [FactList](../../apps/web/src/components/fact-list.tsx), nhãn tĩnh `StatusPill`, `StatusDot`, `Notice`), không đổi dữ liệu:

- **Nguồn ảnh** ([credits-page.tsx](../../apps/web/src/features/catalog/credits-page.tsx)): phần mở đầu là lưới Số ảnh, Mô hình, Giấy phép (CC0 1.0), Phạm vi kèm một câu về điều không khẳng định; xử lý ảnh Wikimedia và phông chữ cũng thành nhãn/giá trị. Danh sách Wikimedia nằm trong mục thu gọn; mỗi ảnh gồm tiêu đề liên kết, nhãn tác giả (cắt ~80 ký tự, đủ chữ ở `title`) và nhãn giấy phép. Số ảnh lấy từ dữ liệu, không ghi cứng.
- **Trang chủ** ([home-page.tsx](../../apps/web/src/features/catalog/home-page.tsx)): mục **Người trồng hoa** ghi hoa chính và số đời làm hoa; lứa nổi bật hiển thị giai đoạn bằng `StatusDot` (chấm đặc: đang chăm, vòng rỗng: đã thu hoạch).
- **Chi tiết hoa** ([pages.tsx](../../apps/web/src/features/catalog/pages.tsx)): khung Mua sỉ nêu mức đặt tối thiểu thành hàng riêng; câu giải thích giá thực tế do nhà vườn xác nhận nằm trong mục thu gọn “Giá thực tế được xác định thế nào?”, bảng bậc giá giữ nguyên.
- **Gian hàng nhà vườn** ([artisans/pages.tsx](../../apps/web/src/features/artisans/pages.tsx)): cột “Giờ đón khách” gồm trạng thái, các hàng Hôm nay/Phí tham quan/Điện thoại (liên kết `tel:` khi chỉ gồm chữ số), khối trích “Lưu ý của chủ vườn” và dòng chú thích múi giờ ngay trong mục giờ cả tuần. Chứng nhận có nhãn “Đã xác minh bởi BQL” hoặc “Nhà vườn tự cung cấp” cạnh tên cùng ba dữ kiện Đơn vị cấp/Ngày cấp/Hết hạn; thẻ lứa hoa có mã lô dạng nhãn và hai hàng Còn lại/Dự kiến thu. Trang lô ([lot-page.tsx](../../apps/web/src/features/traceability/lot-page.tsx)) dùng cùng cách trình bày cho chứng nhận và khối “Người trồng”.

## Thêm loại hoa từ nút đầu trang (22/12/2026)

Trên `/quan-tri/loai-hoa`, nút "Thêm phân loại" ở đầu trang mở biểu mẫu; lưu xong biểu mẫu tự đóng, hoặc bấm "Đóng". Đổi tên và xóa vẫn nằm trong menu dòng. API không đổi ([admin-categories.tsx](../../apps/web/src/features/catalog/admin-categories.tsx)).

## Bố cục trang (23/12/2026)

Trang tạo/sửa sản phẩm chia biểu mẫu và cột phải (thẻ hoa xem trước như ở danh mục, bật/tắt hiển thị); thanh lưu dính đáy. Thêm/sửa biến thể mở trong ngăn kéo.

## Chuyển động bộ lọc kênh, giữ khung kết quả, chuyển cảnh sản phẩm và đổi cảnh trang chủ (26/12/2026)

- **Thanh chọn kênh `Tất cả / Mua lẻ / Mua sỉ / Hộp mẫu`** ([channel-tabs.tsx](../../apps/web/src/features/catalog/channel-tabs.tsx), [use-choice-highlight.ts](../../apps/web/src/lib/use-choice-highlight.ts), [market.module.css](../../apps/web/src/features/catalog/market.module.css)): dùng chung hook `useChoiceHighlight` (dùng chung với `Segmented`) để thay việc từng nút tự chuyển màu nền/chữ (dễ tụt tương phản ở giữa nhịp) bằng một lớp nền tím (`--night`) có chữ trắng đặt trên lớp nhãn cố định, cắt bằng `clip-path: inset(… round 999px)` theo đúng hình học thực của nút đang chọn (`getBoundingClientRect()`). Lớp phụ dùng `<span>` trong vùng `aria-hidden="true"` và `pointer-events: none` nên không nhân đôi nút tương tác hay tên truy cập. Khi bấm bằng con trỏ, nền lướt hai chiều trong 180 ms (`--ease-in-out`) và đổi hướng liên tục nếu bấm nhanh; không trượt khi mở sẵn URL, dùng bàn phím, bật `prefers-reduced-motion: reduce` hoặc khi thay đổi kích thước khung nhìn (và bỏ qua báo lại của `ResizeObserver` khi hình học không đổi); hover chỉ bật trong `@media (hover: hover) and (pointer: fine)` nên không dính trên màn cảm ứng; ở `@media (forced-colors: active)`, ẩn lớp `clip-path` và đánh dấu trực tiếp nút đang chọn bằng màu hệ thống.
- **Giữ khung kết quả và chỉ số thẻ hoa trên Chợ hoa** ([pages.tsx](../../apps/web/src/features/catalog/pages.tsx), [components.tsx](../../apps/web/src/features/catalog/components.tsx), [market.module.css](../../apps/web/src/features/catalog/market.module.css)): `ProductCard` tách điểm đánh giá thành thẻ sao hổ phách (`.ratingBadge` kèm số lượt) và gom toàn bộ nhãn phụ (`Giá sỉ tham khảo`, `Có nhật ký lô`, `Có bán sỉ`, `Ngoài mùa`) vào cùng một dải thẻ `.metaTags` cố định chiều cao `22 px` ngay dưới dòng giá một dòng để mọi thẻ cùng hàng thẳng đều cả giá, nhãn phụ lẫn nút thao tác tròn đồng nhất trên máy tính (nút chữ dài của thẻ đầu chỉ dùng cho thẻ nổi bật toàn bề ngang trên điện thoại `≤ 767 px`). `CatalogPage` dùng `placeholderData: keepPreviousData` cho truy vấn `['products', …]` để không gỡ lưới sang `<Loading />` khi đổi kênh/lọc/phân trang, giữ ổn định chiều cao trang (ngăn chân trang trồi vào khung nhìn) và giữ nguyên nút `<img>` của sản phẩm trùng giữa hai kênh. Trong lúc truy vấn mới chưa về (`isPlaceholderData`), lưới và phân trang nhận thuộc tính `inert` (`aria-busy="true"`), thẻ `ProductCard` (`stale={true}`) giữ nguyên cấu trúc dòng chữ quy cách, giá và dải nhãn phụ (`.inlineSpecStale`, `.offerStale` với thanh giữ chỗ `::before` thuần CSS) nên chiều cao mỗi hàng không dịch dọc (`0 px` trên 320/390/1.440 px) mà vẫn ẩn hoàn toàn giá cũ và nút thao tác của kênh cũ; khi chậm quá 120 ms, dòng trạng thái cục bộ hiển thị `"Đang cập nhật danh sách hoa…"` (tải lần đầu chưa có dữ liệu dùng `CatalogSkeleton` thay vì `<Loading />`). Trạng thái lỗi (`ErrorState` kèm Thử lại), rỗng (`Empty` kèm Xóa bộ lọc), đổi kênh nhanh (hủy request cũ qua `AbortSignal`), lùi lịch sử và chuyển tiêu điểm sau khi trang mới tải xong đều được giữ nguyên. Ở khung nhìn `1.080–1.679 px`, bỏ ngoại lệ riêng cho `data-channel="wholesale"` để bố cục hàng đầu ổn định giữa các kênh trong khi thẻ vẫn giữ đầy đủ giao diện mua sỉ (`Giá sỉ tham khảo`, nút `Xem nhanh`).
- **Chuyển cảnh thẻ hoa ↔ trang chi tiết `/hoa/:slug`** ([product-photo-link.tsx](../../apps/web/src/features/catalog/product-photo-link.tsx), [card-transition.tsx](../../apps/web/src/components/card-transition.tsx), [ui.tsx](../../apps/web/src/components/ui.tsx), [pages.tsx](../../apps/web/src/features/catalog/pages.tsx)): khi mở chi tiết hoa từ ảnh hoặc tên ở Chợ hoa hay trang chủ, bộ điều khiển dùng chung `warmHeroQuery`/`isHeroQueryReady` tải trước JSON chi tiết và ảnh cỡ vừa vào bộ nhớ đệm LRU tối đa 64 ảnh (ảnh lỗi bị gỡ để lần sau tự thử lại, không tải sẵn bản `large` khi rê chuột). Nếu cả dữ liệu lẫn ảnh `medium` đã sẵn sàng, thao tác bằng con trỏ và không bật giảm chuyển động, chỉ riêng thẻ `<img>` (`product-hero`) nối sang ảnh chính trang chi tiết trong `220 ms` (`--ease-in-out`); header đứng yên và không crossfade toàn trang. Thành phần `Photo` dựng ngay bản `medium` đã nạp sẵn rồi nâng nền lên bản `large` sau khi tải xong. Khi mạng chậm hoặc ảnh chưa sẵn sàng, điều hướng đi ngay không trì hoãn và dựng `ProductPlaceholder` giữ khung ảnh và tiêu đề. Nhấn **Quay lại** khôi phục vị trí cuộn, tiêu điểm ban đầu và thu ảnh về đúng thẻ khi thẻ đang trong khung nhìn.
- **Đổi ảnh thu nhỏ và dải tab lứa hoa trên `/hoa/:slug` và Xem nhanh** ([pages.tsx](../../apps/web/src/features/catalog/pages.tsx), [quick-view.tsx](../../apps/web/src/features/catalog/quick-view.tsx), [catalog.module.css](../../apps/web/src/features/catalog/catalog.module.css), [quick-view.module.css](../../apps/web/src/features/catalog/quick-view.module.css)): khi bấm đổi ảnh thu nhỏ bằng con trỏ, ảnh chính chuyển mờ `160 ms` (`--ease-out-soft`, chỉ bật sau khi đổi ảnh để không ảnh hưởng pha mở đầu hay `ViewTransition`) và nút thu nhỏ đang chọn nâng viền mượt; khi sản phẩm có từ hai lứa trở lên, dải tab **Các lứa gần đây** dùng [useTabStrip](../../apps/web/src/lib/use-active-in-view.ts) và [TabIndicator](../../apps/web/src/components/tabs.tsx) để trượt vạch chọn và tự cuộn vừa đủ trên điện thoại.
- **Đổi cảnh theo giờ trên trang chủ** ([home-page.tsx](../../apps/web/src/features/catalog/home-page.tsx)): ghi nhận nguồn thao tác con trỏ hay bàn phím trên bốn nút giờ; khi kích hoạt bằng bàn phím hoặc khi `prefers-reduced-motion: reduce`, hủy animation đang chạy và không gọi `img.animate` 420 ms, đồng thời giữ nguyên ảnh hiện tại và hiệu ứng crossfade 420 ms cho con trỏ.
- **Kiểm tra hồi quy**: bộ kiểm thử Playwright [market-motion.spec.ts](../../tests/e2e/market-motion.spec.ts) và [public-motion.spec.ts](../../tests/e2e/public-motion.spec.ts) bao phủ thanh chọn kênh (320/390/1.440 px, hai chiều, đảo hướng giữa nhịp, hover cảm ứng, URL sẵn, bàn phím, giảm chuyển động, `forced-colors`), lọc độ trễ mô phỏng `+350 ms` với lệch dọc ảnh `<= 0,5 px`, giữ ảnh, lưới mua sỉ, phân trang, nút Quay lại, rỗng/lỗi, đổi cảnh trang chủ và chuyển cảnh ảnh `product-hero` (kể cả ca ảnh `medium` lỗi 503 rồi thử lại).

## Trang chủ “Từ ruộng đến tay bạn” (TK-58…TK-60, 29/12/2026)

Khách mới mở `/` để biết đang có hoa gì, hoa đến từ đâu và bước tiếp theo là gì. Mỗi mục có một bố cục riêng, đi từ hoa, câu chuyện của lứa hoa, người trồng, đến ghé vườn và mua sỉ.

| Mục | Khách thấy và làm được gì | Dữ liệu |
| --- | --- | --- |
| Hero | Ảnh theo mùa, bốn cảnh theo giờ, số nhà vườn, hai nút chính | `stats.artisans` |
| Sắc hoa tháng N | Hàng loại hoa đang mùa mở danh mục đã lọc; một hoa mua lẻ ở ảnh lớn, bốn hoa khác ở thẻ nhỏ, đều có **Xem nhanh** | `seasonal`, `seasonCalendar` |
| Theo một lứa hoa | Ảnh lớn có tem lô, tối đa bốn mốc nhật ký có ảnh và ngày, nút đọc nhật ký hoặc tra mã lô | `batches[].milestones` |
| Người trồng hoa | Lời kể của một chủ vườn và ba vườn khác | `featuredArtisan`, `artisans` |
| Ghé thăm nhà vườn | Ba trải nghiệm với giá, thời lượng, khung giờ gần nhất, số chỗ; điện thoại cũng hiện đủ ba | `experiences` |
| Khách kể lại, Mua sỉ | Dải thẻ nhận xét nền trong suốt tự lướt sang trái và mờ dần hai mép (tối đa 12 đánh giá đa dạng nhà vườn/người mua, đặt trong ngoặc kép), ngay dưới là khối mua sỉ có giá tham khảo và nút gửi yêu cầu báo giá | `reviews`, `GET /api/price-board` |
| Hẹn bạn ở Tây Tựu | Bản đồ, trang làng, số vườn đang mở cửa, một tin mới | `fieldStatus.openFarms`, `news` |

**Frontend.** [home-page.tsx](../../apps/web/src/features/catalog/home-page.tsx) giữ hero, trạng thái tải, lỗi và thứ tự mục. [home-sections.tsx](../../apps/web/src/features/catalog/home-sections.tsx) chứa các mục và gắn [HomeReviewCarousel](../../apps/web/src/features/catalog/review-carousel.tsx) cho phần **Khách kể lại**. Nút **Gửi yêu cầu báo giá** chỉ hiện với khách chưa đăng nhập và thành viên.

- **Loại hoa đang mùa** do `categoriesInSeason` trong [season.ts](../../apps/web/src/features/catalog/season.ts) lọc từ `seasonCalendar` theo tháng hiện tại, bỏ nhóm “Hoa khác”. Điện thoại vuốt ngang hàng này. Lịch cả năm chỉ có ở `/lang-hoa`; bộ lọc tháng nằm trong danh mục `/hoa`.
- **Lứa nổi bật** là lứa đầu tiên còn đang chăm (`isLotOngoing`). Lô quá ngày dự kiến mà chưa đóng chỉ đứng đầu khi không còn lứa nào khác; thứ tự do API trả về không đổi.
- **Khách kể lại.** Hiển thị tối đa 12 đánh giá xác thực (ưu tiên đa dạng người mua và nhà vườn) thành dải thẻ kính trong suốt (`backdrop-filter: blur(10px)`) tự lướt liên tục sang trái bằng hoạt ảnh CSS `transform: translate3d(0, 0, 0) → translate3d(-50%, 0, 0)` trên GPU, kèm mặt nạ `mask-image` làm mờ dần khi thẻ đi qua hai mép khung. Mỗi thẻ đặt nhận xét trong dấu ngoặc kép `“…”`, hiển thị dải 5 sao, ngày, huy hiệu chữ cái tên khách và liên kết tới nhà vườn (vùng chạm tối thiểu 44 px). Lời khách, dấu ngoặc trang trí và chữ cái tên dùng `--font-body` (Momo Trust Sans), không dùng Phudu vì phông này chỉ có chữ in hoa. Hỗ trợ tạm dừng khi rê chuột (chỉ thiết bị có con trỏ chính xác), khi nhận tiêu điểm bàn phím và chuyển về thanh cuộn ngang tĩnh khi người dùng bật `prefers-reduced-motion: reduce`. Bản lặp thị giác gắn `aria-hidden="true"` và không tạo liên kết trùng.
- **Nội dung có hạn.** Khối mua sỉ đặt thành thẻ ngang hai cột trên máy tính (ảnh bó hoa giấy kraft bên trái, nội dung và tối đa bốn khung giá bên phải) và xếp dọc trên màn nhỏ. Giá sỉ ẩn khi bảng cũ hơn tuần liền trước ([price-board-week.ts](../../apps/web/src/features/community/price-board-week.ts)). Tin chỉ lấy trong 14 ngày và bỏ chuyên mục giá vật tư, lịch cúp điện nước vì dành cho người trồng. Khi không có tin phù hợp, trang hiện liên kết **Đọc tin làng**.

- **Độ nét ảnh.** Trang chủ chỉ tải bản vừa (960 px) của ảnh sản phẩm. Ảnh hoa lớn vì vậy cao cố định 360 px trên điện thoại và bị giới hạn chiều cao trên máy tính; đổi tỷ lệ khung thì phải chạy lại [public-review.spec.ts](../../tests/e2e/public-review.spec.ts) để kiểm ảnh không bị phóng quá mức.

**Backend.** `GET /api/home` ([catalog-home.service.ts](../../apps/api/src/modules/catalog/catalog-home.service.ts)) trả thêm `batches[].milestones`: các mốc **có ảnh**, từ cũ đến mới, gồm `id`, `stage`, `doneOn`, `cover`. Dịch vụ đã đọc các mốc này để chọn ảnh bìa nên không phát sinh truy vấn, và trang chủ không phải gọi `/api/trace`. `reviews` ([catalog-home-sections.service.ts](../../apps/api/src/modules/catalog/catalog-home-sections.service.ts)) đọc 24 đánh giá mới nhất và chọn tối đa 12 dòng, ưu tiên đa dạng người mua và nhà vườn trước khi giữ thứ tự thời gian. Quyền và phạm vi công khai giữ nguyên.

Ví dụ: khách mở trang chủ → API chọn ba lô công khai và gắn các mốc có ảnh → trang lấy lô còn đang chăm, trải tối đa bốn mốc từ đầu đến cuối lứa → khách bấm **Đọc nhật ký lứa này** → trang `/lo/<mã lô>`.

**Kiểm tra.** Mở `/` ở 390, 768, 1.024 và 1.440 px; bấm một loại hoa để mở danh mục đã lọc và thử lướt/bấm nút chuyển thẻ nhận xét. Kiểm thử tự động: [season.test.ts](../../apps/web/src/features/catalog/season.test.ts), [review-carousel.test.ts](../../apps/web/src/features/catalog/review-carousel.test.ts), [price-board-week.test.ts](../../apps/web/src/features/community/price-board-week.test.ts), [home-season.test.mjs](../../tests/integration/home-season.test.mjs), [signature.spec.ts](../../tests/e2e/signature.spec.ts), [public-review.spec.ts](../../tests/e2e/public-review.spec.ts). Ảnh chụp: `npm run ui:report -- --only pub-home`.
