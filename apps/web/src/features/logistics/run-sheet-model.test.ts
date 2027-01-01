import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error script build viết bằng JavaScript thuần, không có khai báo kiểu.
import { knownRoutePatterns } from '../../../scripts/known-routes.mjs';
import {
  FARM_CURRENT_TRIPS_BACK_LABEL,
  FARM_CURRENT_TRIPS_CRUMB_LABEL,
  FARM_CURRENT_TRIPS_SOURCE,
  FARM_PAST_TRIPS_BACK_LABEL,
  FARM_PAST_TRIPS_CRUMB_LABEL,
  FARM_PAST_TRIPS_ROUTE,
  FARM_PAST_TRIPS_SOURCE,
  coordinatorOrderHref,
  countStopStatuses,
  createFarmCurrentTripsReturnState,
  createFarmPastTripsReturnState,
  defaultStopGroup,
  emptyProofDraft,
  farmPastOrderHref,
  farmPastTripsReturnHref,
  formatSlotLabel,
  hasProofDraft,
  listCompanionStops,
  normalizePastTripsPage,
  numberRouteStops,
  pickStopForGroup,
  resolveFarmPastTripsBack,
  resolveFarmTripsBack,
  resolveSelectedStopId,
  resolveStopGroup,
  runSheetSummaryCopy,
  shortStopPlace,
  type ProofDraft,
  type StopSummaryItem,
} from './run-sheet-model';

const appRoutesSource = readFileSync(new URL('../../app.tsx', import.meta.url), 'utf8');
const routeMatchers = (knownRoutePatterns(appRoutesSource) as string[]).map(
  (pattern) => new RegExp(pattern),
);
const matchesDeclaredRoute = (path: string) => routeMatchers.some((re) => re.test(path));

const demoSevenStops: StopSummaryItem[] = [
  {
    id: 's1',
    status: 'planned',
    orderCode: 'YC-2612-8555',
    farmName: 'Hồng Tây Tựu Bà Hạnh',
    farmAddress: 'Ngõ 31, Xóm Giữa, phường Tây Tựu, Hà Nội',
    deliveryAddress: 'Số 10, phố Huế, Hai Bà Trưng, Hà Nội',
    timeSlot: '04:00-07:00',
  },
  {
    id: 's2',
    status: 'planned',
    orderCode: 'YC-2612-8556',
    farmName: 'Đồng tiền Nhà Sáu',
    farmAddress: 'Ngõ 42, Xóm Giữa, phường Tây Tựu, Hà Nội',
    deliveryAddress: 'Số 22, Kim Mã, Ba Đình, Hà Nội',
    timeSlot: '04:00-07:00',
  },
  {
    id: 's3',
    status: 'planned',
    orderCode: 'YC-2612-8557',
    farmName: 'Cúc Lưới Chú Tám',
    farmAddress: 'Xóm Thượng, phường Tây Tựu, Hà Nội',
    deliveryAddress: 'Số 9, Láng Hạ, Đống Đa, Hà Nội',
    timeSlot: '08:00-11:00',
  },
  {
    id: 's4',
    status: 'in_transit',
    orderCode: 'YC-2612-7228',
    farmName: 'Vườn Hoa Nhà Phúc',
    farmAddress: 'Ngõ 12, Xóm Hạ, phường Tây Tựu, Hà Nội',
    deliveryAddress: 'Số 18, ngõ 72, đường Cầu Giấy, Quan Hoa, Cầu Giấy, Hà Nội',
    timeSlot: '04:00-07:00',
  },
  {
    id: 's5',
    status: 'in_transit',
    orderCode: 'YC-2612-8017',
    farmName: 'Ly Nhà Lưới Hương',
    farmAddress: 'Ngõ 5, Xóm Bãi, phường Tây Tựu, Hà Nội',
    deliveryAddress: 'Số 14, Đội Cấn, Ngọc Hà, Ba Đình, Hà Nội',
    timeSlot: '04:00-07:00',
  },
  {
    id: 's6',
    status: 'in_transit',
    orderCode: 'YC-2612-8018',
    farmName: 'Loa kèn Nhà Thanh',
    farmAddress: 'Ngõ 8, Xóm Bãi, phường Tây Tựu, Hà Nội',
    deliveryAddress: 'Số 6, Liễu Giai, Cống Vị, Ba Đình, Hà Nội',
    timeSlot: '08:00-11:00',
  },
  {
    id: 's7',
    status: 'delivered',
    orderCode: 'YC-2612-7100',
    farmName: 'Cát tường Bà Mai',
    farmAddress: 'Xóm Giữa, phường Tây Tựu, Hà Nội',
    deliveryAddress: 'Số 3, Tràng Thi, Hoàn Kiếm, Hà Nội',
    timeSlot: '04:00-07:00',
  },
];

