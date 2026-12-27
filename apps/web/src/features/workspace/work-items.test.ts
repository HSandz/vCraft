import { describe, expect, it } from 'vitest';
import type { User } from '../auth/api';
import { buildBuyerDashboardTiles, buildBuyerTodo, type BuyerDashboardData } from './buyer-work';
import { isTopLevelWorkspaceRoute, mobileTabNavigation } from './navigation';
import {
  adminWorkQueryOptions,
  artisanWorkQueryOptions,
  buildAdminWorkGroups,
  buildArtisanOverviewTiles,
  buildBuyerOverview,
  buildNavBadges,
  buyerInProductionQueryOptions,
  buyerLateOrdersQueryOptions,
  buyerTurnQueryOptions,
  isWorkspaceQueryKey,
  type AdminWork,
  type ArtisanWork,
  type QuerySlice,
} from './work-items';

const ok = <T>(data: T): QuerySlice<T> => ({
  isPending: false,
  isError: false,
  data,
  error: null,
});

const failed = <T>(message = 'Lỗi tải'): QuerySlice<T> => ({
  isPending: false,
  isError: true,
  data: undefined,
  error: new Error(message),
});

describe('work-items: tập trung dữ liệu việc cần xử lý theo vai trò', () => {
  it('tách khóa cache theo userId và gom predicate làm mới workspace', () => {
    expect(buyerTurnQueryOptions('u1').queryKey).toEqual(['overview', 'u1', 'buyer-turn']);
    expect(buyerTurnQueryOptions('u2').queryKey).toEqual(['overview', 'u2', 'buyer-turn']);
    expect(buyerInProductionQueryOptions('u1').queryKey[1]).toBe('u1');
    expect(buyerLateOrdersQueryOptions('u1').queryKey[1]).toBe('u1');
    expect(artisanWorkQueryOptions('u1').queryKey[1]).toBe('u1');
    expect(adminWorkQueryOptions('a1').queryKey[1]).toBe('a1');

    expect(isWorkspaceQueryKey(['overview', 'u1', 'work'])).toBe(true);
    expect(isWorkspaceQueryKey(['workspace', 'u1', '/api/orders'])).toBe(true);
    expect(isWorkspaceQueryKey(['notifications', 'summary', 'u1'])).toBe(true);
    expect(isWorkspaceQueryKey(['catalog', 'products'])).toBe(false);
  });

  it('ẩn huy hiệu của nguồn lỗi trong khi vẫn giữ các huy hiệu khỏe mạnh theo từng vai trò', () => {
    const buyerBadges = buildNavBadges('member', {
      notif: ok({ unread: 2, total: 2, page: 1, pageSize: 1, hasMore: false, items: [] }),
      buyerTurn: ok({ total: 3, items: [] }),
      buyerLate: failed('500'),
    });
    expect(buyerBadges['/thong-bao']).toEqual({
      count: 2,
      tone: 'accent',
      label: '2 thông báo chưa đọc',
    });
    expect(buyerBadges['/yeu-cau-bao-gia']).toEqual({
      count: 3,
      tone: 'accent',
      label: '3 mục cần xử lý',
    });
    expect(buyerBadges['/don-hang']).toBeUndefined();

    const artisanWork: ArtisanWork = {
      awaitingBid: { total: 4, items: [] },
      allocations: { total: 2, items: [] },
      reallocations: { total: 1, items: [] },
      draftBatches: { total: 0, items: [] },
    };
    const artisanBadges = buildNavBadges(
      'member',
      {
        notif: ok({ unread: 0, total: 0, page: 1, pageSize: 1, hasMore: false, items: [] }),
        artisanWork: ok(artisanWork),
      },
      true,
    );
    expect(artisanBadges['/quan-ly/yeu-cau-nhan-duoc']?.count).toBe(4);
    expect(artisanBadges['/quan-ly/phan-viec']?.count).toBe(3);
    expect(artisanBadges['/quan-ly/lo']).toBeUndefined();

    const tiles = buildArtisanOverviewTiles(ok(artisanWork));
    expect(tiles.map((t) => [t.label, t.count])).toEqual([
      ['Chờ chào giá', 4],
      ['Cần giao', 2],
      ['Đề nghị chờ', 1],
      ['Lô nháp', 0],
    ]);
  });

  const item = (id: string, dueOn: string | null = null) => ({
    id,
    title: `Việc ${id}`,
    subtitle: 'Mô tả',
    at: '2026-11-24T07:00:00.000Z',
    dueOn,
  });

  it('tổng quan BQL xếp việc trễ hạn trước, tối đa 5 mục mỗi nhóm và dẫn đúng trang', () => {
    const now = new Date('2026-11-26T07:00:00.000Z');
    const work: AdminWork = {
      pendingArtisans: { total: 7, items: ['1', '2', '3', '4', '5', '6'].map((id) => item(id)) },
      coordination: { total: 2, items: [item('r1', '2026-12-01'), item('r2', '2026-11-25')] },
      complaints: { total: 1, items: [item('ord-9')] },
      lateOrders: { total: 1, items: [item('ord-1', '2026-11-24')] },
      receipts: { total: 1, items: [item('rc')] },
      disputes: { total: 0, items: [] },
    };
    const groups = buildAdminWorkGroups(work, now);
    expect(groups.map((group) => group.key)).toEqual([
      'lateOrders',
      'coordination',
      'complaints',
      'pendingArtisans',
      'receipts',
    ]);
    expect(groups[0]!.items[0]).toMatchObject({
      to: '/quan-tri/don-hang/ord-1',
      late: true,
      rightTop: 'Quá hạn 2 ngày',
    });
    expect(groups[1]!.items.map((row) => row.to)).toEqual([
      '/quan-tri/dieu-phoi/r2',
      '/quan-tri/dieu-phoi/r1',
    ]);
    expect(groups[2]!.items[0]!.to).toBe('/quan-tri/don-hang/ord-9');
    expect(groups[3]).toMatchObject({
      total: 7,
      all: '/quan-tri/duyet-nha-vuon?trang-thai=pending',
    });
    expect(groups[3]!.items).toHaveLength(5);
    expect(groups[4]!.items[0]!.to).toBe('/quan-tri/tai-chinh?muc=bien-lai&bien-lai=rc');
    expect(groups[3]!.items[0]!.to).toBe('/quan-tri/duyet-nha-vuon/1?ve=%3Ftrang-thai%3Dpending');
    const changes = buildAdminWorkGroups(
      { changeRequests: { total: 1, items: [item('edit-1')] } },
      now,
    );
    expect(changes[0]!.items[0]!.to).toBe('/quan-tri/duyet-nha-vuon?muc=de-nghi&de-nghi=edit-1');
    expect(buildAdminWorkGroups({}, now)).toEqual([]);
  });

  it('huy hiệu BQL cộng các nhóm cùng trang và ẩn khi không tải được', () => {
    const work: AdminWork = {
      pendingArtisans: { total: 2, items: [] },
      changeRequests: { total: 1, items: [] },
      lateOrders: { total: 3, items: [] },
      disputes: { total: 0, items: [] },
    };
    const notif = failed<never>();
    const badges = buildNavBadges('coordinator', { notif, adminWork: ok(work) });
    expect(badges['/quan-tri/duyet-nha-vuon']?.count).toBe(3);
    expect(badges['/quan-tri/don-hang']).toEqual({
      count: 3,
      tone: 'danger',
      label: '3 đơn trễ hạn',
    });
    expect(badges['/quan-tri/phan-anh']).toBeUndefined();
    expect(buildNavBadges('admin', { notif, adminWork: failed() })).toEqual({});
  });

  it('tổng quan khách mua gộp lỗi và giữ nguyên số liệu của nguồn khỏe mạnh', () => {
    const view = buildBuyerOverview({
      turn: ok({ total: 5, items: [] }),
      inProduction: failed('Mạng chậm'),
      late: ok({ total: 1, items: [] }),
    });
    expect(view.error?.message).toBe('Mạng chậm');
    expect(view.tiles).toMatchObject([
      { label: 'Đến lượt bạn', count: 5, error: false },
      { label: 'Đang sản xuất', count: null, error: true },
      { label: 'Trễ hạn', count: 1, error: false },
    ]);
  });

  it('đồng bộ số việc giữa tổng quan khách mua với huy hiệu thanh bên và không lặp số chi tiêu', () => {
    const baseData: BuyerDashboardData = {
      rfqs: [],
      deposits: [],
      wholesaleDeliveries: [],
      retailDeliveries: [],
      upcomingTours: [],
      latestWholesale: null,
      inTransit: [],
      recentOrders: [],
      counts: { action: 0, inTransit: 0, tours: 0 },
      spendVnd: '33666500',
      spendMonthVnd: '33666500',
    };

    const tiles = buildBuyerDashboardTiles(baseData, { turnTotal: 1, lateTotal: 1 });
    expect(tiles.find((t) => t.label === 'Cần bạn xử lý')?.count).toBe(1);
    expect(tiles.find((t) => t.label === 'Đơn sỉ trễ hạn')).toMatchObject({
      count: 1,
      tone: 'danger',
      to: '/don-hang?tre-han=1',
    });
    // Không lặp cùng một số tiền khi chi tiêu tháng này bằng tổng đã chi.
    expect(tiles.find((t) => t.label === 'Chi tiêu tháng này')?.hint).toBeUndefined();

    const tilesDiffSpend = buildBuyerDashboardTiles({ ...baseData, spendVnd: '50000000' });
    expect(tilesDiffSpend.find((t) => t.label === 'Chi tiêu tháng này')?.hint).toContain(
      '50.000.000',
    );

    const todo = buildBuyerTodo(baseData, { turnTotal: 1, lateTotal: 1 });
    expect(todo.map((i) => i.key)).toEqual(['order-late-summary', 'rfq-turn-summary']);
  });

  it('phân biệt trang cấp 1 / trang chi tiết và chia tab dưới cùng cho điện thoại', () => {
    const member = {
      id: 'u-1',
      email: 'khach@example.com',
      fullName: 'Nguyễn An',
      role: 'member',
      status: 'active',
      farm: null,
    } as unknown as User;
    expect(isTopLevelWorkspaceRoute(member, '/khach-hang')).toBe(true);
    expect(isTopLevelWorkspaceRoute(member, '/don-mua')).toBe(true);
    expect(isTopLevelWorkspaceRoute(member, '/don-mua/123')).toBe(false);
    expect(isTopLevelWorkspaceRoute(member, '/yeu-cau-bao-gia/tao')).toBe(false);

    const mobile = mobileTabNavigation(member, '/khach-hang');
    expect(mobile.primary).toHaveLength(4);
    expect(mobile.overflow.length).toBeGreaterThan(0);

    const shipper = { ...member, role: 'shipper' } as unknown as User;
    const shipperMobile = mobileTabNavigation(shipper, '/giao-hang');
    expect(shipperMobile.primary).toHaveLength(3);
    expect(shipperMobile.overflow).toHaveLength(0);
  });
});
