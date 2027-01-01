# Phân tích kinh doanh, đối soát ví và xuất CSV (`ANALYTICS`)

> Mô tả phần đã triển khai cho Phase 4 (`FR-ANA-01`, `FR-ANA-02`, `AC-ANA-01`). Xem [SRS thương mại](../srs-commercial.md) và [thanh toán ký quỹ](payments.md).

## Trạng thái và phạm vi

- Đã triển khai backend tại `apps/api/src/modules/analytics/` (`analytics-rules.ts`, `csv.ts`, `analytics.service.ts`, `analytics.controller.ts`, `analytics.module.ts`).
- Đã triển khai frontend tại `apps/web/src/features/analytics/pages.tsx` (`/quan-ly/thong-ke` cho `artisan` và `/quan-tri/thong-ke` cho `BQL_ROLES`).

## Đọc kỳ và mốc ghi nhận

Chọn **12 tháng** để xem đúng 12 cột tháng theo lịch Việt Nam, từ đầu tháng cách đây 11 tháng tới hết ngày đang xem. Ví dụ mở ngày 17/11/2026 thì khoảng hiện tại từ 01/12/2025 tới 17/11/2026. Kỳ trước gồm 12 tháng trọn vẹn kết thúc ngày 30/11/2025. Với kỳ 7, 30 hoặc 90 ngày, kỳ so sánh dài bằng kỳ hiện tại và nằm ngay trước đó.

[Khoảng thời gian máy chủ](../../apps/api/src/modules/analytics/analytics-rules.ts) được ghi trên [báo cáo](../../apps/web/src/features/analytics/period-info.tsx). Doanh số đã tất toán theo ngày ghi sổ giải ngân và phí, gồm phí giao nếu có và đã trừ hoàn. Bảng mặt hàng bán lẻ lấy đơn từ khi xác nhận, xếp theo ngày tạo, chỉ cộng tiền hàng và chưa trừ khoản hoàn một phần. Một đơn đang giao có thể xuất hiện ở bảng mặt hàng trước khi vào doanh số đã tất toán.

Sản lượng dùng thực thu khi đã nhập. Nếu dự kiến 20 mà thực thu 0, khả dụng bằng 0. Chỉ dùng dự kiến khi chưa có số thực thu. Thử ngày đầu tháng, năm nhuận, kết quả theo ngày và xuất dữ liệu với [kiểm thử kỳ](../../tests/integration/analytics-windows.test.mjs) và [chuỗi doanh thu](../../apps/web/src/features/analytics/charts/revenue-data.test.ts).

## Mục đích và cách sử dụng

- Chủ nhà vườn theo dõi doanh thu và GMV tách 3 kênh (Bán sỉ B2B, Bán lẻ & hộp mẫu, Tham quan vườn) đối chiếu trực tiếp 1:1 với `escrow_ledger` và `farm_wallets`, tỷ lệ thắng báo giá RFQ, thời gian phản hồi trung vị, tỷ lệ giao đúng hẹn, sản phẩm bán chạy, lô hàng sắp hết và tải file CSV đối soát.
- Ban quản lý xem tổng quan số lượng nhà vườn, khách mua, đơn hàng, khiếu nại, tỷ trọng theo loại hoa và khối **sức khỏe vận hành `FR-ANA-02`** (phễu báo giá sỉ RFQ đã gửi / chuyển thành đơn / không thành, cảnh báo SLA phần việc trễ hạn theo ngày `Asia/Ho_Chi_Minh` và khiếu nại mở quá 24 giờ, phễu duyệt nhà vườn KYC theo 4 trạng thái); riêng vai trò tài chính (`admin`, `super_admin`, `finance_admin`) xem đầy đủ GMV, đối soát escrow (`mismatchVnd`), bảng xếp hạng nhà vườn và tải CSV toàn sàn.

## Frontend

Lớp dữ liệu: kiểu phản hồi và hai truy vấn (`getFarmAnalytics`, `getAdminAnalytics`) nằm trong [analytics/api.ts](../../apps/web/src/features/analytics/api.ts); [pages.tsx](../../apps/web/src/features/analytics/pages.tsx) chỉ dựng giao diện.

