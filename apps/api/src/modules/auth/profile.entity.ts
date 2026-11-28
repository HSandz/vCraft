import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

@Entity('saved_addresses')
export class SavedAddress {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', select: false })
  accountId!: string;

  @Column({ type: 'varchar', length: 80 })
  label!: string;

  @Column({ type: 'varchar', length: 120 })
  recipientName!: string;

  @Column({ type: 'varchar', length: 16 })
  recipientPhone!: string;

  @Column({ type: 'varchar', length: 255 })
  address!: string;

  @Column({ type: 'varchar', length: 100 })
  ward!: string;

  @Column({ type: 'varchar', length: 100 })
  district!: string;

  @Column({ type: 'boolean', default: false })
  isDefault!: boolean;
}

@Entity('business_profiles')
export class BusinessProfile {
  @PrimaryColumn({ type: 'uuid', select: false })
  accountId!: string;

  @Column({ type: 'varchar', length: 160 })
  companyName!: string;

  @Column({ type: 'varchar', length: 13 })
  taxCode!: string;

  @Column({ type: 'varchar', length: 255 })
  billingAddress!: string;

  @Column({ type: 'varchar', length: 254 })
  invoiceEmail!: string;
}
