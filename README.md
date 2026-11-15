# vBloom

**Tinh hoa làng nghề, muôn phương lan tỏa.**

Bài tập lớn **INT3306 — Phát triển ứng dụng web, Fall 2026**, thực hiện theo nhóm 3 sinh viên.

vBloom là triển lãm số cho một làng nghề truyền thống: giới thiệu xưởng và sản phẩm, truy xuất quá trình sản xuất theo lô qua QR dùng chung cho các sản phẩm cùng lô, khám phá bản đồ và điều phối các đơn hàng lớn cho nhiều hộ.

Đề cho nhóm tự chọn nghề/làng nghề. Nhóm chọn **làng hoa Tây Tựu (Hà Nội)**: hộ gia đình là các nhà vườn, sản phẩm là hoa, lô sản phẩm là từng lứa hoa. Đặc tả chi tiết nằm ở [SRS](docs/srs.md).

## Trạng thái hiện tại

Repo có SRS 1.1, backend NestJS ESM/PostgreSQL/TypeORM và kiểm thử nghiệp vụ. Frontend React/Vite đã có nền xác thực và triển lãm công khai trên API thật; đang chờ duyệt nhận diện trước màn hình quản lý, báo giá và đơn hàng. Backend hiện có tài khoản, kiểm duyệt, sản phẩm, lô/QR, báo giá, đơn nhiều hộ, bản đồ, tin và thông báo. Mức đáp ứng ghi ở [coverage](docs/coverage.md).

Cần Node **26.13.1**, npm **11.20.0** và Docker có Compose. Sau khi clone, từ gốc repo và khi chưa có `.env`:

```bash
cp .env.example .env
npm ci
npm run db:up
npm run db:migrate
npm run db:seed:demo   # tài khoản BQL, phân loại hoa và dữ liệu demo
npm run dev
```

Mở **http://127.0.0.1:5173** để tham quan triển lãm vBloom. Dữ liệu demo backend ở [mục demo](docs/development.md#dữ-liệu-demo-và-cách-trình-diễn). Trên máy hiện tại, Node 26 đã được cài riêng; cách kích hoạt terminal và toàn bộ lệnh kiểm tra ở [hướng dẫn phát triển](docs/development.md). Không dùng Node 25 có sẵn cho workspace này.

## Bắt đầu

1. Đọc [mục lục tài liệu](docs/README.md), [yêu cầu đã hợp nhất](docs/requirements.md) và [SRS](docs/srs.md).
2. Đối chiếu [tiêu chí chấm điểm](docs/grading.md) và [mức hoàn thành](docs/coverage.md).
3. Đọc mục 12 của SRS: các dòng “Giả định nghiệp vụ” và “Cần xác nhận” là những điểm nhóm cần cho ý kiến sớm.
4. Đọc [kiến trúc](docs/architecture.md) để biết stack và quy ước kỹ thuật.
5. Làm theo [hướng dẫn phát triển](docs/development.md): chạy môi trường đã có, kiểm tra backend bằng API và các bài tích hợp rồi đối chiếu từng luồng với [trang tính năng](docs/features/README.md).

## Tổ chức code

| Thư mục | Trách nhiệm |
| --- | --- |
| [apps/web](apps/web/README.md) | Giao diện và tương tác, chia theo tính năng |
| [apps/api](apps/api/README.md) | API, nghiệp vụ và truy cập dữ liệu, chia theo module |
| [tests](tests/README.md) | Kiểm thử tích hợp và E2E dùng chung |
| [docs](docs/README.md) | Yêu cầu, kiến trúc, giải thích tính năng và cách kiểm tra |
| `scripts/` | Công cụ kiểm tra repo |

Hai ứng dụng nằm chung một npm workspace và chạy sau một địa chỉ gốc; chi tiết ở kiến trúc.

## Làm việc với AI

Agent đọc [AGENTS.md](AGENTS.md) trước khi sửa repo. Hai skill nằm trong `.agents/skills/`: `vcraft-delivery` cho quy trình triển khai và `vcraft-feature-docs` cho tài liệu sau mỗi tác vụ code.

Docs được viết bằng tiếng Việt cho **thành viên nhóm, người dùng cần hiểu tính năng và agent**. Mỗi trang đi từ cách sử dụng đến frontend, backend, dữ liệu và cách kiểm tra. Chỉ dẫn chi tiết nằm trong [quy ước viết docs](docs/documentation.md).

## Kiểm tra khung repo

Cần Python 3.10 trở lên, không cần cài thư viện bên ngoài:

```bash
python scripts/check_repository.py
python -m unittest discover -s scripts/tests -v
```

Đây là kiểm tra cấu trúc và tài liệu. Kiểm tra ứng dụng bằng `npm run check`; kiểm thử trình duyệt bằng `npm run test:e2e` sau khi cài Chromium theo hướng dẫn phát triển. Các kiểm tra hiện tại chứng minh các phần backend và khung đã kiểm; chưa chứng minh toàn bộ sản phẩm đạt tiêu chí chấm điểm.
