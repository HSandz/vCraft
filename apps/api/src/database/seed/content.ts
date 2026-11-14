/** Nội dung demo bằng tiếng Việt cho dữ liệu minh họa. Mọi tên người, nhà vườn, số điện thoại đều hư cấu. */

export interface ArtisanSeed {
  key: string;
  name: string;
  owner: string;
  email: string;
  phone: string;
  address: string;
  main: number; // chỉ số phân loại chính trong CATEGORY_NAMES
  lat: number;
  lng: number;
  foundedYear: number;
  generations: number;
  story: string;
  visit: 'open' | 'closed' | 'paused' | 'none';
  activities: string[];
  fee: string | null;
  certificates: {
    name: string;
    issuer: string;
    daysAgo: number;
    expiresInDays: number | null;
    verified: boolean;
  }[];
}

const fillStory = (about: string): string =>
  `${about} Gia đình tôi gắn bó với đất Tây Tựu qua nhiều mùa hoa: từ khâu làm đất, xuống giống đến chăm sóc từng luống hoa vào mỗi sáng sớm. Chúng tôi ghi lại nhật ký cho từng lứa để khách mua biết hoa được trồng ra sao và cắt vào ngày nào.`;

export const ARTISANS: ArtisanSeed[] = [
  {
    key: 'a0',
    name: 'Vườn cúc Ông Lâm',
    owner: 'Nguyễn Văn Lâm',
    email: 'vuoncuclam@demo.vbloom.example',
    phone: '0900000101',
    address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
    main: 0,
    lat: 21.0732,
    lng: 105.7276,
    foundedYear: 1988,
    generations: 3,
    story: fillStory(
      'Vườn cúc của gia đình ông Lâm trồng cúc pha lê, cúc vàng và cúc mâm xôi cho các dịp Tết, 8/3 và 20/11.',
    ),
    visit: 'open',
    activities: ['tham-quan-vuon', 'chup-anh', 'mua-hoa-tai-vuon'],
    fee: 'Miễn phí tham quan; vé chụp ảnh nhóm theo thỏa thuận',
    certificates: [
      {
        name: 'Chứng nhận VietGAP hoa cúc',
        issuer: 'Chi cục Trồng trọt và Bảo vệ thực vật Hà Nội',
        daysAgo: 400,
        expiresInDays: 300,
        verified: true,
      },
      {
        name: 'Giấy xác nhận thành viên hợp tác xã',
        issuer: 'HTX Hoa Tây Tựu',
        daysAgo: 900,
        expiresInDays: null,
        verified: false,
      },
    ],
  },
  {
    key: 'a1',
    name: 'Hồng Tây Tựu Bà Hạnh',
    owner: 'Trần Thị Hạnh',
    email: 'hongbahanh@demo.vbloom.example',
    phone: '0900000102',
    address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
    main: 1,
    lat: 21.0695,
    lng: 105.7341,
    foundedYear: 1995,
    generations: 2,
    story: fillStory(
      'Bà Hạnh chuyên hồng cắt cành và hồng chậu, giữ nhiều giống hồng nội cho hương thơm đậm.',
    ),
    visit: 'open',
    activities: ['tham-quan-vuon', 'tu-tay-cat-hoa', 'hoc-bo-cam-hoa'],
    fee: '30.000 đồng một người, tặng một cành hồng',
    certificates: [
      {
        name: 'Chứng nhận VietGAP hoa hồng',
        issuer: 'Chi cục Trồng trọt và Bảo vệ thực vật Hà Nội',
        daysAgo: 700,
        expiresInDays: -20,
        verified: true,
      },
    ],
  },
  {
    key: 'a2',
    name: 'Vườn ly Cô Thu',
    owner: 'Lê Thị Thu',
    email: 'vuonlycothu@demo.vbloom.example',
    phone: '0900000103',
    address: 'Thôn Thượng, phường Tây Tựu, Hà Nội',
    main: 2,
    lat: 21.0764,
    lng: 105.7213,
    foundedYear: 2002,
    generations: 2,
    story: fillStory(
      'Cô Thu trồng ly Sorbonne, ly Tiber và ly vàng trong nhà lưới, chú trọng độ nở đồng đều cho đơn sỉ.',
    ),
    visit: 'open',
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: null,
    certificates: [],
  },
  {
    key: 'a3',
    name: 'Đồng tiền Nhà Sáu',
    owner: 'Phạm Văn Sáu',
    email: 'dongtiennhasau@demo.vbloom.example',
    phone: '0900000104',
    address: 'Xóm Giữa, phường Tây Tựu, Hà Nội',
    main: 3,
    lat: 21.0661,
    lng: 105.7259,
    foundedYear: 2010,
    generations: 2,
    story: fillStory(
      'Nhà Sáu trồng đồng tiền nhiều màu, cắt cành chọn lọc theo màu và bó theo đơn của khách sỉ.',
    ),
    visit: 'open',
    activities: ['tham-quan-vuon', 'chup-anh', 'tu-tay-cat-hoa'],
    fee: '20.000 đồng một người',
    certificates: [],
  },
  {
    key: 'a4',
    name: 'Thược dược Chú Bảy',
    owner: 'Đỗ Văn Bảy',
    email: 'thuocduocchubay@demo.vbloom.example',
    phone: '0900000105',
    address: 'Thôn Tây Tựu, phường Tây Tựu, Hà Nội',
    main: 4,
    lat: 21.0718,
    lng: 105.7385,
    foundedYear: 2005,
    generations: 2,
    story: fillStory(
      'Chú Bảy gây dựng vườn thược dược nhiều sắc, nổi tiếng vào mùa đông xuân khi hoa nở rộ.',
    ),
    visit: 'closed',
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: null,
    certificates: [],
  },
  {
    key: 'a5',
    name: 'Cát tường Hoa Mai',
    owner: 'Vũ Thị Mai',
    email: 'cattuonghoamai@demo.vbloom.example',
    phone: '0900000106',
    address: 'Xóm Hạ, phường Tây Tựu, Hà Nội',
    main: 5,
    lat: 21.0789,
    lng: 105.7312,
    foundedYear: 2012,
    generations: 1,
    story: fillStory(
      'Hoa Mai chuyên cát tường, giữ độ bền hoa dài ngày và cắm hoa theo yêu cầu cho sự kiện.',
    ),
    visit: 'closed',
    activities: ['hoc-bo-cam-hoa', 'mua-hoa-tai-vuon'],
    fee: '150.000 đồng một buổi học bó hoa',
    certificates: [],
  },
  {
    key: 'a6',
    name: 'Lay ơn Gia Bảo',
    owner: 'Hoàng Gia Bảo',
    email: 'layongiabao@demo.vbloom.example',
    phone: '0900000107',
    address: 'Thôn Thượng, phường Tây Tựu, Hà Nội',
    main: 6,
    lat: 21.0641,
    lng: 105.7305,
    foundedYear: 1999,
    generations: 3,
    story: fillStory(
      'Gia Bảo giữ truyền thống trồng lay ơn đỏ, trắng và vàng, cắt hoa khi nụ vừa hé để giữ độ bền.',
    ),
    visit: 'paused',
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: null,
    certificates: [],
  },
  {
    key: 'a7',
    name: 'Cúc họa mi Tây Tựu Xanh',
    owner: 'Bùi Thị Xanh',
    email: 'cuchoamixanh@demo.vbloom.example',
    phone: '0900000108',
    address: 'Xóm Giữa, phường Tây Tựu, Hà Nội',
    main: 7,
    lat: 21.0752,
    lng: 105.7425,
    foundedYear: 2015,
    generations: 1,
    story: fillStory(
      'Vườn Xanh trồng cúc họa mi và cúc trắng nhỏ cho hoa trang trí, đóng thùng giữ lạnh cho đơn xa.',
    ),
    visit: 'none',
    activities: [],
    fee: null,
    certificates: [],
  },
];

