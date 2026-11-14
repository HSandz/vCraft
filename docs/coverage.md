# Đối chiếu yêu cầu và mức hoàn thành

Các tính năng nghiệp vụ hiện **chưa triển khai**. Khung môi trường đã chạy và kiểm tra local: một số yêu cầu kỹ thuật ở mức Đang làm; OVR-03 và ORG-02 có quyết định về chủ đề/stack. “Chưa làm” cũng áp dụng cho yêu cầu tổ chức/được cho phép chưa có bằng chứng xác nhận từ nhóm; đây không phải khẳng định nhóm thiếu thành viên hoặc buổi thi chưa có lịch.

Tiêu chí nghiệm thu chi tiết của từng mã (NT-…) và kịch bản đầu cuối (KB-…) nằm trong [SRS](srs.md); dùng chúng làm căn cứ khi ghi bằng chứng. Cập nhật dòng liên quan khi mức đáp ứng thay đổi, không ghi lịch sử từng tác vụ. Ghi đường dẫn code thật, test hoặc kịch bản và kết quả đã chạy. Chỉ ghi “Đã kiểm tra” khi có bằng chứng phù hợp; không lấy CI tài liệu làm bằng chứng chức năng.

| Mã | Docs tính năng | Tiêu chí | Code | Bằng chứng kiểm tra/demo | Trạng thái |
| --- | --- | --- | --- | --- | --- |
| ORG-01 | [Kiến trúc](architecture.md) | G01 | Chưa có | Chưa kiểm tra | Chưa làm |
| ORG-02 | [Kiến trúc](architecture.md) | G05 | [Workspace](../package.json), [lockfile](../package-lock.json) | Phiên bản ghim và lệnh chạy thật tại [development](development.md), đã chạy trước code tính năng (NT-ORG-02-1) | Đã đối chiếu |
| ORG-03 | [Kiến trúc](architecture.md) | G01 | Chưa có | Chưa kiểm tra | Chưa làm |
| OVR-01 | [catalog](features/catalog.md) | G01,G02,G03 | Chưa có | Chưa kiểm tra | Chưa làm |
| OVR-02 | [orders](features/orders.md) | G01 | Chưa có | Chưa kiểm tra | Chưa làm |
| OVR-03 | [Kiến trúc](architecture.md), [SRS](srs.md) | G01,G03 | Chưa có | Chủ đề làng hoa Tây Tựu được xác nhận ngày 14/11/2026; chưa có sản phẩm thể hiện | Đã đối chiếu |
| ART-01 | [artisans](features/artisans.md) | G01,G02 | Chưa có | Chưa kiểm tra | Chưa làm |
| ART-02 | [catalog](features/catalog.md) | G01 | Chưa có | Chưa kiểm tra | Chưa làm |
| TRC-01 | [traceability](features/traceability.md) | G01,G03 | Chưa có | Chưa kiểm tra nhật ký và ảnh đúng từng lô | Chưa làm |
| TRC-02 | [traceability](features/traceability.md) | G01,G08 | Chưa có | Chưa kiểm tra QR chung trong lô và mở đúng trang lô | Chưa làm |
| BUY-01 | [catalog](features/catalog.md) | G01,G02 | Chưa có | Chưa kiểm tra | Chưa làm |
| BUY-02 | [quotations](features/quotations.md) | G01,G06 | Chưa có | Chưa kiểm tra | Chưa làm |
| QUO-01 | [quotations](features/quotations.md) | G01 | Chưa có | Chưa kiểm tra | Chưa làm |
| QUO-02 | [quotations](features/quotations.md) | G01,G05 | Chưa có | Chưa kiểm tra | Chưa làm |
| QUO-03 | [quotations](features/quotations.md) | G01,G07 | Chưa có | Chưa kiểm tra | Chưa làm |
| ORD-01 | [orders](features/orders.md) | G01 | Chưa có | Chưa kiểm tra | Chưa làm |
| ADM-01 | [artisans](features/artisans.md) | G01,G07 | Chưa có | Chưa kiểm tra | Chưa làm |
| ADM-02 | [community](features/community.md) | G01,G02 | Chưa có | Chưa kiểm tra | Chưa làm |
| MAP-01 | [village-map](features/village-map.md) | G01,G02 | Chưa có | Chưa kiểm tra | Chưa làm |
| MAP-02 | [village-map](features/village-map.md) | G01 | Chưa có | Chưa kiểm tra | Chưa làm |
| UI-01 | [catalog](features/catalog.md) | G02,G03 | Chưa có | Chưa kiểm tra | Chưa làm |
| UI-02 | [catalog](features/catalog.md) | G03,G05 | Chưa có | Chưa kiểm tra | Chưa làm |
| MED-01 | [catalog](features/catalog.md) | G01,G04 | Chưa có | Chưa kiểm tra | Chưa làm |
| TEC-01 | [Kiến trúc](architecture.md) | G04 | [fetch](../apps/web/src/lib/api.ts), [health](../apps/api/src/infrastructure/health.controller.ts) | E2E nền tảng gọi API JSON và thử lại tại chỗ; chưa có năm nhóm thao tác nghiệp vụ; [cách tái hiện](development.md) | Đang làm |
| TEC-02 | [Kiến trúc](architecture.md) | G05 | [API](../apps/api/src/app.ts), [ESLint](../eslint.config.mjs) | Đã có module/DI, lint, định dạng, TypeScript; chưa có luồng ghi hay mẫu nghiệp vụ để nghiệm thu đủ; [cách tái hiện](development.md) | Đang làm |
| TEC-03 | [Kiến trúc](architecture.md) | G06 | [Pipe DTO](../apps/api/src/common/http.ts) | Kiểm thử HTTP từ chối trường lạ và trả 422 theo trường; chưa có form/validation nghiệp vụ; [cách tái hiện](development.md) | Đang làm |
| SEC-01 | [auth](features/auth.md) | G07 | Chưa có | Chưa kiểm tra | Chưa làm |
| TEC-04 | [Kiến trúc](architecture.md) | G08 | [Router](../apps/web/src/app.tsx), [SPA](../apps/api/src/app.ts) | E2E mở URL sai trực tiếp, trang 404 có lối về; chưa có URL tính năng và bộ lọc; [cách tái hiện](development.md) | Đang làm |
| TEC-05 | [Kiến trúc](architecture.md) | G09 | [Entity](../apps/api/src/database/metadata.entity.ts), [migration](../apps/api/src/database/options.ts) | Tích hợp PostgreSQL kiểm tra repository, migration và rollback; chưa có thực thể nghiệp vụ hoặc hệ quản trị thứ hai; [cách tái hiện](development.md) | Đang làm |

## Trạng thái thống nhất

Dùng: Chưa làm; Đang làm; Đã triển khai, chưa kiểm tra; Đã kiểm tra. Với hạng mục cho phép/khuyến nghị, ghi “Đã đối chiếu” kèm quyết định thực tế thay vì giả vờ đó là chức năng chạy được.
