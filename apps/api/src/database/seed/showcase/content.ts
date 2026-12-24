/**
 * Nội dung chữ của bộ trình diễn. Mọi người, tổ chức, địa chỉ và số điện thoại đều hư cấu; tài khoản dùng
 * đuôi `@demo.vbloom.example` nên không trùng thư điện tử có thật.
 */

export type BuyerKind = 'tiem-hoa' | 'nha-hang' | 'su-kien' | 'truong' | 'van-phong' | 'ca-nhan';

export interface BuyerSeed {
  key: string;
  name: string;
  organization: string | null;
  kind: BuyerKind;
  address: string;
  ward: string;
  district: string;
}

/** Ba tài khoản chính để đăng nhập trình diễn: khách mua, chủ nhà vườn và nhân viên vườn. */
export const SHOWCASE_BUYER: BuyerSeed = {
  key: 'khach',
  name: 'Nguyễn Thu Hà',
  organization: 'Tiệm hoa Nắng Sớm',
  kind: 'tiem-hoa',
  address: 'Số 18, ngõ 72, đường Cầu Giấy',
  ward: 'Quan Hoa',
  district: 'Cầu Giấy',
};

export const SHOWCASE_STAFF = [
  { key: 'nhanvien', name: 'Nguyễn Thị Mận', title: 'Phụ trách đóng gói' },
  { key: 'nhanvien2', name: 'Trần Văn Lực', title: 'Giao hàng buổi sáng' },
  { key: 'nhanvien3', name: 'Đỗ Thị Hòe', title: 'Chăm sóc khách tham quan' },
] as const;

const buyer = (
  key: string,
  name: string,
  organization: string | null,
  kind: BuyerKind,
  address: string,
  ward: string,
  district: string,
): BuyerSeed => ({ key, name, organization, kind, address, ward, district });

export const BUYERS: readonly BuyerSeed[] = [
  buyer(
    'minhanh',
    'Phạm Minh Anh',
    'Tiệm hoa Cành Lá',
    'tiem-hoa',
    'Số 5, ngõ 14, phố Vĩnh Phúc',
    'Vĩnh Phúc',
    'Ba Đình',
  ),
  buyer(
    'quoctuan',
    'Lê Quốc Tuấn',
    'Nhà hàng Bếp Sen',
    'nha-hang',
    'Số 40, phố Đội Cấn',
    'Đội Cấn',
    'Ba Đình',
  ),
  buyer(
    'thuylinh',
    'Trần Thùy Linh',
    'Sự kiện Mây Trắng',
    'su-kien',
    'Số 9, ngõ 121, phố Thái Hà',
    'Trung Liệt',
    'Đống Đa',
  ),
  buyer(
    'hoangnam',
    'Vũ Hoàng Nam',
    null,
    'ca-nhan',
    'Căn 1204, tòa A2, đường Phạm Hùng',
    'Mỹ Đình 1',
    'Nam Từ Liêm',
  ),
  buyer(
    'ngocbich',
    'Đỗ Ngọc Bích',
    'Tiệm hoa Góc Phố',
    'tiem-hoa',
    'Số 77, phố Lạc Trung',
    'Vĩnh Tuy',
    'Hai Bà Trưng',
  ),
  buyer(
    'vanhieu',
    'Bùi Văn Hiếu',
    'Khách sạn Hồ Xanh',
    'nha-hang',
    'Số 12, phố Quảng An',
    'Quảng An',
    'Tây Hồ',
  ),
  buyer(
    'thanhmai',
    'Hoàng Thanh Mai',
    null,
    'ca-nhan',
    'Số 31, ngõ 6, phố Trần Quốc Hoàn',
    'Dịch Vọng Hậu',
    'Cầu Giấy',
  ),
  buyer(
    'ductrong',
    'Ngô Đức Trọng',
    'Trường Tiểu học Nắng Mai',
    'truong',
    'Số 2, đường Nguyễn Xiển',
    'Đại Kim',
    'Hoàng Mai',
  ),
  buyer(
    'kimoanh',
    'Dương Kim Oanh',
    'Tiệm hoa Mùa Sau',
    'tiem-hoa',
    'Số 23, phố Văn Cao',
    'Liễu Giai',
    'Ba Đình',
  ),
  buyer(
    'tiendat',
    'Phan Tiến Đạt',
    'Văn phòng Bình Minh',
    'van-phong',
    'Tầng 6, số 88, phố Duy Tân',
    'Dịch Vọng Hậu',
    'Cầu Giấy',
  ),
  buyer(
    'hongnhung',
    'Đinh Hồng Nhung',
    null,
    'ca-nhan',
    'Số 14, ngách 8, ngõ 201, phố Khương Trung',
    'Khương Trung',
    'Thanh Xuân',
  ),
  buyer(
    'giahuy',
    'Trịnh Gia Huy',
    'Tiệc cưới Song Hỷ',
    'su-kien',
    'Số 156, đường Lê Văn Lương',
    'Nhân Chính',
    'Thanh Xuân',
  ),
  buyer(
    'lananh',
    'Tạ Lan Anh',
    'Tiệm hoa Hiên Nhà',
    'tiem-hoa',
    'Số 8, phố Hàng Than',
    'Nguyễn Trung Trực',
    'Ba Đình',
  ),
  buyer(
    'manhcuong',
    'Cao Mạnh Cường',
    null,
    'ca-nhan',
    'Số 65, đường Hồ Tùng Mậu',
    'Mai Dịch',
    'Cầu Giấy',
  ),
  buyer(
    'baochau',
    'Lý Bảo Châu',
    'Quán cà phê Ban Công',
    'nha-hang',
    'Số 19, phố Nguyễn Khuyến',
    'Văn Miếu',
    'Đống Đa',
  ),
  buyer(
    'dinhphong',
    'Mai Đình Phong',
    'Sự kiện Đèn Lồng',
    'su-kien',
    'Số 210, đường Giải Phóng',
    'Phương Liệt',
    'Thanh Xuân',
  ),
  buyer(
    'thuhien',
    'Lưu Thu Hiền',
    null,
    'ca-nhan',
    'Căn 705, tòa CT3, đường Xuân La',
    'Xuân La',
    'Tây Hồ',
  ),
  buyer(
    'xuanson',
    'Hà Xuân Sơn',
    'Cửa hàng hoa Đồng Nội',
    'tiem-hoa',
    'Số 101, đường Quang Trung',
    'Quang Trung',
    'Hà Đông',
  ),
  buyer(
    'phuongthao',
    'Nguyễn Phương Thảo',
    null,
    'ca-nhan',
    'Số 27, ngõ 45, phố Võng Thị',
    'Bưởi',
    'Tây Hồ',
  ),
  buyer(
    'anhtu',
    'Đào Anh Tú',
    'Trường Mầm non Cỏ Ba Lá',
    'truong',
    'Số 4, phố Đỗ Quang',
    'Trung Hòa',
    'Cầu Giấy',
  ),
  buyer(
    'bichngoc',
    'Võ Bích Ngọc',
    'Tiệm hoa Sương Mai',
    'tiem-hoa',
    'Số 52, phố Tôn Đức Thắng',
    'Hàng Bột',
    'Đống Đa',
  ),
  buyer(
    'hailong',
    'Quách Hải Long',
    null,
    'ca-nhan',
    'Số 9, ngõ 88, phố Ngọc Hà',
    'Ngọc Hà',
    'Ba Đình',
  ),
  buyer(
    'myduyen',
    'Đặng Mỹ Duyên',
    'Studio ảnh Lặng',
    'su-kien',
    'Số 33, phố Yên Phụ',
    'Yên Phụ',
    'Tây Hồ',
  ),
  buyer(
    'trunghieu',
    'Nguyễn Trung Hiếu',
    'Văn phòng Cây Tre',
    'van-phong',
    'Tầng 3, số 17, phố Láng Hạ',
    'Láng Hạ',
    'Đống Đa',
  ),
  buyer(
    'camtu',
    'Phùng Cẩm Tú',
    null,
    'ca-nhan',
    'Số 48, phố Kim Ngưu',
    'Thanh Nhàn',
    'Hai Bà Trưng',
  ),
  buyer(
    'vietanh',
    'Trần Việt Anh',
    'Nhà hàng Sân Trước',
    'nha-hang',
    'Số 70, đường Âu Cơ',
    'Nhật Tân',
    'Tây Hồ',
  ),
  buyer(
    'hoaithu',
    'Lê Hoài Thu',
    'Tiệm hoa Chớm Đông',
    'tiem-hoa',
    'Số 11, phố Phan Đình Phùng',
    'Quán Thánh',
    'Ba Đình',
  ),
  buyer(
    'ducanh',
    'Vũ Đức Anh',
    null,
    'ca-nhan',
    'Số 26, ngõ 190, đường Hoàng Mai',
    'Hoàng Văn Thụ',
    'Hoàng Mai',
  ),
  buyer(
    'tuyetnhi',
    'Hồ Tuyết Nhi',
    'Sự kiện Gió Mùa',
    'su-kien',
    'Số 5, phố Trung Kính',
    'Yên Hòa',
    'Cầu Giấy',
  ),
  buyer(
    'congminh',
    'Bạch Công Minh',
    'Trường THCS Suối Hoa',
    'truong',
    'Số 60, đường Tố Hữu',
    'Vạn Phúc',
    'Hà Đông',
  ),
  buyer(
    'quynhtrang',
    'Đoàn Quỳnh Trang',
    null,
    'ca-nhan',
    'Căn 1902, tòa B, phố Trần Duy Hưng',
    'Trung Hòa',
    'Cầu Giấy',
  ),
  buyer(
    'sonlam',
    'Nguyễn Sơn Lâm',
    'Tiệm hoa Bến Sông',
    'tiem-hoa',
    'Số 90, phố Ngọc Lâm',
    'Ngọc Lâm',
    'Long Biên',
  ),
  buyer(
    'hanhnguyen',
    'Trương Hạnh Nguyên',
    null,
    'ca-nhan',
    'Số 7, ngõ 34, phố Nguyên Hồng',
    'Láng Hạ',
    'Đống Đa',
  ),
  buyer(
    'phucloc',
    'Chu Phúc Lộc',
    'Nhà hàng Cơm Quê Nội',
    'nha-hang',
    'Số 128, đường Phạm Văn Đồng',
    'Cổ Nhuế 1',
    'Bắc Từ Liêm',
  ),
  buyer(
    'diemquynh',
    'Kiều Diễm Quỳnh',
    'Tiệm hoa Lối Nhỏ',
    'tiem-hoa',
    'Số 3, ngõ 25, phố Phan Kế Bính',
    'Cống Vị',
    'Ba Đình',
  ),
  buyer(
    'tuankiet',
    'Lê Tuấn Kiệt',
    null,
    'ca-nhan',
    'Số 82, phố Minh Khai',
    'Minh Khai',
    'Hai Bà Trưng',
  ),
  buyer(
    'thanhtam',
    'Phạm Thanh Tâm',
    'Văn phòng Mái Hiên',
    'van-phong',
    'Tầng 9, số 25, phố Lý Thường Kiệt',
    'Phan Chu Trinh',
    'Hoàn Kiếm',
  ),
  buyer(
    'nhatminh',
    'Đỗ Nhật Minh',
    'Sự kiện Vườn Chiều',
    'su-kien',
    'Số 44, đường Nguyễn Văn Huyên',
    'Quan Hoa',
    'Cầu Giấy',
  ),
  buyer(
    'khanhvy',
    'Trần Khánh Vy',
    null,
    'ca-nhan',
    'Số 16, phố Hoàng Cầu',
    'Ô Chợ Dừa',
    'Đống Đa',
  ),
  buyer(
    'thegiang',
    'Nguyễn Thế Giang',
    'Cửa hàng hoa Bốn Mùa',
    'tiem-hoa',
    'Số 205, đường Tây Sơn',
    'Quang Trung',
    'Đống Đa',
  ),
  buyer(
    'maihuong',
    'Lương Mai Hương',
    null,
    'ca-nhan',
    'Số 21, ngõ 59, phố Mễ Trì',
    'Mễ Trì',
    'Nam Từ Liêm',
  ),
  buyer(
    'duykhanh',
    'Hoàng Duy Khánh',
    'Khách sạn Lá Phong',
    'nha-hang',
    'Số 36, phố Hàng Bún',
    'Nguyễn Trung Trực',
    'Ba Đình',
  ),
  buyer(
    'ngoctram',
    'Bùi Ngọc Trâm',
    'Tiệm hoa Tháng Tư',
    'tiem-hoa',
    'Số 58, phố Bà Triệu',
    'Hàng Bài',
    'Hoàn Kiếm',
  ),
  buyer(
    'quanghuy',
    'Vương Quang Huy',
    null,
    'ca-nhan',
    'Số 13, đường Cầu Diễn',
    'Phúc Diễn',
    'Bắc Từ Liêm',
  ),
  buyer(
    'thuytien',
    'Đàm Thủy Tiên',
    'Sự kiện Trăng Non',
    'su-kien',
    'Số 71, phố Vũ Trọng Phụng',
    'Thanh Xuân Trung',
    'Thanh Xuân',
  ),
];

