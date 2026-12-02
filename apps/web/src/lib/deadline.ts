/**
 * Khoảng thời gian còn lại tới một hạn, viết cho người đọc: "còn 3 ngày", "còn 5 giờ", "còn 20 phút",
 * "đã quá hạn". Làm tròn xuống để không hứa nhiều thời gian hơn thực có.
 */
export function remaining(deadline: string, now = Date.now()): { text: string; urgent: boolean } {
  const left = Date.parse(deadline) - now;
  if (left <= 0) return { text: 'đã quá hạn', urgent: true };
  const minutes = Math.floor(left / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days >= 2) return { text: `còn ${days} ngày`, urgent: false };
  if (hours >= 1) return { text: `còn ${hours} giờ`, urgent: true };
  return { text: `còn ${Math.max(1, minutes)} phút`, urgent: true };
}
