import type { Media } from '../../lib/types';
import { date, dateTime, vnd } from '../../lib/format';
import type { OverviewTile } from './work-items';

interface Entry {
  id: string;
  code: string;
  title: string;
}

export interface BuyerDashboardData {
  rfqs: (Entry & { dueOn: string })[];
  deposits: (Entry & { dueAt: string | null })[];
  wholesaleDeliveries: (Entry & { dueAt: string | null })[];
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
  counts: { action: number; inTransit: number; tours: number };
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

/** Việc đến lượt khách mua, xếp theo hạn gần nhất; việc không có hạn đứng cuối. */
export function buildBuyerTodo(data: BuyerDashboardData, extra?: BuyerSidebarCounts): BuyerTodo[] {
  const timed = (deadline: string | null) => ({
    deadline,
    deadlineText: deadline ? dateTime(deadline) : '',
  });
  const extraRfqTurn = Math.max(0, (extra?.turnTotal ?? 0) - data.rfqs.length);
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
      deadlineLabel: 'Chào giá sớm nhất hết hạn',
      deadlineText: date(item.dueOn),
    })),
    ...data.deposits.map((item) => ({
      key: 'deposit-' + item.id,
      to: orderPath('wholesale', item.id),
      title: item.title,
      meta: `${item.code} · Đơn sỉ`,
      status: 'awaiting_deposit',
      statusLabel: 'Chờ đặt cọc',
      action: 'Đặt cọc',
      deadlineLabel: 'Hạn đặt cọc',
      ...timed(item.dueAt),
    })),
    ...data.wholesaleDeliveries.map((item) => ({
      key: 'wholesale-' + item.id,
      to: orderPath('wholesale', item.id),
      title: item.title,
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
  return items.sort((a, b) => at(a) - at(b) || a.key.localeCompare(b.key));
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
  const extraRfqTurn = Math.max(0, (extra?.turnTotal ?? 0) - data.rfqs.length);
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
