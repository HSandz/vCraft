import { describe, expect, it } from 'vitest';
import type { News } from './api';
import {
  effectiveLine,
  leadStory,
  noticeState,
  parseBody,
  plainText,
  readingMinutes,
  relativeDate,
  weekHighlights,
  windowLabel,
} from './news-format';

const now = new Date('2026-11-18T05:00:00Z'); // 12:00 ngày 18/11 giờ Việt Nam
const post = (changes: Partial<News>): News => ({
  id: changes.slug ?? 'x',
  slug: 'x',
  title: 't',
  category: 'thong-bao-chung',
  categoryLabel: 'Thông báo chung',
  scope: 'public',
  pinned: false,
  expired: false,
  publishedAt: '2026-11-17T00:00:00Z',
  updatedAt: '2026-11-17T00:00:00Z',
  effectiveFrom: null,
  effectiveTo: null,
  excerpt: '',
  images: [],
  ...changes,
});

describe('Ngày tương đối', () => {
  it('đếm theo ngày lịch Việt Nam, không theo 24 giờ', () => {
    // 23:30 ngày 17/11 giờ Việt Nam là "hôm qua" dù mới cách 12,5 giờ.
    expect(relativeDate('2026-11-17T16:30:00Z', now)).toBe('Hôm qua');
    expect(relativeDate('2026-11-18T00:10:00Z', now)).toBe('Hôm nay');
    expect(relativeDate('2026-11-15T10:00:00Z', now)).toBe('3 ngày trước');
    expect(relativeDate('2026-11-04T10:00:00Z', now)).toBe('2 tuần trước');
    expect(relativeDate('2026-09-01T10:00:00Z', now)).toBe('01/09/2026');
  });
});

describe('Cửa sổ hiệu lực', () => {
  const window = { effectiveFrom: '2026-11-21T00:30:00Z', effectiveTo: '2026-11-21T04:30:00Z' };
  it('viết gọn trong một ngày có giờ và qua nhiều ngày', () => {
    expect(windowLabel(window)).toBe('Thứ Bảy 21/11 · 7:30–11:30');
    expect(
      windowLabel({ effectiveFrom: '2026-10-31T17:00:00Z', effectiveTo: '2026-11-30T16:59:00Z' }),
    ).toBe('Chủ nhật 1/11 – Thứ Hai 30/11');
  });
  it('phân biệt sắp diễn ra, đang áp dụng và đã kết thúc', () => {
    expect(noticeState(post(window), now)).toBe('upcoming');
    expect(noticeState(post({ ...window, effectiveFrom: '2026-11-18T00:00:00Z' }), now)).toBe(
      'current',
    );
    expect(noticeState(post({ ...window, expired: true }), now)).toBe('ended');
    expect(noticeState(post({}), now)).toBeNull();
  });
  it('tạo dòng hiệu lực gọn một dòng không pill (TK-32)', () => {
    expect(effectiveLine(post(window), now)).toBe('Từ 7:30 thứ Bảy 21/11–11:30');
    expect(
      effectiveLine(
        post({ effectiveFrom: '2026-11-01T00:00:00Z', effectiveTo: '2026-11-30T16:59:00Z' }),
        now,
      ),
    ).toBe('Áp dụng đến 30/11');
    expect(effectiveLine(post({ ...window, expired: true }), now)).toMatch(/^Đã kết thúc · /);
    expect(effectiveLine(post({}), now)).toBe('');
  });
});

describe('Thân bài', () => {
  it('dựng tiêu đề phụ, danh sách và trích dẫn, giữ nguyên chữ', () => {
    const body =
      'Mở đầu.\n\n## Việc cần làm\n- Che luống\n- Tưới thấm\n\n> Đèn đều hơn đèn mạnh.\n\nKết.';
    expect(parseBody(body)).toEqual([
      { type: 'p', text: 'Mở đầu.' },
      { type: 'h2', text: 'Việc cần làm' },
      { type: 'ul', items: ['Che luống', 'Tưới thấm'] },
      { type: 'quote', text: 'Đèn đều hơn đèn mạnh.' },
      { type: 'p', text: 'Kết.' },
    ]);
    expect(plainText(body)).toContain('Tưới thấm');
    expect(plainText(body)).not.toContain('##');
  });
  it('không biến mã HTML thành khối đặc biệt', () => {
    expect(parseBody('<script>alert(1)</script>')).toEqual([
      { type: 'p', text: '<script>alert(1)</script>' },
    ]);
  });
  it('tính thời gian đọc ít nhất một phút', () => {
    expect(readingMinutes('một hai ba')).toBe(1);
    expect(readingMinutes(Array(540).fill('từ').join(' '))).toBe(3);
  });
});

describe('Dải "Cần biết tuần này" và tin chính', () => {
  const ended = post({
    slug: 'a',
    effectiveFrom: '2026-10-01T00:00:00Z',
    effectiveTo: '2026-10-31T00:00:00Z',
    expired: true,
  });
  const current = post({
    slug: 'b',
    effectiveFrom: '2026-11-01T00:00:00Z',
    effectiveTo: '2026-11-30T00:00:00Z',
  });
  const soon = post({
    slug: 'c',
    effectiveFrom: '2026-11-21T00:00:00Z',
    effectiveTo: '2026-11-21T04:00:00Z',
  });
  const far = post({
    slug: 'd',
    effectiveFrom: '2026-12-10T00:00:00Z',
    effectiveTo: '2026-12-10T04:00:00Z',
  });
  const pinned = post({
    slug: 'e',
    pinned: true,
    effectiveFrom: '2026-11-25T00:00:00Z',
    effectiveTo: '2026-11-25T04:00:00Z',
  });
  it('bỏ tin đã kết thúc và tin quá 10 ngày, ghim đứng trước, tối đa ba', () => {
    const list = weekHighlights([ended, current, soon, far, pinned, post({ slug: 'f' })], '', now);
    expect(list.map((n) => n.slug)).toEqual(['e', 'b', 'c']);
  });
  it('lọc theo chuyên mục và để trống khi không có', () => {
    expect(weekHighlights([current], 'gia-vat-tu', now)).toEqual([]);
  });
  it('tin chính là bài kể chuyện đầu tiên, không phải thông báo', () => {
    const story = post({ slug: 's' });
    expect(leadStory([pinned, current, story])?.slug).toBe('s');
    expect(leadStory([pinned, current])).toBeUndefined();
  });
});
