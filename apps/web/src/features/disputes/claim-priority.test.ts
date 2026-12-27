import { describe, expect, it } from 'vitest';
import { claimPriorityTime, claimTurn } from './claim-priority';

const claim = {
  status: 'awaiting_vendor_response',
  createdAt: '2026-12-24T03:00:00Z',
  vendorResponseDueAt: '2026-12-25T04:00:00Z',
};

describe('Lượt xử lý khiếu nại của hai kênh', () => {
  it('tách việc của chủ vườn, nhân viên và người mua trên cùng tài khoản', () => {
    expect(claimTurn(claim, 'farm', 'member', true)).toBe('Đến lượt vườn');
    expect(claimTurn(claim, 'farm', 'member', false)).toBe('Báo chủ vườn');
    expect(claimTurn(claim, 'buyer', 'member', true)).toBe('');
    expect(claimTurn({ ...claim, status: 'draft' }, 'buyer', 'member', true)).toBe(
      'Bổ sung và gửi',
    );
  });
  it('chỉ ưu tiên các hồ sơ ở đúng bước được xử lý', () => {
    const mediation = { ...claim, status: 'under_mediation' };
    const settlement = { ...claim, status: 'resolved' };
    expect(claimTurn(mediation, 'staff', 'coordinator', false)).toBe('Cần quyết định');
    expect(claimTurn(mediation, 'staff', 'finance_admin', false)).toBe('');
    expect(claimTurn(settlement, 'staff', 'finance_admin', false)).toBe('Cần quyết toán');
    expect(claimTurn(settlement, 'staff', 'coordinator', false)).toBe('');
    expect(claimTurn(settlement, 'staff', 'super_admin', false)).toBe('Cần quyết toán');
    expect(claimPriorityTime(claim)).toBe(Date.parse(claim.vendorResponseDueAt));
    expect(claimPriorityTime(mediation)).toBe(Date.parse(claim.createdAt));
  });
  it('ưu tiên hạn giao bù của chuyến còn đang đi trước hạn phản hồi cũ', () => {
    const done = { ...claim, status: 'closed' };
    const trip = { ...done, replacementDueAt: '2026-12-26T07:00:00Z' };
    expect(claimTurn(done, 'farm', 'member', true)).toBe('');
    expect(claimTurn(trip, 'farm', 'member', true)).toBe('Cần giao bù');
    expect(claimPriorityTime(trip)).toBe(Date.parse(trip.replacementDueAt));
  });
});
