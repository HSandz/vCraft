import type { VisitDay } from '../../modules/artisans/artisan-profile.entity.js';
import type { Product, ProductUnit } from '../../modules/catalog/catalog.entities.js';

export function scheduleFor(visit: string, category: number): (VisitDay | null)[] | null {
  if (visit === 'none') return null;
  return Array.from({ length: 7 }, (_, day) => {
    if (day === 0) return null;
    if (visit === 'closed') return day === 6 ? { open: '06:30', close: '11:00' } : null;
    if (visit === 'scheduled' && day !== 6) return null;
    return category % 2 === 0
      ? { open: '06:30', close: '17:30' }
      : { open: '07:00', close: day === 6 ? '11:30' : '16:30' };
  });
}

export function profileStory(story: string): string {
  return story.replace(
    / (?:Đây là nhà vườn|Câu chuyện, vị trí|Nhà vườn này|Tên người, lịch|Đây là câu chuyện|Hồ sơ và hình ảnh).*$/u,
    '',
  );
}

const NEWS_TEXT: Record<string, string> = {
  'Lịch cúp điện khu vực thôn Thượng tuần tới':
    'Các hộ cùng tuyến nội đồng rà soát nguồn dự phòng cho hệ thống tưới và đèn. Hãy trao đổi với nhóm phụ trách trước khi dời lịch chăm sóc lứa hoa.',
  'Giá giống và phân bón tháng này':
    'Giá cây giống cúc pha lê ít biến động. Khi tính giá theo khay, hỏi rõ số bầu, tỷ lệ cây khỏe và chi phí chở đến vườn.',
  'Chính sách hỗ trợ nhà lưới cho hộ trồng hoa':
    'Các hộ cần sửa nhà lưới có thể ghi lại diện tích, số luống và hạng mục cần thay. Ghi rõ phần lưới rách, khung yếu và máng thoát nước để dễ đối chiếu nhu cầu.',
  'Chợ hoa đêm Tây Tựu mở thêm khung giờ cuối tuần':
    'Những ngày cuối tuần, các vườn thường dành thời gian cuối buổi chiều để gom bó và xếp hàng giao. Hỏi giờ nhận hoa trước khi tới và chừa lối cho xe vào ruộng.',
  'Lịch cúp điện đã kết thúc tuần trước':
    'Nhóm trồng hoa đã kiểm tra lại đường cấp điện và máy bơm sau đợt bảo dưỡng. Các hộ có thể rà lại đồng hồ tưới và ghi chép những lứa đã đổi lịch chăm.',
};

export function newsBody(title: string, body: string): string {
  return (
    NEWS_TEXT[title] ??
    body
      .replace('Tình huống nội bộ minh họa: một số', 'Một số')
      .replace('BQL minh họa việc tổng hợp', 'Ban quản lý tổng hợp')
      .replace('vị trí minh họa', 'vị trí vườn')
      .replace(
        'Bộ ảnh demo phân biệt dạng cánh nhọn, pompon và đại đóa; các ảnh minh họa được tạo riêng thay cho ảnh lặp sai màu.',
        'Khi chọn cành, hãy phân biệt dạng cánh nhọn, pompon và đại đóa để ước lượng kích thước bó.',
      )
      .replace(
        'Trong bộ dữ liệu demo, lứa cúc trọng tâm giữ cùng một mã QR qua các lần mở trang.',
        'Một lứa cúc dùng chung một mã QR trên các bó.',
      )
      .replace(
        'BQL trong tình huống demo hướng dẫn hộ hoàn thiện hồ sơ, không cấp chứng nhận canh tác thông qua một ảnh.',
        'Ban quản lý có thể hướng dẫn bổ sung hồ sơ và đối chiếu chứng nhận.',
      )
      .replace(
        'Không dùng ảnh minh họa AI làm bằng chứng cho chứng nhận hoặc địa chỉ.',
        'Giữ minh chứng địa chỉ và chứng nhận trong hồ sơ riêng.',
      )
      .replace(' Không sử dụng nội dung demo để quyết định thuốc hoặc liều lượng.', '')
      .replace(' hoặc dùng thuốc theo số liệu minh họa', '')
      .split('\n\n')
      .filter((paragraph) => !/minh họa|demo|ví dụ/iu.test(paragraph))
      .join('\n\n')
  );
}

export const originalNewsTitles: Record<string, string> = {
  'Lịch cúp điện khu vực thôn Thượng tuần tới': 'Chuẩn bị nguồn dự phòng cho đèn và máy bơm',
  'Chính sách hỗ trợ nhà lưới cho hộ trồng hoa': 'Tổng hợp nhu cầu sửa nhà lưới',
  'Chợ hoa đêm Tây Tựu mở thêm khung giờ cuối tuần': 'Nhận hoa ở vườn vào cuối tuần',
  'Lịch cúp điện đã kết thúc tuần trước': 'Kiểm tra máy bơm sau khi bảo dưỡng',
};

export function seedSale(product: Product, variation: number) {
  const { form } = product;
  const unit: ProductUnit =
    form === 'cut' ? 'canh' : form === 'arrangement' ? 'bo' : form === 'seedling' ? 'cay' : 'chau';
  const label = { canh: 'cắt cành', bo: 'bó', cay: 'cây giống', chau: 'chậu' }[unit];
  const range = {
    canh: [4, 27, 500],
    bo: [8, 38, 10000],
    cay: [3, 18, 1000],
    chau: [6, 20, 10000],
  }[unit];
  const [min, choices, adjustment] = range;
  return {
    form,
    unit,
    label,
    bundleSize: unit === 'bo' ? 10 : null,
    referencePrice: (min! + (variation % choices!)) * adjustment!,
  };
}