describe('đường dẫn lịch sử chuyến theo vai trò', () => {
  it('dẫn lịch sử của nhà vườn tới đúng route phần việc đã khai báo thay vì trang 404', () => {
    const farmHref = farmPastOrderHref('order-2618');
    expect(farmHref).toBe('/quan-ly/phan-viec/order-2618');
    expect(matchesDeclaredRoute(farmHref)).toBe(true);
    expect(matchesDeclaredRoute('/quan-ly/don-hang/order-2618')).toBe(false);

    const adminHref = coordinatorOrderHref('order-2618');
    expect(adminHref).toBe('/quan-tri/don-hang/order-2618');
    expect(matchesDeclaredRoute(adminHref)).toBe(true);
  });

  it('tạo và phân giải đích quay về lịch sử chuyến chỉ từ hằng nội bộ an toàn cho nhà vườn', () => {
    expect(normalizePastTripsPage(1)).toBe(1);
    expect(normalizePastTripsPage(2)).toBe(2);
    expect(normalizePastTripsPage(0)).toBe(1);
    expect(normalizePastTripsPage(-3)).toBe(1);
    expect(normalizePastTripsPage(1.5)).toBe(1);
    expect(normalizePastTripsPage(Number.NaN)).toBe(1);
    expect(normalizePastTripsPage('2')).toBe(1);

    expect(createFarmPastTripsReturnState(1)).toEqual({ source: FARM_PAST_TRIPS_SOURCE });
    expect(createFarmPastTripsReturnState(3)).toEqual({ source: FARM_PAST_TRIPS_SOURCE, page: 3 });
    expect(farmPastTripsReturnHref(1)).toBe(FARM_PAST_TRIPS_ROUTE);
    expect(farmPastTripsReturnHref(3)).toBe('/giao-hang?lich-su=3');
    expect(matchesDeclaredRoute(FARM_PAST_TRIPS_ROUTE)).toBe(true);

    expect(resolveFarmPastTripsBack('artisan', createFarmPastTripsReturnState(1))).toEqual({
      to: '/giao-hang',
      label: FARM_PAST_TRIPS_BACK_LABEL,
      crumbLabel: FARM_PAST_TRIPS_CRUMB_LABEL,
    });
    expect(resolveFarmPastTripsBack('artisan', createFarmPastTripsReturnState(2))).toEqual({
      to: '/giao-hang?lich-su=2',
      label: FARM_PAST_TRIPS_BACK_LABEL,
      crumbLabel: FARM_PAST_TRIPS_CRUMB_LABEL,
    });
    expect(
      resolveFarmPastTripsBack('artisan', {
        source: FARM_PAST_TRIPS_SOURCE,
        page: 'https://evil.example',
        to: 'https://evil.example',
      }),
    ).toEqual({
      to: '/giao-hang',
      label: FARM_PAST_TRIPS_BACK_LABEL,
      crumbLabel: FARM_PAST_TRIPS_CRUMB_LABEL,
    });

    // Nguồn lạ, thiếu state hoặc vai trò khác đều giữ đường quay lại mặc định của trang chi tiết.
    expect(resolveFarmPastTripsBack('artisan', null)).toBeNull();
    expect(resolveFarmPastTripsBack('artisan', undefined)).toBeNull();
    expect(resolveFarmPastTripsBack('artisan', { source: 'other', to: '/giao-hang' })).toBeNull();
    expect(resolveFarmPastTripsBack('buyer', createFarmPastTripsReturnState(2))).toBeNull();
    expect(resolveFarmPastTripsBack('admin', createFarmPastTripsReturnState(2))).toBeNull();
  });

  it('tạo và phân giải đích quay về từ cả chuyến hiện tại lẫn lịch sử chuyến của nhà vườn', () => {
    expect(createFarmCurrentTripsReturnState()).toEqual({ source: FARM_CURRENT_TRIPS_SOURCE });
    expect(resolveFarmTripsBack('artisan', createFarmCurrentTripsReturnState())).toEqual({
      to: FARM_PAST_TRIPS_ROUTE,
      label: FARM_CURRENT_TRIPS_BACK_LABEL,
      crumbLabel: FARM_CURRENT_TRIPS_CRUMB_LABEL,
    });
    expect(resolveFarmTripsBack('artisan', createFarmPastTripsReturnState(2))).toEqual({
      to: '/giao-hang?lich-su=2',
      label: FARM_PAST_TRIPS_BACK_LABEL,
      crumbLabel: FARM_PAST_TRIPS_CRUMB_LABEL,
    });
    expect(
      resolveFarmTripsBack('artisan', {
        source: FARM_CURRENT_TRIPS_SOURCE,
        to: 'https://evil.example',
      }),
    ).toEqual({
      to: FARM_PAST_TRIPS_ROUTE,
      label: FARM_CURRENT_TRIPS_BACK_LABEL,
      crumbLabel: FARM_CURRENT_TRIPS_CRUMB_LABEL,
    });

    // Mở trực tiếp không có nguồn hoặc khác vai trò đều trả null để dùng mặc định Về danh sách phần việc.
    expect(resolveFarmTripsBack('artisan', null)).toBeNull();
    expect(resolveFarmTripsBack('artisan', undefined)).toBeNull();
    expect(resolveFarmTripsBack('artisan', { source: 'other' })).toBeNull();
    expect(resolveFarmTripsBack('buyer', createFarmCurrentTripsReturnState())).toBeNull();
    expect(resolveFarmTripsBack('admin', createFarmCurrentTripsReturnState())).toBeNull();
  });
});

