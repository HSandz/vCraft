import { createHmac, randomBytes } from 'node:crypto';
import { ServiceUnavailableException, Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import QRCode from 'qrcode';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import {
  activeFarmSql,
  assertNotOwnFarm,
  assertTradingFarms,
  resolveFarmProfile,
} from '../artisans/farm-access.js';
import { slugify } from '../artisans/profile-rules.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaService } from '../media/media.service.js';
import { registerAfterCommit, writeManager } from '../operations/idempotency.js';
import { PaymentsService } from '../payments/payments.service.js';
import type {
  BookTourDto,
  CancelTourDto,
  CheckInTourDto,
  CreateExperienceDto,
  CreateSlotDto,
  TourExperienceQuery,
  UpdateExperienceDto,
  UpdateSlotDto,
} from './tourism.dto.js';
import {
  TOUR_COMMISSION_BPS,
  TOUR_HOLD_TTL_MS,
  calculateTourPrice,
  canFreeCancel,
  generateTourBookingCode,
  hasSlotEnded,
  normalizeVisitDate,
  vnSlotTimestamp,
} from './tourism-rules.js';
import { TourismSettlementService, type TourBookingRow } from './tourism-settlement.service.js';

export const TOUR_EXPERIENCE_PHOTO = 'tour-experience';
const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

export interface TourExperienceRow {
  id: string;
  artisanId: string;
  slug: string;
  title: string;
  type: string;
  description: string;
  durationMinutes: number;
  pricePerGuestVnd: string;
  groupDiscountMinGuests: number | null;
  groupDiscountBps: number;
  freeCancelHours: number;
  status: 'active' | 'paused';
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TourSlotRow {
  id: string;
  experienceId: string;
  visitDate: string | Date;
  startTime: string;
  endTime: string;
  maxGuests: number;
  bookedGuests: number;
  priceOverrideVnd: string | null;
  status: 'open' | 'closed';
  version: number;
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
    const [exp] = await manager.query<TourExperienceRow[]>(
      `SELECT * FROM tour_experiences WHERE id = $1 AND "artisanId" = $2 ${lock ? 'FOR UPDATE' : ''}`,
      [id, profile.id],
    );
    if (!exp) throw notFound('Không tìm thấy trải nghiệm tham quan.');
    return exp;
  }

  private async uniqueSlug(manager: EntityManager, title: string): Promise<string> {
    const base = slugify(title) || 'trai-nghiem';
    for (let n = 1; n < 50; n++) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      const [exists] = await manager.query<{ id: string }[]>(
        'SELECT id FROM tour_experiences WHERE slug = $1',
        [candidate],
      );
      if (!exists) return candidate;
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  async listPublic(query: TourExperienceQuery) {
    const manager = this.database.manager;
    const now = this.clock.now();
    const today = vnDate(now);
    const horizon = addDays(today, 42);
    const args: unknown[] = [today];
    const where = ["e.status = 'active'", activeFarmSql('f', 'a'), 'f."publicReady" = true'];
    if (query.artisan) {
      where.push(`f.slug = $${args.push(query.artisan)}`);
    }
    if (query.type) {
      where.push(`e.type = $${args.push(query.type)}`);
    }
    const rows = await manager.query<
      (TourExperienceRow & {
        farmName: string;
        farmSlug: string;
        farmAddress: string;
        upcomingSlots: number;
        rating: number | null;
        reviewCount: number;
      })[]
    >(
      `SELECT e.*, f.name AS "farmName", f.slug AS "farmSlug", f.address AS "farmAddress",
        ratings.rating, ratings."reviewCount",
        (SELECT count(*)::int FROM tour_slots s
         WHERE s."experienceId" = e.id AND s.status = 'open'
           AND s."visitDate" >= $1::date AND s."bookedGuests" < s."maxGuests") AS "upcomingSlots"
       FROM tour_experiences e
       JOIN artisan_profiles f ON f.id = e."artisanId"
       JOIN accounts a ON a.id = f."accountId"
       CROSS JOIN LATERAL (
         SELECT round(avg(r."overallRating"),1)::float AS rating, count(*)::int AS "reviewCount"
         FROM reviews r JOIN tour_bookings b ON b.id = r."tourBookingId"
         WHERE b."experienceId" = e.id AND b.status='completed' AND r.status='published'
       ) ratings
       WHERE ${where.join(' AND ')}
       ORDER BY "upcomingSlots" DESC, e."createdAt" DESC, e.id`,
      args,
    );
    const expIds = rows.map((r) => r.id);
    const [photos, rawSlots] = await Promise.all([
      this.media.forOwners(TOUR_EXPERIENCE_PHOTO, expIds),
      expIds.length
        ? manager.query<TourSlotRow[]>(
            `SELECT id, "experienceId", CAST("visitDate" AS varchar(10)) AS "visitDate", "startTime", "endTime",
                    "maxGuests", "bookedGuests", "priceOverrideVnd", status, version
             FROM tour_slots
             WHERE "experienceId" = ANY($1::uuid[])
               AND status = 'open'
               AND "visitDate" >= $2::date
               AND "visitDate" <= $3::date
               AND "bookedGuests" < "maxGuests"
             ORDER BY "visitDate" ASC, "startTime" ASC, id ASC`,
            [expIds, today, horizon],
          )
        : Promise.resolve([]),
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
    const basePriceByExp = new Map(rows.map((r) => [r.id, r.pricePerGuestVnd]));
    for (const slot of rawSlots) {
      const visitDate = normalizeVisitDate(slot.visitDate);
      if (vnSlotTimestamp(visitDate, slot.startTime) <= now) continue;
      const list = slotsByExp.get(slot.experienceId) ?? [];
      list.push({
        id: slot.id,
        visitDate,
        startTime: slot.startTime,
        endTime: slot.endTime,
        maxGuests: slot.maxGuests,
        bookedGuests: slot.bookedGuests,
        spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
        effectivePriceVnd: slot.priceOverrideVnd ?? basePriceByExp.get(slot.experienceId) ?? '0',
      });
      slotsByExp.set(slot.experienceId, list);
    }
    return {
      items: rows.map((row) => {
        const expSlots = slotsByExp.get(row.id) ?? [];
        return {
          ...row,
          photos: photos.get(row.id) ?? [],
          nextSlot: expSlots[0] ?? null,
          slots: expSlots,
        };
      }),
    };
  }

  async detailPublic(idOrSlug: string) {
    const manager = this.database.manager;
    const condition = UUID_PATTERN.test(idOrSlug) ? 'e.id = $1' : 'e.slug = $1';
    const [exp] = await manager.query<
      (TourExperienceRow & {
        farmId: string;
        farmSlug: string;
        farmName: string;
        farmAddress: string;
      })[]
    >(
      `SELECT e.*, f.id AS "farmId", f.slug AS "farmSlug", f.name AS "farmName", f.address AS "farmAddress"
       FROM tour_experiences e
       JOIN artisan_profiles f ON f.id = e."artisanId"
       JOIN accounts a ON a.id = f."accountId"
       WHERE ${condition} AND f."publicReady" AND e.status = 'active' AND ${activeFarmSql('f', 'a')}`,
      [idOrSlug],
    );
    if (!exp) throw notFound('Không tìm thấy trải nghiệm tham quan.');
    const now = this.clock.now();
    const today = vnDate(now);
    const rawSlots = await manager.query<TourSlotRow[]>(
      `SELECT * FROM tour_slots
       WHERE "experienceId" = $1 AND status = 'open' AND "visitDate" >= $2::date
       ORDER BY "visitDate" ASC, "startTime" ASC, id ASC LIMIT 60`,
      [exp.id, today],
    );
    const slots = rawSlots
      .map((slot) => ({
        ...slot,
        visitDate: normalizeVisitDate(slot.visitDate),
        spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
        effectivePriceVnd: slot.priceOverrideVnd ?? exp.pricePerGuestVnd,
      }))
      .filter((slot) => vnSlotTimestamp(slot.visitDate, slot.startTime) > now);
    const reviews = await manager.query<
      {
        id: string;
        buyerName: string;
        rating: number;
        comment: string | null;
        vendorReply: string | null;
        visitDate: string;
        average: number;
        total: number;
      }[]
    >(
      `SELECT r.id, a."fullName" AS "buyerName", r."overallRating" AS rating, r.comment, r."vendorReply",
        s."visitDate"::text AS "visitDate", round(avg(r."overallRating") OVER (),1)::float AS average,
        (count(*) OVER ())::int AS total
       FROM reviews r JOIN tour_bookings b ON b.id=r."tourBookingId"
       JOIN tour_slots s ON s.id=b."slotId" JOIN accounts a ON a.id=r."buyerId"
       WHERE b."experienceId"=$1 AND b.status='completed' AND r.status='published'
       ORDER BY r."createdAt" DESC, r.id LIMIT 6`,
      [exp.id],
    );
    const photos = (await this.media.forOwners(TOUR_EXPERIENCE_PHOTO, [exp.id])).get(exp.id) ?? [];
    return {
      ...exp,
      rating: reviews[0]?.average ?? null,
      reviewCount: reviews[0]?.total ?? 0,
      reviews: reviews.map(({ id, buyerName, rating, comment, vendorReply, visitDate }) => ({
        id,
        buyerName,
        rating,
        comment,
        vendorReply,
        visitDate,
      })),
      photos,
      slots,
    };
  }

  async listMine(user: AuthUser) {
    const manager = this.database.manager;
    const { profile } = await resolveFarmProfile(manager, user);
    const experiences = await manager.query<TourExperienceRow[]>(
      'SELECT * FROM tour_experiences WHERE "artisanId" = $1 ORDER BY "createdAt" DESC, id',
      [profile.id],
    );
    const expIds = experiences.map((e) => e.id);
    const [photos, slots, bookings] = await Promise.all([
      this.media.forOwners(TOUR_EXPERIENCE_PHOTO, expIds),
      expIds.length
        ? manager.query<TourSlotRow[]>(
            'SELECT * FROM tour_slots WHERE "experienceId" = ANY($1::uuid[]) ORDER BY "visitDate" DESC, "startTime" ASC',
            [expIds],
          )
        : Promise.resolve([]),
      manager.query<
        (TourBookingRow & {
          experienceTitle: string;
          buyerName: string;
          visitDate: string | Date;
          startTime: string;
          endTime: string;
        })[]
      >(
        `SELECT b.*, e.title AS "experienceTitle", a."fullName" AS "buyerName",
                s."visitDate", s."startTime", s."endTime"
         FROM tour_bookings b
         JOIN tour_experiences e ON e.id = b."experienceId"
         JOIN tour_slots s ON s.id = b."slotId"
         JOIN accounts a ON a.id = b."buyerId"
         WHERE b."artisanId" = $1
         ORDER BY b."createdAt" DESC, b.id LIMIT 100`,
        [profile.id],
      ),
    ]);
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
          })),
      })),
      bookings: bookings.map((b) => ({ ...b, visitDate: normalizeVisitDate(b.visitDate) })),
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
      const [created] = await manager.query<TourExperienceRow[]>(
        `INSERT INTO tour_experiences ("artisanId",slug,title,type,description,"durationMinutes","pricePerGuestVnd","groupDiscountMinGuests","groupDiscountBps","freeCancelHours")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
        [
          profile.id,
          slug,
          dto.title,
          dto.type,
          dto.description,
          dto.durationMinutes,
          dto.pricePerGuestVnd,
          dto.groupDiscountMinGuests ?? null,
          dto.groupDiscountBps ?? 0,
          dto.freeCancelHours ?? 24,
        ],
      );
      return created!;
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
      const [updated] = await manager.query<TourExperienceRow[]>(
        `UPDATE tour_experiences SET title=$2,type=$3,description=$4,"durationMinutes"=$5,"pricePerGuestVnd"=$6,
          "groupDiscountMinGuests"=$7,"groupDiscountBps"=$8,"freeCancelHours"=$9,status=$10,
          version=version+1,"updatedAt"=$11
         WHERE id = $1 RETURNING *`,
        [
          id,
          dto.title,
          dto.type,
          dto.description,
          dto.durationMinutes,
          dto.pricePerGuestVnd,
          dto.groupDiscountMinGuests ?? null,
          dto.groupDiscountBps ?? 0,
          dto.freeCancelHours ?? 24,
          dto.status,
          this.clock.now(),
        ],
      );
      return updated!;
    });
  }

  async createSlot(user: AuthUser, experienceId: string, dto: CreateSlotDto) {
    if (dto.endTime <= dto.startTime) {
      throw invalid({ endTime: ['Giờ kết thúc phải sau giờ bắt đầu.'] });
    }
    const now = this.clock.now();
    if (vnSlotTimestamp(dto.visitDate, dto.startTime) <= now) {
      throw invalid({ startTime: ['Khung giờ tham quan phải ở tương lai.'] });
    }
    return this.tx(async (manager) => {
      await this.assertExperienceOwner(manager, user, experienceId, true);
      const [slot] = await manager.query<TourSlotRow[]>(
        `INSERT INTO tour_slots ("experienceId","visitDate","startTime","endTime","maxGuests","priceOverrideVnd")
         VALUES ($1,$2::date,$3,$4,$5,$6) RETURNING *`,
        [
          experienceId,
          dto.visitDate,
          dto.startTime,
          dto.endTime,
          dto.maxGuests,
          dto.priceOverrideVnd ?? null,
        ],
      );
      return {
        ...slot!,
        visitDate: normalizeVisitDate(slot!.visitDate),
        spotsLeft: slot!.maxGuests - slot!.bookedGuests,
      };
    });
  }

  async updateSlot(user: AuthUser, slotId: string, dto: UpdateSlotDto) {
    return this.tx(async (manager) => {
      const [slot] = await manager.query<TourSlotRow[]>(
        'SELECT * FROM tour_slots WHERE id = $1 FOR UPDATE',
        [slotId],
      );
      if (!slot) throw notFound('Không tìm thấy khung giờ.');
      await this.assertExperienceOwner(manager, user, slot.experienceId);
      if (slot.version !== dto.version) {
        throw conflict('Khung giờ đã thay đổi.', 'VERSION_CONFLICT', slot);
      }
      if (dto.maxGuests < slot.bookedGuests) {
        throw conflict(
          `Không thể giảm sức chứa xuống dưới ${slot.bookedGuests} khách đã đặt.`,
          'SLOT_BELOW_BOOKED',
        );
      }
      const [updated] = await manager.query<TourSlotRow[]>(
        `UPDATE tour_slots SET "maxGuests" = $2, "priceOverrideVnd" = $3, status = $4, version = version + 1
         WHERE id = $1 RETURNING *`,
        [slotId, dto.maxGuests, dto.priceOverrideVnd ?? null, dto.status],
      );
      return {
        ...updated!,
        visitDate: normalizeVisitDate(updated!.visitDate),
        spotsLeft: updated!.maxGuests - updated!.bookedGuests,
      };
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
      const [slot] = await manager.query<TourSlotRow[]>(
        'SELECT * FROM tour_slots WHERE id = $1 FOR UPDATE',
        [slotId],
      );
      if (!slot) throw notFound('Không tìm thấy khung giờ tham quan.');
      const [exp] = await manager.query<TourExperienceRow[]>(
        `SELECT e.* FROM tour_experiences e
         JOIN artisan_profiles f ON f.id = e."artisanId"
         JOIN accounts a ON a.id = f."accountId"
         WHERE e.id = $1 AND e.status = 'active' AND ${activeFarmSql('f', 'a')}`,
        [slot.experienceId],
      );
      if (!exp) throw conflict('Trải nghiệm tham quan hiện tạm ngưng.', 'EXPERIENCE_UNAVAILABLE');
      assertNotOwnFarm(
        user,
        exp.artisanId,
        'Bạn không thể đặt trải nghiệm của chính nhà vườn mình.',
      );
      const now = this.clock.now();
      await assertTradingFarms(manager, [exp.artisanId]);
      const visitDate = normalizeVisitDate(slot.visitDate);
      if (slot.status !== 'open' || vnSlotTimestamp(visitDate, slot.startTime) <= now) {
        throw conflict('Khung giờ tham quan đã đóng hoặc đã bắt đầu.', 'SLOT_CLOSED');
      }
      if (slot.bookedGuests + dto.guests > slot.maxGuests) {
        throw conflict('Khung giờ này không còn đủ chỗ trống.', 'SLOT_FULL', {
          spotsLeft: Math.max(0, slot.maxGuests - slot.bookedGuests),
        });
      }
      await manager.query(
        'UPDATE tour_slots SET "bookedGuests" = "bookedGuests" + $2, version = version + 1 WHERE id = $1',
        [slot.id, dto.guests],
      );

      const unitPrice = BigInt(slot.priceOverrideVnd ?? exp.pricePerGuestVnd);
      const pricing = calculateTourPrice(
        unitPrice,
        dto.guests,
        exp.groupDiscountMinGuests,
        exp.groupDiscountBps,
      );
      const paymentExpiresAt = new Date(now.getTime() + TOUR_HOLD_TTL_MS);

      let booking: TourBookingRow | undefined;
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = generateTourBookingCode(now);
        const [inserted] = await manager.query<TourBookingRow[]>(
          `INSERT INTO tour_bookings (code,"experienceId","slotId","artisanId","buyerId",guests,"unitPriceVnd","discountVnd","totalVnd","commissionBps",status,"paymentExpiresAt","createdAt","freeCancelHours")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'pending_payment',$11,$12,$13)
           ON CONFLICT (code) DO NOTHING RETURNING *`,
          [
            code,
            exp.id,
            slot.id,
            exp.artisanId,
            user.id,
            dto.guests,
            pricing.unitPriceVnd.toString(),
            pricing.discountVnd.toString(),
            pricing.totalVnd.toString(),
            TOUR_COMMISSION_BPS,
            paymentExpiresAt,
            now,
            exp.freeCancelHours,
          ],
        );
        if (inserted) {
          booking = inserted;
          break;
        }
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
      const [intent] = await manager.query<
        {
          id: string;
          provider: string;
          amountVnd: string;
          paymentRef: string;
          expiresAt: Date;
        }[]
      >(
        `INSERT INTO payment_transactions ("tourBookingId",provider,type,status,"amountVnd","paymentRef","expiresAt","actorId","checkoutJson")
         VALUES ($1,$2,'full','initiated',$3,$4,$5,$6,$7)
         RETURNING id,provider,"amountVnd","paymentRef","expiresAt"`,
        [
          booking.id,
          dto.paymentMethod,
          pricing.totalVnd.toString(),
          reference,
          paymentExpiresAt,
          user.id,
          checkout.pendingRemoteCheckout ? null : checkout,
        ],
      );
      if (checkout.pendingRemoteCheckout) {
        remoteMeta = {
          bookingId: booking.id,
          code: booking.code,
          paymentTransactionId: intent!.id,
          reference,
          amount: pricing.totalVnd.toString(),
        };
      }
      return {
        booking,
        payment: { ...intent!, ...checkout },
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
      const [stub] = await manager.query<{ slotId: string }[]>(
        'SELECT "slotId" FROM tour_bookings WHERE id = $1',
        [bookingId],
      );
      if (!stub) return;
      await manager.query('SELECT id FROM tour_slots WHERE id = $1 FOR UPDATE', [stub.slotId]);
      const [booking] = await manager.query<TourBookingRow[]>(
        'SELECT * FROM tour_bookings WHERE id = $1 FOR UPDATE',
        [bookingId],
      );
      if (!booking || booking.status !== 'pending_payment') return;
      await manager.query(
        'UPDATE tour_slots SET "bookedGuests" = "bookedGuests" - $2, version = version + 1 WHERE id = $1',
        [booking.slotId, booking.guests],
      );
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
    const rows = await this.database.query<
      (TourBookingRow & {
        experienceTitle: string;
        experienceType: string;
        farmName: string;
        farmSlug: string;
        visitDate: string | Date;
        startTime: string;
        endTime: string;
      })[]
    >(
      `SELECT b.*, e.title AS "experienceTitle", e.type AS "experienceType",
              f.name AS "farmName", f.slug AS "farmSlug",
              s."visitDate", s."startTime", s."endTime"
       FROM tour_bookings b
       JOIN tour_experiences e ON e.id = b."experienceId"
       JOIN tour_slots s ON s.id = b."slotId"
       JOIN artisan_profiles f ON f.id = b."artisanId"
       WHERE b."buyerId" = $1
       ORDER BY b."createdAt" DESC, b.id LIMIT 100`,
      [user.id],
    );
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
        visitDate: normalizeVisitDate(row.visitDate),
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
    const [row] = await manager.query<
      (TourBookingRow & {
        experienceTitle: string;
        experienceType: string;
        durationMinutes: number;
        freeCancelHours: number;
        farmName: string;
        farmSlug: string;
        farmAddress: string;
        visitDate: string | Date;
        startTime: string;
        endTime: string;
        buyerName: string;
      })[]
    >(
      `SELECT b.*, e.title AS "experienceTitle", e.type AS "experienceType",
              e."durationMinutes",
              f.name AS "farmName", f.slug AS "farmSlug", f.address AS "farmAddress",
              s."visitDate", s."startTime", s."endTime", a."fullName" AS "buyerName"
       FROM tour_bookings b
       JOIN tour_experiences e ON e.id = b."experienceId"
       JOIN tour_slots s ON s.id = b."slotId"
       JOIN artisan_profiles f ON f.id = b."artisanId"
       JOIN accounts a ON a.id = b."buyerId"
       WHERE b.code = $1`,
      [code],
    );
    if (!row) throw notFound('Không tìm thấy vé tham quan.');
    const isBuyer = user.role === 'member' && row.buyerId === user.id;
    const isFarm = user.role === 'member' && user.farm?.id === row.artisanId;
    if (!isBuyer && !isFarm) throw notFound('Không tìm thấy vé tham quan.');

    const visitDate = normalizeVisitDate(row.visitDate);
    let payment = null;
    if (isBuyer && row.status === 'pending_payment') {
      const [intent] = await manager.query(
        `SELECT pt.id, pt.provider, pt."amountVnd", pt."paymentRef", pt."expiresAt",
                COALESCE(pcs."checkoutJson", pt."checkoutJson") AS "checkoutJson"
         FROM payment_transactions pt
         LEFT JOIN payment_checkout_sessions pcs ON pcs."paymentTransactionId" = pt.id
         WHERE pt."tourBookingId" = $1 AND pt.status = 'initiated'`,
        [row.id],
      );
      if (intent) {
        const { checkoutJson, ...fields } = intent;
        payment = {
          ...fields,
          ...(checkoutJson ?? {}),
          sandbox: this.config.paymentSandbox === true,
        };
      }
    }
    const [review, expPhotos, gardenPhotos] = await Promise.all([
      manager.query<{ id: string }[]>('SELECT id FROM reviews WHERE "tourBookingId" = $1', [
        row.id,
      ]),
      this.media.forOwners(TOUR_EXPERIENCE_PHOTO, [row.experienceId]),
      this.media.forOwners('artisan-garden', [row.artisanId]),
    ]);
    const gatePassUrl = `${this.config.publicBaseUrl}/ve-tham-quan/${row.code}`;
    const gateCode =
      isBuyer && row.status === 'confirmed' ? row.code + '.' + this.gateProof(row.id) : null;
    const qrImage = gateCode ? await QRCode.toDataURL(gateCode, { margin: 1, width: 220 }) : null;
    const now = this.clock.now();
    const canCancel =
      isBuyer &&
      (row.status === 'pending_payment' ||
        (row.status === 'confirmed' &&
          canFreeCancel(visitDate, row.startTime, row.freeCancelHours, now)));
    return {
      ...row,
      visitDate,
      gatePassUrl,
      gateCode,
      qrImage,
      photo: expPhotos.get(row.experienceId)?.[0] ?? gardenPhotos.get(row.artisanId)?.[0] ?? null,
      payment,
      reviewId: review[0]?.id ?? null,
      canCancel,
    };
  }

  async cancel(user: AuthUser, code: string, dto: CancelTourDto) {
    await this.tx(async (manager) => {
      const [stub] = await manager.query<{ slotId: string; experienceId: string }[]>(
        'SELECT "slotId","experienceId" FROM tour_bookings WHERE code = $1',
        [code],
      );
      if (!stub) throw notFound('Không tìm thấy vé tham quan.');
      const [slot] = await manager.query<TourSlotRow[]>(
        'SELECT * FROM tour_slots WHERE id = $1 FOR UPDATE',
        [stub.slotId],
      );
      const [booking] = await manager.query<TourBookingRow[]>(
        'SELECT * FROM tour_bookings WHERE code = $1 FOR UPDATE',
        [code],
      );
      if (!booking || booking.buyerId !== user.id) throw notFound('Không tìm thấy vé tham quan.');
      if (booking.version !== dto.version) {
        throw conflict('Vé tham quan vừa thay đổi.', 'VERSION_CONFLICT', booking);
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
      await manager.query(
        'UPDATE tour_slots SET "bookedGuests" = "bookedGuests" - $2, version = version + 1 WHERE id = $1',
        [booking.slotId, booking.guests],
      );
      await manager.query('UPDATE tour_bookings SET "cancelReason" = $2 WHERE id = $1', [
        booking.id,
        dto.reason ?? 'Khách chủ động hủy lịch tham quan',
      ]);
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
      const [stub] = await manager.query<{ slotId: string; artisanId: string }[]>(
        'SELECT "slotId","artisanId" FROM tour_bookings WHERE code = $1',
        [code],
      );
      if (!stub || stub.artisanId !== profile.id) {
        throw notFound('Không tìm thấy vé tham quan thuộc nhà vườn.');
      }
      const [slot] = await manager.query<TourSlotRow[]>(
        'SELECT * FROM tour_slots WHERE id = $1 FOR UPDATE',
        [stub.slotId],
      );
      const [booking] = await manager.query<TourBookingRow[]>(
        'SELECT * FROM tour_bookings WHERE code = $1 FOR UPDATE',
        [code],
      );
      if (!booking) throw notFound('Không tìm thấy vé tham quan.');
      if (booking.status === 'checked_in' || booking.status === 'completed') {
        throw conflict('Vé tham quan này đã được check-in trước đó.', 'ALREADY_CHECKED_IN', {
          status: booking.status,
          checkedInAt: booking.checkedInAt,
        });
      }
      if (booking.status !== 'confirmed') {
        throw conflict(
          'Chỉ vé đã xác nhận thanh toán mới được check-in.',
          'BOOKING_NOT_CONFIRMED',
          {
            status: booking.status,
          },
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
        throw conflict('Chỉ được check-in trong khung giờ tham quan.', 'OUTSIDE_VISIT_WINDOW');
      if (dto.proof !== this.gateProof(booking.id)) throw forbidden('Mã vào vườn không đúng.');
      await manager.query(
        'UPDATE tour_bookings SET "checkedInAt" = $2, "checkedInById" = $3 WHERE id = $1',
        [booking.id, now, user.id],
      );
      await this.settlement.transition(manager, booking, 'checked_in', user.id);
    });
    return this.detail(user, code);
  }

  async sweep() {
    const now = this.clock.now();
    // Mỗi vé một giao dịch; vé lỗi được ghi lại, các vé còn lại vẫn được xử lý.
    const failures: unknown[] = [];
    const settle = async (task: (manager: EntityManager) => Promise<void>) => {
      try {
        await this.database.transaction(task);
      } catch (error) {
        failures.push(error);
      }
    };
    const unpaid = await this.database.query<{ id: string; slotId: string }[]>(
      `SELECT id, "slotId" FROM tour_bookings
       WHERE status = 'pending_payment' AND "paymentExpiresAt" <= $1
       ORDER BY "paymentExpiresAt", id LIMIT 100`,
      [now],
    );
    for (const item of unpaid) {
      await settle(async (manager) => {
        await manager.query('SELECT id FROM tour_slots WHERE id = $1 FOR UPDATE', [item.slotId]);
        const [booking] = await manager.query<TourBookingRow[]>(
          'SELECT * FROM tour_bookings WHERE id = $1 FOR UPDATE',
          [item.id],
        );
        if (!booking || booking.status !== 'pending_payment' || booking.paymentExpiresAt > now) {
          return;
        }
        await manager.query(
          'UPDATE tour_slots SET "bookedGuests" = "bookedGuests" - $2, version = version + 1 WHERE id = $1',
          [booking.slotId, booking.guests],
        );
        await this.settlement.transition(
          manager,
          booking,
          'cancelled',
          null,
          'Hết hạn 15 phút giữ chỗ thanh toán.',
        );
      });
    }

    const candidates = await this.database.query<
      { id: string; slotId: string; visitDate: string | Date; endTime: string }[]
    >(
      `SELECT b.id, b."slotId", s."visitDate", s."endTime"
       FROM tour_bookings b
       JOIN tour_slots s ON s.id = b."slotId"
       WHERE b.status IN ('confirmed', 'checked_in') AND s."visitDate" <= $1::date
       ORDER BY s."visitDate", s."endTime", b.id LIMIT 100`,
      [vnDate(now)],
    );
    for (const candidate of candidates) {
      if (!hasSlotEnded(candidate.visitDate, candidate.endTime, now)) continue;
      await settle(async (manager) => {
        await manager.query('SELECT id FROM tour_slots WHERE id = $1 FOR UPDATE', [
          candidate.slotId,
        ]);
        const [booking] = await manager.query<TourBookingRow[]>(
          'SELECT * FROM tour_bookings WHERE id = $1 FOR UPDATE',
          [candidate.id],
        );
        if (!booking) return;
        if (booking.status === 'checked_in') {
          await this.settlement.complete(manager, booking, null);
        } else if (booking.status === 'confirmed') {
          await this.settlement.settleNoShow(manager, booking);
        }
      });
    }
    if (failures.length) {
      throw new AggregateError(failures, `Không xử lý được ${failures.length} vé tham quan.`);
    }
  }
}
