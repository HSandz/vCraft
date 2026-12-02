import type { Media } from '../../lib/types';

export const myBatchesPath = '/api/my/batches';
export const batchStatuses = {
  draft: 'Nháp',
  published: 'Đã công bố',
  closed: 'Đã đóng',
  revoked: 'Bị thu hồi',
};
export interface BatchSummary {
  id: string;
  code: string;
  name: string;
  status: keyof typeof batchStatuses;
  productId: string;
  productName: string;
  startDate: string;
  expectedUnit: string | null;
  expectedQty: number | null;
  harvestedQty: number | null;
  reservedQty: number;
  deliveredQty: number;
  availableQty: number | null;
  milestoneCount: number;
  expectedHarvestOn?: string | null;
  latestStage?: string | null;
  latestMilestoneOn?: string | null;
  latestPhoto?: Media | null;
}
export interface Milestone {
  id: string;
  stage: string;
  doneOn: string;
  description: string | null;
  images: Media[];
}
export interface BatchDetail extends BatchSummary {
  variety: string | null;
  area: string | null;
  expectedHarvestOn: string | null;
  story: string | null;
  revokeReason: string | null;
  traceUrl: string;
  qrUrl: string;
  milestones: Milestone[];
}
