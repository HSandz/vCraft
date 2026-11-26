import { describe, expect, it } from 'vitest';
import { buildDeliveredNotification, summarizeOrderFulfillment } from './fulfillment.js';

describe('tổng hợp kết quả giao đơn hàng (QT-PB-11, QT-PB-12, QĐ-21)', () => {
  it('giao đủ: trạng thái delivered, thiếu 0 và thông báo ghi đã giao đủ', () => {
    const summary = summarizeOrderFulfillment(
      [
        { status: 'delivered', quantity: 600, deliveredQty: 600 },
        { status: 'delivered', quantity: 400, deliveredQty: 400 },
      ],
      'in_production',
    );
    expect(summary).toEqual({
      status: 'delivered',
      partsTotal: 2,
      partsDelivered: 2,
      cancelledParts: 0,
      deliveredQty: 1000,
      cancelledQty: 0,
      shortfallQty: 0,
      missingQty: 0,
      isFullDelivery: true,
    });
    const notice = buildDeliveredNotification({
      orderId: 'order-1',
      title: 'Hoa cúc vàng',
      unit: 'canh',
      orderQuantity: 1000,
      summary,
    });
    expect(notice).toEqual({
      type: 'order.delivered',
      title: 'Đơn hàng "Hoa cúc vàng" đã giao đủ',
      body: 'Đã giao 1.000/1.000 cành.',
      link: '/don-hang/order-1',
    });
  });

  it('giao thiếu 400/1.000 cành: không ghi đã giao đủ và thông báo khớp chi tiết đơn', () => {
    const summary = summarizeOrderFulfillment(
      [{ status: 'delivered', quantity: 1000, deliveredQty: 600 }],
      'in_production',
    );
    expect(summary).toEqual({
      status: 'delivered',
      partsTotal: 1,
      partsDelivered: 1,
      cancelledParts: 0,
      deliveredQty: 600,
      cancelledQty: 0,
      shortfallQty: 400,
      missingQty: 400,
      isFullDelivery: false,
    });
    const notice = buildDeliveredNotification({
      orderId: 'order-2',
      title: 'Hoa cúc',
      unit: 'canh',
      orderQuantity: 1000,
      summary,
    });
    expect(notice.title).not.toContain('đã giao đủ');
    expect(notice.title).toContain('thiếu 400 cành');
    expect(notice.body).toBe('Đã giao 600/1.000 cành, thiếu 400 cành.');
    expect(notice.link).toBe('/don-hang/order-2');
  });

  it('hủy một phần 400/1.000 cành và giao đủ phần còn lại 600: delivered theo QĐ-21 và báo thiếu 400', () => {
    const summary = summarizeOrderFulfillment(
      [
        { status: 'delivered', quantity: 600, deliveredQty: 600 },
        { status: 'cancelled', quantity: 400, deliveredQty: null },
      ],
      'in_production',
    );
    expect(summary).toEqual({
      status: 'delivered',
      partsTotal: 1,
      partsDelivered: 1,
      cancelledParts: 1,
      deliveredQty: 600,
      cancelledQty: 400,
      shortfallQty: 0,
      missingQty: 400,
      isFullDelivery: false,
    });
    const notice = buildDeliveredNotification({
      orderId: 'order-3',
      title: 'Hoa hồng',
      unit: 'canh',
      orderQuantity: 1000,
      summary,
    });
    expect(notice.title).toContain('thiếu 400 cành');
    expect(notice.body).toBe('Đã giao 600/1.000 cành, thiếu 400 cành.');
  });

  it('kết hợp giao thiếu và hủy một phần, cùng phần bị hủy do điều phối hết (quantity = 0)', () => {
    const combined = summarizeOrderFulfillment(
      [
        { status: 'delivered', quantity: 600, deliveredQty: 450 },
        { status: 'cancelled', quantity: 400, deliveredQty: null },
      ],
      'in_production',
    );
    expect(combined.missingQty).toBe(550);
    expect(combined.deliveredQty).toBe(450);

    const movedAll = summarizeOrderFulfillment(
      [
        { status: 'cancelled', quantity: 0, deliveredQty: null },
        { status: 'delivered', quantity: 1000, deliveredQty: 1000 },
      ],
      'in_production',
    );
    expect(movedAll.status).toBe('delivered');
    expect(movedAll.missingQty).toBe(0);
    expect(movedAll.isFullDelivery).toBe(true);
  });
});
