import { readQueries } from '../../common/queries.js';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { ServiceUnavailableException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import QRCode from 'qrcode';
import {
  In,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Not,
  type DataSource,
  type EntityManager,
  type SelectQueryBuilder,
} from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { sweepEach } from '../../common/sweep.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import {
  activeFarmSql,
  assertNotOwnFarm,
  assertTradingFarms,
  resolveFarmProfile,
} from '../artisans/farm-access.js';
import { slugify } from '../artisans/profile-rules.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { registerAfterCommit, writeManager } from '../operations/idempotency.js';
import { PaymentCheckoutSession, PaymentTransaction } from '../payments/payments.entities.js';
import { PaymentsService } from '../payments/payments.service.js';
import { Review } from '../reviews/review.entities.js';
import type {
  BookTourDto,
  CancelSlotDto,
  CancelTourDto,
  CheckInTourDto,
  CreateExperienceDto,
  CreateSlotDto,
  ReportTourDto,
  ResolveTourReportDto,
  TourExperienceQuery,
  UpdateExperienceDto,
  UpdateSlotDto,
} from './tourism.dto.js';
import { TourBooking, TourExperience, TourSlot } from './tourism.entities.js';
import {
  TOUR_COMMISSION_BPS,
  TOUR_HOLD_TTL_MS,
  NO_SHOW_GRACE_HOURS,
  calculateTourPrice,
  canFreeCancel,
  canReportNoHost,
  fitsVisit,
  generateTourBookingCode,
  hasSlotEnded,
  ticketWindow,
  noShowDeadline,
  normalizeVisitDate,
  openTourReports,
  vnSlotTimestamp,
} from './tourism-rules.js';
import { TourismSettlementService } from './tourism-settlement.service.js';

export const TOUR_EXPERIENCE_PHOTO = 'tour-experience';
const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const LOCK = { mode: 'pessimistic_write' } as const;

export type TourExperienceRow = TourExperience;
export type TourSlotRow = TourSlot;

type RawRow = Record<string, unknown>;

/**
 * Chạy truy vấn có join sang bảng khác: trả thực thể của alias chính kèm các cột phụ (alias của `addSelect`).
 * Mỗi dòng chính duy nhất theo khóa chính nên ghép theo `<alias>_id` là đủ.
 */
async function withExtras<E extends { id: string }>(qb: SelectQueryBuilder<E>, alias: string) {
  const { entities, raw } = await qb.getRawAndEntities();
  const byId = new Map<string, RawRow>(raw.map((r: RawRow) => [r[`${alias}_id`] as string, r]));
  return entities.map((entity) => ({ entity, raw: byId.get(entity.id) ?? {} }));
}

const BOOKING_SLOT_COLUMNS = [
  ['s.visitDate', 'visitDate'],
  ['s.startTime', 'startTime'],
  ['s.endTime', 'endTime'],
] as const;

/** Lịch sử dài không được đẩy vé còn giữ chỗ, đợi đón hoặc chờ xử lý khỏi danh sách. */
function bookingWindow(manager: EntityManager, field: 'artisanId' | 'buyerId', id: string) {
  const history = manager
    .createQueryBuilder(TourBooking, 'past')
    .select('past.id')
    .where(`past.${field} = :owner`)
    .andWhere("past.status IN ('completed','no_show','cancelled')")
    .orderBy('past.createdAt', 'DESC')
    .addOrderBy('past.id')
    .limit(100);
  return manager
    .createQueryBuilder(TourBooking, 'b')
    .where(`b.${field} = :owner`, { owner: id })
    .andWhere(
      `(b.status IN ('pending_payment','confirmed','checked_in') OR b.id IN (${history.getQuery()}))`,
    )
    .orderBy('b.createdAt', 'DESC')
    .addOrderBy('b.id');
}

