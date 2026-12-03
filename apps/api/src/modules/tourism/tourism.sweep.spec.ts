import { describe, expect, it, vi } from 'vitest';
import { TourismService } from './tourism.service.js';

describe('TourismService.sweep', () => {
  it('một vé không quyết toán được không chặn vé sau và vẫn báo lỗi', async () => {
    const candidates = ['loi', 'sau'].map((id) => ({
      id,
      slotId: `slot-${id}`,
      visitDate: '2026-12-01',
      endTime: '10:00',
    }));
    const database = {
      // Lượt đầu: vé giữ chỗ hết hạn (không có); lượt hai: vé đã qua giờ tham quan.
      query: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce(candidates),
      transaction: async (task: (manager: unknown) => Promise<void>) =>
        task({
          query: async (sql: string, [id]: string[]) =>
            sql.includes('tour_bookings') ? [{ id, status: 'checked_in' }] : [],
        }),
    };
    const complete = vi.fn(async (_manager: unknown, booking: { id: string }) => {
      if (booking.id === 'loi') throw new Error('ESCROW_MISMATCH');
    });
    const service = new TourismService(
      ...([
        database,
        {},
        { now: () => new Date('2026-12-04T00:00:00Z') },
        { register: () => {} },
        {},
        {},
        { complete },
      ] as unknown as ConstructorParameters<typeof TourismService>),
    );
    await expect(service.sweep()).rejects.toThrow('Không xử lý được 1 vé');
    expect(complete.mock.calls.map(([, booking]) => booking.id)).toEqual(['loi', 'sau']);
  });
});
