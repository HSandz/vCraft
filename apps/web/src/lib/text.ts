const NBSP = ' ';
const UNITS = 'cm|mm|kg|g|ml|cành|cây|bó|chậu|bầu|khay|lẵng|đ|%|ngày|giờ|phút|tuần|sản phẩm|bài';
const numberAndUnit = new RegExp(`(\\d(?:[\\d.,]*\\d)?) (${UNITS})(?![\\p{L}\\d])`, 'gu');

/**
 * Giữ số và đơn vị trên cùng một dòng bằng khoảng trắng không ngắt (TK-27): "50 cm", "20 cành",
 * "5.000 đ", "tháng 11". Chỉ đổi cách hiển thị; dữ liệu gốc không đổi.
 */
export function keepUnits(text: string): string {
  return text.replace(numberAndUnit, `$1${NBSP}$2`).replace(/\b(tháng|Th\.) (\d)/gu, `$1${NBSP}$2`);
}
