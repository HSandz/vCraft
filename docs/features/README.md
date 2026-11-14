# Tài liệu theo tính năng

Backend đã có API nghiệp vụ và kiểm thử PostgreSQL thật. Frontend đã reset về khung môi trường theo yêu cầu, chưa triển khai lại. Mỗi trang dưới đây mô tả backend hiện có và hợp đồng để agent frontend tiếp tục. Xem [kiến trúc](../architecture.md), [hướng dẫn phát triển](../development.md) và [SRS](../srs.md).

| Tính năng | Yêu cầu | Trạng thái |
| --- | --- | --- |
| [Tài khoản và phân quyền](auth.md) | SEC-01 | Backend hiện có; frontend chờ triển khai |
| [Hồ sơ nhà vườn và kiểm duyệt hộ](artisans.md) | ART-01, ADM-01 | Backend hiện có; frontend chờ triển khai |
| [Danh mục và sản phẩm](catalog.md) | OVR-01, ART-02, BUY-01, UI-01, UI-02, MED-01 | Backend hiện có; frontend chờ triển khai |
| [Nhật ký sản xuất và QR theo lô](traceability.md) | TRC-01, TRC-02 | Backend hiện có; frontend chờ triển khai |
| [Yêu cầu báo giá và chào giá](quotations.md) | BUY-02, QUO-01, QUO-02, QUO-03 | Backend hiện có; frontend chờ triển khai |
| [Điều phối đơn và tiến độ sản xuất](orders.md) | OVR-02, ORD-01; phối hợp QUO-02, QUO-03 | Backend hiện có; frontend chờ triển khai |
| [Bản đồ làng nghề](village-map.md) | MAP-01, MAP-02 | Backend hiện có; frontend chờ triển khai |
| [Tin tức cộng đồng](community.md) | ADM-02 | Backend hiện có; frontend chờ triển khai |
| [Ảnh dùng chung](media.md) | MED-01 | Backend hiện có |
| [Thông báo trong ứng dụng](notifications.md) | SEC-01, QUO-01, ORD-01 | Backend hiện có; chưa có UI |
