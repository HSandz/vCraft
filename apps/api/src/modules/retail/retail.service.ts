import { codAllowed, groupBy } from './retail-rules.js';
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound, unprocessable } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import {
  assertNotOwnFarm,
  assertTradingFarms,
  resolveFarmProfile,
} from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { open, safeEqual, seal } from '../auth/factor-crypto.js';
import { SavedAddress } from '../auth/profile.entity.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { commitSideEffect, registerAfterCommit, writeManager } from '../operations/idempotency.js';
import { lockBatchesOrdered } from '../orders/batch-capacity.js';
import { PaymentsService } from '../payments/payments.service.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import {
  cartRevision,
  CartService,
  OWN_FARM_CART_MESSAGE,
  groupCart,
  shippingFeeVnd,
} from './cart.service.js';
import type { CheckoutDto, RetailDeliveryDto } from './retail.dto.js';
import { RetailSettlementService, type RetailOrderRow } from './retail-settlement.service.js';

const POD_OWNER = 'retail-pod';
const MINUTE = 60_000;
const INSPECTION = 24 * 60 * MINUTE;

/** Một dòng ở tổng quan khách mua; `total` là số dòng khớp trước khi cắt LIMIT. */
type DashboardRow = Record<string, unknown> & { id: string; total: number };

interface CartLine {
  cartId: string;
  variantId: string;
  batchId: string | null;
  quantity: number;
}
interface OrderItem {
  productId: string;
  variantId: string;
  batchId: string | null;
  titleSnapshot: string;
  unitSnapshot: string;
  quantity: number;
  lineTotalVnd: string;
  unitPriceVnd: string;
  isSample: boolean;
}

