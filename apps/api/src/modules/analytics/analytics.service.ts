import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { notFound } from '../../common/http.js';
import type { Role } from '../auth/account.entity.js';
import { FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import {
  ANALYTICS_PERIODS,
  type AnalyticsPeriod,
  type ChannelRevenueBreakdown,
  makeChannelBreakdown,
  medianNumber,
  parseAnalyticsPeriod,
  periodWindow,
  ratioBps,
  reconcileRevenue,
} from './analytics-rules.js';
import { buildCsv } from './csv.js';

interface LedgerAggregateRow {
  channel: 'wholesale' | 'retail' | 'tourism';
  releasedVnd: string;
  commissionVnd: string;
}

interface DailyLedgerRow {
  day: string;
  releasedVnd: string;
  commissionVnd: string;
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly clock: Clock,
  ) {}

  async farmAnalytics(accountId: string, rawPeriod?: string) {
    const period = parseAnalyticsPeriod(rawPeriod);
    const window = periodWindow(period, this.clock.now());
    const [farm] = (await this.db.query(
      `SELECT id, name, slug FROM artisan_profiles WHERE "accountId" = $1`,
      [accountId],
    )) as { id: string; name: string; slug: string }[];
    if (!farm) {
      throw notFound('Không tìm thấy hồ sơ nhà vườn.', 'FARM_NOT_FOUND');
    }

    const ledgerRows = (await this.db.query(
      `SELECT CASE
                WHEN l."allocationId" IS NOT NULL THEN 'wholesale'
                WHEN l."retailOrderId" IS NOT NULL THEN 'retail'
                ELSE 'tourism'
              END AS channel,
              COALESCE(SUM(CASE WHEN l."entryType" = 'release_farm' THEN l."amountVnd" ELSE 0 END), 0)::text AS "releasedVnd",
              COALESCE(SUM(CASE WHEN l."entryType" = 'commission' THEN l."amountVnd" ELSE 0 END), 0)::text AS "commissionVnd"
       FROM escrow_ledger l
       LEFT JOIN allocations a ON a.id = l."allocationId"
       LEFT JOIN retail_orders ro ON ro.id = l."retailOrderId"
       LEFT JOIN tour_bookings tb ON tb.id = l."tourBookingId"
       WHERE l."createdAt" >= $1 AND l."createdAt" <= $2
         AND (a."artisanId" = $3 OR ro."artisanId" = $3 OR tb."artisanId" = $3)
       GROUP BY 1`,
      [window.from, window.to, farm.id],
    )) as LedgerAggregateRow[];

    const byChannel = new Map<'wholesale' | 'retail' | 'tourism', ChannelRevenueBreakdown>();
    for (const ch of ['wholesale', 'retail', 'tourism'] as const) {
      byChannel.set(ch, makeChannelBreakdown(0n, 0n));
    }
    for (const row of ledgerRows) {
      byChannel.set(
        row.channel,
        makeChannelBreakdown(BigInt(row.releasedVnd || '0'), BigInt(row.commissionVnd || '0')),
      );
    }
    const wholesale = byChannel.get('wholesale')!;
    const retail = byChannel.get('retail')!;
    const tourism = byChannel.get('tourism')!;
    const total = reconcileRevenue([wholesale, retail, tourism]);

    const [
      [wallet],
      [payoutPeriod],
      [lifetimeLedger],
      [bidStats],
      responseRows,
      [deliveryStats],
      [metrics],
      dailyRows,
      topProducts,
      lowStockBatches,
    ] = await Promise.all([
      this.db.query(
        `SELECT "pendingEscrowVnd"::text AS "pendingEscrowVnd",
                  "availableBalanceVnd"::text AS "availableBalanceVnd",
                  "totalWithdrawnVnd"::text AS "totalWithdrawnVnd"
           FROM farm_wallets WHERE "artisanId" = $1`,
        [farm.id],
      ) as Promise<
        { pendingEscrowVnd: string; availableBalanceVnd: string; totalWithdrawnVnd: string }[]
      >,
      this.db.query(
        `SELECT COALESCE(SUM(p."amountVnd") FILTER (WHERE pe.status = 'paid' AND pe."paidAt" >= $2 AND pe."paidAt" <= $3), 0)::text AS "paidVnd",
                COALESCE(SUM(p."amountVnd") FILTER (
                  WHERE NOT EXISTS (
                    SELECT 1 FROM payout_events done
                    WHERE done."payoutId" = p.id AND done.status IN ('paid', 'rejected')
                  )
                ), 0)::text AS "pendingPayoutVnd"
           FROM payouts p
           LEFT JOIN payout_events pe ON pe."payoutId" = p.id AND pe.status = 'paid'
           WHERE p."artisanId" = $1`,
        [farm.id, window.from, window.to],
      ) as Promise<{ paidVnd: string; pendingPayoutVnd: string }[]>,
      this.db.query(
        `SELECT COALESCE(SUM(CASE WHEN l."entryType" = 'release_farm' THEN l."amountVnd" ELSE 0 END), 0)::text AS "releasedVnd",
                  COALESCE(SUM(CASE WHEN l."entryType" = 'commission' THEN l."amountVnd" ELSE 0 END), 0)::text AS "commissionVnd"
           FROM escrow_ledger l
           LEFT JOIN allocations a ON a.id = l."allocationId"
           LEFT JOIN retail_orders ro ON ro.id = l."retailOrderId"
           LEFT JOIN tour_bookings tb ON tb.id = l."tourBookingId"
           WHERE a."artisanId" = $1 OR ro."artisanId" = $1 OR tb."artisanId" = $1`,
        [farm.id],
      ) as Promise<{ releasedVnd: string; commissionVnd: string }[]>,
      this.db.query(
        `SELECT COUNT(*) FILTER (WHERE status <> 'withdrawn')::int AS submitted,
                  COUNT(*) FILTER (WHERE status = 'chosen')::int AS chosen
           FROM bids
           WHERE "artisanId" = $1 AND "submittedAt" >= $2 AND "submittedAt" <= $3`,
        [farm.id, window.from, window.to],
      ) as Promise<{ submitted: number; chosen: number }[]>,
      this.db.query(
        `SELECT EXTRACT(EPOCH FROM (b."submittedAt" - qr."sentAt")) / 60.0 AS minutes
           FROM bids b
           JOIN quotation_requests qr ON qr.id = b."requestId"
           WHERE b."artisanId" = $1
             AND b."submittedAt" >= $2 AND b."submittedAt" <= $3
             AND qr."sentAt" IS NOT NULL
             AND b."submittedAt" >= qr."sentAt"`,
        [farm.id, window.from, window.to],
      ) as Promise<{ minutes: number }[]>,
      this.db.query(
        `SELECT COUNT(*)::int AS delivered,
                  COUNT(*) FILTER (
                    WHERE COALESCE("deliveredOn"::date, ("deliveredAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) <= "committedOn"
                  )::int AS "onTime"
           FROM allocations
           WHERE "artisanId" = $1
             AND status IN ('delivered', 'confirmed')
             AND COALESCE("deliveredAt", "updatedAt") >= $2
             AND COALESCE("deliveredAt", "updatedAt") <= $3`,
        [farm.id, window.from, window.to],
      ) as Promise<{ delivered: number; onTime: number }[]>,
      this.db.query(
        `SELECT COALESCE("averageRating", 0)::float AS "ratingAverage",
                  COALESCE("reviewCount", 0)::int AS "ratingCount",
                  COALESCE("completedOrdersCount", 0)::int AS "completedOrdersCount"
           FROM farm_metrics WHERE "artisanId" = $1`,
        [farm.id],
      ) as Promise<{ ratingAverage: number; ratingCount: number; completedOrdersCount: number }[]>,
      this.db.query(
        `SELECT to_char((l."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day,
                  COALESCE(SUM(CASE WHEN l."entryType" = 'release_farm' THEN l."amountVnd" ELSE 0 END), 0)::text AS "releasedVnd",
                  COALESCE(SUM(CASE WHEN l."entryType" = 'commission' THEN l."amountVnd" ELSE 0 END), 0)::text AS "commissionVnd"
           FROM escrow_ledger l
           LEFT JOIN allocations a ON a.id = l."allocationId"
           LEFT JOIN retail_orders ro ON ro.id = l."retailOrderId"
           LEFT JOIN tour_bookings tb ON tb.id = l."tourBookingId"
           WHERE l."createdAt" >= $1 AND l."createdAt" <= $2
             AND l."entryType" IN ('release_farm', 'commission')
             AND (a."artisanId" = $3 OR ro."artisanId" = $3 OR tb."artisanId" = $3)
           GROUP BY 1
           ORDER BY 1 ASC`,
        [window.from, window.to, farm.id],
      ) as Promise<DailyLedgerRow[]>,
      this.db.query(
        `SELECT roi."productId"::text AS "productId",
                  p.name AS "productName",
                  SUM(roi.quantity)::int AS "unitsSold",
                  SUM(roi."lineTotalVnd")::text AS "revenueVnd"
           FROM retail_order_items roi
           JOIN retail_orders ro ON ro.id = roi."retailOrderId"
           JOIN products p ON p.id = roi."productId"
           WHERE ro."artisanId" = $1
             AND ro.status IN ('confirmed', 'preparing', 'in_transit', 'delivered', 'completed')
             AND ro."createdAt" >= $2 AND ro."createdAt" <= $3
           GROUP BY roi."productId", p.name
           ORDER BY SUM(roi."lineTotalVnd") DESC
           LIMIT 8`,
        [farm.id, window.from, window.to],
      ) as Promise<
        { productId: string; productName: string; unitsSold: number; revenueVnd: string }[]
      >,
      this.db.query(
        `SELECT b.id::text AS id,
                  b.code,
                  b.name AS "batchName",
                  p.name AS "productName",
                  COALESCE(NULLIF(b."harvestedQty", 0), b."expectedQty", 0)::int AS "capacityQty",
                  GREATEST(0, COALESCE(NULLIF(b."harvestedQty", 0), b."expectedQty", 0) - b."reservedQty")::int AS "availableQty",
                  COALESCE(b."expectedUnit", p.unit) AS unit
           FROM batches b
           JOIN products p ON p.id = b."productId"
           WHERE b."artisanId" = $1
             AND b.status = 'published'
             AND COALESCE(NULLIF(b."harvestedQty", 0), b."expectedQty", 0) > 0
             AND (
               GREATEST(0, COALESCE(NULLIF(b."harvestedQty", 0), b."expectedQty", 0) - b."reservedQty") <= 50
               OR GREATEST(0, COALESCE(NULLIF(b."harvestedQty", 0), b."expectedQty", 0) - b."reservedQty") * 5
                  <= COALESCE(NULLIF(b."harvestedQty", 0), b."expectedQty", 0)
             )
           ORDER BY "availableQty" ASC
           LIMIT 10`,
        [farm.id],
      ) as Promise<
        {
          id: string;
          code: string;
          batchName: string;
          productName: string;
          capacityQty: number;
          availableQty: number;
          unit: string;
        }[]
      >,
    ]);

    const walletPending = BigInt(wallet?.pendingEscrowVnd ?? '0');
    const walletAvailable = BigInt(wallet?.availableBalanceVnd ?? '0');
    const walletPendingPayouts = BigInt(payoutPeriod?.pendingPayoutVnd ?? '0');
    const walletWithdrawn = BigInt(wallet?.totalWithdrawnVnd ?? '0');
    const lifetimeReleased = BigInt(lifetimeLedger?.releasedVnd ?? '0');
    const walletMatchesLedger =
      walletAvailable + walletPendingPayouts + walletWithdrawn === lifetimeReleased;

    const submittedBids = bidStats?.submitted ?? 0;
    const chosenBids = bidStats?.chosen ?? 0;
    const deliveredCount = deliveryStats?.delivered ?? 0;
    const onTimeCount = deliveryStats?.onTime ?? 0;

    return {
      period,
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      farm,
      channels: {
        wholesale,
        retail,
        tourism,
        total,
      },
      wallet: {
        pendingEscrowVnd: walletPending.toString(),
        availableBalanceVnd: walletAvailable.toString(),
        pendingPayoutVnd: walletPendingPayouts.toString(),
        totalWithdrawnVnd: walletWithdrawn.toString(),
        paidInPeriodVnd: payoutPeriod?.paidVnd ?? '0',
        lifetimeReleasedVnd: lifetimeReleased.toString(),
        walletMatchesLedger,
      },
      operations: {
        bidsSubmitted: submittedBids,
        bidsChosen: chosenBids,
        winRateBps: ratioBps(chosenBids, submittedBids),
        medianResponseMinutes: medianNumber(
          responseRows.map((r) => Number(r.minutes)).filter((n) => Number.isFinite(n) && n >= 0),
        ),
        deliveriesCount: deliveredCount,
        onTimeDeliveriesCount: onTimeCount,
        onTimeRateBps: ratioBps(onTimeCount, deliveredCount),
        ratingAverage: Number((metrics?.ratingAverage ?? 0).toFixed(2)),
        ratingCount: metrics?.ratingCount ?? 0,
        completedOrdersCount: metrics?.completedOrdersCount ?? 0,
      },
      dailySeries: dailyRows.map((d) => ({
        day: d.day,
        ...makeChannelBreakdown(BigInt(d.releasedVnd || '0'), BigInt(d.commissionVnd || '0')),
      })),
      topProducts,
      lowStockBatches,
    };
  }

  async farmAnalyticsCsv(accountId: string, rawPeriod?: string): Promise<string> {
    const report = await this.farmAnalytics(accountId, rawPeriod);
    const headers = [
      'Nhóm chỉ số',
      'Kênh / Mục',
      'Kỳ báo cáo',
      'GMV (VND)',
      'Thực nhận nhà vườn (VND)',
      'Phí sàn (VND)',
      'Ghi chú',
    ];
    const rows: unknown[][] = [
      [
        'Doanh thu theo kênh',
        'Sỉ B2B',
        report.period,
        report.channels.wholesale.gmvVnd,
        report.channels.wholesale.netEarningsVnd,
        report.channels.wholesale.commissionVnd,
        'Đối soát từ escrow_ledger',
      ],
      [
        'Doanh thu theo kênh',
        'Bán lẻ & hộp mẫu',
        report.period,
        report.channels.retail.gmvVnd,
        report.channels.retail.netEarningsVnd,
        report.channels.retail.commissionVnd,
        'Đối soát từ escrow_ledger',
      ],
      [
        'Doanh thu theo kênh',
        'Tham quan vườn',
        report.period,
        report.channels.tourism.gmvVnd,
        report.channels.tourism.netEarningsVnd,
        report.channels.tourism.commissionVnd,
        'Đối soát từ escrow_ledger',
      ],
      [
        'Tổng cộng',
        report.farm.name,
        report.period,
        report.channels.total.gmvVnd,
        report.channels.total.netEarningsVnd,
        report.channels.total.commissionVnd,
        report.wallet.walletMatchesLedger ? 'Khớp ví 1:1' : 'Cần kiểm tra',
      ],
      [
        'Số dư ví hiện tại',
        'Chờ giải ngân / Khả dụng / Đã rút',
        report.period,
        report.wallet.pendingEscrowVnd,
        report.wallet.availableBalanceVnd,
        report.wallet.totalWithdrawnVnd,
        'Ký quỹ chờ / Khả dụng / Đã rút',
      ],
    ];
    for (const prod of report.topProducts) {
      rows.push([
        'Sản phẩm bán chạy',
        prod.productName,
        report.period,
        prod.revenueVnd,
        '',
        '',
        `Số lượng: ${prod.unitsSold}`,
      ]);
    }
    return buildCsv(headers, rows);
  }

  async adminAnalytics(role: Role, rawPeriod?: string) {
    const period = parseAnalyticsPeriod(rawPeriod);
    const now = this.clock.now();
    const window = periodWindow(period, now);
    const includeFinance = hasRole(role, FINANCE_ROLES);

    const [[counts], [disputeStats], [rfqStats], [slaStats], [kycStats], categoryBreakdown] =
      await Promise.all([
        this.db.query(
          `SELECT
            (SELECT COUNT(*)::int FROM accounts a JOIN artisan_profiles ap ON ap."accountId" = a.id WHERE a.role = 'artisan' AND a.status = 'active') AS "activeFarms",
            (SELECT COUNT(*)::int FROM accounts WHERE role = 'buyer' AND status = 'active') AS "activeBuyers",
            (SELECT COUNT(*)::int FROM orders WHERE "createdAt" >= $1 AND "createdAt" <= $2) AS "wholesaleOrders",
            (SELECT COUNT(*)::int FROM retail_orders WHERE "createdAt" >= $1 AND "createdAt" <= $2) AS "retailOrders",
            (SELECT COUNT(*)::int FROM tour_bookings WHERE "createdAt" >= $1 AND "createdAt" <= $2) AS "tourBookings"`,
          [window.from, window.to],
        ) as Promise<
          {
            activeFarms: number;
            activeBuyers: number;
            wholesaleOrders: number;
            retailOrders: number;
            tourBookings: number;
          }[]
        >,
        this.db.query(
          `SELECT
            COUNT(*) FILTER (WHERE "createdAt" >= $1 AND "createdAt" <= $2)::int AS opened,
            COUNT(*) FILTER (WHERE status IN ('resolved','closed') AND "createdAt" >= $1 AND "createdAt" <= $2)::int AS resolved
           FROM disputes`,
          [window.from, window.to],
        ) as Promise<{ opened: number; resolved: number }[]>,
        this.db.query(
          `SELECT
            COUNT(*)::int AS sent,
            COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM orders o WHERE o."requestId" = qr.id))::int AS converted,
            COUNT(*) FILTER (WHERE qr.status = 'unfulfilled')::int AS unfulfilled
           FROM quotation_requests qr
           WHERE qr."sentAt" IS NOT NULL
             AND qr."sentAt" >= $1 AND qr."sentAt" <= $2`,
          [window.from, window.to],
        ) as Promise<{ sent: number; converted: number; unfulfilled: number }[]>,
        this.db.query(
          `SELECT
            (SELECT COUNT(*)::int
             FROM allocations
             WHERE status IN ('pending', 'in_production', 'packed', 'in_transit')
               AND "committedOn" < $1::date) AS "lateAllocations",
            (SELECT COUNT(*)::int
             FROM disputes
             WHERE status IN ('awaiting_vendor_response', 'under_mediation')
               AND "createdAt" < $2) AS "openDisputesOver24h"`,
          [vnDate(now), new Date(now.getTime() - 24 * 60 * 60 * 1000)],
        ) as Promise<{ lateAllocations: number; openDisputesOver24h: number }[]>,
        this.db.query(
          `SELECT
            COUNT(*) FILTER (WHERE a.status = 'pending')::int AS pending,
            COUNT(*) FILTER (WHERE a.status = 'active')::int AS active,
            COUNT(*) FILTER (WHERE a.status = 'rejected')::int AS rejected,
            COUNT(*) FILTER (WHERE a.status = 'suspended')::int AS suspended
           FROM accounts a
           JOIN artisan_profiles ap ON ap."accountId" = a.id
           WHERE a.role = 'artisan'`,
        ) as Promise<{ pending: number; active: number; rejected: number; suspended: number }[]>,
        this.db.query(
          `SELECT fc.name AS "categoryName",
                  COUNT(DISTINCT p.id) FILTER (WHERE p.status = 'visible')::int AS "visibleProducts",
                  COALESCE(SUM(roi."lineTotalVnd") FILTER (WHERE ro.id IS NOT NULL), 0)::text AS "retailGmvVnd"
           FROM flower_categories fc
           LEFT JOIN products p ON p."categoryId" = fc.id
           LEFT JOIN retail_order_items roi ON roi."productId" = p.id
           LEFT JOIN retail_orders ro ON ro.id = roi."retailOrderId"
             AND ro.status IN ('confirmed', 'preparing', 'in_transit', 'delivered', 'completed')
             AND ro."createdAt" >= $1 AND ro."createdAt" <= $2
           GROUP BY fc.id, fc.name, fc.position
           ORDER BY fc.position ASC`,
          [window.from, window.to],
        ) as Promise<{ categoryName: string; visibleProducts: number; retailGmvVnd: string }[]>,
      ]);

    let finance: {
      channels: {
        wholesale: ChannelRevenueBreakdown;
        retail: ChannelRevenueBreakdown;
        tourism: ChannelRevenueBreakdown;
        total: ChannelRevenueBreakdown & { reconciled: boolean };
      };
      escrow: {
        pendingEscrowVnd: string;
        availableBalanceVnd: string;
        totalWithdrawnVnd: string;
        mismatchVnd: string;
      };
      dailySeries: (ChannelRevenueBreakdown & { day: string })[];
      farmLeaderboard: {
        artisanId: string;
        farmName: string;
        slug: string;
        gmvVnd: string;
        netEarningsVnd: string;
        commissionVnd: string;
        ratingAverage: number;
        tourBookingsCount: number;
      }[];
    } | null = null;

    if (includeFinance) {
      const [ledgerRows, [walletTotals], [ledgerActive], dailyRows, leaderboard] =
        await Promise.all([
          this.db.query(
            `SELECT CASE
                    WHEN l."allocationId" IS NOT NULL THEN 'wholesale'
                    WHEN l."retailOrderId" IS NOT NULL THEN 'retail'
                    ELSE 'tourism'
                  END AS channel,
                  COALESCE(SUM(CASE WHEN l."entryType" = 'release_farm' THEN l."amountVnd" ELSE 0 END), 0)::text AS "releasedVnd",
                  COALESCE(SUM(CASE WHEN l."entryType" = 'commission' THEN l."amountVnd" ELSE 0 END), 0)::text AS "commissionVnd"
           FROM escrow_ledger l
           WHERE l."createdAt" >= $1 AND l."createdAt" <= $2
           GROUP BY 1`,
            [window.from, window.to],
          ) as Promise<LedgerAggregateRow[]>,
          this.db.query(
            `SELECT COALESCE(SUM("pendingEscrowVnd"), 0)::text AS "pendingEscrowVnd",
                  COALESCE(SUM("availableBalanceVnd"), 0)::text AS "availableBalanceVnd",
                  COALESCE(SUM("totalWithdrawnVnd"), 0)::text AS "totalWithdrawnVnd"
           FROM farm_wallets`,
          ) as Promise<
            { pendingEscrowVnd: string; availableBalanceVnd: string; totalWithdrawnVnd: string }[]
          >,
          this.db.query(
            `SELECT COALESCE(SUM("balanceAfterVnd"), 0)::text AS "activeHoldTotal"
           FROM (
             SELECT DISTINCT ON (COALESCE("allocationId", "retailOrderId", "tourBookingId"))
                    "balanceAfterVnd"
             FROM escrow_ledger
             ORDER BY COALESCE("allocationId", "retailOrderId", "tourBookingId"), sequence DESC
           ) latest`,
          ) as Promise<{ activeHoldTotal: string }[]>,
          this.db.query(
            `SELECT to_char((l."createdAt" AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD') AS day,
                  COALESCE(SUM(CASE WHEN l."entryType" = 'release_farm' THEN l."amountVnd" ELSE 0 END), 0)::text AS "releasedVnd",
                  COALESCE(SUM(CASE WHEN l."entryType" = 'commission' THEN l."amountVnd" ELSE 0 END), 0)::text AS "commissionVnd"
           FROM escrow_ledger l
           WHERE l."createdAt" >= $1 AND l."createdAt" <= $2
             AND l."entryType" IN ('release_farm', 'commission')
           GROUP BY 1
           ORDER BY 1 ASC`,
            [window.from, window.to],
          ) as Promise<DailyLedgerRow[]>,
          this.db.query(
            `WITH ledger_by_farm AS (
             SELECT COALESCE(a."artisanId", ro."artisanId", tb."artisanId") AS "artisanId",
                    COALESCE(SUM(CASE WHEN l."entryType" = 'release_farm' THEN l."amountVnd" ELSE 0 END), 0) AS "netEarningsVnd",
                    COALESCE(SUM(CASE WHEN l."entryType" = 'commission' THEN l."amountVnd" ELSE 0 END), 0) AS "commissionVnd"
             FROM escrow_ledger l
             LEFT JOIN allocations a ON a.id = l."allocationId"
             LEFT JOIN retail_orders ro ON ro.id = l."retailOrderId"
             LEFT JOIN tour_bookings tb ON tb.id = l."tourBookingId"
             WHERE l."createdAt" >= $1 AND l."createdAt" <= $2
             GROUP BY 1
           ),
           tours_by_farm AS (
             SELECT "artisanId", COUNT(*)::int AS "tourBookingsCount"
             FROM tour_bookings
             WHERE "createdAt" >= $1 AND "createdAt" <= $2
             GROUP BY 1
           )
           SELECT ap.id::text AS "artisanId",
                  ap.name AS "farmName",
                  ap.slug,
                  COALESCE(lf."netEarningsVnd", 0)::text AS "netEarningsVnd",
                  COALESCE(lf."commissionVnd", 0)::text AS "commissionVnd",
                  COALESCE(fm."averageRating", 0)::float AS "ratingAverage",
                  COALESCE(tf."tourBookingsCount", 0)::int AS "tourBookingsCount"
           FROM artisan_profiles ap
           LEFT JOIN farm_metrics fm ON fm."artisanId" = ap.id
           LEFT JOIN ledger_by_farm lf ON lf."artisanId" = ap.id
           LEFT JOIN tours_by_farm tf ON tf."artisanId" = ap.id
           ORDER BY (COALESCE(lf."netEarningsVnd", 0) + COALESCE(lf."commissionVnd", 0)) DESC, ap.name ASC
           LIMIT 15`,
            [window.from, window.to],
          ) as Promise<
            {
              artisanId: string;
              farmName: string;
              slug: string;
              netEarningsVnd: string;
              commissionVnd: string;
              ratingAverage: number;
              tourBookingsCount: number;
            }[]
          >,
        ]);

      const byChannel = new Map<'wholesale' | 'retail' | 'tourism', ChannelRevenueBreakdown>();
      for (const ch of ['wholesale', 'retail', 'tourism'] as const) {
        byChannel.set(ch, makeChannelBreakdown(0n, 0n));
      }
      for (const row of ledgerRows) {
        byChannel.set(
          row.channel,
          makeChannelBreakdown(BigInt(row.releasedVnd || '0'), BigInt(row.commissionVnd || '0')),
        );
      }
      const wholesale = byChannel.get('wholesale')!;
      const retail = byChannel.get('retail')!;
      const tourism = byChannel.get('tourism')!;
      const total = reconcileRevenue([wholesale, retail, tourism]);

      const pending = BigInt(walletTotals?.pendingEscrowVnd ?? '0');
      const activeHold = BigInt(ledgerActive?.activeHoldTotal ?? '0');
      const mismatch = pending >= activeHold ? pending - activeHold : activeHold - pending;

      finance = {
        channels: { wholesale, retail, tourism, total },
        escrow: {
          pendingEscrowVnd: pending.toString(),
          availableBalanceVnd: walletTotals?.availableBalanceVnd ?? '0',
          totalWithdrawnVnd: walletTotals?.totalWithdrawnVnd ?? '0',
          mismatchVnd: mismatch.toString(),
        },
        dailySeries: dailyRows.map((d) => ({
          day: d.day,
          ...makeChannelBreakdown(BigInt(d.releasedVnd || '0'), BigInt(d.commissionVnd || '0')),
        })),
        farmLeaderboard: leaderboard.map((row) => {
          const breakdown = makeChannelBreakdown(
            BigInt(row.netEarningsVnd || '0'),
            BigInt(row.commissionVnd || '0'),
          );
          return {
            artisanId: row.artisanId,
            farmName: row.farmName,
            slug: row.slug,
            ...breakdown,
            ratingAverage: Number((row.ratingAverage ?? 0).toFixed(2)),
            tourBookingsCount: row.tourBookingsCount,
          };
        }),
      };
    }

    return {
      period,
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      financeRestricted: !includeFinance,
      overview: {
        activeFarms: counts?.activeFarms ?? 0,
        activeBuyers: counts?.activeBuyers ?? 0,
        wholesaleOrders: counts?.wholesaleOrders ?? 0,
        retailOrders: counts?.retailOrders ?? 0,
        tourBookings: counts?.tourBookings ?? 0,
        disputesOpened: disputeStats?.opened ?? 0,
        disputesResolved: disputeStats?.resolved ?? 0,
        disputeResolveRateBps: ratioBps(disputeStats?.resolved ?? 0, disputeStats?.opened ?? 0),
      },
      operations: {
        rfqFunnel: {
          sent: rfqStats?.sent ?? 0,
          converted: rfqStats?.converted ?? 0,
          unfulfilled: rfqStats?.unfulfilled ?? 0,
          conversionRateBps: ratioBps(rfqStats?.converted ?? 0, rfqStats?.sent ?? 0),
          unfulfilledRateBps: ratioBps(rfqStats?.unfulfilled ?? 0, rfqStats?.sent ?? 0),
        },
        slaAlerts: {
          lateAllocations: slaStats?.lateAllocations ?? 0,
          openDisputesOver24h: slaStats?.openDisputesOver24h ?? 0,
        },
        kycFunnel: {
          pending: kycStats?.pending ?? 0,
          active: kycStats?.active ?? 0,
          rejected: kycStats?.rejected ?? 0,
          suspended: kycStats?.suspended ?? 0,
        },
      },
      categories: categoryBreakdown,
      finance,
    };
  }

  async adminAnalyticsCsv(role: Role, rawPeriod?: string): Promise<string> {
    const report = await this.adminAnalytics(role, rawPeriod);
    const headers = [
      'Hạng mục',
      'Tên / Kênh',
      'Kỳ báo cáo',
      'GMV (VND)',
      'Nhà vườn nhận (VND)',
      'Phí sàn (VND)',
      'Đánh giá / Lịch sử dụng',
    ];
    const rows: unknown[][] = [];
    if (report.finance) {
      for (const [label, ch] of [
        ['Bán sỉ B2B', report.finance.channels.wholesale],
        ['Bán lẻ & hộp mẫu', report.finance.channels.retail],
        ['Tham quan vườn', report.finance.channels.tourism],
        ['Tổng toàn sàn', report.finance.channels.total],
      ] as const) {
        rows.push([
          'Toàn sàn',
          label,
          report.period,
          ch.gmvVnd,
          ch.netEarningsVnd,
          ch.commissionVnd,
          `Chênh lệch escrow: ${report.finance.escrow.mismatchVnd} đ`,
        ]);
      }
      for (const farm of report.finance.farmLeaderboard) {
        rows.push([
          'Xếp hạng nhà vườn',
          farm.farmName,
          report.period,
          farm.gmvVnd,
          farm.netEarningsVnd,
          farm.commissionVnd,
          `Sao TB: ${farm.ratingAverage} · Tour: ${farm.tourBookingsCount}`,
        ]);
      }
    }
    return buildCsv(headers, rows);
  }
}

export { ANALYTICS_PERIODS, type AnalyticsPeriod };