/** Tài khoản để màn Tài khoản và Phân quyền có đủ trạng thái: tạm khóa, chưa xác minh thư. */
export const EDGE_ACCOUNTS = [
  { key: 'chuaxacminh1', name: 'Lại Thị Ngân', unverified: true, suspend: null },
  { key: 'chuaxacminh2', name: 'Tống Văn Khải', unverified: true, suspend: null },
  {
    key: 'tamkhoa1',
    name: 'Nghiêm Đình Toàn',
    unverified: false,
    suspend: 'Đặt nhiều đơn thu hộ rồi không nhận hàng, đã gọi nhắc ba lần.',
  },
  {
    key: 'tamkhoa2',
    name: 'Khuất Thị Sen',
    unverified: false,
    suspend: 'Dùng lời lẽ xúc phạm nhà vườn trong tin nhắn.',
  },
  {
    key: 'tamkhoa3',
    name: 'Ông Gia Bảo',
    unverified: false,
    suspend: 'Gửi cùng một yêu cầu báo giá cho nhiều vườn nhưng không phản hồi.',
  },
] as const;

export const EXTRA_OPERATORS = [
  { key: 'shipper2', name: 'Lưu Văn Quyết · Xe lạnh', role: 'shipper', suspend: null },
  { key: 'shipper3', name: 'Trần Đình Khoa · Xe máy', role: 'shipper', suspend: null },
  {
    key: 'shipper4',
    name: 'Nguyễn Hữu Thắng · Xe tải',
    role: 'shipper',
    suspend: 'Đã nghỉ giao hàng từ tháng 11.',
  },
  { key: 'coordinator2', name: 'Hoàng Thị Yến · Điều phối', role: 'coordinator', suspend: null },
  { key: 'moderator2', name: 'Phan Văn Tài · Kiểm duyệt', role: 'moderator', suspend: null },
] as const;

export interface FarmSeed {
  key: string;
  name: string;
  owner: string;
  /** Chỉ số trong CATEGORY_NAMES; loại đầu là loại hoa chính. */
  categories: readonly number[];
  address: string;
  lat: number;
  lng: number;
  foundedYear: number;
  generations: number;
  story: string;
  visitFee: string;
}

