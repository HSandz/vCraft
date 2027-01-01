import { describe, expect, it, vi } from 'vitest';
import { batchCapacity, classifyBatchStage } from './batch-rules.js';
import { TraceabilityService } from './traceability.service.js';

describe('batchCapacity', () => {
  it('computes availableQty from harvestedQty when present, falling back to expectedQty', () => {
    expect(
      batchCapacity({ expectedQty: 500, harvestedQty: null, reservedQty: 120, deliveredQty: 0 }),
    ).toEqual({
      expectedQty: 500,
      harvestedQty: null,
      reservedQty: 120,
      deliveredQty: 0,
      availableQty: 380,
    });

    expect(
      batchCapacity({ expectedQty: 500, harvestedQty: 420, reservedQty: 120, deliveredQty: 80 }),
    ).toEqual({
      expectedQty: 500,
      harvestedQty: 420,
      reservedQty: 120,
      deliveredQty: 80,
      availableQty: 300,
    });
  });

  it('clamps availableQty at 0 and keeps null for untracked batches', () => {
    expect(
      batchCapacity({ expectedQty: 100, harvestedQty: 90, reservedQty: 100, deliveredQty: 0 })
        .availableQty,
    ).toBe(0);
    expect(
      batchCapacity({ expectedQty: null, harvestedQty: null, reservedQty: 0, deliveredQty: 0 })
        .availableQty,
    ).toBeNull();
  });
});

describe('classifyBatchStage', () => {
  it('separates revoked batches from cultivation stages', () => {
    expect(
      classifyBatchStage({
        status: 'revoked',
        latestStage: 'Chăm sóc: tưới, bón phân, làm cỏ',
        deliveredQty: 0,
      }),
    ).toBe('thu-hoi');
    expect(
      classifyBatchStage({
        status: 'revoked',
        latestStage: 'Phân loại, bó, đóng gói',
        deliveredQty: 100,
      }),
    ).toBe('thu-hoi');
  });

  it('keeps partial deliveries among harvests until delivered quantity covers actual or estimated yield', () => {
    expect(
      classifyBatchStage({
        status: 'published',
        expectedQty: 24000,
        deliveredQty: 60,
        latestStage: 'Xuất vườn',
      }),
    ).toBe('thu-hoach');
    expect(
      classifyBatchStage({
        status: 'published',
        expectedQty: 24000,
        harvestedQty: 60,
        deliveredQty: 60,
      }),
    ).toBe('da-ban');
  });

  it('counts a published batch without capacity and with real delivery as exported', () => {
    expect(
      classifyBatchStage({
        status: 'published',
        latestStage: 'Chăm sóc: tưới, bón phân, làm cỏ',
        deliveredQty: 40,
      }),
    ).toBe('da-ban');
    expect(classifyBatchStage({ status: 'published', latestStage: null, deliveredQty: 40 })).toBe(
      'da-ban',
    );
  });

  it('classifies sold, closed, and cultivation stages accurately without conflating packing with sold', () => {
    expect(
      classifyBatchStage({
        status: 'published',
        latestStage: 'Phân loại, bó, đóng gói',
        deliveredQty: 0,
      }),
    ).toBe('cham-soc');
    expect(
      classifyBatchStage({
        status: 'published',
        latestStage: 'Phân loại, bó, đóng gói',
        deliveredQty: 50,
      }),
    ).toBe('da-ban');
    expect(
      classifyBatchStage({
        status: 'closed',
        latestStage: 'Phân loại, bó, đóng gói',
        deliveredQty: 0,
      }),
    ).toBe('da-ban');
    expect(
      classifyBatchStage({
        status: 'published',
        latestStage: 'Xuất vườn',
        deliveredQty: 0,
      }),
    ).toBe('da-ban');
    expect(
      classifyBatchStage({
        status: 'draft',
        latestStage: 'Xuống giống',
        deliveredQty: 0,
      }),
    ).toBe('xuong-giong');
    expect(
      classifyBatchStage({
        status: 'published',
        latestStage: 'Điều khiển sinh trưởng: thắp đèn, bấm ngọn, tỉa nụ',
        deliveredQty: 0,
      }),
    ).toBe('cham-soc');
  });
});

