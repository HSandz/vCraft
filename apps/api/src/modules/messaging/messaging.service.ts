import { CHANGE_FEED, type ChangeFeed } from '../../database/dialect/database-dialect.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  In,
  LessThan,
  type DataSource,
  type EntityManager,
  type SelectQueryBuilder,
} from 'typeorm';
import { Clock } from '../../common/clock.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { activeFarmSql, assertNotOwnFarm, loadFarmMembership } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { SESSION_IDLE_MS } from '../auth/auth.types.js';
import { Session } from '../auth/session.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmStaff } from '../artisans/farm-staff.entity.js';
import { Product } from '../catalog/catalog.entities.js';
import { Allocation } from '../orders/order.entities.js';
import { Order } from '../orders/order.entities.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Bid, Invitation, QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailOrder } from '../retail/retail.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { MediaService } from '../media/media.service.js';
import { writeManager } from '../operations/idempotency.js';
import {
  Conversation as ConversationEntity,
  ConversationRead,
  Message as MessageEntity,
  MessageRevision,
} from './messaging.entities.js';
import type { ContextType, ConversationDto, SendMessageDto } from './messaging.dto.js';

const PHOTO_OWNER = 'message-image';
const MEDIATORS = ['admin', 'super_admin', 'coordinator', 'moderator'];
const EDIT_WINDOW_MS = 5 * 60_000;
export const INBOX_CHANNEL = 'vbloom_inbox';

const DISPUTE_REASON_LABEL: Record<string, string> = {
  damaged_in_transit: 'Hoa hư hỏng khi vận chuyển',
  wilted_or_poor_quality: 'Hoa héo hoặc không đúng chất lượng',
  wrong_variety_or_spec: 'Sai giống hoặc quy cách',
  short_quantity: 'Giao thiếu số lượng',
  never_arrived: 'Chưa nhận được hàng',
};

interface Conversation {
  id: string;
  contextType: ContextType;
  contextId: string;
  buyerId: string;
  artisanId: string;
  buyerName: string;
  farmName: string;
  farmSlug?: string;
  contextCode?: string | null;
  contextTitle?: string | null;
  retailDispute?: boolean;
  disputeStatus?: string;
  lastMessageAt: Date | null;
}
interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: string;
  senderName: string;
  body: string;
  cardJson: { type: string; title: string; link: string; note?: string } | null;
  editedAt: Date | null;
  recalledAt: Date | null;
  createdAt: Date;
  version: number;
}

/** Hội thoại kèm tên khách, nhà vườn và ngữ cảnh hồ sơ; khóa dòng `c` khi `lock` (chỉ dùng trong giao dịch). */
function threadQuery(manager: EntityManager, lock = false) {
  const query = manager
    .createQueryBuilder(ConversationEntity, 'c')
    .innerJoin(Account, 'a', 'a.id = c.buyerId')
    .innerJoin(ArtisanProfile, 'f', 'f.id = c.artisanId')
    .addSelect('a.fullName', 'buyerName')
    .addSelect('f.name', 'farmName')
    .addSelect('f.slug', 'farmSlug');
  if (lock) return query.setLock('pessimistic_write', undefined, ['c']);
  return query
    .leftJoin(QuotationRequest, 'q_rfq', 'q_rfq.id = c.requestId')
    .leftJoin(Order, 'o_ord', 'o_ord.id = c.orderId')
    .leftJoin(QuotationRequest, 'q_ord', 'q_ord.id = o_ord.requestId')
    .leftJoin(RetailOrder, 'ro_ord', 'ro_ord.id = c.retailOrderId')
    .leftJoin(Dispute, 'd_disp', 'd_disp.id = c.disputeId')
    .leftJoin(Allocation, 'al_disp', 'al_disp.id = d_disp.allocationId')
    .leftJoin(Order, 'o_disp', 'o_disp.id = al_disp.orderId')
    .leftJoin(QuotationRequest, 'q_disp', 'q_disp.id = o_disp.requestId')
    .leftJoin(RetailOrder, 'ro_disp', 'ro_disp.id = d_disp.retailOrderId')
    .addSelect('q_rfq.code', 'rfqCode')
    .addSelect('q_rfq.title', 'rfqTitle')
    .addSelect('q_ord.code', 'orderCode')
    .addSelect('q_ord.title', 'orderTitle')
    .addSelect('ro_ord.code', 'retailCode')
    .addSelect('q_disp.code', 'disputeOrderCode')
    .addSelect('q_disp.title', 'disputeOrderTitle')
    .addSelect('ro_disp.code', 'disputeRetailCode')
    .addSelect('d_disp.reason', 'disputeReason')
    .addSelect('d_disp.status', 'disputeStatus')
    .addSelect('d_disp.retailOrderId', 'disputeRetailOrderId');
}

