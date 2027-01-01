import { readQueries } from '../../common/queries.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { escapeLike } from '../../common/dto.js';
import { StatusHistory } from '../../common/history.js';
import { forbidden, notFound } from '../../common/http.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import { transactionRepository, writeManager } from '../operations/idempotency.js';
import { Order, SupplyPlan } from '../orders/order.entities.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { listRevisions } from './bid-revision.service.js';
import { Bid, Invitation, QuotationRequest } from './quotation.entities.js';
import { REQUEST_OWNER } from './request-format.js';
import { artisanProfileOf, assertOwner } from './request-guards.js';
import { listTargetFarms } from './request-targets.js';
import { baseView, bidView } from './request-views.js';
import {
  biddingPhase,
  buyerTurnWhere,
  coordinationOrder,
  coordinationWhere,
  nextStep,
} from './request-rules.js';
import { listBidLines, listRfqLines } from './rfq-lines.js';

/**
 * Đọc yêu cầu báo giá cho ba phía: khách mua (danh sách, "đến lượt bạn", chi tiết), BQL (danh sách điều phối, chi
 * tiết) và nhà vườn được mời (danh sách nhận, chi tiết không lộ chào giá của nhà vườn khác, QT-BG-11).
 * Chỉ đọc; mọi thao tác ghi nằm ở `RequestDraftingService`, `RequestLifecycleService`, `BiddingService`.
 */
