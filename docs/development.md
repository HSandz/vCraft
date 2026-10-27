# Hướng dẫn phát triển

## Trạng thái và môi trường

Chưa có frontend/backend thực thi hoặc dependency manifest. Chưa có lệnh cài đặt, chạy dev, build, migration hay seed ứng dụng. Khi chọn stack, cập nhật phiên bản và lệnh đã chạy được tại đây cùng README của ứng dụng; không đưa lệnh dự kiến vào mục chạy thực tế.

Để kiểm tra khung repo cần Python 3.10 trở lên. CI dùng Python 3.12. Công cụ repo chỉ dùng thư viện chuẩn Python; điều này không quyết định ngôn ngữ backend.

## Quy trình một tác vụ

1. Chọn phạm vi và mã yêu cầu từ [requirements](requirements.md), đọc docs tính năng tương ứng.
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

## CI khung repo hoạt động thế nào

Workflow [Repository checks](../.github/workflows/ci.yml) chạy khi push và pull request. Nó checkout code, chuẩn bị Python, chạy kiểm tra repo rồi chạy kiểm thử của công cụ kiểm tra. Với diff có base hợp lệ, thay đổi code phải đi kèm docs tính năng, kiến trúc hoặc hướng dẫn phát triển. Thay đổi trong module đã đặt tên yêu cầu cập nhật đúng trang tính năng.

`scripts/check_repository.py` kiểm tra file nền tảng, liên kết Markdown nội bộ đến file, metadata cơ bản của hai skill, mã yêu cầu/coverage và hệ số chấm điểm. Không truy cập web để kiểm tra link ngoài; không xác minh anchor heading, chất lượng giải thích hoặc hành vi ứng dụng. Review của người/agent vẫn cần kiểm tra độ đúng và đủ của nội dung.

Kiểm thử công cụ dùng repo tạm để kiểm tra cả trường hợp đúng và lỗi: link hỏng, metadata sai, coverage thiếu, hoặc code thay đổi nhưng docs không cập nhật. Không dùng kết quả này làm bằng chứng kiểm thử các chức năng vCraft.

## Khi triển khai ứng dụng đầu tiên

- Chọn và ghi stack/package manager/runtime; commit lockfile tương ứng.
- Thêm lệnh cài đặt, dev, build, lint và test thực tế; bổ sung CI tương ứng.
- Khai báo biến môi trường trong `.env.example` bằng giá trị mẫu; giữ `.env` thật ngoài Git.
- Thêm cách tạo CSDL, migration và dữ liệu demo sau khi có schema. Tài khoản demo dùng dữ liệu giả, không đưa mật khẩu thật của người dùng vào docs.
- Unit test có thể nằm cạnh module; integration và E2E dùng các thư mục trong `tests/` khi cần.
- Cập nhật docs tính năng về frontend, backend và đường đi của dữ liệu ngay trong cùng tác vụ.
