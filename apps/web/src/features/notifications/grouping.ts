import type { IconName } from '../../components/icons';
import type { Role } from '../auth/api';

export interface DayGroup<T> {
  key: string;
  label: string;
  items: T[];
}

export interface NotificationRecordEntry<T> {
  key: string;
  recordKey: string | null;
  primary: T;
  related: T[];
  hasUnread: boolean;
}

export interface NotificationDaySection<T> {
  key: string;
  label: string;
  entries: NotificationRecordEntry<T>[];
}

export type NotificationCategory =
  'orders' | 'quotes' | 'payments' | 'messages' | 'disputes' | 'other';

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  orders: 'Đơn hàng',
  quotes: 'Báo giá',
  payments: 'Thanh toán',
  messages: 'Tin nhắn',
  disputes: 'Khiếu nại',
  other: 'Khác',
};

const NOTIFICATION_ICONS: Readonly<Record<string, IconName>> = {
  request: 'fileText',
  bid: 'fileText',
  plan: 'split',
  order: 'package',
  allocation: 'clipboardCheck',
  reallocation: 'split',
  retail_order: 'shoppingBag',
  tour: 'ticket',
  payment: 'banknote',
  payout: 'wallet',
  refund: 'banknote',
  shipment: 'truck',
  manifest: 'truck',
  dispute: 'flag',
  retail_dispute: 'flag',
  complaint: 'flag',
  message: 'message',
  artisan: 'greenhouse',
  review: 'star',
};

const vnTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Phân loại thông báo theo tiền tố `type` để lọc và tô màu biểu tượng. */
export function notificationCategory(type?: string): NotificationCategory {
  const prefix = type?.split('.')[0] ?? '';
  if (
    ['order', 'allocation', 'reallocation', 'retail_order', 'shipment', 'manifest'].includes(prefix)
  ) {
    return 'orders';
  }
  if (['request', 'bid', 'plan'].includes(prefix)) {
    return 'quotes';
  }
  if (['payment', 'payout', 'refund'].includes(prefix)) {
    return 'payments';
  }
  if (prefix === 'message') {
    return 'messages';
  }
  if (['dispute', 'retail_dispute', 'complaint'].includes(prefix)) {
    return 'disputes';
  }
  return 'other';
}

export function notificationIconName(type?: string): IconName {
  const prefix = type?.split('.')[0] ?? '';
  return NOTIFICATION_ICONS[prefix] ?? 'bell';
}

/** Đổi thời điểm ISO sang chuỗi ngày YYYY-MM-DD theo múi giờ Asia/Ho_Chi_Minh (UTC+7). */
export function vnCalendarDay(input: Date | string): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Nhãn nhóm ngày cho danh sách thông báo: Hôm nay / Hôm qua / dd/MM. */
export function formatNotificationDayLabel(dayKey: string, now: Date = new Date()): string {
  const todayKey = vnCalendarDay(now);
  if (dayKey === todayKey) return 'Hôm nay';
  const yesterdayKey = vnCalendarDay(new Date(now.getTime() - 86_400_000));
  if (dayKey === yesterdayKey) return 'Hôm qua';
  const [, month, day] = dayKey.split('-');
  return `${day}/${month}`;
}

/** Thời gian tương đối ngắn gọn bằng tiếng Việt ("Vừa xong", "5 phút trước", "2 giờ trước", "Hôm qua", "3 ngày trước", hoặc dd/MM). */
export function formatRelativeTime(input: Date | string, now: Date = new Date()): string {
  const target = typeof input === 'string' ? new Date(input) : input;
  const diffMs = now.getTime() - target.getTime();
  if (diffMs < 60_000) return 'Vừa xong';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins} phút trước`;
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 24 && vnCalendarDay(target) === vnCalendarDay(now)) {
    return `${hours} giờ trước`;
  }
  const dayKey = vnCalendarDay(target);
  const yesterdayKey = vnCalendarDay(new Date(now.getTime() - 86_400_000));
  if (dayKey === yesterdayKey) return 'Hôm qua';
  const days = Math.floor(diffMs / 86_400_000);
  if (days >= 2 && days < 7) return `${days} ngày trước`;
  const [, month, day] = dayKey.split('-');
  return `${day}/${month}`;
}

/** Thời gian thống nhất cho cả chuông và trang thông báo: phút trước, HH:mm hôm nay, Hôm qua · HH:mm, hoặc dd/MM · HH:mm. */
export function formatNotificationTime(input: Date | string, now: Date = new Date()): string {
  const target = typeof input === 'string' ? new Date(input) : input;
  const diffMs = now.getTime() - target.getTime();
  if (diffMs >= 0 && diffMs < 60_000) return 'Vừa xong';
  if (diffMs >= 0 && diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)} phút trước`;
  }
  const hhmm = vnTimeFormatter.format(target);
  const dayKey = vnCalendarDay(target);
  const todayKey = vnCalendarDay(now);
  if (dayKey === todayKey) return `${hhmm} hôm nay`;
  const yesterdayKey = vnCalendarDay(new Date(now.getTime() - 86_400_000));
  if (dayKey === yesterdayKey) return `Hôm qua · ${hhmm}`;
  const [, month, day] = dayKey.split('-');
  return `${day}/${month} · ${hhmm}`;
}

