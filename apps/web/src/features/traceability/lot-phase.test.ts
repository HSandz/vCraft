import { describe, expect, it } from 'vitest';
import { lotPhase } from './lot-phase';

describe('Trạng thái lứa hoa cho khách (C-2)', () => {
  const noonVn = new Date('2026-11-17T05:00:00Z'); // 12:00 giờ Việt Nam ngày 17/11/2026

  it('phân biệt ngưỡng 14 và 15 ngày tới ngày thu hoạch', () => {
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-02' }, noonVn)).toBe(
      'Đang lớn, dự kiến thu 2/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-01' }, noonVn)).toBe(
      'Sắp thu hoạch, dự kiến 1/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-17' }, noonVn)).toBe(
      'Sắp thu hoạch, dự kiến 17/11/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-16' }, noonVn)).toBe(
      'Đã thu hoạch 16/11/2026',
    );
  });

  it('chuyển ngày đúng nửa đêm giờ Việt Nam (17:00 UTC)', () => {
    const beforeMidnight = new Date('2026-11-17T16:59:59Z'); // 23:59:59 ngày 17/11 VN
    const atMidnight = new Date('2026-11-17T17:00:00Z'); // 00:00:00 ngày 18/11 VN

    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-02' }, beforeMidnight)).toBe(
      'Đang lớn, dự kiến thu 2/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-12-02' }, atMidnight)).toBe(
      'Sắp thu hoạch, dự kiến 2/12/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-17' }, beforeMidnight)).toBe(
      'Sắp thu hoạch, dự kiến 17/11/2026',
    );
    expect(lotPhase({ status: 'published', expectedHarvestOn: '2026-11-17' }, atMidnight)).toBe(
      'Đã thu hoạch 17/11/2026',
    );
  });

  it('xử lý lứa đã đóng và lứa không có ngày thu dự kiến', () => {
    expect(
      lotPhase(
        { status: 'closed', expectedHarvestOn: '2026-11-03', closedAt: '2026-11-14T10:00:00Z' },
        noonVn,
      ),
    ).toBe('Đã thu hoạch 3/11/2026');
    expect(
      lotPhase(
        { status: 'closed', expectedHarvestOn: '2026-12-05', closedAt: '2026-11-17T18:00:00Z' },
        noonVn,
      ),
    ).toBe('Đã thu hoạch 18/11/2026');
    expect(lotPhase({ status: 'published', expectedHarvestOn: null }, noonVn)).toBe(
      'Đang chăm tại vườn',
    );
  });
});
