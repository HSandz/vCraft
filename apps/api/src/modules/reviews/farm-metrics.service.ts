import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { FarmMetrics } from './review.entities.js';
import type { FarmMetricsSummary } from './review-rules.js';

export const EMPTY_FARM_METRICS: FarmMetricsSummary = {
  averageRating: 0,
  reviewCount: 0,
  completedOrdersCount: 0,
  totalUnitsSold: 0,
  onTimeDeliveryRate: null,
  medianResponseMinutes: null,
};

@Injectable()
export class FarmMetricsService {
  constructor(
    @InjectRepository(FarmMetrics) private readonly metrics: Repository<FarmMetrics>,
    private readonly clock: Clock,
  ) {}

  async ensureRow(manager: EntityManager, artisanId: string): Promise<void> {
    await manager.query(
      `INSERT INTO farm_metrics ("artisanId", "updatedAt") VALUES ($1, $2) ON CONFLICT ("artisanId") DO NOTHING`,
      [artisanId, this.clock.now()],
    );
  }

  async recalculateRatings(manager: EntityManager, artisanId: string): Promise<void> {
    await this.ensureRow(manager, artisanId);
    const [row] = await manager.query<[{ avg: string | null; count: string }]>(
      `
      SELECT
        COALESCE(ROUND(AVG("overallRating")::numeric, 2), 0)::text AS avg,
        COUNT(*)::text AS count
      FROM reviews
      WHERE "artisanId" = $1 AND status = 'published'
      `,
      [artisanId],
    );
    await manager.query(
      `
      UPDATE farm_metrics
      SET "averageRating" = $2, "reviewCount" = $3, "updatedAt" = $4
      WHERE "artisanId" = $1
      `,
      [artisanId, row?.avg ?? '0', Number(row?.count ?? 0), this.clock.now()],
    );
  }

  async recalculateOperations(manager: EntityManager, artisanId: string): Promise<void> {
    await this.ensureRow(manager, artisanId);
    const [ops] = await manager.query<
      [{ completed_orders: string; units_sold: string; on_time_rate: string | null }]
    >(
      `
      SELECT
        (COUNT(DISTINCT a."orderId") FILTER (WHERE a.status = 'confirmed') +
          (SELECT count(*) FROM retail_orders r WHERE r."artisanId" = $1 AND r.status = 'completed') +
          (SELECT count(*) FROM tour_bookings tb WHERE tb."artisanId" = $1 AND tb.status = 'completed'))::text AS completed_orders,
        (COALESCE(SUM(COALESCE(a."deliveredQty", a.quantity)) FILTER (WHERE a.status = 'confirmed'), 0) +
          (SELECT COALESCE(sum(i.quantity),0) FROM retail_order_items i JOIN retail_orders r ON r.id = i."retailOrderId"
           WHERE r."artisanId" = $1 AND r.status = 'completed'))::text AS units_sold,
        CASE
          WHEN COUNT(*) FILTER (WHERE a.status = 'confirmed') > 0 THEN
            ROUND(
              100.0 * COUNT(*) FILTER (WHERE a.status = 'confirmed' AND a."deliveredOn" <= a."committedOn")
              / COUNT(*) FILTER (WHERE a.status = 'confirmed'),
              2
            )::text
          ELSE NULL
        END AS on_time_rate
      FROM allocations a
      WHERE a."artisanId" = $1
      `,
      [artisanId],
    );
    const [resp] = await manager.query<[{ median_minutes: number | null }]>(
      `
      SELECT
        ROUND(
          PERCENTILE_CONT(0.5) WITHIN GROUP (
            ORDER BY GREATEST(0, EXTRACT(EPOCH FROM (b."submittedAt" - qr."sentAt")) / 60.0)
          )
        )::int AS median_minutes
      FROM bids b
      INNER JOIN quotation_requests qr ON qr.id = b."requestId"
      WHERE b."artisanId" = $1 AND b."submittedAt" IS NOT NULL AND qr."sentAt" IS NOT NULL
      `,
      [artisanId],
    );
    await manager.query(
      `
      UPDATE farm_metrics
      SET
        "completedOrdersCount" = $2,
        "totalUnitsSold" = $3,
        "onTimeDeliveryRate" = $4,
        "medianResponseMinutes" = $5,
        "updatedAt" = $6
      WHERE "artisanId" = $1
      `,
      [
        artisanId,
        Number(ops?.completed_orders ?? 0),
        ops?.units_sold ?? '0',
        ops?.on_time_rate ?? null,
        resp?.median_minutes ?? null,
        this.clock.now(),
      ],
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
