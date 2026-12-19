import {
  Check,
  Column,
  Entity,
  ForeignKey,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

export type RfqLineItemUnit = 'canh' | 'bo' | 'chau' | 'lang' | 'cay' | 'hop';

/** Dòng hàng của yêu cầu báo giá nhiều dòng. */
@Entity('rfq_line_items')
@Unique('rfq_line_items_requestId_lineIndex_key', ['requestId', 'lineIndex'])
@Check('rfq_line_items_lineIndex_check', '(("lineIndex" >= 0) AND ("lineIndex" <= 19))')
@Check('rfq_line_items_quantity_check', '(quantity > 0)')
@Check('rfq_line_items_unit_check', "(unit IN ('canh', 'bo', 'chau', 'lang', 'cay', 'hop'))")
@ForeignKey('flower_categories', ['categoryId'], ['id'], {
  name: 'rfq_line_items_categoryId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('products', ['productId'], ['id'], {
  name: 'rfq_line_items_productId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('quotation_requests', ['requestId'], ['id'], {
  name: 'rfq_line_items_requestId_fkey',
  onDelete: 'CASCADE',
})
@ForeignKey('product_variants', ['variantId'], ['id'], {
  name: 'rfq_line_items_variantId_fkey',
  onDelete: 'RESTRICT',
})
export class RfqLineItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  requestId!: string;

  @Column({ type: 'int' })
  lineIndex!: number;

  @Column({ type: 'uuid' })
  categoryId!: string;

  @Column({ type: 'uuid', nullable: true })
  productId!: string | null;

  @Column({ type: 'uuid', nullable: true })
  variantId!: string | null;

  @Column({ type: 'varchar', length: 150 })
  title!: string;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'varchar', length: 8 })
  unit!: RfqLineItemUnit;

  @Column({ type: 'text', nullable: true })
  specNote!: string | null;
}

/** Danh sách nhà vườn được nhắm tới của yêu cầu báo giá, có thứ tự. */
@Entity('rfq_target_farms')
@Unique('rfq_target_farms_requestId_position_key', ['requestId', 'position'])
@Check('rfq_target_farms_position_check', '(("position" >= 0) AND ("position" <= 4))')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'rfq_target_farms_artisanId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('quotation_requests', ['requestId'], ['id'], {
  name: 'rfq_target_farms_requestId_fkey',
  onDelete: 'CASCADE',
})
export class RfqTargetFarm {
  @PrimaryColumn({ type: 'uuid' })
  requestId!: string;

  @PrimaryColumn({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'int' })
  position!: number;
}

/** Dòng giá của một chào giá, ứng với một dòng hàng của yêu cầu. */
@Entity('bid_line_items')
@Unique('bid_line_items_bidId_rfqLineItemId_key', ['bidId', 'rfqLineItemId'])
@Check('bid_line_items_maxQuantity_check', '("maxQuantity" > 0)')
@Check('bid_line_items_unitPrice_check', '(("unitPrice" >= 1) AND ("unitPrice" <= 100000000))')
@ForeignKey('batches', ['batchId'], ['id'], {
  name: 'bid_line_items_batchId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('bids', ['bidId'], ['id'], { name: 'bid_line_items_bidId_fkey', onDelete: 'CASCADE' })
@ForeignKey('rfq_line_items', ['rfqLineItemId'], ['id'], {
  name: 'bid_line_items_rfqLineItemId_fkey',
  onDelete: 'RESTRICT',
})
export class BidLineItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  bidId!: string;

  @Column({ type: 'uuid' })
  rfqLineItemId!: string;

  @Column({ type: 'bigint' })
  unitPrice!: string;

  @Column({ type: 'int' })
  maxQuantity!: number;

  @Column({ type: 'uuid', nullable: true })
  batchId!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes!: string | null;
}

export type BidRevisionRequestStatus = 'pending' | 'accepted' | 'declined';

/** Đề nghị khách yêu cầu nhà vườn chỉnh sửa chào giá. */
@Entity('bid_revision_requests')
@Unique('bid_revision_requests_bidId_key', ['bidId'])
@Check('bid_revision_requests_status_check', "(status IN ('pending', 'accepted', 'declined'))")
@ForeignKey('bids', ['bidId'], ['id'], {
  name: 'bid_revision_requests_bidId_fkey',
  onDelete: 'RESTRICT',
})
export class BidRevisionRequest {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  bidId!: string;

  @Column({ type: 'int' })
  bidVersion!: number;

  @Column({ type: 'date', nullable: true })
  targetDeliverableOn!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason!: string | null;

  @Column({ type: 'varchar', length: 10, default: 'pending' })
  status!: BidRevisionRequestStatus;

  @Column({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  respondedAt!: Date | null;
}

/** Giá mục tiêu theo dòng hàng trong một đề nghị chỉnh sửa chào giá. */
@Entity('bid_revision_prices')
@Check(
  'bid_revision_prices_targetUnitPrice_check',
  '(("targetUnitPrice" >= 1) AND ("targetUnitPrice" <= 100000000))',
)
@ForeignKey('bid_revision_requests', ['revisionId'], ['id'], {
  name: 'bid_revision_prices_revisionId_fkey',
  onDelete: 'CASCADE',
})
@ForeignKey('rfq_line_items', ['rfqLineItemId'], ['id'], {
  name: 'bid_revision_prices_rfqLineItemId_fkey',
  onDelete: 'RESTRICT',
})
export class BidRevisionPrice {
  @PrimaryColumn({ type: 'uuid' })
  revisionId!: string;

  @PrimaryColumn({ type: 'uuid' })
  rfqLineItemId!: string;

  @Column({ type: 'bigint' })
  targetUnitPrice!: string;
}
