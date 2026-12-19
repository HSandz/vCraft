import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';

import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import type { Repository } from 'typeorm';

import { invalid, notFound } from '../../common/http.js';

import type { AuthUser } from '../auth/auth.types.js';

import { ProductVariant } from './catalog.entities.js';
import type { ProductVariantDto } from './catalog.dto.js';
import { FarmProductService } from './farm-products.service.js';

import { variantView } from './catalog-queries.js';

/** Biến thể sản phẩm của nhà vườn (FR-CAT-02): quy cách, giá sỉ/lẻ, tồn kho. */
@Injectable()
export class ProductVariantService {
  constructor(
    @InjectRepository(ProductVariant) private readonly variants: Repository<ProductVariant>,
    private readonly farmProducts: FarmProductService,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  async listVariants(user: AuthUser, productId: string) {
    await this.farmProducts.ownProduct(user, productId);
    const rows = await this.variants.find({
      where: { productId },
      order: { position: 'ASC', createdAt: 'ASC' },
    });
    return rows.map((v) => variantView(v));
  }

  private validateVariant(dto: ProductVariantDto): void {
    if (dto.unit === 'bo' && !dto.bundleSize) {
      throw invalid({ bundleSize: ['Đơn vị là bó thì cần nhập số cành mỗi bó.'] });
    }
  }

  async createVariant(user: AuthUser, productId: string, dto: ProductVariantDto) {
    await this.farmProducts.ownProduct(user, productId);
    this.validateVariant(dto);
    const count = await this.variants.countBy({ productId });
    try {
      const saved = await this.variants.save(
        this.variants.create({
          productId,
          sku: dto.sku,
          label: dto.label,
          unit: dto.unit,
          bundleSize: dto.unit === 'bo' ? (dto.bundleSize ?? null) : null,
          wholesalePrice: dto.wholesalePrice ?? null,
          retailPrice: dto.retailPrice ?? null,
          stockQty: dto.stockQty,
          isSample: dto.isSample ?? false,
          isActive: dto.isActive ?? true,
          position: dto.position ?? count,
        }),
      );
      return variantView(saved);
    } catch (error) {
      if (this.dialect.isUniqueViolation(error)) {
        throw invalid({ sku: ['Mã SKU này đã tồn tại trong sản phẩm.'] });
      }
      throw error;
    }
  }

  async updateVariant(
    user: AuthUser,
    productId: string,
    variantId: string,
    dto: ProductVariantDto,
  ) {
    await this.farmProducts.ownProduct(user, productId);
    this.validateVariant(dto);
    const variant = await this.variants.findOneBy({ id: variantId, productId });
    if (!variant) throw notFound('Không tìm thấy quy cách biến thể.');
    Object.assign(variant, {
      sku: dto.sku,
      label: dto.label,
      unit: dto.unit,
      bundleSize: dto.unit === 'bo' ? (dto.bundleSize ?? null) : null,
      wholesalePrice: dto.wholesalePrice ?? null,
      retailPrice: dto.retailPrice ?? null,
      stockQty: dto.stockQty,
      isSample: dto.isSample ?? variant.isSample,
      isActive: dto.isActive ?? variant.isActive,
      position: dto.position ?? variant.position,
    });
    try {
      return variantView(await this.variants.save(variant));
    } catch (error) {
      if (this.dialect.isUniqueViolation(error)) {
        throw invalid({ sku: ['Mã SKU này đã tồn tại trong sản phẩm.'] });
      }
      throw error;
    }
  }

  async removeVariant(user: AuthUser, productId: string, variantId: string): Promise<void> {
    await this.farmProducts.ownProduct(user, productId);
    const result = await this.variants.delete({ id: variantId, productId });
    if (!result.affected) throw notFound('Không tìm thấy quy cách biến thể.');
  }
}
