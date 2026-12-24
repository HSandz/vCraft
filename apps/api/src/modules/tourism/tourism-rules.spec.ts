import { describe, expect, it } from 'vitest';
import {
  calculateTourPrice,
  canFreeCancel,
  generateTourBookingCode,
  hasSlotEnded,
  tourBookingTransitions,
  vnSlotTimestamp,
  NO_SHOW_GRACE_HOURS,
  canReportNoHost,
  noShowDeadline,
} from './tourism-rules.js';

describe('quy tắc đặt lịch tham quan vườn (TOURISM, SM-06)', () => {
  it('tính tiền và giảm giá nhóm bằng BigInt làm tròn half-up chính xác', () => {
    const single = calculateTourPrice(120_000n, 2, 5, 1000);
    expect(single).toEqual({
      unitPriceVnd: 120_000n,
      grossVnd: 240_000n,
      discountVnd: 0n,
      totalVnd: 240_000n,
    });

    const group = calculateTourPrice(120_000n, 5, 5, 1000);
    expect(group).toEqual({
      unitPriceVnd: 120_000n,
      grossVnd: 600_000n,
      discountVnd: 60_000n,
      totalVnd: 540_000n,
    });

    // Kiểm tra làm tròn half-up lẻ .5 đồng
    const half = calculateTourPrice(101n, 5, 5, 500); // 505 * 500 / 10000 = 25.25 -> 25
    expect(half.discountVnd).toBe(25n);
    const halfUpCase = calculateTourPrice(105n, 5, 5, 100); // 525 * 100 / 10000 = 5.25 -> 5; 550 * 100 / 10000 = 5.5 -> 6
    expect(halfUpCase.discountVnd).toBe(5n);
    expect(calculateTourPrice(110n, 5, 5, 100).discountVnd).toBe(6n);
  });

  it('tính biên hủy miễn phí và hết giờ tham quan theo Asia/Ho_Chi_Minh (+07:00)', () => {
    const start = vnSlotTimestamp('2026-12-05', '09:00');
    expect(start.toISOString()).toBe('2026-12-05T02:00:00.000Z');

    // Hạn hủy miễn phí trước 24h là 2026-12-04T02:00:00Z
    expect(canFreeCancel('2026-12-05', '09:00', 24, new Date('2026-12-04T02:00:00.000Z'))).toBe(
      true,
    );
    expect(canFreeCancel('2026-12-05', '09:00', 24, new Date('2026-12-04T02:00:01.000Z'))).toBe(
      false,
    );

    // Kết thúc slot 11:00 VN = 04:00Z
    expect(hasSlotEnded('2026-12-05', '11:00', new Date('2026-12-05T03:59:59.000Z'))).toBe(false);
    expect(hasSlotEnded('2026-12-05', '11:00', new Date('2026-12-05T04:00:00.000Z'))).toBe(true);
  });

  it('sinh mã vé TTV-YYMM-XXXX theo múi giờ Việt Nam và giữ máy trạng thái SM-06', () => {
    // 2026-11-30T18:00:00Z = 2026-12-01T01:00:00+07:00 -> TTV-2612-XXXX
    const code = generateTourBookingCode(new Date('2026-11-30T18:00:00.000Z'));
    expect(code).toMatch(/^TTV-2612-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/);
    expect(tourBookingTransitions.pending_payment).toEqual(['confirmed', 'cancelled']);
    expect(tourBookingTransitions.confirmed).toEqual(['checked_in', 'cancelled', 'no_show']);
    expect(tourBookingTransitions.checked_in).toEqual(['completed']);
    expect(tourBookingTransitions.completed).toEqual([]);
  });
});

describe('báo vườn không đón', () => {
  it('cho ân hạn 24 giờ sau giờ kết thúc', () => {
    expect(NO_SHOW_GRACE_HOURS).toBe(24);
    expect(noShowDeadline('2026-12-01', '10:00').toISOString()).toBe('2026-12-02T03:00:00.000Z');
  });

  it('mở từ giờ bắt đầu đến hết mốc ân hạn', () => {
    const can = (at: string) => canReportNoHost('2026-12-01', '08:00', '10:00', new Date(at));
    expect(can('2026-12-01T07:59:59+07:00')).toBe(false);
    expect(can('2026-12-01T08:00:00+07:00')).toBe(true);
    expect(can('2026-12-02T10:00:00+07:00')).toBe(true);
    expect(can('2026-12-02T10:00:01+07:00')).toBe(false);
  });
});