Từ 1.000 px, [trang thống kê](../../apps/web/src/features/analytics/pages.tsx) nhóm các kỳ báo cáo trên một thanh chọn và tách nhóm chỉ số khỏi các bảng đối soát. Đổi kỳ rồi kiểm tra số liệu của vườn hoặc toàn sàn theo quyền hiện tại. Nút xuất CSV vẫn áp dụng kỳ đang chọn.

Trong [báo cáo doanh số](../../apps/web/src/features/analytics/pages.tsx), kỳ có một hoặc hai ngày phát sinh doanh số hiện thanh ngang theo ngày; từ ba ngày trở lên hiện biểu đồ cột. Khi không có giao dịch, trang giải thích tình trạng của kỳ đã chọn.

- [pages.tsx](../../apps/web/src/features/analytics/pages.tsx) và `analytics.module.css` (đã gỡ ngày 23/12/2026): kỳ báo cáo hiển thị bằng ngày/tuần/tháng tiếng Việt, thẻ chỉ số tổng hợp, lưới 3 thẻ sức khỏe vận hành cho toàn bộ `BQL_ROLES` (`Phễu báo giá sỉ (RFQ)`, `Cảnh báo SLA vận hành`, `Phễu duyệt nhà vườn (KYC)`), đối soát 3 kênh, biểu đồ cột theo ngày dựng bằng HTML/CSS (bảng số liệu nằm trong phần mở rộng), danh sách cảnh báo tồn lô và nút tải CSV. Biểu đồ chỉ hiện khi có ít nhất 3 ngày có doanh thu dương; dữ liệu rỗng hoặc thưa được giải thích bằng câu trạng thái. Tỷ lệ không có mẫu số dùng `—`, đánh giá và hàng xếp hạng không có số liệu không hiện như điểm 0; chuyên mục chưa có giao dịch dùng `—` ở cột GMV. Nút và nhãn dùng token workspace `--night`.

## Backend

### API và quyền

- `GET /api/my/analytics?period=7d|30d|90d|12m` (`artisan`): báo cáo nhà vườn khớp sổ cái.
- `GET /api/my/analytics/export.csv?period=...` (`artisan`): xuất CSV UTF-8 BOM (`\uFEFF`) chuẩn RFC 4180 có tiền tố `'` chặn CSV injection cho các ô bắt đầu bằng `=`, `+`, `-`, `@`, `\t`, `\r`.
- `GET /api/admin/analytics?period=...` (`BQL_ROLES`): trả `overview`, `operations` (`rfqFunnel`, `slaAlerts`, `kycFunnel`) và `categories` cho toàn bộ `BQL_ROLES`; ẩn trường `finance` (`financeRestricted: true`) với `moderator` và `coordinator`.
- `GET /api/admin/analytics/export.csv?period=...` (`FINANCE_ROLES`): xuất báo cáo CSV toàn sàn và bảng xếp hạng nhà vườn.

### Xử lý nghiệp vụ

**Truy cập dữ liệu (G09).** [AnalyticsService](../../apps/api/src/modules/analytics/analytics.service.ts) không còn SQL thô. Tổng hợp theo kênh/nhà vườn dùng `QueryBuilder` trên `EscrowLedgerEntry` (nối `Allocation`, `RetailOrder`, `TourBooking` bằng `leftJoin(Entity, ...)`) với biểu thức ANSI `CASE`/`SUM`/`COALESCE`; các phần PostgreSQL riêng được viết lại: `COUNT(*) FILTER` thành `repository.countBy` hoặc `SUM(CASE ...)`; `DISTINCT ON` (số dư giữ mới nhất) thành `sequence IN (SELECT MAX(sequence) ... GROUP BY khóa giao dịch)`; gom theo ngày `AT TIME ZONE 'Asia/Ho_Chi_Minh'` thành gom ở ứng dụng bằng `vnDate` và cộng `BigInt` (chính xác từng đồng); phút phản hồi chào giá và tỷ lệ giao đúng hạn tính ở ứng dụng; lô sắp hết hàng và bảng xếp hạng nhà vườn (sắp ổn định theo tên rồi theo doanh thu) tính ở ứng dụng từ vài truy vấn đơn giản. Kết quả đã đối chiếu với bản SQL thô cũ trên cùng dữ liệu (mọi nhà vườn và mọi kỳ 7d/30d/90d/12m, thêm báo cáo quản trị), kết quả trùng nhau, riêng thứ tự giữa các nhà vườn trùng cả doanh thu lẫn tên nay được cố định theo `id`.

