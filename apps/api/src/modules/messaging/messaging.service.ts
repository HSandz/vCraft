import { CHANGE_FEED, type ChangeFeed } from '../../database/dialect/database-dialect.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { activeFarmSql, assertNotOwnFarm, loadFarmMembership } from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { SESSION_IDLE_MS } from '../auth/auth.types.js';
import { MediaService } from '../media/media.service.js';
import { writeManager } from '../operations/idempotency.js';
import type { ContextType, ConversationDto, SendMessageDto } from './messaging.dto.js';

const PHOTO_OWNER = 'message-image';
const MEDIATORS = ['admin', 'super_admin', 'coordinator', 'moderator'];
const EDIT_WINDOW_MS = 5 * 60_000;
export const INBOX_CHANNEL = 'vbloom_inbox';

interface Conversation {
  id: string;
  contextType: ContextType;
  contextId: string;
  buyerId: string;
  artisanId: string;
  buyerName: string;
  farmName: string;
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

const threadQuery = `SELECT c.*, a."fullName" AS "buyerName", f.name AS "farmName"
  FROM conversations c JOIN accounts a ON a.id = c."buyerId"
  JOIN artisan_profiles f ON f.id = c."artisanId"`;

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
    const [row] = await manager.query<Conversation[]>(
      `${threadQuery} WHERE c.id = $1 ${lock ? 'FOR UPDATE OF c' : ''}`,
      [id],
    );
    if (!row) throw notFound('Không tìm thấy hội thoại.');
    const allowed =
      row.buyerId === user.id ||
      (isMediator(user.role) && mediatorContext(row.contextType)) ||
      (await this.farmId(manager, user)) === row.artisanId;
    if (!allowed) throw notFound('Không tìm thấy hội thoại.');
    return row;
  }

  private async message(manager: EntityManager, id: string, lock = false) {
    const [row] = await manager.query<Message[]>(
      `SELECT m.*, a."fullName" AS "senderName" FROM messages m
       JOIN accounts a ON a.id = m."senderId" WHERE m.id = $1 ${lock ? 'FOR UPDATE OF m' : ''}`,
      [id],
    );
    if (!row) throw notFound('Không tìm thấy tin nhắn.');
    return row;
  }

  async open(user: AuthUser, dto: ConversationDto) {
    const manager = this.manager();
    const farmId = await this.farmId(manager, user);
    // Thành viên có thể vừa mua vừa bán: "hỏi nhà vườn" luôn là phía mua; ngữ cảnh khác dùng nhà vườn mình nếu không chỉ định.
    const requestedFarm =
      dto.contextType === 'farm_inquiry' ? dto.contextId : (dto.artisanId ?? farmId);
    const params = [dto.contextId, requestedFarm];
    const queries: Record<ContextType, string> = {
      farm_inquiry: `SELECT NULL::uuid AS "buyerId", f.id AS "artisanId" FROM artisan_profiles f
        JOIN accounts a ON a.id = f."accountId"
        WHERE f.id = $1 AND f.id = $2 AND ${activeFarmSql('f', 'a')}`,
      rfq_thread: `SELECT q."buyerId", i."artisanId" FROM quotation_invitations i
        JOIN quotation_requests q ON q.id = i."requestId"
        JOIN artisan_profiles f ON f.id = i."artisanId" JOIN accounts a ON a.id = f."accountId"
        WHERE q.id = $1 AND i."artisanId" = $2 AND i."declinedAt" IS NULL AND ${activeFarmSql('f', 'a')}`,
      order_thread: `SELECT DISTINCT q."buyerId", a."artisanId",false AS "retailOrder" FROM allocations a
        JOIN orders o ON o.id = a."orderId" JOIN quotation_requests q ON q.id = o."requestId"
        WHERE o.id = $1 AND a."artisanId" = $2
       UNION ALL SELECT r."buyerId",r."artisanId",true AS "retailOrder" FROM retail_orders r
         WHERE r.id = $1 AND ($2::uuid IS NULL OR r."artisanId" = $2)`,
      dispute_thread: `SELECT d."buyerId", COALESCE(a."artisanId",r."artisanId") AS "artisanId" FROM disputes d
        LEFT JOIN allocations a ON a.id = d."allocationId" LEFT JOIN retail_orders r ON r.id = d."retailOrderId"
        WHERE d.id = $1 AND ($2::uuid IS NULL OR COALESCE(a."artisanId",r."artisanId") = $2)
        AND d.status <> 'draft'`,
    };
    type Context = { buyerId: string | null; artisanId: string; retailOrder?: boolean };
    let [context] = await manager.query<Context[]>(queries[dto.contextType], params);
    // Chủ/nhân viên vườn mở hội thoại về đơn lẻ hoặc khiếu nại mà mình là khách mua: không chỉ định
    // nhà vườn thì phép lọc theo nhà vườn mình không khớp; thử lại không lọc, phía mua được xét bên dưới.
    if (
      !context &&
      !dto.artisanId &&
      farmId &&
      (dto.contextType === 'order_thread' || dto.contextType === 'dispute_thread')
    ) {
      [context] = await manager.query<Context[]>(queries[dto.contextType], [dto.contextId, null]);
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
    const values = [dto.contextType, dto.contextId, context.buyerId ?? user.id, context.artisanId];
    await manager.query(
      `INSERT INTO conversations ("contextType","contextId","buyerId","artisanId","retailOrder")
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [...values, context.retailOrder === true],
    );
    const [thread] = await manager.query<Conversation[]>(
      `${threadQuery} WHERE c."contextType" = $1 AND c."contextId" = $2 AND c."buyerId" = $3 AND c."artisanId" = $4`,
      values,
    );
    return thread;
  }

  async list(user: AuthUser) {
    const manager = this.manager();
    const items = await manager.query<(Conversation & { unread: number })[]>(
      `SELECT c.*, a."fullName" AS "buyerName", f.name AS "farmName",
        (SELECT count(*)::int FROM messages m WHERE m."conversationId" = c.id AND m."senderId" <> $1
          AND (r."lastReadAt" IS NULL OR m."createdAt" > r."lastReadAt")) AS unread
       FROM conversations c JOIN accounts a ON a.id = c."buyerId"
       JOIN artisan_profiles f ON f.id = c."artisanId"
       LEFT JOIN conversation_reads r ON r."conversationId" = c.id AND r."accountId" = $1
       WHERE c."buyerId" = $1 OR c."artisanId" = $2 OR ($3 AND c."contextType" IN ('order_thread','dispute_thread'))
       ORDER BY coalesce(c."lastMessageAt",c."createdAt") DESC,c.id LIMIT 100`,
      [user.id, await this.farmId(manager, user), isMediator(user.role)],
    );
    return { items, unread: items.reduce((sum, item) => sum + item.unread, 0) };
  }

  async detail(user: AuthUser, id: string, before?: string) {
    const manager = this.manager();
    const thread = await this.thread(manager, user, id);
    const rows = await manager.query<Message[]>(
      `SELECT m.*, a."fullName" AS "senderName" FROM messages m JOIN accounts a ON a.id = m."senderId"
       WHERE m."conversationId" = $1 AND ($2::uuid IS NULL OR (m."createdAt",m.id) <
         (SELECT p."createdAt",p.id FROM messages p WHERE p.id = $2 AND p."conversationId" = $1))
       ORDER BY m."createdAt" DESC,m.id DESC LIMIT 51`,
      [id, before ?? null],
    );
    const page = rows.slice(0, 50);
    const audit = isMediator(user.role);
    const photos = await this.media.forOwners(
      PHOTO_OWNER,
      page.map((m) => m.id),
    );
    const versions =
      audit && page.length
        ? await manager.query<
            { messageId: string; version: number; body: string; createdAt: Date }[]
          >(
            'SELECT * FROM message_revisions WHERE "messageId" = ANY($1::uuid[]) ORDER BY version',
            [page.map((m) => m.id)],
          )
        : [];
    const reads = await manager.query<{ accountId: string; lastReadAt: Date }[]>(
      'SELECT "accountId","lastReadAt" FROM conversation_reads WHERE "conversationId" = $1',
      [id],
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
      manager.query(
        `SELECT id,name AS label FROM products WHERE "artisanId" = $1
        AND status = 'visible' ORDER BY name,id LIMIT 100`,
        [thread.artisanId],
      ),
      manager.query(
        `SELECT id,code || ' · ' || name AS label FROM batches WHERE "artisanId" = $1
        AND status IN ('published','closed') ORDER BY "updatedAt" DESC,id LIMIT 100`,
        [thread.artisanId],
      ),
      thread.contextType === 'rfq_thread'
        ? manager.query(
            `SELECT b.id,'Chào giá ' || q.code AS label FROM bids b JOIN quotation_requests q ON q.id = b."requestId"
         WHERE b."artisanId" = $1 AND b."requestId" = $2 AND b.status IN ('submitted','chosen')`,
            [thread.artisanId, thread.contextId],
          )
        : [],
    ]);
    return { product: products, batch: batches, bid: bids };
  }

  private async card(manager: EntityManager, thread: Conversation, card: SendMessageDto['card']) {
    if (!card) return null;
    const queries = {
      product: `SELECT name AS title, '/hoa/' || slug AS link FROM products
        WHERE id = $1 AND "artisanId" = $2 AND status = 'visible'`,
      batch: `SELECT name AS title, '/lo/' || code AS link FROM batches
        WHERE id = $1 AND "artisanId" = $2 AND status IN ('published','closed')`,
      bid: `SELECT 'Chào giá ' || q.code AS title, '/yeu-cau-bao-gia/' || q.id AS link,
        b."deliverableOn"::text AS note FROM bids b JOIN quotation_requests q ON q.id = b."requestId"
        WHERE b.id = $1 AND b."artisanId" = $2 AND b."requestId" = $3 AND b.status IN ('submitted','chosen')`,
    };
    if (card.type === 'bid' && thread.contextType !== 'rfq_thread')
      throw notFound('Không tìm thấy chào giá.');
    const [snapshot] = await manager.query(queries[card.type], [
      card.id,
      thread.artisanId,
      ...(card.type === 'bid' ? [thread.contextId] : []),
    ]);
    if (!snapshot) throw notFound('Không tìm thấy nội dung để đính kèm.');
    return { ...snapshot, type: card.type };
  }

  async send(user: AuthUser, id: string, dto: SendMessageDto) {
    const manager = this.manager();
    const thread = await this.thread(manager, user, id, true);
    if (!dto.body && !dto.card)
      throw invalid({ body: ['Vui lòng nhập tin nhắn hoặc chọn thẻ đính kèm.'] });
    const card = await this.card(manager, thread, dto.card);
    const [message] = await manager.query<Message[]>(
      `INSERT INTO messages ("conversationId","senderId","senderRole",body,"cardJson","createdAt")
       VALUES ($1,$2,$3,$4,$5,GREATEST($6::timestamptz,$7::timestamptz + interval '1 millisecond'))
       RETURNING *`,
      [id, user.id, user.role, dto.body, card, this.clock.now(), thread.lastMessageAt],
    );
    await manager.query('UPDATE conversations SET "lastMessageAt" = $2 WHERE id = $1', [
      id,
      message.createdAt,
    ]);
    await this.notify(manager, id);
    return message;
  }

  async revise(user: AuthUser, id: string, messageId: string, version: number, body?: string) {
    const manager = this.manager();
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
      await manager.query(
        'INSERT INTO message_revisions ("messageId",version,body,"createdAt") VALUES ($1,$2,$3,$4)',
        [message.id, message.version, message.body, now],
      );
      await manager.query(
        'UPDATE messages SET body = $2, "editedAt" = $3, version = version + 1 WHERE id = $1',
        [messageId, body, now],
      );
    } else {
      await manager.query(
        'UPDATE messages SET "recalledAt" = $2, version = version + 1 WHERE id = $1',
        [messageId, now],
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
    const rows = await manager.query(
      `INSERT INTO conversation_reads ("conversationId","accountId","lastReadAt") VALUES ($1,$2,$3)
       ON CONFLICT ("conversationId","accountId") DO UPDATE SET "lastReadAt" = EXCLUDED."lastReadAt"
       WHERE conversation_reads."lastReadAt" < EXCLUDED."lastReadAt" RETURNING "lastReadAt"`,
      [id, user.id, message.createdAt],
    );
    if (rows.length) await this.notify(manager, id);
    return { read: true };
  }

  private async notify(manager: EntityManager, threadId: string) {
    await this.feed.publish(manager, INBOX_CHANNEL, threadId);
  }

  async recipientAccountIds(threadId: string): Promise<string[]> {
    const [row] = await this.database.query<
      { contextType: ContextType; buyerId: string; artisanId: string }[]
    >('SELECT "contextType","buyerId","artisanId" FROM conversations WHERE id = $1', [threadId]);
    if (!row) return [];
    const recipients = new Set<string>();
    const [buyer] = await this.database.query<{ id: string }[]>(
      "SELECT id FROM accounts WHERE id = $1 AND status = 'active'",
      [row.buyerId],
    );
    if (buyer) recipients.add(buyer.id);
    const farmAccounts = await this.database.query<{ accountId: string }[]>(
      `SELECT f."accountId" FROM artisan_profiles f JOIN accounts a ON a.id = f."accountId"
       WHERE f.id = $1 AND ${activeFarmSql('f', 'a')}
       UNION
       SELECT fs."accountId" FROM farm_staff fs JOIN accounts a ON a.id = fs."accountId"
       JOIN artisan_profiles f ON f.id = fs."artisanId" JOIN accounts o ON o.id = f."accountId"
       WHERE fs."artisanId" = $1 AND fs."revokedAt" IS NULL AND a.status = 'active'
         AND ${activeFarmSql('f', 'o')}`,
      [row.artisanId],
    );
    for (const member of farmAccounts) recipients.add(member.accountId);
    if (mediatorContext(row.contextType)) {
      const mediators = await this.database.query<{ id: string }[]>(
        "SELECT id FROM accounts WHERE role = ANY($1::text[]) AND status = 'active'",
        [MEDIATORS],
      );
      for (const mediator of mediators) recipients.add(mediator.id);
    }
    return [...recipients];
  }

  async streamSession(user: AuthUser) {
    const [account] = await this.database.query<{ role: AuthUser['role'] }[]>(
      `SELECT a.role FROM sessions s JOIN accounts a ON a.id = s."accountId"
       WHERE s.id = $1 AND a.id = $2 AND a.status = 'active' AND s."lastActiveAt" >= $3`,
      [user.sessionId, user.id, new Date(this.clock.now().getTime() - SESSION_IDLE_MS)],
    );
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
