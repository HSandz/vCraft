/**
 * Tính âm lịch Việt Nam (múi giờ UTC+7, thuật toán Hồ Ngọc Đức) và các dịp cao điểm hoa Tây Tựu.
 * Không dùng dữ liệu giả; toàn bộ ngày âm và dịp sắp tới được tính trực tiếp từ ngày dương lịch.
 */

export interface LunarDate {
  day: number;
  month: number;
  year: number;
  isLeap: boolean;
  dayLabel: string;
  monthLabel: string;
  fullLabel: string;
}

const PI = Math.PI;
const VN_TIME_ZONE = 7;

const MONTH_NAMES = [
  '',
  'Giêng',
  'Hai',
  'Ba',
  'Tư',
  'Năm',
  'Sáu',
  'Bảy',
  'Tám',
  'Chín',
  'Mười',
  'Một',
  'Chạp',
] as const;

function jdFromDate(dd: number, mm: number, yy: number): number {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd =
    dd +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}

function jdToDate(jd: number): { day: number; month: number; year: number } {
  let a: number;
  let b: number;
  let c: number;
  if (jd > 2299160) {
    a = jd + 32044;
    b = Math.floor((4 * a + 3) / 146097);
    c = a - Math.floor((b * 146097) / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = b * 100 + d - 4800 + Math.floor(m / 10);
  return { day, month, year };
}

function newMoon(k: number): number {
  const t = k / 1236.85;
  const t2 = t * t;
  const t3 = t2 * t;
  const dr = PI / 180;
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3;
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * t - 0.009173 * t2) * dr);
  const m = 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  const mpr = 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  const f = 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
  let c1 = (0.1734 - 0.000393 * t) * Math.sin(m * dr) + 0.0021 * Math.sin(2 * dr * m);
  c1 = c1 - 0.4068 * Math.sin(mpr * dr) + 0.0161 * Math.sin(dr * 2 * mpr);
  c1 -= 0.0004 * Math.sin(dr * 3 * mpr);
  c1 = c1 + 0.0104 * Math.sin(dr * 2 * f) - 0.0051 * Math.sin(dr * (m + mpr));
  c1 = c1 - 0.0074 * Math.sin(dr * (m - mpr)) + 0.0004 * Math.sin(dr * (2 * f + m));
  c1 = c1 - 0.0004 * Math.sin(dr * (2 * f - m)) - 0.0006 * Math.sin(dr * (2 * f + mpr));
  c1 = c1 + 0.001 * Math.sin(dr * (2 * f - mpr)) + 0.0005 * Math.sin(dr * (2 * mpr + m));
  const deltat =
    t < -11
      ? 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3
      : -0.000278 + 0.000265 * t + 0.000262 * t2;
  return jd1 + c1 - deltat;
}

function getNewMoonDay(k: number, timeZone = VN_TIME_ZONE): number {
  return Math.floor(newMoon(k) + 0.5 + timeZone / 24);
}

function sunLongitude(jdn: number): number {
  const t = (jdn - 2451545.0) / 36525;
  const t2 = t * t;
  const dr = PI / 180;
  const m = 357.5291 + 35999.0503 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  const l0 = 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  let dl = (1.9146 - 0.004817 * t - 0.000014 * t2) * Math.sin(dr * m);
  dl += (0.019993 - 0.000101 * t) * Math.sin(dr * 2 * m) + 0.00029 * Math.sin(dr * 3 * m);
  let l = (l0 + dl) * dr;
  l -= PI * 2 * Math.floor(l / (PI * 2));
  return l;
}

function getSunLongitude(dayNumber: number, timeZone = VN_TIME_ZONE): number {
  return Math.floor((sunLongitude(dayNumber - 0.5 - timeZone / 24) / PI) * 6);
}

function getLunarMonth11(yy: number, timeZone = VN_TIME_ZONE): number {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  if (getSunLongitude(nm, timeZone) >= 9) {
    nm = getNewMoonDay(k - 1, timeZone);
  }
  return nm;
}

function getLeapMonthOffset(a11: number, timeZone = VN_TIME_ZONE): number {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5);
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  while (i < 14) {
    const last = arc;
    i += 1;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
    if (arc === last) break;
  }
  return i - 1;
}

export function formatLunarDay(day: number): string {
  if (day <= 10) return `Mùng ${day}`;
  if (day === 15) return 'Rằm';
  return `Ngày ${day}`;
}

