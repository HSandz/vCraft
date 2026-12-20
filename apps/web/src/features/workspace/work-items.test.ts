import { describe, expect, it } from 'vitest';
import type { User } from '../auth/api';
import { buildBuyerDashboardTiles, buildBuyerTodo, type BuyerDashboardData } from './buyer-work';
import { isTopLevelWorkspaceRoute, mobileTabNavigation } from './navigation';
import {
  adminCoordinationQueryOptions,
  adminLateOrdersQueryOptions,
  adminOpenComplaintsQueryOptions,
  adminPendingArtisansQueryOptions,
  artisanWorkQueryOptions,
  buildAdminOverview,
  buildArtisanOverviewTiles,
  buildBuyerOverview,
  buildNavBadges,
  buyerInProductionQueryOptions,
  buyerLateOrdersQueryOptions,
  buyerTurnQueryOptions,
  isWorkspaceQueryKey,
  type ArtisanWork,
  type CoordinationHead,
  type LateOrderHead,
  type OpenComplaintHead,
  type PendingArtisanHead,
  type QuerySlice,
} from './work-items';
import type { Page } from '../../lib/types';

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
    expect(adminPendingArtisansQueryOptions('a1').queryKey[1]).toBe('a1');
    expect(adminCoordinationQueryOptions('a1').queryKey[1]).toBe('a1');
    expect(adminLateOrdersQueryOptions('a1').queryKey[1]).toBe('a1');
    expect(adminOpenComplaintsQueryOptions('a1').queryKey[1]).toBe('a1');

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

  it('tổng quan BQL giữ đúng các thẻ và mục lâu nhất khỏe mạnh khi một nguồn lỗi', () => {
    const now = new Date('2026-11-26T07:00:00.000Z');
    const artisans: QuerySlice<Page<PendingArtisanHead>> = ok({
      total: 2,
      items: [
        {
          id: 'art-1',
          name: 'Vườn Hoa Mới',
          ownerName: 'Nguyễn An',
          submittedAt: '2026-11-24T07:00:00.000Z',
          updatedAt: '2026-11-24T07:00:00.000Z',
          outsideArea: false,
        },
      ],
    });
    const coordination: QuerySlice<Page<CoordinationHead>> = ok({
      total: 1,
      items: [
        {
          id: 'req-1',
          code: 'YC-2611-0001',
          title: 'Cúc vàng sự kiện',
          neededOn: '2026-12-01',
          coordinationRequestedAt: '2026-11-26T02:00:00.000Z',
          liveBids: 2,
          createdAt: '2026-11-25T00:00:00.000Z',
        },
      ],
    });
    const lateOrders: QuerySlice<Page<LateOrderHead>> = ok({
      total: 1,
      items: [
        {
          id: 'ord-1',
          code: 'YC-2611-0002',
          title: 'Hồng đỏ lễ hội',
          neededOn: '2026-11-24',
          partsDelivered: 1,
          partsTotal: 2,
          createdAt: '2026-11-20T00:00:00.000Z',
        },
      ],
    });
    const complaints = failed<Page<OpenComplaintHead>>('Lỗi phản ánh');

    const result = buildAdminOverview({ artisans, coordination, lateOrders, complaints }, now);
    expect(result.allFailed).toBe(false);
    expect(result.error?.message).toBe('Lỗi phản ánh');
    expect(result.tiles).toMatchObject([
      { label: 'Hồ sơ chờ duyệt', count: 2, error: false },
      { label: 'Cần điều phối', count: 1, error: false },
      { label: 'Trễ hạn', count: 1, error: false },
      { label: 'Phản ánh mở', count: null, error: true },
    ]);
    expect(result.items).toHaveLength(3);
    expect(result.items.map((i) => i.to)).toEqual([
      '/quan-tri/duyet-nha-vuon/art-1',
      '/quan-tri/dieu-phoi/req-1',
      '/quan-tri/don-hang/ord-1',
    ]);
    expect(result.items[2].rightTop).toBe('Quá hạn 2 ngày');

    const allFail = buildAdminOverview(
      {
        artisans: failed('A'),
        coordination: failed('B'),
        lateOrders: failed('C'),
        complaints: failed('D'),
      },
      now,
    );
    expect(allFail.allFailed).toBe(true);
    expect(allFail.items).toHaveLength(0);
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