describe('mô hình tuyến giao của người giao hàng', () => {
  it('ưu tiên điểm đang giao đầu tiên (Điểm 4) nhưng giữ nguyên số thứ tự thật 1..7 trên tuyến', () => {
    const entries = numberRouteStops(demoSevenStops);
    expect(entries.map((entry) => entry.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);

    const counts = countStopStatuses(demoSevenStops);
    expect(counts).toEqual({ total: 7, inTransit: 3, planned: 3, delivered: 1, active: 6 });
    expect(runSheetSummaryCopy(counts)).toEqual({
      headline: '3 điểm đang giao',
      subline: '3 điểm đang chờ bàn giao từ vườn',
    });

    const group = defaultStopGroup(demoSevenStops);
    expect(group).toBe('in_transit');

    const selectedId = resolveSelectedStopId(demoSevenStops, null);
    expect(selectedId).toBe('s4');
    expect(entries.find((entry) => entry.stop.id === selectedId)?.order).toBe(4);

    const companions = listCompanionStops(entries, selectedId, group);
    expect(companions.mode).toBe('group');
    expect(companions.items.map((item) => [item.order, item.stop.farmName])).toEqual([
      [5, 'Ly Nhà Lưới Hương'],
      [6, 'Loa kèn Nhà Thanh'],
    ]);
  });

  it('tách lịch sắp tới khỏi số cần bàn giao, kể cả khi mọi điểm đều hẹn ngày sau', () => {
    const counts = countStopStatuses(demoSevenStops);
    expect(runSheetSummaryCopy(counts, 2)).toEqual({
      headline: '3 điểm đang giao',
      subline: '1 điểm chờ bàn giao · 2 điểm hẹn ngày tới',
    });
    const planned = countStopStatuses(demoSevenStops.filter((stop) => stop.status === 'planned'));
    expect(runSheetSummaryCopy(planned, 3).headline).toBe('3 điểm hẹn ngày tới');
  });

  it('chuyển nhóm sang chờ bàn giao, đã bàn giao và cả tuyến không làm mất điểm chờ hay số thứ tự', () => {
    const entries = numberRouteStops(demoSevenStops);

    const plannedId = pickStopForGroup(demoSevenStops, 'planned', 's4');
    expect(plannedId).toBe('s1');
    const plannedCompanions = listCompanionStops(entries, plannedId, 'planned');
    expect(plannedCompanions.items.map((item) => item.order)).toEqual([2, 3]);

    const allId = pickStopForGroup(demoSevenStops, 'all', 's4');
    expect(allId).toBe('s4');
    const fullRoute = listCompanionStops(entries, allId, 'all');
    expect(fullRoute.mode).toBe('all');
    expect(fullRoute.items.map((item) => item.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);

    // Nhóm chỉ có 1 điểm (Đã bàn giao = Điểm 7): danh sách phụ vẫn lộ các điểm còn lại để chuyển nhanh.
    const deliveredId = pickStopForGroup(demoSevenStops, 'delivered', 's4');
    expect(deliveredId).toBe('s7');
    const fallback = listCompanionStops(entries, deliveredId, 'delivered');
    expect(fallback.mode).toBe('fallback');
    expect(fallback.items.map((item) => item.order)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('ưu tiên khôi phục điểm có nháp đang nhập dở khi quay lại nhóm đang giao', () => {
    const drafts: Record<string, ProofDraft> = {
      s4: emptyProofDraft(),
      s6: { ...emptyProofDraft(), otp: '0042', recipientName: 'Chị Mai' },
    };
    expect(hasProofDraft(drafts.s4)).toBe(false);
    expect(hasProofDraft(drafts.s6)).toBe(true);
    expect(drafts.s6?.otp).toBe('0042');

    const picked = pickStopForGroup(demoSevenStops, 'in_transit', 's1', drafts);
    expect(picked).toBe('s6');
  });

  it('tự lùi nhóm hợp lệ khi nhóm cũ không còn điểm nào', () => {
    const onlyPlanned = demoSevenStops.slice(0, 3);
    expect(resolveStopGroup(onlyPlanned, 'in_transit')).toBe('planned');
    expect(resolveSelectedStopId(onlyPlanned, 's4')).toBe('s1');
  });

  it('rút gọn khung giờ và địa danh ngắn cho hàng điểm khác', () => {
    expect(formatSlotLabel('04:00-07:00')).toBe('04:00 – 07:00');
    expect(shortStopPlace(demoSevenStops[4]!)).toBe('Ba Đình');
    expect(shortStopPlace(demoSevenStops[3]!)).toBe('Cầu Giấy');
    expect(shortStopPlace(demoSevenStops[0]!)).toBe('Tây Tựu');
    expect(shortStopPlace({ status: 'in_transit', deliveryAddress: null, farmAddress: null })).toBe(
      'Tại vườn',
    );
  });
});
