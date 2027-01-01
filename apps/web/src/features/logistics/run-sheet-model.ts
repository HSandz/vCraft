export type StopGroup = 'in_transit' | 'planned' | 'delivered' | 'all';

export interface StopSummaryItem {
  id: string;
  status: string;
  orderCode: string;
  farmName: string;
  farmAddress?: string | null;
  deliveryAddress: string | null;
  timeSlot: string;
}

export interface NumberedStop<T extends StopSummaryItem = StopSummaryItem> {
  stop: T;
  /** Số thứ tự thật trên tuyến hôm nay (1..N), dùng chung cho danh sách và ghim bản đồ. */
  order: number;
}

export interface ProofDraft {
  recipientName: string;
  otp: string;
  podNotes: string;
  files: File[];
  /** Số lần đã tải ảnh thành công lên máy chủ cho chuyến này (khi gửi lại sau lỗi mã nhận). */
  uploadedCount: number;
}

export interface StopStatusCounts {
  total: number;
  inTransit: number;
  planned: number;
  delivered: number;
  active: number;
}

export const PAST_TRIPS_PAGE_PARAM = 'lich-su';
export const FARM_PAST_TRIPS_ROUTE = '/giao-hang';
export const FARM_PAST_TRIPS_SOURCE = 'farm_past_trips' as const;
export const FARM_PAST_TRIPS_BACK_LABEL = 'Về lịch sử chuyến';
export const FARM_PAST_TRIPS_CRUMB_LABEL = 'Lịch sử chuyến';
export const FARM_CURRENT_TRIPS_SOURCE = 'farm_current_trips' as const;
export const FARM_CURRENT_TRIPS_BACK_LABEL = 'Về chuyến giao hàng';
export const FARM_CURRENT_TRIPS_CRUMB_LABEL = 'Chuyến giao hàng';

export interface FarmPastTripsReturnState {
  source: typeof FARM_PAST_TRIPS_SOURCE;
  page?: number;
}

export interface FarmCurrentTripsReturnState {
  source: typeof FARM_CURRENT_TRIPS_SOURCE;
}

/** Đường dẫn chi tiết phần việc của nhà vườn cho bảng lịch sử chuyến. */
export const farmPastOrderHref = (orderId: string) => `/quan-ly/phan-viec/${orderId}`;

/** Đường dẫn chi tiết đơn hàng của Ban quản lý / điều phối viên. */
export const coordinatorOrderHref = (orderId: string) => `/quan-tri/don-hang/${orderId}`;

/** Chuẩn hóa số trang lịch sử chuyến: chỉ nhận số nguyên dương an toàn, mặc định trang 1. */
export function normalizePastTripsPage(page: unknown): number {
  return typeof page === 'number' && Number.isSafeInteger(page) && page > 1 ? page : 1;
}

/** State nội bộ gắn cho điều hướng từ bảng "Chuyến các ngày trước" của nhà vườn sang chi tiết phần việc. */
export function createFarmPastTripsReturnState(page: number): FarmPastTripsReturnState {
  const normalized = normalizePastTripsPage(page);
  return normalized > 1
    ? { source: FARM_PAST_TRIPS_SOURCE, page: normalized }
    : { source: FARM_PAST_TRIPS_SOURCE };
}

/** State nội bộ gắn cho điều hướng từ thẻ chuyến hiện tại trên `/giao-hang` của nhà vườn sang chi tiết phần việc. */
export function createFarmCurrentTripsReturnState(): FarmCurrentTripsReturnState {
  return { source: FARM_CURRENT_TRIPS_SOURCE };
}

/** Đường dẫn cố định quay về bảng lịch sử chuyến của nhà vườn, chỉ ghép số trang dương đã chuẩn hóa. */
export function farmPastTripsReturnHref(page: number): string {
  const normalized = normalizePastTripsPage(page);
  return normalized > 1
    ? `${FARM_PAST_TRIPS_ROUTE}?${PAST_TRIPS_PAGE_PARAM}=${normalized}`
    : FARM_PAST_TRIPS_ROUTE;
}

/**
 * Xác định đích nút quay lại khi nhà vườn mở chi tiết phần việc từ bảng "Chuyến các ngày trước".
 * Chỉ tin hằng nguồn nội bộ trong `location.state`, không nhận URL tự do và không đọc `sessionStorage`.
 */
export function resolveFarmPastTripsBack(
  role: 'buyer' | 'admin' | 'artisan',
  state: unknown,
): { to: string; label: string; crumbLabel: string } | null {
  if (role !== 'artisan' || !state || typeof state !== 'object') return null;
  const candidate = state as { source?: unknown; page?: unknown };
  if (candidate.source !== FARM_PAST_TRIPS_SOURCE) return null;
  return {
    to: farmPastTripsReturnHref(normalizePastTripsPage(candidate.page)),
    label: FARM_PAST_TRIPS_BACK_LABEL,
    crumbLabel: FARM_PAST_TRIPS_CRUMB_LABEL,
  };
}

