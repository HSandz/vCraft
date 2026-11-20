# Yêu cầu báo giá và chào giá

## Trạng thái và phạm vi

**Backend, màn hình khách mua và chào giá nhà vườn đã triển khai** (BUY-02, QUO-01, QUO-02, QUO-03; [SRS](../srs.md)). Nháp yêu cầu chưa đầy đủ, gửi chung/chỉ định, chào giá kín, trạng thái theo thời gian, đóng nhận, điều phối và kiểm soát đồng thời. Frontend cũ đã reset theo yêu cầu; không dùng các kết quả E2E cũ làm bằng chứng cho phiên bản hiện tại.

## Cách sử dụng và luồng dữ liệu hiện tại

Khách tạo nháp bằng `POST /api/quotation-requests` với các trường đã có (kể cả `{}`). `PUT …/:id` chỉ cập nhật trường được gửi; `null` xóa giá trị, bỏ qua trường giữ nguyên. `POST …/:id/send` kiểm tra đầy đủ bằng DTO, quan hệ và thời hạn trước khi chốt lời mời. Thiếu dữ liệu trả 422 theo trường, vẫn giữ nháp và không tạo lời mời. Nhà vườn được mời nộp chào giá qua API; lần sửa/nộp lại phải gửi `version` hiện tại, thiếu hoặc cũ trả `409 BID_CHANGED`. Chấp nhận được mô tả tại [orders](orders.md).

## Frontend

Khách mở danh sách để lọc theo trạng thái hoặc tiêu đề. Nút từ hồ sơ vườn điền phạm vi chỉ định. Nút từ sản phẩm thêm sản phẩm tham chiếu, phân loại và đơn vị. [Biểu mẫu nháp](../../apps/web/src/features/quotations/draft.tsx) lưu qua API trước khi gọi lệnh gửi. Số nhà vườn phù hợp lấy từ API và cập nhật khi đổi phân loại. [Chi tiết](../../apps/web/src/features/quotations/buyer.tsx) đọc bước cùng người thực hiện tiếp theo từ yêu cầu, đọc phương án đã gửi từ API và gửi phiên bản khi chấp nhận chào giá hoặc phương án. Máy chủ trả lỗi 422 theo trường. Xung đột 409 hiện thông báo và tải lại dữ liệu.

[Yêu cầu nhận được](../../apps/web/src/features/quotations/artisan.tsx) lấy danh sách từ `GET /api/my/invitations` và chỉ hiện chào giá của tài khoản đang xem. Biểu mẫu hiện thành tiền và gửi phiên bản khi sửa; có rút và từ chối trong thời gian nhận. Nếu được chọn, nhà vườn mở phần việc của mình.

[Điều phối](../../apps/web/src/features/quotations/admin.tsx) lấy danh sách chờ từ `coordination=1`. BQL có thể điền số lượng theo gợi ý API, chỉnh theo từng chào giá, lưu nháp và gửi với phiên bản đang xem. E2E KB-03 đi qua phương án đủ 5.000 cành và ba phần giao.

## Backend

| Endpoint | Quyền | Ghi chú |
| --- | --- | --- |
| `GET /api/quotation-requests/suitable-artisans?categoryId=` | khách mua | Số nhà vườn phù hợp (QT-BG-02) |
| `GET/POST /api/quotation-requests`, `GET/PUT/DELETE …/:id`, `POST …/:id/send|cancel|close-bidding|request-coordination|duplicate` | khách mua, của mình | Gửi chốt danh sách nhận; nội dung khóa sau khi gửi |
| `GET /api/my/invitations`, `GET …/:id`, `PUT …/:id/bid`, `POST …/:id/withdraw|decline` | nhà vườn Hoạt động, được nhận | Không được nhận → 403 |
| `GET /api/admin/quotation-requests[?coordination=1]`, `GET …/:id`, `POST …/:id/cancel` | BQL | Hủy cần lý do |

Cấu trúc: [quotations.controller.ts](../../apps/api/src/modules/quotations/quotations.controller.ts) → [quotations.service.ts](../../apps/api/src/modules/quotations/quotations.service.ts) (ca sử dụng, quyền sở hữu, dựng view) → [request-rules.ts](../../apps/api/src/modules/quotations/request-rules.ts) (bảng chuyển tiếp CT-01…CT-09 dạng hàm thuần, `biddingPhase`, `bidIsExpired`, hạn mặc định, “bước kế tiếp”) → [request-locker.ts](../../apps/api/src/modules/quotations/request-locker.ts) (khóa gốc + `settle`) → entity.

