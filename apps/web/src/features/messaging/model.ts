import { fold } from '../../lib/text';
import type { User } from '../auth/api';
import { formatNotificationDayLabel, vnCalendarDay } from '../notifications/grouping';
import type { Message, Thread } from './api';

export type MessageParty = 'self' | 'buyer' | 'farm' | 'mediator';

const MEDIATOR_ROLES = new Set(['admin', 'super_admin', 'coordinator', 'moderator']);

const MEDIATOR_ROLE_LABEL: Record<string, string> = {
  coordinator: 'Điều phối',
  moderator: 'Kiểm duyệt',
  admin: 'Ban quản lý',
  super_admin: 'Quản trị',
};

const ORDER_ADMIN_ACCESS = new Set(['admin', 'super_admin', 'coordinator', 'finance_admin']);

const vnTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Giờ:phút theo múi giờ Việt Nam (Asia/Ho_Chi_Minh), ví dụ "08:15". */
export function formatVnTime(iso: string): string {
  return vnTimeFormatter.format(new Date(iso));
}

/** Thời gian gọn cho danh sách hội thoại bên trái: HH:mm hôm nay, Hôm qua, hoặc dd/MM. */
export function formatThreadListTime(iso: string, now: Date = new Date()): string {
  const dayKey = vnCalendarDay(iso);
  const todayKey = vnCalendarDay(now);
  if (dayKey === todayKey) return formatVnTime(iso);
  const yesterdayKey = vnCalendarDay(new Date(now.getTime() - 86_400_000));
  if (dayKey === yesterdayKey) return 'Hôm qua';
  const [, month, day] = dayKey.split('-');
  return `${day}/${month}`;
}

/** Nhãn loại hội thoại rõ ngữ cảnh (phân biệt đơn sỉ và đơn lẻ khi có dữ liệu). */
export function contextLabelOf(thread: Pick<Thread, 'contextType' | 'retailOrder'>): string {
  switch (thread.contextType) {
    case 'farm_inquiry':
      return 'Hỏi nhà vườn';
    case 'rfq_thread':
      return 'Yêu cầu báo giá';
    case 'order_thread':
      if (thread.retailOrder === true) return 'Đơn lẻ';
      if (thread.retailOrder === false) return 'Đơn sỉ';
      return 'Đơn hàng';
    case 'dispute_thread':
      return 'Khiếu nại';
  }
}

/** Mã ngắn để phân biệt nhiều đơn hoặc khiếu nại giữa cùng cặp khách và nhà vườn. */
export function shortContextCode(
  thread: Pick<Thread, 'contextType' | 'contextId' | 'contextCode'>,
): string | null {
  if (thread.contextCode?.trim()) {
    const code = thread.contextCode.trim();
    if (code.startsWith('BL-') && code.length > 10) return `BL-${code.slice(-4)}`;
    return code;
  }
  return null;
}

/** Lấy tối đa 2 chữ cái đầu ổn định từ tên người hoặc tên vườn (bỏ hậu tố vai trò sau dấu "·"). */
export function initialsOf(rawName: string): string {
  const base = (rawName.split('·')[0] ?? rawName).trim();
  const words = base.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const first = words[words.length - 2]![0] ?? '';
    const last = words[words.length - 1]![0] ?? '';
    return `${first}${last}`.toLocaleUpperCase('vi-VN');
  }
  if (words.length === 1) {
    return words[0]!.slice(0, 2).toLocaleUpperCase('vi-VN');
  }
  return 'VB';
}

/** Tông màu avatar ổn định theo khóa danh tính (tài khoản / nhà vườn). */
export function avatarToneOf(seed: string): 'lilac' | 'leaf' | 'peach' {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const tones = ['lilac', 'leaf', 'peach'] as const;
  return tones[hash % tones.length]!;
}

