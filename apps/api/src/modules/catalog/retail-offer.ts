import type { Repository } from 'typeorm';
import type { Product } from './catalog.entities.js';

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
export function getRetailOffers(
  products: Repository<Product>,
  productIds: string[],
  sample = false,
) {
  if (!productIds.length) return Promise.resolve([]);
  return products.query<
    {
      productId: string;
      count: number;
      offer: { isSample: boolean; id: string; price: number; unit: string; label: string } | null;
    }[]
  >(
    `SELECT p.id AS "productId",
        (SELECT COUNT(*)::int FROM product_variants v WHERE v."productId" = p.id AND v."isActive") AS count,
        CASE WHEN r.id IS NOT NULL THEN json_build_object(
          'id', r.id,'isSample',r."isSample" AND p."isSampleBox", 'price', COALESCE(r."retailPrice", p."retailPrice"), 'unit', r.unit, 'label', r.label
        ) END AS offer
        FROM products p LEFT JOIN product_variants r ON r.id = (${sample ? sampleVariant : retailVariant})
        WHERE p.id = ANY($1)`,
    [productIds],
  );
}