/**
 * Xác định đích quay lại ngữ cảnh khi nhà vườn mở chi tiết phần việc từ `/giao-hang`
 * (gồm cả thẻ chuyến hiện tại lẫn bảng "Chuyến các ngày trước").
 * Chỉ tin hằng nguồn nội bộ trong `location.state`, mở trực tiếp trả `null` để về danh sách phần việc.
 */
export function resolveFarmTripsBack(
  role: 'buyer' | 'admin' | 'artisan',
  state: unknown,
): { to: string; label: string; crumbLabel: string } | null {
  const fromPast = resolveFarmPastTripsBack(role, state);
  if (fromPast) return fromPast;
  if (role !== 'artisan' || !state || typeof state !== 'object') return null;
  const candidate = state as { source?: unknown };
  if (candidate.source !== FARM_CURRENT_TRIPS_SOURCE) return null;
  return {
    to: FARM_PAST_TRIPS_ROUTE,
    label: FARM_CURRENT_TRIPS_BACK_LABEL,
    crumbLabel: FARM_CURRENT_TRIPS_CRUMB_LABEL,
  };
}

/** Gắn số thứ tự 1..N theo đúng thứ tự tuyến do nghiệp vụ cung cấp, không tự sắp lại. */
export function numberRouteStops<T extends StopSummaryItem>(
  stops: readonly T[],
): NumberedStop<T>[] {
  return stops.map((stop, index) => ({ stop, order: index + 1 }));
}

export function countStopStatuses(
  stops: readonly Pick<StopSummaryItem, 'status'>[],
): StopStatusCounts {
  let inTransit = 0;
  let planned = 0;
  let delivered = 0;
  for (const stop of stops) {
    if (stop.status === 'in_transit') inTransit += 1;
    else if (stop.status === 'planned') planned += 1;
    else if (stop.status === 'delivered') delivered += 1;
  }
  return {
    total: stops.length,
    inTransit,
    planned,
    delivered,
    active: inTransit + planned,
  };
}

/** Ưu tiên nhóm đang giao để người giao thao tác ngay, sau đó tới điểm chờ nhận hoa. */
export function defaultStopGroup(stops: readonly Pick<StopSummaryItem, 'status'>[]): StopGroup {
  const counts = countStopStatuses(stops);
  if (counts.inTransit > 0) return 'in_transit';
  if (counts.planned > 0) return 'planned';
  if (counts.delivered > 0) return 'delivered';
  return 'all';
}

export function resolveStopGroup(
  stops: readonly Pick<StopSummaryItem, 'status'>[],
  requested: StopGroup | null,
): StopGroup {
  if (requested === 'all') return 'all';
  const counts = countStopStatuses(stops);
  if (requested === 'in_transit' && counts.inTransit > 0) return 'in_transit';
  if (requested === 'planned' && counts.planned > 0) return 'planned';
  if (requested === 'delivered' && counts.delivered > 0) return 'delivered';
  return defaultStopGroup(stops);
}

/** Giữ điểm đang xem nếu còn trong tuyến; mặc định chọn điểm đang giao đầu tiên trước điểm chờ. */
export function resolveSelectedStopId<T extends Pick<StopSummaryItem, 'id' | 'status'>>(
  stops: readonly T[],
  currentId: string | null,
): string | null {
  if (currentId && stops.some((stop) => stop.id === currentId)) return currentId;
  return (
    stops.find((stop) => stop.status === 'in_transit')?.id ??
    stops.find((stop) => stop.status === 'planned')?.id ??
    stops[0]?.id ??
    null
  );
}

export const emptyProofDraft = (): ProofDraft => ({
  recipientName: '',
  otp: '',
  podNotes: '',
  files: [],
  uploadedCount: 0,
});

export function hasProofDraft(draft?: ProofDraft | null): boolean {
  if (!draft) return false;
  return Boolean(
    draft.recipientName.trim() ||
    draft.otp.trim() ||
    draft.podNotes.trim() ||
    draft.files.length > 0 ||
    draft.uploadedCount > 0,
  );
}

