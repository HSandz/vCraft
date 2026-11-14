import { describe, expect, it } from 'vitest';
import { aggregateStatus, isLate, suggestPlan, validateLines } from './plan-rules.js';

const bid = (
  id: string,
  artisanId: string,
  quantity: number,
  unitPrice: number,
  deliverableOn: string,
  at = 1,
) => ({
  id,
  requestId: 'r',
  artisanId,
  quantity,
  unitPrice,
  deliverableOn,
  submittedAt: new Date(2026, 10, at),
  status: 'submitted' as const,
});
const request = { id: 'r', quantity: 5000, neededOn: '2026-12-10' };

describe('gợi ý và kiểm tra phương án cung ứng (QT-PB-02…05)', () => {
  it('gợi ý ưu tiên giá thấp, giao kịp trước; dùng chào giá giao trễ chỉ khi chưa đủ', () => {
    const bids = [
      bid('a', 'A', 2000, 3200, '2026-12-05'),
      bid('b', 'B', 2500, 3300, '2026-12-06'),
      bid('c', 'C', 1500, 3500, '2026-12-07'),
      bid('late', 'D', 9000, 1000, '2026-12-20'),
    ];
    const { lines, shortfall } = suggestPlan(request, bids);
    expect(lines.map((l) => [l.bidId, l.quantity])).toEqual([
      ['a', 2000],
      ['b', 2500],
      ['c', 500],
    ]);
    expect(shortfall).toBe(0);
    const short = suggestPlan(request, bids.slice(0, 2));
    expect(short.shortfall).toBe(500);
    const withLate = suggestPlan(request, [bids[0]!, bids[3]!]);
    expect(withLate.lines.at(-1)).toMatchObject({ bidId: 'late', late: true, quantity: 3000 });
  });

  it('từ chối số lượng vượt chào giá, tổng vượt yêu cầu, hai dòng cùng một nhà vườn, chào giá hết hiệu lực', () => {
    const bids = [bid('a', 'A', 2000, 3200, '2026-12-05'), bid('b', 'B', 2500, 3300, '2026-12-06')];
    expect(
      validateLines([{ bidId: 'a', quantity: 2200 }], bids, request)['lines.0.quantity'],
    ).toBeDefined();
    expect(
      validateLines(
        [
          { bidId: 'a', quantity: 2000 },
          { bidId: 'b', quantity: 2500 },
        ],
        bids,
        { ...request, quantity: 4000 },
      ).lines,
    ).toBeDefined();
    expect(
      validateLines(
        [
          { bidId: 'a', quantity: 1 },
          { bidId: 'a', quantity: 2 },
        ],
        bids,
        request,
      )['lines.1.bidId'],
    ).toBeDefined();
    const expired = [{ ...bids[0]!, status: 'expired' as never }];
    expect(
      validateLines([{ bidId: 'a', quantity: 10 }], expired, request)['lines.0.bidId'],
    ).toBeDefined();
    expect(
      validateLines(
        [
          { bidId: 'a', quantity: 2000 },
          { bidId: 'b', quantity: 2500 },
        ],
        bids,
        request,
      ),
    ).toEqual({});
    expect(validateLines([], bids, request).lines).toBeDefined();
  });

  it('trạng thái tổng hợp không lùi và bỏ qua phần bị hủy (QT-PB-11)', () => {
    const s = (...status: string[]) => status.map((x) => ({ status: x as never }));
    expect(aggregateStatus(s('pending', 'pending'), 'accepted')).toBe('accepted');
    expect(aggregateStatus(s('in_production', 'pending'), 'accepted')).toBe('in_production');
    expect(aggregateStatus(s('delivered', 'cancelled'), 'in_production')).toBe('delivered');
    // Một phần đã bắt đầu rồi bị hủy không đưa đơn về Buyer Accepted.
    expect(aggregateStatus(s('cancelled', 'pending'), 'in_production')).toBe('in_production');
    expect(aggregateStatus(s('delivered', 'pending'), 'in_production')).toBe('in_production');
  });

  it('nhãn Trễ hạn chỉ cho phần chưa giao quá ngày cam kết', () => {
    expect(isLate({ status: 'pending', committedOn: '2026-11-01' }, '2026-11-02')).toBe(true);
    expect(isLate({ status: 'in_production', committedOn: '2026-11-02' }, '2026-11-02')).toBe(
      false,
    );
    expect(isLate({ status: 'delivered', committedOn: '2026-11-01' }, '2026-11-09')).toBe(false);
  });
});
