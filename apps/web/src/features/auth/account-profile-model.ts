import type { NotificationPreferences } from '../notifications/api';
import type { AccountSession, User } from './api';

export type NotificationPrefKey = keyof NotificationPreferences;

export const ALL_NOTIFICATION_PREF_KEYS: readonly NotificationPrefKey[] = [
  'emailOrders',
  'emailDisputes',
  'emailPayouts',
  'emailMarketing',
  'zaloOrders',
  'zaloUrgent',
];

export interface NotificationPrefItem {
  key: NotificationPrefKey;
  title: string;
  description: string;
}

export interface NotificationPrefGroup {
  id: 'email' | 'zalo' | 'farm';
  title: string;
  description: string;
  items: readonly NotificationPrefItem[];
}

/** Chỉ chủ nhà vườn mới nhận thông báo giải ngân ví nhà vườn (ACCT-01). */
export function showsFarmPayoutPreference(user: Pick<User, 'farm'> | null | undefined): boolean {
  return Boolean(user?.farm?.isOwner);
}

/**
 * Nhóm tùy chọn nhận thông báo theo kênh và phạm vi vai trò.
 * Thư bảo mật bắt buộc tách thành dòng khóa riêng, không nằm trong danh sách tắt/bật.
 */
export function buildNotificationPrefGroups(
  user: Pick<User, 'farm'> | null | undefined,
): NotificationPrefGroup[] {
  const groups: NotificationPrefGroup[] = [
    {
      id: 'email',
      title: 'Qua email',
      description: 'Cập nhật chi tiết theo từng giao dịch và hoạt động tại làng hoa.',
      items: [
        {
          key: 'emailOrders',
          title: 'Đơn hàng, báo giá và lịch tham quan',
          description: 'Xác nhận đơn, chào giá mới và thông tin vé trải nghiệm.',
        },
        {
          key: 'emailDisputes',
          title: 'Khiếu nại và hòa giải',
          description: 'Tiến độ phản hồi và kết quả xử lý tranh chấp.',
        },
        {
          key: 'emailMarketing',
          title: 'Bản tin mùa hoa và sự kiện làng nghề',
          description: 'Lịch mùa hoa Tây Tựu và thông báo cộng đồng.',
        },
      ],
    },
    {
      id: 'zalo',
      title: 'Qua Zalo / SMS',
      description: 'Tin nhắn ngắn khi có thay đổi cần theo dõi nhanh.',
      items: [
        {
          key: 'zaloOrders',
          title: 'Cập nhật đơn hàng',
          description: 'Thông báo xác nhận đơn và trạng thái giao hàng.',
        },
        {
          key: 'zaloUrgent',
          title: 'Thông báo khẩn',
          description: 'Lời mời báo giá, hạn giao hàng và khiếu nại cần phản hồi.',
        },
      ],
    },
  ];

  if (showsFarmPayoutPreference(user)) {
    groups.push({
      id: 'farm',
      title: 'Kênh nhà vườn',
      description: 'Dành cho chủ nhà vườn theo dõi dòng tiền ví và giải ngân.',
      items: [
        {
          key: 'emailPayouts',
          title: 'Email giải ngân ví nhà vườn',
          description: 'Thông báo khi yêu cầu rút tiền được duyệt hoặc đã chuyển khoản.',
        },
      ],
    });
  }

  return groups;
}

/**
 * Dựng payload lưu tùy chọn thông báo: giữ nguyên giá trị đã lưu ở máy chủ cho các mục không hiển thị
 * theo vai trò hiện tại để không làm mất cấu hình khi chuyển vai hoặc ẩn mục chưa phù hợp (ACCT-01).
 */
export function buildNotificationPrefsPayload(
  stored: NotificationPreferences,
  visibleKeys: readonly NotificationPrefKey[],
  checkedKeys: ReadonlySet<string>,
): NotificationPreferences {
  const visible = new Set<NotificationPrefKey>(visibleKeys);
  const next = { ...stored };
  for (const key of ALL_NOTIFICATION_PREF_KEYS) {
    if (visible.has(key)) {
      next[key] = checkedKeys.has(key);
    }
  }
  return next;
}

export interface PartitionedSessions {
  current: AccountSession | null;
  others: AccountSession[];
}

/**
 * Tách phiên hiện tại lên đầu và sắp các phiên khác theo thời điểm hoạt động gần nhất giảm dần (ACCT-02).
 */
export function partitionAccountSessions(sessions: readonly AccountSession[]): PartitionedSessions {
  const current = sessions.find((session) => session.current) ?? null;
  const others = sessions
    .filter((session) => !session.current)
    .sort((a, b) => Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt));
  return { current, others };
}