describe('TraceabilityService.boardMine (> 500 batches)', () => {
  it('đếm đủ 100% stageCounts trên toàn vườn vượt mốc 500 lô trong khi giới hạn số thẻ trả về', async () => {
    const total = 620;
    const now = new Date('2026-12-26T00:00:00.000Z');
    const allRows = Array.from({ length: total }, (_, idx) => {
      // 0..199 (200 lô): 150 closed (da-ban), 40 published delivered=0 (cham-soc), 10 revoked (thu-hoi)
      // 200..619 (420 lô): 300 closed (da-ban), 100 draft (xuong-giong qua mốc), 20 revoked (thu-hoi)
      let status: 'draft' | 'published' | 'closed' | 'revoked' = 'closed';
      if (idx < 200) {
        if (idx >= 190) status = 'revoked';
        else if (idx >= 150) status = 'published';
      } else if (idx >= 600) {
        status = 'revoked';
      } else if (idx >= 500) {
        status = 'draft';
      }
      return {
        id: `batch-${idx}`,
        code: `TT-2612-${String(idx + 1).padStart(4, '0')}`,
        name: `Lô ${idx + 1}`,
        status,
        productId: 'prod-1',
        startDate: '2026-11-01',
        expectedHarvestOn: null,
        expectedUnit: 'canh',
        expectedQty: 500,
        harvestedQty: null,
        reservedQty: 0,
        deliveredQty: 0,
        contentUpdatedAt: now,
      };
    });

    const getPage = vi.fn((skip: number, take: number) => allRows.slice(skip, skip + take));
    const batchesRepo = {
      createQueryBuilder: () => {
        let skip = 0,
          take = 0;
        const builder = {
          innerJoin: () => builder,
          where: () => builder,
          orderBy: () => builder,
          addOrderBy: () => builder,
          select: () => builder,
          limit: (n: number) => {
            take = n;
            return builder;
          },
          offset: (n: number) => {
            skip = n;
            return builder;
          },
          getManyAndCount: async () => [allRows.slice(0, take), total],
          getMany: async () => getPage(skip, take),
        };
        return builder;
      },
    };
    const productsRepo = {
      find: vi.fn(async () => [{ id: 'prod-1', name: 'Cúc vàng' }]),
    };
    const milestoneRepo = {
      find: vi.fn(
        async ({ where }: { where: { batchId: { _value?: string[]; value?: string[] } } }) => {
          const ids: string[] = where.batchId._value ?? where.batchId.value ?? [];
          return ids.map((batchId) => {
            const idx = Number(batchId.replace('batch-', ''));
            return {
              id: `ms-${idx}`,
              batchId,
              stage: idx >= 500 && idx < 600 ? 'Xuống giống' : 'Phân loại, bó, đóng gói',
              doneOn: '2026-12-01',
            };
          });
        },
      ),
    };
    const dataSource = {
      manager: {
        getRepository: vi.fn(() => milestoneRepo),
      },
    };
    const mediaService = {
      register: vi.fn(),
      forOwners: vi.fn(async () => new Map()),
    };

    const service = new TraceabilityService(
      dataSource as never,
      batchesRepo as never,
      {} as never, // milestones
      productsRepo as never,
      {} as never, // profiles
      {} as never, // certificates
      {} as never, // accounts
      mediaService as never,
      {} as never, // catalog
      {} as never, // history
      {} as never, // notifications
      {} as never, // farmMetrics
      { now: () => now } as never,
      { publicBaseUrl: 'https://vbloom.example' } as never,
      {} as never, // dialect
    );
    vi.spyOn(
      service as unknown as { artisanProfile: () => Promise<{ id: string }> },
      'artisanProfile',
    ).mockResolvedValue({ id: 'farm-1' });

    const res = await service.boardMine({ id: 'u-1', role: 'member' } as never, {});

    expect(res.total).toBe(620);
    expect(res.items).toHaveLength(TraceabilityService.BOARD_MAX_ITEMS);
    expect(res.truncated).toBe(true);
    expect(res.stageCounts).toEqual({
      'lam-dat': 0,
      'xuong-giong': 100,
      'cham-soc': 40,
      no: 0,
      'thu-hoach': 0,
      'da-ban': 450,
      'thu-hoi': 30,
    });
    const sum = Object.values(res.stageCounts).reduce((a, b) => a + b, 0);
    expect(sum).toBe(620);
    // Đọc phần vượt mốc theo khối tối giản, không gây N+1 (1 lần chunk cho 420 lô còn lại).
    expect(getPage).toHaveBeenCalledTimes(1);
    expect(getPage).toHaveBeenCalledWith(200, TraceabilityService.BOARD_COUNT_CHUNK);
    expect(milestoneRepo.find).toHaveBeenCalledTimes(2);
  });
});