function extractThreadContext(
  contextType: ContextType,
  row: Record<string, unknown>,
): Pick<
  Conversation,
  'farmSlug' | 'contextCode' | 'contextTitle' | 'retailDispute' | 'disputeStatus'
> {
  const firstText = (...values: unknown[]): string | null => {
    for (const value of values) {
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  };
  const contextCode = firstText(
    row.rfqCode,
    row.orderCode,
    row.retailCode,
    row.disputeOrderCode,
    row.disputeRetailCode,
  );
  const rawReason = typeof row.disputeReason === 'string' ? row.disputeReason : null;
  const contextTitle = firstText(
    row.rfqTitle,
    row.orderTitle,
    row.disputeOrderTitle,
    rawReason ? (DISPUTE_REASON_LABEL[rawReason] ?? null) : null,
  );
  const farmSlug = typeof row.farmSlug === 'string' && row.farmSlug ? row.farmSlug : undefined;
  const retailDispute =
    contextType === 'dispute_thread' ? Boolean(row.disputeRetailOrderId) : undefined;
  return {
    ...(farmSlug ? { farmSlug } : {}),
    contextCode,
    contextTitle,
    ...(retailDispute !== undefined ? { retailDispute } : {}),
    ...(contextType === 'dispute_thread' && typeof row.disputeStatus === 'string'
      ? { disputeStatus: row.disputeStatus }
      : {}),
  };
}

async function loadThreads(query: SelectQueryBuilder<ConversationEntity>): Promise<Conversation[]> {
  const { entities, raw } = await query.getRawAndEntities();
  return entities.map((entity, index) => {
    const contextType = entity.contextType as ContextType;
    const row = raw[index] as Record<string, unknown>;
    return {
      ...entity,
      contextType,
      buyerName: String(row.buyerName),
      farmName: String(row.farmName),
      ...extractThreadContext(contextType, row),
    };
  });
}

const isMediator = (role: string) => MEDIATORS.includes(role);
const mediatorContext = (type: ContextType) => type === 'order_thread' || type === 'dispute_thread';
export const canEditMessage = (createdAt: Date, now: Date) =>
  now.getTime() - createdAt.getTime() <= EDIT_WINDOW_MS;

@Injectable()
export class MessagingService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly media: MediaService,
    @Inject(CHANGE_FEED) private readonly feed: ChangeFeed,
  ) {
    media.register({
      type: PHOTO_OWNER,
      maxImages: 5,
      visibility: 'private',
      assertManage: async (user, id) => {
        await this.assertPhotoAuthor(this.database.manager, user, id);
      },
      lock: async (manager, user, id) => {
        await this.assertPhotoAuthor(manager, user, id, true);
      },
      assertView: async (user, id) => {
        if (!user || user.status !== 'active') throw notFound();
        const manager = this.database.manager;
        const message = await this.message(manager, id);
        await this.thread(manager, user, message.conversationId);
        if (message.recalledAt && !isMediator(user.role)) throw notFound();
      },
      beforeRemove: async () => {
        throw forbidden('Ảnh đã gửi được giữ trong lịch sử hội thoại.');
      },
      afterChange: async (id) => {
        const message = await this.message(this.database.manager, id);
        await this.notify(this.database.manager, message.conversationId);
      },
    });
  }

  private manager() {
    return writeManager() ?? this.database.manager;
  }

  /**
   * Chạy thao tác có khóa dòng trong giao dịch: dùng giao dịch idempotency của request khi có; gọi trực tiếp
   * (seed, tác vụ nền) thì mở giao dịch riêng, vì khóa `FOR UPDATE` của ORM bắt buộc có giao dịch đang mở.
   */
  private atomic<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    const open = writeManager();
    return open ? work(open) : this.database.transaction(work);
  }

  private async assertPhotoAuthor(
    manager: EntityManager,
    user: AuthUser,
    id: string,
    lock = false,
  ) {
    if (user.status !== 'active') throw notFound();
    const message = await this.message(manager, id, lock);
    await this.thread(manager, user, message.conversationId);
    if (
      message.senderId !== user.id ||
      message.recalledAt ||
      !canEditMessage(message.createdAt, this.clock.now())
    )
      throw forbidden('Chỉ người gửi được bổ sung ảnh trong vòng 5 phút.');
  }

  /** Nhà vườn đang hoạt động mà người dùng thuộc về (chủ hoặc nhân viên); thành viên không có nhà vườn thì null. */
  private farmId(_manager: EntityManager, user: AuthUser): Promise<string | null> {
    return Promise.resolve(
      user.role === 'member' && user.farm?.status === 'active' ? user.farm.id : null,
    );
  }

  private async thread(manager: EntityManager, user: AuthUser, id: string, lock = false) {
    const [row] = await loadThreads(threadQuery(manager, lock).where('c.id = :id', { id }));
    if (!row) throw notFound('Không tìm thấy hội thoại.');
    const allowed =
      row.buyerId === user.id ||
      (isMediator(user.role) && mediatorContext(row.contextType)) ||
      (await this.farmId(manager, user)) === row.artisanId;
    if (!allowed) throw notFound('Không tìm thấy hội thoại.');
    return row;
  }

  private async message(manager: EntityManager, id: string, lock = false): Promise<Message> {
    const query = manager
      .createQueryBuilder(MessageEntity, 'm')
      .innerJoin(Account, 'a', 'a.id = m.senderId')
      .addSelect('a.fullName', 'senderName')
      .where('m.id = :id', { id });
    if (lock) query.setLock('pessimistic_write', undefined, ['m']);
    const { entities, raw } = await query.getRawAndEntities();
    const [row] = entities;
    if (!row) throw notFound('Không tìm thấy tin nhắn.');
    return { ...row, senderName: String(raw[0].senderName) } as Message;
  }

  async open(user: AuthUser, dto: ConversationDto) {
    const manager = this.manager();
    const farmId = await this.farmId(manager, user);
    // Thành viên có thể vừa mua vừa bán: "hỏi nhà vườn" luôn là phía mua; ngữ cảnh khác dùng nhà vườn mình nếu không chỉ định.
    const requestedFarm =
      dto.contextType === 'farm_inquiry' ? dto.contextId : (dto.artisanId ?? farmId);
    type Context = { buyerId: string | null; artisanId: string; retailOrder?: boolean };
    const findContext = async (farm: string | null): Promise<Context | undefined> => {
      switch (dto.contextType) {
        case 'farm_inquiry': {
          const row = await manager
            .createQueryBuilder(ArtisanProfile, 'f')
            .innerJoin(Account, 'a', 'a.id = f.accountId')
            .select('f.id', 'artisanId')
            .where(`f.id = :contextId AND f.id = :farm AND ${activeFarmSql('f', 'a')}`, {
              contextId: dto.contextId,
              farm,
            })
            .getRawOne<{ artisanId: string }>();
          return row && { buyerId: null, artisanId: row.artisanId };
        }
        case 'rfq_thread':
          return manager
            .createQueryBuilder(Invitation, 'i')
            .innerJoin(QuotationRequest, 'q', 'q.id = i.requestId')
            .innerJoin(ArtisanProfile, 'f', 'f.id = i.artisanId')
            .innerJoin(Account, 'a', 'a.id = f.accountId')
            .select('q.buyerId', 'buyerId')
            .addSelect('i.artisanId', 'artisanId')
            .where(
              `q.id = :contextId AND i.artisanId = :farm AND i.declinedAt IS NULL AND ${activeFarmSql('f', 'a')}`,
              { contextId: dto.contextId, farm },
            )
            .getRawOne<Context>()
            .then((row) => row ?? undefined);
        case 'order_thread': {
          // Đơn sỉ (qua phân bổ) xét trước, rồi đến đơn lẻ; đơn lẻ không chỉ định nhà vườn thì không lọc.
          const wholesale = await manager
            .createQueryBuilder(Allocation, 'al')
            .innerJoin(Order, 'o', 'o.id = al.orderId')
            .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
            .select('q.buyerId', 'buyerId')
            .addSelect('al.artisanId', 'artisanId')
            .where('o.id = :contextId AND al.artisanId = :farm', {
              contextId: dto.contextId,
              farm,
            })
            .limit(1)
            .getRawOne<Context>();
          if (wholesale) return { ...wholesale, retailOrder: false };
          const retail = manager
            .createQueryBuilder(RetailOrder, 'r')
            .select('r.buyerId', 'buyerId')
            .addSelect('r.artisanId', 'artisanId')
            .where('r.id = :contextId', { contextId: dto.contextId })
            .limit(1);
          if (farm) retail.andWhere('r.artisanId = :farm', { farm });
          const row = await retail.getRawOne<Context>();
          return row ? { ...row, retailOrder: true } : undefined;
        }
        case 'dispute_thread': {
          const query = manager
            .createQueryBuilder(Dispute, 'd')
            .leftJoin(Allocation, 'al', 'al.id = d.allocationId')
            .leftJoin(RetailOrder, 'r', 'r.id = d.retailOrderId')
            .select('d.buyerId', 'buyerId')
            .addSelect('COALESCE(al.artisanId, r.artisanId)', 'artisanId')
            .where("d.id = :contextId AND d.status <> 'draft'", { contextId: dto.contextId });
          if (farm) query.andWhere('COALESCE(al.artisanId, r.artisanId) = :farm', { farm });
          return query.getRawOne<Context>().then((row) => row ?? undefined);
        }
      }
    };
    let context = await findContext(requestedFarm ?? null);
    // Chủ/nhân viên vườn mở hội thoại về đơn lẻ hoặc khiếu nại mà mình là khách mua: không chỉ định
    // nhà vườn thì phép lọc theo nhà vườn mình không khớp; thử lại không lọc, phía mua được xét bên dưới.
    if (
      !context &&
      !dto.artisanId &&
      farmId &&
      (dto.contextType === 'order_thread' || dto.contextType === 'dispute_thread')
    ) {
      context = await findContext(null);
    }
    if (!context) throw notFound('Không tìm thấy giao dịch để mở hội thoại.');
    const buyer =
      user.role === 'member' && (context.buyerId === user.id || dto.contextType === 'farm_inquiry');
    if (buyer) {
      assertNotOwnFarm(
        user,
        context.artisanId,
        'Bạn không thể nhắn tin với nhà vườn của chính mình.',
      );
    }
    if (
      !buyer &&
      !(
        context.buyerId &&
        (context.artisanId === farmId ||
          (isMediator(user.role) && mediatorContext(dto.contextType)))
      )
    ) {
      throw notFound('Không tìm thấy giao dịch để mở hội thoại.');
    }
    const key = {
      contextType: dto.contextType,
      contextId: dto.contextId,
      buyerId: context.buyerId ?? user.id,
      artisanId: context.artisanId,
    };
    await manager
      .createQueryBuilder()
      .insert()
      .into(ConversationEntity)
      .values({ ...key, retailOrder: context.retailOrder === true })
      .orIgnore()
      .execute();
    const [thread] = await loadThreads(
      threadQuery(manager).where(
        'c.contextType = :contextType AND c.contextId = :contextId AND c.buyerId = :buyerId AND c.artisanId = :artisanId',
        key,
      ),
    );
    return thread;
  }

  async list(user: AuthUser) {
    const manager = this.manager();
    const farmId = await this.farmId(manager, user);
    const unread = manager
      .createQueryBuilder(MessageEntity, 'm')
      .where('m.conversationId = c.id AND m.senderId <> :uid')
      .andWhere('(r.lastReadAt IS NULL OR m.createdAt > r.lastReadAt)');
    const query = threadQuery(manager)
      .leftJoin(ConversationRead, 'r', 'r.conversationId = c.id AND r.accountId = :uid')
      .addSelect(`(${unread.select('COUNT(*)').getQuery()})`, 'unread')
      // Trích dòng tin cuối để phân biệt các hội thoại với cùng một vườn; tin đã thu hồi không lộ nội dung.
      .addSelect(
        (last) =>
          last
            .select(`CASE WHEN m.recalledAt IS NULL THEN left(m.body, 90) END`)
            .from(MessageEntity, 'm')
            .where('m.conversationId = c.id')
            .orderBy('m.createdAt', 'DESC')
            .addOrderBy('m.id', 'DESC')
            .limit(1),
        'lastMessage',
      )
      .setParameter('uid', user.id)
      .orderBy('COALESCE(c.lastMessageAt, c.createdAt)', 'DESC')
      .addOrderBy('c.id', 'ASC');
    // Khách luôn xem được hội thoại của mình; thêm hội thoại của nhà vườn và (với người điều phối) luồng đơn/khiếu nại.
    const visible = ['c.buyerId = :uid'];
    if (farmId) visible.push('c.artisanId = :farmId');
    if (isMediator(user.role)) visible.push("c.contextType IN ('order_thread','dispute_thread')");
    // Chỉ giới hạn lịch sử thông thường, không bỏ tin chưa đọc hoặc hồ sơ còn mở.
    const scope = '(' + visible.join(' OR ') + ')';
    const recent = manager
      .createQueryBuilder(ConversationEntity, 'c')
      .select('c.id')
      .where(scope)
      .orderBy('COALESCE(c.lastMessageAt, c.createdAt)', 'DESC')
      .addOrderBy('c.id', 'ASC')
      .limit(100);
    query
      .where(scope, { farmId })
      .andWhere(
        `(c.id IN (${recent.getQuery()}) OR d_disp.status IN ('awaiting_vendor_response','under_mediation','resolved') OR EXISTS (${unread.select('1').getQuery()}))`,
      );
    const { entities, raw } = await query.getRawAndEntities();
    const items = entities.map((entity, index) => {
      const contextType = entity.contextType as ContextType;
      const row = raw[index] as Record<string, unknown>;
      return {
        ...entity,
        contextType,
        buyerName: String(row.buyerName),
        farmName: String(row.farmName),
        ...extractThreadContext(contextType, row),
        unread: Number(row.unread),
        lastMessage: (row.lastMessage as string | null) ?? null,
      };
    });
    return { items, unread: items.reduce((sum, item) => sum + item.unread, 0) };
  }

  async detail(user: AuthUser, id: string, before?: string) {
    const manager = this.manager();
    const thread = await this.thread(manager, user, id);
    const query = manager
      .createQueryBuilder(MessageEntity, 'm')
      .innerJoin(Account, 'a', 'a.id = m.senderId')
      .addSelect('a.fullName', 'senderName')
      .where('m.conversationId = :id', { id })
      .orderBy('m.createdAt', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .limit(51);
    if (before) {
      // Phân trang theo khóa (createdAt, id): chỉ lấy tin cũ hơn tin mốc cùng hội thoại; mốc không có thì rỗng.
      const cursor = manager
        .createQueryBuilder(MessageEntity, 'p')
        .select('p.createdAt')
        .where('p.id = :before AND p.conversationId = :id')
        .getQuery();
      query.andWhere(
        `(m.createdAt < (${cursor}) OR (m.createdAt = (${cursor}) AND m.id < :before))`,
        {
          before,
        },
      );
    }
    const loaded = await query.getRawAndEntities();
    const rows: Message[] = loaded.entities.map(
      (entity, index) =>
        ({ ...entity, senderName: String(loaded.raw[index].senderName) }) as Message,
    );
    const page = rows.slice(0, 50);
    const audit = isMediator(user.role);
    const photos = await this.media.forOwners(
      PHOTO_OWNER,
      page.map((m) => m.id),
    );
    const versions =
      audit && page.length
        ? await manager.find(MessageRevision, {
            where: { messageId: In(page.map((m) => m.id)) },
            order: { version: 'ASC' },
          })
        : [];
    const reads = (await manager.find(ConversationRead, { where: { conversationId: id } })).map(
      ({ accountId, lastReadAt }) => ({ accountId, lastReadAt }),
    );
    return {
      thread,
      reads,
      before: rows.length > 50 ? page.at(-1)!.id : null,
      messages: page.reverse().map((m) => {
        const hidden = m.recalledAt && !audit;
        return {
          ...m,
          body: hidden ? 'Tin nhắn đã thu hồi' : m.body,
          cardJson: hidden ? null : m.cardJson,
          images: hidden ? [] : (photos.get(m.id) ?? []),
          canEdit:
            m.senderId === user.id &&
            !m.recalledAt &&
            canEditMessage(m.createdAt, this.clock.now()),
          canRecall: m.senderId === user.id && !m.recalledAt,
          ...(audit ? { revisions: versions.filter((version) => version.messageId === m.id) } : {}),
        };
      }),
    };
  }

  async cards(user: AuthUser, id: string) {
    const manager = this.manager();
    const thread = await this.thread(manager, user, id);
    const [products, batches, bids] = await Promise.all([
      manager.find(Product, {
        select: { id: true, name: true },
        where: { artisanId: thread.artisanId, status: 'visible' },
        order: { name: 'ASC', id: 'ASC' },
        take: 100,
      }),
      manager.find(Batch, {
        select: { id: true, code: true, name: true },
        where: { artisanId: thread.artisanId, status: In(['published', 'closed']) },
        order: { updatedAt: 'DESC', id: 'ASC' },
        take: 100,
      }),
      thread.contextType === 'rfq_thread'
        ? manager
            .createQueryBuilder(Bid, 'b')
            .innerJoin(QuotationRequest, 'q', 'q.id = b.requestId')
            .select('b.id', 'id')
            .addSelect('q.code', 'code')
            .where('b.artisanId = :artisanId AND b.requestId = :requestId', {
              artisanId: thread.artisanId,
              requestId: thread.contextId,
            })
            .andWhere("b.status IN ('submitted','chosen')")
            .getRawMany<{ id: string; code: string }>()
        : [],
    ]);
    return {
      product: products.map((p) => ({ id: p.id, label: p.name })),
      batch: batches.map((b) => ({ id: b.id, label: `${b.code} · ${b.name}` })),
      bid: bids.map((b) => ({ id: b.id, label: `Chào giá ${b.code}` })),
    };
  }

  private async card(manager: EntityManager, thread: Conversation, card: SendMessageDto['card']) {
    if (!card) return null;
    if (card.type === 'bid' && thread.contextType !== 'rfq_thread')
      throw notFound('Không tìm thấy chào giá.');
    let snapshot: { title: string; link: string; note?: string } | null = null;
    if (card.type === 'product') {
      const product = await manager.findOne(Product, {
        select: { name: true, slug: true },
        where: { id: card.id, artisanId: thread.artisanId, status: 'visible' },
      });
      if (product) snapshot = { title: product.name, link: `/hoa/${product.slug}` };
    } else if (card.type === 'batch') {
      const batch = await manager.findOne(Batch, {
        select: { name: true, code: true },
        where: { id: card.id, artisanId: thread.artisanId, status: In(['published', 'closed']) },
      });
      if (batch) snapshot = { title: batch.name, link: `/lo/${batch.code}` };
    } else {
      const bid = await manager.findOne(Bid, {
        select: { id: true, requestId: true, deliverableOn: true },
        where: {
          id: card.id,
          artisanId: thread.artisanId,
          requestId: thread.contextId,
          status: In(['submitted', 'chosen']),
        },
      });
      const request =
        bid &&
        (await manager.findOne(QuotationRequest, {
          select: { id: true, code: true },
          where: { id: bid.requestId },
        }));
      if (bid && request)
        snapshot = {
          title: `Chào giá ${request.code}`,
          link: `/yeu-cau-bao-gia/${request.id}`,
          note: bid.deliverableOn,
        };
    }
    if (!snapshot) throw notFound('Không tìm thấy nội dung để đính kèm.');
    return { ...snapshot, type: card.type };
  }

  async send(user: AuthUser, id: string, dto: SendMessageDto) {
    return this.atomic((manager) => this.sendIn(manager, user, id, dto));
  }

  private async sendIn(manager: EntityManager, user: AuthUser, id: string, dto: SendMessageDto) {
    const thread = await this.thread(manager, user, id, true);
    if (!dto.body && !dto.card)
      throw invalid({ body: ['Vui lòng nhập tin nhắn hoặc chọn thẻ đính kèm.'] });
    const card = await this.card(manager, thread, dto.card);
    // Mốc thời gian luôn lớn hơn tin trước ít nhất 1 ms để thứ tự (createdAt, id) ổn định.
    const now = this.clock.now();
    const createdAt = thread.lastMessageAt
      ? new Date(Math.max(now.getTime(), thread.lastMessageAt.getTime() + 1))
      : now;
    const inserted = await manager.insert(MessageEntity, {
      conversationId: id,
      senderId: user.id,
      senderRole: user.role,
      body: dto.body,
      cardJson: card ?? undefined,
      createdAt,
    });
    const message = await manager.findOneByOrFail(MessageEntity, {
      id: inserted.identifiers[0]!.id as string,
    });
    await manager.update(ConversationEntity, { id }, { lastMessageAt: message.createdAt });
    await this.notify(manager, id);
    return message;
  }

  async revise(user: AuthUser, id: string, messageId: string, version: number, body?: string) {
    return this.atomic((manager) => this.reviseIn(manager, user, id, messageId, version, body));
  }

  private async reviseIn(
    manager: EntityManager,
    user: AuthUser,
    id: string,
    messageId: string,
    version: number,
    body?: string,
  ) {
    await this.thread(manager, user, id, true);
    const message = await this.message(manager, messageId, true);
    if (message.conversationId !== id || message.senderId !== user.id) throw notFound();
    if (message.recalledAt || message.version !== version)
      throw conflict('Tin nhắn đã thay đổi.', 'MESSAGE_CHANGED');
    const now = this.clock.now();
    if (body !== undefined) {
      if (!canEditMessage(message.createdAt, now))
        throw conflict('Đã hết 5 phút để sửa tin nhắn.', 'MESSAGE_EDIT_EXPIRED');
      if (!body && !message.cardJson) throw invalid({ body: ['Vui lòng nhập tin nhắn.'] });
      await manager.insert(MessageRevision, {
        messageId: message.id,
        version: message.version,
        body: message.body,
        createdAt: now,
      });
      await manager.update(
        MessageEntity,
        { id: messageId },
        { body, editedAt: now, version: () => 'version + 1' },
      );
    } else {
      await manager.update(
        MessageEntity,
        { id: messageId },
        { recalledAt: now, version: () => 'version + 1' },
      );
    }
    await this.notify(manager, id);
    return { version: version + 1 };
  }

  async read(user: AuthUser, id: string, messageId: string) {
    const manager = this.manager();
    await this.thread(manager, user, id);
    const message = await this.message(manager, messageId);
    if (message.conversationId !== id) throw notFound();
    // Mốc đã đọc chỉ tiến, không lùi. Bước 1 nâng mốc cũ hơn (nguyên tử, `affected` cho biết có đổi);
    // bước 2 tạo dòng đầu tiên. Hai lần đọc đầu đồng thời cùng thấy "chưa có" thì chỉ một lần chèn thắng,
    // lần kia chỉ thừa một gợi ý SSE (người nhận luôn đọc lại dữ liệu thật).
    const key = { conversationId: id, accountId: user.id };
    const advanced = await manager.update(
      ConversationRead,
      { ...key, lastReadAt: LessThan(message.createdAt) },
      { lastReadAt: message.createdAt },
    );
    let changed = (advanced.affected ?? 0) > 0;
    if (!changed && !(await manager.existsBy(ConversationRead, key))) {
      await manager
        .createQueryBuilder()
        .insert()
        .into(ConversationRead)
        .values({ ...key, lastReadAt: message.createdAt })
        .orIgnore()
        .execute();
      changed = true;
    }
    if (changed) await this.notify(manager, id);
    return { read: true };
  }

  private async notify(manager: EntityManager, threadId: string) {
    await this.feed.publish(manager, INBOX_CHANNEL, threadId);
  }

  async recipientAccountIds(threadId: string): Promise<string[]> {
    const manager = this.database.manager;
    const row = await manager.findOne(ConversationEntity, {
      select: { contextType: true, buyerId: true, artisanId: true },
      where: { id: threadId },
    });
    if (!row) return [];
    const recipients = new Set<string>();
    const buyer = await manager.findOne(Account, {
      select: { id: true },
      where: { id: row.buyerId, status: 'active' },
    });
    if (buyer) recipients.add(buyer.id);
    // Chủ nhà vườn đang hoạt động, cùng nhân viên chưa bị thu hồi (tài khoản `active`, chủ còn `active`).
    const [owners, staff] = await Promise.all([
      manager
        .createQueryBuilder(ArtisanProfile, 'f')
        .innerJoin(Account, 'a', 'a.id = f.accountId')
        .select('f.accountId', 'accountId')
        .where(`f.id = :farm AND ${activeFarmSql('f', 'a')}`, { farm: row.artisanId })
        .getRawMany<{ accountId: string }>(),
      manager
        .createQueryBuilder(FarmStaff, 'fs')
        .innerJoin(Account, 'a', 'a.id = fs.accountId')
        .innerJoin(ArtisanProfile, 'f', 'f.id = fs.artisanId')
        .innerJoin(Account, 'o', 'o.id = f.accountId')
        .select('fs.accountId', 'accountId')
        .where("fs.artisanId = :farm AND fs.revokedAt IS NULL AND a.status = 'active'", {
          farm: row.artisanId,
        })
        .andWhere(activeFarmSql('f', 'o'))
        .getRawMany<{ accountId: string }>(),
    ]);
    for (const member of [...owners, ...staff]) recipients.add(member.accountId);
    if (mediatorContext(row.contextType as ContextType)) {
      const mediators = await manager.find(Account, {
        select: { id: true },
        where: { role: In(MEDIATORS as Account['role'][]), status: 'active' },
      });
      for (const mediator of mediators) recipients.add(mediator.id);
    }
    return [...recipients];
  }

  async streamSession(user: AuthUser) {
    const account = await this.database
      .createQueryBuilder(Session, 's')
      .innerJoin(Account, 'a', 'a.id = s.accountId')
      .select('a.role', 'role')
      .where("s.id = :sessionId AND a.id = :accountId AND a.status = 'active'", {
        sessionId: user.sessionId,
        accountId: user.id,
      })
      .andWhere('s.lastActiveAt >= :since', {
        since: new Date(this.clock.now().getTime() - SESSION_IDLE_MS),
      })
      .getRawOne<{ role: AuthUser['role'] }>();
    if (!account) return null;
    // Luồng SSE không đi qua guard sau khi kết nối nên phải nạp lại cả vai trò lẫn nhà vườn.
    const farm =
      account.role === 'member' ? await loadFarmMembership(this.database.manager, user.id) : null;
    return { ...user, role: account.role, farm };
  }

  async streamEvent(user: AuthUser, threadId?: string) {
    if (threadId) {
      try {
        await this.thread(this.database.manager, user, threadId);
      } catch (error) {
        if (
          error instanceof Error &&
          'getStatus' in error &&
          typeof error.getStatus === 'function' &&
          [403, 404].includes(error.getStatus())
        )
          return null;
        throw error;
      }
    }
    const { unread } = await this.list(user);
    return { conversationId: threadId ?? null, unread };
  }
}
