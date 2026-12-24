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

export type TourExperienceStatus = 'active' | 'paused';
export type TourExperienceType = 'photo_pass' | 'self_cut' | 'workshop' | 'group_tour';

/** Trải nghiệm tham quan do nhà vườn đăng. */
@Entity('tour_experiences')
@Unique('tour_experiences_slug_key', ['slug'])
@Index('tour_experiences_farm', ['artisanId', 'status'])
@Check(
  'tour_experiences_durationMinutes_check',
  '(("durationMinutes" >= 15) AND ("durationMinutes" <= 720))',
)
@Check(
  'tour_experiences_freeCancelHours_check',
  '(("freeCancelHours" >= 0) AND ("freeCancelHours" <= 168))',
)
@Check(
  'tour_experiences_groupDiscountBps_check',
  '(("groupDiscountBps" >= 0) AND ("groupDiscountBps" <= 5000))',
)
@Check(
  'tour_experiences_groupDiscountMinGuests_check',
  '(("groupDiscountMinGuests" IS NULL) OR ("groupDiscountMinGuests" >= 2))',
)
@Check('tour_experiences_pricePerGuestVnd_check', '("pricePerGuestVnd" > 0)')
@Check('tour_experiences_status_check', "(status IN ('active', 'paused'))")
@Check(
  'tour_experiences_type_check',
  "(type IN ('photo_pass', 'self_cut', 'workshop', 'group_tour'))",
)
@Check('tour_experiences_version_check', '(version > 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'tour_experiences_artisanId_fkey',
  onDelete: 'RESTRICT',
})
export class TourExperience {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'varchar', length: 140 })
  slug!: string;

  @Column({ type: 'varchar', length: 160 })
  title!: string;

  @Column({ type: 'varchar', length: 24 })
  type!: TourExperienceType;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'int' })
  durationMinutes!: number;

  @Column({ type: 'bigint' })
  pricePerGuestVnd!: string;

  @Column({ type: 'int', nullable: true })
  groupDiscountMinGuests!: number | null;

  @Column({ type: 'int', default: 0 })
  groupDiscountBps!: number;

  @Column({ type: 'int', default: 24 })
  freeCancelHours!: number;

  @Column({ type: 'varchar', length: 16, default: 'active' })
  status!: TourExperienceStatus;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}

export type TourSlotStatus = 'open' | 'closed';

/** Khung giờ/ngày của trải nghiệm tham quan và số khách đã đặt. */
@Entity('tour_slots')
@Index('tour_slots_schedule', ['experienceId', 'visitDate', 'startTime'])
@Check('tour_slots_check', '(("endTime") > ("startTime"))')
@Check('tour_slots_check1', '(("bookedGuests" >= 0) AND ("bookedGuests" <= "maxGuests"))')
@Check('tour_slots_maxGuests_check', '("maxGuests" > 0)')
@Check(
  'tour_slots_priceOverrideVnd_check',
  '(("priceOverrideVnd" IS NULL) OR ("priceOverrideVnd" > 0))',
)
@Check('tour_slots_status_check', "(status IN ('open', 'closed'))")
@Check('tour_slots_version_check', '(version > 0)')
@ForeignKey('tour_experiences', ['experienceId'], ['id'], {
  name: 'tour_slots_experienceId_fkey',
  onDelete: 'RESTRICT',
})
export class TourSlot {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  experienceId!: string;

  @Column({ type: 'date' })
  visitDate!: string;

  @Column({ type: 'varchar', length: 5 })
  startTime!: string;

  @Column({ type: 'varchar', length: 5 })
  endTime!: string;

  @Column({ type: 'int' })
  maxGuests!: number;

  @Column({ type: 'int', default: 0 })
  bookedGuests!: number;

  @Column({ type: 'bigint', nullable: true })
  priceOverrideVnd!: string | null;

  @Column({ type: 'varchar', length: 16, default: 'open' })
  status!: TourSlotStatus;

  @Column({ type: 'int', default: 1 })
  version!: number;
}

export type TourBookingStatus =
  'pending_payment' | 'confirmed' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';