/** Vườn chính của bộ trình diễn đứng đầu; các vườn sau làm đầy danh bạ, bản đồ và bảng xếp hạng. */
export const NEW_FARMS: readonly FarmSeed[] = [
  {
    key: 'nhavuon',
    name: 'Vườn Hoa Nhà Phúc',
    owner: 'Nguyễn Văn Phúc',
    categories: [0, 1, 3, 5, 7],
    address: 'Số 7, ngõ 23, Xóm Bãi, phường Tây Tựu, Hà Nội',
    lat: 21.0688,
    lng: 105.7262,
    foundedYear: 1996,
    generations: 2,
    story:
      'Nhà tôi trồng xen nhiều loại chứ không theo một giống: cúc giữ tiền công quanh năm, hồng và đồng tiền chạy theo ngày lễ, họa mi chỉ có vài tuần đầu đông. Vợ tôi giữ sổ xuống giống, con trai lo đóng thùng và đi giao. Khách đặt loại nào tôi dẫn ra đúng luống đó để xem trước khi chốt.',
    visitFee: 'Vào vườn miễn phí; chụp ảnh nhóm và tự cắt hoa đặt vé trước',
  },
  {
    key: 'hongleo',
    name: 'Hồng Leo Nhà Quân',
    owner: 'Phạm Anh Quân',
    categories: [1],
    address: 'Số 15, ngõ 40, Xóm Mới, phường Tây Tựu, Hà Nội',
    lat: 21.0736,
    lng: 105.7331,
    foundedYear: 2014,
    generations: 1,
    story:
      'Tôi bỏ việc văn phòng về trồng hồng năm hai mươi tám tuổi. Ba vụ đầu gần như mất trắng vì nấm, từ đó tôi ghi nhật ký từng luống. Bây giờ vườn có hơn mười giống, cắt cành và bán cả chậu cho người mới chơi.',
    visitFee: 'Miễn phí, mở cổng đến 17 giờ',
  },
  {
    key: 'cattuongdung',
    name: 'Cát Tường Nhà Dung',
    owner: 'Lê Thị Dung',
    categories: [5, 8],
    address: 'Ngõ 11, Xóm Đồng, phường Tây Tựu, Hà Nội',
    lat: 21.0702,
    lng: 105.7239,
    foundedYear: 2009,
    generations: 1,
    story:
      'Cát tường mọc chậm, mỗi lứa gần bốn tháng mới được cắt nên nhà tôi trồng gối nhau ba khu. Violet trồng thêm cho kín mùa lạnh. Tiệm hoa quen thường lấy theo thùng mỗi thứ Ba và thứ Sáu.',
    visitFee: 'Miễn phí, xin gọi trước khi đến',
  },
  {
    key: 'chauhoabachoa',
    name: 'Chậu Hoa Bác Hòa',
    owner: 'Đỗ Văn Hòa',
    categories: [0, 10],
    address: 'Số 3, ngõ 52, Xóm Giữa, phường Tây Tựu, Hà Nội',
    lat: 21.0719,
    lng: 105.7288,
    foundedYear: 1991,
    generations: 3,
    story:
      'Vườn chuyên hoa chậu cho sân nhà, cổng trường và quán ăn. Tôi vào bầu từ tháng sáu để kịp Tết, mỗi chậu xoay hai lần một tuần cho tán tròn. Chậu hỏng trong tuần đầu cứ mang lại, tôi đổi chậu khác.',
    visitFee: 'Miễn phí',
  },
];

export const PENDING_FARMS = [
  {
    key: 'hoso1',
    name: 'Vườn Cúc Anh Tiệp',
    owner: 'Nguyễn Huy Tiệp',
    category: 0,
    address: 'Ngõ 36, Xóm Bãi, phường Tây Tựu, Hà Nội',
    note: 'Trồng cúc chùm và cúc đại đóa trên hai sào ruộng, muốn bán trực tiếp cho tiệm hoa.',
  },
  {
    key: 'hoso2',
    name: 'Loa Kèn Cô Ngát',
    owner: 'Trần Thị Ngát',
    category: 9,
    address: 'Số 21, ngõ 8, Xóm Mới, phường Tây Tựu, Hà Nội',
    note: 'Mỗi năm một vụ loa kèn tháng Tư, còn lại trồng violet.',
  },
  {
    key: 'hoso3',
    name: 'Đồng Tiền Nhà Vân',
    owner: 'Hoàng Thị Vân',
    category: 3,
    address: 'Ngõ 17, Xóm Đồng, phường Tây Tựu, Hà Nội',
    note: 'Nhà lưới 600 m², cắt đồng tiền quanh năm.',
  },
  {
    key: 'hoso4',
    name: 'Lay Ơn Nhà Thắng',
    owner: 'Vũ Văn Thắng',
    category: 6,
    address: 'Số 10, ngõ 44, Xóm Giữa, phường Tây Tựu, Hà Nội',
    note: 'Chuyên lay ơn vụ Tết, giao theo bó mười cành.',
  },
] as const;

export const REJECTED_FARMS = [
  {
    key: 'hoso5',
    name: 'Kho Hoa Nhập Minh Quang',
    owner: 'Bùi Minh Quang',
    category: 10,
    address: 'Đường Tây Tựu, Hà Nội',
    note: 'Bán hoa nhập và hoa trong nước.',
    reason: 'Hồ sơ là cửa hàng bán lại hoa nhập, chưa có diện tích trồng tại Tây Tựu.',
  },
  {
    key: 'hoso6',
    name: 'Vườn Hồng Cổng Làng',
    owner: 'Phí Thị Lụa',
    category: 1,
    address: 'Ngõ 2, Xóm Mới, phường Tây Tựu, Hà Nội',
    note: 'Trồng hồng cắt cành.',
    reason:
      'Ảnh minh chứng bị mờ và không thấy khu trồng. Hãy chụp lại luống hoa cùng cổng vườn rồi nộp lại.',
  },
] as const;

/** Yêu cầu sửa thông tin vườn đã duyệt, đủ ba kết quả. */
export const CHANGE_REQUESTS = [
  {
    decision: 'pending',
    patch: { address: 'Số 7B, ngõ 23, Xóm Bãi, phường Tây Tựu, Hà Nội' },
    reason: '',
  },
  {
    decision: 'pending',
    patch: {
      bankCode: 'BIDV',
      bankAccountNumber: '0000000021',
      bankAccountHolder: 'TAI KHOAN MINH HOA',
    },
    reason: '',
  },
  { decision: 'pending', patch: { name: 'Hồng Leo và Hồng Chậu Nhà Quân' }, reason: '' },
  {
    decision: 'approved',
    patch: {
      bankCode: 'TCB',
      bankAccountNumber: '0000000035',
      bankAccountHolder: 'TAI KHOAN MINH HOA',
    },
    reason: '',
  },
  {
    decision: 'approved',
    patch: { address: 'Số 3, ngõ 52, Xóm Giữa, phường Tây Tựu, Hà Nội' },
    reason: '',
  },
  {
    decision: 'rejected',
    patch: { name: 'Vườn Hoa Số Một Tây Tựu' },
    reason: 'Tên mới dễ hiểu là đơn vị đứng đầu làng. Hãy giữ tên cũ hoặc chọn tên khác.',
  },
  {
    decision: 'rejected',
    patch: { bankCode: 'VCB', bankAccountNumber: '0000000099', bankAccountHolder: 'NGUOI KHAC' },
    reason: 'Tên chủ tài khoản không trùng chủ vườn trên hồ sơ.',
  },
] as const;

