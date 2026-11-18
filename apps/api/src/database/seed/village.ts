/**
 * Dữ liệu làng hoa Tây Tựu dùng cho demo (TK-25): nhà vườn, địa chỉ, ghim bản đồ, giờ đón khách,
 * câu chuyện và bảng giá theo loài. Mọi tên, địa danh, số nhà và con người đều bịa ra nhưng được viết
 * như một ngôi làng có thật; không dùng tên doanh nghiệp, người hay tổ chức có thật.
 */
import type { VisitDay } from '../../modules/artisans/artisan-profile.entity.js';

/** Bộ xóm và ngõ bịa dùng chung cho mọi địa chỉ. */
export const HAMLETS = ['Giữa', 'Đồng', 'Bãi', 'Mới'] as const;
export type Hamlet = (typeof HAMLETS)[number];

/** Vùng ruộng quanh trung tâm phường (khoảng 1,5 km × 1 km) mà mọi ghim phải nằm trong. */
export const FIELD_AREA = { minLat: 21.0655, maxLat: 21.0745, minLng: 105.7228, maxLng: 105.7372 };

export const ADDRESS_PATTERN =
  /^(Số \d+, )?[Nn]gõ \d+(, ngách \d+)?, Xóm (Giữa|Đồng|Bãi|Mới), phường Tây Tựu, Hà Nội$/u;

/** [Chủ nhật … Thứ bảy], mỗi ngày "HH:MM-HH:MM" hoặc null (nghỉ). */
type Week = readonly [
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
  string | null,
];

export function visitWeek(week: Week): (VisitDay | null)[] {
  return week.map((slot) => {
    if (!slot) return null;
    const [open, close] = slot.split('-');
    return { open: open!, close: close! };
  });
}

export interface VillageGrower {
  slug: string;
  address: string;
  lat: number;
  lng: number;
  /** Số sản phẩm công khai cần giữ (8–12, thay đổi theo vườn). */
  products: number;
  /** `open`: theo `week`; `paused`: có lịch nhưng tạm ngưng; `none`: không đón khách. */
  visit: 'open' | 'paused' | 'none';
  week: Week | null;
  activities: string[];
  fee: string | null;
  notes: string | null;
  /** 3–5 câu, giọng người trồng kể. */
  story: string;
}

const weekdays = (slot: string, sunday: string | null = null, monday: string | null = slot) =>
  [sunday, monday, slot, slot, slot, slot, slot] as const;

