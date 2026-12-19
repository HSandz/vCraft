import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('saved_addresses')
@Index('saved_addresses_account', ['accountId'])
@Index('saved_addresses_one_default', ['accountId'], { unique: true, where: '"isDefault"' })
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'saved_addresses_accountId_fkey',
  onDelete: 'CASCADE',
})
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
@Check('business_profiles_taxCode_check', '(("taxCode") ~ \'^[0-9]{10}([0-9]{3})?$\')')
@ForeignKey('accounts', ['accountId'], ['id'], {
  name: 'business_profiles_accountId_fkey',
  onDelete: 'CASCADE',
})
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
