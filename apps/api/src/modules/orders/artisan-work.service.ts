import { transactionRepository } from '../operations/idempotency.js';

import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';

import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import { Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';

import { Batch } from '../traceability/traceability.entities.js';
import { summarizeBatchMilestones } from '../traceability/milestone-summary.js';

import { TourBooking, TourSlot } from '../tourism/tourism.entities.js';
import { visitPausedNow, visitStatus } from '../village-map/visit-status.js';
import { Bid, Invitation, QuotationRequest } from '../quotations/quotation.entities.js';

import { acceptingBidsWhere } from '../quotations/bid-deadline.js';

import { Allocation, Order } from './order.entities.js';

import { ReallocationsService } from './reallocations.service.js';

import { isLate } from './plan-rules.js';

/** "Việc cần làm" của nhà vườn cho trang tổng quan: yêu cầu chờ chào giá, phần việc, lô nháp, lịch tham quan hôm nay. Chỉ đọc. */
/** Số mục tối đa mỗi nhóm trong "Việc cần làm" của nhà vườn. */
const WORK_LIMIT = 5;

@Injectable()
export class ArtisanWorkService {
  constructor(
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Allocation) private readonly allocations: Repository<Allocation>,
    @InjectRepository(ArtisanProfile)
    private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly media: MediaService,
    private readonly reallocations: ReallocationsService,
    private readonly clock: Clock,
  ) {}

  async artisanWork(user: AuthUser) {
    const manager = transactionRepository(this.profiles).manager;
    const { profile, isOwner } = await resolveFarmProfile(manager, user);
    const now = this.clock.now();
    const today = vnDate(now);
    const [awaiting, parts, drafts, activeBatchRows, avatarMap, gardenMap, tourCount] =
      await Promise.all([
        transactionRepository(this.requests)
          .createQueryBuilder('r')
          .innerJoin(
            Invitation,
            'i',
            'i.requestId = r.id AND i.artisanId = :aid AND i.declinedAt IS NULL',
            { aid: profile.id },
          )
          .where("r.status IN ('sent', 'bidding')")
          .andWhere(acceptingBidsWhere('r', 'now'), { now })
          .andWhere((sub) => {
            const live = sub
              .subQuery()
              .select('1')
              .from(Bid, 'b')
              .where('b.requestId = r.id')
              .andWhere('b.artisanId = :aid')
              .andWhere("b.status = 'submitted'")
              .getQuery();
            return `NOT EXISTS ${live}`;
          })
          .orderBy('r.bidDeadline', 'ASC')
          .take(WORK_LIMIT)
          .getManyAndCount(),
        transactionRepository(this.allocations)
          .createQueryBuilder('a')
          .where('a.artisanId = :aid', { aid: profile.id })
          .andWhere("a.status IN ('pending', 'in_production')")
          .orderBy('a.committedOn', 'ASC')
          .addOrderBy('a.createdAt', 'ASC')
          .take(WORK_LIMIT)
          .getManyAndCount(),
        transactionRepository(this.batches).findAndCount({
          where: { artisanId: profile.id, status: 'draft' },
          order: { createdAt: 'DESC' },
          take: WORK_LIMIT,
        }),
        transactionRepository(this.batches).find({
          where: { artisanId: profile.id, status: In(['published', 'draft']) },
          order: { status: 'DESC', contentUpdatedAt: 'DESC', createdAt: 'DESC' },
          take: WORK_LIMIT,
        }),
        this.media.forOwners('artisan-avatar', [profile.id]),
        this.media.forOwners('artisan-garden', [profile.id]),
        manager
          .getRepository(TourBooking)
          .createQueryBuilder('b')
          .innerJoin(TourSlot, 's', 's.id = b.slotId')
          .where('b.artisanId = :aid', { aid: profile.id })
          .andWhere("b.status IN ('confirmed', 'checked_in')")
          .andWhere('s.visitDate = :today', { today })
          .getCount(),
      ]);
    const pendingReallocations = await this.reallocations.pendingForArtisan(user, WORK_LIMIT);
    const batchIds = activeBatchRows.map((b) => b.id);
    const productIds = [
      ...new Set([
        ...drafts[0].map((b) => b.productId),
        ...activeBatchRows.map((b) => b.productId),
      ]),
    ];
    const [orders, productRows, milestoneMeta] = await Promise.all([
      transactionRepository(this.orders).findBy({ id: In(parts[0].map((a) => a.orderId)) }),
      productIds.length > 0
        ? transactionRepository(this.products).findBy({ id: In(productIds) })
        : Promise.resolve([]),
      batchIds.length > 0 ? summarizeBatchMilestones(manager, batchIds) : Promise.resolve([]),
    ]);
    const latestMilestoneIds = milestoneMeta
      .map((row) => row.latestId)
      .filter((id): id is string => Boolean(id));
    const [requests, milestonePhotos] = await Promise.all([
      transactionRepository(this.requests).findBy({
        id: In(orders.map((o) => o.requestId)),
      }),
      latestMilestoneIds.length > 0
        ? this.media.forOwners('milestone', latestMilestoneIds)
        : Promise.resolve(new Map()),
    ]);
    const metaByBatch = new Map(milestoneMeta.map((row) => [row.batchId, row]));
    return {
      today,
      farm: {
        id: profile.id,
        slug: profile.slug,
        name: profile.name,
        publicReady: profile.publicReady,
        avatar: (avatarMap.get(profile.id) ?? [])[0] ?? null,
        coverPhoto: (gardenMap.get(profile.id) ?? [])[0] ?? null,
        visitStatus: visitStatus(profile, now),
        canToggleVisit: isOwner,
        visitSettings: isOwner
          ? {
              enabled: profile.visitEnabled,
              schedule: profile.visitSchedule ?? Array.from({ length: 7 }, () => null),
              activities: profile.visitActivities ?? [],
              fee: profile.visitFee,
              notes: profile.visitNotes,
              paused: visitPausedNow(profile, now),
              pausedReason: profile.visitPausedReason,
              reopenOn: profile.visitReopenOn,
            }
          : null,
      },
      todayToursCount: tourCount,
      activeBatches: activeBatchRows.map((b) => {
        const meta = metaByBatch.get(b.id);
        return {
          id: b.id,
          code: b.code,
          name: b.name,
          productName: productRows.find((p) => p.id === b.productId)?.name ?? '',
          status: b.status as 'draft' | 'published',
          startDate: b.startDate,
          expectedHarvestOn: b.expectedHarvestOn ?? null,
          milestoneCount: Number(meta?.count ?? 0),
          latestStage: meta?.latestStage ?? null,
          latestMilestoneOn: meta?.latestMilestoneOn ?? null,
          latestPhoto: meta?.latestId ? (milestonePhotos.get(meta.latestId)?.[0] ?? null) : null,
        };
      }),
      awaitingBid: {
        total: awaiting[1],
        items: awaiting[0].map((r) => ({
          id: r.id,
          code: r.code,
          title: r.title,
          quantity: r.quantity,
          unit: r.unit,
          neededOn: r.neededOn,
          bidDeadline: r.bidDeadline?.toISOString() ?? null,
        })),
      },
      allocations: {
        total: parts[1],
        items: parts[0].map((a) => {
          const order = orders.find((o) => o.id === a.orderId);
          const request = requests.find((r) => r.id === order?.requestId);
          return {
            id: a.id,
            orderId: a.orderId,
            code: request?.code ?? '',
            title: request?.title ?? '',
            status: a.status,
            inspectionEndsAt: a.inspectionEndsAt,
            quantity: a.quantity,
            unit: request?.unit ?? null,
            committedOn: a.committedOn,
            late: isLate(a, today),
          };
        }),
      },
      // QT-PB-18: đề nghị nhận thêm số lượng đang chờ chính nhà vườn này xác nhận.
      reallocations: pendingReallocations,
      draftBatches: {
        total: drafts[1],
        items: drafts[0].map((b) => ({
          id: b.id,
          code: b.code,
          name: b.name,
          productName: productRows.find((p) => p.id === b.productId)?.name ?? '',
          startDate: b.startDate,
        })),
      },
    };
  }
}
