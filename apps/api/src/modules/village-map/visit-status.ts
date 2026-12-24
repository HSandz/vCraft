import { vnDate, vnMinutes, vnWeekday } from '../../common/dates.js';
import type { ArtisanProfile, VisitDay } from '../artisans/artisan-profile.entity.js';

export type VisitState = 'open' | 'closed' | 'paused' | 'none';

export interface VisitStatus {
  state: VisitState;
  label: string;
  /** Giờ mở cửa của hôm nay, ví dụ "08:00–17:00", hoặc null nếu nghỉ. */
  todayHours: string | null;
}

const DAY_NAMES = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const isValidTime = (value: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Lần mở cửa kế tiếp, ví dụ "Thứ bảy 08:00"; null nếu không có lịch nào. */
function nextOpening(
  schedule: (VisitDay | null)[],
  weekday: number,
  minutes: number,
): string | null {
  for (let step = 0; step < 8; step++) {
    const day = (weekday + step) % 7;
    const slot = schedule[day];
    if (!slot) continue;
    if (step === 0 && toMinutes(slot.open) <= minutes) continue;
    const prefix = step === 0 ? 'hôm nay' : step === 1 ? 'ngày mai' : DAY_NAMES[day];
    return `${prefix} lúc ${slot.open}`;
  }
  return null;
}

/** Còn tạm ngưng hay không: tới ngày mở lại thì lịch thường tự có hiệu lực, vườn không phải nhớ bật lại. */
export const visitPausedNow = (
  profile: Pick<ArtisanProfile, 'visitPaused' | 'visitReopenOn'>,
  now: Date,
): boolean =>
  profile.visitPaused && !(profile.visitReopenOn && profile.visitReopenOn <= vnDate(now));

/**
 * Trạng thái tham quan tính tại thời điểm xem theo giờ Việt Nam (SRS 7.7, QĐ-11); không lưu.
 * Đồng hồ được truyền vào để kiểm thử đặt được thời gian (KT-08).
 */
export function visitStatus(
  profile: Pick<
    ArtisanProfile,
    'visitEnabled' | 'visitSchedule' | 'visitPaused' | 'visitPausedReason' | 'visitReopenOn'
  >,
  now: Date,
): VisitStatus {
  const schedule = profile.visitSchedule;
  if (!profile.visitEnabled || !schedule || schedule.every((d) => d === null)) {
    return { state: 'none', label: 'Không đón khách tham quan', todayHours: null };
  }
  const slot = schedule[vnWeekday(now)];
  const todayHours = slot ? `${slot.open}–${slot.close}` : null;
  if (visitPausedNow(profile, now)) {
    const reopen = profile.visitReopenOn
      ? ` — mở lại ${profile.visitReopenOn.split('-').reverse().join('/')}`
      : '';
    return { state: 'paused', label: `Tạm ngưng đón khách${reopen}`, todayHours: null };
  }
  const minutes = vnMinutes(now);
  if (slot && toMinutes(slot.open) <= minutes && minutes < toMinutes(slot.close)) {
    return { state: 'open', label: 'Đang mở cửa đón khách', todayHours };
  }
  const next = nextOpening(schedule, vnWeekday(now), minutes);
  return {
    state: 'closed',
    label: next ? `Đã đóng cửa — mở lại ${next}` : 'Đã đóng cửa',
    todayHours,
  };
}

export const todayVn = (now: Date): string => vnDate(now);