export function formatLunarMonth(month: number, isLeap: boolean): string {
  const name = MONTH_NAMES[month] ?? String(month);
  return `tháng ${name}${isLeap ? ' (nhuận)' : ''}`;
}

/** Đổi ngày dương lịch (năm, tháng 1–12, ngày 1–31) sang ngày âm lịch Việt Nam. */
export function solarToLunar(year: number, month: number, day: number): LunarDate {
  const dayNumber = jdFromDate(day, month, year);
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, VN_TIME_ZONE);
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, VN_TIME_ZONE);
  }
  let a11 = getLunarMonth11(year, VN_TIME_ZONE);
  let b11 = a11;
  let lunarYear: number;
  if (a11 >= monthStart) {
    lunarYear = year;
    a11 = getLunarMonth11(year - 1, VN_TIME_ZONE);
  } else {
    lunarYear = year + 1;
    b11 = getLunarMonth11(year + 1, VN_TIME_ZONE);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let isLeap = false;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, VN_TIME_ZONE);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) {
        isLeap = true;
      }
    }
  }
  if (lunarMonth > 12) lunarMonth -= 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;

  const dayLabel = formatLunarDay(lunarDay);
  const monthLabel = formatLunarMonth(lunarMonth, isLeap);
  return {
    day: lunarDay,
    month: lunarMonth,
    year: lunarYear,
    isLeap,
    dayLabel,
    monthLabel,
    fullLabel: `${dayLabel} ${monthLabel}`,
  };
}

/** Đổi ngày âm lịch sang ngày dương lịch (UTC+7). Trả về null nếu tháng nhuận không tồn tại. */
export function lunarToSolar(
  lunarDay: number,
  lunarMonth: number,
  lunarYear: number,
  isLeap = false,
): { year: number; month: number; day: number } | null {
  let a11: number;
  let b11: number;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, VN_TIME_ZONE);
    b11 = getLunarMonth11(lunarYear, VN_TIME_ZONE);
  } else {
    a11 = getLunarMonth11(lunarYear, VN_TIME_ZONE);
    b11 = getLunarMonth11(lunarYear + 1, VN_TIME_ZONE);
  }
  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, VN_TIME_ZONE);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (isLeap && lunarMonth !== leapMonth) return null;
    if (isLeap || off >= leapOff) off += 1;
  }
  const monthStart = getNewMoonDay(k + off, VN_TIME_ZONE);
  const result = jdToDate(monthStart + lunarDay - 1);
  // Xác minh ngày tạo ra không vượt sang tháng âm tiếp theo (tháng thiếu 29 ngày).
  const verify = solarToLunar(result.year, result.month, result.day);
  if (verify.day !== lunarDay || verify.month !== lunarMonth || verify.isLeap !== isLeap) {
    return null;
  }
  return result;
}

export function vnDateParts(now = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  isoDate: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hour = get('hour');
  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, isoDate };
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseIsoDate(isoDate: string): { year: number; month: number; day: number } {
  const [y, m, d] = isoDate.split('-').map(Number);
  return { year: y!, month: m!, day: d! };
}

function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  return jdFromDate(b.day, b.month, b.year) - jdFromDate(a.day, a.month, a.year);
}

function addDaysIso(isoDate: string, delta: number): string {
  const p = parseIsoDate(isoDate);
  const d = jdToDate(jdFromDate(p.day, p.month, p.year) + delta);
  return toIsoDate(d.year, d.month, d.day);
}