@Injectable()
export class RequestQueryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(Invitation) private readonly invitations: Repository<Invitation>,
    @InjectRepository(Bid) private readonly bids: Repository<Bid>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(SupplyPlan) private readonly plans: Repository<SupplyPlan>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly media: MediaService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  async listReceived(user: AuthUser, query: { status?: string; page: number }) {
    const profile = await artisanProfileOf(this.profiles, user);
    const qb = transactionRepository(this.requests)
      .createQueryBuilder('r')
      .innerJoin(Invitation, 'i', 'i.requestId = r.id AND i.artisanId = :artisanId', {
        artisanId: profile.id,
      })
      .where("r.status <> 'draft'");
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    const [rows, total] = await qb
      .orderBy('r.sentAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip((query.page - 1) * 20)
      .take(20)
      .getManyAndCount();
    const [bids, invites, cats] = await Promise.all([
      transactionRepository(this.bids).findBy({
        artisanId: profile.id,
        requestId: In(rows.map((r) => r.id)),
      }),
      transactionRepository(this.invitations).findBy({
        artisanId: profile.id,
        requestId: In(rows.map((r) => r.id)),
      }),
      transactionRepository(this.categories).findBy({
        id: In(rows.flatMap((r) => (r.categoryId ? [r.categoryId] : []))),
      }),
    ]);
    const now = this.clock.now();
    return {
      total,
      items: rows.map((r) => ({
        id: r.id,
        code: r.code,
        title: r.title,
        status: r.status,
        phase: biddingPhase(r, now),
        quantity: r.quantity,
        unit: r.unit,
        neededOn: r.neededOn,
        bidDeadline: r.bidDeadline?.toISOString() ?? null,
        category: cats.find((c) => c.id === r.categoryId)?.name ?? '',
        scope: r.scope,
        myBidStatus: bids.find((b) => b.requestId === r.id)?.status ?? null,
        declined: invites.find((i) => i.requestId === r.id)?.declinedAt != null,
      })),
    };
  }

  /** Chi tiết yêu cầu cho nhà vườn được nhận; không lộ chào giá của nhà vườn khác (QT-BG-11). */
  async getReceived(user: AuthUser, id: string) {
    const profile = await artisanProfileOf(this.profiles, user);
    const request = await transactionRepository(this.requests).findOneBy({ id });
    const invitation = request
      ? await transactionRepository(this.invitations).findOneBy({
          requestId: id,
          artisanId: profile.id,
        })
      : null;
    // Không phân biệt "không tồn tại" với "không được nhận" để khỏi lộ nội dung (SRS 7.5, Ngoại lệ).
    if (!request || request.status === 'draft' || !invitation) throw forbidden();
    const now = this.clock.now();
    const [bid, category, images, buyer, order, reference] = await readQueries(
      writeManager(),
      () => transactionRepository(this.bids).findOneBy({ requestId: id, artisanId: profile.id }),
      () =>
        request.categoryId
          ? transactionRepository(this.categories).findOneBy({ id: request.categoryId })
          : null,
      () => this.media.forOwners(REQUEST_OWNER, [id]),
      () => transactionRepository(this.accounts).findOneByOrFail({ id: request.buyerId }),
      () => transactionRepository(this.orders).findOneBy({ requestId: id }),
      () =>
        request.referenceProductId
          ? transactionRepository(this.products).findOneBy({ id: request.referenceProductId })
          : null,
    );
    const manager = writeManager() ?? this.dataSource.manager;
    const [requestLines, bidLines, revisions] = await readQueries(
      manager,
      () => listRfqLines(manager, id),
      () => (bid ? listBidLines(manager, [bid.id]) : []),
      () => (bid ? listRevisions(manager, [bid.id]) : []),
    );
    return {
      ...baseView(request, category?.name ?? '', images.get(id) ?? []),
      lineItems: requestLines,
      phase: biddingPhase(request, now),
      // Chỉ số cành mỗi bó của sản phẩm tham chiếu, để form chào giá gợi ý quy đổi bó ↔ cành (NT-TEC-03-3);
      // không lộ tên hay trạng thái của sản phẩm.
      referenceBundleSize: reference?.bundleSize ?? null,
      contact: {
        name: request.contactName,
        phone: request.contactPhone,
        email: request.contactEmail,
        organization: buyer.organization,
      },
      myBid: bid ? bidView(bid, request, null, bidLines, requestLines, revisions[0]) : null,
      declined: invitation.declinedAt !== null,
      declineReason: invitation.declineReason,
      orderId: order?.id ?? null,
      today: vnDate(now),
    };
  }

  private async listItems(rows: QuotationRequest[]) {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [cats, counts, buyers, awaitingPlans] = await Promise.all([
      transactionRepository(this.categories).findBy({
        id: In(rows.flatMap((r) => (r.categoryId ? [r.categoryId] : []))),
      }),
      transactionRepository(this.bids)
        .createQueryBuilder('b')
        .select('b.requestId', 'requestId')
        .addSelect('COUNT(*)', 'count')
        .where("b.status = 'submitted'")
        .andWhere('b.requestId IN (:...ids)', { ids })
        .groupBy('b.requestId')
        .getRawMany<{ requestId: string; count: string }>(),
      transactionRepository(this.accounts).findBy({ id: In(rows.map((r) => r.buyerId)) }),
      transactionRepository(this.plans).findBy({ requestId: In(ids), status: 'awaiting_buyer' }),
    ]);
    const now = this.clock.now();
    return rows.map((r) => ({
      // Cùng quy tắc với màn hình chi tiết: danh sách khách mua dùng để gắn nhãn "Đến lượt bạn".
      nextStep: nextStep(
        r,
        now,
        awaitingPlans.some((plan) => plan.requestId === r.id),
      ),
      id: r.id,
      code: r.code,
      title: r.title,
      status: r.status,
      phase: biddingPhase(r, now),
      quantity: r.quantity,
      unit: r.unit,
      neededOn: r.neededOn,
      bidDeadline: r.bidDeadline?.toISOString() ?? null,
      scope: r.scope,
      category: cats.find((c) => c.id === r.categoryId)?.name ?? '',
      liveBids: Number(counts.find((c) => c.requestId === r.id)?.count ?? 0),
      coordinationRequestedAt: r.coordinationRequestedAt?.toISOString() ?? null,
      buyerName: buyers.find((b) => b.id === r.buyerId)?.fullName ?? '',
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async listOwn(
    user: AuthUser,
    query: { status?: string; q?: string; turn?: boolean; page: number; pageSize?: number },
  ) {
    const qb = transactionRepository(this.requests)
      .createQueryBuilder('r')
      .where('r.buyerId = :id', { id: user.id });
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    // "Đến lượt bạn": lọc ở CSDL bằng cùng điều kiện với nextStep, nên tổng và phân trang đúng.
    if (query.turn) qb.andWhere(buyerTurnWhere(qb, 'r'));
    if (query.q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('r.title', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    const [rows, total] = await qb
      .orderBy('r.updatedAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip((query.page - 1) * (query.pageSize ?? 20))
      .take(query.pageSize ?? 20)
      .getManyAndCount();
    return { total, items: await this.listItems(rows) };
  }

  async listForAdmin(query: {
    status?: string;
    coordination?: 'bql' | 'buyer';
    q?: string;
    page: number;
    pageSize?: number;
  }) {
    const qb = transactionRepository(this.requests)
      .createQueryBuilder('r')
      .where("r.status <> 'draft'");
    if (query.coordination) {
      // Khách đã nhờ BQL, chưa chấp nhận lựa chọn nào (QT-BG-13); tách việc của BQL với phương án chờ khách.
      qb.andWhere(coordinationWhere(qb, 'r', query.coordination));
    }
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.q) {
      qb.andWhere(
        `(${this.dialect.accentInsensitiveLike('r.title', 'q')} OR ${this.dialect.accentInsensitiveLike('r.code', 'q')})`,
        {
          q: `%${escapeLike(query.q)}%`,
        },
      );
    }
    if (query.coordination) coordinationOrder(qb, 'r');
    else qb.orderBy('r.updatedAt', 'DESC').addOrderBy('r.id', 'DESC');
    const [rows, total] = await qb
      .skip((query.page - 1) * (query.pageSize ?? 20))
      .take(query.pageSize ?? 20)
      .getManyAndCount();
    return { total, items: await this.listItems(rows) };
  }

  private async detail(request: QuotationRequest, mode: 'buyer' | 'admin') {
    const now = this.clock.now();
    const [category, images, bids, invitations, plans, order, history, target, reference] =
      await readQueries(
        writeManager(),
        () =>
          request.categoryId
            ? transactionRepository(this.categories).findOneBy({ id: request.categoryId })
            : null,
        () => this.media.forOwners(REQUEST_OWNER, [request.id]),
        () =>
          transactionRepository(this.bids).find({
            where: { requestId: request.id },
            order: { unitPrice: 'ASC', submittedAt: 'ASC' },
          }),
        () => transactionRepository(this.invitations).findBy({ requestId: request.id }),
        () =>
          transactionRepository(this.plans).find({
            where: { requestId: request.id },
            order: { createdAt: 'DESC' },
          }),
        () => transactionRepository(this.orders).findOneBy({ requestId: request.id }),
        () =>
          (writeManager() ?? this.dataSource.manager).getRepository(StatusHistory).find({
            where: { entityType: 'request', entityId: request.id },
            order: { createdAt: 'ASC' },
          }),
        () =>
          request.targetArtisanId
            ? transactionRepository(this.profiles).findOneBy({ id: request.targetArtisanId })
            : null,
        () =>
          request.referenceProductId
            ? transactionRepository(this.products).findOneBy({ id: request.referenceProductId })
            : null,
      );
    const artisanIds = [
      ...new Set([...bids.map((b) => b.artisanId), ...invitations.map((i) => i.artisanId)]),
    ];
    const cards = await this.cardsFor(artisanIds);
    const awaiting = plans.find((p) => p.status === 'awaiting_buyer');
    const buyer = await transactionRepository(this.accounts).findOneByOrFail({
      id: request.buyerId,
    });
    const manager = writeManager() ?? this.dataSource.manager;
    const bidIds = bids.map((bid) => bid.id);
    // Điểm đánh giá công khai của nhà vườn, để khách so sánh chào giá; chưa có đánh giá thì để trống.
    const ratings = await this.farmMetrics.forArtisans(
      bids.map((bid) => bid.artisanId),
      manager,
    );
    const rating = (artisanId: string) => {
      const metrics = ratings.get(artisanId);
      return metrics?.reviewCount
        ? { average: metrics.averageRating, count: metrics.reviewCount }
        : null;
    };
    const [requestLines, bidLines, revisions] = await readQueries(
      manager,
      () => listRfqLines(manager, request.id),
      () => listBidLines(manager, bidIds),
      () => listRevisions(manager, bidIds),
    );
    return {
      ...baseView(request, category?.name ?? '', images.get(request.id) ?? []),
      lineItems: requestLines,
      phase: biddingPhase(request, now),
      buyer: { name: buyer.fullName, organization: buyer.organization },
      contact: {
        name: request.contactName,
        phone: request.contactPhone,
        email: request.contactEmail,
      },
      target: target ? { slug: target.slug, name: target.name } : null,
      targetFarms: (await listTargetFarms(manager, request.id)).map(({ id, slug, name }) => ({
        id,
        slug,
        name,
      })),
      referenceProduct: reference
        ? {
            slug: reference.slug,
            name: reference.name,
            bundleSize: reference.bundleSize,
            seasonMonths: reference.seasonMonths ?? [],
          }
        : null,
      invitedCount: invitations.length,
      invitedFarms: invitations.flatMap((invite) => {
        const farm = cards.get(invite.artisanId);
        return farm && !invite.declinedAt
          ? [{ id: invite.artisanId, name: farm.name, slug: farm.slug }]
          : [];
      }),
      declined: invitations
        .filter((i) => i.declinedAt)
        .map((i) => ({
          artisan: cards.get(i.artisanId) ?? null,
          reason: i.declineReason,
          at: i.declinedAt!.toISOString(),
        })),
      bids: bids
        .filter((b) => b.status !== 'withdrawn' || mode === 'admin')
        .map((b) => ({
          ...bidView(
            b,
            request,
            cards.get(b.artisanId) ?? null,
            bidLines.filter((line) => line.bidId === b.id),
            requestLines,
            revisions.find((revision) => revision.bidId === b.id),
          ),
          rating: rating(b.artisanId),
        })),
      awaitingPlanId: awaiting?.id ?? null,
      planCount: plans.length,
      orderId: order?.id ?? null,
      nextStep: nextStep(request, now, awaiting !== undefined),
      history: history.map((h) => ({
        from: h.fromStatus,
        to: h.toStatus,
        reason: h.reason,
        at: h.createdAt.toISOString(),
      })),
    };
  }

  private async cardsFor(artisanIds: string[]) {
    const profiles = await transactionRepository(this.profiles).findBy({ id: In(artisanIds) });
    const avatars = await this.media.forOwners('artisan-avatar', artisanIds);
    return new Map(
      profiles.map((p) => [
        p.id,
        { slug: p.slug, name: p.name, avatar: avatars.get(p.id)?.[0] ?? null },
      ]),
    );
  }

  async detailForOwner(user: AuthUser, id: string) {
    const request = await transactionRepository(this.requests).findOneBy({ id });
    if (!request) throw notFound('Không tìm thấy yêu cầu báo giá.');
    // NT-SEC-01-6: khách mua X mở yêu cầu của khách mua Y bị từ chối, không lộ nội dung.
    assertOwner(user, request);
    return this.detail(request, 'buyer');
  }

  async detailForAdmin(id: string) {
    const request = await transactionRepository(this.requests).findOneBy({ id });
    if (!request || request.status === 'draft') throw notFound('Không tìm thấy yêu cầu báo giá.');
    return this.detail(request, 'admin');
  }
}
