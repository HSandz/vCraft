# Hướng dẫn phát triển

## Trạng thái và môi trường

Ngày 21/11/2026: backend NestJS/PostgreSQL và giao diện theo vai trò đã triển khai trên API thật qua vòng 6 đến vòng 9 ([kết quả vòng 9](#ket-qua-vong-9)); build/unit/integration/E2E local đã chạy. Trạng thái coverage cùng các giới hạn còn lại ở [coverage](coverage.md) và [docs tính năng](features/README.md).

| Công cụ          | Phiên bản / điều kiện                                                            |
| ---------------- | -------------------------------------------------------------------------------- |
| Node.js          | 26.13.1 LTS, ghim trong [.nvmrc](../.nvmrc) và [.node-version](../.node-version) |
| npm              | 11.20.0 kèm Node trên; npm workspaces, một [lockfile](../package-lock.json)      |
| Docker + Compose | Docker daemon hoạt động; đã chạy trên Docker 29.7.2, Compose 5.4.0               |
| PostgreSQL       | 18.7, image dòng 18 ghim digest trong [compose.yaml](../compose.yaml)            |
| Python           | 3.10+ cho kiểm tra repo; CI dùng 3.12                                            |

### Chạy trên máy hiện tại

Node 26 được cài riêng ở thư mục người dùng, đã đối chiếu SHA-256 với `SHASUMS256.txt` của nodejs.org. Không thay Node 25 hoặc cấu hình shell chung. Mỗi terminal mới, từ gốc repo:

```bash
export PATH="$HOME/.local/share/vcraft/node-v26.13.1-linux-x64/bin:$PATH"
node --version
npm --version
npm run db:up
npm run dev
```

Máy này đã có dependency, `.env` riêng, migration và dữ liệu demo. Mở **http://127.0.0.1:5173** (Vite chuyển `/api` sang API ở cổng 3000). Dừng web/API bằng Ctrl+C; `npm run db:down` dừng hai CSDL nhưng giữ volume phát triển.

<a id="cau-hinh-email"></a>

### Cấu hình email và Mailpit (QT-TK-08)

`compose.yaml` có thêm dịch vụ `mailpit` (image ghim digest) cùng `npm run db:up`: máy chủ SMTP thật ở `127.0.0.1:1025`, giao diện đọc thư ở http://127.0.0.1:8025, thư chỉ nằm trong bộ nhớ container. [.env.example](../.env.example) đã có biến SMTP trỏ vào Mailpit; sao chép chúng vào `.env` để `npm run dev` hiện form email ở `/quen-mat-khau` (mở thư ở giao diện Mailpit). Không đặt biến SMTP thì trang chỉ hiện hướng dẫn nhờ BQL cấp mật khẩu tạm. E2E luôn đặt SMTP trỏ vào Mailpit và `PUBLIC_BASE_URL=http://127.0.0.1:3100` ở [playwright.config.ts](../playwright.config.ts), rồi đọc liên kết từ `GET /api/v1/search` và `/api/v1/message/:id` của Mailpit. Kiểm thử tích hợp không cần Mailpit: bộ gửi thư được tiêm qua `AppOptions.mailTransport`. Trên máy chủ thật dùng nhà cung cấp SMTP riêng; không đưa khóa vào repo.

<a id="demo"></a>

### Dữ liệu demo và cách trình diễn

```bash
npm run db:migrate
npm run db:seed:demo            # Demo nền + bộ mở rộng Sunburst (từ chối nếu đã nạp)
npm run db:seed -- --refresh-demo  # bù lịch, vé, nhận xét, hội thoại, bảng giá và các ca hủy/hoàn tiền còn thiếu trên máy cục bộ
npm run db:seed -- --enrich-demo   # bổ sung dữ liệu/ảnh, giữ tài khoản, QR và đơn hiện có
npm run db:seed -- --demo --force   # xóa dữ liệu nghiệp vụ và ảnh rồi dựng lại demo
npm run db:seed                 # chỉ tài khoản BQL và 11 phân loại hoa (idempotent)
```

Khi dựng tình huống giao hàng, [bộ bổ sung giao dịch demo](../apps/api/src/database/seed/enrichment-transactions.ts) chọn lô cùng loại hoa, cùng đơn vị, còn nhận đơn và đủ tồn khả dụng. Lô giao ngay phải có thể thu ở ngày chạy tình huống. Với phần hẹn giao sau, hệ thống xét ngày cam kết. Thứ tự chọn có thêm mã lô để hai lô tạo cùng lúc không làm thay đổi kết quả giữa các lượt dựng dữ liệu.

Dữ liệu demo được nạp qua **chính các service nghiệp vụ** với đồng hồ giả (nhờ đó có yêu cầu “Không thành” và phần phân bổ “Trễ hạn” thật), đánh dấu bằng khóa `demo` trong bảng `application_metadata`; footer hiển thị “Dữ liệu demo” từ `/api/health/meta`, kể cả chân trang gọn của khu làm việc. Seed thương mại cho vườn cúc Ông Lâm có đơn lẻ hoàn tất, đánh giá xác minh, khiếu nại đơn lẻ đang mở và khiếu nại sỉ. Tên người, nhà vườn, số điện thoại đều hư cấu. Bộ ảnh gồm **405 ảnh minh họa AI Sunburst** (`309` ảnh `seed`, `80` ảnh `brand` trong đó `64` ảnh có trang dùng được xuất thành `155` tệp WebP tại `apps/web/src/assets/brand/`, `16` bản nháp `ink` đã vector hóa thành `16` SVG `currentColor` tại `apps/web/src/components/ornament/ink/`), tự host và ghi nguồn tại `/nguon-anh`, cùng 29 ảnh Wikimedia cũ vẫn giữ giấy phép ([credits](../apps/api/seed-assets/credits.json)). Ảnh AI không phải bằng chứng canh tác, vị trí thật hoặc chứng nhận. Mật khẩu **mọi tài khoản demo là `Demo12345`**; BQL là `quantri@vbloom.example` / `Admin12345` (giá trị mẫu trong `.env.example`).

| Vai trò                                           | Tài khoản (đuôi `@demo.vbloom.example`)                                                                                                                                           |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Thành viên chỉ mua hàng (không nhà vườn)          | `khachmua1`, `khachmua2`, `khachsan`, `sukien`, `hoatuoi`                                                                                                                         |
| Thành viên có nhà vườn `active` (chủ)             | `vuoncuclam` (cúc), `hongbahanh`, `vuonlycothu`, `dongtiennhasau`, `thuocduocchubay`, `cattuonghoamai`, `layongiabao`, `cuchoamixanh`                                             |
| Chủ nhà vườn `active` bổ sung                     | `violet-bich`, `loa-ken-thanh`, `bon-mua-an`, `cuc-minh`, `hong-lien`, `ly-huong`                                                                                                 |
| Chủ nhà vườn `pending` / `rejected` / `suspended` | `vuonhoamoi` (Chờ duyệt), `hoavuonpho` (Bị từ chối, có lý do), `vuonhongxua` (nhà vườn Tạm ngưng qua `suspendFarm`; **tài khoản chủ vẫn `active`**, đăng nhập và mua hàng được)   |
| Tài khoản nội bộ (không mua hàng)                 | `quantri@vbloom.example` (quản trị), cùng `moderator`, `coordinator`, `finance-admin`, `super-admin`, `shipper` (đuôi `@demo.vbloom.example`, do seed thương mại giai đoạn 2 tạo) |

**Mô hình tài khoản thành viên (plans/003):** mọi tài khoản mua hàng, chủ vườn đều là `role = 'member'`; "nhà vườn" là hồ sơ gắn với tài khoản và có trạng thái riêng (`artisan_profiles.status`). Seed không tạo `farm_staff`, nên muốn thử nhân viên hãy đăng nhập chủ vườn và thêm một thành viên demo bằng email ở `/quan-ly/ho-so`. Tài khoản BQL/người giao hàng chỉ dùng được khu nội bộ, không đặt hàng. Các bảng tên cũ như "khách mua" trong tài liệu lịch sử nghĩa là thành viên không có nhà vườn.

Nạp mới gồm **344 sản phẩm**, đủ 11 phân loại và bốn dạng (cắt cành, chậu, cây giống, bó hoa); 14 nhà vườn hoạt động và ba hồ sơ chờ duyệt/từ chối/tạm khóa; năm khách mua; **27 tin** gồm 26 tin đã đăng ở hai phạm vi và một nháp. Ngày tạo sản phẩm demo được rải giữa các hộ để danh sách hoa mới không dồn vào hộ nạp cuối; đây là mốc giả lập, không phải lịch kinh doanh thật. Bộ mở rộng thêm 12 yêu cầu qua đủ sáu trạng thái; các yêu cầu, phương án nhiều hộ, đơn trễ hạn/giao thiếu cũ được giữ. Trạng thái báo giá/đơn được tạo bằng lệnh service thật, không chèn trạng thái đích.

Lô mới có bảy mốc với ảnh theo công đoạn; cây giống không dùng ảnh hoa nở làm ảnh chính. Mã cũ `TT-<yyMM>-<nnnn>` và UUID được giữ, lô bổ sung dùng `TT-DEMO-…`. QR tiếp tục mã hóa `/lo/:code`. Lịch canh tác, tên lứa và giá chỉ minh họa, không phải khuyến cáo kỹ thuật hoặc cam kết cung ứng. Phần đọc/ghi lô trên UI được kiểm bằng KB-02; KB-03…KB-07 có E2E ở vòng 6.

### Giữ lịch tham quan còn đặt được

Sau khi nạp demo, nếu ngày đã cũ, chạy `npm run db:seed -- --refresh-demo` trên máy phát triển. [Lệnh seed](../apps/api/src/database/seed/run.ts) chỉ nhận riêng cờ này với máy chủ CSDL loopback, ngoài production, không dùng kho đối tượng. Cần có cả dấu demo và dấu thương mại giai đoạn 4. Lệnh không xóa dữ liệu. Không chạy đồng thời nhiều tiến trình nạp.

[Bộ dữ liệu tham quan](../apps/api/src/database/seed/commercial-phase4.ts) cũng chạy khi nạp mới. Với bốn cặp vườn và trải nghiệm gốc, chương trình bù lịch cuối tuần và một ngày giữa tuần trong sáu tuần kế tiếp, bỏ qua ngày đã có suất kể cả suất đã đóng. Lịch tính theo giờ Việt Nam tại lần chạy, không có tiến trình tự gia hạn. Vé sắp đi và lượt tham quan quá khứ dùng khóa riêng trong `application_metadata`. Các nhận xét đi qua dịch vụ đặt vé, thanh toán thử, soát vé, quyết toán và đánh giá với đồng hồ seed. Hội thoại gắn với khiếu nại giữa tài khoản hư cấu. Bảng giá bổ sung mặt hàng còn thiếu trong bốn tuần. Để kiểm tra, mở `/trai-nghiem`, chọn ngày xa nhất, đăng nhập khách mua rồi xem lại ngày đã chọn. Chạy lại trong ngày và đối chiếu số suất và nhận xét.

<a id="demo-history"></a>
**Lịch sử giao dịch demo.** Bước cuối của `--demo` ([history.ts](../apps/api/src/database/seed/history.ts), marker `demo-history-v1`, chỉ chạy một lần) dựng 60 giao dịch đã hoàn tất trong khoảng 75 ngày trước hôm seed: 10 đơn sỉ, 30 đơn bán lẻ và 20 lượt tham quan, ở nhiều nhà vườn, để biểu đồ doanh thu và so sánh với kỳ trước có số liệu. Mọi giao dịch đi qua service nghiệp vụ với đồng hồ seed nên sổ ký quỹ, ví và đơn khớp nhau. Ba khách mua riêng `lichsu1`–`lichsu3` đứng tên để danh sách của các tài khoản trình diễn không đổi; thông báo phát sinh từ lịch sử bị xóa và tồn kho bán lẻ được bù lại đúng số đã bán. Đơn sỉ tránh hai vườn `vuon-cuc-ong-lam` và `hong-tay-tuu-ba-hanh`.

Cả `--demo` và `--refresh-demo` dựng thêm ba việc đang chờ Ban quản lý ([recovery.ts](../apps/api/src/database/seed/recovery.ts)): một đơn lẻ và một vé đã trả tiền rồi hủy (hai khoản chờ hoàn, chỉ một khách đã khai tài khoản nhận) và một vé khách báo vườn không đón. Mỗi bộ chỉ dựng một lần.

Cột `createdAt` do CSDL tự điền không theo đồng hồ của ứng dụng, nên trong lúc dựng giao dịch cũ (kể cả các lượt tham quan quá khứ của `--refresh-demo`) [seed-clock.ts](../apps/api/src/database/seed/seed-clock.ts) gắn một subscriber điền giờ đồng hồ seed khi chèn dòng mới. Không sửa bút toán đã có, không đổi schema. Bước này thêm khoảng 6 giây (đo trên CSDL cục bộ). CSDL demo đã nạp trước đó không tự có lịch sử; cần nạp lại bằng `--demo --force`. Số tiền đơn bán lẻ có thể lệch nhẹ giữa các lần nạp vì tập mặt hàng bán lẻ của seed nền thay đổi.

### Bộ trình diễn đầy đủ (`--showcase`)

Các [kịch bản bán lẻ](../apps/api/src/database/seed/showcase/retail.ts) chọn lô còn nhận đơn và đủ sản lượng theo đồng hồ mô phỏng, gửi ngày giao của giỏ và tính ngày xuất theo giờ chốt. [Đơn sỉ](../apps/api/src/database/seed/showcase/wholesale.ts) chỉ liên kết lô tương thích. [Lượt đón mẫu](../apps/api/src/database/seed/showcase/live.ts) tính giờ kết thúc từ thời lượng trải nghiệm. Khi kiểm tra dữ liệu mới, xem thông báo cuối phần dựng lịch sử. Dòng có dấu `!` và thông báo câu chuyện dừng sớm cho biết tình huống chưa chạy hết, kể cả khi lệnh chụp ảnh tiếp tục. Dùng CSDL E2E tách biệt để kiểm tra lại từ đầu.

`npm run db:seed -- --showcase` thêm vào CSDL đã có bộ demo khoảng 50 khách, 4 vườn mới và 13 tháng giao dịch, để mọi màn hình của mọi vai trò có dữ liệu ở đủ trạng thái và mốc thời gian. Mã nằm ở [showcase/](../apps/api/src/database/seed/showcase/), marker `demo-showcase-v1`, chạy lại thì bỏ qua. Cần khoảng 3 phút và 270 MB ảnh.

| Phần                                                              | Nội dung                                                                                                                                      |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [people.ts](../apps/api/src/database/seed/showcase/people.ts)     | Khách, nhân viên vườn, tài khoản BQL thêm, tài khoản bị khóa và chưa xác minh; vườn mới, hồ sơ chờ duyệt và bị từ chối, sản phẩm, lô, nhật ký |
| [market.ts](../apps/api/src/database/seed/showcase/market.ts)     | Lịch sử: khoảng 265 đơn sỉ, 760 đơn lẻ, 190 buổi tham quan, rút tiền hằng tháng, chi hoàn hằng tuần, bảng giá 55 tuần                         |
| [live.ts](../apps/api/src/database/seed/showcase/live.ts)         | Ca đang mở ở từng trạng thái; mỗi trạng thái có ca của khách `khach` và của vườn `nhavuon`                                                    |
| [timeline.ts](../apps/api/src/database/seed/showcase/timeline.ts) | Chạy đan xen mọi giao dịch theo thứ tự thời gian                                                                                              |

Mỗi giao dịch là một câu chuyện (hàm sinh), mỗi `yield` là thời điểm của bước kế tiếp. Bước sớm nhất trong mọi câu chuyện luôn chạy trước, qua đúng service nghiệp vụ với đồng hồ seed, nên số sổ ký quỹ, số hóa đơn, ví và điểm đánh giá khớp nhau. Bước rơi vào tương lai bị bỏ, giao dịch dừng ở trạng thái đang diễn ra.

- Tài khoản đăng nhập: khách `khach@demo.vbloom.example`, chủ vườn `nhavuon@…`, nhân viên vườn `nhanvien@…`, hồ sơ chờ duyệt `hoso1@…`. Mật khẩu là `DEMO_SEED_PASSWORD` lúc chạy.
- Không gửi thư, không gửi yêu cầu báo giá hay thông báo cho vườn và tài khoản ngoài miền `@demo.vbloom.example`. Bước xác thực lại của chủ vườn và tài chính chỉ được bỏ qua trong tiến trình seed.
- Hạn xử lý của ca đang mở được nối dài 12–32 ngày để trạng thái không tự trôi hết. Đơn lẻ đã xác nhận mà chưa giao vẫn tự hủy sau ba ngày theo quy tắc nghiệp vụ. Khi dữ liệu cũ đi, chạy `npm run db:seed -- --refresh-showcase`: thêm đơn lẻ ở bước đang thiếu, mở buổi tham quan cho 45 ngày tới, nối lại hạn.
- `SHOWCASE_SCALE=0.1` thu nhỏ khối lượng lịch sử khi thử.
- Không chạy `--showcase` hay `--refresh-showcase` thẳng vào CSDL đang phục vụ khách: lúc kết thúc, seed xóa mọi thông báo và thư chờ gửi sinh ra trong thời gian chạy, kể cả của người dùng thật. Với production, làm theo mục dưới.

#### Nạp bộ trình diễn lên production

Seed trực tiếp qua mạng mất hàng chục phút, bị tác vụ nền của API chen vào và có thể gửi thông báo cho người thật. Vì vậy seed trên bản sao rồi chỉ chuyển phần chênh lệch:

1. Chạy migration trên production, triển khai mã mới, tạo một nhánh Neon để quay lại khi cần.
2. `pg_dump` production về một PostgreSQL cục bộ dùng một lần. Chạy `--showcase` trên một bản nhân của nó, với `TWO_FACTOR_KEY` trùng production và `UPLOADS_DIR` là thư mục trống.
3. So bản nhân với bản gốc theo khóa chính ở từng bảng, xuất dòng mới và dòng đổi thành một tệp SQL một giao dịch. Bỏ qua phiên đăng nhập, giới hạn tần suất và khóa chống lặp. Ba trigger tự chèn dòng (`farm_wallet_provision`, `bid_summary_line`, `rfq_summary_line`) phải tắt trong giao dịch, vì dòng chúng sinh ra đã có trong dữ liệu.
4. Áp tệp đó vào một bản nhân sạch và so lại: không bảng nào được khác bản seed.
5. Đưa ảnh mới lên bucket trước. Kho ảnh phẳng, khóa là tên tệp trong `UPLOADS_DIR`, nên chỉ cần PUT cùng tên với `ContentType: image/webp`.
6. Áp SQL lên production. Giao dịch khóa các bảng, so dấu vân tay từng bảng với bản sao ở bước 2 và tự hủy nếu production đã đổi; khi đó làm lại từ bước 2. Trang vẫn đọc được trong lúc nạp, thao tác ghi chờ vài giây.

Giới hạn gói Neon Free: 1 GB PostgreSQL mỗi nhánh và 5 GB kho ảnh mỗi dự án. Nhóm giữ tổng ảnh và CSDL dưới 1 GB.

### Bổ sung demo và tái tạo ảnh

[enrich.ts](../apps/api/src/database/seed/enrich.ts) chỉ áp dụng khi có marker `demo`. Lệnh `--enrich-demo` không dùng cùng `--force`, không xóa tài khoản, đơn hoặc mã lô; chỉ chọn các sản phẩm/lô seed đã nhận diện, bỏ qua sản phẩm người dùng tạo. Ảnh có `uploaderId` do người dùng tải được giữ nguyên. Các nhóm ảnh seed so sánh asset/hash trước khi thay, vì vậy chạy lại không nhân bản và giữ UUID ảnh đã đúng. Ảnh mới được ghi trước, ảnh cũ chỉ xóa sau khi commit nhóm thay ảnh. Không chạy hai lệnh bổ sung cùng lúc; nên sao lưu CSDL và uploads trước khi áp dụng. Toàn bộ tác vụ nhiều nhóm không phải một giao dịch nguyên tử.

[enrichment-content.ts](../apps/api/src/database/seed/enrichment-content.ts) chứa câu chuyện, mùa minh họa và tin; [enrichment-transactions.ts](../apps/api/src/database/seed/enrichment-transactions.ts) tạo thêm tình huống báo giá/đơn bằng service. [generated-assets.ts](../apps/api/src/database/seed/generated-assets.ts) xác minh đủ nguồn/SHA-256 trước khi ghi và chọn ảnh theo **tên phân loại**, dạng và giống, không dùng thứ tự SQL không bảo đảm.

Bộ ảnh đã nằm trong repo; clone, seed và CI **không gọi dịch vụ sinh ảnh**. Chỉ khi cần tạo lại, dùng Python có Pillow và `NINEROUTER_URL` cùng `NINEROUTER_KEY` hoặc `NINEROUTER_API_KEY` trong môi trường riêng:

```bash
python3 scripts/generate_demo_images.py --set brand --workers 2
python3 scripts/generate_demo_images.py --set ink --workers 2
python3 scripts/generate_demo_images.py --set seed --workers 2
python3 scripts/verify_demo_images.py --write-credits
python3 scripts/verify_demo_images.py
python3 scripts/build_brand_images.py
npm run db:seed -- --enrich-demo
```

Kế hoạch [demo_image_plan.py](../scripts/demo_image_plan.py) gồm `209` ảnh nền trước đây (giống hoa, dạng sản phẩm, vườn, công đoạn, sinh hoạt, tin tức, hộp mẫu, đánh giá, ảnh nhận diện đầu) cộng `193` ảnh bản sắc 1B (`61` `brand`, `16` `ink`, `116` `seed`: `11` `*-keeper`, `42` `farm-*`, `40` `*-stage-*`, `12` `tour-*`, `11` `*-lifestyle`). Model là `cx/gpt-image-2.6-sunburst`, yêu cầu và kích thước thực ghi ở [manifest](../apps/api/seed-assets/generated/manifest.json). Script chỉ thu nhỏ, không kéo lớn; giữ PNG gốc tại `/tmp/vbloom-sunburst-originals`, lưu JPEG tối đa 1.600 px trong repo (chất lượng `93` cho `128` ảnh đầu, `88` cho các ảnh mới), API sinh thumb/medium/large WebP theo quy ước hiện có. Khi nạp demo, [enrich.ts](../apps/api/src/database/seed/enrich.ts), [generated-assets.ts](../apps/api/src/database/seed/generated-assets.ts) và [commercial-phase4.ts](../apps/api/src/database/seed/commercial-phase4.ts) gắn `farm-*` và `*-keeper` vào `artisan-garden`, `*-stage-*` vào các mốc công đoạn theo loài, `tour-*` vào `tour-experience` và `*-lifestyle` làm ảnh thứ hai (`hoverCover`) của sản phẩm. Việc 4 thêm `3` ảnh `seed` `cuc-hands-2`, `hong-hands-2`, `ly-hands-2` (`second_farm_plan()`): vườn thứ hai cùng loài có ảnh đại diện riêng, nên danh bạ và bản đồ không lặp ảnh. [build_brand_images.py](../scripts/build_brand_images.py) bỏ qua `16` ảnh nhận diện không trang nào dùng (tập `UNSHIPPED`: hero đèn cũ, `dawn-mist`, `dusk-path`, `night-market-tall`, đầu trang vườn/danh mục/tin, hai ảnh thẻ đăng ký, sáu ảnh làng); bản JPEG, prompt, hash và giấy phép vẫn nằm trong repo và trên `/nguon-anh`. Muốn dùng lại thì bỏ tên khỏi `UNSHIPPED` rồi chạy script. Tên truyền vào `BrandImage` được kiểm kiểu theo `images.json`, nên gõ sai tên là lỗi `typecheck`. Kết quả ngày 04/12/2026: `PASS: 405 ảnh Sunburst, pixel thực, SHA-256, nguồn và CC0; 202.9 MiB JPEG.`, `Đã xuất 64 ảnh nhận diện; 0 nguồn tạm.` (`155` tệp `.webp` + `16` SVG nét mực). Manifest giữ prompt/model/ngày/pixel/hash, không giữ khóa dịch vụ. [Giấy phép](../apps/api/seed-assets/generated/LICENSE.txt) dành các quyền nhóm có thể cấp theo CC0 1.0, không thay giấy phép Wikimedia.

### Dựng lại sau khi clone

Cài Node 26.13.1 (công cụ quản lý Node có thể đọc `.nvmrc`), Docker có Compose và Python (3.10+, CI dùng 3.12); kiểm tra `node --version`, `npm --version`, `docker version`, `docker compose version`. Với bộ test Python cho ảnh minh họa (`scripts/tests/test_demo_images.py`), cài thêm Pillow theo [scripts/requirements-dev.txt](../scripts/requirements-dev.txt) (`python -m pip install -r scripts/requirements-dev.txt`); riêng `scripts/check_repository.py` chỉ dùng thư viện chuẩn. Sau đó:

```bash
cp .env.example .env
npm ci
npm run db:up
npm run db:migrate
npm run dev
```

Chỉ sao chép `.env.example` khi chưa có `.env`; giữ cấu hình riêng nếu đã tồn tại. [.npmrc](../.npmrc) từ chối Node/npm ngoài dòng hỗ trợ và lưu dependency bằng phiên bản chính xác. Không dùng `--force` để bỏ qua lỗi phiên bản. `npm ci` tái hiện lockfile; khi chủ động thêm dependency mới, dùng `npm install` ở đúng workspace và đưa lockfile vào cùng thay đổi.

### Biến môi trường và dữ liệu

[.env.example](../.env.example) chỉ chứa thông tin giả cho local. `.env` thật nằm ngoài Git, không đưa token hay dữ liệu cá nhân vào đây. Biến mới cho nghiệp vụ: tài khoản BQL, địa chỉ gốc công khai dùng ghép địa chỉ QR, thư mục ảnh.

| Biến                                                                               | Vai trò                                                                                                                                                                    |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                         | `development`, `test` hoặc `production`                                                                                                                                    |
| `HOST`, `PORT`                                                                     | Địa chỉ API; mặc định chỉ nghe `127.0.0.1:3000`                                                                                                                            |
| `WEB_PORT`                                                                         | Cổng Vite, mặc định 5173; proxy `/api` tới `PORT`                                                                                                                          |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`               | Container phát triển, cổng mặc định 5433                                                                                                                                   |
| `POSTGRES_TEST_PORT`                                                               | Container kiểm thử (integration) riêng, cổng mặc định 5434                                                                                                                 |
| `POSTGRES_E2E_PORT`                                                                | Container E2E riêng, cổng mặc định 5435                                                                                                                                    |
| `DATABASE_URL`                                                                     | Kết nối ứng dụng và CLI migration tới CSDL phát triển                                                                                                                      |
| `TEST_DATABASE_URL`                                                                | Kết nối kiểm thử; bắt buộc tên CSDL kết thúc bằng `_test` và khác URL phát triển                                                                                           |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Gửi thư đặt lại mật khẩu và xác minh email; bỏ trống `SMTP_HOST` thì không gửi thư. Xem [cấu hình email](#cau-hinh-email)                                                  |
| `MAILPIT_SMTP_PORT`, `MAILPIT_HTTP_PORT`                                           | Cổng SMTP (mặc định 1025) và giao diện/API (8025) của Mailpit trong Compose                                                                                                |
| `TRUST_PROXY_HOPS`                                                                 | Số lớp proxy tin cậy phía trước API, để giới hạn tần suất theo IP lấy đúng địa chỉ khách; mặc định 0                                                                       |
| `E2E_DATABASE_URL`                                                                 | CSDL riêng của E2E (Playwright); tùy chọn, mặc định `…@127.0.0.1:5435/vcraft_e2e`. Bắt buộc là máy cục bộ, tên kết thúc `_e2e`, khác `DATABASE_URL` và `TEST_DATABASE_URL` |

Nếu đổi tên/mật khẩu/cổng PostgreSQL, sửa cả URL tương ứng; biến container không tự sửa chuỗi URL. Hai container kiểm thử (`db-test` cho integration, `db-e2e` cho E2E) dùng tài khoản giả cố định trong Compose và dữ liệu tạm (`tmpfs`); dữ liệu bị mất khi container được tạo lại. Container phát triển dùng volume riêng; biến khởi tạo PostgreSQL chỉ tác động lần đầu volume rỗng. Không xóa volume để xử lý lỗi kết nối khi cần giữ dữ liệu.

Cả ba container chỉ mở cổng trên loopback. API và kết nối CSDL dùng UTC; quy tắc ngày nghiệp vụ theo giờ Việt Nam được triển khai ở các module.

### Đo LCP, CLS và dung lượng tải

```bash
node scripts/measure-web-vitals.mjs --url http://127.0.0.1:3110 --runs 5 --json ket-qua.json
```

[measure-web-vitals.mjs](../scripts/measure-web-vitals.mjs) đo `/`, `/ban-do`, `/hoa` và một trang lô trên máy chủ production đã bật sẵn (script không build, không seed): điện thoại 390 px với 4G chậm và CPU chậm 4 lần, máy tính 1.440 px; mỗi trang lấy trung vị, bộ nhớ đệm trống, ô bản đồ thay bằng ảnh cố định. “Tương tác” là thời lượng dài nhất của vài thao tác mẫu, chỉ để so sánh tương đối, không phải INP thực địa. So trước/sau thì đo hai bản trên cùng một CSDL vừa seed.

### Migration và build

Migration [1795906400000-unified-accounts.ts](../apps/api/src/database/migrations/1795906400000-unified-accounts.ts) (plans/003) **đổi dữ liệu có sẵn**: gộp `buyer`/`artisan`/`artisan_staff` thành `member`, chép trạng thái duyệt từ tài khoản chủ sang `artisan_profiles.status`, đổi tài khoản `pending`/`rejected` thành `active`, cho phép `accounts.phone` rỗng; có `down()` khôi phục gần đúng. Chạy `npm run db:migrate` **trước** khi chạy mã mới trên CSDL đã có dữ liệu (mã mới không đọc được vai trò cũ), sao lưu trước khi áp trên môi trường dùng chung, và không chạy mã cũ trên schema đã migrate. Trên CSDL demo, seed tạo mới cho đúng mô hình: dùng `npm run db:seed -- --demo --force`.

```bash
npm run db:migrate
npm run build
NODE_ENV=production npm start
```

Migration chạy tường minh; `synchronize` và tự chạy migration khi API khởi động đều tắt. Migration đầu tạo `application_metadata` và bảng lịch sử `migrations`; [migration thứ hai](../apps/api/src/database/migrations/1794700000000-business-schema.ts) tạo toàn bộ bảng nghiệp vụ (sinh bằng `typeorm migration:generate`, nên là SQL của PostgreSQL; đổi hệ quản trị cần sinh lại migration). [Migration thứ ba](../apps/api/src/database/migrations/1794786400000-incomplete-quotation-drafts.ts) cho phép các trường nghiệp vụ của nháp là null, đồng thời buộc đầy đủ khi `sentAt` có giá trị. Hoàn tác migration này từ chối nếu còn nháp thiếu dữ liệu, không tự xóa nháp. Migration [1795304800000-widen-order-valuation-bigint.ts](../apps/api/src/database/migrations/1795304800000-widen-order-valuation-bigint.ts) mở rộng `orders.totalValue` và `reallocation_proposals.valueDelta` từ `integer` (32 bit) lên `bigint`; hàm `down()` kiểm tra cả hai bảng **trước** khi thu hẹp cột và từ chối rõ ràng nếu có dòng nằm ngoài ngưỡng integer 32 bit có dấu. Trên môi trường mới hoặc khi triển khai thay đổi định giá, phải chạy `npm run db:migrate` trước khi ghi đơn/đề nghị vượt ngưỡng 32 bit. Chạy lại không tạo dữ liệu trùng. `npm run db:revert` hoàn tác migration gần nhất, làm health báo chưa sẵn sàng nếu đảo migration nền tảng; chỉ dùng có chủ đích trên local.

Bản build web ở `apps/web/dist`, API ở `apps/api/dist`. Chế độ production của API phục vụ bản build web cùng địa chỉ gốc và SPA cho URL màn hình; URL `/api` không tồn tại vẫn trả JSON 404. URL màn hình không thuộc route nào nhận trang ứng dụng kèm mã 404: bước build đọc các đường dẫn trong `app.tsx` ([known-routes.mjs](../apps/web/scripts/known-routes.mjs)) và ghi `known-routes.json` cho máy chủ đối chiếu. Bước cuối của `npm run build` ở web ([build.mjs](../apps/web/scripts/build.mjs), TK-24) làm ba việc, không thêm thư viện:

1. Sinh trang khởi đầu theo route (`home.html`, `hoa.html`, `lo.html`, `tin-tuc.html`, `nha-vuon.html`, `ban-do.html`, `lang-hoa.html`, `trai-nghiem.html`) từ `index.html`, kèm `modulepreload` và CSS của chunk trang đó lấy từ manifest Vite, cùng `route-pages.json` (mẫu đường dẫn → tệp). Script nạp trước ảnh mở đầu theo mùa (`hero-preload-*.js`) chỉ nhúng vào `home.html` (đã bỏ preload trên `hoa.html` vì `/hoa` bỏ banner ảnh mùa). Trình duyệt tải chunk song song với gói chính. Bảng route trong `build.mjs` phải khớp các route `lazy` trong `app.tsx`; đường dẫn không có trong bảng vẫn dùng `index.html`.
2. Nén sẵn Brotli (`.br`) và gzip (`.gz`) cạnh mọi tệp văn bản (`.js`, `.css`, `.html`, `.json`, `.svg`, `.txt`) bằng `zlib` của Node ([precompress.mjs](../apps/web/scripts/precompress.mjs)). Ảnh WebP và phông WOFF2 đã nén nên bỏ qua.
3. In tổng dung lượng trước/sau nén.

Ở production, [web-static.ts](../apps/api/src/infrastructure/web-static.ts) chọn tệp nén theo `Accept-Encoding` (Brotli, rồi gzip, tôn trọng `q=0`) và gửi `Content-Encoding`, `Content-Type` đúng loại gốc và `Vary: Accept-Encoding`. `/assets/*` (tên có hash) gửi `Cache-Control: public, max-age=31536000, immutable`; mọi trang HTML (`index.html`, các trang theo route và dự phòng SPA) gửi `no-cache`; tệp khác ngoài `/assets/` cache một giờ. Đường dẫn có đoạn bắt đầu bằng dấu chấm hoặc thoát khỏi thư mục build bị từ chối. Việc kiểm đoạn ẩn chỉ áp dụng cho phần URL: thư mục build có thể nằm dưới thư mục ẩn (ví dụ worktree `.claude/`) mà tệp không có bản nén sẵn vẫn được phục vụ (`dotfiles: 'allow'`; ca kiểm riêng trong `web-static.spec.ts`). Kiểm tra: [web-static.spec.ts](../apps/api/src/infrastructure/web-static.spec.ts) (đơn vị) và [delivery.spec.ts](../tests/e2e/delivery.spec.ts) (máy chủ production thật).

Ở trình duyệt, [early-data.ts](../apps/web/src/lib/early-data.ts) bắt đầu tải dữ liệu của `/`, `/hoa` và `/lo/:code` ngay khi gói chính chạy, song song với chunk trang; khóa truy vấn trùng khóa trong trang nên React Query dùng lại cùng yêu cầu. Màn hình tải của `Loading` giữ chỗ cao 70svh để chân trang không nhảy khi dữ liệu về. Phiên đăng nhập (`/api/auth/me`) cũng được tải ngay lúc này để header và thanh bên khu làm việc có ở lần vẽ đầu.

Khi chuyển trang, [app.tsx](../apps/web/src/app.tsx) không chèn khối “Đang mở trang…” lên trên trang cũ nữa (khối đó đẩy trang cũ xuống rồi biến mất). Nếu mã trang đích tải lâu hơn 160 ms ([use-delayed-flag.ts](../apps/web/src/lib/use-delayed-flag.ts)), chỉ vùng `<main>` được thay bằng `Loading`, còn header và chân trang giữ nguyên; giữa hai trang khu làm việc, route khung `WorkspaceShell` chỉ thay vùng nội dung (xem [workspace](features/workspace.md#màn-hình-và-thành-phần-chính)). Trỏ chuột, chạm hoặc focus vào một liên kết nội bộ sẽ tải trước mã của trang đích ([route-preload.ts](../apps/web/src/lib/route-preload.ts)), nên lần bấm thường không phải chờ mã.

Khôi phục vị trí đọc và bộ lọc danh sách khi quay lại dùng hai mô-đun dùng chung:

- [page-position.ts](../apps/web/src/lib/page-position.ts) (`usePagePosition` trong `app.tsx`, phối hợp với [card-transition.tsx](../apps/web/src/components/card-transition.tsx)): đặt `history.scrollRestoration = 'manual'`, lưu vị trí cuộn và liên kết vừa bấm theo khóa lịch sử. Mở trang mới sẽ cuộn lên đầu; khi bấm Quay lại/Tiến tới (`POP`) hoặc quay về bằng liên kết danh sách có `state.returnToList`, móc đợi danh sách/lưới dựng xong qua `MutationObserver` (tối đa 5 giây, dừng ngay khi người dùng cuộn hoặc chạm/gõ) rồi khôi phục đúng vị trí và tiêu điểm thẻ/dòng đã mở ở cả chế độ thường lẫn giảm chuyển động.
- [list-navigation.ts](../apps/web/src/lib/list-navigation.ts) (`LIST_RETURN = 've'`, `detailFromList`, `listBack`; unit test tại [list-navigation.test.ts](../apps/web/src/lib/list-navigation.test.ts)): mang chuỗi truy vấn lọc và trang của danh sách nguồn sang màn chi tiết qua `?ve=...` và chỉ chấp nhận chuỗi truy vấn nội bộ hợp lệ bắt đầu bằng `?` (mở trực tiếp không có `?ve=` quay về danh sách mặc định). Dùng chung cho danh sách báo giá, điều phối, kiểm duyệt nhà vườn và đường dẫn phân cấp (`backTo`, `returnToList`) trong [workspace/layout.tsx](../apps/web/src/features/workspace/layout.tsx).

Playwright dùng `workers: 2` trong [playwright.config.ts](../playwright.config.ts) (và `expect.timeout` 10 giây). Mặc định của Playwright là một nửa số lõi; trên máy 32 lõi, 12 GB bộ nhớ, 16 tiến trình trình duyệt cùng một API production làm hàng loạt ca hết hạn (35–37 ca lỗi) và từ ba tiến trình trở lên Chromium thỉnh thoảng sập trang. Chạy với hai tiến trình ổn định; không có ca kiểm thử nào bị sửa hay bỏ vì lý do này.

Lệnh production trên là kiểm tra đóng gói local, chưa phải cấu hình triển khai công khai/HTTPS. `npm run dev:api` và `npm run dev:web` chạy riêng từng ứng dụng khi cần.

## Triển khai Render và Neon

Tạo một Render Web Service từ gốc repo, cùng vùng Singapore với Neon. Dùng phiên bản Node trong `.nvmrc`, lệnh build `npm ci --include=dev && npm run build`, lệnh start `npm start` và đường dẫn kiểm tra `/api/health`. Render cấp `PORT`. Đặt `HOST=0.0.0.0`, `NODE_ENV=production` và `PUBLIC_BASE_URL=https://vbloom.shop` để API dựng QR và phát cookie bảo mật cho địa chỉ đã chọn.

Đặt `DATABASE_URL` là chuỗi kết nối TLS tới CSDL triển khai. Đặt `MEDIA_S3_BUCKET` là tên bucket riêng tư và khai báo bốn biến `AWS_*` theo [.env.example](../.env.example). Dùng thông tin kết nối của nhánh Neon chứa cả CSDL và bucket. Giữ bí mật trong cấu hình dịch vụ. Khi chạy migration hoặc seed từ máy triển khai, truyền các biến tương ứng qua môi trường và kiểm tra đích trước khi chạy.

Chạy `npm run db:migrate` khi chuẩn bị CSDL hoặc khi bản phát hành có migration mới. **Migration không tự chạy khi deploy hay khi API khởi động**: lệnh build chỉ biên dịch. Vòng 9 có năm migration mới, chỉ thêm bảng/cột nên tương thích ngược với mã cũ; chạy `db:migrate` trên CSDL đích **trước** khi deploy bản mới, vì thực thể yêu cầu báo giá có thêm cột `originalBidDeadline` và mọi truy vấn yêu cầu sẽ lỗi nếu mã mới chạy trên schema cũ. Biến môi trường mới cho quên mật khẩu qua email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` (đã có `PUBLIC_BASE_URL`), và `TRUST_PROXY_HOPS` cho giới hạn tần suất theo IP; thiếu `SMTP_HOST` thì trang Quên mật khẩu giữ hướng dẫn nhờ BQL. Trên CSDL mới, chạy `npm run db:seed` với `ADMIN_EMAIL` và mật khẩu BQL mạnh. Nếu cần dữ liệu minh họa, chạy `npm run db:seed:demo` thay cho seed thường trên CSDL demo và đặt `DEMO_SEED_PASSWORD` riêng, tối thiểu 16 ký tự. Chạy seed demo một lần. Với kho đối tượng, lệnh seed từ chối `--force` để tránh xóa bản ghi mà vẫn để lại ảnh trong bucket.

### Email quên mật khẩu trên production

Production gửi thư đặt lại mật khẩu qua SMTP của Resend, từ miền `send.vbloom.shop`. Dịch vụ API trên Render có các biến `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` và `PUBLIC_BASE_URL`; hiện SMTP dùng `smtp.resend.com`, cổng 2465 với TLS ngầm định, còn URL gốc là `https://vbloom.shop`. Khóa Resend chỉ cấp quyền gửi thư cho miền này; tạo khóa mới trong Resend khi luân chuyển, thay giá trị `SMTP_PASSWORD` trong Render rồi đợi deploy thành công trước khi thu hồi khóa cũ. Không sao chép giá trị khóa vào repo hoặc tài liệu. Để tắt email và trở về hướng dẫn nhờ BQL, bỏ biến `SMTP_HOST` trong Render rồi đợi dịch vụ khởi động lại.

**Không gửi thư tới địa chỉ thử nghiệm qua Resend.** Tài khoản demo và kiểm thử dùng tên miền dành riêng (`@demo.vbloom.example`, `@test.example`…), không có hộp thư thật. Gửi qua Resend chỉ sinh thư trả về (hard bounce), làm giảm uy tín miền gửi và tốn hạn mức (gói miễn phí 100 thư/ngày). Ngày 20/12/2026, lần nạp dữ liệu demo lên production tạo hàng loạt vé tham quan và khiếu nại, hàng đợi thông báo gửi 200 thư tới các địa chỉ này trong 20 phút và vượt hạn mức ngày. Vì vậy [mailer.ts](../apps/api/src/modules/auth/mailer.ts) bỏ qua mọi thư tới `*.example`, `*.test`, `*.invalid`, `*.localhost` và `example.com/net/org` (RFC 2606/6761) khi SMTP là nhà cung cấp thật, và coi thư đó như đã xử lý để hàng đợi không thử lại. Khi `SMTP_HOST` là hộp bắt thư cục bộ (`127.0.0.1`, `localhost`, `::1`, `mailpit`), thư vẫn được gửi để E2E đọc từ Mailpit. Ghi đè bằng `SMTP_DELIVER_TEST_DOMAINS=true|false` (hiếm khi cần). Kiểm thử: [mailer.spec.ts](../apps/api/src/modules/auth/mailer.spec.ts), [config.spec.ts](../apps/api/src/config.spec.ts).

Triển khai production ngày 21/11/2026: trạng thái gửi thư bật, trang `/quen-mat-khau` hiện biểu mẫu, `/api/health` trả `ok` và một yêu cầu ẩn danh hợp lệ với header `X-vCraft-Request: 1` trả 202 cùng thông báo chung. Resend xác nhận thư thử nghiệm tới hộp thử của mình đã được giao; yêu cầu email không tồn tại không tạo thư. Không thử đặt lại mật khẩu của tài khoản thật.

<a id="chan-doan-proxy"></a>

**Chẩn đoán `TRUST_PROXY_HOPS` sau proxy của Render.** Giới hạn tần suất và đếm đăng nhập sai theo IP dùng `req.ip`. Khi biến chưa đặt (mặc định 0), mọi yêu cầu qua proxy có chung một IP, nên chặn một người là chặn tất cả; đặt quá lớn thì kẻ gửi sẵn `X-Forwarded-For` giả được IP của mình. Cách xác định giá trị đúng:

1. Mở Logs của dịch vụ API trên Render. Mỗi dòng log yêu cầu là JSON có trường `xffEntries`: **số phần tử** trong header `X-Forwarded-For` (chỉ đếm, không bao giờ ghi địa chỉ IP). Trường chỉ có khi `NODE_ENV` khác `test`.
2. Mở một trang của tên miền production từ trình duyệt bình thường (không qua công cụ thêm proxy hay thêm header) rồi tìm dòng log tương ứng. Số `xffEntries` ở đó là số lớp proxy hạ tầng đã thêm địa chỉ: thường 1 khi chỉ Render đứng trước API, 2 khi có thêm Cloudflare.
3. Đặt `TRUST_PROXY_HOPS` bằng số đó trong Render rồi deploy lại. Nếu về sau thấy `xffEntries` lớn hơn số này ở yêu cầu thường, có máy khách tự gửi thêm `X-Forwarded-For` (bình thường, Express chỉ tin số lớp đã khai báo tính từ cuối).
4. Kiểm lại: sai mật khẩu 5 lần từ một mạng, rồi đăng nhập đúng cùng tài khoản từ mạng khác; mạng thứ hai không được nhận 429.

Sau deploy, kiểm tra `/api/health`, trang chủ, đường dẫn trực tiếp tới một lô và ảnh trên tên miền HTTPS. Render Free có thể ngủ khi ít truy cập. Phiên đầu sau khi ngủ có thể chậm trong lúc Render và Neon khởi động lại.

### Triển khai

Production triển khai tự động từ nhánh `deploy/vbloom` trên GitHub. Sau khi đẩy thay đổi lên `main`, chỉ đẩy fast-forward sang `deploy/vbloom` khi người dùng đã duyệt phát hành (`git merge-base --is-ancestor origin/deploy/vbloom origin/main && git push origin main:deploy/vbloom`, tuyệt đối không force-push).

### Bổ sung dữ liệu demo cho production (20/12/2026)

Production được seed demo từ ngày 05/12, trước khi có các giai đoạn thương mại, nên thiếu tồn kho bán lẻ, đánh giá, vé tham quan, bảng giá sỉ và điểm chung trên bản đồ. Không gộp CSDL cục bộ vào production: hai bên được seed độc lập nên không chung khóa chính, gộp sẽ nhân đôi vườn/hoa/tài khoản; ảnh cục bộ cũng không có trên S3. Thay vào đó, đã chạy riêng các giai đoạn có marker `seedCommercialPhase1…4`, `seedLandmarks` và `refreshDemoVisits` (không gọi `seedBase`, không xóa dữ liệu), với `DEMO_SEED_PASSWORD` ≥ 16 ký tự và kho ảnh S3 của production, sau khi chạy thử trên nhánh Neon sao chép.

Ba điểm cần nhớ nếu lặp lại:

- `refreshDemoVisits` đặt vé tham quan trong quá khứ bằng đồng hồ seed rồi soát vé. Tác vụ nền của API đang chạy (mỗi 5 giây, đồng hồ thật) sẽ chuyển các vé đó sang `no_show` trước khi kịp soát. Tạm dừng dịch vụ Render trong lúc chạy bước này (lần này dừng khoảng 13 phút).
- Truyền `MEDIA_S3_BUCKET` và các biến `AWS_*` của production qua môi trường của lệnh seed, không để lại trong `.env`. Nếu `.env` cục bộ còn các biến này, API phát triển đọc ảnh từ bucket production trong khi CSDL là bản cục bộ, nên mọi ảnh cục bộ trả 404 (đã gặp ngày 20/12; các dòng đó nay được để dạng chú thích trong `.env`).
- `seedCommercialPhase4` không nhận ra trải nghiệm tham quan do bản seed cũ tạo, nên đã tạo bản trùng tên. Bốn bản trùng (tạo 20/12) được chuyển sang `paused`; vé và đánh giá của chúng giữ nguyên.

Trước khi chạy, mọi biến thể của production có `stockQty = 0` nên khu “Bán lẻ” trống. 83 biến thể đã được bổ sung tồn kho theo công thức của seed; sau khi chạy, 19 sản phẩm và 3 hộp mẫu có thể mua lẻ.

## Luồng nền tảng

[app.tsx](../apps/web/src/app.tsx) khai báo khung/điều hướng theo vai trò và route lazy cho xác thực, triển lãm, hoa, nhà vườn, truy xuất, bản đồ, tin và các không gian khách mua/nhà vườn/BQL. [Lớp API](../apps/web/src/lib/api.ts) giữ cookie, header ghi, JSON, lỗi từng trường/current và upload multipart có tiến trình; khung Workspace và UI dùng chung nằm trong features/components. Vite chuyển `/api` sang NestJS; production phục vụ web/API cùng địa chỉ gốc. Tất cả route trong bảng [vòng 6](frontend-workspaces.md#5-danh-sách-màn-hình) đã có màn hình.

[Cấu hình API](../apps/api/src/config.ts) đọc `.env`, kiểm tra trước khi chạy. [Khởi tạo API](../apps/api/src/app.ts) lắp TypeORM, Helmet (CSP chỉ mở thêm nguồn ảnh nền OpenStreetMap), tiền tố `/api`, `AuthGuard` toàn cục (mặc định bắt đăng nhập và tài khoản Hoạt động), pipe DTO (từ chối trường lạ bằng 422) và filter lỗi. [Hợp đồng lỗi](../apps/api/src/common/http.ts): `code`, thông báo tiếng Việt, `fields` nếu có, `current` khi xung đột (409); không lộ stack hay chi tiết CSDL. Mỗi tính năng là một module trong `apps/api/src/modules/`; `Clock` được tiêm để kiểm thử đặt được thời gian. `GET /api/health` công khai và `GET /api/health/meta` cho biết đang chạy dữ liệu demo.

## Kiểm tra ứng dụng

Chạy từ gốc repo, sau `npm run db:up` và `npm run db:migrate`:

```bash
npm run check
npx playwright install chromium
npm run test:e2e
npm audit
```

Trên Linux mới chưa có thư viện hệ thống của Chromium, dùng `npx playwright install --with-deps chromium` (có thể cần quyền cài gói hệ thống) thay cho lệnh tải browser trên. Máy hiện tại đã cài Chromium dùng cho kiểm thử.

| Lệnh                                      | Nội dung                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint` / `npm run format:check`   | ESLint và Prettier; `npm run format` định dạng code/cấu hình ứng dụng                                                                                                                                                                                                                                                                                                                                                                         |
| `npm run typecheck`                       | Kiểu TypeScript của hai workspace                                                                                                                                                                                                                                                                                                                                                                                                             |
| `npm test`                                | Vitest: quy tắc thuần của từng module, cấu hình, lỗi HTTP/DTO, lớp fetch, chuyển đổi dữ liệu nhập, argon2id, sharp và QR                                                                                                                                                                                                                                                                                                                      |
| `npm run test:integration`                | Biên dịch API rồi gọi HTTP trên PostgreSQL kiểm thử thật: quyền, kiểm duyệt, ảnh, truy xuất, báo giá/đơn/đồng thời, bản đồ, tin, migration                                                                                                                                                                                                                                                                                                    |
| `npm run db:seed`, `npm run db:seed:demo` | Tài khoản BQL, phân loại, dữ liệu demo (xem [mục demo](#dữ-liệu-demo-và-cách-trình-diễn))                                                                                                                                                                                                                                                                                                                                                     |
| `npm run build`                           | Biên dịch TypeScript API và tạo bản production web                                                                                                                                                                                                                                                                                                                                                                                            |
| `npm run check`                           | Lint, định dạng, kiểu, unit, tích hợp và build; dừng khi bước nào thất bại                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run test:e2e`                        | Build, chuẩn bị CSDL E2E riêng (migrate + seed demo từ đầu), rồi tự chạy API production trên cổng 3100. Cần `npm run db:up` (có `db-e2e`). Kiểm KB-01…KB-07, hộp xác nhận thao tác không hoàn tác, ô tiền, tiến trình yêu cầu, NT-ADM-02-5, đích đăng nhập, header, quyền/lỗi, upload và ảnh duyệt; vòng 7 thêm [tec-03.spec.ts](../tests/e2e/tec-03.spec.ts) (nhập liệu, bản đồ chọn vị trí, gợi ý, quy đổi, Việc cần làm) ở 390 và 1.440 px |

**E2E ghi dữ liệu thật nhưng chỉ vào CSDL riêng.** Các ca E2E tạo yêu cầu, chào giá, đơn, tin, lô đã công bố, tài khoản và hàng trăm thông báo qua API thật. Vì vậy [playwright.config.ts](../playwright.config.ts) không dùng `.env` của môi trường phát triển mà trỏ API tới `E2E_DATABASE_URL` (container `db-e2e`, dữ liệu tạm) và thư mục ảnh riêng `.e2e/uploads/` (ngoài Git). Trước khi khởi động API, [e2e-prepare.mjs](../scripts/e2e-prepare.mjs) chạy migration rồi `db:seed --demo --force` trên CSDL đó, nên mỗi lần chạy bắt đầu từ cùng bộ demo (mất khoảng 50 giây). [e2e-database.mjs](../scripts/e2e-database.mjs) từ chối chạy nếu máy chủ không phải `127.0.0.1`/`localhost`/`::1`, tên CSDL không kết thúc `_e2e`, hoặc URL trùng `DATABASE_URL`/`TEST_DATABASE_URL`; nó cũng bỏ qua `MEDIA_S3_BUCKET` của `.env` để không ghi lên kho ảnh ngoài. Muốn chạy E2E song song ở nhiều worktree, mỗi worktree đặt `E2E_PORT` riêng (mặc định 3100, là cổng API phục vụ bản build) và `E2E_DATABASE_URL` trỏ tới một CSDL `_e2e` riêng đã tạo sẵn trên container `db-e2e` (ví dụ `vcraft_a_e2e`). Kiểm thử tích hợp có CSDL `_test` riêng, đảo migration trong `environment.test.mjs` và dựng dữ liệu bằng API; không chạy nhiều phiên integration cùng CSDL, và E2E không dùng CSDL đó. Không dùng tài khoản production cho kiểm thử. Xem [tests/README.md](../tests/README.md).

Nếu CSDL phát triển đã lẫn dữ liệu kiểm thử (từ trước khi E2E tách riêng), dựng lại bằng `npm run db:seed -- --demo --force`. Lệnh này xóa dữ liệu nghiệp vụ, ảnh trong `uploads/` và mọi marker demo/enrich của `application_metadata` (trừ `schema`); trước đây marker cũ được giữ nên phần bổ sung (`--enrich-demo`) bị coi là đã chạy và bỏ qua, để lại bộ demo thiếu tin và tài khoản.

Dependency phát triển có override hẹp `@typescript-eslint/typescript-estree → minimatch 11.0.8` trong manifest gốc để tránh advisory [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) của bản 10.x mà parser đang khai báo. Kiểm tra lại lint và audit khi nâng parser để có thể bỏ override. npm cho phép script cài đặt đúng bản `argon2@0.45.2` trong `allowScripts`; không mở toàn bộ script dependency.

<a id="ket-qua"></a>

### Kết quả đã chạy ngày 15/11/2026

- `npm run check`: qua lint, định dạng, TypeScript, **29 unit / 9 file**, **53 ca tích hợp / 6 file** và build.
- `npm run test:e2e`: **30 ca qua**, Chromium desktop 1.280 px, tablet 768 px và mobile 360 px. Bộ [environment.spec.ts](../tests/e2e/environment.spec.ts) đã thay smoke khung bằng KB-01, đổi/đọc lô KB-02, lọc/trang/nút lùi không tải lại tài liệu, danh sách chỉ thumb, tải/rỗng/lỗi/thử lại, ba lỗi truy xuất, quay lại URL sau đăng nhập, 403, đăng xuất, validation/422 giữ dữ liệu và upload hai ảnh minh chứng có xác nhận/tiến trình. Đăng ký dùng email demo đã tồn tại để kiểm lỗi thật mà không thêm tài khoản thử vào CSDL phát triển.
- [public-review.spec.ts](../tests/e2e/public-review.spec.ts) chụp **39 ảnh = 13 màn hình × 3 kích thước (bỏ `/dang-ky/nha-vuon`, nay chỉ chuyển hướng)**, kiểm font tiếng Việt, tràn ngang, lỗi runtime và CSP trên bản API production. Ảnh nằm trong `test-results/public-review-…/`, đính kèm test; tự sinh lại khi chạy suite, không commit ảnh sinh tự động.
- Bản đồ: số ghim, popup, lọc và danh sách dự phòng qua. Tile `tile.openstreetmap.org` bị từ chối kết nối từ môi trường hiện tại; không coi ảnh nền OSM là đã kiểm tải thành công. Chẩn đoán thêm: DNS router và Windows/WSL trả tên miền tile về loopback; DNS công khai trả IP hợp lệ nhưng HTTPS qua IP đúng vẫn bị reset. Chưa xác định thành phần mạng chặn, không kết luận do Tailscale. Frontend đã đặt Referer riêng cho tile theo chính sách OSM và tự bỏ cảnh báo khi tile lỗi được thay/tải lại. Ca chặn mạng có chủ đích vẫn kiểm được retry và danh sách; bài [map-tiles.spec.ts](../tests/e2e/map-tiles.spec.ts) kiểm riêng lỗi một phần/phục hồi/header trên CSP production bằng ảnh tile kiểm thử, không thay API nghiệp vụ. Chưa kiểm camera/thiết bị thật hoặc nghiệm thu người dùng.
- `python scripts/check_repository.py`: qua; không sửa công cụ kiểm tra trong tác vụ này.
- `python scripts/verify_demo_images.py`: qua 128 ảnh/model/pixel thực/SHA-256/nguồn/CC0, JPEG 82,0 MiB. Bộ nạp bổ sung đã chạy trên máy hiện tại; toàn bộ ID tài khoản/sản phẩm/lô/yêu cầu/đơn cũ còn nguyên. Snapshot sau nạp: 344 sản phẩm, 342 lô, 2.400 mốc, 29 yêu cầu, 13 đơn, 27 tin; có sáu lô và các giao dịch kiểm thử cũ được giữ.
- [demo-enrichment.test.mjs](../tests/integration/demo-enrichment.test.mjs): hai ca qua trên CSDL tạm riêng; nạp mới đủ 344 sản phẩm/27 tin/11 nhóm/sáu trạng thái, giữ QR, thumb thật; lần hai giữ số dòng/UUID ảnh và giữ ảnh tải lên/sản phẩm người dùng.
- Build web dùng [scripts/build.mjs](../apps/web/scripts/build.mjs) đặt `NODE_ENV=production` **trước** khi Vite đọc config: `.env` chung có `NODE_ENV=development` dành cho API, trước đây làm React bản phát triển lọt vào build. Không đổi `.env` hay backend. Chunk nền nay khoảng **366,8 kB / 115,2 kB gzip**, Leaflet tách riêng khoảng **155,8 kB / 46,3 kB gzip**, không còn cảnh báo chunk 500 kB. Đây là kích thước build, chưa phải đo hiệu năng mạng người dùng.

## Kết quả vòng 6 (20/11/2026)

- `npm run check`: qua lint, format, typecheck, **63 unit / 16 file**, **61 integration / 7 file** và production build.
- `npm run test:e2e`: **125 ca qua, 48 ca bỏ qua theo cấu hình project/viewport, 0 ca thất bại**. Bộ này gồm KB-01…KB-07, login destinations, hai trạng thái header/menu, quyền, lỗi, upload và hồi quy public.
- `python scripts/check_repository.py`: qua sau khi cập nhật toàn bộ docs vòng 6.
- 245 ảnh thuộc 49 URL/screen × 5 khổ (320, 390, 768, 1.280, 1.440 px); không phát hiện tràn ngang. Contact sheet ở 390/768/1.280/1.440 px đã xem. Lighthouse accessibility đạt **100** trên `/`, `/hoa`, `/lo/TT-2608-1291`, `/yeu-cau-bao-gia`, `/quan-ly/lo`, `/quan-tri/lo`. Artifact ở `/tmp/vbloom-round6/visual/`.
- Design-taste gate trên trang chủ trả `GATE: FAIL 48 (round 1 of 3)`. Không ghi là đạt. Các heuristic về hero/toàn khung, độ dài section, cột nội dung, tem lô và nhóm lịch mùa chưa khớp bố cục/nhận diện đã chốt; báo cáo còn ghi một ảnh API trả 404. Xem chi tiết trong `docs/frontend-workspaces.md` mục 9; ảnh crop gate nằm ở `.taste-skill/` khi chạy skill.
- Thêm/điều chỉnh E2E theo quyết định: `workspaces.spec.ts` kiểm TK-36/TK-37 (header và đích vai trò), `header-hero.spec.ts` kiểm TK-36 (một header và hero toàn màn hình), `signature.spec.ts` kiểm TK-39 (dải mùa theo tháng). Các điều chỉnh phản ánh hành vi mới được duyệt; không yếu assertion hay bỏ kiểm thử. Integration kiểm quyền và đồng thời; E2E có luồng riêng cho KB-02…KB-07.
- Seed `--enrich-demo` chỉ chạy trên CSDL phát triển sau khi sao lưu CSDL và thư mục uploads bên ngoài repo. Không có ghi production; nạp lại Neon production vẫn chờ người dùng phê duyệt. CI GitHub chưa chạy trong lượt này.

<a id="ket-qua-sua-vong-6"></a>

## Kết quả sửa sau rà soát vòng 6 (20/11/2026)

- `npm run check`: qua lint, format, typecheck, unit, **61 integration / 7 file** và build.
- `npm run test:e2e` trên CSDL `vcraft_e2e` riêng: **137 ca qua, 48 ca bỏ qua theo project, 0 thất bại**. Có thêm ca hộp xác nhận (thoát không gọi API), ô tiền, mặc định chào giá, tiến trình sáu bước và điểm dừng, NT-ADM-02-5, “Lưu phương án” báo lỗi tại chỗ và menu điện thoại có mép mờ. Một lượt trước đó có một ca `header-hero` (nền header đang chuyển màu giữa chừng) lỗi chập chờn; lặp 4 lần qua 80/80, không liên quan thay đổi này.
- Hai ca có sẵn sai với DB seed sạch được sửa cho đúng ý định, không bỏ kiểm tra: KB-02 ở [environment.spec.ts](../tests/e2e/environment.spec.ts) (h1 là tiêu đề đã tách theo TK-27; mô tả mốc có thể trùng giữa hai lô) và kỳ vọng ngày trong [news-format.test.ts](../apps/web/src/features/community/news-format.test.ts) (`01/09/2026` thay `1/9/2026` theo định dạng ngày thống nhất).
- CSDL phát triển đã nạp lại bằng `db:seed -- --demo --force` sau khi `--force` được sửa xóa cả marker demo; số dòng khớp một lần seed sạch (23 yêu cầu, 9 đơn, 47 tin, 154 lô, 23 tài khoản).
- Đã xem ảnh chụp ở 390 và 1.440 px: chi tiết yêu cầu khách mua (đang chào giá, đã hủy), danh sách, tạo yêu cầu, chào giá nhà vườn, điều phối BQL. Chưa kiểm điện thoại thật, Safari hay Firefox.

`npm run check` và E2E dùng cấu hình local đã migrate/seed. Mọi ảnh, log và snapshot vòng 6 nằm ngoài Git; không commit artifact browser tự sinh.

<a id="ket-qua-vong-7"></a>

## Kết quả vòng 7: nhập liệu và việc cần làm (20/11/2026)

- `npm run check` (đọc `.env` local): qua lint, format, typecheck, **75 unit / 19 file**, **67 integration / 8 file** và build. Thêm [artisan-work.test.mjs](../tests/integration/artisan-work.test.mjs) (6 ca) và 10 ca unit ([text.test.ts](../apps/web/src/lib/text.test.ts), [quantity.test.ts](../apps/web/src/lib/quantity.test.ts), [location-point.test.ts](../apps/web/src/features/artisans/location-point.test.ts), mở rộng [format.test.ts](../apps/web/src/lib/format.test.ts)). Ca integration mới xóa nháp thiếu trường của chính nó vì migration hoàn tác ở `environment.test.mjs` từ chối chạy khi còn nháp như vậy.
- `npm run test:e2e` trên CSDL `vcraft_e2e` riêng: **175 ca qua, 48 ca bỏ qua theo project, 0 thất bại**. Thêm [tec-03.spec.ts](../tests/e2e/tec-03.spec.ts): 19 ca, chạy ở project `tec03-390` và `tec03-1440` (cấu hình ở [playwright.config.ts](../playwright.config.ts); ba project cũ bỏ qua file này). Đặt `E2E_SHOTS=<thư mục>` để file lưu ảnh chụp từng màn hình khi xem lại thủ công.
- Ba bước có sẵn phải đổi vì giao diện đổi theo yêu cầu (không bỏ hay yếu kiểm tra): chọn phân loại và nhà vườn nay là ô gợi ý thay cho `<select>`, nên [admin-workspace.spec.ts](../tests/e2e/admin-workspace.spec.ts) chọn bằng gõ rồi bấm gợi ý ([combobox.ts](../tests/e2e/combobox.ts)), và hai kiểm tra “nhà vườn nhận yêu cầu có giá trị slug” ở [buyer-workspace.spec.ts](../tests/e2e/buyer-workspace.spec.ts), [artisan-workspace.spec.ts](../tests/e2e/artisan-workspace.spec.ts) nay kiểm chữ hiển thị là tên vườn **và** ô ẩn gửi API là slug.
- Lỗi thật phát hiện khi viết E2E và đã sửa: nút “Thử lại” trong khung lỗi dùng chung có kiểu mặc định `submit`, nên nằm trong form (đếm nhà vườn phù hợp, danh sách sản phẩm của form tạo lô) thì bấm sẽ gửi form (lưu nháp). Nay có `type="button"`.
- CSDL phát triển (`vcraft`, cổng 5433) **không đổi**: số dòng của toàn bộ 23 bảng và băm nội dung hai bảng (`artisan_profiles`, `quotation_requests`) trước và sau khi chạy `check` và E2E trùng nhau. E2E chỉ ghi vào `vcraft_e2e`, integration vào `vcraft_test`; không có kết nối tới CSDL production.
- Đã xem ảnh chụp ở 390 và 1.440 px: tạo yêu cầu (đang đếm, đếm lỗi, gợi ý, tự điền, quy đổi), hộp xác nhận chấp nhận chào giá và phương án, chào giá của nhà vườn, lý do hủy ở ba vai trò, danh sách khách (hạn nhận và “Đến lượt bạn”), ô tiền lỗi, chọn vị trí trên bản đồ (bấm, bàn phím, nền lỗi), tổng quan nhà vườn (có dữ liệu, rỗng, lỗi) và tạo lô khi chưa có sản phẩm. Sau khi xem sửa hai điểm: danh sách gợi ý không tự mở khi tiêu điểm được chuyển bằng mã (che mất lỗi), và ô nhập không bị kéo cao khi ô bên cạnh có gợi ý (`align-content: start` ở `Field`).
- **Chưa kiểm:** điện thoại thật và camera, Safari/Firefox, tile OSM thật (E2E dùng ảnh tile kiểm thử), liên kết lô vượt 20 và nhãn “Lý do” của yêu cầu Không thành bằng E2E.

<a id="ket-qua-vong-9"></a>

## Kết quả vòng 9: sửa còn sót và các mục còn lại của SRS (21/11/2026)

- `npm run check`: qua lint, định dạng, kiểm kiểu, **80 unit / 20 file**, **118 integration / 14 file** và build. Có thêm 5 ca unit ([reallocation-rules.spec.ts](../apps/api/src/modules/orders/reallocation-rules.spec.ts)) và 6 file integration mới: complaints (8 ca), bid-extension (7), landmarks (8), reallocation (15), password-reset (11), buyer-turn (2). `environment.test.mjs` đảo và dựng lại cả năm migration mới (có `down()` chạy được).
- `npm run test:e2e` trên CSDL `vcraft_e2e` riêng: **200 ca qua, 48 ca bỏ qua theo cấu hình project/viewport (bằng số ca bỏ qua của vòng trước, không thêm ca nào bị bỏ), 0 thất bại**. Lượt đầu hết thời gian ở hai ca mobile KB-03 và KB-05. Chạy lại đầy đủ sau khi integration kết thúc thì cả hai ca qua với cấu hình cũ. Mới: [round9.spec.ts](../tests/e2e/round9.spec.ts) (10 ca × hai khổ 390 và 1.440 px) và [password-reset.spec.ts](../tests/e2e/password-reset.spec.ts) (3 ca ở 390 px, luồng đầy đủ qua Mailpit thật). Ba chỗ phải đổi cho khớp thiết kế mới, không yếu đi kiểm tra: [tec-03.spec.ts](../tests/e2e/tec-03.spec.ts) (bảng “Việc cần làm” nay có bốn nhóm, mỗi nhóm rỗng là một dòng chữ), [environment.spec.ts](../tests/e2e/environment.spec.ts) (đếm ghim vườn loại ghim điểm chung bằng `:not(.landmark-marker)`) và [artisan-work.test.mjs](../tests/integration/artisan-work.test.mjs) (thêm khóa `reallocations`).
- `python scripts/check_repository.py`: qua.
- **CSDL phát triển**: số dòng của cả 23 bảng trùng trước và sau `npm run check` và E2E. Sau đó chạy `npm run db:migrate` riêng ở `127.0.0.1:5433`: áp dụng năm migration vòng 9, giữ nguyên số dòng của 22 bảng sẵn có ngoài lịch sử migration, thêm năm bản ghi lịch sử và năm bảng rỗng. `/api/health` cục bộ trả `ok`. Integration ghi vào `vcraft_test`, E2E vào `vcraft_e2e`.
- Đã xem ảnh chụp ở 390 và 1.440 px: danh sách yêu cầu có bộ lọc “Đến lượt bạn”, phản ánh (form, đã gửi, danh sách BQL, phản hồi), gia hạn nhận chào giá (khách, nhà vườn), điểm chung (quản lý, form hai bản đồ, bản đồ công khai, danh sách, popup), điều phối lại (lập đề nghị, chờ xác nhận ở BQL và khách mua, bảng việc cần làm, mục của nhà vườn nhận, đã áp dụng), quên mật khẩu (form, đã gửi, đặt mới, liên kết đã dùng, hướng dẫn khi chưa có SMTP). Bàn giao vòng 9 kiểm lại tên điểm chung đầy đủ nằm ngoài khung bản đồ khi rê chuột hoặc đặt tiêu điểm, tên trong danh sách và popup, và vùng gập phản ánh có mũi tên đổi hướng, viền tiêu điểm, vùng chạm tối thiểu 44 px và mở được bằng Enter. Integration bổ sung ca CT-09 kiểm hết hiệu lực và thông báo ngay cho khách mua và nhà vườn nhận. Ảnh nằm ngoài Git ở `/tmp/vbloom-round9/`. **Chưa kiểm** điện thoại thật, Safari, Firefox.

### Bằng chứng production (chỉ GET ẩn danh, 21/11/2026)

- **Bản đồ (MAP-01).** Chromium headless mở https://vbloom.shop/ban-do: 16 yêu cầu tile OSM đều HTTP 200 (Referer `https://vbloom.shop/`), 16/16 `<img>` tile giải mã được, 14 ghim nhà vườn, không thông điệp CSP hay `Refused to…`, không yêu cầu thất bại. Nên không có lỗi cần sửa ở `img-src`, URL tile hay chính sách referrer: CSP cho phép `https://tile.openstreetmap.org` và lớp tile đặt `referrerPolicy: 'strict-origin-when-cross-origin'` riêng dù trang là `no-referrer`. Ảnh: `/tmp/vbloom-round9/prod-map-1440.png`.
- **Header HTTPS (SEC-01)** từ `curl -D -` tới `/ban-do` và `/api/health` (cùng bộ header; chạy qua Cloudflare, HTTP/2):

| Header                                                                                                  | Giá trị                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `strict-transport-security`                                                                             | `max-age=31536000; includeSubDomains`                                                                                                                                                                                                                                                                        |
| `content-security-policy`                                                                               | `default-src 'self'; base-uri 'self'; font-src 'self' https: data:; form-action 'self'; frame-ancestors 'self'; img-src 'self' data: blob: https://tile.openstreetmap.org; object-src 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self' https: 'unsafe-inline'; upgrade-insecure-requests` |
| `x-content-type-options`                                                                                | `nosniff`                                                                                                                                                                                                                                                                                                    |
| `x-frame-options`                                                                                       | `SAMEORIGIN`                                                                                                                                                                                                                                                                                                 |
| `referrer-policy`                                                                                       | `no-referrer`                                                                                                                                                                                                                                                                                                |
| `cross-origin-opener-policy` / `cross-origin-resource-policy`                                           | `same-origin` / `same-origin`                                                                                                                                                                                                                                                                                |
| `origin-agent-cluster`                                                                                  | `?1`                                                                                                                                                                                                                                                                                                         |
| `x-dns-prefetch-control`, `x-download-options`, `x-permitted-cross-domain-policies`, `x-xss-protection` | `off`, `noopen`, `none`, `0`                                                                                                                                                                                                                                                                                 |
| `cache-control` (HTML)                                                                                  | `no-cache`                                                                                                                                                                                                                                                                                                   |

### SRS sau vòng 9

[SRS](srs.md) ghi luồng điều phối lại đã chốt (QT-PB-18, QT-DT-06, QĐ-18), thư an ninh đặt lại mật khẩu khi có SMTP (QT-TK-08, QĐ-19), và môi trường demo HTTPS cùng nguồn ảnh (§12).

<a id="ket-qua-vong-10"></a>

## Kết quả vòng 10: đồng bộ giao diện, email và không gian làm việc (22/11/2026)

- **Kiểm tra tĩnh, unit, build và repository:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build` đều đạt; unit test (`npm test`) qua **88 ca / 23 file** (thêm [mail-templates.spec.ts](../apps/api/src/modules/auth/mail-templates.spec.ts) 3 ca, [validation.test.ts](../apps/web/src/features/auth/validation.test.ts) 2 ca, [grouping.test.ts](../apps/web/src/features/notifications/grouping.test.ts) 3 ca).
- **Integration (`vitest.integration.config.ts`):** qua **121 ca / 15 file** (thêm [notifications-paging.test.mjs](../tests/integration/notifications-paging.test.mjs) 3 ca kiểm phân trang `page`/`pageSize`/`unread=1` ở `/api/notifications`, cô lập tài khoản, validate 422 và `pageSize` trên `/api/orders` cùng `/api/admin/complaints`).
- **E2E (`npx playwright test` trên CSDL `vcraft_e2e` và Mailpit):** **210 ca qua, 48 ca bỏ qua theo cấu hình project/viewport, 0 thất bại**. Bổ sung dự án `round10-390` và `round10-1440` trong [playwright.config.ts](../playwright.config.ts) chạy [round10.spec.ts](../tests/e2e/round10.spec.ts) (5 ca × 2 khổ = 10 ca); cập nhật bộ chọn ở [password-reset.spec.ts](../tests/e2e/password-reset.spec.ts), [buyer-workspace.spec.ts](../tests/e2e/buyer-workspace.spec.ts), [admin-workspace.spec.ts](../tests/e2e/admin-workspace.spec.ts), [round9.spec.ts](../tests/e2e/round9.spec.ts) và [tec-03.spec.ts](../tests/e2e/tec-03.spec.ts) theo nút xóa/bộ lọc tự áp dụng mới mà không giảm điều kiện kiểm tra.
- **Ảnh đối chiếu & kiểm tra seed (D.4):**
  - Ảnh `before`/`after` (390 và 1.440 px cho luồng auth, tài khoản khách mua/nhà vườn/BQL) và bản render HTML email Mailpit (900 và 390 px) lưu ngoài Git tại `/tmp/vbloom-round10/{before,after,email}/`.
  - Rà soát seed thực tế (không sửa mã seed): chuỗi có hậu tố hash, `Yêu cầu vòng 9 …`, `Lượt … nháp` phát sinh từ các ca E2E, không đến từ script seed. Các bản ghi thử nghiệm còn trong seed gồm [demo.ts](../apps/api/src/database/seed/demo.ts) (`'Lứa lay ơn thử nghiệm'`, `'Hoa lay ơn thử nghiệm'`, `'Bản nháp chưa đăng'`) và [enrichment-transactions.ts](../apps/api/src/database/seed/enrichment-transactions.ts) (nhãn `(demo)` và tiền tố `Demo mở rộng: …`).
- **Chưa kiểm:** thiết bị di động thật, Firefox/Safari, gửi mail đặt lại mật khẩu thật tới tài khoản production.

### Vòng 10.1: sửa lỗi rà soát vòng 10, hoàn thiện UX, trợ năng và seed (23/11/2026)

- **Sửa lỗi hồi quy & dữ liệu seed:** khắc phục 5 lỗi sau rà soát (xóa khóa lỗi mảng rỗng và giữ hiện `Notice` 429/500 ở form đặt lại mật khẩu; giữ khoảng trắng ở ô tìm kiếm `ListFilters`; `replace: true` khi debounce tìm kiếm để không làm rác lịch sử; thêm khóa phụ `id` cho các truy vấn phân trang `skip`/`take`; hiển thị trạng thái lỗi từng thẻ đếm `–` kèm nhãn `Không tải được` và nút thử lại thay cho `0`). Hoàn thiện 9 mục UX (nút icon đánh dấu đã đọc 44 px, danh sách việc cần xử lý BQL hiển thị mục chờ lâu nhất thay vì lặp số thẻ đếm, tách `Tổng quan` khỏi nhóm điều phối, nhãn `n đơn trễ hạn` tông `danger` ở khách mua, chân trang bám đáy `100dvh` trên `#root`, nút phân trang đồng nhất, mép mờ + tự cuộn tab đang chọn trên mobile, đường ngăn mục `Tài khoản`, ưu tiên cột lịch điện nước) và 4 mục trợ năng (`aria-live` gọn cho tổng hợp quy tắc mật khẩu, văn bản ẩn trong liên kết thay `aria-label` trên `<span>`, từng nhóm `<ul aria-labelledby>`, `Button` busy giữ focus bằng `aria-disabled="true"`). Đổi 3 tên bản ghi trong [demo.ts](../apps/api/src/database/seed/demo.ts) sang tên Tây Tựu tự nhiên (`Lứa lay ơn đỏ vụ thu`, `Hoa lay ơn cho tiệc cuối tuần`, nháp `Dự kiến lịch họp các hộ trồng hoa đầu vụ`); không nạp lại hay chỉnh dữ liệu trên production.
- **Kiểm tra sau sửa:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build` đạt; unit test (`npm test`) qua **90 ca / 24 file** (thêm [wait-time.test.ts](../apps/web/src/features/workspace/wait-time.test.ts)); integration (`npm run test:integration`) qua **122 ca / 15 file** (thêm ca phân trang 45 thông báo trùng `createdAt` trong [notifications-paging.test.mjs](../tests/integration/notifications-paging.test.mjs)); Playwright E2E (`npm run test:e2e`) qua **218 ca, 48 ca bỏ qua theo project, 0 thất bại** (thêm các ca hồi quy A1–A5, UX và trợ năng trong [round10.spec.ts](../tests/e2e/round10.spec.ts), không có lỗi console); `python scripts/check_repository.py` đạt. Ảnh đối chiếu trước/sau 390 và 1.440 px lưu ngoài Git tại `/tmp/vbloom-round10-1/{before,after}/` và đã xem kiểm tra trực quan.

### Vòng 10.2: sửa sót rà soát, trạng thái bận thông báo và ổn định CI (23/11/2026)

- **Thay đổi:** triển khai `06e832e` (vòng 10.1) lên `deploy/vbloom` và kiểm tra ẩn danh trên production; sửa `GET /api/orders?late=1` sắp xếp theo `(r.neededOn ASC, o.id ASC)` để tổng quan BQL (`Đơn trễ hạn lâu nhất`) và danh sách trễ hạn đưa đơn có ngày cần giao sớm nhất lên đầu; bổ sung trạng thái bận trực quan theo từng dòng (spinner + token `--disabled-*`, `aria-busy`/`aria-disabled`, giữ focus và chặn gửi lặp) cho nút đánh dấu đã đọc ở `/thong-bao`; tách CI thành ba job song song (`repository`, `application`, `e2e`), thêm [scripts/requirements-dev.txt](../scripts/requirements-dev.txt) (`Pillow==12.2.0`), cache trình duyệt Playwright và tải lên report/trace khi E2E lỗi; đồng thời sửa hai race condition thời gian E2E phát hiện trên CI ([round9.spec.ts](../tests/e2e/round9.spec.ts) B3 chờ form sửa đóng + dọn điểm thử trong `finally`, và [header-hero.spec.ts](../tests/e2e/header-hero.spec.ts) chờ trang đủ chiều cao cuộn và header thu gọn ổn định thay cho ngủ cố định 350 ms).
- **Kiểm tra:** `npm run check` đạt (`lint`, `format:check`, `typecheck`, **90 unit / 24 file**, **123 integration / 15 file** — thêm ca sắp xếp `late=1` cho cả 3 vai trò trong [notifications-paging.test.mjs](../tests/integration/notifications-paging.test.mjs), và build); `npm run test:e2e` qua **218 ca, 48 ca bỏ qua theo project/viewport, 0 thất bại** (cùng kiểm tra bận/chặn gửi lặp nút đánh dấu đã đọc trong [round10.spec.ts](../tests/e2e/round10.spec.ts)); `python scripts/check_repository.py` và `python -m unittest discover -s scripts/tests -v` (**14 ca**) đạt. Ảnh chụp tổng quan BQL và hộp thông báo lúc đang xử lý ở 390 và 1.440 px lưu ngoài Git tại `/tmp/vbloom-round10-2/` và đã kiểm tra trực quan.

<a id="ket-qua-cai-tien-2026-11-26"></a>

### Cải tiến kiến trúc sau rà soát (26/11/2026)

1. **Định giá đơn hàng (`bigint`):** tập trung phép tính tiền đồng nguyên và `vndBigInt` transformer tại [valuation.ts](../apps/api/src/modules/orders/valuation.ts); mở rộng `orders.totalValue` và `reallocation_proposals.valueDelta` bằng migration [1795304800000-widen-order-valuation-bigint.ts](../apps/api/src/database/migrations/1795304800000-widen-order-valuation-bigint.ts) có chốt từ chối `down()` khi còn dữ liệu ngoài ngưỡng 32 bit. Kiểm tra qua [valuation.spec.ts](../apps/api/src/modules/orders/valuation.spec.ts) (4 ca unit), [order-valuation.test.mjs](../tests/integration/order-valuation.test.mjs) (3 ca integration gồm `30.000 × 80.000 = 2.400.000.000 đ` qua `accept-bid` và `accept-plan`, ranh giới 32 bit và kiểm migration tiến/lùi) và [round10.spec.ts](../tests/e2e/round10.spec.ts) trên UI khách mua.
2. **Vòng đời đề nghị điều phối lại:** dùng chung quy tắc hết hạn và chốt toán dưới khóa `RequestLocker.run(requestId)` tại [reallocations.service.ts](../apps/api/src/modules/orders/reallocations.service.ts) cho `awaitingBuyer`, chi tiết đơn, `GET /api/my/work` và lệnh gửi/chấp nhận/từ chối; ghi nhận hết hiệu lực một lần dù đọc lặp hoặc đọc đồng thời. Kiểm bổ sung 2 ca trong [reallocation.test.mjs](../tests/integration/reallocation.test.mjs) (17 ca qua).
3. **Kết quả giao đơn hàng:** trích xuất [fulfillment.ts](../apps/api/src/modules/orders/fulfillment.ts) dùng chung `summarizeOrderFulfillment` giữa chi tiết đơn, `plan-rules.ts` và thông báo `order.delivered` (`buildDeliveredNotification`), giữ quy tắc QĐ-21 và idempotency một sự kiện giao xong. Kiểm qua [fulfillment.spec.ts](../apps/api/src/modules/orders/fulfillment.spec.ts) (4 ca unit), [quotations-orders.test.mjs](../tests/integration/quotations-orders.test.mjs) (23 ca integration gồm giao đủ, giao thiếu 400/1.000 cành, hủy một phần và thao tác lặp đồng thời) và E2E `/thong-bao` → `/don-hang/:id` trong [round10.spec.ts](../tests/e2e/round10.spec.ts).
4. **Hạn nhận chào giá:** tách [bid-deadline.ts](../apps/api/src/modules/quotations/bid-deadline.ts) đồng bộ `now <= bidDeadline` (TC-07) trên danh sách khách/nhà vườn/BQL, `GET /api/my/work` và `PUT /api/my/invitations/:id/bid`; `RequestLocker.sweep(scope?)` xả theo lô 200 bản ghi thực sự đến hạn (`SWEEP_BATCH_SIZE = 200`, bỏ qua yêu cầu đã đóng nhận vẫn còn chào giá hợp lệ). Kiểm qua [bid-deadline.spec.ts](../apps/api/src/modules/quotations/bid-deadline.spec.ts) (2 ca unit) và [bid-deadline.test.mjs](../tests/integration/bid-deadline.test.mjs) (2 ca integration với đồng hồ cố định trước/đúng/sau hạn và tập 425 bản ghi vượt 200 dòng).
5. **Dữ liệu việc cần xử lý theo vai trò:** hợp nhất tại [work-items.ts](../apps/web/src/features/workspace/work-items.ts) dùng chung query có kiểu, cache tách `userId`, mapper thuần cho nav/tổng quan/bảng việc cần làm và `invalidateWorkspaceQueries`; bỏ request `/api/orders?status=in_production&pageSize=1` ngoài `/yeu-cau-bao-gia` (trang `/don-hang` giảm từ 3 xuống 2 request metric), `GET /api/my/work` chỉ gọi 1 lần trên `/quan-ly`, và nút **Thử lại** trên tổng quan BQL chỉ gọi lại nguồn lỗi thay vì 4/4 endpoint. Kiểm qua [work-items.test.ts](../apps/web/src/features/workspace/work-items.test.ts) (4 ca unit) và [round10.spec.ts](../tests/e2e/round10.spec.ts) ở 390 và 1.440 px.

- **Kết quả kiểm tra đầy đủ (26/11/2026):**
  - `npm run check`: đạt (`eslint`, `prettier --check`, `tsc --noEmit`, **104 unit / 28 tệp**, **131 integration / 17 tệp** trên `vcraft_test`, production `build`).
  - `npm run test:e2e`: **222 ca qua, 48 ca bỏ qua theo cấu hình project/viewport, 0 thất bại** trên `vcraft_e2e` + Mailpit.
  - `python scripts/check_repository.py`: đạt sau cập nhật tài liệu.
  - **Kiểm tra trực quan 390 và 1.440 px:** đã xem ảnh chụp tại `/tmp/vbloom-arch-review/` cho tổng quan BQL phục hồi từng phần, tổng quan nhà vườn, đơn hàng `2.400.000.000 đ` và thông báo giao thiếu `600/1.000 cành` (thiếu `400 cành`).
  - **Giới hạn:** chưa áp dụng migration định giá ở production. Chưa kiểm thiết bị di động thật, Firefox hoặc Safari.
  - **CSDL phát triển:** đã chạy `npm run db:migrate` trên `127.0.0.1:5433/vcraft`. Cả hai cột định giá là `bigint`. Đối chiếu trước và sau cho thấy dữ liệu của 9 đơn và bảng đề nghị (0 dòng) giữ nguyên. `/api/health` qua Vite trả `ok`.
  - **Kiểm lại xử lý hết hiệu lực:** `npm run check` đạt 104 ca unit và 133 ca integration trên CSDL kiểm thử riêng, gồm hai ca mới cho lệnh rút muộn đồng thời và đề nghị thay thế bị từ chối. Bộ kiểm định giá dọn đơn, phần phân bổ và đề nghị theo ID yêu cầu do chính bộ kiểm tạo. Chạy lại các project Playwright vòng 9 và vòng 10 ở 390 và 1.440 px, cả 44 ca đều qua. Ca đếm request chờ phản hồi cho một lần vào trang để tránh đếm request từ lần điều hướng bị hủy.

<a id="ket-qua-ra-soat-tong-the-2026-11-26"></a>

### Sửa toàn diện sau rà soát web & API (26/11/2026)

- **Kiểm tra tĩnh, unit và integration (`npm run check`):** đạt `eslint . --max-warnings 0`, `prettier --check`, `tsc --noEmit`, **104 unit / 28 tệp**, **141 integration / 18 tệp** trên `vcraft_test` (thêm [review-fixes.test.mjs](../tests/integration/review-fixes.test.mjs) 5 ca cùng 3 ca bổ sung trong `catalog-traceability`, `quotations-orders`, `reallocation`) và production `build`.
- **Kiểm tra trình duyệt (`npm run test:e2e` trên `vcraft_e2e` + Mailpit):** lượt chạy toàn bộ trước khi chỉnh bộ chọn ở [round10.spec.ts](../tests/e2e/round10.spec.ts) đạt **236 ca qua, 48 ca bỏ qua theo cấu hình project/viewport, 1 thất bại** tại `round10-1440` (`round10.spec.ts:1173` — do sau khi sửa `allocation.delivered` trỏ đúng `/don-hang/:orderId`, hai thông báo giao hàng cùng `href` và cùng `createdAt` nên `.first()` phụ thuộc UUID; gồm đủ 15/15 lượt [review-fixes.spec.ts](../tests/e2e/review-fixes.spec.ts) trên `chromium`/`tablet`/`mobile` qua). Sau khi thu hẹp bộ chọn theo tiền tố tiêu đề `/^Đơn hàng /`, chạy `npm run format`, `npm run lint`, `npm run format:check`, `npm run typecheck` và `npx playwright test tests/e2e/round10.spec.ts`: **22/22 ca qua** trên `round10-390` và `round10-1440`.
- **Kiểm tra cấu trúc repo:** `python scripts/check_repository.py` đạt.
- **Giới hạn:** chưa chạy lại toàn bộ `npm run test:e2e` sau một sửa đổi bộ chọn ở `round10.spec.ts`; thiết bị di động thật, Firefox, Safari và triển khai production không nằm trong lượt chạy local này.

<a id="ket-qua-viec-4"></a>

## Kết quả Việc 4: hoàn thiện và kiểm chứng (04/12/2026)

Phạm vi ở [kế hoạch nhận diện, mục 8](ui-identity-plan.md). Số đo là số phòng thí nghiệm trên máy phát triển, không phải dữ liệu người dùng thật.

### Hiệu năng trước và sau

Cùng một CSDL vừa seed, đo bằng [measure-web-vitals.mjs](../scripts/measure-web-vitals.mjs), trung vị 5 lượt. “Trước” là `main`, “sau” là nhánh `ui/identity-4-polish`.

| Cấu hình, trang       | LCP (ms) trước → sau | CLS trước → sau | Tương tác (ms) | JS tải đầu (KB) | Tổng tải đầu (KB) |
| --------------------- | -------------------- | --------------- | -------------- | --------------- | ----------------- |
| Điện thoại, trang chủ | 3176 → 2240          | 0 → 0           | 40 → 40        | 236 → 173       | 946 → 748         |
| Điện thoại, bản đồ    | 3096 → 2784          | 0 → 0           | 72 → 72        | 253 → 182       | 438 → 375         |
| Điện thoại, danh mục  | 6008 → 2112          | 0 → 0           | 56 → 56        | 228 → 163       | 1011 → 862        |
| Điện thoại, trang lô  | 3604 → 3292          | 0,095 → 0       | 24 → 40        | 229 → 157       | 536 → 472         |
| Máy tính, trang chủ   | 184 → 172            | 0 → 0           | 24 → 24        | 236 → 173       | 2106 → 1916       |
| Máy tính, bản đồ      | 248 → 240            | 0,015 → 0,015   | 40 → 48        | 253 → 182       | 829 → 766         |
| Máy tính, danh mục    | 208 → 132            | 0 → 0           | 24 → 24        | 228 → 163       | 2088 → 2090       |
| Máy tính, trang lô    | 160 → 156            | 0,067 → 0       | 24 → 24        | 229 → 157       | 1064 → 955        |

- Ô bản đồ được thay bằng ảnh cố định khi đo, nên số của `/ban-do` không gồm thời gian tải ô nền. Số đo lấy khi còn dùng CARTO; việc đổi về OpenStreetMap không đổi cách đo.
- Trên điện thoại giả lập, LCP trang bản đồ (2,8 giây) và trang lô (3,3 giây) vẫn quá ngưỡng “tốt” 2,5 giây.
- Gói chính giảm từ 749,90 KB (gzip 250,82) xuống 458,10 KB (gzip 142,10); `apps/web/dist` từ 33 MB xuống 26 MB.

### Kiểm tra tự động

| Lệnh                                                 | Kết quả                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| `npm run lint`, `format:check`, `typecheck`, `build` | Đạt                                                                             |
| `npm test`                                           | 51 file, 161 test đạt (sau khi đổi về OSM, bỏ `tile-url.test.ts` cùng mã CARTO) |
| `npm run test:integration`                           | 23 file, 176 test đạt                                                           |
| `npm run test:e2e`                                   | 268 đạt, 50 bỏ qua theo cấu hình viewport, 0 trượt (lượt cuối)                  |
| `python scripts/check_repository.py`                 | Đạt                                                                             |
| `python scripts/verify_demo_images.py`               | `PASS: 405 ảnh Sunburst`, 202,9 MiB JPEG                                        |
| `python -m unittest discover -s scripts/tests`       | 16 test đạt                                                                     |

Lượt E2E đầy đủ đầu tiên của đợt này có **255 đạt, 13 trượt, 50 bỏ qua**. Chạy cùng các file đó trên `main` thì 10 ca cũng trượt, tức là có sẵn trước đợt này:

- `commercial-foundation.spec.ts`: bộ chọn chữ khớp hai phần tử (3 ca) — sửa bộ chọn.
- `environment.spec.ts`: số ảnh trong trang nguồn ghi cứng 19/190 đã cũ (3 ca) — đếm từ manifest; điện thoại và máy tính bảng không có trạng thái rỗng trên bản đồ khi không vườn nào đang mở (2 ca) — sửa giao diện.
- `public-review.spec.ts`: ảnh kết cấu bị phóng to (2 ca) — đổi thành nền CSS.

Ba ca còn lại phát sinh trên nhánh này và đã sửa: hai ca `public-review.spec.ts` (máy tính bảng, điện thoại) hết giờ vì ảnh băng chuyền tải lười nằm ngoài khung không giải mã được; một ca mới trong `header-hero.spec.ts` cho thấy tải mã trang lỗi làm vùng nội dung trắng (sửa trong `app.tsx`). `public-review.spec.ts` cũng bắt được ảnh “Một ngày ở Tây Tựu” thiếu `height: auto`. Không ca nào bị bỏ qua hay nới điều kiện. Test sửa: hai bộ chọn/số đếm nêu trên, `public-review.spec.ts` đặt `loading="eager"` trước khi giải mã, `round9.spec.ts` và `tec-03.spec.ts` chặn thêm miền CARTO, `commercial-phase4.spec.ts` theo chữ mới của trang thống kê; thêm ca tải chunk lỗi vào `header-hero.spec.ts`.

### Kiểm tra trên trình duyệt

- `npm run ui:report` (đủ vai trò, có seed lại): 100 màn hình ở 1.440 và 390 px, không lỗi console hay trang, request thất bại, ảnh hỏng hoặc tràn ngang. Đã xem toàn bộ ảnh. Báo cáo có chặn ô bản đồ nên không dùng để đánh giá lớp nền thật.
- axe-core (WCAG 2.x A/AA và best-practice) trên trang công khai và các vai trò ở 390 và 1.440 px: 0 vi phạm ở lượt cuối.
- Kịch bản demo mục 8 chạy qua giao diện ở 1.440 và 390 px: cả năm bước đạt, không lỗi console, 5xx hay tràn ngang. Bộ lọc “đang mở cửa” phụ thuộc giờ thật nên khi trình diễn cần chạy trong giờ đón khách.
- Chạy nhiều lượt kiểm tra liên tiếp trên cùng một máy chủ sẽ chạm giới hạn 30 lần đăng nhập/15 phút/IP; chạy `node scripts/e2e-prepare.mjs` để seed lại.

### Ảnh

- Không ảnh nào phải sinh lại vì trượt tiêu chí. Sinh thêm 3 ảnh đôi tay để vườn cùng loại không lặp ảnh (tổng 405 ảnh Sunburst).
- 16 ảnh nhận diện không còn được dùng bị loại khỏi bundle; ảnh gốc và bản ghi nguồn vẫn trong repo.
- Còn lặp ảnh trên cùng trang do dữ liệu seed: ảnh đại diện trang lô là ảnh nhật ký mới nhất; ảnh chính sản phẩm và ảnh thu nhỏ; một số thẻ lô ở trang nhà vườn và nhật ký dùng lại ảnh sản phẩm hoặc ảnh công đoạn.

### Lỗi backend sửa kèm (ngoài phạm vi giao diện)

Phát hiện khi rà soát mã; không đổi API, quyền hay nghiệp vụ, mỗi lỗi có test và được commit riêng:

- Nhãn route của `/metrics` lấy đường dẫn thật khi không khớp route nào, làm số chuỗi tăng không giới hạn.
- Cổng thanh toán lỗi lúc đặt hàng làm mất giỏ hàng.
- Outbox gửi chậm làm đứng các tác vụ quét định kỳ.
- Một vé tham quan lỗi làm dừng việc xử lý các vé còn lại.

<a id="ket-qua-tai-khoan-thanh-vien"></a>

## Kết quả: tài khoản thành viên chung (plans/003)

Trạng thái: **đã triển khai trên `main`, kiểm thử đã chạy ngày 12/12/2026.**

- `npm run lint`, `npm run format:check`, `npm run typecheck`: qua. `npm test`: 52 tệp, 166 ca qua.
- `npm run test:integration`: 24 tệp, 185 ca qua, gồm [unified-accounts.test.mjs](../tests/integration/unified-accounts.test.mjs) (9 ca).
- `npm run test:e2e`, lượt đầy đủ do agent kiểm thử chạy: 332 qua, 4 hỏng, 50 bỏ qua theo cấu hình project. Sau đó sửa hai lỗi và chạy lại có trọng tâm thay vì lượt đầy đủ:
  - KB-06 ở 360 px: bảng “Thao tác khác” tràn khỏi màn hình (xem [workspace](features/workspace.md)). Đã sửa CSS; `admin-workspace.spec.ts` và `buyer-workspace.spec.ts` ở `mobile`/`chromium`: 20/20 qua.
  - [unified-accounts.spec.ts](../tests/e2e/unified-accounts.spec.ts) (project `unified-390`, `unified-1440`): 20/20 qua khi lặp hai lần. Đã sửa chỗ chờ trang trong test, và ghi chú “Sản phẩm của nhà vườn bạn” không còn hiện hai lần trên trang sản phẩm.
  - Còn hỏng: `foundation.spec.ts:24` (phím mũi tên trên ô “Sắp xếp” không đổi URL). Lỗi có sẵn: chạy trên bản sạch `HEAD` cũng hỏng; chưa sửa.
- `npm run ui:report`: 108 màn hình. Đã thêm `/mo-nha-vuon`, vai trò `farm_pending` và chủ vườn ở `/khach-hang`, rồi xem ảnh máy tính và điện thoại.
- `python3 scripts/check_repository.py`: qua.

Các điểm cần có bằng chứng: luật OR `@Roles`/`@FarmAccess`; `GET /api/auth/me` có `farm`; đăng ký bắt buộc `privacyConsent`; `POST /api/artisans/apply` (email chưa xác minh 403, đã có nhà vườn 409, hai lần nộp song song); duyệt/từ chối/tạm ngưng nhà vườn; kiểm duyệt viên không khóa được tài khoản; nhân viên theo email; `OWN_FARM` ở giỏ/thanh toán/báo giá/đánh giá/tham quan/hội thoại/khiếu nại; kiểm duyệt viên xem tin nội bộ và tải ảnh tin/điểm chung; hai không gian Mua hàng/Kênh nhà vườn ở 390 px và 1.440 px.

## Kiểm tra trình duyệt sau đợt củng cố bảo mật, SePay và tách lớp (19/12/2026)

Lần đầu chạy E2E và `ui:report` trên nhánh sau các đợt: giới hạn đăng nhập theo (tài khoản, IP), đặt lại mật khẩu cần 2FA, thanh toán SePay, mọi lời gọi API chuyển vào `api.ts` từng tính năng và bỏ SQL thô ở backend.

- **E2E cuối (`npm run test:e2e`, CSDL `vcraft_e2e` + Mailpit): 343 qua, 50 bỏ qua theo cấu hình project/viewport, 0 thất bại** (thêm 4 ca [sepay.spec.ts](../tests/e2e/sepay.spec.ts) ở 390 và 1.440 px). Lượt đầu không chạy được ca nào: seed demo của E2E dừng vì lỗi hồi quy (bên dưới). Sau khi sửa, lượt đầy đủ đầu tiên là 335 qua, 8 thất bại, 50 bỏ qua; lượt sau 341 qua, 2 thất bại; lượt cuối 0 thất bại.
- **Hồi quy thật đã sửa trong mã ứng dụng:**
  1. `MessagingService.send/revise` dùng khóa dòng của ORM (`FOR UPDATE`) bắt buộc có giao dịch, nhưng seed và tác vụ nền gọi ngoài request (không có giao dịch của idempotency) nên TypeORM ném `PessimisticLockTransactionRequiredError` và làm hỏng `db:seed --demo`. Nay hai hàm tự mở giao dịch khi không có phạm vi ghi (`atomic()` trong [messaging.service.ts](../apps/api/src/modules/messaging/messaging.service.ts)); ca tích hợp mới trong [messaging-notifications-analytics.test.mjs](../tests/integration/messaging-notifications-analytics.test.mjs).
  2. Trang công khai `/trai-nghiem/:id` gọi `GET /api/payments/methods` (chỉ dành cho thành viên) nên khách nhận 401 và lỗi console; `usePaymentMethods(enabled)` nay chỉ bật cho thành viên đã đăng nhập ([sepay-transfer.tsx](../apps/web/src/features/payments/sepay-transfer.tsx), [tourism/pages.tsx](../apps/web/src/features/tourism/pages.tsx)). Do `ui:report` phát hiện.
  3. [web-static.ts](../apps/api/src/infrastructure/web-static.ts): tệp tĩnh không có bản nén sẵn (chunk nhỏ dưới 256 byte) bị 404 khi thư mục build nằm dưới thư mục ẩn như worktree `.claude/`, làm trang trắng. Thêm `dotfiles: 'allow'` (phần URL vẫn bị kiểm đoạn ẩn) và đổi [web-static.spec.ts](../apps/api/src/infrastructure/web-static.spec.ts) dựng thư mục build trong thư mục ẩn.
- **Thay đổi kỳ vọng hợp lệ của test (không yếu kiểm tra):**
  - KB-06 ([admin-workspace.spec.ts](../tests/e2e/admin-workspace.spec.ts)): đặt lại mật khẩu cần 2FA (`403 TWO_FACTOR_REQUIRED`). Test dùng bản sao riêng của tài khoản `super-admin` demo, kiểm UI báo cần xác thực khi chưa bật, bật 2FA bằng mã TOTP tính từ khóa hiển thị ([totp.ts](../tests/e2e/totp.ts)) rồi đặt lại thành công. Hàm mã TOTP dùng chung với [commercial-phase2.spec.ts](../tests/e2e/commercial-phase2.spec.ts).
  - SePay là phương thức mặc định khi đã cấu hình (E2E bật SePay trong [playwright.config.ts](../playwright.config.ts)): phase 2 (cọc đơn sỉ) và phase 4 (vé tham quan) chọn VietQR rõ ràng.
  - [foundation.spec.ts](../tests/e2e/foundation.spec.ts): ArrowDown trên `<select>` ở Chromium headless Linux mở danh sách thay vì đổi giá trị; đổi sang gõ chữ đầu tùy chọn (vẫn kiểm điều khiển dùng được bằng bàn phím). Mã `components.tsx` không đổi.
  - SC-06 phase 2: hai khổ màn hình chạy song song và cùng giao hai phần của một đơn xe lạnh dùng chung nên nút xác nhận chuyển từ dải trạng thái xuống từng phần phân bổ; test tìm cả hai chỗ, đúng vườn của ca. Race này vốn có trong thiết kế test, không do đợt tách lớp.
- **`npm run ui:report`:** 111 màn hình ở 1.440 và 390 px, không còn lỗi console/trang, ảnh hỏng hay tràn ngang sau khi sửa lỗi 2. Script thêm SePay giả cho máy chủ tạm, một vé tham quan chờ thanh toán SePay (màn `buyer-tour-sepay`, ảnh QR giả) và dùng UUID cho `Idempotency-Key` (trước đây mã hex bị API từ chối nên các thao tác ghi mẫu thất bại âm thầm). Đã xem: bảng SePay (cả hai khổ), thanh toán nhiều nhà vườn, quản lý tài khoản, yêu cầu báo giá mới, điều phối phương án (chào giá, form số lượng), hộp thư, thống kê nhà vườn. Sửa CSS duy nhất: cột nhãn của bảng doanh thu thống kê không bị bóp thành từng từ trên 390 px (`analytics.module.css` (đã gỡ ngày 23/12/2026)).
- Các kiểm tra khác: `npm run lint`, `format:check`, `typecheck`, `build` đạt; `npm test` 56 file, 199 ca; `npm run test:integration` 27 file, 214 ca (có ca mới); `python3 scripts/check_repository.py` đạt.
- **Chưa kiểm:** SePay với giao dịch ngân hàng thật; ảnh QR thật của `qr.sepay.vn` (bị thay trong test và báo cáo); thiết bị di động thật, Firefox, Safari.

## Kiểm tra trình duyệt sau khi đổi phông (TK-61, 01/01/2027)

Chạy trên macOS (8 GB bộ nhớ, Node 26.3.1, hai worker) với CSDL `_e2e` và Mailpit cục bộ. Bản đối chứng là `origin/main` tại `ca15448`, còn dùng Fraunces và Be Vietnam Pro.

- **Chạy lại trên `main` mới (`2af4fcc`):** unit 444/444, integration 297/297. E2E 515 ca: 435 qua, 78 bỏ qua theo cấu hình, 2 thất bại. Hai ca này được chạy lặp 10 lần trên cả hai bản, chạy cùng lúc nên máy tải nặng; bản gốc cũng hỏng, chưa sửa:

  | Kịch bản | `main` gốc | Phông mới | Nguyên nhân |
  | --- | --- | --- | --- |
  | SC-05 ([commercial-phase3.spec.ts](../tests/e2e/commercial-phase3.spec.ts), 360 px) | 5/10 thất bại | 2/10 thất bại | Ca chờ URL khớp `yeu-cau-bao-gia/…` nhưng `/yeu-cau-bao-gia/tao` cũng khớp, nên lấy `tao` làm mã yêu cầu. |
  | Cải tiến workspace ([round10.spec.ts](../tests/e2e/round10.spec.ts), 1.440 px) | 4/10 thất bại | 5/10 thất bại | Ca dài, mất 10–30 giây khi qua nên dễ vượt hạn 30 giây. |

- **E2E trước khi lấy `main` mới, sau khi sửa ba ca bên dưới: 510 ca, 430 qua, 78 bỏ qua theo cấu hình project/viewport, 2 thất bại.** Hai ca thất bại là [public-motion.spec.ts](../tests/e2e/public-motion.spec.ts) (chuyển ảnh, 768 px) và A3 ở [round10.spec.ts](../tests/e2e/round10.spec.ts) (390 px), đều hết 30 giây. Chạy riêng mỗi ca 12 lần trên cả hai bản thì qua hết, nên đây là lỗi không ổn định theo thời điểm, chưa sửa.
- **Lượt đầu, trước khi sửa: 427 qua, 78 bỏ qua, 5 thất bại thuộc 4 kịch bản.** Các ca thất bại được chạy lại trên cả hai bản; không kịch bản nào chỉ lỗi ở bản phông mới:

  | Kịch bản | Phông cũ, chạy lại | Phông mới, chạy lại | Nguyên nhân |
  | --- | --- | --- | --- |
  | Cuộn phóng bản đồ ([map-tiles.spec.ts](../tests/e2e/map-tiles.spec.ts)) | 6/9 thất bại | 6/9 thất bại | Leaflet chia độ cuộn trên Mac cho 3 nên một nấc 240 px chưa đổi cấp ảnh nền ở 1.280 và 360 px. Khi giả lập nền tảng Linux, ảnh nền đổi cấp ở cả ba khổ. |
  | KB-06 ([admin-workspace.spec.ts](../tests/e2e/admin-workspace.spec.ts)) | 2/9 thất bại | 3/9 thất bại | Tài khoản đã mở khóa; ca tìm nút “Khóa tài khoản” trong menu đã đóng. |
  | SC-02 ([commercial-phase1.spec.ts](../tests/e2e/commercial-phase1.spec.ts)) | 1/25 thất bại | 1/25 thất bại | Ca đọc hồ sơ trước khi yêu cầu ghi hoàn tất. Dòng “Đang chờ Ban quản lý duyệt thay đổi” đã hiện từ bước ngân hàng nên không chờ được bước đổi tên. |
  | KB-03 ([admin-workspace.spec.ts](../tests/e2e/admin-workspace.spec.ts)) | 0/9 thất bại | 0/9 thất bại | Lượt đầu quá 60 giây ở 1.280 px, nhiều khả năng do máy tải nặng. |

- **Ba ca đã sửa, không giảm điều kiện kiểm; mỗi ca qua 18/18 lần ở ba khổ:**
  - Bản đồ: so mức phóng thật (cấp ảnh nền cộng tỷ lệ kéo giãn) thay vì riêng cấp ảnh nền.
  - KB-06: chờ dòng tài khoản về “Hoạt động”, rồi mở lại menu để kiểm nút “Khóa tài khoản”. Trước đó nút chỉ hiện thoáng qua trong 220 ms khi menu đang đóng.
  - SC-02: chờ thông báo của đúng lần lưu tên, và chờ phản hồi thành công của lệnh duyệt trước khi đọc lại hồ sơ.
- **Đã sửa nút chọn phân đoạn (`Segmented`):** nhãn không được chọn nằm cao hơn nhãn đang chọn khoảng 3 px vì hàng ẩn giữ chỗ chữ đậm chiếm một phần chiều cao. Nay các nhãn thẳng hàng ở mọi trang đã đo, 390 và 1.440 px ([design.module.css](../apps/web/src/components/design.module.css)).
- **So sánh bố cục hai bản (trước khi lấy `main` mới):** 141 màn hình sau đăng nhập ở 390 và 1.440 px. Bản phông mới không thêm chữ bị tràn hoặc bị cắt, không tràn ngang và không còn phần tử dùng phông cũ.
- **`npm run ui:report` trên `main` mới, sau khi trả logo về phông cũ:** 171 màn hình ở 1.440, 1.920 và 390 px; không tràn ngang, không ảnh hỏng. Lỗi console duy nhất là mã 404 ở trang không tồn tại.
- **Logo:** so với bản gốc ở 390 và 1.440 px, kích thước lệch tối đa 0,1 px. Sau khi đổi logo chỉ chạy lại `signature`, `public-review` và `header-hero`: 69 qua, 46 bỏ qua theo cấu hình; không chạy lại toàn bộ E2E.
- **Chưa kiểm:** thiết bị di động thật, Firefox, Safari.

## Quy trình một tác vụ

1. Chọn phạm vi và mã yêu cầu từ [requirements](requirements.md), đọc mục tương ứng của [SRS](srs.md) và docs tính năng.
2. Làm trên một nhánh ngắn, tập trung một mục tiêu. Với công việc code, áp dụng hai skill trong repo theo [AGENTS.md](../AGENTS.md).
3. Triển khai, chạy kiểm tra phù hợp, cập nhật docs và coverage nếu mức hoàn thành thay đổi.
4. Dùng mẫu PR để ghi hành vi mới, bằng chứng kiểm tra và docs; review trước khi nhập nhánh chính.

Docs sau tác vụ là giải thích phiên bản hiện tại cho người đọc lẫn agent, không phải nhật ký code. Quy ước chi tiết tại [documentation](documentation.md).

## Kiểm tra đang chạy được

Git và `python scripts/check_repository.py` bỏ qua `.history/`, thư mục Local History của VS Code. Các bản đã lưu tại đó vẫn ở trên đĩa.

Chạy từ gốc repo:

```bash
python scripts/check_repository.py
python -m unittest discover -s scripts/tests -v
```

Muốn kiểm tra thêm nghĩa vụ docs so với một commit có sẵn:

```bash
python scripts/check_repository.py --base <commit-sha>
```

Thay `<commit-sha>` bằng commit gốc thực tế của tác vụ. Công cụ so sánh thay đổi với `HEAD`, không kiểm tra code chưa commit bằng tùy chọn này. Lệnh không có `--base` kiểm tra nội dung file hiện tại.

## CI hoạt động thế nào

Workflow [Repository checks](../.github/workflows/ci.yml) chạy khi push và pull request với ba job song song (ghim commit SHA cho các action và bật `persist-credentials: false`):

- **`repository` (`timeout-minutes: 10`):** chuẩn bị Python 3.12 (cache pip theo [scripts/requirements-dev.txt](../scripts/requirements-dev.txt)), cài Pillow==12.2.0 cho `test_demo_images.py`, chạy `scripts/check_repository.py` (kèm `--base` khi có base hợp lệ) và `python -m unittest discover -s scripts/tests -v`.
- **`application` (`timeout-minutes: 15`):** chuẩn bị Node theo `.nvmrc`, `npm ci`, khởi động container `db` và `db-test`, chạy `db:migrate`, `db:seed:demo` và `npm run check` (lint, format, typecheck, unit, integration và build); luôn dừng container sau khi chạy.
- **`e2e` (`timeout-minutes: 20`):** chạy song song với `application` để tách thời lượng chuẩn bị/kiểm thử trình duyệt (266 ca trên 2 worker cùng bước migrate/seed demo thường mất ~11–13 phút trên runner chuẩn, nên đặt giới hạn 20 phút thay vì 15 phút chung như trước); cache `~/.cache/ms-playwright` theo phiên bản `@playwright/test`, chỉ khởi động `db-e2e` và `mailpit`, chạy `npm run test:e2e` (build một lần trong job rồi chạy toàn bộ Playwright suite), tải lên artifact `playwright-report` (`playwright-report/` và `test-results/`) khi thất bại (`if: failure()`), và luôn dọn Compose cuối job.

Với diff có base hợp lệ, thay đổi code phải đi kèm docs tính năng, kiến trúc hoặc hướng dẫn phát triển. Thay đổi trong module đã đặt tên yêu cầu cập nhật đúng trang tính năng.

`scripts/check_repository.py` kiểm tra file nền tảng, liên kết Markdown nội bộ đến file, metadata cơ bản của hai skill, mã yêu cầu/coverage và hệ số chấm điểm. Không truy cập web để kiểm tra link ngoài; không xác minh anchor heading, chất lượng giải thích hoặc hành vi ứng dụng. Review của người/agent vẫn cần kiểm tra độ đúng và đủ của nội dung.

Kiểm thử công cụ dùng repo tạm để kiểm tra cả trường hợp đúng và lỗi: link hỏng, metadata sai, coverage thiếu, hoặc code thay đổi nhưng docs không cập nhật. Không dùng kết quả này làm bằng chứng kiểm thử các chức năng vBloom.

## Thứ tự triển khai

Backend đã có; thứ tự frontend hiện tại được chốt theo nơi thương hiệu xuất hiện trước. Không coi endpoint có kiểm thử là màn hình đã hoàn thành.

| Thứ tự | Lát cắt                 | Phạm vi                                                                                 | Bằng chứng/mốc                                                                               |
| ------ | ----------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| 0      | Quyết định vòng 6       | Chốt TK-36…TK-39 trong kiến trúc                                                        | Đã ghi trước khi triển khai                                                                  |
| 1      | Phần A                  | P-1…P-7, sau đó lịch mùa TK-39                                                          | Đã triển khai; unit/integration, E2E và ảnh duyệt                                            |
| 2      | Đăng nhập và không gian | Header, đích theo vai trò, khung chung, tổng quan, thông báo, `/tai-khoan`, sai vai trò | Đã triển khai; E2E đích/header ở mobile và desktop                                           |
| 3      | Khách mua               | Yêu cầu, chào giá/phương án, đơn và nhận hàng                                           | Đã triển khai; KB-03/04                                                                      |
| 4      | Nhà vườn                | Hồ sơ/vị trí, sản phẩm, lô/nhật ký/tem, chào giá, phần việc                             | Đã triển khai; KB-02/04/05, gồm kiểm màn hình điện thoại                                     |
| 5      | BQL                     | Duyệt hộ, tài khoản, phân loại, điều phối/đơn/lô/tin                                    | Đã triển khai; KB-03/05/06/07                                                                |
| 6      | Rà cuối                 | Screenshots, 320 px overflow, Lighthouse, docs/coverage, full suite                     | Đã rà; gate heuristic còn mở và được ghi ở [vòng 6](frontend-workspaces.md#9-kết-quả-vòng-6) |

## Phạm vi tiếp tục

Vòng 6 đã hoàn tất theo các bước trên; không còn màn hình StagePage hoặc công việc nghiệp vụ frontend chưa làm trong bảng. Nếu tiếp tục một tác vụ khác, đọc [SRS](srs.md), [kiến trúc](architecture.md) và hợp đồng ở từng [trang tính năng](features/README.md). Không thay API bằng dữ liệu mock hoặc state chỉ trong trình duyệt.

### Việc cần nhớ khi thêm ứng dụng

- Khai báo biến môi trường trong `.env.example` bằng giá trị mẫu; giữ `.env` thật ngoài Git.
- Tài khoản demo dùng dữ liệu giả và mật khẩu mẫu công khai trong docs; không dùng cho môi trường công khai. Thêm entity thì sinh migration mới, đăng ký ở `database/options.ts` và `database/entities.ts`. Mọi bảng phải có entity và entity phải khớp migration: ca [database-adapter.test.mjs](../tests/integration/database-adapter.test.mjs) chạy schema builder của TypeORM sau khi migrate và đòi không có khác biệt (khi thêm cột hay chỉ mục ở migration, cập nhật entity tương ứng, kể cả tên khóa ngoại, `CHECK` và chỉ mục). Cách làm và giới hạn ở [kiến trúc](architecture.md#doi-he-quan-tri-csdl).
- Kiểm thử đơn vị nằm cạnh module; vị trí kiểm thử tích hợp và E2E theo [tests/README.md](../tests/README.md).
- Cập nhật docs tính năng về frontend, backend và đường đi của dữ liệu ngay trong cùng tác vụ.

## Thiết kế lại frontend: lát 1 (17/11/2026)

Nền mới giữ stack và dữ liệu thật; [brief](frontend-redesign.md) là nguồn thiết kế đã được duyệt. Fraunces WOFF2 81.560 byte (SOFT 100, WONK 0, wght 300–600, opsz giữ lại), tự host kèm OFL; cmap tiếng Việt đạt câu mẫu. Ảnh tĩnh nhận diện hiện tạm chuyển từ bốn JPEG cũ sang WebP 768/1.280/1.536 px, không kéo lớn; metadata ghi `sourceId` thật và `fallback: true`. Công cụ sinh 47 ảnh mới chưa áp dụng ở lát 1.

Đã chạy lint, format:check, typecheck, `npm test` (29 ca), `npm run test:e2e` (**35 ca qua**, toàn bộ hồi quy và ảnh), `python scripts/check_repository.py`. E2E bổ sung viewport duyệt 390/1.440, giữ 360/768/1.280 để không mất phạm vi cũ. Ảnh gốc và tờ đối chiếu nền được lưu ngoài Git ở `/tmp/vbloom-redesign/slice1/`; ảnh tự sinh của suite vẫn ở `test-results/`. Các bố cục cũ còn tồn tại chờ lát 3–6; chưa đo Lighthouse hoặc nghiệm thu thẩm mỹ.

Ca menu mới ban đầu phát hiện React autoFocus không giữ thuộc tính autofocus trên dialog đang đóng; đã đặt thuộc tính native trước khi mở, chạy lại qua cả ba dự án. Kiểm tra repo ban đầu báo artifact error-context thiếu newline từ lượt E2E lỗi; đã chuyển toàn bộ artifact sang thư mục bằng chứng ngoài repo rồi chạy lại qua, không sửa/làm yếu công cụ kiểm tra.

## Công cụ và nội dung thiết kế lại (lát 2, 17/11/2026)

Kế hoạch ảnh nối 47 mục sau 128 prompt gốc; mỗi mục có `size` và `set`. Bộ nhận diện gồm tám cảnh và 11 tĩnh vật, không nạp vào CSDL. Bộ seed gồm 128 ảnh cũ, 11 đôi tay và 17 công đoạn theo loài. `--set seed|brand` chọn bộ; `--only` chọn chuỗi ID, dùng `--only=-hands` khi chuỗi bắt đầu bằng dấu trừ. Tối đa hai worker, không chạy hai lệnh sinh đồng thời. Script xác nhận pixel tối thiểu và hướng thật; phản hồi không đạt không được ghi manifest. JPEG mới chất lượng 88, bộ gốc giữ 93. Model/nguồn/hash/CC0 vẫn ghi từ ảnh thật; khóa chỉ đọc môi trường.

`build_brand_images.py` xác minh SHA-256 nguồn và xuất WebP bằng Pillow, không kéo lớn: ảnh ngang có 768/1.280/1.536 px, ảnh dọc native 1.024 có 768/1.024 px. Metadata [images.json](../apps/web/src/assets/brand/images.json) ghi ID nguồn thật và cờ nguồn tạm. Tĩnh vật dùng slug phân loại API. Nếu nguồn mới thiếu, cảnh nhận diện tạm rơi về ảnh cũ như brief, ô tĩnh vật không có nguồn được bỏ qua; không tạo manifest giả. `/nguon-anh` nhóm riêng nhận diện/tĩnh vật và bộ seed, giữ cả Wikimedia.

Nội dung seed được nâng một lần bằng marker `demo-redesign-content-v3` (thay `demo-redesign-content-v2`), đọc ngày hiện tại từ `Clock` để: bỏ đuôi tháng khỏi tên sản phẩm (TK-08) và ghép tên lô từ tên sản phẩm theo tháng dự kiến thu `<m/yyyy>`; trải `expectedHarvestOn` quanh hôm nay theo băm ổn định của mã lô qua bốn nhóm (+15…+60, 0…+14, −1…−30, −31…−120 ngày; riêng lô đóng giữ trong −1…−30) với `startDate = expectedHarvestOn − 73` (TK-09); xóa mốc seed có `doneOn` mới nằm sau hôm nay và dọn ảnh qua `MediaService.removeAll` để không còn ảnh mồ côi; gán `seasonMonths` theo `SEASONS[loại hoa]` (bớt tối đa một tháng ở biên theo băm slug, đồng bộ cả [demo.ts](../apps/api/src/database/seed/demo.ts)); định dạng ngày `d/m/yyyy`, giữ chữ hoa tên giống và tách câu chuyện riêng cho cây giống/chậu; không lặp cùng một ảnh nguồn giữa các mốc trong cùng lô (cây giống chỉ có ảnh ở làm đất và xuống giống, các mốc sau chỉ có chữ, TK-11); đổi ảnh tin ghim sang `brand-lamp-buds` thông qua `DemoImages.forNews`.

Mọi lô có mốc do người dùng ghi (`authorId` khác null) hoặc ảnh tải lên (`uploaderId` khác null) được giữ nguyên ngày, tên, câu chuyện và mốc. Chạy lại `--enrich-demo` khi đã có marker v3 không tạo thêm mốc, không đổi UUID ảnh và không sửa nội dung người dùng. Trước khi chạy nâng cấp dữ liệu trên máy phát triển ngày 18/11/2026 đã sao lưu CSDL (110 mục trong `pg_restore --list`) và `uploads/` tại `/home/san/.local/state/vcraft/backups/redesign-fixes-20261117T165600Z/`.

Lịch demo bỏ 00:00–23:59, dùng 07:00–17:30 và một số vườn nghỉ Chủ nhật. Schema hiện chỉ nhận một khoảng giờ mỗi ngày, nên chưa mô hình hóa hai phiên tách bởi nghỉ trưa; tác vụ không thay hợp đồng lịch. Trước khi nạp đã sao lưu CSDL và uploads ngoài Git tại `/home/san/.local/state/vcraft/backups/redesign-20261117T152944Z/`; `pg_restore --list` đọc được 125 mục trong dump. Contact sheet kiểm 128 ảnh cũ tại `/tmp/vbloom-redesign/images/old-*.jpg`; chưa loại ảnh cũ nào theo checklist.

Đã sinh đủ 47 ảnh mới bằng Sunburst 2.6, giữ nguyên ID/thứ tự/prompt 128 ảnh gốc. Tổng 175 JPEG, 100,2 MiB; 19 nguồn nhận diện xuất WebP, không có fallback. Hero ngang 1.536 px nặng 169.800 byte. Bộ cũ và từng lô brand/hands/still/stage đã xem bằng contact sheet ngoài repo, chưa có ảnh trượt nội dung. Năm ID từng bị từ chối vì pixel/hướng (`brand-hero-lamps`, `brand-night-market-tall`, `brand-lamp-buds`, `brand-hands-kraft`, `brand-dawn-mist`) đã sinh lại đạt; riêng hero từng nhận 1.672×941 và 1.774×887, không được lưu vào manifest. Prompt mới bổ sung tỷ lệ/pixel rõ ràng; prompt gốc giữ nguyên. Khám phá model không liệt kê enum size nên chưa xác nhận được khổ lớn hơn 1.536 px.

Kiểm tra: lint, format:check, typecheck, 29 unit, 53 integration và 14 kiểm thử Python qua. Lần tích hợp đầu bị lỗi vì chạy khi manifest hands chưa ổn định; hai lần nạp đọc hai bộ nguồn khác nhau. Đã chờ sinh xong rồi chạy lại toàn bộ qua, không nới assertion. `--enrich-demo` dev hoàn tất; đối chiếu snapshot giữ 29 tài khoản, 17 hồ sơ, 344 sản phẩm, 342 lô/mã, 2.400 mốc, 29 yêu cầu và 13 đơn. Snapshot trước/sau nằm ngoài repo tại `/tmp/vbloom-redesign/`.

E2E lát 2: `npm run test:e2e -- --workers=4` qua 35 ca; chụp và xem 14 trang ở 390/768/1.280/1.440 px tại `/tmp/vbloom-redesign/slice2/`. Lượt đầu 16 worker có hai timeout khởi tạo và ba ca selector không duy nhất sau đổi tên theo tháng. Selector vẫn kiểm tên truy cập nhưng thêm đúng slug và kiểm duy nhất; không tăng timeout hoặc giảm assertion. Artefact lượt lỗi được giữ ngoài repo; kiểm repo chạy lại sau khi chuyển artefact thiếu newline. Các trang chưa tới lát 3–6 vẫn giữ bố cục cũ, chưa nghiệm thu thẩm mỹ.

## Checkpoint thiết kế lại: lát 3

Tại checkpoint ngày 17/11, trang chủ và trang lô chữ ký đã triển khai và công việc lát 4–7 tạm dừng để chờ duyệt. Vòng 6 sau đó được duyệt và đã tiếp tục hoàn thiện các trang theo vai trò. Luồng API/bàn phím/QR cùng giới hạn lịch mùa ở [catalog](features/catalog.md#trang-chủ-chữ-ký-và-lịch-mùa-lát-3) và [traceability](features/traceability.md#trang-lô-chữ-ký-lát-3). Vòng 6 không thay schema/API ghi.

Phông web (TK-61) là bốn tệp WOFF2 biến thiên lấy từ Google Fonts và tự host: `MomoTrustSans-Latin.woff2` 51.088 byte, `MomoTrustSans-Vietnamese.woff2` 9.240 byte (wght 200–800), `Phudu-Latin.woff2` 26.532 byte, `Phudu-Vietnamese.woff2` 6.460 byte (wght 300–900), tổng 93.320 byte, OFL đi kèm. Khi chạy, web không gọi dịch vụ phông ngoài. Khai báo `@font-face` kèm `unicode-range` nằm ở [style.css](../apps/web/src/style.css). Để đổi phông: thay tệp trong `apps/web/src/assets/fonts`, sửa `@font-face`, hai biến `--font-heading`/`--font-body`, thẻ tải trước trong [index.html](../apps/web/index.html), mục phông ở trang `/nguon-anh` và ba kiểm thử E2E `public-review`, `signature`, `workspaces`.

Web khai báo trực tiếp `qrcode` 1.5.4 (đã có ở API), dynamic import ở trang lô để không tải trong danh mục. Tem công khai dùng origin hiện tại; QR nhà vườn dùng PUBLIC_BASE_URL giữ nguyên. Kiểm chế độ print trong Chromium, chưa kiểm máy in/camera thật. Lịch tháng hiện mở loại hoa, không lọc tháng do API chưa có tham số đó. Thước ngày giãn nhãn để tránh chồng chữ, số ngày vẫn tính đúng từ API.

Kiểm tra lát 3:

- `npm run lint`, `npm run format:check`, `npm run typecheck`: qua.
- `npm test`: 31 ca / 10 file qua; `npm run test:integration`: 55 ca / 7 file qua. Hai ca mới kiểm TK-05 tại nửa đêm Việt Nam và phạm vi công khai; không đụng CSDL dev.
- `npm run test:e2e -- --workers=4`: 41 ca qua, gồm lịch/keyboard/reduced motion/QR/print và home lỗi mạng rồi thử lại API thật. Lượt đầu phát hiện home tràn ngang ở 360/390/768 px: nhãn tháng absolute có containing block ngoài khung cuộn; đã đặt position relative tại khung lịch, giữ nguyên assertion. Lượt tiếp ba ca mới lỗi selector tháng thiếu khoảng trắng; đã sửa đúng tên truy cập, không giảm điều kiện.
- 70 ảnh/14 trang tại `/tmp/vbloom-redesign/slice3/`, đã xem bốn bộ 390/768/1.280/1.440 px. Ảnh checkpoint: `trang-chu-<width>.png` và `truy-xuat-<width>.png` (lô `TT-2611-0001`). Không commit artefact sinh tự động. Chữ dấu tiếng Việt, ảnh tải trễ và không tràn ngang được kiểm; các trang chưa tới lượt vẫn giữ bố cục cũ.
- Kiểm nền ảnh bằng screenshot khi ẩn chữ, lấy pixel nền trong từng vùng chữ để tính tương phản, giữ dữ liệu ngoài repo ở `contrast-*.json/png`. Phát hiện chữ thường hero ở 1.280 px có vùng 4,23:1; tăng lớp phủ dusk lên 0,54 rồi đo lại. Hero mobile giữ 0,50; trang lô 0,72. Đã đo lại cả hero/header, dải chợ và footer tại bốn viewport: chữ thường home thấp nhất **5,04:1**, chữ lớn **4,32:1**; trang lô chữ thường thấp nhất **7,22:1**, chữ lớn **7,12:1**. Không có vùng chữ dưới ngưỡng trong phép kiểm này; không thay thế nghiệm thu thiết bị thật. Kết quả ở `contrast-results.json` cùng thư mục ảnh.
- `python scripts/check_repository.py`: qua; `python scripts/verify_demo_images.py`: qua 175 ảnh/hash/pixel/nguồn/CC0; `python -m unittest discover -s scripts/tests -v`: 14 ca qua. Không sửa công cụ kiểm tra trong lát 3.

Lighthouse mobile/LCP/CLS để lát 7, chưa chạy hoặc tuyên bố đạt ở checkpoint. Font mới dưới 90 kB, hero ngang 169.800 byte dưới 250 kB. Bằng chứng này không hoàn tất UI-01/UI-02 hoặc nghiệm thu tạo → in → quét.

### Cập nhật dữ liệu seed v5

Sao lưu CSDL phát triển và thư mục `uploads/` rồi chạy `npm run db:seed -- --enrich-demo`. Marker `demo-redesign-content-v5` áp dụng nội dung một lần. Trong lượt chuyển đổi, dấu ảnh từ bản trước và dấu bản ghi mới xác định sản phẩm seed thuộc tài khoản có tên miền `@demo.vbloom.example`. Một số slug và mã QR của dữ liệu trình diễn đổi. Lô có ghi chép do người dùng tạo giữ nguyên. Kiểm kê dữ liệu sau khi nạp qua `/api/home`, `/api/products`, `/api/artisans`, `/api/trace/:code` và `/api/news`.

### Cập nhật dữ liệu seed v6 (vòng sửa 4)

Sao lưu CSDL và `uploads/` (`docker exec vcraft-db-1 pg_dump -U vcraft -Fc vcraft > sao-luu.dump`, rồi nén `uploads/`), rồi chạy `npm run db:seed -- --enrich-demo`. Marker `demo-redesign-content-v6` áp dụng một lần: địa chỉ, ghim, giờ đón khách, câu chuyện, ảnh vườn, số sản phẩm mỗi vườn (8–12, bổ sung hoặc dọn theo bảng), giá theo loài và bộ 46 tin tức. Lô có mốc do người dùng ghi, sản phẩm liên quan đơn hàng và ảnh do người dùng tải không bị động tới; không mốc nào sau hôm nay. Muốn nạp lại sau khi sửa bảng nội dung, xóa dòng marker `demo-redesign-content-v6` trong `application_metadata` rồi chạy lại lệnh (cập nhật tại chỗ, giữ UUID).

Ảnh bìa tin mới sinh bằng model `cx/gpt-image-2.6-sunburst` qua 9Router: `python scripts/generate_demo_images.py --only news- --workers 2` (cần Pillow và `NINEROUTER_URL`, `NINEROUTER_API_KEY` trong môi trường), rồi `python scripts/verify_demo_images.py --write-credits`. Bộ ảnh hiện có 191 ảnh (175 trước đó và 16 ảnh tin).

### Bổ sung bản ảnh 960 px

Chạy riêng `npm run db:seed -- --backfill-media` sau khi cập nhật backend. Lệnh đọc ID ảnh trong CSDL, bỏ ảnh đã có bản vừa và sinh WebP tối đa 960 px từ bản lớn. Lệnh báo số ảnh đã bổ sung và số ảnh thiếu tệp lớn. Có thể chạy lại sau khi khôi phục tệp còn thiếu.

### HTML production của trang chủ

`npm run build` xuất HTML trang chủ với hai lựa chọn preload phù hợp nguồn ảnh dọc và ngang từ metadata. API production đọc bản này khi phục vụ `/` và dùng HTML chung cho các route còn lại. `GET /api/home` vẫn dùng hợp đồng dữ liệu cũ. Các kiểm tra lượt tải và ảnh chụp nằm trong [vòng sửa 3](frontend-redesign-fixes.md#vòng-sửa-3-18112026).

## Chạy và kiểm tra Phase 0

1. Chạy `npm run db:migrate` trước khi khởi động API mới. Tài khoản hiện hữu và dữ liệu demo có dấu đã xác minh. CSDL cần cài được `unaccent`. Khi thiếu quyền cài `pg_trgm`, tìm không dấu chạy bằng hàm chuẩn hóa và quét truy vấn.
2. Khi phát triển xác minh email, bật Mailpit cục bộ bằng `docker compose up -d mailpit`, đặt `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, `SMTP_FROM` và `PUBLIC_BASE_URL` trỏ tới frontend đang chạy. Mở hộp thư ở `http://127.0.0.1:8025`. Khi thiếu `SMTP_HOST`, đăng ký và đăng nhập vẫn hoạt động, tài khoản mới vẫn chờ xác minh và thao tác gửi lại báo 503. Có thể dùng tài khoản demo đã xác minh để đi luồng báo giá trong môi trường này.
3. Đặt `TRUST_PROXY_HOPS` theo số lớp proxy tin cậy thực tế. Quota IP lấy từ `req.ip`. Kiểm thử dùng IP nguồn riêng hoặc cố định theo ca trên CSDL cục bộ, trong khi các yêu cầu vẫn qua guard thật.
4. Kiểm qua `npm run check`, `npm run test:e2e` và `python scripts/check_repository.py`. Bộ [PostgreSQL Phase 0](../tests/integration/commercial-foundation.test.mjs) kiểm đồng thời, khóa ngoại, quyền ảnh, hạn xác minh, quota, worker và dữ liệu hồ sơ. Bộ [Playwright Phase 0](../tests/e2e/commercial-foundation.spec.ts) chạy qua Mailpit và mở bằng Chromium ở ba kích thước.

Lượt kiểm tra Phase 0 trên CSDL cục bộ đã qua 106 ca unit và 150 ca PostgreSQL integration, gồm đảo và chạy lại migration. Playwright qua 243 ca, bỏ qua 48 ca theo cấu hình project và có 0 lỗi. Chạy Playwright sau khi `npm run check` kết thúc vì cả hai lệnh ghi cùng thư mục build mà máy chủ E2E đang phục vụ.

## Chạy và kiểm tra Phase 1

1. Chạy `npm run db:migrate` trước khi khởi động API để áp dụng [migration Phase 1](../apps/api/src/database/migrations/1795564000000-phase1-commercial.ts): sổ năng lực lô (`harvestedQty`, `reservedQty`, `deliveredQty`, `allocatedQty` kèm `CHECK`), biến thể và kênh bán sỉ/lẻ/hộp mẫu (`product_variants` và cột mở rộng trên `products`), bảng `reviews` / `farm_metrics`, hàng đợi `farm_change_requests`, thông tin Bank KYC riêng tư trên `artisan_profiles` và bảng nhân viên vườn `farm_staff_members`.
2. Bộ ảnh minh họa AI Sunburst nay có **209 ảnh** (`19` ảnh nhận diện/tĩnh vật + `190` ảnh dữ liệu, bổ sung `18` ảnh Phase 1 gồm hero gian hàng, hộp mẫu, bó bán lẻ và ảnh đánh giá thực tế). [seedCommercialPhase1](../apps/api/src/database/seed/commercial-phase1.ts) tự động nạp sản phẩm nổi bật, biến thể, bậc giá sỉ, đánh giá đã xác minh và đồng bộ `farm_metrics` trong chuỗi `--demo` / `--enrich-demo` một cách idempotent.
3. Kết quả kiểm tra Phase 1 quan sát trực tiếp trên máy cục bộ:
   - `npm run check`: qua `lint` (`0` cảnh báo), `format:check`, `typecheck`, **114 ca unit / 31 file**, **155 ca PostgreSQL integration / 20 file** (gồm [commercial-phase1.test.mjs](../tests/integration/commercial-phase1.test.mjs) và kiểm tra giữ nguyên UUID ảnh khi chạy lại `enrichDemo`), và production build của cả hai workspace.
   - `npm run test:e2e`: chạy tuần tự sau `npm run check` trên `vcraft_e2e` qua **252 ca**, bỏ qua **48 ca** theo cấu hình project/viewport, **0 thất bại** (gồm [commercial-phase1.spec.ts](../tests/e2e/commercial-phase1.spec.ts) cho `SC-01`–`SC-03` ở Chromium desktop, tablet và mobile).
   - `python3 scripts/verify_demo_images.py`, `python3 -m unittest discover -s scripts/tests -v` và `python3 scripts/check_repository.py`: kiểm tra toàn bộ **209/209** ảnh, 14 test Python và quy tắc tài liệu repo.

<a id="thanh-toan-phase-2"></a>

## Chạy và kiểm tra Phase 2

Chạy migration trước khi nạp demo. Đặt `PAYMENT_SANDBOX=true` cho máy phát triển để mô phỏng VietQR, VNPay và MoMo. Sinh `TWO_FACTOR_KEY` bằng `openssl rand -base64 32` và giữ trong cấu hình riêng của môi trường. Khóa này dùng để đọc TOTP và PIN đang hoạt động. Playwright tự dùng khóa riêng trên máy chủ và CSDL E2E. SMTP cục bộ dùng Mailpit cho mã email 2FA.

| Cấu hình                                                                                 | Mục đích                                                                                                                                          |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `WHOLESALE_DEPOSIT_PERCENT`                                                              | Mặc định 30. Đặt 100 để áp dụng trả toàn bộ cho đơn mới.                                                                                          |
| `VIETQR_BANK_BIN`, `VIETQR_BANK_ACCOUNT`, `VIETQR_WEBHOOK_SECRET`                        | Tài khoản thụ hưởng và khóa HMAC của nguồn đối soát.                                                                                              |
| `VNPAY_CHECKOUT_URL`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`                              | Cổng merchant VNPay. Đăng ký IPN tại `/api/payments/ipn/vnpay`.                                                                                   |
| `MOMO_CHECKOUT_URL`, `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY`           | API tạo phiên MoMo và khóa kiểm tra IPN.                                                                                                          |
| `VNPAY_WEBHOOK_SECRET`, `MOMO_WEBHOOK_SECRET`                                            | Khóa riêng nếu dùng nguồn đối soát chuẩn hóa thay IPN gốc.                                                                                        |
| `SEPAY_WEBHOOK_API_KEY`, `SEPAY_BANK_CODE`, `SEPAY_ACCOUNT_NUMBER`, `SEPAY_ACCOUNT_NAME` | Bật chuyển khoản SePay; khai đủ bốn biến hoặc bỏ trống cả bốn. Webhook `POST /api/payments/ipn/sepay`, chứng thực API Key.                        |
| `SEPAY_PAYMENT_PREFIX`                                                                   | Tiền tố mã thanh toán (2-5 chữ cái, mặc định `VBL`), khớp cấu trúc mã khai trên SePay. Xem [payments](features/payments.md#thanh-toan-qua-sepay). |

Mỗi cổng phải khai đủ biến hoặc bỏ trống cả nhóm (`VIETQR_BANK_BIN` và `VIETQR_BANK_ACCOUNT`; `VNPAY_CHECKOUT_URL`, `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`; bốn biến `MOMO_*` ở trên). Thiếu một biến, URL cổng không phải HTTPS hoặc khóa webhook ngắn hơn 16 ký tự thì API dừng ngay khi khởi động và nêu tên biến, xem [config.ts](../apps/api/src/config.ts).

`npm run db:seed:demo` tạo các đơn minh họa chờ cọc, đang sản xuất, đã giao, đã quyết toán và đang khiếu nại. Tên bắt đầu bằng **Minh họa ·**. Trong CSDL demo có bảng kê xe lạnh, ảnh bàn giao riêng tư, ví, yêu cầu rút đang chờ và chứng từ tải được.

| Vai trò demo      | Email                               |
| ----------------- | ----------------------------------- |
| Kiểm duyệt        | `moderator@demo.vbloom.example`     |
| Điều phối         | `coordinator@demo.vbloom.example`   |
| Tài chính         | `finance-admin@demo.vbloom.example` |
| Quản trị hệ thống | `super-admin@demo.vbloom.example`   |
| Người giao        | `shipper@demo.vbloom.example`       |

Mật khẩu mặc định trên máy cục bộ là `Demo12345`. Bản demo trực tuyến dùng `DEMO_SEED_PASSWORD` theo quy định seed ở trên. Tài chính và quản trị hệ thống thiết lập TOTP bằng mật khẩu demo tại **Tài khoản** trước khi thử duyệt chi. Khách mua số 1 có đơn chờ cọc, đang kiểm nhận, đã hoàn tất và có khiếu nại. Khách mua số 2 có đơn xe lạnh liên kết ba nhà vườn.

- `npm run test:integration -- tests/integration/commercial-phase2.test.mjs` chạy ký quỹ, phân quyền, ảnh, quyết toán và tác vụ nền trên CSDL kiểm thử.
- `npm run test:e2e -- tests/e2e/commercial-phase2.spec.ts` chạy trình duyệt tại 360 và 1.280 px với CSDL demo riêng.

### Kết quả kiểm tra Phase 2

- `npm run lint`, `npm run format:check` và `npm run typecheck` đạt. `npm test` qua 119 ca trong 33 file.
- `npm run test:integration` qua 161 ca trong 21 file trên PostgreSQL kiểm thử riêng.
- `npm run test:e2e` qua 254 ca, với 48 ca bỏ qua theo cấu hình project. Hai ca thương mại Phase 2 chạy ở 360 px và 1.280 px, kiểm tra cả chiều rộng trang, tải PDF, bàn giao, rút tiền và hòa giải.
- `python scripts/verify_demo_images.py` xác minh 209 ảnh. `python scripts/check_repository.py` đạt kiểm tra cấu trúc và liên kết.

## Chạy và kiểm tra Phase 3

Chạy `npm run db:migrate` trước khi khởi động API. Seed demo đầy đủ thêm yêu cầu cúc cắt cành và cây giống, chào giá hai vườn, hội thoại đi kèm, một hộp mẫu hoàn tất và một đơn đang chuẩn bị. Dùng khách mua `khachmua1@demo.vbloom.example` để mở hộp mẫu và thử điền trước yêu cầu sỉ, sau đó xem **Hộp thư** hoặc **Tổng quan mua hàng**. Bản build API dùng phông Be Vietnam Pro trong `apps/api/assets/fonts` để tạo PDF.

- `npm run test:integration -- tests/integration/commercial-phase3.test.mjs` chạy luồng với PostgreSQL kiểm thử.
- `npm run test:e2e -- tests/e2e/commercial-phase3.spec.ts` kiểm tra giao diện ở 360 và 1.280 px.
- Sandbox thanh toán phát sự kiện đối soát test. Triển khai thực tế cần biến cấu hình cổng tương ứng và proxy hỗ trợ SSE. Xem [bán lẻ](features/retail.md), [hộp thư](features/messaging.md) và [thanh toán](features/payments.md).

Các ca đảo migration và kiểm tra thu hẹp cột định giá dựng CSDL tạm dưới cùng máy chủ PostgreSQL kiểm thử. Dữ liệu bán lẻ và bút toán của ca nghiệp vụ được giữ riêng khỏi ca đảo migration. Ca hạ schema chạy trên CSDL tách riêng để kiểm chứng migration đảo được khi không có dữ liệu vượt phạm vi schema cũ.

## Kiểm tra hợp đồng API và giao dịch

[Đặc tả OpenAPI](openapi.json) mô tả các tuyến chính, gồm tổng quan, lô, giỏ, giao hàng và thanh toán. Khi thay đổi hợp đồng, đối chiếu phương thức và đường dẫn tại controller với [nguồn sinh đặc tả](../apps/api/src/infrastructure/openapi.ts), sau đó chạy `npm run openapi:generate` và xem lại phần thay đổi trong JSON. Với thao tác yêu cầu `Idempotency-Key`, dùng UUID v4 mới cho một ý định mới, gửi lại cùng khóa và cùng nội dung khi thử lại sau mất kết nối.

[Kiểm thử hợp đồng](../tests/integration/commercial-phase4.test.mjs) kiểm tra các đường dẫn đại diện. Chạy riêng bằng `npm run test:integration -- tests/integration/commercial-phase4.test.mjs`. Kiểm thử hành vi ở [giữ nguồn và giao thiếu](../tests/integration/delivery-details.test.mjs), [ngày hẹn lẻ](../tests/integration/retail-promises.test.mjs), [cấp lại mã](../tests/integration/sepay-payments.test.mjs) và [giao bù](../tests/integration/wholesale-recovery.test.mjs) dùng CSDL kiểm thử riêng theo hướng dẫn trên. Đặc tả chưa bao phủ toàn bộ phương thức của các controller.

## Chạy và kiểm tra Phase 4

1. Chạy `npm run db:migrate` trước khi khởi động API để áp dụng [1795820000000-phase4-checkout-and-tourism.ts](../apps/api/src/database/migrations/1795820000000-phase4-checkout-and-tourism.ts) và [1795820100000-phase4-community-notifications-privacy.ts](../apps/api/src/database/migrations/1795820100000-phase4-community-notifications-privacy.ts).
2. Sinh lại tài liệu OpenAPI 3.1.0 bất kỳ lúc nào qua `npm run openapi:generate` (xuất ra `docs/openapi.json`).
3. Biến môi trường tùy chọn mới (xem `.env.example`):

| Cấu hình                                 | Mục đích                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `METRICS_TOKEN`                          | Bearer token cho Prometheus khi thu thập `/api/metrics` không dùng cookie admin.                   |
| `ZALO_WEBHOOK_URL`, `ZALO_WEBHOOK_TOKEN` | Endpoint HTTPS và khóa xác thực cho kênh gửi thông báo Zalo/SMS (để trống để chạy sandbox cục bộ). |

4. Dữ liệu demo (`npm run db:seed:demo`): [commercial-phase4.ts](../apps/api/src/database/seed/commercial-phase4.ts) nạp 4 trải nghiệm tham quan (tái sử dụng ảnh Sunburst đã duyệt), lịch suất mở, 1 vé `confirmed`, 1 vé `completed` kèm đánh giá `"Tham quan vườn"` và bảng giá sỉ tuần hiện tại với `vbloom_escrow_balance_mismatch == 0`.
5. Bộ kiểm thử Phase 4 gồm unit (`analytics/csv.spec.ts`, `analytics/analytics-rules.spec.ts`, `tourism/tourism-rules.spec.ts`, `notifications/outbox-rules.spec.ts`, `notifications/notification-outbox.service.spec.ts`, `messaging/inbox-stream.spec.ts`, `payments/momo-checkout.spec.ts`), PostgreSQL integration ([commercial-phase4.test.mjs](../tests/integration/commercial-phase4.test.mjs)) và Playwright E2E ở 360/1.280 px ([commercial-phase4.spec.ts](../tests/e2e/commercial-phase4.spec.ts)).
   - Kết quả chạy kiểm tra toàn bộ sau khi hoàn thiện bản phát hành Phase 4 (28/11/2026) trên Docker/PostgreSQL & Mailpit:
     - `npm run openapi:generate`: sinh OpenAPI 3.1.0 tại `docs/openapi.json`.
     - `python3 scripts/verify_demo_images.py`: đạt 209/209 ảnh Sunburst (117,2 MiB JPEG).
     - `npm run lint && npm run format:check && npm run typecheck && npm test`: đạt `0` cảnh báo, `42` file / `135` unit tests qua (0 thất bại; gồm `notification-outbox.service.spec.ts` kiểm chứng tách I/O khỏi giao dịch nhận lô).
     - `npm run test:integration`: đạt `23` file / `174` PostgreSQL integration tests qua (0 thất bại; gồm đảo migration về 0 và chạy lại trong `environment.test.mjs`, cùng `5` ca toàn trình & hồi quy tại [commercial-phase4.test.mjs](../tests/integration/commercial-phase4.test.mjs)).
     - `npm run test:e2e`: đạt `264` Playwright E2E tests qua (`48` ca bỏ qua theo cấu hình project/viewport), `0` thất bại, gồm `phase4-360` và `phase4-1280` tại [commercial-phase4.spec.ts](../tests/e2e/commercial-phase4.spec.ts) kiểm ví tham quan và các khối vận hành `FR-ANA-02`.
     - `python3 scripts/check_repository.py`: đạt.

### Bổ sung UI workspace Phase 4 (29/11/2026)

- `npm test`: 139 unit tests qua. Ba bộ integration thương mại Phase 2–4: 19 tests qua trên PostgreSQL. Typecheck, lint, format, build và `python scripts/check_repository.py` đều đạt.
- [commercial-phase4.spec.ts](../tests/e2e/commercial-phase4.spec.ts): 4/4 E2E qua ở 360 và 1.280 px, gồm biểu đồ ít dữ liệu và thống kê toàn sàn. [commercial-phase2.spec.ts](../tests/e2e/commercial-phase2.spec.ts) — luồng run sheet/PoD và phần xác nhận đơn — qua khi chạy riêng ở mỗi viewport. Chạy hai viewport Phase 2 song song trong cùng lần Playwright gây tranh chấp đơn demo dùng chung và timeout; không tính lần chạy gộp đó là đạt.
- `npm run ui:report` chụp 98 màn hình. Sau lần chụp đầy đủ, `farm-analytics`, `fin-analytics`, `sa-analytics` và `shipper-board` được chụp lại ở cả máy tính/điện thoại. Không có lỗi console/trang, request thất bại, ảnh hỏng hoặc tràn ngang ở các màn đã rà. Toàn bộ Playwright suite chưa chạy lại trong phần bổ sung này; kết quả suite trước đó ở mục Phase 3 là 260 qua, 48 bỏ qua, 7 lỗi.

### Báo cáo rà soát giao diện toàn trang (`npm run ui:report`)

```bash
npm run ui:report
npm run ui:report -- --only buyer --no-build --no-seed
npm run ui:report -- --showcase   # seed thêm bộ trình diễn, chụp bằng tài khoản khach / nhavuon
UI_REPORT_PASSWORD=… npm run ui:report -- --showcase --url http://127.0.0.1:3111   # máy chủ đang chạy sẵn
```

- [capture-ui-report.mjs](../scripts/capture-ui-report.mjs) build bản production, nạp lại dữ liệu demo đầy đủ trên CSDL E2E cô lập (`vcraft_e2e`, không đụng CSDL phát triển), chạy máy chủ tạm trên cổng `3105` và chụp toàn bộ route công khai, xác thực và từng vai trò (`buyer`, `artisan`, `artisan_staff`, `shipper`, `moderator`, `coordinator`, `finance_admin`, `super_admin`) ở ba khổ: máy tính `1440×900`, màn hình rộng `1920×1080` (tệp `<màn>-wide.png`) và điện thoại `390×844`. Khổ rộng để thấy lỗi mà 1.440 px che mất, như nội dung dồn trái và dải trống bên phải. Seed hiện có dữ liệu bán lẻ và khiếu nại cho vườn cúc Ông Lâm; `artisan_alt` vẫn dùng cho một số trang chi tiết minh họa cần đơn thuộc vườn khác.
- Trước khi chụp, script cuộn hết trang, ghim mỗi ảnh vào nguồn đã tải (tránh Chromium chọn lại `srcset`/`sizes="auto"` khi chụp toàn trang và để ô xám) và giải mã ảnh, và chuẩn bị lại nếu dữ liệu về muộn làm trang có thêm ảnh chưa tải; Chromium chạy tiếng Việt (`--lang=vi-VN`, locale `vi-VN`, múi giờ `Asia/Ho_Chi_Minh`) nên ô ngày và điều khiển gốc hiển thị như người dùng thật. Nhóm `artisan_alt` dùng vườn khác để chụp chi tiết đơn bán lẻ và khiếu nại. Bộ mặc định dùng `hongbahanh` và `vuonlycothu`. Bộ `--showcase` dùng `hongleo` và `cattuongdung`. Dùng `--url http://127.0.0.1:<cổng>` để chụp trên máy chủ đang chạy sẵn (bỏ build, seed và khởi động). Mặc định chụp 5 màn song song (`--concurrency <n>`); toàn bộ lượt chạy kể cả build và seed mất khoảng 2–3 phút. Một màn lỗi không làm mất cả lượt: danh sách màn lỗi in ở cuối và lệnh thoát mã 1. Nếu dữ liệu mẫu thiếu (ví dụ chưa có đơn của vườn), màn chi tiết tương ứng không được chụp và script cảnh báo `Không có dữ liệu mẫu, bỏ qua các màn cần: …`; đừng coi lượt đó là đủ màn. Client API của script gửi `X-Forwarded-For` riêng như fixture E2E để chạy lại liên tiếp không chạm giới hạn 30 lần đăng nhập/15 phút/IP.
- Mở `reports/ui-review/index.html` để chọn vai trò và kích thước. Trên bộ trình diễn đã kiểm tra, 176 màn hình cho 528 ảnh. Trong đó có 40 màn của chủ vườn (gồm vườn bổ sung), 11 màn nhân viên và 8 màn cho hồ sơ chờ duyệt, cần sửa hoặc bị tạm ngưng. Xem riêng `farm-overview` và `staff-overview` để so sánh thao tác, số liệu và phân quyền.
- Trang cá nhân có thể dùng cả menu mua hàng và nhà vườn. Để chụp hộp thư, thông báo và tài khoản của vườn, script mở tổng quan vườn trước trong cùng tab. Với vườn chờ duyệt, trang vào là hồ sơ vườn. Giao diện tự ghi nhớ kênh theo luồng thực tế. Trường `telemetry.workspace` ghi nhận menu đang hiện. Lượt chụp báo lỗi nếu các màn hình chung của vườn không còn ở kênh `farm`. Có thể kiểm tra riêng bằng `npm run ui:report -- --showcase --only farm-inbox`.
- Đối chiếu ảnh với `telemetry` trong `reports/ui-review/manifest.json`. Kiểm tra từng trường hợp tràn chiều ngang, ảnh hỏng, lỗi thực thi hoặc yêu cầu thất bại. Riêng `pub-404` cố ý mở một địa chỉ không tồn tại. Ảnh toàn trang có thể đặt thanh cố định ở giữa nội dung dài. Cần mở trang thật, cuộn, dùng phím Tab và thử các ngăn đóng/mở để biết có thao tác nào bị che.
- [Bản rà soát ban đầu](ui-ux-review.md) lưu các nhận xét ở thời điểm khảo sát.
- CSDL E2E luôn được seed bằng mật khẩu demo mặc định `Demo12345`: [e2e-prepare.mjs](../scripts/e2e-prepare.mjs) đặt rõ `DEMO_SEED_PASSWORD` cho lệnh seed (trước đây script xóa biến này, nhưng `dotenv` của API lại nạp giá trị trong `.env`, nên khi `.env` có `DEMO_SEED_PASSWORD` thì mọi lần đăng nhập E2E và `ui:report` trả 401). Script chụp dùng mật khẩu demo mặc định nếu không đặt `UI_REPORT_PASSWORD`. Khi chỉ định `--url`, dùng đúng tài khoản và mật khẩu của máy chủ demo đó.
- Rà soát UI Phase 4 ngày 29/11/2026: báo cáo 98 màn hình tại `reports/ui-review/index.html`; trang giao hàng, thống kê nhà vườn và thống kê toàn sàn được chụp lại sau chỉnh sửa. Các màn này ở cả desktop/điện thoại không có lỗi console/trang, request thất bại, ảnh hỏng hoặc tràn ngang.
- Khi kiểm tra các mục cùng đường dẫn, báo cáo chụp riêng ba kênh mua ở Chợ hoa, lịch đón, nhật ký và đánh giá của vườn, lịch tham quan của chủ vườn, hàng đợi sửa hồ sơ, hóa đơn GTGT và thiết lập xác thực hai bước của tài chính. Có thể chụp lại một mục bằng mã màn hình, chẳng hạn `npm run ui:report -- --only pub-store-visit`.
- Báo cáo còn đối chiếu hồ sơ vườn chờ duyệt, bị từ chối, tạm ngưng, màn nhân viên vườn, bảng giai đoạn, sổ ký quỹ, đơn đã hoàn, hồ sơ khiếu nại lẻ phía bán và hội thoại có ba bên. Danh sách phụ thuộc dữ liệu mẫu trong [công cụ chụp](../scripts/capture-ui-report.mjs). Kiểm tra cảnh báo thiếu dữ liệu trước khi đối chiếu ảnh. Với `--url`, công cụ dùng máy chủ đang chạy và không chuẩn bị lại cơ sở dữ liệu.
- Khi đối chiếu với [các đường dẫn của ứng dụng](../apps/web/src/app.tsx), tính cả liên kết cũ `/dang-ky/nha-vuon` và trang báo 404. Mục `auth-old-apply` kiểm tra điểm đến của khách chưa đăng nhập qua `/mo-nha-vuon`, nên ảnh cuối sẽ giống trang đăng nhập. Mục `pub-404` cố ý mở đường dẫn sai, vì vậy có thể ghi nhận lỗi 404 trên cả ba kích thước. Các lỗi ở đường dẫn khác cần được kiểm tra riêng.
- Ảnh chi tiết điều phối lấy yêu cầu từ hàng chờ `GET /api/admin/quotation-requests?coordination=1`. Kiểm tra nút lập mới hoặc tiếp tục tùy theo yêu cầu đã có phương án nháp hay chưa. Chụp riêng bằng `npm run ui:report -- --only coord-plan-detail`.
- Chọn một vai trò và nhập tên trang hoặc đường dẫn để lọc. Có thể so ba ảnh cạnh nhau hoặc xem riêng điện thoại 390 px, máy tính 1.440 px hay màn rộng 1.920 px. Nhấn Enter hoặc phím cách trên ảnh để mở lớn. Các phím trái, phải chỉ duyệt ảnh khớp bộ lọc, Esc đóng ảnh. Số màn hình tràn ngang và lỗi HTTP ở đầu báo cáo tính trên cả ba kích thước, mỗi màn chỉ tính một lần cho từng loại lỗi.
- Kết quả xuất ra `reports/ui-review/index.html` và `reports/ui-review/manifest.json` (đã loại khỏi Git qua `.gitignore`), kèm chỉ số lỗi console/HTTP, tràn ngang, ảnh lỗi, vùng chạm nhỏ và nhãn nút trùng. Ba chỉ số bố cục trong manifest: `emptyRight` (khung lớn mà nội dung chỉ dùng dưới 62% bề ngang), `unusedRightPx` (khoảng trống bên phải vùng chính) và `underlinedLinks` (link còn gạch chân khi không rê chuột). Chúng chỉ ra chỗ cần xem, không thay việc xem ảnh. Script chỉ chụp trang, chưa mở menu, ngăn kéo hay hộp thoại; các lớp phủ này phải mở và xem riêng. Dùng `--only <tu-khoa>` để chụp cập nhật nhanh các trang vừa sửa và gộp lại vào báo cáo chung.
