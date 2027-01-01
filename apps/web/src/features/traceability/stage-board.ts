import type { BatchSummary } from './manage-api';

export type CultivationStageKey =
  'lam-dat' | 'xuong-giong' | 'cham-soc' | 'no' | 'thu-hoach' | 'da-ban';

export type BatchStageKey = CultivationStageKey | 'thu-hoi';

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
  { key: 'da-ban', label: 'Đã xuất / đóng' },
];

export const REVOKED_STAGE: StageColumn = {
  key: 'thu-hoi',
  label: 'Bị thu hồi',
};

export const ALL_STAGE_COLUMNS: readonly StageColumn[] = [...STAGE_COLUMNS, REVOKED_STAGE];

/**
 * Danh sách công đoạn chuẩn hóa (FARM-16): mỗi công đoạn một tên duy nhất,
 * chi tiết phát sinh ghi vào phần mô tả để không lặp hai tên gần nghĩa.
 */
export const CANONICAL_STAGE_SUGGESTIONS: readonly string[] = [
  'Làm đất, lên luống',
  'Xuống giống',
  'Chăm sóc',
  'Điều khiển sinh trưởng',
  'Phòng trừ sâu bệnh',
  'Thu hoạch',
  'Phân loại, đóng gói',
  'Xuất vườn',
];

export const QUICK_STAGE_CHIPS: readonly string[] = CANONICAL_STAGE_SUGGESTIONS;

function foldStage(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'D')
    .toLowerCase()
    .trim();
}

/**
 * Gộp gợi ý từ máy chủ về một tên chuẩn cho mỗi công đoạn (FARM-16).
 * Giữ công đoạn lạ nếu máy chủ bổ sung mới, bỏ các biến thể trùng gốc như "Làm đất" và "Làm đất, lên luống".
 */
export function canonicalStageSuggestions(serverSuggestions?: readonly string[] | null): string[] {
  const result = [...CANONICAL_STAGE_SUGGESTIONS];
  if (!serverSuggestions?.length) return result;
  const canonicalRoots = result.map((name) => foldStage(name.split(/[:,(]/)[0] ?? name));
  for (const raw of serverSuggestions) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const head = foldStage(trimmed.split(/[:,(]/)[0] ?? trimmed);
    const matchesExisting = canonicalRoots.some(
      (root) => head === root || head.startsWith(root + ' ') || root.startsWith(head + ' '),
    );
    if (!matchesExisting) {
      result.push(trimmed);
      canonicalRoots.push(head);
    }
  }
  return result;
}

/**
 * Phân loại lô hoa vào đúng nhóm trên bảng giai đoạn (FARM-04).
 * Lô bị thu hồi luôn tách riêng (`thu-hoi`), không đưa vào đang canh tác.
 */
export function classifyBatchStage(
  batch: Pick<
    BatchSummary,
    'status' | 'latestStage' | 'deliveredQty' | 'expectedQty' | 'harvestedQty'
  >,
): BatchStageKey {
  if (batch.status === 'revoked') return 'thu-hoi';
  if (batch.status === 'closed') return 'da-ban';
  const capacity = batch.harvestedQty ?? batch.expectedQty;
  if (batch.deliveredQty > 0 && batch.status === 'published') {
    return capacity != null && batch.deliveredQty < capacity ? 'thu-hoach' : 'da-ban';
  }
  const folded = batch.latestStage ? foldStage(batch.latestStage) : '';
  if (folded) {
    if (/\b(da ban|giao hang|ban hang|xuat ban|xuat vuon|dong bo & giao)\b/.test(folded)) {
      return 'da-ban';
    }
    if (/\b(thu hoach|cat hoa|cat canh|hai hoa|thu cat)\b/.test(folded)) return 'thu-hoach';
    if (/\b(no|no ro|bung nu|no hoa|bat hoa|xoe canh)\b/.test(folded)) return 'no';
    if (/\b(cham soc|bon phan|tuoi|tia|nu|phong sau|phong tru|phun|sinh truong)\b/.test(folded)) {
      return 'cham-soc';
    }
    if (/\b(xuong giong|gieo|trong|uon mam|cam ngam)\b/.test(folded)) return 'xuong-giong';
    if (/\b(lam dat|len luong|cay bua|chuan bi dat)\b/.test(folded)) return 'lam-dat';
  }
  return batch.status === 'draft' ? 'lam-dat' : 'cham-soc';
}

export interface GroupedStageColumn extends StageColumn {
  items: BatchSummary[];
}

export function emptyStageCounts(): Record<BatchStageKey, number> {
  return {
    'lam-dat': 0,
    'xuong-giong': 0,
    'cham-soc': 0,
    no: 0,
    'thu-hoach': 0,
    'da-ban': 0,
    'thu-hoi': 0,
  };
}

export function countBatchesByStage(
  batches: readonly Pick<
    BatchSummary,
    'status' | 'latestStage' | 'deliveredQty' | 'expectedQty' | 'harvestedQty'
  >[],
): Record<BatchStageKey, number> {
  const counts = emptyStageCounts();
  for (const batch of batches) {
    counts[classifyBatchStage(batch)] += 1;
  }
  return counts;
}

/** Gom 6 cột giai đoạn canh tác (không trộn lô bị thu hồi vào nhóm đang chăm sóc). */
export function groupBatchesByStage(batches: readonly BatchSummary[]): GroupedStageColumn[] {
  const buckets = new Map<BatchStageKey, BatchSummary[]>(
    ALL_STAGE_COLUMNS.map((col) => [col.key, []]),
  );
  for (const batch of batches) {
    const key = classifyBatchStage(batch);
    buckets.get(key)?.push(batch);
  }
  return STAGE_COLUMNS.map((col) => ({
    ...col,
    items: buckets.get(col.key) ?? [],
  }));
}

/** Tách riêng lô bị thu hồi khỏi 6 cột canh tác để không bị hiểu nhầm là đang chăm sóc (FARM-04). */
export function splitBoardGroups(batches: readonly BatchSummary[]): {
  cultivation: GroupedStageColumn[];
  revoked: BatchSummary[];
} {
  const buckets = new Map<BatchStageKey, BatchSummary[]>(
    ALL_STAGE_COLUMNS.map((col) => [col.key, []]),
  );
  for (const batch of batches) {
    buckets.get(classifyBatchStage(batch))?.push(batch);
  }
  return {
    cultivation: STAGE_COLUMNS.map((col) => ({
      ...col,
      items: buckets.get(col.key) ?? [],
    })),
    revoked: buckets.get('thu-hoi') ?? [],
  };
}
