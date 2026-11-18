export const money = (value: number) => new Intl.NumberFormat('vi-VN').format(value) + '\u00a0đ';
export const unitName: Record<string, string> = {
  canh: 'cành',
  cay: 'cây',
  bo: 'bó',
  chau: 'chậu',
  lang: 'lẵng',
};
export function date(value: string | null | undefined) {
  if (!value) return 'Chưa cập nhật';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(value));
}
export const normalizePhone = (value: string) =>
  value.replace(/[\s.()-]/g, '').replace(/^(\+84|84(?=\d{9}$))/, '0');
export function parseVnd(value: string): number | null {
  const clean = value.trim();
  if (!/^(\d+|\d{1,3}(\.\d{3})+)$/.test(clean)) return null;
  const amount = Number(clean.replaceAll('.', ''));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}
/** Chỉ nhận đường dẫn nội bộ, tránh chuyển hướng ra website ngoài sau đăng nhập. */
export function safeReturn(value: string | null) {
  return value?.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : '/';
}
