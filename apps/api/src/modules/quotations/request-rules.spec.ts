import { describe, expect, it } from 'vitest';
import { bidIsExpired, biddingPhase, defaultBidDeadline, nextStatus } from './request-rules.js';

describe('máy trạng thái yêu cầu báo giá (QUO-02, CT-01…CT-09)', () => {
  it('đi đúng chuỗi sáu bước, mỗi bước do đúng chủ thể', () => {
    expect(nextStatus('draft', 'send', 'buyer')).toBe('sent');
    expect(nextStatus('sent', 'first_bid', 'system')).toBe('bidding');
    expect(nextStatus('bidding', 'accept', 'buyer')).toBe('accepted');
    expect(nextStatus('accepted', 'start_first_allocation', 'system')).toBe('in_production');
    expect(nextStatus('in_production', 'deliver_all', 'system')).toBe('delivered');
  });

  it('từ chối chuyển tiếp sai: bỏ bước, ngược chiều, sai chủ thể', () => {
    expect(nextStatus('draft', 'accept', 'buyer')).toBeNull();
    expect(nextStatus('sent', 'accept', 'buyer')).toBeNull();
    expect(nextStatus('delivered', 'cancel_after_accept', 'admin')).toBeNull();
    expect(nextStatus('bidding', 'accept', 'artisan')).toBeNull();
    expect(nextStatus('accepted', 'cancel_before_accept', 'buyer')).toBeNull();
    expect(nextStatus('accepted', 'cancel_after_accept', 'buyer')).toBeNull();
    expect(nextStatus('accepted', 'cancel_after_accept', 'admin')).toBe('cancelled');
    expect(nextStatus('sent', 'unfulfil', 'system')).toBe('unfulfilled');
  });
});

describe('trạng thái suy ra từ thời gian (KT-08)', () => {
  const deadline = new Date('2026-11-17T16:59:59.000Z');
  it('giai đoạn nhận chào giá tính theo hạn và việc đóng sớm', () => {
    const open = { status: 'bidding' as const, bidDeadline: deadline, bidsClosedAt: null };
    expect(biddingPhase(open, new Date('2026-11-17T16:59:59.000Z'))).toBe('receiving');
    expect(biddingPhase(open, new Date('2026-11-17T17:00:00.000Z'))).toBe('closed');
    expect(
      biddingPhase({ ...open, bidsClosedAt: new Date() }, new Date('2026-11-15T00:00:00Z')),
    ).toBe('closed');
    expect(biddingPhase({ ...open, status: 'accepted' }, new Date())).toBeNull();
  });

  it('chào giá hết hiệu lực khi quá ngày hết hiệu lực hoặc quá ngày giao được (theo ngày Việt Nam)', () => {
    const bid = { validUntil: '2026-11-20', deliverableOn: '2026-11-25' };
    expect(bidIsExpired(bid, new Date('2026-11-20T16:00:00Z'))).toBe(false); // 23:00 ngày 20 giờ VN
    expect(bidIsExpired(bid, new Date('2026-11-20T17:00:00Z'))).toBe(true); // 00:00 ngày 21 giờ VN
    expect(
      bidIsExpired(
        { validUntil: '2026-12-30', deliverableOn: '2026-11-19' },
        new Date('2026-11-20T01:00:00Z'),
      ),
    ).toBe(true);
  });

  it('hạn mặc định là 23:59 ngày thứ ba sau ngày tạo, không muộn hơn hết ngày cần giao', () => {
    const now = new Date('2026-11-14T03:00:00Z');
    expect(defaultBidDeadline(now, '2026-12-30').toISOString()).toBe('2026-11-17T16:59:59.999Z');
    expect(defaultBidDeadline(now, '2026-11-15').toISOString()).toBe('2026-11-15T16:59:59.999Z');
  });
});
