import { describe, expect, it } from 'vitest';
import {
  buyerMustConfirm,
  checkReallocation,
  fullyConfirmed,
  maxMovable,
  valueDelta,
} from './reallocation-rules.js';
import type { ReallocationSnapshot } from './reallocation-rules.js';

const now = new Date('2026-11-21T05:00:00Z');
const snapshot = (over: Partial<ReallocationSnapshot> = {}): ReallocationSnapshot => ({
  requestStatus: 'in_production',
  source: { artisanId: 'a', status: 'in_production', quantity: 400 },
  receiver: {
    artisanId: 'b',
    accountActive: true,
    profilePublic: true,
    bid: {
      status: 'not_chosen',
      quantity: 300,
      validUntil: '2026-12-31',
      deliverableOn: '2026-12-20',
    },
    held: 100,
  },
  ...over,
});

describe('quy tắc điều phối lại (QT-PB-18)', () => {
  it('hợp lệ khi đủ điều kiện và nằm trong giới hạn', () => {
    expect(checkReallocation(snapshot(), 200, now)).toBeNull();
    expect(maxMovable(snapshot())).toBe(200);
  });

  it('từ chối theo từng điều kiện, đúng loại lỗi', () => {
    const kind = (s: ReallocationSnapshot, q = 100) => checkReallocation(s, q, now)?.kind;
    expect(kind(snapshot({ requestStatus: 'cancelled' }))).toBe('order');
    expect(kind(snapshot({ requestStatus: 'delivered' }))).toBe('order');
    expect(kind(snapshot({ source: { artisanId: 'a', status: 'delivered', quantity: 400 } }))).toBe(
      'source',
    );
    expect(kind(snapshot({ source: { artisanId: 'a', status: 'cancelled', quantity: 0 } }))).toBe(
      'source',
    );
    const receiver = snapshot().receiver;
    expect(kind(snapshot({ receiver: { ...receiver, artisanId: 'a' } }))).toBe('receiver');
    expect(kind(snapshot({ receiver: { ...receiver, accountActive: false } }))).toBe('receiver');
    expect(kind(snapshot({ receiver: { ...receiver, profilePublic: false } }))).toBe('receiver');
    expect(kind(snapshot({ receiver: { ...receiver, bid: null } }))).toBe('receiver');
    for (const status of ['withdrawn', 'expired', 'submitted'] as const) {
      expect(kind(snapshot({ receiver: { ...receiver, bid: { ...receiver.bid!, status } } }))).toBe(
        'receiver',
      );
    }
    expect(
      kind(
        snapshot({
          receiver: { ...receiver, bid: { ...receiver.bid!, validUntil: '2026-11-20' } },
        }),
      ),
    ).toBe('receiver');
    expect(
      kind(
        snapshot({
          receiver: { ...receiver, bid: { ...receiver.bid!, deliverableOn: '2026-11-20' } },
        }),
      ),
    ).toBe('receiver');
    expect(kind(snapshot(), 0)).toBe('quantity');
    expect(kind(snapshot(), -5)).toBe('quantity');
    expect(kind(snapshot(), 1.5)).toBe('quantity');
    expect(kind(snapshot(), 401)).toBe('quantity');
  });

  it('giới hạn nhà vườn nhận tính trên mọi phần họ đang giữ trong đơn', () => {
    expect(checkReallocation(snapshot(), 201, now)?.message).toMatch(/tối đa 200/);
    expect(checkReallocation(snapshot(), 200, now)).toBeNull();
    const full = snapshot();
    full.receiver.held = 300;
    expect(maxMovable(full)).toBe(0);
    expect(checkReallocation(full, 1, now)?.message).toMatch(/đã giữ đủ/);
    // Giới hạn theo phần nguồn nhỏ hơn giới hạn của nhà vườn nhận.
    const small = snapshot({ source: { artisanId: 'a', status: 'pending', quantity: 50 } });
    expect(maxMovable(small)).toBe(50);
  });

  it('khách mua chỉ phải xác nhận khi tổng giá trị tăng', () => {
    expect(valueDelta(100, 3000, 3500)).toBe(50_000);
    expect(valueDelta(100, 3000, 3000)).toBe(0);
    expect(valueDelta(100, 3500, 3000)).toBe(-50_000);
    expect(buyerMustConfirm(50_000)).toBe(true);
    expect(buyerMustConfirm(0)).toBe(false);
    expect(buyerMustConfirm(-50_000)).toBe(false);
  });

  it('đủ xác nhận: nhà vườn nhận, cộng khách mua khi bắt buộc', () => {
    const t = new Date();
    expect(
      fullyConfirmed({ buyerRequired: false, receiverConfirmedAt: null, buyerConfirmedAt: null }),
    ).toBe(false);
    expect(
      fullyConfirmed({ buyerRequired: false, receiverConfirmedAt: t, buyerConfirmedAt: null }),
    ).toBe(true);
    expect(
      fullyConfirmed({ buyerRequired: true, receiverConfirmedAt: t, buyerConfirmedAt: null }),
    ).toBe(false);
    expect(
      fullyConfirmed({ buyerRequired: true, receiverConfirmedAt: null, buyerConfirmedAt: t }),
    ).toBe(false);
    expect(
      fullyConfirmed({ buyerRequired: true, receiverConfirmedAt: t, buyerConfirmedAt: t }),
    ).toBe(true);
  });
});
