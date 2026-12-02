import type { Media } from '../../lib/types';
import { date, dateTime } from '../../lib/format';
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

/** Việc đến lượt khách mua, xếp theo hạn gần nhất; việc không có hạn đứng cuối. */
export function buildBuyerTodo(data: BuyerDashboardData): BuyerTodo[] {
  const timed = (deadline: string | null) => ({
    deadline,
    deadlineText: deadline ? dateTime(deadline) : '',
  });
  const items: BuyerTodo[] = [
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

const vndText = (amount: string) => `${BigInt(amount).toLocaleString('vi-VN')} ₫`;

/** Bốn thẻ tổng quan; thẻ trỏ tới một nhóm đang ẩn thì không mang liên kết. */
export function buildBuyerDashboardTiles(data: BuyerDashboardData): OverviewTile[] {
  const { counts } = data;
  return [
    {
      label: 'Cần bạn xử lý',
      count: counts.action,
      to: counts.action ? '#viec-can-lam' : undefined,
      icon: 'clipboardCheck',
      tone: 'accent',
    },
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
      value: vndText(data.spendMonthVnd),
      hint: `Tổng đã chi ${vndText(data.spendVnd)}`,
      icon: 'wallet',
    },
  ];
}
