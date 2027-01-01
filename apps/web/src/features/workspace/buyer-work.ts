import type { Media } from '../../lib/types';
import { date, dateTime, vnd, unitName } from '../../lib/format';
import type { OverviewTile } from './work-items';

interface Entry {
  id: string;
  code: string;
  title: string;
}

export interface BuyerDashboardData {
  serverNow?: string;
  rfqs: (Entry & { dueOn: string })[];
  deposits: (Entry & { dueAt: string | null; amountVnd?: string; payUpfront?: boolean })[];
  wholesaleDeliveries: (Entry & {
    dueAt: string | null;
    allocationId?: string;
    farmName?: string;
    unitTotals?: { unit: string; quantity: number }[] | null;
  })[];
  payments?: (Entry & {
    kind: OrderKind | 'tour';
    amountVnd: string;
    dueAt: string | null;
    count: number;
  })[];
  receipts?: Entry[];
  overdueDeliveries?: (Entry & { dueAt: string })[];
  retailDeliveries: { id: string; code: string; farmName: string; dueAt: string | null }[];
  upcomingTours: {
    id: string;
    code: string;
    status: string;
    guests: number;
    experienceTitle: string;
    farmName: string;
    visitDate: string;
    startTime: string;
    endTime: string;
    refreshAfterMs?: number;
    photo?: Media | null;
  }[];
  latestWholesale?: {
    id: string;
    orderId: string | null;
    code: string;
    title: string;
    status: string;
  } | null;
  inTransit: (Entry & { kind: OrderKind })[];
  recentOrders: (Entry & {
    kind: OrderKind;
    status: string;
    totalVnd: string;
    createdAt: string;
  })[];
  counts: { rfqs?: number; action: number; inTransit: number; tours: number };
  spendVnd: string;
  spendMonthVnd: string;
}

export type OrderKind = 'retail' | 'wholesale';
export const orderKinds: Record<OrderKind, string> = { retail: 'Mua lẻ', wholesale: 'Đơn sỉ' };
export const orderPath = (kind: OrderKind, id: string) =>
  `${kind === 'retail' ? '/don-mua' : '/don-hang'}/${id}`;

export interface BuyerTodo {
  key: string;
  to: string;
  title: string;
  meta: string;
  status: string;
  statusLabel: string;
  action: string;
  /** Mốc thời gian dạng ISO; không có khi hồ sơ cũ chưa ghi hạn. */
  deadline: string | null;
  deadlineLabel: string;
  deadlineText: string;
}

export interface BuyerSidebarCounts {
  /** Tổng yêu cầu báo giá đang đến lượt khách mua (`GET /api/quotation-requests?turn=1`, gồm cả bản nháp). */
  turnTotal?: number;
  /** Tổng đơn sỉ trễ hạn (`GET /api/orders?late=1`). */
  lateTotal?: number;
}

/**
 * Việc đến lượt khách mua, ưu tiên việc quá hạn và đơn trễ hạn trước, rồi tới việc có hạn gần nhất;
 * việc không có hạn đứng cuối. Tham số `now` cho phép kiểm thử xác định.
 */
