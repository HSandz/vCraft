import { describe, expect, it } from 'vitest';
import {
  arcPath,
  monthAngleDeg,
  nextMonthFromKey,
  polarPoint,
  seasonKeyForMonth,
} from './season-wheel-math';

describe('season-wheel-math', () => {
  it('maps 12 months to the 4 Tay Tuu flower seasons', () => {
    expect(seasonKeyForMonth(12)).toBe('dong');
    expect(seasonKeyForMonth(1)).toBe('dong');
    expect(seasonKeyForMonth(2)).toBe('dong');
    expect(seasonKeyForMonth(3)).toBe('xuan');
    expect(seasonKeyForMonth(5)).toBe('xuan');
    expect(seasonKeyForMonth(6)).toBe('he');
    expect(seasonKeyForMonth(8)).toBe('he');
    expect(seasonKeyForMonth(9)).toBe('thu');
    expect(seasonKeyForMonth(11)).toBe('thu');
  });

  it('cycles months cleanly with arrow, Home and End keys', () => {
    expect(nextMonthFromKey(1, 'ArrowLeft')).toBe(12);
    expect(nextMonthFromKey(12, 'ArrowRight')).toBe(1);
    expect(nextMonthFromKey(5, 'ArrowDown')).toBe(6);
    expect(nextMonthFromKey(5, 'ArrowUp')).toBe(4);
    expect(nextMonthFromKey(7, 'Home')).toBe(1);
    expect(nextMonthFromKey(7, 'End')).toBe(12);
    expect(nextMonthFromKey(7, 'Enter')).toBeNull();
  });

  it('computes clock positions with month 1 at 12 oclock (-90deg)', () => {
    expect(monthAngleDeg(1)).toBe(-90);
    expect(monthAngleDeg(4)).toBe(0);
    expect(polarPoint(160, 160, 100, -90)).toEqual({ x: 160, y: 60 });
    expect(arcPath(160, 160, 100, -90, 0)).toBe('M 160 60 A 100 100 0 0 1 260 160');
  });
});