// ---------- Yêu cầu báo giá và đơn sỉ ----------

const OCCASIONS: Record<BuyerKind, readonly string[]> = {
  'tiem-hoa': [
    'lấy hàng đầu tuần',
    'cho cửa hàng cuối tuần',
    'bó sẵn bán trong ngày',
    'bổ sung kho lạnh',
    'làm kệ khai trương',
  ],
  'nha-hang': ['trang trí sảnh', 'cắm bàn tiệc', 'thay hoa quầy lễ tân', 'bày phòng ăn riêng'],
  'su-kien': ['dựng cổng cưới', 'trang trí sân khấu', 'làm tiểu cảnh chụp ảnh', 'kết bàn gallery'],
  truong: ['lễ tổng kết', 'ngày hội trường', 'trang trí hội trường', 'góc vườn lớp học'],
  'van-phong': ['đại hội cuối năm', 'phòng họp tháng này', 'tặng khách hàng'],
  'ca-nhan': ['đám cưới gia đình', 'mừng thọ ông bà', 'ngày giỗ', 'tân gia'],
};

const HOLIDAYS: Readonly<Record<number, string>> = {
  1: 'bán Tết',
  2: 'dịp Tết',
  3: 'dịp 8/3',
  5: 'lễ tổng kết',
  10: 'dịp 20/10',
  11: 'dịp 20/11',
  12: 'cuối năm',
};

export function requestTitle(
  category: string,
  kind: BuyerKind,
  month: number,
  pick: (n: number) => number,
) {
  const holiday = HOLIDAYS[month];
  const occasions = OCCASIONS[kind];
  const occasion = holiday && pick(3) === 0 ? holiday : occasions[pick(occasions.length)]!;
  return `${category} ${occasion}`;
}

export const SPECIFICATIONS = [
  'Cành dài 60–70 cm, thẳng, bó 20 cành. Giữ gốc ẩm khi giao.',
  'Chọn nụ vừa hé, độ nở đều trong cùng bó. Bỏ lá ở nửa dưới cành.',
  'Đóng thùng giấy có lỗ thoáng, tối đa ba lớp. Ghi màu ngoài thùng.',
  'Hoa mới cắt trong ngày, không dập cánh. Chia bó 10 cành để dễ chia bàn.',
  'Ưu tiên cành cứng, cao đều nhau. Màu nhạt chiếm khoảng hai phần ba.',
  'Bọc đầu hoa bằng giấy, xếp đứng trong xô nước khi vận chuyển.',
] as const;

export const BID_NOTES = [
  'Vườn cắt sáng sớm và giao trong buổi, có thể gửi ảnh luống trước.',
  'Giá đã gồm công bó và giấy gói. Lấy đủ số lượng vườn tặng thêm một bó dự phòng.',
  'Lứa này nở đều, nếu cần giao sớm hơn một ngày vườn vẫn đáp ứng được.',
  'Vườn có xe giao trong nội thành, đi chuyến 5 giờ sáng.',
  null,
  null,
] as const;

export const PROGRESS_NOTES = [
  'Đã chọn xong luống cắt, độ nở đạt khoảng bảy phần.',
  'Cắt được nửa số lượng, đang để hoa nghỉ trong nước sạch.',
  'Phân loại xong theo chiều dài cành, sáng mai bó.',
  'Trời mưa nên lùi giờ cắt sang đầu giờ chiều, vẫn kịp chuyến giao.',
  'Bó xong, xếp thùng và dán tem lô.',
] as const;

export const DECLINE_REASONS = [
  'Lứa hoa của vườn chưa kịp nở vào ngày cần giao.',
  'Tuần này vườn đã nhận đủ đơn.',
  'Quy cách cành dài hơn loại vườn đang có.',
] as const;

export const CANCEL_REASONS = [
  'Khách của tôi dời ngày tổ chức sang tháng sau.',
  'Đã mua đủ hoa ở nơi khác gần địa điểm hơn.',
  'Đổi ý sang hoa chậu nên không cần hoa cắt cành.',
  'Nhập nhầm số lượng, tôi sẽ gửi lại yêu cầu mới.',
] as const;

export const ADMIN_CANCEL_REASONS = [
  'Mưa đá làm dập luống hoa đã chọn, vườn và khách cùng đồng ý hủy.',
  'Nhà vườn báo không đủ người cắt, khách không muốn đổi vườn.',
] as const;

export const COMPLAINTS = [
  {
    content: 'Xe hẹn 8 giờ mà 10 giờ chưa thấy tới, gọi điện không ai nghe.',
    reply: 'Xe bị hỏng lốp giữa đường. Điều phối đã đổi xe khác và hoa tới lúc 10 giờ 40.',
  },
  {
    content: 'Ứng dụng báo đang giao từ sáng nhưng chưa có ai liên hệ.',
    reply:
      'Đã liên hệ nhà vườn. Chuyến giao xếp sau một điểm khác, vườn sẽ gọi trước khi tới 15 phút.',
  },
  {
    content: 'Nhờ xác nhận giúp xe đi đường nào để tôi cho người ra đón.',
    reply: 'Xe đi theo đường Cầu Giấy, số của người giao đã gửi trong tin nhắn đơn hàng.',
  },
  {
    content: 'Hoa giao một nửa rồi, phần còn lại hẹn chiều mà chưa thấy.',
    reply: 'Nhà vườn đang cắt bù phần thiếu và sẽ giao trong khung 14 đến 17 giờ.',
  },
] as const;

export const REALLOCATION_REASONS = [
  'Lứa hoa của vườn nở chậm hơn dự kiến, cần vườn khác nhận bớt để kịp ngày giao.',
  'Vườn thiếu người cắt trong hai ngày tới.',
  'Khách muốn nhận sớm hơn, chia bớt để hai vườn cùng cắt.',
] as const;

// ---------- Khiếu nại ----------

export const DISPUTE_CASES = [
  {
    reason: 'damaged_in_transit',
    description: 'Hai thùng dưới bị ép, khoảng một phần tư số bông dập cánh.',
    reply: 'Vườn đã xếp hai lớp theo đúng quy cách, ảnh chụp lúc lên xe còn nguyên.',
  },
  {
    reason: 'wilted_or_poor_quality',
    description: 'Hoa mở thùng ra đã rũ đầu, ngâm nước ba giờ không hồi.',
    reply: 'Hoa cắt lúc 5 giờ sáng cùng ngày, vườn gửi ảnh thùng nước và giờ cắt.',
  },
  {
    reason: 'wrong_variety_or_spec',
    description: 'Đặt cành dài 60 cm nhưng nhận nhiều cành ngắn khoảng 45 cm.',
    reply: 'Lô này có hai cỡ cành, vườn đã ghi trên phiếu kèm thùng.',
  },
  {
    reason: 'short_quantity',
    description: 'Đếm lại thiếu bốn bó so với số ghi trên đơn.',
    reply: 'Vườn đếm đủ khi bàn giao, có ảnh từng bó trước khi đóng thùng.',
  },
  {
    reason: 'never_arrived',
    description: 'Đơn báo đã giao nhưng quầy lễ tân không nhận được thùng hoa nào.',
    reply: 'Người giao đã để hoa ở quầy bảo vệ, vườn gửi ảnh bàn giao kèm theo.',
  },
] as const;

export const VERDICT_NOTES = {
  full_refund:
    'Ảnh hai bên cho thấy phần lớn hoa không dùng được. Hoàn toàn bộ tiền phần hàng này.',
  partial_refund: 'Mức hư hại khoảng một phần tư, hai bên đồng ý hoàn một phần.',
  replacement: 'Nhà vườn còn lứa cùng loại, giao bù trong 48 giờ.',
  rejected: 'Ảnh lúc bàn giao cho thấy hoa nguyên vẹn và đủ số lượng, không có cơ sở hoàn tiền.',
} as const;

