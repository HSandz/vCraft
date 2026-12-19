import { CHANGE_FEED, type ChangeFeed } from '../../database/dialect/database-dialect.js';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, Not, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { Account } from '../auth/account.entity.js';
import { Mailer } from '../auth/mailer.js';
import { renderEmail } from '../auth/mail-templates.js';
import {
  DEFAULT_NOTIFICATION_PREFS,
  MAX_OUTBOX_ATTEMPTS,
  nextRetryDelayMs,
  resolveOutboxChannels,
  type NotificationPrefs,
} from './outbox-rules.js';
import { NotificationOutbox, NotificationPreference } from './outbox.entities.js';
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

const PREFERENCE_KEYS = [
  'emailOrders',
  'emailDisputes',
  'emailPayouts',
  'emailMarketing',
  'zaloOrders',
  'zaloUrgent',
] as const satisfies readonly (keyof NotificationPrefs)[];

/** Chỉ giữ sáu tùy chọn, bỏ `accountId` và `updatedAt` của bản ghi. */
function pickPrefs(row: NotificationPreference): NotificationPrefs {
  return Object.fromEntries(
    PREFERENCE_KEYS.map((key) => [key, row[key]]),
  ) as unknown as NotificationPrefs;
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
    const row = await this.database.getRepository(NotificationPreference).findOneBy({ accountId });
    return row ? pickPrefs(row) : { ...DEFAULT_NOTIFICATION_PREFS };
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
    await this.database
      .createQueryBuilder()
      .insert()
      .into(NotificationPreference)
      .values({ accountId, ...merged, updatedAt: this.clock.now() })
      .orUpdate([...PREFERENCE_KEYS, 'updatedAt'], ['accountId'])
      .execute();
    return merged;
  }

  async enqueue(
    manager: EntityManager,
    accountIds: string[],
    input: OutboxJobInput,
  ): Promise<void> {
    if (!accountIds.length) return;
    const accounts = await manager.find(Account, {
      select: { id: true, email: true, phone: true, anonymizedAt: true },
      where: { id: In(accountIds), status: Not('suspended') },
    });
    const stored = await manager.find(NotificationPreference, {
      where: { accountId: In(accounts.map((account) => account.id)) },
    });
    const storedByAccount = new Map(stored.map((row) => [row.accountId, row]));

    const now = this.clock.now();
    for (const account of accounts) {
      if (account.anonymizedAt) continue;
      const saved = storedByAccount.get(account.id);
      const prefs: NotificationPrefs = saved ? pickPrefs(saved) : { ...DEFAULT_NOTIFICATION_PREFS };
      const channels = resolveOutboxChannels(input.type, prefs);
      for (const channel of channels) {
        const recipient = channel === 'email' ? account.email : account.phone;
        if (!recipient) continue;
        await manager.insert(NotificationOutbox, {
          accountId: account.id,
          channel,
          eventType: input.type,
          recipient,
          subject: input.title.slice(0, 200),
          payloadJson: {
            title: input.title,
            body: input.body ?? null,
            link: input.link ?? null,
          },
          status: 'pending',
          attempts: 0,
          nextAttemptAt: now,
          createdAt: now,
        });
      }
      await this.feed.publish(manager, NOTIFICATION_CHANNEL, account.id);
    }
  }

  async processDue(limit = 50): Promise<{ sent: number; failed: number }> {
    const now = this.clock.now();
    const leaseUntil = new Date(now.getTime() + OUTBOX_LEASE_MS);

    // Phase 1: giữ khóa ngắn để nhận lô việc và gia hạn lease, sau đó commit ngay trước khi gọi I/O ngoài.
    const claimed = await this.database.transaction(async (manager) => {
      // Khóa dòng đến hạn, bỏ qua dòng đang bị tiến trình khác giữ (nhiều worker không nhận trùng việc).
      const due: OutboxRow[] = await manager
        .createQueryBuilder(NotificationOutbox, 'o')
        .select([
          'o.id',
          'o.accountId',
          'o.channel',
          'o.eventType',
          'o.recipient',
          'o.subject',
          'o.payloadJson',
          'o.attempts',
        ])
        .where("o.status = 'pending' AND o.nextAttemptAt <= :now", { now })
        .orderBy('o.nextAttemptAt', 'ASC')
        .addOrderBy('o.id', 'ASC')
        .limit(limit)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany()
        .then((rows) => rows as OutboxRow[]);
      if (due.length === 0) return [];
      await manager.update(
        NotificationOutbox,
        { id: In(due.map((row) => row.id)) },
        { nextAttemptAt: leaseUntil },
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
        await this.database.getRepository(NotificationOutbox).update(
          { id: row.id, status: 'pending' },
          {
            status: 'sent',
            sentAt: finishedAt,
            lastError: row.channel === 'email' && !this.mailer.enabled ? 'sandbox_no_smtp' : null,
          },
        );
        sent++;
      } catch (error) {
        const finishedAt = this.clock.now();
        const nextAttempts = row.attempts + 1;
        const terminal = nextAttempts >= MAX_OUTBOX_ATTEMPTS;
        const nextAt = new Date(finishedAt.getTime() + nextRetryDelayMs(nextAttempts));
        const message = error instanceof Error ? error.message.slice(0, 300) : 'Lỗi gửi thông báo.';
        await this.database.getRepository(NotificationOutbox).update(
          { id: row.id, status: 'pending' },
          {
            attempts: nextAttempts,
            status: terminal ? 'failed' : 'pending',
            nextAttemptAt: nextAt,
            lastError: message,
          },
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
