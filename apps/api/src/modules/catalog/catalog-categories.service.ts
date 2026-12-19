import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import type { Repository } from 'typeorm';

import { conflict, invalid, notFound } from '../../common/http.js';

import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { slugify } from '../artisans/profile-rules.js';

import { QuotationRequest } from '../quotations/quotation.entities.js';

import { FlowerCategory, Product } from './catalog.entities.js';

import { visibleProductsQuery } from './catalog-queries.js';

/** Phân loại hoa: danh sách công khai kèm số sản phẩm, BQL thêm/đổi tên/xóa. */
@Injectable()
export class CatalogCategoriesService {
  constructor(
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
  ) {}

  async listCategories() {
    const [categories, counts] = await Promise.all([
      this.categories.find({ order: { position: 'ASC', name: 'ASC' } }),
      visibleProductsQuery(this.products)
        .select('p.categoryId', 'categoryId')
        .addSelect('COUNT(*)', 'count')
        .groupBy('p.categoryId')
        .getRawMany<{ categoryId: string; count: string }>(),
    ]);
    return categories.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      productCount: Number(counts.find((x) => x.categoryId === c.id)?.count ?? 0),
    }));
  }

  async createCategory(name: string) {
    const base = slugify(name);
    if (!base) throw invalid({ name: ['Tên phân loại không hợp lệ.'] });
    let slug = base;
    for (let n = 2; await this.categories.existsBy({ slug }); n++) slug = `${base}-${n}`;
    const position = (await this.categories.count()) + 1;
    return this.categories.save(this.categories.create({ name, slug, position }));
  }

  async renameCategory(id: string, name: string) {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw notFound('Không tìm thấy phân loại.');
    category.name = name;
    return this.categories.save(category);
  }

  /** QT-SP-10: không xóa phân loại đang được dùng bởi sản phẩm, nhà vườn hoặc yêu cầu báo giá. */
  async deleteCategory(id: string): Promise<void> {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw notFound('Không tìm thấy phân loại.');
    const [products, profiles, requests] = await Promise.all([
      this.products.countBy({ categoryId: id }),
      this.profiles.countBy({ mainCategoryId: id }),
      this.requests.countBy({ categoryId: id }),
    ]);
    if (products + profiles + requests > 0) {
      throw conflict(
        'Phân loại đang được sử dụng nên không xóa được. Bạn có thể đổi tên.',
        'CATEGORY_IN_USE',
      );
    }
    await this.categories.delete({ id });
  }
}
