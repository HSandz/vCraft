import { groupBy } from './retail-rules.js';
import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { assertNotOwnFarm, loadFarmMembership } from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { hashToken } from '../auth/password.js';
import { PRODUCT_OWNER } from '../catalog/catalog.service.js';
import { MediaService } from '../media/media.service.js';
import type { CartItemDto } from './retail.dto.js';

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
  productName: string;
  productSlug: string;
  label: string;
  artisanId: string;
  farmName: string;
  farmSlug: string;
  stockQty: number;
  currentPrice: string | null;
  batchAvailable: number | null;
  available: boolean;
  isSampleBox: boolean;
  codEnabled: boolean;
}

export function cartRevision(rows: CartRow[]) {
  return hashToken(
    JSON.stringify([
      shippingFeeVnd.toString(),
      rows.map((r) => [
        r.artisanId,
        r.productId,
        r.variantId,
        r.batchId,
        r.quantity,
        r.unit,
        r.productName,
        r.label,
        r.currentPrice,
        r.isSampleBox,
      ]),
    ]),
  );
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
    const field = identifier.accountId ? '"accountId"' : '"guestTokenHash"';
    const value = identifier.accountId ?? hashToken(identifier.token!);
    if (create)
      await manager.query(
        `INSERT INTO carts (${field}) VALUES ($1) ON CONFLICT (${field}) DO NOTHING`,
        [value],
      );
    const [row] = await manager.query<{ id: string }[]>(
      `SELECT id FROM carts WHERE ${field} = $1 FOR UPDATE`,
      [value],
    );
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
      await manager.query(
        `
        INSERT INTO cart_items ("cartId","variantId","batchId",quantity)
        SELECT $1,"variantId","batchId",quantity FROM cart_items
         WHERE "cartId" = $2 AND ($3::uuid IS NULL OR "variantId" NOT IN (
           SELECT v.id FROM product_variants v JOIN products p ON p.id = v."productId"
            WHERE p."artisanId" = $3::uuid))
        ORDER BY "variantId"
        ON CONFLICT ("cartId","variantId","batchId") DO UPDATE SET quantity = LEAST(1000000,cart_items.quantity + EXCLUDED.quantity)
      `,
        [member, guest, farmId],
      );
      await manager.query('DELETE FROM carts WHERE id = $1', [guest]);
      await manager.query('UPDATE carts SET "updatedAt" = $2 WHERE id = $1', [
        member,
        this.clock.now(),
      ]);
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
      if (item.quantity === 0) {
        await manager.query(
          'DELETE FROM cart_items WHERE "cartId" = $1 AND "variantId" = $2 AND "batchId" IS NOT DISTINCT FROM $3::uuid',
          [id, item.variantId, item.batchId ?? null],
        );
      } else {
        const [variant] = await manager.query<
          { productId: string; unit: string; artisanId: string }[]
        >(
          `SELECT v."productId",v.unit,p."artisanId" FROM product_variants v JOIN products p ON p.id = v."productId"
           JOIN artisan_profiles f ON f.id = p."artisanId" JOIN accounts a ON a.id = f."accountId"
           WHERE v.id = $1 AND v."isActive" AND p.status = 'visible' AND (p."retailEnabled" OR (p."isSampleBox" AND v."isSample"))
             AND COALESCE(v."retailPrice",p."retailPrice") > 0 AND a.status = 'active' AND f.status = 'active' AND f."publicReady"`,
          [item.variantId],
        );
        if (!variant) throw notFound('Phiên bản hoa này chưa bán lẻ.');
        assertNotOwnFarm(user, variant.artisanId, OWN_FARM_CART_MESSAGE);
        if (item.batchId) {
          const [batch] = await manager.query(
            `SELECT b.id FROM batches b JOIN products p ON p.id = b."productId"
            WHERE b.id = $1 AND b."productId" = $2 AND b.status IN ('published','closed')
             AND COALESCE(b."expectedUnit",p.unit) = $3`,
            [item.batchId, variant.productId, variant.unit],
          );
          if (!batch)
            throw invalid({ batchId: ['Chọn lô đã công bố và đúng đơn vị của sản phẩm.'] });
        }
        const [existing] = await manager.query<{ quantity: number; batchId: string | null }[]>(
          'SELECT quantity,"batchId" FROM cart_items WHERE "cartId" = $1 AND "variantId" = $2 AND "batchId" IS NOT DISTINCT FROM $3::uuid',
          [id, item.variantId, item.batchId ?? null],
        );
        if (!existing) {
          const [{ count }] = await manager.query(
            'SELECT count(*)::int AS count FROM cart_items WHERE "cartId" = $1',
            [id],
          );
          if (count >= CART_LIMIT)
            throw conflict('Giỏ hàng đã đạt giới hạn số mặt hàng.', 'CART_LIMIT');
        }
        const quantity = item.quantity + (item.add ? (existing?.quantity ?? 0) : 0);
        if (quantity > 1_000_000) throw invalid({ quantity: ['Số lượng vượt giới hạn.'] });
        await manager.query(
          `
          INSERT INTO cart_items ("cartId","variantId",quantity,"batchId") VALUES ($1,$2,$3,$4)
          ON CONFLICT ("cartId","variantId","batchId") DO UPDATE SET quantity = $3,"batchId" = $4`,
          [id, item.variantId, quantity, item.batchId ?? null],
        );
      }
      await manager.query('UPDATE carts SET "updatedAt" = $2 WHERE id = $1', [
        id,
        this.clock.now(),
      ]);
    });
    return { token, cart: await this.list(cartIdentity) };
  }

  async rows(manager: EntityManager, cartId: string) {
    return manager.query<CartRow[]>(
      `
      SELECT i."variantId",i."batchId",b.code AS "batchCode",i.quantity,v.unit,v.label,v."stockQty",
        p.id AS "productId",p.name AS "productName",p.slug AS "productSlug",
        f.id AS "artisanId",f.name AS "farmName",f.slug AS "farmSlug",f."codEnabled",(v."isSample" AND p."isSampleBox") AS "isSampleBox",
        COALESCE(v."retailPrice",p."retailPrice")::text AS "currentPrice",
        CASE WHEN b.id IS NOT NULL THEN GREATEST(0,COALESCE(b."harvestedQty",b."expectedQty",0) - b."reservedQty") END AS "batchAvailable",
        (v."isActive" AND p.status = 'visible' AND (p."retailEnabled" OR (p."isSampleBox" AND v."isSample")) AND f."publicReady"
         AND a.status = 'active' AND f.status = 'active' AND COALESCE(v."retailPrice",p."retailPrice",0) > 0
         AND (b.id IS NULL OR (b.status IN ('published','closed') AND COALESCE(b."expectedUnit",p.unit) = v.unit))) AS available
      FROM cart_items i JOIN product_variants v ON v.id = i."variantId" JOIN products p ON p.id = v."productId"
      JOIN artisan_profiles f ON f.id = p."artisanId" JOIN accounts a ON a.id = f."accountId"
      LEFT JOIN batches b ON b.id = i."batchId"
      WHERE i."cartId" = $1 ORDER BY f.id,i."variantId",i."batchId"
    `,
      [cartId],
    );
  }

  async list(identifier: CartIdentity) {
    const manager = this.database.manager;
    const [cart] = await manager.query<{ id: string }[]>(
      'SELECT id FROM carts WHERE "accountId" = $1 OR "guestTokenHash" = $2',
      [identifier.accountId ?? null, identifier.token ? hashToken(identifier.token) : null],
    );
    const rows = cart ? await this.rows(manager, cart.id) : [];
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
    const groups = groupCart(
      rows.map((row) => ({ ...row, image: photos.get(row.productId)?.[0] ?? null })),
    ).map((group) => ({
      ...group,
      farmAvatar: farmAvatars.get(group.artisanId)?.[0] ?? null,
    }));
    return {
      revision: cartRevision(rows),
      count: rows.reduce((quantity, row) => quantity + row.quantity, 0),
      totalVnd: groups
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
    shippingFeeVnd: shippingFeeVnd.toString(),
    subtotalVnd: items
      .reduce((total, item) => total + BigInt(item.currentPrice ?? 0) * BigInt(item.quantity), 0n)
      .toString(),
    cutoffHint: 'Chốt lúc 16:00 giờ Việt Nam cho chuyến ngày mai.',
    items,
  }));
}