## Kiểm soát đồng thời và thời gian (QUO-03, KT-07, KT-08)

1. Mỗi lệnh ghi là một giao dịch.
2. **Khóa bản ghi gốc**: yêu cầu là gốc của cụm lời mời, chào giá, phương án, đơn, phần phân bổ; mọi lệnh ghi khóa dòng yêu cầu bằng `pessimistic_write` trước khi đọc lại trạng thái (QT-DT-02), nên các lệnh trên cùng yêu cầu chạy lần lượt và không có khóa chéo.
3. **Số phiên bản** trên chào giá và phương án: lệnh dựa trên bản đã xem bị 409 kèm dữ liệu mới (QT-DT-03).
4. **Ràng buộc duy nhất** là chốt chặn cuối: `bids(requestId, artisanId)`, `orders(requestId)`.
5. **Trạng thái theo thời gian không lưu**: giai đoạn nhận chào giá tính từ `bidDeadline` và `bidsClosedAt`; chào giá hết hiệu lực khi quá ngày hết hiệu lực hoặc ngày giao được (theo ngày Việt Nam). Chuyển tiếp do hệ thống (Không thành, chào giá/phương án hết hiệu lực) được ghi ở lần truy cập kế tiếp: mỗi lần đọc danh sách/chi tiết `sweep()` các yêu cầu đang mở có mốc đến hạn, mỗi lần ghi `settle` dưới khóa. Đồng hồ được tiêm (`Clock`) nên kiểm thử đặt được thời gian. Nhà vườn bị tạm khóa → chào giá còn hiệu lực thành Hết hiệu lực; khách mua bị khóa → yêu cầu chưa chấp nhận bị hủy (qua `AccountEvents`).

## Dữ liệu và ràng buộc

`quotation_requests` (trạng thái luồng chung với đơn hàng, `version`, các mốc `sentAt/bidsClosedAt/coordinationRequestedAt`), `quotation_invitations` (danh sách nhận chốt lúc gửi, `declinedAt`), `bids` (đơn giá, số lượng, ngày, `status`, `version`), lịch sử ở `status_history`. Tiền là số nguyên đồng; ngày lịch là kiểu `date`; thời điểm lưu UTC.

## Cách kiểm tra và kết quả

Chạy `npm run test:integration` theo [hướng dẫn phát triển](../development.md). Bộ [quotations-orders.test.mjs](../../tests/integration/quotations-orders.test.mjs) gọi HTTP vào API và PostgreSQL thật. Phạm vi: Nháp thiếu trường và sửa từng phần, yêu cầu đã gửi bị khóa, chào giá kín, thiếu/cũ phiên bản, chấp nhận/sửa/rút/hủy đồng thời và rollback. Kết quả chạy hiện tại ghi tập trung ở [mục kết quả](../development.md#ket-qua).

## Hạn chế và phần tiếp theo

Nghiệm thu liên vai trò hoàn tất sau khi có các màn hình nhà vườn và BQL. HTTPS và môi trường triển khai chưa chốt. Chưa có gia hạn hạn nhận chào giá (Tùy chọn). Quét hết hạn khi truy cập, không có tác vụ nền; TC-08 chưa có kiểm thử song song riêng. Nháp có cột nullable; ràng buộc CSDL buộc dữ liệu đầy đủ khi `sentAt` có giá trị. Migration hoàn tác từ chối nếu còn nháp thiếu trường để tránh mất dữ liệu.

## Dữ liệu demo bổ sung

Bộ mở rộng tạo thêm 12 yêu cầu ở đủ sáu trạng thái thông qua QuotationsService/OrdersService, thêm ba khách mua demo và các chào giá có số lượng/quy cách/ngày cụ thể. Không INSERT trực tiếp trạng thái đích. Lệnh bổ sung nhận diện tình huống theo tiêu đề demo để không tạo trùng; không sửa các yêu cầu đang có. Đây là dữ liệu API, màn hình nghiệp vụ vẫn chờ duyệt nhận diện. Cách nạp và kiểm tra ở [development](../development.md#bổ-sung-demo-và-tái-tạo-ảnh).
