import type { BrandName } from '../../components/brand-image';

export interface VillageSource {
  id: number;
  label: string;
  publisher: string;
  url: string;
  note: string;
}

export interface VillageFact {
  key: string;
  label: string;
  value: string;
  sourceIds?: number[];
}

export interface VillageTimelineItem {
  key: string;
  date: string;
  title: string;
  description: string;
  sourceIds: number[];
  active?: boolean;
}

export interface VillageSpecialty {
  key: string;
  title: string;
  eyebrow: string;
  body: string;
  sourceIds: number[];
  citationNote?: string;
  brandId: BrandName;
  alt: string;
}

export const VILLAGE_SOURCES: VillageSource[] = [
  {
    id: 1,
    label: 'Làng hoa Tây Tựu đón nhận danh hiệu Làng nghề truyền thống (10/03/2017)',
    publisher: 'VTV',
    url: 'https://vtv.vn/trong-nuoc/lang-hoa-tay-tuu-don-nhan-danh-hieu-lang-nghe-truyen-thong-20170310142502173.htm',
    note: 'Nghề trồng hoa từ những năm 1930; danh hiệu Làng nghề truyền thống Hà Nội năm 2017.',
  },
  {
    id: 2,
    label: 'Đánh thức tiềm năng du lịch tại một trong những làng hoa lớn nhất Thủ đô',
    publisher: 'Báo Hà Nội Mới',
    url: 'https://hanoimoi.vn/danh-thuc-tiem-nang-du-lich-tai-mot-trong-nhung-lang-hoa-lon-nhat-thu-do-740919.html',
    note: 'Chuyển dịch quy mô chuyên canh đầu thập niên 1990 và mở rộng thuê đất trồng hoa tại các vùng lân cận.',
  },
  {
    id: 3,
    label: 'Đắm mình trong sắc hoa Tây Tựu',
    publisher: 'Báo Nhân Dân',
    url: 'https://nhandan.vn/dam-minh-trong-sac-hoa-tay-tuu-post790684.html',
    note: 'Các nhóm hoa chủ lực: cúc, hồng, ly, đồng tiền, thược dược, lay ơn.',
  },
  {
    id: 4,
    label: 'Cánh đồng hoa Tây Tựu sáng rực về đêm (05/12/2017)',
    publisher: 'Dân Trí',
    url: 'https://dantri.com.vn/thoi-su/canh-dong-hoa-tay-tuu-sang-ruc-ve-dem-20171205141254406.htm',
    note: 'Cơ chế thắp đèn ban đêm giúp hãm phân hóa nụ sớm, thân cây khỏe đón vụ Tết.',
  },
  {
    id: 5,
    label: 'Làng hoa Tây Tựu ở Hà Nội lung linh dưới hàng vạn ánh đèn',
    publisher: 'Tuổi Trẻ / PLO',
    url: 'https://tuoitre.vn/plo/lang-hoa-tay-tuu-o-ha-noi-lung-linh-duoi-hang-van-anh-den-109822636.htm',
    note: 'Chiếu sáng 14–16 giờ/ngày từ tháng 9–11 âm lịch, ngưng đèn trước Tết khoảng 1 tháng; mô hình nhà lưới và hoa ly.',
  },
  {
    id: 6,
    label: 'Ngắm phiên chợ độc đáo ở làng hoa Tây Tựu',
    publisher: 'VietNamNet',
    url: 'https://vietnamnet.vn/ngam-phien-cho-doc-dao-o-lang-hoa-tay-tuu-217572.html',
    note: 'Quy mô ~280–300 ha đất trồng hoa tại địa phương và phiên chợ hoa đêm dài hơn 1 km từ khoảng 22:00 đến 03:00–04:00.',
  },
  {
    id: 7,
    label: 'Rộn ràng sắc xuân trên làng hoa Tây Tựu',
    publisher: 'VOV',
    url: 'https://vov.vn/xa-hoi/ron-rang-sac-xuan-tren-lang-hoa-tay-tuu-post1145530.vov',
    note: 'Hoa cúc là cây hoa chủ lực chiếm diện tích lớn nhất vào vụ Tết.',
  },
  {
    id: 8,
    label: 'Thông tin đơn vị hành chính Phường Tây Tựu (Nghị quyết 1656/NQ-UBTVQH15)',
    publisher: 'Dữ liệu pháp luật',
    url: 'https://dulieuphapluat.vn/cong-cu/don-vi-hanh-chinh/ha-noi/phuong-tay-tuu-00613.html',
    note: 'Giữ nguyên tên gọi hành chính Phường Tây Tựu, TP. Hà Nội trong đợt sắp xếp năm 2025.',
  },
];

export const VILLAGE_FACTS: VillageFact[] = [
  { key: 'admin', label: 'Vị trí hành chính', value: 'Phường Tây Tựu, TP. Hà Nội', sourceIds: [8] },
  { key: 'coord', label: 'Tọa độ trung tâm', value: '21.0694° N, 105.7393° E' },
  {
    key: 'flowers',
    label: 'Hoa chủ lực',
    value: 'Cúc, hồng, ly, đồng tiền, thược dược, lay ơn',
    sourceIds: [3, 7],
  },
  {
    key: 'area',
    label: 'Diện tích tại chỗ',
    value: 'Khoảng 280 – 300 ha',
    sourceIds: [6],
  },
  {
    key: 'season',
    label: 'Mùa cao điểm',
    value: 'Vụ Đông – Xuân và cận Tết Nguyên đán',
    sourceIds: [5, 7],
  },
];

