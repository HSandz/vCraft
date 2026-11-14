# Hướng dẫn phát triển

## Trạng thái và môi trường

Đã có môi trường phát triển và khung chạy React/Vite → NestJS → PostgreSQL, kiểm tra ngày 14/11/2026. Trang `/` chỉ kiểm tra kết nối; **chưa có tính năng nghiệp vụ, tài khoản hay dữ liệu demo**. Đây là phần nền tảng của bước 0; guard phiên/quyền và lưu trữ ảnh sẽ được xây dựng khi làm luồng tài khoản.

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

Máy này đã có dependency, `.env` riêng và migration. Mở **http://127.0.0.1:5173**; API riêng ở **http://127.0.0.1:3000/api/health**. Nút “Kiểm tra lại” gọi API tại chỗ. Dừng web/API bằng Ctrl+C; `npm run db:down` dừng hai CSDL nhưng giữ volume phát triển.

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

[.env.example](../.env.example) chỉ chứa thông tin giả cho local. `.env` thật nằm ngoài Git, không đưa token hay dữ liệu cá nhân vào đây. Mẫu chưa có biến tài khoản BQL, địa chỉ QR hay thư mục ảnh vì chưa có code sử dụng các cấu hình đó.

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

Cả hai container chỉ mở cổng trên loopback. API và kết nối CSDL dùng UTC; quy tắc ngày nghiệp vụ theo giờ Việt Nam sẽ được triển khai ở module tương ứng.

### Migration và build

```bash
npm run db:migrate
npm run build
NODE_ENV=production npm start
```

Migration chạy tường minh; `synchronize` và tự chạy migration khi API khởi động đều tắt. Migration đầu chỉ tạo `application_metadata` với dấu phiên bản schema và bảng lịch sử `migrations`, chưa tạo tài khoản hay bảng nghiệp vụ. Chạy lại không tạo dữ liệu trùng. `npm run db:revert` hoàn tác migration gần nhất, làm health báo chưa sẵn sàng nếu đảo migration nền tảng; chỉ dùng có chủ đích trên local.

Bản build web ở `apps/web/dist`, API ở `apps/api/dist`. Chế độ production của API phục vụ bản build web cùng địa chỉ gốc và SPA cho URL màn hình; URL `/api` không tồn tại vẫn trả JSON 404. Lệnh production trên là kiểm tra đóng gói local, chưa phải cấu hình triển khai công khai/HTTPS. `npm run dev:api` và `npm run dev:web` chạy riêng từng ứng dụng khi cần.

## Luồng nền tảng hiện có

[Trang môi trường](../apps/web/src/app.tsx) dùng React Router chế độ Data và TanStack Query gọi [lớp fetch chung](../apps/web/src/lib/api.ts). Vite chuyển `/api/health` sang NestJS khi phát triển; bản production gọi cùng địa chỉ gốc. [HealthController](../apps/api/src/infrastructure/health.controller.ts) đọc dấu schema qua TypeORM repository rồi trả `200 {"status":"ok","database":"ready"}`. Không có dữ liệu nghiệp vụ được ghi bởi thao tác này. Thiếu schema trả 503; UI hiển thị lỗi và cho thử lại, nút bị vô hiệu khi tải. Không có trạng thái danh sách rỗng vì endpoint này không trả danh sách.

[Cấu hình API](../apps/api/src/config.ts) đọc `.env` từ gốc repo, kiểm tra URL/port trước khi chạy. [Khởi tạo API](../apps/api/src/app.ts) lắp TypeORM, Helmet, tiền tố `/api`, pipe DTO và filter lỗi toàn cục. [Hợp đồng lỗi](../apps/api/src/common/http.ts) trả `code`, thông báo tiếng Việt và `fields` nếu có; không đưa stack hay chi tiết CSDL vào phản hồi. Pipe từ chối trường lạ bằng 422. Bộ kiểm thử dùng controller riêng để xác minh pipe; controller thử nghiệm không được đăng ký trong ứng dụng thật.