@Injectable()
export class TourismService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly clock: Clock,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly payments: PaymentsService,
    private readonly settlement: TourismSettlementService,
    private readonly notifications: NotificationsService,
  ) {
    this.media.register({
      type: TOUR_EXPERIENCE_PHOTO,
      visibility: 'public',
      maxImages: 5,
      assertManage: async (user, id) => {
        await this.assertExperienceOwner(this.database.manager, user, id);
      },
      lock: async (manager, user, id) => {
        await this.assertExperienceOwner(manager, user, id, true);
      },
    });
  }

  private tx<T>(work: (manager: EntityManager) => Promise<T>) {
    const active = writeManager();
    return active ? work(active) : this.database.transaction(work);
  }

  private async assertExperienceOwner(
    manager: EntityManager,
    user: AuthUser,
    id: string,
    lock = false,
  ) {
    if (!user.farm?.isOwner || user.farm.status !== 'active') throw forbidden();
    const { profile } = await resolveFarmProfile(manager, user);
    const exp = await manager.getRepository(TourExperience).findOne({
      where: { id, artisanId: profile.id },
      ...(lock ? { lock: LOCK } : {}),
    });
    if (!exp) throw notFound('Không tìm thấy trải nghiệm tham quan.');
    return exp;
  }

  private async uniqueSlug(manager: EntityManager, title: string): Promise<string> {
    const base = slugify(title) || 'trai-nghiem';
    for (let n = 1; n < 50; n++) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      if (!(await manager.getRepository(TourExperience).existsBy({ slug: candidate }))) {
        return candidate;
      }
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  /** Khóa dòng khung giờ (luôn khóa trước vé, tránh đảo thứ tự khóa) và cập nhật số khách giữ chỗ. */
  private async lockSlot(manager: EntityManager, slotId: string) {
    return manager.getRepository(TourSlot).findOne({ where: { id: slotId }, lock: LOCK });
  }

  private lockBooking(manager: EntityManager, where: { id: string } | { code: string }) {
    return manager.getRepository(TourBooking).findOne({ where, lock: LOCK });
  }

  /** Cộng/trừ số khách giữ chỗ trên dòng khung giờ đang giữ khóa; tăng `version`. */
  private async shiftBooked(manager: EntityManager, slot: TourSlot, delta: number) {
    await manager.getRepository(TourSlot).update(slot.id, {
      bookedGuests: slot.bookedGuests + delta,
      version: slot.version + 1,
    });
  }

  async listPublic(query: TourExperienceQuery) {
    const manager = this.database.manager;
    const now = this.clock.now();
    const today = vnDate(now);
    const horizon = addDays(today, 42);
    const qb = manager
      .getRepository(TourExperience)
      .createQueryBuilder('e')
      .innerJoin(ArtisanProfile, 'f', 'f.id = e.artisanId')
      .innerJoin(Account, 'a', 'a.id = f.accountId')
      .leftJoin(
        (sub) =>
          sub
            .select('b.experienceId', 'experienceId')
            .addSelect('ROUND(AVG(r.overallRating), 1)', 'rating')
            .addSelect('COUNT(*)', 'reviewCount')
            .from(Review, 'r')
            .innerJoin(TourBooking, 'b', 'b.id = r.tourBookingId')
            .where("b.status = 'completed'")
            .andWhere("r.status = 'published'")
            .groupBy('b.experienceId'),
        'ratings',
        `ratings.${manager.connection.driver.escape('experienceId')} = e.id`,
      )
      .select('e')
      .addSelect('f.name', 'farmName')
      .addSelect('f.slug', 'farmSlug')
      .addSelect('f.address', 'farmAddress')
      .addSelect('ratings.rating', 'rating')
      .addSelect(`ratings.${manager.connection.driver.escape('reviewCount')}`, 'reviewCount')
      .where("e.status = 'active'")
      .andWhere(activeFarmSql('f', 'a'))
      .andWhere('f.publicReady = true');
    if (query.artisan) qb.andWhere('f.slug = :artisan', { artisan: query.artisan });
    if (query.type) qb.andWhere('e.type = :type', { type: query.type });
    qb.orderBy('e.createdAt', 'DESC').addOrderBy('e.id');
    const rows = (await withExtras(qb, 'e')).map(({ entity, raw }) => ({
      ...entity,
      farmName: raw.farmName as string,
      farmSlug: raw.farmSlug as string,
      farmAddress: raw.farmAddress as string,
      rating: raw.rating === null || raw.rating === undefined ? null : Number(raw.rating),
      reviewCount: Number(raw.reviewCount ?? 0),
    }));
    const expIds = rows.map((r) => r.id);
    const [photos, rawSlots] = await Promise.all([
      this.media.forOwners(TOUR_EXPERIENCE_PHOTO, expIds),
      expIds.length
        ? manager
            .getRepository(TourSlot)
            .createQueryBuilder('s')
            .where('s.experienceId IN (:...expIds)', { expIds })
            .andWhere("s.status = 'open'")
            .andWhere('s.visitDate >= :today', { today })
            .andWhere('s.visitDate <= :horizon', { horizon })
            .andWhere('s.bookedGuests < s.maxGuests')
            .orderBy('s.visitDate', 'ASC')
            .addOrderBy('s.startTime', 'ASC')
            .addOrderBy('s.id', 'ASC')
            .getMany()
        : Promise.resolve([] as TourSlot[]),
    ]);
    const slotsByExp = new Map<
      string,
      {
        id: string;
        visitDate: string;
        startTime: string;
        endTime: string;
        maxGuests: number;
        bookedGuests: number;
        spotsLeft: number;
        effectivePriceVnd: string;
      }[]
    >();
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const slot of rawSlots) {
      const visitDate = normalizeVisitDate(slot.visitDate);
      const experience = byId.get(slot.experienceId);
      if (
        !experience ||
        !fitsVisit(slot, experience.durationMinutes) ||
        vnSlotTimestamp(visitDate, slot.startTime) <= now
      )
        continue;
      const list = slotsByExp.get(slot.experienceId) ?? [];
      list.push({
        id: slot.id,
        visitDate,
        startTime: slot.startTime,
        endTime: slot.endTime,
        maxGuests: slot.maxGuests,
        bookedGuests: slot.bookedGuests,
        spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
        effectivePriceVnd: slot.priceOverrideVnd ?? experience.pricePerGuestVnd,
      });
      slotsByExp.set(slot.experienceId, list);
    }
    return {
      items: rows
        .map((row) => {
          const expSlots = slotsByExp.get(row.id) ?? [];
          return {
            ...row,
            photos: photos.get(row.id) ?? [],
            nextSlot: expSlots[0] ?? null,
            slots: expSlots,
            upcomingSlots: expSlots.length,
          };
        })
        .sort((a, b) => b.upcomingSlots - a.upcomingSlots),
    };
  }

  async detailPublic(idOrSlug: string) {
    const manager = this.database.manager;
    const found = await withExtras(
      manager
        .getRepository(TourExperience)
        .createQueryBuilder('e')
        .innerJoin(ArtisanProfile, 'f', 'f.id = e.artisanId')
        .innerJoin(Account, 'a', 'a.id = f.accountId')
        .select('e')
        .addSelect('f.id', 'farmId')
        .addSelect('f.slug', 'farmSlug')
        .addSelect('f.name', 'farmName')
        .addSelect('f.address', 'farmAddress')
        .where(UUID_PATTERN.test(idOrSlug) ? 'e.id = :key' : 'e.slug = :key', { key: idOrSlug })
        .andWhere('f.publicReady = true')
        .andWhere("e.status = 'active'")
        .andWhere(activeFarmSql('f', 'a')),
      'e',
    );
    const first = found[0];
    if (!first) throw notFound('Không tìm thấy trải nghiệm tham quan.');
    const exp = {
      ...first.entity,
      farmId: first.raw.farmId as string,
      farmSlug: first.raw.farmSlug as string,
      farmName: first.raw.farmName as string,
      farmAddress: first.raw.farmAddress as string,
    };
    const now = this.clock.now();
    const today = vnDate(now);
    const rawSlots = await manager.getRepository(TourSlot).find({
      where: { experienceId: exp.id, status: 'open', visitDate: MoreThanOrEqual(today) },
      order: { visitDate: 'ASC', startTime: 'ASC', id: 'ASC' },
      take: 60,
    });
    const slots = rawSlots
      .map((slot) => ({
        ...slot,
        visitDate: normalizeVisitDate(slot.visitDate),
        spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
        effectivePriceVnd: slot.priceOverrideVnd ?? exp.pricePerGuestVnd,
      }))
      .filter(
        (slot) =>
          fitsVisit(slot, exp.durationMinutes) &&
          vnSlotTimestamp(slot.visitDate, slot.startTime) > now,
      );
    const reviews = await manager
      .getRepository(Review)
      .createQueryBuilder('r')
      .innerJoin(TourBooking, 'b', 'b.id = r.tourBookingId')
      .innerJoin(TourSlot, 's', 's.id = b.slotId')
      .innerJoin(Account, 'a', 'a.id = r.buyerId')
      .select('r.id', 'id')
      .addSelect('a.fullName', 'buyerName')
      .addSelect('r.overallRating', 'rating')
      .addSelect('r.comment', 'comment')
      .addSelect('r.vendorReply', 'vendorReply')
      .addSelect('s.visitDate', 'visitDate')
      .addSelect('ROUND(AVG(r.overallRating) OVER (), 1)', 'average')
      .addSelect('COUNT(*) OVER ()', 'total')
      .where('b.experienceId = :experienceId', { experienceId: exp.id })
      .andWhere("b.status = 'completed'")
      .andWhere("r.status = 'published'")
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id')
      .limit(6)
      .getRawMany<{
        id: string;
        buyerName: string;
        rating: number;
        comment: string | null;
        vendorReply: string | null;
        visitDate: string | Date;
        average: string | number;
        total: string | number;
      }>();
    const photos = (await this.media.forOwners(TOUR_EXPERIENCE_PHOTO, [exp.id])).get(exp.id) ?? [];
    return {
      ...exp,
      rating: reviews[0] ? Number(reviews[0].average) : null,
      reviewCount: reviews[0] ? Number(reviews[0].total) : 0,
      reviews: reviews.map(({ id, buyerName, rating, comment, vendorReply, visitDate }) => ({
        id,
        buyerName,
        rating,
        comment,
        vendorReply,
        visitDate: normalizeVisitDate(visitDate),
      })),
      photos,
      slots,
    };
  }

  async listMine(user: AuthUser) {
    const manager = this.database.manager;
    const { profile } = await resolveFarmProfile(manager, user);
    const experiences = await manager.getRepository(TourExperience).find({
      where: { artisanId: profile.id },
      order: { createdAt: 'DESC', id: 'ASC' },
    });
    const expIds = experiences.map((e) => e.id);
    const [photos, slots, bookings] = await Promise.all([
      this.media.forOwners(TOUR_EXPERIENCE_PHOTO, expIds),
      expIds.length
        ? manager.getRepository(TourSlot).find({
            where: { experienceId: In(expIds) },
            order: { visitDate: 'DESC', startTime: 'ASC' },
          })
        : Promise.resolve([] as TourSlot[]),
      withExtras(
        bookingWindow(manager, 'artisanId', profile.id)
          .innerJoin(TourExperience, 'e', 'e.id = b.experienceId')
          .innerJoin(TourSlot, 's', 's.id = b.slotId')
          .innerJoin(Account, 'a', 'a.id = b.buyerId')
          .select('b')
          .addSelect('e.title', 'experienceTitle')
          .addSelect('e.durationMinutes', 'durationMinutes')
          .addSelect('a.fullName', 'buyerName')
          .addSelect(BOOKING_SLOT_COLUMNS[0][0], BOOKING_SLOT_COLUMNS[0][1])
          .addSelect(BOOKING_SLOT_COLUMNS[1][0], BOOKING_SLOT_COLUMNS[1][1])
          .addSelect(BOOKING_SLOT_COLUMNS[2][0], BOOKING_SLOT_COLUMNS[2][1]),
        'b',
      ),
    ]);
    const live = bookings
      .map(({ entity }) => entity)
      .filter((b) => ['pending_payment', 'confirmed', 'checked_in'].includes(b.status));
    const now = this.clock.now();
    const slotActions = (slot: TourSlot, duration: number) => {
      const mine = live.filter((b) => b.slotId === slot.id);
      const paid = mine.filter((b) => b.status === 'confirmed');
      const upcoming =
        Boolean(user.farm?.isOwner) &&
        vnSlotTimestamp(normalizeVisitDate(slot.visitDate), slot.startTime) > now;
      return {
        canStop: upcoming && slot.status === 'open',
        canReopen: upcoming && slot.status === 'closed' && fitsVisit(slot, duration),
        canCancel:
          upcoming &&
          !mine.some((b) => b.status === 'checked_in') &&
          (slot.status === 'open' || mine.length > 0),
        activeBookings: mine.length,
        paidBookings: paid.length,
        refundTotalVnd: paid.reduce((sum, b) => sum + BigInt(b.totalVnd), 0n).toString(),
      };
    };
    return {
      experiences: experiences.map((exp) => ({
        ...exp,
        photos: photos.get(exp.id) ?? [],
        slots: slots
          .filter((s) => s.experienceId === exp.id)
          .map((s) => ({
            ...s,
            visitDate: normalizeVisitDate(s.visitDate),
            spotsLeft: Math.max(0, s.maxGuests - s.bookedGuests),
            ...slotActions(s, exp.durationMinutes),
          })),
      })),
      bookings: bookings.map(({ entity, raw }) => {
        const row = {
          ...entity,
          reportResolvedById: undefined,
          experienceTitle: raw.experienceTitle as string,
          durationMinutes: Number(raw.durationMinutes),
          buyerName: raw.buyerName as string,
          visitDate: normalizeVisitDate(raw.visitDate as string | Date),
          startTime: raw.startTime as string,
          endTime: raw.endTime as string,
        };
        return { ...row, ...ticketWindow(row, now) };
      }),
    };
  }

  async createExperience(user: AuthUser, dto: CreateExperienceDto) {
    const { profile, isOwner } = await resolveFarmProfile(this.database.manager, user);
    if (!isOwner) throw forbidden('Chỉ chủ nhà vườn mới được tạo trải nghiệm.');
    if (dto.groupDiscountMinGuests && !dto.groupDiscountBps) {
      throw invalid({ groupDiscountBps: ['Vui lòng nhập phần trăm giảm giá nhóm.'] });
    }
    return this.tx(async (manager) => {
      const slug = await this.uniqueSlug(manager, dto.title);
      const repo = manager.getRepository(TourExperience);
      const inserted = await repo.insert({
        artisanId: profile.id,
        slug,
        title: dto.title,
        type: dto.type,
        description: dto.description,
        durationMinutes: dto.durationMinutes,
        pricePerGuestVnd: dto.pricePerGuestVnd,
        groupDiscountMinGuests: dto.groupDiscountMinGuests ?? null,
        groupDiscountBps: dto.groupDiscountBps ?? 0,
        freeCancelHours: dto.freeCancelHours ?? 24,
      });
      return repo.findOneByOrFail({ id: inserted.identifiers[0]!.id as string });
    });
  }

  async updateExperience(user: AuthUser, id: string, dto: UpdateExperienceDto) {
    if (dto.groupDiscountMinGuests && !dto.groupDiscountBps) {
      throw invalid({ groupDiscountBps: ['Vui lòng nhập phần trăm giảm giá nhóm.'] });
    }
    return this.tx(async (manager) => {
      const current = await this.assertExperienceOwner(manager, user, id, true);
      if (current.version !== dto.version) {
        throw conflict('Trải nghiệm đã thay đổi.', 'VERSION_CONFLICT', current);
      }
      // Tạo và mở lại suất cũng khóa trải nghiệm. Đọc lịch ở đây không đảo thứ tự khóa suất / trải nghiệm.
      if (dto.durationMinutes !== current.durationMinutes) {
        const now = this.clock.now();
        const upcoming = await manager.getRepository(TourSlot).findBy({
          experienceId: id,
          visitDate: MoreThanOrEqual(vnDate(now)),
        });
        if (
          upcoming.some(
            (s) =>
              (s.status === 'open' || s.bookedGuests > 0) &&
              !hasSlotEnded(s.visitDate, s.endTime, now) &&
              !fitsVisit(s, dto.durationMinutes),
          )
        ) {
          throw invalid({
            durationMinutes: [
              'Có khung giờ đang mở hoặc có khách ngắn hơn thời lượng này. Hãy kiểm tra lịch đón khách.',
            ],
          });
        }
      }
      const repo = manager.getRepository(TourExperience);
      await repo.update(id, {
        title: dto.title,
        type: dto.type,
        description: dto.description,
        durationMinutes: dto.durationMinutes,
        pricePerGuestVnd: dto.pricePerGuestVnd,
        groupDiscountMinGuests: dto.groupDiscountMinGuests ?? null,
        groupDiscountBps: dto.groupDiscountBps ?? 0,
        freeCancelHours: dto.freeCancelHours ?? 24,
        status: dto.status,
        version: current.version + 1,
        updatedAt: this.clock.now(),
      });
      return repo.findOneByOrFail({ id });
    });
  }

  async createSlot(user: AuthUser, experienceId: string, dto: CreateSlotDto) {
    if (dto.endTime <= dto.startTime) {
      throw invalid({ endTime: ['Giờ kết thúc phải sau giờ bắt đầu.'] });
    }
    return this.tx(async (manager) => {
      const exp = await this.assertExperienceOwner(manager, user, experienceId, true);
      if (!fitsVisit(dto, exp.durationMinutes)) {
        throw invalid({ endTime: [`Khung giờ phải đủ ${exp.durationMinutes} phút trải nghiệm.`] });
      }
      if (vnSlotTimestamp(dto.visitDate, dto.startTime) <= this.clock.now()) {
        throw invalid({ startTime: ['Khung giờ tham quan phải ở tương lai.'] });
      }
      const repo = manager.getRepository(TourSlot);
      const inserted = await repo.insert({
        experienceId,
        visitDate: dto.visitDate,
        startTime: dto.startTime,
        endTime: dto.endTime,
        maxGuests: dto.maxGuests,
        priceOverrideVnd: dto.priceOverrideVnd ?? null,
      });
      const slot = await repo.findOneByOrFail({ id: inserted.identifiers[0]!.id as string });
      return {
        ...slot,
        visitDate: normalizeVisitDate(slot.visitDate),
        spotsLeft: slot.maxGuests - slot.bookedGuests,
      };
    });
  }

  async updateSlot(user: AuthUser, slotId: string, dto: UpdateSlotDto) {
    return this.tx(async (manager) => {
      const slot = await this.lockSlot(manager, slotId);
      if (!slot) throw notFound('Không tìm thấy khung giờ.');
      const exp = await this.assertExperienceOwner(manager, user, slot.experienceId, true);
      if (
        dto.status === 'open' &&
        (!fitsVisit(slot, exp.durationMinutes) ||
          vnSlotTimestamp(slot.visitDate, slot.startTime) <= this.clock.now())
      ) {
        throw conflict('Khung giờ đã bắt đầu hoặc không đủ thời lượng trải nghiệm.', 'SLOT_CLOSED');
      }
      if (slot.version !== dto.version) {
        throw conflict('Khung giờ đã thay đổi.', 'VERSION_CONFLICT', slot);
      }
      if (dto.maxGuests < slot.bookedGuests) {
        throw conflict(
          `Không thể giảm sức chứa xuống dưới ${slot.bookedGuests} khách đã đặt.`,
          'SLOT_BELOW_BOOKED',
        );
      }
      const repo = manager.getRepository(TourSlot);
      await repo.update(slotId, {
        maxGuests: dto.maxGuests,
        priceOverrideVnd: dto.priceOverrideVnd ?? null,
        status: dto.status,
        version: slot.version + 1,
      });
      const updated = await repo.findOneByOrFail({ id: slotId });
      return {
        ...updated,
        visitDate: normalizeVisitDate(updated.visitDate),
        spotsLeft: updated.maxGuests - updated.bookedGuests,
      };
    });
  }

  /**
   * Vườn hủy cả buổi: đóng khung giờ, hủy mọi vé còn hiệu lực và hoàn đủ tiền đã trả
   * (lỗi phía vườn nên không áp hạn hủy của khách).
   */
  async cancelSlot(user: AuthUser, slotId: string, dto: CancelSlotDto) {
    return this.tx(async (manager) => {
      const slot = await this.lockSlot(manager, slotId);
      if (!slot) throw notFound('Không tìm thấy khung giờ.');
      const exp = await this.assertExperienceOwner(manager, user, slot.experienceId);
      if (slot.version !== dto.version) {
        throw conflict('Khung giờ đã thay đổi.', 'VERSION_CONFLICT', slot);
      }
      const visitDate = normalizeVisitDate(slot.visitDate);
      if (vnSlotTimestamp(visitDate, slot.startTime) <= this.clock.now()) {
        throw conflict('Buổi tham quan đã bắt đầu, không hủy được.', 'SLOT_STARTED');
      }
      const bookings = manager.getRepository(TourBooking);
      const live = await bookings.find({
        where: { slotId, status: In(['pending_payment', 'confirmed', 'checked_in']) },
        order: { id: 'ASC' },
        lock: LOCK,
      });
      if (live.some((b) => b.status === 'checked_in')) {
        throw conflict('Đã soát vé cho khách, không thể hủy buổi này.', 'SLOT_HAS_CHECK_IN');
      }
      let guests = 0;
      let refunded = 0n;
      for (const booking of live) {
        const paid = booking.status === 'confirmed';
        if (paid) {
          await this.settlement.refundCancelled(manager, booking, user.id);
          refunded += BigInt(booking.totalVnd);
        }
        guests += booking.guests;
        await bookings.update(booking.id, { cancelReason: `Vườn hủy buổi: ${dto.reason}` });
        await this.settlement.transition(manager, booking, 'cancelled', user.id, dto.reason);
        await this.notifications.notify(manager, [booking.buyerId], {
          type: 'tour.slot_cancelled',
          title: `Vườn đã hủy buổi tham quan của vé ${booking.code}`,
          body: `${exp.title}. Lý do: ${dto.reason}${paid ? ' Tiền vé được hoàn đủ.' : ''}`,
          link: `/ve-tham-quan/${booking.code}`,
        });
      }
      await manager.getRepository(TourSlot).update(slotId, {
        status: 'closed',
        bookedGuests: slot.bookedGuests - guests,
        version: slot.version + 1,
      });
      return { cancelledBookings: live.length, refundedVnd: refunded.toString() };
    });
  }

  async book(user: AuthUser, slotId: string, dto: BookTourDto, ip: string) {
    if (!user.emailVerifiedAt) {
      throw forbidden(
        'Vui lòng xác minh email trước khi đặt lịch tham quan.',
        'EMAIL_NOT_VERIFIED',
      );
    }
    let remoteMeta: {
      bookingId: string;
      code: string;
      paymentTransactionId: string;
      reference: string;
      amount: string;
    } | null = null;

    const result = await this.tx(async (manager) => {
      const slot = await this.lockSlot(manager, slotId);
      if (!slot) throw notFound('Không tìm thấy khung giờ tham quan.');
      const exp = await manager
        .getRepository(TourExperience)
        .createQueryBuilder('e')
        .innerJoin(ArtisanProfile, 'f', 'f.id = e.artisanId')
        .innerJoin(Account, 'a', 'a.id = f.accountId')
        .setLock('pessimistic_write', undefined, ['e'])
        .where('e.id = :id', { id: slot.experienceId })
        .andWhere("e.status = 'active'")
        .andWhere(activeFarmSql('f', 'a'))
        .getOne();
      if (!exp) throw conflict('Trải nghiệm tham quan hiện tạm ngưng.', 'EXPERIENCE_UNAVAILABLE');
      assertNotOwnFarm(
        user,
        exp.artisanId,
        'Bạn không thể đặt trải nghiệm của chính nhà vườn mình.',
      );
      await assertTradingFarms(manager, [exp.artisanId]);
      const now = this.clock.now();
      if (!fitsVisit(slot, exp.durationMinutes)) {
        throw conflict(
          'Khung giờ không đủ thời lượng trải nghiệm. Vui lòng chọn khung khác.',
          'SLOT_CLOSED',
        );
      }
      const visitDate = normalizeVisitDate(slot.visitDate);
      if (slot.status !== 'open' || vnSlotTimestamp(visitDate, slot.startTime) <= now) {
        throw conflict('Khung giờ tham quan đã đóng hoặc đã bắt đầu.', 'SLOT_CLOSED');
      }
      if (slot.bookedGuests + dto.guests > slot.maxGuests) {
        throw conflict('Khung giờ này không còn đủ chỗ trống.', 'SLOT_FULL', {
          spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
        });
      }
      const unitPrice = BigInt(slot.priceOverrideVnd ?? exp.pricePerGuestVnd);
      const pricing = calculateTourPrice(
        unitPrice,
        dto.guests,
        exp.groupDiscountMinGuests,
        exp.groupDiscountBps,
      );
      const totalVnd = pricing.totalVnd.toString();
      if (dto.expectedTotalVnd != null && dto.expectedTotalVnd !== totalVnd) {
        const money = (v: string) => BigInt(v).toLocaleString('vi-VN') + ' đ';
        throw conflict(
          `Tổng tiền vé đã đổi từ ${money(dto.expectedTotalVnd)} sang ${money(totalVnd)}. Vui lòng kiểm tra lại trước khi giữ chỗ.`,
          'TOUR_PRICE_CHANGED',
          { totalVnd },
        );
      }
      await this.shiftBooked(manager, slot, dto.guests);
      const paymentExpiresAt = new Date(
        Math.min(
          now.getTime() + TOUR_HOLD_TTL_MS,
          vnSlotTimestamp(visitDate, slot.endTime).getTime(),
        ),
      );

      // Mã vé là ngẫu nhiên ngắn nên có thể trùng; `orIgnore` bỏ qua dòng trùng mã, `id` tự cấp cho biết có chèn được không.
      const bookings = manager.getRepository(TourBooking);
      let booking: TourBooking | null = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        const bookingId = randomUUID();
        await bookings
          .createQueryBuilder()
          .insert()
          .values({
            id: bookingId,
            code: generateTourBookingCode(now),
            experienceId: exp.id,
            slotId: slot.id,
            artisanId: exp.artisanId,
            buyerId: user.id,
            guests: dto.guests,
            unitPriceVnd: pricing.unitPriceVnd.toString(),
            discountVnd: pricing.discountVnd.toString(),
            totalVnd: pricing.totalVnd.toString(),
            commissionBps: TOUR_COMMISSION_BPS,
            status: 'pending_payment',
            paymentExpiresAt,
            createdAt: now,
            freeCancelHours: exp.freeCancelHours,
          })
          .orIgnore()
          .execute();
        booking = await bookings.findOneBy({ id: bookingId });
        if (booking) break;
      }
      if (!booking) throw conflict('Không tạo được mã vé tham quan, vui lòng thử lại.');

      await this.history.record(manager, {
        entityType: 'tour_booking',
        entityId: booking.id,
        from: null,
        to: 'pending_payment',
        actorId: user.id,
      });

      const reference = this.payments.newReference(
        dto.paymentMethod,
        () => `VBLOOM-${booking.code}-${randomBytes(3).toString('hex').toUpperCase()}`,
      );
      const checkout = await this.payments.prepareLocalCheckout(
        dto.paymentMethod,
        reference,
        pricing.totalVnd.toString(),
        `/ve-tham-quan/${booking.code}`,
        now,
        paymentExpiresAt,
        ip,
      );
      const intentInsert = await manager.getRepository(PaymentTransaction).insert({
        tourBookingId: booking.id,
        provider: dto.paymentMethod,
        type: 'full',
        status: 'initiated',
        amountVnd: pricing.totalVnd.toString(),
        paymentRef: reference,
        expiresAt: paymentExpiresAt,
        actorId: user.id,
        checkoutJson: checkout.pendingRemoteCheckout ? undefined : checkout,
      });
      const intent = {
        id: intentInsert.identifiers[0]!.id as string,
        provider: dto.paymentMethod as string,
        amountVnd: pricing.totalVnd.toString(),
        paymentRef: reference,
        expiresAt: paymentExpiresAt,
      };
      if (checkout.pendingRemoteCheckout) {
        remoteMeta = {
          bookingId: booking.id,
          code: booking.code,
          paymentTransactionId: intent.id,
          reference,
          amount: pricing.totalVnd.toString(),
        };
      }
      return {
        booking,
        payment: { ...intent, ...checkout },
      };
    });

    if (remoteMeta) {
      const meta = remoteMeta as {
        bookingId: string;
        code: string;
        paymentTransactionId: string;
        reference: string;
        amount: string;
      };
      const finalize = async (committed: typeof result) => {
        try {
          const remote = await this.payments.completeRemoteCheckout(
            meta.paymentTransactionId,
            dto.paymentMethod,
            meta.reference,
            meta.amount,
            `/ve-tham-quan/${meta.code}`,
          );
          const paymentRest = {
            ...(committed.payment as typeof committed.payment & {
              pendingRemoteCheckout?: boolean;
            }),
          };
          delete paymentRest.pendingRemoteCheckout;
          return { ...committed, payment: { ...paymentRest, ...remote } };
        } catch (error) {
          await this.compensateBookingFailure(meta.bookingId);
          throw error;
        }
      };
      if (writeManager()) {
        registerAfterCommit(finalize);
        return result;
      }
      return finalize(result);
    }

    return result;
  }

  private async compensateBookingFailure(bookingId: string) {
    await this.database.transaction(async (manager) => {
      const stub = await manager
        .getRepository(TourBooking)
        .findOne({ select: { slotId: true }, where: { id: bookingId } });
      if (!stub) return;
      const slot = await this.lockSlot(manager, stub.slotId);
      const booking = await this.lockBooking(manager, { id: bookingId });
      if (!booking || booking.status !== 'pending_payment') return;
      await this.shiftBooked(manager, slot!, -booking.guests);
      await this.settlement.transition(
        manager,
        booking,
        'cancelled',
        null,
        'Không tạo được phiên thanh toán cổng MoMo.',
      );
    });
  }

  async listMineBookings(user: AuthUser) {
    const now = this.clock.now();
    const rows = (
      await withExtras(
        bookingWindow(this.database.manager, 'buyerId', user.id)
          .innerJoin(TourExperience, 'e', 'e.id = b.experienceId')
          .innerJoin(TourSlot, 's', 's.id = b.slotId')
          .innerJoin(ArtisanProfile, 'f', 'f.id = b.artisanId')
          .select('b')
          .addSelect('e.title', 'experienceTitle')
          .addSelect('e.type', 'experienceType')
          .addSelect('e.durationMinutes', 'durationMinutes')
          .addSelect('f.name', 'farmName')
          .addSelect('f.slug', 'farmSlug')
          .addSelect(BOOKING_SLOT_COLUMNS[0][0], BOOKING_SLOT_COLUMNS[0][1])
          .addSelect(BOOKING_SLOT_COLUMNS[1][0], BOOKING_SLOT_COLUMNS[1][1])
          .addSelect(BOOKING_SLOT_COLUMNS[2][0], BOOKING_SLOT_COLUMNS[2][1]),
        'b',
      )
    ).map(({ entity, raw }) => ({
      ...entity,
      experienceTitle: raw.experienceTitle as string,
      experienceType: raw.experienceType as string,
      durationMinutes: Number(raw.durationMinutes),
      farmName: raw.farmName as string,
      farmSlug: raw.farmSlug as string,
      visitDate: normalizeVisitDate(raw.visitDate as string | Date),
      startTime: raw.startTime as string,
      endTime: raw.endTime as string,
    }));
    const expIds = [...new Set(rows.map((r) => r.experienceId))];
    const artisanIds = [...new Set(rows.map((r) => r.artisanId))];
    const [expPhotos, gardenPhotos] = await Promise.all([
      expIds.length > 0
        ? this.media.forOwners(TOUR_EXPERIENCE_PHOTO, expIds)
        : Promise.resolve(new Map()),
      artisanIds.length > 0
        ? this.media.forOwners('artisan-garden', artisanIds)
        : Promise.resolve(new Map()),
    ]);
    return {
      items: rows.map((row) => ({
        ...row,
        ...ticketWindow(row, now),
        reportResolvedById: undefined,
        photo: expPhotos.get(row.experienceId)?.[0] ?? gardenPhotos.get(row.artisanId)?.[0] ?? null,
      })),
    };
  }

  private gateProof(id: string) {
    const key = Buffer.from(this.config.twoFactorKey ?? '', 'base64');
    if (key.length !== 32) throw new ServiceUnavailableException('Chưa cấu hình mã vào vườn.');
    return createHmac('sha256', key)
      .update('tour-entry:' + id)
      .digest('hex')
      .slice(0, 16)
      .toUpperCase();
  }
  async detail(user: AuthUser, code: string) {
    const manager = writeManager() ?? this.database.manager;
    const [found] = await withExtras(
      manager
        .getRepository(TourBooking)
        .createQueryBuilder('b')
        .innerJoin(TourExperience, 'e', 'e.id = b.experienceId')
        .innerJoin(TourSlot, 's', 's.id = b.slotId')
        .innerJoin(ArtisanProfile, 'f', 'f.id = b.artisanId')
        .innerJoin(Account, 'a', 'a.id = b.buyerId')
        .select('b')
        .addSelect('e.title', 'experienceTitle')
        .addSelect('e.type', 'experienceType')
        .addSelect('e.durationMinutes', 'durationMinutes')
        .addSelect('f.name', 'farmName')
        .addSelect('f.slug', 'farmSlug')
        .addSelect('f.address', 'farmAddress')
        .addSelect(BOOKING_SLOT_COLUMNS[0][0], BOOKING_SLOT_COLUMNS[0][1])
        .addSelect(BOOKING_SLOT_COLUMNS[1][0], BOOKING_SLOT_COLUMNS[1][1])
        .addSelect(BOOKING_SLOT_COLUMNS[2][0], BOOKING_SLOT_COLUMNS[2][1])
        .addSelect('a.fullName', 'buyerName')
        .where('b.code = :code', { code }),
      'b',
    );
    if (!found) throw notFound('Không tìm thấy vé tham quan.');
    const visitDate = normalizeVisitDate(found.raw.visitDate as string | Date);
    const startTime = found.raw.startTime as string;
    const row = {
      ...found.entity,
      experienceTitle: found.raw.experienceTitle as string,
      experienceType: found.raw.experienceType as string,
      durationMinutes: Number(found.raw.durationMinutes),
      farmName: found.raw.farmName as string,
      farmSlug: found.raw.farmSlug as string,
      farmAddress: found.raw.farmAddress as string,
      visitDate,
      startTime,
      endTime: found.raw.endTime as string,
      buyerName: found.raw.buyerName as string,
    };
    const isBuyer = user.role === 'member' && row.buyerId === user.id;
    const isFarm = user.role === 'member' && user.farm?.id === row.artisanId;
    if (!isBuyer && !isFarm) throw notFound('Không tìm thấy vé tham quan.');

    const now = this.clock.now();
    const window = ticketWindow(row, now);
    const { visitEnded, holdExpired } = window;
    let payment = null;
    if (isBuyer && row.status === 'pending_payment' && !holdExpired) {
      const intent = await manager
        .getRepository(PaymentTransaction)
        .createQueryBuilder('pt')
        .leftJoin(PaymentCheckoutSession, 'pcs', 'pcs.paymentTransactionId = pt.id')
        .select('pt.id', 'id')
        .addSelect('pt.provider', 'provider')
        .addSelect('pt.amountVnd', 'amountVnd')
        .addSelect('pt.paymentRef', 'paymentRef')
        .addSelect('pt.expiresAt', 'expiresAt')
        .addSelect('COALESCE(pcs.checkoutJson, pt.checkoutJson)', 'checkoutJson')
        .where('pt.tourBookingId = :bookingId', { bookingId: row.id })
        .andWhere("pt.status = 'initiated'")
        .getRawOne<RawRow>();
      if (intent) {
        const { checkoutJson, ...fields } = intent;
        payment = {
          ...fields,
          ...((checkoutJson as object | null) ?? {}),
          sandbox: this.config.paymentSandbox === true,
        };
      }
    }
    const [review, expPhotos, gardenPhotos] = await readQueries(
      manager,
      () =>
        manager
          .getRepository(Review)
          .findOne({ select: { id: true }, where: { tourBookingId: row.id } }),
      () => this.media.forOwners(TOUR_EXPERIENCE_PHOTO, [row.experienceId]),
      () => this.media.forOwners('artisan-garden', [row.artisanId]),
    );
    const gatePassUrl = `${this.config.publicBaseUrl}/ve-tham-quan/${row.code}`;
    const gateCode =
      isBuyer && row.status === 'confirmed' && !row.reportedAt && !visitEnded
        ? row.code + '.' + this.gateProof(row.id)
        : null;
    const qrImage = gateCode ? await QRCode.toDataURL(gateCode, { margin: 1, width: 220 }) : null;
    const canReport =
      isBuyer &&
      row.status === 'confirmed' &&
      !row.reportedAt &&
      canReportNoHost(visitDate, row.startTime, row.endTime, now);
    const canCancel =
      isBuyer &&
      !row.reportedAt &&
      ((row.status === 'pending_payment' && !holdExpired) ||
        (row.status === 'confirmed' &&
          canFreeCancel(visitDate, row.startTime, row.freeCancelHours, now)));
    return {
      ...row,
      visitDate,
      ...window,
      gatePassUrl,
      gateCode,
      qrImage,
      photo: expPhotos.get(row.experienceId)?.[0] ?? gardenPhotos.get(row.artisanId)?.[0] ?? null,
      payment,
      reviewId: review?.id ?? null,
      canCancel,
      canReport,
      reportDeadline: noShowDeadline(visitDate, row.endTime),
      reportResolvedById: undefined,
    };
  }

  async cancel(user: AuthUser, code: string, dto: CancelTourDto) {
    await this.tx(async (manager) => {
      const stub = await manager
        .getRepository(TourBooking)
        .findOne({ select: { slotId: true, experienceId: true }, where: { code } });
      if (!stub) throw notFound('Không tìm thấy vé tham quan.');
      const slot = await this.lockSlot(manager, stub.slotId);
      const booking = await this.lockBooking(manager, { code });
      if (!booking || booking.buyerId !== user.id) throw notFound('Không tìm thấy vé tham quan.');
      if (booking.version !== dto.version) {
        throw conflict('Vé tham quan vừa thay đổi.', 'VERSION_CONFLICT', booking);
      }
      if (booking.reportedAt) {
        throw conflict('Vé đang chờ Ban quản lý xử lý báo cáo.', 'REPORT_PENDING');
      }
      if (!['pending_payment', 'confirmed'].includes(booking.status)) {
        throw conflict('Vé này không thể hủy ở trạng thái hiện tại.', 'BOOKING_CANNOT_CANCEL');
      }

      const now = this.clock.now();
      if (
        booking.status === 'confirmed' &&
        !canFreeCancel(slot!.visitDate, slot!.startTime, booking.freeCancelHours, now)
      ) {
        throw conflict(
          `Đã qua hạn hủy miễn phí trước ${booking.freeCancelHours} giờ.`,
          'FREE_CANCEL_WINDOW_EXPIRED',
        );
      }
      if (booking.status === 'confirmed') {
        await this.settlement.refundCancelled(manager, booking, user.id);
      }
      await this.shiftBooked(manager, slot!, -booking.guests);
      await manager.getRepository(TourBooking).update(booking.id, {
        cancelReason: dto.reason ?? 'Khách chủ động hủy lịch tham quan',
      });
      await this.settlement.transition(
        manager,
        booking,
        'cancelled',
        user.id,
        dto.reason ?? undefined,
      );
    });
    return this.detail(user, code);
  }

  async checkIn(user: AuthUser, code: string, dto: CheckInTourDto) {
    await this.tx(async (manager) => {
      const { profile } = await resolveFarmProfile(manager, user);
      const stub = await manager
        .getRepository(TourBooking)
        .findOne({ select: { slotId: true, artisanId: true }, where: { code } });
      if (!stub || stub.artisanId !== profile.id) {
        throw notFound('Không tìm thấy vé tham quan thuộc nhà vườn.');
      }
      const slot = await this.lockSlot(manager, stub.slotId);
      const booking = await this.lockBooking(manager, { code });
      if (!booking) throw notFound('Không tìm thấy vé tham quan.');
      if (booking.status === 'checked_in' || booking.status === 'completed') {
        throw conflict('Vé này đã được soát trước đó.', 'ALREADY_CHECKED_IN', {
          status: booking.status,
          checkedInAt: booking.checkedInAt,
        });
      }
      if (booking.status !== 'confirmed') {
        throw conflict('Chỉ được soát vé đã xác nhận thanh toán.', 'BOOKING_NOT_CONFIRMED', {
          status: booking.status,
        });
      }
      if (booking.reportedAt) {
        throw conflict(
          'Khách đã báo vườn không đón. Tạm dừng soát vé đến khi Ban quản lý xử lý.',
          'REPORT_PENDING',
        );
      }
      if (dto.version !== undefined && booking.version !== dto.version) {
        throw conflict('Vé tham quan vừa thay đổi.', 'VERSION_CONFLICT', booking);
      }
      const now = this.clock.now();
      if (
        !slot ||
        now < vnSlotTimestamp(slot.visitDate, slot.startTime) ||
        now >= vnSlotTimestamp(slot.visitDate, slot.endTime)
      )
        throw conflict('Chỉ được soát vé trong khung giờ tham quan.', 'OUTSIDE_VISIT_WINDOW');
      if (dto.proof !== this.gateProof(booking.id)) throw forbidden('Mã vào vườn không đúng.');
      await manager
        .getRepository(TourBooking)
        .update(booking.id, { checkedInAt: now, checkedInById: user.id });
      await this.settlement.transition(manager, booking, 'checked_in', user.id);
    });
    return this.detail(user, code);
  }

  private async farmAccountId(manager: EntityManager, artisanId: string) {
    const farm = await manager
      .getRepository(ArtisanProfile)
      .findOne({ select: { accountId: true }, where: { id: artisanId } });
    return farm ? [farm.accountId] : [];
  }

  /** Khách báo vườn không đón: tiền giữ nguyên ở ký quỹ cho tới khi điều phối viên quyết định. */
  async report(user: AuthUser, code: string, dto: ReportTourDto) {
    await this.tx(async (manager) => {
      const stub = await manager
        .getRepository(TourBooking)
        .findOne({ select: { slotId: true }, where: { code } });
      if (!stub) throw notFound('Không tìm thấy vé tham quan.');
      const slot = await this.lockSlot(manager, stub.slotId);
      const booking = await this.lockBooking(manager, { code });
      if (!booking || booking.buyerId !== user.id) throw notFound('Không tìm thấy vé tham quan.');
      if (booking.reportedAt) {
        throw conflict('Vé này đã được báo trước đó.', 'ALREADY_REPORTED');
      }
      if (booking.version !== dto.version) {
        throw conflict('Vé tham quan vừa thay đổi.', 'VERSION_CONFLICT', booking);
      }
      if (booking.status !== 'confirmed') {
        throw conflict(
          'Chỉ có thể báo sự cố với vé đã thanh toán và chưa soát.',
          'BOOKING_NOT_CONFIRMED',
        );
      }
      const now = this.clock.now();
      if (!canReportNoHost(slot!.visitDate, slot!.startTime, slot!.endTime, now)) {
        throw conflict(
          `Chỉ báo được từ giờ bắt đầu đến ${NO_SHOW_GRACE_HOURS} giờ sau khi buổi kết thúc.`,
          'REPORT_WINDOW_CLOSED',
        );
      }
      await manager.getRepository(TourBooking).update(booking.id, {
        reportedAt: now,
        reportReason: dto.reason,
        version: booking.version + 1,
      });
      await this.history.record(manager, {
        entityType: 'tour_booking',
        entityId: booking.id,
        from: 'confirmed',
        to: 'confirmed',
        actorId: user.id,
        reason: `Khách báo vườn không đón: ${dto.reason}`,
      });
      await this.notifications.notifyAdmins(
        manager,
        {
          type: 'tour.reported',
          title: `Khách báo vườn không đón, vé ${booking.code}`,
          body: dto.reason,
          link: '/quan-tri/ve-tham-quan',
        },
        COORDINATOR_ROLES,
      );
      await this.notifications.notify(
        manager,
        await this.farmAccountId(manager, booking.artisanId),
        {
          type: 'tour.reported',
          title: `Khách báo vườn không đón, vé ${booking.code}`,
          body: `${dto.reason} Tiền vé tạm giữ chờ Ban quản lý xử lý.`,
          link: '/quan-ly/tham-quan?buoi=all&tim=' + encodeURIComponent(booking.code),
        },
      );
    });
    return this.detail(user, code);
  }

  async resolveReport(user: AuthUser, id: string, dto: ResolveTourReportDto) {
    return this.tx(async (manager) => {
      const repo = manager.getRepository(TourBooking);
      const stub = await repo.findOne({ select: { slotId: true }, where: { id } });
      if (!stub) throw notFound('Không tìm thấy vé tham quan.');
      const slot = await this.lockSlot(manager, stub.slotId);
      const booking = await this.lockBooking(manager, { id });
      if (!booking || !booking.reportedAt) throw notFound('Vé này không có báo cáo cần xử lý.');
      if (booking.reportResolution || booking.status !== 'confirmed') {
        throw conflict('Báo cáo này đã được xử lý.', 'REPORT_RESOLVED');
      }
      await repo.update(id, {
        reportResolution: dto.decision,
        reportResolvedAt: this.clock.now(),
        reportResolvedById: user.id,
        reportNote: dto.note,
        ...(dto.decision === 'refund' ? { cancelReason: `Vườn không đón: ${dto.note}` } : {}),
      });
      if (dto.decision === 'refund') {
        await this.settlement.refundCancelled(manager, booking, user.id);
        await this.shiftBooked(manager, slot!, -booking.guests);
        await this.settlement.transition(manager, booking, 'cancelled', user.id, dto.note);
      } else {
        await this.settlement.settleNoShow(manager, booking, {
          actorId: user.id,
          reason: dto.note,
        });
      }
      const outcome = dto.decision === 'refund' ? 'hoàn tiền cho khách' : 'trả tiền cho vườn';
      const notice = {
        type: 'tour.report_resolved',
        title: `Vé ${booking.code}: Ban quản lý quyết định ${outcome}`,
        body: dto.note,
      };
      await this.notifications.notify(manager, [booking.buyerId], {
        ...notice,
        link: `/ve-tham-quan/${booking.code}`,
      });
      await this.notifications.notify(
        manager,
        await this.farmAccountId(manager, booking.artisanId),
        { ...notice, link: '/quan-ly/tham-quan?buoi=all&tim=' + encodeURIComponent(booking.code) },
      );
      return { id, status: booking.status, reportResolution: dto.decision };
    });
  }

  async listReports(status: 'open' | 'resolved', page: number) {
    const pageSize = 20;
    const repo = this.database.getRepository(TourBooking);
    const where = status === 'open' ? openTourReports() : { reportResolution: Not(IsNull()) };
    const total = await repo.countBy(where);
    const qb = repo
      .createQueryBuilder('b')
      .innerJoin(TourExperience, 'e', 'e.id = b.experienceId')
      .innerJoin(TourSlot, 's', 's.id = b.slotId')
      .innerJoin(ArtisanProfile, 'f', 'f.id = b.artisanId')
      .innerJoin(Account, 'a', 'a.id = b.buyerId')
      .select('b')
      .addSelect('e.title', 'experienceTitle')
      .addSelect('f.name', 'farmName')
      .addSelect('a.fullName', 'buyerName')
      .addSelect(BOOKING_SLOT_COLUMNS[0][0], BOOKING_SLOT_COLUMNS[0][1])
      .addSelect(BOOKING_SLOT_COLUMNS[1][0], BOOKING_SLOT_COLUMNS[1][1])
      .addSelect(BOOKING_SLOT_COLUMNS[2][0], BOOKING_SLOT_COLUMNS[2][1])
      .where(where);
    // Chờ xử lý: báo lâu nhất lên đầu. Đã xử lý: mới nhất lên đầu.
    if (status === 'open') qb.orderBy('b.reportedAt', 'ASC');
    else qb.orderBy('b.reportResolvedAt', 'DESC');
    qb.addOrderBy('b.id')
      .offset((page - 1) * pageSize)
      .limit(pageSize);
    const items = (await withExtras(qb, 'b')).map(({ entity, raw }) => ({
      id: entity.id,
      code: entity.code,
      status: entity.status,
      guests: entity.guests,
      totalVnd: entity.totalVnd,
      reportedAt: entity.reportedAt,
      reportReason: entity.reportReason,
      reportResolution: entity.reportResolution,
      reportResolvedAt: entity.reportResolvedAt,
      reportNote: entity.reportNote,
      canResolve: entity.status === 'confirmed' && !entity.reportResolution,
      experienceTitle: raw.experienceTitle as string,
      farmName: raw.farmName as string,
      buyerName: raw.buyerName as string,
      visitDate: normalizeVisitDate(raw.visitDate as string | Date),
      startTime: raw.startTime as string,
      endTime: raw.endTime as string,
    }));
    return { items, total, page, pageSize };
  }

  async sweep() {
    const now = this.clock.now();
    const unpaid = await this.database.getRepository(TourBooking).find({
      select: { id: true, slotId: true },
      where: { status: 'pending_payment', paymentExpiresAt: LessThanOrEqual(now) },
      order: { paymentExpiresAt: 'ASC', id: 'ASC' },
      take: 100,
    });
    // Vé đang bị báo chờ phán quyết. Vé đã nhắc chỉ quay lại khi có thể đã hết ân hạn,
    // để không chiếm hết 100 chỗ của lượt quét.
    const candidates = await this.database
      .getRepository(TourBooking)
      .createQueryBuilder('b')
      .innerJoin(TourSlot, 's', 's.id = b.slotId')
      .select('b.id', 'id')
      .addSelect('b.slotId', 'slotId')
      .addSelect('s.visitDate', 'visitDate')
      .addSelect('s.endTime', 'endTime')
      .where("b.status IN ('confirmed', 'checked_in')")
      .andWhere('b.reportedAt IS NULL')
      .andWhere('s.visitDate <= :today', { today: vnDate(now) })
      .andWhere('(b.noShowNoticeAt IS NULL OR s.visitDate <= :graceDay)', {
        graceDay: vnDate(new Date(now.getTime() - NO_SHOW_GRACE_HOURS * 3_600_000)),
      })
      .orderBy('s.visitDate')
      .addOrderBy('s.endTime')
      .addOrderBy('b.id')
      .limit(100)
      .getRawMany<{ id: string; slotId: string; visitDate: string | Date; endTime: string }>();

    const release = (item: { id: string; slotId: string }) => async (manager: EntityManager) => {
      const slot = await this.lockSlot(manager, item.slotId);
      const booking = await this.lockBooking(manager, { id: item.id });
      if (!booking || booking.status !== 'pending_payment' || booking.paymentExpiresAt > now) {
        return;
      }
      await this.shiftBooked(manager, slot!, -booking.guests);
      await this.settlement.transition(
        manager,
        booking,
        'cancelled',
        null,
        'Hết hạn 15 phút giữ chỗ thanh toán.',
      );
    };
    const settle = (item: (typeof candidates)[number]) => async (manager: EntityManager) => {
      await this.lockSlot(manager, item.slotId);
      const booking = await this.lockBooking(manager, { id: item.id });
      if (!booking || booking.reportedAt) return;
      if (booking.status === 'checked_in') {
        await this.settlement.complete(manager, booking, null);
      } else if (booking.status === 'confirmed') {
        if (now > noShowDeadline(item.visitDate, item.endTime)) {
          await this.settlement.settleNoShow(manager, booking);
        } else if (!booking.noShowNoticeAt) {
          await this.warnNoShow(manager, booking);
        }
      }
    };

    // Mỗi vé một giao dịch; vé lỗi được ghi lại, các vé còn lại vẫn được xử lý.
    await sweepEach(
      [
        ...unpaid.map(release),
        ...candidates.filter((c) => hasSlotEnded(c.visitDate, c.endTime, now)).map(settle),
      ],
      (task) => this.database.transaction(task),
    );
  }

  private async warnNoShow(manager: EntityManager, booking: TourBooking) {
    await manager
      .getRepository(TourBooking)
      .update(booking.id, { noShowNoticeAt: this.clock.now() });
    await this.notifications.notify(manager, [booking.buyerId], {
      type: 'tour.no_show_warning',
      title: `Vé ${booking.code}: vườn chưa ghi nhận bạn đã đến`,
      body: `Vườn chưa ghi nhận bạn đã đến. Nếu vườn không đón, hãy báo trong ${NO_SHOW_GRACE_HOURS} giờ.`,
      link: `/ve-tham-quan/${booking.code}`,
    });
  }
}
