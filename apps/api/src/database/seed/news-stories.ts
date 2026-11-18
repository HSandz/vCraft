/**
 * Tin tức làng hoa Tây Tựu cho dữ liệu demo (TK-25, TK-26). Người viết là "Ban quản lý làng hoa
 * Tây Tựu" (tài khoản quản trị); không nhắc tổ chức hay con người có thật. Thông báo có cửa sổ hiệu
 * lực đặt tương đối theo hôm nay để luôn có bài đã hết hạn, đang áp dụng và sắp diễn ra.
 *
 * Thân bài là văn bản thuần: dòng bắt đầu bằng "## " là tiêu đề phụ, "- " là mục danh sách và "> "
 * là trích dẫn; giao diện tự dựng thành thẻ HTML an toàn (QT-TT-04). Đoạn đầu của mỗi bài ngắn gọn
 * (dưới 175 ký tự) vì API cắt 180 ký tự đầu làm phần trích.
 */
import type { NewsCategory } from '../../modules/community/news.entity.js';
import { addDays } from '../../common/dates.js';

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

export interface Day {
  iso: string;
  /** "Thứ Bảy" */
  weekday: string;
  /** "21/11" */
  dm: string;
  /** "thứ Bảy 21/11" */
  long: string;
  /** "tháng 11" */
  month: string;
}

export interface NewsContext {
  today: string;
  /** Ngày cách hôm nay `offset` ngày (âm là đã qua). */
  day(offset: number): Day;
  /** Offset của ngày gần nhất không sớm hơn `min` ngày có thứ `weekday` (0 = Chủ nhật). */
  next(weekday: number, min: number): number;
  /** Thời điểm theo giờ Việt Nam của ngày `offset`, `time` dạng "HH:MM". */
  at(offset: number, time: string): Date;
  /** Tháng lịch cách tháng hiện tại `delta` tháng: nhãn "tháng 11" và khoảng từ ngày 1 đến ngày cuối. */
  month(delta: number): { label: string; from: Date; to: Date };
}

export function newsContext(today: string): NewsContext {
  const day = (offset: number): Day => {
    const iso = addDays(today, offset);
    const weekday = WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]!;
    const [, month, date] = iso.split('-');
    const dm = `${Number(date)}/${Number(month)}`;
    return {
      iso,
      weekday,
      dm,
      long: `${weekday.replace('Thứ', 'thứ')} ${dm}`,
      month: `tháng ${Number(month)}`,
    };
  };
  return {
    today,
    day,
    next: (weekday, min) => {
      let offset = min;
      while (new Date(`${addDays(today, offset)}T00:00:00Z`).getUTCDay() !== weekday) offset++;
      return offset;
    },
    at: (offset, time) => new Date(`${addDays(today, offset)}T${time}:00+07:00`),
    month: (delta) => {
      const [year, month] = today.split('-').map(Number) as [number, number];
      const first = new Date(Date.UTC(year, month - 1 + delta, 1));
      const last = new Date(Date.UTC(year, month + delta, 0));
      const iso = (d: Date) => d.toISOString().slice(0, 10);
      return {
        label: `tháng ${first.getUTCMonth() + 1}`,
        from: new Date(`${iso(first)}T00:00:00+07:00`),
        to: new Date(`${iso(last)}T23:59:00+07:00`),
      };
    },
  };
}

export interface NewsStory {
  key: string;
  category: NewsCategory;
  /** Số ngày trước hôm nay mà bài được đăng; 0 là sáng nay. */
  daysAgo: number;
  /** Mã ảnh bìa trong bộ ảnh seed (không lặp giữa các bài). */
  image: string;
  pinned?: boolean;
  title: (c: NewsContext) => string;
  body: (c: NewsContext) => string;
  /** Có cửa sổ hiệu lực thì là thông báo; không có thì là bài kể chuyện. */
  window?: (c: NewsContext) => { from: Date; to: Date };
}

const notice = (...paragraphs: string[]) => paragraphs.join('\n\n');