/** Dùng cùng danh tính trong danh sách, phần xem trước và đầu hội thoại. */
export function threadIdentityOf(thread: Thread, user: Pick<User, 'id' | 'role'>) {
  const board = user.role !== 'member';
  const asBuyer = !board && user.id === thread.buyerId;
  const name = asBuyer ? thread.farmName : thread.buyerName;
  const other = asBuyer ? thread.buyerName : thread.farmName;
  const subject = thread.contextTitle?.trim();
  const parties = `${thread.buyerName} · ${thread.farmName}`;
  const title = subject || name;
  // Đơn lẻ có thể không có tiêu đề. Khi đó BQL vẫn thấy hai bên, mỗi tên một dòng.
  const subtitle = subject ? parties : board ? thread.farmName : null;
  return {
    name,
    other,
    tone: avatarToneOf(asBuyer ? (thread.artisanId ?? thread.id) : thread.buyerId),
    title,
    subtitle: subtitle === title ? null : subtitle,
    context:
      thread.contextType === 'farm_inquiry' && !asBuyer ? 'Khách hỏi' : contextLabelOf(thread),
  };
}

/** Xác định vai trò phát biểu của từng tin để tách rõ 3 bên (khách, nhà vườn, điều phối) và tin của mình. */
export function partyOf(
  message: Pick<Message, 'senderId' | 'senderRole'>,
  thread: Pick<Thread, 'buyerId'>,
  currentUserId: string,
): MessageParty {
  if (message.senderId === currentUserId) return 'self';
  if (message.senderRole && MEDIATOR_ROLES.has(message.senderRole)) return 'mediator';
  if (message.senderId === thread.buyerId) return 'buyer';
  return 'farm';
}

export interface SenderIdentity {
  party: MessageParty;
  displayName: string;
  roleLabel: string;
  initials: string;
}

/** Trả về tên sạch, nhãn vai trò không lặp hậu tố và chữ cái đầu ổn định cho người gửi. */
export function senderIdentityOf(
  message: Pick<Message, 'senderId' | 'senderRole' | 'senderName'>,
  thread: Pick<Thread, 'buyerId' | 'farmName'>,
  currentUserId: string,
): SenderIdentity {
  const party = partyOf(message, thread, currentUserId);
  const [rawName, rawSuffix] = message.senderName.split('·').map((part) => part.trim());
  const displayName = rawName || message.senderName;
  const initials = initialsOf(displayName);

  if (party === 'self') {
    const roleLabel =
      message.senderRole && MEDIATOR_ROLES.has(message.senderRole)
        ? (MEDIATOR_ROLE_LABEL[message.senderRole] ?? rawSuffix ?? 'Ban quản lý')
        : 'Bạn';
    return { party, displayName, roleLabel, initials };
  }
  if (party === 'mediator') {
    const roleLabel =
      (message.senderRole && MEDIATOR_ROLE_LABEL[message.senderRole]) || rawSuffix || 'Ban quản lý';
    return { party, displayName, roleLabel, initials };
  }
  if (party === 'buyer') {
    return { party, displayName, roleLabel: 'Khách mua', initials };
  }
  return { party, displayName, roleLabel: thread.farmName, initials };
}

/** Kiểm tra hội thoại có khớp từ khóa không dấu trên cả tên khách, tên vườn, loại việc, mã và tiêu đề. */
export const disputeLabels = {
  awaiting_vendor_response: 'Chờ vườn phản hồi',
  under_mediation: 'Chờ điều phối',
  resolved: 'Chờ quyết toán',
  closed: 'Đã xử lý',
};

export function threadMatchesFilter(thread: Thread, filter: string, mode = 'all'): boolean {
  if (mode === 'chua-doc' && !thread.unread) return false;
  if (
    mode === 'tranh-chap' &&
    (thread.contextType !== 'dispute_thread' ||
      !thread.disputeStatus ||
      thread.disputeStatus === 'closed')
  )
    return false;
  const needle = fold(filter);
  if (!needle) return true;
  const shortCode = shortContextCode(thread) ?? '';
  const haystack = fold(
    [
      thread.buyerName,
      thread.farmName,
      contextLabelOf(thread),
      thread.contextType === 'farm_inquiry' ? 'Khách hỏi' : '',
      thread.contextCode ?? '',
      shortCode,
      thread.contextTitle ?? '',
      thread.disputeStatus ? disputeLabels[thread.disputeStatus] : '',
      thread.lastMessage ?? '',
    ].join(' '),
  );
  return haystack.includes(needle);
}