/** Lượt đặt tour của khách: thanh toán, check-in, hoàn tất. */
@Entity('tour_bookings')
@Unique('tour_bookings_code_key', ['code'])
@Index('tour_bookings_buyer', ['buyerId', 'createdAt'])
@Index('tour_bookings_farm', ['artisanId', 'createdAt'])
@Index('tour_bookings_slot_active', ['slotId'], {
  where: "(status IN ('confirmed', 'checked_in'))",
})
@Index('tour_bookings_unpaid', ['paymentExpiresAt'], { where: "(status = 'pending_payment')" })
@Index('tour_bookings_reported', ['reportedAt'], { where: '("reportedAt" IS NOT NULL)' })
@Check(
  'tour_bookings_reportResolution_check',
  `(("reportResolution" IS NULL) OR ("reportResolution" IN ('refund', 'release')))`,
)
@ForeignKey('accounts', ['reportResolvedById'], ['id'], {
  name: 'tour_bookings_reportResolvedById_fkey',
  onDelete: 'RESTRICT',
})
@Check(
  'tour_bookings_check',
  '(("totalVnd" > 0) AND ("totalVnd" = (("unitPriceVnd" * guests) - "discountVnd")))',
)
@Check(
  'tour_bookings_commissionBps_check',
  '(("commissionBps" >= 0) AND ("commissionBps" <= 10000))',
)
@Check('tour_bookings_discountVnd_check', '("discountVnd" >= 0)')
@Check('tour_bookings_guests_check', '(guests > 0)')
@Check(
  'tour_bookings_status_check',
  "(status IN ('pending_payment', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'))",
)
@Check('tour_bookings_unitPriceVnd_check', '("unitPriceVnd" > 0)')
@Check('tour_bookings_version_check', '(version > 0)')
@ForeignKey('artisan_profiles', ['artisanId'], ['id'], {
  name: 'tour_bookings_artisanId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['buyerId'], ['id'], {
  name: 'tour_bookings_buyerId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('accounts', ['checkedInById'], ['id'], {
  name: 'tour_bookings_checkedInById_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('tour_experiences', ['experienceId'], ['id'], {
  name: 'tour_bookings_experienceId_fkey',
  onDelete: 'RESTRICT',
})
@ForeignKey('tour_slots', ['slotId'], ['id'], {
  name: 'tour_bookings_slotId_fkey',
  onDelete: 'RESTRICT',
})
export class TourBooking {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 20 })
  code!: string;

  @Column({ type: 'uuid' })
  experienceId!: string;

  @Column({ type: 'uuid' })
  slotId!: string;

  @Column({ type: 'uuid' })
  artisanId!: string;

  @Column({ type: 'uuid' })
  buyerId!: string;

  @Column({ type: 'int' })
  guests!: number;

  @Column({ type: 'bigint' })
  unitPriceVnd!: string;

  @Column({ type: 'bigint', default: 0 })
  discountVnd!: string;

  @Column({ type: 'bigint' })
  totalVnd!: string;

  @Column({ type: 'int', default: 500 })
  commissionBps!: number;

  @Column({ type: 'varchar', length: 24 })
  status!: TourBookingStatus;

  @Column({ type: 'timestamptz' })
  paymentExpiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  checkedInAt!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  checkedInById!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  cancelReason!: string | null;

  @Column({ type: 'int', default: 1 })
  version!: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @Column({ type: 'int' })
  freeCancelHours!: number;

  /** Đã nhắc khách "vườn chưa ghi nhận bạn đã đến" (chỉ nhắc một lần). */
  @Column({ type: 'timestamptz', nullable: true })
  noShowNoticeAt!: Date | null;

  /** Khách báo vườn không đón; chưa có `reportResolution` thì tiền vẫn nằm ở ký quỹ. */
  @Column({ type: 'timestamptz', nullable: true })
  reportedAt!: Date | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  reportReason!: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  reportResolution!: 'refund' | 'release' | null;

  @Column({ type: 'timestamptz', nullable: true })
  reportResolvedAt!: Date | null;

  @Column({ type: 'uuid', nullable: true })
  reportResolvedById!: string | null;

  @Column({ type: 'varchar', length: 400, nullable: true })
  reportNote!: string | null;
}
