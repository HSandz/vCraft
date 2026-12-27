/** Tham số trên đường dẫn chi tiết giữ bộ lọc, trang của danh sách nguồn để nút quay lại trả về đúng chỗ. */
export const LIST_RETURN = 've';

/**
 * Đích của liên kết quay lại danh sách. Chỉ nhận chuỗi truy vấn nội bộ (`?…`, không mảnh, không ký tự điều khiển)
 * rồi ghép vào đường dẫn danh sách cố định nên không thể dẫn ra trang khác hay website ngoài; người mở thẳng chi
 * tiết về danh sách mặc định.
 */
export function listBack(route: string, from: string | null | undefined) {
  return from && /^\?[^#\\\r\n]+$/.test(from) ? route + from : route;
}

/** Đường dẫn chi tiết từ một dòng danh sách, kèm chuỗi lọc hiện tại nếu có. */
export function detailFromList(route: string, id: string, search: string) {
  return search.startsWith('?') && search.length > 1
    ? `${route}/${id}?${LIST_RETURN}=${encodeURIComponent(search)}`
    : `${route}/${id}`;
}
