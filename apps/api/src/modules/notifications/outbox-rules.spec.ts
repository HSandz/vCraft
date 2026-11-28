import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTIFICATION_PREFS,
  MAX_OUTBOX_ATTEMPTS,
  nextRetryDelayMs,
  resolveOutboxChannels,
} from './outbox-rules.js';

describe('notification outbox rules & exponential backoff', () => {
  it('tính thời gian chờ thử lại tăng theo lũy thừa bậc 2', () => {
    expect(MAX_OUTBOX_ATTEMPTS).toBe(5);
    expect(nextRetryDelayMs(1)).toBe(30_000);
    expect(nextRetryDelayMs(2)).toBe(60_000);
    expect(nextRetryDelayMs(3)).toBe(120_000);
    expect(nextRetryDelayMs(4)).toBe(240_000);
    expect(nextRetryDelayMs(5)).toBe(480_000);
  });

  it('tôn trọng tùy chọn email và Zalo/SMS cho từng nhóm sự kiện', () => {
    expect(resolveOutboxChannels('dispute.opened', DEFAULT_NOTIFICATION_PREFS)).toEqual([
      'email',
      'zalo_sms',
    ]);
    expect(
      resolveOutboxChannels('dispute.opened', {
        ...DEFAULT_NOTIFICATION_PREFS,
        emailDisputes: false,
        zaloUrgent: true,
      }),
    ).toEqual(['zalo_sms']);

    expect(resolveOutboxChannels('payout.paid', DEFAULT_NOTIFICATION_PREFS)).toEqual([
      'email',
      'zalo_sms',
    ]);
    expect(
      resolveOutboxChannels('payout.paid', {
        ...DEFAULT_NOTIFICATION_PREFS,
        emailPayouts: false,
        zaloUrgent: false,
      }),
    ).toEqual([]);

    expect(
      resolveOutboxChannels('payment.settled', {
        ...DEFAULT_NOTIFICATION_PREFS,
        emailOrders: true,
        zaloOrders: true,
      }),
    ).toEqual(['email', 'zalo_sms']);
  });
});
