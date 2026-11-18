import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type ProductForm = 'cut' | 'pot' | 'seedling' | 'arrangement';
export type ProductUnit = 'canh' | 'bo' | 'chau' | 'lang' | 'cay';
export type ProductStatus = 'draft' | 'visible' | 'hidden';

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

  @CreateDateColumn({ type: 'timestamp' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp' })
  updatedAt!: Date;
}
