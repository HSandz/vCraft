import {
  Check,
  Column,
  Entity,
  ForeignKey,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { numeric } from '../../common/columns.js';

@Entity('saved_addresses')
@Index('saved_addresses_account', ['accountId'])
@Index('saved_addresses_one_default', ['accountId'], { unique: true, where: '"isDefault"' })
@Check('saved_addresses_coords_pair', '(((lat IS NULL) = (lng IS NULL)))')
@Check(
  'saved_addresses_lat_range',
  "(((lat IS NULL) OR ((lat >= ('-90'::integer)::numeric) AND (lat <= (90)::numeric))))",
)
@Check(
  'saved_addresses_lng_range',
  "(((lng IS NULL) OR ((lng >= ('-180'::integer)::numeric) AND (lng <= (180)::numeric))))",
)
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

  @Column({ type: 'varchar', length: 100, default: '' })
  district!: string;

  @Column({ type: 'varchar', length: 100, default: '' })
  province!: string;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true, transformer: numeric })
  lat!: number | null;

  @Column({ type: 'decimal', precision: 9, scale: 6, nullable: true, transformer: numeric })
  lng!: number | null;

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