- `AnalyticsService` tổng hợp `release_farm` (thực nhận nhà vườn) và `commission` (phí sàn) từ `escrow_ledger` theo từng kênh qua CTE tách biệt để tránh nhân chéo (Cartesian product), kiểm chứng bất biến `GMV = thực nhận + phí sàn` và `availableBalanceVnd + pendingPayoutVnd + totalWithdrawnVnd === lifetimeReleasedVnd` (đối soát cả các lệnh rút tiền đang chờ duyệt/chi), đồng thời kiểm tra chênh lệch giữa `farm_wallets.pendingEscrowVnd` với số dư đang giữ mới nhất trên `escrow_ledger`.
- Khi tổng hợp GMV bán lẻ theo loại hoa (`categories`), truy vấn dùng `SUM(roi."lineTotalVnd") FILTER (WHERE ro.id IS NOT NULL)` sau `LEFT JOIN retail_orders` đã lọc trạng thái đã xác nhận/đang xử lý/hoàn tất trong kỳ, bảo đảm đơn hủy, chưa thanh toán, đã hoàn hoặc ngoài kỳ không làm sai lệch doanh số loại hoa.
- `slaAlerts.lateAllocations` đếm các phần việc đang hoạt động (`pending`, `in_production`, `packed`, `in_transit`) có `committedOn < vnDate(now)` theo múi giờ `Asia/Ho_Chi_Minh`; `slaAlerts.openDisputesOver24h` đếm các khiếu nại ở trạng thái `awaiting_vendor_response` hoặc `under_mediation` quá 24 giờ.

## Cách kiểm tra và kết quả

- Unit test: `apps/api/src/modules/analytics/analytics-rules.spec.ts` và `apps/api/src/modules/analytics/csv.spec.ts`.
- Integration test: [messaging-notifications-analytics.test.mjs](../../tests/integration/messaging-notifications-analytics.test.mjs) so báo cáo quản trị với phép đếm/phép cộng SQL độc lập (đếm tổng quan, số sản phẩm theo loại, tổng thực nhận/phí sàn, tổng chuỗi ngày, số dư ký quỹ, thứ tự bảng xếp hạng) và báo cáo nhà vườn mới toàn số 0; `tests/integration/commercial-phase4.test.mjs` (đối soát 1:1 ví, phân quyền ẩn tài chính với `moderator`, kiểm tra CSV BOM, hồi quy loại trừ đơn chưa thanh toán/đã hủy khỏi `retailGmvVnd` và kiểm đếm chính xác `operations`).
- E2E Playwright: `tests/e2e/commercial-phase4.spec.ts`.

## Cập nhật giao diện thống kê và đánh dấu dịp lễ (Việc 3)

- `StatCard` kết hợp `Sparkline` ([stat-card.tsx](../../apps/web/src/components/stat-card.tsx), [sparkline.tsx](../../apps/web/src/components/sparkline.tsx)) hiển thị xu hướng ngắn gọn cho chỉ số doanh số và số dư trên `/quan-ly/thong-ke` (trang BQL không còn đường xu hướng từ 22/12/2026) ([analytics/pages.tsx](../../apps/web/src/features/analytics/pages.tsx)).
- Biểu đồ cột doanh thu `RevenueBars` bổ sung vạch đánh dấu các dịp hoa/lễ rơi trong khoảng ngày đang xem dựa theo [lunar.ts](../../apps/web/src/lib/lunar.ts) để đối chiếu biến động mùa vụ với sổ cái đối soát.

## Lời văn và trợ năng trang thống kê (Việc 4, 04/12/2026)

Giao diện dùng tiếng Việt thường: “Doanh số” thay “GMV”, “Tỷ lệ chào giá được chọn”, “Số dư ví khớp sổ cái”, “Việc vận hành quá hạn”, “Phễu duyệt hồ sơ nhà vườn”. Số thập phân dùng dấu phẩy và thời gian phản hồi đổi sang giờ/ngày khi dài ([format.ts](../../apps/web/src/lib/format.ts)). Vùng bảng cuộn ngang có tên và focus được bằng bàn phím. Công thức, API và tệp CSV không đổi.