@Injectable()
export class RetailService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly cart: CartService,
    private readonly payments: PaymentsService,
    private readonly accounting: RetailSettlementService,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly metrics: FarmMetricsService,
    private readonly notifications: NotificationsService,
  ) {
    media.register({
      type: POD_OWNER,
      visibility: 'private',
      maxImages: 5,
      assertView: async (user, id) => {
        if (!user) throw notFound();
        await this.authorize(
          this.database.manager,
          user,
          await this.order(this.database.manager, id),
        );
      },
      assertManage: async (user, id) => {
        await this.assertPod(this.database.manager, user, id);
      },
      lock: (manager, user, id) => this.assertPod(manager, user, id, true),
    });
  }

  private tx<T>(command: (manager: EntityManager) => Promise<T>) {
    const manager = writeManager();
    return manager ? command(manager) : this.database.transaction(command);
  }

  private async order(manager: EntityManager, id: string, lock = false) {
    const [order] = await manager.query<RetailOrderRow[]>(
      'SELECT * FROM retail_orders WHERE id = $1' + (lock ? ' FOR UPDATE' : ''),
      [id],
    );
    if (!order) throw notFound('Không tìm thấy đơn bán lẻ.');
    return order;
  }

  private async authorize(
    manager: EntityManager,
    user: AuthUser,
    order: RetailOrderRow,
    farmOnly = false,
  ) {
    if (user.role !== 'member') throw forbidden();
    // Một thành viên có thể vừa là người mua đơn này vừa là nhà vườn của đơn khác: kiểm tra từng phía.
    if (!farmOnly && order.buyerId === user.id) return;
    if (user.farm && (await resolveFarmProfile(manager, user)).profile.id === order.artisanId)
      return;
    throw notFound('Không tìm thấy đơn bán lẻ.');
  }

  private async assertPod(manager: EntityManager, user: AuthUser, id: string, lock = false) {
    const order = await this.order(manager, id, lock);
    await this.authorize(manager, user, order, true);
    if (order.status !== 'in_transit') throw conflict('Chỉ bổ sung ảnh khi đơn đang giao.');
  }

  async checkout(user: AuthUser, dto: CheckoutDto, ip: string) {
    if (!user.emailVerifiedAt)
      throw forbidden('Vui lòng xác minh email trước khi thanh toán.', 'EMAIL_NOT_VERIFIED');
    let remoteMeta: {
      checkoutGroupId: string;
      paymentTransactionId: string;
      provider: Exclude<CheckoutDto['paymentMethod'], 'cod'>;
      reference: string;
      amount: string;
    } | null = null;
    let removedLines: CartLine[] = [];
    const result = await this.tx(async (manager) => {
      const address = await manager.findOne(SavedAddress, {
        where: { id: dto.addressId, accountId: user.id },
        lock: { mode: 'pessimistic_read' },
      });
      if (!address) throw invalid({ addressId: ['Chọn địa chỉ giao hàng đã lưu.'] });
      const cartId = await this.cart.lock(manager, { accountId: user.id }, false);
      if (!cartId) throw conflict('Giỏ hàng đang trống.', 'CART_EMPTY');
      const initial = await this.cart.rows(manager, cartId);
      if (!initial.length) throw conflict('Giỏ hàng đang trống.', 'CART_EMPTY');
      // QT-TK-11: không tự mua sản phẩm của nhà vườn mình.
      for (const line of initial) assertNotOwnFarm(user, line.artisanId, OWN_FARM_CART_MESSAGE);
      await assertTradingFarms(
        manager,
        initial.map((row) => row.artisanId),
      );
      await this.lockStock(manager, initial);
      // Giá có thể nằm trên sản phẩm khi quy cách không có giá riêng.
      await manager.query(
        'SELECT id FROM products WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE',
        [initial.map((row) => row.productId)],
      );
      const rows = await this.cart.rows(manager, cartId);
      const snapshot = JSON.stringify([
        address.recipientName,
        address.recipientPhone,
        address.address,
        address.ward,
        address.district,
      ]);
      if (cartRevision(rows) !== dto.revision || dto.addressSnapshot !== snapshot)
        throw conflict(
          'Giỏ hàng, giá hoặc địa chỉ đã thay đổi. Vui lòng kiểm tra lại trước khi đặt mua.',
          'CHECKOUT_CHANGED',
        );
      const variantTotals = groupBy(rows, (r) => r.variantId);
      const batchTotals = groupBy(
        rows.filter((row) => row.batchId),
        (row) => row.batchId!,
      );
      for (const row of rows) {
        const batchQuantity = row.batchId
          ? batchTotals.get(row.batchId)!.reduce((sum, line) => sum + line.quantity, 0)
          : 0;
        if (
          !row.available ||
          row.stockQty < variantTotals.get(row.variantId)!.reduce((n, r) => n + r.quantity, 0) ||
          (row.batchAvailable !== null && batchQuantity > row.batchAvailable)
        )
          throw conflict(
            'Một mặt hàng không đủ tồn kho. Hãy điều chỉnh giỏ hàng.',
            'INSUFFICIENT_STOCK',
            {
              variantId: row.variantId,
              availableQty: Math.min(row.stockQty, row.batchAvailable ?? row.stockQty),
            },
          );
      }
      const groups = groupCart(rows);
      const total = groups.reduce(
        (sum, group) => sum + BigInt(group.subtotalVnd) + shippingFeeVnd,
        0n,
      );
      const cod = dto.paymentMethod === 'cod';
      if (
        cod &&
        !codAllowed(
          total,
          groups.map((group) => group.codEnabled),
        )
      )
        throw conflict(
          'Đơn thu hộ tối đa 2.000.000 đồng và cần tất cả nhà vườn hỗ trợ.',
          'COD_NOT_ALLOWED',
        );
      const now = this.clock.now();
      const expiry = cod ? null : new Date(now.getTime() + 30 * MINUTE);
      const [checkout] = await manager.query<{ id: string }[]>(
        'INSERT INTO retail_checkout_groups ("buyerId") VALUES ($1) RETURNING id',
        [user.id],
      );
      const orders: RetailOrderRow[] = [];
      for (const group of groups) {
        const [order] = await manager.query<RetailOrderRow[]>(
          `INSERT INTO retail_orders ("buyerId","artisanId","checkoutGroupId",status,"paymentMethod","deliveryAddressSnapshot",
           "timeSlot","subtotalVnd","shippingFeeVnd","totalVnd","isSampleOrder","paymentExpiresAt","createdAt")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
          [
            user.id,
            group.artisanId,
            checkout!.id,
            cod ? 'confirmed' : 'pending_payment',
            dto.paymentMethod,
            address,
            dto.timeSlot,
            group.subtotalVnd,
            shippingFeeVnd.toString(),
            (BigInt(group.subtotalVnd) + shippingFeeVnd).toString(),
            group.items.some((item) => item.isSampleBox),
            expiry,
            now,
          ],
        );
        orders.push(order!);
        await this.history.record(manager, {
          entityType: 'retail_order',
          entityId: order!.id,
          from: null,
          to: order!.status,
          actorId: user.id,
        });
        for (const item of group.items) {
          const linePrice = BigInt(item.currentPrice!);
          await manager.query(
            `INSERT INTO retail_order_items ("retailOrderId","productId","variantId","batchId","titleSnapshot","unitSnapshot","unitPriceVnd",quantity,"lineTotalVnd","isSample")
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [
              order!.id,
              item.productId,
              item.variantId,
              item.batchId,
              item.productName + ' · ' + item.label,
              item.unit,
              linePrice.toString(),
              item.quantity,
              (linePrice * BigInt(item.quantity)).toString(),
              item.isSampleBox,
            ],
          );
        }
      }
      for (const row of rows) {
        await manager.query(
          'UPDATE product_variants SET "stockQty" = "stockQty" - $2 WHERE id = $1',
          [row.variantId, row.quantity],
        );
        if (row.batchId)
          await manager.query(
            'UPDATE batches SET "reservedQty" = "reservedQty" + $2 WHERE id = $1',
            [row.batchId, row.quantity],
          );
      }
      let payment = null;
      if (dto.paymentMethod !== 'cod') {
        const reference = this.payments.newReference(
          dto.paymentMethod,
          () => 'VBLOOM-BL-' + randomBytes(9).toString('hex').toUpperCase(),
        );
        const redirect = await this.payments.prepareLocalCheckout(
          dto.paymentMethod,
          reference,
          total.toString(),
          '/don-mua',
          now,
          expiry!,
          ip,
        );
        const [intent] = await manager.query<
          {
            id: string;
            provider: string;
            amountVnd: string;
            paymentRef: string;
            expiresAt: Date;
          }[]
        >(
          `INSERT INTO payment_transactions ("retailCheckoutGroupId",provider,type,status,"amountVnd","paymentRef","expiresAt","actorId","checkoutJson")
            VALUES ($1,$2,'full','initiated',$3,$4,$5,$6,$7) RETURNING id,provider,"amountVnd","paymentRef","expiresAt"`,
          [
            checkout!.id,
            dto.paymentMethod,
            total.toString(),
            reference,
            expiry,
            user.id,
            redirect.pendingRemoteCheckout ? null : redirect,
          ],
        );
        if (redirect.pendingRemoteCheckout) {
          remoteMeta = {
            checkoutGroupId: checkout!.id,
            paymentTransactionId: intent!.id,
            provider: dto.paymentMethod,
            reference,
            amount: total.toString(),
          };
        }
        payment = { ...intent, ...redirect };
      }
      if (remoteMeta)
        removedLines = await manager.query<CartLine[]>(
          'SELECT "cartId","variantId","batchId",quantity FROM cart_items WHERE "cartId" = $1',
          [cartId],
        );
      await manager.query('DELETE FROM cart_items WHERE "cartId" = $1', [cartId]);
      await manager.query('UPDATE carts SET "updatedAt" = $2 WHERE id = $1', [cartId, now]);
      return {
        checkoutGroupId: checkout!.id,
        payment,
        orders: orders.map(({ id, code, artisanId, status, totalVnd }) => ({
          id,
          code,
          artisanId,
          status,
          totalVnd,
        })),
      };
    });
    if (remoteMeta) {
      const meta = remoteMeta as {
        checkoutGroupId: string;
        paymentTransactionId: string;
        provider: Exclude<CheckoutDto['paymentMethod'], 'cod'>;
        reference: string;
        amount: string;
      };
      const finalize = async (committed: typeof result) => {
        try {
          const remote = await this.payments.completeRemoteCheckout(
            meta.paymentTransactionId,
            meta.provider,
            meta.reference,
            meta.amount,
            '/don-mua',
          );
          const paymentRest = { ...committed.payment! };
          delete paymentRest.pendingRemoteCheckout;
          return { ...committed, payment: { ...paymentRest, ...remote } };
        } catch (error) {
          await this.compensateCheckoutFailure(meta.checkoutGroupId, removedLines);
          throw error;
        }
      };
      if (writeManager()) {
        registerAfterCommit(finalize);
        return result;
      }
      return finalize(result);
    }
    return result;
  }

  /** Cổng thanh toán không tạo được phiên: trả tồn kho, hủy đơn và trả lại giỏ để khách thử lại. */
  private async compensateCheckoutFailure(checkoutGroupId: string, cartLines: CartLine[]) {
    await this.database.transaction(async (manager) => {
      await this.accounting.lockGroup(manager, checkoutGroupId);
      const rows = await manager.query<RetailOrderRow[]>(
        `SELECT * FROM retail_orders WHERE "checkoutGroupId" = $1 AND status = 'pending_payment'
         ORDER BY "artisanId" FOR UPDATE`,
        [checkoutGroupId],
      );
      if (!rows.length) return;
      const items: OrderItem[] = [];
      for (const row of rows) items.push(...(await this.items(manager, row.id)));
      await this.lockStock(manager, items);
      for (const item of items) {
        await manager.query(
          'UPDATE product_variants SET "stockQty" = "stockQty" + $2 WHERE id = $1',
          [item.variantId, item.quantity],
        );
        if (item.batchId)
          await manager.query(
            'UPDATE batches SET "reservedQty" = "reservedQty" - $2 WHERE id = $1',
            [item.batchId, item.quantity],
          );
      }
      for (const row of rows) await this.accounting.transition(manager, row, 'cancelled', null);
      // Dòng khách đã tự thêm lại trong lúc chờ thì giữ nguyên số lượng mới.
      for (const line of cartLines)
        await manager.query(
          `INSERT INTO cart_items ("cartId","variantId","batchId",quantity) VALUES ($1,$2,$3,$4)
           ON CONFLICT ("cartId","variantId","batchId") DO NOTHING`,
          [line.cartId, line.variantId, line.batchId, line.quantity],
        );
    });
  }

  private async lockStock(
    manager: EntityManager,
    items: { variantId: string; batchId: string | null }[],
  ) {
    await manager.query(
      'SELECT id FROM product_variants WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
      [items.map((item) => item.variantId)],
    );
    await lockBatchesOrdered(
      manager,
      items.flatMap((item) => (item.batchId ? [item.batchId] : [])),
    );
  }

  async list(user: AuthUser, farm: boolean) {
    const manager = this.database.manager;
    const column = farm ? '"artisanId"' : '"buyerId"';
    const owner = farm ? (await resolveFarmProfile(manager, user)).profile.id : user.id;
    const items = await manager.query<{ coverId: string | null; id: string; titles: string[] }[]>(
      `SELECT r.id,r.code,r.status,r.version,r."totalVnd",r."isSampleOrder",r."createdAt",r."timeSlot",f.name AS "farmName",
       (SELECT array_agg(i."titleSnapshot" ORDER BY i.id) FROM retail_order_items i WHERE i."retailOrderId"=r.id) AS titles,
       (SELECT p.id FROM retail_order_items i JOIN products p ON p.id=i."productId"
         WHERE i."retailOrderId"=r.id AND p.status='visible' AND f."publicReady" AND f.status='active' AND a.status='active'
         ORDER BY i.id LIMIT 1) AS "coverId"
       FROM retail_orders r JOIN artisan_profiles f ON f.id = r."artisanId" JOIN accounts a ON a.id=f."accountId"
       WHERE r.${column} = $1 ORDER BY r."createdAt" DESC,r.id LIMIT 100`,
      [owner],
    );
    const ids = [...new Set(items.flatMap((row) => (row.coverId ? [row.coverId] : [])))];
    const images = ids.length ? await this.media.forOwners('product', ids) : new Map();
    return {
      items: items.map(({ coverId, ...row }) => ({
        ...row,
        thumbnail: coverId ? (images.get(coverId)?.[0]?.thumb ?? null) : null,
      })),
    };
  }

  private items(manager: EntityManager, id: string) {
    return manager.query<OrderItem[]>(
      'SELECT i.*,b.code AS "batchCode" FROM retail_order_items i LEFT JOIN batches b ON b.id=i."batchId" WHERE i."retailOrderId" = $1 ORDER BY i.id',
      [id],
    );
  }

  async detail(user: AuthUser, id: string) {
    const manager = writeManager() ?? this.database.manager;
    const order = await this.order(manager, id);
    await this.authorize(manager, user, order);
    const buyer = user.role === 'member' && order.buyerId === user.id;
    const otp =
      buyer && order.otpAttempts < 5 && order.status === 'in_transit' && order.otpEncrypted
        ? open(this.otpKey(), order.otpEncrypted, 'retail:' + id).toString()
        : undefined;
    const items = await this.items(manager, id);
    const images = (await this.media.forOwners(POD_OWNER, [id])).get(id) ?? [];
    const [{ name: farmName }] = await manager.query(
      'SELECT name FROM artisan_profiles WHERE id = $1',
      [order.artisanId],
    );
    const [dispute] = await manager.query(
      `SELECT id FROM disputes WHERE "retailOrderId" = $1 AND ($2 OR status<>'draft') ORDER BY "createdAt" DESC LIMIT 1`,
      [id, buyer],
    );
    const [review] = await manager.query('SELECT id FROM reviews WHERE "retailOrderId" = $1', [id]);
    let payment = null;
    if (buyer && order.status === 'pending_payment') {
      const [intent] = await manager.query(
        `SELECT pt.id,pt.provider,pt."amountVnd",pt."paymentRef",pt."expiresAt",
                COALESCE(pcs."checkoutJson", pt."checkoutJson") AS "checkoutJson"
         FROM payment_transactions pt
         LEFT JOIN payment_checkout_sessions pcs ON pcs."paymentTransactionId" = pt.id
         WHERE pt."retailCheckoutGroupId" = $1 AND pt.status = 'initiated'`,
        [order.checkoutGroupId],
      );
      if (intent) {
        const { checkoutJson, ...fields } = intent;
        payment = {
          ...fields,
          ...(checkoutJson ?? {}),
          sandbox: this.config.paymentSandbox === true,
        };
      }
    }
    return {
      id: order.id,
      code: order.code,
      status: order.status,
      version: order.version,
      artisanId: order.artisanId,
      checkoutGroupId: order.checkoutGroupId,
      paymentMethod: order.paymentMethod,
      deliveryAddressSnapshot: order.deliveryAddressSnapshot,
      timeSlot: order.timeSlot,
      subtotalVnd: order.subtotalVnd,
      shippingFeeVnd: order.shippingFeeVnd,
      totalVnd: order.totalVnd,
      commissionBps: order.commissionBps,
      isSampleOrder: order.isSampleOrder,
      paymentExpiresAt: order.paymentExpiresAt,
      inspectionEndsAt: order.inspectionEndsAt,
      deliveredAt: order.deliveredAt,
      completedAt: order.completedAt,
      recipientName: order.recipientName,
      farmName,
      items,
      images,
      otp,
      otpLocked: order.otpAttempts >= 5,
      payment,
      reviewId: review?.id ?? null,
      disputeId: dispute?.id ?? null,
    };
  }

  private otpKey() {
    const key = Buffer.from(this.config.twoFactorKey ?? '', 'base64');
    if (key.length !== 32)
      throw new HttpException(
        { code: 'LOGISTICS_UNAVAILABLE', message: 'Chưa cấu hình mã giao hàng.' },
        503,
      );
    return key;
  }

  private otpHash(id: string, code: string) {
    return createHmac('sha256', this.otpKey()).update(`retail:${id}:${code}`).digest('hex');
  }

  private assertVersion(order: RetailOrderRow, version: number, status: string) {
    if (order.version !== version || order.status !== status)
      throw conflict('Đơn đã đổi trạng thái. Vui lòng mở lại đơn.', 'RETAIL_ORDER_CHANGED', {
        version: order.version,
        status: order.status,
      });
  }

  async advance(user: AuthUser, id: string, version: number, to: 'preparing' | 'in_transit') {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      await this.authorize(manager, user, order, true);
      this.assertVersion(order, version, to === 'preparing' ? 'confirmed' : 'preparing');
      if (to === 'in_transit') {
        const code = String(randomInt(10_000)).padStart(4, '0');
        await manager.query(
          'UPDATE retail_orders SET "otpHash" = $2, "otpEncrypted" = $3 WHERE id = $1',
          [id, this.otpHash(id, code), seal(this.otpKey(), Buffer.from(code), 'retail:' + id)],
        );
      }
      await this.accounting.transition(manager, order, to, user.id);
    });
    return this.detail(user, id);
  }

  async reissue(user: AuthUser, id: string, version: number) {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      if (order.buyerId !== user.id || !user.emailVerifiedAt) throw forbidden();
      this.assertVersion(order, version, 'in_transit');
      if (order.otpAttempts < 5) throw conflict('Mã bàn giao vẫn còn hiệu lực.');
      let code: string;
      do {
        code = String(randomInt(10000)).padStart(4, '0');
      } while (this.otpHash(id, code) === order.otpHash);
      await manager.query(
        'UPDATE retail_orders SET "otpHash"=$2,"otpEncrypted"=$3,"otpAttempts"=0,version=version+1 WHERE id=$1',
        [id, this.otpHash(id, code), seal(this.otpKey(), Buffer.from(code), 'retail:' + id)],
      );
      await this.history.record(manager, {
        entityType: 'retail_order',
        entityId: id,
        from: 'in_transit',
        to: 'in_transit',
        actorId: user.id,
        reason: 'Khách mua cấp lại mã bàn giao sau khi khóa.',
      });
    });
    return { ok: true };
  }
  async deliver(user: AuthUser, id: string, dto: RetailDeliveryDto) {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      await this.authorize(manager, user, order, true);
      this.assertVersion(order, dto.version, 'in_transit');
      if (order.otpAttempts >= 5)
        throw conflict(
          'Mã đã khóa. Nhờ khách mở lại đơn và cấp mã mới, sau đó tải lại trang.',
          'OTP_LOCKED',
        );
      if (!order.otpHash || !safeEqual(order.otpHash, this.otpHash(id, dto.otp))) {
        await manager.query(
          'UPDATE retail_orders SET "otpAttempts" = "otpAttempts" + 1 WHERE id = $1',
          [id],
        );
        throw commitSideEffect(
          invalid({
            otp: ['Mã giao hàng không đúng. Sau 5 lần sai, nhờ khách mở lại đơn và cấp mã mới.'],
          }),
        );
      }
      const [{ count }] = await manager.query<[{ count: string }]>(
        `SELECT count(*) FROM media_files WHERE "ownerType" = $1 AND "ownerId" = $2 AND visibility = 'private'`,
        [POD_OWNER, id],
      );
      if (Number(count) < 1 || Number(count) > 5)
        throw unprocessable('Cần từ 1 đến 5 ảnh bàn giao.', 'POD_PHOTO_REQUIRED');
      const items = await this.items(manager, id);
      const batches = groupBy(
        items.filter((item) => item.batchId),
        (item) => item.batchId!,
      );
      await lockBatchesOrdered(manager, [...batches.keys()]);
      for (const [batch, lines] of batches) {
        await manager.query(
          'UPDATE batches SET "deliveredQty" = "deliveredQty" + $2 WHERE id = $1',
          [batch, lines.reduce((sum, line) => sum + line.quantity, 0)],
        );
      }
      const now = this.clock.now();
      await manager.query(
        `UPDATE retail_orders SET "deliveredAt" = $2, "inspectionEndsAt" = $3, "recipientName" = $4,
         "otpHash" = NULL, "otpEncrypted" = NULL WHERE id = $1`,
        [id, now, new Date(now.getTime() + INSPECTION), dto.recipientName],
      );
      if (order.paymentMethod === 'cod') await this.accounting.captureCod(manager, order, user.id);
      await this.accounting.transition(manager, order, 'delivered', user.id);
      await this.notifications.notify(manager, [order.buyerId], {
        type: 'retail_order.delivered',
        title: `Đơn ${order.code} đã giao, mời bạn kiểm nhận trong 24 giờ`,
        link: `/don-mua/${order.id}`,
      });
    });
    return this.detail(user, id);
  }

  async complete(manager: EntityManager, order: RetailOrderRow, actor: string | null, refund = 0n) {
    await this.accounting.complete(manager, order, actor, refund);
    if (refund === BigInt(order.totalVnd)) return;
    const items = groupBy(await this.items(manager, order.id), (item) => item.productId);
    for (const productId of [...items.keys()].sort()) {
      await manager.query('UPDATE products SET "totalSold" = "totalSold" + $2 WHERE id = $1', [
        productId,
        items.get(productId)!.reduce((sum, item) => sum + item.quantity, 0),
      ]);
    }
    await this.metrics.recalculateOperations(manager, order.artisanId);
  }

  async confirm(user: AuthUser, id: string, version: number) {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      await this.authorize(manager, user, order);
      this.assertVersion(order, version, 'delivered');
      await this.complete(manager, order, user.id);
    });
    return this.detail(user, id);
  }

  async sweep() {
    const now = this.clock.now();
    const due = await this.database.query<{ checkoutGroupId: string }[]>(
      `SELECT DISTINCT "checkoutGroupId" FROM retail_orders WHERE status = 'pending_payment' AND "paymentExpiresAt" <= $1 LIMIT 100`,
      [now],
    );
    for (const { checkoutGroupId } of due) {
      await this.database.transaction(async (manager) => {
        await this.accounting.lockGroup(manager, checkoutGroupId);
        const rows = await manager.query<RetailOrderRow[]>(
          `SELECT * FROM retail_orders WHERE "checkoutGroupId" = $1 AND status = 'pending_payment'
           AND "paymentExpiresAt" <= $2 ORDER BY "artisanId" FOR UPDATE`,
          [checkoutGroupId, now],
        );
        const items: OrderItem[] = [];
        for (const row of rows) items.push(...(await this.items(manager, row.id)));
        await this.lockStock(manager, items);
        for (const item of items) {
          await manager.query(
            'UPDATE product_variants SET "stockQty" = "stockQty" + $2 WHERE id = $1',
            [item.variantId, item.quantity],
          );
          if (item.batchId)
            await manager.query(
              'UPDATE batches SET "reservedQty" = "reservedQty" - $2 WHERE id = $1',
              [item.batchId, item.quantity],
            );
        }
        for (const row of rows) await this.accounting.transition(manager, row, 'cancelled', null);
      });
    }
    const waiting = await this.database.query<{ id: string }[]>(
      `SELECT id FROM retail_orders WHERE status = 'delivered' AND "inspectionEndsAt" <= $1 ORDER BY "inspectionEndsAt",id LIMIT 100`,
      [now],
    );
    for (const { id } of waiting) {
      await this.database.transaction(async (manager) => {
        const order = await this.order(manager, id, true);
        if (order.status === 'delivered' && order.inspectionEndsAt! <= now)
          await this.complete(manager, order, null);
      });
    }
  }

  async sample(user: AuthUser, id: string, lineId?: string) {
    const manager = this.database.manager;
    const order = await this.order(manager, id);
    if (order.buyerId !== user.id || order.status !== 'completed' || !order.isSampleOrder)
      throw notFound();
    const matches = await manager.query(
      `SELECT f.slug AS "farmSlug",f.name AS "farmName",p.slug AS "productSlug",p.id AS "productId",
       p."categoryId",i."variantId",i."unitSnapshot" AS unit,i."titleSnapshot" AS title
       FROM retail_order_items i JOIN products p ON p.id = i."productId"
       JOIN artisan_profiles f ON f.id = p."artisanId" WHERE i."retailOrderId" = $1 AND i."isSample"
       AND ($2::uuid IS NULL OR i.id=$2) LIMIT 2`,
      [id, lineId ?? null],
    );
    if (!matches.length) throw notFound();
    if (matches.length !== 1) throw conflict('Chọn hộp mẫu cần đặt sỉ.');
    return matches[0];
  }

  async dashboard(user: AuthUser) {
    // `total` đếm đủ trước LIMIT để thẻ tổng quan không bị chặn ở số dòng hiển thị.
    const [rfqs, wholesale, retail, tours, inTransit, recentOrders, spend, latestWholesaleRows] =
      await Promise.all([
        this.database.query<DashboardRow[]>(
          `SELECT q.id,q.code,q.title,min(b."validUntil")::text AS "dueOn",(count(*) OVER())::int AS total
           FROM quotation_requests q JOIN bids b ON b."requestId" = q.id AND b.status = 'submitted'
             AND b."validUntil" >= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
           WHERE q."buyerId" = $1 AND q.status = 'bidding'
           GROUP BY q.id ORDER BY min(b."validUntil"),q.id LIMIT 8`,
          [user.id],
        ),
        this.database.query<(DashboardRow & { status: string })[]>(
          `SELECT o.id,o.status,q.code,q.title,
             CASE WHEN o.status = 'awaiting_deposit' THEN o."depositDueAt" ELSE
               (SELECT min(a."inspectionEndsAt") FROM allocations a
                WHERE a."orderId" = o.id AND a.status = 'delivered') END AS "dueAt",
             (count(*) OVER())::int AS total
           FROM orders o JOIN quotation_requests q ON q.id = o."requestId"
           WHERE q."buyerId" = $1 AND o.status IN ('awaiting_deposit','delivered')
           ORDER BY "dueAt" NULLS LAST,o.id LIMIT 16`,
          [user.id],
        ),
        this.database.query<DashboardRow[]>(
          `SELECT r.id,r.code,r.status,r."totalVnd",r."isSampleOrder",f.name AS "farmName",
             r."inspectionEndsAt" AS "dueAt",(count(*) OVER())::int AS total
           FROM retail_orders r JOIN artisan_profiles f ON f.id = r."artisanId"
           WHERE r."buyerId" = $1 AND r.status = 'delivered' ORDER BY r."inspectionEndsAt",r.id LIMIT 8`,
          [user.id],
        ),
        this.database.query<(DashboardRow & { experienceId: string; artisanId: string })[]>(
          `SELECT b.id,b.code,b.status,b.guests,b."totalVnd",b."experienceId",b."artisanId",
                  e.title AS "experienceTitle",f.name AS "farmName",
                  s."visitDate"::text AS "visitDate",s."startTime",s."endTime",
                  (count(*) OVER())::int AS total
           FROM tour_bookings b
           JOIN tour_experiences e ON e.id = b."experienceId"
           JOIN tour_slots s ON s.id = b."slotId"
           JOIN artisan_profiles f ON f.id = b."artisanId"
           WHERE b."buyerId" = $1 AND b.status IN ('confirmed','checked_in')
             AND s."visitDate" >= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
           ORDER BY s."visitDate" ASC, s."startTime" ASC, b."createdAt" DESC, b.id DESC LIMIT 6`,
          [user.id],
        ),
        this.database.query<DashboardRow[]>(
          `SELECT *,(count(*) OVER())::int AS total FROM (
             SELECT r.id,'retail' AS kind,r.code,f.name AS title
             FROM retail_orders r JOIN artisan_profiles f ON f.id = r."artisanId"
             WHERE r."buyerId" = $1 AND r.status = 'in_transit'
             UNION ALL
             SELECT o.id,'wholesale',q.code,q.title
             FROM orders o JOIN quotation_requests q ON q.id = o."requestId"
             WHERE q."buyerId" = $1 AND EXISTS (SELECT 1 FROM allocations a
               JOIN shipments s ON s."allocationId" = a.id AND s.status = 'in_transit'
               WHERE a."orderId" = o.id)
           ) moving ORDER BY code LIMIT 8`,
          [user.id],
        ),
        this.database.query(
          `SELECT * FROM (
             SELECT r.id,'retail' AS kind,r.code,f.name AS title,r.status,
                    r."totalVnd"::text AS "totalVnd",r."createdAt"
             FROM retail_orders r JOIN artisan_profiles f ON f.id = r."artisanId"
             WHERE r."buyerId" = $1
             UNION ALL
             SELECT o.id,'wholesale',q.code,q.title,COALESCE(o.status,q.status),o."totalValue"::text,o."createdAt"
             FROM orders o JOIN quotation_requests q ON q.id = o."requestId"
             WHERE q."buyerId" = $1
           ) recent ORDER BY "createdAt" DESC,id LIMIT 6`,
          [user.id],
        ),
        // Tiền đã đối soát cộng đơn COD đã hoàn tất; tháng tính theo giờ Việt Nam.
        this.database.query<{ amount: string; month: string }[]>(
          `SELECT COALESCE(sum(paid.amount),0)::text AS amount,
             COALESCE(sum(paid.amount) FILTER (WHERE paid.at >=
               date_trunc('month', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh'),0)::text AS month
           FROM (
             SELECT t."amountVnd" AS amount,t."createdAt" AS at
             FROM payment_transactions t
             LEFT JOIN orders o ON o.id = t."orderId" LEFT JOIN quotation_requests q ON q.id = o."requestId"
             LEFT JOIN retail_checkout_groups g ON g.id = t."retailCheckoutGroupId"
             LEFT JOIN tour_bookings tb ON tb.id = t."tourBookingId"
             WHERE t.status = 'settled' AND COALESCE(q."buyerId",g."buyerId",tb."buyerId") = $1
             UNION ALL
             SELECT r."totalVnd",r."completedAt" FROM retail_orders r
             WHERE r."buyerId" = $1 AND r."paymentMethod" = 'cod' AND r.status = 'completed'
           ) paid`,
          [user.id],
        ),
        this.database.query<
          { id: string; orderId: string | null; code: string; title: string; status: string }[]
        >(
          `SELECT q.id, o.id AS "orderId", q.code, q.title, COALESCE(o.status, q.status) AS status
           FROM quotation_requests q
           LEFT JOIN orders o ON o."requestId" = q.id
           WHERE q."buyerId" = $1
           ORDER BY q."createdAt" DESC, q.id DESC
           LIMIT 1`,
          [user.id],
        ),
      ]);
    const expIds = [...new Set(tours.map((t) => t.experienceId))];
    const tourFarmIds = [...new Set(tours.map((t) => t.artisanId))];
    const [expPhotos, tourFarmPhotos] = await Promise.all([
      expIds.length > 0
        ? this.media.forOwners('tour-experience', expIds)
        : Promise.resolve(new Map()),
      tourFarmIds.length > 0
        ? this.media.forOwners('artisan-garden', tourFarmIds)
        : Promise.resolve(new Map()),
    ]);
    const total = (rows: DashboardRow[]) => rows[0]?.total ?? 0;
    return {
      rfqs,
      retailDeliveries: retail,
      upcomingTours: tours.map((tour) => ({
        ...tour,
        photo:
          expPhotos.get(tour.experienceId)?.[0] ?? tourFarmPhotos.get(tour.artisanId)?.[0] ?? null,
      })),
      inTransit,
      recentOrders,
      latestWholesale: latestWholesaleRows[0] ?? null,
      counts: {
        action: total(rfqs) + total(wholesale) + total(retail),
        inTransit: total(inTransit),
        tours: total(tours),
      },
      spendVnd: spend[0]?.amount ?? '0',
      spendMonthVnd: spend[0]?.month ?? '0',
      deposits: wholesale.filter((order) => order.status === 'awaiting_deposit'),
      wholesaleDeliveries: wholesale.filter((order) => order.status === 'delivered'),
    };
  }

  async codPreference(user: AuthUser, enabled?: boolean) {
    const manager = writeManager() ?? this.database.manager;
    const { profile, isOwner } = await resolveFarmProfile(manager, user);
    if (!isOwner) throw forbidden();
    if (enabled !== undefined)
      await manager.query('UPDATE artisan_profiles SET "codEnabled" = $2 WHERE id = $1', [
        profile.id,
        enabled,
      ]);
    const [row] = await manager.query('SELECT "codEnabled" FROM artisan_profiles WHERE id = $1', [
      profile.id,
    ]);
    return row;
  }
}
