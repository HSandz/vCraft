import { date, vnDay } from '../../lib/format';
import type { News } from './api';

const TZ = 'Asia/Ho_Chi_Minh';
const WEEKDAYS = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** Mốc lịch là ngày hiệu lực ở Tây Tựu, không thay bằng ngày đăng. */
export function noticeDay(news: Pick<News, 'effectiveFrom' | 'effectiveTo'>) {
  const at = news.effectiveFrom ?? news.effectiveTo;
  if (!at) return null;
  const day = vnDay(at);
  return {
    day,
    number: day.slice(8),
    month: Number(day.slice(5, 7)),
    label: news.effectiveFrom ? 'Từ' : 'Đến',
  };
}

const dayIndex = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

function clock(value: string | Date): string {
  const parts = new Intl.DateTimeFormat('vi-VN', {
    timeZone: TZ,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('hour')}:${get('minute')}`;
}

const shortDate = (value: string | Date) => {
  const [, month, day] = vnDay(value).split('-');
  return `${Number(day)}/${Number(month)}`;
};

const weekday = (value: string | Date) =>
  WEEKDAYS[new Date(`${vnDay(value)}T00:00:00Z`).getUTCDay()]!;

/**
 * Ngày đăng dạng tương đối cho thẻ tin: "Hôm nay", "3 ngày trước", "2 tuần trước"; từ một tháng trở
 * đi dùng ngày đầy đủ. Ngày đầy đủ luôn có trong thuộc tính `dateTime` và chú giải của thẻ `time`.
 */
export function relativeDate(value: string | null, now: Date = new Date()): string {
  if (!value) return 'Chưa cập nhật';
  const days = dayIndex(vnDay(now)) - dayIndex(vnDay(value));
  if (days <= 0) return 'Hôm nay';
  if (days === 1) return 'Hôm qua';
  if (days < 7) return `${days} ngày trước`;
  if (days < 30) return `${Math.floor(days / 7)} tuần trước`;
  return date(value);
}

export type NoticeState = 'upcoming' | 'current' | 'ended';
export const noticeStateLabel: Record<NoticeState, string> = {
  upcoming: 'Sắp diễn ra',
  current: 'Đang áp dụng',
  ended: 'Đã kết thúc',
};

/** Thông báo là tin có cửa sổ hiệu lực; tin kể chuyện thì không. */
export const isNotice = (news: Pick<News, 'effectiveFrom' | 'effectiveTo'>) =>
  Boolean(news.effectiveFrom || news.effectiveTo);

export function noticeState(
  news: Pick<News, 'effectiveFrom' | 'effectiveTo' | 'expired'>,
  now: Date = new Date(),
): NoticeState | null {
  if (!isNotice(news)) return null;
  if (news.expired || (news.effectiveTo && new Date(news.effectiveTo) < now)) return 'ended';
  if (news.effectiveFrom && new Date(news.effectiveFrom) > now) return 'upcoming';
  return 'current';
}

/**
 * Cửa sổ hiệu lực viết gọn: "Thứ Bảy 21/11 · 7:30–11:30" khi trong một ngày có giờ cụ thể,
 * "Thứ Hai 23/11 – Thứ Hai 21/12" khi nhiều ngày; chỉ có một đầu thì ghi "Từ …" hoặc "Đến …".
 */
export function windowLabel(news: Pick<News, 'effectiveFrom' | 'effectiveTo'>): string {
  const { effectiveFrom: from, effectiveTo: to } = news;
  if (from && to) {
    if (vnDay(from) === vnDay(to)) {
      return `${weekday(from)} ${shortDate(from)} · ${clock(from)}–${clock(to)}`;
    }
    const wholeDays = clock(from) === '0:00' && ['23:59', '24:00'].includes(clock(to));
    const single = (value: string) => `${weekday(value)} ${shortDate(value)}`;
    return wholeDays || clock(from) === '0:00'
      ? `${single(from)} – ${single(to)}`
      : `${single(from)} ${clock(from)} – ${single(to)} ${clock(to)}`;
  }
  if (from) return `Từ ${weekday(from)} ${shortDate(from)}`;
  if (to) return `Đến ${weekday(to)} ${shortDate(to)}`;
  return '';
}

/** Chỉ lược hậu tố trùng đủ cả giờ và ngày đã có ngay dưới tiêu đề lịch. */
export function scheduleTitle(news: Pick<News, 'title' | 'effectiveFrom' | 'effectiveTo'>): string {
  const { title, effectiveFrom: from, effectiveTo: to } = news;
  if (!from || !to || vnDay(from) !== vnDay(to)) return title;
  const day = weekday(from).replace(/^T/, 't');
  const suffix = `, ${clock(from)}–${clock(to)} ${day} ${shortDate(from)}`;
  if (!title.endsWith(suffix)) return title;
  return title.slice(0, -suffix.length).trim() || title;
}

/** TK-32: dòng hiệu lực gọn bằng chữ, không pill: "Áp dụng đến 30/11", "Từ 7:30 thứ Bảy 21/11". */
export function effectiveLine(
  news: Pick<News, 'effectiveFrom' | 'effectiveTo' | 'expired'>,
  now: Date = new Date(),
): string {
  const state = noticeState(news, now);
  if (!state) return '';
  const { effectiveFrom: from, effectiveTo: to } = news;
  if (state === 'ended') {
    const window = windowLabel(news);
    return window ? `Đã kết thúc · ${window}` : 'Đã kết thúc';
  }
  if (state === 'upcoming' && from) {
    const dayText = `${weekday(from).replace(/^T/, 't')} ${shortDate(from)}`;
    const fromClock = clock(from);
    if (to && vnDay(from) === vnDay(to)) {
      return `Từ ${fromClock} đến ${clock(to)} · ${dayText}`;
    }
    return fromClock === '0:00' ? `Từ ${dayText}` : `Từ ${fromClock} ${dayText}`;
  }
  if (from && to && vnDay(from) === vnDay(to)) {
    return `Áp dụng ${weekday(from).replace(/^T/, 't')} ${shortDate(from)} · ${clock(from)}–${clock(to)}`;
  }
  if (to) return `Áp dụng đến ${shortDate(to)}`;
  if (from) return `Áp dụng từ ${shortDate(from)}`;
  return 'Đang áp dụng';
}

/** Số phút đọc ước tính theo khoảng 180 từ mỗi phút; ít nhất một phút. */
export function readingMinutes(body: string): number {
  const words = body.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

/** Đoạn đầu của phần trích: API cắt 180 ký tự đầu, có thể kéo theo đầu đoạn kế tiếp. */
export const excerptLead = (excerpt: string) => excerpt.split(/\n{2,}/)[0]!.trim();

export type Block =
  | { type: 'p'; text: string }
  | { type: 'h2' | 'h3'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'quote'; text: string };

/**
 * Dựng thân bài văn bản thuần thành các khối: `## ` tiêu đề phụ, `### ` tiêu đề nhỏ, `- ` danh sách,
 * `> ` trích dẫn, còn lại là đoạn văn. Chỉ trả chuỗi văn bản; giao diện render qua text node nên mã
 * HTML trong bài không bao giờ được thực thi (QT-TT-04).
 */
export function parseBody(body: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of body.split(/\n{2,}/)) {
    let rest = chunk.trim().split('\n');
    while (rest.length) {
      const [first = ''] = rest;
      if (/^###\s+/.test(first)) {
        blocks.push({ type: 'h3', text: first.replace(/^###\s+/, '') });
        rest = rest.slice(1);
      } else if (/^##\s+/.test(first)) {
        blocks.push({ type: 'h2', text: first.replace(/^##\s+/, '') });
        rest = rest.slice(1);
      } else if (/^-\s+/.test(first)) {
        const count = rest.findIndex((line) => !/^-\s+/.test(line));
        const items = (count === -1 ? rest : rest.slice(0, count)).map((line) =>
          line.replace(/^-\s+/, ''),
        );
        blocks.push({ type: 'ul', items });
        rest = count === -1 ? [] : rest.slice(count);
      } else if (/^>\s?/.test(first)) {
        const count = rest.findIndex((line) => !/^>\s?/.test(line));
        const lines = count === -1 ? rest : rest.slice(0, count);
        blocks.push({
          type: 'quote',
          text: lines.map((line) => line.replace(/^>\s?/, '')).join(' '),
        });
        rest = count === -1 ? [] : rest.slice(count);
      } else {
        const count = rest.findIndex((line) => /^(#{2,3}\s|-\s|>\s?)/.test(line));
        const lines = count === -1 ? rest : rest.slice(0, count);
        const text = lines.join('\n').trim();
        if (text) blocks.push({ type: 'p', text });
        rest = count === -1 ? [] : rest.slice(count);
      }
    }
  }
  return blocks;
}

/** Văn bản thuần của thân bài sau khi bỏ ký hiệu khối, dùng để đối chiếu nội dung hiển thị. */
export const plainText = (body: string) =>
  parseBody(body)
    .flatMap((block) => (block.type === 'ul' ? block.items : [block.text]))
    .join('\n');

/** Lịch cần biết ưu tiên tin ghim, đang áp dụng hoặc bắt đầu trong 10 ngày tới. */
export function weekHighlights(items: News[], category: string, now: Date = new Date()): News[] {
  const horizon = now.getTime() + 10 * 86_400_000;
  const rank = (news: News) => (news.pinned ? 0 : 1);
  return items
    .filter((news) => {
      const state = noticeState(news, now);
      if (!state || state === 'ended') return false;
      if (category && news.category !== category) return false;
      if (state === 'upcoming') return new Date(news.effectiveFrom!).getTime() <= horizon;
      return true;
    })
    .sort(
      (a, b) =>
        rank(a) - rank(b) ||
        new Date(a.effectiveFrom ?? a.publishedAt ?? 0).getTime() -
          new Date(b.effectiveFrom ?? b.publishedAt ?? 0).getTime(),
    )
    .slice(0, 3);
}

/** Bài kể chuyện mới nhất (không có cửa sổ hiệu lực) làm tin chính của danh sách. */
export const leadStory = (items: News[]): News | undefined =>
  items.find((news) => !isNotice(news) && news.category === 'thong-bao-chung');
