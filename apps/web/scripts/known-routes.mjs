/**
 * Lấy các đường dẫn đã khai trong `src/app.tsx` để máy chủ biết URL nào có trang thật. Nhận mọi chuỗi có
 * dạng đường dẫn sau `const pageRoutes`; nhận thừa một chuỗi chỉ khiến URL đó trả 200 như trước, còn
 * bỏ sót sẽ thành 404 sai nên cố ý không siết chặt hơn.
 */
export function knownRoutePatterns(source) {
  const start = source.indexOf('const pageRoutes');
  if (start < 0) throw new Error('Không tìm thấy `const pageRoutes` trong app.tsx.');
  const paths = new Set();
  for (const [, path] of source.slice(start).matchAll(/'([a-z0-9-]+(?:\/:?[a-zA-Z0-9-]+)*)'/g)) {
    paths.add(path);
  }
  return [
    '^/$',
    ...[...paths].sort().map((path) => `^/${path.replace(/:[a-zA-Z0-9-]+/g, '[^/]+')}/?$`),
  ];
}
