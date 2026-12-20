/**
 * Đường dẫn thuộc khu làm việc (có thanh bên). Dùng chung cho header, khung trang và cây route:
 * các route khớp được gom dưới một route khung `WorkspaceShell` để thanh bên không bị gỡ rồi dựng
 * lại mỗi lần chuyển mục.
 */
const WORKSPACE_PATH =
  /^\/(?:tai-khoan|thong-bao|hop-thu|don-mua|khach-hang|yeu-cau-bao-gia|don-hang|quan-ly|quan-tri|giao-hang|khieu-nai|ve-tham-quan|mo-nha-vuon)(?:\/|$)/;

export function isWorkspacePath(pathname: string): boolean {
  return WORKSPACE_PATH.test(pathname);
}