export const VILLAGE: VillageGrower[] = [
  {
    slug: 'vuon-cuc-ong-lam',
    address: 'Ngõ 18, Xóm Giữa, phường Tây Tựu, Hà Nội',
    lat: 21.07035,
    lng: 105.72915,
    products: 12,
    visit: 'open',
    week: weekdays('06:30-17:30', '07:00-12:00'),
    activities: ['tham-quan-vuon', 'chup-anh', 'mua-hoa-tai-vuon'],
    fee: 'Miễn phí tham quan; chụp ảnh nhóm trên mười người xin báo trước',
    notes: 'Đi theo lối giữa luống và hỏi trước khi chụp người đang làm việc.',
    story:
      'Tôi trồng cúc từ năm 1988, khi ruộng này còn là mấy luống rau của bố. Ba đời nhà tôi giữ ba giống chính: pha lê, vàng và mâm xôi cho Tết, mùng 8/3 và 20/11. Mỗi lứa tôi ghi lại ngày xuống giống và ngày thắp đèn, ai mua cũng đọc được. Sáng nào tôi cũng đi hết một lượt các luống trước khi tưới.',
  },
  {
    slug: 'hong-tay-tuu-ba-hanh',
    address: 'Ngõ 31, Xóm Giữa, phường Tây Tựu, Hà Nội',
    lat: 21.07118,
    lng: 105.73074,
    products: 11,
    visit: 'open',
    week: [
      '07:00-15:00',
      null,
      '06:00-16:00',
      '06:00-16:00',
      '06:00-16:00',
      '06:00-16:00',
      '06:00-16:00',
    ],
    activities: ['tham-quan-vuon', 'mua-hoa-tai-vuon'],
    fee: 'Miễn phí',
    notes: 'Vườn nghỉ thứ Hai để tỉa cành, mong khách thông cảm.',
    story:
      'Tôi nuôi hồng từ hồi chưa có nhà lưới, bây giờ vẫn giữ mấy bụi hồng nội cho hương đậm. Hồng cắt lúc trời còn mát thì bền hơn hẳn, nên nhà tôi dậy từ năm giờ. Khách hay hỏi vì sao hoa vườn nhỏ cánh hơn hoa chợ; tôi chỉ nói là để hoa lớn chậm thì thơm lâu. Có hôm cả xóm sang xin cành về ghép.',
  },
  {
    slug: 'vuon-ly-co-thu',
    address: 'Số 5, ngõ 27, Xóm Đồng, phường Tây Tựu, Hà Nội',
    lat: 21.07102,
    lng: 105.72449,
    products: 10,
    visit: 'open',
    week: ['07:00-16:30', null, null, '07:00-16:30', '07:00-16:30', '07:00-16:30', '07:00-16:30'],
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: 'Miễn phí tham quan',
    notes: 'Nhà lưới ly hẹp, xin đi từng nhóm nhỏ.',
    story:
      'Ly khó tính hơn mọi loại hoa tôi từng trồng: củ phải khỏe, đất phải thoáng, nụ chưa nở đã phải bọc. Tôi học nghề từ mẹ, bà chuyên ly từ đầu những năm 2000. Mỗi lứa tôi chọn một nửa số cành để cắt non, nửa còn lại để nở ở nhà khách. Mùa ly thơm nhất là cuối tháng chạp, cả nhà lưới ngát lên.',
  },
  {
    slug: 'dong-tien-nha-sau',
    address: 'Ngõ 42, Xóm Giữa, phường Tây Tựu, Hà Nội',
    lat: 21.06962,
    lng: 105.73168,
    products: 9,
    visit: 'open',
    week: [
      null,
      '06:30-16:00',
      '06:30-16:00',
      '06:30-16:00',
      '06:30-16:00',
      '06:30-16:00',
      '06:30-14:00',
    ],
    activities: ['mua-hoa-tai-vuon', 'hoc-bo-cam-hoa'],
    fee: 'Buổi học bó hoa 150.000 đ một người, có nước và giấy gói',
    notes: 'Buổi học bó hoa nhận tối đa tám người, đặt trước một ngày.',
    story:
      'Nhà tôi đông anh em nên hoa đồng tiền chia theo màu như chia phần cơm. Tôi thích cuống thẳng và cổ rễ thoáng, nên luống nào cũng cao hơn mặt đất một gang tay. Chiều thứ Bảy tôi mở lớp bó hoa cho người trong phố, ai đến cũng học được cách cầm cành cho khỏi gãy cổ. Hoa đồng tiền khéo giữ được hơn một tuần trong bình.',
  },
  {
    slug: 'thuoc-duoc-chu-bay',
    address: 'Số 12, ngõ 9, Xóm Mới, phường Tây Tựu, Hà Nội',
    lat: 21.07294,
    lng: 105.73512,
    products: 11,
    visit: 'open',
    week: [
      '07:00-16:30',
      null,
      '06:30-16:30',
      '06:30-16:30',
      '06:30-16:30',
      '06:30-16:30',
      '06:30-16:30',
    ],
    activities: ['tham-quan-vuon', 'chup-anh', 'tu-tay-cat-hoa'],
    fee: 'Vé tự tay cắt hoa 30.000 đ, được mang về năm cành',
    notes: 'Mang giày kín mũi, cắt hoa theo hướng dẫn của người trong vườn.',
    story:
      'Tôi là chú Bảy, trồng thược dược đã mười mấy mùa. Hoa nhiều lớp cánh nên dễ dập, vì vậy tôi chỉ cho khách tự cắt ở mấy luống ngoài cùng. Mùa lạnh thược dược nở chậm, màu lên đậm hơn, đứng giữa luống lúc chiều muộn thấy rõ nhất. Đứa cháu tôi phụ chụp ảnh, nó bảo ruộng nhà mình đẹp nhất lúc có nắng xiên.',
  },
  {
    slug: 'cat-tuong-hoa-mai',
    address: 'Số 3, ngõ 18, ngách 4, Xóm Giữa, phường Tây Tựu, Hà Nội',
    lat: 21.06891,
    lng: 105.72986,
    products: 12,
    visit: 'open',
    week: [
      '07:00-15:30',
      '07:00-16:00',
      null,
      '07:00-16:00',
      '07:00-16:00',
      '07:00-16:00',
      '07:00-16:00',
    ],
    activities: ['tham-quan-vuon', 'hoc-bo-cam-hoa'],
    fee: 'Miễn phí tham quan; học bó hoa theo thỏa thuận',
    notes: 'Vườn đóng cửa thứ Ba để thu hoạch và giao hàng.',
    story:
      'Cát tường là hoa tôi mê từ lần đầu thấy nó nở hai màu trên một cành. Vườn nhà tôi bó theo màu, giữ lại vài nụ chưa nở để hoa đi xa vẫn còn bông mới. Cuối tuần tôi cho khách ngồi bó thử cùng, bó xong là mang về luôn. Chị em trong xóm hay ghé lấy hoa cắm bàn thờ ngày rằm.',
  },
  {
    slug: 'lay-on-gia-bao',
    address: 'Ngõ 6, Xóm Bãi, phường Tây Tựu, Hà Nội',
    lat: 21.06681,
    lng: 105.73382,
    products: 8,
    visit: 'paused',
    week: [
      '07:00-15:00',
      null,
      '06:00-16:00',
      '06:00-16:00',
      '06:00-16:00',
      '06:00-16:00',
      '06:00-16:00',
    ],
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: 'Miễn phí',
    notes: 'Vườn đang làm đất vụ mới, mở lại đón khách sau đợt này.',
    story:
      'Lay ơn nhà tôi cao quá đầu người, dựng lưới không kịp tay là đổ cả luống. Tôi đã quen đứng giữa những cành nặng trĩu lúc bình minh, nghe tiếng dây lưới kêu theo gió. Củ giống tôi giữ từ vụ trước, chọn củ chắc rồi phơi dưới mái hiên ba tuần. Năm nay đất nghỉ một vụ nên tôi đóng cửa vườn để làm đất.',
  },
  {
    slug: 'cuc-hoa-mi-tay-tuu-xanh',
    address: 'Ngõ 15, Xóm Mới, phường Tây Tựu, Hà Nội',
    lat: 21.07187,
    lng: 105.73683,
    products: 9,
    visit: 'none',
    week: null,
    activities: [],
    fee: null,
    notes: null,
    story:
      'Họa mi là hoa nhỏ nhưng công chăm không nhỏ: cành mảnh, dễ gãy, phải tưới nhẹ tay. Vợ chồng tôi trồng theo từng đợt hai tuần để tuần nào cũng có hoa giao. Vườn chỉ có hai người làm nên chúng tôi không đón khách, xin mọi người đặt hoa qua trang. Mùa đầu đông cả ruộng trắng như phủ sương.',
  },
  {
    slug: 'violet-co-bich',
    address: 'Ngõ 22, Xóm Đồng, phường Tây Tựu, Hà Nội',
    lat: 21.07231,
    lng: 105.72372,
    products: 12,
    visit: 'open',
    week: ['07:30-17:00', null, null, null, '07:00-16:30', '07:00-16:30', '07:30-17:00'],
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: 'Miễn phí tham quan',
    notes: 'Chỉ đón khách từ thứ Năm đến Chủ nhật.',
    story:
      'Tôi chọn violet vì màu tím nhẹ và dáng cành thanh. Vườn chia luống theo màu, xuống giống cách nhau để hoa ra liên tục trong mùa lạnh. Sáng nào gia đình tôi cũng kiểm nụ, tưới gốc và thu hoa đã đủ độ. Buổi chiều cuối tuần có khách vào chụp ảnh, tôi chỉ mong họ đừng giẫm lên luống.',
  },
  {
    slug: 'loa-ken-nha-thanh',
    address: 'Số 9, ngõ 33, Xóm Đồng, phường Tây Tựu, Hà Nội',
    lat: 21.07446,
    lng: 105.72298,
    products: 10,
    visit: 'open',
    week: ['06:30-15:00', null, null, '06:30-15:00', '06:30-15:00', '06:30-15:00', '06:30-15:00'],
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: 'Miễn phí tham quan',
    notes: 'Khu loa kèn nằm ở mảnh đất cao cuối ngõ, đi theo biển chỉ dẫn của nhà vườn.',
    story:
      'Chúng tôi dành riêng mảnh đất cao nhất cho loa kèn vì củ sợ ngập. Anh em nhà tôi chọn củ khỏe, giữ luống thoát nước và theo dõi nụ từng ngày. Loa kèn đẹp nhất khi nụ đã rõ màu mà chưa nở hết, chọn đúng lúc là nghề. Vụ này đến tháng ba, ai muốn xem xin ghé từ giữa tuần.',
  },
  {
    slug: 'vuon-bon-mua-an',
    address: 'Ngõ 11, Xóm Bãi, phường Tây Tựu, Hà Nội',
    lat: 21.06602,
    lng: 105.73219,
    products: 11,
    visit: 'open',
    week: [
      '07:00-12:00',
      '07:00-17:00',
      '07:00-17:00',
      '07:00-17:00',
      '07:00-17:00',
      '07:00-17:00',
      '07:00-17:00',
    ],
    activities: ['tham-quan-vuon', 'chup-anh', 'tu-tay-cat-hoa'],
    fee: 'Cắt hướng dương 15.000 đ một bông',
    notes: 'Khu hướng dương mở theo mùa, hỏi trước khi đi nhóm đông.',
    story:
      'Vườn nhà tôi trồng nhiều thứ: hướng dương, mõm sói, salem và vài loại hoa phụ cho đơn trang trí. Mỗi loại một khu riêng để dễ chăm và ghi sản lượng. Tôi thích giữ nét tự nhiên của hoa, không tỉa cho thật đều. Lũ trẻ trong xóm hay vào xem hướng dương quay theo nắng.',
  },
  {
    slug: 'cuc-den-dem-nha-minh',
    address: 'Số 2, ngõ 14, Xóm Đồng, phường Tây Tựu, Hà Nội',
    lat: 21.07389,
    lng: 105.72508,
    products: 10,
    visit: 'open',
    week: ['15:00-21:00', null, null, '15:00-21:00', '15:00-21:00', '15:00-21:00', '15:00-21:00'],
    activities: ['tham-quan-vuon', 'chup-anh'],
    fee: 'Miễn phí; vé chụp ảnh nhóm theo thỏa thuận',
    notes: 'Vườn mở buổi chiều tối để khách xem đèn thắp trên ruộng cúc.',
    story:
      'Nhà tôi nổi tiếng nhờ những hàng đèn chạy đều trên ruộng cúc. Tôi tính lứa nối tiếp nhau, đo chiều cao cây và độ đều của nụ trước khi quyết định ngày cắt. Đèn bật từ lúc trời nhá nhem, nên vườn chỉ mở buổi chiều tối cho ai muốn xem tận mắt. Có đêm mất điện cả xóm, ruộng tối om, tôi mới thấy mình sống nhờ ánh đèn ấy.',
  },
  {
    slug: 'hong-som-co-lien',
    address: 'Số 8, ngõ 20, Xóm Mới, phường Tây Tựu, Hà Nội',
    lat: 21.07391,
    lng: 105.73369,
    products: 9,
    visit: 'open',
    week: [
      '05:30-10:30',
      null,
      '05:30-10:30',
      '05:30-10:30',
      '05:30-10:30',
      '05:30-10:30',
      '05:30-10:30',
    ],
    activities: ['mua-hoa-tai-vuon', 'chup-anh'],
    fee: 'Miễn phí',
    notes: 'Vườn đón khách buổi sáng sớm, trước khi nắng lên.',
    story:
      'Tôi bắt đầu ngày lúc trời vừa sáng, khi cánh hồng còn cứng và mát. Vườn trồng riêng hồng nhung, hồng phấn và hồng kem; từng bó được chọn theo màu và độ nở rồi đặt vào nước ngay. Khách quen biết vườn mở sớm nên cứ năm rưỡi đã tới, đứng chọn hoa trong sương. Chín giờ là hoa đã đi gần hết.',
  },
  {
    slug: 'ly-nha-luoi-huong',
    address: 'Ngõ 5, Xóm Bãi, phường Tây Tựu, Hà Nội',
    lat: 21.06774,
    lng: 105.73561,
    products: 8,
    visit: 'open',
    week: ['07:00-16:00', '07:00-16:00', null, null, '07:00-16:00', '07:00-16:00', '07:00-16:00'],
    activities: ['tham-quan-vuon'],
    fee: 'Miễn phí',
    notes: 'Nhà lưới ly cần giữ mát, xin không mở cửa lưới quá lâu.',
    story:
      'Tôi quản lý mấy gian nhà lưới ly của gia đình, cây nào cũng có lưới đỡ riêng. Hôm nào nắng gắt tôi kéo thêm lưới che, hôm nào lạnh thì đóng bớt cửa. Khi nụ đã rõ, tôi theo dõi từng cành để chọn lúc cắt, ưu tiên cành đều nụ và lá ngay. Ly nhà tôi không nhiều nhưng cành nào cũng được chọn kỹ.',
  },
  {
    slug: 'vuon-hong-xua',
    address: 'Ngõ 25, Xóm Mới, phường Tây Tựu, Hà Nội',
    lat: 21.0705,
    lng: 105.7355,
    products: 11,
    visit: 'none',
    week: null,
    activities: [],
    fee: null,
    notes: null,
    story:
      'Vườn hồng cổ của nhà tôi giữ nhiều giống hồng nội cho hương thơm đậm, có những gốc trồng từ thời ông nội. Hồng cổ cánh mỏng, nở nhanh nên tôi chỉ cắt vào sáng sớm rồi đặt ngay vào nước. Mấy năm nay vườn tạm ngừng bán để chăm lại gốc và làm đất, tôi chỉ nhận đơn hẹn trước. Khi vườn mở lại, tôi sẽ báo trên trang này.',
  },
];

