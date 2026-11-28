import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';

export interface ZaloSmsPayload {
  recipient: string;
  eventType: string;
  title: string;
  body?: string | null;
  link?: string | null;
}

export interface ZaloSmsDelivery {
  mode: 'sandbox' | 'webhook';
  recipient: string;
  eventType: string;
  deliveredAt: string;
}

@Injectable()
export class ZaloSmsAdapter {
  private readonly logger = new Logger(ZaloSmsAdapter.name);
  readonly deliveries: ZaloSmsDelivery[] = [];

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async send(payload: ZaloSmsPayload): Promise<ZaloSmsDelivery> {
    const webhookUrl = this.config.zaloWebhookUrl;
    if (!webhookUrl) {
      const record: ZaloSmsDelivery = {
        mode: 'sandbox',
        recipient: payload.recipient,
        eventType: payload.eventType,
        deliveredAt: new Date().toISOString(),
      };
      this.deliveries.push(record);
      if (this.deliveries.length > 200) this.deliveries.shift();
      this.logger.debug(`Zalo/SMS sandbox [${payload.eventType}] -> ${payload.recipient}`);
      return record;
    }
    const url = new URL(webhookUrl);
    if (url.protocol !== 'https:') {
      throw new Error('ZALO_WEBHOOK_URL phải dùng HTTPS.');
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.config.zaloWebhookToken) {
      headers.Authorization = `Bearer ${this.config.zaloWebhookToken}`;
    }
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      throw new Error(`Zalo webhook trả mã ${response.status}.`);
    }
    const record: ZaloSmsDelivery = {
      mode: 'webhook',
      recipient: payload.recipient,
      eventType: payload.eventType,
      deliveredAt: new Date().toISOString(),
    };
    this.deliveries.push(record);
    if (this.deliveries.length > 200) this.deliveries.shift();
    return record;
  }
}
