# Hướng dẫn phát triển

## Trạng thái và môi trường

Chưa có frontend/backend thực thi hoặc dependency manifest. Chưa có lệnh cài đặt, chạy dev, build, migration hay seed ứng dụng. Stack đã chọn ngày 14/11/2026 và ghi ở [kiến trúc](architecture.md); trang này chỉ ghi lệnh vào mục chạy thực tế sau khi lệnh đó đã chạy được trong repo.

Để kiểm tra khung repo cần Python 3.10 trở lên. CI dùng Python 3.12. Công cụ repo chỉ dùng thư viện chuẩn Python; điều này không liên quan tới ngôn ngữ của ứng dụng.

Phiên dựng khung ứng dụng cần thêm, theo [mục 2.3 của kiến trúc](architecture.md#stack): Node.js 26 LTS kèm npm, và Docker để chạy PostgreSQL. Máy dùng để soạn tài liệu ngày 14/11/2026 có Node 25.5.0, chưa đáp ứng yêu cầu của NestJS CLI.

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

## CI khung repo hoạt động thế nào

Workflow [Repository checks](../.github/workflows/ci.yml) chạy khi push và pull request. Nó checkout code, chuẩn bị Python, chạy kiểm tra repo rồi chạy kiểm thử của công cụ kiểm tra. Với diff có base hợp lệ, thay đổi code phải đi kèm docs tính năng, kiến trúc hoặc hướng dẫn phát triển. Thay đổi trong module đã đặt tên yêu cầu cập nhật đúng trang tính năng.

`scripts/check_repository.py` kiểm tra file nền tảng, liên kết Markdown nội bộ đến file, metadata cơ bản của hai skill, mã yêu cầu/coverage và hệ số chấm điểm. Không truy cập web để kiểm tra link ngoài; không xác minh anchor heading, chất lượng giải thích hoặc hành vi ứng dụng. Review của người/agent vẫn cần kiểm tra độ đúng và đủ của nội dung.

Kiểm thử công cụ dùng repo tạm để kiểm tra cả trường hợp đúng và lỗi: link hỏng, metadata sai, coverage thiếu, hoặc code thay đổi nhưng docs không cập nhật. Không dùng kết quả này làm bằng chứng kiểm thử các chức năng vBloom.

## Thứ tự triển khai

Đây là kế hoạch, chưa có phần nào được làm. Mỗi lát cắt là một luồng chạy được từ giao diện tới CSDL và có cách kiểm chứng riêng.

| Thứ tự | Lát cắt | Tính năng | Cần có trước | Kịch bản chứng minh |
| --- | --- | --- | --- | --- |
| 0 | Khung ứng dụng | — | Node 26 LTS, Docker | Lệnh thật trong trang này; CI chạy kiểm thử ứng dụng |
| 1 | Tài khoản và kiểm duyệt nhà vườn | `auth`, phần đăng ký và duyệt của `artisans`, tải ảnh minh chứng | 0 | Phần lõi của KB-05; xem [luồng đầu tiên](#luong-dau-tien) |
| 2 | Báo giá, phương án, đơn hàng, giao hàng | `quotations`, `orders` | 1; phân loại hoa và sản phẩm đang hiển thị, ban đầu lấy từ dữ liệu khởi tạo | KB-03, KB-04, KB-06 |
| 3 | Sản phẩm, lô, nhật ký, QR | `catalog`, `traceability`, phần ảnh còn lại | 1 | KB-02 |
| 4 | Hồ sơ công khai và bản đồ | phần công khai của `artisans`, `village-map` | 1 | KB-01, phần còn lại của KB-05 |
| 5 | Tin cộng đồng | `community` | 1 | KB-07 |
| 6 | Hoàn thiện | Bộ nhận diện, responsive, 200 sản phẩm demo, rà chín tiêu chí | 2 đến 5 | KB-01 đến KB-07 trên dữ liệu demo |

Sau lát cắt 1, các lát cắt 2, 3 và 4–5 không phụ thuộc nhau về giao diện, nên ba thành viên làm song song được. Điểm chung cần thống nhất sớm là thực thể phân loại hoa và sản phẩm: lát cắt 2 cần chúng để tìm nhà vườn phù hợp (QĐ-02), lát cắt 3 mới làm màn hình quản lý. Lát cắt 2 đi trước vì luồng báo giá chiếm phần lớn rủi ro nghiệp vụ và là nơi thể hiện yêu cầu khóa bản ghi của Đề §4.2.

## Phiên triển khai đầu tiên

### Bước 0: dựng khung ứng dụng

Việc cần làm, theo [kiến trúc](architecture.md):

1. Kiểm tra các điểm tương thích ở mục 2.3 của kiến trúc bằng tài liệu của đúng phiên bản, rồi ghim phiên bản.
2. Tạo npm workspace với `apps/web` (React, Vite) và `apps/api` (NestJS, TypeORM); commit lockfile.
3. Cấu hình PostgreSQL cho phát triển và cho kiểm thử, `.env.example`, migration đầu tiên.
4. Dựng các phần dùng chung mà mọi tính năng cần: định dạng lỗi (KT-02), guard phiên và quyền (KT-03, KT-04), kiểm tra dữ liệu (KT-05), lớp `fetch` dùng chung và định tuyến có trang “không tìm thấy” ở frontend.
5. Thêm lint, kiểm thử đơn vị, kiểm thử tích hợp và build vào CI.

Bước 0 xong khi một người mới clone repo làm theo trang này thì chạy được web, API và bộ kiểm thử; các lệnh đó được ghi vào đây, vào `apps/web/README.md` và `apps/api/README.md`; CI chạy xanh.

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