export const NEWS_STORIES: NewsStory[] = [
  // ---------- Giá vật tư ----------
  {
    key: 'npk-11',
    category: 'gia-vat-tu',
    daysAgo: 1,
    image: 'news-sacks',
    pinned: true,
    title: (c) => `Giá phân NPK và giá thể ${c.month(0).label}`,
    window: (c) => c.month(0),
    body: () =>
      notice(
        'Giá phân NPK tăng nhẹ so với tháng trước do cước vận chuyển, giá thể xơ dừa ép khối gần như giữ nguyên.',
        '## Bảng giá tham khảo tại các đại lý trong làng\n- Phân NPK 16-16-8, bao 50 kg: 690.000–730.000 đ\n- Phân hữu cơ vi sinh, bao 25 kg: 165.000–185.000 đ\n- Xơ dừa ép khối 5 kg: 38.000–44.000 đ\n- Trấu hun, bao 20 kg: 28.000–32.000 đ',
        'Các hộ có kế hoạch mua trên mười bao nên hỏi giá theo lô và thống nhất ngày giao trước, vì đại lý thường giữ giá cũ cho đơn đặt từ đầu tuần. Giá có thể thay đổi theo từng đại lý; bảng trên chỉ để so sánh khi cân đối chi phí lứa Tết.',
      ),
  },
  {
    key: 'npk-10',
    category: 'gia-vat-tu',
    daysAgo: 30,
    image: 'stage-feeding',
    title: (c) => `Giá phân NPK và giá thể ${c.month(-1).label}`,
    window: (c) => c.month(-1),
    body: () =>
      notice(
        'Giá phân đạm và NPK ổn định đầu tháng 10, riêng phân hữu cơ vi sinh giảm khoảng 5% so với tháng 9.',
        '- Phân NPK 16-16-8, bao 50 kg: 670.000–705.000 đ\n- Phân hữu cơ vi sinh, bao 25 kg: 170.000–190.000 đ\n- Xơ dừa ép khối 5 kg: 37.000–43.000 đ',
        'Đây là mức giá đã hết hiệu lực, giữ lại để các hộ đối chiếu chi phí giữa các tháng.',
      ),
  },
  {
    key: 'npk-9',
    category: 'gia-vat-tu',
    daysAgo: 62,
    image: 'news-soil-test',
    title: (c) => `Giá phân và giá thể ${c.month(-2).label}`,
    window: (c) => c.month(-2),
    body: () =>
      notice(
        'Đầu vụ thu, nhu cầu phân nền tăng nên giá NPK nhích lên khoảng 3% so với tháng 8.',
        '- Phân NPK 16-16-8, bao 50 kg: 655.000–690.000 đ\n- Vôi bột, bao 25 kg: 52.000–58.000 đ\n- Xơ dừa ép khối 5 kg: 36.000–41.000 đ',
        'Hộ làm đất cho lứa cúc Tết nên mua vôi và phân nền sớm để kịp phơi đất trước khi lên luống.',
      ),
  },
  {
    key: 'khay-uom',
    category: 'gia-vat-tu',
    daysAgo: 9,
    image: 'news-seed-trays',
    title: () => 'Khay ươm và bầu nhựa cho lứa Tết',
    window: (c) => ({ from: c.at(-9, '00:00'), to: c.at(16, '23:59') }),
    body: () =>
      notice(
        'Khay ươm 54 ô và bầu nhựa cỡ nhỏ đang được giảm giá khi mua từ 100 cái, áp dụng đến hết tháng.',
        '- Khay ươm 54 ô: 14.000–16.500 đ một khay\n- Bầu nhựa 8 cm, bó 100 cái: 32.000–38.000 đ\n- Khay đựng bầu xếp chồng: 21.000–25.000 đ',
        'Lứa cây giống cho vụ Tết cần xuống khay trước giữa tháng 12. Hộ nào chưa chắc số lượng có thể mua theo nửa lô, đại lý vẫn nhận.',
      ),
  },
  {
    key: 'giay-goi',
    category: 'gia-vat-tu',
    daysAgo: 4,
    image: 'news-kraft-rolls',
    title: (c) => `Giá giấy gói và dây buộc từ ${c.day(c.next(1, 3)).long}`,
    window: (c) => ({ from: c.at(c.next(1, 3), '00:00'), to: c.at(c.next(1, 3) + 27, '23:59') }),
    body: (c) =>
      notice(
        `Từ ${c.day(c.next(1, 3)).long}, giấy kraft cuộn và dây buộc điều chỉnh giá theo bảng mới của đầu mối trong làng.`,
        '## Mức giá áp dụng\n- Giấy kraft cuộn 60 cm, cuộn 10 kg: 295.000–320.000 đ\n- Giấy kraft cuộn 40 cm, cuộn 6 kg: 182.000–195.000 đ\n- Dây buộc bó hoa, cuộn 500 g: 24.000–28.000 đ',
        'Mùa cao điểm tháng chạp nhu cầu giấy gói tăng mạnh. Các hộ nên đặt trước hai tuần để không phải mua lẻ với giá cao.',
      ),
  },
  {
    key: 'doc-bang-gia',
    category: 'gia-vat-tu',
    daysAgo: 26,
    image: 'news-weighing',
    title: () => 'Cách đọc bảng giá vật tư khi mua theo bao, theo khối',
    body: () =>
      notice(
        'Cùng một mặt hàng nhưng bảng giá có thể ghi theo bao, theo khối hoặc theo kg, nên so giá cần quy về cùng đơn vị.',
        'Phân bón thường bán theo bao 25 hoặc 50 kg, giá thể bán theo khối ép nặng 5 kg nhưng nở ra gấp nhiều lần khi ngâm nước. Nếu chỉ so giá trên mỗi bao, bạn dễ chọn nhầm loại rẻ hơn mà tốn công hơn.',
        '## Ba bước so giá cho nhanh\n- Quy giá về một đơn vị chung, chẳng hạn đồng trên mỗi kg hoặc mỗi lít thành phẩm.\n- Hỏi rõ phí vận chuyển và công bốc xếp có nằm trong giá không.\n- Ghi lại ngày báo giá, vì giá vật tư có thể đổi sau mỗi tuần.',
        'Ban quản lý đăng bảng giá tham khảo mỗi tháng trong chuyên mục này để các hộ có chỗ đối chiếu.',
      ),
  },
  {
    key: 'luoi-che',
    category: 'gia-vat-tu',
    daysAgo: 62,
    image: 'news-shade-seedlings',
    title: () => 'Giá lưới che nắng và màng phủ cuối mùa nắng',
    window: (c) => ({ from: c.at(-62, '00:00'), to: c.at(-33, '23:59') }),
    body: () =>
      notice(
        'Cuối mùa nắng, lưới che và màng phủ luống giảm giá nhẹ vì các đại lý dọn kho trước khi nhập hàng mùa lạnh.',
        '- Lưới che nắng 50%, khổ 2 m, cuộn 100 m: 410.000–450.000 đ\n- Màng phủ luống đen 1 m, cuộn 8 kg: 235.000–260.000 đ',
        'Hộ cần thay lưới cho nhà lưới nên mua trong đợt này; sang tháng sau giá thường quay lại mức cũ.',
      ),
  },
  {
    key: 'bao-bi',
    category: 'gia-vat-tu',
    daysAgo: 96,
    image: 'stage-packing',
    title: () => 'Bảng giá thùng carton và bao bì cho đơn sỉ',
    window: (c) => ({ from: c.at(-96, '00:00'), to: c.at(-67, '23:59') }),
    body: () =>
      notice(
        'Thùng carton năm lớp loại dài 80 cm đang có giá ổn định cho các đơn giao sỉ cuối tuần.',
        '- Thùng carton 80 × 40 × 30 cm: 13.500–15.500 đ một thùng\n- Túi lót chống ẩm, bó 50 cái: 46.000–52.000 đ',
        'Mua từ 200 thùng, đầu mối giao tận vườn trong ngày và không tính thêm phí vận chuyển nội làng.',
      ),
  },

  // ---------- Lịch cúp điện, nước ----------
  {
    key: 'dien-xom-giua',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 2,
    image: 'news-dark-rows',
    pinned: true,
    title: (c) => `Tạm ngừng cấp điện khu Xóm Giữa, 7:30–11:30 ${c.day(c.next(6, 2)).long}`,
    window: (c) => ({ from: c.at(c.next(6, 2), '07:30'), to: c.at(c.next(6, 2), '11:30') }),
    body: (c) =>
      notice(
        `Khu Xóm Giữa sẽ không có điện từ 7:30 đến 11:30 ${c.day(c.next(6, 2)).long} để thay cột và kéo lại đường dây.`,
        '## Các hộ cần chuẩn bị\n- Tưới đủ nước cho luống trước 7:00, tránh tưới bằng máy bơm điện trong khung giờ cắt.\n- Tắt các cầu dao đèn ruộng và máy bơm từ tối hôm trước, bật lại sau 11:30.\n- Hộ có hoa sắp thu hoạch nên cắt sớm và xếp vào nơi mát.',
        'Nếu việc thi công xong sớm, điện được cấp lại trước giờ dự kiến. Ban quản lý sẽ cập nhật ngay tại bài này khi có thay đổi.',
      ),
  },
  {
    key: 'muong-xom-dong',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 3,
    image: 'news-water-channel',
    title: (c) => `Cắt nước mương Xóm Đồng để nạo vét, ${c.day(c.next(4, 6)).long}`,
    window: (c) => ({ from: c.at(c.next(4, 6), '13:00'), to: c.at(c.next(4, 6), '17:00') }),
    body: (c) =>
      notice(
        `Đoạn mương nội đồng Xóm Đồng ngừng cấp nước từ 13:00 đến 17:00 ${c.day(c.next(4, 6)).long} để nạo vét bùn.`,
        'Các hộ cuối mương nên trữ nước vào bể từ sáng cùng ngày. Luống hoa mới xuống giống cần được tưới thấm trước giờ cắt nước, vì đất lên luống mất ẩm nhanh vào buổi chiều.',
        'Đội nạo vét đề nghị không để máy bơm hút nước ở đoạn mương đang làm việc.',
      ),
  },
  {
    key: 'nuoc-thap',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 0,
    image: 'news-pump',
    title: () => 'Nước mương Xóm Đồng thấp, tưới luân phiên hai ngày một lần',
    window: (c) => ({ from: c.at(-1, '06:00'), to: c.at(2, '18:00') }),
    body: () =>
      notice(
        'Mực nước mương Xóm Đồng đang thấp hơn thường lệ, các hộ tưới luân phiên hai ngày một lần theo thứ tự đã thống nhất.',
        'Hộ có luống đang vào nụ ưu tiên tưới trước. Nên tưới nhỏ giọt hoặc tưới gốc để tiết kiệm nước, tránh tưới tràn lên lá vào buổi chiều tối.',
        'Mực nước sẽ được kiểm tra lại sau mỗi lần xả cống và thông báo ở bài này.',
      ),
  },
  {
    key: 'dien-xom-bai',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 11,
    image: 'brand-dusk-path',
    title: () => 'Đã xong bảo trì đường dây khu Xóm Bãi',
    window: (c) => ({ from: c.at(-12, '07:00'), to: c.at(-12, '10:30') }),
    body: () =>
      notice(
        'Đợt cắt điện khu Xóm Bãi để bảo trì đường dây đã hoàn tất, điện được cấp lại đúng giờ dự kiến.',
        'Các hộ đã bật lại máy bơm và đèn ruộng bình thường. Nếu thấy đèn sáng yếu hoặc nhấp nháy, hãy báo Ban quản lý để kiểm tra nhánh phụ tải.',
      ),
  },
  {
    key: 'dien-xom-moi',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 18,
    image: 'scene-night-lamps',
    title: () => 'Mất điện đột xuất khu Xóm Mới tối thứ Năm',
    window: (c) => ({ from: c.at(-19, '18:00'), to: c.at(-19, '22:30') }),
    body: () =>
      notice(
        'Khu Xóm Mới mất điện đột xuất khoảng bốn tiếng tối thứ Năm do sự cố ở trạm biến áp đầu làng.',
        'Các hộ đang thắp đèn ruộng cúc ghi lại giờ mất điện vào nhật ký lô, vì thời gian chiếu sáng ảnh hưởng đến ngày dự kiến thu hoạch. Điện đã có lại lúc 22:30.',
      ),
  },
  {
    key: 'tuoi-dot-2',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 38,
    image: 'stage-weeding',
    title: () => 'Lịch cấp nước mương nội đồng đợt hai',
    window: (c) => ({ from: c.at(-38, '00:00'), to: c.at(-29, '23:59') }),
    body: () =>
      notice(
        'Đợt cấp nước thứ hai cho mương nội đồng kéo dài chín ngày, theo thứ tự từ đầu mương xuống cuối mương.',
        'Mỗi hộ được cấp nước một lần trong đợt; cần thêm nước xin báo trước hai ngày để điều chỉnh cống. Đợt này đã kết thúc.',
      ),
  },
  {
    key: 'den-ruong',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 57,
    image: 'brand-lamp-buds',
    title: () => 'Dùng điện thắp đèn ruộng cúc trong tuần cao điểm',
    body: () =>
      notice(
        'Tuần cao điểm lúc nhiều hộ cùng bật đèn ruộng, điện áp cuối tuyến dễ yếu và bóng đèn sáng không đều.',
        'Các hộ nên chia ca bật đèn so le giữa các luống, dùng dây tải đủ tiết diện và kiểm tra mối nối trước mùa. Đèn sáng đều quan trọng hơn đèn sáng mạnh, vì cúc phản ứng với số giờ chiếu sáng chứ không phải độ chói.',
        '## Việc nên làm trước khi bật đèn\n- Lau bóng, thay bóng chập chờn.\n- Kiểm tra cầu dao chống giật từng nhánh.\n- Ghi giờ bật và tắt vào nhật ký để lô nào cũng có số liệu.',
      ),
  },
  {
    key: 'muong-thang-8',
    category: 'lich-cup-dien-nuoc',
    daysAgo: 88,
    image: 'scene-dawn',
    title: () => 'Lịch nạo vét mương tháng 8 đã hoàn thành',
    window: (c) => ({ from: c.at(-92, '00:00'), to: c.at(-82, '23:59') }),
    body: () =>
      notice(
        'Đợt nạo vét mương nội đồng đầu tháng 8 đã xong, nước chảy thông suốt từ đầu làng đến cuối Xóm Bãi.',
        'Bùn nạo vét được xếp ở bờ mương, các hộ có nhu cầu bón lót có thể tự lấy sau khi phơi khô.',
      ),
  },

  // ---------- Chính sách hỗ trợ ----------
  {
    key: 'ho-tro-khay',
    category: 'chinh-sach-ho-tro',
    daysAgo: 6,
    image: 'stage-planting',
    title: (c) => `Đăng ký hỗ trợ khay ươm cho vụ Tết, hạn chót ${c.day(9).dm}`,
    window: (c) => ({ from: c.at(-6, '00:00'), to: c.at(9, '17:00') }),
    body: (c) =>
      notice(
        `Hộ trồng hoa trong làng được đăng ký hỗ trợ một phần chi phí khay ươm cho vụ Tết đến hết ${c.day(9).dm}.`,
        '## Điều kiện và mức hỗ trợ\n- Có hồ sơ nhà vườn hoạt động trên vBloom.\n- Có kế hoạch xuống giống lứa Tết từ tháng 12.\n- Mức hỗ trợ tối đa 40% giá khay, không quá 60 khay mỗi hộ.',
        'Hộ đăng ký ghi số khay cần và loại hoa dự kiến, nộp tại điểm sinh hoạt Xóm Giữa vào các buổi sáng. Hồ sơ nộp sau hạn không được xem xét.',
      ),
  },
  {
    key: 'tap-huan-qr',
    category: 'chinh-sach-ho-tro',
    daysAgo: 3,
    image: 'stage-dispatch',
    title: (c) => `Tập huấn ghi nhật ký lô và in tem QR, ${c.day(c.next(3, 6)).long}`,
    window: (c) => ({ from: c.at(c.next(3, 6), '08:30'), to: c.at(c.next(3, 6), '11:00') }),
    body: (c) =>
      notice(
        `Buổi tập huấn ghi nhật ký lô và in tem QR diễn ra 8:30–11:00 ${c.day(c.next(3, 6)).long} tại điểm sinh hoạt Xóm Giữa.`,
        'Nội dung gồm cách tạo lô, ghi mốc có kèm ảnh, in tem cho các bó cùng lô và xử lý khi mã quét không lên. Mỗi hộ nên mang theo điện thoại đã đăng nhập tài khoản.',
        'Buổi học miễn phí, nhận tối đa 30 người; hộ đăng ký trước được xếp chỗ ngồi gần màn hình.',
      ),
  },
  {
    key: 'sua-nha-luoi',
    category: 'chinh-sach-ho-tro',
    daysAgo: 32,
    image: 'news-mesh-repair',
    title: () => 'Tổng hợp nhu cầu sửa nhà lưới sau đợt gió mùa',
    window: (c) => ({ from: c.at(-32, '00:00'), to: c.at(-18, '17:00') }),
    body: () =>
      notice(
        'Ban quản lý tổng hợp nhu cầu sửa nhà lưới sau đợt gió mùa đầu tiên, nhận hồ sơ đến hết ngày 17 tháng trước.',
        'Hộ cần sửa ghi diện tích, số luống và hạng mục cần thay: lưới rách, khung yếu hay máng thoát nước. Đợt đăng ký đã khép lại, danh sách được chuyển cho nhóm thợ của làng.',
      ),
  },
  {
    key: 'giong-vu-thu',
    category: 'chinh-sach-ho-tro',
    daysAgo: 50,
    image: 'stage-soil',
    title: () => 'Hỗ trợ cây giống cho các hộ mới vào nghề',
    window: (c) => ({ from: c.at(-50, '00:00'), to: c.at(-35, '17:00') }),
    body: () =>
      notice(
        'Các hộ mới trồng hoa dưới hai năm được nhận hỗ trợ cây giống cúc và cát tường cho vụ thu.',
        'Mỗi hộ nhận tối đa 300 cây, kèm hướng dẫn xuống giống tại ruộng. Danh sách đã chốt và việc phát giống đã xong.',
      ),
  },
  {
    key: 'ho-so-ban-do',
    category: 'chinh-sach-ho-tro',
    daysAgo: 74,
    image: 'hoa-mi-hands',
    title: () => 'Hoàn thiện hồ sơ nhà vườn để lên bản đồ làng',
    body: () =>
      notice(
        'Hồ sơ nhà vườn đầy đủ giúp khách tìm thấy bạn trên bản đồ và đọc được câu chuyện của vườn.',
        'Bạn cần điền địa chỉ, chọn vị trí trên bản đồ, thêm ít nhất bốn ảnh vườn và ghi giờ đón khách nếu có. Hồ sơ gửi lên được Ban quản lý xem trong vài ngày làm việc.',
        '## Những phần khách hay xem nhất\n- Ảnh luống hoa và ảnh đôi tay làm việc.\n- Giờ mở cửa và các hoạt động đón khách.\n- Các lứa đang trồng, kèm ngày dự kiến thu hoạch.',
      ),
  },
  {
    key: 'cho-hoa-t9',
    category: 'chinh-sach-ho-tro',
    daysAgo: 100,
    image: 'scene-wholesale',
    title: () => 'Đăng ký gian hàng phiên chợ hoa cuối tuần tháng 9',
    window: (c) => ({ from: c.at(-104, '00:00'), to: c.at(-94, '17:00') }),
    body: () =>
      notice(
        'Phiên chợ hoa cuối tuần tháng 9 nhận đăng ký gian hàng miễn phí cho các hộ trong làng.',
        'Mỗi gian rộng hai mét, hộ ghi loại hoa mang đến để Ban quản lý chia vị trí hợp lý. Đợt đăng ký đã kết thúc.',
      ),
  },
  {
    key: 'tap-huan-an-toan',
    category: 'chinh-sach-ho-tro',
    daysAgo: 106,
    image: 'news-sprayer',
    title: () => 'Tập huấn sử dụng bình phun và đồ bảo hộ',
    window: (c) => ({ from: c.at(-108, '08:00'), to: c.at(-108, '11:00') }),
    body: () =>
      notice(
        'Buổi tập huấn hướng dẫn cách dùng bình phun, đeo khẩu trang và găng đúng cách đã diễn ra sáng thứ Bảy.',
        'Các hộ tham dự được hướng dẫn chọn thời điểm phun, tránh phun lúc nắng gắt và cất bình sau khi rửa sạch.',
      ),
  },

  // ---------- Thời tiết, sâu bệnh ----------
  {
    key: 'ret-dam',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 0,
    image: 'news-cold-covers',
    pinned: true,
    title: () => 'Rét đậm cuối tuần: che phủ luống cúc trước 17:00',
    window: (c) => ({ from: c.at(0, '07:00'), to: c.at(4, '09:00') }),
    body: (c) =>
      notice(
        `Không khí lạnh tăng cường từ chiều nay, nhiệt độ đêm xuống dưới 12 độ đến sáng ${c.day(4).long}.`,
        '## Việc cần làm trước 17:00\n- Che phủ luống cúc đang vào nụ và cây giống mới xuống khay bằng nilon trắng hoặc lưới.\n- Tưới thấm buổi trưa để đất giữ nhiệt tốt hơn, không tưới chiều tối.\n- Cuối ngày kiểm tra các nhà lưới, đóng cửa gió phía bắc.',
        'Sau khi trời ấm lên, mở che từ 9 giờ sáng để tránh ẩm đọng gây đốm lá. Hộ có lứa sắp cắt nên ghi tình trạng nụ vào nhật ký.',
      ),
  },
  {
    key: 'khong-khi-lanh',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 1,
    image: 'cuc-flower-05',
    title: (c) => `Dự báo không khí lạnh mạnh từ ${c.day(6).long}`,
    window: (c) => ({ from: c.at(6, '00:00'), to: c.at(9, '23:59') }),
    body: (c) =>
      notice(
        `Dự báo đợt không khí lạnh mạnh hơn sẽ đến vào ${c.day(6).long}, nhiệt độ ban đêm có thể xuống gần 10 độ.`,
        'Hoa ly, cát tường và đồng tiền chịu lạnh kém hơn cúc, cần được che sớm. Cây giống trong khay nên chuyển vào nhà lưới có mái. Ban quản lý sẽ cập nhật cấp độ rét trước một ngày.',
      ),
  },
  {
    key: 'mua-lon',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 8,
    image: 'news-rain-net-house',
    title: () => 'Mưa lớn hai ngày: khơi rãnh thoát nước cho luống ly',
    window: (c) => ({ from: c.at(-8, '00:00'), to: c.at(-6, '23:59') }),
    body: () =>
      notice(
        'Hai ngày mưa lớn làm đọng nước ở các luống thấp, củ ly và đồng tiền dễ thối cổ rễ nếu không thoát kịp.',
        'Các hộ nên khơi rãnh quanh luống, kê cao chân khay ươm và hạn chế bón phân đạm sau mưa. Đợt mưa đã ngớt từ hôm qua.',
      ),
  },
  {
    key: 'nang-nong',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 19,
    image: 'stage-watering',
    title: () => 'Nắng gắt đầu thu: che lưới cho cây giống và cúc con',
    window: (c) => ({ from: c.at(-24, '00:00'), to: c.at(-20, '23:59') }),
    body: () =>
      notice(
        'Mấy ngày nắng gắt giữa trưa làm lá cây giống cháy mép, các hộ che lưới từ 10 giờ đến 15 giờ.',
        'Tưới sáng sớm và chiều muộn, không tưới giữa trưa. Đợt nắng đã qua, lưới che có thể gỡ vào ban đêm cho cây thông thoáng.',
      ),
  },
  {
    key: 'dom-la',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 18,
    image: 'news-leaf-spot',
    title: () => 'Đốm lá trên cúc mùa lạnh: nhận biết sớm và xử lý',
    body: () =>
      notice(
        'Đốm lá thường xuất hiện khi ẩm kéo dài và lá ướt qua đêm, bắt đầu từ lá gần gốc rồi lan lên trên.',
        'Vết đốm nâu nhỏ có quầng vàng, về sau liền thành mảng. Nếu để lâu, lá khô sớm và nụ nhỏ hơn bình thường.',
        '## Cách xử lý thông thường\n- Tỉa lá bệnh ở gốc, đưa ra khỏi ruộng, không vứt xuống rãnh.\n- Giãn luống, mở cửa nhà lưới để không khí lưu thông.\n- Tưới vào gốc vào buổi sáng, tránh làm ướt lá lúc chiều tối.\n- Ghi lô và ngày phát hiện vào nhật ký để theo dõi.',
        'Khi bệnh lan rộng, hỏi cán bộ khuyến nông hoặc đại lý có chuyên môn về loại thuốc và liều lượng phù hợp; bài này không thay cho hướng dẫn trên nhãn của sản phẩm.',
      ),
  },
  {
    key: 'ray-mem',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 35,
    image: 'news-sticky-traps',
    title: () => 'Rầy mềm xuất hiện ở Xóm Bãi: kiểm tra mặt dưới lá',
    window: (c) => ({ from: c.at(-35, '00:00'), to: c.at(-28, '23:59') }),
    body: () =>
      notice(
        'Vài hộ ở Xóm Bãi ghi nhận rầy mềm bám ngọn cúc và nụ non, cần kiểm tra mặt dưới lá mỗi sáng.',
        'Treo bẫy dính vàng giữa luống ở độ cao ngọn cây giúp phát hiện sớm. Nếu mật độ còn thấp, tỉa ngọn bị hại và theo dõi tiếp trước khi dùng thuốc. Đợt cảnh báo này đã kết thúc sau khi số bẫy ghi nhận giảm.',
      ),
  },
  {
    key: 'gio-mua',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 54,
    image: 'stage-netting',
    title: () => 'Gió mùa đông bắc đầu mùa: giằng lưới đỡ và cửa nhà lưới',
    window: (c) => ({ from: c.at(-54, '00:00'), to: c.at(-50, '23:59') }),
    body: () =>
      notice(
        'Gió mùa đông bắc đầu mùa mạnh lên ở cấp 5, cấp 6, dễ làm nghiêng cúc cao và xé lưới nhà lưới.',
        'Các hộ giằng thêm lưới đỡ ở hai đầu luống, buộc chặt dây mái và đóng cửa phía bắc. Đợt gió đã suy yếu từ sáng thứ Tư.',
      ),
  },
  {
    key: 'sau-xanh',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 80,
    image: 'hong-flower-04',
    title: () => 'Sâu xanh ăn nụ hồng: cách bẫy và kiểm tra',
    window: (c) => ({ from: c.at(-80, '00:00'), to: c.at(-74, '23:59') }),
    body: () =>
      notice(
        'Sâu xanh ăn nụ hồng non xuất hiện rải rác ở các vườn hồng, ban ngày chúng ẩn dưới lá.',
        'Kiểm tra nụ vào sáng sớm, bắt sâu bằng tay khi mật độ thấp. Đợt cảnh báo kéo dài một tuần và đã kết thúc.',
      ),
  },
  {
    key: 'mua-dong',
    category: 'thoi-tiet-sau-benh',
    daysAgo: 99,
    image: 'scene-net-house',
    title: () => 'Dự báo mưa dông cuối tháng 8: gia cố nhà lưới',
    window: (c) => ({ from: c.at(-104, '00:00'), to: c.at(-100, '23:59') }),
    body: () =>
      notice(
        'Dự báo mưa dông kèm gió giật cuối tháng 8, các hộ cần gia cố mái và cửa nhà lưới.',
        'Đợt mưa dông đã qua, các nhà lưới đều an toàn.',
      ),
  },

  // ---------- Thông báo chung: thông báo ----------
  {
    key: 'cho-chieu',
    category: 'thong-bao-chung',
    daysAgo: 5,
    image: 'scene-night-market',
    title: (c) => `Chợ hoa mở thêm phiên chiều ${c.day(c.next(6, 3)).long}`,
    window: (c) => ({ from: c.at(c.next(6, 3), '15:00'), to: c.at(c.next(6, 3), '19:00') }),
    body: (c) =>
      notice(
        `Chợ hoa đầu làng mở thêm phiên chiều từ 15:00 đến 19:00 ${c.day(c.next(6, 3)).long} cho các đơn lẻ.`,
        'Các hộ có hoa mang đến lúc 14:00 để xếp gian. Khách mua lẻ nên đi xe nhỏ vì lối vào hẹp, chừa đường cho xe chở hoa.',
      ),
  },
  {
    key: 'hop-vu-thu',
    category: 'thong-bao-chung',
    daysAgo: 7,
    image: 'news-village-lane',
    title: (c) => `Họp mặt tổng kết vụ thu, ${c.day(c.next(0, 3)).long}`,
    window: (c) => ({ from: c.at(c.next(0, 3), '19:30'), to: c.at(c.next(0, 3), '21:00') }),
    body: (c) =>
      notice(
        `Họp mặt tổng kết vụ thu diễn ra 19:30 ${c.day(c.next(0, 3)).long} tại điểm sinh hoạt Xóm Giữa, mời mỗi hộ một đại diện.`,
        'Nội dung: sản lượng vụ thu, kế hoạch vụ Tết, lịch cấp điện nước tháng chạp và đề xuất của các hộ. Hộ có ý kiến xin gửi trước cho Ban quản lý.',
      ),
  },

  // ---------- Thông báo chung: bài kể chuyện (thân bài đầy đủ) ----------
  {
    key: 'mot-dem',
    category: 'thong-bao-chung',
    daysAgo: 2,
    image: 'stage-lights',
    title: () => 'Một đêm theo ánh đèn ruộng cúc',
    body: () =>
      notice(
        'Khi trời tối, những hàng đèn trên ruộng cúc tạo nên một nhịp sáng rất riêng, và với người trồng đó là công việc chứ không phải cảnh đẹp.',
        'Cúc là loài hoa phản ứng với độ dài ngày. Muốn hoa nở đúng dịp Tết hay 20/11, người trồng phải kéo dài buổi sáng của cây bằng ánh đèn, rồi cắt đèn đúng ngày để nụ chuyển sang giai đoạn phân hóa.',
        '## Đèn bật khi nào, tắt khi nào\nPhần lớn các hộ bật đèn từ lúc chạng vạng đến khoảng 22 giờ, tùy giống và độ tuổi của cây. Giống cúc pha lê cần số đêm chiếu sáng khác với cúc mâm xôi, nên mỗi lô có một lịch riêng.',
        '- Bóng sợi đốt hoặc đèn tiết kiệm đặt cách nhau chừng hai mét.\n- Dây điện treo cao hơn ngọn cây khoảng nửa mét.\n- Mỗi luống có cầu dao riêng để dễ tắt khi cần.',
        'Chủ vườn thường đi dọc luống vào lúc tối hẳn để xem bóng nào hỏng, đoạn nào tối. Một bóng cháy giữa luống có thể làm cả hàng cây nụ chậm vài ngày so với cây xung quanh.',
        '> Đèn sáng đều quan trọng hơn đèn sáng mạnh. Cây không đếm lux, chỉ đếm giờ.',
        'Nhật ký trên vBloom ghi lại cả thời gian thắp đèn của từng lô. Khi mở trang lô, bạn có thể đọc ngày thắp đèn, ngày ngừng đèn và những lần kiểm tra nụ trước khi hoa được cắt.',
      ),
  },
  {
    key: 'bo-qr',
    category: 'thong-bao-chung',
    daysAgo: 6,
    image: 'stage-bundling',
    title: () => 'Từ luống hoa đến một bó mang mã QR',
    body: () =>
      notice(
        'Một bó hoa chỉ cho thấy khoảnh khắc đã nở, còn mã lô dẫn bạn về những ngày trước đó trên luống.',
        'Khi một lứa hoa được tạo trên vBloom, nó nhận một mã lô dạng TT-2610-0123, gồm tháng bắt đầu và số thứ tự. Mọi sản phẩm thuộc cùng lô dùng chung một mã QR, vì chúng cùng đến từ một luống và cùng một lịch chăm sóc.',
        '## Quét mã, đọc gì\n- Ngày xuống giống và ngày dự kiến thu hoạch.\n- Các mốc chăm sóc theo thứ tự, mỗi mốc có ảnh nếu nhà vườn chụp.\n- Câu chuyện của vườn và cách liên hệ.',
        'Nếu không quét được, bạn nhập mã in trên tem vào trang Tra cứu lô hoa. Lô đã thu hoạch xong vẫn đọc được; lô bị gỡ khỏi công khai sẽ báo rõ lý do thay vì hiện một trang trống.',
        'Với người trồng, việc ghi mốc không tốn nhiều thời gian: một dòng mô tả, một tấm ảnh chụp ngay tại luống. Nhưng sau vài lứa, tập nhật ký ấy trở thành cách chứng minh hoa của mình được chăm thế nào.',
        'Tem in có khung răng cưa tròn ghi mã lô và QR. Các hộ nên dán tem ở thân bó, nơi khách dễ thấy nhất, thay vì giấu trong thùng.',
      ),
  },
  {
    key: 'ghe-vuon',
    category: 'thong-bao-chung',
    daysAgo: 10,
    image: 'scene-visit',
    title: () => 'Ghé vườn vào sáng sớm: những điều nên biết',
    body: () =>
      notice(
        'Sáng sớm là lúc nhà vườn tưới, kiểm tra cây và phân loại hoa, nên khách đến cần biết cách đi để không làm vướng việc.',
        'Mỗi vườn có giờ đón khách riêng, ghi trên hồ sơ và bản đồ. Nhiều nhà mở từ 6 giờ nhưng chỉ nhận nhóm nhỏ; đi nhóm trên mười người nên liên hệ trước.',
        '## Đi thế nào cho phải lẽ\n- Đi giày dễ vệ sinh, bước theo lối giữa luống.\n- Xin phép trước khi chụp người đang làm việc.\n- Không hái nụ, không bước qua luống, không dắt thú cưng vào ruộng.\n- Rửa tay nếu vừa chạm hoa ở vườn khác, để không mang bệnh qua.',
        'Nhiều vườn cho khách tự tay cắt vài cành hoặc học bó hoa với mức phí nhỏ; hãy hỏi giá trước và mang theo tiền lẻ.',
        'Nếu vườn đang tạm ngưng đón khách, hồ sơ sẽ ghi rõ ngày mở lại. Đừng đến khi chưa được báo, vì vườn có thể đang làm đất hoặc thu hoạch lớn.',
      ),
  },
  {
    key: 'hoa-mi',
    category: 'thong-bao-chung',
    daysAgo: 14,
    image: 'hoa-mi-flower-03',
    title: () => 'Cúc họa mi và khoảng trắng đầu mùa',
    body: () =>
      notice(
        'Những cánh trắng nhỏ khiến cúc họa mi được chú ý mỗi khi trời chuyển lạnh, nhưng phía sau là công chăm không nhỏ.',
        'Họa mi có cành mảnh, hoa nhỏ nên cần trồng dày vừa phải để cành thẳng mà không ngả vì thiếu sáng. Người trồng chia ruộng thành nhiều đợt cách nhau hai tuần, để tuần nào cũng có hoa giao.',
        '## Cắt và bó\nHoa được cắt khi khoảng ba phần tư số bông trên cành đã nở. Cành sau cắt nghỉ trong nước sạch ở nơi mát rồi mới bó, vì bó ngay sẽ làm cánh thâm.',
        'Dáng cành tự nhiên hợp với bó mộc, nhưng khi vận chuyển cần giữ gốc ẩm và tránh ép cánh. Một thùng đóng chặt có thể làm cả bó dập chỉ sau một quãng đường ngắn.',
        'Trong danh mục, bạn lọc Cúc họa mi và đọc quy cách, số cành mỗi bó và ngày cập nhật giá. Giá hiển thị là giá tham khảo; đơn sỉ vẫn nên hỏi lại nhà vườn.',
      ),
  },
  {
    key: 'nu-ly',
    category: 'thong-bao-chung',
    daysAgo: 18,
    image: 'stage-lily-buds',
    title: () => 'Những nụ ly trong nhà lưới',
    body: () =>
      notice(
        'Ly là loài hoa kén nơi trồng: cần đất thoát nước, nhiệt độ mát và một mái che đủ để nụ không bị mưa làm hỏng.',
        'Củ ly được ủ trước khi xuống luống, sau đó trồng sâu vừa phải để thân rễ bám chắc. Khi thân cao khoảng nửa mét, người trồng dựng lưới đỡ và bắt đầu theo dõi nụ.',
        '## Vì sao phải bọc nụ\nNụ ly lớn nhanh, cánh mỏng, dễ xước khi cọ vào lưới hoặc lá. Nhiều vườn bọc từng nụ bằng một lớp lưới mỏng để hạn chế xước và bụi.',
        '- Cắt khi nụ đã có màu nhưng chưa nở.\n- Bỏ nhị trước khi bán để phấn không làm bẩn cánh.\n- Xếp cành nằm ngang trong thùng, không dựng đứng.',
        'Mùi thơm của ly rất mạnh, nên các hộ thường để hoa nở ở nơi thoáng. Khách mua nên cắm ở chỗ có gió, tránh phòng kín.',
        'Ly nở lâu và là hoa chủ lực của mùa cưới và Tết, vì vậy các lứa thường được tính ngược từ ngày giao từ cả tháng trước.',
      ),
  },
  {
    key: 'chon-theo-lua',
    category: 'thong-bao-chung',
    daysAgo: 22,
    image: 'cuc-garden',
    title: () => 'Chọn hoa theo lứa thay vì chỉ theo một tấm ảnh',
    body: () =>
      notice(
        'Hai bó cúc cùng tên có thể rất khác nhau nếu chúng được trồng ở hai lứa, hai khu đất và hai thời điểm thu.',
        'Ảnh đẹp chỉ cho biết hoa nhìn ra sao vào một ngày. Lứa hoa cho biết nhiều hơn: giống nào, xuống giống tháng nào, đã qua những bước chăm sóc gì và dự kiến thu hoạch lúc nào.',
        '## Khi xem một lứa, nên đọc gì\n- Ngày bắt đầu và ngày dự kiến thu hoạch, để hình dung hoa đã đủ độ chưa.\n- Số mốc đã ghi, vì lứa nào có nhiều mốc thì người trồng theo dõi sát hơn.\n- Ảnh ở từng mốc, nhất là ảnh nụ và ảnh luống.',
        'Nếu cần hoa cho một dịp cụ thể, hãy chọn lứa có ngày thu rơi trước dịp đó vài ngày. Lứa vừa thu xong có hoa nhưng phải chờ lứa kế tiếp; lứa còn xa thì cần đặt trước.',
        'Khi nhà vườn đóng lô, trang vẫn giữ nguyên nhật ký. Bạn đọc lại được hoa nhà ấy đã được chăm ra sao trong các lứa cũ.',
      ),
  },
  {
    key: 'giu-canh',
    category: 'thong-bao-chung',
    daysAgo: 29,
    image: 'hong-hands',
    title: () => 'Cách giữ cành hoa sau khi nhận',
    body: () =>
      notice(
        'Hoa cắt tươi bền hay không phụ thuộc phần lớn vào mười phút đầu sau khi bạn nhận về.',
        'Việc đầu tiên là cắt vát gốc khoảng hai phân và đặt ngay vào nước sạch. Tránh cắt dưới vòi nước vì sẽ kéo bọt khí vào cuống, làm hoa hút nước kém.',
        '## Một lọ hoa bền hơn nhờ',
        '- Bỏ hết lá ngập trong nước để nước khỏi thối.\n- Thay nước mỗi hai ngày và cắt lại gốc một lần.\n- Để lọ nơi mát, xa quả chín và ánh nắng trực tiếp.\n- Hoa ly cần bỏ nhị; hoa hồng nên tỉa gai ở phần ngập nước.',
        'Với cúc và cát tường, một ít đường pha loãng trong nước có thể giúp nụ nở đều. Với thược dược, hãy nhúng nhanh gốc vào nước ấm trước khi cắm.',
        'Hoa mua từ vườn thường còn nụ chưa nở, nên hãy để chúng hé dần thay vì ép nở bằng nước nóng.',
      ),
  },
  {
    key: 'violet',
    category: 'thong-bao-chung',
    daysAgo: 36,
    image: 'violet-flower-02',
    title: () => 'Sắc violet trong lứa hoa mùa lạnh',
    body: () =>
      notice(
        'Violet trồng trong làng thuộc họ cải, mùi thơm nhẹ và cành thẳng, hoàn toàn khác với violet châu Phi bán trong chậu nhỏ.',
        'Vườn chia luống theo màu: tím sẫm, tím nhạt, hồng và trắng. Mỗi màu xuống giống cách nhau một tuần để hoa ra liên tục suốt mùa lạnh, thay vì dồn vào một đợt.',
        '## Chăm cho cành thẳng\nHoa này sợ úng và sợ nắng gắt, nên luống được vun cao, tưới gốc vào buổi sáng. Khi cành cao khoảng ba mươi phân, người trồng tỉa nhánh yếu để dồn dinh dưỡng cho cành chính.',
        'Thu hoạch khi khoảng một phần ba số hoa trên cành đã nở. Cành cắt xong được xếp thẳng, vì ngọn violet rất dễ gãy.',
        'Mùa lạnh là lúc violet đẹp nhất. Từ giữa tháng 11 đến hết tháng 1, nhiều vườn có đủ bốn màu cùng lúc.',
      ),
  },
  {
    key: 'loa-ken',
    category: 'thong-bao-chung',
    daysAgo: 44,
    image: 'loa-ken-flower-01',
    title: () => 'Loa kèn: câu chuyện từ củ giống',
    body: () =>
      notice(
        'Nghề trồng loa kèn bắt đầu từ củ giống: củ khỏe thì cây khỏe, củ yếu thì cả luống chậm.',
        'Sau mỗi vụ, người trồng chọn củ chắc, không trầy, phơi nơi mát vài tuần rồi cất vào cát khô. Củ chưa đủ nghỉ mà xuống đất sớm thường nảy mầm không đều.',
        '## Đất cao và thoát nước\nLoa kèn sợ ngập. Mảnh đất cao nhất của vườn luôn dành cho loa kèn, luống được vun cao và có rãnh sâu hai bên.',
        '- Xuống củ sâu bằng hai lần chiều cao củ.\n- Dựng lưới đỡ khi cây cao nửa mét.\n- Theo dõi nụ từng ngày khi cây gần cắt.',
        'Loa kèn đẹp nhất khi nụ đã rõ màu mà chưa nở hết; cắt đúng lúc là tay nghề. Cắt quá sớm thì nụ không nở, cắt quá muộn thì không chịu nổi quãng đường.',
        'Vụ loa kèn kéo dài từ tháng ba đến tháng năm; nhiều khách đặt từ cuối năm cho các dịp lễ đầu xuân.',
      ),
  },
  {
    key: 'thuoc-duoc',
    category: 'thong-bao-chung',
    daysAgo: 52,
    image: 'thuoc-duoc-flower-02',
    title: () => 'Thược dược và những lớp cánh mùa đông xuân',
    body: () =>
      notice(
        'Thược dược nở nhiều lớp cánh nên đẹp nhưng dễ dập, từ lúc cắt đến lúc về tay khách đều phải nhẹ tay.',
        'Mỗi cây cần một cọc đỡ riêng, vì hoa nặng và thân rỗng dễ gãy khi có gió. Người trồng buộc cành bằng dây mềm ở hai điểm, không siết chặt để thân còn đường dẫn nước.',
        '## Màu sắc theo vụ\nMùa lạnh thược dược nở chậm, màu lên đậm hơn. Nhiều khách quen thích hoa vụ đông vì cánh dày và bền, dù số lượng ít hơn vụ xuân.',
        'Khi thu hoạch, hoa được cắt lúc nụ vừa hé rồi nhúng gốc vào nước ngay. Thùng đóng gói chỉ xếp một lớp, không chồng, để cánh không bị đè.',
        'Hoa cắm bình giữ được ba đến năm ngày. Để lâu hơn, hãy cắt gốc mỗi ngày và để nơi mát.',
      ),
  },
  {
    key: 'duong-di',
    category: 'thong-bao-chung',
    daysAgo: 60,
    image: 'dong-tien-garden',
    title: () => 'Đường đi và lối làm việc trong nhà vườn',
    body: () =>
      notice(
        'Mỗi vườn trong làng có lối đi riêng giữa các luống, và lối ấy được vạch ra để vừa chăm sóc vừa tránh giẫm lên rễ cây.',
        'Lối giữa luống rộng khoảng bốn mươi phân, đủ cho một người đi lại và một xe đẩy nhỏ. Khu thu hoạch nằm ở cuối luống, gần nhà sơ chế, để hoa cắt xong được đưa vào nơi mát ngay.',
        '## Cách một vườn tổ chức một ngày\n- Sáng sớm: tưới và kiểm tra cây.\n- Gần trưa: cắt hoa, phân loại theo chiều dài.\n- Chiều: bó, đóng gói và ghi nhật ký lô.',
        'Khách đến thăm được mời đi theo lối này, không đi tắt qua luống. Nhiều vườn đặt biển nhỏ chỉ đường, hoặc có người dẫn nếu đi nhóm đông.',
      ),
  },
  {
    key: 'mua-tet',
    category: 'thong-bao-chung',
    daysAgo: 68,
    image: 'scene-tet',
    title: () => 'Chuẩn bị mùa hoa Tết từ những ngày chưa nở',
    body: () =>
      notice(
        'Hoa Tết nở trong ba tuần cuối năm nhưng công việc bắt đầu từ ba tháng trước, ngay khi ruộng còn là đất trống.',
        'Cúc, ly, đồng tiền và thược dược là bốn loại hoa được đặt nhiều nhất. Mỗi loại có thời gian sinh trưởng khác nhau nên lịch xuống giống được tính ngược từ ngày giao dự kiến.',
        '## Những việc nên làm sớm\n- Chốt số lượng và loại hoa với khách quen từ tháng 10.\n- Đặt khay ươm, giấy gói, thùng carton trước khi giá tăng.\n- Kiểm tra hệ thống đèn, máy bơm và lưới đỡ.',
        'Lứa Tết là lứa đắt giá nhất trong năm nên rủi ro cũng lớn: một đợt rét, một đêm mất điện đều có thể làm lệch ngày nở. Nhà vườn thường để dư vài luống nở sớm hoặc muộn hơn để dự phòng.',
        'Nhật ký lô giúp khách theo dõi từng bước. Hộ nào ghi đủ mốc và ảnh thường được khách đặt lại ở vụ sau.',
      ),
  },
];
