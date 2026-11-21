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

/**
 * Chữ để so khớp gợi ý: bỏ dấu tiếng Việt (kể cả "đ" → "d"), thường hóa, gộp khoảng trắng.
 * "Cúc Họa Mi" và "cuc hoa mi" cho cùng kết quả, nên gõ không dấu vẫn tìm ra tên có dấu.
 */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lọc và xếp gợi ý theo chữ đã gõ (không phân biệt dấu và hoa thường): khớp đầu tên hoặc đầu một từ
 * lên trước, rồi khớp ở giữa; giữ thứ tự gốc trong cùng nhóm. Chữ trống trả về toàn bộ (cắt theo `limit`).
 */
export function matchOptions<T extends { label: string }>(
  query: string,
  options: readonly T[],
  limit = 8,
): T[] {
  const needle = fold(query);
  if (!needle) return options.slice(0, limit);
  const ranked: { option: T; rank: number }[] = [];
  for (const option of options) {
    const label = fold(option.label);
    const at = label.indexOf(needle);
    if (at < 0) continue;
    const rank = at === 0 ? 0 : label[at - 1] === ' ' ? 1 : 2;
    ranked.push({ option, rank });
  }
  return ranked
    .map((item, index) => ({ ...item, index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((item) => item.option);
}
