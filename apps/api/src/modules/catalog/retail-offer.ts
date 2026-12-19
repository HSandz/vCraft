import type { Repository } from 'typeorm';
import { type Product, ProductVariant } from './catalog.entities.js';

// Cùng một quy cách cho điều kiện lọc, sắp xếp và thẻ hoa. Giữ thứ tự do vườn chọn.
function offerSql(sample: boolean) {
  return `SELECT v.id FROM product_variants v
  WHERE v."productId" = p.id AND v."isActive" ${sample ? 'AND v."isSample"' : ''} AND v."stockQty" > 0
    AND (p."retailEnabled" OR (p."isSampleBox" AND v."isSample"))
    AND COALESCE(v."retailPrice", p."retailPrice") > 0
  ORDER BY v.position, v."createdAt", v.id LIMIT 1`;
}
export const retailVariant = offerSql(false);
export const sampleVariant = offerSql(true);
export interface RetailOffer {
  isSample: boolean;
  id: string;
  price: number;
  unit: string;
  label: string;
}

/** Số biến thể đang bán và biến thể đại diện (nếu có) của từng sản phẩm, giữ thứ tự do vườn chọn. */
export async function getRetailOffers(
  products: Repository<Product>,
  productIds: string[],
  sample = false,
) {
  if (!productIds.length) return [];
  const qb = products.createQueryBuilder('p');
  const count = qb
    .subQuery()
    .select('COUNT(*)')
    .from(ProductVariant, 'v')
    .where('v.productId = p.id')
    .andWhere('v.isActive = :active')
    .getQuery();
  const rows = await qb
    .select('p.id', 'productId')
    .addSelect(`(${count})`, 'count')
    .addSelect('r.id', 'offerId')
    .addSelect('(r.isSample AND p.isSampleBox)', 'offerIsSample')
    .addSelect('COALESCE(r.retailPrice, p.retailPrice)', 'offerPrice')
    .addSelect('r.unit', 'offerUnit')
    .addSelect('r.label', 'offerLabel')
    .leftJoin(ProductVariant, 'r', `r.id = (${sample ? sampleVariant : retailVariant})`)
    .where('p.id IN (:...productIds)', { productIds })
    .setParameter('active', true)
    .getRawMany<{
      productId: string;
      count: string | number;
      offerId: string | null;
      offerIsSample: boolean | null;
      offerPrice: string | number | null;
      offerUnit: string | null;
      offerLabel: string | null;
    }>();
  return rows.map((row) => ({
    productId: row.productId,
    count: Number(row.count),
    offer: row.offerId
      ? ({
          id: row.offerId,
          isSample: Boolean(row.offerIsSample),
          price: Number(row.offerPrice),
          unit: row.offerUnit!,
          label: row.offerLabel!,
        } satisfies RetailOffer)
      : null,
  }));
}
