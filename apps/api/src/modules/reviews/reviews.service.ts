import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import type { RetailOrderRow } from '../retail/retail-settlement.service.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { activeFarmSql, assertNotOwnFarm, resolveFarmProfile } from '../artisans/farm-access.js';
import { MediaFile } from '../media/media.entity.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { writeManager } from '../operations/idempotency.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { EMPTY_FARM_METRICS, FarmMetricsService } from './farm-metrics.service.js';
import { Review } from './review.entities.js';
import { deliveryReferenceDate, isWithinReviewWindow } from './review-rules.js';
import type {
  AdminReviewQuery,
  CreateReviewDto,
  FarmReviewQuery,
  ModerateReviewDto,
  PublicReviewQuery,
} from './reviews.dto.js';

export const REVIEW_OWNER = 'review';

const UNIT_LABELS: Record<string, string> = {
  canh: 'cành',
  bo: 'bó',
  chau: 'chậu',
  lang: 'lẵng',
  cay: 'cây',
  hop: 'hộp',
};

@Injectable()
export class ReviewsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Review) private readonly reviews: Repository<Review>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly media: MediaService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly notifications: NotificationsService,
    private readonly history: HistoryService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {
    this.media.register({
      type: REVIEW_OWNER,
      maxImages: 5,
      visibility: 'public',
      assertManage: (user, ownerId) =>
        this.assertManageMedia(this.dataSource.manager, user, ownerId),
      lock: (manager, user, ownerId) => this.assertManageMedia(manager, user, ownerId, true),
    });
  }

  private async assertManageMedia(
    manager: EntityManager,
    user: AuthUser,
    ownerId: string,
    lock = false,
  ): Promise<void> {
    if (user.role !== 'member' || user.status !== 'active') throw forbidden();
    const review = await manager.findOne(Review, {
      where: { id: ownerId },
      ...(lock ? { lock: { mode: 'pessimistic_write' } } : {}),
    });
    if (!review) throw notFound('Không tìm thấy đánh giá.');
    if (
      review.buyerId !== user.id ||
      review.status !== 'published' ||
      (!review.allocationId && !review.retailOrderId && !review.tourBookingId)
    )
      throw forbidden();
    const date = review.allocationId
      ? deliveryReferenceDate(
          await manager.findOneByOrFail(Allocation, { id: review.allocationId }),
        )
      : review.retailOrderId
        ? (
            await manager.query<{ deliveredAt: Date }[]>(
              'SELECT "deliveredAt" FROM retail_orders WHERE id = $1',
              [review.retailOrderId],
            )
          )[0]?.deliveredAt
        : (
            await manager.query<{ completedAt: Date }[]>(
              'SELECT "completedAt" FROM tour_bookings WHERE id = $1',
              [review.tourBookingId],
            )
          )[0]?.completedAt;
    if (!date || !isWithinReviewWindow(date, this.clock.now())) {
      throw conflict('Đã quá thời hạn 14 ngày để thay đổi ảnh đánh giá.', 'REVIEW_WINDOW_EXPIRED');
    }
  }

  private async runTx<T>(fn: (manager: EntityManager) => Promise<T>): Promise<T> {
    const active = writeManager();
    if (active) return fn(active);
    return this.dataSource.transaction(fn);
  }

  private async formatReviews(rows: Review[], includeModeration = false) {
    if (rows.length === 0) return [];
    const [buyers, artisans, photos] = await Promise.all([
      this.accounts.findBy({ id: In([...new Set(rows.map((r) => r.buyerId))]) }),
      this.profiles.findBy({ id: In([...new Set(rows.map((r) => r.artisanId))]) }),
      this.media.forOwners(
        REVIEW_OWNER,
        rows.map((r) => r.id),
      ),
    ]);
    return rows.map((r) => {
      const buyer = buyers.find((b) => b.id === r.buyerId);
      const artisan = artisans.find((a) => a.id === r.artisanId);
      return {
        id: r.id,
        artisanId: r.artisanId,
        artisan: artisan ? { slug: artisan.slug, name: artisan.name } : null,
        buyerName: buyer?.fullName ?? 'Khách mua',
        allocationId: r.allocationId,
        orderId: r.orderId,
        retailOrderId: r.retailOrderId,
        tourBookingId: r.tourBookingId,
        overallRating: r.overallRating,
        freshnessRating: r.freshnessRating,
        packagingRating: r.packagingRating,
        timelinessRating: r.timelinessRating,
        comment: r.comment,
        contextLabel: r.contextLabel,
        vendorReply: r.vendorReply,
        vendorRepliedAt: r.vendorRepliedAt?.toISOString() ?? null,
        status: r.status,
        ...(includeModeration ? { moderationReason: r.moderationReason } : {}),
        photos: photos.get(r.id) ?? [],
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  async create(buyer: AuthUser, dto: CreateReviewDto) {
    if (dto.tourBookingId) {
      if (dto.allocationId || dto.retailOrderId)
        throw conflict('Chỉ chọn một giao dịch để đánh giá.');
      return this.createTour(buyer, dto.tourBookingId, dto);
    }
    if (dto.retailOrderId) {
      if (dto.allocationId) throw conflict('Chỉ chọn một đơn để đánh giá.');
      return this.createRetail(buyer, dto.retailOrderId, dto);
    }
    const saved = await this.runTx(async (manager) => {
      const allocation = await manager
        .getRepository(Allocation)
        .findOne({ where: { id: dto.allocationId }, lock: { mode: 'pessimistic_write' } });
      if (!allocation) {
        throw forbidden(
          'Chỉ đơn hàng đã giao mới được gửi đánh giá.',
          'VERIFIED_PURCHASE_REQUIRED',
        );
      }
      assertNotOwnFarm(
        buyer,
        allocation.artisanId,
        'Bạn không thể đánh giá nhà vườn của chính mình.',
      );
      const order = await manager.getRepository(Order).findOneByOrFail({ id: allocation.orderId });
      const request = await manager
        .getRepository(QuotationRequest)
        .findOneByOrFail({ id: order.requestId });
      if (request.buyerId !== buyer.id || allocation.status !== 'confirmed') {
        throw forbidden(
          'Chỉ khách mua của phần hàng đã giao mới được đánh giá.',
          'VERIFIED_PURCHASE_REQUIRED',
        );
      }
      const refDate = deliveryReferenceDate(allocation);
      if (!isWithinReviewWindow(refDate, this.clock.now())) {
        throw forbidden(
          'Đã quá thời hạn 14 ngày kể từ khi nhận hàng để gửi đánh giá.',
          'REVIEW_WINDOW_EXPIRED',
        );
      }
      const existing = await manager
        .getRepository(Review)
        .findOneBy({ allocationId: allocation.id });
      if (existing) {
        throw conflict('Bạn đã đánh giá phần hàng này rồi.', 'REVIEW_ALREADY_EXISTS', {
          id: existing.id,
        });
      }
      const qty = (allocation.deliveredQty ?? allocation.quantity).toLocaleString('vi-VN');
      const unit = UNIT_LABELS[request.unit ?? ''] ?? request.unit ?? '';
      const contextLabel = `Đơn sỉ ${qty}${unit ? ` ${unit}` : ''} · ${request.title}`.slice(
        0,
        160,
      );
      let created: Review;
      try {
        created = await manager.getRepository(Review).save(
          manager.getRepository(Review).create({
            artisanId: allocation.artisanId,
            buyerId: buyer.id,
            orderId: order.id,
            allocationId: allocation.id,
            overallRating: dto.overallRating,
            freshnessRating: dto.freshnessRating,
            packagingRating: dto.packagingRating,
            timelinessRating: dto.timelinessRating,
            comment: dto.comment ?? null,
            contextLabel,
            status: 'published',
          }),
        );
      } catch (error) {
        if (this.dialect.isUniqueViolation(error)) {
          throw conflict('Bạn đã đánh giá phần hàng này rồi.', 'REVIEW_ALREADY_EXISTS');
        }
        throw error;
      }
      await this.farmMetrics.recalculateRatings(manager, allocation.artisanId);
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneByOrFail({ id: allocation.artisanId });
      await this.notifications.notify(manager, [profile.accountId], {
        type: 'review.created',
        title: `Đánh giá ${dto.overallRating}★ mới từ khách mua`,
        body: contextLabel,
        link: '/quan-ly/danh-gia',
      });
      return created;
    });
    return (await this.formatReviews([saved]))[0]!;
  }

  private async createRetail(buyer: AuthUser, id: string, dto: CreateReviewDto) {
    const saved = await this.runTx(async (manager) => {
      const [order] = await manager.query<RetailOrderRow[]>(
        'SELECT * FROM retail_orders WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (order)
        assertNotOwnFarm(buyer, order.artisanId, 'Bạn không thể đánh giá nhà vườn của chính mình.');
      if (!order || order.buyerId !== buyer.id || order.status !== 'completed')
        throw forbidden(
          'Chỉ khách mua của đơn đã hoàn tất được đánh giá.',
          'VERIFIED_PURCHASE_REQUIRED',
        );
      if (!order.deliveredAt || !isWithinReviewWindow(order.deliveredAt, this.clock.now()))
        throw forbidden('Đã quá thời hạn 14 ngày để gửi đánh giá.', 'REVIEW_WINDOW_EXPIRED');
      const repo = manager.getRepository(Review);
      if (await repo.existsBy({ retailOrderId: id }))
        throw conflict('Bạn đã đánh giá đơn này rồi.', 'REVIEW_ALREADY_EXISTS');
      const contextLabel = order.isSampleOrder ? 'Hộp mẫu' : 'Đơn bán lẻ';
      const review = await repo.save(
        repo.create({
          artisanId: order.artisanId,
          buyerId: buyer.id,
          retailOrderId: id,
          contextLabel,
          overallRating: dto.overallRating,
          freshnessRating: dto.freshnessRating,
          packagingRating: dto.packagingRating,
          timelinessRating: dto.timelinessRating,
          comment: dto.comment ?? null,
          status: 'published',
        }),
      );
      await this.farmMetrics.recalculateRatings(manager, order.artisanId);
      const farm = await manager.findOneByOrFail(ArtisanProfile, { id: order.artisanId });
      await this.notifications.notify(manager, [farm.accountId], {
        type: 'review.created',
        title: `Đánh giá ${dto.overallRating}★ mới từ khách mua`,
        body: contextLabel,
        link: '/quan-ly/danh-gia',
      });
      return review;
    });
    return (await this.formatReviews([saved]))[0]!;
  }

  private async createTour(buyer: AuthUser, id: string, dto: CreateReviewDto) {
    const saved = await this.runTx(async (manager) => {
      const [booking] = await manager.query<
        {
          id: string;
          buyerId: string;
          artisanId: string;
          status: string;
          completedAt: Date | null;
          experienceId: string;
        }[]
      >(
        'SELECT id,"buyerId","artisanId",status,"completedAt","experienceId" FROM tour_bookings WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (booking)
        assertNotOwnFarm(
          buyer,
          booking.artisanId,
          'Bạn không thể đánh giá nhà vườn của chính mình.',
        );
      if (!booking || booking.buyerId !== buyer.id || booking.status !== 'completed') {
        throw forbidden(
          'Chỉ khách đã tham quan hoàn tất mới được gửi đánh giá.',
          'VERIFIED_PURCHASE_REQUIRED',
        );
      }
      if (!booking.completedAt || !isWithinReviewWindow(booking.completedAt, this.clock.now())) {
        throw forbidden('Đã quá thời hạn 14 ngày để gửi đánh giá.', 'REVIEW_WINDOW_EXPIRED');
      }
      const repo = manager.getRepository(Review);
      if (await repo.existsBy({ tourBookingId: id })) {
        throw conflict('Bạn đã đánh giá chuyến tham quan này rồi.', 'REVIEW_ALREADY_EXISTS');
      }
      const [exp] = await manager.query<{ title: string }[]>(
        'SELECT title FROM tour_experiences WHERE id = $1',
        [booking.experienceId],
      );
      const contextLabel = `Tham quan vườn${exp ? ` · ${exp.title}` : ''}`.slice(0, 160);
      const review = await repo.save(
        repo.create({
          artisanId: booking.artisanId,
          buyerId: buyer.id,
          tourBookingId: id,
          contextLabel,
          overallRating: dto.overallRating,
          freshnessRating: dto.freshnessRating,
          packagingRating: dto.packagingRating,
          timelinessRating: dto.timelinessRating,
          comment: dto.comment ?? null,
          status: 'published',
        }),
      );
      await this.farmMetrics.recalculateRatings(manager, booking.artisanId);
      const farm = await manager.findOneByOrFail(ArtisanProfile, { id: booking.artisanId });
      await this.notifications.notify(manager, [farm.accountId], {
        type: 'review.created',
        title: `Đánh giá ${dto.overallRating}★ mới từ khách tham quan`,
        body: contextLabel,
        link: '/quan-ly/danh-gia',
      });
      return review;
    });
    return (await this.formatReviews([saved]))[0]!;
  }

  async listPublicForArtisan(slug: string, query: PublicReviewQuery) {
    const profile = await this.profiles
      .createQueryBuilder('p')
      .innerJoin(Account, 'a', 'a.id = p.accountId')
      .where('p.slug = :slug', { slug })
      .andWhere(activeFarmSql('p', 'a'))
      .andWhere('p.publicReady = :ready', { ready: true })
      .getOne();
    if (!profile) throw notFound('Không tìm thấy nhà vườn.', 'ARTISAN_NOT_FOUND');

    const [metricsMap, distRows] = await Promise.all([
      this.farmMetrics.forArtisans([profile.id]),
      this.reviews.query<{ rating: number; count: string }[]>(
        `
        SELECT "overallRating"::int AS rating, COUNT(*)::text AS count
        FROM reviews
        WHERE "artisanId" = $1 AND status = 'published'
        GROUP BY "overallRating"
        `,
        [profile.id],
      ),
    ]);
    const distribution: Record<string, number> = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
    for (const row of distRows) distribution[String(row.rating)] = Number(row.count);

    const qb = this.reviews
      .createQueryBuilder('r')
      .where('r.artisanId = :artisanId', { artisanId: profile.id })
      .andWhere("r.status = 'published'");
    if (query.rating) qb.andWhere('r.overallRating = :rating', { rating: query.rating });
    if (query.withPhotos === '1') {
      qb.andWhere((sub) => {
        const mediaSub = sub
          .subQuery()
          .select('1')
          .from(MediaFile, 'mf')
          .where("mf.ownerType = 'review'")
          .andWhere('mf.ownerId = r.id')
          .getQuery();
        return `EXISTS ${mediaSub}`;
      });
    }
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const [rows, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    const metrics = metricsMap.get(profile.id) ?? EMPTY_FARM_METRICS;
    return {
      averageRating: metrics.averageRating,
      reviewCount: metrics.reviewCount,
      distribution,
      total,
      page,
      pageSize,
      items: await this.formatReviews(rows),
    };
  }

  async listForFarm(user: AuthUser, query: FarmReviewQuery) {
    const { profile } = await resolveFarmProfile(this.dataSource.manager, user);
    const qb = this.reviews
      .createQueryBuilder('r')
      .where('r.artisanId = :artisanId', { artisanId: profile.id })
      .andWhere("r.status = 'published'");
    if (query.reply === 'unreplied') qb.andWhere('r.vendorReply IS NULL');
    else if (query.reply === 'replied') qb.andWhere('r.vendorReply IS NOT NULL');
    const page = query.page ?? 1;
    const [rows, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip((page - 1) * 20)
      .take(20)
      .getManyAndCount();
    const metricsMap = await this.farmMetrics.forArtisans([profile.id]);
    return {
      metrics: metricsMap.get(profile.id) ?? EMPTY_FARM_METRICS,
      total,
      page,
      items: await this.formatReviews(rows),
    };
  }

  async reply(user: AuthUser, reviewId: string, replyText: string) {
    const { profile, isOwner } = await resolveFarmProfile(this.dataSource.manager, user);
    if (!isOwner) throw forbidden();
    const saved = await this.dataSource.transaction(async (manager) => {
      const review = await manager
        .getRepository(Review)
        .findOne({ where: { id: reviewId }, lock: { mode: 'pessimistic_write' } });
      if (!review) throw notFound('Không tìm thấy đánh giá.');
      if (review.artisanId !== profile.id) throw forbidden();
      if (review.status !== 'published') {
        throw conflict('Đánh giá đã bị ẩn nên không thể phản hồi.', 'REVIEW_HIDDEN');
      }
      if (review.vendorReply !== null) {
        throw conflict('Nhà vườn đã phản hồi đánh giá này rồi.', 'REVIEW_ALREADY_REPLIED');
      }
      review.vendorReply = replyText;
      review.vendorRepliedAt = this.clock.now();
      return manager.getRepository(Review).save(review);
    });
    return (await this.formatReviews([saved]))[0]!;
  }

  async listForAdmin(query: AdminReviewQuery) {
    const qb = this.reviews.createQueryBuilder('r');
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const [rows, total] = await qb
      .orderBy('r.createdAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    return { total, page, pageSize, items: await this.formatReviews(rows, true) };
  }

  async moderate(adminId: string, reviewId: string, dto: ModerateReviewDto) {
    const saved = await this.dataSource.transaction(async (manager) => {
      const review = await manager
        .getRepository(Review)
        .findOne({ where: { id: reviewId }, lock: { mode: 'pessimistic_write' } });
      if (!review) throw notFound('Không tìm thấy đánh giá.');
      const from = review.status;
      if (from === dto.status) {
        throw conflict('Đánh giá đã ở trạng thái này.', 'CONFLICT', { status: review.status });
      }
      review.status = dto.status;
      review.moderationReason = dto.reason;
      review.moderatedById = adminId;
      const updated = await manager.getRepository(Review).save(review);
      await this.history.record(manager, {
        entityType: 'review',
        entityId: review.id,
        from,
        to: dto.status,
        actorId: adminId,
        reason: dto.reason,
      });
      await this.farmMetrics.recalculateRatings(manager, review.artisanId);
      return updated;
    });
    return (await this.formatReviews([saved], true))[0]!;
  }
}
