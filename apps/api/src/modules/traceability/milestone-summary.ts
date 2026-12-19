import { In, type EntityManager } from 'typeorm';
import { Milestone } from './traceability.entities.js';

export interface BatchMilestoneSummary {
  batchId: string;
  count: number;
  latestId: string | null;
  latestStage: string | null;
  latestMilestoneOn: string | null;
}

/**
 * Số mốc và mốc mới nhất (theo ngày làm rồi giờ tạo) của mỗi lô, cho danh sách lô và "Việc cần làm".
 * Đọc các mốc đã sắp xếp rồi gom trong TypeScript để không dùng hàm gom mảng riêng của một hệ quản trị;
 * mỗi lô chỉ có vài chục mốc nên chi phí chấp nhận được. Lô không có mốc thì không có phần tử.
 */
export async function summarizeBatchMilestones(
  manager: EntityManager,
  batchIds: string[],
): Promise<BatchMilestoneSummary[]> {
  if (batchIds.length === 0) return [];
  const rows = await manager.getRepository(Milestone).find({
    select: { id: true, batchId: true, stage: true, doneOn: true },
    where: { batchId: In(batchIds) },
    order: { doneOn: 'DESC', createdAt: 'DESC' },
  });
  const byBatch = new Map<string, BatchMilestoneSummary>();
  for (const row of rows) {
    const entry = byBatch.get(row.batchId);
    if (entry) entry.count += 1;
    else
      byBatch.set(row.batchId, {
        batchId: row.batchId,
        count: 1,
        latestId: row.id,
        latestStage: row.stage,
        latestMilestoneOn: row.doneOn,
      });
  }
  return [...byBatch.values()];
}