**Chưa có xác thực, phiên, guard quyền, endpoint ghi nghiệp vụ, chính sách upload hoặc seed BQL.** Header `X-vCraft-Request: 1` đã được lớp fetch gắn cho lệnh ghi, nhưng kiểm tra header ở backend phải được bổ sung cùng các endpoint ghi đầu tiên. Không dùng trang health công khai làm bằng chứng đạt SEC-01. Thư viện Leaflet, QR, sharp và argon2 đã cài, không đồng nghĩa các tính năng đó đã triển khai.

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
| `npm test` | Vitest: cấu hình, lỗi HTTP/DTO, lớp fetch, băm argon2id, sharp và QR |
| `npm run test:integration` | Biên dịch API rồi gọi HTTP trên PostgreSQL kiểm thử thật: readiness, migration lặp/đảo ngược, rollback và JSON 404 |
| `npm run build` | Biên dịch TypeScript API và tạo bản production web |
| `npm run check` | Lint, định dạng, kiểu, unit, tích hợp và build; dừng khi bước nào thất bại |
| `npm run test:e2e` | Build rồi tự chạy API production trên cổng 3100; Chromium desktop và viewport 360 px |

E2E dùng CSDL phát triển đã migrate, chỉ đọc readiness. Kiểm thử tích hợp dùng CSDL riêng, có đảo migration trong lúc chạy; không chạy nhiều phiên integration trên cùng CSDL. Không dùng tài khoản production cho kiểm thử. Xem vị trí và giới hạn kiểm tra tại [tests/README.md](../tests/README.md).

Dependency phát triển có override hẹp `@typescript-eslint/typescript-estree → minimatch 11.0.8` trong manifest gốc để tránh advisory [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) của bản 10.x mà parser đang khai báo. Kiểm tra lại lint và audit khi nâng parser để có thể bỏ override. npm cho phép script cài đặt đúng bản `argon2@0.45.2` trong `allowScripts`; không mở toàn bộ script dependency.

### Kết quả đã chạy ngày 14/11/2026

- Cài mới từ lockfile bằng `npm ci`: thành công; `npm audit`: 0 lỗ hổng tại thời điểm kiểm tra.
- `npm run check`: lint, định dạng, TypeScript và build thành công; Vitest 9 ca, tích hợp PostgreSQL 4 ca đều qua.
- `npm run test:e2e`: 6 ca qua trên Chromium desktop và viewport 360 px, gồm trạng thái tải/lỗi/thử lại, kết nối thật, URL trực tiếp và 404.
- Chạy dev thực tế: proxy `/api/health` trả dữ liệu PostgreSQL sẵn sàng; đã xem giao diện 360 px, kiểm tra focus bàn phím có viền.
- `python scripts/check_repository.py` và 11 kiểm thử công cụ repo: qua. Chưa chạy workflow trên GitHub; chưa kiểm chứng Firefox/Safari hoặc chức năng nghiệp vụ.

Build web hiện có cảnh báo chunk JavaScript khoảng 568 kB (175 kB gzip). Build vẫn thành công; chưa tối ưu chia gói theo màn hình. Cảnh báo này không phải kết quả đo hiệu năng các tính năng tương lai, và không tăng ngưỡng cảnh báo để che đi.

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

Khung môi trường đã có; các lát cắt nghiệp vụ bên dưới vẫn là kế hoạch. Mỗi lát cắt là một luồng chạy được từ giao diện tới CSDL và có cách kiểm chứng riêng.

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

## Phiên triển khai đầu tiên

### Bước 0: dựng khung ứng dụng

Phần môi trường đã làm: npm workspaces, phiên bản ghim, PostgreSQL riêng cho phát triển/kiểm thử, `.env.example`, migration nền tảng, lỗi/DTO, fetch, router, lint/test/build và cấu hình CI. **Còn guard phiên/quyền và cơ chế chống giả mạo ở backend** trước endpoint ghi đầu tiên, sẽ làm cùng lát cắt 1. Checklist mục tiêu của bước 0 theo [kiến trúc](architecture.md):

