import { describe, expect, it } from 'vitest';
import { allocationTransitions, orderTransitions } from './commercial-states.js';
import { disputeTransitions } from '../disputes/dispute-states.js';

describe('Máy trạng thái thương mại', () => {
  it('SM-02 và SM-03 yêu cầu tiền cọc, bàn giao và kiểm nhận theo thứ tự', () => {
    expect(orderTransitions.awaiting_deposit).toEqual(['in_production', 'cancelled']);
    expect(orderTransitions.completed).toBeUndefined();
    expect(allocationTransitions.packed).toContain('in_transit');
    expect(allocationTransitions.packed).not.toContain('delivered');
    expect(allocationTransitions.delivered).toEqual(['confirmed', 'disputed']);
    expect(allocationTransitions.confirmed).toBeUndefined();
  });

  it('SM-07 chỉ đóng tranh chấp sau khi xử lý quyết định', () => {
    expect(disputeTransitions.awaiting_vendor_response).toEqual(['under_mediation', 'resolved']);
    expect(disputeTransitions.under_mediation).toEqual(['resolved']);
    expect(disputeTransitions.resolved).toEqual(['closed']);
    expect(disputeTransitions.closed).toEqual(['under_mediation']);
  });
});
