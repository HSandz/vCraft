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
    const candidateQuery = {
      innerJoin: () => candidateQuery,
      select: () => candidateQuery,
      addSelect: () => candidateQuery,
      where: () => candidateQuery,
      andWhere: () => candidateQuery,
      orderBy: () => candidateQuery,
      addOrderBy: () => candidateQuery,
      limit: () => candidateQuery,
      getRawMany: async () => candidates,
    };
    const database = {
      // Vé giữ chỗ hết hạn: không có; vé đã qua giờ tham quan: `candidates`.
      getRepository: () => ({ find: async () => [], createQueryBuilder: () => candidateQuery }),
      transaction: async (task: (manager: unknown) => Promise<void>) =>
        task({
          getRepository: () => ({
            findOne: async ({ where }: { where: { id?: string } }) =>
              where.id && !where.id.startsWith('slot-')
                ? { id: where.id, status: 'checked_in' }
                : null,
          }),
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
        {},
      ] as unknown as ConstructorParameters<typeof TourismService>),
    );
    await expect(service.sweep()).rejects.toThrow('1 bản ghi lỗi');
    expect(complete.mock.calls.map(([, booking]) => booking.id)).toEqual(['loi', 'sau']);
  });
});
