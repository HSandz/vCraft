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

/** Hạn nhận đơn tính hết ngày tại Việt Nam, độc lập với hạn truy xuất QR và đơn đã giữ. */
export function acceptsNewOrders(
  batch: { status: string; saleEndsOn?: string | null },
  today: string,
) {
  return batch.status === 'published' && (!batch.saleEndsOn || batch.saleEndsOn >= today);
}

/** Xác nhận sản lượng thực thu dương cho phép giao sớm hơn dự kiến. */
export function readyForDelivery(
  batch: { harvestedQty: number | null; expectedHarvestOn: string | null },
  day: string,
) {
  return batch.harvestedQty !== null
    ? batch.harvestedQty > 0
    : !batch.expectedHarvestOn || batch.expectedHarvestOn <= day;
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
  expectedQty?: number | null;
  harvestedQty?: number | null;
}): BatchStageKey {
  if (batch.status === 'revoked') return 'thu-hoi';
  if (batch.status === 'closed') return 'da-ban';
  const capacity = batch.harvestedQty ?? batch.expectedQty;
  if (batch.deliveredQty > 0 && batch.status === 'published') {
    return capacity != null && batch.deliveredQty < capacity ? 'thu-hoach' : 'da-ban';
  }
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
