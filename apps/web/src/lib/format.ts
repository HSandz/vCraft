export const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + '\u00a0đ';
/** Số một chữ số thập phân theo cách viết tiếng Việt: 4,5. */
export const decimal = (value: number) =>
  value.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Thời gian phản hồi: dưới một phút không ghi “0 phút”. */
export const responseTime = (minutes: number) =>
  minutes < 1
    ? 'dưới 1 phút'
    : minutes < 60
      ? `${Math.round(minutes)} phút`
      : `${Math.round(minutes / 60)} giờ`;
export function bundleNote(unit: string, size: number | null | undefined) {
  return unit === 'bo' && size ? ` · 1 bó = ${size} cành` : '';
}

export const unitName: Record<string, string> = {
  canh: 'cành',
  cay: 'cây',
  hop: 'hộp',
  bo: 'bó',
  chau: 'chậu',
  lang: 'lẵng',
};
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const vnParts = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
function vnFields(value: string) {
  const part = Object.fromEntries(
    vnParts.formatToParts(new Date(value)).map(({ type, value: text }) => [type, text]),
  );
  return { day: `${part.day}/${part.month}/${part.year}`, time: `${part.hour}:${part.minute}` };
}
/** Ngày hiển thị duy nhất của ứng dụng: dd/mm/yyyy theo giờ Việt Nam (ngày lịch YYYY-MM-DD giữ nguyên ngày). */
export function date(value: string | null | undefined) {
  if (!value) return 'Chưa cập nhật';
  if (DAY_ONLY.test(value)) return value.split('-').reverse().join('/');
  return vnFields(value).day;
}
/** Thời điểm có giờ phút: "HH:mm dd/mm/yyyy" theo giờ Việt Nam, dùng cho hạn nhận chào giá và mốc có giờ. */
export function dateTime(value: string | null | undefined, empty = 'Chưa cập nhật') {
  if (!value) return empty;
  const { day, time } = vnFields(value);
  return `${time} ${day}`;
}
/** Giá trị cho ô `datetime-local` (YYYY-MM-DDTHH:mm) theo giờ Việt Nam; chuỗi rỗng khi chưa có thời điểm. */
export function dayTimeInVietnam(value: string | null | undefined) {
  if (!value) return '';
  return new Date(Date.parse(value) + 7 * 3_600_000).toISOString().slice(0, 16);
}
/** Ngày lịch Việt Nam (YYYY-MM-DD) của một thời điểm. */
export const vnDay = (value: string | Date) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value));
export const normalizePhone = (value: string) =>
  value.replace(/[\s.()-]/g, '').replace(/^(\+84|84(?=\d{9}$))/, '0');
export function parseVnd(value: string): number | null {
  const clean = value.trim();
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(clean)) return null;
  const amount = Number(clean.replaceAll('.', ''));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}
/**
 * Chữ trong ô nhập tiền hợp lệ: chỉ giữ chữ số rồi nhóm hàng nghìn bằng dấu chấm, nên "3.200" và "3200"
 * cùng thành "3.200" (3.200 đồng). Chỉ gọi hàm này với chữ đã qua {@link moneyAmount}; chữ có dấu phân cách
 * sai nhóm ("3.20") phải được báo lỗi chứ không được đổi lặng lẽ thành số khác.
 */
export function moneyText(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
/**
 * Số đồng nguyên dương của chữ trong ô tiền, hoặc null nếu trống, bằng 0 hay sai định dạng. Chấp nhận
 * "3200", "3.200", "1.200.000" (dấu chấm hoặc phẩy chỉ là ngăn cách hàng nghìn, mỗi nhóm đúng ba chữ số,
 * khoảng trắng bị bỏ qua); "3.20" hay "3,5" không phải số tiền hợp lệ nên trả null.
 */
export const moneyAmount = (raw: string): number | null =>
  parseVnd(raw.replace(/\s/g, '').replaceAll(',', '.'));
/** Chữ có khớp dạng số tiền nguyên (chưa xét bằng 0): chữ số liền hoặc nhóm ba chữ số cách bằng dấu chấm/phẩy. */
export const isMoneyShape = (raw: string) =>
  /^(\d+|\d{1,3}([.,]\d{3})+)$/.test(raw.replace(/\s/g, ''));
/** Chỉ nhận đường dẫn nội bộ, tránh chuyển hướng ra website ngoài sau đăng nhập. */
export function safeReturn(value: string | null) {
  return value?.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/';
}
/** Số đồng kèm “đ” (cùng ký hiệu với `money`), khoảng trắng không ngắt để ký hiệu không rơi xuống dòng riêng. */
export const vnd = (amount: string) => `${BigInt(amount).toLocaleString('vi-VN')}\u00a0đ`;