/** Nhóm thông báo theo ngày tạo ở Việt Nam, giữ nguyên thứ tự nhận từ API. */
export function groupNotificationsByDay<T extends { createdAt: string }>(
  items: readonly T[],
  now: Date = new Date(),
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  const byKey = new Map<string, DayGroup<T>>();
  for (const item of items) {
    const key = vnCalendarDay(item.createdAt);
    let group = byKey.get(key);
    if (!group) {
      group = { key, label: formatNotificationDayLabel(key, now), items: [] };
      byKey.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

const MEMBER_REVIEW_TYPES = new Set([
  'request.received',
  'request.bid_extended_stale',
  'bid.submitted',
  'bid.revision_requested',
  'plan.sent',
  'allocation.inspection',
  'retail_order.delivered',
  'retail_order.delivery_failed',
  'reallocation.proposed',
  'reallocation.needs_buyer',
  'reallocation.receiver',
  'reallocation.source',
  'payment.receipt_rejected',
  'refund.account_requested',
  'dispute.opened',
  'dispute.reopened',
  'retail_dispute.opened',
  'retail_dispute.contested',
  'tour.reported',
]);

const MODERATOR_REVIEW_TYPES = new Set([
  'artisan.submitted',
  'artisan.resubmitted',
  'artisan.change_requested',
  'review.created',
  'tour.reported',
  'complaint.created',
]);

const COORDINATOR_REVIEW_TYPES = new Set([
  'request.coordination',
  'reallocation.declined',
  'reallocation.expired',
  'dispute.mediation',
  'dispute.opened',
  'dispute.reopened',
  'retail_dispute.opened',
  'retail_dispute.contested',
  'complaint.created',
  'tour.reported',
]);

const FINANCE_REVIEW_TYPES = new Set([
  'payment.review',
  'payment.refund_pending',
  'payment.retail_refund_pending',
  'payment.tour_refund_pending',
  'payout.requested',
  'payout.approved',
  'dispute.mediation',
  'dispute.verdict',
  'retail_dispute.verdict',
]);

const SHIPPER_REVIEW_TYPES = new Set([
  'manifest.assigned',
  'allocation.started',
  'shipment.cancelled',
]);

const ADMIN_REVIEW_TYPES = new Set([
  ...MODERATOR_REVIEW_TYPES,
  ...COORDINATOR_REVIEW_TYPES,
  ...FINANCE_REVIEW_TYPES,
]);

/** Tập loại sự kiện thuộc tab "Cần xem" theo vai trò (khớp backend, không suy diễn từ mọi tin chưa đọc). */
export function reviewTypesForRole(role?: Role): ReadonlySet<string> {
  switch (role) {
    case 'moderator':
      return MODERATOR_REVIEW_TYPES;
    case 'coordinator':
      return COORDINATOR_REVIEW_TYPES;
    case 'finance_admin':
      return FINANCE_REVIEW_TYPES;
    case 'shipper':
      return SHIPPER_REVIEW_TYPES;
    case 'admin':
    case 'super_admin':
      return ADMIN_REVIEW_TYPES;
    case 'member':
    default:
      return MEMBER_REVIEW_TYPES;
  }
}

export function isReviewNotification(item: { read: boolean; type?: string }, role?: Role): boolean {
  return !item.read && Boolean(item.type && reviewTypesForRole(role).has(item.type));
}

export function reviewScopeDescription(role?: Role): string {
  const note = 'Đánh dấu đã đọc chỉ ẩn khỏi mục này; mở hồ sơ để xem trạng thái xử lý.';
  switch (role) {
    case 'moderator':
      return `Hồ sơ nhà vườn, đề nghị sửa, đánh giá và phản ánh chưa đọc. ${note}`;
    case 'coordinator':
      return `Yêu cầu điều phối, khiếu nại và phản ánh chưa đọc. ${note}`;
    case 'finance_admin':
      return `Khoản duyệt thanh toán, hoàn tiền, giải ngân và quyết toán khiếu nại chưa đọc. ${note}`;
    case 'shipper':
      return `Bảng kê xe lạnh và chuyến giao chưa đọc được phân công. ${note}`;
    case 'admin':
    case 'super_admin':
      return `Hồ sơ nhà vườn, điều phối, duyệt tiền và khiếu nại chưa đọc. ${note}`;
    case 'member':
    default:
      return `Yêu cầu, chào giá, kiểm nhận giao hàng và khiếu nại chưa đọc. ${note}`;
  }
}

/** Khóa chuẩn hóa cho một hồ sơ/đơn từ đường dẫn nội bộ (bỏ query và hash). */
export function recordKeyOf(link: string | null | undefined): string | null {
  if (!link) return null;
  const clean = link.split(/[?#]/)[0] ?? '';
  if (/\/[\da-f-]{32,36}$/i.test(clean)) return clean;
  if (/^\/ve-tham-quan\/[A-Z0-9-]+$/i.test(clean)) return clean;
  return null;
}

/** Gom các thông báo cùng hồ sơ trong cùng một danh sách phẳng (dùng cho bảng chuông). */
export function collapseByRecord<
  T extends { id: string; link: string | null; read: boolean; type?: string },
>(items: readonly T[]): NotificationRecordEntry<T>[] {
  const entries: NotificationRecordEntry<T>[] = [];
  const byRecord = new Map<string, NotificationRecordEntry<T>>();
  for (const item of items) {
    const rKey = recordKeyOf(item.link);
    if (rKey) {
      const existing = byRecord.get(rKey);
      if (existing) {
        // Một lần giao có thể sinh hai tin cùng thời điểm. Tổng đơn chứa cả số cành thiếu.
        if (existing.primary.type === 'allocation.delivered' && item.type === 'order.delivered') {
          existing.related.unshift(existing.primary);
          existing.primary = item;
        } else {
          existing.related.push(item);
        }
        if (!item.read) existing.hasUnread = true;
        continue;
      }
      const created: NotificationRecordEntry<T> = {
        key: `${rKey}:${item.id}`,
        recordKey: rKey,
        primary: item,
        related: [],
        hasUnread: !item.read,
      };
      byRecord.set(rKey, created);
      entries.push(created);
    } else {
      entries.push({
        key: item.id,
        recordKey: null,
        primary: item,
        related: [],
        hasUnread: !item.read,
      });
    }
  }
  return entries;
}

/** Danh sách ID chưa đọc (tin chính + các tin liên quan cùng hồ sơ) để đánh dấu đã đọc trọn nhóm. */
export function entryUnreadIds<T extends { id: string; read: boolean }>(
  entry: NotificationRecordEntry<T>,
): string[] {
  return [entry.primary, ...entry.related].filter((item) => !item.read).map((item) => item.id);
}

/** Chuẩn hóa payload gửi `POST /api/notifications/read`: trả `null` nếu không còn tin chưa đọc. */
export function markReadTarget(unreadIds: readonly string[]): string | string[] | null {
  if (unreadIds.length === 0) return null;
  return unreadIds.length === 1 ? unreadIds[0]! : [...unreadIds];
}

/**
 * Nhóm thông báo theo ngày Việt Nam MỘT LẦN (không bao giờ lặp tiêu đề Hôm nay / Hôm qua),
 * rồi gom cập nhật cùng một hồ sơ/đơn bên trong mỗi ngày.
 */
export function groupNotificationsByDayAndRecord<
  T extends { id: string; createdAt: string; link: string | null; read: boolean },
>(items: readonly T[], now: Date = new Date()): NotificationDaySection<T>[] {
  return groupNotificationsByDay(items, now).map((dayGroup) => ({
    key: dayGroup.key,
    label: dayGroup.label,
    entries: collapseByRecord(dayGroup.items),
  }));
}

/** Lọc tin cần xem theo vai trò, nhóm một lần theo ngày Việt Nam và gom cập nhật cùng hồ sơ. */
export function reviewGroups<
  T extends {
    id: string;
    createdAt: string;
    type?: string;
    link: string | null;
    title: string;
    read: boolean;
  },
>(items: readonly T[], role?: Role, now: Date = new Date()): NotificationDaySection<T>[] {
  const matching = items.filter((item) => isReviewNotification(item, role));
  return groupNotificationsByDayAndRecord(matching, now);
}

function shortenRetailCode(code: string): string {
  return code.startsWith('BL-') && code.length > 10 ? `BL-${code.slice(-4)}` : code;
}

export type NotificationIconTone = NotificationCategory | 'transit';

export interface NotificationDisplay {
  /** Dòng đậm trên cùng: tên vườn / mã đơn / đối tượng đủ phân biệt trước khi mở. */
  subject: string;
  /** Dòng mô tả sự kiện ngắn gọn bên dưới (null nếu tiêu đề đã tự trọn vẹn). */
  detail: string | null;
  category: NotificationCategory;
  tone: NotificationIconTone;
  icon: IconName;
}

function cleanEventWithContext(title: string, subject: string): string | null {
  if (title === subject) return null;
  const codeAtEnd = /\s+(?:(?:từ|của|trong|về|cho)\s+)?(?:đơn|yêu cầu) (YC-[A-Z0-9-]+)$/iu.exec(
    title,
  );
  if (codeAtEnd && subject.endsWith(codeAtEnd[1]!)) {
    return title.slice(0, codeAtEnd.index).trim() || null;
  }
  const escaped = subject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Bỏ lặp hậu tố ": <Tên vườn>" khi dòng subject đã hiện đúng tên vườn đó.
  const suffixRe = new RegExp(`:\\s*["“]?${escaped}["”]?\\s*$`, 'i');
  if (suffixRe.test(title)) {
    const stripped = title.replace(suffixRe, '').trim();
    if (stripped) return stripped;
  }
  // Bỏ lặp mã đơn bán lẻ dài (BL-4819B204F919415A) khi subject đã có mã rút gọn "Đơn BL-415A".
  const retailPrefix = /^Đơn (BL-[A-Z0-9]{10,})\s+(.+)$/i.exec(title);
  if (retailPrefix && subject.includes(shortenRetailCode(retailPrefix[1]!))) {
    const rest = retailPrefix[2]!.trim();
    return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return title;
}

/** Chuẩn hóa cách hiển thị một dòng thông báo dùng chung giữa chuông và trang đầy đủ. */
export function describeNotification(item: {
  type?: string;
  title: string;
  body: string | null;
  link: string | null;
  contextLabel?: string | null;
}): NotificationDisplay {
  const category = notificationCategory(item.type);
  const icon = notificationIconName(item.type);
  const prefix = item.type?.split('.')[0] ?? '';
  const tone: NotificationIconTone =
    prefix === 'shipment' || prefix === 'manifest' ? 'transit' : category;
  const title = item.title.trim();
  const body = item.body?.trim() || null;

  // 1. Có ngữ cảnh giàu từ máy chủ (tên vườn · mã đơn/hồ sơ).
  if (item.contextLabel?.trim()) {
    const subject = item.contextLabel.trim();
    if (item.type === 'order.delivered' && body) {
      return { subject, detail: body, category, tone, icon };
    }
    const cleanedTitle = cleanEventWithContext(title, subject);
    const detail = cleanedTitle
      ? body && !cleanedTitle.includes(body)
        ? `${cleanedTitle} · ${body}`
        : cleanedTitle
      : body;
    return { subject, detail, category, tone, icon };
  }

  // 2. Bóc tách cấu trúc phổ biến có sẵn trong tiêu đề thật của hệ thống.
  const colonMatch =
    /^(Hồ sơ nhà vườn mới|Yêu cầu báo giá mới|Chào giá của bạn được chọn):\s*(.+)$/i.exec(title);
  if (colonMatch) {
    const label = colonMatch[1]!.trim();
    const entity = colonMatch[2]!.trim().replace(/^["“]|["”]$/g, '');
    return {
      subject: entity,
      detail: body ? `${label} · ${body}` : label,
      category,
      tone,
      icon,
    };
  }

  const retailMatch = /^Đơn (BL-[A-Z0-9]+)\s+(.+)$/i.exec(title);
  if (retailMatch) {
    const shortCode = shortenRetailCode(retailMatch[1]!);
    const rest = retailMatch[2]!.trim();
    const eventText = rest.charAt(0).toUpperCase() + rest.slice(1);
    return {
      subject: `Đơn ${shortCode}`,
      detail: body ? `${eventText} · ${body}` : eventText,
      category,
      tone,
      icon,
    };
  }

  const ticketMatch = /\b(TTV-[A-Z0-9-]+)\b/.exec(title);
  if (ticketMatch) {
    const code = ticketMatch[1]!;
    const cleaned = title
      .replace(`(${code})`, '')
      .replace(new RegExp(`,?\\s*vé\\s+${code}\\b`, 'i'), '')
      .replace(code, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/[,·\s]+$/, '')
      .trim();
    return {
      subject: `Vé ${code}`,
      detail: body ? `${cleaned} · ${body}` : cleaned || title,
      category,
      tone,
      icon,
    };
  }

  const ycMatch = /\b(YC-[A-Z0-9-]+)\b/.exec(title);
  if (ycMatch) {
    const code = ycMatch[1]!;
    return {
      subject: `Đơn ${code}`,
      detail: body ? `${title} · ${body}` : title,
      category,
      tone,
      icon,
    };
  }

  return {
    subject: title,
    detail: body,
    category,
    tone,
    icon,
  };
}
