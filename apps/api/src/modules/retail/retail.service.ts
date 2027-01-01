import {
  AUTO_CANCEL_GRACE_MS,
  codAllowed,
  deliveryOverdue,
  groupBy,
  promisedDeliveryEnd,
  retailPromise,
} from './retail-rules.js';
import { readyForDelivery } from '../traceability/batch-rules.js';
import { createHmac, randomBytes, randomInt } from 'node:crypto';
import { HttpException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  In,
  IsNull,
  LessThanOrEqual,
  Not,
  type DataSource,
  type EntityManager,
  type SelectQueryBuilder,
} from 'typeorm';
import { Clock } from '../../common/clock.js';
import { sweepEach } from '../../common/sweep.js';
import { Account } from '../auth/account.entity.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound, unprocessable } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import {
  assertNotOwnFarm,
  farmOperators,
  assertTradingFarms,
  resolveFarmProfile,
  tradingFarmSql,
} from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { reveal, safeEqual, seal } from '../auth/factor-crypto.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { SavedAddress } from '../auth/profile.entity.js';
import { Product, ProductVariant } from '../catalog/catalog.entities.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { MediaFile } from '../media/media.entity.js';
import { Allocation, Order } from '../orders/order.entities.js';
import {
  EscrowLedgerEntry,
  PaymentCheckoutSession,
  PaymentTransaction,
  RefundPayout,
} from '../payments/payments.entities.js';
import { QuotationRequest, Bid } from '../quotations/quotation.entities.js';
import { Review } from '../reviews/review.entities.js';
import { Shipment } from '../logistics/logistics.entities.js';
import { TourBooking, TourExperience, TourSlot } from '../tourism/tourism.entities.js';
import { vnSlotTimestamp } from '../tourism/tourism-rules.js';
import { Batch } from '../traceability/traceability.entities.js';
import { vnDate, vnTime } from '../../common/dates.js';
import { COORDINATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { commitSideEffect, registerAfterCommit, writeManager } from '../operations/idempotency.js';
import { lockBatchesOrdered } from '../orders/batch-capacity.js';
import { buyerActions } from './buyer-actions.js';
import { settlement } from '../payments/money.js';
import { PaymentsService } from '../payments/payments.service.js';
import { paymentBlocked } from '../payments/payment-batches.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import {
  cartRevision,
  CartService,
  OWN_FARM_CART_MESSAGE,
  groupCart,
  shippingFeeVnd,
} from './cart.service.js';
import {
  retailGroups,
  type CheckoutDto,
  type RetailDeliveryDto,
  type RetailListQuery,
} from './retail.dto.js';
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
const RETAIL_PAGE_SIZE = 20;
const INSPECTION = 24 * 60 * MINUTE;
const OVERDUE_REASON = 'Quá hẹn giao hơn 3 ngày, hệ thống tự hủy đơn.';
const BUYER_CANCEL = ['confirmed'];
const FARM_CANCEL = ['confirmed', 'preparing'];
/** Trạng thái Ban quản lý được hủy; dùng chung cho lệnh hủy và cờ trên danh sách đơn. */
export const ADMIN_CANCEL: readonly string[] = ['confirmed', 'preparing', 'in_transit'];
type CancelActor = 'buyer' | 'farm' | 'admin' | 'system';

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
  bundleSizeSnapshot: number | null;
  quantity: number;
  lineTotalVnd: string;
  unitPriceVnd: string;
  isSample: boolean;
  batchCode: string | null;
  batchStatus: string | null;
  harvestedQty: number | null;
  expectedHarvestOn: Date | string | null;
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
      const now = this.clock.now();
      const promise = retailPromise(now);
      if (dto.deliveryOn && dto.deliveryOn !== promise.deliveryOn)
        throw conflict(
          `Ngày giao đã đổi sang ${promise.deliveryOn.split('-').reverse().join('/')}. Vui lòng xác nhận lại trước khi đặt mua.`,
          'DELIVERY_DATE_CHANGED',
          promise,
        );
      const rows = (await this.cart.rows(manager, cartId, now)).filter(
        (row) => row.farmCanTransact,
      );
      const hasExtended = Boolean(address.province) || address.lat !== null || address.lng !== null;
      const snapshot = JSON.stringify(
        hasExtended
          ? [
              address.recipientName,
              address.recipientPhone,
              address.address,
              address.ward,
              address.district,
              address.province,
              address.lat,
              address.lng,
            ]
          : [
              address.recipientName,
              address.recipientPhone,
              address.address,
              address.ward,
              address.district,
            ],
      );
      if (
        cartRevision(rows, promise.deliveryOn) !== dto.revision ||
        dto.addressSnapshot !== snapshot
      )
        throw conflict(
          'Giỏ hàng, giá hoặc địa chỉ đã thay đổi. Vui lòng kiểm tra lại trước khi đặt mua.',
          'CHECKOUT_CHANGED',
        );
      for (const row of rows) {
        if (!row.available || row.quantity > row.maxQuantity)
          throw conflict(
            row.availabilityReason ?? 'Một mặt hàng không đủ tồn kho. Hãy điều chỉnh giỏ hàng.',
            row.unavailableCode ?? 'INSUFFICIENT_STOCK',
            {
              variantId: row.variantId,
              batchId: row.batchId,
              availableQty: row.maxQuantity,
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
        if (order.status === 'confirmed') await this.accounting.notifyReady(manager, order);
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
              bundleSizeSnapshot: item.unit === 'bo' ? item.bundleSize : null,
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
      await this.restock(manager, items);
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

  async list(user: AuthUser, farm: boolean, { group = 'all', page = 1 }: RetailListQuery) {
    const manager = this.database.manager;
    const owner = farm ? (await resolveFarmProfile(manager, user)).profile.id : user.id;
    const scoped = manager
      .createQueryBuilder(RetailOrder, 'r')
      .where(farm ? 'r.artisanId = :owner' : 'r.buyerId = :owner', { owner });
    // Đếm toàn bộ đơn thuộc tài khoản, không để lịch sử mới che mất đơn đang mở.
    const totals = await scoped
      .clone()
      .select('r.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('r.status')
      .getRawMany<{ status: string; count: string }>();
    const byStatus = new Map(totals.map((row) => [row.status, Number(row.count)]));
    const counts = Object.fromEntries(
      Object.entries(retailGroups).map(([key, statuses]) => [
        key,
        statuses.reduce<number>((sum, status) => sum + (byStatus.get(status) ?? 0), 0),
      ]),
    );
    const total = counts[group] ?? 0;
    const activePage = Math.min(page, Math.max(1, Math.ceil(total / RETAIL_PAGE_SIZE)));
    if (group !== 'all')
      scoped.andWhere('r.status IN (:...statuses)', { statuses: retailGroups[group] });
    const orders = await scoped
      .innerJoin(ArtisanProfile, 'f', 'f.id = r.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .select('r.id', 'id')
      .addSelect('r.code', 'code')
      .addSelect('r.status', 'status')
      .addSelect('r.version', 'version')
      .addSelect('r.reportedMissingAt', 'reportedMissingAt')
      .addSelect('r.missingAcknowledgedAt', 'missingAcknowledgedAt')
      .addSelect('r.totalVnd', 'totalVnd')
      .addSelect('r.isSampleOrder', 'isSampleOrder')
      .addSelect('r.createdAt', 'createdAt')
      .addSelect('r.timeSlot', 'timeSlot')
      .addSelect('f.name', 'farmName')
      .addSelect("(f.publicReady AND f.status = 'active' AND a.status = 'active')", 'farmVisible')
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'ASC')
      .offset((activePage - 1) * RETAIL_PAGE_SIZE)
      .limit(RETAIL_PAGE_SIZE)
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
          .leftJoin(Batch, 'b', 'b.id = i.batchId')
          .addSelect('b.status', 'batchStatus')
          .where('i.retailOrderId IN (:...orderIds)', { orderIds: orders.map((row) => row.id) })
          .orderBy('i.id')
          .getRawMany<{
            orderId: string;
            title: string;
            productId: string;
            productStatus: string;
            batchStatus: string | null;
          }>()
      : [];
    const titles = new Map<string, string[]>();
    const revoked = new Set(
      lines.filter((line) => line.batchStatus === 'revoked').map((line) => line.orderId),
    );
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
      counts,
      total,
      page: activePage,
      pageSize: RETAIL_PAGE_SIZE,
      items: orders.map(({ farmVisible: _farmVisible, ...row }) => {
        const coverId = coverOf({ id: row.id, farmVisible: _farmVisible });
        const timing = {
          status: row.status as string,
          createdAt: row.createdAt as Date,
          timeSlot: row.timeSlot as string,
        };
        return {
          ...row,
          expectedDeliveryEnd: promisedDeliveryEnd(timing.createdAt, timing.timeSlot),
          overdue: deliveryOverdue(timing, this.clock.now()),
          batchRevoked: revoked.has(row.id),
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
      'bundleSizeSnapshot',
      'unitPriceVnd',
      'quantity',
      'lineTotalVnd',
      'isSample',
    ])
      query.addSelect(`i.${column}`, column);
    return query
      .addSelect('b.code', 'batchCode')
      .addSelect('b.status', 'batchStatus')
      .addSelect('b.expectedHarvestOn', 'expectedHarvestOn')
      .addSelect('b.harvestedQty', 'harvestedQty')
      .where('i.retailOrderId = :id', { id })
      .orderBy('i.id')
      .getRawMany<OrderItem>();
  }

  async detail(user: AuthUser, id: string) {
    const manager = writeManager() ?? this.database.manager;
    const order = await this.order(manager, id);
    await this.authorize(manager, user, order);
    const buyer = user.role === 'member' && order.buyerId === user.id;
    const items = await this.items(manager, id);
    const offers =
      buyer && order.status === 'completed' && items.length
        ? await manager
            .createQueryBuilder(ProductVariant, 'v')
            .innerJoin(Product, 'p', 'p.id = v.productId')
            .innerJoin(ArtisanProfile, 'f', 'f.id = p.artisanId')
            .innerJoin(Account, 'owner', 'owner.id = f.accountId')
            .select('v.id', 'id')
            .addSelect('v.label', 'label')
            .addSelect('v.unit', 'unit')
            .addSelect('v.bundleSize', 'bundleSize')
            .addSelect('COALESCE(v.retailPrice, p.retailPrice)', 'price')
            .addSelect('v.stockQty', 'stockQty')
            .where('v.id IN (:...ids)', { ids: items.map((i) => i.variantId) })
            .andWhere("v.isActive = true AND p.status = 'visible'")
            .andWhere('(p.retailEnabled = true OR (p.isSampleBox = true AND v.isSample = true))')
            .andWhere('COALESCE(v.retailPrice, p.retailPrice) > 0')
            .andWhere(tradingFarmSql('f', 'owner'))
            .getRawMany<{
              id: string;
              label: string;
              unit: string;
              bundleSize: number | null;
              price: string;
              stockQty: number;
            }>()
        : [];
    const batchRevoked = items.some((item) => item.batchId && item.batchStatus === 'revoked');
    const today = vnDate(this.clock.now());
    const orderItems = items.map(({ harvestedQty, expectedHarvestOn: expected, ...item }) => {
      const expectedHarvestOn = dateOnly(expected);
      const offer = offers.find(
        (o) =>
          o.id === item.variantId &&
          o.unit === item.unitSnapshot &&
          (item.bundleSizeSnapshot == null || o.bundleSize === item.bundleSizeSnapshot),
      );
      return {
        ...item,
        expectedHarvestOn,
        waitForHarvest: Boolean(
          item.batchId && !readyForDelivery({ harvestedQty, expectedHarvestOn }, today),
        ),
        reorderOffer: offer ?? null,
      };
    });
    const waitForHarvest = orderItems.some((item) => item.waitForHarvest);
    const code = batchRevoked || waitForHarvest ? undefined : this.handoffCode(order);
    const otp = buyer ? code : undefined;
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
    const pendingPayment = buyer && order.status === 'pending_payment';
    const blocked =
      pendingPayment &&
      (await paymentBlocked(manager, { retailCheckoutGroupId: order.checkoutGroupId }));
    if (pendingPayment && !blocked) {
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
    const history = await this.history.list(manager, 'retail_order', id);
    const reasonOf = (from: string | null, to: string) =>
      history.findLast((row) => row.toStatus === to && (!from || row.fromStatus === from))
        ?.reason ?? null;
    // Hoàn một phần vẫn kết thúc ở completed. Chỉ bút toán của chính đơn này
    // và bản chi tương ứng mới cho biết số tiền và thời điểm thực chuyển.
    const refund = ['cancelled', 'refunded', 'completed'].includes(order.status)
      ? await manager.findOne(EscrowLedgerEntry, {
          select: { amountVnd: true, paymentId: true, createdAt: true },
          where: { retailOrderId: id, entryType: 'refund_buyer' },
        })
      : null;
    const refundPayout =
      refund?.paymentId &&
      (await manager.findOne(RefundPayout, {
        select: { paidAt: true },
        where: { paymentId: refund.paymentId },
      }));
    const overdue = deliveryOverdue(order, this.clock.now());
    // Đã qua `authorize`: không phải người mua thì là người của vườn bán.
    const farmActive = !buyer && user.farm?.status === 'active';
    return {
      id: order.id,
      code: order.code,
      status: order.status,
      version: order.version,
      expectedDeliveryEnd: promisedDeliveryEnd(order.createdAt, order.timeSlot),
      overdue,
      canCancel: buyer
        ? BUYER_CANCEL.includes(order.status) || (order.status === 'preparing' && overdue)
        : farmActive && FARM_CANCEL.includes(order.status),
      canReportFailure: farmActive && order.status === 'in_transit',
      canReportMissing:
        buyer && order.status === 'in_transit' && overdue && !order.reportedMissingAt,
      reportedMissingAt: order.reportedMissingAt,
      missingAcknowledgedAt: order.missingAcknowledgedAt,
      batchRevoked,
      waitForHarvest,
      canConfirm: buyer && order.status === 'delivered',
      cancelReason: order.status === 'cancelled' ? reasonOf(null, 'cancelled') : null,
      deliveryFailedReason:
        order.status === 'preparing' ? reasonOf('in_transit', 'preparing') : null,
      refund: refund && {
        amountVnd: refund.amountVnd,
        createdAt: refund.createdAt,
        paidAt: refundPayout ? refundPayout.paidAt : null,
      },
      // Phí sàn sẽ trừ vào ví khi đơn thu hộ hoàn tất; chỉ cho người của vườn bán biết trước khi giao.
      codFeeVnd:
        !buyer && order.paymentMethod === 'cod' && ADMIN_CANCEL.includes(order.status)
          ? settlement(BigInt(order.totalVnd), 0n, order.commissionBps).commission.toString()
          : null,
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
      items: orderItems,
      images,
      otp,
      otpLocked:
        !batchRevoked && !waitForHarvest && order.status === 'in_transit' && code === undefined,
      paymentBlocked: blocked,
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

  /** Mã đang dùng được của đơn đang giao; đã khóa vì sai nhiều lần hoặc khóa máy chủ đã đổi thì không có. */
  private handoffCode(order: RetailOrderRow): string | undefined {
    if (order.status !== 'in_transit' || order.otpAttempts >= 5 || !order.otpEncrypted) return;
    return reveal(this.otpKey(), order.otpEncrypted, 'retail:' + order.id);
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

  /** Chỗ giữ trước lúc đóng/ngừng bán vẫn hợp lệ. Thu hồi chặn cả mã đã cấp trước đó. */
  private async checkBatches(manager: EntityManager, id: string, dispatch: boolean) {
    const items = await this.items(manager, id);
    const groups = groupBy(
      items.filter((item) => item.batchId),
      (item) => item.batchId!,
    );
    const batches = await lockBatchesOrdered(manager, [...groups.keys()]);
    const today = vnDate(this.clock.now());
    for (const [batchId, lines] of groups) {
      const batch = batches.get(batchId);
      if (!batch || !['published', 'closed'].includes(batch.status))
        throw conflict(
          'Đơn có lô bị thu hồi. Tạm dừng giao và liên hệ điều phối.',
          'BATCH_REVOKED',
        );
      // Đơn cũ đã giữ trước khi bắt buộc ngày thu có thể dùng lô đóng sổ không sửa được nữa.
      if (dispatch && !readyForDelivery(batch, today))
        throw conflict(
          'Chưa tới ngày thu hoạch. Nhà vườn cần xác nhận sản lượng thực thu nếu thu sớm.',
          'BATCH_NOT_READY',
        );
      if (
        batch.reservedQty - batch.deliveredQty <
        lines.reduce((sum, line) => sum + line.quantity, 0)
      )
        throw conflict('Lô không còn đủ lượng giữ cho đơn.', 'INSUFFICIENT_BATCH_CAPACITY');
    }
    return groups;
  }

  async advance(user: AuthUser, id: string, version: number, to: 'preparing' | 'in_transit') {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      await this.authorize(manager, user, order, true);
      this.assertVersion(order, version, to === 'preparing' ? 'confirmed' : 'preparing');
      await this.checkBatches(manager, id, to === 'in_transit');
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
      await this.checkBatches(manager, id, true);
      if (this.handoffCode(order) !== undefined) throw conflict('Mã bàn giao vẫn còn hiệu lực.');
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
      const batches = await this.checkBatches(manager, id, true);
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
      // Chỉ người mua được xác nhận, nếu không nhà vườn tự giải ngân và bỏ qua hạn kiểm nhận (FR-ORD-03).
      if (order.buyerId !== user.id) throw forbidden('Chỉ khách mua được xác nhận đã nhận hàng.');
      this.assertVersion(order, version, 'delivered');
      await this.complete(manager, order, user.id);
    });
    return this.detail(user, id);
  }

  private async alertCoordinator(manager: EntityManager, order: RetailOrder, reminder = false) {
    await this.notifications.notifyAdmins(
      manager,
      {
        type: reminder ? 'retail_order.missing_reminder' : 'retail_order.missing',
        title: `${reminder ? 'Chưa có người xác minh' : 'Khách báo chưa nhận hàng'} · ${order.code}`,
        link: `/quan-tri/don-ban-le?tim=${encodeURIComponent(order.code)}`,
      },
      COORDINATOR_ROLES,
    );
  }

  async reportMissing(user: AuthUser, id: string, version: number) {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      if (order.buyerId !== user.id) throw notFound();
      this.assertVersion(order, version, 'in_transit');
      const now = this.clock.now();
      if (order.reportedMissingAt || !deliveryOverdue(order, now))
        throw conflict(
          'Chỉ báo một lần khi đơn đang giao đã quá hẹn hơn 24 giờ.',
          'MISSING_REPORT_UNAVAILABLE',
        );
      await manager.update(RetailOrder, { id }, { reportedMissingAt: now, version: version + 1 });
      await this.history.record(manager, {
        entityType: 'retail_order',
        entityId: id,
        from: order.status,
        to: order.status,
        actorId: user.id,
        reason: 'Khách báo chưa nhận hàng, chờ điều phối xác minh.',
      });
      await this.alertCoordinator(manager, order);
      await this.notifications.notify(manager, await farmOperators(manager, order.artisanId), {
        type: 'retail_order.missing',
        title: `Khách báo chưa nhận đơn ${order.code}. Hãy kiểm tra chuyến giao.`,
        link: `/quan-ly/don-ban-le/${id}`,
      });
    });
    return this.detail(user, id);
  }

  async acknowledgeMissing(user: AuthUser, id: string, version: number) {
    if (!hasRole(user.role, COORDINATOR_ROLES)) throw forbidden();
    return this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      this.assertVersion(order, version, 'in_transit');
      if (!order.reportedMissingAt || order.missingAcknowledgedAt)
        throw conflict('Không có báo cáo đang chờ tiếp nhận.', 'MISSING_REPORT_UNAVAILABLE');
      const now = this.clock.now();
      await manager.update(
        RetailOrder,
        { id },
        { missingAcknowledgedAt: now, version: version + 1 },
      );
      await this.history.record(manager, {
        entityType: 'retail_order',
        entityId: id,
        from: order.status,
        to: order.status,
        actorId: user.id,
        reason: 'Điều phối đã tiếp nhận báo chưa nhận hàng.',
      });
      await this.notifications.notify(manager, [order.buyerId], {
        type: 'retail_order.investigating',
        title: `Điều phối đang xác minh đơn ${order.code}`,
        link: `/don-mua/${id}`,
      });
      return { id, version: version + 1, missingAcknowledgedAt: now };
    });
  }

  /** Khách mua hoặc người của vườn bán hủy đơn trước khi giao. */
  async cancel(user: AuthUser, id: string, version: number, reason: string) {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      await this.authorize(manager, user, order);
      const buyer = order.buyerId === user.id;
      this.assertVersion(order, version, order.status);
      const allowed = buyer
        ? BUYER_CANCEL.includes(order.status) ||
          (order.status === 'preparing' && deliveryOverdue(order, this.clock.now()))
        : FARM_CANCEL.includes(order.status);
      if (!allowed)
        throw conflict(
          buyer && order.status === 'preparing'
            ? 'Nhà vườn đang chuẩn bị. Bạn hủy được khi đơn trễ hẹn giao hơn 24 giờ.'
            : 'Đơn không còn ở bước hủy được.',
          'RETAIL_ORDER_NOT_CANCELLABLE',
          { version: order.version, status: order.status },
        );
      await this.release(manager, order, user.id, reason, buyer ? 'buyer' : 'farm');
    });
    return this.detail(user, id);
  }

  /** Ban quản lý hủy thay, kể cả khi đơn đang giao. */
  async cancelByAdmin(user: AuthUser, id: string, version: number, reason: string) {
    if (!hasRole(user.role, COORDINATOR_ROLES)) throw forbidden();
    return this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      this.assertVersion(order, version, order.status);
      if (!ADMIN_CANCEL.includes(order.status))
        throw conflict('Đơn không còn ở bước hủy được.', 'RETAIL_ORDER_NOT_CANCELLABLE', {
          version: order.version,
          status: order.status,
        });
      await this.release(manager, order, user.id, reason, 'admin');
      return { id, status: 'cancelled', version: order.version + 1 };
    });
  }

  /** Hủy đơn chưa giao (đã khóa dòng đơn): trả tồn, hoàn tiền trả trước và báo cho phía còn lại. */
  private async release(
    manager: EntityManager,
    order: RetailOrderRow,
    actorId: string | null,
    reason: string,
    actor: CancelActor,
  ) {
    await this.restock(manager, await this.items(manager, order.id));
    // Đơn thu hộ chưa giao thì chưa ai cầm tiền, không có gì để hoàn.
    if (order.paymentMethod !== 'cod')
      await this.accounting.refundCancelled(manager, order, actorId);
    await manager.update(
      RetailOrder,
      { id: order.id },
      { otpHash: null, otpEncrypted: null, otpAttempts: 0 },
    );
    await this.accounting.transition(manager, order, 'cancelled', actorId, reason);
    const message = { type: 'retail_order.cancelled', title: `Đơn ${order.code} đã hủy` };
    if (actor !== 'buyer')
      await this.notifications.notify(manager, [order.buyerId], {
        ...message,
        link: `/don-mua/${order.id}`,
      });
    if (actor !== 'farm') {
      await this.notifications.notify(manager, await farmOperators(manager, order.artisanId), {
        ...message,
        link: `/quan-ly/don-ban-le/${order.id}`,
      });
    }
  }

  /** Trả tồn biến thể và chỗ đã giữ của lô, khóa theo thứ tự biến thể rồi lô. */
  private async restock(manager: EntityManager, items: OrderItem[]) {
    await this.lockStock(manager, items);
    for (const item of items) {
      await this.adjustStock(manager, item.variantId, item.quantity);
      if (item.batchId) await this.adjustReserved(manager, item.batchId, -item.quantity);
    }
  }

  /** Giao không thành công: đơn về bước chuẩn bị, mã cũ bị xóa để giao lại hoặc hủy. */
  async deliveryFailed(user: AuthUser, id: string, version: number, reason: string) {
    await this.tx(async (manager) => {
      const order = await this.order(manager, id, true);
      await this.authorize(manager, user, order, true);
      this.assertVersion(order, version, 'in_transit');
      await manager.update(
        RetailOrder,
        { id },
        {
          otpHash: null,
          otpEncrypted: null,
          otpAttempts: 0,
          reportedMissingAt: null,
          missingAcknowledgedAt: null,
          missingRemindedAt: null,
        },
      );
      // Ảnh bàn giao thuộc lần giao này; lần giao sau phải có ảnh mới.
      await this.media.removeAll(manager, POD_OWNER, id);
      await this.accounting.transition(manager, order, 'preparing', user.id, reason);
      await this.notifications.notify(manager, [order.buyerId], {
        type: 'retail_order.delivery_failed',
        title: `Đơn ${order.code} giao chưa thành công`,
        link: `/don-mua/${order.id}`,
      });
    });
    return this.detail(user, id);
  }

  /** Các nhóm việc độc lập; một bản ghi hay một nhóm lỗi không chặn phần còn lại. */
  async sweep() {
    const now = this.clock.now();
    await sweepEach(
      [
        () => this.expireUnpaid(now),
        () => this.cancelOverdue(now),
        () => this.completeInspected(now),
        () => this.remindMissing(now),
      ],
      (job) => job(),
    );
  }

  private async remindMissing(now: Date) {
    const cutoff = new Date(now.getTime() - 24 * 60 * MINUTE);
    const waiting = await this.database.manager.find(RetailOrder, {
      select: { id: true },
      where: {
        status: 'in_transit',
        reportedMissingAt: LessThanOrEqual(cutoff),
        missingAcknowledgedAt: IsNull(),
        missingRemindedAt: IsNull(),
      },
      order: { reportedMissingAt: 'ASC', id: 'ASC' },
      take: 100,
    });
    await sweepEach(waiting, ({ id }) =>
      this.database.transaction(async (manager) => {
        const order = await this.order(manager, id, true);
        if (
          order.status !== 'in_transit' ||
          !order.reportedMissingAt ||
          order.reportedMissingAt > cutoff ||
          order.missingAcknowledgedAt ||
          order.missingRemindedAt
        )
          return;
        await this.alertCoordinator(manager, order, true);
        await manager.update(RetailOrder, { id }, { missingRemindedAt: now });
      }),
    );
  }

  private async expireUnpaid(now: Date) {
    const due = await this.database
      .createQueryBuilder(RetailOrder, 'r')
      .select('r.checkoutGroupId', 'checkoutGroupId')
      .distinct(true)
      .where("r.status = 'pending_payment'")
      .andWhere('r.paymentExpiresAt <= :now', { now })
      .limit(100)
      .getRawMany<{ checkoutGroupId: string }>();
    await sweepEach(due, ({ checkoutGroupId }) =>
      this.database.transaction(async (manager) => {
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
        await this.restock(manager, items);
        for (const row of rows) await this.accounting.transition(manager, row, 'cancelled', null);
      }),
    );
  }

  private async cancelOverdue(now: Date) {
    // Mốc hẹn luôn sau lúc đặt, nên đơn mới hơn 72 giờ chắc chắn chưa tới hạn tự hủy.
    const candidates = await this.database.manager.find(RetailOrder, {
      select: { id: true, createdAt: true, timeSlot: true },
      where: {
        status: In(FARM_CANCEL),
        createdAt: LessThanOrEqual(new Date(now.getTime() - AUTO_CANCEL_GRACE_MS)),
      },
      order: { createdAt: 'ASC', id: 'ASC' },
      take: 200,
    });
    const due = candidates.filter(
      (row) =>
        now.getTime() >
        promisedDeliveryEnd(row.createdAt, row.timeSlot).getTime() + AUTO_CANCEL_GRACE_MS,
    );
    await sweepEach(due, ({ id }) =>
      this.database.transaction(async (manager) => {
        const order = await this.order(manager, id, true);
        if (FARM_CANCEL.includes(order.status))
          await this.release(manager, order, null, OVERDUE_REASON, 'system');
      }),
    );
  }

  private async completeInspected(now: Date) {
    const waiting = await this.database.manager.find(RetailOrder, {
      select: { id: true },
      where: { status: 'delivered', inspectionEndsAt: LessThanOrEqual(now) },
      order: { inspectionEndsAt: 'ASC', id: 'ASC' },
      take: 100,
    });
    await sweepEach(waiting, ({ id }) =>
      this.database.transaction(async (manager) => {
        const order = await this.order(manager, id, true);
        if (order.status === 'delivered' && order.inspectionEndsAt! <= now)
          await this.complete(manager, order, null);
      }),
    );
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

  /** Giao dịch thanh toán gắn với đơn sỉ, nhóm đơn lẻ hoặc vé tham quan của khách. */
  private buyerPayments(manager: EntityManager, userId: string) {
    return manager
      .createQueryBuilder(PaymentTransaction, 't')
      .leftJoin(Order, 'o', 'o.id = t.orderId')
      .leftJoin(QuotationRequest, 'q', 'q.id = o.requestId')
      .leftJoin(RetailCheckoutGroup, 'g', 'g.id = t.retailCheckoutGroupId')
      .leftJoin(TourBooking, 'tb', 'tb.id = t.tourBookingId')
      .where('COALESCE(q.buyerId, g.buyerId, tb.buyerId) = :userId', { userId });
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
    const quote = (name: string) => manager.connection.driver.escape(name);
    const moving = manager
      .createQueryBuilder(Allocation, 'a')
      .innerJoin(Shipment, 's', "s.allocationId = a.id AND s.status = 'in_transit'")
      .select('1')
      .where('a.orderId = o.id')
      .getQuery();
    const [rfqs, actions, retail, tours, inTransit, recentOrders, spend, latestWholesaleRows] =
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
        buyerActions(manager, user.id, now),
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
          .andWhere('b.reportedAt IS NULL')
          .andWhere('(s.visitDate > :today OR (s.visitDate = :today AND s.endTime > :time))', {
            today,
            time: vnTime(now),
          })
          .orderBy('s.visitDate', 'ASC')
          .addOrderBy('s.startTime', 'ASC')
          .addOrderBy('b.createdAt', 'DESC')
          .addOrderBy('b.id', 'DESC')
          .limit(6)
          .getRawMany<
            DashboardRow & {
              experienceId: string;
              artisanId: string;
              visitDate: Date | string;
              endTime: string;
            }
          >()
          .then((rows) =>
            counted(rows).map((row) => ({
              ...row,
              visitDate: dateOnly(row.visitDate),
              refreshAfterMs: vnSlotTimestamp(row.visitDate, row.endTime).getTime() - now.getTime(),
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
        // Tiền thực chi: tiền đã đối soát và tiền mặt đã trả cho đơn COD, trừ tiền hoàn; tháng theo giờ Việt Nam.
        this.union(
          manager,
          ['amount', 'paidAt'],
          [
            this.buyerPayments(manager, user.id)
              .select('t.amountVnd', 'amount')
              .addSelect('t.createdAt', 'paidAt')
              .andWhere("t.status = 'settled'"),
            // Tiền hoàn trừ vào tháng đã trả khoản gốc. Bỏ khoản hoàn của tiền đến trễ hoặc sai số tiền
            // (có `externalEventId`) vì khoản đó chưa từng được tính là đã chi.
            this.buyerPayments(manager, user.id)
              .select('0 - t.amountVnd', 'amount')
              .addSelect(
                `COALESCE((${manager
                  .createQueryBuilder(PaymentTransaction, 's')
                  .select('MIN(s.createdAt)')
                  .where("s.status = 'settled'")
                  // Cột của truy vấn ngoài (`t`) không được TypeORM thoát tên trong truy vấn con.
                  .andWhere(
                    `(${['orderId', 'retailCheckoutGroupId', 'tourBookingId']
                      .map((column) => `s.${column} = t.${quote(column)}`)
                      .join(' OR ')})`,
                  )
                  .getQuery()}), t.createdAt)`,
                'paidAt',
              )
              .andWhere("t.type = 'refund' AND t.externalEventId IS NULL"),
            manager
              .createQueryBuilder(RetailOrder, 'r')
              .select('r.totalVnd', 'amount')
              .addSelect('COALESCE(r.completedAt, r.deliveredAt)', 'paidAt')
              .where('r.buyerId = :userId', { userId: user.id })
              // Đơn COD bị hoàn toàn bộ vẫn đã trả tiền mặt; khoản hoàn được trừ ở vế trên.
              .andWhere("r.paymentMethod = 'cod' AND r.status IN ('completed', 'refunded')"),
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
      serverNow: now,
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
        action: total(rfqs) + actions.actionCount + total(retail),
        rfqs: total(rfqs),
        inTransit: total(inTransit),
        tours: total(tours),
      },
      spendVnd: spend[0]?.amount ?? '0',
      spendMonthVnd: spend[0]?.month ?? '0',
      deposits: actions.deposits,
      wholesaleDeliveries: actions.wholesaleDeliveries,
      payments: actions.payments,
      receipts: actions.receipts,
      overdueDeliveries: actions.overdueDeliveries,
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
