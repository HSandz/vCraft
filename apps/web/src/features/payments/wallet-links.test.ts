import { describe, expect, it } from 'vitest';
import { sourceKey, sourceKindLabel, sourceLinkLabel, sourcePath } from './wallet-links';

describe('wallet-links (FARM-12)', () => {
  const retailId = '4a55eb26-5e61-4809-9a6c-cf2ad76a3d63';
  const orderId = '6a1a84a1-969c-4267-8997-4075111b7e6d';
  const tourId = '8b112233-4455-6677-8899-aabbccddeeff';

  it('hiển thị đúng mã đơn thật và dẫn đúng trang đích khi có mã từ API', () => {
    const retail = { orderId: null, retailOrderId: retailId, tourBookingId: null };
    expect(sourceKindLabel(retail)).toBe('Đơn bán lẻ');
    expect(sourcePath(retail, 'BL-4AF9FAD25018401D')).toBe(`/quan-ly/don-ban-le/${retailId}`);
    expect(sourceLinkLabel(retail, 'BL-4AF9FAD25018401D')).toBe('BL-4AF9FAD25018401D');

    const wholesale = { orderId, retailOrderId: null, tourBookingId: null };
    expect(sourcePath(wholesale, 'YC-2612-5155')).toBe(`/quan-ly/phan-viec/${orderId}`);
    expect(sourceLinkLabel(wholesale, 'YC-2612-5155')).toBe('YC-2612-5155');

    const tour = { orderId: null, retailOrderId: null, tourBookingId: tourId };
    expect(sourcePath(tour, 'TTV-2611-VU42')).toBe('/quan-ly/tham-quan?buoi=all&tim=TTV-2611-VU42');
    expect(sourceLinkLabel(tour, 'TTV-2611-VU42')).toBe('TTV-2611-VU42');
  });

  it('không cắt UUID hay chế mã giả khi bút toán ký quỹ chưa có mã đơn', () => {
    const retail = { orderId: null, retailOrderId: retailId, tourBookingId: null };
    const label = sourceLinkLabel(retail, null);
    expect(label).toBe('Xem đơn bán lẻ');
    expect(label).not.toContain('6A3D63');
    expect(label).not.toContain(retailId);
    expect(label).not.toMatch(/^#[0-9A-F]{6}$/i);

    const wholesale = { orderId, retailOrderId: null, tourBookingId: null };
    expect(sourceLinkLabel(wholesale, undefined)).toBe('Xem phần việc');

    const tour = { orderId: null, retailOrderId: null, tourBookingId: tourId };
    expect(sourceLinkLabel(tour, '')).toBe('Xem lịch đón khách');
    expect(sourcePath(tour, null)).toBe('/quan-ly/tham-quan?buoi=all');
    expect(sourceKey(tour)).toBe(`tour:${tourId}`);
  });
});
