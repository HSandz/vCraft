import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { vndBigInt } from '../orders/valuation.js';

export type ProductForm = 'cut' | 'pot' | 'seedling' | 'arrangement';
export const PRODUCT_UNITS = ['canh', 'bo', 'chau', 'lang', 'cay', 'hop'] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];
export type ProductStatus = 'draft' | 'visible' | 'hidden';

export interface WholesaleTier {
  minQty: number;
  unitPrice: number;
}

@Entity('flower_categories')
@Index('IDX_641af39567af742fb261cedffe', ['slug'], { unique: true })
// Chỉ mục hàm search_flower_categories_name (gin) khai báo trong migration; TypeORM không mô tả được chỉ mục biểu thức.
export class FlowerCategory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 80 })
  slug!: string;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;
}

@Entity('products')
@Index('IDX_1846199852a695713b1f8f5e9a', ['status'])
@Index('IDX_464f927ae360106b783ed0b410', ['slug'], { unique: true })
@Index('IDX_b886e07c7045a2fcab56435783', ['artisanId'])
@Index('IDX_ff56834e735fa78a15d0cf2192', ['categoryId'])
// Chỉ mục hàm search_products_name (gin) khai báo trong migration; TypeORM không mô tả được chỉ mục biểu thức.
@Check('chk_products_retail_price', '(("retailPrice" IS NULL) OR ("retailPrice" > 0))')
@Check('chk_products_total_sold', '("totalSold" >= 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'fk_products_artisanId',
  onDelete: 'RESTRICT',
})
@ForeignKey('flower_categories', ['categoryId'], ['id'], {
  name: 'fk_products_categoryId',
  onDelete: 'RESTRICT',
})
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'varchar', length: 140 })
  slug!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'uuid' })
  categoryId!: string;

  @Column({ type: 'varchar', length: 16 })
  form!: ProductForm;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'varchar', length: 8 })
  unit!: ProductUnit;

  /** Số cành mỗi bó khi đơn vị là bó. */
  @Column({ type: 'int', nullable: true })
  bundleSize!: number | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  specNote!: string | null;

  /** Giá tham khảo, đồng trên một đơn vị tính (QT-SP-04). */
  @Column({ type: 'int' })
  referencePrice!: number;

  @Column({ type: 'timestamp' })
  priceUpdatedAt!: Date;

  @Column({ type: 'int', nullable: true })
  minWholesaleQty!: number | null;

  @Column({ type: 'simple-json', nullable: true })
  seasonMonths!: number[] | null;

  @Column({ type: 'varchar', length: 12, default: 'draft' })
  status!: ProductStatus;

  @Column({ type: 'boolean', default: false })
  featured!: boolean;

  @Column({ type: 'boolean', default: true })
  wholesaleEnabled!: boolean;

  @Column({ type: 'boolean', default: false })
  retailEnabled!: boolean;

  @Column({ type: 'bigint', nullable: true, transformer: vndBigInt })
  retailPrice!: number | null;

  @Column({ type: 'boolean', default: false })
  isSampleBox!: boolean;

  @Column({ type: 'jsonb', nullable: true })
  wholesaleTiers!: WholesaleTier[] | null;

  @Column({ type: 'int', default: 0 })
  totalSold!: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}

@Entity('product_variants')
@Unique('uq_product_variants_sku', ['productId', 'sku'])
@Index('idx_product_variants_product', ['productId', 'position'])
@Check('product_variants_retailPrice_check', '(("retailPrice" IS NULL) OR ("retailPrice" > 0))')
@Check('product_variants_stockQty_check', '("stockQty" >= 0)')
@Check(
  'product_variants_wholesalePrice_check',
  '(("wholesalePrice" IS NULL) OR ("wholesalePrice" > 0))',
)
@ForeignKey('products', ['productId'], ['id'], {
  name: 'product_variants_productId_fkey',
  onDelete: 'CASCADE',
})
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  productId!: string;

  @Column({ type: 'varchar', length: 64 })
  sku!: string;

  @Column({ type: 'varchar', length: 140 })
  label!: string;

  @Column({ type: 'varchar', length: 8 })
  unit!: ProductUnit;

  @Column({ type: 'int', nullable: true })
  bundleSize!: number | null;

  @Column({ type: 'bigint', nullable: true, transformer: vndBigInt })
  wholesalePrice!: number | null;

  @Column({ type: 'bigint', nullable: true, transformer: vndBigInt })
  retailPrice!: number | null;

  @Column({ type: 'int', default: 0 })
  stockQty!: number;
  @Column({ type: 'boolean', default: false }) isSample!: boolean;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ type: 'int', default: 0 })
  position!: number;

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
