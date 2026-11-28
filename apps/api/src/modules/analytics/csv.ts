const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NEEDS_QUOTE = /[",\r\n]/;

/** Chuẩn hóa một ô CSV theo RFC 4180 và chặn công thức CSV injection. */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'bigint' ? value.toString() : String(value);
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }
  if (NEEDS_QUOTE.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Kết xuất bảng dữ liệu sang chuỗi CSV UTF-8 có BOM để mở chuẩn tiếng Việt trên Excel. */
export function buildCsv(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const lines = [headers.map((h) => escapeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