// ---------- Đánh giá ----------

/** Ghép câu theo mức sao: mỗi đánh giá lấy một câu ở từng nhóm nên ít bị lặp nguyên văn. */
export const REVIEW_PARTS: Readonly<
  Record<
    'wholesale' | 'retail' | 'tour',
    Readonly<Record<1 | 2 | 3 | 4 | 5, readonly (readonly string[])[]>>
  >
> = {
  wholesale: {
    5: [
      [
        'Hoa đều cỡ, mở thùng ra không phải bỏ cành nào.',
        'Nhận đủ số bó, cành thẳng và gốc còn ẩm.',
        'Lần thứ ba đặt vườn này, lần nào cũng đúng như ảnh gửi trước.',
        'Độ nở vừa tầm, để kho lạnh hai hôm vẫn đẹp.',
        'Hoa cứng cành, cắm hội trường cả ngày không rũ.',
        'Lấy cho ba tiệm, tiệm nào cũng báo hoa đều.',
        'Bông mở đúng ngày cưới như đã hẹn với vườn.',
        'Cành dài hơn yêu cầu, thợ cắm rất thích.',
        'Đơn gấp trong hai ngày mà vườn vẫn chọn kỹ.',
        'Tỷ lệ hỏng gần như không có, tôi đếm được hai cành trong năm trăm.',
        'Ảnh gửi trước và hoa nhận được giống nhau.',
      ],
      [
        'Xe tới sớm mười phút nên tôi kịp chia hàng.',
        'Người giao gọi trước, đỡ phải chờ.',
        'Thùng ghi rõ màu và số bó, nhân viên mới cũng kiểm được.',
        'Vườn trả lời tin nhắn nhanh, đổi giờ giao cũng thoải mái.',
        'Xe lạnh nên trời nắng hoa vẫn mát.',
        'Quét mã thấy đủ ngày xuống giống và ngày cắt.',
        '',
      ],
      [
        'Tháng sau tôi đặt tiếp.',
        'Khách của tôi khen màu hoa.',
        'Sẽ giới thiệu cho mấy tiệm quen.',
        '',
        '',
      ],
    ],
    4: [
      [
        'Hoa đẹp, chỉ có vài cành ngắn hơn quy cách.',
        'Chất lượng ổn, đóng gói gọn.',
        'Màu lên chuẩn, có hai bó nở hơi quá.',
        'Đúng loại, đủ số, lá dưới gốc cần tỉa thêm.',
        'Hoa tốt so với giá, vài thùng xếp hơi chặt.',
        'Cành thẳng, nụ hơi non nên tôi phải chờ thêm một ngày.',
      ],
      [
        'Giao chậm khoảng nửa tiếng nhưng có báo trước.',
        'Nếu ghi thêm giờ cắt lên thùng thì tốt hơn.',
        'Vườn bù thêm một bó cho phần cành ngắn.',
        '',
      ],
    ],
    3: [
      [
        'Hoa dùng được nhưng độ nở không đều giữa các thùng.',
        'Số lượng đủ, cành hơi mảnh so với lần trước.',
      ],
      ['Tôi phải phân loại lại mất gần một buổi.', 'Mong vườn chọn kỹ hơn cho đơn lớn.', ''],
    ],
    2: [
      ['Nhiều cành gãy ngọn, tôi loại khoảng một phần năm.', 'Giao muộn làm lỡ giờ dựng bàn tiệc.'],
      ['Nhà vườn có xin lỗi nhưng cách xử lý còn chậm.', ''],
    ],
    1: [
      [
        'Hoa dập nhiều, không dùng được cho tiệc.',
        'Hẹn một giờ, tới một giờ khác, gọi không nghe máy.',
      ],
      ['Tôi phải mua bù ở chợ trong đêm.', ''],
    ],
  },
  retail: {
    5: [
      [
        'Hoa tươi, gói giấy mộc rất hợp ý.',
        'Nhận hoa còn đọng nước, lá xanh.',
        'Mua tặng mẹ, mẹ thích lắm.',
        'Bó to hơn tôi nghĩ, cắm được hai lọ.',
        'Chậu khỏe, nụ còn nhiều.',
        'Màu ngoài đẹp hơn ảnh.',
        'Đặt buổi tối, trưa hôm sau đã có hoa.',
        'Cành chắc, gốc cắt vát sẵn, chỉ việc cắm.',
        'Mua lần thứ hai, vẫn tươi như lần đầu.',
        'Hoa thơm nhẹ, để phòng khách rất vừa.',
        'Bạn tôi nhận quà gọi lại khen ngay.',
        'Nụ đều, nở dần chứ không bung cùng lúc.',
      ],
      [
        'Cắm sang ngày thứ sáu vẫn tươi.',
        'Người giao cẩn thận, gọi trước khi tới.',
        'Có tờ hướng dẫn chăm hoa kẹp trong bó.',
        'Quét mã xem được ngày cắt nên yên tâm.',
        'Gốc bọc bông ẩm, đi xa không bị héo.',
        'Vườn nhắn hỏi lại sau hai hôm, rất chu đáo.',
        '',
      ],
      ['Sẽ mua lại.', 'Tuần sau đặt thêm cho bàn làm việc.', '', ''],
    ],
    4: [
      [
        'Hoa đẹp nhưng giấy gói bị ướt một góc.',
        'Hài lòng, có một bông nở sớm hơn các bông khác.',
        'Chậu đẹp, đất hơi khô lúc nhận.',
        'Bó đẹp, thiếu tờ hướng dẫn chăm hoa.',
        'Màu hơi nhạt hơn ảnh nhưng vẫn xinh.',
        'Hoa bền, cành dài ngắn chưa thật đều.',
      ],
      ['Giao trong khung giờ đã chọn.', 'Tưới một hôm là tươi lại.', ''],
    ],
    3: [
      ['Hoa ổn, nhỏ hơn hình một chút.', 'Bó có vài lá héo phải tỉa bớt.'],
      ['Giá này thì tạm được.', 'Mong gói kỹ hơn khi trời nắng.', ''],
    ],
    2: [
      ['Hoa đến đã nở hết, chỉ để được hai ngày.', 'Giao khác màu tôi chọn mà không hỏi trước.'],
      ['Có nhắn vườn nhưng hôm sau mới được trả lời.', ''],
    ],
    1: [['Hoa héo lúc nhận, không tặng được nữa.', 'Chậu vỡ một góc, đất đổ ra thùng.'], ['']],
  },
  tour: {
    5: [
      [
        'Đi cùng hai con, các bé được tự chọn cành và nghe kể về cây hoa.',
        'Buổi sáng sương còn trên luống, chụp ảnh rất đẹp.',
        'Chủ vườn nói chuyện dễ mến, hỏi gì cũng chỉ tận nơi.',
        'Nhóm sáu người được chia hai lượt nên không phải chờ.',
        'Lần đầu biết cách cắt gốc và ngâm hoa cho bền.',
        'Đi buổi chiều nắng dịu, luống hoa rất rộng.',
        'Được tự bó một bó mang về, có người chỉ từng bước.',
        'Bố mẹ tôi lớn tuổi mà đi lại vẫn dễ.',
        'Đặt vé trên web, tới nơi quét mã là vào.',
        'Vườn cho xem cả nhà lưới ươm cây con.',
        'Chụp được bộ ảnh kỷ yếu ưng ý.',
      ],
      [
        'Bó hoa mang về cắm được gần một tuần.',
        'Có chỗ để xe và ghế ngồi nghỉ.',
        'Đường vào có biển chỉ, không bị lạc.',
        '',
      ],
      ['Mùa sau sẽ quay lại.', 'Đáng tiền vé.', ''],
    ],
    4: [
      [
        'Vườn đẹp, lối đi hơi trơn sau mưa.',
        'Buổi trải nghiệm vui, giá như dài thêm nửa tiếng.',
        'Hướng dẫn kỹ, hôm đó hơi đông.',
        'Hoa nhiều, chỗ rửa tay hơi xa.',
        'Các cô chú nhiệt tình, nắng trưa hơi gắt.',
      ],
      ['Nên mang giày đế bằng.', ''],
    ],
    3: [
      [
        'Hoa hôm đó đã cắt gần hết nên ít góc chụp.',
        'Nội dung ổn nhưng bắt đầu trễ hai mươi phút.',
      ],
      ['Nếu báo trước lịch cắt thì tốt hơn.', ''],
    ],
    2: [
      ['Đoàn quá đông, không nghe được phần hướng dẫn.'],
      ['Nên giới hạn số người mỗi buổi.', ''],
    ],
    1: [['Đến nơi phải chờ gần một tiếng mới có người đón.'], ['']],
  },
};

