import { describe, expect, it } from 'vitest';
import {
  buildSlotWeeks,
  formatWeekRange,
  mondayOfWeek,
  resolveSelectedDay,
  type SlotLike,
} from './slot-schedule';

const slot = (
  id: string,
  visitDate: string,
  startTime: string,
  spotsLeft = 5,
  maxGuests = 10,
): SlotLike => ({
  id,
  visitDate,
  startTime,
  endTime: '11:00',
  spotsLeft,
  maxGuests,
});

describe('slot-schedule (VISIT-01)', () => {
  it('computes Monday start across month and year boundaries', () => {
    expect(mondayOfWeek('2026-12-27')).toBe('2026-12-21'); // Sunday -> Monday
    expect(mondayOfWeek('2026-12-28')).toBe('2026-12-28'); // Monday -> itself
    expect(mondayOfWeek('2027-01-01')).toBe('2026-12-28'); // New Year Friday -> prev year Monday
    expect(formatWeekRange('2026-12-21', '2026-12-27')).toBe('21–27/12');
    expect(formatWeekRange('2026-12-28', '2027-01-03')).toBe('28/12–03/01/27');
  });

  it('groups slots by week and date while flagging sold-out days', () => {
    const slots = [
      slot('s3', '2027-01-02', '09:00', 4),
      slot('s1', '2026-12-26', '08:30', 0),
      slot('s2', '2026-12-26', '14:00', 0),
      slot('s4', '2026-12-27', '14:00', 6),
      slot('s5', '2026-12-27', '08:30', 2),
    ];

    const weeks = buildSlotWeeks(slots);
    expect(weeks).toHaveLength(2);
    expect(weeks[0]!.weekStart).toBe('2026-12-21');
    expect(weeks[0]!.days).toHaveLength(2);
    expect(weeks[0]!.days[0]!.date).toBe('2026-12-26');
    expect(weeks[0]!.days[0]!.isSoldOut).toBe(true);
    expect(weeks[0]!.days[1]!.date).toBe('2026-12-27');
    expect(weeks[0]!.days[1]!.slots.map((s) => s.id)).toEqual(['s5', 's4']);
    expect(weeks[0]!.days[1]!.totalSpotsLeft).toBe(8);
    expect(weeks[1]!.weekStart).toBe('2026-12-28');
  });

  it('keeps the day of a selected slot, including a full day, and defaults to the first opening', () => {
    const weeks = buildSlotWeeks([
      slot('full', '2026-12-26', '09:00', 0),
      slot('open1', '2026-12-27', '09:00', 3),
      slot('open2', '2027-01-03', '14:00', 4),
    ]);

    expect(resolveSelectedDay(weeks, null)).toEqual({
      weekStart: '2026-12-21',
      date: '2026-12-27',
    });
    expect(resolveSelectedDay(weeks, 'open2')).toEqual({
      weekStart: '2026-12-28',
      date: '2027-01-03',
    });
    expect(resolveSelectedDay(weeks, 'full')).toEqual({
      weekStart: '2026-12-21',
      date: '2026-12-26',
    });
  });
});