1. Kiểm tra các điểm tương thích ở mục 2.3 của kiến trúc bằng tài liệu của đúng phiên bản, rồi ghim phiên bản.
2. Tạo npm workspace với `apps/web` (React, Vite) và `apps/api` (NestJS, TypeORM); commit lockfile.
3. Cấu hình PostgreSQL cho phát triển và cho kiểm thử, `.env.example`, migration đầu tiên.
4. Dựng các phần dùng chung mà mọi tính năng cần: định dạng lỗi (KT-02), guard phiên và quyền (KT-03, KT-04), kiểm tra dữ liệu (KT-05), lớp `fetch` dùng chung và định tuyến có trang “không tìm thấy” ở frontend.
5. Thêm lint, kiểm thử đơn vị, kiểm thử tích hợp và build vào CI.

Môi trường local và bộ kiểm thử nền tảng đã chạy theo lệnh ở đầu trang. Chỉ coi trọn bước 0 hoàn thành khi có guard phiên/quyền và kết quả CI GitHub xanh; chưa dùng kết quả local thay cho bằng chứng CI.

<a id="luong-dau-tien"></a>

### Bước 1: luồng đầu tiên — tài khoản và kiểm duyệt nhà vườn

**Vì sao làm luồng này trước.** Mọi luồng khác cần tài khoản của ba vai trò và nhà vườn đã được duyệt. Luồng này nhỏ nhưng đi qua mọi lớp và dùng gần hết các quy ước kỹ thuật: phiên, quyền theo vai trò và theo trạng thái tài khoản, máy trạng thái, khóa và số phiên bản khi hai BQL cùng duyệt, kiểm tra dữ liệu hai phía, tải ảnh riêng tư, định tuyến có quay lại sau đăng nhập, gọi API JSON không tải lại trang. Quy ước nào sai sẽ lộ ra khi sửa còn rẻ.

