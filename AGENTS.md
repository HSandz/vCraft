# Hướng dẫn làm việc trong vBloom

## Phạm vi và đọc tài liệu

- Áp dụng cho toàn repo. Đọc `docs/README.md`, sau đó chỉ đọc yêu cầu, tiêu chí và docs tính năng liên quan.
- Với tác vụ thay đổi code, đọc và áp dụng `.agents/skills/vcraft-delivery/SKILL.md`.
- Mỗi tác vụ có thay đổi code phải cập nhật Markdown trước khi bàn giao, theo `.agents/skills/vcraft-feature-docs/SKILL.md`. Áp dụng cho frontend, backend, sửa lỗi, refactor, kiểm thử và tooling; cập nhật đúng tài liệu bị ảnh hưởng.
- Docs phục vụ người dùng, thành viên nhóm và agent. Giải thích cách dùng, lý do, frontend, backend và luồng dữ liệu ở mức đủ để người khác hiểu và bảo trì; không chỉ liệt kê file hoặc API.

## Nguồn yêu cầu

- `docs/assignment/original.md` là bản chép đề; `docs/assignment/notes.md` giữ ghi chú gốc. Không sửa hai file này trừ khi người dùng yêu cầu cập nhật nguồn.
- Dùng `docs/requirements.md` cho yêu cầu đã hợp nhất, `docs/grading.md` cho hệ số và bằng chứng đánh giá.
- Dùng `docs/srs.md` cho đặc tả chi tiết theo làng hoa Tây Tựu: vai trò, quyền, luồng, trạng thái, quy tắc (QT-…), tiêu chí nghiệm thu (NT-…). Nhãn `[Đề xuất]` đánh dấu phương án của nhóm, không phải yêu cầu của đề; trạng thái từng QĐ-xx (đã chốt, giả định nghiệp vụ, cần xác nhận) ghi ở mục 12 của SRS. Triển khai theo phương án đang ghi, không tự đổi phương án; trước khi làm phần phụ thuộc một QĐ còn “cần xác nhận”, nêu rõ mặc định đang dùng.
- Phân biệt đề gốc, ghi chú bổ sung, cách nhóm kiểm tra và quyết định thiết kế. Không tự biến khuyến nghị CSS thành lệnh cấm mọi thư viện.
- Khi mâu thuẫn ảnh hưởng nghiệp vụ, nêu rõ và hỏi người dùng; tiếp tục phần độc lập. Ghi các quyết định đã được xác nhận vào kiến trúc.
- Không tự thêm nghiệp vụ lớn ngoài phạm vi hoặc sửa điều kiện nghiệm thu để phù hợp với code đã viết.

## Tổ chức và triển khai

- Stack và quy ước kỹ thuật (KT-…) đã chọn ghi tại `docs/architecture.md`; các tính năng nghiệp vụ đã triển khai, mức hoàn thành từng yêu cầu ghi ở `docs/coverage.md`. Dùng đúng stack đó, không đổi công nghệ khi chưa ghi quyết định mới vào kiến trúc. Không bịa lệnh chạy, endpoint, schema hoặc đường dẫn triển khai chưa tồn tại.
- Thứ tự triển khai và luồng làm đầu tiên nằm ở `docs/development.md`.
- Tổ chức theo tính năng; frontend tại `apps/web/src/features/`, backend tại `apps/api/src/modules/`. Giữ tên tính năng thống nhất với docs.
- Tách giao diện, xử lý nghiệp vụ và truy cập dữ liệu. Chọn mức trừu tượng vừa đủ, tái sử dụng quy ước hiện có trước khi thêm thư viện hoặc lớp mới.
- Giao diện ưu tiên kết quả chuyên nghiệp, dễ dùng. Người dùng đã cho phép (22/12/2026) dùng thư viện, component, template và tham khảo website bên ngoài; không bắt buộc tự viết CSS. Khi thêm thư viện: kiểm tra giấy phép, kích thước gói, khả năng tiếp cận, ghi lý do vào `docs/architecture.md`; không trộn hai bộ component cho cùng một việc và không sao chép nội dung, thương hiệu hay ảnh của bên khác.
- Khu quản trị theo chuẩn hình thức “Bàn điều hành” tại `docs/features/workspace.md`: số liệu chính phải nổi bật, có so sánh kỳ trước và biểu đồ khi có chuỗi thời gian; không để số quan trọng ở cỡ chữ thường; không lồng thẻ trong thẻ. Biểu đồ dùng Recharts qua thành phần dùng chung.
- Không dùng mock hoặc state chỉ trên trình duyệt thay cho nghiệp vụ và lưu trữ thực; đánh dấu rõ dữ liệu demo.
- Backend kiểm tra dữ liệu, quyền, chủ sở hữu và trạng thái cho từng thao tác ghi. Không dựa riêng vào ẩn nút trên frontend.
- Nhóm đã chọn làng hoa Tây Tựu (ghi tại `docs/architecture.md`); các nghề khác trong đề chỉ là ví dụ. Nhật ký và QR bắt buộc theo lô sản phẩm; các sản phẩm cùng lô dùng chung QR và mở trang truy xuất đúng lô. Không dùng ghi chú QR cũ để yêu cầu QR riêng từng sản phẩm.
- Báo giá có luồng trạng thái theo đề. Một đơn lớn có thể nhiều hộ làm; không mặc định một báo giá thắng đồng nghĩa duy nhất một hộ được nhận đơn.
- Khi sửa báo giá hoặc phân bổ đơn, xem xét giao dịch, khóa/kiểm soát đồng thời và thao tác lặp để tránh phân bổ hoặc chấp nhận sai. Cơ chế cụ thể tùy stack, phải giải thích và kiểm tra.
- Upload ảnh phải kiểm tra đầu vào và quyền; tối ưu/resize ở backend. Không lưu bí mật, token hoặc dữ liệu cá nhân thật vào repo hay docs.