export function buildBuyerTodo(
  data: BuyerDashboardData,
  extra?: BuyerSidebarCounts,
  now = Date.now(),
): BuyerTodo[] {
  const timed = (deadline: string | null) => ({
    deadline,
    deadlineText: deadline ? dateTime(deadline) : '',
  });
  const extraRfqTurn = Math.max(
    0,
    (extra?.turnTotal ?? 0) - (data.counts.rfqs ?? data.rfqs.length),
  );
  const lateTotal = extra?.lateTotal ?? 0;

  const items: BuyerTodo[] = [
    ...(lateTotal > 0
      ? [
          {
            key: 'order-late-summary',
            to: '/don-hang?tre-han=1',
            title:
              lateTotal === 1
                ? '1 đơn sỉ đang trễ hạn giao'
                : `${lateTotal} đơn sỉ đang trễ hạn giao`,
            meta: 'Đơn sỉ · Cần theo dõi tiến độ bàn giao',
            status: 'late',
            statusLabel: 'Trễ hạn',
            action: 'Xem đơn trễ',
            deadline: null,
            deadlineLabel: '',
            deadlineText: '',
          },
        ]
      : []),
    ...(extraRfqTurn > 0
      ? [
          {
            key: 'rfq-turn-summary',
            to: '/yeu-cau-bao-gia?den-luot=1',
            title:
              extraRfqTurn === 1
                ? '1 yêu cầu báo giá cần hoàn tất'
                : `${extraRfqTurn} yêu cầu báo giá cần hoàn tất`,
            meta: 'Yêu cầu báo giá · Bản nháp hoặc đang chờ bạn xử lý',
            status: 'your_turn',
            statusLabel: 'Đến lượt bạn',
            action: 'Mở danh sách',
            deadline: null,
            deadlineLabel: '',
            deadlineText: '',
          },
        ]
      : []),
    ...data.rfqs.map((item) => ({
      key: 'rfq-' + item.id,
      to: '/yeu-cau-bao-gia/' + item.id,
      title: item.title,
      meta: `${item.code} · Yêu cầu báo giá`,
      status: 'bidding',
      statusLabel: 'Có chào giá',
      action: 'Xem chào giá',
      // Chào giá hết hiệu lực vào cuối ngày theo giờ Việt Nam.
      deadline: `${item.dueOn}T23:59:59+07:00`,
      deadlineLabel: 'Giá hết hạn',
      deadlineText: date(item.dueOn),
    })),
    ...(data.overdueDeliveries ?? []).map((item) => ({
      key: 'missing-' + item.id,
      to: orderPath('retail', item.id),
      title: 'Chưa nhận hàng từ ' + item.title + '?',
      meta: item.code + ' · Đơn lẻ đang giao quá hẹn hơn 24 giờ',
      status: 'late',
      statusLabel: 'Quá hẹn',
      action: 'Kiểm tra giao hàng',
      deadlineLabel: 'Hẹn giao',
      ...timed(item.dueAt),
    })),
    ...(data.payments ?? []).map((item) => ({
      key: 'pay-' + item.kind + '-' + item.id,
      to:
        item.kind === 'tour'
          ? `/ve-tham-quan/${item.code}#thanh-toan-ve`
          : orderPath(item.kind, item.id) +
            (item.kind === 'wholesale' ? '#thanh-toan' : '#payment-title'),
      title:
        item.kind === 'wholesale'
          ? `Thanh toán ${vnd(item.amountVnd)} để vườn giao`
          : item.kind === 'tour'
            ? `Giữ chỗ · ${item.title}`
            : item.count > 1
              ? `Thanh toán chung ${item.count} đơn lẻ`
              : `Đơn lẻ · ${item.title}`,
      meta: `${item.code} · ${item.kind === 'wholesale' ? item.title : vnd(item.amountVnd)}`,
      status: 'pending_payment',
      statusLabel: item.kind === 'wholesale' ? 'Đã đóng gói' : 'Chờ thanh toán',
      action: 'Thanh toán',
      deadlineLabel: item.kind === 'tour' ? 'Hạn giữ chỗ' : 'Hạn thanh toán',
      ...timed(item.dueAt),
    })),
    ...data.deposits.map((item) => ({
      key: 'deposit-' + item.id,
      to: orderPath('wholesale', item.id) + '#thanh-toan',
      title: item.title,
      meta: `${item.code} · Đơn sỉ${item.amountVnd ? ' · ' + vnd(item.amountVnd) : ''}`,
      status: 'awaiting_deposit',
      statusLabel: item.payUpfront ? 'Chờ trả đủ' : 'Chờ đặt cọc',
      action: item.payUpfront ? 'Thanh toán' : 'Đặt cọc',
      deadlineLabel: item.payUpfront ? 'Hạn thanh toán' : 'Hạn đặt cọc',
      ...timed(item.dueAt),
    })),
    ...data.wholesaleDeliveries.map((item) => ({
      key: 'wholesale-' + (item.allocationId ?? item.id),
      to: orderPath('wholesale', item.id) + (item.allocationId ? '#phan-' + item.allocationId : ''),
      title: item.farmName
        ? [
            'Kiểm nhận',
            item.unitTotals
              ?.map((i) => `${i.quantity.toLocaleString('vi-VN')} ${unitName[i.unit] ?? i.unit}`)
              .join(' · '),
            'của ' + item.farmName,
          ]
            .filter(Boolean)
            .join(' ')
        : item.title,
      meta: `${item.code} · Đơn sỉ`,
      status: 'delivered',
      statusLabel: 'Chờ kiểm nhận',
      action: 'Kiểm nhận',
      deadlineLabel: 'Hạn kiểm nhận',
      ...timed(item.dueAt),
    })),
    ...data.retailDeliveries.map((item) => ({
      key: 'retail-' + item.id,
      to: orderPath('retail', item.id),
      title: item.farmName,
      meta: `${item.code} · Đơn mua lẻ`,
      status: 'delivered',
      statusLabel: 'Chờ kiểm nhận',
      action: 'Kiểm nhận',
      deadlineLabel: 'Hạn kiểm nhận',
      ...timed(item.dueAt),
    })),
  ];
  const at = (item: BuyerTodo) => (item.deadline ? Date.parse(item.deadline) : Infinity);
  const rank = (item: BuyerTodo) => {
    const due = at(item);
    if (Number.isFinite(due) && due <= now) return 0;
    if (due - now <= 24 * 60 * 60_000) return 1;
    if (item.status === 'late' || item.status === 'pending_payment') return 2;
    if (Number.isFinite(due)) return 3;
    return 4;
  };
  return items.sort((a, b) => rank(a) - rank(b) || at(a) - at(b) || a.key.localeCompare(b.key));
}

