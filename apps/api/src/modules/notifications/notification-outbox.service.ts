import { CHANGE_FEED, type ChangeFeed } from '../../database/dialect/database-dialect.js';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { Mailer } from '../auth/mailer.js';
import { renderEmail } from '../auth/mail-templates.js';
import {
  DEFAULT_NOTIFICATION_PREFS,
  MAX_OUTBOX_ATTEMPTS,
  nextRetryDelayMs,
  resolveOutboxChannels,
  type NotificationPrefs,
} from './outbox-rules.js';
import { ZaloSmsAdapter } from './zalo-sms.adapter.js';

export const NOTIFICATION_CHANNEL = 'vbloom_notifications';
const OUTBOX_LEASE_MS = 2 * 60 * 1000;

export interface OutboxJobInput {
  type: string;
  title: string;
  body?: string;
  link?: string;
}

interface OutboxRow {
  id: string;
  accountId: string;
  channel: 'email' | 'zalo_sms';
  eventType: string;
  recipient: string;
  subject: string | null;
  payloadJson: { title: string; body?: string | null; link?: string | null };
  attempts: number;
}

@Injectable()
export class NotificationOutboxService {
  private readonly logger = new Logger(NotificationOutboxService.name);

  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly mailer: Mailer,
    private readonly zalo: ZaloSmsAdapter,
    @Inject(CHANGE_FEED) private readonly feed: ChangeFeed,
  ) {}

  async getPreferences(accountId: string): Promise<NotificationPrefs> {
    const [row] = await this.database.query<NotificationPrefs[]>(
      `SELECT "emailOrders","emailDisputes","emailPayouts","emailMarketing","zaloOrders","zaloUrgent"
       FROM notification_preferences WHERE "accountId" = $1`,
      [accountId],
    );
    return row ?? { ...DEFAULT_NOTIFICATION_PREFS };
  }

  async updatePreferences(
    accountId: string,
    prefs: Partial<NotificationPrefs>,
  ): Promise<NotificationPrefs> {
    const current = await this.getPreferences(accountId);
    const merged: NotificationPrefs = {
      emailOrders: prefs.emailOrders ?? current.emailOrders,
      emailDisputes: prefs.emailDisputes ?? current.emailDisputes,
      emailPayouts: prefs.emailPayouts ?? current.emailPayouts,
      emailMarketing: prefs.emailMarketing ?? current.emailMarketing,
      zaloOrders: prefs.zaloOrders ?? current.zaloOrders,
      zaloUrgent: prefs.zaloUrgent ?? current.zaloUrgent,
    };
    const now = this.clock.now();
    await this.database.query(
      `INSERT INTO notification_preferences ("accountId","emailOrders","emailDisputes","emailPayouts","emailMarketing","zaloOrders","zaloUrgent","updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT ("accountId") DO UPDATE SET
         "emailOrders" = EXCLUDED."emailOrders",
         "emailDisputes" = EXCLUDED."emailDisputes",
         "emailPayouts" = EXCLUDED."emailPayouts",
         "emailMarketing" = EXCLUDED."emailMarketing",
         "zaloOrders" = EXCLUDED."zaloOrders",
         "zaloUrgent" = EXCLUDED."zaloUrgent",
         "updatedAt" = EXCLUDED."updatedAt"`,
      [
        accountId,
        merged.emailOrders,
        merged.emailDisputes,
        merged.emailPayouts,
        merged.emailMarketing,
        merged.zaloOrders,
        merged.zaloUrgent,
        now,
      ],
    );
    return merged;
  }

  async enqueue(
    manager: EntityManager,
    accountIds: string[],
    input: OutboxJobInput,
  ): Promise<void> {
    if (!accountIds.length) return;
    const accounts = await manager.query<
      ({
        id: string;
        email: string;
        phone: string;
        anonymizedAt: Date | null;
      } & Partial<NotificationPrefs>)[]
    >(
      `SELECT a.id, a.email, a.phone, a."anonymizedAt",
              p."emailOrders", p."emailDisputes", p."emailPayouts", p."emailMarketing", p."zaloOrders", p."zaloUrgent"
       FROM accounts a
       LEFT JOIN notification_preferences p ON p."accountId" = a.id
       WHERE a.id = ANY($1::uuid[]) AND a.status <> 'suspended'`,
      [accountIds],
    );

    const now = this.clock.now();
    for (const account of accounts) {
      if (account.anonymizedAt) continue;
      const prefs: NotificationPrefs = {
        emailOrders: account.emailOrders ?? DEFAULT_NOTIFICATION_PREFS.emailOrders,
        emailDisputes: account.emailDisputes ?? DEFAULT_NOTIFICATION_PREFS.emailDisputes,
        emailPayouts: account.emailPayouts ?? DEFAULT_NOTIFICATION_PREFS.emailPayouts,
        emailMarketing: account.emailMarketing ?? DEFAULT_NOTIFICATION_PREFS.emailMarketing,
        zaloOrders: account.zaloOrders ?? DEFAULT_NOTIFICATION_PREFS.zaloOrders,
        zaloUrgent: account.zaloUrgent ?? DEFAULT_NOTIFICATION_PREFS.zaloUrgent,
      };
      const channels = resolveOutboxChannels(input.type, prefs);
      for (const channel of channels) {
        const recipient = channel === 'email' ? account.email : account.phone;
        if (!recipient) continue;
        await manager.query(
          `INSERT INTO notification_outbox ("accountId",channel,"eventType",recipient,subject,"payloadJson",status,attempts,"nextAttemptAt","createdAt")
           VALUES ($1,$2,$3,$4,$5,$6,'pending',0,$7,$7)`,
          [
            account.id,
            channel,
            input.type,
            recipient,
            input.title.slice(0, 200),
            {
              title: input.title,
              body: input.body ?? null,
              link: input.link ?? null,
            },
            now,
          ],
        );
      }
      await this.feed.publish(manager, NOTIFICATION_CHANNEL, account.id);
    }
  }

  async processDue(limit = 50): Promise<{ sent: number; failed: number }> {
    const now = this.clock.now();
    const leaseUntil = new Date(now.getTime() + OUTBOX_LEASE_MS);

    // Phase 1: giữ khóa ngắn để nhận lô việc và gia hạn lease, sau đó commit ngay trước khi gọi I/O ngoài.
    const claimed = await this.database.transaction(async (manager) => {
      const due = await manager.query<OutboxRow[]>(
        `SELECT id, "accountId", channel, "eventType", recipient, subject, "payloadJson", attempts
         FROM notification_outbox
         WHERE status = 'pending' AND "nextAttemptAt" <= $1
         ORDER BY "nextAttemptAt" ASC, id ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        [now, limit],
      );
      if (due.length === 0) return [];
      await manager.query(
        `UPDATE notification_outbox
         SET "nextAttemptAt" = $2
         WHERE id = ANY($1::uuid[])`,
        [due.map((row) => row.id), leaseUntil],
      );
      return due;
    });

    // Phase 2: gửi từng kênh ngoài giao dịch DB và chốt kết quả độc lập cho từng dòng.
    let sent = 0;
    let failed = 0;
    for (const row of claimed) {
      try {
        if (row.channel === 'email') {
          if (this.mailer.enabled) {
            const targetUrl = this.config.publicBaseUrl + (row.payloadJson.link ?? '/thong-bao');
            const rendered = renderEmail({
              preheader: row.payloadJson.title,
              heading: row.payloadJson.title,
              paragraphs: [
                row.payloadJson.body ||
                  'Bạn có cập nhật mới trên hệ thống vBloom làng hoa Tây Tựu.',
              ],
              action: { label: 'Xem chi tiết trên vBloom', url: targetUrl },
              footnote:
                'Bạn có thể điều chỉnh tùy chọn nhận thông báo tại trang Tài khoản trên vBloom.',
            });
            const ok = await this.mailer.send({
              to: row.recipient,
              subject: `[vBloom] ${row.subject ?? row.payloadJson.title}`,
              html: rendered.html,
              text: rendered.text,
            });
            if (!ok) throw new Error('SMTP không gửi được thư.');
          }
        } else {
          await this.zalo.send({
            recipient: row.recipient,
            eventType: row.eventType,
            title: row.payloadJson.title,
            body: row.payloadJson.body,
            link: row.payloadJson.link,
          });
        }
        const finishedAt = this.clock.now();
        await this.database.query(
          `UPDATE notification_outbox
           SET status = 'sent', "sentAt" = $2, "lastError" = $3
           WHERE id = $1 AND status = 'pending'`,
          [
            row.id,
            finishedAt,
            row.channel === 'email' && !this.mailer.enabled ? 'sandbox_no_smtp' : null,
          ],
        );
        sent++;
      } catch (error) {
        const finishedAt = this.clock.now();
        const nextAttempts = row.attempts + 1;
        const terminal = nextAttempts >= MAX_OUTBOX_ATTEMPTS;
        const nextAt = new Date(finishedAt.getTime() + nextRetryDelayMs(nextAttempts));
        const message = error instanceof Error ? error.message.slice(0, 300) : 'Lỗi gửi thông báo.';
        await this.database.query(
          `UPDATE notification_outbox
           SET attempts = $2, status = $3, "nextAttemptAt" = $4, "lastError" = $5
           WHERE id = $1 AND status = 'pending'`,
          [row.id, nextAttempts, terminal ? 'failed' : 'pending', nextAt, message],
        );
        failed++;
        this.logger.warn(
          `Outbox ${row.id} (${row.channel}) thất bại lần ${nextAttempts}: ${message}`,
        );
      }
    }
    return { sent, failed };
  }
}
