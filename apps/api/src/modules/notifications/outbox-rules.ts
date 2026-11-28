export const MAX_OUTBOX_ATTEMPTS = 5;
export const BASE_RETRY_DELAY_MS = 30_000;

export interface NotificationPrefs {
  emailOrders: boolean;
  emailDisputes: boolean;
  emailPayouts: boolean;
  emailMarketing: boolean;
  zaloOrders: boolean;
  zaloUrgent: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  emailOrders: true,
  emailDisputes: true,
  emailPayouts: true,
  emailMarketing: false,
  zaloOrders: false,
  zaloUrgent: true,
};

export type OutboxChannel = 'email' | 'zalo_sms';

export function nextRetryDelayMs(attempts: number): number {
  const step = Math.max(0, attempts - 1);
  return BASE_RETRY_DELAY_MS * 2 ** Math.min(step, 6);
}

/**
 * Xác định các kênh gửi ngoài ứng dụng theo loại sự kiện và tùy chọn của người dùng.
 * Thư bảo mật (xác minh email, đặt lại mật khẩu, 2FA) đi qua Mailer trực tiếp và không bị tắt.
 */
export function resolveOutboxChannels(
  eventType: string,
  prefs: NotificationPrefs,
): OutboxChannel[] {
  const channels: OutboxChannel[] = [];
  if (
    eventType.startsWith('dispute.') ||
    eventType.startsWith('retail_dispute.') ||
    eventType.startsWith('complaint.')
  ) {
    if (prefs.emailDisputes) channels.push('email');
    if (prefs.zaloUrgent) channels.push('zalo_sms');
    return channels;
  }
  if (eventType.startsWith('payout.')) {
    if (prefs.emailPayouts) channels.push('email');
    if (prefs.zaloUrgent) channels.push('zalo_sms');
    return channels;
  }
  if (eventType.startsWith('marketing.') || eventType.startsWith('news.')) {
    if (prefs.emailMarketing) channels.push('email');
    return channels;
  }
  if (
    eventType.startsWith('quotation.') ||
    eventType.startsWith('request.') ||
    eventType.startsWith('bid.') ||
    eventType.startsWith('plan.') ||
    eventType.startsWith('payment.') ||
    eventType.startsWith('allocation.') ||
    eventType.startsWith('order.') ||
    eventType.startsWith('retail_order.') ||
    eventType.startsWith('shipment.') ||
    eventType.startsWith('tour.')
  ) {
    if (prefs.emailOrders) channels.push('email');
    if (
      prefs.zaloOrders ||
      (prefs.zaloUrgent &&
        (eventType.includes('invited') ||
          eventType.includes('deadline') ||
          eventType === 'tour.confirmed'))
    ) {
      channels.push('zalo_sms');
    }
    return channels;
  }
  return channels;
}
