import { formatLunarToday, upcomingFlowerOccasion, vnDateParts } from '../../lib/lunar';

const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** "Thứ Ba, 22/12/2026. Âm lịch 14 tháng Một, mai là Rằm tháng Một." */
export function adminDateLine(now = new Date()) {
  const { solarLabel, lunar } = formatLunarToday(now);
  const { year, month, day } = vnDateParts(now);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  const lunarDay = lunar.day <= 10 ? `mùng ${lunar.day}` : String(lunar.day);
  const occasion = upcomingFlowerOccasion(now);
  const soon =
    occasion && occasion.daysUntil <= 1
      ? `, ${occasion.daysUntil ? 'mai' : 'hôm nay'} là ${occasion.name}`
      : '';
  return `${weekday}, ${solarLabel}. Âm lịch ${lunarDay} ${lunar.monthLabel}${soon}.`;
}
