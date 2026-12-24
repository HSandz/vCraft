import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bộ khởi tạo demo cũ ghi các nhãn như "(demo)" hay "minh họa" thẳng vào dữ liệu. Trước đây trình duyệt
 * phải thay chữ trong mọi phản hồi API; sửa tại nguồn thì giao diện chỉ còn việc hiển thị.
 * Chỉ khớp đúng nguyên câu do bộ khởi tạo sinh ra nên không chạm nội dung người dùng tự nhập. Chứng từ
 * (`invoices`) là bản ghi chỉ thêm nên giữ nguyên chữ lúc phát hành.
 */
const LABELS: readonly (readonly [string, string])[] = [
  ['Trường Đại học Hoa Mẫu (demo)', 'Trường Đại học Hoa Mẫu'],
  ['Công ty Sự kiện Hoa Sen (demo)', 'Công ty Sự kiện Hoa Sen'],
  ['Khách sạn Mùa Hoa (demo)', 'Khách sạn Mùa Hoa'],
  ['Sự kiện Bốn Mùa (demo)', 'Sự kiện Bốn Mùa'],
  ['Đầu mối Hoa Sớm (demo)', 'Đầu mối Hoa Sớm'],
  ['Hồ sơ minh họa cho bản demo.', 'Đăng ký nhà vườn Tây Tựu.'],
  ['Minh chứng đăng ký (demo)', 'Minh chứng đăng ký'],
  [
    'Đã kiểm tra quy cách cành và chuẩn bị khu phân loại; đây là tiến độ demo.',
    'Đã kiểm tra quy cách cành và chuẩn bị khu phân loại.',
  ],
  ['Công ty Hoa Sớm Tây Tựu (minh họa)', 'Công ty Hoa Sớm Tây Tựu'],
  ['Địa chỉ xuất chứng từ minh họa, Hà Nội', 'Hà Nội'],
  ['Điểm giao minh họa tại Hà Nội', 'Điểm giao tại Hà Nội'],
  [
    'Địa điểm giao minh họa tại Hà Nội, xác nhận khi chốt yêu cầu',
    'Địa điểm giao tại Hà Nội, xác nhận khi chốt yêu cầu',
  ],
  [
    'Dữ liệu minh họa Tây Tựu. Cành dài 60–70 cm, đóng bó từng 20 cành, kê khăn giữ ẩm.',
    'Cành dài 60–70 cm, đóng bó từng 20 cành, kê khăn giữ ẩm.',
  ],
  [
    'Hoa cắt cành cùng màu, cành thẳng 55–75 cm, nụ vừa hé. Bó 20 cành, giấy gói mộc, giữ gốc ẩm. Dữ liệu giao dịch minh họa.',
    'Hoa cắt cành cùng màu, cành thẳng 55–75 cm, nụ vừa hé. Bó 20 cành, giấy gói mộc, giữ gốc ẩm.',
  ],
  [
    'Có thể giao đủ lô đồng màu; giá gồm bó và giấy gói, phí vận chuyển thỏa thuận riêng (minh họa).',
    'Có thể giao đủ lô đồng màu; giá gồm bó và giấy gói, phí vận chuyển thỏa thuận riêng.',
  ],
  [
    'Loại bỏ 40 cành xây xước khi phân loại; tình huống giao thiếu minh họa.',
    'Loại bỏ 40 cành xây xước khi phân loại.',
  ],
  ['Bàn giao hoa minh họa tại Hà Nội.', 'Bàn giao hoa tại Hà Nội.'],
  [
    'Tình huống minh họa: một số cành cúc bị dập khi nhận hàng.',
    'Một số cành cúc bị dập khi nhận hàng.',
  ],
  [
    'Tình huống minh họa. Một phần hoa ly thiếu độ tươi ở lúc mở thùng, cần BQL hỗ trợ đối chiếu.',
    'Một phần hoa ly thiếu độ tươi ở lúc mở thùng, cần BQL hỗ trợ đối chiếu.',
  ],
];

const LABEL_COLUMNS: readonly (readonly [string, string])[] = [
  ['accounts', 'organization'],
  ['business_profiles', 'companyName'],
  ['business_profiles', 'billingAddress'],
  ['quotation_requests', 'deliveryAddress'],
  ['quotation_requests', 'specification'],
  ['rfq_line_items', 'specNote'],
  ['products', 'specNote'],
  ['products', 'description'],
  ['milestones', 'description'],
  ['bids', 'note'],
  ['bid_line_items', 'notes'],
  ['supply_plans', 'note'],
  ['allocation_notes', 'note'],
  ['allocations', 'shortfallReason'],
  ['shipments', 'podNotes'],
  ['disputes', 'description'],
  ['artisan_profiles', 'note'],
  ['media_files', 'alt'],
];

const TITLE_COLUMNS: readonly (readonly [string, string])[] = [
  ['quotation_requests', 'title'],
  ['rfq_line_items', 'title'],
  ['notifications', 'title'],
  // Đánh giá đơn sỉ chép tiêu đề vào nhãn ngữ cảnh, và thông báo đánh giá chép lại nhãn đó.
  ['notifications', 'body'],
  ['reviews', 'contextLabel'],
];
const PREFIX = 'Demo mở rộng: ';
const TITLE_PATTERN =
  'Demo mở rộng: (hoa cúc|hoa hồng|hoa ly|hoa đồng tiền|thược dược|cát tường|lay ơn|cúc họa mi|violet|loa kèn|hoa khác) cho (hội nghị|không gian đón khách) ([1-9]|1[0-2])$';

export class CleanDemoCopy1796200400000 implements MigrationInterface {
  async up(db: QueryRunner) {
    for (const [table, column] of LABEL_COLUMNS) {
      await db.query(
        `UPDATE "${table}" t SET "${column}" = m.new
         FROM unnest($1::text[], $2::text[]) AS m(old, new) WHERE t."${column}" = m.old`,
        [LABELS.map(([old]) => old), LABELS.map(([, next]) => next)],
      );
    }
    for (const [table, column] of TITLE_COLUMNS) {
      // Bỏ tiền tố và viết hoa chữ đầu, giữ phần đứng trước nếu câu thông báo có nhắc lại tiêu đề.
      await db.query(
        `UPDATE "${table}" SET "${column}" =
           left("${column}", strpos("${column}", $1) - 1)
           || upper(substr("${column}", strpos("${column}", $1) + length($1), 1))
           || substr("${column}", strpos("${column}", $1) + length($1) + 1)
         WHERE "${column}" ~ $2`,
        [PREFIX, TITLE_PATTERN],
      );
    }
  }

  async down() {
    // Không khôi phục nhãn demo cũ: đây là sửa nội dung, không đổi cấu trúc.
  }
}
