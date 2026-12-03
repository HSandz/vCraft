import { describe, expect, it } from 'vitest';
import type { BatchSummary } from './manage-api';
import { classifyBatchStage, groupBatchesByStage, STAGE_COLUMNS } from './stage-board';

function makeBatch(overrides: Partial<BatchSummary> = {}): BatchSummary {
  return {
    id: 'b-1',
    code: 'TT-26-001',
    name: 'Lứa hoa mẫu',
    status: 'published',
    productId: 'p-1',
    productName: 'Hoa cúc vàng',
    startDate: '2026-11-01',
    expectedUnit: 'canh',
    expectedQty: 500,
    harvestedQty: null,
    reservedQty: 0,
    deliveredQty: 0,
    availableQty: 500,
    milestoneCount: 1,
    expectedHarvestOn: '2026-12-20',
    latestStage: null,
    latestMilestoneOn: null,
    latestPhoto: null,
    ...overrides,
  };
}

describe('stage-board', () => {
  it('có đủ 6 cột giai đoạn đúng thứ tự canh tác', () => {
    expect(STAGE_COLUMNS.map((c) => c.label)).toEqual([
      'Làm đất',
      'Xuống giống',
      'Chăm sóc',
      'Nở',
      'Thu hoạch',
      'Đã bán',
    ]);
  });

  it('phân loại đúng theo tên mốc mới nhất có hoặc không dấu', () => {
    expect(classifyBatchStage(makeBatch({ latestStage: 'Lên luống & làm đất' }))).toBe('lam-dat');
    expect(classifyBatchStage(makeBatch({ latestStage: 'Xuống giống cúc lưới' }))).toBe(
      'xuong-giong',
    );
    expect(classifyBatchStage(makeBatch({ latestStage: 'Tỉa nụ và tưới giữ ẩm' }))).toBe(
      'cham-soc',
    );
    expect(classifyBatchStage(makeBatch({ latestStage: 'Hoa nở rộ 70%' }))).toBe('no');
    expect(classifyBatchStage(makeBatch({ latestStage: 'Thu hoạch sáng sớm' }))).toBe('thu-hoach');
    expect(classifyBatchStage(makeBatch({ latestStage: 'Đóng bó & giao xe lạnh' }))).toBe('da-ban');
  });

  it('ưu tiên xếp lô đã đóng hoặc đã giao hết vào cột Đã bán và giữ fallback hợp lý', () => {
    expect(classifyBatchStage(makeBatch({ status: 'closed', latestStage: 'Thu hoạch' }))).toBe(
      'da-ban',
    );
    expect(classifyBatchStage(makeBatch({ status: 'draft', latestStage: null }))).toBe('lam-dat');
    expect(classifyBatchStage(makeBatch({ status: 'published', deliveredQty: 120 }))).toBe(
      'da-ban',
    );
    expect(
      classifyBatchStage(makeBatch({ status: 'published', latestStage: 'Ghi chú chung' })),
    ).toBe('cham-soc');
  });

  it('gom danh sách lô vào đúng từng cột mà không làm rơi lô nào', () => {
    const columns = groupBatchesByStage([
      makeBatch({ id: '1', latestStage: 'Làm đất' }),
      makeBatch({ id: '2', latestStage: 'Xuống giống' }),
      makeBatch({ id: '3', status: 'closed' }),
    ]);
    expect(columns.find((c) => c.key === 'lam-dat')?.items.map((b) => b.id)).toEqual(['1']);
    expect(columns.find((c) => c.key === 'xuong-giong')?.items.map((b) => b.id)).toEqual(['2']);
    expect(columns.find((c) => c.key === 'da-ban')?.items.map((b) => b.id)).toEqual(['3']);
    expect(columns.reduce((sum, c) => sum + c.items.length, 0)).toBe(3);
  });
});