/** Vườn không có trong bảng (tài khoản thử nghiệm quy trình) giữ nguyên số lượng hiện có. */
export const growerFor = (slug: string): VillageGrower | undefined =>
  VILLAGE.find((item) => item.slug === slug);

/** Khoảng giá tham khảo của một cành (đ), theo loại hoa; chỉ số khớp CATEGORY_NAMES. */
export const STEM_PRICE_BANDS: readonly (readonly [number, number])[] = [
  [3000, 6500], // cúc
  [6000, 14000], // hồng
  [18000, 32000], // ly
  [4500, 9000], // đồng tiền
  [9000, 16000], // thược dược
  [5500, 10000], // cát tường
  [3500, 7000], // lay ơn
  [1500, 3500], // cúc họa mi
  [4500, 8000], // violet
  [9000, 17000], // loa kèn
  [5000, 12000], // hoa khác
];

/** Khoảng giá một chậu hoa đang sống (đ). */
export const POT_PRICE_BANDS: readonly (readonly [number, number])[] = [
  [60000, 140000],
  [80000, 220000],
  [90000, 180000],
  [55000, 120000],
  [70000, 150000],
  [55000, 110000],
  [50000, 90000],
  [45000, 95000],
  [35000, 80000],
  [70000, 130000],
  [40000, 110000],
];

