import { describe, expect, it } from 'vitest';
import { remaining } from './deadline';

const now = Date.parse('2026-11-28T10:00:00+07:00');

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
