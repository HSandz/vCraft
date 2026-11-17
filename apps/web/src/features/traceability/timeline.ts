/** Ngày lịch không qua múi giờ thiết bị; ngày bắt đầu là ngày 1. */
export function dayNumber(start: string, done: string) {
  return (
    Math.round((Date.parse(`${done}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) +
    1
  );
}
export function dayLabel(day: number) {
  return day > 0 ? `Ngày ${day}` : `Trước ngày bắt đầu ${1 - day} ngày`;
}
