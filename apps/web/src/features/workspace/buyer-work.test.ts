import { describe, expect, it } from 'vitest';
import { buildBuyerTodo, buyerOverviewPlan, type BuyerDashboardData } from './buyer-work';

function emptyDashboard(overrides: Partial<BuyerDashboardData> = {}): BuyerDashboardData {
  return {
    rfqs: [],
    deposits: [],
    wholesaleDeliveries: [],
    retailDeliveries: [],
    upcomingTours: [],
    latestWholesale: null,
    inTransit: [],
    recentOrders: [],
    counts: { action: 0, inTransit: 0, tours: 0 },
    spendVnd: '0',
    spendMonthVnd: '0',
    ...overrides,
  };
}

describe('buyerOverviewPlan & buildBuyerTodo', () => {
  const now = Date.parse('2026-12-26T07:00:00.000Z');

  it('tài khoản mới giữ trạng thái fresh và nút tạo báo giá là nút chính', () => {
    const plan = buyerOverviewPlan(emptyDashboard(), { turnTotal: 0, lateTotal: 0 }, now);
    expect(plan.mode).toBe('fresh');
    expect(plan.createPrimary).toBe(true);
    expect(plan.lead).toBeNull();
    expect(plan.rest).toEqual([]);
  });

  it('đưa việc quá hạn và đơn trễ hạn lên đầu, tách lead khỏi rest để không lặp hai chỗ', () => {
    const data = emptyDashboard({
      wholesaleDeliveries: [
        {
          id: 'w-soon',
          code: 'YC-2612-4674',
          title: 'Cúc họa mi cuối năm',
          dueAt: '2027-01-11T03:43:00+07:00',
        },
        {
          id: 'w-overdue',
          code: 'YC-2612-1001',
          title: 'Hồng nhung cần kiểm nhận',
          dueAt: '2026-12-25T10:00:00+07:00',
        },
      ],
      deposits: [
        {
          id: 'd-1',
          code: 'YC-2612-1832',
          title: 'Cúc họa mi chờ cọc',
          dueAt: '2027-01-24T13:21:00+07:00',
        },
      ],
      counts: { action: 3, inTransit: 0, tours: 0 },
    });

    const plan = buyerOverviewPlan(data, { turnTotal: 1, lateTotal: 2 }, now);
    expect(plan.mode).toBe('tasks');
    expect(plan.createPrimary).toBe(false);
    // Việc quá hạn cụ thể đứng đầu, tiếp theo là nhóm đơn trễ hạn, rồi việc gần hạn, cuối cùng là nháp/đến lượt chưa có hạn.
    expect(plan.lead?.key).toBe('wholesale-w-overdue');
    expect(plan.rest.map((item) => item.key)).toEqual([
      'order-late-summary',
      'wholesale-w-soon',
      'deposit-d-1',
      'rfq-turn-summary',
    ]);
    // Không lặp lead trong danh sách còn lại.
    expect(plan.rest.some((item) => item.key === plan.lead?.key)).toBe(false);
    expect(plan.totalActionCount).toBe(5);
  });

  it('ưu tiên đơn trễ hạn trước các việc còn hạn xa khi chưa có việc nào quá hạn cụ thể', () => {
    const data = emptyDashboard({
      wholesaleDeliveries: [
        {
          id: 'w-soon',
          code: 'YC-2612-4674',
          title: 'Cúc họa mi cuối năm',
          dueAt: '2027-01-11T03:43:00+07:00',
        },
      ],
      counts: { action: 1, inTransit: 0, tours: 0 },
    });

    const todo = buildBuyerTodo(data, { turnTotal: 0, lateTotal: 1 }, now);
    expect(todo.map((item) => item.key)).toEqual(['order-late-summary', 'wholesale-w-soon']);
  });

  it('ưu tiên vé và tiền còn hạn ngắn, theo dõi riêng hai phần của một đơn', () => {
    const entry = { id: 'order', title: 'Đơn nhiều hộ', code: 'YC-01' };
    const data = emptyDashboard({
      wholesaleDeliveries: [
        {
          ...entry,
          allocationId: 'a',
          farmName: 'Vườn A',
          unitTotals: [{ unit: 'canh', quantity: 500 }],
          dueAt: '2026-12-27T12:00:00Z',
        },
        {
          ...entry,
          allocationId: 'b',
          farmName: 'Vườn B',
          unitTotals: [{ unit: 'cay', quantity: 4 }],
          dueAt: '2026-12-27T11:00:00Z',
        },
      ],
      payments: [
        { ...entry, kind: 'wholesale', count: 1, amountVnd: '3500000', dueAt: null },
        {
          ...entry,
          id: 'solo',
          kind: 'retail',
          count: 2,
          amountVnd: '80000',
          dueAt: '2026-12-26T07:29:00Z',
        },
        {
          ...entry,
          id: 'visit',
          code: 'VE-01',
          kind: 'tour',
          count: 1,
          amountVnd: '30000',
          dueAt: '2026-12-26T07:08:00Z',
        },
      ],
      counts: { action: 5, inTransit: 0, tours: 0 },
    });
    const todo = buildBuyerTodo(data, { lateTotal: 1 }, now);
    expect(todo[0]?.to).toBe('/ve-tham-quan/VE-01#thanh-toan-ve');
    expect(todo[1]?.title).toContain('chung 2 đơn');
    expect(todo.find((i) => i.key === 'pay-wholesale-order')?.title).toContain('3.500.000');
    expect(todo.filter((i) => i.status === 'delivered').map((i) => i.to)).toEqual([
      '/don-hang/order#phan-b',
      '/don-hang/order#phan-a',
    ]);
    expect(todo.at(-1)?.title).toContain('500 cành của Vườn A');
  });

  it('khách chỉ có vé tham quan sắp tới chuyển sang chế độ tour và hạ nút tạo báo giá xuống thứ cấp', () => {
    const data = emptyDashboard({
      upcomingTours: [
        {
          id: 't-1',
          code: 'TTV-2612-GNV5',
          status: 'confirmed',
          guests: 3,
          experienceTitle: 'Chụp ảnh giữa vườn cúc họa mi',
          farmName: 'Vườn Hoa Nhà Phúc',
          visitDate: '2026-12-29',
          startTime: '15:00',
          endTime: '17:00',
        },
      ],
      counts: { action: 0, inTransit: 0, tours: 1 },
    });

    const plan = buyerOverviewPlan(data, { turnTotal: 0, lateTotal: 0 }, now);
    expect(plan.mode).toBe('tour');
    expect(plan.createPrimary).toBe(false);
    expect(plan.lead).toBeNull();
    expect(plan.rest).toEqual([]);
  });

  it('khách chỉ có đơn cũ không còn việc hay vé giữ chế độ idle và nút tạo báo giá chính', () => {
    const data = emptyDashboard({
      recentOrders: [
        {
          id: 'o-1',
          code: 'BL-123',
          title: 'Vườn A',
          kind: 'retail',
          status: 'completed',
          totalVnd: '250000',
          createdAt: '2026-12-10T03:00:00.000Z',
        },
      ],
    });

    const plan = buyerOverviewPlan(data, { turnTotal: 0, lateTotal: 0 }, now);
    expect(plan.mode).toBe('idle');
    expect(plan.createPrimary).toBe(true);
  });
});
