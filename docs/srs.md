# Đặc tả yêu cầu phần mềm (SRS) — vBloom Hoa Tây Tựu

> **Phiên bản 1.1, ngày 14/11/2026. Trạng thái: dùng được làm căn cứ triển khai.** Các điểm đề chưa quy định đã được chốt hoặc ghi thành giả định nghiệp vụ ở [mục 12](#quyet-dinh); mục đó cũng nêu những điểm còn cần nhóm xác nhận.
>
> Backend đã có nghiệp vụ; frontend đã reset về khung và chưa triển khai lại; mức đáp ứng hiện tại ở [coverage](coverage.md). Tài liệu này mô tả điều hệ thống phải làm và cách nghiệm thu; không dùng làm mô tả code, API hay schema hiện tại. Stack và quy ước kỹ thuật nằm ở [kiến trúc](architecture.md); thứ tự triển khai và luồng làm đầu tiên nằm ở [hướng dẫn phát triển](development.md).

## Mục lục

1. [Giới thiệu](#muc-1)
2. [Bối cảnh làng hoa Tây Tựu](#muc-2)
3. [Tổng quan sản phẩm](#muc-3)
4. [Vai trò và quyền hạn](#muc-4)
5. [Mô hình nghiệp vụ](#muc-5)
6. [Quy tắc chung](#muc-6)
7. [Yêu cầu chức năng](#muc-7)
   - 7.1 [Tài khoản, phiên và phân quyền](#auth)
   - 7.2 [Hồ sơ nhà vườn và kiểm duyệt hộ](#artisans)
   - 7.3 [Trưng bày hoa và danh mục](#catalog)
   - 7.4 [Nhật ký sản xuất và truy xuất theo lô](#traceability)
   - 7.5 [Yêu cầu báo giá và chào giá](#quotations)
   - 7.6 [Điều phối đơn hàng cho nhiều hộ](#orders)
   - 7.7 [Bản đồ tham quan làng hoa](#village-map)
   - 7.8 [Tin tức cộng đồng](#community)
   - 7.9 [Ảnh và đa phương tiện](#media)
   - 7.10 [Thông báo trong ứng dụng](#notifications)
8. [Yêu cầu chất lượng theo tiêu chí chấm](#muc-8)
9. [Yêu cầu tổ chức](#muc-9)
10. [Dữ liệu demo và kịch bản nghiệm thu đầu cuối](#muc-10)
11. [Ngoài phạm vi](#muc-11)
12. [Quyết định, giả định và điểm cần xác nhận](#quyet-dinh)
13. [Ma trận truy vết](#muc-13)

<a id="muc-1"></a>

## 1. Giới thiệu

### 1.1 Mục đích và người đọc

Tài liệu cụ thể hóa đề bài “vCraft” (INT3306, Fall 2026; nhóm đặt tên sản phẩm là vBloom) cho chủ đề nhóm đã chọn: **làng hoa Tây Tựu**. Người đọc là ba thành viên nhóm, agent hỗ trợ triển khai và người nghiệm thu. Sau khi đọc, người triển khai phải biết: ai được làm gì, hệ thống phản hồi thế nào ở luồng chính và ngoại lệ, đối tượng nghiệp vụ có trạng thái nào, và kiểm tra bằng cách nào để kết luận một yêu cầu đã đạt.

### 1.2 Phạm vi

Trong phạm vi: triển lãm số giới thiệu nhà vườn và hoa; nhật ký sản xuất và mã QR theo lô; bản đồ tham quan; yêu cầu báo giá, chào giá và điều phối đơn sỉ cho nhiều hộ; kiểm duyệt nhà vườn; tin tức cộng đồng; các yêu cầu chất lượng theo chín tiêu chí chấm.

Ngoài phạm vi được liệt kê ở [mục 11](#muc-11). SRS không quy định công nghệ; framework, cơ sở dữ liệu, thư viện bản đồ và QR đã chọn được ghi ở [kiến trúc](architecture.md).

### 1.3 Nguồn và thứ tự ưu tiên

| Thứ tự | Nguồn | Vai trò |
| --- | --- | --- |
| 1 | [Đề gốc](assignment/original.md), bản chép đối chiếu ngày 01/11/2026 | Quyết định cuối cùng khi có mâu thuẫn |
| 2 | [Ghi chú gốc](assignment/notes.md) | Bổ sung định hướng; không thay đề |
| 3 | [Yêu cầu đã hợp nhất](requirements.md) | Danh mục mã yêu cầu ổn định (ORG-01 … TEC-05) |
| 4 | Tài liệu này | Chi tiết hóa từng mã theo bối cảnh Tây Tựu, thêm quy tắc và tiêu chí nghiệm thu |
| 5 | [Tiêu chí chấm](grading.md) | Hệ số G01–G09 và bằng chứng cần chuẩn bị |

SRS không sửa đề, không đổi hệ số và không tự nâng một đề xuất thành yêu cầu của giảng viên. Khi viết bản này **không truy cập được Google Docs của đề** để đối chiếu lại sau ngày 01/11/2026; nếu đề đã thay đổi, cần cập nhật bản chép trước rồi rà lại SRS.

### 1.4 Quy ước

| Ký hiệu | Ý nghĩa |
| --- | --- |
| **Bắt buộc** | Phải có để nghiệm thu; lấy trực tiếp từ đề hoặc tiêu chí chấm |
| **Nên** | Làm khi còn thời gian; tăng chất lượng nhưng không chặn nghiệm thu |
| **Tùy chọn** | Mở rộng, chỉ làm khi nhóm quyết định |
| `[Đề]` `[Ghi chú]` `[Tiêu chí]` | Nội dung có nguồn trực tiếp |
| `[Đề xuất]` | Phương án của nhóm cho điểm đề chưa quy định, không phải yêu cầu của giảng viên; mã QĐ-xx trỏ tới [mục 12](#quyet-dinh), nơi ghi phương án đó đã chốt, là giả định nghiệp vụ hay còn cần xác nhận |
| ORG-01 … TEC-05 | Mã yêu cầu, giữ nguyên từ [requirements.md](requirements.md) |
| QT-xx-nn | Quy tắc nghiệp vụ |
| `NT-<mã yêu cầu>-n` | Tiêu chí nghiệm thu của yêu cầu đó, ví dụ NT-TRC-02-3 |
| KB-nn | Kịch bản nghiệm thu đầu cuối |

Mọi quy tắc về ngày giờ dùng giờ Việt Nam (UTC+7) và thời gian của máy chủ. Tiền là đồng Việt Nam, số nguyên. Các con số ngưỡng (kích thước ảnh, số mục mỗi trang, thời hạn phiên…) là `[Đề xuất]` theo QĐ-14.

Trường ghi là “ngày” (ngày cần giao, ngày giao được, ngày hết hiệu lực, ngày thực hiện mốc, ngày giao thực tế…) là ngày lịch theo giờ Việt Nam, không kèm giờ. Một hạn tính theo ngày còn hiệu lực đến hết 23:59:59 của ngày đó. “Ngày hiện tại” là ngày lịch tại Việt Nam lúc máy chủ nhận yêu cầu. Riêng hạn nhận chào giá là một thời điểm có giờ phút `[Đề xuất, QĐ-23]`.

### 1.5 Thuật ngữ

| Thuật ngữ trong đề | Thuật ngữ trong SRS | Giải thích theo bối cảnh Tây Tựu |
| --- | --- | --- |
| Hộ gia đình / Nghệ nhân (Artisan) | **Nhà vườn** | Hộ trồng hoa trong làng, đã được BQL duyệt |
| Xưởng | **Vườn hoa** | Ruộng, vườn, nhà lưới nơi hộ trồng và đón khách |
| Khách hàng (Buyer / Tourist) | **Khách mua**, **Khách tham quan** | Khách mua là một **thành viên** đang mua hàng (không phải loại tài khoản riêng); khách tham quan xem không cần đăng nhập |
| Quản trị viên (Admin), BQL | **BQL** | Ban quản lý làng hoa (hội làng nghề hoặc chính quyền phường) |
| Sản phẩm | **Sản phẩm hoa** | Một mặt hàng hoa của một nhà vườn, ví dụ “Cúc pha lê vàng cắt cành” |
| Lô sản phẩm | **Lô hoa** (lứa hoa) | Một lứa trồng của một sản phẩm, từ làm đất đến xuất vườn |
| Mốc thời gian | **Mốc nhật ký** | Một công đoạn có ngày thực hiện và ảnh chứng minh |
| Landing Page | **Trang truy xuất** | Trang công khai kể câu chuyện và quy trình của một lô |
| Quote Request | **Yêu cầu báo giá** (YCBG) | Đề nghị mua sỉ của khách mua |
| Bidding | **Chào giá** | Nhà vườn đưa đơn giá, số lượng và ngày giao; không phải đấu giá tăng dần |
| — | **Phương án cung ứng** | Cách chia số lượng của một YCBG cho nhiều nhà vườn, do BQL lập |
| — | **Đơn hàng**, **Phần phân bổ** | Đơn hình thành khi khách chấp nhận; mỗi phần phân bổ là phần việc của một nhà vườn |

<a id="muc-2"></a>

## 2. Bối cảnh làng hoa Tây Tựu

Các dữ kiện dưới đây lấy từ báo chí và trang du lịch, chỉ dùng làm bối cảnh thiết kế. Số liệu khác nhau theo nguồn và năm; không dùng làm dữ liệu demo “đã xác minh”.

- **Địa bàn**: phường Tây Tựu, thành phố Hà Nội, cách trung tâm khoảng 13 km. Trước ngày 01/7/2025 thuộc quận Bắc Từ Liêm; phường mới hình thành từ phần lớn phường Tây Tựu, phường Minh Khai cũ và một phần xã Kim Chung ([Luật Việt An](https://luatvietan.vn/thanh-lap-cong-ty-tai-phuong-tay-tuu.html)).
- **Nghề**: trồng hoa từ khoảng năm 1930, phát triển mạnh từ thập niên 1990; tháng 3/2017 được công nhận “Làng nghề truyền thống Hà Nội”; gần 2.000 hộ tham gia ([VinWonders](https://vinwonders.com/vi/wonderpedia/news/lang-hoa-tay-tuu-ha-noi/), [VnBusiness](https://vnbusiness.vn/phat-trien-thuong-hieu-lang-nghe-gan-voi-bao-ve-moi-truong-o-thu-phu-hoa-ha-noi.html)).
- **Quy mô**: khoảng 350 ha trồng hoa tại phường và khoảng 500 ha thuê ở vùng lân cận theo bài báo năm 2025; năm 2021 hợp tác xã ghi nhận 284,9 ha ([Nông nghiệp và Môi trường](https://nongnghiepmoitruong.vn/lang-hoa-tay-tuu-goi-xuan-ve-i418811.html)).
- **Hoa**: cúc, hồng và ly là chủ lực; ngoài ra có thược dược, đồng tiền, violet, cát tường, cúc họa mi, lay ơn, loa kèn. Cúc thu hoạch sau 70–90 ngày, ly khoảng ba tháng (VnBusiness, Nông nghiệp và Môi trường, VinWonders ở trên).
- **Tiêu thụ**: thương lái mua tại vườn; chợ hoa đêm họp khoảng 22 giờ đến 5 giờ sáng ([Xanh SM](https://www.greensm.com/vn-vi/news/cho-hoa-tay-tuu)); cao điểm Tết, 8/3, 20/10, 20/11.
- **Tham quan**: khách đi dạo ruộng hoa, chụp ảnh, trò chuyện với chủ vườn, mua hoa tại vườn; cần xin phép chủ vườn và không tự ý hái hoa (VinWonders).

| Đặc điểm của Tây Tựu | Hệ quả cho yêu cầu |
| --- | --- |
| Hoa tươi, trồng theo lứa ngắn ngày | “Lô” là một lứa trồng; nhật ký đi từ làm đất đến xuất vườn; lô có ngày kết thúc |
| Giá thay đổi theo ngày và mùa lễ | Giá niêm yết là giá tham khảo có ngày cập nhật; chào giá có thời hạn hiệu lực |
| Bán sỉ theo cành, bó, chậu cho sự kiện có ngày cố định | YCBG có số lượng, đơn vị, ngày cần giao; ngày giao của từng hộ được theo dõi |
| Mỗi hộ có diện tích nhỏ | Đơn lớn thường vượt khả năng một hộ, cần BQL chia cho nhiều hộ |
| Khách đến ngắm, chụp ảnh theo mùa hoa | Bản đồ cho biết vườn nào đang đón khách và có hoạt động gì |
| Chủ vườn cập nhật ngoài ruộng bằng điện thoại | Ghi nhật ký và tải ảnh phải làm được trên màn hình nhỏ |
| Phụ thuộc điện, nước, vật tư, thời tiết | Tin cộng đồng có chuyên mục giá vật tư, lịch cúp điện, chính sách, thời tiết |

<a id="muc-3"></a>

## 3. Tổng quan sản phẩm

vBloom Hoa Tây Tựu là “triển lãm số” của làng hoa. Mỗi nhà vườn có không gian riêng để kể chuyện nghề, trưng bày hoa và công khai quá trình trồng từng lô. Khách tham quan tìm vườn trên bản đồ. Khách mua sỉ gửi yêu cầu báo giá; các nhà vườn chào giá; BQL chia đơn lớn cho nhiều hộ và theo dõi đến khi giao.

| Tên tính năng (dùng trong code và docs) | Nội dung | Mã yêu cầu |
| --- | --- | --- |
| `auth` | Tài khoản, phiên, phân quyền | SEC-01 |
| `artisans` | Hồ sơ nhà vườn, kiểm duyệt hộ | ART-01, ADM-01 |
| `catalog` | Trưng bày, danh mục, sản phẩm hoa, ảnh | OVR-01, BUY-01, ART-02, MED-01 |
| `traceability` | Lô hoa, nhật ký, QR, trang truy xuất | TRC-01, TRC-02 |
| `quotations` | Yêu cầu báo giá, chào giá, chấp nhận | BUY-02, QUO-01, QUO-02, QUO-03 |
| `orders` | Phương án cung ứng, phần phân bổ, tiến độ, giao hàng | OVR-02, ORD-01 |
| `village-map` | Ghim vườn hoa, thông tin tham quan | MAP-01, MAP-02 |
| `community` | Tin tức cộng đồng | ADM-02 |

Các màn hình chính theo người dùng (tên gọi nghiệp vụ, chưa phải thiết kế giao diện):

| Người dùng | Màn hình |
| --- | --- |
| Mọi người | Trang chủ triển lãm, Danh mục hoa, Chi tiết sản phẩm, Danh sách và trang nhà vườn, Bản đồ làng hoa, Trang truy xuất lô, Tin tức công khai, Đăng nhập, Đăng ký |
| Thành viên (khi mua) | Yêu cầu báo giá của tôi, Tạo yêu cầu, Chi tiết yêu cầu (chào giá, phương án), Đơn hàng của tôi, Mở nhà vườn |
| Nhà vườn (thành viên có nhà vườn, “Kênh nhà vườn”) | Hồ sơ nhà vườn, Sản phẩm, Lô hoa và nhật ký, Yêu cầu nhận được, Chào giá của tôi, Phần việc được giao, Tin cộng đồng |
| BQL | Duyệt nhà vườn, Tài khoản, Phân loại hoa, Yêu cầu cần điều phối, Đơn hàng, Tin cộng đồng |

<a id="muc-4"></a>

## 4. Vai trò và quyền hạn

Đề nêu ba vai trò nghiệp vụ. SRS dùng **một tài khoản thành viên chung**: mọi người tự đăng ký đều là **thành viên**, mua hàng như nhau; thành viên có thể **mở nhà vườn** (như mở shop) để có thêm quyền nhà vườn mà không mất quyền mua. Khách tham quan là người xem không đăng nhập. BQL và người giao hàng là tài khoản nội bộ, không mua hàng `[Đề xuất, QĐ-10, QĐ-22; đã chốt 12/12/2026, xem [kế hoạch 003](../plans/003-unified-accounts.md)]`.

| Vai trò | Cách có tài khoản | Mục tiêu chính |
| --- | --- | --- |
| Khách tham quan (không đăng nhập) | Không cần | Xem hoa, nhà vườn, bản đồ, trang truy xuất, tin công khai |
| Thành viên | Tự đăng ký (email, mật khẩu, họ tên, đồng ý chính sách) | Gửi yêu cầu báo giá, chọn chào giá hoặc phương án, theo dõi đơn, mua, đặt tham quan, đánh giá |
| Nhà vườn (thành viên có nhà vườn) | Thành viên đã xác minh email nộp hồ sơ “Mở nhà vườn” và được BQL duyệt; hoặc được chủ nhà vườn thêm làm nhân viên theo email | Mọi quyền của thành viên, thêm quản lý hồ sơ, sản phẩm, lô, nhật ký; chào giá; thực hiện phần việc |
| BQL, người giao hàng | Được tạo sẵn khi cài đặt hệ thống hoặc do Super Admin cấp; không tự đăng ký | Duyệt hộ, lập phương án cung ứng, theo dõi đơn, đăng tin; giao hàng. Không mua hàng |

Trong phần còn lại của SRS, “khách mua” nghĩa là một **thành viên đang đóng vai người mua** trong giao dịch; không phải loại tài khoản riêng. “Nhà vườn” ở các mục nghiệp vụ nghĩa là thành viên có nhà vườn Hoạt động (chủ hoặc nhân viên) khi thao tác ở Kênh nhà vườn.

Ma trận quyền. “Của mình” nghĩa là chỉ trên dữ liệu thuộc tài khoản đó; ô “–” nghĩa là bị từ chối ở backend, không chỉ ẩn nút. Cột Nhà vườn là quyền **thêm** của thành viên có nhà vườn Hoạt động; mọi quyền ở cột Thành viên vẫn giữ nguyên, trừ trên chính nhà vườn của mình (QT-TK-11). Nhà vườn Chờ duyệt, Bị từ chối hoặc Tạm ngưng chỉ có các quyền ở bảng “Quyền theo trạng thái nhà vườn” tại [mục 7.1](#auth).

| Thao tác | Khách tham quan | Thành viên | Nhà vườn (thêm quyền) | BQL |
| --- | --- | --- | --- | --- |
| Xem trưng bày, nhà vườn, bản đồ, trang truy xuất, tin công khai | Có | Có | Có | Có |
| Mở nhà vườn (nộp hồ sơ), cần email đã xác minh; mỗi tài khoản tối đa một nhà vườn | – | Có | – | – |
| Xem tin nội bộ làng nghề | – | – | Có | Có |
| Sửa hồ sơ nhà vườn, thông tin tham quan, vị trí | – | – | Của mình | Chỉ qua tạm ngưng nhà vườn (QT-HS-07) |
| Tạo, sửa, ẩn sản phẩm hoa | – | – | Của mình | Chỉ qua tạm ngưng nhà vườn (QT-HS-07) |
| Tạo lô, ghi mốc nhật ký, công bố, đóng lô, tải QR | – | – | Của mình | Thu hồi lô vi phạm |
| Tạo, gửi, hủy yêu cầu báo giá; đóng sớm nhận chào giá; nhờ BQL điều phối | – | Của mình (không gửi tới nhà vườn của mình) | Giữ nguyên quyền thành viên | Chỉ hủy, kèm lý do |
| Xem yêu cầu báo giá | – | Của mình | Của mình và yêu cầu nhà vườn mình được nhận | Tất cả |
| Nộp, sửa, rút chào giá; từ chối tham gia | – | – | Của nhà vườn mình, trừ yêu cầu do chính mình tạo | – |
| Xem chào giá | – | Của yêu cầu mình | Của mình | Tất cả |
| Chấp nhận chào giá hoặc phương án; từ chối phương án | – | Của yêu cầu mình | – | – |
| Lập và gửi phương án cung ứng | – | – | – | Có, sau khi khách mua nhờ điều phối |
| Bắt đầu, cập nhật tiến độ, ghi nhận giao phần phân bổ | – | – | Phần của mình | – |
| Xem đơn hàng | – | Của mình (đủ mọi phần) | Chỉ phần của mình | Tất cả |
| Hủy đơn sau khi khách đã chấp nhận | – | – | – | Có, kèm lý do |
| Hủy riêng một phần phân bổ chưa giao (QT-PB-20) | – | – | – | Có, kèm lý do |
| Duyệt, từ chối, tạm ngưng nhà vườn; tạm khóa tài khoản | – | – | – | Có |
| Quản lý phân loại hoa, tin cộng đồng | – | – | – | Có |

<a id="muc-5"></a>

## 5. Mô hình nghiệp vụ

Sơ đồ dưới là mô hình khái niệm để thống nhất cách hiểu, **không phải schema**. Tên bảng, khóa và cách lưu do bước thiết kế quyết định.

```mermaid
erDiagram
    TAI_KHOAN ||--o| NHA_VUON : "sở hữu"
    NHA_VUON ||--o{ CHUNG_NHAN : "có"
    NHA_VUON ||--o{ SAN_PHAM_HOA : "đăng"
    PHAN_LOAI_HOA ||--o{ SAN_PHAM_HOA : "gồm"
    SAN_PHAM_HOA ||--o{ LO_HOA : "có các lứa"
    LO_HOA ||--o{ MOC_NHAT_KY : "ghi"
    TAI_KHOAN ||--o{ YEU_CAU_BAO_GIA : "khách mua tạo"
    YEU_CAU_BAO_GIA ||--o{ LOI_MOI : "gửi tới"
    NHA_VUON ||--o{ LOI_MOI : "nhận"
    LOI_MOI ||--o| CHAO_GIA : "được trả lời bằng"
    YEU_CAU_BAO_GIA ||--o{ PHUONG_AN_CUNG_UNG : "BQL lập"
    PHUONG_AN_CUNG_UNG ||--|{ DONG_PHUONG_AN : "gồm"
    CHAO_GIA ||--o{ DONG_PHUONG_AN : "được chọn trong"
    YEU_CAU_BAO_GIA ||--o| DON_HANG : "thành đơn khi chấp nhận"
    DON_HANG ||--|{ PHAN_PHAN_BO : "chia thành"
    NHA_VUON ||--o{ PHAN_PHAN_BO : "thực hiện"
    PHAN_PHAN_BO }o--o{ LO_HOA : "lấy hoa từ"
```

Các quan hệ cần nhớ:

- Một nhà vườn có nhiều sản phẩm hoa; một sản phẩm có nhiều lô theo thời gian; mỗi lô thuộc đúng một sản phẩm và một nhà vườn `[Đề xuất, QĐ-05]`.
- Mỗi lô có đúng một mã QR. Mọi bó, cành, chậu xuất từ lô đó dùng chung mã này `[Đề §4.1]`.
- Một YCBG nhận nhiều chào giá, mỗi nhà vườn tối đa một chào giá còn hiệu lực.
- Khi khách chấp nhận, YCBG trở thành một đơn hàng gồm một hoặc nhiều phần phân bổ, mỗi phần của một nhà vườn `[Đề §2, Ghi chú]`.
- Phần phân bổ có thể liên kết với các lô hoa dùng để giao hàng. Lô, đơn hàng và phần phân bổ là ba khái niệm khác nhau, không đồng nhất.

<a id="muc-6"></a>

## 6. Quy tắc chung

| Mã | Quy tắc | Mức | Nguồn |
| --- | --- | --- | --- |
| QT-CH-01 | Mọi thao tác ghi được backend kiểm tra theo thứ tự: đã đăng nhập, tài khoản còn hoạt động, đúng vai trò, đúng chủ sở hữu, đối tượng đang ở trạng thái cho phép, dữ liệu hợp lệ. Thiếu một điều kiện thì từ chối và không thay đổi dữ liệu. | Bắt buộc | Tiêu chí 7, AGENTS |
| QT-CH-02 | Phản hồi lỗi phân biệt được năm loại: chưa đăng nhập, không đủ quyền, không tìm thấy, dữ liệu không hợp lệ (kèm trường sai), xung đột trạng thái hoặc phiên bản. Giao diện hiển thị thông báo tiếng Việt tương ứng và cách khắc phục. | Bắt buộc | Tiêu chí 6, 7 |
| QT-CH-03 | Dữ liệu nghiệp vụ được lưu ở máy chủ. Tải lại trang, đổi thiết bị hay đăng nhập lại vẫn thấy cùng dữ liệu. Không dùng state trình duyệt thay cho lưu trữ. | Bắt buộc | AGENTS |
| QT-CH-04 | Trạng thái của hồ sơ, lô, YCBG, chào giá, phương án, đơn và phần phân bổ chỉ đổi qua các chuyển tiếp được định nghĩa trong tài liệu này. Client không gửi trực tiếp trạng thái đích tùy ý. | Bắt buộc | Đề §4.2 |
| QT-CH-05 | Mọi màn hình có dữ liệu từ máy chủ đều có bốn trạng thái: đang tải, rỗng (kèm gợi ý việc nên làm), lỗi (kèm thử lại), thành công. | Bắt buộc | Tiêu chí 2, 3 |
| QT-CH-06 | Thao tác không hoàn tác được (gửi yêu cầu, nhờ BQL điều phối, chấp nhận, ghi nhận đã giao, hủy, công bố lô, đóng lô, từ chối hộ) phải có bước xác nhận nêu rõ hệ quả. | Bắt buộc | Tiêu chí 2 |
| QT-CH-07 | Hệ thống lưu lịch sử chuyển trạng thái của YCBG, đơn, phần phân bổ và hồ sơ duyệt hộ: thời điểm, người thực hiện, trạng thái trước và sau, lý do nếu có. | Nên | Đề xuất |
| QT-CH-08 | Dữ liệu demo được đánh dấu rõ là demo; không đưa dữ liệu cá nhân thật, mật khẩu hay khóa bí mật vào repo và tài liệu. | Bắt buộc | AGENTS |

<a id="muc-7"></a>

## 7. Yêu cầu chức năng

<a id="auth"></a>

### 7.1 Tài khoản, phiên và phân quyền (`auth`)

Yêu cầu: **SEC-01** (Bắt buộc theo tiêu chí 7). Nền tảng cho mọi tính năng còn lại.

**Luồng chính**

1. Người dùng tự đăng ký chỉ với email, mật khẩu, họ tên và đồng ý chính sách quyền riêng tư (bắt buộc). Tài khoản là **thành viên**, Hoạt động ngay, đăng nhập luôn `[Đề xuất, QĐ-10; đã chốt 12/12/2026]`. Số điện thoại hỏi sau, khi lưu địa chỉ, thanh toán hoặc nộp hồ sơ nhà vườn.
2. Thành viên muốn bán hoa chọn “Mở nhà vườn”: cần email đã xác minh, nộp hồ sơ theo [mục 7.2](#artisans); chỉ dùng được chức năng nhà vườn sau khi BQL duyệt. Trong lúc đó vẫn mua hàng bình thường.
3. Chủ nhà vườn thêm nhân viên bằng email của một thành viên đã có tài khoản (chưa thuộc nhà vườn nào); nhân viên giữ nguyên quyền thành viên.
4. Người dùng đăng nhập, hệ thống tạo phiên. Thành viên về không gian “Mua hàng”; thành viên có nhà vườn thấy thêm nút “Kênh nhà vườn”; BQL và người giao hàng về màn hình nội bộ.
5. Người dùng đăng xuất; phiên bị hủy ở máy chủ.

**Trạng thái tài khoản** `[Đề xuất, QĐ-22]`

Tài khoản chỉ có hai trạng thái. Trạng thái nhà vườn (Chờ duyệt, Bị từ chối, Hoạt động, Tạm ngưng) là thuộc tính riêng của nhà vườn, xem [mục 7.2](#artisans).

| Trạng thái | Áp dụng | Đăng nhập | Quyền |
| --- | --- | --- | --- |
| Hoạt động | Mọi tài khoản | Được | Đầy đủ theo vai trò; quyền nhà vườn tùy trạng thái nhà vườn |
| Tạm khóa | Thành viên | Không | Không; thông báo liên hệ BQL. Nhà vườn do tài khoản này sở hữu bị ẩn |

**Hai loại tạm khóa**

| | Tạm khóa tài khoản | Tạm ngưng nhà vườn |
| --- | --- | --- |
| Đối tượng | Một tài khoản (thành viên) | Một nhà vườn |
| Đăng nhập | Không; phiên bị hủy | Chủ và nhân viên vẫn đăng nhập, vẫn mua hàng như thành viên |
| Nhà vườn | Nhà vườn sở hữu bị ẩn; chào giá đang nộp hết hiệu lực; yêu cầu mở của người đó bị hủy; phiên nhân viên của vườn đó đóng | Hồ sơ, sản phẩm, ghim bản đồ bị ẩn; chào giá đang nộp hết hiệu lực; không nhận YCBG mới |
| Trang truy xuất lô đã công bố | Vẫn mở kèm ghi chú nhà vườn tạm ngưng (QĐ-13) | Vẫn mở kèm ghi chú (QĐ-13) |
| Khôi phục | BQL mở khóa tài khoản | BQL mở tạm ngưng |

**Quyền theo trạng thái nhà vườn** `[Đề xuất, QĐ-22]`

Quyền nhà vườn chỉ đầy đủ khi nhà vườn Hoạt động (và tài khoản chủ Hoạt động). Trước khi được duyệt, thành viên là một hộ đang xin mở nhà vườn: hoàn thiện phần đăng ký của hồ sơ ([mục 7.2](#artisans)), ngoài ra chỉ có quyền thành viên. Chủ nhà vườn giữ **mọi quyền thành viên ở mọi trạng thái nhà vườn** (trừ trên chính nhà vườn mình, QT-TK-11).

| Thao tác | Chờ duyệt | Bị từ chối | Hoạt động | Tạm ngưng |
| --- | --- | --- | --- | --- |
| Mọi quyền thành viên (mua, YCBG, đặt tham quan, đánh giá, nhắn tin) | Có | Có | Có | Có |
| Xem trạng thái hồ sơ đăng ký và lý do từ chối | Có | Có | Có | Có (kèm lý do tạm ngưng) |
| Sửa phần đăng ký của hồ sơ, thêm hoặc bớt minh chứng | Có, có hiệu lực ngay | Có, rồi nộp lại | – (chỉ đọc) | – |
| Sửa phần công khai của hồ sơ, vị trí, thông tin tham quan | – | – | Có | – |
| Sản phẩm, lô, nhật ký, QR; tải ảnh ngoài minh chứng | – | – | Có | – |
| Xem yêu cầu báo giá nhận được; chào giá; phần phân bổ | – | – | Có | – |
| Xem tin nội bộ làng nghề | – | – | Có | – |
| Xuất hiện ở danh sách nhà vườn, bản đồ, danh mục; được nhận yêu cầu báo giá | Không | Không | Khi hồ sơ đủ điều kiện công khai (QT-HS-01) | Không |

**Quy tắc**

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-TK-01 | Mọi người tự đăng ký là **thành viên**, một vai trò chung cho mua hàng, báo giá, tham quan, đánh giá; thành viên có thể mở tối đa một nhà vườn và vẫn giữ quyền mua. Tài khoản BQL và người giao hàng là tài khoản nội bộ, không có quyền thành viên, không mua hàng. Một tài khoản thuộc tối đa một nhà vườn (chủ hoặc nhân viên). Email là định danh đăng nhập, duy nhất, không phân biệt hoa thường `[Đề xuất, QĐ-10, QĐ-22; đã chốt 12/12/2026]`. | Bắt buộc |
| QT-TK-02 | Mật khẩu tối thiểu 8 ký tự, có cả chữ và số `[Đề xuất]`. Hệ thống chỉ lưu giá trị băm một chiều có muối; mật khẩu không xuất hiện trong phản hồi, log hay dữ liệu demo công khai. | Bắt buộc |
| QT-TK-03 | Thông báo đăng nhập sai không tiết lộ email có tồn tại hay không. | Bắt buộc |
| QT-TK-04 | Phiên hết hiệu lực khi đăng xuất, khi tài khoản bị tạm khóa, khi đổi mật khẩu, hoặc sau 24 giờ không hoạt động `[Đề xuất]`. Định danh phiên không xuất hiện trong URL. Cơ chế phiên đã chọn ghi ở [kiến trúc](architecture.md). | Bắt buộc |
| QT-TK-05 | Khi phiên hết hạn giữa chừng, thao tác bị từ chối với lỗi “chưa đăng nhập”; giao diện mời đăng nhập lại và quay về trang đang làm. | Bắt buộc |
| QT-TK-06 | Đăng nhập sai được đếm theo cặp (tài khoản, địa chỉ IP): sau 5 lần sai trong 15 phút, IP đó bị chặn đăng nhập tài khoản đó 15 phút (HTTP 429); IP khác vẫn đăng nhập được. Thêm trần 50 lần sai trong 15 phút cho cả tài khoản, tính trên mọi IP, để chống đoán mật khẩu phân tán. Hệ thống không khóa hẳn tài khoản vì lần sai của người lạ. Thông báo lỗi vẫn chung chung và không tiết lộ email có tồn tại (QT-TK-03). | Nên |
| QT-TK-07 | Tài khoản BQL và người giao hàng không tự đăng ký được; được tạo khi cài đặt hệ thống hoặc do Super Admin cấp. | Bắt buộc |
| QT-TK-08 | Người dùng đổi được mật khẩu khi biết mật khẩu hiện tại. Quên mật khẩu qua email: khi hệ thống có cấu hình SMTP, người dùng nhận liên kết đặt lại gồm mã ngẫu nhiên 32 byte chỉ lưu dạng băm, sống 30 phút, dùng một lần, yêu cầu mới thay mã cũ; phản hồi giống nhau dù email có tồn tại; tài khoản tạm khóa và BQL không nhận thư; giới hạn tần suất theo email và theo IP; đặt lại đóng mọi phiên và theo luật mật khẩu của QĐ-14. Khi chưa cấu hình SMTP, BQL đặt mật khẩu tạm cho người dùng. Thư này là thư an ninh của tài khoản, không phải thông báo (QĐ-19 giữ nguyên). | Nên |
| QT-TK-09 | Ở môi trường triển khai, dữ liệu đăng nhập truyền qua kết nối được mã hóa. Nếu buổi demo chạy cục bộ, nhóm nêu rõ giới hạn này. | Bắt buộc |
| QT-TK-10 | Quyền nhà vườn phụ thuộc **trạng thái nhà vườn** theo bảng trên (và tài khoản chủ phải Hoạt động); quyền thành viên chỉ phụ thuộc trạng thái tài khoản. Backend đọc trạng thái hiện tại của tài khoản và nhà vườn ở mỗi yêu cầu, không dùng trạng thái đã ghi lúc đăng nhập; vì vậy việc duyệt, từ chối, tạm ngưng hay tạm khóa có hiệu lực ngay ở yêu cầu kế tiếp, không cần đăng nhập lại `[Đề xuất, QĐ-22]`. | Bắt buộc |
| QT-TK-11 | **Chống tự giao dịch.** Chủ và nhân viên của một nhà vườn không được: mua hoặc thanh toán sản phẩm của nhà vườn mình (kiểm cả lúc thanh toán); gửi YCBG chỉ định tới nhà vườn mình hoặc để nhà vườn mình nằm trong danh sách nhận; chào giá cho YCBG do chính mình tạo; đánh giá nhà vườn hoặc sản phẩm của mình; đặt tour tại nhà vườn mình; mở hội thoại “hỏi nhà vườn” với nhà vườn mình; khiếu nại chính mình. Backend từ chối thao tác (403, mã OWN_FARM), không chỉ ẩn nút; giao diện hiện “Sản phẩm của nhà vườn bạn” thay cho nút mua `[Đề xuất, QĐ-22]`. | Bắt buộc |

**Ngoại lệ**

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Email đã tồn tại khi đăng ký | Từ chối, báo lỗi tại trường email, giữ các trường đã nhập |
| Không đánh dấu đồng ý chính sách khi đăng ký | Từ chối, báo lỗi tại trường đồng ý |
| Thành viên chưa có nhà vườn, hoặc có nhà vườn Chờ duyệt, Bị từ chối, Tạm ngưng, mở chức năng sản phẩm hoặc chào giá | Từ chối “không đủ quyền” (không có nhà vườn: cần mở nhà vườn; sai trạng thái: hiển thị trạng thái nhà vườn) |
| Thành viên chưa xác minh email nộp hồ sơ mở nhà vườn | Từ chối, nhắc xác minh email |
| Thành viên đã có nhà vườn, hoặc đang là nhân viên một nhà vườn, nộp hồ sơ mở nhà vườn | Từ chối xung đột (mỗi tài khoản tối đa một nhà vườn) |
| Tài khoản bị tạm khóa khi đang dùng | Yêu cầu kế tiếp bị từ chối, chuyển về trang đăng nhập kèm thông báo |
| Nhà vườn bị tạm ngưng khi chủ đang dùng | Thao tác nhà vườn kế tiếp bị từ chối kèm trạng thái; chủ vẫn dùng được chức năng thành viên |
| Gọi thẳng API bằng công cụ ngoài giao diện | Áp dụng đúng QT-CH-01 như khi dùng giao diện |

**Tiêu chí nghiệm thu**

| Mã | Tiêu chí |
| --- | --- |
| NT-SEC-01-1 | Đăng ký chỉ với email, mật khẩu, họ tên và đồng ý chính sách thì thành viên đăng nhập được ngay (không cần số điện thoại); thiếu đồng ý chính sách bị từ chối; đăng ký lần hai cùng email (khác kiểu chữ hoa thường) bị từ chối tại trường email. |
| NT-SEC-01-2 | Kiểm tra nơi lưu trữ: không có mật khẩu dạng rõ; hai tài khoản cùng mật khẩu có giá trị lưu khác nhau. Không phản hồi nào chứa mật khẩu hay giá trị băm. |
| NT-SEC-01-3 | Chưa đăng nhập, gọi trực tiếp một thao tác ghi bất kỳ (tạo sản phẩm, nộp chào giá, đăng tin): bị từ chối “chưa đăng nhập”, dữ liệu không đổi. |
| NT-SEC-01-4 | Nhà vườn A gọi trực tiếp thao tác sửa sản phẩm, lô, mốc nhật ký, chào giá hoặc phần phân bổ của nhà vườn B: bị từ chối “không đủ quyền”, dữ liệu của B không đổi. |
| NT-SEC-01-5 | Thành viên chưa có nhà vườn gọi trực tiếp chức năng của BQL (duyệt hộ, lập phương án, đăng tin) và chức năng của nhà vườn (nộp chào giá, tạo sản phẩm): đều bị từ chối. |
| NT-SEC-01-6 | Thành viên X mở yêu cầu báo giá hoặc đơn hàng của thành viên Y bằng URL trực tiếp: bị từ chối, không lộ nội dung. |
| NT-SEC-01-7 | Sau khi đăng xuất, dùng lại định danh phiên cũ để gọi thao tác cần đăng nhập thì bị từ chối. |
| NT-SEC-01-8 | BQL tạm khóa một tài khoản đang đăng nhập (kể cả chủ nhà vườn): thao tác kế tiếp bị từ chối, không đăng nhập lại được cho đến khi mở khóa, và nhà vườn của tài khoản đó biến khỏi trang công khai. |
| NT-SEC-01-9 | Mở trực tiếp URL cần đăng nhập khi chưa đăng nhập: được đưa tới trang đăng nhập, sau khi đăng nhập thì về đúng URL ban đầu. |
| NT-SEC-01-10 | Chủ nhà vườn Chờ duyệt hoặc Bị từ chối gọi trực tiếp các thao tác sửa phần công khai của hồ sơ, vị trí, lịch đón khách, tạo sản phẩm, tạo lô, xem yêu cầu báo giá nhận được, nộp chào giá, xem tin nội bộ: tất cả bị từ chối “không đủ quyền”; cùng tài khoản đó vẫn mua hàng, gửi YCBG, xem đơn như thành viên. Cùng tài khoản sửa phần đăng ký của hồ sơ mình thì thành công. Ngay sau khi BQL duyệt, các thao tác nhà vườn dùng được mà không cần đăng nhập lại. |
| NT-SEC-01-11 | Chủ nhà vườn A (Hoạt động) mua sản phẩm hoặc gửi YCBG tới nhà vườn B: thành công như thành viên thường. |
| NT-SEC-01-12 | Chủ hoặc nhân viên nhà vườn A thêm vào giỏ, thanh toán, gửi YCBG chỉ định, đánh giá, đặt tour hoặc mở hội thoại “hỏi nhà vườn” với chính nhà vườn A, kể cả gọi trực tiếp API: bị từ chối (OWN_FARM), dữ liệu không đổi; nhà vườn A không có trong danh sách nhà vườn phù hợp của YCBG do chính họ tạo. |
| NT-SEC-01-13 | BQL tạm ngưng nhà vườn A: nhà vườn biến khỏi trang công khai, chào giá đang nộp hết hiệu lực, thao tác nhà vườn bị từ chối; chủ A vẫn đăng nhập và mua hàng, trang truy xuất lô đã công bố vẫn mở kèm ghi chú. Mở tạm ngưng thì các quyền nhà vườn dùng lại được không cần đăng nhập lại. |

<a id="artisans"></a>

### 7.2 Hồ sơ nhà vườn và kiểm duyệt hộ (`artisans`)

Yêu cầu: **ART-01** (Bắt buộc, Đề §3), **ADM-01** (Bắt buộc, Đề §3).

**Luồng mở nhà vườn và duyệt** `[Đề xuất, QĐ-09; đã chốt 12/12/2026]`

1. Thành viên đã đăng nhập, đã xác minh email và chưa thuộc nhà vườn nào chọn “Mở nhà vườn” (như mở shop) và nhập hồ sơ đăng ký: họ tên chủ hộ, số điện thoại, tên nhà vườn, địa chỉ vườn trong phường Tây Tựu, loại hoa chính, từ một đến năm ảnh minh chứng thuộc làng (ảnh vườn, ảnh chụp giấy xác nhận thành viên hợp tác xã hoặc hội làng nghề…) và ghi chú.
2. Hệ thống tạo nhà vườn ở trạng thái Chờ duyệt; tài khoản vẫn Hoạt động và mua hàng bình thường. Hồ sơ xuất hiện trong danh sách chờ của BQL.
3. BQL xem hồ sơ và minh chứng, rồi chọn **Duyệt** hoặc **Từ chối** (bắt buộc ghi lý do).
4. Khi được duyệt, nhà vườn chuyển sang Hoạt động. Chủ hoàn thiện hồ sơ công khai, sau đó hồ sơ hiển thị trên triển lãm và bản đồ.
5. Khi bị từ chối, chủ thấy lý do, sửa hồ sơ và nộp lại; nhà vườn quay về Chờ duyệt.
6. Chủ thêm nhân viên bằng email của thành viên đã có tài khoản; hệ thống không tạo tài khoản hộ.

BQL cũng có thể tạo trực tiếp thành viên kèm nhà vườn đã xác minh ngoài hệ thống, cấp mật khẩu tạm và buộc đổi ở lần đăng nhập đầu (Nên).

**Phần đăng ký và phần công khai của hồ sơ** `[Đề xuất, QĐ-22]`. Mỗi nhà vườn có một hồ sơ gồm hai phần. *Phần đăng ký* (họ tên chủ hộ, số điện thoại, tên nhà vườn, địa chỉ vườn, loại hoa chính, minh chứng, ghi chú) được nộp khi đăng ký và là thứ BQL duyệt. *Phần công khai* (bảng dưới) chỉ sửa được khi nhà vườn Hoạt động; tên nhà vườn, địa chỉ và loại hoa chính lấy giá trị ban đầu từ phần đăng ký.

- Khi nhà vườn Chờ duyệt, hộ sửa phần đăng ký bất cứ lúc nào; thay đổi có hiệu lực ngay và BQL luôn duyệt trên bản mới nhất (QT-HS-04).
- Khi nhà vườn Bị từ chối, hộ sửa phần đăng ký rồi bấm nộp lại để quay về Chờ duyệt.
- Sau khi được duyệt, minh chứng và ghi chú duyệt được giữ nguyên làm căn cứ, chỉ đọc. Sửa phần công khai không cần duyệt lại; công cụ xử lý vi phạm của BQL là tạm ngưng nhà vườn (QT-HS-07) và thu hồi lô ([mục 7.4](#traceability)).

```mermaid
stateDiagram-v2
    [*] --> ChoDuyet: Hộ nộp hồ sơ đăng ký
    ChoDuyet --> HoatDong: BQL duyệt
    ChoDuyet --> BiTuChoi: BQL từ chối kèm lý do
    BiTuChoi --> ChoDuyet: Hộ sửa và nộp lại
    HoatDong --> TamNgung: BQL tạm ngưng kèm lý do
    TamNgung --> HoatDong: BQL mở tạm ngưng
```

Đây là trạng thái **nhà vườn**, tách khỏi trạng thái tài khoản (Hoạt động, Tạm khóa) ở [mục 7.1](#auth).

**Nội dung hồ sơ nhà vườn**

| Trường | Bắt buộc để công khai | Hiển thị công khai | Ghi chú |
| --- | --- | --- | --- |
| Tên nhà vườn | Có | Có | 3–80 ký tự |
| Ảnh đại diện | Có | Có | Dùng trên thẻ, popup bản đồ |
| Câu chuyện làm nghề, lịch sử gia đình | Có | Có | Tối thiểu 100 ký tự `[Đề xuất]`; `[Đề §3]` |
| Năm bắt đầu trồng hoa, số thế hệ | Không | Có | |
| Loại hoa chính | Có | Có | Chọn từ phân loại hoa |
| Ảnh vườn | Có, ít nhất 1 | Có | Khuyến nghị từ 3 ảnh; `[Đề §3]` |
| Chứng nhận chất lượng | Không | Có | Mỗi chứng nhận: tên, đơn vị cấp, ngày cấp, ngày hết hạn (tùy chọn), ảnh; `[Đề §3]` |
| Địa chỉ vườn | Có | Có | |
| Vị trí (vĩ độ, kinh độ) | Có | Có | Xem [mục 7.7](#village-map) |
| Số điện thoại liên hệ | Không | Theo lựa chọn của hộ | |
| Thông tin tham quan | Không | Có | Xem [mục 7.7](#village-map) |
| Minh chứng đăng ký, ghi chú duyệt | — | Không | Chỉ BQL và chính hộ xem |

**Quy tắc**

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-HS-01 | Hồ sơ chỉ công khai khi nhà vườn Hoạt động, tài khoản chủ Hoạt động và đủ các trường bắt buộc. Khi thiếu, nhà vườn thấy danh sách mục còn thiếu. | Bắt buộc |
| QT-HS-02 | Mỗi tài khoản sở hữu tối đa một nhà vườn và thuộc tối đa một nhà vườn (chủ hoặc nhân viên); chỉ chủ hồ sơ sửa được hồ sơ. Nhân viên là thành viên được chủ thêm bằng email. | Bắt buộc |
| QT-HS-03 | Chỉ BQL duyệt, từ chối, tạm ngưng, mở tạm ngưng nhà vườn (và tạm khóa, mở khóa tài khoản). Từ chối và tạm ngưng bắt buộc có lý do. Mỗi quyết định ghi lại người thực hiện và thời điểm. | Bắt buộc |
| QT-HS-04 | Quyết định duyệt hoặc từ chối gắn với đúng bản hồ sơ BQL đã xem. Hai BQL cùng xử lý một hồ sơ: chỉ quyết định đầu tiên có hiệu lực; người sau nhận lỗi xung đột kèm kết quả hiện tại. Hộ vừa sửa hồ sơ trong lúc BQL đang xem: quyết định bị từ chối với lỗi xung đột và BQL phải xem lại bản mới. | Bắt buộc |
| QT-HS-05 | Chứng nhận quá ngày hết hạn hiển thị nhãn “Đã hết hạn”, không trình bày như còn hiệu lực. Hộ chưa có chứng nhận thì mục này ghi “Chưa cập nhật chứng nhận”. | Bắt buộc |
| QT-HS-06 | Chứng nhận do hộ tự khai mang nhãn “Hộ tự khai” cho đến khi BQL đánh dấu “BQL đã xác minh”. | Nên |
| QT-HS-07 | Khi nhà vườn bị tạm ngưng (hoặc tài khoản chủ bị tạm khóa): hồ sơ, sản phẩm và ghim bản đồ ẩn khỏi trang công khai; không nhận YCBG mới. Trang truy xuất của lô đã công bố vẫn mở được và ghi chú nhà vườn đang tạm ngưng `[Đề xuất, QĐ-13]`; chào giá đang nộp hết hiệu lực. Với tạm ngưng nhà vườn, chủ vẫn đăng nhập và mua hàng như thành viên. Phần phân bổ đang dở do BQL xử lý theo CT-09 hoặc QT-PB-20. | Bắt buộc |
| QT-HS-08 | Địa chỉ công khai của trang nhà vườn không đổi khi nhà vườn sửa tên. | Nên |

**Ngoại lệ**

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Thiếu minh chứng, hoặc có ảnh minh chứng không hợp lệ, khi nộp hồ sơ đăng ký | Không tạo nhà vườn; chỉ rõ trường thiếu hoặc tệp lỗi. Không tồn tại nhà vườn Chờ duyệt thiếu minh chứng |
| Vị trí nằm ngoài khu vực làng hoa | Cảnh báo và yêu cầu xác nhận lại; xem QT-BD-02 |
| Nhà vườn xóa ảnh đại diện duy nhất | Hồ sơ rời trạng thái công khai, báo mục còn thiếu |
| BQL duyệt hoặc từ chối hồ sơ vừa được hộ sửa | Quyết định bị từ chối với lỗi xung đột (QT-HS-04); BQL thấy cảnh báo hồ sơ đã thay đổi và phải xem lại bản mới trước khi quyết định |

**Tiêu chí nghiệm thu**

| Mã | Tiêu chí |
| --- | --- |
| NT-ART-01-1 | Nhà vườn Hoạt động nhập câu chuyện, tải ảnh vườn và thêm một chứng nhận; sau khi lưu và tải lại trang, trang nhà vườn công khai hiển thị đủ ba nội dung đó. |
| NT-ART-01-2 | Hồ sơ thiếu một trường bắt buộc (ví dụ vị trí) không xuất hiện trong danh sách nhà vườn và bản đồ; nhà vườn thấy rõ mục còn thiếu. |
| NT-ART-01-3 | Chứng nhận có ngày hết hạn trong quá khứ hiển thị nhãn “Đã hết hạn” trên trang công khai. |
| NT-ART-01-4 | Nhà vườn A không sửa được hồ sơ của nhà vườn B, kể cả khi gọi thao tác trực tiếp. |
| NT-ART-01-5 | Minh chứng đăng ký không truy cập được từ trang công khai hay bằng tài khoản thành viên khác hoặc nhà vườn khác. |
| NT-ADM-01-1 | Thành viên đã xác minh email nộp hồ sơ mở nhà vườn: nhà vườn ở Chờ duyệt, tài khoản vẫn Hoạt động và mua hàng được, nhưng không tạo được sản phẩm, lô hay chào giá. Thành viên chưa xác minh email bị từ chối nộp hồ sơ. |
| NT-ADM-01-2 | BQL duyệt: nhà vườn thành Hoạt động (trạng thái tài khoản không đổi) và chủ dùng được chức năng nhà vườn mà không cần đăng ký lại hay đăng nhập lại. |
| NT-ADM-01-3 | BQL từ chối mà không nhập lý do: thao tác bị chặn. Có lý do: hộ đăng nhập thấy đúng lý do, sửa và nộp lại được; hồ sơ trở lại danh sách chờ. |
| NT-ADM-01-4 | Tài khoản thành viên (kể cả chủ nhà vườn) gọi thao tác duyệt: bị từ chối, trạng thái hồ sơ không đổi. |
| NT-ADM-01-5 | Hai phiên BQL cùng mở một hồ sơ, một phiên duyệt rồi phiên kia từ chối: hồ sơ giữ kết quả duyệt, phiên sau nhận thông báo đã được xử lý. |
| NT-ADM-01-6 | BQL tạm ngưng một nhà vườn: hồ sơ, sản phẩm và ghim của nhà vườn biến mất khỏi trang công khai; mở tạm ngưng thì hiển thị lại; chủ vẫn đăng nhập và mua hàng. |

<a id="catalog"></a>

### 7.3 Trưng bày hoa và danh mục (`catalog`)

Yêu cầu: **OVR-01** (Bắt buộc, Đề §2), **BUY-01** (Bắt buộc, Đề §3), **ART-02** (Bắt buộc, Đề §3).

**Luồng chính**

1. Khách mở trang chủ triển lãm: thấy hình ảnh làng hoa, nhà vườn tiêu biểu, hoa đang vào mùa, lối vào bản đồ và tin công khai mới.
2. Khách mở danh mục, lọc theo **phân loại hoa** hoặc theo **nhà vườn** `[Đề §3]`, xem lưới sản phẩm tập trung vào ảnh.
3. Khách mở chi tiết sản phẩm: ảnh, mô tả, quy cách, giá tham khảo, nhà vườn, nhật ký của lô gần nhất và nút “Yêu cầu báo giá”.
4. Nhà vườn tạo sản phẩm, tải nhiều ảnh, tạo lô và ghi nhật ký ([mục 7.4](#traceability)), rồi đưa sản phẩm lên hiển thị.

**Phân loại hoa** do BQL quản lý để thống nhất toàn làng. Danh sách khởi tạo `[Đề xuất, QĐ-15]`: hoa cúc, hoa hồng, hoa ly, hoa đồng tiền, thược dược, violet, cát tường, cúc họa mi, lay ơn, loa kèn, hoa khác.

**Nội dung sản phẩm hoa**

| Trường | Bắt buộc | Ghi chú |
| --- | --- | --- |
| Tên sản phẩm | Có | 3–120 ký tự |
| Phân loại hoa | Có | Một phân loại |
| Dạng sản phẩm | Có | Hoa cắt cành, hoa chậu, cây giống, tác phẩm hoa (bó, lẵng) `[Đề xuất]` |
| Mô tả | Có | Đặc điểm, màu sắc, độ bền, cách giữ hoa tươi |
| Đơn vị tính | Có | Cành, bó, chậu, lẵng |
| Quy cách | Có khi đơn vị là bó | Số cành mỗi bó; có thể thêm chiều dài cành, độ nở |
| Giá tham khảo | Có | Số nguyên dương, đồng trên một đơn vị tính; hệ thống ghi ngày cập nhật giá |
| Số lượng đặt sỉ tối thiểu | Không | |
| Tháng có hàng | Không | Phục vụ gợi ý “hoa đang vào mùa” |
| Ảnh | Có, 1–10 ảnh | Ảnh đầu là ảnh bìa; sắp xếp lại được; xem [mục 7.9](#media) |
| Trạng thái | — | Nháp, Đang hiển thị, Tạm ẩn |

**Quy tắc**

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-SP-01 | Chỉ nhà vườn Hoạt động tạo và sửa sản phẩm của chính mình. | Bắt buộc |
| QT-SP-02 | Sản phẩm chỉ chuyển sang Đang hiển thị khi đủ trường bắt buộc, có ít nhất một ảnh và có ít nhất một lô ở trạng thái Đã công bố hoặc Đã đóng `[Đề xuất, QĐ-05]`. Đây là cách bảo đảm sản phẩm “không chỉ có giá bán mà phải có nhật ký sản xuất” `[Đề §3]`. | Bắt buộc |
| QT-SP-03 | Danh mục công khai chỉ gồm sản phẩm Đang hiển thị của nhà vườn Hoạt động có hồ sơ công khai. | Bắt buộc |
| QT-SP-04 | Giá niêm yết là giá tham khảo, hiển thị kèm ngày cập nhật. Giá mua sỉ do chào giá quyết định. | Bắt buộc |
| QT-SP-05 | Danh mục lọc được theo phân loại và theo nhà vườn; hai bộ lọc kết hợp được. Bộ lọc đang chọn nằm trong URL để chia sẻ và tải lại. | Bắt buộc |
| QT-SP-06 | Tìm theo tên, lọc theo dạng sản phẩm, sắp xếp theo mới nhất hoặc giá. | Nên |
| QT-SP-07 | Danh sách tải theo trang hoặc tải dần, mỗi lần tối đa 24 sản phẩm `[Đề xuất]`; chỉ dùng ảnh thu nhỏ. | Bắt buộc |
| QT-SP-08 | Trang chi tiết hiển thị nhật ký của lô công bố gần nhất và cho chọn lô khác của sản phẩm. Khi đổi lô, toàn bộ nhật ký và mã lô đổi theo đúng lô được chọn. | Bắt buộc |
| QT-SP-09 | Sản phẩm đã có lô công bố không xóa được, chỉ Tạm ẩn, để liên kết từ trang truy xuất không bị gãy. | Bắt buộc |
| QT-SP-10 | BQL không xóa được phân loại đang có sản phẩm; đổi tên phân loại áp dụng cho mọi sản phẩm thuộc phân loại. | Bắt buộc |
| QT-SP-11 | Nút “Yêu cầu báo giá” trên trang sản phẩm và trang nhà vườn mở form tạo YCBG đã điền sẵn phân loại, sản phẩm tham chiếu, đơn vị tính và nhà vườn. | Nên |
| QT-SP-12 | Nhà vườn đánh dấu sản phẩm đặc sắc của mình (giống hoa riêng, tác phẩm hoa độc bản) để trưng bày nổi bật ở đầu trang nhà vườn `[Đề §2]`. | Nên |

**Ngoại lệ**

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Bộ lọc không có kết quả | Trạng thái rỗng kèm nút bỏ lọc |
| Mở URL sản phẩm đang Tạm ẩn hoặc của nhà vườn bị tạm ngưng | Trang “không tìm thấy” có liên kết về danh mục |
| Nhà vườn đưa sản phẩm chưa có lô công bố lên hiển thị | Từ chối, hướng dẫn tạo và công bố lô |
| Lô duy nhất còn công khai của sản phẩm bị BQL thu hồi | Sản phẩm tự chuyển về Tạm ẩn, nhà vườn được thông báo |
| Giá nhập có chữ hoặc số âm | Từ chối ở cả giao diện và backend, báo tại trường |

**Tiêu chí nghiệm thu**

| Mã | Tiêu chí |
| --- | --- |
| NT-OVR-01-1 | Không đăng nhập, khách mở được trang chủ, danh mục, chi tiết sản phẩm, trang nhà vườn, bản đồ và trang truy xuất. |
| NT-OVR-01-2 | Từ trang chủ tới câu chuyện của một nhà vườn và tới nhật ký một lô hoa không quá ba lần bấm. |
| NT-OVR-01-3 | Trang nhà vườn hiển thị cùng lúc câu chuyện, ảnh vườn, chứng nhận, danh sách sản phẩm và thông tin tham quan của đúng nhà vườn đó. |
| NT-BUY-01-1 | Chọn phân loại “Hoa cúc”: chỉ thấy sản phẩm thuộc phân loại đó. Chọn một nhà vườn: chỉ thấy sản phẩm của nhà vườn đó. Chọn cả hai: chỉ thấy phần giao. |
| NT-BUY-01-2 | Sao chép URL đang lọc sang trình duyệt khác: thấy cùng kết quả lọc. |
| NT-BUY-01-3 | Đổi bộ lọc hoặc tải thêm: lưới sản phẩm cập nhật mà trang không tải lại toàn bộ (xem TEC-01). |
| NT-BUY-01-4 | Trang chi tiết hiển thị ảnh, mô tả, quy cách, giá tham khảo kèm ngày cập nhật, nhà vườn và nhật ký của lô gần nhất. |
| NT-BUY-01-5 | Sản phẩm Nháp, Tạm ẩn hoặc của nhà vườn bị tạm ngưng không xuất hiện trong danh mục và không mở được bằng URL trực tiếp. |
| NT-ART-02-1 | Nhà vườn tạo sản phẩm với giá và 5 ảnh, lưu thành công; sản phẩm ở trạng thái Nháp và chưa hiện công khai. |
| NT-ART-02-2 | Đưa sản phẩm chưa có lô công bố lên hiển thị: bị từ chối kèm hướng dẫn. Sau khi công bố một lô có nhật ký: đưa lên hiển thị thành công. |
| NT-ART-02-3 | Sản phẩm có hai lô: trang chi tiết mặc định hiển thị lô công bố gần nhất; chọn lô còn lại thì mã lô và các mốc đổi đúng theo lô đó. |
| NT-ART-02-4 | Nhà vườn A không sửa, ẩn hay tải ảnh vào sản phẩm của nhà vườn B. |

<a id="traceability"></a>

### 7.4 Nhật ký sản xuất và truy xuất theo lô (`traceability`)

Yêu cầu: **TRC-01**, **TRC-02** (Bắt buộc, Đề §4.1). Đơn vị truy xuất là **lô hoa**; không sinh QR riêng cho từng cành, bó hay chậu.

**Ví dụ**: nhà vườn trồng “Cúc pha lê vàng” cho vụ Tết. Lứa xuống giống ngày 01/11 là một lô. Nhà vườn chụp ảnh và ghi từng công đoạn. Khi cắt hoa, mọi bó của lứa này dán cùng một tem QR. Khách quét tem trên bó bất kỳ đều tới cùng một trang kể lại lứa hoa từ ngày làm đất.

**Luồng chính**

1. Nhà vườn chọn một sản phẩm của mình và tạo lô. Hệ thống tự sinh mã lô và mã QR.
2. Nhà vườn thêm các mốc nhật ký theo tiến độ thực tế, mỗi mốc có ngày, tên công đoạn, mô tả và ảnh.
3. Nhà vườn công bố lô. Trang truy xuất mở công khai; sản phẩm có thể được đưa lên hiển thị.
4. Nhà vườn tải ảnh QR hoặc tem in (QR kèm mã lô dạng chữ) để dán lên bó, chậu, thùng hoa.
5. Khách quét QR, trình duyệt mở trang truy xuất của đúng lô đó, không cần đăng nhập.
6. Khi lô đã xuất hết, nhà vườn đóng lô. Nhật ký thành chỉ đọc, trang truy xuất vẫn mở được.

**Nội dung lô hoa**

| Trường | Bắt buộc | Ghi chú |
| --- | --- | --- |
| Mã lô | Tự sinh | Duy nhất toàn hệ thống, không đổi, đọc được bằng mắt để nhập tay |
| Sản phẩm | Có | Sản phẩm của chính nhà vườn; không đổi sau khi công bố |
| Tên lứa | Có | Ví dụ “Lứa Tết Đinh Mùi 2027” |
| Giống, nguồn giống | Không | |
| Khu trồng | Không | Tên ruộng, nhà lưới |
| Ngày bắt đầu | Có | Ngày đầu tiên của lứa; không ở tương lai |
| Sản lượng dự kiến | Không | Số lượng và đơn vị tính |
| Ngày thu hoạch dự kiến | Không | Không trước ngày bắt đầu |
| Câu chuyện của lô | Có khi công bố | Đoạn kể ngắn về lứa hoa |

**Nội dung mốc nhật ký**

| Trường | Bắt buộc | Ghi chú |
| --- | --- | --- |
| Tên công đoạn | Có | Chọn từ gợi ý hoặc tự nhập |
| Ngày thực hiện | Có | Từ ngày bắt đầu lô đến ngày hiện tại |
| Mô tả | Không | Tối đa 1.000 ký tự |
| Ảnh chứng minh | Có, 1–10 ảnh `[Đề xuất, QĐ-06]` | Xem [mục 7.9](#media) |
| Người ghi, thời điểm ghi | Tự động | |

Bộ công đoạn gợi ý cho hoa cắt cành `[Đề xuất, QĐ-15]`; nhà vườn được bỏ qua, thêm hoặc đổi tên:

1. Làm đất, lên luống.
2. Xuống giống (cây con, củ giống).
3. Chăm sóc: tưới, bón phân, làm cỏ.
4. Điều khiển sinh trưởng: thắp đèn cho cúc, bấm ngọn, tỉa nụ, bọc lưới nụ cho ly.
5. Phòng trừ sâu bệnh.
6. Thu hoạch (cắt cành).
7. Phân loại, bó, đóng gói thành phẩm.
8. Xuất vườn.

**Trạng thái lô**

| Trạng thái | Ai thấy | Được làm gì | Chuyển tiếp |
| --- | --- | --- | --- |
| Nháp | Nhà vườn sở hữu, BQL | Sửa thông tin, thêm, sửa, xóa mốc; xóa lô | → Đã công bố khi có câu chuyện và ít nhất một mốc hợp lệ |
| Đã công bố | Mọi người | Thêm mốc; sửa, xóa mốc; sửa câu chuyện | → Đã đóng do nhà vườn; → Bị thu hồi do BQL |
| Đã đóng | Mọi người | Chỉ đọc | → Bị thu hồi do BQL |
| Bị thu hồi | Nhà vườn sở hữu, BQL | Chỉ đọc | BQL khôi phục về trạng thái trước đó (Nên) |

**Quy tắc**

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-TX-01 | Mỗi lô thuộc đúng một sản phẩm và một nhà vườn; chỉ nhà vườn sở hữu tạo, sửa lô và mốc nhật ký. | Bắt buộc |
| QT-TX-02 | Mỗi lô có một danh sách mốc; mỗi mốc có ngày thực hiện và ít nhất một ảnh `[Đề §4.1]`. | Bắt buộc |
| QT-TX-03 | Mốc hiển thị theo ngày thực hiện tăng dần, từ ngày đầu tiên; các mốc cùng ngày xếp theo thời điểm ghi. | Bắt buộc |
| QT-TX-04 | Mã QR được hệ thống sinh tự động khi tạo lô, người dùng không tự nhập hay tự vẽ `[Đề §4.1]`. | Bắt buộc |
| QT-TX-05 | Mỗi lô có đúng một mã QR. Mọi sản phẩm vật lý cùng lô dùng chung mã này. Không sinh mã theo từng đơn vị hàng. | Bắt buộc |
| QT-TX-06 | QR chứa địa chỉ công khai của trang truy xuất lô. Địa chỉ này cố định suốt vòng đời lô, kể cả khi đổi tên lứa, tên sản phẩm hay tên nhà vườn; không chứa dữ liệu cá nhân. | Bắt buộc |
| QT-TX-07 | Trang truy xuất mở được không cần đăng nhập và hiển thị đúng dữ liệu của lô trong địa chỉ. Dữ liệu của lô khác không bao giờ xuất hiện trên trang. | Bắt buộc |
| QT-TX-08 | Trang truy xuất gồm: tên sản phẩm, mã lô, tên lứa, nhà vườn (liên kết tới hồ sơ), trạng thái lô, câu chuyện, dòng thời gian đầy đủ các mốc kèm ảnh phóng to được, chứng nhận của nhà vườn, thời điểm cập nhật gần nhất. | Bắt buộc |
| QT-TX-09 | Trang truy xuất ưu tiên điện thoại: đọc được ở chiều rộng 360 px, không cuộn ngang, ảnh tải ở kích thước phù hợp. | Bắt buộc |
| QT-TX-10 | Lô chưa đóng hiển thị “Đang trồng — cập nhật đến ngày …”; lô đã đóng hiển thị “Lô đã hoàn tất”. | Bắt buộc |
| QT-TX-11 | Sau khi công bố, lô không quay về Nháp và không xóa được vì tem có thể đã được in. Sửa mốc sau công bố làm cập nhật “thời điểm cập nhật gần nhất” `[Đề xuất, QĐ-06]`. | Bắt buộc |
| QT-TX-12 | Nhà vườn tải được QR dạng ảnh và tem in gồm QR, mã lô, tên sản phẩm, tên nhà vườn. | Bắt buộc |
| QT-TX-13 | Trang “Tra cứu lô” cho nhập mã lô dạng chữ khi không quét được QR. | Nên |
| QT-TX-14 | Trang truy xuất có lối sang trang sản phẩm, trang nhà vườn và nút yêu cầu báo giá. | Nên |

**Ngoại lệ**

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Mã lô trong địa chỉ không tồn tại | Trang “Không tìm thấy lô hoa”, có liên kết về danh mục; không hiển thị lô nào khác |
| Quét QR của lô còn Nháp | Trang “Lô hoa chưa được công bố”, không lộ nội dung |
| Quét QR của lô bị thu hồi | Trang “Lô hoa đã bị gỡ theo quyết định của BQL”, không lộ nội dung |
| Nhà vườn của lô bị tạm ngưng hoặc tài khoản chủ bị tạm khóa | Vẫn hiển thị nhật ký, thêm ghi chú nhà vườn đang tạm ngưng (QĐ-13) |
| Ngày mốc trước ngày bắt đầu lô hoặc ở tương lai | Từ chối, báo tại trường ngày |
| Thêm mốc không có ảnh | Từ chối, yêu cầu ít nhất một ảnh |
| Công bố lô chưa có mốc hoặc chưa có câu chuyện | Từ chối, nêu điều kiện còn thiếu |
| Một ảnh trong mốc tải lỗi khi khách xem | Hiển thị khung thay thế; các ảnh và mốc khác vẫn xem được |
| Mất mạng khi đang lưu mốc | Báo lỗi, giữ nội dung đã nhập để gửi lại; không tạo mốc trùng khi gửi lại |

**Tiêu chí nghiệm thu**

| Mã | Tiêu chí |
| --- | --- |
| NT-TRC-01-1 | Nhà vườn tạo lô, thêm ba mốc ở ba ngày khác nhau, mỗi mốc có ảnh; tải lại trang vẫn thấy đủ ba mốc với đúng ngày, mô tả và ảnh. |
| NT-TRC-01-2 | Nhập các mốc không theo thứ tự thời gian: trang hiển thị vẫn xếp từ ngày sớm nhất đến muộn nhất. |
| NT-TRC-01-3 | Thêm mốc không ảnh, mốc có ngày tương lai, mốc có ngày trước ngày bắt đầu lô: cả ba bị từ chối kèm lý do, dữ liệu không đổi. |
| NT-TRC-01-4 | Nhà vườn A gọi trực tiếp thao tác thêm mốc vào lô của nhà vườn B: bị từ chối, lô của B không đổi. |
| NT-TRC-01-5 | Đóng lô rồi thử thêm hoặc sửa mốc: bị từ chối; trang truy xuất vẫn mở và ghi “Lô đã hoàn tất”. |
| NT-TRC-02-1 | Tạo lô xong, mã QR có ngay mà không cần thao tác sinh mã; tải được ảnh QR và tem in. |
| NT-TRC-02-2 | Dùng điện thoại thật quét QR của lô A: mở trang truy xuất lô A khi chưa đăng nhập, thấy câu chuyện và toàn bộ mốc từ ngày đầu tiên. |
| NT-TRC-02-3 | In hai tem của lô A (đại diện hai bó hoa cùng lô): hai lần quét mở cùng một địa chỉ và cùng nội dung. |
| NT-TRC-02-4 | Quét QR lô A và lô B (khác sản phẩm hoặc khác lứa): mỗi trang chỉ có mã lô, mốc và ảnh của lô mình; không lẫn. |
| NT-TRC-02-5 | Đổi tên lứa và tên sản phẩm sau khi đã tải QR: QR cũ vẫn mở đúng trang với tên mới. |
| NT-TRC-02-6 | Mở địa chỉ với mã lô không tồn tại, lô Nháp, lô bị thu hồi: mỗi trường hợp có thông báo riêng, không hiển thị nội dung của lô nào. |
| NT-TRC-02-7 | Mở trang truy xuất ở chiều rộng 360 px: không cuộn ngang, ảnh và dòng thời gian đọc được. |

<a id="quotations"></a>

### 7.5 Yêu cầu báo giá và chào giá (`quotations`)

Yêu cầu: **BUY-02** (Bắt buộc, Đề §3 và Ghi chú), **QUO-01** (Bắt buộc, Đề §3), **QUO-02**, **QUO-03** (Bắt buộc, Đề §4.2).

**Ví dụ xuyên suốt**: một trường đại học cần 5.000 cành cúc vàng cho lễ 20/11, giao trong một tháng. Khách gửi yêu cầu chung. Ba nhà vườn chào giá: A được 2.000 cành, B được 2.500 cành, C được 1.500 cành. Không hộ nào đủ 5.000 cành, nên khách nhờ BQL điều phối ([mục 7.6](#orders)).

#### Nội dung yêu cầu báo giá

| Trường | Bắt buộc | Ghi chú |
| --- | --- | --- |
| Phân loại hoa | Có | Một phân loại cho mỗi yêu cầu `[Đề xuất, QĐ-08]` |
| Sản phẩm tham chiếu | Không | Điền sẵn khi tạo từ trang sản phẩm |
| Tiêu đề | Có | Hệ thống gợi ý từ phân loại và số lượng |
| Mô tả quy cách | Có | Màu, độ nở, chiều dài cành, cách bó, yêu cầu trang trí hoặc gắn logo |
| Số lượng và đơn vị tính | Có | Số nguyên từ 1 đến 1.000.000; đơn vị: cành, bó, chậu, lẵng |
| Ngày cần giao | Có | Sau ngày hiện tại |
| Hạn nhận chào giá | Có | Một thời điểm có giờ phút, sau thời điểm gửi và không muộn hơn hết ngày cần giao; mặc định 23:59 của ngày thứ ba sau ngày tạo `[Đề xuất, QĐ-23]` |
| Hình thức nhận hàng | Có | Nhận tại vườn, hoặc giao tới địa chỉ (ghi địa chỉ) |
| Đơn giá mong muốn | Không | Nhà vườn nhìn thấy |
| Ảnh tham khảo | Không | Tối đa 5 ảnh |
| Phạm vi gửi | Có | **Chung** (tới các nhà vườn phù hợp) hoặc **Chỉ định** (một nhà vườn) `[Đề §3, Ghi chú]` |
| Thông tin liên hệ | Có | Điền sẵn từ tài khoản; chỉ nhà vườn được nhận và BQL xem |

#### Trạng thái của yêu cầu báo giá và đơn hàng

Sáu trạng thái đầu là chuỗi bắt buộc của đề, giữ nguyên tên và thứ tự `[Đề §4.2]`. Hai trạng thái kết thúc bổ sung là `[Đề xuất, QĐ-04]` để xử lý ngoại lệ, không thay thế chuỗi của đề.

```mermaid
stateDiagram-v2
    state "Draft Request" as Draft
    state "Sent to Artisans" as Sent
    state "Artisans Bidding" as Bidding
    state "Buyer Accepted" as Accepted
    state "In Production" as InProduction
    state "Đã hủy" as Cancelled
    state "Không thành" as Unfulfilled

    [*] --> Draft: Khách mua tạo
    Draft --> Sent: Khách mua gửi
    Sent --> Bidding: Có chào giá đầu tiên
    Bidding --> Accepted: Khách mua chấp nhận
    Accepted --> InProduction: Phần phân bổ đầu tiên bắt đầu
    InProduction --> Delivered: Mọi phần phân bổ đã giao
    Delivered --> [*]

    Draft --> Cancelled
    Sent --> Cancelled
    Bidding --> Cancelled
    Accepted --> Cancelled: BQL hủy
    InProduction --> Cancelled: BQL hủy
    Sent --> Unfulfilled
    Bidding --> Unfulfilled
```

| Mã | Chuyển tiếp | Ai thực hiện | Điều kiện | Hệ quả |
| --- | --- | --- | --- | --- |
| CT-01 | (mới) → Draft Request | Khách mua | Đã đăng nhập | Lưu nháp; sửa, xóa tự do |
| CT-02 | Draft → Sent to Artisans | Khách mua | Dữ liệu hợp lệ; có ít nhất một nhà vườn nhận | Khóa nội dung yêu cầu; chốt danh sách nhà vườn nhận; mở nhận chào giá; thông báo nhà vườn |
| CT-03 | Sent → Artisans Bidding | Hệ thống | Chào giá hợp lệ đầu tiên được nộp | Khách mua được thông báo |
| CT-04 | Bidding → Buyer Accepted | Khách mua | Chấp nhận một chào giá đủ số lượng, hoặc chấp nhận phương án cung ứng của BQL | Tạo đơn hàng và các phần phân bổ; chào giá được chọn và không được chọn đổi trạng thái; khóa mọi chào giá |
| CT-05 | Buyer Accepted → In Production | Hệ thống | Phần phân bổ đầu tiên được nhà vườn xác nhận bắt đầu | Khách mua và BQL thấy tiến độ |
| CT-06 | In Production → Delivered | Hệ thống | Mọi phần phân bổ chưa bị hủy đã ở Đã giao (QT-PB-11) | Đơn hoàn tất, thành chỉ đọc |
| CT-07 | Draft, Sent, Bidding → Đã hủy | Khách mua; BQL (kèm lý do) | Chưa có chấp nhận | Đóng mọi chào giá và phương án; thông báo nhà vườn |
| CT-08 | Sent, Bidding → Không thành | Hệ thống | Xem QT-BG-14 | Đóng yêu cầu; khách mua có thể sao chép thành yêu cầu mới |
| CT-09 | Buyer Accepted, In Production → Đã hủy | BQL (kèm lý do) | Chưa phần phân bổ nào ở Đã giao | Hủy các phần phân bổ; thông báo khách mua và nhà vườn |

Không có chuyển tiếp ngược và không bỏ bước. Mọi chuyển tiếp khác đều bị từ chối.

Yêu cầu báo giá và đơn hàng dùng chung **một** trạng thái luồng, lưu ở yêu cầu. Đơn hàng không có trạng thái riêng: “đơn sang In Production” và “yêu cầu sang In Production” là cùng một chuyển tiếp. Yêu cầu ở Draft Request được lưu khi chưa đủ trường; việc kiểm tra đầy đủ diễn ra khi gửi (CT-02).

Trong hai trạng thái Sent to Artisans và Artisans Bidding, yêu cầu có thêm **giai đoạn nhận chào giá**: *Đang nhận* cho đến hạn nhận chào giá hoặc khi khách mua đóng sớm; sau đó là *Đã đóng nhận*. Giai đoạn này được tính từ hạn nhận chào giá và thời điểm đóng sớm đã lưu, không phải một trạng thái lưu riêng.

#### Trạng thái của chào giá

| Trạng thái | Ý nghĩa | Chuyển tiếp |
| --- | --- | --- |
| Đã nộp | Đang có hiệu lực | Sửa (vẫn Đã nộp, tăng phiên bản), → Đã rút, → Được chọn, → Không được chọn, → Hết hiệu lực |
| Đã rút | Nhà vườn rút khi còn nhận chào giá | Nộp lại khi còn nhận |
| Được chọn | Nằm trong lựa chọn khách mua chấp nhận | Kết thúc |
| Không được chọn | Yêu cầu đã được chấp nhận với chào giá khác | Kết thúc |
| Hết hiệu lực | Quá ngày hiệu lực, hoặc yêu cầu bị hủy, không thành | Kết thúc |

#### Quy tắc

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-BG-01 | Chỉ thành viên Hoạt động tạo YCBG; BQL và người giao hàng không tạo. Chủ hoặc nhân viên nhà vườn vẫn tạo được YCBG tới nhà vườn khác (QT-TK-11). Mỗi yêu cầu có một mặt hàng với một đơn vị tính `[Đề xuất, QĐ-08]`. | Bắt buộc |
| QT-BG-02 | **Nhà vườn phù hợp** với một yêu cầu chung là nhà vườn Hoạt động (tài khoản chủ cũng Hoạt động), có hồ sơ công khai và có ít nhất một sản phẩm Đang hiển thị thuộc phân loại hoa của yêu cầu, **không phải nhà vườn của chính người tạo yêu cầu** (QT-TK-11) `[Đề xuất, QĐ-02, QĐ-22]`. | Bắt buộc |
| QT-BG-03 | Trước khi gửi yêu cầu chung, khách mua thấy số nhà vườn phù hợp. Nếu bằng 0, không gửi được; yêu cầu ở lại Draft kèm gợi ý đổi phân loại hoặc gửi chỉ định. | Bắt buộc |
| QT-BG-04 | Yêu cầu chỉ định gửi tới đúng một nhà vườn Hoạt động có hồ sơ công khai do khách mua chọn, không phải nhà vườn của chính khách mua. | Bắt buộc |
| QT-BG-05 | Danh sách nhà vườn nhận được chốt tại thời điểm gửi. Chỉ các nhà vườn này thấy yêu cầu và được chào giá. | Bắt buộc |
| QT-BG-06 | Sau khi gửi, khách mua không sửa được nội dung yêu cầu. Muốn đổi thì hủy và sao chép thành yêu cầu mới `[Đề xuất, QĐ-04]`. | Bắt buộc |
| QT-BG-07 | Chào giá gồm: đơn giá (số nguyên từ 1 đến 100.000.000, đồng trên đơn vị tính của yêu cầu), số lượng có thể cung ứng (từ 1 đến số lượng yêu cầu), ngày giao được, ngày hết hiệu lực của giá, ghi chú. Hệ thống tự tính và hiển thị thành tiền `[Đề §4.2]`. | Bắt buộc |
| QT-BG-08 | Ngày giao được không trước ngày hiện tại. Nếu sau ngày cần giao, chào giá vẫn được nhận nhưng gắn nhãn “Giao sau ngày khách cần”. Ngày hết hiệu lực không trước ngày của hạn nhận chào giá `[Đề xuất, QĐ-07]`. Chào giá còn hiệu lực đến hết ngày hết hiệu lực; chào giá đã quá ngày giao được cũng được coi là Hết hiệu lực, để không tạo ra phần phân bổ trễ hạn ngay từ lúc chấp nhận `[Đề xuất, QĐ-23]`. | Bắt buộc |
| QT-BG-09 | Mỗi nhà vườn có tối đa một chào giá Đã nộp cho mỗi yêu cầu. Nộp lần nữa là sửa chào giá hiện có, không tạo bản thứ hai. | Bắt buộc |
| QT-BG-10 | Nhà vườn chỉ nộp, sửa, rút chào giá khi yêu cầu ở giai đoạn Đang nhận. Thời điểm tính theo lúc máy chủ nhận yêu cầu. | Bắt buộc |
| QT-BG-11 | Chào giá là kín: nhà vườn không thấy danh tính, giá hay số lượng của nhà vườn khác, trước và sau khi có kết quả `[Đề xuất, QĐ-07]`. Khách mua thấy mọi chào giá của yêu cầu mình; BQL thấy tất cả. | Bắt buộc |
| QT-BG-12 | Nhà vườn có thể từ chối tham gia, kèm lý do tùy chọn. Khi yêu cầu còn Đang nhận và chưa chuyển sang Không thành (QT-BG-14), nhà vườn đã từ chối vẫn đổi ý và chào giá được. | Bắt buộc |
| QT-BG-13 | Khi yêu cầu ở Artisans Bidding và có ít nhất một chào giá Đã nộp còn hiệu lực, khách mua được đóng sớm việc nhận chào giá. Với yêu cầu chung, khách mua còn được bấm “Nhờ BQL điều phối”: thao tác này dùng được cả lúc Đang nhận (khi đó đồng thời đóng nhận) lẫn Đã đóng nhận, ghi lại thời điểm nhờ điều phối, đưa yêu cầu vào danh sách “Yêu cầu cần điều phối” của BQL và không hoàn tác được. Chỉ sau thao tác này BQL mới lập được phương án (QT-PB-01). Yêu cầu chỉ định không đi qua điều phối `[Đề xuất, QĐ-20]`. | Bắt buộc |
| QT-BG-14 | Yêu cầu chuyển sang Không thành khi: hết hạn nhận mà không có chào giá Đã nộp; mọi nhà vườn nhận đều đang từ chối (xét ngay khi nhà vườn cuối cùng từ chối, không chờ hết hạn); hoặc đã đóng nhận và mọi chào giá đã hết hiệu lực mà khách chưa chấp nhận `[Đề xuất, QĐ-04]`. | Bắt buộc |
| QT-BG-15 | Trạng thái phụ thuộc thời gian (đóng nhận, hết hiệu lực, không thành) luôn đúng tại thời điểm người dùng xem hoặc thao tác, kể cả khi không ai mở trang lúc đến hạn. | Bắt buộc |
| QT-BG-16 | **Chấp nhận trực tiếp**: khách mua chấp nhận đúng một chào giá Đã nộp, còn hiệu lực, có số lượng cung ứng không nhỏ hơn số lượng yêu cầu. Thực hiện được khi yêu cầu ở Artisans Bidding, cả lúc Đang nhận lẫn Đã đóng nhận, kể cả sau khi đã nhờ BQL điều phối; chấp nhận lúc Đang nhận đồng thời đóng nhận chào giá. Đơn hàng có một phần phân bổ với số lượng bằng số lượng yêu cầu `[Đề xuất, QĐ-01]`. | Bắt buộc |
| QT-BG-17 | **Chấp nhận phương án**: khách mua chấp nhận phương án cung ứng đang Chờ khách duyệt của BQL ([mục 7.6](#orders)). | Bắt buộc |
| QT-BG-18 | Khi yêu cầu sang Buyer Accepted: chào giá trong lựa chọn thành Được chọn, còn lại thành Không được chọn. Mỗi nhà vườn được báo kết quả của mình. | Bắt buộc |
| QT-BG-19 | Khách mua sao chép một yêu cầu bất kỳ của mình thành nháp mới. | Nên |
| QT-BG-20 | Khách mua gia hạn hạn nhận chào giá khi yêu cầu còn ở giai đoạn Đang nhận. | Tùy chọn |
| QT-BG-21 | Trước khi chấp nhận, khách mua chỉ thấy thông tin công khai của nhà vườn chào giá. Khi một nhà vườn có phần phân bổ trong đơn, khách mua của đơn thấy thêm địa chỉ vườn và số điện thoại tài khoản của nhà vườn đó để phối hợp nhận hàng, kể cả khi số này không hiển thị trên hồ sơ công khai; form chào giá nêu rõ điều này `[Đề xuất, QĐ-24]`. | Bắt buộc |

#### Khóa bản ghi và xử lý đồng thời (QUO-03)

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-DT-01 | Mỗi chuyển tiếp trạng thái là nguyên tử: toàn bộ hệ quả được ghi, hoặc không có gì được ghi. Không tồn tại yêu cầu ở Buyer Accepted mà thiếu đơn hàng hay phần phân bổ. | Bắt buộc |
| QT-DT-02 | Thao tác ghi kiểm tra lại trạng thái hiện tại ở nơi lưu trữ ngay lúc ghi, không dựa vào trạng thái client gửi lên hay dữ liệu đã đọc trước đó. | Bắt buộc |
| QT-DT-03 | Thao tác dựa trên phiên bản cũ của bản ghi (chào giá đã được sửa, phương án đã bị thay) bị từ chối với lỗi xung đột và trả về dữ liệu mới nhất; không ghi đè âm thầm. | Bắt buộc |
| QT-DT-04 | Thao tác lặp không tạo hệ quả lần hai: một yêu cầu có tối đa một lần chấp nhận và một đơn hàng; một nhà vườn có tối đa một chào giá Đã nộp cho mỗi yêu cầu; mỗi phần phân bổ đi qua mỗi bước đúng một lần. | Bắt buộc |
| QT-DT-05 | Từ khi yêu cầu Đã đóng nhận, mọi chào giá bị đóng băng. Từ Buyer Accepted, nội dung yêu cầu, chào giá Được chọn và các dòng phân bổ không sửa được ngoài các chuyển tiếp đã định nghĩa. | Bắt buộc |
| QT-DT-06 | Bất biến số lượng luôn đúng, kể cả khi có thao tác đồng thời: lúc tạo đơn, tổng số lượng các phần phân bổ bằng số lượng đặt của đơn; sau đó số lượng đặt và số lượng từng phần không đổi (trừ điều phối lại theo QT-PB-18: số lượng chuyển từ phần này sang phần khác, tổng các phần, kể cả phần đã hủy, vẫn bằng số lượng đặt; phần chuyển hết có số lượng 0 và không tính là thiếu), phần bị hủy vẫn giữ số lượng để tính phần thiếu; số lượng phân bổ cho một nhà vườn không vượt số lượng nhà vườn đó đã chào; số lượng thực giao của một phần không vượt số lượng phân bổ của phần đó. | Bắt buộc |
| QT-DT-07 | Cơ chế kỹ thuật đã chọn (giao dịch, khóa bản ghi gốc, kiểm tra phiên bản, ràng buộc duy nhất) ghi ở mục “Kiểm soát đồng thời” của [kiến trúc](architecture.md). Khi triển khai, cơ chế phải được giải thích trong docs tính năng và có kiểm thử cho các tình huống trong bảng dưới. | Bắt buộc |

| Mã | Tình huống tranh chấp | Kết quả đúng |
| --- | --- | --- |
| TC-01 | Khách mua bấm “Chấp nhận” hai lần liên tiếp hoặc từ hai tab | Đúng một đơn hàng. Lần sau nhận kết quả “yêu cầu đã được chấp nhận” và thấy đơn đó |
| TC-02 | Khách mua chấp nhận chào giá X cùng lúc nhà vườn sửa hoặc rút X | Đúng một bên thành công. Nếu sửa/rút thắng, chấp nhận bị từ chối xung đột kèm dữ liệu mới. Nếu chấp nhận thắng, sửa/rút bị từ chối vì yêu cầu đã chốt |
| TC-03 | Khách mua chấp nhận trực tiếp chào giá của A ở một tab và chấp nhận phương án của BQL ở tab khác | Đúng một lựa chọn có hiệu lực; không có hai đơn |
| TC-04 | Khách mua chấp nhận cùng lúc với thao tác hủy yêu cầu | Đúng một thao tác thành công; trạng thái cuối nhất quán với thao tác thắng |
| TC-05 | Hai nhà vườn nộp chào giá cùng lúc cho yêu cầu đang ở Sent to Artisans | Cả hai chào giá được ghi; yêu cầu sang Artisans Bidding đúng một lần |
| TC-06 | Một nhà vườn gửi cùng một chào giá hai lần do mạng chậm | Chỉ có một chào giá Đã nộp |
| TC-07 | Nhà vườn nộp chào giá sát hạn | Được nhận nếu máy chủ nhận trước hoặc đúng hạn; ngược lại bị từ chối “đã hết hạn nhận chào giá” |
| TC-08 | Hai phiên BQL cùng sửa hoặc gửi phương án cho một yêu cầu | Bản dựa trên phiên bản cũ bị từ chối; luôn có tối đa một phương án Chờ khách duyệt |
| TC-09 | Khách mua chấp nhận phương án cùng lúc BQL thay phương án | Đúng một thao tác thành công; khách không bao giờ chấp nhận nhầm phương án đã bị thay |
| TC-10 | Nhà vườn ghi nhận “Đã giao” hai lần cho cùng phần phân bổ | Chỉ một lần có hiệu lực; đơn sang Delivered tối đa một lần |

#### Ngoại lệ

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Gửi yêu cầu chỉ định tới nhà vườn vừa bị tạm ngưng | Từ chối, yêu cầu ở lại Draft, đề nghị chọn nhà vườn khác |
| Nhà vườn được chỉ định từ chối | Yêu cầu sang Không thành; khách mua được gợi ý sao chép thành yêu cầu chung |
| Nhà vườn chào số lượng lớn hơn số lượng yêu cầu | Từ chối, báo tại trường số lượng |
| Khách mua chấp nhận trực tiếp chào giá có số lượng nhỏ hơn yêu cầu | Từ chối. Yêu cầu chung: gợi ý “Nhờ BQL điều phối”. Yêu cầu chỉ định: gợi ý hủy và sao chép thành yêu cầu chung |
| Khách mua chấp nhận chào giá đã hết hiệu lực hoặc đã rút | Từ chối xung đột, làm mới danh sách chào giá |
| Khách mua nhờ BQL điều phối khi chưa có chào giá còn hiệu lực, hoặc với yêu cầu chỉ định | Từ chối, nêu lý do |
| Nhà vườn không nằm trong danh sách nhận mở yêu cầu bằng URL | Từ chối “không đủ quyền”, không lộ nội dung |
| Nhà vườn bị tạm ngưng (hoặc tài khoản chủ bị tạm khóa) khi đang có chào giá Đã nộp | Chào giá thành Hết hiệu lực; khách mua và BQL thấy thay đổi |
| Thành viên bị tạm khóa tài khoản khi có yêu cầu đang mở | Yêu cầu chưa chấp nhận bị hủy; đơn đã chấp nhận do BQL quyết định |

#### Tiêu chí nghiệm thu

| Mã | Tiêu chí |
| --- | --- |
| NT-BUY-02-1 | Khách mua tạo yêu cầu chung 5.000 cành hoa cúc, giao sau 30 ngày: trước khi gửi thấy số nhà vườn phù hợp; sau khi gửi, đúng các nhà vườn có sản phẩm hoa cúc đang hiển thị thấy yêu cầu trong “Yêu cầu nhận được”, nhà vườn chỉ có hoa hồng không thấy. |
| NT-BUY-02-2 | Khách mua tạo yêu cầu chỉ định từ trang một nhà vườn: form điền sẵn nhà vườn; sau khi gửi chỉ nhà vườn đó thấy yêu cầu. |
| NT-BUY-02-3 | Gửi yêu cầu thiếu số lượng, số lượng bằng 0, ngày cần giao trong quá khứ, hạn nhận chào giá sau ngày cần giao: mỗi trường hợp bị từ chối ở cả giao diện và backend, lỗi nằm tại đúng trường. |
| NT-BUY-02-4 | Yêu cầu chung với phân loại chưa có nhà vườn nào bán: không gửi được, yêu cầu vẫn ở Draft Request. |
| NT-BUY-02-5 | Sau khi gửi, khách mua không sửa được số lượng hay ngày cần giao, kể cả khi gọi thao tác trực tiếp. |
| NT-QUO-01-1 | Nhà vườn được nhận mở yêu cầu, nộp chào giá gồm đơn giá, số lượng, ngày giao được, ngày hết hiệu lực: khách mua thấy chào giá với đúng các giá trị và thành tiền. |
| NT-QUO-01-2 | Nhà vườn sửa chào giá khi còn nhận: khách mua thấy giá trị mới và vẫn chỉ có một chào giá của nhà vườn đó. |
| NT-QUO-01-3 | Nhà vườn A không thấy chào giá, tên hay số lượng của nhà vườn B trên cùng yêu cầu, kể cả qua phản hồi dữ liệu. |
| NT-QUO-01-4 | Sau hạn nhận chào giá hoặc sau khi khách đóng sớm: nộp, sửa, rút chào giá đều bị từ chối. |
| NT-QUO-01-5 | Nhà vườn từ chối tham gia: khách mua thấy nhà vườn đó đã từ chối; nhà vườn không còn bị nhắc về yêu cầu. |
| NT-QUO-02-1 | Một yêu cầu đi trọn sáu trạng thái đúng thứ tự Draft Request → Sent to Artisans → Artisans Bidding → Buyer Accepted → In Production → Delivered; mỗi bước do đúng chủ thể ở bảng chuyển tiếp thực hiện; trạng thái hiện tại hiển thị cho cả ba vai trò liên quan. |
| NT-QUO-02-2 | Thử các chuyển tiếp sai: chấp nhận khi chưa có chào giá, nộp chào giá vào yêu cầu Draft, ghi nhận giao khi phần phân bổ chưa bắt đầu, sửa yêu cầu đã Delivered. Tất cả bị từ chối, trạng thái không đổi. |
| NT-QUO-02-3 | Yêu cầu hết hạn nhận mà không có chào giá hiển thị Không thành mà không cần ai thao tác; yêu cầu bị khách hủy hiển thị Đã hủy và nhà vườn không chào giá được nữa. |
| NT-QUO-02-4 | Màn hình chi tiết thể hiện rõ đang ở bước nào trong sáu bước và bước kế tiếp do ai thực hiện. |
| NT-QUO-03-1 | Kiểm thử tự động gửi hai lệnh chấp nhận đồng thời cho cùng một yêu cầu (TC-01, TC-03): sau khi chạy có đúng một đơn hàng và tập phần phân bổ nhất quán. |
| NT-QUO-03-2 | Kiểm thử tự động cho TC-02: chấp nhận và sửa chào giá đồng thời; kết quả luôn là một trong hai trạng thái hợp lệ, đơn hàng không bao giờ mang đơn giá khác với chào giá Được chọn. |
| NT-QUO-03-3 | Kiểm thử cho TC-05 và TC-06: hai nhà vườn nộp đồng thời đều được ghi; một nhà vườn gửi lặp chỉ có một chào giá. |
| NT-QUO-03-4 | Gây lỗi giữa chừng khi chấp nhận (mô phỏng lỗi lúc tạo phần phân bổ): yêu cầu vẫn ở Artisans Bidding, không có đơn hàng dở dang. |
| NT-QUO-03-5 | Sau mỗi kiểm thử đồng thời, bất biến số lượng QT-DT-06 được kiểm tra và đúng. |
| NT-QUO-03-6 | Docs tính năng giải thích cơ chế khóa hoặc kiểm soát đồng thời đã dùng và liên kết tới các kiểm thử trên. |

<a id="orders"></a>

### 7.6 Điều phối đơn hàng cho nhiều hộ (`orders`)

Yêu cầu: **ORD-01** (Bắt buộc, Đề §2 và Ghi chú), **OVR-02** (định hướng nghiệp vụ, Ghi chú).

Mô hình áp dụng `[QĐ-01, QĐ-20]`: **khách mua nhờ BQL điều phối, BQL lập phương án cung ứng, khách mua chấp nhận phương án, từng nhà vườn thực hiện phần của mình.** Cách này giữ đúng trạng thái Buyer Accepted của đề và trao việc phân bổ cho BQL như mô tả ở Đề §2.

**Luồng chính** (tiếp ví dụ 5.000 cành cúc)

1. Khách mua đã bấm “Nhờ BQL điều phối”; yêu cầu đã đóng nhận chào giá và có ba chào giá: A 2.000 cành giá 3.200 đ, B 2.500 cành giá 3.300 đ, C 1.500 cành giá 3.500 đ.
2. BQL mở yêu cầu, bấm “Lập phương án”. Hệ thống gợi ý: A 2.000, B 2.500, C 500. BQL có thể chỉnh số lượng từng dòng.
3. BQL gửi phương án. Khách mua thấy từng dòng (nhà vườn, số lượng, đơn giá, ngày giao, thành tiền), tổng tiền và đơn giá bình quân.
4. Khách mua chấp nhận. Hệ thống tạo đơn hàng với ba phần phân bổ; yêu cầu sang Buyer Accepted.
5. Mỗi nhà vườn xác nhận bắt đầu phần của mình, cập nhật tiến độ, liên kết lô hoa dùng để giao, rồi ghi nhận đã giao.
6. Khi phần đầu tiên bắt đầu, đơn sang In Production. Khi cả ba phần đã giao, đơn sang Delivered.

**Phương án cung ứng**

| Trạng thái | Ý nghĩa | Chuyển tiếp |
| --- | --- | --- |
| Bản nháp | BQL đang soạn | → Chờ khách duyệt khi BQL gửi |
| Chờ khách duyệt | Khách mua đang xem | → Được chấp nhận; → Bị từ chối (kèm lý do); → Bị thay thế khi BQL gửi bản mới; → Hết hiệu lực khi yêu cầu đóng hoặc một chào giá trong phương án hết hiệu lực |
| Được chấp nhận | Trở thành cơ sở của đơn hàng | Kết thúc |
| Bị từ chối, Bị thay thế, Hết hiệu lực | Không còn dùng | BQL có thể lập phương án mới |

**Phần phân bổ**

| Trạng thái | Ai chuyển | Điều kiện và dữ liệu |
| --- | --- | --- |
| Chờ bắt đầu | Hệ thống tạo khi khách chấp nhận | Gồm nhà vườn, số lượng, đơn giá, ngày giao cam kết lấy từ chào giá |
| Đang sản xuất | Nhà vườn sở hữu phần | Xác nhận bắt đầu; sau đó thêm được ghi chú tiến độ và liên kết lô hoa |
| Đã giao | Nhà vườn sở hữu phần | Ghi ngày giao thực tế (từ ngày bắt đầu phần đến ngày hiện tại) và số lượng thực giao (từ 1 đến số lượng phân bổ); nếu thực giao ít hơn số lượng phân bổ thì bắt buộc ghi lý do. Mỗi phần ghi nhận giao đúng một lần, không sửa lại và không tách thành nhiều đợt giao `[Đề xuất, QĐ-03]` |
| Đã hủy | BQL | Khi hủy đơn theo CT-09, hoặc hủy riêng phần theo QT-PB-20 |

Trong bối cảnh hoa tươi, “sản xuất” gồm chăm sóc lứa hoa dành cho đơn, thu hoạch, phân loại và bó.

**Quy tắc**

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-PB-01 | Chỉ BQL lập, sửa và gửi phương án. Phương án lập được khi yêu cầu chung ở Artisans Bidding, khách mua đã nhờ BQL điều phối (QT-BG-13, khi đó yêu cầu đã đóng nhận) và có ít nhất một chào giá còn hiệu lực `[Đề xuất, QĐ-20]`. | Bắt buộc |
| QT-PB-02 | Mỗi dòng phương án gắn với một chào giá Đã nộp còn hiệu lực của chính yêu cầu đó. Mỗi nhà vườn có tối đa một dòng. | Bắt buộc |
| QT-PB-03 | Số lượng mỗi dòng từ 1 đến số lượng nhà vườn đã chào. BQL không sửa đơn giá và ngày giao của nhà vườn. | Bắt buộc |
| QT-PB-04 | Tổng số lượng phương án lớn hơn 0 và không vượt số lượng yêu cầu. Nếu nhỏ hơn số lượng yêu cầu, phương án mang nhãn “Cung ứng một phần”, BQL phải ghi chú và khách mua phải xác nhận riêng rằng chấp nhận thiếu. | Bắt buộc |
| QT-PB-05 | Hệ thống gợi ý phương án ban đầu: ưu tiên chào giá giao kịp ngày cần giao, đơn giá thấp trước; cùng giá thì ngày giao sớm hơn, rồi nộp sớm hơn; lấy tối đa số lượng từng hộ cho đến khi đủ. Chào giá giao trễ chỉ được dùng khi chưa đủ và được đánh dấu. | Nên |
| QT-PB-06 | Mỗi yêu cầu có tối đa một phương án Chờ khách duyệt. Gửi bản mới làm bản cũ thành Bị thay thế. | Bắt buộc |
| QT-PB-07 | Khách mua thấy đầy đủ phương án và tổng giá trị trước khi quyết định; có thể từ chối kèm lý do để BQL lập lại. | Bắt buộc |
| QT-PB-08 | Khi phương án được chấp nhận, đơn hàng được tạo với số lượng bằng tổng phương án, giá trị bằng tổng thành tiền các dòng, và mỗi dòng thành một phần phân bổ. | Bắt buộc |
| QT-PB-09 | Một đơn hàng có thể có nhiều phần phân bổ của nhiều nhà vườn. Hệ thống không giả định một chào giá thắng nhận toàn bộ đơn `[Đề §2, Ghi chú]`. | Bắt buộc |
| QT-PB-10 | Phần phân bổ đi đúng thứ tự Chờ bắt đầu → Đang sản xuất → Đã giao; chỉ nhà vườn sở hữu phần thực hiện. | Bắt buộc |
| QT-PB-11 | Sau khi chấp nhận, trạng thái luồng được tổng hợp từ các phần chưa bị hủy: chưa phần nào từng bắt đầu thì Buyer Accepted; đã có phần bắt đầu và còn phần chưa giao thì In Production; mọi phần chưa bị hủy đều Đã giao thì Delivered. Trạng thái không lùi: một phần đã bắt đầu rồi bị hủy không đưa đơn về Buyer Accepted `[Đề xuất, QĐ-03, QĐ-21]`. | Bắt buộc |
| QT-PB-12 | Các nhà vườn giao phần của mình độc lập theo ngày cam kết. Đơn hiển thị số phần đã giao trên tổng số phần và số lượng thực giao trên số lượng đặt; phần bị hủy hiển thị riêng kèm lý do và số lượng thiếu. | Bắt buộc |
| QT-PB-13 | Nhà vườn chỉ thấy phần của mình và thông tin chung của đơn (mặt hàng, quy cách, ngày cần giao, cách nhận hàng, liên hệ khách); không thấy đơn giá và số lượng của nhà vườn khác. Khách mua và BQL thấy mọi phần; khách mua thấy liên hệ của từng nhà vườn trong đơn theo QT-BG-21. | Bắt buộc |
| QT-PB-14 | Phần quá ngày giao cam kết mà chưa Đã giao được đánh dấu “Trễ hạn” cho khách mua, nhà vườn và BQL. Đây là nhãn tính toán, không phải trạng thái. | Bắt buộc |
| QT-PB-15 | BQL có màn hình theo dõi mọi đơn, lọc theo trạng thái và theo trễ hạn. | Bắt buộc |
| QT-PB-16 | Nhà vườn liên kết phần phân bổ với một hoặc nhiều lô hoa đã công bố của mình; khách mua mở được trang truy xuất của các lô đó từ đơn hàng `[Đề xuất, QĐ-05]`. | Nên |
| QT-PB-17 | Khách mua xác nhận “Đã nhận hàng” cho từng phần hoặc gửi phản ánh cho BQL. Việc này không chặn trạng thái Delivered `[Đề xuất, QĐ-03]`. | Nên |
| QT-PB-18 | Điều phối lại: khi một phần phân bổ ở Chờ bắt đầu hoặc Đang sản xuất của đơn đang Buyer Accepted hoặc In Production, BQL đề nghị chuyển toàn bộ hoặc một phần số lượng của phần đó sang nhà vườn khác đã chào giá cho yêu cầu này, đang Hoạt động, có hồ sơ công khai và chào giá còn hiệu lực, trong giới hạn số lượng nhà vườn đó đã chào trừ tổng số họ đang giữ trong đơn, kèm lý do bắt buộc. Phần mới dùng đơn giá và ngày giao của chào giá nhận. Nhà vườn nhận phải xác nhận; khách mua cũng phải xác nhận nếu tổng giá trị đơn tăng. Khi đủ xác nhận, hệ thống áp dụng nguyên tử: giảm phần nguồn (về 0 thì Đã hủy với lý do ‘Đã điều phối sang nhà vườn khác’, số lượng 0, không tính là thiếu), tạo phần mới ở Chờ bắt đầu, cập nhật tổng giá trị và trạng thái đơn; số lượng đặt không đổi. Mỗi phần nguồn có tối đa một đề nghị đang chờ; đề nghị kết thúc ở Đã áp dụng, Bị từ chối, Đã rút (BQL) hoặc Hết hiệu lực (phần nguồn đã giao hoặc hủy, đơn bị hủy, chào giá nhận quá hạn hoặc điều kiện không còn đúng). `[QĐ-18]` | Tùy chọn |
| QT-PB-19 | Luồng mua đáp ứng đặt hàng theo lô lớn: không có giỏ hàng lẻ; mọi giao dịch mua bắt đầu bằng YCBG `[Ghi chú]`. | Bắt buộc |
| QT-PB-20 | Hủy riêng một phần: khi một nhà vườn không thể thực hiện, BQL hủy phần phân bổ đang Chờ bắt đầu hoặc Đang sản xuất của nhà vườn đó, bắt buộc ghi lý do, với điều kiện đơn còn ít nhất một phần khác chưa bị hủy (nếu không thì dùng hủy đơn CT-09). Số lượng đặt của đơn giữ nguyên; khách mua và nhà vườn liên quan thấy phần bị hủy. Nếu sau khi hủy mọi phần còn lại đều Đã giao thì đơn sang Delivered. Khi chưa làm quy tắc này, đơn có phần không thực hiện được sau khi phần khác đã giao sẽ dừng ở In Production; ghi rõ là giới hạn đã biết `[Đề xuất, QĐ-21]`. | Nên |

**Ngoại lệ**

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Tổng chào giá không đủ số lượng yêu cầu | BQL lập được phương án “Cung ứng một phần” theo QT-PB-04, hoặc không lập; khách mua tự quyết định chấp nhận hay hủy |
| BQL nhập số lượng dòng vượt số lượng nhà vườn đã chào | Từ chối, báo tại dòng |
| Một chào giá trong phương án Chờ khách duyệt hết hiệu lực | Phương án thành Hết hiệu lực; khách mua không chấp nhận được; BQL được báo để lập lại |
| Khách mua từ chối phương án | Yêu cầu vẫn ở Artisans Bidding; BQL thấy lý do |
| Nhà vườn báo không thể thực hiện phần đã nhận, hoặc bị tạm ngưng khi phần còn dở | Nhà vườn ghi chú vào tiến độ nếu còn đăng nhập được. BQL hủy đơn (CT-09) khi chưa phần nào giao, hủy riêng phần đó (QT-PB-20), hoặc điều phối lại (QT-PB-18) |
| Nhà vườn ghi nhận giao với số lượng lớn hơn số lượng phân bổ | Từ chối |
| Nhà vườn ghi nhận giao với số lượng 0, ngày giao ở tương lai hoặc trước ngày bắt đầu phần | Từ chối, báo tại trường |
| BQL lập phương án khi khách mua chưa nhờ điều phối | Từ chối; yêu cầu không nằm trong danh sách “Yêu cầu cần điều phối” |
| BQL hủy đơn khi đã có phần Đã giao | Từ chối; phần còn lại tiếp tục, hoặc được xử lý theo QT-PB-20 hay QT-PB-18 |

**Tiêu chí nghiệm thu**

| Mã | Tiêu chí |
| --- | --- |
| NT-ORD-01-1 | Với yêu cầu 5.000 cành và ba chào giá 2.000, 2.500, 1.500: BQL lập phương án 2.000 + 2.500 + 500 và gửi; khách mua thấy ba dòng, tổng số lượng 5.000 và tổng tiền đúng bằng tổng thành tiền các dòng. |
| NT-ORD-01-2 | Khách mua chấp nhận phương án: yêu cầu sang Buyer Accepted, đơn hàng có đúng ba phần phân bổ với nhà vườn, số lượng, đơn giá khớp phương án; ba chào giá thành Được chọn. |
| NT-ORD-01-3 | BQL nhập 2.200 cho nhà vườn chỉ chào 2.000, hoặc tổng 5.100 cho yêu cầu 5.000: phương án bị từ chối, không gửi được. |
| NT-ORD-01-4 | Tài khoản khách mua hoặc nhà vườn gọi thao tác lập, gửi phương án: bị từ chối. |
| NT-ORD-01-5 | Nhà vườn A bắt đầu phần của mình: đơn sang In Production; phần của B và C vẫn Chờ bắt đầu. A giao xong trong khi B, C chưa: đơn vẫn In Production và hiển thị “1/3 phần đã giao”. |
| NT-ORD-01-6 | Cả ba phần Đã giao: đơn tự sang Delivered; khách mua, ba nhà vườn và BQL đều thấy trạng thái mới. |
| NT-ORD-01-7 | Nhà vườn A mở đơn: chỉ thấy phần của mình, không thấy đơn giá hay số lượng của B và C, kể cả trong phản hồi dữ liệu. Nhà vườn A gọi thao tác cập nhật phần của B: bị từ chối. |
| NT-ORD-01-8 | Nhà vườn ghi nhận Đã giao khi phần còn Chờ bắt đầu: bị từ chối. |
| NT-ORD-01-9 | Phương án “Cung ứng một phần” (tổng 4.000 trên 5.000): khách mua thấy cảnh báo thiếu 1.000 và phải xác nhận riêng mới chấp nhận được; đơn hàng có số lượng 4.000. |
| NT-ORD-01-10 | Khách mua từ chối phương án kèm lý do: BQL thấy lý do, lập và gửi phương án mới; phương án cũ không chấp nhận được nữa. |
| NT-ORD-01-11 | Phần phân bổ quá ngày giao cam kết mà chưa giao hiển thị nhãn “Trễ hạn” trên màn hình của BQL và khách mua. |
| NT-ORD-01-12 | BQL gọi thao tác lập phương án cho yêu cầu mà khách mua chưa nhờ điều phối: bị từ chối. Sau khi khách bấm “Nhờ BQL điều phối”: yêu cầu xuất hiện trong “Yêu cầu cần điều phối”, nhà vườn không nộp hay sửa chào giá được nữa, BQL lập được phương án. |
| NT-ORD-01-13 | Nếu làm QT-PB-20: đơn ba phần, A đã giao, B báo không làm được. BQL hủy phần của B kèm lý do; khi C giao xong, đơn sang Delivered và hiển thị số lượng thiếu đúng bằng phần của B. BQL thử hủy phần cuối cùng chưa bị hủy: bị từ chối. |
| NT-OVR-02-1 | Không có chức năng giỏ hàng hay mua lẻ; từ trang sản phẩm chỉ có lối “Yêu cầu báo giá” với số lượng và đơn vị sỉ. |
| NT-OVR-02-2 | Luồng chấp nhận trực tiếp một chào giá đủ số lượng tạo đơn có một phần phân bổ và đi tới Delivered theo cùng quy tắc như đơn nhiều hộ. |

<a id="village-map"></a>

### 7.7 Bản đồ tham quan làng hoa (`village-map`)

Yêu cầu: **MAP-01** (Bắt buộc, Đề §4.3), **MAP-02** (Bắt buộc, Đề §3).

**Luồng chính**

1. Khách mở “Bản đồ làng hoa”. Bản đồ hiện khu vực Tây Tựu với ghim của các nhà vườn có hồ sơ công khai.
2. Ghim thể hiện ngay trạng thái tham quan. Khách bật “Chỉ hiện vườn đang mở cửa” để lọc.
3. Khách bấm một ghim, popup hiện thông tin vắn tắt của nhà vườn và nút “Xem nhà vườn”.
4. Nhà vườn khai báo vị trí bằng cách bấm chọn điểm trên bản đồ và khai báo lịch đón khách.

**Thông tin tham quan do nhà vườn khai báo** `[Đề xuất, QĐ-11]`

| Trường | Ghi chú |
| --- | --- |
| Có đón khách tham quan | Có hoặc Không |
| Lịch mở cửa theo thứ trong tuần | Mỗi ngày: nghỉ, hoặc giờ mở và giờ đóng |
| Hoạt động trải nghiệm | Chọn nhiều: tham quan vườn, chụp ảnh, tự tay cắt hoa, học bó và cắm hoa, mua hoa tại vườn |
| Phí tham khảo | Văn bản ngắn, không bắt buộc |
| Lưu ý cho khách | Ví dụ: xin phép trước khi chụp ảnh, không tự ý hái hoa |
| Tạm ngưng đón khách | Bật, tắt; có thể kèm lý do và ngày mở lại |

**Trạng thái tham quan hiển thị cho khách** (tính tại thời điểm xem, theo giờ Việt Nam)

| Hiển thị | Điều kiện |
| --- | --- |
| Đang mở cửa đón khách | Có đón khách, không tạm ngưng, giờ hiện tại nằm trong khung giờ của hôm nay |
| Đã đóng cửa — mở lại lúc … | Có đón khách, không tạm ngưng, ngoài khung giờ |
| Tạm ngưng đón khách | Đang bật tạm ngưng |
| Không đón khách tham quan | Nhà vườn khai Không, hoặc chưa khai lịch |

**Quy tắc**

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-BD-01 | Trang bản đồ tích hợp một dịch vụ hoặc thư viện bản đồ số tương tác: phóng to, thu nhỏ, kéo được `[Đề §4.3]`. Thư viện đã chọn ghi ở [kiến trúc](architecture.md). | Bắt buộc |
| QT-BD-02 | Mỗi nhà vườn có hồ sơ công khai được hiển thị bằng một ghim tại đúng vĩ độ, kinh độ đã lưu. Vĩ độ trong khoảng −90 đến 90, kinh độ −180 đến 180. Vị trí ngoài khu vực làng hoa do BQL cấu hình thì cảnh báo nhà vườn và đánh dấu để BQL kiểm tra khi duyệt `[Đề xuất, QĐ-15]`. | Bắt buộc |
| QT-BD-03 | Bấm ghim mở popup gồm: tên nhà vườn, ảnh đại diện, loại hoa chính, trạng thái tham quan, giờ mở cửa hôm nay, liên kết tới trang nhà vườn `[Đề §4.3]`. | Bắt buộc |
| QT-BD-04 | Trạng thái tham quan nhìn thấy được ngay trên ghim, phân biệt bằng cả màu và biểu tượng hoặc nhãn, không chỉ bằng màu `[Đề §3]`. | Bắt buộc |
| QT-BD-05 | Có bộ lọc “Chỉ hiện vườn đang mở cửa”; bật, tắt bộ lọc không tải lại trang. | Bắt buộc |
| QT-BD-06 | Chỉ nhà vườn sở hữu sửa vị trí và thông tin tham quan. Thay đổi có hiệu lực ở lần tải dữ liệu bản đồ kế tiếp. | Bắt buộc |
| QT-BD-07 | Nhà vườn chọn vị trí bằng cách bấm trên bản đồ; hệ thống điền vĩ độ, kinh độ. Nhập tay tọa độ vẫn được phép. | Nên |
| QT-BD-08 | Có danh sách nhà vườn dạng văn bản song song với bản đồ, dùng được khi dịch vụ bản đồ lỗi và trên màn hình nhỏ. | Bắt buộc |
| QT-BD-09 | Lọc ghim theo loại hoa chính; nút “Chỉ đường” mở ứng dụng bản đồ bên ngoài. | Nên |
| QT-BD-10 | Điểm chung của làng (chợ hoa đêm, đình làng) do BQL quản lý. | Tùy chọn |

**Ngoại lệ**

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Dịch vụ bản đồ không tải được | Thông báo lỗi kèm thử lại; danh sách nhà vườn dạng văn bản vẫn hiển thị trạng thái tham quan |
| Chưa có nhà vườn nào công khai | Bản đồ hiện khu vực làng kèm thông báo chưa có vườn hoa |
| Bật lọc mà không có vườn nào đang mở | Thông báo rỗng, gợi ý tắt lọc và hiển thị giờ mở gần nhất nếu có |
| Hai nhà vườn có vị trí trùng hoặc rất gần | Người dùng vẫn chọn được từng nhà vườn (gom cụm hoặc tách ghim khi phóng to) |
| Giờ đóng cửa không sau giờ mở cửa | Từ chối, báo tại trường |

**Tiêu chí nghiệm thu**

| Mã | Tiêu chí |
| --- | --- |
| NT-MAP-01-1 | Trang bản đồ hiển thị bản đồ tương tác với số ghim bằng đúng số nhà vườn có hồ sơ công khai trong dữ liệu. |
| NT-MAP-01-2 | Đổi vị trí của một nhà vườn rồi tải lại bản đồ: ghim nằm ở vị trí mới; so tọa độ ghim với dữ liệu đã lưu thấy trùng khớp. |
| NT-MAP-01-3 | Bấm ghim của nhà vườn X: popup hiện đúng tên, ảnh, loại hoa chính và trạng thái tham quan của X; liên kết trong popup mở đúng trang của X. |
| NT-MAP-01-4 | Nhập vĩ độ 95 hoặc bỏ trống kinh độ: bị từ chối ở cả giao diện và backend. |
| NT-MAP-01-5 | Nhà vườn bị tạm ngưng hoặc hồ sơ chưa công khai không có ghim. |
| NT-MAP-01-6 | Chặn kết nối tới dịch vụ bản đồ: trang hiện thông báo lỗi và danh sách nhà vườn dạng văn bản vẫn dùng được. |
| NT-MAP-01-7 | Ở chiều rộng 360 px: bản đồ kéo, phóng to được bằng chạm; popup đọc được và đóng được. |
| NT-MAP-02-1 | Nhà vườn khai lịch thứ Bảy 8:00–17:00. Xem bản đồ lúc 10:00 thứ Bảy: ghim và popup ghi “Đang mở cửa đón khách”. Xem lúc 18:00: ghi “Đã đóng cửa” kèm giờ mở lại. |
| NT-MAP-02-2 | Nhà vườn bật tạm ngưng trong giờ mở cửa: bản đồ hiển thị “Tạm ngưng đón khách” ở lần tải kế tiếp; tắt tạm ngưng thì trở lại “Đang mở cửa”. |
| NT-MAP-02-3 | Bật “Chỉ hiện vườn đang mở cửa”: chỉ còn ghim của các vườn đang mở; trang không tải lại. |
| NT-MAP-02-4 | Popup và trang nhà vườn liệt kê hoạt động trải nghiệm và lưu ý cho khách mà nhà vườn đã khai. |
| NT-MAP-02-5 | Nhà vườn A không sửa được lịch đón khách của nhà vườn B. |

<a id="community"></a>

### 7.8 Tin tức cộng đồng (`community`)

Yêu cầu: **ADM-02** (Bắt buộc, Đề §3).

**Luồng chính**

1. BQL soạn tin: tiêu đề, chuyên mục, nội dung, ảnh, phạm vi xem, thời gian áp dụng nếu có.
2. BQL đăng tin. Tin xuất hiện trong mục Tin cộng đồng của nhà vườn; tin công khai còn xuất hiện ở trang tin tức chung.
3. Nhà vườn mở danh sách, lọc theo chuyên mục, đọc chi tiết.
4. BQL sửa, ghim hoặc gỡ tin.

**Nội dung tin**

| Trường | Bắt buộc | Ghi chú |
| --- | --- | --- |
| Tiêu đề | Có | 5–150 ký tự |
| Chuyên mục | Có | Giá vật tư (giống, phân bón, thuốc bảo vệ thực vật); Lịch cúp điện, nước; Chính sách hỗ trợ; Thời tiết, sâu bệnh; Thông báo chung `[Đề §3, Đề xuất]` |
| Nội dung | Có | Văn bản có định dạng cơ bản |
| Ảnh minh họa | Không | Tối đa 5 ảnh |
| Phạm vi xem | Có | **Nội bộ làng nghề** (nhà vườn và BQL) hoặc **Công khai** `[Đề xuất, QĐ-12]` |
| Thời gian áp dụng | Không | Từ ngày giờ đến ngày giờ, ví dụ khoảng cúp điện |
| Ghim đầu trang | Không | |
| Trạng thái | — | Nháp, Đã đăng, Đã gỡ |

**Quy tắc**

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-TT-01 | Chỉ BQL tạo, sửa, đăng, ghim, gỡ tin. | Bắt buộc |
| QT-TT-02 | Tin Nháp và Đã gỡ chỉ BQL thấy. Tin Đã đăng phạm vi Nội bộ chỉ nhà vườn Hoạt động và BQL thấy; phạm vi Công khai thì mọi người thấy. | Bắt buộc |
| QT-TT-03 | Danh sách xếp tin ghim trước, sau đó theo thời điểm đăng mới nhất; lọc được theo chuyên mục. | Bắt buộc |
| QT-TT-04 | Nội dung do người dùng nhập được hiển thị an toàn: mã kịch bản và thẻ không được phép không bao giờ được thực thi trên trang người đọc. | Bắt buộc |
| QT-TT-05 | Tin có thời gian áp dụng đã kết thúc mang nhãn “Đã hết hiệu lực” và vẫn đọc được. | Bắt buộc |
| QT-TT-06 | Tin hiển thị thời điểm đăng và thời điểm sửa gần nhất. | Bắt buộc |
| QT-TT-07 | Tin Lịch cúp điện và tin ghim mới hiện nổi bật trên màn hình tổng quan của nhà vườn. | Nên |

**Ngoại lệ**

| Tình huống | Hệ thống xử lý |
| --- | --- |
| Đăng tin thiếu tiêu đề hoặc nội dung | Từ chối, báo tại trường |
| Thời gian áp dụng có thời điểm kết thúc trước thời điểm bắt đầu | Từ chối, báo tại trường |
| Khách mở URL của tin Nội bộ hoặc tin Đã gỡ | Trang “không tìm thấy” hoặc yêu cầu đăng nhập; không lộ nội dung |
| Chưa có tin nào | Trạng thái rỗng phù hợp vai trò |

**Tiêu chí nghiệm thu**

| Mã | Tiêu chí |
| --- | --- |
| NT-ADM-02-1 | BQL đăng tin “Lịch cúp điện” phạm vi Nội bộ có thời gian áp dụng: nhà vườn đăng nhập thấy tin trong danh sách với đúng chuyên mục và khoảng thời gian; khách không đăng nhập và khách mua không thấy, kể cả bằng URL trực tiếp. |
| NT-ADM-02-2 | BQL đăng tin phạm vi Công khai: tin hiện ở trang tin tức chung khi không đăng nhập. |
| NT-ADM-02-3 | BQL sửa rồi gỡ một tin: nội dung mới hiển thị sau khi sửa; sau khi gỡ, tin biến mất khỏi danh sách của nhà vườn. |
| NT-ADM-02-4 | Nhà vườn hoặc khách mua gọi thao tác tạo, sửa, gỡ tin: bị từ chối, dữ liệu không đổi. |
| NT-ADM-02-5 | Đăng tin có nội dung chứa đoạn mã kịch bản: khi xem tin, mã không chạy và trang hiển thị bình thường. |
| NT-ADM-02-6 | Lọc theo chuyên mục “Giá vật tư”: chỉ còn tin thuộc chuyên mục đó; tin ghim đứng đầu. |
| NT-ADM-02-7 | Tin có thời gian áp dụng đã qua hiển thị nhãn “Đã hết hiệu lực”. |

<a id="media"></a>

### 7.9 Ảnh và đa phương tiện (dùng chung)

Yêu cầu: **MED-01** (Bắt buộc, Đề §4.4). Áp dụng cho ảnh hồ sơ, chứng nhận, sản phẩm, mốc nhật ký, ảnh tham khảo của YCBG và ảnh tin tức.

| Mã | Quy tắc | Mức |
| --- | --- | --- |
| QT-ANH-01 | Người dùng chọn và tải nhiều ảnh trong một lần, tối đa 10 ảnh mỗi lần `[Đề xuất]`. | Bắt buộc |
| QT-ANH-02 | Chấp nhận ảnh JPEG, PNG, WebP, mỗi ảnh tối đa 8 MB `[Đề xuất]`. Backend kiểm tra nội dung tệp thực sự là ảnh, không chỉ dựa vào đuôi tệp hay thông tin trình duyệt gửi. | Bắt buộc |
| QT-ANH-03 | Backend tạo cho mỗi ảnh ít nhất hai phiên bản đã nén: ảnh thu nhỏ cho danh sách (cạnh dài tối đa 480 px) và ảnh xem chi tiết (cạnh dài tối đa 1.600 px) `[Đề xuất]`. Giữ tỉ lệ và đúng chiều xoay của ảnh gốc. | Bắt buộc |
| QT-ANH-04 | Mọi danh sách, lưới và popup chỉ dùng ảnh thu nhỏ; ảnh ngoài vùng nhìn thấy được tải trễ. Ảnh gốc không được tải ở trang danh sách. | Bắt buộc |
| QT-ANH-05 | Kết quả được báo theo từng ảnh: ảnh hợp lệ được lưu, ảnh lỗi nêu rõ tên tệp và lý do; người dùng tải lại riêng ảnh lỗi. | Bắt buộc |
| QT-ANH-06 | Giao diện hiển thị tiến trình tải, xem trước, cho xóa, sắp xếp và chọn ảnh bìa. | Bắt buộc |
| QT-ANH-07 | Chỉ chủ sở hữu đối tượng (hồ sơ, sản phẩm, lô, yêu cầu) hoặc BQL với tin tức được tải ảnh vào đối tượng đó. | Bắt buộc |
| QT-ANH-08 | Tên tệp lưu trữ do hệ thống đặt; tên tệp gốc không được dùng làm đường dẫn. | Bắt buộc |
| QT-ANH-09 | Gỡ thông tin vị trí chụp khỏi ảnh trước khi công khai. | Nên |
| QT-ANH-10 | Mỗi ảnh có mô tả thay thế; mặc định lấy từ tên đối tượng, người dùng sửa được. | Nên |

| Mã | Tiêu chí nghiệm thu |
| --- | --- |
| NT-MED-01-1 | Chọn 10 ảnh trong một lần tải cho một sản phẩm: cả 10 được lưu, hiển thị tiến trình, tải lại trang vẫn thấy đủ theo thứ tự đã xếp. |
| NT-MED-01-2 | Tải một ảnh gốc khoảng 5 MB, cạnh dài trên 4.000 px: ảnh trong lưới danh mục có cạnh dài không quá 480 px và dung lượng không quá 100 KB; ảnh ở trang chi tiết không quá 1.600 px `[Đề xuất]`. Quan sát bằng công cụ mạng của trình duyệt. |
| NT-MED-01-3 | Với bộ dữ liệu demo có ít nhất 200 sản phẩm: trang danh mục tải tối đa 24 sản phẩm mỗi lần, không yêu cầu nào tới ảnh gốc, cuộn và tải thêm mượt. |
| NT-MED-01-4 | Tải tệp không phải ảnh được đổi đuôi thành `.jpg`, tệp 20 MB, và tệp định dạng không hỗ trợ: cả ba bị backend từ chối với lý do riêng; không tệp nào được lưu. |
| NT-MED-01-5 | Tải 5 ảnh trong đó 1 ảnh không hợp lệ: 4 ảnh được lưu, ảnh lỗi được nêu tên và lý do. |
| NT-MED-01-6 | Nhà vườn A gọi trực tiếp thao tác tải ảnh vào sản phẩm của nhà vườn B: bị từ chối. |

<a id="notifications"></a>

### 7.10 Thông báo trong ứng dụng

Mức **Nên** `[Đề xuất, QĐ-19]`. Yêu cầu tối thiểu bắt buộc đã nằm ở các mục trên: nhà vườn thấy yêu cầu trong “Yêu cầu nhận được”, mỗi vai trò thấy trạng thái mới khi mở danh sách của mình.

Nếu làm, người dùng đã đăng nhập có danh sách thông báo và số chưa đọc cho các sự kiện:

| Sự kiện | Người nhận |
| --- | --- |
| Hồ sơ đăng ký được duyệt hoặc bị từ chối | Nhà vườn |
| Có yêu cầu báo giá mới | Nhà vườn được nhận |
| Có chào giá mới; nhà vườn từ chối tham gia | Khách mua |
| Yêu cầu cần điều phối; khách từ chối phương án | BQL |
| Có phương án cung ứng chờ duyệt | Khách mua |
| Kết quả chào giá: được chọn hoặc không được chọn | Nhà vườn đã chào giá |
| Phần phân bổ bắt đầu, đã giao, trễ hạn | Khách mua, BQL |
| Yêu cầu hoặc đơn bị hủy, không thành | Các bên liên quan |

Gửi email hoặc tin nhắn là Tùy chọn.

<a id="muc-8"></a>

## 8. Yêu cầu chất lượng theo tiêu chí chấm

### 8.1 Giao diện và trải nghiệm — UI-01, UI-02 (G02, G03)

| Mã | Yêu cầu | Mức |
| --- | --- | --- |
| QT-UI-01 | Giao diện tập trung vào ảnh: ảnh hoa và vườn chiếm vai trò chính ở trang chủ, danh mục, trang nhà vườn, trang truy xuất `[Đề §4.4]`. | Bắt buộc |
| QT-UI-02 | Có bộ nhận diện riêng cho Hoa Tây Tựu, dùng nhất quán trên mọi trang: bảng màu, kiểu chữ, biểu trưng, cách trình bày thẻ và nút, khẩu hiệu “Tinh hoa làng nghề, muôn phương lan tỏa”. Nội dung thiết kế do bước thiết kế quyết định. | Bắt buộc |
| QT-UI-03 | Responsive ở ít nhất ba cỡ: điện thoại (360–480 px), máy tính bảng (khoảng 768 px), máy tính (từ 1.280 px). Không cuộn ngang, không vỡ bố cục, vùng chạm đủ lớn để thao tác bằng ngón tay. | Bắt buộc |
| QT-UI-04 | Điều hướng nhất quán theo vai trò; người dùng luôn biết mình đang ở đâu và quay lại được. Chức năng chính của mỗi vai trò tới được trong không quá ba lần bấm từ trang đầu của vai trò đó. | Bắt buộc |
| QT-UI-05 | Biểu mẫu có nhãn rõ, lỗi hiển thị cạnh trường, giữ dữ liệu đã nhập khi lỗi. Chữ và nền đủ tương phản; ảnh có mô tả thay thế; trạng thái không chỉ thể hiện bằng màu. | Bắt buộc |
| QT-UI-06 | CSS do nhóm tự thiết kế và tự viết; không dựa vào bộ giao diện dựng sẵn cho phần trình bày chính. Thư viện bản đồ, QR và các thư viện không phải bộ giao diện không thuộc hạn chế này `[Ghi chú]`. Nếu thêm thư viện giao diện lớn, ghi lý do vào kiến trúc. | Nên (khuyến nghị của ghi chú) |

| Mã | Tiêu chí nghiệm thu |
| --- | --- |
| NT-UI-01-1 | Các trang trang chủ, danh mục, chi tiết sản phẩm, nhà vườn, bản đồ, truy xuất, tạo YCBG, chi tiết YCBG, đơn hàng, ghi nhật ký được kiểm tra ở 360 px, 768 px và 1.280 px: không cuộn ngang, không chồng lấn, thao tác chính thực hiện được. |
| NT-UI-01-2 | Một người chưa dùng hệ thống thực hiện được KB-01 và KB-02 mà không cần hướng dẫn. |
| NT-UI-01-3 | Màu, kiểu chữ, biểu trưng và kiểu thành phần giống nhau giữa khu công khai và khu quản lý. |
| NT-UI-01-4 | Mỗi màn hình có dữ liệu từ máy chủ thể hiện đủ bốn trạng thái theo QT-CH-05 khi được kiểm tra với mạng chậm, dữ liệu rỗng và lỗi máy chủ. |
| NT-UI-02-1 | Rà mã nguồn: phần trình bày chính dùng CSS của nhóm; mọi thư viện giao diện bên ngoài (nếu có) được liệt kê kèm lý do trong kiến trúc. |

### 8.2 Tải bộ phận và API — TEC-01 (G04)

Các thao tác sau phải dùng yêu cầu bất đồng bộ tới API trả JSON và chỉ cập nhật phần giao diện liên quan, không tải lại toàn trang:

- Lọc, tìm, sắp xếp, tải thêm ở danh mục, danh sách nhà vườn, tin tức.
- Tải dữ liệu ghim, mở popup và lọc trên bản đồ.
- Kiểm tra hợp lệ và gửi mọi biểu mẫu; tải ảnh có tiến trình.
- Thêm, sửa, xóa mốc nhật ký; công bố, đóng lô.
- Gửi yêu cầu; nộp, sửa, rút chào giá; lập, gửi, chấp nhận, từ chối phương án.
- Bắt đầu, cập nhật tiến độ, ghi nhận giao phần phân bổ.
- Duyệt, từ chối, tạm ngưng nhà vườn; tạm khóa tài khoản; đăng, ghim, gỡ tin.

| Mã | Tiêu chí nghiệm thu |
| --- | --- |
| NT-TEC-01-1 | Với ít nhất năm thao tác thuộc năm nhóm khác nhau ở trên, công cụ mạng của trình duyệt cho thấy yêu cầu tới API, phản hồi JSON, và không có lần tải lại tài liệu trang. |
| NT-TEC-01-2 | Sau mỗi thao tác đó, đúng phần giao diện liên quan thay đổi (ví dụ danh sách chào giá có thêm một dòng), vị trí cuộn và các phần khác giữ nguyên. |
| NT-TEC-01-3 | Trong lúc chờ phản hồi, nút gửi bị vô hiệu và có chỉ báo đang xử lý; khi lỗi mạng có thông báo và thử lại được mà không mất dữ liệu đã nhập. |
| NT-TEC-01-4 | Mọi dữ liệu nghiệp vụ hiển thị ở khu quản lý được lấy từ API; không nhúng cứng trong trang. |

### 8.3 Xử lý nhập liệu — TEC-03 (G06)

Mọi trường được kiểm tra ở giao diện để hỗ trợ người dùng và kiểm tra lại ở backend để bảo đảm; backend là nơi quyết định.

| Loại hỗ trợ | Yêu cầu cụ thể |
| --- | --- |
| Kiểm tra hợp thức | Bắt buộc, độ dài, kiểu số nguyên dương, khoảng ngày, định dạng email và số điện thoại Việt Nam, khoảng tọa độ, quan hệ giữa các trường (hạn nhận chào giá không sau ngày cần giao; giờ đóng sau giờ mở; số lượng chào không vượt số lượng yêu cầu) |
| Tự động điền | Thông tin liên hệ từ tài khoản vào YCBG; phân loại, sản phẩm, đơn vị, nhà vườn khi tạo yêu cầu từ trang sản phẩm; đơn vị tính của yêu cầu vào chào giá; ngày hết hiệu lực mặc định cho chào giá; tọa độ khi chọn điểm trên bản đồ |
| Gợi ý | Tên công đoạn khi ghi mốc nhật ký; phân loại hoa và tên nhà vườn khi gõ để tìm; tiêu đề yêu cầu; phương án cung ứng ban đầu cho BQL; số nhà vườn phù hợp trước khi gửi |
| Chuyển đổi | Hiển thị tiền có dấu phân cách hàng nghìn và đơn vị đồng; tự tính thành tiền; quy đổi giữa bó và cành theo quy cách của sản phẩm tham chiếu; chuẩn hóa số điện thoại và email; hiển thị ngày dạng ngày/tháng/năm; cắt khoảng trắng thừa |

| Mã | Tiêu chí nghiệm thu |
| --- | --- |
| NT-TEC-03-1 | Với form tạo YCBG, chào giá, sản phẩm và mốc nhật ký: nhập sai từng trường thì lỗi hiện tại trường đó trước khi gửi, và form không gửi được. |
| NT-TEC-03-2 | Bỏ qua giao diện, gửi trực tiếp cùng dữ liệu sai tới API: backend từ chối với lỗi “dữ liệu không hợp lệ” nêu trường sai; dữ liệu không được lưu. |
| NT-TEC-03-3 | Trình diễn được ít nhất hai ví dụ cho mỗi loại: tự động điền, gợi ý, chuyển đổi theo bảng trên. |
| NT-TEC-03-4 | Nhập đơn giá “3.200” hoặc “3200” đều được hiểu là 3.200 đồng; nhập số điện thoại có khoảng trắng hoặc đầu +84 được chuẩn hóa về một dạng. |

### 8.4 Định tuyến và URL — TEC-04 (G08)

| Mã | Yêu cầu | Mức |
| --- | --- | --- |
| QT-URL-01 | Mỗi màn hình chính có URL riêng, dễ đọc, bằng tiếng Việt không dấu; mở trực tiếp, tải lại, nút lùi và tiến của trình duyệt đều hoạt động đúng. | Bắt buộc |
| QT-URL-02 | Trang nhà vườn, sản phẩm, tin tức dùng định danh dễ đọc trong URL. Trang truy xuất dùng mã lô. Hình thức minh họa, chưa phải thiết kế chốt: `/nha-vuon/vuon-cuc-ong-lam`, `/hoa?phan-loai=hoa-cuc`, `/lo/TT-2611-0042`, `/ban-do`. | Bắt buộc |
| QT-URL-03 | Trạng thái lọc và trang hiện tại của danh sách nằm trong URL. | Bắt buộc |
| QT-URL-04 | URL không tồn tại dẫn tới trang “không tìm thấy” nằm trong giao diện chung, có lối về trang chủ. URL cần quyền xử lý theo NT-SEC-01-9. | Bắt buộc |
| QT-URL-05 | URL của trang truy xuất đã in trên tem không bao giờ thay đổi. | Bắt buộc |

| Mã | Tiêu chí nghiệm thu |
| --- | --- |
| NT-TEC-04-1 | Dán trực tiếp URL của trang nhà vườn, chi tiết sản phẩm, trang truy xuất, bản đồ, chi tiết YCBG vào tab mới: mỗi trang mở đúng nội dung (trang cần quyền thì sau khi đăng nhập). |
| NT-TEC-04-2 | Tải lại ở một trang bất kỳ không đưa người dùng về trang chủ và không báo lỗi. |
| NT-TEC-04-3 | Nút lùi sau khi lọc danh mục đưa về đúng trạng thái lọc trước đó. |
| NT-TEC-04-4 | URL sai hiển thị trang “không tìm thấy” nằm trong giao diện chung, có lối về trang chủ; không phải trang lỗi mặc định của máy chủ. |

### 8.5 Phong cách lập trình và truy cập dữ liệu — TEC-02, TEC-05 (G05, G09)

| Mã | Yêu cầu | Mức |
| --- | --- | --- |
| QT-MA-01 | Mã tạo giao diện, mã xử lý nghiệp vụ và mã truy cập dữ liệu nằm ở các thành phần riêng. Quy tắc nghiệp vụ (chuyển trạng thái, kiểm tra quyền, bất biến số lượng) không nằm trong mã trình bày. | Bắt buộc |
| QT-MA-02 | Tổ chức theo tám tính năng ở [mục 3](#muc-3) với cùng tên trong frontend, backend và docs. | Bắt buộc |
| QT-MA-03 | Dùng mẫu thiết kế có lý do thực tế và giải thích được, ví dụ máy trạng thái cho YCBG. Không thêm tầng trừu tượng chỉ để đủ tên mẫu. | Bắt buộc |
| QT-MA-04 | Mã có định dạng nhất quán; chú thích giải thích lý do và quy tắc nghiệp vụ, không diễn lại từng dòng. | Bắt buộc |
| QT-MA-05 | Thao tác dữ liệu qua các đối tượng và lớp truy cập dữ liệu; tầng nghiệp vụ không chứa câu lệnh hay cú pháp riêng của một hệ quản trị cụ thể. | Bắt buộc |
| QT-MA-06 | Đổi hệ quản trị cơ sở dữ liệu chỉ cần thay cấu hình và tầng truy cập dữ liệu, không sửa mã nghiệp vụ và giao diện. | Bắt buộc |

| Mã | Tiêu chí nghiệm thu |
| --- | --- |
| NT-TEC-02-1 | Rà cấu trúc thư mục và một luồng ghi (ví dụ nộp chào giá): chỉ ra được nơi nhận yêu cầu, nơi xử lý nghiệp vụ, nơi truy cập dữ liệu, và mã giao diện không chứa quy tắc nghiệp vụ. |
| NT-TEC-02-2 | Nhóm giải thích được ít nhất hai mẫu thiết kế thực sự dùng, vị trí trong mã và lý do. |
| NT-TEC-02-3 | Công cụ định dạng hoặc kiểm tra mã chạy sạch theo cấu hình của repo. |
| NT-TEC-05-1 | Tìm trong tầng nghiệp vụ và giao diện: không có câu truy vấn viết thẳng cho một hệ quản trị cụ thể. |
| NT-TEC-05-2 | Các thực thể ở [mục 5](#muc-5) được biểu diễn bằng đối tượng; thao tác thêm, sửa, tìm đi qua lớp truy cập dữ liệu. |
| NT-TEC-05-3 | Nhóm trình bày được các bước đổi hệ quản trị và phần mã phải sửa; nếu điều kiện cho phép, chạy bộ kiểm thử trên hệ quản trị thứ hai. |

<a id="muc-9"></a>

## 9. Yêu cầu tổ chức

| Mã | Yêu cầu | Tiêu chí nghiệm thu |
| --- | --- | --- |
| ORG-01 | Nhóm thực hiện gồm 3 sinh viên `[Đề §1]`. | NT-ORG-01-1: danh sách ba thành viên được nhóm xác nhận; lịch sử repo thể hiện đóng góp của cả ba. |
| ORG-02 | Được tự do chọn công nghệ cho frontend và backend `[Đề §1]`. | NT-ORG-02-1: stack, phiên bản và lệnh chạy thực tế được ghi trong kiến trúc và hướng dẫn phát triển trước khi phát sinh code tính năng. |
| ORG-03 | Demo trực tiếp tại buổi vấn đáp, không cần slide hay tài liệu thuyết trình `[Đề §1]`. | NT-ORG-03-1: các kịch bản KB-01 đến KB-07 chạy trọn vẹn trên môi trường demo với dữ liệu đã chuẩn bị, trong thời lượng nhóm tự đặt. NT-ORG-03-2: có tài khoản demo cho ba vai trò và có phương án khi mất mạng (ít nhất danh sách nhà vườn thay bản đồ). |
| OVR-03 | Nhóm tự chọn nghề `[Đề §2]`. | NT-OVR-03-1: lựa chọn “làng hoa Tây Tựu” được ghi trong kiến trúc; phân loại, công đoạn nhật ký, nội dung demo và nhận diện đều theo nghề trồng hoa. |

<a id="muc-10"></a>

## 10. Dữ liệu demo và kịch bản nghiệm thu đầu cuối

### 10.1 Dữ liệu demo cần chuẩn bị

Tất cả là dữ liệu giả định, được đánh dấu rõ là demo; tên nhà vườn, người và số điện thoại không phải của người thật; ảnh có quyền sử dụng.

| Dữ liệu | Số lượng tối thiểu | Mục đích |
| --- | --- | --- |
| Tài khoản BQL, khách mua | 1 BQL, 2 khách mua | Kiểm tra quyền chéo giữa hai khách mua |
| Nhà vườn Hoạt động có hồ sơ công khai | 8 | Bản đồ, danh mục, chào giá nhiều hộ |
| Nhà vườn Chờ duyệt, Bị từ chối, Tạm ngưng; tài khoản Tạm khóa | Mỗi loại 1 | Kiểm duyệt, hiển thị, hai loại tạm khóa |
| Phân loại hoa | Đủ danh sách khởi tạo | Lọc và ghép nhà vườn phù hợp |
| Sản phẩm hoa có ảnh | 200 | Chứng minh MED-01 và phân trang |
| Lô hoa đã công bố có từ 4 mốc | 6, trong đó 2 lô cùng một sản phẩm | Truy xuất, không lẫn dữ liệu giữa các lô |
| Lô Nháp, lô Đã đóng, lô Bị thu hồi | Mỗi loại 1 | Ngoại lệ của trang truy xuất |
| YCBG ở mỗi trạng thái | Mỗi trạng thái 1 | Trình bày máy trạng thái mà không phải chờ thời gian |
| Nhà vườn có lịch đón khách khác nhau | 4 đang mở, 2 đóng, 1 tạm ngưng, 1 không đón | MAP-02 |
| Tin cộng đồng | Mỗi chuyên mục 1, gồm cả Nội bộ và Công khai | ADM-02 |

Tọa độ demo nằm trong khu vực phường Tây Tựu (quanh 21,07° Bắc, 105,73° Đông; con số ước lượng, nhóm kiểm tra lại trên bản đồ khi cấu hình).

### 10.2 Kịch bản đầu cuối

| Mã | Kịch bản | Yêu cầu chứng minh |
| --- | --- | --- |
| KB-01 | **Tham quan**: khách không đăng nhập mở trang chủ, lọc danh mục theo “Hoa cúc”, mở một sản phẩm, đọc nhật ký lô, sang trang nhà vườn, mở bản đồ, lọc vườn đang mở cửa, bấm ghim xem popup. | OVR-01, BUY-01, ART-01, MAP-01, MAP-02, UI-01, TEC-01, TEC-04 |
| KB-02 | **Truy xuất**: nhà vườn tạo lô, thêm mốc kèm nhiều ảnh, công bố, tải tem. Dùng điện thoại quét hai tem của lô A và một tem của lô B. | ART-02, TRC-01, TRC-02, MED-01 |
| KB-03 | **Đơn lớn nhiều hộ**: khách mua gửi yêu cầu chung 5.000 cành cúc; ba nhà vườn chào giá; khách nhờ BQL điều phối; BQL lập và gửi phương án; khách chấp nhận; ba nhà vườn bắt đầu, liên kết lô và giao; đơn tới Delivered. | BUY-02, QUO-01, QUO-02, ORD-01, OVR-02 |
| KB-04 | **Yêu cầu chỉ định**: khách mua gửi yêu cầu 300 bó hồng cho một nhà vườn từ trang nhà vườn; nhà vườn chào đủ số lượng; khách chấp nhận trực tiếp; nhà vườn giao. | BUY-02, QUO-01, QUO-02 |
| KB-05 | **Kiểm duyệt**: hộ mới nộp hồ sơ; BQL từ chối kèm lý do; hộ sửa và nộp lại; BQL duyệt; nhà vườn hoàn thiện hồ sơ và xuất hiện trên bản đồ. | ADM-01, ART-01, SEC-01 |
| KB-06 | **Quyền, lỗi và đồng thời**: thực hiện các tình huống NT-SEC-01-3 đến -6, một số chuyển tiếp sai ở NT-QUO-02-2, và chạy kiểm thử đồng thời NT-QUO-03-1 đến -5. | SEC-01, QUO-02, QUO-03, TEC-03 |
| KB-07 | **Tin cộng đồng**: BQL đăng tin lịch cúp điện nội bộ và một tin công khai; nhà vườn và khách xem theo đúng phạm vi. | ADM-02 |

<a id="muc-11"></a>

## 11. Ngoài phạm vi

Các nội dung sau không có trong đề và không được tự thêm khi chưa có quyết định của nhóm `[QĐ-17]`:

- Thanh toán trực tuyến, đặt cọc, công nợ, hóa đơn.
- Giỏ hàng và mua lẻ.
- Tích hợp đơn vị vận chuyển, tính phí giao hàng.
- Đấu giá tăng hoặc giảm giá theo vòng, hiển thị giá của đối thủ.
- Đánh giá, bình luận, xếp hạng nhà vườn; nhắn tin trực tiếp giữa khách và nhà vườn.
- Đặt lịch và bán vé tham quan.
- Quản lý tồn kho, kế toán, nhân công của nhà vườn.
- Mã QR hoặc số sê-ri riêng cho từng cành, bó, chậu.
- Ứng dụng di động riêng; đa ngôn ngữ.
- Giải quyết tranh chấp, bồi thường khi giao thiếu hoặc trễ; hệ thống chỉ ghi nhận sự việc.

<a id="quyet-dinh"></a>

## 12. Quyết định, giả định và điểm cần xác nhận

Trong phiên chuẩn bị triển khai ngày 14/11/2026, người giao việc ủy quyền chốt những điểm suy ra được từ đề và repo. Mỗi dòng dưới đây mang một trong ba trạng thái:

- **Đã chốt**: triển khai theo phương án này. Phương án suy ra được từ đề hoặc ghi chú, hoặc là cách đơn giản nhất còn đáp ứng đề.
- **Giả định nghiệp vụ**: cũng triển khai theo phương án này, nhưng đề cho phép cách hiểu khác và đổi sau sẽ tốn công. Nhóm nên đọc và phản đối sớm nếu không đồng ý.
- **Cần xác nhận**: thiếu thông tin chỉ nhóm có. Phần triển khai phụ thuộc dùng phương án ghi ở đây làm mặc định cho đến khi có câu trả lời.

Đây chưa phải xác nhận của cả nhóm. Khi nhóm đổi một phương án, sửa các mục liên quan trong SRS và ghi quyết định vào [kiến trúc](architecture.md).

| Mã | Vấn đề đề chưa quy định | Phương án áp dụng | Phương án khác đã cân nhắc | Trạng thái |
| --- | --- | --- | --- | --- |
| QĐ-01 | Ai chia đơn cho nhiều hộ và “Buyer Accepted” nghĩa là gì khi có nhiều hộ | BQL lập phương án cung ứng từ các chào giá; khách mua chấp nhận phương án. Khách chỉ tự chấp nhận trực tiếp khi một chào giá đủ số lượng. Căn cứ: Đề §2 giao việc phân bổ cho BQL, Đề §4.2 đặt Buyer Accepted trước In Production, nên khách phải thấy cách chia và tổng tiền trước khi chấp nhận | (a) Khách mua tự chọn nhiều chào giá và số lượng, BQL chỉ theo dõi. (b) Khách chấp nhận trước, BQL chia số lượng sau | Giả định nghiệp vụ. Đổi sau phải làm lại mô hình dữ liệu của `quotations` và `orders` |
| QĐ-02 | Thế nào là “hộ gia đình phù hợp” để nhận yêu cầu chung | Nhà vườn Hoạt động, hồ sơ công khai, có sản phẩm đang hiển thị cùng phân loại hoa | Theo “loại hoa chính” nhà vườn tự khai; theo năng lực sản lượng; BQL chọn tay danh sách nhận | Giả định nghiệp vụ. Hệ quả: luồng báo giá cần có sẵn phân loại hoa và sản phẩm đang hiển thị |
| QĐ-03 | Khi nào đơn nhiều hộ sang In Production và Delivered; có cần khách xác nhận nhận hàng | In Production khi phần đầu tiên bắt đầu; Delivered khi mọi phần chưa bị hủy đã giao do nhà vườn ghi nhận; các phần giao độc lập, mỗi phần ghi nhận giao một lần; xác nhận của khách là mức Nên và không chặn | In Production khi mọi phần bắt đầu; Delivered chỉ khi khách xác nhận; BQL là người chuyển trạng thái | Giả định nghiệp vụ |
| QĐ-04 | Hủy, hết hạn, sửa yêu cầu sau khi gửi | Thêm hai trạng thái kết thúc Đã hủy và Không thành; không cho sửa nội dung sau khi gửi, dùng hủy rồi sao chép; sau khi khách chấp nhận chỉ BQL hủy | Không có trạng thái kết thúc bổ sung; cho sửa và báo lại các hộ; cho khách hủy sau khi chấp nhận | Đã chốt. Chuỗi sáu trạng thái của đề giữ nguyên |
| QĐ-05 | Quan hệ giữa sản phẩm, lô và phần phân bổ; điều kiện hiển thị sản phẩm | Một sản phẩm nhiều lô, mỗi lô một sản phẩm; sản phẩm chỉ hiển thị khi có lô đã công bố; phần phân bổ liên kết tùy chọn với lô | Một lô gồm nhiều sản phẩm; cho hiển thị sản phẩm chưa có lô; bắt buộc mỗi phần phân bổ gắn lô | Đã chốt |
| QĐ-06 | Quy tắc nhật ký | Mỗi mốc bắt buộc ít nhất một ảnh; được sửa mốc sau công bố cho đến khi đóng lô, có hiển thị thời điểm cập nhật; lô đã công bố không xóa | Ảnh không bắt buộc ở mọi mốc; khóa mốc ngay khi công bố; BQL duyệt lô trước khi công bố | Đã chốt |
| QĐ-07 | Tính kín và thời hạn của chào giá | Chào giá kín giữa các nhà vườn; mỗi nhà vườn một chào giá cho mỗi yêu cầu; chào giá có ngày hết hiệu lực | Công khai giá thấp nhất; cho nhiều phương án giá theo số lượng; không có thời hạn | Đã chốt. Ghi chú gốc yêu cầu không hiểu “đấu giá” thành trả giá theo vòng |
| QĐ-08 | Một yêu cầu có mấy mặt hàng | Một yêu cầu một phân loại hoa, một đơn vị tính | Yêu cầu nhiều dòng hàng | Đã chốt |
| QĐ-09 | Cách cấp tài khoản cho hộ và minh chứng “đúng người trong làng” | Thành viên đã xác minh email chọn “Mở nhà vườn”, nộp hồ sơ kèm một đến năm ảnh minh chứng; BQL duyệt và đổi trạng thái nhà vườn (không đổi trạng thái tài khoản). Nhân viên là thành viên có sẵn được chủ thêm bằng email. BQL tạo trực tiếp là mức Nên | Hộ đăng ký tài khoản nhà vườn riêng (tài khoản mang trạng thái Chờ duyệt; bị loại 12/12/2026); chỉ BQL tạo tài khoản; yêu cầu loại giấy tờ cụ thè; nhận cả tệp PDF | Đã chốt 12/12/2026 theo yêu cầu người dùng |
| QĐ-10 | Khách tham quan và thành viên | Khách tham quan không cần tài khoản; mọi người tự đăng ký là một loại tài khoản **thành viên** (email, mật khẩu, họ tên, đồng ý chính sách), hoạt động ngay, đăng nhập bằng email; mua hàng, báo giá, đặt tour, đánh giá dùng chung; có thể mở một nhà vườn (như mở shop). BQL và người giao hàng là tài khoản nội bộ, không mua hàng. Chống tự giao dịch với nhà vườn mình (QT-TK-11) | Hai loại tài khoản tách biệt “khách mua” và “nhà vườn” với mỗi tài khoản đúng một vai trò (QT-TK-01 cũ; bị loại 12/12/2026); bắt xác minh email ngay khi đăng ký; đăng nhập bằng số điện thoại; BQL duyệt khách mua | Đã chốt 12/12/2026 theo yêu cầu người dùng |
| QĐ-11 | Cách biết vườn “đang mở cửa” | Tính từ lịch tuần do nhà vườn khai, kèm công tắc tạm ngưng | Chỉ công tắc bật tắt thủ công; BQL cập nhật thay | Đã chốt |
| QĐ-12 | Ai xem tin cộng đồng | Mỗi tin có phạm vi Nội bộ làng nghề hoặc Công khai | Mọi tin đều công khai; mọi tin chỉ cho nhà vườn | Đã chốt |
| QĐ-13 | Hệ quả khi tạm ngưng nhà vườn, tạm khóa tài khoản hoặc thu hồi lô | Tạm ngưng nhà vườn hoặc tạm khóa tài khoản chủ: ẩn hồ sơ, sản phẩm, ghim; chào giá đang nộp hết hiệu lực; trang truy xuất của lô đã công bố vẫn mở kèm ghi chú. Tạm ngưng nhà vườn không chặn đăng nhập và mua hàng của chủ; tạm khóa tài khoản chặn đăng nhập. Thu hồi lô: trang truy xuất báo đã gỡ. BQL không ẩn riêng từng sản phẩm hay hồ sơ | Ẩn toàn bộ, kể cả trang truy xuất; cho BQL ẩn từng sản phẩm | Đã chốt; mở rộng 12/12/2026 cho hai loại tạm khóa |
| QĐ-14 | Các ngưỡng số | Mật khẩu từ 8 ký tự; phiên 24 giờ không hoạt động và tối đa 30 ngày kể từ lúc cấp; 24 sản phẩm mỗi lần tải; 10 ảnh mỗi lần, 8 MB mỗi ảnh; ảnh thu nhỏ 480 px, ảnh chi tiết 1.600 px; hạn nhận chào giá mặc định 3 ngày; đơn giá tối đa 100.000.000 đồng | Nhóm đặt lại theo kết quả đo | Đã chốt, chỉnh theo kết quả đo khi triển khai |
| QĐ-15 | Dữ liệu nghề cần kiểm chứng với thực tế Tây Tựu | Danh sách phân loại hoa, bộ công đoạn gợi ý, khu vực bản đồ và tọa độ tâm trong tài liệu này là đề xuất từ nguồn báo chí | Điều chỉnh sau khi nhóm khảo sát nhà vườn thật | Cần xác nhận. Không chặn triển khai: dữ liệu demo dùng danh sách đề xuất |
| QĐ-16 | BQL trong demo là tổ chức nào; tên hiển thị của sản phẩm | Gọi chung “Ban quản lý làng hoa Tây Tựu”; tên sản phẩm “vBloom Hoa Tây Tựu” | Hội làng nghề, hợp tác xã, UBND phường; tên khác | Đã chốt |
| QĐ-17 | Danh sách ngoài phạm vi | Như [mục 11](#muc-11), đặc biệt không có thanh toán và đặt cọc | Thêm ghi nhận đặt cọc thủ công do BQL xác nhận | Giả định nghiệp vụ về phạm vi |
| QĐ-18 | Điều phối lại sau khi khách đã chấp nhận | Làm, theo luồng QT-PB-18: BQL lập đề nghị chuyển số lượng; nhà vườn nhận xác nhận; khách mua xác nhận thêm khi tổng giá trị đơn tăng; áp dụng trong một giao dịch. | Không làm (BQL chỉ hủy đơn hoặc hủy riêng phần) | Đã chốt |
| QĐ-19 | Thông báo | Danh sách thông báo trong ứng dụng ở mức Nên; không gửi email thông báo. Email đặt lại mật khẩu theo QT-TK-08 là thư an ninh của tài khoản. | Bắt buộc thông báo; thêm email thông báo | Đã chốt |
| QĐ-20 | Khi nào BQL được lập phương án; khách còn tự chấp nhận được không | BQL chỉ lập phương án sau khi khách mua bấm “Nhờ BQL điều phối”, một thao tác tường minh, không hoàn tác và đồng thời đóng nhận chào giá. Sau đó khách vẫn chấp nhận trực tiếp được một chào giá đủ số lượng cho đến khi có lựa chọn được chấp nhận | BQL tự lập phương án cho mọi yêu cầu đã đóng nhận; hệ thống tự đánh dấu cần điều phối khi không chào giá nào đủ | Đã chốt |
| QĐ-21 | Đơn nhiều hộ kết thúc thế nào khi một hộ không giao được sau khi hộ khác đã giao | BQL hủy riêng phần phân bổ chưa giao, kèm lý do (QT-PB-20, mức Nên). Số lượng đặt giữ nguyên, đơn hiển thị phần thiếu; Delivered khi mọi phần chưa bị hủy đã giao | Cho hủy cả đơn dù đã có phần giao; bắt buộc điều phối lại (QĐ-18); chấp nhận đơn dừng ở In Production | Giả định nghiệp vụ. Bản 1.0 không có lối thoát cho tình huống này |
| QĐ-22 | Nhà vườn được làm gì trước khi được duyệt | Thành viên có nhà vườn Chờ duyệt hoặc Bị từ chối chỉ sửa phần đăng ký của hồ sơ và xem trạng thái; vẫn có đủ quyền thành viên. Không soạn trước phần công khai, sản phẩm, lô; không xem yêu cầu báo giá nhận được và tin nội bộ. Trạng thái nhà vườn (Chờ duyệt, Bị từ chối, Hoạt động, Tạm ngưng) tách khỏi trạng thái tài khoản (Hoạt động, Tạm khóa); quyền nhà vườn đọc theo trạng thái nhà vườn ở mỗi yêu cầu (QT-TK-10). Căn cứ: Đề §3 yêu cầu kiểm duyệt để “tránh hàng nhái trà trộn” | Tài khoản nhà vườn riêng mang trạng thái Chờ duyệt/Bị từ chối/Tạm khóa (bị loại 12/12/2026); cho soạn nháp hồ sơ công khai và sản phẩm trong lúc chờ duyệt, chỉ chặn việc công khai | Đã chốt 12/12/2026 theo yêu cầu người dùng |
| QĐ-23 | Quy ước ngày và hạn | Trường “ngày” là ngày lịch giờ Việt Nam, hạn theo ngày tính đến hết ngày; hạn nhận chào giá là thời điểm có giờ phút; chào giá quá ngày giao được coi là hết hiệu lực | Mọi hạn đều có giờ phút; hạn theo ngày kết thúc lúc 0 giờ | Đã chốt |
| QĐ-24 | Hai bên thấy liên hệ của nhau khi nào | Nhà vườn được nhận yêu cầu thấy liên hệ khách mua. Khách mua thấy địa chỉ vườn và số điện thoại của một nhà vườn chỉ khi nhà vườn đó có phần phân bổ trong đơn | Luôn công khai số điện thoại nhà vườn; chỉ liên lạc qua BQL | Đã chốt |

**Môi trường demo đã chốt.** Triển khai công khai tại <https://vbloom.shop> qua HTTPS (Render và Neon); QT-TK-09 được đáp ứng ở môi trường này. Tem demo dùng địa chỉ công khai để điện thoại quét được (NT-TRC-02-2).

### Điểm cần nhóm xác nhận

Không điểm nào dưới đây chặn lát cắt triển khai đầu tiên; cột bên phải cho biết phần nào bị ảnh hưởng nếu câu trả lời khác mặc định.

| Điểm | Mặc định đang dùng | Ảnh hưởng nếu khác |
| --- | --- | --- |
| Cả ba thành viên có làm việc được với stack TypeScript ở [kiến trúc](architecture.md) không, vì từng người phải giải thích được code ở buổi vấn đáp | Có | Đổi stack trước khi scaffold; SRS không đổi |
| Lịch thi vấn đáp | Chưa biết | Quyết định cắt các mục Nên và Tùy chọn |
| Đề gốc trên Google Docs có thay đổi sau ngày 01/11/2026 không | Không thay đổi | Cập nhật bản chép rồi rà lại SRS |
| QĐ-15: phân loại hoa, công đoạn, tọa độ theo thực tế Tây Tựu; nguồn ảnh có quyền sử dụng cho khoảng 200 sản phẩm demo | Dùng danh sách đề xuất. Đã có nguồn ảnh: 175 ảnh minh họa AI Sunburst tự host, ghi nguồn tại `/nguon-anh`, cùng 29 ảnh Wikimedia kèm giấy phép | Chỉ ảnh hưởng dữ liệu demo |
| Các giả định nghiệp vụ QĐ-01, QĐ-02, QĐ-03, QĐ-17, QĐ-21 | Như bảng trên | Đổi QĐ-01 đến QĐ-03 hoặc QĐ-21 sau khi đã làm `quotations` và `orders` phải sửa mô hình dữ liệu |

<a id="muc-13"></a>

## 13. Ma trận truy vết

### 13.1 Đề bài → yêu cầu → mục SRS

| Nội dung đề | Mã yêu cầu | Mục SRS | Tiêu chí nghiệm thu |
| --- | --- | --- | --- |
| §1 Nhóm 3 sinh viên | ORG-01 | [9](#muc-9) | NT-ORG-01-1 |
| §1 Tự do chọn công nghệ | ORG-02 | [9](#muc-9) | NT-ORG-02-1 |
| §1 Demo trực tiếp | ORG-03 | [9](#muc-9), [10](#muc-10) | NT-ORG-03-1, -2 |
| §2 Triển lãm số, không gian riêng mỗi hộ | OVR-01 | [7.3](#catalog) | NT-OVR-01-1 … -3 |
| §2 và Ghi chú: mua buôn, theo lô lớn | OVR-02 | [7.6](#orders) | NT-OVR-02-1, -2 |
| §2 Nhóm tự chọn nghề | OVR-03 | [2](#muc-2), [9](#muc-9) | NT-OVR-03-1 |
| §3 Hồ sơ xưởng: lịch sử, ảnh, chứng nhận | ART-01 | [7.2](#artisans) | NT-ART-01-1 … -5 |
| §3 Đăng sản phẩm có giá và nhật ký | ART-02 | [7.3](#catalog), [7.4](#traceability) | NT-ART-02-1 … -4 |
| §3 Nhận và chào giá yêu cầu báo giá | QUO-01 | [7.5](#quotations) | NT-QUO-01-1 … -5 |
| §3 Danh mục theo hộ hoặc phân loại | BUY-01 | [7.3](#catalog) | NT-BUY-01-1 … -5 |
| §3 Bản đồ biết xưởng đang mở cửa | MAP-02 | [7.7](#village-map) | NT-MAP-02-1 … -5 |
| §3 Tạo yêu cầu, gửi tới hộ phù hợp; Ghi chú: gửi một hộ | BUY-02 | [7.5](#quotations) | NT-BUY-02-1 … -5 |
| §3 Kiểm duyệt và cấp tài khoản hộ | ADM-01 | [7.2](#artisans) | NT-ADM-01-1 … -6 |
| §3 Quản lý tin tức cộng đồng | ADM-02 | [7.8](#community) | NT-ADM-02-1 … -7 |
| §4.1 Vòng đời lô: mốc thời gian và ảnh | TRC-01 | [7.4](#traceability) | NT-TRC-01-1 … -5 |
| §4.1 QR tự sinh theo lô, trang kể chuyện, cùng lô cùng QR | TRC-02 | [7.4](#traceability) | NT-TRC-02-1 … -7 |
| §4.2 Máy trạng thái sáu bước | QUO-02 | [7.5](#quotations) | NT-QUO-02-1 … -4 |
| §4.2 Khóa bản ghi, cập nhật trạng thái phức tạp | QUO-03 | [7.5](#quotations) | NT-QUO-03-1 … -6 |
| §2 BQL phân bổ đơn lớn cho nhiều hộ; Ghi chú | ORD-01 | [7.6](#orders) | NT-ORD-01-1 … -13 |
| §4.3 API bản đồ, ghim theo tọa độ, popup | MAP-01 | [7.7](#village-map) | NT-MAP-01-1 … -7 |
| §4.4 Giao diện đẹp, tập trung hình ảnh | UI-01 | [8.1](#muc-8) | NT-UI-01-1 … -4 |
| Ghi chú: CSS tự làm | UI-02 | [8.1](#muc-8) | NT-UI-02-1 |
| §4.4 Tải nhiều ảnh, tối ưu ở backend | MED-01 | [7.9](#media) | NT-MED-01-1 … -6 |
| Tiêu chí 4 | TEC-01 | [8.2](#muc-8) | NT-TEC-01-1 … -4 |
| Tiêu chí 5 | TEC-02 | [8.5](#muc-8) | NT-TEC-02-1 … -3 |
| Tiêu chí 6 | TEC-03 | [8.3](#muc-8) | NT-TEC-03-1 … -4 |
| Tiêu chí 7 | SEC-01 | [7.1](#auth), [6](#muc-6) | NT-SEC-01-1 … -10 |
| Tiêu chí 8 | TEC-04 | [8.4](#muc-8) | NT-TEC-04-1 … -4 |
| Tiêu chí 9 | TEC-05 | [8.5](#muc-8) | NT-TEC-05-1 … -3 |

### 13.2 Tiêu chí chấm → bằng chứng từ SRS

| Mã | Tiêu chí (hệ số) | Yêu cầu và kịch bản dùng làm bằng chứng |
| --- | --- | --- |
| G01 | Chức năng và features (0,35) | Toàn bộ mục 7; KB-01 đến KB-07 |
| G02 | Thiết kế logic, dễ sử dụng (0,1) | QT-CH-05, QT-CH-06, QT-UI-04, QT-UI-05; NT-UI-01-2, NT-QUO-02-4, NT-OVR-01-2 |
| G03 | Giao diện responsive, đẹp, có bản sắc (0,2) | QT-UI-01 đến QT-UI-03, QT-TX-09; NT-UI-01-1, -3, NT-TRC-02-7, NT-MAP-01-7 |
| G04 | Hiệu năng: fetch/AJAX, API JSON, cập nhật DOM (0,1) | Mục 8.2, QT-SP-07, QT-ANH-03, QT-ANH-04; NT-TEC-01-1 … -4, NT-MED-01-2, -3 |
| G05 | Phong cách lập trình (0,05) | QT-MA-01 đến QT-MA-04; NT-TEC-02-1 … -3 |
| G06 | Xử lý nhập liệu (0,05) | Mục 8.3; NT-TEC-03-1 … -4, NT-BUY-02-3, NT-TRC-01-3 |
| G07 | An ninh (0,05) | Mục 7.1, QT-CH-01, QT-TT-04, QT-ANH-02; NT-SEC-01-1 … -10, các tiêu chí quyền chéo ở từng tính năng |
| G08 | Viết lại, định tuyến URL (0,05) | Mục 8.4, QT-TX-06; NT-TEC-04-1 … -4, NT-TRC-02-5, NT-BUY-01-2 |
| G09 | Thao tác CSDL hướng đối tượng, độc lập CSDL (0,05) | QT-MA-05, QT-MA-06; NT-TEC-05-1 … -3 |

Bảng trên là cách nhóm chuẩn bị bằng chứng, không phải kết quả chấm. Mức hoàn thành thực tế được ghi ở [coverage](coverage.md) khi có code và kết quả kiểm tra.