/** Trả về liên kết mở hồ sơ gốc ở tiêu đề hội thoại CHỈ khi người dùng hiện tại đủ quyền truy cập. */
export function threadSourceLink(
  thread: Thread,
  user: Pick<User, 'id' | 'role' | 'farm'>,
): { to: string; label: string } | null {
  const isBuyer = user.id === thread.buyerId;
  const isActiveFarm = user.farm?.status === 'active' && user.farm.id === thread.artisanId;
  const isOrderAdmin = ORDER_ADMIN_ACCESS.has(user.role);

  switch (thread.contextType) {
    case 'farm_inquiry':
      return thread.farmSlug ? { to: `/nha-vuon/${thread.farmSlug}`, label: 'Xem nhà vườn' } : null;
    case 'rfq_thread':
      if (isBuyer) return { to: `/yeu-cau-bao-gia/${thread.contextId}`, label: 'Xem yêu cầu' };
      if (isActiveFarm) {
        return { to: `/quan-ly/yeu-cau-nhan-duoc/${thread.contextId}`, label: 'Xem yêu cầu' };
      }
      return null;
    case 'order_thread':
      if (thread.retailOrder === true) {
        if (isBuyer) return { to: `/don-mua/${thread.contextId}`, label: 'Xem đơn hàng' };
        if (isActiveFarm) {
          return { to: `/quan-ly/don-ban-le/${thread.contextId}`, label: 'Xem đơn hàng' };
        }
        if (isOrderAdmin)
          return {
            to:
              '/quan-tri/don-ban-le' +
              (thread.contextCode ? '?tim=' + encodeURIComponent(thread.contextCode) : ''),
            label: 'Xem đơn lẻ',
          };
        return null;
      }
      if (thread.retailOrder === false) {
        if (isBuyer) return { to: `/don-hang/${thread.contextId}`, label: 'Xem đơn hàng' };
        if (isActiveFarm) {
          return { to: `/quan-ly/phan-viec/${thread.contextId}`, label: 'Xem phần việc' };
        }
        if (isOrderAdmin) {
          return { to: `/quan-tri/don-hang/${thread.contextId}`, label: 'Xem đơn hàng' };
        }
        return null;
      }
      return null;
    case 'dispute_thread':
      if (thread.retailDispute === true) {
        if (isActiveFarm && !isBuyer)
          return { to: `/quan-ly/khieu-nai/ban-le/${thread.contextId}`, label: 'Xem hồ sơ' };
        if (isBuyer || isActiveFarm || isOrderAdmin) {
          return { to: `/khieu-nai/ban-le/${thread.contextId}`, label: 'Xem hồ sơ' };
        }
        return null;
      }
      if (thread.retailDispute === false) {
        if (isBuyer) return { to: `/khieu-nai/${thread.contextId}`, label: 'Xem hồ sơ' };
        if (isActiveFarm && user.farm?.isOwner) {
          return { to: `/quan-ly/khieu-nai/${thread.contextId}`, label: 'Xem hồ sơ' };
        }
        if (isOrderAdmin) {
          return { to: `/quan-tri/phan-anh/${thread.contextId}`, label: 'Xem hồ sơ' };
        }
        return null;
      }
      return null;
  }
}

export interface MessageRun {
  key: string;
  senderId: string;
  identity: SenderIdentity;
  messages: Message[];
  /** Giờ Việt Nam của tin cuối trong nhóm (ví dụ "08:22"). */
  lastTime: string;
  lastCreatedAt: string;
}

export interface MessageDaySection {
  dayKey: string;
  dayLabel: string;
  runs: MessageRun[];
}

const RUN_GAP_MS = 30 * 60_000;

