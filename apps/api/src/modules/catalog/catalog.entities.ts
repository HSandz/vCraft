import {
  Column,
  CreateDateColumn,
  Entity,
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
export class FlowerCategory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 80 })
  slug!: string;

  @Column({ type: 'varchar', length: 80 })
  name!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;
}

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index()
  @Column({ type: 'uuid' })
  artisanId!: string;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 140 })
  slug!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Index()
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

  @Index()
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
@Unique(['productId', 'sku'])
@Index(['productId', 'position'])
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
