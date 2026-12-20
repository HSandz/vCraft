import { codAllowed, groupBy } from './retail-rules.js';
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  IsNull,
  LessThanOrEqual,
  Not,
  type DataSource,
  type EntityManager,
  type SelectQueryBuilder,
} from 'typeorm';
import { Clock } from '../../common/clock.js';
import { Account } from '../auth/account.entity.js';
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
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { SavedAddress } from '../auth/profile.entity.js';
import { Product, ProductVariant } from '../catalog/catalog.entities.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { MediaFile } from '../media/media.entity.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { PaymentCheckoutSession, PaymentTransaction } from '../payments/payments.entities.js';
import { QuotationRequest, Bid } from '../quotations/quotation.entities.js';
import { Review } from '../reviews/review.entities.js';
import { Shipment } from '../logistics/logistics.entities.js';
import { TourBooking, TourExperience, TourSlot } from '../tourism/tourism.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { vnDate } from '../../common/dates.js';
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
import {
  Cart,
  CartItem,
  RetailCheckoutGroup,
  RetailOrder,
  RetailOrderItem,
} from './retail.entities.js';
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
  batchCode: string | null;
}

/** Giữ nguyên `updatedAt` khi cập nhật bằng TypeORM (câu lệnh SQL cũ không chạm cột này). */
const keepUpdatedAt = (manager: EntityManager) => () =>
  manager.connection.driver.escape('updatedAt');

/** Biểu thức `cột + :tham_số` với tên cột được thoát theo từng hệ quản trị (PostgreSQL `"x"`, MySQL `` `x` ``). */
const plus = (manager: EntityManager, column: string, parameter: string) => () =>
  `${manager.connection.driver.escape(column)} + :${parameter}`;

