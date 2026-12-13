// Các bản ghi cũ đã sao chép tiêu đề vào thông báo, đánh giá và chứng từ.
// Chỉ nhận diện câu do bộ khởi tạo cũ sinh ra, giữ nguyên mã lô và nội dung tự nhập.
const oldLabels = new Map([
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
]);

const oldRequest =
  /Demo mở rộng: (hoa cúc|hoa hồng|hoa ly|hoa đồng tiền|thược dược|cát tường|lay ơn|cúc họa mi|violet|loa kèn|hoa khác) cho (hội nghị|không gian đón khách) ([1-9]|1[0-2])$/u;
const titleFields = new Set(['title', 'requestTitle', 'contextLabel', 'orderTitle', 'rfqTitle']);
const labelFields = new Set([
  'organization',
  'companyName',
  'billingAddress',
  'deliveryAddress',
  'note',
  'notes',
  'alt',
  'specification',
  'specNote',
  'description',
  'shortfallReason',
  'podNotes',
]);

export function legacyLabel(key: string, value: unknown) {
  if (typeof value !== 'string') return value;
  if (titleFields.has(key))
    return value.replace(
      oldRequest,
      (_, flower: string, purpose: string, number: string) =>
        flower.charAt(0).toUpperCase() + flower.slice(1) + ' cho ' + purpose + ' ' + number,
    );
  return labelFields.has(key) ? (oldLabels.get(value) ?? value) : value;
}