/** Gom tin nhắn theo ngày Việt Nam (một tiêu đề mỗi ngày) và gom tin liên tiếp của cùng người gửi. */
export function groupMessagesByDayAndSender(
  messages: readonly Message[],
  thread: Pick<Thread, 'buyerId' | 'farmName'>,
  currentUserId: string,
  now: Date = new Date(),
): MessageDaySection[] {
  const sections: MessageDaySection[] = [];
  const sectionMap = new Map<string, MessageDaySection>();

  for (const message of messages) {
    const dayKey = vnCalendarDay(message.createdAt);
    let section = sectionMap.get(dayKey);
    if (!section) {
      section = {
        dayKey,
        dayLabel: formatNotificationDayLabel(dayKey, now),
        runs: [],
      };
      sectionMap.set(dayKey, section);
      sections.push(section);
    }

    const identity = senderIdentityOf(message, thread, currentUserId);
    const previousRun = section.runs.at(-1);
    const previousMsg = previousRun?.messages.at(-1);
    const withinGap =
      previousMsg !== undefined &&
      Math.abs(Date.parse(message.createdAt) - Date.parse(previousMsg.createdAt)) <= RUN_GAP_MS;

    if (
      previousRun &&
      previousRun.senderId === message.senderId &&
      previousRun.identity.party === identity.party &&
      withinGap
    ) {
      previousRun.messages.push(message);
      previousRun.lastCreatedAt = message.createdAt;
      previousRun.lastTime = formatVnTime(message.createdAt);
    } else {
      section.runs.push({
        key: message.id,
        senderId: message.senderId,
        identity,
        messages: [message],
        lastCreatedAt: message.createdAt,
        lastTime: formatVnTime(message.createdAt),
      });
    }
  }

  return sections;
}

export interface EmptyInboxGuide {
  title: string;
  description: string;
  to: string;
  label: string;
}

/** Hướng dẫn trạng thái rỗng theo đúng vai trò và tình trạng hồ sơ nhà vườn (tránh dẫn vào ngõ cụt). */
export function emptyInboxGuide(user: Pick<User, 'role' | 'farm'>): EmptyInboxGuide {
  if (user.role === 'member') {
    if (user.farm) {
      if (user.farm.status === 'active') {
        return {
          title: 'Chưa có hội thoại',
          description: 'Trao đổi với khách mua về sản phẩm, báo giá và đơn hàng sẽ hiện tại đây.',
          to: '/quan-ly/yeu-cau-nhan-duoc',
          label: 'Xem yêu cầu nhận được',
        };
      }
      if (user.farm.isOwner) {
        const statusDesc =
          user.farm.status === 'pending'
            ? 'Hồ sơ nhà vườn đang chờ duyệt. Sau khi được duyệt, hội thoại với khách và đơn hàng sẽ hiện tại đây.'
            : user.farm.status === 'rejected'
              ? 'Hồ sơ nhà vườn cần bổ sung thông tin trước khi nhận yêu cầu và trao đổi với khách.'
              : 'Nhà vườn đang tạm ngưng hoạt động. Xem tình trạng hồ sơ để biết hướng dẫn tiếp theo.';
        return {
          title: 'Chưa có hội thoại',
          description: statusDesc,
          to: '/quan-ly/ho-so',
          label: 'Xem tình trạng hồ sơ',
        };
      }
      return {
        title: 'Chưa có hội thoại',
        description:
          'Nhà vườn bạn tham gia hiện chưa mở giao dịch. Bạn vẫn có thể xem các nhà vườn khác hoặc quay về trang chủ.',
        to: '/nha-vuon',
        label: 'Tìm nhà vườn',
      };
    }
    return {
      title: 'Chưa có hội thoại',
      description: 'Hội thoại gắn với nhà vườn hoặc giao dịch sẽ xuất hiện ở đây.',
      to: '/nha-vuon',
      label: 'Tìm nhà vườn',
    };
  }

  if (user.role === 'moderator') {
    return {
      title: 'Chưa có hội thoại',
      description: 'Các luồng trao đổi liên quan đến đơn hàng và khiếu nại sẽ hiện ở đây.',
      to: '/quan-tri/duyet-nha-vuon',
      label: 'Xem hồ sơ nhà vườn',
    };
  }

  return {
    title: 'Chưa có hội thoại',
    description: 'Mở một khiếu nại hoặc đơn hàng để bắt đầu trao đổi với các bên.',
    to: '/quan-tri/phan-anh',
    label: 'Xem khiếu nại',
  };
}
