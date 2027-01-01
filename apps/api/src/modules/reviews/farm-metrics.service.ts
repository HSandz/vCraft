import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { Allocation } from '../orders/order.entities.js';
import { Bid, QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailOrder, RetailOrderItem } from '../retail/retail.entities.js';
import { TourBooking } from '../tourism/tourism.entities.js';
import { FarmMetrics, Review } from './review.entities.js';
import type { FarmMetricsSummary } from './review-rules.js';

export const EMPTY_FARM_METRICS: FarmMetricsSummary = {
  averageRating: 0,
  reviewCount: 0,
  completedOrdersCount: 0,
  totalUnitsSold: 0,
  onTimeDeliveryRate: null,
  medianResponseMinutes: null,
};

/** Làm tròn nửa lên của `numerator / denominator` bằng số nguyên (khớp `ROUND` của SQL, không dính sai số số thực). */
const roundHalfUp = (numerator: bigint, denominator: bigint) =>
  (2n * numerator + denominator) / (2n * denominator);

/** Trung vị (nội suy tuyến tính như `PERCENTILE_CONT(0.5)`), tính theo phút, làm tròn nguyên; thời gian âm coi là 0. */
function medianMinutes(minutes: number[]): number | null {
  if (minutes.length === 0) return null;
  const sorted = minutes.map((value) => Math.max(0, value)).sort((a, b) => a - b);
  const mid = sorted.length / 2;
  const median =
    sorted.length % 2 === 1 ? sorted[Math.floor(mid)]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  return Math.round(median);
}

@Injectable()
export class FarmMetricsService {
  constructor(
    @InjectRepository(FarmMetrics) private readonly metrics: Repository<FarmMetrics>,
    private readonly clock: Clock,
  ) {}

  async ensureRow(manager: EntityManager, artisanId: string): Promise<void> {
    await manager
      .createQueryBuilder()
      .insert()
      .into(FarmMetrics)
      .values({ artisanId, averageRating: 0, updatedAt: this.clock.now() })
      .orIgnore()
      .execute();
  }

  async recalculateRatings(manager: EntityManager, artisanId: string): Promise<void> {
    await this.ensureRow(manager, artisanId);
    const row = await manager
      .getRepository(Review)
      .createQueryBuilder('r')
      .select('COALESCE(SUM(r.overallRating), 0)', 'sum')
      .addSelect('COUNT(*)', 'count')
      .where('r.artisanId = :artisanId', { artisanId })
      .andWhere("r.status = 'published'")
      .getRawOne<{ sum: string; count: string }>();
    const count = BigInt(row?.count ?? 0);
    const averageRating =
      count === 0n ? 0 : Number(roundHalfUp(BigInt(row!.sum) * 100n, count)) / 100;
    await manager.update(
      FarmMetrics,
      { artisanId },
      { averageRating, reviewCount: Number(count), updatedAt: this.clock.now() },
    );
  }

  async recalculateOperations(manager: EntityManager, artisanId: string): Promise<void> {
    await this.ensureRow(manager, artisanId);
    const allocations = await manager
      .getRepository(Allocation)
      .createQueryBuilder('a')
      .select("COUNT(DISTINCT CASE WHEN a.status = 'confirmed' THEN a.orderId END)", 'orders')
      .addSelect(
        "COALESCE(SUM(CASE WHEN a.status = 'confirmed' THEN COALESCE(a.deliveredQty, a.quantity) ELSE 0 END), 0)",
        'units',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN a.status = 'confirmed' THEN 1 ELSE 0 END), 0)",
        'confirmed',
      )
      .addSelect(
        "COALESCE(SUM(CASE WHEN a.status = 'confirmed' AND a.deliveredOn <= a.committedOn THEN 1 ELSE 0 END), 0)",
        'onTime',
      )
      .where('a.artisanId = :artisanId', { artisanId })
      .getRawOne<{ orders: string; units: string; confirmed: string; onTime: string }>();
    // Hai số về bán lẻ dùng cùng tập đơn, kể cả khi một đơn có nhiều dòng.
    const retail = await manager
      .createQueryBuilder(RetailOrder, 'r')
      .leftJoin(RetailOrderItem, 'i', 'i.retailOrderId = r.id')
      .select('COUNT(DISTINCT r.id)', 'orders')
      .addSelect('COALESCE(SUM(i.quantity), 0)', 'units')
      .where('r.artisanId = :artisanId', { artisanId })
      .andWhere("r.status = 'completed'")
      .getRawOne<{ orders: string; units: string }>();
    const tourCompleted = await manager.countBy(TourBooking, { artisanId, status: 'completed' });
    const confirmed = BigInt(allocations?.confirmed ?? 0);
    const onTimeRate =
      confirmed === 0n
        ? null
        : Number(roundHalfUp(BigInt(allocations!.onTime) * 10_000n, confirmed)) / 100;
    const bids = await manager
      .getRepository(Bid)
      .createQueryBuilder('b')
      .innerJoin(QuotationRequest, 'qr', 'qr.id = b.requestId')
      .select('b.submittedAt', 'submittedAt')
      .addSelect('qr.sentAt', 'sentAt')
      .where('b.artisanId = :artisanId', { artisanId })
      .andWhere('b.submittedAt IS NOT NULL')
      .andWhere('qr.sentAt IS NOT NULL')
      .getRawMany<{ submittedAt: Date; sentAt: Date }>();
    await manager.update(
      FarmMetrics,
      { artisanId },
      {
        completedOrdersCount:
          Number(allocations?.orders ?? 0) + Number(retail?.orders ?? 0) + tourCompleted,
        totalUnitsSold: Number(allocations?.units ?? 0) + Number(retail?.units ?? 0),
        onTimeDeliveryRate: onTimeRate,
        medianResponseMinutes: medianMinutes(
          bids.map(
            (bid) =>
              (new Date(bid.submittedAt).getTime() - new Date(bid.sentAt).getTime()) / 60_000,
          ),
        ),
        updatedAt: this.clock.now(),
      },
    );
  }

  async recalculateAll(manager: EntityManager, artisanId: string): Promise<void> {
    await this.recalculateRatings(manager, artisanId);
    await this.recalculateOperations(manager, artisanId);
  }

  async forArtisans(
    artisanIds: string[],
    manager?: EntityManager,
  ): Promise<Map<string, FarmMetricsSummary>> {
    const unique = [...new Set(artisanIds)];
    const map = new Map<string, FarmMetricsSummary>();
    if (unique.length === 0) return map;
    const repo = manager ? manager.getRepository(FarmMetrics) : this.metrics;
    const rows = await repo.findBy({ artisanId: In(unique) });
    for (const row of rows) {
      map.set(row.artisanId, {
        averageRating: row.averageRating,
        reviewCount: row.reviewCount,
        completedOrdersCount: row.completedOrdersCount,
        totalUnitsSold: row.totalUnitsSold,
        onTimeDeliveryRate: row.onTimeDeliveryRate,
        medianResponseMinutes: row.medianResponseMinutes,
      });
    }
    return map;
  }
}
