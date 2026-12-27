import { describe, expect, it } from 'vitest';
import { formatBidDeadline } from './request-table';

describe('formatBidDeadline (OPS-09)', () => {
  const now = new Date('2026-12-26T10:00:00.000Z');

  it('hiển thị rõ hạn đang mở, đã hết hạn, bản nháp và đã kết thúc thay cho gạch ngang trống', () => {
    const active = formatBidDeadline(
      { phase: 'receiving', status: 'bidding', bidDeadline: '2026-12-28T10:00:00.000Z' },
      now,
    );
    expect(active.closed).toBe(false);
    expect(active.text).toContain('28/12/2026');

    const exactDeadline = formatBidDeadline(
      { phase: 'receiving', status: 'bidding', bidDeadline: now.toISOString() },
      now,
    );
    expect(exactDeadline.closed).toBe(false);

    const expired = formatBidDeadline(
      { phase: 'receiving', status: 'bidding', bidDeadline: '2026-12-25T10:00:00.000Z' },
      now,
    );
    expect(expired.closed).toBe(true);
    expect(expired.text).toBe('Đã hết hạn');
    expect(expired.meta).toContain('25/12/2026');

    const closed = formatBidDeadline(
      { phase: 'closed', status: 'bidding', bidDeadline: '2026-12-20T10:00:00.000Z' },
      now,
    );
    expect(closed.closed).toBe(true);
    expect(closed.text).toBe('Đã kết thúc');
    expect(closed.meta).toBe('20/12/2026');

    const draft = formatBidDeadline({ phase: null, status: 'draft', bidDeadline: null }, now);
    expect(draft.text).toBe('Chưa mở chào giá');
  });
});
