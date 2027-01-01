import { describe, expect, it } from 'vitest';
import { settlement } from '../payments/money.js';
import { deliveryTimeSlots } from '../quotations/rfq-lines.dto.js';
import {
  codAllowed,
  overdueCreatedBefore,
  deliveryOverdue,
  promisedDeliveryEnd,
} from './retail-rules.js';

describe('quy tắc thanh toán bán lẻ', () => {
  it('cho COD đến đúng 2 triệu nếu từng vườn đồng ý', () => {
    expect(codAllowed(2_000_000n, [true, true])).toBe(true);
    expect(codAllowed(2_000_001n, [true])).toBe(false);
    expect(codAllowed(100_000n, [true, false])).toBe(false);
  });

  it('làm tròn phí 5% theo số nguyên và giữ nguyên tổng giao dịch', () => {
    const result = settlement(120_010n, 1000n, 500);
    expect(result).toEqual({ refund: 1000n, commission: 5951n, net: 113059n });
    expect(result.refund + result.commission + result.net).toBe(120010n);
  });
});

describe('hẹn giao đơn bán lẻ', () => {
  const end = (createdAt: string, slot = '08:00-11:00') =>
    promisedDeliveryEnd(new Date(createdAt), slot).toISOString();

  it('đặt trước 16:00 giờ Việt Nam thì giao ngày hôm sau', () => {
    expect(end('2026-12-24T15:59:59+07:00')).toBe('2026-12-25T04:00:00.000Z');
    // 01:00 ngày 24 giờ Việt Nam vẫn là ngày 23 theo UTC.
    expect(end('2026-12-24T01:00:00+07:00')).toBe('2026-12-25T04:00:00.000Z');
  });

  it('từ 16:00 thì giao ngày kế tiếp nữa, kể cả khi qua năm mới', () => {
    expect(end('2026-12-24T16:00:00+07:00')).toBe('2026-12-26T04:00:00.000Z');
    expect(end('2026-12-31T20:00:00+07:00', '04:00-07:00')).toBe('2027-01-02T00:00:00.000Z');
    expect(end('2026-12-24T23:30:00+07:00', '18:00-21:00')).toBe('2026-12-26T14:00:00.000Z');
  });

  it('lọc theo lúc tạo đơn khớp hạn của từng khung, kể cả mốc giao thừa và 16 giờ', () => {
    for (const slot of deliveryTimeSlots)
      for (const hour of ['00:01:00', '15:59:59', '16:00:00', '23:59:59']) {
        const createdAt = new Date(`2026-12-31T${hour}+07:00`);
        const due = promisedDeliveryEnd(createdAt, slot).getTime() + 86_400_000;
        for (const delta of [-1, 0, 1, 86_400_000]) {
          const now = new Date(due + delta);
          expect(createdAt < overdueCreatedBefore(now, slot)).toBe(
            deliveryOverdue({ status: 'in_transit', createdAt, timeSlot: slot }, now),
          );
        }
      }
  });

  it('chỉ quá hẹn khi chưa giao và trễ hơn 24 giờ', () => {
    const order = {
      status: 'preparing',
      createdAt: new Date('2026-12-24T09:00:00+07:00'),
      timeSlot: '08:00-11:00',
    };
    expect(deliveryOverdue(order, new Date('2026-12-26T11:00:00+07:00'))).toBe(false);
    expect(deliveryOverdue(order, new Date('2026-12-26T11:00:01+07:00'))).toBe(true);
    expect(
      deliveryOverdue({ ...order, status: 'delivered' }, new Date('2027-01-09T00:00:00Z')),
    ).toBe(false);
  });
});