export const REVIEW_REPLIES: Readonly<Record<'good' | 'bad', readonly string[]>> = {
  good: [
    'Cảm ơn bạn đã tin vườn. Lứa sau nở vào cuối tháng, vườn sẽ báo sớm.',
    'Nhà vườn cảm ơn bạn. Cắt chéo gốc và thay nước mỗi ngày hoa sẽ còn lâu hơn nữa.',
    'Vui vì hoa đến tay bạn còn tươi. Hẹn gặp bạn ở đơn sau.',
    'Cảm ơn bạn, vườn đã chuyển lời khen tới anh em đóng gói.',
    'Đọc được mấy dòng này cả nhà vui cả buổi. Cảm ơn bạn nhiều.',
    'Cảm ơn bạn. Lần tới muốn màu nào cứ nhắn trước, vườn để dành.',
  ],
  bad: [
    'Vườn xin lỗi vì trải nghiệm chưa tốt. Từ tuần này vườn kiểm lại độ nở trước khi đóng thùng.',
    'Cảm ơn bạn đã góp ý thẳng. Vườn đã đổi loại thùng cứng hơn cho đơn đi xa.',
    'Vườn nhận lỗi giao muộn và đã xếp lại giờ xe. Mong bạn cho vườn cơ hội khác.',
    'Cảm ơn bạn đã báo. Vườn đã nhắc lại khâu phân loại và gửi bạn bó bù trong tuần.',
  ],
};

export const HIDDEN_REVIEW_REASONS = [
  'Đánh giá chứa số điện thoại cá nhân của người giao hàng.',
  'Nội dung quảng cáo cho cửa hàng khác.',
  'Lời lẽ xúc phạm chủ vườn.',
] as const;

export const HIDDEN_REVIEW_COMMENTS = [
  'Hoa bình thường, ai cần rẻ hơn thì gọi cho tôi nhé.',
  'Nói chuyện với chủ vườn mà bực cả mình, lần sau đừng hòng tôi quay lại.',
  'Gọi thẳng cho anh giao hàng là được giảm giá, khỏi đặt trên này.',
] as const;

// ---------- Hội thoại ----------

/** `b` là khách mua, `f` là nhà vườn, `c` là điều phối viên (chỉ trong khiếu nại). */
export type Line = readonly ['b' | 'f' | 'c', string];

export const CONVERSATIONS: Readonly<
  Record<
    'farm_inquiry' | 'rfq_thread' | 'order_thread' | 'dispute_thread',
    readonly (readonly Line[])[]
  >
> = {
  farm_inquiry: [
    [
      ['b', 'Vườn mình cuối tuần này có mở cho khách vào xem không ạ?'],
      ['f', 'Có bạn nhé, thứ Bảy từ 7 giờ. Nếu đi trên năm người thì báo trước giúp vườn.'],
      ['b', 'Nhóm mình ba người thôi. Có chỗ gửi xe máy không ạ?'],
      ['f', 'Có sân ngay cổng, gửi miễn phí.'],
    ],
    [
      ['b', 'Cho mình hỏi lứa tới khi nào cắt được?'],
      ['f', 'Khoảng mười ngày nữa. Vườn đang tỉa nụ phụ.'],
      ['b', 'Vậy mình đặt giữ trước 300 cành được không?'],
      ['f', 'Được, bạn gửi yêu cầu báo giá để vườn giữ chỗ trên hệ thống nhé.'],
    ],
    [
      ['b', 'Hoa cắt về để được mấy hôm vậy vườn?'],
      ['f', 'Thay nước mỗi ngày và cắt lại gốc thì khoảng sáu, bảy hôm.'],
      ['b', 'Cảm ơn vườn nhiều.'],
    ],
    [
      ['b', 'Mình muốn mua chậu để bàn làm việc, loại nào dễ chăm ạ?'],
      ['f', 'Bạn chọn chậu nhỏ, đặt gần cửa sổ, hai ngày tưới một lần là được.'],
    ],
  ],
  rfq_thread: [
    [
      ['b', 'Nếu lấy hết trong một chuyến thì giá có bớt thêm không vườn?'],
      ['f', 'Đi một chuyến vườn bớt được tiền xe, để vườn tính lại rồi gửi đề nghị mới.'],
      ['b', 'Vâng, mình chốt trong ngày mai.'],
    ],
    [
      ['f', 'Vườn có thể giao sớm hơn một ngày nếu bạn cần dựng cổng từ tối hôm trước.'],
      ['b', 'Tốt quá, cho mình giao lúc 5 giờ sáng được không?'],
      ['f', 'Được bạn nhé.'],
    ],
    [
      ['b', 'Màu nhạt chiếm khoảng bao nhiêu phần trong lứa này ạ?'],
      ['f', 'Khoảng hai phần ba. Vườn gửi ảnh luống chụp sáng nay.'],
      ['b', 'Đúng tông mình cần rồi.'],
    ],
  ],
  order_thread: [
    [
      ['f', 'Hoa đã bó xong, sáng mai 5 giờ xe chạy.'],
      ['b', 'Bên mình có người nhận từ 5 rưỡi. Gọi số trên đơn giúp nhé.'],
      ['f', 'Vâng, người giao sẽ gọi trước mười phút.'],
      ['b', 'Đã nhận đủ, hoa đẹp lắm. Cảm ơn vườn.'],
    ],
    [
      ['b', 'Cho mình đổi địa chỉ sang cổng sau được không ạ?'],
      ['f', 'Được, vườn đã dặn người giao.'],
      ['b', 'Cảm ơn vườn.'],
    ],
    [
      ['f', 'Đường ngập nên xe tới chậm khoảng nửa tiếng, bạn thông cảm giúp vườn.'],
      ['b', 'Không sao, vườn đi cẩn thận nhé.'],
    ],
  ],
  dispute_thread: [
    [
      ['b', 'Mình đã gửi ảnh thùng hoa lúc mở, nhờ mọi người xem giúp.'],
      ['f', 'Vườn cũng gửi ảnh lúc xếp lên xe. Có thể thùng bị ép trên đường.'],
      ['c', 'Ban quản lý đã nhận ảnh của cả hai bên, sẽ trả lời trước 17 giờ hôm nay.'],
      ['b', 'Vâng, cảm ơn ban quản lý.'],
    ],
    [
      ['c', 'Nhà vườn cho biết giờ cắt và người đóng thùng của lô này nhé.'],
      ['f', 'Cắt lúc 5 giờ, đóng thùng 6 giờ 30, có ghi trong nhật ký lô.'],
      ['b', 'Mình nhận lúc 9 giờ thì hoa đã rũ rồi ạ.'],
    ],
  ],
};

