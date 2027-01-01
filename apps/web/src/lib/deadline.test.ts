import { describe, expect, it } from 'vitest';
import { paymentRefresh, remaining } from './deadline';

const now = Date.parse('2026-11-28T10:00:00+07:00');

describe('Hạn thanh toán trên tab mở lâu', () => {
  const at = (ms: number) => new Date(now + ms).toISOString();
  it('lấy mốc còn hiệu lực gần nhất theo giờ máy chủ, kể cả khi đang đối soát', () => {
    expect(paymentRefresh(at(0), [null, at(120_000), at(-10), at(3500)], true)).toBe(3750);
    expect(paymentRefresh(at(0), [at(1)], false)).toBe(1000);
    expect(paymentRefresh(at(0), [at(86_400_000)], false)).toBe(60_000);
  });
  it('hết hạn thì chỉ hỏi lại khi còn biên lai chờ xử lý', () => {
    expect(paymentRefresh(at(0), [at(-1), at(0)], true)).toBe(60_000);
    expect(paymentRefresh(at(0), [at(-1), at(0)], false)).toBe(false);
  });
});

describe('remaining', () => {
  it('counts whole days and rounds down', () => {
    expect(remaining('2026-12-01T09:00:00+07:00', now)).toEqual({
      text: 'còn 2 ngày',
      urgent: false,
    });
  });
  it('switches to hours below two days and marks it urgent', () => {
    expect(remaining('2026-11-29T20:30:00+07:00', now)).toEqual({
      text: 'còn 34 giờ',
      urgent: true,
    });
  });
  it('switches to minutes in the last hour and never shows zero', () => {
    expect(remaining('2026-11-28T10:00:30+07:00', now).text).toBe('còn 1 phút');
    expect(remaining('2026-11-28T10:45:00+07:00', now).text).toBe('còn 45 phút');
  });
  it('reports a passed deadline', () => {
    expect(remaining('2026-11-28T09:59:00+07:00', now)).toEqual({
      text: 'đã quá hạn',
      urgent: true,
    });
  });
});
