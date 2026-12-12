import type { Repository } from 'typeorm';
import type { Product } from './catalog.entities.js';

// Cùng một quy cách cho điều kiện lọc, sắp xếp và thẻ hoa. Giữ thứ tự do vườn chọn.
export const retailVariant = `SELECT v.id FROM product_variants v
  WHERE v."productId" = p.id AND v."isActive" AND v."stockQty" > 0
    AND (p."retailEnabled" OR p."isSampleBox")
    AND COALESCE(v."retailPrice", p."retailPrice") > 0
  ORDER BY v.position, v."createdAt", v.id LIMIT 1`;

export function getRetailOffers(products: Repository<Product>, productIds: string[]) {
  if (!productIds.length) return Promise.resolve([]);
  return products.query<
    {
      productId: string;
      count: number;
      offer: { id: string; price: number; unit: string; label: string } | null;
    }[]
  >(
    `SELECT p.id AS "productId",
        (SELECT COUNT(*)::int FROM product_variants v WHERE v."productId" = p.id AND v."isActive") AS count,
        CASE WHEN r.id IS NOT NULL THEN json_build_object(
          'id', r.id, 'price', COALESCE(r."retailPrice", p."retailPrice"), 'unit', r.unit, 'label', r.label
        ) END AS offer
        FROM products p LEFT JOIN product_variants r ON r.id = (${retailVariant})
        WHERE p.id = ANY($1)`,
    [productIds],
  );
}