export const FLOWER_VARIANTS: string[][] = [
  [
    'Cúc pha lê vàng',
    'Cúc pha lê trắng',
    'Cúc vàng đại đóa',
    'Cúc mâm xôi',
    'Cúc chi hồng',
    'Cúc kim cương',
    'Cúc Đà Lạt cam',
  ],
  [
    'Hồng đỏ Ecuador',
    'Hồng cổ Sapa',
    'Hồng nhung đỏ',
    'Hồng kem Juliet',
    'Hồng phấn David Austin',
    'Hồng vàng',
    'Hồng bạch',
  ],
  [
    'Ly Sorbonne hồng',
    'Ly Tiber trắng',
    'Ly vàng Yelloween',
    'Ly Siberia',
    'Ly đỏ Red Alert',
    'Ly cam Orange',
  ],
  [
    'Đồng tiền đỏ',
    'Đồng tiền cam',
    'Đồng tiền hồng đậm',
    'Đồng tiền vàng',
    'Đồng tiền trắng',
    'Đồng tiền mini',
  ],
  [
    'Thược dược đỏ cánh nhọn',
    'Thược dược vàng pompon',
    'Thược dược cam đại đóa',
    'Thược dược hồng phấn',
    'Thược dược trắng',
  ],
  [
    'Cát tường trắng',
    'Cát tường hồng phấn',
    'Cát tường xanh nhạt',
    'Cát tường kép hồng',
    'Cát tường vàng nhạt',
  ],
  ['Lay ơn đỏ', 'Lay ơn trắng', 'Lay ơn vàng', 'Lay ơn cam', 'Lay ơn hồng'],
  ['Cúc họa mi trắng', 'Cúc họa mi vàng', 'Cúc họa mi nhí', 'Cúc họa mi kép', 'Cúc họa mi xanh lá'],
];

