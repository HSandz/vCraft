import type { Role } from '../auth/account.entity.js';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailOrder } from '../retail/retail.entities.js';
import { Notification } from './notification.entity.js';
import { NotificationOutboxService } from './notification-outbox.service.js';
import { Account } from '../auth/account.entity.js';
import {
  ALL_KNOWN_PREFIXES,
  CATEGORY_PREFIXES,
  parseNotificationLink,
  reviewTypesForRole,
  type NotificationCategory,
} from './notification-filters.js';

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

  /** Một sự kiện, hai đích theo bên trong giao dịch. Outbox cũng nhận đúng đường dẫn. */
  async notifyParties(
    manager: EntityManager,
    buyerId: string,
    farmAccountIds: string[],
    input: Pick<NotificationInput, 'type' | 'title' | 'body'>,
    links: { buyer: string; farm: string },
  ): Promise<void> {
    await this.notify(manager, [buyerId], { ...input, link: links.buyer });
    await this.notify(
      manager,
      farmAccountIds.filter((id) => id !== buyerId),
      {
        ...input,
        link: links.farm,
      },
    );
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
    options: {
      page?: number;
      pageSize?: number;
      unreadOnly?: boolean;
      category?: NotificationCategory;
      reviewOnly?: boolean;
      role?: Role;
    } = {},
  ) {
    const page = Math.max(1, options.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 20));
    const query = this.repo
      .createQueryBuilder('n')
      .where('n.accountId = :accountId', { accountId });

    if (options.unreadOnly || options.reviewOnly) {
      query.andWhere('n.readAt IS NULL');
    }

    if (options.reviewOnly) {
      const types = reviewTypesForRole(options.role);
      if (types.length === 0) {
        const unread = await this.repo.countBy({ accountId, readAt: IsNull() });
        return {
          unread,
          total: 0,
          page,
          pageSize,
          hasMore: false,
          capabilities: { serverFilter: true },
          items: [],
        };
      }
      query.andWhere('n.type IN (:...reviewTypes)', { reviewTypes: [...types] });
    }

    if (options.category) {
      const other = options.category === 'other';
      const prefixes =
        options.category === 'other' ? ALL_KNOWN_PREFIXES : CATEGORY_PREFIXES[options.category];
      query.andWhere(`split_part(n.type, '.', 1) ${other ? 'NOT IN' : 'IN'} (:...prefixes)`, {
        prefixes,
      });
    }

    const [[items, total], unread] = await Promise.all([
      query
        .orderBy('n.createdAt', 'DESC')
        .addOrderBy('n.id', 'DESC')
        .skip((page - 1) * pageSize)
        .take(pageSize)
        .getManyAndCount(),
      this.repo.countBy({ accountId, readAt: IsNull() }),
    ]);

    const contexts = await this.resolveContexts(items, accountId);

    return {
      unread,
      total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
      capabilities: { serverFilter: true },
      items: items.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        link: contexts.get(n.id)?.link ?? n.link,
        contextLabel: contexts.get(n.id)?.label ?? null,
        read: n.readAt !== null,
        createdAt: n.createdAt.toISOString(),
      })),
    };
  }

  /** Bổ sung tên vườn hoặc mã đơn cho các thông báo cùng trang để phân biệt ngay trước khi mở. */
  private async resolveContexts(items: readonly Notification[], accountId: string) {
    const contexts = new Map<string, { label: string; link?: string }>();
    const byKind = {
      order: new Set<string>(),
      retail_order: new Set<string>(),
      request: new Set<string>(),
      dispute: new Set<string>(),
      artisan: new Set<string>(),
    };
    const parsedById = new Map<string, { kind: keyof typeof byKind; id: string }>();

    for (const item of items) {
      const parsed = parseNotificationLink(item.link);
      if (!parsed) continue;
      byKind[parsed.kind].add(parsed.id);
      parsedById.set(item.id, parsed);
    }

    const manager = this.repo.manager;
    const [orders, retailOrders, requests, disputes, artisans] = await Promise.all([
      byKind.order.size
        ? manager
            .createQueryBuilder(Order, 'o')
            .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
            .leftJoin(Allocation, 'al', 'al.orderId = o.id')
            .leftJoin(ArtisanProfile, 'f', 'f.id = al.artisanId')
            .select('o.id', 'id')
            .addSelect('q.code', 'code')
            .addSelect('f.id', 'farmId')
            .addSelect('f.accountId', 'farmOwnerId')
            .addSelect('q.buyerId', 'buyerId')
            .addSelect('f.name', 'farmName')
            .where('o.id IN (:...ids)', { ids: [...byKind.order] })
            .orderBy('o.id', 'ASC')
            .addOrderBy('f.name', 'ASC')
            .getRawMany<{
              id: string;
              code: string;
              farmId: string | null;
              farmOwnerId: string | null;
              buyerId: string;
              farmName: string | null;
            }>()
        : [],
      byKind.retail_order.size
        ? manager
            .createQueryBuilder(RetailOrder, 'ro')
            .innerJoin(ArtisanProfile, 'f', 'f.id = ro.artisanId')
            .select('ro.id', 'id')
            .addSelect('ro.code', 'code')
            .addSelect('f.name', 'farmName')
            .where('ro.id IN (:...ids)', { ids: [...byKind.retail_order] })
            .getRawMany<{ id: string; code: string; farmName: string }>()
        : [],
      byKind.request.size
        ? manager.find(QuotationRequest, {
            select: { id: true, code: true },
            where: { id: In([...byKind.request]) },
          })
        : [],
      byKind.dispute.size
        ? manager
            .createQueryBuilder(Dispute, 'd')
            .leftJoin(Allocation, 'al', 'al.id = d.allocationId')
            .leftJoin(Order, 'o', 'o.id = al.orderId')
            .leftJoin(QuotationRequest, 'q', 'q.id = o.requestId')
            .leftJoin(RetailOrder, 'ro', 'ro.id = d.retailOrderId')
            .leftJoin(ArtisanProfile, 'f', 'f.id = COALESCE(al.artisanId, ro.artisanId)')
            .select('d.id', 'id')
            .addSelect('q.code', 'orderCode')
            .addSelect('ro.code', 'retailCode')
            .addSelect('f.name', 'farmName')
            .where('d.id IN (:...ids)', { ids: [...byKind.dispute] })
            .getRawMany<{
              id: string;
              orderCode: string | null;
              retailCode: string | null;
              farmName: string | null;
            }>()
        : [],
      byKind.artisan.size
        ? manager.find(ArtisanProfile, {
            select: { id: true, name: true },
            where: { id: In([...byKind.artisan]) },
          })
        : [],
    ]);

    const orderMap = new Map<
      string,
      { code: string; farms: Map<string, string>; seller: boolean }
    >();
    for (const row of orders) {
      const entry = orderMap.get(row.id) ?? {
        code: row.code,
        farms: new Map<string, string>(),
        seller: false,
      };
      if (row.farmOwnerId === accountId && row.buyerId !== accountId) entry.seller = true;
      if (row.farmId && row.farmName) entry.farms.set(row.farmId, row.farmName);
      orderMap.set(row.id, entry);
    }
    const retailMap = new Map(retailOrders.map((r) => [r.id, r]));
    const requestMap = new Map(requests.map((r) => [r.id, r.code]));
    const disputeMap = new Map(disputes.map((d) => [d.id, d]));
    const artisanMap = new Map(artisans.map((a) => [a.id, a.name]));

    for (const item of items) {
      const parsed = parsedById.get(item.id);
      if (!parsed) continue;
      if (parsed.kind === 'order') {
        const entry = orderMap.get(parsed.id);
        if (!entry) continue;
        // Trước đây hai sự kiện này dùng chung URL của khách. Chỉ đổi ở phản hồi cho chủ vườn
        // thực sự có phần việc trong đơn. Tài khoản có vườn vẫn có thể mua của vườn khác.
        const legacySeller =
          entry.seller &&
          item.link === `/don-hang/${parsed.id}` &&
          (item.type === 'payment.settled' || item.type === 'allocation.confirmed');
        const link = legacySeller ? `/quan-ly/phan-viec/${parsed.id}` : undefined;
        const farms =
          link || item.link?.startsWith('/quan-ly/phan-viec/') ? [] : [...entry.farms.values()];
        const farmLabel =
          farms.length === 1 ? farms[0] : farms.length > 1 ? `${farms.length} vườn` : null;
        contexts.set(item.id, {
          label: farmLabel ? `${farmLabel} · Đơn ${entry.code}` : `Đơn ${entry.code}`,
          link,
        });
      } else if (parsed.kind === 'retail_order') {
        const entry = retailMap.get(parsed.id);
        if (!entry) continue;
        const shortCode = entry.code.length > 10 ? `BL-${entry.code.slice(-4)}` : entry.code;
        contexts.set(item.id, { label: `${entry.farmName} · Đơn ${shortCode}` });
      } else if (parsed.kind === 'request') {
        const code = requestMap.get(parsed.id);
        if (code) contexts.set(item.id, { label: `Yêu cầu ${code}` });
      } else if (parsed.kind === 'dispute') {
        const entry = disputeMap.get(parsed.id);
        if (!entry) continue;
        const rawCode = entry.orderCode ?? entry.retailCode;
        const shortCode =
          rawCode && rawCode.startsWith('BL-') && rawCode.length > 10
            ? `BL-${rawCode.slice(-4)}`
            : rawCode;
        const parts = [entry.farmName, shortCode ? `Khiếu nại ${shortCode}` : null].filter(Boolean);
        if (parts.length) contexts.set(item.id, { label: parts.join(' · ') });
      } else if (parsed.kind === 'artisan') {
        const name = artisanMap.get(parsed.id);
        if (name) contexts.set(item.id, { label: name });
      }
    }

    return contexts;
  }

  async markRead(accountId: string, ids: string[] | null): Promise<void> {
    const where = ids
      ? { accountId, id: In(ids), readAt: IsNull() }
      : { accountId, readAt: IsNull() };
    await this.repo.update(where, { readAt: this.clock.now() });
  }
}