## Biểu đồ SVG trực quan trên trang thống kê (20/12/2026)

Từ 22/12/2026 mục này chỉ còn mô tả trang số liệu nhà vườn; trang của Ban quản lý xem [Trang số liệu trên Bàn điều hành](#trang-số-liệu-trên-bàn-điều-hành-22122026).

- **Biểu đồ thanh ngang SVG nội tuyến** ([pages.tsx](../../apps/web/src/features/analytics/pages.tsx), `analytics.module.css` (đã gỡ ngày 23/12/2026)): bổ sung thành phần `HorizontalBarChart` (không dùng thư viện biểu đồ ngoài, có `<title>` và `aria-label` đầy đủ cho trình đọc màn hình) bên cạnh các bảng số liệu giữ nguyên cho:
  - Doanh thu theo 3 kênh (bán sỉ B2B, bán lẻ, tham quan) trên cả thống kê nhà vườn và thống kê BQL.
  - Sản phẩm bán chạy (thống kê nhà vườn), bảng xếp hạng nhà vườn và thống kê theo loại hoa (thống kê BQL).
  - Chuỗi doanh thu theo ngày khi kỳ chọn có 1–2 ngày phát sinh giao dịch (thay vì ẩn biểu đồ khi dưới 3 ngày).
- Các liên kết phụ (`Xem tất cả lô`, `Xem hồ sơ`) chuyển sang `ActionLink tone="quiet"`.

## Số liệu đối soát ký quỹ (20/12/2026)

Ở "Doanh số toàn sàn" của thống kê BQL ([pages.tsx](../../apps/web/src/features/analytics/pages.tsx)), ba số Đang ký quỹ, Khả dụng trong ví, Đã chi là ba `StatCard` đặt trên bảng đối soát, thay cho dòng chữ nối bằng dấu "·" ở cuối bảng.

## Gọn lại trang thống kê (22/12/2026)

Mục này thay cho mô tả biểu đồ SVG ở trên.

- Biểu đồ trong [pages.tsx](../../apps/web/src/features/analytics/pages.tsx) dựng bằng HTML/CSS nên chữ giữ một cỡ ở mọi độ rộng. Không dùng thư viện biểu đồ.
- Mỗi số liệu chỉ hiện một lần: biểu đồ hiển thị sẵn, bảng chi tiết (thực nhận, phí sàn, từng ngày, từng vườn) nằm trong phần mở rộng. Danh sách trùng với biểu đồ "Sản phẩm bán chạy" đã bỏ.
- Trang BQL bỏ hai đường xu hướng gắn sai chỉ số (GMV dưới số đơn, phí sàn dưới lượt đặt tham quan). Ba số ký quỹ là một danh sách ba cột. Xếp hạng nhà vườn và "Theo loại hoa" đứng cạnh nhau.
- "Theo loại hoa" chỉ vẽ **số sản phẩm đang bán**; doanh số bán lẻ theo loại nằm trong bảng.
- Ngày hiển thị theo dạng `dd/mm/yyyy`; dịp lễ được đánh dấu trên cột tương ứng.
- API không đổi. Trang `/quan-ly/thong-ke` dùng chung các thành phần này.

## Kỳ trước và doanh thu theo ngày của BQL

`GET /api/admin/analytics` trả thêm hai phần để Bàn điều hành so sánh và vẽ biểu đồ:

- `previous = { from, to, gmvVnd, wholesaleOrders, retailOrders, tourBookings }`: kỳ cùng độ dài, kết thúc 1 ms trước `from`, dùng đúng định nghĩa của `finance.channels.total.gmvVnd` và `overview`. `gmvVnd` là `null` khi không có quyền tài chính; các số đếm vẫn trả về.
- `finance.dailyByChannel = { day, wholesaleVnd, retailVnd, tourismVnd }[]`: đủ mọi ngày lịch Việt Nam của kỳ theo thứ tự tăng dần, ngày không phát sinh ghi `"0"`, số tiền là chuỗi đồng nguyên; tổng từng cột bằng `finance.channels.*.gmvVnd`. `dailySeries` giữ nguyên (chỉ ngày có doanh thu).

Kỳ trước bằng 0 thì giao diện ghi "Kỳ trước chưa có doanh số", không tính phần trăm. Dữ liệu demo có lịch sử khoảng 75 ngày ([lịch sử giao dịch demo](../development.md#demo-history)) nên kỳ 90 ngày và 12 tháng rơi vào trường hợp này. Kiểm thử tích hợp: [analytics-windows.test.mjs](../../tests/integration/analytics-windows.test.mjs).

## Trang số liệu trên Bàn điều hành (22/12/2026, cập nhật 26/12/2026)

Phần BQL tách sang [admin-statistics.tsx](../../apps/web/src/features/analytics/admin-statistics.tsx) và hàm hỗ trợ [admin-chart.ts](../../apps/web/src/features/analytics/admin-chart.ts); trang số liệu nhà vườn trong [pages.tsx](../../apps/web/src/features/analytics/pages.tsx) không đổi hình thức. Bố cục: một khung bốn số chính, biểu đồ doanh số lớn, bảng theo kênh cạnh ký quỹ, ba khung (phễu báo giá, duyệt hồ sơ, việc quá hạn), rồi xếp hạng nhà vườn cạnh loại hoa. Vai trò không có quyền tài chính chỉ thấy phần vận hành.

- **Đồng bộ kỳ `?ky=` giữa Tổng quan và Số liệu:** `AdminStatistics` đọc và cập nhật tham số `?ky=` (`7d`, `30d`, `90d`, `12m`; mặc định `30d`) trên URL, nên chuyển từ Tổng quan sang Số liệu qua tab mục hoặc nút **Chi tiết** giữ nguyên kỳ đang xem.
- **Tách quyền xem số tổng hợp khỏi quyền mở đường dẫn đích (`adminStatisticsPermissions`):** kiểm duyệt viên chỉ có liên kết **Xem hồ sơ** tới `/quan-tri/duyet-nha-vuon`, còn mục `Phần việc trễ hạn giao` và `Khiếu nại mở quá 24 giờ` hiển thị văn bản kèm tên bộ phận phụ trách (`Bộ phận điều phối`) thay cho liên kết bị chặn quyền; điều phối và tài chính mở được các mục đơn/khiếu nại nhưng không hiện liên kết **Xem hồ sơ** sang màn kiểm duyệt. Đường dẫn trực tiếp vẫn được kiểm tra quyền ở cả frontend lẫn backend.
- **Biểu đồ trên màn hình nhỏ (`< 640 px`):** kỳ 30 ngày mặc định gộp theo tuần (`collapseSeriesToWeeks`) để cột và nhãn thời gian đọc rõ ở `390 px`, kèm nút chuyển nhanh **Xem từng ngày** / **Gộp theo tuần** và bảng số liệu mở rộng phía dưới.

Biểu đồ dùng chung với Tổng quan BQL ở [charts/](../../apps/web/src/features/analytics/charts): [revenue-data.ts](../../apps/web/src/features/analytics/charts/revenue-data.ts) gom cột theo ngày (7, 30 ngày), tuần (90 ngày) hoặc tháng (12 tháng); [revenue-chart.tsx](../../apps/web/src/features/analytics/charts/revenue-chart.tsx) lo chú giải, thông báo khi trống và bảng số liệu mở rộng; phần Recharts tải lười. Màu cố định: Đơn sỉ `#6246a8`, Bán lẻ `#c98316`, Tham quan `#1f8f6b`. Kiểm thử đơn vị: [revenue-data.test.ts](../../apps/web/src/features/analytics/charts/revenue-data.test.ts), [delta.test.ts](../../apps/web/src/features/analytics/delta.test.ts), [admin-chart.test.ts](../../apps/web/src/features/analytics/admin-chart.test.ts).

## Thống kê nhà vườn trên chuẩn Bàn điều hành (23/12/2026)

`/quan-ly/thong-ke` dùng chung biểu đồ và khung với trang số liệu BQL ([pages.tsx](../../apps/web/src/features/analytics/pages.tsx)): doanh số đã tất toán theo ngày (trục dd/MM), một hàng chỉ số vận hành, bảng ba kênh có phí sàn và thực nhận, một bảng sản phẩm bán chạy, bảng lô sắp hết. API không đổi và không có kỳ trước để so sánh.
