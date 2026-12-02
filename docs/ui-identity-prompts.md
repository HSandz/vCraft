# Prompt cho coding agent: nâng cấp giao diện bản sắc làng hoa

Trang này có năm prompt, mỗi prompt ứng với một việc ở [mục 8 của kế hoạch](ui-identity-plan.md#8-lộ-trình-và-thứ-tự-ưu-tiên): bốn việc lớn và việc ảnh 1B. Prompt viết cho Claude Code chạy trong repo này. Tên skill là tên trong danh sách skill của phiên; hai skill `vcraft-*` nằm ở [.agents/skills](../.agents/skills/).

## Cách dùng

- Mỗi việc chạy trong một phiên mới. Dán nguyên prompt; không cần giải thích thêm.
- Thứ tự chạy:
  1. Bắt đầu việc 1. Agent dừng ở bước 0 để bạn chốt các quyết định TK.
  2. Chốt xong thì mở một phiên khác cho việc 1B (bộ ảnh), chạy song song với phần còn lại của việc 1. Phiên việc 1B cần mạng tới 9Router, cùng `NINEROUTER_URL` và `NINEROUTER_KEY` trong môi trường.
  3. Việc 1 chỉ xong khi việc 1B đã gộp vào nhánh của nó hoặc vào `main`.
  4. Việc 2 và việc 3 chạy song song, mỗi việc trên worktree hoặc nhánh riêng.
  5. Việc 4 chạy sau cùng, khi việc 2 và việc 3 đã gộp về `main`.
- Agent dừng lại hỏi ở những điểm cần người dùng quyết định (duyệt TK, duyệt tờ liên hệ ảnh, duyệt màn hình mẫu). Đó là chủ ý, không phải lỗi.
- Prompt không bảo agent push hay mở PR. Muốn vậy thì yêu cầu thêm sau khi duyệt.

## Vì sao chọn các skill này

| Skill | Dùng ở | Lý do |
| --- | --- | --- |
| `vcraft-delivery` | Mọi việc, bước đầu | Quy trình bắt buộc của repo cho mọi thay đổi code (AGENTS.md) |
| `vcraft-feature-docs` | Mọi việc, trước khi bàn giao | Quy tắc bắt buộc về cập nhật docs sau mỗi tác vụ code |
| `9router-image` | Việc 1B (chính); việc 2, 3 chỉ khi thiếu ảnh | Sinh ảnh bằng Sunburst 2.6 `cx/gpt-image-2.6-sunburst`, cùng model với 211 ảnh hiện có, qua pipeline ghi nguồn sẵn trong repo ([frontend-redesign §8](frontend-redesign.md#8-ảnh-kiểm-kê-tạo-lại-và-tạo-thêm-bằng-ai)) |
| `modern-web-guidance` | Việc 1, 2, 3, 4, trước khi viết HTML/CSS/JS | Tra cách làm hiện đại cho dialog/drawer, scroll-driven animation, view transitions, CWV, ảnh responsive. Tránh mẫu cũ |
| `frontend-design` | Việc 1, 3 | Chốt hướng thẩm mỹ cho token, hoa văn, chữ; tránh lối mặc định dễ thành “mẫu” |
| `design-taste-frontend` | Việc 2, 4 | Có bộ kiểm và cổng hoàn thiện trên trình duyệt thật, hợp với việc soát trang “trông chung chung”. Chỉ dùng phần rà soát, vì hệ thống riêng của skill có thể đè lên token đã duyệt |
| `deep-research` | Việc 2 | Nội dung `/lang-hoa` cần có nguồn (TK-13); không được bịa niên đại hay quy mô |
| `dataviz` | Việc 3 | Sparkline, biểu đồ doanh thu và thẻ số liệu cần một hệ màu và quy tắc nhất quán |
| `vercel:react-best-practices` | Việc 3, 4 | Rà TSX sau khi sửa nhiều component: hooks, cấu trúc, a11y, hiệu năng |
| `run` | Mọi việc | Chạy app thật để xem thay đổi, không chỉ dựa vào test |
| `simplify` | Việc 4 | Dọn trùng lặp sau nhiều đợt thay đổi lớn |
| `code-review` | Mọi việc, trước khi bàn giao | Tìm lỗi đúng/sai trong diff. Dùng mức `high`, không dùng `max`/`ultra` |

---

## Việc 1: Hệ thiết kế bản sắc

```text
Bạn làm việc 1 “Hệ thiết kế bản sắc (nền móng)” trong docs/ui-identity-plan.md (mục 8) của repo vBloom, website làng hoa Tây Tựu.

ĐỌC TRƯỚC
- AGENTS.md, rồi gọi skill `vcraft-delivery` và làm theo quy trình của nó.
- docs/ui-identity-plan.md: đọc kỹ mục 1–4 và mục 9. Đọc mục 5–7 để biết thành phần và ảnh sẽ được dùng ở đâu.
- docs/frontend-redesign.md mục 3–5 và 6.11 (quyết định TK-01…TK-07 đã duyệt), docs/architecture.md phần “Nhận diện frontend vBloom”.
- Code hiện có: apps/web/src/style.css (token), apps/web/src/components/ (design.tsx, icons.tsx, ui.tsx, disclosure, tabs, empty-state), apps/web/src/features/workspace/.

BƯỚC 0: CHỐT QUYẾT ĐỊNH (DỪNG ĐỂ HỎI)
- Đọc architecture.md xem TK-08…TK-18 đã được ghi là đã duyệt chưa. Mục nào chưa duyệt thì hỏi người dùng bằng AskUserQuestion. Mỗi câu nêu phương án đề xuất trong mục 3 của kế hoạch (đánh dấu Recommended) và phương án thay thế. Tối đa 4 câu mỗi lượt; hỏi TK-09, TK-11, TK-18 trước vì việc 1B (bộ ảnh) phụ thuộc vào chúng.
- Ghi quyết định đã duyệt vào docs/architecture.md và cập nhật bảng mục 3 trong kế hoạch. Commit riêng phần này, rồi báo người dùng rằng việc 1B có thể bắt đầu ở phiên khác. Không làm phần phụ thuộc một TK chưa duyệt.

SKILL
- `frontend-design`: dùng trước khi chốt token và hình hoa văn. Hướng thẩm mỹ đã có sẵn trong kế hoạch (“Làng hoa sống”: đêm thắp đèn, sáng sớm, tem lô, triện son, hoa văn hoa cúc tám cánh, minh họa nét mực). Dùng skill để thực thi hướng đó cho có chủ đích, không để đổi hướng.
- `modern-web-guidance`: tra trước khi viết Drawer/BottomSheet (dialog, popover, inert, focus), Carousel (scroll-snap), chuyển động (scroll-driven, prefers-reduced-motion), SVG pattern, ảnh responsive.
- `run`: chạy app để xem từng thành phần trên trình duyệt.
- Không tự sinh ảnh trong việc này. Ảnh, kết cấu giấy và minh họa nét mực đến từ việc 1B. Nếu 1B chưa gộp, làm API của thành phần (ví dụ InkIllustration nhận tên hình, PaperTexture nhận loại giấy) và kiểm bằng các SVG/ảnh đã có trong repo, không vẽ tạm hình giả để bàn giao.

PHẠM VI (kế hoạch mục 4)
1. Token v2 trong style.css theo TK đã duyệt (--son, --paper-warm, bề mặt tối cho sidebar, token chuyển động). Không viết mã màu trực tiếp trong CSS Modules. Tính và ghi tỉ lệ tương phản cho mọi cặp màu mới.
2. apps/web/src/components/ornament/: FlowerRule, PatternBand, CornerFrame, Seal, PaperTexture, SeasonWheel. Thêm biến thể nhỏ cho LotStamp hiện có. Hoa văn hoa cúc tám cánh dựng từ logo hiện có, hoặc từ SVG ink-chrysanthemum-8 của việc 1B nếu đã có.
3. InkIllustration: thành phần hiển thị các SVG nét mực của việc 1B theo tên, tô bằng currentColor.
4. Thành phần tương tác: Drawer/BottomSheet, Carousel, StatCard (chỉ phần khung, sparkline để việc 3), Stepper (theo máy trạng thái báo giá), Ticket, Timeline. Rà bộ icon theo §1.4 của docs/ui-ux-review.md.
5. Áp thử lên ba màn hình mẫu, dùng ảnh thật từ việc 1B:
   - Trang chủ: hero theo mùa (brand-hero-season-*), thay bộ chọn 12 tháng bằng SeasonWheel, thêm FlowerRule/PatternBand ở chỗ hợp lý.
   - Đăng nhập: bố cục chia đôi theo §5.7, ảnh brand-auth-login-tall.
   - Đầu trang chủ nhà vườn: sidebar tối theo TK-15, ảnh brand-ws-artisan.
   Không làm lại toàn bộ các trang này; phần đó thuộc việc 2 và việc 3.

RÀNG BUỘC
- CSS tự viết; không thêm thư viện giao diện. Thêm bất kỳ dependency nào cũng phải giải thích và ghi vào architecture.md.
- Liều lượng hoa văn theo mục 2 của kế hoạch: tối đa một dải trên mỗi khung nhìn, mỗi chi tiết phải mang một nghĩa.
- Giữ data-testid và nhãn ARIA đang có để E2E không vỡ.
- Không dùng dữ liệu giả thay cho dữ liệu nghiệp vụ.

KIỂM TRA
- npm run typecheck, npm run lint, npm test, npm run build, python scripts/check_repository.py.
- Kiểm tra bàn phím cho Drawer/BottomSheet/SeasonWheel/Carousel (focus trap, Esc, mũi tên) và prefers-reduced-motion.
- npm run ui:report -- --only <id màn hình hoặc đường dẫn của từng màn hình mẫu>. Xem ảnh ở cả 1.440 và 390 px: không tràn ngang, không lỗi console.
- Gọi `code-review` mức high trên diff và sửa lỗi thật.

BÀN GIAO
- Làm trên nhánh ui/identity-1-foundation; commit khi xong; không push.
- Gọi `vcraft-feature-docs`. Ghi thành phần mới vào docs/architecture.md (phần nhận diện) và docs/features/workspace.md nếu khung khu làm việc đổi. Đánh dấu tiến độ việc 1 trong docs/ui-identity-plan.md.
- Báo ngắn: đã làm gì, kiểm tra nào đã chạy và kết quả, ảnh của ba màn hình mẫu nằm ở đâu, còn hạn chế gì. Kết thúc bằng việc xin người dùng duyệt ba màn hình mẫu. Chưa có duyệt thì việc 2 và việc 3 chưa bắt đầu.
```

---

## Việc 1B: Bộ ảnh bản sắc

```text
Bạn làm việc 1B “Bộ ảnh bản sắc” trong docs/ui-identity-plan.md (mục 8) của repo vBloom, website làng hoa Tây Tựu. Mục tiêu: sinh đủ bộ ảnh mới ở mục 7 của kế hoạch (khoảng 193 ảnh) bằng model Sunburst 2.6 `cx/gpt-image-2.6-sunburst` qua 9Router, đưa vào repo qua pipeline có ghi nguồn, và nạp phần ảnh demo vào seed. Việc 1 đang chạy song song ở phiên khác; bạn không sửa component hay trang giao diện.

ĐỌC TRƯỚC
- AGENTS.md, rồi gọi skill `vcraft-delivery`.
- docs/ui-identity-plan.md: mục 7 (phạm vi chính, đọc toàn bộ), mục 3 (TK-09, TK-11, TK-18 phải đã được duyệt; chưa duyệt thì dừng và hỏi), mục 5–6 để hiểu mỗi ảnh được dùng ở đâu.
- docs/frontend-redesign.md mục 8 (bộ ảnh hiện có, quy tắc trung thực, STYLE_V2, preset, quy trình, tiêu chí loại ảnh) và docs/development.md phần “Bổ sung demo và tái tạo ảnh”.
- scripts/demo_image_plan.py, scripts/generate_demo_images.py, scripts/verify_demo_images.py, scripts/build_brand_images.py, apps/api/src/database/seed/generated-assets.ts, apps/api/src/database/seed/enrich.ts, apps/web/src/assets/brand/images.json.

SKILL
- `9router-image`: đọc skill trước. Dùng lệnh khám phá của skill để xác nhận `cx/gpt-image-2.6-sunburst` còn dùng được và xem các khổ hỗ trợ (`/v1/models/image`, `/v1/models/info?id=cx/gpt-image-2.6-sunburst`). Gọi thẳng endpoint chỉ để thử prompt, lưu kết quả trong thư mục scratch, không lưu vào repo. Mọi ảnh vào repo phải sinh bằng scripts/generate_demo_images.py để manifest giữ prompt, hash, ngày và CC0. Khóa chỉ lấy từ biến môi trường NINEROUTER_URL và NINEROUTER_KEY; không ghi vào file nào, không in ra log. Nếu thiếu biến môi trường thì dừng và báo người dùng.
- `run`: chạy app để xem ảnh trên /nguon-anh và các trang dùng ảnh demo sau khi seed.
- `code-review` mức high cho phần sửa script và seed.

CÁC BƯỚC (kế hoạch mục 7.5)
1. Mở rộng scripts/demo_image_plan.py:
   - Thêm hàm identity_plan() nối vào cuối image_plan().
   - Thêm bộ `ink` với INK_STYLE, và các preset mới (L-greenhouse, C-aerial, C-back-figure, C-banner, C-object, C-texture).
   - Liệt kê đủ ID theo bảng mục 7.4. Số `farm-<slug>-*` và `<key>-stage-<stage>` tính từ dữ liệu seed thật: chỉ sinh cho vườn và loài có trong seed, chỉ phần công đoạn còn thiếu.
   - Giữ nguyên ID, thứ tự và prompt của mọi ảnh cũ.
   - Cho phép `--set ink` trong generate_demo_images.py, và JPEG chất lượng 88 cho ảnh mới theo TK-18 (ghi vào manifest).
   Chạy python -m unittest discover -s scripts/tests -v nếu sửa công cụ có test.
2. Hiệu chỉnh: thử 3–5 prompt trực tiếp qua skill (một hero theo mùa, một ảnh C-back-figure, một ảnh ink, một ảnh texture), xem kết quả, chỉnh preset.
3. Sinh lô đầu: brand-hero-season-* và brand-day-*, `--workers 2`. Dựng tờ liên hệ HTML tạm trong scratch (ảnh, ID, prompt rút gọn) và gửi người dùng xem. DỪNG chờ duyệt hướng ảnh trước khi sinh tiếp.
4. Sinh các lô còn lại theo thứ tự ở mục 7.5 bước 3. Sau mỗi lô, xem tờ liên hệ. Loại mọi ảnh trượt tiêu chí (frontend-redesign §8.7 và quy tắc bổ sung ở kế hoạch §7.2):
   - Sai loài.
   - Có chữ, logo hoặc chữ giả.
   - Tay dị dạng.
   - Mặt người nhận diện được.
   - Đèn trên ruộng không phải cúc.
   - Ảnh giả tư liệu xưa.
   - Đồi núi hoặc kiến trúc châu Âu.
   - Hero thiếu khoảng trống cho chữ.
   Ảnh bị loại thì xóa file và sinh lại bằng --only <id>. Không chạy hai lệnh sinh song song. Commit sau mỗi lô đạt để không mất kết quả nếu dịch vụ ngừng giữa chừng.
5. Nét mực: vector hóa bộ ink (potrace nếu có trên máy; không có thì tự vẽ lại SVG theo bản nháp). Làm sạch nét, đặt stroke/fill là currentColor, bỏ metadata, tối ưu kích thước. Đặt SVG trong apps/web/src/components/ornament/ink/ (thư mục chung với việc 1; chỉ thêm file SVG, không sửa component).
6. Mở rộng scripts/build_brand_images.py cho ID mới, khổ dọc và vuông. Xuất WebP 768/1.280/1.536 px (thêm 2.048 px nếu model có khổ lớn), không kéo lớn ảnh. Cập nhật images.json.
7. Mở rộng apps/api/src/database/seed/enrich.ts:
   - `<key>-keeper` gắn vào vườn theo loài chính.
   - `farm-*` vào gallery của vườn tương ứng.
   - `stage-*` vào mốc nhật ký theo loài.
   - `tour-*` vào trải nghiệm theo loại.
   - `lifestyle` vào gallery sản phẩm.
   Chỉ dùng các trường ảnh đã có. Nếu cần trường hoặc bảng mới thì dừng lại hỏi. Cập nhật generated-assets.ts nếu nó đang kiểm số lượng theo bộ.
8. Sao lưu CSDL và uploads/, chạy npm run db:seed -- --enrich-demo, kiểm trên app rằng ảnh hiện đúng chỗ.
9. Chạy python scripts/verify_demo_images.py --write-credits, rồi python scripts/verify_demo_images.py. Kiểm /nguon-anh liệt kê đủ và mọi ảnh ghi “Ảnh minh họa AI”.
10. Dựng tờ liên hệ toàn bộ ảnh mới, nhóm theo bộ, và gửi người dùng duyệt lần cuối.

RÀNG BUỘC
- Không sửa component, trang hay CSS giao diện; việc đó thuộc việc 1, 2, 3.
- Không đổi quyền, API hay nghiệp vụ. Không tạo vườn, trải nghiệm hay sản phẩm mới chỉ để có chỗ gắn ảnh.
- Không vượt ngân sách TK-18 khi chưa hỏi. Báo dung lượng repo tăng thêm sau mỗi vài lô.

KIỂM TRA
- python scripts/verify_demo_images.py, python scripts/check_repository.py, python -m unittest discover -s scripts/tests -v.
- npm run typecheck, npm run lint, npm test, npm run build. Chạy integration test liên quan đến seed (lệnh lấy từ docs/development.md).
- Mở /nguon-anh, một trang vườn, một trang lô của loài không phải cúc, một trải nghiệm: ảnh đúng loài, đúng chỗ.

BÀN GIAO
- Nhánh ui/identity-1b-images; commit theo lô; không push.
- Gọi `vcraft-feature-docs`:
  - docs/development.md: số ảnh, dung lượng, lệnh và kết quả verify.
  - docs/features/media.md nếu cách nạp ảnh đổi.
  - Kế hoạch mục 7: số thực tế của từng bộ, ảnh đã loại và sinh lại.
  - Tiến độ việc 1B trong mục 8 của kế hoạch.
- Báo ngắn: số ảnh mỗi bộ, số ảnh đã loại và lý do chính, dung lượng tăng thêm, kết quả kiểm tra, đường dẫn tờ liên hệ cuối, phần nào chưa sinh được.
```

---

## Việc 2: Trải nghiệm công khai

```text
Bạn làm việc 2 “Trải nghiệm công khai” trong docs/ui-identity-plan.md (mục 8) của repo vBloom. Việc 1 (hệ thiết kế bản sắc) và việc 1B (bộ ảnh) đã xong và đã được duyệt; dùng nền móng và ảnh đó, không dựng lại.

ĐỌC TRƯỚC
- AGENTS.md, rồi gọi skill `vcraft-delivery`.
- docs/ui-identity-plan.md: mục 2, mục 5 (phạm vi chính), mục 7.4 (ảnh nào dùng ở đâu), mục 9, mục 10. Đọc mục 3 để biết các TK đã chốt.
- docs/architecture.md phần nhận diện, docs/features/{catalog,artisans,village-map,traceability,tourism,auth,community,media}.md.
- Thành phần ở apps/web/src/components/ornament/, các thành phần dùng chung mà việc 1 đã thêm, apps/web/src/assets/brand/images.json.

SKILL
- `modern-web-guidance`: tra trước khi làm ngăn chi tiết bản đồ hoặc bottom sheet, xem nhanh sản phẩm, carousel, View Transitions, scroll reveal, ảnh responsive (srcset, sizes, fetchpriority, lazy) và LCP.
- `deep-research`: soạn nội dung trang /lang-hoa (lịch sử, nét đặc sắc như ruộng cúc thắp đèn, chợ hoa đêm, hoa chủ lực) từ nguồn đáng tin. Mỗi khẳng định phải có nguồn và nguồn được ghi cuối trang. Số liệu không có nguồn thì bỏ, không ước đoán (TK-13).
- `9router-image` (model `cx/gpt-image-2.6-sunburst`): chỉ khi một khối thật sự thiếu ảnh mà bộ của việc 1B không có. Khi đó thêm ID vào identity_plan() trong scripts/demo_image_plan.py theo đúng preset và quy tắc ở kế hoạch §7.2–7.3, sinh bằng scripts/generate_demo_images.py, chạy verify --write-credits, cập nhật bảng §7.4. Không gọi API rồi bỏ ảnh thẳng vào repo. Không dùng lại một ảnh đã xuất hiện trên cùng trang.
- `design-taste-frontend`: chỉ dùng phần rà soát và cổng hoàn thiện trên trình duyệt sau mỗi trang lớn. Khi skill mâu thuẫn với kế hoạch hoặc token đã duyệt, kế hoạch thắng.
- `run`: chạy app và thao tác thật trên từng trang.

PHẠM VI (kế hoạch mục 5), làm theo thứ tự
1. Header, footer (§5.1) và menu theo TK-12, kèm route /lang-hoa, /trai-nghiem.
2. Trang chủ theo mạch 12 khối (§5.2):
   - Hero đổi theo mùa (brand-hero-season-*).
   - “Một ngày ở Tây Tựu” dùng brand-day-*.
   - Gallery khoảnh khắc dùng brand-moment-* và ảnh nhật ký thật.
   - “Người giữ mùa hoa” dùng ảnh keeper của vườn qua API.
   - Dải “Hôm nay ở Tây Tựu” lấy từ dữ liệu thật. Nếu GET /api/home thiếu trường, thêm trường chỉ đọc ở backend, có test, và cập nhật docs/openapi.json.
3. Bản đồ (§5.5):
   - Toàn khung nhìn, bảng lọc nổi, bottom sheet trên điện thoại.
   - Ghim tùy biến và gom cụm.
   - Ngăn chi tiết có ảnh vườn, Chỉ đường, Gọi, Đặt tham quan.
   - Lớp nền theo TK-10; bản đồ minh họa dùng SVG ink-map-* nếu TK-11 đã duyệt.
   - Sửa lỗi “Chưa tải được nền bản đồ” và kiểm tra trên trình duyệt có giao diện, không chỉ headless.
4. Đăng nhập, đăng ký, quên mật khẩu (§5.7) với brand-auth-*. Trang 404 và trạng thái rỗng (§5.8) dùng InkIllustration.
5. /lang-hoa (§5.3) với brand-page-village và brand-village-*; /trai-nghiem (§5.4) với brand-page-experience. Trang danh sách trải nghiệm dùng GET tour-experiences hiện có, kèm ảnh tour-* đã seed.
6. Danh mục có xem nhanh và ảnh hover lifestyle; trang sản phẩm; trang nhà vườn với gallery farm-* (sửa lỗi dính chữ ở ô “Giờ đón khách”); danh sách nhà vườn với keeper; thanh giai đoạn trên trang lô (§5.6); tin làng.

RÀNG BUỘC
- Không đổi nghiệp vụ. Các mục ở kế hoạch mục 10 (giá theo bậc, hạn dùng theo lô, mã giảm giá, đăng ký nhận tin) nằm ngoài phạm vi; gặp chỗ phụ thuộc thì nêu ra và hỏi.
- Không bịa nội dung: không thêm số liệu, lời khách hay workshop không có trong dữ liệu. Liên hệ BQL ở footer phải là thông tin thật hoặc ghi rõ là dữ liệu demo. Mọi ảnh AI có chú thích hoặc alt ghi “Ảnh minh họa AI”.
- Ảnh nhận diện import qua Vite và images.json, có srcset/sizes, width/height; chỉ ảnh LCP được tải ưu tiên.
- Không chạm vào khung khu làm việc (việc 3 đang làm song song). Nếu phải sửa thành phần dùng chung, giữ tương thích ngược và ghi rõ trong báo cáo bàn giao.
- Giữ data-testid/nhãn ARIA; nếu buộc phải đổi thì sửa E2E tương ứng và giải thích lý do. Không làm yếu assertion.
- Thêm route mới vào danh sách màn hình trong scripts/capture-ui-report.mjs.

KIỂM TRA
- npm run typecheck, npm run lint, npm test, npm run build, python scripts/check_repository.py, python scripts/verify_demo_images.py. Chạy integration test nếu backend đổi.
- E2E Playwright cho auth, tham quan/đặt vé, bán lẻ, bản đồ, trang lô. Lệnh lấy từ docs/development.md.
- npm run ui:report -- --only public và npm run ui:report -- --only auth (bộ lọc khớp roleId, id màn hình hoặc đường dẫn trong scripts/capture-ui-report.mjs). Xem mọi ảnh ở 1.440 và 390 px.
- Kiểm tra bàn phím và giảm chuyển động cho bản đồ, xem nhanh và vòng mùa hoa. So LCP trang chủ trước và sau.
- Gọi `code-review` mức high và sửa lỗi thật.

BÀN GIAO
- Nhánh ui/identity-2-public; commit theo từng nhóm trang; không push.
- Gọi `vcraft-feature-docs`:
  - Các trang docs/features bị ảnh hưởng.
  - docs/coverage.md nếu mức đáp ứng §4.3/§4.4 đổi.
  - docs/ui-ux-review.md: đánh dấu các mục đã sửa.
  - Kế hoạch: tiến độ việc 2, và bảng §7.4 nếu đã thêm ảnh.
- Báo ngắn: trang nào đã làm, kiểm tra nào đã chạy và kết quả, nội dung /lang-hoa lấy từ nguồn nào, ảnh nào đã thêm (nếu có), phần còn thiếu.
```

---

## Việc 3: Không gian làm việc theo vai trò

```text
Bạn làm việc 3 “Không gian làm việc theo vai trò” trong docs/ui-identity-plan.md (mục 8) của repo vBloom. Việc 1 và việc 1B đã xong và đã được duyệt; việc 2 có thể đang chạy song song trên nhánh khác.

ĐỌC TRƯỚC
- AGENTS.md, rồi gọi skill `vcraft-delivery`.
- docs/ui-identity-plan.md: mục 2, mục 6 (phạm vi chính), mục 7.4 (ảnh brand-ws-*, brand-hero-season-*, keeper, farm-*), mục 9; TK-14 và TK-15 ở mục 3.
- docs/frontend-redesign.md §6.11, docs/ui-ux-review.md (§1 và bảng theo vai trò), docs/features/{workspace,quotations,orders,artisans,traceability,analytics,payments,logistics}.md.
- docs/srs.md phần máy trạng thái báo giá và phân bổ đơn lớn. Một đơn lớn có thể do nhiều hộ cùng nhận.
- Code: apps/web/src/features/workspace/ (layout, navigation, overview, data-table, page-status), các trang role trong features/*.

SKILL
- `frontend-design`: chốt bố cục trang chủ cho từng vai trò để ba vai trò khác nhau mà vẫn chung một hệ.
- `dataviz`: đọc trước khi làm sparkline trong StatCard, biểu đồ doanh thu có vạch đánh dấu dịp lễ và thanh năng lực phân bổ.
- `modern-web-guidance`: bảng dữ liệu, dialog xác nhận, sidebar thu gọn hoặc ngăn trượt, form có camera trên điện thoại (input capture).
- `vercel:react-best-practices`: rà TSX sau mỗi nhóm thay đổi lớn.
- `9router-image` (model `cx/gpt-image-2.6-sunburst`): chỉ khi thiếu ảnh mà bộ của việc 1B không có (ví dụ trạng thái rỗng cần ảnh thay vì nét mực). Làm đúng quy trình như việc 2: thêm ID vào identity_plan(), sinh bằng script, chạy verify, cập nhật bảng §7.4 của kế hoạch.
- `run`: đăng nhập bằng tài khoản demo trong seed và thao tác thật theo từng vai trò.

PHẠM VI (kế hoạch mục 6)
1. Khung chung (§6.1):
   - Sidebar tối với PatternBand, tem logo, thẻ ngữ cảnh theo vai trò (nhà vườn có ảnh keeper hoặc farm-* của vườn mình).
   - Thanh trên có breadcrumb, CommandSearch, chuông, hộp thư.
   - Đầu trang chủ vai trò: ảnh brand-ws-* hoặc ảnh hero theo mùa cắt dải; lời chào theo giờ; ngày dương và âm lịch kèm dịp sắp tới.
   - Dải demo chung thay cho dòng “Dữ liệu minh họa” dưới mỗi h1.
2. Hàm đổi âm lịch theo TK-14, ở apps/web/src/lib/ hoặc nơi hợp quy ước, kèm unit test đối chiếu bảng ngày đã biết (Tết, Rằm, năm nhuận).
3. Nhà vườn (§6.2): trang chủ “Vườn của tôi”, Lô và nhật ký dạng bảng giai đoạn có ảnh mốc, form ghi mốc ưu tiên điện thoại, hồ sơ vườn có xem trước, ví và thống kê.
4. Khách mua (§6.3): trang chủ có Stepper theo máy trạng thái, bảng so sánh chào giá có phân bổ nhiều hộ, ví vé dạng Ticket kèm ảnh vườn, giỏ và thanh toán 3 bước.
5. BQL (§6.4):
   - Trang chủ theo từng nhóm vai trò BQL.
   - Duyệt nhà vườn kèm Seal; triện hiển thị trên trang công khai chỉ khi hồ sơ thật sự đã duyệt.
   - Bảng phân bổ đơn lớn có thanh năng lực.
   - Bảng giá, tin và điểm chung có xem trước.
6. Người giao hàng (§6.5): bản đồ tuyến, gọi, chỉ đường, ảnh bằng chứng giao.

RÀNG BUỘC
- Không đổi nghiệp vụ hay quyền. Cảnh báo phân bổ vượt trên giao diện chỉ là hỗ trợ; backend vẫn là nơi kiểm tra cuối. Không bỏ hoặc nới kiểm tra quyền và trạng thái ở backend.
- Nếu trang chủ vai trò cần dữ liệu tổng hợp mới thì thêm endpoint chỉ đọc, kiểm quyền và có integration test; không tính từ dữ liệu giả ở frontend.
- Ảnh đầu trang là trang trí: alt rỗng, tải lười, không chặn nội dung chính; khu làm việc vẫn ưu tiên mật độ thông tin.
- Không chạm vào trang công khai (việc 2 đang làm). Sửa thành phần dùng chung thì giữ tương thích ngược.
- Giữ data-testid/nhãn ARIA; đổi thì sửa E2E kèm lý do. Không làm yếu assertion.

KIỂM TRA
- npm run typecheck, npm run lint, npm test (gồm test âm lịch), npm run build, python scripts/check_repository.py. Chạy integration test nếu backend đổi.
- E2E Playwright cho báo giá, điều phối/phân bổ, tài chính/ví, nhật ký lô, người giao hàng.
- npm run ui:report không kèm --only, để chụp mọi vai trò (khách mua, nhà vườn, nhân viên vườn, người giao hàng và các nhóm BQL). Xem ở 1.440 và 390 px: không lỗi console, ảnh hỏng hay tràn ngang.
- Gọi `code-review` mức high và sửa lỗi thật.

BÀN GIAO
- Nhánh ui/identity-3-workspace; commit theo từng vai trò; không push.
- Gọi `vcraft-feature-docs`:
  - docs/features/workspace.md và các trang tính năng bị ảnh hưởng.
  - §6.11 hoặc phần kiến trúc liên quan.
  - docs/ui-ux-review.md.
  - Kế hoạch: tiến độ việc 3, và bảng §7.4 nếu đã thêm ảnh.
- Báo ngắn: theo từng vai trò, đã đổi gì, kiểm tra nào đã chạy và kết quả, endpoint nào được thêm (nếu có), hạn chế còn lại.
```

---

## Việc 4: Hoàn thiện và kiểm chứng

```text
Bạn làm việc 4 “Hoàn thiện và kiểm chứng” trong docs/ui-identity-plan.md (mục 8) của repo vBloom. Việc 1, 1B, 2 và 3 đã gộp vào main. Việc này hoàn thiện và kiểm chứng; không thêm trang hay tính năng mới.

ĐỌC TRƯỚC
- AGENTS.md, rồi gọi skill `vcraft-delivery`.
- docs/ui-identity-plan.md: toàn bộ, nhất là mục 2 (nguyên tắc, liều lượng), mục 7 (bộ ảnh) và mục 9. Đọc báo cáo bàn giao và tiến độ của các việc trước trong kế hoạch.
- docs/ui-ux-review.md để biết mục nào còn mở.

SKILL
- `design-taste-frontend`: chạy phần rà soát và cổng hoàn thiện trên trình duyệt thật cho toàn site (công khai và mọi vai trò). Mục tiêu là tìm chỗ còn “trông chung chung”, lệch nhịp hay quá tay hoa văn. Kế hoạch và token đã duyệt thắng khi mâu thuẫn.
- `modern-web-guidance`: View Transitions (ảnh thẻ sang hero chi tiết), CSS scroll-driven reveal có dự phòng, Core Web Vitals (LCP, CLS, INP), tối ưu ảnh và SVG.
- `9router-image` (model `cx/gpt-image-2.6-sunburst`): chỉ để sinh lại ảnh bị phát hiện trượt tiêu chí, hoặc lấp chỗ còn lặp ảnh. Làm qua pipeline như các việc trước.
- `simplify`: dọn trùng lặp CSS/component sinh ra sau nhiều đợt thay đổi.
- `vercel:react-best-practices`: rà TSX toàn frontend đã đổi.
- `code-review` mức high trên toàn bộ diff của việc 4.
- `run`: kiểm tra thủ công kịch bản demo.

PHẠM VI
1. Đánh bóng: View Transitions; scroll reveal; đèn “thở” trên ghim bản đồ; lộ trình gợi ý trên bản đồ (§5.5), chỉ khi tuyến được dựng từ các điểm thật trong dữ liệu.
2. Rà nhất quán toàn site: liều lượng hoa văn, một nghĩa cho mỗi icon, giọng chữ tiếng Việt, cách dùng tem và triện, trạng thái tải/rỗng/lỗi/thành công.
3. Rà ảnh:
   - Không khối nào lặp ảnh đã có trên cùng trang.
   - Ảnh đúng loài, đúng mùa.
   - Mọi ảnh AI ghi “Ảnh minh họa AI”.
   - Không còn ảnh nhận diện thừa trong bundle; ảnh thừa thì bỏ khỏi build, giữ bản ghi nguồn nếu ảnh vẫn trong repo.
   - Sinh lại ảnh trượt tiêu chí.
4. Hiệu năng: đo LCP/CLS trang chủ, bản đồ, danh mục và trang lô trước và sau; kiểm srcset/sizes và tải lười; gộp sprite hoặc inline SVG; kiểm kích thước bundle.
5. Khả năng truy cập: tương phản, bàn phím, nhãn ARIA, alt ảnh, giảm chuyển động.
6. Chạy kịch bản demo ở kế hoạch mục 8 từ đầu đến cuối trên desktop và điện thoại.

RÀNG BUỘC
- Không đổi nghiệp vụ, API hay quyền. Lỗi chức năng phát hiện được thì sửa tối thiểu, có test, và báo riêng.
- Không làm yếu hay bỏ qua test để báo đạt. Test nào thất bại thì ghi nguyên văn kết quả.

KIỂM TRA
- npm run typecheck, npm run lint, npm test, npm run build, python scripts/check_repository.py, python scripts/verify_demo_images.py, integration test và toàn bộ E2E Playwright. Lệnh lấy từ docs/development.md.
- npm run ui:report (toàn bộ, có seed lại); xem mọi ảnh ở 1.440 và 390 px.

BÀN GIAO
- Nhánh ui/identity-4-polish; commit; không push.
- Gọi `vcraft-feature-docs`:
  - docs/ui-ux-review.md: trạng thái từng mục.
  - docs/coverage.md: chỉ đánh dấu khi có bằng chứng; không tự chấm đạt tiêu chí.
  - docs/architecture.md, docs/development.md (số ảnh cuối).
  - Đánh dấu kế hoạch đã hoàn thành trong docs/ui-identity-plan.md.
- Báo ngắn: số đo hiệu năng trước/sau, kết quả đầy đủ của các bộ test, số ảnh đã sinh lại hoặc bỏ, mục còn mở. Đề xuất người dùng cho vài người ngoài nhóm xem ảnh trước/sau (tiêu chí cuối ở mục 8 của kế hoạch).
```
