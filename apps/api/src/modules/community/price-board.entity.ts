import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type WholesalePriceEntryTrend = 'up' | 'down' | 'flat';
export type WholesalePriceEntryUnit = 'canh' | 'bo' | 'chau' | 'lang' | 'cay' | 'hop';

/** Bảng giá sỉ tham khảo của làng, do BQL hoặc nhà vườn cập nhật. */
@Entity('wholesale_price_entries')
@Index('wholesale_price_week_cat', ['effectiveWeek', 'categoryId'])
@Check('wholesale_price_entries_check', '("maxPriceVnd" >= "minPriceVnd")')
@Check('wholesale_price_entries_minPriceVnd_check', '("minPriceVnd" > 0)')
@Check('wholesale_price_entries_trend_check', "(trend IN ('up', 'down', 'flat'))")
@Check(
  'wholesale_price_entries_unit_check',
  "(unit IN ('canh', 'bo', 'chau', 'lang', 'cay', 'hop'))",
)
@ForeignKey('flower_categories', ['categoryId'], ['id'], {
  name: 'wholesale_price_entries_categoryId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['updatedById'], ['id'], {
  name: 'wholesale_price_entries_updatedById_fkey',
  onDelete: 'RESTRICT',
})
export class WholesalePriceEntry {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  categoryId!: string;

  @Column({ type: 'varchar', length: 120 })
  flowerLabel!: string;

  @Column({ type: 'varchar', length: 40 })
  grade!: string;

  @Column({ type: 'varchar', length: 8 })
  unit!: WholesalePriceEntryUnit;

  @Column({ type: 'bigint' })
  minPriceVnd!: string;

  @Column({ type: 'bigint' })
  maxPriceVnd!: string;

  @Column({ type: 'varchar', length: 8, default: 'flat' })
  trend!: WholesalePriceEntryTrend;

  @Column({ type: 'varchar', length: 16 })
  effectiveWeek!: string;

  @Column({ type: 'varchar', length: 400, nullable: true })
  note!: string | null;

  @Column({ type: 'uuid' })
  updatedById!: string;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
