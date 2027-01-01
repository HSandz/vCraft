import type { SelectQueryBuilder } from 'typeorm';
import type { DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import type { ArtisanProfile } from './artisan-profile.entity.js';

/** Giữ cùng cách hiểu tháng và loại hoa trên danh bạ và bản đồ. Truy vấn hồ sơ dùng bí danh p. */
export function applyGardenFilters(
  qb: SelectQueryBuilder<ArtisanProfile>,
  dialect: DatabaseDialect,
  query: { month?: number; category?: string },
) {
  if (query.month) {
    // Tìm đúng vườn có sản phẩm công khai trong tháng và cùng loại nếu chọn cả hai.
    const season = qb
      .subQuery()
      .select('1')
      .from(Product, 'flower')
      .where("flower.artisanId = p.id AND flower.status = 'visible'")
      .andWhere(dialect.jsonArrayContains('flower.seasonMonths', 'month'));
    if (query.category)
      season
        .innerJoin(FlowerCategory, 'kind', 'kind.id = flower.categoryId')
        .andWhere('kind.slug = :category');
    qb.andWhere(`EXISTS ${season.getQuery()}`, { month: query.month, category: query.category });
  } else if (query.category) {
    qb.innerJoin(FlowerCategory, 'c', 'c.id = p.mainCategoryId').andWhere('c.slug = :category', {
      category: query.category,
    });
  }
}