export const FORM_PHRASE = {
  cut: ['cắt cành', 'cắt cành loại 1', 'cắt cành thùng 200 cành'],
  pot: ['chậu 20 cm', 'chậu trang trí Tết', 'chậu mini để bàn'],
  seedling: ['cây giống', 'cây giống bầu đất'],
  arrangement: ['bó trang trí', 'lẵng hoa sự kiện', 'bó quà tặng'],
} as const;

export const MILESTONE_NOTES = [
  'Làm đất tơi xốp, lên luống cao 25 cm và bón lót phân hữu cơ hoai mục.',
  'Xuống giống cây con khỏe, trồng hai hàng so le, tưới đẫm sau khi trồng.',
  'Tưới nhỏ giọt buổi sáng, làm cỏ và bón thúc đợt đầu.',
  'Thắp đèn điều khiển ra hoa, bấm ngọn và tỉa nụ phụ cho đóa lớn đều.',
  'Kiểm tra sâu bệnh hằng tuần, chỉ phun thuốc sinh học khi cần.',
  'Thu hoạch lúc nụ nở đúng độ, cắt sáng sớm và ngâm nước sạch ngay.',
  'Phân loại theo chiều dài cành, bó và đóng gói thùng giữ ẩm.',
  'Xuất vườn theo đơn, ghi mã lô và dán tem QR lên thùng.',
];

export const NEWS_SEED = [
  {
    title: 'Lịch cúp điện khu vực thôn Thượng tuần tới',
    category: 'lich-cup-dien-nuoc',
    scope: 'internal',
    pinned: true,
    window: true,
    body: 'Công ty điện lực thông báo cắt điện luân phiên để bảo dưỡng đường dây.\n\n- Thời gian: từ 08:00 đến 12:00 các ngày thứ Ba và thứ Năm.\n- Khu vực: thôn Thượng và một phần xóm Hạ.\n\nCác nhà vườn có hệ thống thắp đèn điều khiển ra hoa, nhà lưới cần quạt thông gió nên chuẩn bị máy phát hoặc điều chỉnh lịch tưới.',
  },
  {
    title: 'Giá giống và phân bón tháng này',
    category: 'gia-vat-tu',
    scope: 'internal',
    pinned: false,
    window: false,
    body: 'Giá cây giống cúc pha lê giữ ổn định so với tháng trước.\n\n- Phân hữu cơ vi sinh: tăng nhẹ do chi phí vận chuyển.\n- Phân NPK: giữ nguyên.\n\nHợp tác xã nhận đăng ký mua chung để có giá tốt hơn cho các hộ.',
  },
  {
    title: 'Chính sách hỗ trợ nhà lưới cho hộ trồng hoa',
    category: 'chinh-sach-ho-tro',
    scope: 'public',
    pinned: false,
    window: false,
    body: 'Ban quản lý làng hoa thông tin chương trình hỗ trợ một phần chi phí làm nhà lưới cho các hộ trồng hoa trong làng.\n\nCác hộ quan tâm có thể liên hệ trực tiếp để được hướng dẫn hồ sơ.',
  },
  {
    title: 'Cảnh báo sâu bệnh trên cúc mùa lạnh',
    category: 'thoi-tiet-sau-benh',
    scope: 'public',
    pinned: false,
    window: false,
    body: 'Thời tiết lạnh ẩm kéo dài dễ gây bệnh gỉ sắt và sâu xanh trên cúc.\n\nNên kiểm tra mặt dưới lá mỗi tuần, ưu tiên biện pháp sinh học và giữ ruộng thoát nước tốt.',
  },
  {
    title: 'Chợ hoa đêm Tây Tựu mở thêm khung giờ cuối tuần',
    category: 'thong-bao-chung',
    scope: 'public',
    pinned: true,
    window: false,
    body: 'Nhân dịp cao điểm 20/11, chợ hoa đêm mở thêm khung giờ vào các đêm cuối tuần.\n\nKhách tham quan nên đi vào buổi tối, giữ gìn vệ sinh và xin phép chủ vườn trước khi chụp ảnh trong vườn.',
  },
  {
    title: 'Lịch cúp điện đã kết thúc tuần trước',
    category: 'lich-cup-dien-nuoc',
    scope: 'internal',
    pinned: false,
    window: true,
    expired: true,
    body: 'Lịch cúp điện đợt trước đã hoàn tất, điện đã được cấp lại bình thường.\n\nTin giữ lại để các hộ tham khảo lịch của đợt này.',
  },
] as const;
