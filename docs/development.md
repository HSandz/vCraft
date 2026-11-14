# Hướng dẫn phát triển

## Trạng thái và môi trường

Ngày 15/11/2026: backend nghiệp vụ NestJS/PostgreSQL đã có và được kiểm tra; frontend đã reset về khung React/Vite ban đầu, chỉ kiểm tra kết nối và URL không tồn tại. Chưa triển khai lại màn hình nghiệp vụ. Xem [kết quả](#ket-qua), [coverage](coverage.md) và [docs tính năng](features/README.md).

| Công cụ | Phiên bản / điều kiện |
| --- | --- |
| Node.js | 26.13.1 LTS, ghim trong [.nvmrc](../.nvmrc) và [.node-version](../.node-version) |
| npm | 11.20.0 kèm Node trên; npm workspaces, một [lockfile](../package-lock.json) |
| Docker + Compose | Docker daemon hoạt động; đã chạy trên Docker 29.7.2, Compose 5.4.0 |
| PostgreSQL | 18.7, image dòng 18 ghim digest trong [compose.yaml](../compose.yaml) |
| Python | 3.10+ cho kiểm tra repo; CI dùng 3.12 |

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

<a id="demo"></a>

### Dữ liệu demo và cách trình diễn

```bash
npm run db:migrate
npm run db:seed:demo            # BQL + phân loại + dữ liệu demo (từ chối nếu đã nạp)
npm run db:seed -- --demo --force   # xóa dữ liệu nghiệp vụ và ảnh rồi dựng lại demo
npm run db:seed                 # chỉ tài khoản BQL và 11 phân loại hoa (idempotent)
```

Dữ liệu demo được nạp qua **chính các service nghiệp vụ** với đồng hồ giả (nhờ đó có yêu cầu “Không thành” và phần phân bổ “Trễ hạn” thật), đánh dấu bằng khóa `demo` trong bảng `application_metadata` ; chưa có giao diện hiển thị dữ liệu demo. Tên người, nhà vườn, số điện thoại đều hư cấu; ảnh là 29 ảnh có giấy phép từ Wikimedia Commons ([apps/api/seed-assets/credits.json](../apps/api/seed-assets/credits.json)), dùng lại cho nhiều sản phẩm. Mật khẩu **mọi tài khoản demo là `Demo12345`**; BQL là `quantri@vbloom.example` / `Admin12345` (giá trị mẫu trong `.env.example`).

| Vai trò | Tài khoản (đuôi `@demo.vbloom.example`) |
| --- | --- |
| Khách mua | `khachmua1`, `khachmua2` |
| Nhà vườn Hoạt động | `vuoncuclam` (cúc), `hongbahanh`, `vuonlycothu`, `dongtiennhasau`, `thuocduocchubay`, `cattuonghoamai`, `layongiabao`, `cuchoamixanh` |
| Nhà vườn Chờ duyệt / Bị từ chối / Tạm khóa | `vuonhoamoi`, `hoavuonpho`, `vuonhongxua` |

Nội dung: 200 sản phẩm (8 nhà vườn mỗi hộ 24 + 8 của hộ bị khóa), 189 lô đã công bố và 9 lô trọng tâm (6 công bố có 4–6 mốc, 2 lô `TT-2611-0001/0002` cùng một sản phẩm, 1 đóng, 1 nháp, 1 thu hồi), yêu cầu báo giá ở đủ trạng thái, 6 tin cộng đồng đủ chuyên mục và hai phạm vi. Mã lô có dạng `TT-<yyMM>-<nnnn>` theo tháng chạy seed. Dữ liệu này phục vụ kiểm tra backend qua API. Các kịch bản giao diện KB-01…KB-07 cần làm lại sau khi có frontend. QR mã hóa đường dẫn `/lo/:code` theo thiết kế; hiện frontend chưa có trang truy xuất, nên chưa demo quét QR đầu cuối được.

### Dựng lại sau khi clone

Cài Node 26.13.1 (công cụ quản lý Node có thể đọc `.nvmrc`), Docker có Compose và Python; kiểm tra `node --version`, `npm --version`, `docker version`, `docker compose version`. Sau đó:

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

| Biến | Vai trò |
| --- | --- |
| `NODE_ENV` | `development`, `test` hoặc `production` |
| `HOST`, `PORT` | Địa chỉ API; mặc định chỉ nghe `127.0.0.1:3000` |
| `WEB_PORT` | Cổng Vite, mặc định 5173; proxy `/api` tới `PORT` |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | Container phát triển, cổng mặc định 5433 |
| `POSTGRES_TEST_PORT` | Container kiểm thử riêng, cổng mặc định 5434 |
| `DATABASE_URL` | Kết nối ứng dụng và CLI migration tới CSDL phát triển |
| `TEST_DATABASE_URL` | Kết nối kiểm thử; bắt buộc tên CSDL kết thúc bằng `_test` và khác URL phát triển |

Nếu đổi tên/mật khẩu/cổng PostgreSQL, sửa cả URL tương ứng; biến container không tự sửa chuỗi URL. Container kiểm thử dùng tài khoản giả cố định trong Compose và dữ liệu tạm (`tmpfs`); dữ liệu bị mất khi container được tạo lại. Container phát triển dùng volume riêng; biến khởi tạo PostgreSQL chỉ tác động lần đầu volume rỗng. Không xóa volume để xử lý lỗi kết nối khi cần giữ dữ liệu.

Cả hai container chỉ mở cổng trên loopback. API và kết nối CSDL dùng UTC; quy tắc ngày nghiệp vụ theo giờ Việt Nam được triển khai ở các module.

### Migration và build

```bash
npm run db:migrate
npm run build
NODE_ENV=production npm start
```

Migration chạy tường minh; `synchronize` và tự chạy migration khi API khởi động đều tắt. Migration đầu tạo `application_metadata` và bảng lịch sử `migrations`; [migration thứ hai](../apps/api/src/database/migrations/1794700000000-business-schema.ts) tạo toàn bộ bảng nghiệp vụ (sinh bằng `typeorm migration:generate`, nên là SQL của PostgreSQL; đổi hệ quản trị cần sinh lại migration). [Migration thứ ba](../apps/api/src/database/migrations/1794786400000-incomplete-quotation-drafts.ts) cho phép các trường nghiệp vụ của nháp là null, đồng thời buộc đầy đủ khi `sentAt` có giá trị. Hoàn tác migration này từ chối nếu còn nháp thiếu dữ liệu, không tự xóa nháp. Chạy lại không tạo dữ liệu trùng. `npm run db:revert` hoàn tác migration gần nhất, làm health báo chưa sẵn sàng nếu đảo migration nền tảng; chỉ dùng có chủ đích trên local.

Bản build web ở `apps/web/dist`, API ở `apps/api/dist`. Chế độ production của API phục vụ bản build web cùng địa chỉ gốc và SPA cho URL màn hình; URL `/api` không tồn tại vẫn trả JSON 404. Lệnh production trên là kiểm tra đóng gói local, chưa phải cấu hình triển khai công khai/HTTPS. `npm run dev:api` và `npm run dev:web` chạy riêng từng ứng dụng khi cần.

## Luồng nền tảng

[app.tsx](../apps/web/src/app.tsx) hiện chỉ khai báo trang khung kiểm tra kết nối và trang không tìm thấy. [Lớp fetch](../apps/web/src/lib/api.ts) giữ hợp đồng JSON cho khung; chưa có quản lý phiên, form nghiệp vụ, upload hoặc bộ giao diện chung. Vite chuyển `/api` sang NestJS; production phục vụ web/API cùng địa chỉ gốc.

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

| Lệnh | Nội dung |
| --- | --- |
| `npm run lint` / `npm run format:check` | ESLint và Prettier; `npm run format` định dạng code/cấu hình ứng dụng |
| `npm run typecheck` | Kiểu TypeScript của hai workspace |
| `npm test` | Vitest: quy tắc thuần của từng module, cấu hình, lỗi HTTP/DTO, lớp fetch, chuyển đổi dữ liệu nhập, argon2id, sharp và QR |
| `npm run test:integration` | Biên dịch API rồi gọi HTTP trên PostgreSQL kiểm thử thật: quyền, kiểm duyệt, ảnh, truy xuất, báo giá/đơn/đồng thời, bản đồ, tin, migration |
| `npm run db:seed`, `npm run db:seed:demo` | Tài khoản BQL, phân loại, dữ liệu demo (xem [mục demo](#dữ-liệu-demo-và-cách-trình-diễn)) |
| `npm run build` | Biên dịch TypeScript API và tạo bản production web |
| `npm run check` | Lint, định dạng, kiểu, unit, tích hợp và build; dừng khi bước nào thất bại |
| `npm run test:e2e` | Build rồi tự chạy API production trên cổng 3100; Chromium desktop và viewport 360 px. Cần CSDL phát triển đã migrate; không cần seed demo. Chỉ kiểm tra khung kết nối/URL/lỗi mạng, chưa có E2E nghiệp vụ |

E2E chỉ đọc health trên CSDL phát triển, không tạo dữ liệu nghiệp vụ. Kiểm thử tích hợp dùng CSDL riêng, có đảo migration trong `environment.test.mjs` và dựng dữ liệu bằng API; không chạy nhiều phiên integration cùng CSDL. Không dùng tài khoản production cho kiểm thử. Xem [tests/README.md](../tests/README.md).

Dependency phát triển có override hẹp `@typescript-eslint/typescript-estree → minimatch 11.0.8` trong manifest gốc để tránh advisory [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) của bản 10.x mà parser đang khai báo. Kiểm tra lại lint và audit khi nâng parser để có thể bỏ override. npm cho phép script cài đặt đúng bản `argon2@0.45.2` trong `allowScripts`; không mở toàn bộ script dependency.

<a id="ket-qua"></a>

### Kết quả đã chạy ngày 15/11/2026

- `npm run check`: **qua** (lint, định dạng, TypeScript, **25 unit test / 8 file**, **51 ca tích hợp / 5 file**, build), gồm hồi quy nháp thiếu trường, phiên bản bắt buộc, phương án chưa gửi, dữ liệu đơn theo vai trò, upload cạnh tranh đóng/thu hồi và xóa ảnh đồng thời.
- `npm run test:e2e`: chỉ còn smoke test khung trong [environment.spec.ts](../tests/e2e/environment.spec.ts); **6 ca qua** trên Chromium desktop và viewport 360 px.
- `python scripts/check_repository.py`: qua; `python -m unittest discover -s scripts/tests -v`: **11 ca qua**. Công cụ không chứng minh nghiệp vụ đạt toàn tiêu chí.
- Seed demo: qua trên CSDL tạm riêng, xác nhận **200 sản phẩm**, sau đó xóa đúng CSDL/thư mục ảnh tạm. Không reset dữ liệu phát triển.
- `npm run db:migrate`: qua trên CSDL phát triển, giữ dữ liệu hiện có. Build web khung còn cảnh báo gói JavaScript khoảng 568 kB (174,5 kB gzip); giữ nguyên cấu hình cảnh báo, chưa tối ưu frontend.
- Chưa kiểm tra frontend nghiệp vụ (đã reset), HTTPS, camera QR/tem thật, bản đồ trên điện thoại, hiệu năng/Lighthouse hoặc hệ quản trị thứ hai. CI GitHub có cấu hình nhưng chưa có kết quả của commit mới ở thời điểm kiểm tra local.

## Quy trình một tác vụ

1. Chọn phạm vi và mã yêu cầu từ [requirements](requirements.md), đọc mục tương ứng của [SRS](srs.md) và docs tính năng.
2. Làm trên một nhánh ngắn, tập trung một mục tiêu. Với công việc code, áp dụng hai skill trong repo theo [AGENTS.md](../AGENTS.md).
3. Triển khai, chạy kiểm tra phù hợp, cập nhật docs và coverage nếu mức hoàn thành thay đổi.
4. Dùng mẫu PR để ghi hành vi mới, bằng chứng kiểm tra và docs; review trước khi nhập nhánh chính.

Docs sau tác vụ là giải thích phiên bản hiện tại cho người đọc lẫn agent, không phải nhật ký code. Quy ước chi tiết tại [documentation](documentation.md).

## Kiểm tra đang chạy được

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

Workflow [Repository checks](../.github/workflows/ci.yml) chạy khi push và pull request. Job `repository` chuẩn bị Python, kiểm tra repo và công cụ kiểm tra. Job `application` dùng Node đã ghim, `npm ci`, Compose cho hai CSDL, migration, `npm run check` và kiểm thử Chromium; luôn dừng container sau khi chạy. CI trên GitHub chưa được chạy trong tác vụ local này. Với diff có base hợp lệ, thay đổi code phải đi kèm docs tính năng, kiến trúc hoặc hướng dẫn phát triển. Thay đổi trong module đã đặt tên yêu cầu cập nhật đúng trang tính năng.

`scripts/check_repository.py` kiểm tra file nền tảng, liên kết Markdown nội bộ đến file, metadata cơ bản của hai skill, mã yêu cầu/coverage và hệ số chấm điểm. Không truy cập web để kiểm tra link ngoài; không xác minh anchor heading, chất lượng giải thích hoặc hành vi ứng dụng. Review của người/agent vẫn cần kiểm tra độ đúng và đủ của nội dung.

Kiểm thử công cụ dùng repo tạm để kiểm tra cả trường hợp đúng và lỗi: link hỏng, metadata sai, coverage thiếu, hoặc code thay đổi nhưng docs không cập nhật. Không dùng kết quả này làm bằng chứng kiểm thử các chức năng vBloom.

## Thứ tự triển khai

Backend của các lát cắt đã có; frontend còn chờ triển khai lại. Bảng dưới là thứ tự phụ thuộc cho tác vụ tiếp theo, chưa phải bằng chứng nghiệm thu giao diện.

| Thứ tự | Lát cắt | Tính năng | Cần có trước | Kịch bản chứng minh |
| --- | --- | --- | --- | --- |
| 0 | Khung ứng dụng | — | Node 26 LTS, Docker | Môi trường và smoke test đã chạy local; còn guard phiên/quyền khi bắt đầu lát cắt 1; CI đã cấu hình, chưa có kết quả GitHub |
| 1 | Tài khoản và kiểm duyệt nhà vườn | `auth`, phần đăng ký và duyệt của `artisans`, tải ảnh minh chứng | 0 | Phần lõi của KB-05; xem [luồng đầu tiên](#luong-dau-tien) |
| 2 | Báo giá, phương án, đơn hàng, giao hàng | `quotations`, `orders` | 1; phân loại hoa và sản phẩm đang hiển thị, ban đầu lấy từ dữ liệu khởi tạo | KB-03, KB-04, KB-06 |
| 3 | Sản phẩm, lô, nhật ký, QR | `catalog`, `traceability`, phần ảnh còn lại | 1 | KB-02 |
| 4 | Hồ sơ công khai và bản đồ | phần công khai của `artisans`, `village-map` | 1 | KB-01, phần còn lại của KB-05 |
| 5 | Tin cộng đồng | `community` | 1 | KB-07 |
| 6 | Hoàn thiện | Bộ nhận diện, responsive, 200 sản phẩm demo, rà chín tiêu chí | 2 đến 5 | KB-01 đến KB-07 trên dữ liệu demo |

Sau lát cắt 1, các lát cắt 2, 3 và 4–5 không phụ thuộc nhau về giao diện, nên ba thành viên làm song song được. Điểm chung cần thống nhất sớm là thực thể phân loại hoa và sản phẩm: lát cắt 2 cần chúng để tìm nhà vườn phù hợp (QĐ-02), lát cắt 3 mới làm màn hình quản lý. Lát cắt 2 đi trước vì luồng báo giá chiếm phần lớn rủi ro nghiệp vụ và là nơi thể hiện yêu cầu khóa bản ghi của Đề §4.2.

## Phạm vi tiếp tục

Theo yêu cầu hiện tại, dừng ở khung frontend; không tự triển khai lại màn hình. Agent frontend sau này đọc [SRS](srs.md), [kiến trúc](architecture.md) và hợp đồng ở từng [trang tính năng](features/README.md), rồi dựng và kiểm chứng từng luồng. Không thay API bằng dữ liệu mock hoặc state chỉ trong trình duyệt.

### Việc cần nhớ khi thêm ứng dụng

- Khai báo biến môi trường trong `.env.example` bằng giá trị mẫu; giữ `.env` thật ngoài Git.
- Tài khoản demo dùng dữ liệu giả và mật khẩu mẫu công khai trong docs; không dùng cho môi trường công khai. Thêm entity thì sinh migration mới, đăng ký ở `database/options.ts` và `database/entities.ts`.
- Kiểm thử đơn vị nằm cạnh module; vị trí kiểm thử tích hợp và E2E theo [tests/README.md](../tests/README.md).
- Cập nhật docs tính năng về frontend, backend và đường đi của dữ liệu ngay trong cùng tác vụ.