export const VILLAGE_TIMELINE: VillageTimelineItem[] = [
  {
    key: '1930s',
    date: 'Thập niên 1930',
    title: 'Khởi nguồn nghề trồng hoa',
    description:
      'Người dân Tây Tựu bắt đầu trồng hoa cắt cành ven sông Nhuệ, đặt nền móng cho vùng hoa truyền thống lâu đời ở ngoại thành Hà Nội.',
    sourceIds: [1, 2],
  },
  {
    key: '1990s',
    date: 'Đầu thập niên 1990',
    title: 'Chuyển dịch sang vùng chuyên canh hoa hàng hóa',
    description:
      'Diện tích hoa mở rộng mạnh để cung ứng cho nội đô Hà Nội và các tỉnh lân cận; nhiều hộ thuê thêm đất trồng hoa tại những xã giáp ranh.',
    sourceIds: [2],
  },
  {
    key: '2017',
    date: 'Tháng 3/2017',
    title: 'Đón nhận danh hiệu Làng nghề truyền thống Hà Nội',
    description:
      'Tây Tựu chính thức được công nhận danh hiệu Làng nghề truyền thống của Thủ đô, ghi nhận nghề hoa gắn bó nhiều thế hệ.',
    sourceIds: [1],
  },
  {
    key: '2025',
    date: 'Năm 2025',
    title: 'Giữ tên Phường Tây Tựu trong đơn vị hành chính mới',
    description:
      'Theo Nghị quyết 1656/NQ-UBTVQH15, địa danh Phường Tây Tựu tiếp tục được giữ nguyên, bảo toàn bản sắc làng hoa ven đô.',
    sourceIds: [8],
    active: true,
  },
];

export const VILLAGE_SPECIALTIES: VillageSpecialty[] = [
  {
    key: 'lamps',
    eyebrow: 'kỹ thuật điều tiết ánh sáng',
    title: 'Ruộng cúc thắp đèn ban đêm',
    body: 'Vào giai đoạn tháng 9 đến tháng 11 âm lịch, nông dân thắp đèn giăng ngang luống để duy trì tổng thời gian chiếu sáng khoảng 14–16 giờ mỗi ngày. Ánh đèn kéo dài pha sinh trưởng, ngăn cây ra nụ sớm, giúp thân cứng cáp và bông to hơn; trước Tết khoảng một tháng mới tắt đèn đồng loạt để hoa nở đúng dịp.',
    sourceIds: [4, 5],
    brandId: 'lamp-buds',
    alt: 'Hàng đèn vàng sưởi luống hoa cúc ban đêm ở Tây Tựu',
  },
  {
    key: 'greenhouse',
    eyebrow: 'canh tác hoa cao cấp',
    title: 'Nhà lưới che sương và trồng hoa ly',
    body: 'Bên cạnh các luống cúc ngoài trời, nhiều hộ đầu tư khung nhà lưới kiểm soát nắng mưa và nhiệt độ cho hoa ly, đồng tiền và các giống hoa nhạy thời tiết, giữ cánh hoa sạch và đồng đều suốt vụ Đông – Xuân.',
    sourceIds: [5, 3],
    brandId: 'village-greenhouse',
    alt: 'Khu nhà lưới trồng hoa tại Tây Tựu',
  },
  {
    key: 'night-market',
    eyebrow: 'nhịp giao thương rạng sáng',
    title: 'Phiên chợ hoa đêm Tây Tựu',
    body: 'Từ khoảng 22 giờ đêm đến 3–4 giờ sáng hôm sau, dọc tuyến đường chính dài hơn 1 km của làng tấp nập xe chở hoa tươi vừa cắt. Đây là điểm giao dịch trực tiếp giữa nhà vườn và thương lái trước khi hoa tỏa đi khắp chợ nội đô.',
    sourceIds: [6],
    brandId: 'night-market',
    alt: 'Chợ hoa đêm Tây Tựu nhộn nhịp dưới ánh đèn',
  },
  {
    key: 'kraft',
    eyebrow: 'nếp giữ hoa tại sân vườn',
    title: 'Nghề phân cỡ nụ và bó giấy kraft',
    body: 'Hoa cắt từ sương sớm được tuyển từng cành theo cỡ nụ và độ dài thân, bó gọn trong lớp giấy kraft mộc để vừa giữ ẩm tự nhiên vừa hạn chế dập cánh trên đường vận chuyển.',
    sourceIds: [],
    citationNote: 'Ghi nhận thực địa tại các hộ trồng hoa Tây Tựu',
    brandId: 'village-kraft',
    alt: 'Bó hoa tươi bọc giấy kraft tại nhà vườn Tây Tựu',
  },
];
