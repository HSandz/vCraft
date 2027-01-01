import { describe, expect, it } from 'vitest';
import type { Message, Thread } from './api';
import {
  contextLabelOf,
  emptyInboxGuide,
  formatThreadListTime,
  formatVnTime,
  groupMessagesByDayAndSender,
  initialsOf,
  partyOf,
  senderIdentityOf,
  shortContextCode,
  threadIdentityOf,
  threadMatchesFilter,
  threadSourceLink,
} from './model';

const baseThread: Thread = {
  id: 't-1',
  contextType: 'dispute_thread',
  contextId: '65033fa1-794b-41c3-951b-54edb9cde0ba',
  artisanId: 'farm-1',
  buyerId: 'buyer-1',
  buyerName: 'Trịnh Gia Huy',
  farmName: 'Vườn Hoa Nhà Phúc',
  farmSlug: 'vuon-hoa-nha-phuc',
  contextCode: 'YC-2624',
  contextTitle: 'Hồng nhung bị dập khi giao',
  retailDispute: false,
  unread: 0,
  lastMessageAt: '2026-12-26T01:30:00Z',
  lastMessage: 'Đã nhận ảnh hai bên.',
};

const makeMessage = (overrides: Partial<Message> = {}): Message => ({
  id: 'm-1',
  senderId: 'buyer-1',
  senderRole: 'member',
  senderName: 'Trịnh Gia Huy',
  body: 'Đây là ảnh lúc mở thùng.',
  createdAt: '2026-12-26T01:15:00Z',
  editedAt: null,
  recalledAt: null,
  cardJson: null,
  version: 1,
  images: [],
  canEdit: false,
  canRecall: false,
  ...overrides,
});