// ---------- Tham quan ----------

export interface TourSeed {
  /** Vị trí trong NEW_FARMS, hoặc slug của vườn demo cũ. */
  farm: number | string;
  title: string;
  type: 'photo_pass' | 'self_cut' | 'workshop' | 'group_tour';
  description: string;
  durationMinutes: number;
  price: string;
  groupMin?: number;
  groupBps?: number;
  photos: readonly string[];
  paused?: boolean;
}

export const TOURS: readonly TourSeed[] = [
  {
    farm: 0,
    title: 'Một buổi sáng cắt hoa ở nhà Phúc',
    type: 'self_cut',
    description:
      'Theo chủ vườn ra luống lúc sương còn đọng, tự chọn và cắt 15 cành trong ba loại hoa đang mùa. Vườn chuẩn bị kéo, găng tay và giấy gói; bó hoa mang về là của bạn.',
    durationMinutes: 120,
    price: '150000',
    groupMin: 4,
    groupBps: 1000,
    photos: ['tour-dawn-cut-activity', 'tour-kraft-activity', 'cuc-garden'],
  },
  {
    farm: 0,
    title: 'Lớp gói hoa bằng giấy mộc',
    type: 'workshop',
    description:
      'Học tỉa lá, dựng dáng bó tròn và gói bằng giấy kraft. Mỗi người hoàn thành một bó mang về, có trà và ghế ngồi trong nhà lưới. Phù hợp người mới, từ 10 tuổi.',
    durationMinutes: 150,
    price: '220000',
    groupMin: 5,
    groupBps: 1500,
    photos: ['tour-kraft-cover', 'tour-kraft-activity', 'tour-arrange-activity'],
  },
  {
    farm: 0,
    title: 'Chụp ảnh giữa vườn cúc họa mi',
    type: 'photo_pass',
    description:
      'Vé vào khu họa mi trong những tuần hoa trắng nhất. Có lối đi riêng để không giẫm luống, góc nghỉ và chỗ thay đồ. Thời gian một tiếng rưỡi mỗi lượt.',
    durationMinutes: 90,
    price: '70000',
    photos: ['tour-photo-cover', 'tour-photo-activity', 'hoa-mi-garden'],
  },
  {
    farm: 1,
    title: 'Đi vườn hồng leo cùng người trồng',
    type: 'group_tour',
    description:
      'Đi qua khu giống, khu cắt cành và khu ghép chậu, nghe cách phân biệt mười giống hồng bằng lá và gai. Dành cho nhóm bạn, lớp học và câu lạc bộ cây cảnh.',
    durationMinutes: 120,
    price: '90000',
    groupMin: 8,
    groupBps: 1500,
    photos: ['tour-group-cover', 'hong-garden', 'tour-group-activity'],
  },
  {
    farm: 'dong-tien-nha-sau',
    title: 'Chiều thứ Bảy học bó đồng tiền',
    type: 'workshop',
    description:
      'Lớp nhỏ tối đa tám người, học cách cầm cành cho khỏi gãy cổ và phối bốn màu đồng tiền trong một bó. Nhà vườn chuẩn bị đủ hoa, dây và giấy gói.',
    durationMinutes: 120,
    price: '150000',
    photos: ['tour-arrange-cover', 'dong-tien-garden', 'tour-arrange-activity'],
  },
  {
    farm: 'loa-ken-nha-thanh',
    title: 'Mùa loa kèn tháng Tư',
    type: 'photo_pass',
    description:
      'Vé chụp ảnh trong ruộng loa kèn, chỉ mở khoảng ba tuần mỗi năm khi hoa trắng nở rộ. Ngoài mùa, vườn tạm dừng nhận khách.',
    durationMinutes: 90,
    price: '80000',
    photos: ['loa-ken-garden', 'loa-ken-lifestyle'],
    paused: true,
  },
];

export const TOUR_CANCEL_REASONS = [
  'Con ốm nên gia đình không đi được.',
  'Trời báo mưa to cả ngày.',
  'Trùng lịch công tác, tôi sẽ đặt lại sau.',
  null,
] as const;

export const TOUR_REPORTS = [
  {
    reason: 'Đến đúng giờ nhưng cổng khóa, chờ 30 phút không có ai ra đón.',
    decision: 'refund',
    note: 'Nhà vườn xác nhận quên lịch. Hoàn đủ tiền vé cho khách.',
  },
  {
    reason: 'Vườn báo hết chỗ dù tôi đã có vé.',
    decision: 'refund',
    note: 'Vườn nhận quá số khách, vé của khách hợp lệ nên hoàn tiền.',
  },
  {
    reason: 'Tôi tới muộn, vườn không cho vào nữa.',
    decision: 'release',
    note: 'Khách tới sau khi buổi tham quan kết thúc 40 phút. Vườn đã đón đúng giờ.',
  },
  {
    reason: 'Không tìm được lối vào nên tôi quay về.',
    decision: 'release',
    note: 'Vườn có người đón ở cổng và đã gọi hai lần, khách không nghe máy.',
  },
] as const;

// ---------- Tin làng hoa ----------

export interface NewsSeed {
  title: string;
  category:
    | 'gia-vat-tu'
    | 'lich-cup-dien-nuoc'
    | 'chinh-sach-ho-tro'
    | 'thoi-tiet-sau-benh'
    | 'thong-bao-chung';
  scope: 'public' | 'internal';
  state: 'published' | 'draft' | 'removed' | 'pinned';
  daysAgo: number;
  /** Số ngày hiệu lực tính từ ngày đăng. */
  lasts?: number;
  asset: string;
  body: string;
}

