import { describe, expect, it } from 'vitest';
import type { NotificationPreferences } from '../notifications/api';
import {
  buildNotificationPrefGroups,
  buildNotificationPrefsPayload,
  partitionAccountSessions,
  showsFarmPayoutPreference,
} from './account-profile-model';

const basePrefs: NotificationPreferences = {
  emailOrders: true,
  emailDisputes: true,
  emailPayouts: true,
  emailMarketing: false,
  zaloOrders: false,
  zaloUrgent: true,
};

describe('account-profile-model · ACCT-01 tùy chọn thông báo theo vai trò', () => {
  it('ẩn nhóm giải ngân ví nhà vườn với khách mua chưa mở vườn và nhân viên vườn', () => {
    expect(showsFarmPayoutPreference({ farm: null })).toBe(false);
    expect(
      showsFarmPayoutPreference({
        farm: { id: 'f1', slug: 'vuon-a', name: 'Vườn A', status: 'active', isOwner: false },
      }),
    ).toBe(false);
    expect(
      showsFarmPayoutPreference({
        farm: { id: 'f1', slug: 'vuon-a', name: 'Vườn A', status: 'active', isOwner: true },
      }),
    ).toBe(true);

    const buyerGroups = buildNotificationPrefGroups({ farm: null });
    expect(buyerGroups.map((g) => g.id)).toEqual(['email', 'zalo']);
    expect(buyerGroups.flatMap((g) => g.items).some((item) => item.key === 'emailPayouts')).toBe(
      false,
    );

    const ownerGroups = buildNotificationPrefGroups({
      farm: { id: 'f1', slug: 'vuon-a', name: 'Vườn A', status: 'active', isOwner: true },
    });
    expect(ownerGroups.map((g) => g.id)).toEqual(['email', 'zalo', 'farm']);
    expect(ownerGroups.find((g) => g.id === 'farm')?.items.map((i) => i.key)).toEqual([
      'emailPayouts',
    ]);
  });

  it('giữ nguyên giá trị đã lưu của các mục ẩn khi khách mua lưu tùy chọn', () => {
    const buyerVisible = buildNotificationPrefGroups({ farm: null })
      .flatMap((group) => group.items)
      .map((item) => item.key);

    const payload = buildNotificationPrefsPayload(
      { ...basePrefs, emailPayouts: true },
      buyerVisible,
      new Set(['emailOrders', 'zaloUrgent']),
    );

    expect(payload).toEqual({
      emailOrders: true,
      emailDisputes: false,
      emailPayouts: true,
      emailMarketing: false,
      zaloOrders: false,
      zaloUrgent: true,
    });
  });

  it('cập nhật emailPayouts bình thường khi chủ vườn đổi lựa chọn', () => {
    const ownerVisible = buildNotificationPrefGroups({
      farm: { id: 'f1', slug: 'vuon-a', name: 'Vườn A', status: 'active', isOwner: true },
    })
      .flatMap((group) => group.items)
      .map((item) => item.key);

    const payload = buildNotificationPrefsPayload(
      { ...basePrefs, emailPayouts: true },
      ownerVisible,
      new Set(['emailOrders', 'emailDisputes', 'zaloUrgent']),
    );
    expect(payload.emailPayouts).toBe(false);
  });
});

describe('account-profile-model · ACCT-02 phân tách và sắp xếp phiên đăng nhập', () => {
  it('đưa phiên hiện tại lên trước và sắp phiên khác theo hoạt động gần nhất giảm dần', () => {
    const result = partitionAccountSessions([
      {
        id: 'old',
        createdAt: '2026-12-20T08:00:00Z',
        lastActiveAt: '2026-12-24T10:00:00Z',
        current: false,
      },
      {
        id: 'recent',
        createdAt: '2026-12-25T09:00:00Z',
        lastActiveAt: '2026-12-26T14:30:00Z',
        current: false,
      },
      {
        id: 'now',
        createdAt: '2026-12-26T14:37:00Z',
        lastActiveAt: '2026-12-26T14:37:00Z',
        current: true,
      },
    ]);

    expect(result.current?.id).toBe('now');
    expect(result.others.map((s) => s.id)).toEqual(['recent', 'old']);
  });
});