/** Khi đổi nhóm trạng thái, giữ điểm đang chọn nếu cùng nhóm; ngược lại ưu tiên điểm có nháp trong nhóm. */
export function pickStopForGroup<T extends Pick<StopSummaryItem, 'id' | 'status'>>(
  stops: readonly T[],
  group: StopGroup,
  currentId: string | null,
  drafts?: Record<string, ProofDraft | undefined>,
): string | null {
  if (group === 'all') return resolveSelectedStopId(stops, currentId);
  const matching = stops.filter((stop) => stop.status === group);
  if (!matching.length) return resolveSelectedStopId(stops, currentId);
  if (currentId && matching.some((stop) => stop.id === currentId)) return currentId;
  return matching.find((stop) => hasProofDraft(drafts?.[stop.id]))?.id ?? matching[0]!.id;
}

/**
 * Danh sách điểm bên dưới thẻ điểm đang chọn:
 * - Ở chế độ `all` ("Cả tuyến"): hiện trọn tuyến 1..N theo đúng thứ tự thật (kể cả điểm đang xem).
 * - Ở một nhóm trạng thái: hiện các điểm còn lại trong nhóm; nếu nhóm chỉ có đúng điểm đang xem thì
 *   hiện các điểm khác trên tuyến để không làm khuất điểm chờ hay điểm đã giao.
 */
export function listCompanionStops<T extends StopSummaryItem>(
  entries: readonly NumberedStop<T>[],
  selectedId: string | null,
  group: StopGroup,
): { mode: 'group' | 'all' | 'fallback'; items: NumberedStop<T>[] } {
  if (entries.length <= 1) return { mode: 'group', items: [] };
  if (group === 'all') return { mode: 'all', items: [...entries] };
  const inGroup = entries.filter(
    (entry) => entry.stop.status === group && entry.stop.id !== selectedId,
  );
  if (inGroup.length > 0) return { mode: 'group', items: inGroup };
  return {
    mode: 'fallback',
    items: entries.filter((entry) => entry.stop.id !== selectedId),
  };
}

export function runSheetSummaryCopy(
  counts: StopStatusCounts,
  upcoming = 0,
): {
  headline: string;
  subline: string;
} {
  if (upcoming > 0) {
    const pending = counts.planned - upcoming;
    if (!counts.inTransit && !pending)
      return {
        headline: `${upcoming} điểm hẹn ngày tới`,
        subline: 'Kiểm tra ngày và khung giờ đã hẹn trước khi nhận hoa.',
      };
    return {
      headline: counts.inTransit
        ? `${counts.inTransit} điểm đang giao`
        : `${pending} điểm chờ bàn giao`,
      subline: [
        counts.inTransit && pending ? `${pending} điểm chờ bàn giao` : '',
        `${upcoming} điểm hẹn ngày tới`,
      ]
        .filter(Boolean)
        .join(' · '),
    };
  }
  if (counts.inTransit > 0) {
    return {
      headline: `${counts.inTransit} điểm đang giao`,
      subline:
        counts.planned > 0
          ? `${counts.planned} điểm đang chờ bàn giao từ vườn`
          : counts.delivered > 0
            ? `Đã bàn giao ${counts.delivered} điểm trước đó trong ngày`
            : 'Không còn điểm chờ bàn giao từ vườn',
    };
  }
  if (counts.planned > 0) {
    return {
      headline: `${counts.planned} điểm chờ bàn giao`,
      subline:
        counts.delivered > 0
          ? `Đã bàn giao ${counts.delivered} điểm · nhận hoa tại vườn để bắt đầu giao`
          : 'Nhận hoa tại vườn để bắt đầu chuyến giao',
    };
  }
  return {
    headline: 'Đã hoàn tất chuyến hôm nay',
    subline: `Đã bàn giao đủ ${counts.delivered}/${counts.total} điểm trong ngày`,
  };
}

export const formatSlotLabel = (slot: string) => slot.replace('-', ' – ');

const CITY_TAIL = /^(?:việt nam|hà nội|tp\.?\s*hà nội|thành phố hà nội)$/i;
const ADMIN_PREFIX = /^(?:quận|huyện|thị xã|phường|xã)\s+/i;

function compactAddress(raw?: string | null): string | null {
  if (!raw) return null;
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  while (parts.length > 1 && CITY_TAIL.test(parts[parts.length - 1]!)) {
    parts.pop();
  }
  const tail = parts[parts.length - 1];
  if (!tail) return null;
  const stripped = tail.replace(ADMIN_PREFIX, '').trim();
  return stripped || tail;
}

/** Địa danh ngắn cho hàng chuyển nhanh ("04:00 – 07:00 · Ba Đình"). */
export function shortStopPlace(
  stop: Pick<StopSummaryItem, 'status' | 'deliveryAddress' | 'farmAddress'>,
): string {
  if (stop.status === 'planned') {
    return compactAddress(stop.farmAddress) ?? compactAddress(stop.deliveryAddress) ?? 'Tại vườn';
  }
  return compactAddress(stop.deliveryAddress) ?? 'Tại vườn';
}
