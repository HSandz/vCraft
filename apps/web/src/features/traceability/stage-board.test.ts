import { describe, expect, it } from 'vitest';
import type { BatchSummary } from './manage-api';
import {
  canonicalStageSuggestions,
  classifyBatchStage,
  countBatchesByStage,
  groupBatchesByStage,
  splitBoardGroups,
  STAGE_COLUMNS,
} from './stage-board';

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
    expect(classifyBatchStage(makeBatch({ latestStage: 'Xuất vườn' }))).toBe('da-ban');
  });

  it('tách lô bị thu hồi ra khỏi nhóm canh tác (FARM-04)', () => {
    expect(
      classifyBatchStage(
        makeBatch({
          status: 'revoked',
          latestStage: 'Phân loại, bó, đóng gói',
          deliveredQty: 61,
        }),
      ),
    ).toBe('thu-hoi');
    expect(
      classifyBatchStage(
        makeBatch({
          status: 'revoked',
          latestStage: 'Chăm sóc: tưới, bón phân',
          deliveredQty: 0,
        }),
      ),
    ).toBe('thu-hoi');
  });

  it('ưu tiên xếp lô đã đóng hoặc đã giao vào cột Đã bán và không trộn lô chưa giao thành Đã bán', () => {
    expect(classifyBatchStage(makeBatch({ status: 'closed', latestStage: 'Thu hoạch' }))).toBe(
      'da-ban',
    );
    expect(
      classifyBatchStage(
        makeBatch({
          status: 'published',
          latestStage: 'Phân loại, bó, đóng gói',
          deliveredQty: 0,
        }),
      ),
    ).toBe('cham-soc');
    expect(
      classifyBatchStage(
        makeBatch({
          status: 'published',
          latestStage: 'Phân loại, bó, đóng gói',
          deliveredQty: 83,
        }),
      ),
    ).toBe('da-ban');
    // Đã có số lượng giao thật thì là Đã bán dù mốc mới nhất là Chăm sóc, khớp đường đếm toàn vườn.
    expect(
      classifyBatchStage(
        makeBatch({
          status: 'published',
          latestStage: 'Chăm sóc: tưới, bón phân',
          deliveredQty: 40,
        }),
      ),
    ).toBe('da-ban');
    expect(classifyBatchStage(makeBatch({ status: 'draft', latestStage: null }))).toBe('lam-dat');
    expect(classifyBatchStage(makeBatch({ status: 'published', deliveredQty: 120 }))).toBe(
      'da-ban',
    );
  });

  it('gom danh sách lô và tách riêng lô bị thu hồi mà không làm rơi lô nào', () => {
    const sample = [
      makeBatch({ id: '1', latestStage: 'Làm đất' }),
      makeBatch({ id: '2', latestStage: 'Xuống giống' }),
      makeBatch({ id: '3', status: 'closed' }),
      makeBatch({ id: '4', status: 'revoked', latestStage: 'Chăm sóc' }),
    ];
    const { cultivation, revoked } = splitBoardGroups(sample);
    expect(cultivation.find((c) => c.key === 'lam-dat')?.items.map((b) => b.id)).toEqual(['1']);
    expect(cultivation.find((c) => c.key === 'xuong-giong')?.items.map((b) => b.id)).toEqual(['2']);
    expect(cultivation.find((c) => c.key === 'da-ban')?.items.map((b) => b.id)).toEqual(['3']);
    expect(cultivation.find((c) => c.key === 'cham-soc')?.items).toEqual([]);
    expect(revoked.map((b) => b.id)).toEqual(['4']);
    expect(cultivation.reduce((sum, c) => sum + c.items.length, 0) + revoked.length).toBe(4);

    const counts = countBatchesByStage(sample);
    expect(counts['lam-dat']).toBe(1);
    expect(counts['xuong-giong']).toBe(1);
    expect(counts['da-ban']).toBe(1);
    expect(counts['thu-hoi']).toBe(1);
    expect(counts['cham-soc']).toBe(0);

    // groupBatchesByStage giữ 6 cột canh tác, không trộn lô thu hồi vào Chăm sóc.
    const cols = groupBatchesByStage(sample);
    expect(cols.reduce((sum, c) => sum + c.items.length, 0)).toBe(3);
  });

  it('khử trùng lặp gợi ý công đoạn giữa danh sách chuẩn và máy chủ (FARM-16)', () => {
    const merged = canonicalStageSuggestions([
      'Làm đất, lên luống',
      'Xuống giống',
      'Chăm sóc: tưới, bón phân, làm cỏ',
      'Điều khiển sinh trưởng: thắp đèn, bấm ngọn, tỉa nụ',
      'Phòng trừ sâu bệnh',
      'Thu hoạch (cắt cành)',
      'Phân loại, bó, đóng gói',
      'Xuất vườn',
    ]);
    expect(merged.filter((s) => s.includes('Làm đất'))).toHaveLength(1);
    expect(merged.filter((s) => s.includes('Chăm sóc'))).toHaveLength(1);
    expect(merged.filter((s) => s.includes('Thu hoạch'))).toHaveLength(1);
    expect(merged.filter((s) => s.includes('Xuống giống'))).toHaveLength(1);
  });
});