describe('messaging/model', () => {
  it('giữ đúng hai bên mà không lặp tiêu đề khi quản trị mở đơn lẻ', () => {
    const user = { id: 'sa-1', role: 'super_admin' } as const;
    const retail = { ...baseThread, contextType: 'order_thread' as const, retailOrder: true };
    for (const contextTitle of [null, undefined, '   ']) {
      expect(threadIdentityOf({ ...retail, contextTitle }, user)).toMatchObject({
        title: retail.buyerName,
        subtitle: retail.farmName,
      });
    }
    const parties = `${retail.buyerName} · ${retail.farmName}`;
    expect(threadIdentityOf({ ...retail, contextTitle: parties }, user).subtitle).toBeNull();
    expect(threadIdentityOf(baseThread, user)).toMatchObject({
      title: baseThread.contextTitle,
      subtitle: parties,
    });
  });

  it('khách thấy tên vườn, chủ và nhân viên thấy tên khách trong cùng hội thoại', () => {
    const inquiry = { ...baseThread, contextType: 'farm_inquiry' as const, contextTitle: null };
    const buyer = threadIdentityOf(inquiry, { id: inquiry.buyerId, role: 'member' });
    expect(buyer.context).toBe('Hỏi nhà vườn');
    expect(threadMatchesFilter(inquiry, 'khach hoi')).toBe(true);
    expect(buyer).toMatchObject({
      name: inquiry.farmName,
      title: inquiry.farmName,
      subtitle: null,
    });
    for (const id of ['owner-1', 'staff-1']) {
      expect(threadIdentityOf(inquiry, { id, role: 'member' })).toMatchObject({
        name: inquiry.buyerName,
        title: inquiry.buyerName,
        subtitle: null,
        context: 'Khách hỏi',
      });
    }
  });

  it('INB-01: phân biệt rõ 3 bên (khách, nhà vườn, điều phối) và tin của chính mình', () => {
    const buyerMsg = makeMessage({
      id: 'm-buyer',
      senderId: 'buyer-1',
      senderRole: 'member',
      senderName: 'Trịnh Gia Huy',
    });
    const farmMsg = makeMessage({
      id: 'm-farm',
      senderId: 'farm-owner-1',
      senderRole: 'member',
      senderName: 'Lê Văn Minh',
    });
    const coordMsg = makeMessage({
      id: 'm-coord',
      senderId: 'coord-1',
      senderRole: 'coordinator',
      senderName: 'Nguyễn Hải Nam · Điều phối',
    });

    // Khi quản trị hệ thống xem: 3 bên đều phân biệt rõ, không ai bị gộp thành "mine".
    expect(partyOf(buyerMsg, baseThread, 'sa-1')).toBe('buyer');
    expect(partyOf(farmMsg, baseThread, 'sa-1')).toBe('farm');
    expect(partyOf(coordMsg, baseThread, 'sa-1')).toBe('mediator');

    // Khi nhân viên vườn xem tin khách, tin chủ vườn và tin điều phối.
    expect(partyOf(buyerMsg, baseThread, 'staff-1')).toBe('buyer');
    expect(partyOf(farmMsg, baseThread, 'staff-1')).toBe('farm');
    expect(partyOf(coordMsg, baseThread, 'staff-1')).toBe('mediator');
    expect(partyOf(makeMessage({ senderId: 'staff-1' }), baseThread, 'staff-1')).toBe('self');

    // Nhãn vai trò không lặp lại hậu tố "· Điều phối".
    expect(senderIdentityOf(coordMsg, baseThread, 'sa-1')).toEqual({
      party: 'mediator',
      displayName: 'Nguyễn Hải Nam',
      roleLabel: 'Điều phối',
      initials: 'HN',
    });
    expect(senderIdentityOf(buyerMsg, baseThread, 'sa-1').roleLabel).toBe('Khách mua');
    expect(senderIdentityOf(farmMsg, baseThread, 'sa-1').roleLabel).toBe('Vườn Hoa Nhà Phúc');
  });

  it('INB-02: tìm được hội thoại theo tên vườn, tên khách và mã hồ sơ (có dấu và không dấu)', () => {
    expect(threadMatchesFilter(baseThread, 'Nhà Phúc')).toBe(true);
    expect(threadMatchesFilter(baseThread, 'nha phuc')).toBe(true);
    expect(threadMatchesFilter(baseThread, 'trinh gia huy')).toBe(true);
    expect(threadMatchesFilter(baseThread, 'yc-2624')).toBe(true);
    expect(threadMatchesFilter(baseThread, 'khieu nai')).toBe(true);
    expect(threadMatchesFilter(baseThread, 'vườn không tồn tại')).toBe(false);
  });

  it('lọc tin chưa đọc độc lập với khiếu nại còn mở và kết hợp được với tìm kiếm', () => {
    const current: Thread = { ...baseThread, disputeStatus: 'awaiting_vendor_response', unread: 2 };
    expect(threadMatchesFilter(current, '', 'chua-doc')).toBe(true);
    expect(threadMatchesFilter({ ...current, unread: 0 }, '', 'chua-doc')).toBe(false);
    expect(threadMatchesFilter(current, 'cho vuon', 'tranh-chap')).toBe(true);
    expect(threadMatchesFilter(current, 'khong khop', 'tranh-chap')).toBe(false);
    expect(threadMatchesFilter({ ...current, disputeStatus: 'closed' }, '', 'tranh-chap')).toBe(
      false,
    );
    expect(threadMatchesFilter({ ...current, contextType: 'order_thread' }, '', 'tranh-chap')).toBe(
      false,
    );
    expect(
      threadSourceLink(
        { ...current, retailDispute: true },
        {
          id: 'staff',
          role: 'member',
          farm: {
            id: 'farm-1',
            name: current.farmName,
            slug: 'hoa',
            status: 'active',
            isOwner: false,
          },
        },
      )?.to,
    ).toBe('/quan-ly/khieu-nai/ban-le/' + current.contextId);
  });

  it('INB-02: chỉ dùng mã hồ sơ thật và chỉ hiện liên kết hồ sơ khi đủ quyền', () => {
    expect(shortContextCode(baseThread)).toBe('YC-2624');
    expect(
      shortContextCode({
        contextType: 'order_thread',
        contextId: 'ab12cd34-0000-0000-0000-000000000000',
        contextCode: null,
      }),
    ).toBeNull();
    expect(
      shortContextCode({
        contextType: 'order_thread',
        contextId: 'ab12cd34-0000-0000-0000-000000000000',
        contextCode: 'BL-4819B204F919415A',
      }),
    ).toBe('BL-415A');
    expect(
      shortContextCode({
        contextType: 'farm_inquiry',
        contextId: 'ab12cd34-0000-0000-0000-000000000000',
        contextCode: null,
      }),
    ).toBeNull();

    // Kiểm duyệt viên không mở được /quan-tri/phan-anh/:id -> không hiện link chết.
    expect(threadSourceLink(baseThread, { id: 'mod-1', role: 'moderator', farm: null })).toBeNull();
    // Điều phối mở được hồ sơ khiếu nại sỉ.
    expect(
      threadSourceLink(baseThread, { id: 'coord-1', role: 'coordinator', farm: null }),
    ).toEqual({
      to: '/quan-tri/phan-anh/65033fa1-794b-41c3-951b-54edb9cde0ba',
      label: 'Xem hồ sơ',
    });
    // Nhân viên vườn không mở được chi tiết khiếu nại sỉ -> không hiện link 403.
    expect(
      threadSourceLink(baseThread, {
        id: 'staff-1',
        role: 'member',
        farm: {
          id: 'farm-1',
          slug: 'vuon-hoa-nha-phuc',
          name: 'Vườn Hoa Nhà Phúc',
          status: 'active',
          isOwner: false,
        },
      }),
    ).toBeNull();
    // Chủ vườn mở được chi tiết khiếu nại sỉ.
    expect(
      threadSourceLink(baseThread, {
        id: 'owner-1',
        role: 'member',
        farm: {
          id: 'farm-1',
          slug: 'vuon-hoa-nha-phuc',
          name: 'Vườn Hoa Nhà Phúc',
          status: 'active',
          isOwner: true,
        },
      }),
    ).toEqual({
      to: '/quan-ly/khieu-nai/65033fa1-794b-41c3-951b-54edb9cde0ba',
      label: 'Xem hồ sơ',
    });
  });

  it('INB-05: nhóm tin theo ngày Việt Nam một lần và hiện giờ HH:mm của tin cuối trong nhóm', () => {
    const now = new Date('2026-12-26T08:00:00Z');
    const sections = groupMessagesByDayAndSender(
      [
        makeMessage({ id: '1', createdAt: '2026-12-25T01:10:00Z' }), // 08:10 Hôm qua
        makeMessage({ id: '2', createdAt: '2026-12-25T01:14:00Z' }), // 08:14 Hôm qua (gộp nhóm)
        makeMessage({
          id: '3',
          senderId: 'farm-1',
          senderName: 'Lê Văn Minh',
          createdAt: '2026-12-25T01:22:00Z', // 08:22 Hôm qua
        }),
        makeMessage({ id: '4', createdAt: '2026-12-26T01:30:00Z' }), // 08:30 Hôm nay
      ],
      baseThread,
      'sa-1',
      now,
    );

    expect(sections.map((s) => s.dayLabel)).toEqual(['Hôm qua', 'Hôm nay']);
    expect(sections[0]!.runs).toHaveLength(2);
    expect(sections[0]!.runs[0]!.messages.map((m) => m.id)).toEqual(['1', '2']);
    expect(sections[0]!.runs[0]!.lastTime).toBe('08:14');
    expect(sections[0]!.runs[1]!.lastTime).toBe('08:22');
    expect(sections[1]!.runs[0]!.lastTime).toBe('08:30');
    expect(formatVnTime('2026-12-26T01:15:00Z')).toBe('08:15');
    expect(formatThreadListTime('2026-12-26T01:15:00Z', now)).toBe('08:15');
    expect(formatThreadListTime('2026-12-25T01:15:00Z', now)).toBe('Hôm qua');
    expect(formatThreadListTime('2026-12-10T01:15:00Z', now)).toBe('10/12');
  });

  it('INB-07: hướng dẫn hộp thư trống đúng trạng thái vườn chờ duyệt, vườn hoạt động và kiểm duyệt', () => {
    expect(
      emptyInboxGuide({
        role: 'member',
        farm: { id: 'f1', slug: 'f1', name: 'Vườn Mới', status: 'pending', isOwner: true },
      }),
    ).toMatchObject({ to: '/quan-ly/ho-so', label: 'Xem tình trạng hồ sơ' });

    expect(
      emptyInboxGuide({
        role: 'member',
        farm: { id: 'f1', slug: 'f1', name: 'Vườn Cúc', status: 'active', isOwner: true },
      }),
    ).toMatchObject({ to: '/quan-ly/yeu-cau-nhan-duoc', label: 'Xem yêu cầu nhận được' });

    expect(emptyInboxGuide({ role: 'moderator', farm: null })).toMatchObject({
      to: '/quan-tri/duyet-nha-vuon',
      label: 'Xem hồ sơ nhà vườn',
    });

    expect(emptyInboxGuide({ role: 'member', farm: null })).toMatchObject({
      to: '/nha-vuon',
      label: 'Tìm nhà vườn',
    });
  });

  it('initialsOf và contextLabelOf xử lý tên tiếng Việt và loại đơn gọn gàng', () => {
    expect(initialsOf('Trịnh Gia Huy')).toBe('GH');
    expect(initialsOf('Nguyễn Hải Nam · Điều phối')).toBe('HN');
    expect(initialsOf('Oanh')).toBe('OA');
    expect(contextLabelOf({ contextType: 'order_thread', retailOrder: true })).toBe('Đơn lẻ');
    expect(contextLabelOf({ contextType: 'order_thread', retailOrder: false })).toBe('Đơn sỉ');
  });
});