export interface BuyerOverviewPlan {
  /** Ngữ cảnh ưu tiên đầu trang: khách mới, đang có việc, chỉ có vé sắp tới, hoặc đang rảnh. */
  mode: 'fresh' | 'tasks' | 'tour' | 'idle';
  todo: BuyerTodo[];
  /** Việc cần xử lý gần hạn nhất, đưa lên khối ưu tiên đầu trang (không lặp lại trong danh sách bên dưới). */
  lead: BuyerTodo | null;
  /** Các việc còn lại sau `lead`. */
  rest: BuyerTodo[];
  /** Tổng số việc thực tế của khách (đồng bộ `counts.action` và `turnTotal`). */
  totalActionCount: number;
  /** Lối tạo báo giá nhường vị trí đầu cho việc cần xử lý hoặc vé sắp tới. */
  createPrimary: boolean;
}

/** Tách việc đầu tiên ra khỏi danh sách và xác định bố cục ưu tiên cho tổng quan khách mua. */
export function buyerOverviewPlan(
  data: BuyerDashboardData,
  extra?: BuyerSidebarCounts,
  now = Date.now(),
): BuyerOverviewPlan {
  const todo = buildBuyerTodo(data, extra, now);
  const extraRfqTurn = Math.max(
    0,
    (extra?.turnTotal ?? 0) - (data.counts.rfqs ?? data.rfqs.length),
  );
  const totalActionCount = Math.max(todo.length, data.counts.action + extraRfqTurn);
  const fresh =
    !data.recentOrders.length &&
    !data.upcomingTours.length &&
    !data.inTransit.length &&
    !data.latestWholesale &&
    !data.receipts?.length &&
    !todo.length;
  if (fresh) {
    return { mode: 'fresh', todo, lead: null, rest: [], totalActionCount: 0, createPrimary: true };
  }
  if (todo.length > 0) {
    return {
      mode: 'tasks',
      todo,
      lead: todo[0]!,
      rest: todo.slice(1),
      totalActionCount,
      createPrimary: false,
    };
  }
  if (data.upcomingTours.length > 0) {
    return {
      mode: 'tour',
      todo,
      lead: null,
      rest: [],
      totalActionCount: 0,
      createPrimary: false,
    };
  }
  return { mode: 'idle', todo, lead: null, rest: [], totalActionCount: 0, createPrimary: true };
}

/**
 * Thẻ tổng quan khách mua, đồng bộ với huy hiệu thanh bên (`turnTotal`, `lateTotal`).
 * Chỉ hiện "Tổng đã chi" khi khác số chi tiêu trong tháng để không lặp cùng một con số hai lần.
 */
export function buildBuyerDashboardTiles(
  data: BuyerDashboardData,
  extra?: BuyerSidebarCounts,
): OverviewTile[] {
  const { counts } = data;
  const extraRfqTurn = Math.max(
    0,
    (extra?.turnTotal ?? 0) - (data.counts.rfqs ?? data.rfqs.length),
  );
  const actionCount = counts.action + extraRfqTurn;
  const lateTotal = extra?.lateTotal ?? 0;
  const tiles: OverviewTile[] = [
    {
      label: 'Cần bạn xử lý',
      count: actionCount,
      to: actionCount ? '#viec-can-lam' : undefined,
      icon: 'clipboardCheck',
      tone: 'accent',
    },
    ...(lateTotal > 0
      ? [
          {
            label: 'Đơn sỉ trễ hạn',
            count: lateTotal,
            to: '/don-hang?tre-han=1',
            icon: 'clock' as const,
            tone: 'danger' as const,
          },
        ]
      : []),
    {
      label: 'Đang giao',
      count: counts.inTransit,
      to: counts.inTransit ? '#dang-giao' : undefined,
      icon: 'truck',
    },
    { label: 'Vé sắp tới', count: counts.tours, to: '/ve-tham-quan', icon: 'ticket' },
    {
      label: 'Chi tiêu tháng này',
      count: null,
      value: vnd(data.spendMonthVnd),
      hint: data.spendVnd !== data.spendMonthVnd ? `Tổng đã chi ${vnd(data.spendVnd)}` : undefined,
      icon: 'wallet',
    },
  ];
  return tiles;
}
