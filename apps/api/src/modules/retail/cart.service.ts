import { vnDate } from '../../common/dates.js';
import { acceptsNewOrders } from '../traceability/batch-rules.js';
import { groupBy, retailPromise, readyForRetail } from './retail-rules.js';
import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { type DataSource, type EntityManager, type FindOptionsWhere, IsNull } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import {
  assertNotOwnFarm,
  farmTradingIneligibleReason,
  loadFarmMembership,
} from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { hashToken } from '../auth/password.js';
import { PRODUCT_OWNER } from '../catalog/catalog.service.js';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Product, ProductVariant } from '../catalog/catalog.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { MediaService } from '../media/media.service.js';
import type { CartItemDto } from './retail.dto.js';
import { Cart, CartItem } from './retail.entities.js';

export const OWN_FARM_CART_MESSAGE = 'Bạn không thể mua sản phẩm của nhà vườn mình.';
export const GUEST_CART_COOKIE = 'vbloom_cart';
const CART_LIMIT = 100;
export const shippingFeeVnd = 30_000n;

export interface CartIdentity {
  accountId?: string;
  token?: string;
}
export function identity(user: AuthUser | undefined, raw: string | null): CartIdentity {
  if (user?.role === 'member') return { accountId: user.id };
  return raw && /^[a-f0-9]{64}$/.test(raw) ? { token: raw } : {};
}

export interface CartRow {
  variantId: string;
  batchId: string | null;
  productId: string;
  quantity: number;
  unit: string;
  bundleSize: number | null;
  productName: string;
  productSlug: string;
  label: string;
  artisanId: string;
  farmName: string;
  farmSlug: string;
  stockQty: number;
  currentPrice: string | null;
  batchAvailable: number | null;
  batchCode: string | null;
  batchStatus: string | null;
  saleEndsOn: string | null;
  expectedHarvestOn: string | null;
  harvestedQty: number | null;
  available: boolean;
  isSampleBox: boolean;
  codEnabled: boolean;
  farmCanTransact: boolean;
  farmUnavailableReason: string | null;
}

export function cartRevision(rows: CartRow[], deliveryOn: string) {
  return hashToken(
    JSON.stringify([
      shippingFeeVnd.toString(),
      deliveryOn,
      rows.map((r) => [
        r.artisanId,
        r.productId,
        r.variantId,
        r.batchId,
        r.quantity,
        r.unit,
        r.bundleSize,
        r.productName,
        r.label,
        r.currentPrice,
        r.isSampleBox,
      ]),
    ]),
  );
}
/** Tính sức chứa còn lại cho mỗi dòng sau khi trừ các dòng khác dùng chung phiên bản hoặc lô. */
export function cartCapacity<
  T extends Pick<CartRow, 'variantId' | 'batchId' | 'quantity' | 'stockQty' | 'batchAvailable'>,
>(rows: T[]) {
  const variants = new Map<string, number>();
  const batches = new Map<string, number>();
  for (const row of rows) {
    variants.set(row.variantId, (variants.get(row.variantId) ?? 0) + row.quantity);
    if (row.batchId) batches.set(row.batchId, (batches.get(row.batchId) ?? 0) + row.quantity);
  }
  return rows.map((row) => {
    const variantLeft = row.stockQty - variants.get(row.variantId)! + row.quantity;
    const batchLeft = row.batchId
      ? (row.batchAvailable ?? 0) - batches.get(row.batchId)! + row.quantity
      : Infinity;
    return { ...row, maxQuantity: Math.max(0, Math.min(variantLeft, batchLeft, 1_000_000)) };
  });
}

