import { describe, expect, it } from 'vitest';
import {
  biddingPhase,
  isAcceptingBids,
  isBeforeOrAtBidDeadline,
  isPastBidDeadline,
} from './bid-deadline.js';

describe('quy tắc hạn nhận chào giá (TC-07, KT-08)', () => {
  const deadline = new Date('2026-11-17T16:59:59.000Z');
  const before = new Date(deadline.getTime() - 1);
  const exact = new Date(deadline.getTime());
  const after = new Date(deadline.getTime() + 1);

  it('cho phép nhận chào giá ngay trước và tại đúng thời điểm hạn, chỉ đóng sau hạn', () => {
    expect(isBeforeOrAtBidDeadline(deadline, before)).toBe(true);
    expect(isBeforeOrAtBidDeadline(deadline, exact)).toBe(true);
    expect(isBeforeOrAtBidDeadline(deadline, after)).toBe(false);

    expect(isPastBidDeadline(deadline, before)).toBe(false);
    expect(isPastBidDeadline(deadline, exact)).toBe(false);
    expect(isPastBidDeadline(deadline, after)).toBe(true);

    const open = { status: 'bidding' as const, bidDeadline: deadline, bidsClosedAt: null };
    expect(isAcceptingBids(open, before)).toBe(true);
    expect(isAcceptingBids(open, exact)).toBe(true);
    expect(isAcceptingBids(open, after)).toBe(false);

    expect(biddingPhase(open, before)).toBe('receiving');
    expect(biddingPhase(open, exact)).toBe('receiving');
    expect(biddingPhase(open, after)).toBe('closed');
  });

  it('đóng nhận ngay khi có bidsClosedAt hoặc khi yêu cầu đã rời trạng thái mở', () => {
    const closedEarly = {
      status: 'sent' as const,
      bidDeadline: deadline,
      bidsClosedAt: new Date(before.getTime() - 1000),
    };
    expect(isAcceptingBids(closedEarly, before)).toBe(false);
    expect(biddingPhase(closedEarly, before)).toBe('closed');

    expect(
      biddingPhase({ status: 'accepted', bidDeadline: deadline, bidsClosedAt: null }, before),
    ).toBeNull();
  });
});
