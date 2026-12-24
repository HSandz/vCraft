export type DisputeState =
  'draft' | 'awaiting_vendor_response' | 'under_mediation' | 'resolved' | 'closed';

export const disputeTransitions: Partial<Record<DisputeState, readonly DisputeState[]>> = {
  draft: ['awaiting_vendor_response'],
  awaiting_vendor_response: ['under_mediation', 'resolved'],
  under_mediation: ['resolved'],
  resolved: ['closed'],
  // Mở lại khi quá hạn giao bù.
  closed: ['under_mediation'],
};