@Injectable()
export class CartService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly media: MediaService,
  ) {}

  async lock(manager: EntityManager, identifier: CartIdentity, create: boolean) {
    if (!identifier.accountId && !identifier.token) return null;
    const column = identifier.accountId ? 'accountId' : 'guestTokenHash';
    const value = identifier.accountId ?? hashToken(identifier.token!);
    const carts = manager.getRepository(Cart);
    if (create)
      await carts
        .createQueryBuilder()
        .insert()
        .values({ [column]: value })
        .orIgnore()
        .execute();
    const row = await carts.findOne({
      select: { id: true },
      where: { [column]: value },
      lock: { mode: 'pessimistic_write' },
    });
    return row?.id ?? null;
  }

  async merge(accountId: string, token: string | undefined) {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
    await this.database.transaction(async (manager) => {
      const guest = await this.lock(manager, { token }, false);
      if (!guest) return;
      const member = await this.lock(manager, { accountId }, true);
      // QT-TK-11: bỏ dòng thuộc nhà vườn của chính tài khoản khi gộp giỏ khách.
      const farmId = (await loadFarmMembership(manager, accountId))?.id ?? null;
      const items = manager.getRepository(CartItem);
      const guestQuery = items.createQueryBuilder('i').where('i.cartId = :guest', { guest });
      if (farmId)
        guestQuery.andWhere(
          `i.variantId NOT IN ${guestQuery
            .subQuery()
            .select('v.id')
            .from(ProductVariant, 'v')
            .innerJoin(Product, 'p', 'p.id = v.productId')
            .where('p.artisanId = :farmId')
            .getQuery()}`,
          { farmId },
        );
      const guestItems = await guestQuery.orderBy('i.variantId').addOrderBy('i.batchId').getMany();
      if (guestItems.length > 0) {
        // Cả hai giỏ đã bị khóa dòng nên cộng dồn trong bộ nhớ không thể lệch với giao dịch khác.
        const key = (item: Pick<CartItem, 'variantId' | 'batchId'>) =>
          `${item.variantId}|${item.batchId ?? ''}`;
        const existing = new Map(
          (await items.findBy({ cartId: member! })).map((item) => [key(item), item]),
        );
        const inserts: Pick<CartItem, 'cartId' | 'variantId' | 'batchId' | 'quantity'>[] = [];
        for (const item of guestItems) {
          const current = existing.get(key(item));
          if (current)
            await items.update(
              { id: current.id },
              { quantity: Math.min(1_000_000, current.quantity + item.quantity) },
            );
          else
            inserts.push({
              cartId: member!,
              variantId: item.variantId,
              batchId: item.batchId,
              quantity: item.quantity,
            });
        }
        if (inserts.length > 0) await items.insert(inserts);
      }
      await manager.delete(Cart, { id: guest });
      await manager.update(Cart, { id: member! }, { updatedAt: this.clock.now() });
    });
  }

  async update(user: AuthUser | undefined, identifier: CartIdentity, item: CartItemDto) {
    if (user && !identifier.accountId) throw forbidden();
    const token = identifier.accountId
      ? undefined
      : (identifier.token ?? randomBytes(32).toString('hex'));
    const cartIdentity = { ...identifier, token };
    await this.database.transaction(async (manager) => {
      const id = await this.lock(manager, cartIdentity, item.quantity > 0);
      if (!id) return;
      const items = manager.getRepository(CartItem);
      const inCart = { cartId: id, variantId: item.variantId, batchId: item.batchId ?? IsNull() };
      if (item.quantity === 0) {
        await items.delete(inCart);
      } else {
        const variant = await manager
          .createQueryBuilder(ProductVariant, 'v')
          .innerJoin(Product, 'p', 'p.id = v.productId')
          .innerJoin(ArtisanProfile, 'f', 'f.id = p.artisanId')
          .innerJoin(Account, 'a', 'a.id = f.accountId')
          .select('v.productId', 'productId')
          .addSelect('v.unit', 'unit')
          .addSelect('p.artisanId', 'artisanId')
          .addSelect('f.name', 'farmName')
          .addSelect('f.status', 'farmStatus')
          .addSelect('f.publicReady', 'publicReady')
          .addSelect('f.bankCode', 'bankCode')
          .addSelect('f.bankAccountNumber', 'bankAccountNumber')
          .addSelect('f.bankAccountHolder', 'bankAccountHolder')
          .addSelect('a.status', 'ownerStatus')
          .where('v.id = :variantId', { variantId: item.variantId })
          .andWhere('v.isActive = :yes', { yes: true })
          .andWhere("p.status = 'visible'")
          .andWhere('(p.retailEnabled = :yes OR (p.isSampleBox = :yes AND v.isSample = :yes))')
          .andWhere('COALESCE(v.retailPrice, p.retailPrice) > 0')
          .andWhere("a.status = 'active' AND f.status = 'active' AND f.publicReady = :yes")
          .getRawOne<{
            productId: string;
            unit: string;
            artisanId: string;
            farmName: string;
            farmStatus: ArtisanProfile['status'];
            publicReady: boolean;
            bankCode: string;
            bankAccountNumber: string;
            bankAccountHolder: string;
            ownerStatus: string;
          }>();
        if (!variant) throw notFound('Phiên bản hoa này chưa bán lẻ.');
        assertNotOwnFarm(user, variant.artisanId, OWN_FARM_CART_MESSAGE);
        const ineligible = farmTradingIneligibleReason(
          {
            status: variant.farmStatus,
            publicReady: Boolean(variant.publicReady),
            bankCode: variant.bankCode ?? '',
            bankAccountNumber: variant.bankAccountNumber ?? '',
            bankAccountHolder: variant.bankAccountHolder ?? '',
          },
          variant.ownerStatus,
        );
        if (ineligible) {
          throw conflict(
            `Nhà vườn ${variant.farmName} tạm chưa nhận đơn mua lẻ. ${ineligible}`,
            'FARM_NOT_ELIGIBLE',
            { artisanId: variant.artisanId, farmName: variant.farmName },
          );
        }
        if (item.batchId) {
          const batch = await manager
            .createQueryBuilder(Batch, 'b')
            .innerJoin(Product, 'p', 'p.id = b.productId')
            .select('b.id', 'id')
            .where('b.id = :batchId AND b.productId = :productId', {
              batchId: item.batchId,
              productId: variant.productId,
            })
            .andWhere("b.status IN ('published', 'closed')")
            .andWhere('COALESCE(b.expectedUnit, p.unit) = :unit', { unit: variant.unit })
            .getRawOne();
          if (!batch)
            throw invalid({ batchId: ['Chọn lô đã công bố và đúng đơn vị của sản phẩm.'] });
        }
        const existing = await items.findOne({
          select: { quantity: true, batchId: true },
          where: inCart,
        });
        if (!existing) {
          const count = await items.countBy({ cartId: id });
          if (count >= CART_LIMIT)
            throw conflict('Giỏ hàng đã đạt giới hạn số mặt hàng.', 'CART_LIMIT');
        }
        const quantity = item.quantity + (item.add ? (existing?.quantity ?? 0) : 0);
        if (quantity > 1_000_000) throw invalid({ quantity: ['Số lượng vượt giới hạn.'] });
        await items
          .createQueryBuilder()
          .insert()
          .values({
            cartId: id,
            variantId: item.variantId,
            quantity,
            batchId: item.batchId ?? null,
          })
          .orUpdate(['quantity', 'batchId'], ['cartId', 'variantId', 'batchId'])
          .execute();
        // Kiểm tra ngay trong giao dịch giỏ. Giỏ chưa giữ hàng, khi chốt sẽ đọc lại dưới khóa kho.
        const row = (await this.rows(manager, id)).find(
          (r) => r.variantId === item.variantId && r.batchId === (item.batchId ?? null),
        );
        if (!row) throw conflict('Mặt hàng đã thay đổi. Vui lòng chọn lại.', 'CART_CHANGED');
        if (!row.available || quantity > row.maxQuantity) {
          throw conflict(
            row.availabilityReason ??
              `Bạn chọn ${quantity} ${row.batchId ? 'cho lô ' + row.batchCode : ''}, tối đa còn ${row.maxQuantity} sau khi trừ các dòng khác trong giỏ.`,
            row.unavailableCode ?? 'INSUFFICIENT_STOCK',
            { availableQty: row.maxQuantity, variantId: row.variantId, batchId: row.batchId },
          );
        }
      }
      await manager.update(Cart, { id }, { updatedAt: this.clock.now() });
    });
    return { token, cart: await this.list(cartIdentity) };
  }

  async rows(manager: EntityManager, cartId: string, now = this.clock.now()) {
    const { deliveryOn } = retailPromise(now);
    const today = vnDate(now);
    const rows = await manager
      .createQueryBuilder(CartItem, 'i')
      .innerJoin(ProductVariant, 'v', 'v.id = i.variantId')
      .innerJoin(Product, 'p', 'p.id = v.productId')
      .innerJoin(ArtisanProfile, 'f', 'f.id = p.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .leftJoin(Batch, 'b', 'b.id = i.batchId')
      .select('i.variantId', 'variantId')
      .addSelect('i.batchId', 'batchId')
      .addSelect('b.code', 'batchCode')
      .addSelect('b.status', 'batchStatus')
      .addSelect('CAST(b.saleEndsOn AS VARCHAR)', 'saleEndsOn')
      .addSelect('CAST(b.expectedHarvestOn AS VARCHAR)', 'expectedHarvestOn')
      .addSelect('b.harvestedQty', 'harvestedQty')
      .addSelect('i.quantity', 'quantity')
      .addSelect('v.unit', 'unit')
      .addSelect('v.label', 'label')
      .addSelect('v.bundleSize', 'bundleSize')
      .addSelect('v.stockQty', 'stockQty')
      .addSelect('p.id', 'productId')
      .addSelect('p.name', 'productName')
      .addSelect('p.slug', 'productSlug')
      .addSelect('f.id', 'artisanId')
      .addSelect('f.name', 'farmName')
      .addSelect('f.slug', 'farmSlug')
      .addSelect('f.codEnabled', 'codEnabled')
      .addSelect('f.status', 'farmStatus')
      .addSelect('f.publicReady', 'publicReady')
      .addSelect('f.bankCode', 'bankCode')
      .addSelect('f.bankAccountNumber', 'bankAccountNumber')
      .addSelect('f.bankAccountHolder', 'bankAccountHolder')
      .addSelect('a.status', 'ownerStatus')
      .addSelect('(v.isSample AND p.isSampleBox)', 'isSampleBox')
      .addSelect('COALESCE(v.retailPrice, p.retailPrice)', 'currentPrice')
      .addSelect(
        'CASE WHEN b.id IS NOT NULL THEN GREATEST(0, COALESCE(b.harvestedQty, b.expectedQty, 0) - b.reservedQty) END',
        'batchAvailable',
      )
      .addSelect(
        [
          '(v.isActive',
          "p.status = 'visible'",
          '(p.retailEnabled OR (p.isSampleBox AND v.isSample))',
          'f.publicReady',
          "a.status = 'active'",
          "f.status = 'active'",
          'COALESCE(v.retailPrice, p.retailPrice, 0) > 0',
          "(b.id IS NULL OR (b.status IN ('published', 'closed') AND COALESCE(b.expectedUnit, p.unit) = v.unit)))",
        ].join(' AND '),
        'available',
      )
      .where('i.cartId = :cartId', { cartId })
      .orderBy('f.id')
      .addOrderBy('i.variantId')
      .addOrderBy('i.batchId')
      .getRawMany<
        Omit<CartRow, 'farmCanTransact' | 'farmUnavailableReason'> & {
          farmStatus: ArtisanProfile['status'];
          publicReady: boolean;
          bankCode: string;
          bankAccountNumber: string;
          bankAccountHolder: string;
          ownerStatus: string;
        }
      >();
    return cartCapacity(rows).map(
      ({
        farmStatus,
        publicReady,
        bankCode,
        bankAccountNumber,
        bankAccountHolder,
        ownerStatus,
        ...row
      }) => {
        const reason = farmTradingIneligibleReason(
          {
            status: farmStatus,
            publicReady: Boolean(publicReady),
            bankCode: bankCode ?? '',
            bankAccountNumber: bankAccountNumber ?? '',
            bankAccountHolder: bankAccountHolder ?? '',
          },
          ownerStatus,
        );
        const closed =
          row.batchId &&
          !acceptsNewOrders({ status: row.batchStatus ?? '', saleEndsOn: row.saleEndsOn }, today);
        const early = row.batchId && !readyForRetail(row, deliveryOn);
        const unavailableCode = closed
          ? 'BATCH_NOT_FOR_SALE'
          : early && row.harvestedQty === null
            ? 'BATCH_NOT_READY'
            : null;
        const availabilityReason = closed
          ? row.batchStatus === 'revoked'
            ? 'Lô đã được thu hồi. Vui lòng bỏ dòng này.'
            : 'Lô đã ngừng nhận đơn mới. Vui lòng bỏ dòng này.'
          : early && row.harvestedQty === null
            ? row.expectedHarvestOn
              ? `Dự kiến thu ${row.expectedHarvestOn.split('-').reverse().join('/')}, sau ngày giao ${deliveryOn.split('-').reverse().join('/')}.`
              : 'Nhà vườn chưa xác nhận ngày thu hoạch của lô. Vui lòng hỏi vườn hoặc chọn lô khác.'
            : row.batchId && row.harvestedQty === 0
              ? 'Lô này không còn sản lượng để giao. Vui lòng chọn lô khác.'
              : !row.available
                ? 'Phiên bản này hiện chưa thể mua.'
                : null;
        return {
          ...row,
          available: row.available && !closed && !early,
          availabilityReason,
          unavailableCode,
          currentPrice: row.currentPrice === null ? null : String(row.currentPrice),
          farmCanTransact: reason === null,
          farmUnavailableReason: reason,
        };
      },
    );
  }

  async list(identifier: CartIdentity) {
    const manager = this.database.manager;
    const owners: FindOptionsWhere<Cart>[] = [];
    if (identifier.accountId) owners.push({ accountId: identifier.accountId });
    if (identifier.token) owners.push({ guestTokenHash: hashToken(identifier.token) });
    const cart =
      owners.length > 0
        ? await manager.findOne(Cart, { select: { id: true }, where: owners })
        : null;
    const now = this.clock.now();
    const promise = retailPromise(now);
    const rows = cart ? await this.rows(manager, cart.id, now) : [];
    // Ảnh đại diện chỉ cần cho màn giỏ hàng; thanh toán dùng `rows` nên không phải đọc ảnh.
    const productIds = [...new Set(rows.map((row) => row.productId))];
    const artisanIds = [...new Set(rows.map((row) => row.artisanId))];
    const [photos, farmAvatars] = await Promise.all([
      productIds.length > 0
        ? this.media.forOwners(PRODUCT_OWNER, productIds)
        : Promise.resolve(new Map()),
      artisanIds.length > 0
        ? this.media.forOwners('artisan-avatar', artisanIds)
        : Promise.resolve(new Map()),
    ]);
    const eligibleRows = rows.filter((row) => row.farmCanTransact);
    const groups = groupCart(
      rows.map((row) => ({ ...row, image: photos.get(row.productId)?.[0] ?? null })),
    ).map((group) => ({
      ...group,
      cutoffHint: promise.cutoffHint,
      farmAvatar: farmAvatars.get(group.artisanId)?.[0] ?? null,
    }));
    const needsReview = eligibleRows.some(
      (row) => !row.available || row.quantity > row.maxQuantity,
    );
    return {
      revision: cartRevision(eligibleRows, promise.deliveryOn),
      ...promise,
      needsReview,
      // Đếm số loại hoa chứ không cộng số cành: 60 cành ly vẫn là một sản phẩm trong giỏ.
      count: rows.length,
      payableCount: needsReview ? 0 : eligibleRows.length,
      totalVnd: needsReview
        ? '0'
        : groups
            .filter((group) => group.canTransact)
            .reduce((total, group) => total + BigInt(group.subtotalVnd) + shippingFeeVnd, 0n)
            .toString(),
      groups,
    };
  }
}

export function groupCart<T extends CartRow>(rows: T[]) {
  return [...groupBy(rows, (row) => row.artisanId)].map(([artisanId, items]) => ({
    artisanId,
    farmName: items[0]!.farmName,
    farmSlug: items[0]!.farmSlug,
    codEnabled: items[0]!.codEnabled,
    canTransact: items[0]!.farmCanTransact,
    unavailableReason: items[0]!.farmUnavailableReason,
    shippingFeeVnd: shippingFeeVnd.toString(),
    subtotalVnd: items
      .reduce((total, item) => total + BigInt(item.currentPrice ?? 0) * BigInt(item.quantity), 0n)
      .toString(),
    items,
  }));
}
