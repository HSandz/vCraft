import type { BatchSummary } from './manage-api';

export type BatchStageKey = 'lam-dat' | 'xuong-giong' | 'cham-soc' | 'no' | 'thu-hoach' | 'da-ban';

export interface StageColumn {
  key: BatchStageKey;
  label: string;
}

export const STAGE_COLUMNS: readonly StageColumn[] = [
  { key: 'lam-dat', label: 'Làm đất' },
  { key: 'xuong-giong', label: 'Xuống giống' },
  { key: 'cham-soc', label: 'Chăm sóc' },
  { key: 'no', label: 'Nở' },
  { key: 'thu-hoach', label: 'Thu hoạch' },
  { key: 'da-ban', label: 'Đã bán' },
];

export const QUICK_STAGE_CHIPS: readonly string[] = [
  'Làm đất',
  'Xuống giống',
  'Chăm sóc',
  'Nở rộ',
  'Thu hoạch',
  'Đóng bó & giao',
];

function foldStage(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'D')
    .toLowerCase()
    .trim();
}

/** Phân loại lô hoa vào đúng cột trên bảng 6 giai đoạn (kế hoạch §6.2). */
export function classifyBatchStage(
  batch: Pick<BatchSummary, 'status' | 'latestStage' | 'deliveredQty'>,
): BatchStageKey {
  if (batch.status === 'closed') return 'da-ban';
  const folded = batch.latestStage ? foldStage(batch.latestStage) : '';
  if (folded) {
    if (/\b(da ban|giao hang|ban hang|xuat ban|dong bo & giao)\b/.test(folded)) return 'da-ban';
    if (/\b(thu hoach|cat hoa|cat canh|hai hoa|thu cat)\b/.test(folded)) return 'thu-hoach';
    if (/\b(no|no ro|bung nu|no hoa|bat hoa|xoe canh)\b/.test(folded)) return 'no';
    if (/\b(cham soc|bon phan|tuoi|tia|nu|phong sau|phun)\b/.test(folded)) return 'cham-soc';
    if (/\b(xuong giong|gieo|trong|uon mam|cam ngam)\b/.test(folded)) return 'xuong-giong';
    if (/\b(lam dat|len luong|cay bua|chuan bi dat)\b/.test(folded)) return 'lam-dat';
  }
  if (batch.deliveredQty > 0 && batch.status === 'published') return 'da-ban';
  return batch.status === 'draft' ? 'lam-dat' : 'cham-soc';
}

export interface GroupedStageColumn extends StageColumn {
  items: BatchSummary[];
}

export function groupBatchesByStage(batches: readonly BatchSummary[]): GroupedStageColumn[] {
  const buckets = new Map<BatchStageKey, BatchSummary[]>(STAGE_COLUMNS.map((col) => [col.key, []]));
  for (const batch of batches) {
    const key = classifyBatchStage(batch);
    buckets.get(key)?.push(batch);
  }
  return STAGE_COLUMNS.map((col) => ({
    ...col,
    items: buckets.get(col.key) ?? [],
  }));
}
