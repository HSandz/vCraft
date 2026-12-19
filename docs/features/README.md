# Tài liệu theo tính năng

Backend và các luồng giao diện theo vai trò đã triển khai trên API thật. Mỗi trang dưới đây lần theo thao tác từ giao diện qua API đến nghiệp vụ và dữ liệu, kèm phạm vi đã kiểm tra cùng giới hạn còn lại. Xem [kiến trúc](../architecture.md), [hướng dẫn phát triển](../development.md), [coverage](../coverage.md) và [SRS](../srs.md).

| Tính năng                                                          | Yêu cầu                                      | Trạng thái                                                                                                                                                     |
| ------------------------------------------------------------------ | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Tài khoản và phân quyền](auth.md)                                 | SEC-01                                       | Tài khoản thành viên chung, đăng nhập, phiên mang nhà vườn, cổng `@FarmAccess` và quản trị tài khoản đã triển khai (kiểm thử mô hình thành viên đang cập nhật) |
| [Hồ sơ nhà vườn và kiểm duyệt hộ](artisans.md)                     | ART-01, ADM-01                               | Mở nhà vườn, hồ sơ, vị trí/lịch tham quan, duyệt/tạm ngưng và nhân viên theo email đã triển khai (kiểm thử đang cập nhật)                                      |
| [Danh mục và sản phẩm](catalog.md)                                 | OVR-01, ART-02, BUY-01, UI-01, UI-02, MED-01 | Triển lãm, mùa hoa, quản lý sản phẩm và phân loại đã triển khai                                                                                                |
| [Nhật ký sản xuất và QR theo lô](traceability.md)                  | TRC-01, TRC-02                               | Truy xuất, lô nhà vườn và quản lý lô của BQL đã triển khai                                                                                                     |
| [Yêu cầu báo giá và chào giá](quotations.md)                       | BUY-02, QUO-01, QUO-02, QUO-03               | Khách mua, nhà vườn và điều phối đã triển khai                                                                                                                 |
| [Điều phối đơn và tiến độ sản xuất](orders.md)                     | OVR-02, ORD-01; phối hợp QUO-02, QUO-03      | Đơn khách mua, phần việc nhà vườn và quản trị đã triển khai                                                                                                    |
| [Bản đồ làng nghề](village-map.md)                                 | MAP-01, MAP-02                               | Bản đồ công khai và cập nhật vị trí/lịch đã triển khai                                                                                                         |
| [Làng hoa Tây Tựu](village.md)                                     | OVR-01, UI-01                                | Giới thiệu làng, lịch hoa và ảnh nhật ký công khai                                                                                                             |
| [Tin tức cộng đồng](community.md)                                  | ADM-02                                       | Đọc tin theo quyền và quản lý tin đã triển khai                                                                                                                |
| [Ảnh dùng chung](media.md)                                         | MED-01                                       | API và trình tải ảnh dùng chung đã triển khai                                                                                                                  |
| [Thông báo trong ứng dụng](notifications.md)                       | SEC-01, QUO-01, ORD-01                       | Header, menu tài khoản và hộp thông báo đã triển khai                                                                                                          |
| [Đánh giá đã xác minh và chỉ số uy tín](reviews.md)                | FR-REV-01…04, FR-FARM-02, SC-01              | Đánh giá gắn đơn đã giao, phản hồi vườn, kiểm duyệt BQL và `farm_metrics` đã triển khai                                                                        |
| [Vận hành an toàn và Idempotency](operations.md)                   | QT-KT, Phase 0/1                             | Savepoint idempotency, tác vụ nền định kỳ và giới hạn tần suất đã triển khai                                                                                   |
| [Khung không gian làm việc và thành phần dùng chung](workspace.md) | UI-01, UI-02, TEC-01                         | Side nav sticky, footer gọn, `StatusPill`, `ListRow`, `Notice`, bộ lọc chip và thẻ đếm đã triển khai                                                           |

- [Thanh toán, ký quỹ và ví nhà vườn](payments.md)
- [Chuyến giao, xe lạnh và xác nhận bàn giao](logistics.md)
- [Khiếu nại ba bên](disputes.md)
- [Giỏ hàng, đơn bán lẻ và hộp mẫu](retail.md)
- [Hộp thư và hội thoại theo giao dịch](messaging.md)
- [Trải nghiệm nông nghiệp và đặt lịch tham quan vườn](tourism.md)
- [Phân tích kinh doanh, đối soát ví và xuất CSV](analytics.md)