export function formatLunarToday(now = new Date()): {
  solarLabel: string;
  lunarLabel: string;
  lunar: LunarDate;
  isoDate: string;
} {
  const { year, month, day, isoDate } = vnDateParts(now);
  const lunar = solarToLunar(year, month, day);
  return {
    solarLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`,
    lunarLabel: lunar.fullLabel,
    lunar,
    isoDate,
  };
}

export interface FlowerOccasion {
  isoDate: string;
  name: string;
  shortLabel: string;
  daysUntil: number;
  dateLabel: string;
  isLunar: boolean;
}

interface OccasionRule {
  isLunar: boolean;
  month: number;
  day: number;
  name: string;
  shortLabel: string;
}

const SOLAR_OCCASIONS: readonly OccasionRule[] = [
  { isLunar: false, month: 2, day: 14, name: 'Lễ Tình nhân 14/2', shortLabel: '14/2' },
  { isLunar: false, month: 3, day: 8, name: 'Quốc tế Phụ nữ 8/3', shortLabel: '8/3' },
  { isLunar: false, month: 10, day: 20, name: 'Phụ nữ Việt Nam 20/10', shortLabel: '20/10' },
  { isLunar: false, month: 11, day: 20, name: 'Nhà giáo Việt Nam 20/11', shortLabel: '20/11' },
  { isLunar: false, month: 12, day: 24, name: 'Giáng sinh 24/12', shortLabel: '24/12' },
];

const LUNAR_HOLIDAYS: readonly OccasionRule[] = [
  { isLunar: true, month: 1, day: 1, name: 'Tết Nguyên Đán', shortLabel: 'Tết' },
  { isLunar: true, month: 1, day: 15, name: 'Rằm tháng Giêng', shortLabel: 'Rằm Giêng' },
  { isLunar: true, month: 7, day: 15, name: 'Lễ Vu Lan (Rằm tháng Bảy)', shortLabel: 'Vu Lan' },
  {
    isLunar: true,
    month: 8,
    day: 15,
    name: 'Tết Trung Thu (Rằm tháng Tám)',
    shortLabel: 'Trung Thu',
  },
  { isLunar: true, month: 12, day: 23, name: 'Ông Công Ông Táo', shortLabel: '23 Chạp' },
];

/** Trả các dịp cao điểm hoa (lễ dương, lễ âm, Mùng 1, Rằm) trong khoảng ngày ISO `[fromIso, toIso]`. */
export function occasionsInDateRange(fromIso: string, toIso: string): FlowerOccasion[] {
  if (!fromIso || !toIso || fromIso > toIso) return [];
  const totalDays = diffDaysIso(fromIso, toIso);
  if (totalDays < 0 || totalDays > 400) return [];

  const found: FlowerOccasion[] = [];
  for (let i = 0; i <= totalDays; i += 1) {
    const iso = addDaysIso(fromIso, i);
    const { year, month, day } = parseIsoDate(iso);
    const lunar = solarToLunar(year, month, day);
    const solarMatch = SOLAR_OCCASIONS.find((o) => o.month === month && o.day === day);
    const lunarHoliday = LUNAR_HOLIDAYS.find((o) => o.month === lunar.month && o.day === lunar.day);
    const dateLabel = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;

    if (lunarHoliday) {
      found.push({
        isoDate: iso,
        name: lunarHoliday.name,
        shortLabel: lunarHoliday.shortLabel,
        daysUntil: i,
        dateLabel,
        isLunar: true,
      });
      continue;
    }
    if (solarMatch) {
      found.push({
        isoDate: iso,
        name: solarMatch.name,
        shortLabel: solarMatch.shortLabel,
        daysUntil: i,
        dateLabel,
        isLunar: false,
      });
      continue;
    }
    if (lunar.day === 1) {
      found.push({
        isoDate: iso,
        name: `Mùng 1 ${lunar.monthLabel}`,
        shortLabel: `Mùng 1/${lunar.month}`,
        daysUntil: i,
        dateLabel,
        isLunar: true,
      });
    } else if (lunar.day === 15) {
      found.push({
        isoDate: iso,
        name: `Rằm ${lunar.monthLabel}`,
        shortLabel: `Rằm ${lunar.month}`,
        daysUntil: i,
        dateLabel,
        isLunar: true,
      });
    }
  }
  return found;
}

/** Dịp cao điểm hoa gần nhất tính từ hôm nay (ưu tiên trong 45 ngày tới). */
export function upcomingFlowerOccasions(now = new Date(), limit = 3): FlowerOccasion[] {
  const { isoDate } = vnDateParts(now);
  const horizon = addDaysIso(isoDate, 45);
  return occasionsInDateRange(isoDate, horizon).slice(0, limit);
}

export function upcomingFlowerOccasion(now = new Date()): FlowerOccasion | null {
  return upcomingFlowerOccasions(now, 1)[0] ?? null;
}

export function occasionCountdownText(occasion: FlowerOccasion): string {
  if (occasion.daysUntil === 0) return `Hôm nay là ${occasion.name}`;
  return `Còn ${occasion.daysUntil} ngày đến ${occasion.name}`;
}

export function timeOfDayGreeting(now = new Date(), fullName?: string): string {
  const { hour } = vnDateParts(now);
  const prefix =
    hour >= 5 && hour < 11
      ? 'Chào buổi sáng'
      : hour >= 11 && hour < 14
        ? 'Chào buổi trưa'
        : hour >= 14 && hour < 18
          ? 'Chào buổi chiều'
          : 'Chào buổi tối';
  return fullName ? `${prefix}, ${fullName}` : prefix;
}
