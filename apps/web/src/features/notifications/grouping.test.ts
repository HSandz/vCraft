import { describe, expect, it } from 'vitest';
import {
  collapseByRecord,
  describeNotification,
  entryUnreadIds,
  formatNotificationDayLabel,
  formatNotificationTime,
  formatRelativeTime,
  groupNotificationsByDay,
  groupNotificationsByDayAndRecord,
  isReviewNotification,
  markReadTarget,
  notificationCategory,
  reviewGroups,
  reviewTypesForRole,
  vnCalendarDay,
} from './grouping';

describe('notifications day grouping & role review', () => {
  it('vnCalendarDay tính đúng ranh giới ngày theo giờ Việt Nam (UTC+7)', () => {
    expect(vnCalendarDay('2026-11-20T18:00:00Z')).toBe('2026-11-21');
    expect(vnCalendarDay('2026-11-20T16:30:00Z')).toBe('2026-11-20');
  });

  it('formatNotificationDayLabel trả về Hôm nay, Hôm qua hoặc dd/MM', () => {
    const now = new Date('2026-11-21T08:00:00Z');
    expect(formatNotificationDayLabel('2026-11-21', now)).toBe('Hôm nay');
    expect(formatNotificationDayLabel('2026-11-20', now)).toBe('Hôm qua');
    expect(formatNotificationDayLabel('2026-11-05', now)).toBe('05/11');
  });

  it('groupNotificationsByDay giữ nguyên thứ tự và tách nhóm theo ngày', () => {
    const now = new Date('2026-11-21T08:00:00Z');
    const groups = groupNotificationsByDay(
      [
        { id: '1', createdAt: '2026-11-21T07:00:00Z' },
        { id: '2', createdAt: '2026-11-20T18:00:00Z' },
        { id: '3', createdAt: '2026-11-20T10:00:00Z' },
        { id: '4', createdAt: '2026-11-12T04:00:00Z' },
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.items.map((x) => x.id)])).toEqual([
      ['Hôm nay', ['1', '2']],
      ['Hôm qua', ['3']],
      ['12/11', ['4']],
    ]);
  });

  it('formatRelativeTime và formatNotificationTime định dạng thời gian Việt Nam nhất quán', () => {
    const now = new Date('2026-11-21T08:00:00Z'); // 15:00 VN
    expect(formatRelativeTime('2026-11-21T07:59:30Z', now)).toBe('Vừa xong');
    expect(formatRelativeTime('2026-11-21T07:55:00Z', now)).toBe('5 phút trước');
    expect(formatRelativeTime('2026-11-21T05:00:00Z', now)).toBe('3 giờ trước');
    expect(formatRelativeTime('2026-11-20T15:00:00Z', now)).toBe('Hôm qua');
    expect(formatRelativeTime('2026-11-18T08:00:00Z', now)).toBe('3 ngày trước');
    expect(formatRelativeTime('2026-11-05T08:00:00Z', now)).toBe('05/11');

    expect(formatNotificationTime('2026-11-21T07:52:00Z', now)).toBe('8 phút trước');
    expect(formatNotificationTime('2026-11-21T06:42:00Z', now)).toBe('13:42 hôm nay');
    expect(formatNotificationTime('2026-11-20T02:15:00Z', now)).toBe('Hôm qua · 09:15');
    expect(formatNotificationTime('2026-11-05T07:20:00Z', now)).toBe('05/11 · 14:20');
  });

  it('notificationCategory phân loại đúng tiền tố loại thông báo', () => {
    expect(notificationCategory('retail_order.delivered')).toBe('orders');
    expect(notificationCategory('allocation.inspection')).toBe('orders');
    expect(notificationCategory('manifest.assigned')).toBe('orders');
    expect(notificationCategory('bid.submitted')).toBe('quotes');
    expect(notificationCategory('payment.settled')).toBe('payments');
    expect(notificationCategory('message.received')).toBe('messages');
    expect(notificationCategory('retail_dispute.opened')).toBe('disputes');
    expect(notificationCategory('tour.booked')).toBe('other');
    expect(notificationCategory(undefined)).toBe('other');
  });

  it('NOTIF-02: Cần xem không lặp tiêu đề ngày và bao phủ đúng vai trò kiểm duyệt, giao hàng, khách mua', () => {
    const now = new Date('2026-12-26T08:00:00Z');
    const items = [
      {
        id: '1',
        createdAt: '2026-12-26T07:00:00Z',
        type: 'dispute.mediation',
        link: '/quan-tri/phan-anh/11111111-1111-1111-1111-111111111111',
        title: 'Khiếu nại 1',
        read: false,
      },
      {
        id: '2',
        createdAt: '2026-12-26T06:00:00Z',
        type: 'payment.retail_refund_pending',
        link: '/quan-tri/tai-chinh',
        title: 'Hoàn tiền 1',
        read: false,
      },
      {
        id: '3',
        createdAt: '2026-12-26T05:00:00Z',
        type: 'dispute.mediation',
        link: '/quan-tri/phan-anh/11111111-1111-1111-1111-111111111111#chi-tiet',
        title: 'Khiếu nại 1 cập nhật',
        read: false,
      },
      {
        id: '4',
        createdAt: '2026-12-25T05:00:00Z',
        type: 'artisan.submitted',
        link: '/quan-tri/duyet-nha-vuon/22222222-2222-2222-2222-222222222222',
        title: 'Hồ sơ nhà vườn mới: Vườn A',
        read: false,
      },
    ];

    const sections = reviewGroups(items, 'super_admin', now);
    // Mỗi ngày chỉ có đúng 1 tiêu đề, không sinh nhiều tiêu đề "Hôm nay"
    expect(sections.map((s) => s.label)).toEqual(['Hôm nay', 'Hôm qua']);
    // Cùng hồ sơ khiếu nại được gom lại thành 1 mục với 1 mục liên quan
    expect(sections[0]!.entries).toHaveLength(2);
    expect(sections[0]!.entries[0]!.primary.id).toBe('1');
    expect(sections[0]!.entries[0]!.related.map((r) => r.id)).toEqual(['3']);

    // Kiểm duyệt viên thấy artisan.submitted, người giao hàng thấy manifest.assigned, khách mua thấy retail_order.delivered
    expect(reviewTypesForRole('moderator').has('artisan.submitted')).toBe(true);
    expect(isReviewNotification({ read: false, type: 'artisan.submitted' }, 'moderator')).toBe(
      true,
    );
    expect(isReviewNotification({ read: false, type: 'manifest.assigned' }, 'shipper')).toBe(true);
    expect(isReviewNotification({ read: false, type: 'retail_order.delivered' }, 'member')).toBe(
      true,
    );
    expect(
      isReviewNotification({ read: false, type: 'retail_order.delivery_failed' }, 'member'),
    ).toBe(true);
    expect(
      isReviewNotification({ read: false, type: 'retail_dispute.verdict' }, 'finance_admin'),
    ).toBe(true);
    expect(isReviewNotification({ read: false, type: 'dispute.verdict' }, 'finance_admin')).toBe(
      true,
    );
    expect(isReviewNotification({ read: true, type: 'manifest.assigned' }, 'shipper')).toBe(false);
  });

  it('NOTIF-04: phân biệt ba chuyến giao cùng câu thông báo, bỏ lặp mã/tên dài và gom cập nhật cùng đơn', () => {
    const orderA = '/don-hang/7d6a8a8b-dc58-40c7-9652-96d5e161b6cb';
    const orderB = '/don-hang/e729f458-6a18-4f14-ac2f-34cccc3b85bd';
    const d1 = describeNotification({
      type: 'shipment.in_transit',
      title: 'Chuyến giao đã khởi hành, mã nhận hàng đã có',
      body: null,
      link: orderA,
      contextLabel: 'Đơn YC-2612-0123',
    });
    const d2 = describeNotification({
      type: 'shipment.in_transit',
      title: 'Chuyến giao đã khởi hành, mã nhận hàng đã có',
      body: null,
      link: orderB,
      contextLabel: 'Đơn YC-2612-0124',
    });
    expect(d1.subject).toBe('Đơn YC-2612-0123');
    expect(d2.subject).toBe('Đơn YC-2612-0124');
    expect(
      describeNotification({
        type: 'shipment.in_transit',
        title: 'Chuyến giao đã khởi hành',
        body: null,
        link: orderA,
      }).subject,
    ).toBe('Chuyến giao đã khởi hành');
    expect(d1.subject).not.toBe(d2.subject);
    expect(d1.tone).toBe('transit');

    // Khi máy chủ trả contextLabel giàu ngữ cảnh (tên vườn + mã đơn), ưu tiên dùng trực tiếp và gọn phần lặp.
    const enriched = describeNotification({
      type: 'shipment.in_transit',
      title: 'Chuyến giao đã khởi hành, mã nhận hàng đã có',
      body: null,
      link: orderA,
      contextLabel: 'Vườn ly Cô Thu · Đơn YC-2612-0148',
    });
    expect(enriched.subject).toBe('Vườn ly Cô Thu · Đơn YC-2612-0148');

    const retailClean = describeNotification({
      type: 'retail_order.delivered',
      title: 'Đơn BL-4819B204F919415A đã giao, mời bạn kiểm nhận trong 24 giờ',
      body: null,
      link: '/don-mua/aa41a4a8-d7a6-4c7c-8728-d4fa7a61c6f2',
      contextLabel: 'Vườn Hoa Nhà Phúc · Đơn BL-415A',
    });
    expect(retailClean.subject).toBe('Vườn Hoa Nhà Phúc · Đơn BL-415A');
    expect(retailClean.detail).toBe('Đã giao, mời bạn kiểm nhận trong 24 giờ');
    expect(retailClean.tone).toBe('orders');

    const modClean = describeNotification({
      type: 'artisan.submitted',
      title: 'Hồ sơ nhà vườn mới: Vườn Cúc Anh Tiệp',
      body: null,
      link: '/quan-tri/duyet-nha-vuon/a3c66128-0a1b-4f71-aee1-bd0e48101262',
      contextLabel: 'Vườn Cúc Anh Tiệp',
    });
    expect(modClean.subject).toBe('Vườn Cúc Anh Tiệp');
    expect(modClean.detail).toBe('Hồ sơ nhà vườn mới');

    // Gom cập nhật cùng đơn trong ngày
    const now = new Date('2026-12-26T08:00:00Z');
    const grouped = groupNotificationsByDayAndRecord(
      [
        { id: 'a1', createdAt: '2026-12-26T07:00:00Z', link: orderB, read: false },
        { id: 'a2', createdAt: '2026-12-26T06:30:00Z', link: orderB, read: true },
        { id: 'b1', createdAt: '2026-12-26T06:00:00Z', link: orderA, read: false },
      ],
      now,
    );
    expect(grouped).toHaveLength(1);
    expect(grouped[0]!.entries).toHaveLength(2);
    expect(grouped[0]!.entries[0]!.related.map((r) => r.id)).toEqual(['a2']);
    expect(collapseByRecord([{ id: 'x', link: null, read: false }])).toHaveLength(1);
  });

  it('hiện lượng giao thiếu dù tin của phần việc đến trước hay sau tổng đơn', () => {
    const link = '/don-hang/7d6a8a8b-dc58-40c7-9652-96d5e161b6cb';
    const order = { id: 'o', type: 'order.delivered', read: true, link };
    const part = { id: 'p', type: 'allocation.delivered', read: false, link };
    for (const items of [
      [part, order],
      [order, part],
    ]) {
      expect(collapseByRecord(items)).toMatchObject([
        { primary: order, related: [part], hasUnread: true },
      ]);
    }
    const body = 'Đã giao 600/1.000 cành, thiếu 400 cành.';
    expect(
      describeNotification({
        ...order,
        title: 'Đơn hoa đã giao (thiếu 400 cành)',
        body,
        contextLabel: 'Đơn YC-2612-0148',
      }),
    ).toMatchObject({ subject: 'Đơn YC-2612-0148', detail: body });
  });

  it('đánh dấu đã đọc đúng ID tin liên quan chưa đọc khi tin chính đã đọc', () => {
    const link = '/don-hang/7d6a8a8b-dc58-40c7-9652-96d5e161b6cb';
    const [entry] = collapseByRecord([
      { id: 'primary-read', type: 'order.delivered', read: true, link },
      { id: 'related-unread', type: 'allocation.delivered', read: false, link },
    ]);
    const unreadIds = entryUnreadIds(entry!);
    expect(unreadIds).toEqual(['related-unread']);
    expect(markReadTarget(unreadIds)).toBe('related-unread');

    const [bothUnread] = collapseByRecord([
      { id: 'u1', type: 'order.delivered', read: false, link },
      { id: 'u2', type: 'allocation.delivered', read: false, link },
    ]);
    expect(markReadTarget(entryUnreadIds(bothUnread!))).toEqual(['u1', 'u2']);

    const [allRead] = collapseByRecord([
      { id: 'r1', type: 'order.delivered', read: true, link },
      { id: 'r2', type: 'allocation.delivered', read: true, link },
    ]);
    expect(markReadTarget(entryUnreadIds(allRead!))).toBeNull();
  });

  it('rút gọn mã YC lặp ở cuối tiêu đề mà không để sót giới từ cụt nghĩa', () => {
    const link = '/quan-tri/don-hang/7d6a8a8b-dc58-40c7-9652-96d5e161b6cb';
    const ctx = 'Vườn cúc Ông Lâm · Đơn YC-2612-0148';
    expect(
      describeNotification({
        type: 'order.created',
        title: 'Đơn hàng mới từ yêu cầu YC-2612-0148',
        body: null,
        link,
        contextLabel: ctx,
      }),
    ).toMatchObject({ subject: ctx, detail: 'Đơn hàng mới' });

    expect(
      describeNotification({
        type: 'reallocation.withdrawn',
        title: 'BQL đã rút đề nghị điều phối lại của đơn YC-2612-0148',
        body: null,
        link,
        contextLabel: ctx,
      }),
    ).toMatchObject({ subject: ctx, detail: 'BQL đã rút đề nghị điều phối lại' });

    expect(
      describeNotification({
        type: 'reallocation.applied',
        title: 'Bạn có thêm phần việc 300 cành trong đơn YC-2612-0148',
        body: null,
        link,
        contextLabel: ctx,
      }),
    ).toMatchObject({ subject: ctx, detail: 'Bạn có thêm phần việc 300 cành' });

    expect(
      describeNotification({
        type: 'complaint.created',
        title: 'Phản ánh mới về đơn YC-2612-0148',
        body: null,
        link,
        contextLabel: ctx,
      }),
    ).toMatchObject({ subject: ctx, detail: 'Phản ánh mới' });

    expect(
      describeNotification({
        type: 'payment.settled',
        title: 'Đã đối soát thanh toán đơn YC-2612-0148',
        body: null,
        link,
        contextLabel: ctx,
      }),
    ).toMatchObject({ subject: ctx, detail: 'Đã đối soát thanh toán' });
  });
});
