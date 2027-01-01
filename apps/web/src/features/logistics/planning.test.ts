import { describe, expect, it } from 'vitest';
import { changedDelivery, pendingLoad } from './planning';

const lines = [
  { rfqLineItemId: 'a', title: 'Cúc cành', unit: 'canh', quantity: 20, unitPriceVnd: '3000' },
  { rfqLineItemId: 'b', title: 'Cúc chậu', unit: 'chau', quantity: 5, unitPriceVnd: '50000' },
];
const part = { quantity: 25, deliveredQty: 15, batches: [], contractSnapshot: { lines } };
const planned = {
  status: 'planned',
  replacementDisputeId: null,
  plannedQty: 2,
  items: [{ refId: 'b', quantity: 2 }],
};

describe('Lập chuyến từ phần còn phải giao', () => {
  it('tách từng đơn vị, trừ chuyến mở, không trừ lần hai hàng đã giao, đã hủy hoặc giao bù', () => {
    const result = pendingLoad(
      { ...part, deliveredItems: [{ refId: 'a', quantity: 15 }] },
      [
        planned,
        { ...planned, status: 'in_transit' },
        { ...planned, status: 'delivered' },
        { ...planned, status: 'cancelled' },
        { ...planned, replacementDisputeId: 'claim' },
      ],
      'canh',
    );
    expect(result).toMatchObject({ planned: 4, remaining: 6, ambiguous: false });
    expect(result.items).toMatchObject([
      { refId: 'a', sent: 15, reserved: 0, remaining: 5 },
      { refId: 'b', sent: 0, reserved: 4, remaining: 1 },
    ]);
  });
  it('không suy đoán dòng chưa đối chiếu của chuyến cũ khi có nhiều dòng', () => {
    expect(pendingLoad(part, [], 'canh').ambiguous).toBe(true);
    expect(
      pendingLoad({ ...part, deliveredQty: null }, [{ ...planned, items: null }], 'canh').ambiguous,
    ).toBe(true);
  });
  it('điền đúng số còn lại khi dữ liệu cũ chỉ có một lô', () => {
    const batch = { id: 'c', code: 'TT-03', name: 'Cúc', productName: 'Cúc', allocatedQty: 25 };
    const result = pendingLoad({ quantity: 25, deliveredQty: 20, batches: [batch] }, [], 'canh');
    expect(result).toMatchObject({ remaining: 5, ambiguous: false, items: [{ remaining: 5 }] });
  });
  it('khi đối chiếu trừ chuyến đã biết, không tự chọn nguồn cho chuyến thiếu chi tiết', () => {
    const result = pendingLoad(
      part,
      [
        { ...planned, status: 'delivered' },
        { ...planned, status: 'delivered', plannedQty: 13, items: null },
      ],
      'canh',
    );
    expect(result.ambiguous).toBe(true);
    expect(result.items.map((i) => i.remaining)).toEqual([20, 3]);
    const full = pendingLoad(
      { ...part, deliveredQty: null },
      [{ ...planned, plannedQty: 25, items: null }],
      'canh',
    );
    expect(full).toMatchObject({ ambiguous: false, remaining: 0 });
  });
  it('phân biệt yêu cầu giao chung với tự nhận và thay đổi giờ khách hẹn', () => {
    const request = { receiveMethod: 'delivery', deliveryTimeSlot: '08:00-11:00' };
    expect(changedDelivery(request, 'farm_delivery', request.deliveryTimeSlot)).toBe(false);
    expect(changedDelivery(request, 'pickup', request.deliveryTimeSlot)).toBe(true);
    expect(changedDelivery(request, '3pl', '14:00-17:00')).toBe(true);
    expect(
      changedDelivery({ receiveMethod: 'pickup' }, 'farm_delivery', request.deliveryTimeSlot),
    ).toBe(true);
  });
});
