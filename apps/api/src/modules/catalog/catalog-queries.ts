import type { Repository, SelectQueryBuilder } from 'typeorm';

import { Account } from '../auth/account.entity.js';

import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { activeFarmSql } from '../artisans/farm-access.js';

import { Product, ProductVariant } from './catalog.entities.js';

/** Loại chủ sở hữu ảnh của sản phẩm (dùng cho `MediaService`). */
export const PRODUCT_OWNER = 'product';
/** Trạng thái lô hiện trên trang công khai. */
export const PUBLIC_BATCH_STATUSES = ['published', 'closed'];

/** Truy vấn nền cho sản phẩm hiển thị công khai: sản phẩm `visible` của nhà vườn đang hoạt động (QT-HS-01). */
/** Sản phẩm Đang hiển thị của nhà vườn Hoạt động có hồ sơ công khai (QT-SP-03). */
export function visibleProductsQuery(products: Repository<Product>): SelectQueryBuilder<Product> {
  return products
    .createQueryBuilder('p')
    .innerJoin(ArtisanProfile, 'ap', 'ap.id = p.artisanId')
    .innerJoin(Account, 'ac', 'ac.id = ap.accountId')
    .where("p.status = 'visible'")
    .andWhere(activeFarmSql('ap', 'ac'))
    .andWhere('ap.publicReady = :ready', { ready: true });
}

/** Hình dạng một biến thể sản phẩm trong API. */
export function variantView(v: ProductVariant) {
  return {
    id: v.id,
    sku: v.sku,
    label: v.label,
    unit: v.unit,
    bundleSize: v.bundleSize,
    wholesalePrice: v.wholesalePrice,
    retailPrice: v.retailPrice,
    stockQty: v.stockQty,
    isSample: v.isSample,
    isActive: v.isActive,
    position: v.position,
  };
}