/** Ngày lịch từ cột `date` đọc thô: driver `pg` trả `Date` theo múi giờ máy, nên lấy lại bằng getter cục bộ. */
function dateOnly(value: Date | string | null): string | null {
  if (value === null || typeof value === 'string') return value;
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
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
    const order = await manager.findOne(RetailOrder, {
      where: { id },
      ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}),
    });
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
      const eligible = initial.filter((row) => row.farmCanTransact);
      const skipped = initial.filter((row) => !row.farmCanTransact);
      if (!eligible.length) {
        await assertTradingFarms(
          manager,
          initial.map((row) => row.artisanId),
        );
      }
      // QT-TK-11: không tự mua sản phẩm của nhà vườn mình.
      for (const line of eligible) assertNotOwnFarm(user, line.artisanId, OWN_FARM_CART_MESSAGE);
      await assertTradingFarms(
        manager,
        eligible.map((row) => row.artisanId),
      );
      await this.lockStock(manager, eligible);
      // Giá có thể nằm trên sản phẩm khi quy cách không có giá riêng.
      await manager
        .createQueryBuilder(Product, 'p')
        .select('p.id')
        .where('p.id IN (:...productIds)', { productIds: eligible.map((row) => row.productId) })
        .orderBy('p.id')
        .setLock('pessimistic_read')
        .getMany();
      const rows = (await this.cart.rows(manager, cartId)).filter((row) => row.farmCanTransact);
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
      const checkout = (await manager.insert(RetailCheckoutGroup, { buyerId: user.id }))
        .identifiers[0] as { id: string };
      const orders: RetailOrderRow[] = [];
      for (const group of groups) {
        const inserted = await manager.insert(RetailOrder, {
          buyerId: user.id,
          artisanId: group.artisanId,
          checkoutGroupId: checkout.id,
          status: cod ? 'confirmed' : 'pending_payment',
          paymentMethod: dto.paymentMethod,
          deliveryAddressSnapshot: address,
          timeSlot: dto.timeSlot,
          subtotalVnd: group.subtotalVnd,
          shippingFeeVnd: shippingFeeVnd.toString(),
          totalVnd: (BigInt(group.subtotalVnd) + shippingFeeVnd).toString(),
          isSampleOrder: group.items.some((item) => item.isSampleBox),
          paymentExpiresAt: expiry,
          createdAt: now,
        });
        const order = await manager.findOneByOrFail(RetailOrder, {
          id: inserted.identifiers[0]!.id as string,
        });
        orders.push(order);
        await this.history.record(manager, {
          entityType: 'retail_order',
          entityId: order.id,
          from: null,
          to: order.status,
          actorId: user.id,
        });
        await manager.insert(
          RetailOrderItem,
          group.items.map((item) => {
            const linePrice = BigInt(item.currentPrice!);
            return {
              retailOrderId: order.id,
              productId: item.productId,
              variantId: item.variantId,
              batchId: item.batchId,
              titleSnapshot: item.productName + ' · ' + item.label,
              unitSnapshot: item.unit,
              unitPriceVnd: linePrice.toString(),
              quantity: item.quantity,
              lineTotalVnd: (linePrice * BigInt(item.quantity)).toString(),
              isSample: item.isSampleBox,
            };
          }),
        );
      }
      for (const row of rows) {
        await this.adjustStock(manager, row.variantId, -row.quantity);
        if (row.batchId) await this.adjustReserved(manager, row.batchId, row.quantity);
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
        const inserted = await manager.insert(PaymentTransaction, {
          retailCheckoutGroupId: checkout.id,
          provider: dto.paymentMethod,
          type: 'full',
          status: 'initiated',
          amountVnd: total.toString(),
          paymentRef: reference,
          expiresAt: expiry,
          actorId: user.id,
          checkoutJson: (redirect.pendingRemoteCheckout ? null : redirect) as object,
        });
        const intent = await manager.findOneOrFail(PaymentTransaction, {
          select: { id: true, provider: true, amountVnd: true, paymentRef: true, expiresAt: true },
          where: { id: inserted.identifiers[0]!.id as string },
        });
        if (redirect.pendingRemoteCheckout) {
          remoteMeta = {
            checkoutGroupId: checkout.id,
            paymentTransactionId: intent.id,
            provider: dto.paymentMethod,
            reference,
            amount: total.toString(),
          };
        }
        payment = { ...intent, ...redirect };
      }
      if (remoteMeta)
        removedLines = rows.map((row) => ({
          cartId,
          variantId: row.variantId,
          batchId: row.batchId,
          quantity: row.quantity,
        }));
      if (skipped.length === 0) {
        await manager.delete(CartItem, { cartId });
      } else {
        for (const row of rows) {
          await manager.delete(CartItem, {
            cartId,
            variantId: row.variantId,
            batchId: row.batchId ?? IsNull(),
          });
        }
      }
      await manager.update(Cart, { id: cartId }, { updatedAt: now });
      const groupByArtisan = new Map(groups.map((group) => [group.artisanId, group]));
      const skippedFarms = [...new Set(skipped.map((row) => row.farmName))];
      return {
        checkoutGroupId: checkout.id,
        payment,
        skippedFarms,
        orders: orders.map(({ id, code, artisanId, status, totalVnd }) => {
          const group = groupByArtisan.get(artisanId);
          return {
            id,
            code,
            artisanId,
            farmName: group?.farmName ?? '',
            status,
            totalVnd,
            items: (group?.items ?? []).map((item) => ({
              title: `${item.productName} · ${item.label}`,
              quantity: item.quantity,
              unit: item.unit,
              lineTotalVnd: (BigInt(item.currentPrice ?? 0) * BigInt(item.quantity)).toString(),
            })),
          };
        }),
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
      const rows = await manager.find(RetailOrder, {
        where: { checkoutGroupId, status: 'pending_payment' },
        order: { artisanId: 'ASC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!rows.length) return;
      const items: OrderItem[] = [];
      for (const row of rows) items.push(...(await this.items(manager, row.id)));
      await this.lockStock(manager, items);
      for (const item of items) {
        await this.adjustStock(manager, item.variantId, item.quantity);
        if (item.batchId) await this.adjustReserved(manager, item.batchId, -item.quantity);
      }
      for (const row of rows) await this.accounting.transition(manager, row, 'cancelled', null);
      // Dòng khách đã tự thêm lại trong lúc chờ thì giữ nguyên số lượng mới.
      if (cartLines.length > 0)
        await manager
          .createQueryBuilder()
          .insert()
          .into(CartItem)
          .values(cartLines)
          .orIgnore()
          .execute();
    });
  }

  /** Cộng/trừ tồn kho của biến thể (`delta` âm là trừ); không đổi `updatedAt`. */
  private async adjustStock(manager: EntityManager, variantId: string, delta: number) {
    await manager
      .createQueryBuilder()
      .update(ProductVariant)
      .set({ stockQty: plus(manager, 'stockQty', 'delta'), updatedAt: keepUpdatedAt(manager) })
      .where({ id: variantId })
      .setParameter('delta', delta)
      .execute();
  }

  /** Cộng/trừ số lượng đã giữ chỗ của lô; không đổi `updatedAt`. */
  private async adjustReserved(manager: EntityManager, batchId: string, delta: number) {
    await manager
      .createQueryBuilder()
      .update(Batch)
      .set({
        reservedQty: plus(manager, 'reservedQty', 'delta'),
        updatedAt: keepUpdatedAt(manager),
      })
      .where({ id: batchId })
      .setParameter('delta', delta)
      .execute();
  }

  private async lockStock(
    manager: EntityManager,
    items: { variantId: string; batchId: string | null }[],
  ) {
    if (items.length > 0)
      await manager
        .createQueryBuilder(ProductVariant, 'v')
        .select('v.id')
        .where('v.id IN (:...variantIds)', { variantIds: items.map((item) => item.variantId) })
        .orderBy('v.id')
        .setLock('pessimistic_write')
        .getMany();
    await lockBatchesOrdered(
      manager,
      items.flatMap((item) => (item.batchId ? [item.batchId] : [])),
    );
  }

  async list(user: AuthUser, farm: boolean) {
    const manager = this.database.manager;
    const owner = farm ? (await resolveFarmProfile(manager, user)).profile.id : user.id;
    const orders = await manager
      .createQueryBuilder(RetailOrder, 'r')
      .innerJoin(ArtisanProfile, 'f', 'f.id = r.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .select('r.id', 'id')
      .addSelect('r.code', 'code')
      .addSelect('r.status', 'status')
      .addSelect('r.version', 'version')
      .addSelect('r.totalVnd', 'totalVnd')
      .addSelect('r.isSampleOrder', 'isSampleOrder')
      .addSelect('r.createdAt', 'createdAt')
      .addSelect('r.timeSlot', 'timeSlot')
      .addSelect('f.name', 'farmName')
      .addSelect("(f.publicReady AND f.status = 'active' AND a.status = 'active')", 'farmVisible')
      .where(farm ? 'r.artisanId = :owner' : 'r.buyerId = :owner', { owner })
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'ASC')
      .limit(100)
      .getRawMany<{ id: string; farmVisible: boolean } & Record<string, unknown>>();
    // Tên dòng hàng và ảnh bìa lấy một lần cho cả danh sách; thứ tự dòng theo id như cũ.
    const lines = orders.length
      ? await manager
          .createQueryBuilder(RetailOrderItem, 'i')
          .innerJoin(Product, 'p', 'p.id = i.productId')
          .select('i.retailOrderId', 'orderId')
          .addSelect('i.titleSnapshot', 'title')
          .addSelect('i.productId', 'productId')
          .addSelect('p.status', 'productStatus')
          .where('i.retailOrderId IN (:...orderIds)', { orderIds: orders.map((row) => row.id) })
          .orderBy('i.id')
          .getRawMany<{
            orderId: string;
            title: string;
            productId: string;
            productStatus: string;
          }>()
      : [];
    const titles = new Map<string, string[]>();
    const covers = new Map<string, string>();
    for (const line of lines) {
      titles.set(line.orderId, [...(titles.get(line.orderId) ?? []), line.title]);
      if (line.productStatus === 'visible' && !covers.has(line.orderId))
        covers.set(line.orderId, line.productId);
    }
    const coverOf = (row: { id: string; farmVisible: boolean }) =>
      row.farmVisible ? (covers.get(row.id) ?? null) : null;
    const ids = [...new Set(orders.flatMap((row) => coverOf(row) ?? []))];
    const images = ids.length ? await this.media.forOwners('product', ids) : new Map();
    return {
      items: orders.map(({ farmVisible: _farmVisible, ...row }) => {
        const coverId = coverOf({ id: row.id, farmVisible: _farmVisible });
        return {
          ...row,
          titles: titles.get(row.id) ?? null,
          thumbnail: coverId ? (images.get(coverId)?.[0]?.thumb ?? null) : null,
        };
      }),
    };
  }

  private items(manager: EntityManager, id: string) {
    const query = manager
      .createQueryBuilder(RetailOrderItem, 'i')
      .leftJoin(Batch, 'b', 'b.id = i.batchId')
      .select('i.id', 'id');
    for (const column of [
      'retailOrderId',
      'productId',
      'variantId',
      'batchId',
      'titleSnapshot',
      'unitSnapshot',
      'unitPriceVnd',
      'quantity',
      'lineTotalVnd',
      'isSample',
    ])
      query.addSelect(`i.${column}`, column);
    return query
      .addSelect('b.code', 'batchCode')
      .where('i.retailOrderId = :id', { id })
      .orderBy('i.id')
      .getRawMany<OrderItem>();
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
    const { name: farmName } = await manager.findOneOrFail(ArtisanProfile, {
      select: { name: true },
      where: { id: order.artisanId },
    });
    const dispute = await manager.findOne(Dispute, {
      select: { id: true },
      where: buyer ? { retailOrderId: id } : { retailOrderId: id, status: Not('draft') },
      order: { createdAt: 'DESC' },
    });
    const review = await manager.findOne(Review, {
      select: { id: true },
      where: { retailOrderId: id },
    });
    let payment = null;
    if (buyer && order.status === 'pending_payment') {
      const intent = await manager
        .createQueryBuilder(PaymentTransaction, 'pt')
        .leftJoin(PaymentCheckoutSession, 'pcs', 'pcs.paymentTransactionId = pt.id')
        .select('pt.id', 'id')
        .addSelect('pt.provider', 'provider')
        .addSelect('pt.amountVnd', 'amountVnd')
        .addSelect('pt.paymentRef', 'paymentRef')
        .addSelect('pt.expiresAt', 'expiresAt')
        .addSelect('COALESCE(pcs.checkoutJson, pt.checkoutJson)', 'checkoutJson')
        .where('pt.retailCheckoutGroupId = :group', { group: order.checkoutGroupId })
        .andWhere("pt.status = 'initiated'")
        .getRawOne<{ checkoutJson: Record<string, unknown> | null } & Record<string, unknown>>();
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
        await manager.update(
          RetailOrder,
          { id },
          {
            otpHash: this.otpHash(id, code),
            otpEncrypted: seal(this.otpKey(), Buffer.from(code), 'retail:' + id),
          },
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
      await manager.update(
        RetailOrder,
        { id },
        {
          otpHash: this.otpHash(id, code),
          otpEncrypted: seal(this.otpKey(), Buffer.from(code), 'retail:' + id),
          otpAttempts: 0,
          version: () => 'version + 1',
        },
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
        await manager.increment(RetailOrder, { id }, 'otpAttempts', 1);
        throw commitSideEffect(
          invalid({
            otp: ['Mã giao hàng không đúng. Sau 5 lần sai, nhờ khách mở lại đơn và cấp mã mới.'],
          }),
        );
      }
      const count = await manager.countBy(MediaFile, {
        ownerType: POD_OWNER,
        ownerId: id,
        visibility: 'private',
      });
      if (count < 1 || count > 5)
        throw unprocessable('Cần từ 1 đến 5 ảnh bàn giao.', 'POD_PHOTO_REQUIRED');
      const items = await this.items(manager, id);
      const batches = groupBy(
        items.filter((item) => item.batchId),
        (item) => item.batchId!,
      );
      await lockBatchesOrdered(manager, [...batches.keys()]);
      for (const [batch, lines] of batches) {
        await manager
          .createQueryBuilder()
          .update(Batch)
          .set({
            deliveredQty: plus(manager, 'deliveredQty', 'delta'),
            updatedAt: keepUpdatedAt(manager),
          })
          .where({ id: batch })
          .setParameter(
            'delta',
            lines.reduce((sum, line) => sum + line.quantity, 0),
          )
          .execute();
      }
      const now = this.clock.now();
      await manager.update(
        RetailOrder,
        { id },
        {
          deliveredAt: now,
          inspectionEndsAt: new Date(now.getTime() + INSPECTION),
          recipientName: dto.recipientName,
          otpHash: null,
          otpEncrypted: null,
        },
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
      await manager
        .createQueryBuilder()
        .update(Product)
        .set({ totalSold: plus(manager, 'totalSold', 'sold'), updatedAt: keepUpdatedAt(manager) })
        .where({ id: productId })
        .setParameter(
          'sold',
          items.get(productId)!.reduce((sum, item) => sum + item.quantity, 0),
        )
        .execute();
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
    const due = await this.database
      .createQueryBuilder(RetailOrder, 'r')
      .select('r.checkoutGroupId', 'checkoutGroupId')
      .distinct(true)
      .where("r.status = 'pending_payment'")
      .andWhere('r.paymentExpiresAt <= :now', { now })
      .limit(100)
      .getRawMany<{ checkoutGroupId: string }>();
    for (const { checkoutGroupId } of due) {
      await this.database.transaction(async (manager) => {
        await this.accounting.lockGroup(manager, checkoutGroupId);
        const rows = await manager.find(RetailOrder, {
          where: {
            checkoutGroupId,
            status: 'pending_payment',
            paymentExpiresAt: LessThanOrEqual(now),
          },
          order: { artisanId: 'ASC' },
          lock: { mode: 'pessimistic_write' },
        });
        const items: OrderItem[] = [];
        for (const row of rows) items.push(...(await this.items(manager, row.id)));
        await this.lockStock(manager, items);
        for (const item of items) {
          await this.adjustStock(manager, item.variantId, item.quantity);
          if (item.batchId) await this.adjustReserved(manager, item.batchId, -item.quantity);
        }
        for (const row of rows) await this.accounting.transition(manager, row, 'cancelled', null);
      });
    }
    const waiting = await this.database.manager.find(RetailOrder, {
      select: { id: true },
      where: { status: 'delivered', inspectionEndsAt: LessThanOrEqual(now) },
      order: { inspectionEndsAt: 'ASC', id: 'ASC' },
      take: 100,
    });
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
    const query = manager
      .createQueryBuilder(RetailOrderItem, 'i')
      .innerJoin(Product, 'p', 'p.id = i.productId')
      .innerJoin(ArtisanProfile, 'f', 'f.id = p.artisanId')
      .select('f.slug', 'farmSlug')
      .addSelect('f.name', 'farmName')
      .addSelect('p.slug', 'productSlug')
      .addSelect('p.id', 'productId')
      .addSelect('p.categoryId', 'categoryId')
      .addSelect('i.variantId', 'variantId')
      .addSelect('i.unitSnapshot', 'unit')
      .addSelect('i.titleSnapshot', 'title')
      .where('i.retailOrderId = :id AND i.isSample = :yes', { id, yes: true });
    if (lineId) query.andWhere('i.id = :lineId', { lineId });
    const matches = await query.limit(2).getRawMany();
    if (!matches.length) throw notFound();
    if (matches.length !== 1) throw conflict('Chọn hộp mẫu cần đặt sỉ.');
    return matches[0];
  }

  /**
   * Ghép nhiều truy vấn cùng cột bằng `UNION ALL` thành một bảng tạm tên `u` (TypeORM chưa có union).
   * TypeORM có thể đổi thứ tự cột select, nên mỗi vế được bọc để chọn lại cột theo đúng thứ tự `columns`.
   */
  private union(manager: EntityManager, columns: string[], parts: SelectQueryBuilder<object>[]) {
    const quote = (name: string) => manager.connection.driver.escape(name);
    const list = columns.map(quote).join(', ');
    const sql = parts
      .map((part) => `SELECT ${list} FROM (${part.getQuery()}) ${quote('p')}`)
      .join(' UNION ALL ');
    return manager
      .createQueryBuilder()
      .from(`(${sql})`, 'u')
      .setParameters(Object.assign({}, ...parts.map((part) => part.getParameters())));
  }

  async dashboard(user: AuthUser) {
    const manager = this.database.manager;
    const now = this.clock.now();
    // Ngày và tháng hiện tại tính theo giờ Việt Nam (KT-09).
    const today = vnDate(now);
    const monthStart = new Date(Date.parse(`${today.slice(0, 8)}01T00:00:00Z`) - 7 * 3_600_000);
    // `total` đếm đủ trước LIMIT để thẻ tổng quan không bị chặn ở số dòng hiển thị.
    const counted = <T extends { total: unknown }>(rows: T[]) =>
      rows.map((row) => ({ ...row, total: Number(row.total) }));
    const dueAt = manager
      .createQueryBuilder(Allocation, 'a')
      .select('MIN(a.inspectionEndsAt)')
      .where('a.orderId = o.id')
      .andWhere("a.status = 'delivered'")
      .getQuery();
    const wholesaleDue = `CASE WHEN o.status = 'awaiting_deposit' THEN o.depositDueAt ELSE (${dueAt}) END`;
    const moving = manager
      .createQueryBuilder(Allocation, 'a')
      .innerJoin(Shipment, 's', "s.allocationId = a.id AND s.status = 'in_transit'")
      .select('1')
      .where('a.orderId = o.id')
      .getQuery();
    const [rfqs, wholesale, retail, tours, inTransit, recentOrders, spend, latestWholesaleRows] =
      await Promise.all([
        manager
          .createQueryBuilder(QuotationRequest, 'q')
          .innerJoin(
            Bid,
            'b',
            "b.requestId = q.id AND b.status = 'submitted' AND b.validUntil >= :today",
            { today },
          )
          .select('q.id', 'id')
          .addSelect('q.code', 'code')
          .addSelect('q.title', 'title')
          .addSelect('MIN(b.validUntil)', 'dueOn')
          .addSelect('COUNT(*) OVER()', 'total')
          .where('q.buyerId = :userId', { userId: user.id })
          .andWhere("q.status = 'bidding'")
          .groupBy('q.id')
          .addGroupBy('q.code')
          .addGroupBy('q.title')
          .orderBy('MIN(b.validUntil)')
          .addOrderBy('q.id')
          .limit(8)
          .getRawMany<DashboardRow & { dueOn: Date | string }>()
          .then((rows) =>
            counted(rows).map((row) => ({ ...row, dueOn: dateOnly(row.dueOn) as string })),
          ),
        manager
          .createQueryBuilder(Order, 'o')
          .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
          .select('o.id', 'id')
          .addSelect('o.status', 'status')
          .addSelect('q.code', 'code')
          .addSelect('q.title', 'title')
          .addSelect(wholesaleDue, 'dueAt')
          .addSelect('COUNT(*) OVER()', 'total')
          .where('q.buyerId = :userId', { userId: user.id })
          .andWhere("o.status IN ('awaiting_deposit', 'delivered')")
          // NULL xếp cuối bằng biểu thức chuẩn thay cho `NULLS LAST` (MySQL không có).
          .orderBy(`(${wholesaleDue}) IS NULL`)
          .addOrderBy(wholesaleDue)
          .addOrderBy('o.id')
          .limit(16)
          .getRawMany<DashboardRow & { status: string }>()
          .then(counted),
        manager
          .createQueryBuilder(RetailOrder, 'r')
          .innerJoin(ArtisanProfile, 'f', 'f.id = r.artisanId')
          .select('r.id', 'id')
          .addSelect('r.code', 'code')
          .addSelect('r.status', 'status')
          .addSelect('r.totalVnd', 'totalVnd')
          .addSelect('r.isSampleOrder', 'isSampleOrder')
          .addSelect('f.name', 'farmName')
          .addSelect('r.inspectionEndsAt', 'dueAt')
          .addSelect('COUNT(*) OVER()', 'total')
          .where('r.buyerId = :userId', { userId: user.id })
          .andWhere("r.status = 'delivered'")
          .orderBy('r.inspectionEndsAt')
          .addOrderBy('r.id')
          .limit(8)
          .getRawMany<DashboardRow>()
          .then(counted),
        manager
          .createQueryBuilder(TourBooking, 'b')
          .innerJoin(TourExperience, 'e', 'e.id = b.experienceId')
          .innerJoin(TourSlot, 's', 's.id = b.slotId')
          .innerJoin(ArtisanProfile, 'f', 'f.id = b.artisanId')
          .select('b.id', 'id')
          .addSelect('b.code', 'code')
          .addSelect('b.status', 'status')
          .addSelect('b.guests', 'guests')
          .addSelect('b.totalVnd', 'totalVnd')
          .addSelect('b.experienceId', 'experienceId')
          .addSelect('b.artisanId', 'artisanId')
          .addSelect('e.title', 'experienceTitle')
          .addSelect('f.name', 'farmName')
          .addSelect('s.visitDate', 'visitDate')
          .addSelect('s.startTime', 'startTime')
          .addSelect('s.endTime', 'endTime')
          .addSelect('COUNT(*) OVER()', 'total')
          .where('b.buyerId = :userId', { userId: user.id })
          .andWhere("b.status IN ('confirmed', 'checked_in')")
          .andWhere('s.visitDate >= :today', { today })
          .orderBy('s.visitDate', 'ASC')
          .addOrderBy('s.startTime', 'ASC')
          .addOrderBy('b.createdAt', 'DESC')
          .addOrderBy('b.id', 'DESC')
          .limit(6)
          .getRawMany<DashboardRow & { experienceId: string; artisanId: string }>()
          .then((rows) =>
            counted(rows).map((row) => ({
              ...row,
              visitDate: dateOnly(row.visitDate as Date | string),
            })),
          ),
        this.union(
          manager,
          ['id', 'kind', 'code', 'title'],
          [
            manager
              .createQueryBuilder(RetailOrder, 'r')
              .innerJoin(ArtisanProfile, 'f', 'f.id = r.artisanId')
              .select('r.id', 'id')
              .addSelect("'retail'", 'kind')
              .addSelect('r.code', 'code')
              .addSelect('f.name', 'title')
              .where('r.buyerId = :userId', { userId: user.id })
              .andWhere("r.status = 'in_transit'"),
            manager
              .createQueryBuilder(Order, 'o')
              .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
              .select('o.id', 'id')
              .addSelect("'wholesale'", 'kind')
              .addSelect('q.code', 'code')
              .addSelect('q.title', 'title')
              .where('q.buyerId = :userId', { userId: user.id })
              .andWhere(`EXISTS (${moving})`),
          ],
        )
          .select('u.*')
          .addSelect('COUNT(*) OVER()', 'total')
          .orderBy('u.code')
          .limit(8)
          .getRawMany<DashboardRow>()
          .then(counted),
        this.union(
          manager,
          ['id', 'kind', 'code', 'title', 'status', 'totalVnd', 'createdAt'],
          [
            manager
              .createQueryBuilder(RetailOrder, 'r')
              .innerJoin(ArtisanProfile, 'f', 'f.id = r.artisanId')
              .select('r.id', 'id')
              .addSelect("'retail'", 'kind')
              .addSelect('r.code', 'code')
              .addSelect('f.name', 'title')
              .addSelect('r.status', 'status')
              .addSelect('r.totalVnd', 'totalVnd')
              .addSelect('r.createdAt', 'createdAt')
              .where('r.buyerId = :userId', { userId: user.id }),
            manager
              .createQueryBuilder(Order, 'o')
              .innerJoin(QuotationRequest, 'q', 'q.id = o.requestId')
              .select('o.id', 'id')
              .addSelect("'wholesale'", 'kind')
              .addSelect('q.code', 'code')
              .addSelect('q.title', 'title')
              .addSelect('COALESCE(o.status, q.status)', 'status')
              .addSelect('o.totalValue', 'totalVnd')
              .addSelect('o.createdAt', 'createdAt')
              .where('q.buyerId = :userId', { userId: user.id }),
          ],
        )
          .select('u.*')
          .orderBy(`u.${manager.connection.driver.escape('createdAt')}`, 'DESC')
          .addOrderBy('u.id')
          .limit(6)
          .getRawMany(),
        // Tiền đã đối soát cộng đơn COD đã hoàn tất; tháng tính theo giờ Việt Nam.
        this.union(
          manager,
          ['amount', 'paidAt'],
          [
            manager
              .createQueryBuilder(PaymentTransaction, 't')
              .leftJoin(Order, 'o', 'o.id = t.orderId')
              .leftJoin(QuotationRequest, 'q', 'q.id = o.requestId')
              .leftJoin(RetailCheckoutGroup, 'g', 'g.id = t.retailCheckoutGroupId')
              .leftJoin(TourBooking, 'tb', 'tb.id = t.tourBookingId')
              .select('t.amountVnd', 'amount')
              .addSelect('t.createdAt', 'paidAt')
              .where("t.status = 'settled'")
              .andWhere('COALESCE(q.buyerId, g.buyerId, tb.buyerId) = :userId', {
                userId: user.id,
              }),
            manager
              .createQueryBuilder(RetailOrder, 'r')
              .select('r.totalVnd', 'amount')
              .addSelect('r.completedAt', 'paidAt')
              .where('r.buyerId = :userId', { userId: user.id })
              .andWhere("r.paymentMethod = 'cod' AND r.status = 'completed'"),
          ],
        )
          .select('COALESCE(SUM(u.amount), 0)', 'amount')
          .addSelect(
            `COALESCE(SUM(CASE WHEN u.${manager.connection.driver.escape('paidAt')} >= :monthStart THEN u.amount ELSE 0 END), 0)`,
            'month',
          )
          .setParameter('monthStart', monthStart)
          .getRawMany<{ amount: string; month: string }>(),
        manager
          .createQueryBuilder(QuotationRequest, 'q')
          .leftJoin(Order, 'o', 'o.requestId = q.id')
          .select('q.id', 'id')
          .addSelect('o.id', 'orderId')
          .addSelect('q.code', 'code')
          .addSelect('q.title', 'title')
          .addSelect('COALESCE(o.status, q.status)', 'status')
          .where('q.buyerId = :userId', { userId: user.id })
          .orderBy('q.createdAt', 'DESC')
          .addOrderBy('q.id', 'DESC')
          .limit(1)
          .getRawMany<{
            id: string;
            orderId: string | null;
            code: string;
            title: string;
            status: string;
          }>(),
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
      await manager.update(
        ArtisanProfile,
        { id: profile.id },
        { codEnabled: enabled, updatedAt: keepUpdatedAt(manager) },
      );
    return manager.findOneOrFail(ArtisanProfile, {
      select: { codEnabled: true },
      where: { id: profile.id },
    });
  }
}
