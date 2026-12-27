import type { BatchStatus } from './traceability.entities.js';

type Actor = 'artisan' | 'admin';

/**
 * Bảng chuyển tiếp trạng thái lô (KT-06, SRS 7.4): trạng thái nguồn → đích → ai được thực hiện.
 * Service chỉ đổi trạng thái qua bảng này. Khôi phục lô bị thu hồi là thao tác riêng của BQL.
 */
const TRANSITIONS: Record<BatchStatus, Partial<Record<BatchStatus, Actor>>> = {
  draft: { published: 'artisan' },
  published: { closed: 'artisan', revoked: 'admin' },
  closed: { revoked: 'admin' },
  revoked: {},
};

export function canTransition(from: BatchStatus, to: BatchStatus, actor: Actor): boolean {
  return TRANSITIONS[from][to] === actor;
}

export interface BatchCapacitySummary {
  expectedQty: number | null;
  harvestedQty: number | null;
  reservedQty: number;
  deliveredQty: number;
  availableQty: number | null;
}

export function batchCapacity(batch: {
  expectedQty: number | null;
  harvestedQty: number | null;
  reservedQty: number;
  deliveredQty: number;
}): BatchCapacitySummary {
  const total = batch.harvestedQty ?? batch.expectedQty;
  return {
    expectedQty: batch.expectedQty,
    harvestedQty: batch.harvestedQty,
    reservedQty: batch.reservedQty,
    deliveredQty: batch.deliveredQty,
    availableQty: total === null ? null : Math.max(0, total - batch.reservedQty),
  };
}

export type BatchStageKey =
  'lam-dat' | 'xuong-giong' | 'cham-soc' | 'no' | 'thu-hoach' | 'da-ban' | 'thu-hoi';

export const BATCH_STAGE_KEYS: readonly BatchStageKey[] = [
  'lam-dat',
  'xuong-giong',
  'cham-soc',
  'no',
  'thu-hoach',
  'da-ban',
  'thu-hoi',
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

/**
 * Phân loại lô hoa vào đúng nhóm giai đoạn toàn vườn (FARM-04).
 * Lô bị thu hồi luôn tách riêng (`thu-hoi`), không suy đoán thành đang canh tác.
 */
export function classifyBatchStage(batch: {
  status: BatchStatus | string;
  latestStage?: string | null;
  deliveredQty: number;
}): BatchStageKey {
  if (batch.status === 'revoked') return 'thu-hoi';
  if (batch.status === 'closed') return 'da-ban';
  // Đã có số lượng giao thật thì là Đã bán dù mốc nhật ký mới nhất là gì; cùng quy tắc ở đường đếm
  // toàn vườn (bỏ qua đọc mốc) để số cột và thẻ trong cột luôn khớp nhau.
  if (batch.deliveredQty > 0 && batch.status === 'published') return 'da-ban';
  const folded = batch.latestStage ? foldStage(batch.latestStage) : '';
  if (folded) {
    if (/\b(da ban|giao hang|ban hang|xuat ban|xuat vuon|dong bo & giao)\b/.test(folded))
      return 'da-ban';
    if (/\b(thu hoach|cat hoa|cat canh|hai hoa|thu cat)\b/.test(folded)) return 'thu-hoach';
    if (/\b(no|no ro|bung nu|no hoa|bat hoa|xoe canh)\b/.test(folded)) return 'no';
    if (/\b(cham soc|bon phan|tuoi|tia|nu|phong sau|phong tru|phun|sinh truong)\b/.test(folded))
      return 'cham-soc';
    if (/\b(xuong giong|gieo|trong|uon mam|cam ngam)\b/.test(folded)) return 'xuong-giong';
    if (/\b(lam dat|len luong|cay bua|chuan bi dat)\b/.test(folded)) return 'lam-dat';
  }
  return batch.status === 'draft' ? 'lam-dat' : 'cham-soc';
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
