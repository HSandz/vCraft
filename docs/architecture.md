# Kiến trúc vBloom

## Trạng thái

Ngày 15/11/2026: backend NestJS ESM → PostgreSQL/TypeORM có nghiệp vụ và kiểm thử tích hợp. Frontend React/Vite đã có nền xác thực và triển lãm công khai; màn hình quản lý/báo giá/đơn hàng chờ duyệt nhận diện. Các quy ước cho phần chưa có UI vẫn là thiết kế, không phải bằng chứng nghiệm thu. Lệnh và kết quả kiểm tra ở [hướng dẫn phát triển](development.md).

Stack giữ nguyên lựa chọn đã chốt. Phiên bản thực được ghim trong các manifest và lockfile; mục 2.3 phân biệt phiên bản đã dùng với ghi chú tương thích.

## Mục lục

1. [Tổng quan lựa chọn](#tong-quan)
2. [Stack đã chọn](#stack)
3. [Tổ chức repo và phân lớp](#to-chuc)
4. [Quy ước kỹ thuật](#quy-uoc)
5. [Quyết định nghiệp vụ](#nghiep-vu)
6. [Điểm còn cần xác nhận](#can-xac-nhan)
7. [Nhật ký quyết định](#nhat-ky)
8. [Đổi hệ quản trị CSDL](#doi-he-quan-tri-csdl)

<a id="tong-quan"></a>

## 1. Tổng quan lựa chọn

| Chủ đề                         | Trạng thái                       | Lựa chọn                                                                                                                                                                               |
| ------------------------------ | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repo                           | Đã chọn                          | Một repo chung cho nhóm 3 người                                                                                                                                                        |
| Tổ chức code                   | Đã chọn                          | Chia theo tính năng; `apps/web` và `apps/api` tách trách nhiệm                                                                                                                         |
| Nghề/làng nghề                 | Đã xác nhận 14/11/2026           | Làng hoa Tây Tựu (Hà Nội); đặc tả nghiệp vụ tại [SRS](srs.md)                                                                                                                          |
| Ngôn ngữ, runtime, quản lý gói | Đã chọn 14/11/2026               | TypeScript, Node.js LTS, npm workspaces                                                                                                                                                |
| Frontend                       | Đã chọn 14/11/2026               | React SPA dựng bằng Vite, React Router, CSS tự viết; Recharts cho biểu đồ Ban quản lý                                                                                                  |
| Backend                        | Đã chọn 14/11/2026               | NestJS, REST API trả JSON                                                                                                                                                              |
| CSDL và lớp truy cập dữ liệu   | Đã chọn 14/11/2026               | PostgreSQL qua TypeORM (entity, repository, migration)                                                                                                                                 |
| Xác thực và phiên              | Đã chọn 14/11/2026               | Phiên lưu ở máy chủ, cookie HttpOnly; không dùng JWT                                                                                                                                   |
| Ảnh, bản đồ, QR                | Đã chọn 14/11/2026               | sharp ở backend; Leaflet với nền OpenStreetMap; gói `qrcode`                                                                                                                           |
| Kiểm thử                       | Đã chọn 14/11/2026               | Kiểm thử đơn vị và tích hợp trên PostgreSQL thật; Playwright cho E2E ở mức Nên                                                                                                         |
| CI                             | Đã cấu hình cho repo và ứng dụng | Kiểm tra docs, lint, kiểu, unit, tích hợp PostgreSQL, build, nạp dữ liệu demo và Chromium; chưa có kết quả chạy GitHub                                                                 |
| Môi trường triển khai và demo  | Đã chọn                          | Render Web Service và Neon PostgreSQL/Object Storage tại Singapore. Tên miền `vbloom.shop` do Spaceship quản lý. Xem [hướng dẫn triển khai](development.md#triển-khai-render-và-neon). |

<a id="stack"></a>

## 2. Stack đã chọn

### 2.1 Lựa chọn và lý do

Đề cho tự do chọn công nghệ (ORG-02). Stack được chọn để mỗi tiêu chí chấm có chỗ thể hiện rõ trong code, và để khớp cấu trúc `apps/web/src/features` cùng `apps/api/src/modules` đã có.

| Lớp                   | Lựa chọn                                                                                                                                        | Lý do chính                                                                                                                                                                                                                                                                                                                                                                    | Tiêu chí, yêu cầu   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Ngôn ngữ              | TypeScript cho cả hai ứng dụng                                                                                                                  | Một ngôn ngữ cho nhóm 3 người; kiểu dữ liệu giúp giữ hợp đồng API và máy trạng thái nhất quán                                                                                                                                                                                                                                                                                  | G05                 |
| Frontend              | React, dựng bằng Vite, chạy dạng SPA                                                                                                            | Mọi thao tác gọi API JSON bằng `fetch` và chỉ vẽ lại phần giao diện liên quan, đúng điều tiêu chí 4 mô tả                                                                                                                                                                                                                                                                      | G04, TEC-01         |
| Định tuyến frontend   | React Router, chế độ Data                                                                                                                       | URL riêng cho từng màn hình, bộ lọc nằm trong URL, trang “không tìm thấy” trong giao diện chung                                                                                                                                                                                                                                                                                | G08, TEC-04         |
| Dữ liệu phía frontend | TanStack Query bọc quanh một lớp `fetch` dùng chung                                                                                             | Bốn trạng thái tải, rỗng, lỗi, thành công (QT-CH-05) và việc làm mới sau lệnh ghi có một cách làm thống nhất, không tự viết lại ở từng màn hình                                                                                                                                                                                                                                | G02, G04            |
| CSS                   | CSS tự viết: biến CSS cho bộ nhận diện, CSS Modules theo thành phần; thư viện ngoài được phép khi giải quyết nhu cầu cụ thể (biểu đồ: Recharts) | Bộ nhận diện vẫn do nhóm thiết kế; đề khuyến nghị CSS tự làm nhưng không cấm thư viện                                                                                                                                                                                                                                                                                          | G03, UI-02          |
| Backend               | NestJS trên nền Express                                                                                                                         | Module theo tính năng khớp `src/modules/`; controller, service, repository tách sẵn; guard cho quyền, pipe cho kiểm tra dữ liệu, filter cho định dạng lỗi                                                                                                                                                                                                                      | G05, G06, G07       |
| Truy cập dữ liệu      | TypeORM, kiểu Data Mapper với repository                                                                                                        | Thực thể là lớp, thao tác qua repository; đổi hệ quản trị cần thêm cài đặt lớp cách ly và chuyển schema (mục 8) chứ không phải sửa service; có sẵn khóa bi quan và khóa lạc quan cần cho QUO-03 mà không phải viết SQL thô                                                                                                                                                     | G09, TEC-05, QUO-03 |
| CSDL                  | PostgreSQL                                                                                                                                      | Giao dịch và khóa dòng đáng tin cậy cho luồng báo giá; chạy bằng Docker khi phát triển                                                                                                                                                                                                                                                                                         | QUO-03              |
| Xác thực              | Phiên ở máy chủ, mật khẩu băm bằng argon2id                                                                                                     | SRS yêu cầu hủy phiên ngay khi đăng xuất, tạm khóa, đổi mật khẩu (QT-TK-04), điều mà token tự chứa không làm được nếu thiếu danh sách thu hồi                                                                                                                                                                                                                                  | G07, SEC-01         |
| Email                 | `nodemailer` 10.6.1 (SMTP), chỉ cho thư đặt lại mật khẩu; Mailpit làm máy chủ SMTP cục bộ ở phát triển và E2E                                   | QT-TK-08 cần gửi thư an ninh của tài khoản. `nodemailer` là thư viện gửi thư SMTP tiêu chuẩn của Node, không phụ thuộc dịch vụ nào; bộ gửi được tiêm qua token `MAIL_TRANSPORT` nên kiểm thử thay bằng bộ ghi trong bộ nhớ. Mailpit (image ghim digest trong `compose.yaml`) nhận thư thật qua SMTP và có API HTTP để E2E đọc liên kết. Khi chưa đặt `SMTP_HOST` tính năng tắt | SEC-01              |
| Ảnh                   | Nhận tệp bằng cơ chế multipart của NestJS, xử lý bằng sharp                                                                                     | Giải mã để xác nhận tệp đúng là ảnh, xoay đúng chiều, bỏ metadata, sinh bản thu nhỏ ở backend                                                                                                                                                                                                                                                                                  | MED-01              |
| Bản đồ                | Leaflet dùng trực tiếp, nền OpenStreetMap                                                                                                       | Đề nêu đích danh Leaflet; không cần khóa API; chỉ hai màn hình dùng nên không thêm lớp bọc cho React                                                                                                                                                                                                                                                                           | MAP-01              |
| QR                    | Gói `qrcode`, sinh ở backend theo yêu cầu                                                                                                       | QR là hàm của địa chỉ trang truy xuất nên không cần lưu ảnh; tem in là một trang in bằng CSS                                                                                                                                                                                                                                                                                   | TRC-02              |
| Kiểm thử              | Kiểm thử đơn vị cạnh module; kiểm thử tích hợp gọi HTTP vào API với PostgreSQL thật; Playwright cho kịch bản trình duyệt                        | Quyền, trạng thái và đồng thời chỉ kiểm chứng được trên CSDL thật                                                                                                                                                                                                                                                                                                              | QUO-03, SEC-01      |
| Chất lượng mã         | ESLint, Prettier                                                                                                                                | NT-TEC-02-3                                                                                                                                                                                                                                                                                                                                                                    | G05                 |

### 2.2 Phương án đã cân nhắc

| Phương án                     | Vì sao không chọn                                                                                                                                                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Framework fullstack (Next.js) | Gộp hai ứng dụng và đưa việc lấy dữ liệu về phía máy chủ, làm mờ bằng chứng “fetch, API JSON, cập nhật DOM” của tiêu chí 4 và ranh giới giao diện với nghiệp vụ của tiêu chí 5. Repo đã tách sẵn `apps/web` và `apps/api` |
| Express không kèm framework   | Nhóm phải tự dựng cách tổ chức module, kiểm tra dữ liệu và phân quyền; ba người dễ làm ba kiểu                                                                                                                            |
| Prisma                        | Mô hình khai báo bằng ngôn ngữ riêng và client sinh mã, không biểu diễn thực thể bằng lớp như tiêu chí 9 mô tả; TypeORM khớp trực tiếp hơn và có sẵn hai kiểu khóa                                                        |
| JWT không trạng thái          | Không thu hồi được ngay khi đăng xuất hoặc tạm khóa (NT-SEC-01-7, NT-SEC-01-8)                                                                                                                                            |
| SQLite                        | Bảng chế độ khóa trong tài liệu TypeORM không liệt kê SQLite cho khóa bi quan, và SQLite chỉ cho một phiên ghi tại một thời điểm, nên không chứng minh được QUO-03                                                        |
| MySQL làm CSDL chính          | Đáp ứng được. Giữ làm hệ quản trị thứ hai để chứng minh độc lập CSDL (NT-TEC-05-3) nếu còn thời gian                                                                                                                      |
| Laravel hoặc Spring Boot      | Đáp ứng được các tiêu chí, nhưng tách ngôn ngữ giữa frontend và backend. Chỉ nên đổi nếu nhóm thạo hơn hẳn; xem [mục 6](#can-xac-nhan)                                                                                    |
| Bộ giao diện dựng sẵn (cả bộ) | Không dùng cho toàn giao diện vì sẽ thay bộ nhận diện; được phép thêm thư viện hoặc thành phần lẻ khi có lý do ghi ở nhật ký quyết định                                                                                   |

### 2.3 Phiên bản ghim và tương thích đã kiểm tra

Phiên bản trong [manifest gốc](../package.json), [web](../apps/web/package.json), [API](../apps/api/package.json) và [lockfile](../package-lock.json) được cài thực tế ngày 14/11/2026:

| Thành phần                  | Phiên bản                                                                        |
| --------------------------- | -------------------------------------------------------------------------------- |
| Node.js / npm               | 26.13.1 LTS / 11.20.0                                                            |
| TypeScript                  | 6.0.3 dùng chung, tương thích `typescript-eslint` (<6.1); chưa dùng TypeScript 7 |
| NestJS / adapter TypeORM    | 12.5.0 / 12.0.3                                                                  |
| TypeORM / PostgreSQL        | 1.1.3 / 18.7 (image ghim digest)                                                 |
| React / React Router / Vite | 19.3.1 / 8.5.1 / 8.3.8                                                           |
| TanStack Query / Leaflet    | 5.107.1 / 1.9.4                                                                  |
| sharp / qrcode / argon2     | 0.35.5 / 1.5.4 / 0.45.2                                                          |
| Vitest / Playwright         | 5.1.0 / 1.65.1                                                                   |
| Sonner / YARL (20/12/2026)  | 2.0.8 / 3.33.2, thông báo nổi và xem ảnh lớn (nhật ký 20/12 ở mục 7)             |
| `new-vn-provinces` (27/12/2026) | 3.0.4 (MIT, ~536 KB unpacked), dữ liệu hành chính 2 cấp Việt Nam (34 tỉnh/thành, 3.321 phường/xã), tải lười phía web |

NestJS và TypeORM chạy ESM, biên dịch bằng `tsc` với `NodeNext`, decorator và `emitDecoratorMetadata`. Test API chạy trên JavaScript đã biên dịch để giữ metadata đúng như runtime; không dùng bộ biến đổi TypeScript làm mất metadata. TypeORM CLI cũng dùng DataSource đã biên dịch; chưa cần `ts-node` hay Nest CLI để phát triển.

Đã kiểm tra kết nối PostgreSQL, repository, migration chạy lại/hoàn tác và rollback giao dịch. Cú pháp `pessimistic_write` đã đối chiếu [tài liệu TypeORM 1.1.1](https://github.com/typeorm/typeorm/blob/1.1.1/docs/docs/query-builder/1-select-query-builder.md); **chưa kiểm chứng khóa, cột phiên bản hay cạnh tranh nghiệp vụ bằng test** vì chưa có báo giá/hồ sơ. Không lấy kiểm tra môi trường làm bằng chứng QUO-03.

Node 25 có sẵn trên máy không được dùng cho workspace. Node 26 được cài riêng trong thư mục người dùng, không thay cấu hình shell toàn cục. Các thành viên khác dùng dòng Node ghi ở `.nvmrc` và `npm ci` để tái hiện.

<a id="to-chuc"></a>

## 3. Tổ chức repo và phân lớp

Repo là một npm workspace với hai ứng dụng. Chưa có gói dùng chung giữa web và API; chỉ thêm khi việc lặp lại gây lỗi thật.

| Vị trí                             | Trách nhiệm                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `apps/web/src/features/<feature>/` | Trang, thành phần giao diện, lời gọi API và kiểm tra form của một tính năng      |
| `apps/web/src/` phần dùng chung    | Lớp `fetch` dùng chung, định tuyến, bố cục, biến CSS của bộ nhận diện            |
| `apps/api/src/modules/<feature>/`  | Controller, service, quy tắc nghiệp vụ, entity và repository của một tính năng   |
| `apps/api` phần dùng chung         | Guard xác thực và phân quyền, định dạng lỗi, cấu hình, kết nối CSDL, lưu trữ ảnh |
| `tests/e2e/`                       | Kịch bản trình duyệt chạy qua cả web và API                                      |

Trong một module backend, yêu cầu đi qua bốn lớp, mỗi lớp một trách nhiệm:

| Lớp                  | Làm gì                                                                        | Không làm gì                      |
| -------------------- | ----------------------------------------------------------------------------- | --------------------------------- |
| Controller           | Nhận HTTP, kiểm tra hình dạng dữ liệu vào, gọi service, trả JSON              | Không chứa quy tắc nghiệp vụ      |
| Service              | Một ca sử dụng: mở giao dịch, kiểm tra chủ sở hữu, gọi quy tắc, ghi dữ liệu   | Không biết về HTTP                |
| Quy tắc nghiệp vụ    | Bảng chuyển trạng thái, điều kiện, tính toán theo thời gian; hàm và lớp thuần | Không phụ thuộc framework hay ORM |
| Entity và repository | Ánh xạ đối tượng với bảng, truy vấn                                           | Không quyết định nghiệp vụ        |

Service không phình thành một tệp khổng lồ: mỗi module lớn tách service theo ca sử dụng (ví dụ `quotations`: soạn/gửi, vòng đời, chào giá, truy vấn; `orders`: chốt đơn, tiến độ phần việc, hủy, truy vấn, việc cần làm; `artisans`: đăng ký, hồ sơ, chứng nhận, nhân viên, công khai, kiểm duyệt; `catalog`: phân loại, công khai, trang chủ, sản phẩm của vườn, biến thể). Mỗi module giữ một service cửa vào mỏng (`QuotationsService`, `OrdersService`, `ArtisansService`, `CatalogService`) chỉ chuyển lời gọi, để controller, module khác và seed giữ nguyên chữ ký; quy tắc dùng chung nằm ở hàm thuần trong tệp riêng (`request-guards.ts`, `request-views.ts`, `allocation-lock.ts`, `artisan-guards.ts`, `catalog-queries.ts`). Các service của bốn module này đều dưới 470 dòng trừ `reallocations.service.ts` (một ca sử dụng lớn, khoảng 880 dòng); các module `payments`, `retail`, `tourism`, `analytics` vẫn có service lớn chưa tách.

Frontend hiển thị, nhận thao tác và báo lỗi; backend là nơi quyết định quyền, trạng thái và dữ liệu hợp lệ. CSDL là nguồn trạng thái đáng tin cậy; client không tự quyết định trạng thái nghiệp vụ.

Frontend cũng tách lớp theo thư mục của từng tính năng (tiêu chí G05):

| Lớp frontend     | Nơi đặt                                                                                                                                                                                                                    | Quy tắc                                                                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Truy cập dữ liệu | `features/<feature>/api.ts` (hoặc `manage-api.ts` cho phần quản lý của nhà vườn)                                                                                                                                           | Chỉ nơi này gọi `apiFetch`/`apiUpload` của [lib/api.ts](../apps/web/src/lib/api.ts): hàm có kiểu cho từng URL, phương thức và thân yêu cầu, cùng `queryOptions` dùng chung. Hàm không import thành phần giao diện                            |
| Giao diện        | `*.tsx` trong cùng thư mục                                                                                                                                                                                                 | Chỉ gọi hàm của `api.ts` qua TanStack Query hoặc `useWrite`; không có `fetch`/`apiFetch` trong `.tsx`. Khóa query và việc làm mới sau khi ghi do component quyết định, nên không đổi khi chuyển hàm sang `api.ts`                            |
| Lỗi theo trường  | [lib/field-errors.ts](../apps/web/src/lib/field-errors.ts), [lib/use-field-errors.ts](../apps/web/src/lib/use-field-errors.ts), `useWrite`/`Control` ở [workspace/forms.tsx](../apps/web/src/features/workspace/forms.tsx) | Lỗi 422 `{ fields }` của API luôn đi qua cùng một hàm chuẩn hóa (khóa lồng `lines.0.quantity`, đổi tên về tên ô trên form), hiện cạnh ô nhập với `aria-invalid` và `aria-describedby`; trường không có ô nào hiển thị được dồn vào lỗi chung |

Quy tắc kiểm tra: `grep -rln "apiFetch\|apiUpload" apps/web/src --include=*.tsx` không còn tệp nào: các lời gọi của thanh toán, bán lẻ và tham quan nằm ở [payments/api.ts](../apps/web/src/features/payments/api.ts), [retail/api.ts](../apps/web/src/features/retail/api.ts) và [tourism/api.ts](../apps/web/src/features/tourism/api.ts); ảnh minh chứng dùng `uploadEvidence` của [workspace/api.ts](../apps/web/src/features/workspace/api.ts).

Tên tính năng dùng thống nhất trong code và docs:

| Tên            | Phạm vi                                              |
| -------------- | ---------------------------------------------------- |
| `auth`         | Tài khoản, phiên, phân quyền                         |
| `artisans`     | Hồ sơ nhà vườn, kiểm duyệt hộ                        |
| `catalog`      | Danh mục, sản phẩm, ảnh                              |
| `traceability` | Lô, nhật ký, QR và trang truy xuất theo lô           |
| `quotations`   | Yêu cầu báo giá, chào giá, chấp nhận                 |
| `orders`       | Phương án cung ứng, phần phân bổ, tiến độ, giao hàng |
| `village-map`  | Tọa độ, ghim, thông tin tham quan                    |
| `community`    | Tin tức cộng đồng                                    |

Mẫu thiết kế sẽ thực sự có trong code, để giải thích ở tiêu chí 5: tiêm phụ thuộc theo module; Repository và Data Mapper cho dữ liệu; máy trạng thái dạng bảng chuyển tiếp; guard và policy cho quyền; giao diện trừu tượng cho nơi lưu ảnh và đồng hồ hệ thống, để thay được khi kiểm thử. Không thêm lớp chỉ để đủ tên mẫu.

<a id="quy-uoc"></a>

## 4. Quy ước kỹ thuật

Đây là thiết kế đã chốt và **đã được triển khai** ở KT-01…KT-13; mỗi trang tính năng ghi endpoint, schema và cách kiểm tra thực tế. Các điều chỉnh khi triển khai (không đổi stack) được ghi ở [nhật ký quyết định](#nhat-ky): đường dẫn ảnh, CSS Modules, CSP và nguồn dữ liệu demo. [Phase 0](#nền-tảng-thương-mại-phase-0) bổ sung khóa ngoại cho các bảng lõi.

### KT-01. Một địa chỉ gốc, hai ứng dụng

API nằm dưới tiền tố `/api`, kể cả ảnh. Khi phát triển, máy chủ dev của Vite chuyển tiếp `/api` sang API. Khi triển khai, API phục vụ luôn bản build của web và trả trang gốc của SPA cho mọi đường dẫn không thuộc API; đây cũng là phần viết lại URL của TEC-04. Trình duyệt chỉ thấy một địa chỉ gốc nên không bật CORS.

### KT-02. Hợp đồng API

- Dữ liệu vào và ra là JSON; riêng tải ảnh dùng multipart. Tên trường bằng tiếng Anh kiểu camelCase.
- Thời điểm theo ISO 8601 ở UTC; ngày lịch dạng `YYYY-MM-DD`; tiền là số nguyên đồng.
- Client gửi **lệnh** (gửi, chấp nhận, hủy…), không gửi trạng thái đích (QT-CH-04).
- Danh sách có phân trang và trả tổng số mục.
- Lỗi có một hình dạng duy nhất gồm mã lỗi ổn định, thông báo tiếng Việt, lỗi theo từng trường nếu có và dữ liệu hiện tại khi xung đột. Năm loại lỗi của QT-CH-02 ứng với mã HTTP:

| Loại lỗi                                                              | Mã HTTP |
| --------------------------------------------------------------------- | ------- |
| Chưa đăng nhập hoặc phiên hết hạn                                     | 401     |
| Không đủ quyền, sai vai trò, sai chủ sở hữu, tài khoản chưa Hoạt động | 403     |
| Không tìm thấy, hoặc nội dung không công khai                         | 404     |
| Dữ liệu không hợp lệ, kèm lỗi theo trường                             | 422     |
| Xung đột trạng thái hoặc phiên bản, kèm dữ liệu mới nhất              | 409     |

### KT-03. Phiên và mật khẩu

- Đăng nhập tạo một mã phiên ngẫu nhiên, gửi cho trình duyệt trong cookie HttpOnly, SameSite=Lax, thêm Secure khi chạy HTTPS. CSDL chỉ lưu giá trị băm của mã phiên.
- Phiên hết hạn sau 24 giờ không hoạt động và tối đa 30 ngày kể từ lúc cấp (`sessions.createdAt`, kiểm trong `AuthGuard.attachUser`; việc dọn nền xóa phiên quá hạn). Đăng xuất xóa phiên. Tạm khóa xóa mọi phiên của tài khoản. Đổi mật khẩu xóa mọi phiên khác và cấp phiên mới cho thiết bị đang dùng.
- Mỗi yêu cầu nạp lại phiên và tài khoản từ CSDL, nên trạng thái tài khoản luôn là trạng thái hiện tại (QT-TK-10).
- Chống giả mạo yêu cầu: cookie SameSite=Lax, không bật CORS, và mọi yêu cầu ghi phải mang một header tùy biến do lớp `fetch` dùng chung gắn vào.
- Đăng nhập sai bị giới hạn theo (tài khoản, IP) và theo tài khoản, đổi mật khẩu 10 lần/15 phút/tài khoản; đặt lại mật khẩu tạm của BQL bắt buộc xác thực hai bước như tạo tài khoản nội bộ.
- Mật khẩu băm bằng argon2id. Tài khoản BQL được tạo bằng lệnh khởi tạo dữ liệu, đọc thông tin từ biến môi trường.

### KT-04. Phân quyền

Thứ tự kiểm tra theo QT-CH-01: phiên, trạng thái tài khoản, vai trò, chủ sở hữu, trạng thái đối tượng, dữ liệu.

- Mặc định mọi endpoint yêu cầu đăng nhập; endpoint công khai phải được đánh dấu tường minh.
- Endpoint của nhà vườn mặc định yêu cầu nhà vườn Hoạt động (decorator `@FarmAccess`, xem mục 7 “Tài khoản thành viên chung”). Chỉ nhóm endpoint về phần đăng ký của hồ sơ được đánh dấu cho phép Chờ duyệt và Bị từ chối, theo bảng quyền ở [SRS mục 7.1](srs.md#auth).
- Vai trò và trạng thái tài khoản kiểm tra ở guard. Chủ sở hữu và trạng thái đối tượng kiểm tra trong service, vì cần đọc dữ liệu.

### KT-05. Kiểm tra dữ liệu

Backend khai báo dữ liệu vào bằng lớp DTO và kiểm tra ở một pipe toàn cục, từ chối trường lạ; lỗi trả về theo từng trường. Frontend sẽ cần hàm kiểm tra riêng cho từng form để báo lỗi sớm, và luôn hiển thị được lỗi theo trường do backend trả về. Backend là nơi quyết định.

### KT-06. Máy trạng thái

Mỗi đối tượng có trạng thái (hồ sơ nhà vườn, lô, yêu cầu báo giá, chào giá, phương án, phần phân bổ, tin) có một bảng chuyển tiếp khai báo ở lớp quy tắc nghiệp vụ: trạng thái nguồn, lệnh, vai trò, điều kiện, trạng thái đích. Service chỉ đổi trạng thái qua bảng này. Bảng trong code phải khớp bảng CT-… và các bảng trạng thái của SRS.

### KT-07. Kiểm soát đồng thời

Đáp ứng QUO-03 và các tình huống TC-01 đến TC-10 của SRS.

1. **Một lệnh ghi là một giao dịch.** Mọi hệ quả cùng được ghi hoặc cùng không (QT-DT-01).
2. **Khóa bản ghi gốc.** Yêu cầu báo giá là gốc của cụm gồm lời mời, chào giá, phương án, đơn hàng và phần phân bổ. Mọi lệnh ghi vào cụm trước hết khóa ghi dòng yêu cầu đó bằng khóa bi quan của ORM, rồi mới đọc lại trạng thái và kiểm tra điều kiện (QT-DT-02). Hai lệnh trên cùng một yêu cầu chạy lần lượt; yêu cầu khác không bị chặn. Vì luôn khóa gốc trước nên không có khóa chéo.
3. **Số phiên bản.** Chào giá, phương án và hồ sơ đăng ký có số phiên bản tăng mỗi lần sửa. Lệnh dựa trên dữ liệu người dùng đã xem (chấp nhận một chào giá hay phương án, sửa chào giá, duyệt hồ sơ) gửi kèm phiên bản đã thấy; lệch thì trả 409 kèm dữ liệu mới (QT-DT-03).
4. **Ràng buộc duy nhất** ở CSDL làm chốt chặn cuối: một chào giá cho mỗi cặp yêu cầu và nhà vườn; một đơn hàng cho mỗi yêu cầu.
5. **Lệnh lặp.** Khi trạng thái đã đổi, lệnh đến sau nhận 409 kèm trạng thái hiện tại và không tạo hệ quả lần hai (QT-DT-04).

Duyệt hồ sơ nhà vườn dùng cùng cách: khóa dòng hồ sơ và so phiên bản (QT-HS-04). Vì không dựa vào tính năng riêng của một hệ quản trị, ràng buộc kiểu “tối đa một phương án đang chờ khách duyệt” được bảo đảm bằng khóa bản ghi gốc và kiểm tra trong giao dịch.

Kiểm thử đồng thời gửi hai yêu cầu HTTP song song vào API chạy trên PostgreSQL thật, rồi kiểm tra các bất biến của QT-DT-06.

### KT-08. Trạng thái phụ thuộc thời gian

Những thứ suy ra được từ đồng hồ thì không lưu: giai đoạn nhận chào giá, chào giá hết hiệu lực, nhãn Trễ hạn, trạng thái tham quan của vườn. Chúng được tính bằng hàm thuần từ các mốc thời gian đã lưu và thời điểm hiện tại; đồng hồ được tiêm vào để kiểm thử đặt được thời gian.

Worker đánh giá chuyển tiếp đã đến hạn dưới khóa yêu cầu gốc. Danh sách và chi tiết đọc trạng thái đã ghi. Lệnh ghi tiếp tục kiểm hạn dưới khóa để bảo đảm đúng tại thời điểm thao tác.

### KT-09. Ngày giờ

Thời điểm lưu ở UTC; ngày lịch lưu bằng kiểu ngày. “Ngày hiện tại” và “hết ngày” được tính theo múi giờ Việt Nam ở lớp quy tắc nghiệp vụ, theo quy ước tại mục 1.4 của SRS. Tiến trình API và kết nối CSDL chạy ở UTC.

### KT-10. Ảnh

Tệp tải lên đi qua các bước: kiểm tra kích thước; giải mã bằng sharp để xác nhận đúng là ảnh JPEG, PNG hoặc WebP; xoay theo hướng chụp và bỏ metadata, gồm vị trí chụp; sinh bản thu nhỏ 480 px và bản chi tiết 1.600 px dạng WebP; lưu qua giao diện lưu trữ. Bản đầu lưu trên đĩa, trong thư mục `uploads/` đã nằm ngoài Git. Không giữ tệp gốc. Tên tệp do hệ thống sinh.

Ảnh được phục vụ qua `GET /api/media/:id/thumb|large` (không phải thư mục tĩnh, xem nhật ký quyết định): ảnh công khai có `Cache-Control: public, immutable`; ảnh riêng tư như minh chứng đăng ký chỉ đọc được khi người gọi là BQL hoặc chủ hồ sơ, người khác nhận 404 để không lộ sự tồn tại. Mỗi loại đối tượng sở hữu ảnh đăng ký một chính sách (`MediaOwnerPolicy`) về quyền, số ảnh tối đa và việc cần làm sau khi đổi.

### KT-11. URL

Đường dẫn màn hình dùng tiếng Việt không dấu theo QT-URL-02; đường dẫn API dùng tiếng Anh theo tên tính năng. Định danh trong URL của nhà vườn, sản phẩm và tin được sinh một lần và không đổi khi đổi tên. Trang truy xuất dùng mã lô. QR mã hóa địa chỉ tuyệt đối, ghép từ địa chỉ gốc công khai trong cấu hình và đường dẫn trang truy xuất.

### KT-12. Độc lập CSDL

Mục tiêu: nghiệp vụ nói chuyện với CSDL qua đối tượng (entity, repository, query builder) và qua một lớp cách ly nhỏ ([database/dialect](../apps/api/src/database/dialect/)) cho mọi chi tiết riêng của hệ quản trị. Giá trị liệt kê lưu dạng chuỗi; schema chỉ thay đổi qua migration, không dùng chế độ tự đồng bộ.

**Hiện trạng (19/12/2026):** mọi bảng có entity khớp migration (70/70, kiểm tra tự động); SQL thô chỉ còn ở migration, seed và lớp cách ly, và [no-raw-sql.spec.ts](../apps/api/src/database/dialect/no-raw-sql.spec.ts) chặn việc đưa trở lại vào service. Schema (kiểu cột `timestamptz`/`jsonb`/`uuid`, chỉ mục từng phần, cột sinh, trigger) vẫn là của PostgreSQL và **chưa chạy thử trên hệ quản trị thứ hai nào**; chi tiết, danh sách phần còn gắn PostgreSQL và các bước chuyển ở [mục 8](#doi-he-quan-tri-csdl).

### KT-13. Cấu hình

Cấu hình đọc từ biến môi trường, có `.env.example` với giá trị mẫu: kết nối CSDL, địa chỉ gốc công khai, thư mục ảnh, tài khoản BQL khởi tạo. Không có bí mật thật trong repo.

<a id="nghiep-vu"></a>

## 5. Quyết định nghiệp vụ

Phương án cho từng điểm đề chưa quy định, cùng trạng thái đã chốt, giả định nghiệp vụ hay cần xác nhận, nằm ở [mục 12 của SRS](srs.md#quyet-dinh) (QĐ-01 đến QĐ-24). Trang này không lặp lại nội dung, chỉ nêu những quyết định định hình mô hình dữ liệu:

| Chủ đề                | Quyết định                                                                                                                                                               | Mã                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Truy xuất             | Lô là đơn vị nhật ký và QR theo Đề §4.1; một sản phẩm nhiều lô, mỗi lô một sản phẩm; lô, đơn hàng và phần phân bổ là ba khái niệm khác nhau                              | QĐ-05               |
| Chia đơn              | Khách nhờ điều phối, BQL lập phương án từ các chào giá, khách chấp nhận phương án; một đơn có nhiều phần phân bổ                                                         | QĐ-01, QĐ-20        |
| Trạng thái luồng      | Yêu cầu báo giá và đơn hàng dùng chung một trạng thái, lưu ở yêu cầu; sau khi chấp nhận, trạng thái được tổng hợp từ các phần phân bổ                                    | QĐ-03, QĐ-21        |
| Hộ phù hợp            | Nhà vườn Hoạt động, hồ sơ công khai, có sản phẩm đang hiển thị cùng phân loại; danh sách nhận chốt khi gửi                                                               | QĐ-02               |
| Tài khoản và nhà vườn | Một tài khoản thành viên chung; nhà vườn là thực thể riêng có trạng thái riêng; hồ sơ gồm phần đăng ký và phần công khai, trước khi được duyệt chỉ sửa được phần đăng ký | QĐ-09, QĐ-10, QĐ-22 |

<a id="can-xac-nhan"></a>

## 6. Điểm còn cần xác nhận

Danh sách đầy đủ và mặc định đang dùng nằm ở cuối [mục 12 của SRS](srs.md#quyet-dinh). Hai điểm liên quan trực tiếp tới kiến trúc:

- **Stack có hợp với nhóm không.** Lựa chọn dựa trên tiêu chí chấm và cấu trúc repo, không dựa trên thông tin về kinh nghiệm của ba thành viên. Từng người phải giải thích được code ở buổi vấn đáp. Nếu nhóm thạo hẳn một stack khác, đổi trước khi scaffold.
- **Môi trường demo.** Bản trực tuyến dùng HTTPS và `PUBLIC_BASE_URL=https://vbloom.shop`. Khi in tem demo, mở đúng địa chỉ công khai để điện thoại quét được. Máy phát triển tiếp tục dùng PostgreSQL trong Docker và thư mục ảnh cục bộ.

<a id="nhat-ky"></a>

## 7. Nhật ký quyết định

Thêm một mục ngắn khi có lựa chọn mới: quyết định, ngày, ai quyết định, lý do, phương án khác và ảnh hưởng. Không ghi suy đoán thành quyết định đã được nhóm xác nhận.

### Chủ đề: làng hoa Tây Tựu (14/11/2026, người giao việc xác nhận)

- **Quyết định**: vBloom được xây dựng cho làng hoa Tây Tựu, phường Tây Tựu, Hà Nội. Người giao việc xác nhận khi yêu cầu viết SRS.
- **Phương án khác**: các nghề ví dụ còn lại trong đề §2. Không có ghi nhận so sánh giữa các phương án.
- **Ảnh hưởng nghiệp vụ**: hộ gia đình/nghệ nhân là _nhà vườn_; xưởng là _vườn hoa_; sản phẩm là _sản phẩm hoa_ bán theo cành, bó, chậu; lô sản phẩm là một _lứa hoa_ từ làm đất đến xuất vườn. Phân loại sản phẩm theo loại hoa; công đoạn nhật ký theo quy trình trồng hoa; giá niêm yết là giá tham khảo vì giá hoa đổi theo ngày.
- **Ảnh hưởng tới code và docs**: tên tính năng giữ nguyên; thuật ngữ hiển thị cho người dùng theo bảng thuật ngữ ở mục 1.5 của [SRS](srs.md). Nhận diện giao diện và dữ liệu demo theo làng hoa.
- **Kiểm tra**: tiêu chí NT-OVR-03-1 trong SRS.

### Tên sản phẩm: vBloom (14/11/2026, người giao việc yêu cầu)

- **Quyết định**: tên hiển thị của sản phẩm/cửa hàng là **vBloom**. “vCraft” chỉ còn là tên đề bài gốc (giữ nguyên trong `docs/assignment/`) và trong SRS khi nhắc tới đề.
- **Phạm vi đã đổi**: tiêu đề và văn bản mô tả trong các file Markdown (README, docs, hướng dẫn agent, README từng ứng dụng).
- **Chưa đổi, cố ý**: định danh kỹ thuật như tên package `@vcraft/*`, tên skill `vcraft-*` (script kiểm tra repo dựa vào), database/user `vcraft`, header `X-vCraft-Request`. Tiêu đề trang và chữ trên giao diện (`apps/web/index.html`, `apps/web/src/app.tsx`) cũng còn tên cũ; sẽ đổi khi có tác vụ code, kèm cập nhật docs và test liên quan.

### Stack và quy ước kỹ thuật (14/11/2026, chốt theo ủy quyền của người giao việc)

- **Quyết định**: stack ở [mục 2](#stack) và các quy ước KT-01 đến KT-13 ở [mục 4](#quy-uoc).
- **Ai quyết định**: agent chuẩn bị triển khai, theo yêu cầu chủ động chọn stack của người giao việc. Chưa có ghi nhận ý kiến của hai thành viên còn lại.
- **Lý do và phương án khác**: mục 2.1 và 2.2.
- **Ảnh hưởng**: `apps/web` và `apps/api` giữ nguyên vai trò; lệnh chạy và CI ứng dụng được thêm khi scaffold theo [hướng dẫn phát triển](development.md).
- **Kiểm tra**: NT-ORG-02-1 đạt khi phiên bản ghim và lệnh chạy thật được ghi sau scaffold.

### Các điểm nghiệp vụ của SRS 1.1 (14/11/2026, chốt theo ủy quyền của người giao việc)

- **Quyết định**: trạng thái từng mục QĐ-01 đến QĐ-24 tại [mục 12 của SRS](srs.md#quyet-dinh). Bản 1.1 bổ sung so với 1.0: điều kiện BQL lập phương án (QĐ-20), cách kết thúc đơn khi một hộ không giao được (QĐ-21), quyền của nhà vườn trước khi được duyệt (QĐ-22), quy ước ngày và hạn (QĐ-23), thời điểm hai bên thấy liên hệ của nhau (QĐ-24), và việc yêu cầu với đơn hàng dùng chung một trạng thái luồng.
- **Ai quyết định**: như mục trên. Các dòng “Giả định nghiệp vụ” và “Cần xác nhận” chưa phải quyết định của nhóm.

### Tài khoản thành viên chung, mở nhà vườn như mở shop (12/12/2026, người dùng yêu cầu và chọn các phương án đề xuất)

- **Trạng thái:** đã triển khai trên `main` và [đã kiểm tra cục bộ](development.md#ket-qua-tai-khoan-thanh-vien). Hợp đồng kỹ thuật chi tiết và các đợt thực hiện ở [kế hoạch 003](../plans/003-unified-accounts.md). Đảo QĐ-10, QĐ-22 và QT-TK-01 cũ ([SRS mục 7.1, 12](srs.md#auth)).
- **Quyết định:** mọi người tự đăng ký là một vai trò `member`; BQL và người giao hàng là vai trò nội bộ riêng, không mua hàng. Nhà vườn là thực thể có trạng thái riêng (`pending | rejected | active | suspended`) tách khỏi trạng thái tài khoản (`active | suspended`). Nhân viên vườn là thành viên được chủ thêm bằng email; một tài khoản thuộc tối đa một nhà vườn.
- **Thiết kế:** `accounts.role = 'member' | vai trò nội bộ`; `artisan_profiles.status` giữ trạng thái nhà vườn. Guard nạp `AuthUser.farm` (nhà vườn sở hữu hoặc nhân viên chưa thu hồi, chủ phải `active`) một lần mỗi yêu cầu, nên đổi trạng thái có hiệu lực ngay. Decorator `@FarmAccess({ owner?, statuses? })` dùng ngữ nghĩa **hoặc** với `@Roles` (vai trò nội bộ đi kèm, hoặc thành viên có nhà vườn đúng trạng thái và quyền chủ); lỗi `FARM_REQUIRED`, `FARM_NOT_ACTIVE`, `FORBIDDEN`. Helper `activeFarmSql(farmAlias, ownerAlias)` dùng cho mọi truy vấn công khai và khớp nhà vườn để ẩn nhà vườn khi nhà vườn hoặc tài khoản chủ không Hoạt động. Chống tự giao dịch (QT-TK-11) qua `isOwnFarm` và `assertNotOwnFarm` (403 `OWN_FARM`).
- **Phương án đã loại:** hai loại tài khoản tách biệt khách mua và nhà vườn, mỗi tài khoản một vai trò.

### Môi trường phát triển và dependency (14/11/2026, theo yêu cầu khởi tạo môi trường)

- **Quyết định**: npm workspaces ESM, phiên bản ở mục 2.3; PostgreSQL phát triển có volume và PostgreSQL kiểm thử riêng dùng tmpfs trong Compose, đều chỉ mở cổng loopback. Migration đầu tạo dấu phiên bản schema, không tự đặt bảng nghiệp vụ.
- **Lý do**: kiểm chứng decorator/metadata và TypeORM trên đúng runtime trước khi làm tính năng; kiểm thử rollback/hoàn tác không ảnh hưởng dữ liệu phát triển. Chưa cần môi trường triển khai công khai để làm việc local.
- **Ảnh hưởng**: các lệnh thật và cấu hình CI ở hướng dẫn phát triển; thời điểm dựng khung chưa có nghiệp vụ. Trạng thái hiện tại ở đầu tài liệu và các trang tính năng.

### Triển khai tám tính năng (14/11/2026, theo yêu cầu triển khai toàn bộ SRS)

- **Quyết định**: giữ nguyên stack; backend triển khai các luồng SRS. Frontend đã được reset theo quyết định tiếp theo; các quy ước UI chưa được chứng minh ở phiên bản hiện tại.
- **Điều chỉnh khi triển khai**:
  - _Đường dẫn ảnh_ là `/api/media/<id>/<thumb|large>` thay vì thư mục tĩnh riêng, để ảnh riêng tư dùng cùng cơ chế phiên/quyền và để không cần thêm proxy.
  - _CSS_: giữ lựa chọn CSS tự viết và CSS Modules. Bộ giao diện nghiệp vụ cũ đã reset; frontend hiện chỉ có CSS của khung.
  - _Không khai báo khóa ngoại ở CSDL_: các cột liên kết là cột `uuid` có chỉ mục, toàn vẹn tham chiếu do service và giao dịch giữ; chỉ dùng ràng buộc duy nhất ở nơi bất biến là yêu cầu (email, mã lô, `(requestId, artisanId)`, `orders.requestId`). Đánh đổi: ít mã hơn, nhưng CSDL không tự chặn dòng mồ côi; nên thêm khóa ngoại nếu có thời gian.
  - _Migration_ nghiệp vụ sinh bằng CLI TypeORM nên là SQL PostgreSQL; mã nghiệp vụ không có SQL thô (tìm `query(` chỉ thấy migration). _[Đính chính 19/12/2026: nhận định này sai. Các service có khoảng 400 lời gọi `.query()` với SQL thô riêng của PostgreSQL; xem “Nền tảng độc lập CSDL” ở mục 8 và nhật ký ngày 19/12/2026. Cuối ngày 19/12/2026 các lời gọi này đã chuyển hết khỏi service; hiện trạng ở KT-12 và mục 8.]_
  - _Helmet CSP_ mở thêm `img-src https://tile.openstreetmap.org` cho nền bản đồ.
  - _Mẫu thiết kế thực sự dùng_ (NT-TEC-02-2): Repository/Data Mapper (TypeORM); máy trạng thái dạng bảng chuyển tiếp ([request-rules.ts](../apps/api/src/modules/quotations/request-rules.ts), [batch-rules.ts](../apps/api/src/modules/traceability/batch-rules.ts)); Strategy cho chính sách ảnh (`MediaOwnerPolicy`) và nơi lưu ảnh (`ImageStore`); Observer cho phản ứng khi tạm khóa tài khoản (`AccountEvents`); tiêm phụ thuộc Nest và đồng hồ `Clock` thay được khi kiểm thử; guard/decorator cho quyền.
  - _Dữ liệu demo_ chạy qua các service thật với đồng hồ giả thay vì chèn thẳng bảng, để mọi trạng thái đạt được bằng đúng nghiệp vụ.
- **Chưa làm / còn mở**: HTTPS và nơi triển khai demo (mục 6); khóa ngoại CSDL; điều phối lại sau khi chấp nhận (QĐ-18); gia hạn hạn nhận chào giá (QT-BG-20); email (QĐ-19).

### Rà backend và reset frontend (15/11/2026, theo yêu cầu người giao việc)

- **Phạm vi**: giữ backend nghiệp vụ, đưa `apps/web` về khung ở commit `0ea8b0f`; chưa xây frontend mới. Bỏ E2E gắn với UI đã xóa, giữ smoke test và CI runtime; kiểm tra backend bằng API/PostgreSQL thật.
- **Quyền dữ liệu**: danh sách đơn của nhà vườn chỉ tổng hợp phần của họ và không có `totalValue`; phương án chưa từng gửi (`sentAt` null) luôn kín với khách dù bị thay thế.
- **Đồng thời**: sửa chào giá hiện có/phương án bắt buộc phiên bản; mọi sửa lô/mốc/ảnh mốc cùng khóa dòng lô với đóng/thu hồi. Xử lý ảnh ngoài khóa, kiểm tra lại trạng thái trước ghi để không khóa lâu và không ghi sau khi đóng.
- **Nháp báo giá**: cột nghiệp vụ nullable, DTO nháp chỉ kiểm tra trường được nhập; cập nhật bỏ qua `undefined`, nhận `null` để xóa. Gửi phải kiểm tra đầy đủ trước khi tạo lời mời, CSDL có ràng buộc đủ trường khi đã gửi. Không đổi điều kiện nghiệm thu của SRS.
- **Giới hạn giữ nguyên**: chưa có khóa ngoại CSDL; thay đổi vật lý của tệp ảnh chưa có giao dịch nguyên tử với PostgreSQL. Các luồng UI, tem in và đường dẫn QR cần được frontend mới triển khai/kiểm chứng.

### Recharts cho biểu đồ Ban quản lý (22/12/2026, người dùng phê duyệt)

- **Quyết định:** thêm `recharts` ghim đúng `3.11.3` (giấy phép MIT) vào `apps/web`, dùng qua [thành phần biểu đồ chung](../apps/web/src/features/analytics/charts/revenue-chart.tsx).
- **Lý do:** Bàn điều hành cần cột chồng theo kênh có trục, chú giải theo điểm, điều khiển bằng bàn phím và co giãn theo khung; tự viết SVG phải làm lại toàn bộ phần này.
- **Dung lượng đã đo** (`vite build`): phần biểu đồ nằm trong chunk tải lười riêng 420 kB, khoảng 118 kB gzip, 99 kB Brotli. Gói chính không chứa Recharts; trang công khai, khách mua và nhà vườn không tải chunk này.

## Nhận diện frontend vBloom

Nhận diện **“Tây Tựu sau hoàng hôn”** đã được người dùng duyệt ngày 17/11/2026 theo [brief](frontend-redesign.md). Lát 1 triển khai nền sương `#F4F6F2`, mực `#251E31`, tím đêm `#39285A`, đêm sâu `#221A38`, vàng đèn `#F1CA78`; xanh lá `#2E5B45` chỉ mang nghĩa trạng thái. Token và thang khoảng cách nằm ở [style.css](../apps/web/src/style.css). Các trang chưa tới lượt thiết kế vẫn giữ bố cục cũ trên nền mới.

Cặp phông hiện dùng (TK-61): **Phudu** cho tiêu đề và **Momo Trust Sans** cho phần chữ còn lại, tự host trong [assets/fonts](../apps/web/src/assets/fonts/OFL.txt). Mỗi họ là một phông biến thiên chia hai tệp Latin và dấu tiếng Việt, tổng **93.320 byte** cho bốn tệp; giấy phép OFL đi kèm ([Momo Trust Sans](../apps/web/src/assets/fonts/OFL.txt), [Phudu](../apps/web/src/assets/fonts/Phudu-OFL.txt)). Mọi trang tải trước cả bốn tệp trong [index.html](../apps/web/index.html). Mã CSS không ghi tên phông trực tiếp mà dùng hai biến `--font-heading` và `--font-body` ở [style.css](../apps/web/src/style.css); ngoại lệ duy nhất là logo.

**Logo giữ phông cũ:** “vBloom” dùng Fraunces, “Hoa Tây Tựu” dùng Be Vietnam Pro ([chrome.module.css](../apps/web/src/components/chrome.module.css)). Hai tệp `Logo-Fraunces.woff2` (1.324 byte) và `Logo-BeVietnamPro.woff2` (1.196 byte) chỉ chứa các chữ trong logo, [giấy phép OFL](../apps/web/src/assets/fonts/Logo-OFL.txt) đi kèm. Đổi chữ trong logo thì phải tạo lại hai tệp này.

**Quy tắc tiêu đề ở trang công khai:** h1 và h2 (tên trang, tên mục) dùng Phudu 600; h3, tên trên thẻ (sản phẩm, nhà vườn, lứa, vé trải nghiệm, tin, hàng bản đồ) và tiêu đề khung thao tác (mua lẻ, mua sỉ, tóm tắt giỏ) dùng Momo Trust Sans 600. Phudu chỉ có chữ in hoa, nên giá tiền, số liệu, lời trích và chữ dưới 14 px luôn dùng Momo Trust Sans. Dấu chồng như “Ể” cao hơn chữ thường: tiêu đề Phudu có thể xuống dòng cần `line-height` từ 1,12 trở lên và không giãn chữ âm. Ngoại lệ dùng Phudu ở h3: tên hoa và tên lứa cỡ lớn trên trang chủ, trạng thái trống của trang tin.

[Khung trang](../apps/web/src/components/chrome.tsx) gồm SiteHeader, MobileMenu và SiteFooter. Menu dùng dialog native: nền tối, đóng bằng nút riêng/Escape, focus do trình duyệt quản lý. [Thành phần thiết kế](../apps/web/src/components/design.tsx) chứa Chip, Segmented, Sheet, StatusDot, PriceTag và LotStamp ba cỡ; [Photo](../apps/web/src/components/ui.tsx) giữ thumb mặc định, thêm tỷ lệ/ưu tiên/chú thích. [BrandImage](../apps/web/src/components/brand-image.tsx) đọc tài sản WebP tĩnh qua Vite để có hash/srcset. Nền sáng không có bóng đổ thẻ; bóng chỉ dành cho lớp nổi. Nền ảnh footer có lớp phủ tối bảo đảm chữ đọc được. Menu/sheet có focus rõ, reduced motion tắt hoạt ảnh.

Lát 2 đã thay nguồn tạm của lát 1 bằng bộ ảnh Sunburst mới: 8 cảnh và 11 tĩnh vật. [Công cụ xuất](../scripts/build_brand_images.py) xác minh hash nguồn, xuất WebP theo chiều rộng thật, không kéo lớn; metadata [images.json](../apps/web/src/assets/brand/images.json) giữ ID nguồn và cờ fallback trung thực. Bộ nhận diện/tĩnh vật tách khỏi bộ seed. Ảnh là tài sản thiết kế, không thay dữ liệu API. [Trang chủ](../apps/web/src/features/catalog/home-page.tsx) và [trang lô](../apps/web/src/features/traceability/lot-page.tsx) đã có bố cục lát 3: ảnh đêm toàn khổ, lịch mùa thật, tem lô tròn răng cưa và nhật ký xen ảnh/chữ. Header trang chủ trong suốt; hoạt ảnh đèn chỉ chạy ở hero và tắt với reduced motion. Cần người dùng duyệt checkpoint trước lát 4–7.

### Quyết định TK-01…TK-07 (17/11/2026, người dùng đã duyệt)

| Mã    | Quyết định                                                     | Trạng thái triển khai                                                                       |
| ----- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| TK-01 | Fraunces SOFT 100 tự host Latin/tiếng Việt, ≤ 90 kB            | Đã triển khai ở lát 3; TK-61 thay bằng Phudu                                                |
| TK-02 | Nền đọc sương `#F4F6F2`                                        | Đã dùng token nền                                                                           |
| TK-03 | Xanh lá chỉ dùng cho trạng thái/ngữ nghĩa                      | Đã có token `--leaf`                                                                        |
| TK-04 | Ảnh nhận diện là tài sản web tĩnh                              | Đã có BrandImage và 19 nguồn WebP mới, không fallback                                       |
| TK-05 | Thêm `fieldStatus` và `seasonCalendar` chỉ đọc vào `/api/home` | Đã triển khai chỉ đọc; cùng phạm vi sản phẩm công khai, Clock và kiểm thử biên ngày/khóa hộ |
| TK-06 | Đổi tên sản phẩm/lô demo theo tháng, giữ slug/UUID/mã/QR       | Đã nạp và kiểm giữ toàn bộ 342 mã lô/UUID cũ (thay một phần bởi TK-08)                      |
| TK-07 | Sinh 47 ảnh mới và tạo lại ảnh trượt bằng Sunburst 2.6         | Đã sinh/duyệt đủ 47 ảnh mới; giữ 128 ảnh gốc                                                |

### Quyết định TK-08…TK-12 (17/11/2026, sửa sau checkpoint lát 3)

| Mã    | Quyết định                                                                                                                    | Lý do                                                                                 | Trạng thái triển khai                                                          |
| ----- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| TK-08 | Tên sản phẩm demo không mang tháng; tháng chỉ nằm trong tên lứa (`<tên sản phẩm> lứa tháng <m/yyyy>`); giữ slug/UUID/mã lô/QR | Sản phẩm sống qua nhiều lứa; bỏ lặp đuôi tháng và giữ chữ “cây giống”/“chậu” ở tên lô | Đã triển khai và kiểm thử tích hợp (bước 1)                                    |
| TK-09 | Trải ngày lứa demo quanh hôm nay theo `Clock` bằng băm ổn định của mã lô; lứa đang lớn chỉ có các mốc đã qua                  | Số `fieldStatus` và thước ngày phản ánh dữ liệu sống                                  | Đã triển khai và kiểm thử tích hợp (bước 1)                                    |
| TK-10 | Ba lứa ở “Theo một lứa hoa” lấy từ lô `published` của sản phẩm dạng cắt cành/bó, khác sản phẩm và khác nhà vườn               | Trang chủ kể câu chuyện hoa cắt cành/bó; lô cây giống/chậu vẫn mở bằng mã và QR       | Đã triển khai backend và kiểm thử tích hợp (bước 1)                            |
| TK-11 | Một ảnh nguồn chỉ gắn cho một mốc trong cùng lô; mốc không có ảnh riêng hiển thị dạng chữ gọn                                 | Tránh lặp ảnh giả tạo ở cây giống và chậu                                             | Đã triển khai dữ liệu seed (bước 1) và bố cục chương chỉ chữ trang lô (bước 3) |
| TK-12 | Bỏ hàng chip loại hoa trên trang chủ; giữ liên kết và số sản phẩm ở tên loại hoa trong lịch mùa                               | Tránh trùng lối vào, bỏ hàng lẻ và rút ngắn trang chủ                                 | Đã triển khai và kiểm thử E2E (bước 2)                                         |

### Quyết định TK-13…TK-16 (18/11/2026, người dùng duyệt sau checkpoint lần 2)

| Mã    | Quyết định                                                                                                                                                                               | Lý do                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| TK-13 | Tên sản phẩm demo duy nhất trong từng vườn, phân biệt bằng quy cách thật như độ dài, phẩm cấp, số cành hoặc dạng bán. Giữ slug, UUID, mã lô và QR.                                       | Tên giúp nhận diện quy cách và dùng được qua nhiều lứa.                                  |
| TK-14 | Ngày dự kiến thu của lô demo phải thuộc `seasonMonths` hiện có của sản phẩm.                                                                                                             | Ngày lô nhất quán với lịch mùa đã duyệt.                                                 |
| TK-15 | Thẻ lô dùng ảnh đầu của mốc mới nhất có ảnh, dự phòng bằng bìa sản phẩm. Trang chủ ưu tiên lô ngoài nhóm sản phẩm đang xuất hiện ở dải sắc hoa.                                          | Ảnh giúp nhận diện chính lứa hoa. Trường `cover` của API trang chủ giữ cấu trúc hiện có. |
| TK-16 | Chỉ thêm `seasonMonths` vào mỗi mục của `GET /api/products`. Trình duyệt dùng giờ Việt Nam để hiển thị “Đang mùa”. “Lọc thêm” chỉ có nhà vườn và trang hồ sơ bỏ mục “Lứa đang theo dõi”. | Dùng cột mùa hiện có và giới hạn theo hợp đồng đọc của danh mục và hồ sơ.                |

### Quyết định TK-17…TK-22 (18/11/2026, người dùng duyệt vòng sửa 3)

| Mã    | Quyết định                                                                                                                                                | Lý do                                                                                  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| TK-17 | Thêm bản ảnh `medium` tối đa 960 px theo cạnh dài và trả cạnh `thumb`, `large` trong phản hồi ảnh.                                                        | QT-ANH-03 yêu cầu ít nhất hai bản. Danh sách có thêm lựa chọn cho màn hình mật độ cao. |
| TK-18 | Hiện nhãn dữ liệu demo ở chân trang. Giữ ghi công nguồn ảnh tại `/nguon-anh` và trong repo.                                                               | Một nơi nhận diện dữ liệu trình diễn và một trang tập trung thông tin giấy phép.       |
| TK-19 | Dữ liệu seed dùng hồ sơ hư cấu, địa lý kiểm theo OpenStreetMap, 8–12 sản phẩm mỗi vườn và tối thiểu 80% đúng loại hoa chính.                              | Nội dung đọc được như một danh mục hoa và có thể kiểm lại nguồn địa lý.                |
| TK-20 | Mã lô seed theo `TT-YYMM-NNNN` và tháng bắt đầu, slug seed theo tên tự nhiên. Nhận diện bản ghi qua tài khoản seed hoặc marker. Giữ lô có mốc người dùng. | Dùng cùng quy ước với dữ liệu nghiệp vụ và giới hạn phạm vi khi nạp lại.               |
| TK-21 | Bo 8 px cho điều khiển, 12 px cho thẻ và ảnh. Áp dụng ngưỡng chữ và trình bày giá tại [vòng sửa 3](frontend-redesign-fixes.md#vòng-sửa-3-18112026).       | Đồng nhất giao diện, giữ tem và thẻ giá sản phẩm làm điểm nhận diện.                   |
| TK-22 | Thẻ trạng thái và lịch mùa dùng dữ liệu trang chủ hiện có. Biểu tượng nét 1,5 px trên lưới 24 px dùng SVG nội tuyến chung.                                | Diễn giải mùa vụ trên các khổ màn hình với cùng hợp đồng đọc.                          |

### Quyết định TK-23…TK-29 (18/11/2026, người dùng duyệt vòng sửa 4)

| Mã    | Quyết định                                                                                                                                                                                 | Lý do                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| TK-23 | Hero trang chủ cao `100svh` (dự phòng `100vh`) dưới header trong suốt, không giới hạn chiều cao, có gợi ý cuộn xuống.                                                                      | Màn hình đầu là một cảnh trọn vẹn, không lộ mục sau.  |
| TK-24 | Nén sẵn Brotli/gzip bằng `zlib` sau build; máy chủ trả tệp nén, cache `immutable` cho `/assets/*`, `no-cache` cho `index.html`. Không thêm thư viện.                                       | Gói JS 376 KB gửi không nén làm LCP điện thoại 5–6 s. |
| TK-25 | Sửa TK-19: dữ liệu seed bịa nhưng đọc như làng thật, không còn kiểm OpenStreetMap; địa chỉ cùng kiểu có xóm và ngõ; ghim rải không đều trong ~1,5 × 1 km; không dùng tên hay tổ chức thật. | Tin cậy khi xem mà không đòi tồn tại ngoài đời.       |
| TK-26 | Làm lại trang tin; tối đa 16 ảnh mới theo quy trình ảnh §8, dự phòng bằng ảnh sẵn có.                                                                                                      | Trang tin là nơi cộng đồng đọc hằng tuần.             |
| TK-27 | Tiêu đề lô là loài và giống; lứa là dòng phụ; quy cách ở danh sách thông tin; số và đơn vị dính nhau.                                                                                      | Tên đọc nhanh, không ngắt “50 / cm”.                  |
| TK-28 | Dải “Theo một lứa hoa” chỉ có lô đang lớn/sắp thu và lô đã thu trong 30 ngày.                                                                                                              | Nội dung trang chủ phản ánh mùa hiện tại.             |
| TK-29 | Header dính ở mọi trang, hai trạng thái (trong suốt/đặc) và hai chiều cao, đo bằng biến `--header-h` mà thước ngày, cột bản đồ, neo và menu dùng chung.                                    | Điều hướng luôn trong tầm tay, không che nội dung.    |

### Quyết định TK-30…TK-35 (20/11/2026, người dùng duyệt vòng sửa 5)

| Mã    | Quyết định                                                                                                                                                                                                                                                                                                                   | Lý do                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| TK-30 | Thay “Tuần này ở Tây Tựu” và bảng lịch mùa 12 tháng trên trang chủ bằng khối “Tháng N ở Tây Tựu” gồm một câu Fraunces chứa số liệu (mỗi số là liên kết), ba cột chữ “Đang rộ”, “Sắp hết mùa”, “Sắp vào mùa” (ẩn cột rỗng, bỏ “Hoa khác”) kèm một ảnh tĩnh loài `*-still`; chỉ dùng `fieldStatus` và `seasonCalendar` sẵn có. | Bỏ khối KPI ô icon và biểu đồ thanh nhiều màu trùng ý với danh sách sản phẩm trong mùa.      |
| TK-31 | Mùa trên trang sản phẩm thành một dòng chữ (“Mùa hoa: tháng … – tháng …, đang vào mùa/ngoài mùa”); thẻ danh mục bỏ nhãn “Đang mùa”, chỉ hiện chữ nhỏ “Ngoài mùa” dưới giá khi ngoài mùa.                                                                                                                                     | Bỏ lưới 12 ô góc vuông 0 px dễ nhầm là nút bấm và bỏ nhãn phủ ảnh lặp lại trên phần lớn thẻ. |
| TK-32 | Tin và nhãn yên hơn: chuyên mục là chữ `--muted` cùng dòng ngày; hiệu lực là một dòng chữ (`--leaf` khi đang áp dụng), bỏ hai lớp pill màu; “Cần biết tuần này” thành danh sách có đường kẻ trên nền `--mist`; hộp thời gian chi tiết bỏ viền trái dày.                                                                      | Giảm nhiễu thị giác và mẫu thẻ/callout dựng sẵn trên trang tin.                              |
| TK-33 | Giọng thơ chỉ ở hero, các mục trang chủ, câu chuyện lô và vườn; đổi 8 tiêu đề trang tiện ích và nhãn phụ sang gọi đúng tên việc; bỏ ngày bắt đầu/thu khỏi mẫu đoạn câu chuyện lô trong seed.                                                                                                                                 | Trang công cụ đọc thẳng mục đích và không lặp ngày ba lần trên trang lô.                     |
| TK-34 | Nhật ký trang lô dùng một trục dọc (cột trái hẹp ngày hoa và ngày lịch, cột phải nội dung và ảnh ngang ≤ 720 px); giữ thước ngày dính, nhãn trên thước chỉ ghi “Ngày N” và tên công đoạn xuống dòng đầy đủ không cắt “…”.                                                                                                    | Bố cục ổn định dễ quét theo thời gian và đọc rõ tên từng công đoạn.                          |
| TK-35 | Chuẩn hóa thang cỡ chữ thành token trong `style.css` (`--text-sm`, `--text-base`, `--text-lg`, `--h3`, `--h2`, `--h1`, `--display`) theo §4.2, thay các khai báo rời ở CSS module mà không đổi hiển thị.                                                                                                                     | Dễ bảo trì và giữ thang chữ nhất quán trên toàn ứng dụng.                                    |

### Quyết định TK-36…TK-39 (20/11/2026, người dùng duyệt vòng 6)

| Mã    | Quyết định                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Lý do                                                                                                                          |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| TK-36 | Dùng một header cho mọi phiên, trong suốt trên hero và đặc khi cuộn theo TK-29. Bỏ dải tài khoản. Tên người dùng và số thông báo chưa đọc mở menu với không gian, mục theo vai trò, tài khoản và đăng xuất. Trên điện thoại, các mục này nằm dưới năm mục triển lãm.                                                                                                                                                                                                               | Giữ hero toàn màn hình và cho phép đi tới công việc từ mọi trang.                                                              |
| TK-37 | Ưu tiên `tiep-tuc`. Nếu thiếu, khách mua trở lại trang công khai nơi bấm đăng nhập hoặc về `/yeu-cau-bao-gia` khi vào thẳng. Nhà vườn về `/quan-ly`, hồ sơ chờ duyệt hoặc bị từ chối về `/quan-ly/ho-so` với trạng thái và lý do. BQL về `/quan-tri`. `/tai-khoan` dành cho thông tin và đổi mật khẩu.                                                                                                                                                                             | Mỗi vai trò đến được việc đang làm ngay sau khi đăng nhập.                                                                     |
| TK-38 | Không gian dùng nền `--mist`, `--paper`, chung header triển lãm. Điều hướng phụ ở trái trên desktop và thành hàng tab cuộn ngang trên điện thoại. Danh sách và bảng có nhãn trạng thái, dùng màu ngữ nghĩa và mật độ phù hợp với công việc. Dùng lại tem lô và thẻ giá kraft.                                                                                                                                                                                                      | Dễ tìm màn hình khi xử lý nhiều hồ sơ, lô và đơn.                                                                              |
| TK-39 | Giữ câu số liệu trang chủ, bỏ nhãn in hoa và thêm dải chọn 12 tháng với tháng hiện tại được chọn ban đầu. Dùng dữ liệu mùa sẵn có để xếp ô ảnh tĩnh vật theo nhóm “Đang rộ”, “Bắt đầu vào mùa”, “Cuối mùa”. Ẩn nhóm rỗng. Mỗi ô có tên, số sản phẩm, khoảng mùa, liên kết `/hoa?loai=`.                                                                                                                                                                                            | Xem được mùa hoa cả năm và chuyển thẳng đến danh mục của từng loài.                                                            |
| TK-40 | Hệ thống hóa khu vực xác thực, email giao dịch và không gian làm việc trên cùng bảng token (`dusk`/`night`/`lamp`/`kraft`/`mist`/`leaf`) mở rộng thêm `--tone-*`, `--disabled-*` và `--focus-ring`/`--focus-halo` trong [style.css](../apps/web/src/style.css). Chân trang chia ba chế độ (`full`, `slim`, `minimal`), phản hồi/trạng thái/hàng danh sách chuẩn hóa qua `Notice`, `StatusPill`, `ListRow`, `Button` `busy` và điều khiển lọc tự áp dụng `useSyncedState` kèm chip. | Đồng bộ ngôn ngữ thiết kế trang công khai vào toàn bộ luồng xác thực, thông báo và quản trị không cần thêm thư viện giao diện. |
| TK-41 | Mẫu email giao dịch dùng chung ([mail-templates.ts](../apps/api/src/modules/auth/mail-templates.ts)): bảng HTML 600 px chỉ CSS nội tuyến, dải đầu dusk và wordmark chữ `vBloom`, tiêu đề serif Georgia, nút CTA night/lamp kèm URL thô dự phòng, preheader ẩn, `<meta name="color-scheme" content="light dark">` chịu đảo màu nền tối, bản text đầy đủ ngang HTML và thoát HTML mọi dữ liệu động.                                                                                  | Thư đặt lại mật khẩu hiển thị nhất quán trên mọi trình đọc thư, hỗ trợ chế độ tối và không lộ lỗi định dạng.                   |

Thứ tự thực hiện và phạm vi kiểm tra ở [kế hoạch vòng 6](frontend-workspaces.md).

### Quyết định TK-42…TK-45 (28/11/2026, thiết kế lại trang đăng nhập theo [rà soát UI/UX](ui-ux-review.md))

| Mã    | Quyết định                                                                                                                                                                                                                                                                            | Lý do                                                                                                                                              |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| TK-42 | Thay một phần TK-36: chuông thông báo là nút riêng có popover; nút tên chỉ mở menu tài khoản; giỏ và chuông luôn hiện trên điện thoại. Ban quản lý và người giao hàng ở khu làm việc dùng header gọn không có điều hướng triển lãm; trang công khai vẫn dùng header chung.            | Số chưa đọc trong nút tên trông như điểm số; người mua không thấy giỏ trên điện thoại; năm mục triển lãm không phục vụ việc quản trị và giao hàng. |
| TK-43 | Thay một phần TK-38: dưới 768 px, dải tab cuộn ngang đổi thành nút chuyển mục mở bảng dưới đáy. Nhà vườn chia nhóm Bán hàng, Vườn, Tiền, Phản hồi với nhãn ngắn. Khách mua có Giỏ hàng và Hộp thư trong điều hướng; “Đơn mua” đổi thành “Đơn mua lẻ”, “Đơn hàng” (sỉ) thành “Đơn sỉ”. | Dải 15 tab chỉ thấy 2–3 mục; hai tên “đơn” cùng biểu tượng hộp không phân biệt được. Thanh đáy không chọn vì vẫn phải có mục “Thêm” cho 10–15 mục. |
| TK-44 | Thang chữ và thành phần khu làm việc theo [§6.11](frontend-redesign.md): `DataTable`, `PageStatusHeader`, `ActionMenu`, `EmptyState`, `Disclosure`, `QuantityStepper`, một đường quay lại; không thêm thư viện giao diện.                                                             | Trang đăng nhập dùng cỡ chữ trang công khai và mỗi trang tự viết kiểu riêng.                                                                       |
| TK-45 | Thao tác phá hủy chỉ có một nút ngoài trang; lý do chuyển vào `ConfirmDialog` và nút đỏ đặc chỉ nằm trong đó. Thao tác xác nhận khác giữ biểu mẫu tại chỗ rồi mới xác nhận. Quy tắc đặt chỗ ở §6.11. API, quyền và trạng thái không đổi.                                              | Khung lý do và nút đỏ luôn mở là phần nổi nhất trang và che mất bước chính.                                                                        |

**Trang đích theo vai trò (TK-46).** [`roleHome`](../apps/web/src/features/auth/api.ts) đưa khách mua tới `/khach-hang`. Tổng quan ở đây hiển thị việc đến lượt khách, đơn và vé. Yêu cầu báo giá vẫn có đường dẫn riêng. Kiểm duyệt viên, điều phối viên và tài chính mở `/quan-tri` được chuyển sang hàng chờ hiện có theo quyền. `Protected` vẫn kiểm tra phiên và vai trò ở route đích. Cơ chế tiếp tục từ liên kết đăng nhập giữ ưu tiên.

### Quyết định TK-47…TK-57 (02/12/2026, người dùng duyệt [kế hoạch bản sắc làng hoa](ui-identity-plan.md))

| Mã    | Mã trong kế hoạch | Quyết định đã duyệt                                                                                                                                                                                                                                                                    | Lý do / ghi chú                                                                                        |
| ----- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| TK-47 | TK-08             | Thêm màu **Son** `#A3362B` (`--son`) chỉ dùng cho triện BQL và tối đa một điểm nhấn mỗi trang                                                                                                                                                                                          | Chữ trắng trên `--son` đạt tương phản 6,73:1; `--son` trên `--mist` 6,19:1, trên `--paper-warm` 5,82:1 |
| TK-48 | TK-09             | Nền **giấy dó** `#F3EEE4` (`--paper-warm`) kèm kết cấu nhẹ, chỉ ở khối câu chuyện/làng; nền đọc chính giữ `--mist` `#F4F6F2`                                                                                                                                                           | Nới một phần TK-02 cho lớp thủ công; tương phản `--ink` trên `--paper-warm` đạt 13,88:1                |
| TK-49 | TK-10             | Đổi sang lớp nền bản đồ tiết chế có ghi công (ví dụ CARTO Positron/Voyager) và tô lại bằng CSS filter theo tông thương hiệu; vẫn dùng Leaflet **Đổi lại ngày 04/12/2026 theo yêu cầu người dùng:** mọi bản đồ dùng ô `tile.openstreetmap.org` (CARTO đã đòi khóa API); giữ bộ lọc CSS. | Tránh phụ thuộc `tile.openstreetmap.org` ở production và giữ nguyên stack Leaflet                      |
| TK-50 | TK-11             | Thêm lớp **bản đồ minh họa** Tây Tựu (SVG/ảnh có ghim tọa độ thật), bật/tắt cạnh bản đồ thật (gồm 6 nét mực `ink-map-*`)                                                                                                                                                               | Tăng bản sắc làng nghề và vẫn dùng được khi lớp tile ngoài lỗi                                         |
| TK-51 | TK-12             | Cấu trúc menu mới: **Hoa · Nhà vườn · Trải nghiệm · Bản đồ · Làng Tây Tựu**; đổi “Chuyện làng hoa” thành “Tin làng” đặt trong “Làng Tây Tựu”; “Tra cứu lô” làm nút tem ở header; thêm route `/lang-hoa` và `/trai-nghiem`                                                              | Đưa du lịch làng nghề và câu chuyện làng ra lối vào chính                                              |
| TK-52 | TK-13             | Nội dung trang `/lang-hoa` tĩnh do nhóm biên soạn, có nguồn; số liệu chưa có nguồn thì không hiển thị                                                                                                                                                                                  | Không bịa số hộ, diện tích hay niên đại                                                                |
| TK-53 | TK-14             | Lịch âm trong khu làm việc: linh hoạt kết hợp hàm tự viết (thuật toán Hồ Ngọc Đức) và/hoặc thư viện phù hợp nhất, kèm unit test đối chiếu bảng ngày đã biết                                                                                                                            | Tính toán thật theo âm lịch Việt Nam cho các dịp cao điểm hoa                                          |
| TK-54 | TK-15             | Sửa §6.11 frontend-redesign: sidebar khu làm việc dùng nền **tối** (`--dusk`), có tem logo và thẻ “vườn của tôi”/“làng” ở đầu; bỏ dòng “Dữ liệu minh họa” lặp dưới mỗi `h1`, thay bằng một dải demo chung                                                                              | Tạo ngữ cảnh không gian làm việc rõ rệt cho từng vai trò                                               |
| TK-55 | TK-16             | Cho phép **một** kiểu eyebrow (chữ thường, có hoa văn nhỏ phía trước) ở mục lớn trang công khai                                                                                                                                                                                        | Giữ quy tắc cấm chữ in hoa giãn rộng, dùng có liều lượng                                               |
| TK-56 | TK-17             | Hoãn đăng ký nhận tin ở footer cho tới khi có backend lưu email, xác nhận và hủy đăng ký                                                                                                                                                                                               | Không làm form giả chỉ lưu trên trình duyệt                                                            |
| TK-57 | TK-18             | Ngân sách bộ ảnh mới khoảng **193 ảnh** (61 `brand`, 16 `ink`, khoảng 116 `seed`); lưu trong Git như bộ hiện có; JPEG chất lượng 88 cho ảnh mới, bộ nhận diện xuất WebP                                                                                                                | Đủ phủ các khối mới không lặp ảnh trong cùng trang                                                     |

### Hệ thiết kế bản sắc v2 (Việc 1, triển khai nền móng ngày 02/12/2026)

- **Token v2** trong [style.css](../apps/web/src/style.css) (tất cả CSS Modules chỉ dùng biến CSS, không viết mã màu trực tiếp):
  - `--son` (`#A3362B`, `--son-ink` `#FFFFFF` tương phản 6,73:1; `--son` trên `--mist` 6,19:1; `--son` trên `--paper-warm` 5,82:1).
  - `--paper-warm` (`#F3EEE4`, `--ink` trên `--paper-warm` 13,88:1; `--muted` 5,61:1; `--night` 11,18:1; `--leaf` 6,73:1).
  - `--dusk-2` (`#1B142E`, chữ trắng 17,70:1; `--on-dusk-muted` 10,34:1) và nhóm bề mặt tối khu làm việc `--ws-sidebar-bg` (`--dusk`), `--ws-sidebar-surface` (`--dusk-2`), `--ws-sidebar-ink` (`--mist`, 15,17:1), `--ws-sidebar-muted` (`--on-dusk-muted`, 9,63:1), `--ws-sidebar-active` (`#2E2448`, `--lamp` đạt 9,21:1, chữ trắng đạt 14,36:1).
  - Hình khối và chuyển động: `--radius-arch`, `--frame-corner`, `--ease-out-soft`, `--dur-1/2/3`, lớp `.reveal` dùng CSS `animation-timeline: view()` trong `@media (prefers-reduced-motion: no-preference)` và `@supports ((animation-timeline: view()) and (animation-range: entry))`.
- **Bộ hoa văn và minh họa ([ornament/](../apps/web/src/components/ornament/index.ts)):** `ChrysanthemumMark` (hoa cúc tám cánh đối xứng từ tem logo), `FlowerRule` (hỗ trợ eyebrow chữ thường TK-55), `PatternBand` (SVG `<pattern>` lặp ngang dùng `useId()`), `CornerFrame`, `Seal` (triện son BQL), `PaperTexture` (`giay-do` | `kraft`, tự nâng cấp sang `texture-*` khi việc 1B gộp), `InkIllustration` (16 `InkName`, nạp SVG tĩnh từ `./ink/*.svg` tô bằng `currentColor`), `SeasonWheel` (12 tháng điều khiển bằng phím mũi tên/Home/End, logic thuần tại [season-wheel-math.ts](../apps/web/src/components/ornament/season-wheel-math.ts)), và biến thể `size="xs"` (72 px) của `LotStamp` trong [design.tsx](../apps/web/src/components/design.tsx).
- **Thành phần tương tác & icon mới:** [Drawer / BottomSheet](../apps/web/src/components/drawer.tsx) (`<dialog>` native `showModal()`, `closedby="any"` kèm dự phòng pointer cho Safari), [Carousel](../apps/web/src/components/carousel.tsx) (`scroll-snap`, nút Trước/Sau, marker ≥ 24 px, `scrollend`), [StatCard](../apps/web/src/components/stat-card.tsx) (phần khung, slot `sparkline` cho việc 3), [Stepper](../apps/web/src/components/stepper.tsx) (6 bước báo giá, bước cuối hoàn tất hiển thị “Hoàn tất”), [Ticket](../apps/web/src/components/ticket.tsx), [Timeline](../apps/web/src/components/timeline.tsx), và 4 icon mới `bouquet`, `flowerBed`, `greenhouse`, `stamp` trong [icons.tsx](../apps/web/src/components/icons.tsx).
- **Áp thử trên ba màn hình mẫu:** [trang chủ](../apps/web/src/features/catalog/home-page.tsx) (hero chọn theo mùa, `SeasonWheel`, `FlowerRule`), [đăng nhập](../apps/web/src/features/auth/pages.tsx) (chia đôi toàn chiều cao, `PatternBand`, `PaperTexture variant="giay-do"`), và [khung làm việc + đầu trang nhà vườn](../apps/web/src/features/workspace/layout.tsx) (sidebar tối, dải demo chung, banner chào nhà vườn). Bộ ảnh 1B đã gộp và từ Việc 4 tên ảnh được kiểm kiểu, nên không còn đường rơi về ảnh cũ trong các khối này.

### Trải nghiệm công khai v2 (Việc 2, triển khai ngày 02/12/2026)

- **Header, footer & điều hướng TK-12 ([chrome.tsx](../apps/web/src/components/chrome.tsx), [app.tsx](../apps/web/src/app.tsx)):** Menu công khai 5 mục chính (**Hoa · Nhà vườn · Trải nghiệm · Bản đồ · Làng Tây Tựu**), nút tra cứu lô và tìm kiếm nhanh dạng popover trên header; các route xác thực bật `authOnly` ẩn thanh điều hướng công khai và giỏ hàng; bổ sung route `/lang-hoa` và `/trai-nghiem`; footer 4 cột kèm thông tin BQL đánh dấu rõ `Dữ liệu minh họa`.
- **Nền bản đồ & Helmet CSP ([app.ts](../apps/api/src/app.ts)):** `img-src` chỉ mở thêm `https://tile.openstreetmap.org`. `/ban-do` và các bản đồ phụ dùng chung lớp nền OpenStreetMap kèm bộ lọc CSS tông ấm. Trang `/ban-do` dùng duy nhất nền địa lý này và danh sách dự phòng khi mất kết nối.
- **API chỉ đọc & OpenAPI ([openapi.json](openapi.json)):** Mở rộng trường chỉ đọc tương thích ngược trên `GET /api/home` (`openFarms`, `artisans`, `experiences`, `moments`, `reviews`), `GET /api/products` (`hoverCover`, `hasBatch`), `GET /api/map/gardens` (`cover`, `phone`, `experiences`) và `GET /api/tour-experiences` (`nextSlot`, `slots`). Không thay đổi luồng ghi hay quyền sở hữu nghiệp vụ.

**Khung header (TK-29, đã triển khai).** `SiteHeader` ([chrome.tsx](../apps/web/src/components/chrome.tsx)) là `position: fixed` ở mọi trang kèm một phần tử đệm cao bằng chiều cao đầy đủ, nên thu gọn không làm trang nhảy. Chiều cao hiện tại là thuộc tính tùy biến đã đăng ký `--header-h` ([style.css](../apps/web/src/style.css)): 96 px (80 px dưới 1.024 px) ở đầu trang và 64 px (60 px) sau khi cuộn; chuyển 180 ms và tức thì khi giảm chuyển động. Khung trang ([app.tsx](../apps/web/src/app.tsx)) dùng một `IntersectionObserver` cho phần tử 24 px ở đầu trang, không dùng bộ nghe cuộn, rồi đặt `data-header` trên `<html>`. Trang có ảnh mở đầu gọi `useHeroHeader()` ([header-mode.ts](../apps/web/src/lib/header-mode.ts)) để header trong suốt trên ảnh (có lớp mờ tối bảo đảm tương phản) cho đến khi cuộn; TK-36 áp dụng cùng chế độ cho mọi phiên. Menu tài khoản nằm trong popover trên desktop và trong hộp điều hướng trên điện thoại. `--header-h` cung cấp vị trí cho thước ngày, cột bản đồ và `scroll-padding-top` của `<html>` (neo, chương, liên kết bỏ qua, focus bàn phím). In ẩn header.

Khám phá 9Router xác nhận model `cx/gpt-image-2.6-sunburst` và tham số `size`, nhưng **không công bố enum khổ**; chưa có bằng chứng khổ lớn hơn 1.536 px. Giữ hai khổ trong brief, không kéo lớn ảnh.

Phần công khai đã tích hợp route lazy và lớp phiên trong [app.tsx](../apps/web/src/app.tsx). Leaflet chỉ nằm ở route bản đồ; các đường dẫn backend đã ghi trong QR/thông báo được giữ nguyên. Những route công việc chưa làm chỉ có thông báo đang chuẩn bị sau kiểm tra vai trò, không giả lập dữ liệu nghiệp vụ. Bản build được khởi tạo với `NODE_ENV=production` bằng script riêng của web trước khi đọc `.env` chung; API và cấu hình môi trường hiện có không bị đổi. Kết quả E2E và giới hạn tải nền OSM ở [development](development.md#ket-qua).

### Hoàn thiện và kiểm chứng (Việc 4, 04/12/2026)

Không đổi stack, API hay quyền; các lựa chọn kỹ thuật dưới đây giữ nguyên TK-47…TK-57.

- **Chuyển cảnh thẻ → trang chi tiết:** dùng View Transitions của trình duyệt qua tùy chọn `viewTransition` của react-router ([card-transition.tsx](../apps/web/src/components/card-transition.tsx)). Chỉ thẻ vừa bấm mang `view-transition-name` (`product-hero` hoặc `farm-hero`), trỏ chuột/chạm/focus thì nạp trước dữ liệu bằng cùng `queryOptions` với trang chi tiết, tới nơi thì focus vào `h1`. Trình duyệt không hỗ trợ hoặc người dùng bật giảm chuyển động thì chuyển trang như thường.
- **Chuyển động:** `.reveal` dùng thêm ở trang làng và các chương trang lô. Đèn “thở” trên ghim vườn đang mở và mũi tên nhắc cuộn chỉ chạy 2 nhịp rồi dừng (ghim thở lại khi trỏ chuột hoặc focus), để không có chuyển động tự chạy quá 5 giây mà không dừng được.
- **Tên ảnh nhận diện có kiểu:** `BrandName = keyof typeof images.json` ([brand-image.tsx](../apps/web/src/components/brand-image.tsx)). Phần lớn ảnh 1B trước đó không hiện vì mã gọi tên không tồn tại và lặng lẽ rơi về ảnh cũ; nay sai tên là lỗi `typecheck`. [moments.ts](../apps/web/src/features/village/moments.ts) chia ảnh khoảnh khắc giữa trang chủ và `/lang-hoa` và mỗi công đoạn chỉ lấy một ảnh nhật ký.
- **Header trên ảnh mở đầu:** route có ảnh mở đầu khai `handle: { hero: true }` trong [app.tsx](../apps/web/src/app.tsx), header trong suốt ngay từ khung hình đầu mà không cần danh sách đường dẫn chép tay ([header-mode.ts](../apps/web/src/lib/header-mode.ts)), giảm xê dịch bố cục.
- **Lỗi tải mã trang:** react-router để vùng nội dung trống khi `lazy` thất bại (mất mạng, bản triển khai mới đổi tên chunk). [app.tsx](../apps/web/src/app.tsx) bọc mọi route lazy để hiện màn “Chưa tải được nội dung” có nút **Thử lại**, kèm header đặc.
- **Kết cấu giấy:** [PaperTexture](../apps/web/src/components/ornament/paper-texture.tsx) lát ảnh 512 px bằng nền CSS thay vì kéo một ảnh phủ cả khối.
- **SVG nét mực:** tải theo tệp và tô bằng CSS mask `currentColor` thay vì nhúng nguyên văn vào gói JavaScript chính ([ink-illustration.tsx](../apps/web/src/components/ornament/ink-illustration.tsx)). Ảnh hero trang chủ được preload đúng mùa theo tháng Việt Nam ([build.mjs](../apps/web/scripts/build.mjs)).
- **Nền bản đồ OpenStreetMap (quyết định 04/12/2026, thay TK-49):** CARTO bắt đầu đòi khóa API cho ô nền, người dùng chọn quay về OSM. Không cần khóa hay biến môi trường. Giới hạn: máy chủ ô của OSM là dịch vụ cộng đồng, không cam kết uptime và [chính sách sử dụng](https://operations.osmfoundation.org/policies/tiles/) cấm tải nhiều; đủ cho demo, nếu lượng truy cập lớn thì phải đổi nhà cung cấp.
- **Chưa làm có chủ đích:** lộ trình gợi ý trên bản đồ (§5.5) vì dữ liệu chưa có tuyến do BQL xác định (cần tính năng và API mới); ảnh đầu trang riêng cho `/nha-vuon`, `/hoa`, `/tin-tuc` ở §7 chưa dựng nên ảnh tương ứng không đóng vào web.

### Bộ dữ liệu và ảnh minh họa mở rộng

Theo yêu cầu bổ sung demo ngày 15/11/2026, công cụ seed thêm sáu nhà vườn, 144 sản phẩm, 20 tin và 12 tình huống báo giá/đơn, cùng 128 ảnh `cx/gpt-image-2.6-sunburst`. Chỉ công cụ seed/nội dung thay đổi; controller, service nghiệp vụ và schema giữ nguyên. Bộ ảnh được commit dưới dạng JPEG kèm prompt/hash/pixel/CC0; CI chỉ đọc file, không cần 9Router. Khi phục vụ, vẫn qua media API cùng origin và các giới hạn 480/1.600 px. Lệnh bổ sung không reset dữ liệu; chọn đối tượng seed, giữ ảnh do người dùng tải và UUID nguồn đã đúng. Xem [development](development.md#bổ-sung-demo-và-tái-tạo-ảnh) để chạy và hiểu giới hạn giao dịch/ổ đĩa.

Bộ nguồn thiết kế lại hiện có 191 ảnh (108,3 MiB JPEG): 172 seed (gồm 16 ảnh bìa tin `news-*` thêm ở vòng sửa 4) và 19 nhận diện/tĩnh vật. Avatar dùng đôi tay theo loài, mốc nụ/thu hoạch chọn ảnh đúng loài. Marker nội dung v2 đổi tên theo tháng và mô tả riêng từng mốc; giữ slug, UUID, mã lô và QR. Lịch ghé vườn có giờ ban ngày/ngày nghỉ; không thêm khoảng nghỉ trưa vì hợp đồng chỉ hỗ trợ một khoảng/ngày. Bộ ảnh qua kiểm hash/pixel/nguồn, CC0 và duyệt thủ công; không là bằng chứng canh tác thật.

### Ranh giới dữ liệu hai trang chữ ký

TK-05 chỉ bổ sung hai trường đọc, không thay schema hoặc quyền ghi. `fieldStatus` dùng ngày Việt Nam từ Clock và cửa sổ 14/30 ngày; `seasonCalendar` hợp tháng từ mọi sản phẩm công khai. Quy tắc chi tiết ở [catalog](features/catalog.md). Lịch mùa mở loại hoa qua query cũ `phan-loai`; API hiện không có lọc theo tháng, nên ô tháng chưa lọc riêng tháng. Đây là giới hạn được nêu tại checkpoint, không thêm query hoặc API ngoài phạm vi.

Tem in công khai dùng `qrcode` 1.5.4 nạp trễ ở trình duyệt, mã hóa origin đang mở + `/lo/:code`; QR nhà vườn do backend sinh vẫn dùng `PUBLIC_BASE_URL`. Khi in tem phát hành cần mở đúng origin công khai, không dùng địa chỉ loopback. Chưa kiểm máy in hoặc camera điện thoại thật; xem [traceability](features/traceability.md).

### Quyết định vòng 9 (21/11/2026, người giao việc xác nhận)

- **QĐ-18 đổi từ “Không làm” sang “Làm”**: điều phối lại số lượng giữa các nhà vườn sau khi khách đã chấp nhận (QT-PB-18), theo luồng ở [orders](features/orders.md#dieu-phoi-lai): BQL lập đề nghị, nhà vườn nhận xác nhận, khách mua xác nhận khi tổng giá trị tăng, áp dụng trong một giao dịch dưới khóa yêu cầu. Quyết định và luồng đã ghi trong [SRS](srs.md#quyet-dinh).
- **QT-TK-08 làm bằng email** ([auth](features/auth.md#quen-mat-khau)). Đây là thư an ninh của tài khoản, không phải thông báo, nên **QĐ-19 giữ nguyên** (không gửi email thông báo). Thanh toán, đặt cọc, vận chuyển bên thứ ba và mọi mục khác ở §11 của SRS vẫn ngoài phạm vi.
- **Phản ánh (QT-PB-17)** gửi BQL, nhà vườn không thấy; **gia hạn nhận chào giá (QT-BG-20)** và **điểm chung của làng (QT-BD-10)** làm theo các trang tính năng tương ứng.
- **Dependency mới**: `nodemailer` 10.6.1 và `@types/nodemailer` 8.0.2 ở `apps/api` (lý do ở bảng stack). Dịch vụ mới ở `compose.yaml`: `mailpit` (chỉ phát triển và E2E).

### Bỏ khóa tài khoản sau đăng nhập sai, đếm theo (tài khoản, IP) (19/12/2026, rà soát bảo mật G07)

- **Quyết định**: thay cơ chế "5 lần sai khóa tài khoản 15 phút" bằng bộ đếm trong `rate_limit_buckets`: 5 lần sai/15 phút cho mỗi cặp (tài khoản, IP) và trần 50 lần sai/15 phút cho cả tài khoản. Cột `failedLogins`, `failedWindowStart`, `lockedUntil` giữ nguyên trong CSDL (không migration phá hủy) nhưng đăng nhập không còn ghi hay đọc chúng.
- **Lý do**: khóa theo tài khoản cho phép bất kỳ ai khóa tài khoản BQL hoặc tài khoản demo chỉ bằng 5 yêu cầu sai, tức tấn công từ chối dịch vụ nhắm vào người dùng hợp lệ. Đếm theo IP chỉ chặn chính kẻ đoán mật khẩu; trần theo tài khoản vẫn chặn đoán phân tán.
- **Phương án khác**: CAPTCHA hoặc khóa tăng dần (cần thành phần mới); giữ khóa cũ kèm mở khóa qua email (vẫn gây gián đoạn).
- **Ảnh hưởng và rủi ro còn lại**: sau proxy phải đặt `TRUST_PROXY_HOPS` đúng, nếu không mọi người dùng chung một IP (xem [development](development.md#chan-doan-proxy)); kẻ có đủ nhiều IP vẫn có thể chạm trần 50 lần để chặn tạm tài khoản, ngưỡng này đủ cao để không xảy ra ngẫu nhiên. Đặt lại mật khẩu bằng email gỡ bộ đếm của IP đang gửi yêu cầu. Cùng đợt: phiên có hạn tuyệt đối 30 ngày, đổi mật khẩu giới hạn tần suất, đặt lại mật khẩu tạm của BQL cần xác thực hai bước.

### Nền tảng độc lập CSDL và đính chính nhận định “không có SQL thô” (19/12/2026, theo yêu cầu cải thiện G09)

- **Đính chính**: nhận định ở nhật ký ngày 14/11/2026 (“mã nghiệp vụ không có SQL thô”) không đúng. Các service chứa khoảng 400 lời gọi `.query()` với SQL riêng của PostgreSQL, và trước đợt này chỉ 34 trong 68 bảng có entity. Nhật ký cũ được giữ nguyên kèm ghi chú đính chính.
- **Quyết định**: (1) mọi bảng có entity mô tả đúng schema, kiểm chứng bằng ca tích hợp chạy schema builder của TypeORM trên CSDL vừa migrate và đòi không có thay đổi; (2) gom các điểm đặc thù hệ quản trị vào lớp `database/dialect` (nhận dạng lỗi trùng khóa, khóa tư vấn, kênh LISTEN/NOTIFY, tìm không dấu, kiểm tra kết nối) thay vì rải trong service; (3) không tạo migration mới và không đổi migration cũ, entity chỉ mô tả schema hiện có.
- **Đánh đổi**: entity khai báo thêm khóa ngoại, `CHECK` và chỉ mục có tên nên dài hơn; đổi lại phát hiện được lệch giữa mã và migration. Không dùng `@ManyToOne` vì chưa có service nào cần nạp quan hệ; khi chuyển SQL thô sang query builder có thể thêm quan hệ cho các module tương ứng.
- **Kết quả sau đợt này (cùng ngày)**: SQL thô trong service đã chuyển hết sang repository/query builder theo từng module, có ca kiểm thử chặn tái phát; còn lại là các phần của schema gắn với PostgreSQL và việc chạy thử hệ quản trị thứ hai, xem [mục 8](#doi-he-quan-tri-csdl).

### Đại tu trải nghiệm sau thao tác (20/12/2026, người dùng yêu cầu theo [kiểm tra UI/UX 20/12](ui-ux-audit-2026-12-20.md))

- **Quyết định**: thêm hai thư viện giao diện cho `apps/web`, người dùng cho phép bỏ qua ưu tiên “CSS tự viết” trong đợt này: `sonner` 2.0.8 (thông báo nổi) và `yet-another-react-lightbox` 3.33.2 (xem ảnh lớn, vuốt, phóng to). Cả hai không kèm bộ giao diện dựng sẵn; nội dung thông báo là thẻ tự vẽ theo token màu của vBloom.
- **Thông báo nổi**: [notify.tsx](../apps/web/src/lib/notify.tsx) là điểm gọi duy nhất (`notify.success/info/warning/error/message/failure/copied`), có nút chính, nút phụ, ảnh nhỏ và `id` để thay toast đang hiện. [toaster.tsx](../apps/web/src/components/toaster.tsx) gắn một lần trong khung trang: góc dưới phải trên máy tính, giữa ngay dưới header trên điện thoại. Toast dùng cho kết quả của một thao tác (đã thêm vào giỏ, đã lưu, đã chép, ghi nền thất bại kèm “Thử lại”); lỗi từng trường của form và trạng thái chặn (hết hạn thanh toán, thiếu quyền) vẫn nằm trong trang.
- **Ảnh lớn**: [photo-lightbox.tsx](../apps/web/src/components/photo-lightbox.tsx) giữ `PhotoLightbox` (hàng ảnh nhỏ) và thêm `PhotoViewer` có điều khiển ngoài cho thư viện ảnh tự vẽ.
- **Khung trang**: khu làm việc (sau đăng nhập) không có chân trang; giỏ hàng và thanh toán dùng chân trang gọn ([app.tsx](../apps/web/src/app.tsx)).
- **Quy ước hiển thị**: `money()` và `vnd()` cùng in ký hiệu `đ` (ký hiệu `₫` có gạch chân, trông như liên kết). Nút `quiet` là nút “ghost” (không gạch chân, có nền khi rê) cho thao tác trên dòng; nút tắt mờ đi thay vì đổi sang nền xám xanh.
- **Đánh đổi**: hai dependency mới cần cập nhật theo React; đổi lại có thao tác vuốt, phím tắt, xếp chồng và trợ năng đã kiểm chứng thay vì tự viết.

### Khép vòng tiền và lối thoát cho đơn bị kẹt (24/12/2026, người dùng giao tự quyết theo đề xuất sau rà soát)

Rà soát chạy thử trên API thật thấy các trạng thái không có đường ra (chuyến giao hỏng, giao bù quá hạn, đơn lẻ vườn không giao) và tiền ghi sai (vườn tự xác nhận thay khách, đơn COD được cộng vào ví dù sàn không cầm tiền).

- **Ai được giải ngân**: chỉ khách mua, hoặc tác vụ nền khi hết hạn kiểm nhận. Nhà vườn không tự xác nhận thay khách.
- **COD**: vườn cầm tiền mặt nên sàn không giữ ký quỹ khi giao. Lúc hoàn tất, sổ ghi `hold`, `commission`, `release_farm` rồi `adjustment` bằng cả tổng đơn; ví chỉ còn bị trừ phí sàn, cộng tiền hoàn nếu có. Vì vậy `farm_wallets.availableBalanceVnd` được phép âm: số âm là khoản vườn nợ sàn, trừ vào tiền về sau và chặn rút tiền. Phương án khác là bắt vườn nạp ký quỹ trước khi bật COD, an toàn hơn cho sàn nhưng cản hộ nhỏ dùng COD.
- **Hủy và quá hẹn đơn lẻ**: khách hủy được trước khi vườn chuẩn bị, hoặc khi trễ hẹn hơn 24 giờ; vườn hủy được trước khi giao; trễ hơn 72 giờ thì hệ thống tự hủy và hoàn đủ. Các mốc nằm ở [retail-rules.ts](../apps/api/src/modules/retail/retail-rules.ts).
- **Đơn sỉ** có thể lập lại chuyến sau khi giao hỏng. Điều phối viên chốt giao thiếu dựa trên số đã giao và đơn giá từng dòng. Giao bù có hạn 48 giờ, quá hạn thì khiếu nại tự mở lại và không được phán quyết giao bù lần hai.
- **Tham quan**: vé chưa check-in chỉ bị tính không đến sau 24 giờ kể từ giờ kết thúc, trong thời gian đó khách báo được vườn không đón; điều phối viên quyết định tiền đi đâu.
- **Hoàn tiền**: `payment_transactions` giữ nguyên quy tắc append-only. Dòng `refund_pending` là nghĩa vụ phải trả; đã trả hay chưa xác định bằng một dòng trong `refund_payouts`, chụp lại tài khoản nhận tại thời điểm chi. Phương án đổi trạng thái dòng gốc bị loại vì phá sổ append-only.
- **Biên lai chuyển khoản**: biên lai nộp trong hạn thì chờ đến khi tài chính xác nhận hoặc từ chối, không hết hạn theo yêu cầu thanh toán, và giữ đơn chờ cọc khỏi bị tự hủy. Tiền đã nhận nhưng đơn không còn nhận được thì thành khoản phải hoàn. Đổi lại, một biên lai bị bỏ quên sẽ giữ đơn mãi, nên hàng chờ và bảng việc luôn xếp cũ nhất trước.
- **Tác vụ nền**: mỗi bản ghi một giao dịch, lỗi được gom và ném ở cuối ([sweep.ts](../apps/api/src/common/sweep.ts)), nên một bản ghi hỏng không chặn các bản ghi sau.
- **Rủi ro còn lại**: vườn nợ phí COD rồi ngừng bán thì sàn phải tự đòi; sàn không tự chuyển tiền, kế toán vẫn chuyển khoản ngoài hệ thống rồi ghi mã giao dịch; các mốc 24, 48 và 72 giờ là mặc định của nhóm, chưa lấy ý kiến hộ trồng.

<a id="doi-he-quan-tri-csdl"></a>

## 8. Đổi hệ quản trị CSDL (NT-TEC-05-3)

Tầng nghiệp vụ truy cập CSDL qua TypeORM (entity, repository, `QueryBuilder`) và một lớp cách ly nhỏ cho mọi chi tiết riêng của hệ quản trị. **Sau đợt 19/12/2026, không còn `.query(...)` trong `apps/api/src` ngoài migration, seed và lớp cách ly**, và một ca kiểm thử chặn việc quay lại. Schema vẫn là schema PostgreSQL 18 và **chưa chạy thử trên hệ quản trị thứ hai nào**; các bước chuyển bên dưới là kết quả rà mã, không phải kết quả nghiệm thu.

### Hiện trạng (19/12/2026)

**Entity cho mọi bảng.** 70 entity ánh xạ 70 bảng do migration tạo (không tính bảng `migrations`). Entity nằm ở module sở hữu bảng (ví dụ [payments.entities.ts](../apps/api/src/modules/payments/payments.entities.ts), [retail.entities.ts](../apps/api/src/modules/retail/retail.entities.ts), [tourism.entities.ts](../apps/api/src/modules/tourism/tourism.entities.ts), [messaging.entities.ts](../apps/api/src/modules/messaging/messaging.entities.ts)) và được đăng ký ở [entities.ts](../apps/api/src/database/entities.ts). Entity mô tả **đúng schema thật**: khóa ngoại (`@ForeignKey` kèm tên và `onDelete`), `CHECK` (`@Check`), chỉ mục có tên (`@Index`, có `where` cho chỉ mục từng phần) và ràng buộc duy nhất (`@Unique`); chuỗi liệt kê lấy từ `CHECK ... IN (...)` thành kiểu hợp. Tiền `bigint` đọc về chuỗi (không mất chính xác), `numeric` dùng bộ chuyển ở [common/columns.ts](../apps/api/src/common/columns.ts).

**Kiểm chứng entity khớp migration.** Ca [database-adapter.test.mjs](../tests/integration/database-adapter.test.mjs) chạy toàn bộ migration trên CSDL tạm rồi gọi schema builder của TypeORM (đúng phép so sánh của `typeorm migration:generate`) và yêu cầu **không có câu lệnh nào** (`CREATE`, `ALTER`, `DROP`); thêm một ca khẳng định mọi bảng đều có entity. Lệch giữa entity và migration sẽ làm ca này đỏ. Những điều TypeORM không biểu diễn được và cách đã thống nhất:

| Điều không biểu diễn được                                                                                                                                      | Cách xử lý                                                                                                                                                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chỉ mục biểu thức GIN `search_*` dùng `vbloom_search(...)` (4 chỉ mục: `products.name`, `flower_categories.name`, `artisan_profiles.name`, `news_posts.title`) | Chỉ có trong migration; TypeORM bỏ qua chỉ mục biểu thức khi so sánh                                                                                                                                                                                                                                                                         |
| `NULLS NOT DISTINCT` của `cart_variant_batch`, `order_variant_batch`                                                                                           | Entity khai báo `@Unique` cùng tên; thuộc tính chỉ nằm trong migration                                                                                                                                                                                                                                                                       |
| Mặc định `retail_orders.code`                                                                                                                                  | Ghi dạng TypeORM đọc ngược từ CSDL để so sánh khớp; biểu thức thật ở migration                                                                                                                                                                                                                                                               |
| Cột sinh `conversations.requestId/orderId/disputeId/retailOrderId`                                                                                             | Khai báo `generatedType: 'STORED'` + `asExpression`, `insert/update: false`. Schema builder đọc biểu thức từ bảng `typeorm_metadata` mà schema tạo bằng SQL không có, nên ca kiểm tra tự dựng bảng này trong CSDL tạm. **`typeorm migration:generate` trên CSDL thật sẽ báo thiếu `typeorm_metadata`** cho tới khi bảng này được tạo và điền |
| Trigger, hàm PL/pgSQL, kiểu `jsonb`, `num_nonnulls` trong `CHECK`                                                                                              | Thuộc tính của PostgreSQL; liệt kê ở “Phần còn gắn với PostgreSQL” bên dưới                                                                                                                                                                                                                                                                  |

**Nơi SQL thô còn được phép.** Chỉ ba nơi, vì DDL và đặc thù hệ quản trị vốn không có dạng trung lập:

| Nơi                                                          | Vì sao                                                                                                                                               |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [database/migrations/](../apps/api/src/database/migrations/) | Tạo/sửa schema: `CREATE TABLE`, trigger, hàm, tiện ích, chỉ mục từng phần                                                                            |
| [database/seed/](../apps/api/src/database/seed/)             | Dữ liệu demo nạp một lần (vài câu `UPDATE`/`SELECT` thô trong `enrich.ts`, `commercial-phase*.ts`, `run.ts`); không chạy trong luồng phục vụ yêu cầu |
| [database/dialect/](../apps/api/src/database/dialect/)       | Cài đặt PostgreSQL của lớp cách ly: khóa tư vấn, `LISTEN`/`NOTIFY`, `vbloom_search`, `jsonb`, `SELECT 1`                                             |

**Rào chắn tự động.** [no-raw-sql.spec.ts](../apps/api/src/database/dialect/no-raw-sql.spec.ts) đọc mã nguồn `apps/api/src` (bỏ `database/migrations`, `database/seed`, `database/dialect` và `*.spec.ts`) và thất bại nếu thấy `.query(`/`.query<`, `.returning(`, `vbloom_search`, `pg_advisory`, `LISTEN `, `pg_notify` hoặc mã lỗi `23505`. Nó chạy trong `npm test` (vitest, sau bước biên dịch), nên chạy cả trong job `application` của CI qua `npm run check`.

**Lớp cách ly CSDL** ([database/dialect/](../apps/api/src/database/dialect/)): giao diện [DatabaseDialect và ChangeFeed](../apps/api/src/database/dialect/database-dialect.ts), cài đặt PostgreSQL ([postgres-dialect.ts](../apps/api/src/database/dialect/postgres-dialect.ts), [postgres-change-feed.ts](../apps/api/src/database/dialect/postgres-change-feed.ts)) và module toàn cục [dialect.module.ts](../apps/api/src/database/dialect/dialect.module.ts) cấp hai token `DATABASE_DIALECT` và `CHANGE_FEED` qua tiêm phụ thuộc. Đổi hệ quản trị = thêm cài đặt mới và đổi hai `useClass`.

| Phương thức                                | Việc                                                                     | PostgreSQL                                                     | Tương đương MySQL                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `isUniqueViolation(error)`                 | Nhận biết vi phạm duy nhất                                               | SQLSTATE `23505`                                               | `ER_DUP_ENTRY` / errno `1062` (hàm đã nhận cả hai)                                  |
| `acquireTransactionLock(executor, key)`    | Khóa tư vấn theo khóa logic, nhả khi hết giao dịch                       | `pg_advisory_xact_lock(hashtextextended(key, 0))`              | `GET_LOCK(SHA2(key,256), timeout)` + nhả sau commit, hoặc khóa dòng trong bảng khóa |
| `tryAcquireTransactionLock(executor, key)` | Như trên nhưng không chờ                                                 | `pg_try_advisory_xact_lock(...)`                               | `GET_LOCK(..., 0)`                                                                  |
| `accentInsensitiveLike(column, param)`     | Mảnh SQL `LIKE` không phân biệt dấu và hoa thường                        | `vbloom_search(col) LIKE vbloom_search(:q) ESCAPE '\'`         | collation `utf8mb4_0900_ai_ci`; riêng `đ` cần xử lý                                 |
| `jsonArrayContains(column, param)`         | Mảnh SQL “cột JSON mảng số có chứa giá trị” (lọc hoa theo tháng vào mùa) | `CAST(col AS jsonb) @> jsonb_build_array(CAST(:p AS integer))` | `JSON_CONTAINS(col, CAST(:p AS JSON))`                                              |
| `ping()`                                   | Kiểm tra kết nối (`/api/health/ready`)                                   | `SELECT 1`                                                     | `SELECT 1`                                                                          |
| `ChangeFeed.publish/subscribe`             | Báo thay đổi giữa các tiến trình cho SSE hộp thư/thông báo               | `pg_notify` và `LISTEN` trên kết nối riêng                     | Không có; dùng bảng sự kiện + thăm dò hoặc Redis Pub/Sub                            |

**Quy ước viết truy vấn portable.** Khi viết `QueryBuilder`: không `::` ép kiểu, `ILIKE`, `NULLS FIRST/LAST` (dùng cột `CASE WHEN x IS NULL ...`), `FILTER (WHERE ...)` (dùng `SUM(CASE ...)`), `DISTINCT ON`, `ON CONFLICT` (dùng `orIgnore()`/`orUpdate()`), `RETURNING` (chèn rồi đọc lại theo `id`), `now()` của CSDL (dùng `Clock`); tên cột trong chuỗi SQL tự viết phải thoát bằng `connection.driver.escape(...)` thay vì dấu nháy kép viết tay; khóa dòng dùng `lock: { mode: 'pessimistic_write' }`. Chèn “bỏ qua nếu trùng” mà cần biết có ghi hay không dùng [insertIfAbsent](../apps/api/src/modules/payments/insert-if-absent.ts): hàm tự sinh `id` UUID ở ứng dụng, chèn bằng `orIgnore()` rồi đọc lại đúng `id` đó trong cùng giao dịch, vì suy ra từ `generatedMaps` chỉ đúng trên PostgreSQL (MySQL sinh UUID phía client nên dòng bị bỏ qua vẫn có `id` và sẽ ghi nhận tiền hai lần). Với khóa chính tự tăng, hàm dùng số dòng bị ảnh hưởng do driver báo.

### Phần còn gắn với PostgreSQL

Đây là việc phải làm khi chuyển hệ quản trị; không cái nào nằm trong mã nghiệp vụ của service.

| Nhóm                                               | Nơi                                                                                                                                                                                                      | Điều gắn với PostgreSQL                                                                                                                                                                                                             |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Driver, cấu hình kết nối                           | [options.ts](../apps/api/src/database/options.ts), [config.ts](../apps/api/src/config.ts), [e2e-prepare.mjs](../scripts/e2e-prepare.mjs), [kiểm thử demo](../tests/integration/demo-enrichment.test.mjs) | `type: 'postgres'`; `pg.types` cho `timestamp` (OID 1114) và `pg.defaults.parseInputDatesAsUTC`; `loadConfig` chỉ nhận URL `postgres://`; script và test import trực tiếp `pg`                                                      |
| Kiểu cột trong entity                              | các `*.entities.ts`                                                                                                                                                                                      | Tên kiểu PostgreSQL: `timestamptz` (62 cột), `jsonb` (11 cột), `uuid` (150 cột), khóa `identity` của `payout_events`; MySQL cần `datetime`/`json`/`char(36)`/`auto_increment`                                                       |
| Giá trị mặc định khóa chính                        | [migration nền](../apps/api/src/database/migrations/1794700000000-business-schema.ts)                                                                                                                    | `uuid_generate_v4()` của `uuid-ossp`; mọi `CREATE TABLE` và tên chỉ mục là cú pháp PostgreSQL                                                                                                                                       |
| Chỉ mục duy nhất từng phần (10 chỉ mục có `where`) | các entity, ví dụ [phản ánh](../apps/api/src/database/migrations/1794872800000-order-complaints.ts), [điều phối lại](../apps/api/src/database/migrations/1795132000000-order-reallocations.ts)           | MySQL không có; thay bằng cột sinh + chỉ mục duy nhất, hoặc chỉ dựa vào khóa yêu cầu như kiểm tra chính                                                                                                                             |
| `NULLS NOT DISTINCT` (2 ràng buộc)                 | [commerce-integrity](../apps/api/src/database/migrations/1796000000000-commerce-integrity.ts)                                                                                                            | MySQL coi nhiều `NULL` là khác nhau; cần cột chuẩn hóa hoặc kiểm tra trong ứng dụng                                                                                                                                                 |
| Cột sinh của `conversations` (4 cột)               | [messaging.entities.ts](../apps/api/src/modules/messaging/messaging.entities.ts), [migration](../apps/api/src/database/migrations/1795736800000-commercial-messaging.ts)                                 | Cú pháp `GENERATED ALWAYS AS (...) STORED` và biểu thức viết riêng cho PostgreSQL                                                                                                                                                   |
| Chỉ mục biểu thức GIN và hàm `vbloom_search`       | [commercial-integrity](../apps/api/src/database/migrations/1795391200000-commercial-integrity.ts)                                                                                                        | `unaccent`, `pg_trgm`, `gin_trgm_ops`; tương đương MySQL là collation không dấu hoặc cột đã chuẩn hóa                                                                                                                               |
| Trigger và hàm PL/pgSQL (8 trigger, 4 hàm)         | các migration `commercial-*`, `phase3-integrity`                                                                                                                                                         | `*_append_only` (sổ cái, thanh toán, chi trả, hóa đơn, bản sửa tin nhắn), `farm_wallet_provision`, `bid_summary_line`, `rfq_summary_line`: một phần nghiệp vụ nằm trong CSDL nên MySQL cần viết lại trigger hoặc chuyển vào service |
| Ràng buộc `CHECK` và `ALTER` thô                   | [nháp báo giá](../apps/api/src/database/migrations/1794786400000-incomplete-quotation-drafts.ts) và các migration sau                                                                                    | `ALTER COLUMN ... SET/DROP NOT NULL`, `num_nonnulls`; MySQL dùng `MODIFY`, `CHECK` chỉ có từ 8.0.16                                                                                                                                 |
| Hạ tầng                                            | [compose.yaml](../compose.yaml), [CI](../.github/workflows/ci.yml)                                                                                                                                       | Image `postgres:18`, kiểm tra `pg_isready`                                                                                                                                                                                          |

Những phần đã độc lập: truy cập dữ liệu thông thường (repository, `createQueryBuilder` có alias), `orIgnore()` (dịch thành `ON CONFLICT DO NOTHING` hay `INSERT IGNORE` tùy driver), `lock: { mode: 'pessimistic_write' }` (`SELECT ... FOR UPDATE`; `onLocked: 'skip_locked'` cần MySQL 8), sắp xếp NULL bằng `CASE`, tìm không dấu, kênh thông báo, nhận biết lỗi trùng khóa, kiểm tra kết nối. Kết quả rà các mảnh SQL còn nằm trong chuỗi `QueryBuilder` (19/12/2026): chỉ còn hàm chuẩn ANSI (`COALESCE`, `CASE`, `SUM`, `ROUND`, `GREATEST`, `EXISTS`, `LIMIT` trong truy vấn con vô hướng); không còn `::`, `ILIKE`, `NULLS LAST`, `FILTER`, `DISTINCT ON`, `ARRAY_AGG`, toán tử `jsonb`, `now()` hay `RETURNING` ngoài lớp cách ly. Giá trị `SUM`/`COUNT` đọc về chuỗi hoặc số tùy driver nên mã gọi bọc bằng `Number`/`BigInt`.

### Các bước chuyển sang một hệ quản trị thứ hai

1. Thêm driver (ví dụ `mysql2`), đổi `type` và tùy chọn múi giờ trong `options.ts`, nới kiểm tra URL ở `config.ts`; đặt cấu hình `pg` sau điều kiện theo loại CSDL.
2. Đổi tên kiểu cột trong entity (`timestamptz`, `jsonb`, `uuid`, `identity`) sang kiểu của hệ đích; chạy lại ca `database-adapter` để so entity với schema đích.
3. Viết lại migration nền cho hệ đích: sinh lại bằng `typeorm migration:generate` trên CSDL đích hoặc chuyển tay (kiểu `uuid` thành `char(36)`, bỏ `uuid_generate_v4()` vì TypeORM tự sinh UUID ở ứng dụng, bỏ `uuid-ossp`); chuyển phần `ALTER`/`CHECK` các migration sau sang cú pháp đích.
4. Thay các chỉ mục từng phần, `NULLS NOT DISTINCT`, cột sinh và chỉ mục GIN theo bảng trên; viết lại 8 trigger (hoặc chuyển nghiệp vụ vào service) vì sổ cái chỉ-ghi-thêm và ví nhà vườn dựa vào chúng.
5. Viết cài đặt MySQL cho `DatabaseDialect` và `ChangeFeed` (bảng ở trên) và đổi hai `useClass` trong `dialect.module.ts`.
6. Chạy bộ integration trên hệ đích bằng `TEST_DATABASE_URL` mới (các ca khóa, 409, idempotent thanh toán và đồng thời là phần dễ lộ khác biệt nhất), rồi E2E với `E2E_DATABASE_URL` tương ứng; đổi `compose.yaml` và CI sang image của hệ đích.
7. Chuyển dữ liệu hiện có (xuất/nhập, đối chiếu số dòng) là việc vận hành riêng, không nằm trong mã.

## Nền tảng thương mại Phase 0

- [Migration toàn vẹn](../apps/api/src/database/migrations/1795391200000-commercial-integrity.ts) xác thực khóa ngoại trên 19 bảng lõi. Quan hệ đơn, phần phân bổ và lô dùng `RESTRICT`. Phiên, mã đặt lại và các hàng chỉ có ý nghĩa khi còn cha có thể dùng `CASCADE`. Hai liên kết tra cứu tùy chọn tới sản phẩm tham chiếu và nháp gốc dùng `SET NULL` để giữ hành vi xóa của v1.1. Migration dọn phiên, mã đặt lại và thông báo mồ côi. Nếu còn mồ côi ở dữ liệu nghiệp vụ bắt buộc, PostgreSQL từ chối migration để có thể đối soát dữ liệu trước khi thử lại.
- `vbloom_search(text)` chuẩn hóa NFC, bỏ dấu bằng `unaccent`, chuẩn hóa `đ/Đ` và chuyển về chữ thường. API giữ tìm kiếm theo chuỗi con. Nếu cài được `pg_trgm`, PostgreSQL có chỉ mục GIN trên tên sản phẩm, loại hoa, nhà vườn và tiêu đề tin.
- [BackgroundJobs](../apps/api/src/modules/operations/background.module.ts) lấy advisory lock theo giao dịch trên PostgreSQL rồi chạy quét hạn yêu cầu và điều phối lại mỗi 5 giây. Việc dọn phiên, mã, quota và khóa idempotency chạy tối đa một lần mỗi phút, dọn ảnh mỗi giờ, trên tiến trình giữ khóa. Giao dịch của mỗi yêu cầu vẫn khóa bản ghi gốc để xử lý các lệnh đến sát hạn.
- [Interceptor idempotency](../apps/api/src/modules/operations/idempotency.ts) tuần tự hóa theo tài khoản, phương thức, đường dẫn tài nguyên và UUID v4. Hash tính trên JSON có thứ tự khóa ổn định. Lệnh qua `RequestLocker` ghi nghiệp vụ, thông báo và phản hồi thành công trong cùng giao dịch với khóa 24 giờ. Cùng khóa khác nội dung nhận 409. Quyền và trạng thái tài khoản vẫn được kiểm tra trước khi trả kết quả đã lưu.
- [Migration tài khoản](../apps/api/src/database/migrations/1795477600000-commercial-accounts.ts) tách địa chỉ, thông tin xuất hóa đơn và mã xác minh khỏi tài khoản. Chỉ lưu SHA-256 của mã. Chỉ mục riêng phần bảo đảm mỗi tài khoản có tối đa một địa chỉ mặc định dù nhiều thiết bị cùng lưu.

## Nâng cấp thương mại Phase 1

- **Migration [1795564000000-phase1-commercial.ts](../apps/api/src/database/migrations/1795564000000-phase1-commercial.ts) (có khóa ngoại chuẩn và `down()` hoàn tác đầy đủ):** bổ sung `harvestedQty`, `reservedQty`, `deliveredQty` (kèm các ràng buộc `CHECK`) trên `batches`; `allocatedQty` trên `allocation_batches`; kênh sỉ/lẻ/hộp mẫu, `wholesaleTiers`, `totalSold` và bảng `product_variants` trên danh mục; bảng `farm_metrics` (backfill tự động trong migration) và `reviews` (`ReviewsModule`); thông tin ngân hàng trên `artisan_profiles`, hàng đợi hậu kiểm `farm_change_requests` và bảng `farm_staff` cho vai trò `artisan_staff`.
- **Khóa bi quan giữ chỗ & tránh deadlock:** Mọi thao tác giữ/trả chỗ lô trong [batch-capacity.ts](../apps/api/src/modules/orders/batch-capacity.ts) khóa các dòng `Batch` theo thứ tự `id ASC` (`SELECT ... FOR UPDATE`), từ chối bán vượt bằng `409 INSUFFICIENT_BATCH_CAPACITY` và ngăn hạ sản lượng dưới `reservedQty` (`409 BATCH_CAPACITY_BELOW_RESERVED`).
- **Tài sản hình ảnh demo:** Kế hoạch [demo_image_plan.py](../scripts/demo_image_plan.py) bổ sung 18 ảnh thương mại (`sample-*`, `retail-*`, `review-*`, `storefront-*`), tổng 209 JPEG trong `apps/api/seed-assets/generated/`; [commercial-phase1.ts](../apps/api/src/database/seed/commercial-phase1.ts) làm giàu dữ liệu demo Phase 1 không trùng lặp và không động chạm tệp/nội dung người dùng.

## Nâng cấp thương mại Phase 2

- Khóa gốc của cụm đơn vẫn nằm ở dòng yêu cầu báo giá. Phương án cung ứng tách khỏi xử lý đơn. Thanh toán, chuyến giao, kiểm nhận, khiếu nại và điều phối lại dùng khóa gốc trước khi đọc lại trạng thái. Lô và ví khóa theo thứ tự ID khi một thao tác đụng nhiều dòng.
- Tiền mới lưu `BIGINT`, truyền chuỗi trong JSON và phân chia bằng phép half-up trên số nguyên. Lịch sử giao dịch, ký quỹ, yêu cầu/sự kiện chi và chứng từ là bảng append-only có FK hạn chế xóa. Snapshot phí/trả trước gắn với đơn. Hoàn tiền qua sổ ký quỹ tạo bản ghi chờ chi, đóng bằng `refund_payouts` khi kế toán đã chuyển tiền.
- RBAC nhóm theo năng lực BQL. Hai vai trò tài chính và quản trị hệ thống (gồm `admin` lịch sử) dùng TOTP hoặc mã email để xác thực phiên trước các thao tác chi. AES-GCM bảo vệ khóa TOTP và mã nhận hàng. Ảnh biên lai, ảnh bàn giao và ảnh khiếu nại áp dụng quyền tại API ảnh.
- Worker dùng PostgreSQL advisory lock cho hạn cọc 24 giờ, kiểm nhận 48 giờ và hạn phản hồi khiếu nại 24 giờ. Giao hàng theo đơn lịch sử giữ khả năng tương thích; đơn mới áp dụng mốc thanh toán và chuyến có chứng từ. Đối chiếu chi tiết ở [thanh toán](features/payments.md), [logistics](features/logistics.md) và [khiếu nại](features/disputes.md).

## Nâng cấp thương mại Phase 3

- [Báo giá](features/quotations.md) thêm dòng yêu cầu, dòng chào giá và đề nghị chỉnh sửa. Các tổng tiền theo phần việc được chụp tại giao dịch chấp nhận. Phần việc hỗn hợp giữ giá trị riêng, làm căn cứ thanh toán và chứng từ thay cho phép nhân số lượng tổng với một đơn giá đại diện.
- [Bán lẻ](features/retail.md) giữ giỏ và đơn độc lập trong module `retail`. Thanh toán, bút toán và đánh giá tái sử dụng sổ hiện hành với khóa ngoại riêng. Khóa biến thể theo ID rồi khóa lô theo ID. Tác vụ nền dùng cùng khóa điều phối chung để trả tồn hoặc tự quyết toán đơn.
- [Hộp thư](features/messaging.md) dùng PostgreSQL LISTEN/NOTIFY và SSE để truyền cập nhật sau commit, với xác thực cookie và kiểm tra lại phạm vi hội thoại. Một kết nối lắng nghe trên mỗi tiến trình API phục vụ các thẻ đang mở.

## Nâng cấp thương mại Phase 4 & hoàn thiện Phase 3

- **Độ cô lập SSE & thanh toán ngoài khóa:** `InboxStreamService` phân giải danh sách tài khoản tham gia từng hội thoại trước khi gửi SSE thay cho phát quảng bá mọi kết nối. Gọi HTTP cổng thanh toán từ xa (`MoMo`) tách ra sau commit qua `registerAfterCommit` trong `IdempotencyInterceptor` kết hợp bảng append-only `payment_checkout_sessions` và giao dịch bù hoàn tồn kho nếu tạo phiên cổng thất bại.
- **Du lịch nông nghiệp (`TOURISM`, `SM-06`):** Bảng `tour_experiences`, `tour_slots` (`bookedGuests <= maxGuests`) và `tour_bookings` (`TTV-YYMM-XXXX`) dùng khóa bi quan khi giữ suất, tích hợp `TourismSettlementModule` ghi sổ `escrow_ledger`/`farm_wallets` qua `tourBookingId`, hỗ trợ hủy miễn phí hoàn tiền, soát vé QR `BarcodeDetector`/thủ công và giải ngân + mở khóa đánh giá `"Tham quan vườn"` sau giờ kết thúc (`Asia/Ho_Chi_Minh`). Xem [tourism](features/tourism.md).
- **Bảng giá sỉ & thông báo đa kênh (`COMMUNITY`, `NOTIFICATIONS`):** Bảng giá tuần `wholesale_price_entries`, tùy chọn kênh `notification_preferences`, hàng đợi outbox `notification_outbox` dùng `Mailer` (xuất từ `@Global() CommonModule`) + `ZaloSmsAdapter`, và luồng SSE `GET /api/notifications/stream`.
- **Phân tích kinh doanh & vận hành sản xuất (`ANALYTICS`, NĐ 13/2023, Ops):** [AnalyticsService](../apps/api/src/modules/analytics/analytics.service.ts) đối soát 3 kênh 1:1 với sổ cái, phân quyền dữ liệu tài chính BQL và xuất CSV UTF-8 BOM chống injection; [PrivacyService](../apps/api/src/modules/auth/privacy.service.ts) phục vụ xuất JSON cá nhân và ẩn danh an toàn; `HealthController.ready`, `RequestContextMiddleware` (`X-Request-Id`), `MetricsController` (`/api/metrics`) và `OpenApiController` (`/api/openapi.json` chuẩn OpenAPI 3.1.0) hoàn thiện vận hành.

## Ràng buộc khi chốt giao dịch

Áp dụng BR-FARM-01 cho giao dịch mới, tách khỏi điều kiện xuất hiện công khai. Xem [nhà vườn](features/artisans.md#điều-kiện-nhận-giao-dịch). [Migration](../apps/api/src/database/migrations/1796000000000-commerce-integrity.ts) dùng khóa duy nhất `NULLS NOT DISTINCT` của PostgreSQL từ 15 để phân biệt lô trong giỏ và đơn. Chạy `npm run db:migrate` trước khi phục vụ phiên bản mới. Khi có nhiều dòng cùng quy cách khác lô, hạ phiên bản sẽ bị chặn thay vì tự gộp lịch sử. Kiểm tra lại quy cách mẫu cũ vì chỉ đơn vị hộp của sản phẩm đã bật hộp mẫu được đánh dấu tự động. Vé cũ chụp chính sách hủy hiện hành. Cập nhật đồng bộ web và API vì hợp đồng thanh toán và soát vé đã thay đổi.

### Điều kiện nhận đơn và đối chiếu giao hàng (31/12/2026)

Các quyết định này cụ thể hóa [SRS thương mại](srs-commercial.md) cho luồng vận hành. Ngày hẹn, hạn nhận và mốc chốt đơn đều theo `Asia/Ho_Chi_Minh`.

- **Ngày thu hoạch.** [Đặt lẻ đích danh lô](features/retail.md) cần ngày giao từ ngày dự kiến thu hoặc sản lượng thực thu dương do vườn xác nhận. Cho phép thu sớm. Thực thu bằng 0 là hết sản lượng. Khi chưa có ngày dự kiến và chưa xác nhận thực thu thì khách vẫn có thể hỏi sỉ cho tương lai. Tháng có hoa dùng để tìm và gợi ý. Máy chủ kiểm tra lại ngày giao khi chốt giỏ qua mốc 16 giờ.
- **Nhật ký và giao dịch.** Ngày cuối nhận đơn tính cả ngày đó. Quá hạn hoặc đóng sổ dừng nhận mới, giữ QR truy xuất và nghĩa vụ đã nhận. Thu hồi tạm chặn lô, gồm bước thu tiền và xuất hàng tiếp theo. [Quy tắc lô](../apps/api/src/modules/traceability/batch-rules.ts) dùng chung cho API. Cần đối chiếu trước khi giải quyết các đơn bị ảnh hưởng.
- **Phí và hoàn tiền.** Duy trì đơn sỉ 3%, đơn lẻ 5% trên tổng gồm phí giao và vé 5%. Đây là chính sách vận hành của nhóm. [Quyết toán](../apps/api/src/modules/payments/money.ts) dùng `commissionBps` đã lưu của từng giao dịch, tính phí trên số tiền còn lại sau hoàn, làm tròn nửa lên đến đồng. Đơn thu hộ ghi rõ số tiền mặt vườn đã thu. Tiền đến trễ hoặc đến khi giao dịch bị chặn được ghi chờ hoàn để tài chính đối soát.
- **Chuyến giao.** Khóa yêu cầu gốc để tuần tự hóa thao tác thay đổi phân bổ và chuyến. Khi giữ hoặc đổi lô, [dịch vụ giữ chỗ](../apps/api/src/modules/orders/batch-capacity.ts) khóa hợp các lô cũ và mới theo ID, kiểm tra hợp đồng và ghi chênh lệch trong cùng giao dịch. Khi bàn giao cộng dồn sản lượng đã bán, hệ thống khóa dòng `Product` theo thứ tự ID cố định để tránh deadlock giữa hai chuyến đồng thời cùng sản phẩm. [Chi tiết giao](../apps/api/src/modules/orders/delivery-items.ts) tách số theo dòng hợp đồng hoặc theo lô, tính cả chuyến đang mở. Khi chốt thiếu, trừ giá trị từng dòng thực giao để tính phần hoàn. Mỗi phần việc có hạn kiểm nhận riêng.
- **Đọc dữ liệu trong giao dịch.** Trình điều khiển `pg` không chạy song song nhiều truy vấn trên cùng một kết nối `queryRunner`; các đường đọc trả về ngay trong giao dịch dùng helper [readQueries](../apps/api/src/common/queries.ts) ([kiểm thử](../apps/api/src/common/queries.spec.ts)) với hàm gọi lười để tự tuần tự hóa khi dùng chung `queryRunner` nhưng vẫn giữ chạy song song qua pool khi đọc ngoài giao dịch.
- **Vé tham quan.** Khung mở phải đủ thời lượng dịch vụ. Hạn giữ tối đa 15 phút và kết thúc chậm nhất vào cuối khung. [Xử lý thanh toán vé](../apps/api/src/modules/tourism/tourism-settlement.service.ts) khóa suất trước vé, kiểm tra hạn ngay khi ghi nhận tiền và không cấp mã từ thời điểm kết thúc. Khách vẫn có thể báo vườn không đón theo [quy trình sau buổi](features/tourism.md).

Chạy `npm run db:migrate` với [migration chi tiết giao](../apps/api/src/database/migrations/1796400000000-delivery-details.ts) trước khi đưa API và web mới vào phục vụ. Các trường mới cho phép để trống trên dữ liệu trước nâng cấp, gồm nguồn theo dòng, chi tiết mỗi chuyến, lịch hẹn, lý do thay đổi, hạn nhận đơn, quy cách bó đã chốt và dấu thời gian báo chưa nhận. Không suy đoán lượng giao hoặc quy cách cũ từ sản phẩm hiện tại. Điều phối có thể [bổ sung bảng kê](features/logistics.md#đối-chiếu-chuyến-và-chốt-giao-thiếu) một lần cho chuyến cũ có đủ bằng chứng và phần việc còn mở. Dữ liệu đã chốt thiếu căn cứ cần đối chiếu riêng, không tự thay đổi tiền hay tồn quá khứ.

## Quy ước liên kết, hộp thoại và trạng thái rỗng (23/12/2026)

- Không chữ nào gạch chân, kể cả khi trỏ hoặc nhận tiêu điểm ([style.css](../apps/web/src/style.css)): trỏ vào liên kết thì đổi sang `--link-hover` (`#6a48b5`; khu quản trị `#7250c4`; nền tối `var(--lamp)`), còn nút, chip, hàng và thẻ đổi nền hoặc viền; tiêu điểm bàn phím dùng viền `--focus`. Vạch dưới chỉ đánh dấu mục đang chọn. Liên kết dạng `.x a` hoặc có màu riêng cần khai báo màu `:hover`. Mở danh sách ở đầu khối dùng `MoreLink`, đi tới đối tượng liên quan dùng `LinkRow` ([ui.tsx](../apps/web/src/components/ui.tsx)); liên kết trong câu in đậm màu thương hiệu.
- [drawer.tsx](../apps/web/src/components/drawer.tsx): `Drawer` (mặc định 440 px, `size="wide"` 640 px) cho nội dung dài; `Modal` cao theo nội dung cho nội dung ngắn; `MediaDialog` hai cột ảnh và nội dung (Xem nhanh). Cả ba nhận `footer` dính đáy; trên điện thoại `Modal` và `MediaDialog` là tấm từ đáy.
- Trạng thái rỗng trong khối là một hàng gọn (`EmptyState`, `Empty compact`); `size="page"` hoặc `Empty` thường dành cho cả trang trống.
- Trang công khai dùng một bề rộng `--page-width` và lề `--gutter` cho đầu trang, nội dung và chân trang ([style.css](../apps/web/src/style.css)) để mép nội dung thẳng với logo; bài đọc hẹp căn giữa là ngoại lệ.
- Khoảng cách giữa các mục của trang hoa và trang vườn dùng `--section-gap` (64px máy tính, 40px điện thoại).

## Biểu mẫu địa chỉ hành chính 2 cấp, logo phương thức thanh toán và ổn định đầu trang (27/12/2026)

- **Dữ liệu địa giới hành chính (`new-vn-provinces` 3.0.4, MIT):** dùng cho biểu mẫu địa chỉ giao hàng ([vn-locations.ts](../apps/web/src/features/auth/vn-locations.ts)) theo cơ cấu 2 cấp hiện hành của Việt Nam (34 Tỉnh/Thành phố → Phường/Xã), tải lười theo chunk riêng để không tăng gói tải trang chủ và không phụ thuộc API bên ngoài hay CSP. Migration [1796300000000-address-province-and-coords.ts](../apps/api/src/database/migrations/1796300000000-address-province-and-coords.ts) bổ sung `province` và tọa độ tùy chọn `lat`/`lng` cho `saved_addresses`, giữ tương thích ngược với dữ liệu/API cũ còn `district`.
- **Logo phương thức thanh toán cục bộ ([payment-logo.tsx](../apps/web/src/features/payments/payment-logo.tsx)):** dùng tệp SVG vector cục bộ (`apps/web/src/assets/payments/`: MoMo, VNPay, SePay từ `RinNguyens/vnlogos`; VietQR CC0 từ Wikimedia Commons) và huy hiệu COD đồng bộ kích thước, tránh lệ thuộc CDN hay nới CSP `img-src`.
- **Ổn định bố cục & đầu trang ([style.css](../apps/web/src/style.css), [chrome.module.css](../apps/web/src/components/chrome.module.css)):** đặt `scrollbar-gutter: stable` trên `<html>` cho máy tính (`min-width: 768px`, `hover: hover`, `pointer: fine`), bỏ ghi đè chiều cao riêng của `.authHeader` để giữ cùng chiều cao header công khai, và thay các kích thước `100vw` trong hộp thoại/popover bằng `100%`/`100dvw` nhằm tránh xê dịch ngang khi chuyển giữa trang dài có thanh cuộn và trang ngắn không có thanh cuộn.

## Quyết định TK-58…TK-60: bố cục trang chủ (29/12/2026, người dùng duyệt)

| Mã | Quyết định | Lý do |
| --- | --- | --- |
| TK-58 | Thay TK-30, TK-39 và TK-12 trên trang chủ: bỏ hẳn khối “Tháng N ở Tây Tựu” (câu số liệu, vòng mùa, ô ảnh loài); hàng loại hoa đang mùa đặt ở đầu mục “Sắc hoa”. Vòng mùa vẫn dùng ở `/lang-hoa`. | Người dùng quyết định không cần lịch trên trang chủ. Hàng loại hoa đủ để vào danh mục đã lọc; lịch cả năm thuộc trang làng. |
| TK-59 | “Theo một lứa hoa” là cao trào của trang trên nền tối, kể bằng mốc nhật ký có ảnh. `GET /api/home` trả thêm `batches[].milestones`; ưu tiên lứa còn đang chăm. | Truy xuất theo lô là điểm khác biệt của vBloom. Trang chủ không gọi thêm API truy xuất. |
| TK-60 | Trang chủ ưu tiên khách mua hoa: hoa, lứa hoa, người trồng, ghé vườn, đánh giá và mua sỉ, bản đồ. Giá sỉ và tin quá hạn không hiện. | Các mục trước đây lặp cùng một bố cục; tin cho người trồng và giá cũ làm khách mới mất tin tưởng. |

Không thêm thư viện, bảng dữ liệu hay quyền. Chi tiết ở [danh mục hoa](features/catalog.md#trang-chủ-từ-ruộng-đến-tay-bạn-tk-58tk-60-29122026).

## Quyết định TK-61: cặp phông Phudu và Momo Trust Sans (01/01/2027, người dùng duyệt)

| Mã | Quyết định | Lý do |
| --- | --- | --- |
| TK-61 | Thay TK-01: Phudu thay Fraunces ở tiêu đề, Momo Trust Sans thay Be Vietnam Pro ở phần chữ còn lại của web. Không còn chữ nghiêng vì cả hai họ không có kiểu nghiêng. Logo giữ Fraunces và Be Vietnam Pro theo yêu cầu người dùng. | Phudu lấy từ chữ vẽ tay trên biển hiệu Việt Nam, hợp với chợ hoa và làng nghề. Momo Trust Sans làm riêng cho ví MoMo, đủ dấu tiếng Việt, bề rộng gần bằng Be Vietnam Pro nên ít làm đổi bố cục. |

Hóa đơn PDF do API tạo vẫn dùng Be Vietnam Pro ([thanh toán](features/payments.md)). Các bản kế hoạch và nhật ký lát trước ngày này còn nhắc Fraunces và Be Vietnam Pro; đó là mô tả tại thời điểm viết.