export const SHOWCASE_NEWS: readonly NewsSeed[] = [
  {
    title: 'Lịch nhận đơn hoa Tết Đinh Mùi 2027',
    category: 'thong-bao-chung',
    scope: 'public',
    state: 'pinned',
    daysAgo: 3,
    asset: 'scene-tet',
    body: 'Các vườn nhận yêu cầu báo giá hoa Tết từ nay đến hết 20 tháng Chạp.\n\nKhách đặt số lượng lớn nên ghi rõ ngày cần giao và khung giờ nhận. Đơn cần nhiều vườn cùng làm sẽ được Ban quản lý ghép và gửi phương án trong vòng hai ngày.\n\nSau ngày 23 tháng Chạp, các chuyến xe lạnh chỉ chạy buổi sáng.',
  },
  {
    title: 'Họp tổ xe lạnh trước vụ Tết',
    category: 'thong-bao-chung',
    scope: 'internal',
    state: 'published',
    daysAgo: 5,
    lasts: 21,
    asset: 'stage-dispatch',
    body: 'Tổ xe lạnh họp lúc 19 giờ 30 thứ Sáu tại nhà văn hóa. Nội dung gồm chia tuyến, giờ gom hàng và cách ghi ảnh bàn giao.\n\nMỗi vườn cử một người phụ trách đóng hàng tham dự.',
  },
  {
    title: 'Rét đậm cuối tháng 12: che lưới cho luống mới trồng',
    category: 'thoi-tiet-sau-benh',
    scope: 'public',
    state: 'published',
    daysAgo: 2,
    lasts: 10,
    asset: 'news-cold-covers',
    body: 'Nhiệt độ đêm có thể xuống dưới 10 độ trong ba ngày tới. Luống mới xuống giống nên che lưới từ 17 giờ và mở lại sau 8 giờ sáng.\n\nHạn chế tưới buổi chiều muộn vì nước đọng làm lá non bị táp.',
  },
  {
    title: 'Giá phân hữu cơ và giấy gói tuần này',
    category: 'gia-vat-tu',
    scope: 'public',
    state: 'published',
    daysAgo: 6,
    lasts: 14,
    asset: 'news-kraft-rolls',
    body: 'Phân hữu cơ ủ hoai: 3.200 đến 3.600 đồng một cân tại điểm bán đầu làng.\n\nGiấy kraft khổ 70: 145.000 đồng một cuộn, tăng nhẹ so với tháng trước. Mua từ mười cuộn được giao tận vườn.',
  },
  {
    title: 'Tạm ngừng cấp nước Xóm Bãi để thay van',
    category: 'lich-cup-dien-nuoc',
    scope: 'public',
    state: 'published',
    daysAgo: 1,
    lasts: 5,
    asset: 'news-water-channel',
    body: 'Trạm bơm ngừng cấp nước từ 13 giờ đến 17 giờ thứ Bảy để thay van chính.\n\nCác vườn ở Xóm Bãi nên trữ nước tưới từ buổi sáng.',
  },
  {
    title: 'Kết quả đo đất đợt cuối năm của mười hai vườn',
    category: 'thong-bao-chung',
    scope: 'public',
    state: 'published',
    daysAgo: 9,
    asset: 'news-soil-test',
    body: 'Mười hai vườn gửi mẫu đất đã có kết quả. Phần lớn đất hơi chua, nên rắc vôi bột trước khi lên luống vụ xuân ít nhất hai tuần.\n\nVườn chưa gửi mẫu có thể mang tới nhà văn hóa vào sáng thứ Năm hằng tuần.',
  },
  {
    title: 'Bọ trĩ xuất hiện trên hồng và cát tường trong nhà lưới',
    category: 'thoi-tiet-sau-benh',
    scope: 'public',
    state: 'published',
    daysAgo: 14,
    lasts: 30,
    asset: 'news-sticky-traps',
    body: 'Một số nhà lưới ở Xóm Đồng ghi nhận bọ trĩ ở mặt dưới lá non. Treo bẫy dính màu xanh cách ngọn cây hai mươi phân và kiểm tra ba ngày một lần.\n\nChỉ phun khi mật độ cao, ngừng phun trước ngày cắt đủ thời gian cách ly ghi trên bao bì.',
  },
  {
    title: 'Chợ hoa đêm mở sớm hơn một giờ từ rằm tháng Chạp',
    category: 'thong-bao-chung',
    scope: 'public',
    state: 'published',
    daysAgo: 18,
    asset: 'scene-night-market',
    body: 'Từ rằm tháng Chạp đến 28 Tết, chợ hoa đêm mở từ 21 giờ. Xe tải vào cổng phía đê, xe máy đi cổng chính.\n\nKhách mua sỉ nên đặt trước để vườn gom đủ số lượng trong đêm.',
  },
  {
    title: 'Hạt giống vụ xuân: nhận đăng ký mua chung',
    category: 'gia-vat-tu',
    scope: 'public',
    state: 'published',
    daysAgo: 22,
    asset: 'news-seed-trays',
    body: 'Ban quản lý gom đơn mua hạt đồng tiền, cát tường và violet để được giá sỉ. Vườn ghi số khay cần gieo và ngày dự kiến xuống giống.\n\nHàng về theo hai đợt, đợt đầu ưu tiên vườn gieo trước Tết.',
  },
  {
    title: 'Hỗ trợ lưới che cho hộ trồng dưới hai sào',
    category: 'chinh-sach-ho-tro',
    scope: 'internal',
    state: 'published',
    daysAgo: 12,
    lasts: 40,
    asset: 'news-mesh-repair',
    body: 'Hộ có diện tích dưới hai sào được hỗ trợ một nửa tiền lưới che vụ đông xuân. Mang giấy xác nhận diện tích tới Ban quản lý trước ngày 15 tháng 1.',
  },
  {
    title: 'Bản nháp: ngày hội mở cổng vườn tháng Ba',
    category: 'thong-bao-chung',
    scope: 'public',
    state: 'draft',
    daysAgo: 4,
    asset: 'scene-visit',
    body: 'Dự kiến mười vườn cùng mở cổng trong một ngày cuối tuần đầu tháng Ba. Khách nhận bản đồ giấy ở cổng làng và đi bộ giữa các vườn.\n\nCần chốt danh sách vườn và chỗ gửi xe trước khi đăng.',
  },
  {
    title: 'Bản nháp: bảng giá xe lạnh năm 2027',
    category: 'chinh-sach-ho-tro',
    scope: 'internal',
    state: 'draft',
    daysAgo: 8,
    asset: 'news-village-lane',
    body: 'Giá theo tuyến và theo số thùng. Chờ tổ xe lạnh gửi lại chi phí nhiên liệu quý bốn.',
  },
  {
    title: 'Thông báo thu hoạch chung ngày 14/12',
    category: 'thong-bao-chung',
    scope: 'public',
    state: 'removed',
    daysAgo: 15,
    asset: 'scene-dawn',
    body: 'Lịch thu hoạch chung đã đổi. Tin này được gỡ, xem lịch mới trong mục tin mới nhất.',
  },
];

// ---------- Bản đồ ----------

export const LANDMARKS = [
  {
    name: 'Điểm gom xe lạnh Xóm Bãi',
    kind: 'market',
    description: 'Nơi các vườn mang hoa tới trước 4 giờ sáng để đi chuyến xe lạnh đầu ngày.',
    lat: 21.0672,
    lng: 105.7269,
    hours: '03:00 đến 08:00',
    hidden: false,
  },
  {
    name: 'Bãi gửi xe khách tham quan',
    kind: 'parking',
    description: 'Bãi xe cho đoàn khách, đi bộ năm phút tới các vườn Xóm Giữa.',
    lat: 21.0723,
    lng: 105.7305,
    hours: '06:00 đến 18:00',
    hidden: false,
  },
  {
    name: 'Chòi nghỉ giữa đồng (đang sửa)',
    kind: 'other',
    description: 'Chòi đang thay mái, tạm ẩn khỏi bản đồ cho tới khi sửa xong.',
    lat: 21.0697,
    lng: 105.7278,
    hours: null,
    hidden: true,
  },
] as const;

/** Quy cách ghi trên bảng giá sỉ theo loại hoa. */
export const PRICE_LABELS: readonly {
  category: number;
  label: string;
  grade: string;
  unit: 'canh' | 'chau';
}[] = [
  { category: 0, label: 'Cúc vàng đại đóa', grade: 'Loại 1', unit: 'canh' },
  { category: 0, label: 'Cúc trắng pha lê', grade: 'Loại 1', unit: 'canh' },
  { category: 1, label: 'Hồng nhung', grade: 'Cành 60 cm', unit: 'canh' },
  { category: 1, label: 'Hồng phấn', grade: 'Cành 50 cm', unit: 'canh' },
  { category: 2, label: 'Ly hồng thơm', grade: 'Ba nụ trở lên', unit: 'canh' },
  { category: 3, label: 'Đồng tiền nhiều màu', grade: 'Loại 1', unit: 'canh' },
  { category: 4, label: 'Thược dược đỏ', grade: 'Bông lớn', unit: 'canh' },
  { category: 5, label: 'Cát tường trắng', grade: 'Loại 1', unit: 'canh' },
  { category: 6, label: 'Lay ơn đỏ', grade: 'Ngồng dài', unit: 'canh' },
  { category: 7, label: 'Cúc họa mi', grade: 'Bó đều', unit: 'canh' },
  { category: 8, label: 'Violet tím', grade: 'Loại 1', unit: 'canh' },
  { category: 9, label: 'Loa kèn trắng', grade: 'Hai nụ', unit: 'canh' },
];