/** Khoảng giá một cây giống hoặc củ giống (đ). */
export const SEEDLING_PRICE_BANDS: readonly (readonly [number, number])[] = [
  [2500, 4500],
  [18000, 35000],
  [15000, 28000],
  [12000, 22000],
  [15000, 30000],
  [6000, 12000],
  [3000, 6000],
  [2000, 4000],
  [5000, 9000],
  [12000, 22000],
  [3000, 7000],
];

const roundTo = (value: number, step: number) => Math.round(value / step) * step;

/**
 * Giá tham khảo theo loài và dạng bán (TK-25). `spread` (0–1) quyết định vị trí trong khoảng giá
 * của loại hoa nên các giống khác nhau có giá khác nhau; bó và chậu tính từ giá cành.
 */
export function referencePrice(input: {
  category: number;
  form: 'cut' | 'arrangement' | 'pot' | 'seedling';
  bundleSize: number | null;
  spread: number;
}): number {
  const at = (band: readonly [number, number]) => band[0] + (band[1] - band[0]) * input.spread;
  if (input.form === 'pot') return roundTo(at(POT_PRICE_BANDS[input.category]!), 5000);
  if (input.form === 'seedling') return roundTo(at(SEEDLING_PRICE_BANDS[input.category]!), 500);
  const stem = roundTo(at(STEM_PRICE_BANDS[input.category]!), 500);
  if (input.form === 'cut') return stem;
  // Bó bán sỉ rẻ hơn mua lẻ khoảng 8% và cộng công gói.
  return roundTo(stem * (input.bundleSize ?? 10) * 0.92 + 4000, 1000);
}

/** Hồ sơ phục vụ kiểm thử quy trình (chờ duyệt, bị từ chối, bị khóa): chỉ cần địa chỉ cùng kiểu. */
export const WORKFLOW_ADDRESSES: Record<string, string> = {
  'hoa-vuon-pho': 'Ngõ 14, Xóm Bãi, phường Tây Tựu, Hà Nội',
  'vuon-hoa-moi-minh-khai': 'Ngõ 8, Xóm Mới, phường Tây Tựu, Hà Nội',
};
