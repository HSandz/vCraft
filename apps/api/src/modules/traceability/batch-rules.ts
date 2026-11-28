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
