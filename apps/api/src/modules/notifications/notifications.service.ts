import type { Role } from '../auth/account.entity.js';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { Notification } from './notification.entity.js';
import { NotificationOutboxService } from './notification-outbox.service.js';
import { Account } from '../auth/account.entity.js';

export interface NotificationInput {
  type: string;
  title: string;
  body?: string;
  link?: string;
}

/** Thông báo trong ứng dụng, mức Nên (SRS 7.10, QĐ-19). Ghi cùng giao dịch với sự kiện gây ra nó. */
@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification) private readonly repo: Repository<Notification>,
    private readonly clock: Clock,
    private readonly outbox: NotificationOutboxService,
  ) {}

  async notify(
    manager: EntityManager,
    accountIds: string[],
    input: NotificationInput,
  ): Promise<void> {
    const unique = [...new Set(accountIds)];
    if (unique.length === 0) return;
    await manager.getRepository(Notification).insert(
      unique.map((accountId) => ({
        accountId,
        type: input.type,
        // Cột có độ dài tối đa (160, 400): tiêu đề yêu cầu dài không được làm hỏng giao dịch gốc.
        title: input.title.length > 160 ? `${input.title.slice(0, 157)}…` : input.title,
        body:
          input.body && input.body.length > 400
            ? `${input.body.slice(0, 397)}…`
            : (input.body ?? null),
        link: input.link ?? null,
      })),
    );
    await this.outbox.enqueue(manager, unique, input);
  }

  async notifyAdmins(
    manager: EntityManager,
    input: NotificationInput,
    roles: readonly Role[] = ['admin', 'super_admin'],
  ): Promise<void> {
    const admins = await manager
      .getRepository(Account)
      .find({ where: { role: In([...roles]), status: 'active' } });
    await this.notify(
      manager,
      admins.map((a) => a.id),
      input,
    );
  }

  async list(
    accountId: string,
    options: { page?: number; pageSize?: number; unreadOnly?: boolean } = {},
  ) {
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 20));
    const where = options.unreadOnly ? { accountId, readAt: IsNull() } : { accountId };
    const [[items, total], unread] = await Promise.all([
      this.repo.findAndCount({
        where,
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.repo.countBy({ accountId, readAt: IsNull() }),
    ]);
    return {
      unread,
      total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
      items: items.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        link: n.link,
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  async markRead(accountId: string, ids: string[] | null): Promise<void> {
    const where = ids
      ? { accountId, id: In(ids), readAt: IsNull() }
      : { accountId, readAt: IsNull() };
    await this.repo.update(where, { readAt: this.clock.now() });
  }
}
