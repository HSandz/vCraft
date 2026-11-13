# vCraft

**Tinh hoa làng nghề, muôn phương lan tỏa.**

Bài tập lớn **INT3306 — Phát triển ứng dụng web, Fall 2026**, thực hiện theo nhóm 3 sinh viên.

vCraft là triển lãm số cho một làng nghề truyền thống: giới thiệu xưởng và sản phẩm, truy xuất quá trình sản xuất theo lô qua QR dùng chung cho các sản phẩm cùng lô, khám phá bản đồ và điều phối các đơn hàng lớn cho nhiều hộ.

Đề cho nhóm tự chọn nghề/làng nghề. Nhóm chọn **làng hoa Tây Tựu (Hà Nội)**: hộ gia đình là các nhà vườn, sản phẩm là hoa, lô sản phẩm là từng lứa hoa. Đặc tả chi tiết nằm ở [SRS](docs/srs.md).

## Trạng thái hiện tại

Repo đã có khung tổ chức, đề bài, yêu cầu nghiệm thu, đặc tả yêu cầu phần mềm (SRS, bản đề xuất chờ xác nhận), tài liệu tính năng, hai skill và kiểm tra chất lượng tài liệu. **Chưa có ứng dụng chạy được; chưa chọn framework, cơ sở dữ liệu hoặc thư viện bản đồ.** Các trang tính năng hiện mô tả phạm vi cần làm, không phải chức năng đã hoàn thành.

## Bắt đầu

1. Đọc [mục lục tài liệu](docs/README.md), [yêu cầu đã hợp nhất](docs/requirements.md) và [SRS](docs/srs.md).
2. Đối chiếu [tiêu chí chấm điểm](docs/grading.md) và [mức hoàn thành](docs/coverage.md).
3. Xác nhận các quyết định QĐ-xx ở mục 12 của SRS, rồi chốt stack và ghi quyết định vào [kiến trúc](docs/architecture.md).
4. Đọc [hướng dẫn phát triển](docs/development.md) trước khi triển khai tính năng đầu tiên.

## Tổ chức code

| Thư mục | Trách nhiệm |
| --- | --- |
| [apps/web](apps/web/README.md) | Giao diện và tương tác, chia theo tính năng |
| [apps/api](apps/api/README.md) | API, nghiệp vụ và truy cập dữ liệu, chia theo module |
| [tests](tests/README.md) | Kiểm thử tích hợp và E2E dùng chung |
| [docs](docs/README.md) | Yêu cầu, kiến trúc, giải thích tính năng và cách kiểm tra |
| `scripts/` | Công cụ kiểm tra repo |

Nếu nhóm chọn framework fullstack, có thể điều chỉnh hai thư mục ứng dụng thành một ứng dụng; ghi quyết định vào kiến trúc trước khi phát sinh code.

## Làm việc với AI

Agent đọc [AGENTS.md](AGENTS.md) trước khi sửa repo. Hai skill nằm trong `.agents/skills/`: `vcraft-delivery` cho quy trình triển khai và `vcraft-feature-docs` cho tài liệu sau mỗi tác vụ code.

Docs được viết bằng tiếng Việt cho **thành viên nhóm, người dùng cần hiểu tính năng và agent**. Mỗi trang đi từ cách sử dụng đến frontend, backend, dữ liệu và cách kiểm tra. Chỉ dẫn chi tiết nằm trong [quy ước viết docs](docs/documentation.md).

## Kiểm tra khung repo

Cần Python 3.10 trở lên, không cần cài thư viện bên ngoài:

```bash
python scripts/check_repository.py
python -m unittest discover -s scripts/tests -v
```

Đây là kiểm tra cấu trúc và tài liệu, chưa chứng minh ứng dụng đạt tiêu chí chấm điểm. Lệnh chạy web, API, build và test ứng dụng sẽ được thêm sau khi chọn stack.