**Phạm vi**, theo [SRS mục 7.1](srs.md#auth) và [7.2](srs.md#artisans):

- Khách mua đăng ký và đăng nhập được ngay.
- Hộ đăng ký nhà vườn kèm một đến năm ảnh minh chứng; tài khoản ở Chờ duyệt.
- Đăng nhập, đăng xuất, phiên hết hạn; mở URL cần đăng nhập thì được đưa tới trang đăng nhập rồi quay lại.
- Nhà vườn chưa được duyệt thấy trạng thái hồ sơ, lý do từ chối, sửa phần đăng ký và nộp lại; mọi chức năng nhà vườn khác bị từ chối.
- BQL, tạo từ dữ liệu khởi tạo, xem danh sách chờ duyệt, xem hồ sơ và minh chứng, duyệt hoặc từ chối kèm lý do, tạm khóa và mở khóa.
- Một trang tổng quan chỉ dành cho nhà vườn Hoạt động, để kiểm chứng quyền thay đổi ngay sau khi duyệt.

**Chưa làm ở bước này**: phần công khai của hồ sơ, bản đồ, sản phẩm; đổi mật khẩu, chặn đăng nhập sai nhiều lần, BQL tạo trực tiếp tài khoản (các mục Nên); thông báo.

**Cách kiểm chứng.** Cả ba phần dưới đây phải có trước khi coi luồng là xong.

1. *Kiểm thử tích hợp tự động*, gọi HTTP vào API chạy trên PostgreSQL thật:

   | Tiêu chí trong SRS | Điều kiểm thử phải chứng minh |
   | --- | --- |
   | NT-SEC-01-1, NT-SEC-01-2 | Đăng ký rồi đăng nhập được; email trùng khác kiểu chữ bị từ chối tại trường email; CSDL không có mật khẩu dạng rõ, hai tài khoản cùng mật khẩu có giá trị lưu khác nhau; không phản hồi nào chứa mật khẩu hay giá trị băm |
   | NT-SEC-01-3, NT-SEC-01-5 | Chưa đăng nhập gọi thao tác ghi nhận 401; khách mua và nhà vườn gọi thao tác duyệt nhận 403; dữ liệu không đổi |
   | NT-SEC-01-7, NT-SEC-01-8 | Cookie cũ bị từ chối sau khi đăng xuất; tài khoản bị tạm khóa nhận 401 ở yêu cầu kế tiếp và không đăng nhập lại được |
   | NT-SEC-01-10, NT-ADM-01-1, NT-ADM-01-2 | Nhà vườn Chờ duyệt và Bị từ chối bị 403 ở trang tổng quan nhà vườn nhưng sửa được phần đăng ký; sau khi duyệt, cùng phiên đó vào được trang tổng quan |
   | NT-ADM-01-3, NT-ADM-01-4 | Từ chối thiếu lý do nhận 422; có lý do thì hộ thấy đúng lý do, nộp lại và hồ sơ quay về danh sách chờ |
   | NT-ADM-01-5, QT-HS-04 | Hai yêu cầu duyệt và từ chối gửi song song cho cùng một hồ sơ: đúng một yêu cầu thành công, yêu cầu kia nhận 409. Quyết định dựa trên bản hồ sơ cũ sau khi hộ vừa sửa nhận 409 |
   | NT-ART-01-5 | Ảnh minh chứng không đọc được khi chưa đăng nhập, bằng tài khoản khách mua hay nhà vườn khác; BQL và chính hộ đọc được |
   | QT-ANH-02 | Tệp không phải ảnh được đổi đuôi thành `.jpg` bị từ chối khi đăng ký và không tạo tài khoản |
   | KT-03 | Yêu cầu ghi thiếu header chống giả mạo bị từ chối |

2. *Thao tác tay trên trình duyệt*, theo phần lõi của KB-05: hộ đăng ký kèm ảnh; đăng nhập và thấy “Chờ duyệt”; BQL từ chối kèm lý do; hộ thấy lý do, sửa, nộp lại; BQL duyệt; hộ vào được trang tổng quan nhà vườn. Trong lúc làm, quan sát thêm:

   - Công cụ mạng của trình duyệt cho thấy yêu cầu tới API, phản hồi JSON và không có lần tải lại tài liệu trang (NT-TEC-01-1).
   - Nhập sai từng trường thì lỗi hiện tại trường đó; dữ liệu đã nhập được giữ (NT-TEC-03-1).
   - Dán URL trang quản lý khi chưa đăng nhập thì tới trang đăng nhập và quay lại đúng trang sau khi đăng nhập (NT-SEC-01-9); URL sai hiện trang “không tìm thấy” trong giao diện chung (NT-TEC-04-4).
   - Tải lại trang ở từng bước vẫn thấy cùng dữ liệu (QT-CH-03); các màn hình dùng được ở chiều rộng 360 px.

3. *Tài liệu*: [auth](features/auth.md) và [artisans](features/artisans.md) ghi endpoint, dữ liệu và kết quả kiểm tra thật; [coverage](coverage.md) chuyển SEC-01 và ADM-01 sang “Đang làm” kèm đường dẫn kiểm thử.

Một số tiêu chí của SEC-01 chỉ kiểm chứng được khi có tính năng khác: NT-SEC-01-4 và NT-SEC-01-6 cần sản phẩm, chào giá và yêu cầu báo giá; NT-ADM-01-6 cần trang công khai. Không đánh dấu SEC-01 hay ADM-01 là đã kiểm tra sau bước này.

### Việc cần nhớ khi thêm ứng dụng

- Khai báo biến môi trường trong `.env.example` bằng giá trị mẫu; giữ `.env` thật ngoài Git.
- Tài khoản demo dùng dữ liệu giả; không đưa mật khẩu thật của người dùng vào docs.
- Kiểm thử đơn vị nằm cạnh module; vị trí kiểm thử tích hợp và E2E theo [tests/README.md](../tests/README.md).
- Cập nhật docs tính năng về frontend, backend và đường đi của dữ liệu ngay trong cùng tác vụ.