## Kiểm tra và bằng chứng

- Lấy lệnh từ cấu hình thực tế và `docs/development.md`. Kiểm tra mã trạng thái, lỗi, quyền và luồng đầu cuối phù hợp với thay đổi.
- Ưu tiên kiểm thử có ý nghĩa cho trạng thái, quyền, dữ liệu và xử lý đồng thời; thay đổi trình bày nhỏ có thể kiểm tra trực quan.
- Không bỏ qua hoặc làm yếu kiểm tra để báo thành công. Không nói đã chạy kiểm tra nếu chỉ mới viết hướng dẫn.
- Với UI, kiểm tra responsive, khả năng thao tác và trạng thái tải/rỗng/lỗi/thành công liên quan.
- Khi rà soát UI/UX hoặc sau khi cập nhật bất kỳ trang giao diện nào, chạy `npm run ui:report` (hoặc `npm run ui:report -- --only <vai-tro-hoac-duong-dan>`) để cập nhật báo cáo ảnh toàn bộ trang theo vai trò tại `reports/ui-review/index.html` và kiểm tra trực quan ở cả máy tính và điện thoại; thêm route mới vào danh sách màn hình của `scripts/capture-ui-report.mjs`.
- Chạy `python scripts/check_repository.py`. Khi sửa công cụ kiểm tra, chạy thêm `python -m unittest discover -s scripts/tests -v`.
- Khi dựng khung ứng dụng, thêm kiểm tra ứng dụng thực vào CI. CI khung repo hiện chưa kiểm tra runtime, ảnh hay an ninh ứng dụng.

## Docs và hoàn thành tác vụ

- Cập nhật docs sau mỗi tác vụ code hoàn tất, không tạo một nhật ký mới sau mỗi lần sửa file. Sửa đúng phần mô tả trạng thái hiện tại của tính năng.
- Dùng `docs/features/<feature>.md`; nếu là hạ tầng/tooling thì cập nhật `docs/development.md` hoặc `docs/architecture.md` phù hợp. Khi nhiều tính năng thay đổi, cập nhật từng trang bị ảnh hưởng.
- Đọc `docs/documentation.md` và dùng `docs/templates/feature.md` khi tạo hoặc mở rộng trang tính năng.
- Chỉ mô tả frontend/backend/API đã tồn tại như đã triển khai. Với phần dự kiến, ghi rõ thiết kế/chưa triển khai; không trình bày lệnh giả như lệnh chạy được.
- Liên kết code và docs bằng đường dẫn tương đối; giải thích vai trò của vài thành phần chính, không liệt kê mọi dòng thay đổi.
- Cập nhật `docs/coverage.md` khi mức đáp ứng yêu cầu thay đổi; chỉ đánh dấu hoàn thành khi có bằng chứng. Không tự chấm đạt toàn tiêu chí.
- Bàn giao ngắn: hành vi đã thay đổi, kiểm tra đã chạy, docs đã cập nhật, hạn chế còn lại. Commit/push theo phạm vi người dùng đã giao.
