import { describe, expect, it } from 'vitest';
import {
  ALL_KNOWN_PREFIXES,
  CATEGORY_PREFIXES,
  NOTIFICATION_CATEGORIES,
  parseNotificationLink,
  reviewTypesForRole,
} from './notification-filters.js';

describe('notification-filters', () => {
  it('reviewTypesForRole bao phủ đầy đủ nghiệp vụ cho kiểm duyệt, điều phối, tài chính, giao hàng và thành viên', () => {
    expect(reviewTypesForRole('moderator')).toContain('artisan.submitted');
    expect(reviewTypesForRole('moderator')).toContain('artisan.change_requested');
    expect(reviewTypesForRole('shipper')).toContain('manifest.assigned');
    expect(reviewTypesForRole('coordinator')).toContain('request.coordination');
    expect(reviewTypesForRole('coordinator')).toContain('dispute.mediation');
    expect(reviewTypesForRole('finance_admin')).toContain('payment.retail_refund_pending');
    expect(reviewTypesForRole('finance_admin')).toContain('dispute.verdict');
    expect(reviewTypesForRole('finance_admin')).toContain('retail_dispute.verdict');
    expect(reviewTypesForRole('member')).toContain('retail_order.delivered');
    expect(reviewTypesForRole('member')).toContain('retail_order.delivery_failed');
    expect(reviewTypesForRole('member')).toContain('allocation.inspection');
    expect(reviewTypesForRole('super_admin')).toContain('artisan.submitted');
    expect(reviewTypesForRole('super_admin')).toContain('payment.review');
    expect(reviewTypesForRole('super_admin')).toContain('retail_dispute.verdict');
  });

  it('parseNotificationLink tách đúng loại hồ sơ và UUID từ đường dẫn nội bộ', () => {
    const id = '7d6a8a8b-dc58-40c7-9652-96d5e161b6cb';
    expect(parseNotificationLink(`/don-hang/${id}`)).toEqual({ kind: 'order', id });
    expect(parseNotificationLink(`/quan-ly/phan-viec/${id}?tab=1`)).toEqual({ kind: 'order', id });
    expect(parseNotificationLink(`/don-mua/${id}`)).toEqual({ kind: 'retail_order', id });
    expect(parseNotificationLink(`/yeu-cau-bao-gia/${id}#chao-gia`)).toEqual({
      kind: 'request',
      id,
    });
    expect(parseNotificationLink(`/khieu-nai/ban-le/${id}`)).toEqual({ kind: 'dispute', id });
    expect(parseNotificationLink(`/quan-tri/duyet-nha-vuon/${id}`)).toEqual({
      kind: 'artisan',
      id,
    });
    expect(parseNotificationLink('/giao-hang')).toBeNull();
    expect(parseNotificationLink(null)).toBeNull();
  });

  it('danh mục và tiền tố khớp nhất quán không trùng lặp', () => {
    expect(NOTIFICATION_CATEGORIES).toContain('disputes');
    expect(CATEGORY_PREFIXES.orders).toContain('shipment');
    expect(new Set(ALL_KNOWN_PREFIXES).size).toBe(ALL_KNOWN_PREFIXES.length);
  });
});
