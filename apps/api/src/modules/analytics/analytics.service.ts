import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Between, In, LessThan, Not, type DataSource } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { notFound } from '../../common/http.js';
import { Account, type Role } from '../auth/account.entity.js';
import { FINANCE_ROLES, hasRole } from '../auth/admin-roles.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Allocation, Order } from '../orders/order.entities.js';
import {
  EscrowLedgerEntry,
  FarmWallet,
  Payout,
  PayoutEvent,
} from '../payments/payments.entities.js';
import { unitName } from '../quotations/request-format.js';
import { Bid, QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailOrder, RetailOrderItem } from '../retail/retail.entities.js';
import { FarmMetrics } from '../reviews/review.entities.js';
import { Batch } from '../traceability/traceability.entities.js';
import { batchCapacity, acceptsNewOrders } from '../traceability/batch-rules.js';
import { TourBooking } from '../tourism/tourism.entities.js';
import {
  ANALYTICS_PERIODS,
  type AnalyticsPeriod,
  type ChannelRevenueBreakdown,
  dailyChannelGmv,
  makeChannelBreakdown,
  medianNumber,
  parseAnalyticsPeriod,
  periodWindow,
  previousWindow,
  ratioBps,
  reconcileRevenue,
  type RevenueChannel,
} from './analytics-rules.js';
import { buildCsv } from './csv.js';

interface LedgerAggregateRow {
  channel: RevenueChannel;
  releasedVnd: string;
  commissionVnd: string;
}

interface DailyLedgerRow {
  day: string;
  releasedVnd: string;
  commissionVnd: string;
}

/** Kênh của bút toán: đơn sỉ (phân bổ), đơn lẻ hoặc tham quan; biểu thức CASE chuẩn SQL, dùng được ở mọi CSDL. */
const CHANNEL_CASE = `CASE WHEN l.allocationId IS NOT NULL THEN 'wholesale' WHEN l.retailOrderId IS NOT NULL THEN 'retail' ELSE 'tourism' END`;
const RELEASED_SUM = `COALESCE(SUM(CASE WHEN l.entryType = 'release_farm' THEN l.amountVnd ELSE 0 END), 0)`;
/** Tiền mặt vườn đã thu của đơn COD, trừ vào ví khi quyết toán. */
const COD_CASH_SUM = `COALESCE(SUM(CASE WHEN l.entryType = 'adjustment' AND l.retailOrderId IS NOT NULL THEN l.amountVnd ELSE 0 END), 0)`;
const COMMISSION_SUM = `COALESCE(SUM(CASE WHEN l.entryType = 'commission' THEN l.amountVnd ELSE 0 END), 0)`;

/**
 * Gom bút toán theo ngày lịch Việt Nam ở tầng ứng dụng (thay cho `AT TIME ZONE ... ::date` riêng của PostgreSQL).
 * Cộng bằng BigInt nên không mất chính xác; trả về theo thứ tự ngày tăng dần.
 */
function bucketByDay(
  rows: readonly { createdAt: Date; entryType: string; amountVnd: string }[],
): DailyLedgerRow[] {
  const days = new Map<string, { released: bigint; commission: bigint }>();
  for (const row of rows) {
    const day = vnDate(row.createdAt);
    const total = days.get(day) ?? { released: 0n, commission: 0n };
    if (row.entryType === 'release_farm') total.released += BigInt(row.amountVnd);
    else total.commission += BigInt(row.amountVnd);
    days.set(day, total);
  }
  return [...days.entries()]
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
    .map(([day, total]) => ({
      day,
      releasedVnd: total.released.toString(),
      commissionVnd: total.commission.toString(),
    }));
}

@Injectable()
export class AnalyticsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly clock: Clock,
  ) {}

  /** Sổ ký quỹ; khi có `farmId` thì chỉ bút toán thuộc nhà vườn đó (qua phân bổ, đơn lẻ hoặc đặt tham quan). */
  private ledger(farmId?: string) {
    const query = this.db.createQueryBuilder().from(EscrowLedgerEntry, 'l');
    if (!farmId) return query;
    return query
      .leftJoin(Allocation, 'a', 'a.id = l.allocationId')
      .leftJoin(RetailOrder, 'ro', 'ro.id = l.retailOrderId')
      .leftJoin(TourBooking, 'tb', 'tb.id = l.tourBookingId')
      .where('(a.artisanId = :farm OR ro.artisanId = :farm OR tb.artisanId = :farm)', {
        farm: farmId,
      });
  }

  private channelTotals(window: { from: Date; to: Date }, farmId?: string) {
    const query = this.ledger(farmId)
      .select(CHANNEL_CASE, 'channel')
      .addSelect(RELEASED_SUM, 'releasedVnd')
      .addSelect(COMMISSION_SUM, 'commissionVnd')
      .groupBy(CHANNEL_CASE);
    return (farmId ? query.andWhere.bind(query) : query.where.bind(query))(
      'l.createdAt >= :from AND l.createdAt <= :to',
      window,
    ).getRawMany<LedgerAggregateRow>();
  }

  /** Bút toán doanh thu (giải ngân và phí sàn) trong cửa sổ, kèm kênh, chưa gom theo ngày. */
  private revenueEntries(window: { from: Date; to: Date }, farmId?: string) {
    const query = this.ledger(farmId)
      .select('l.createdAt', 'createdAt')
      .addSelect(CHANNEL_CASE, 'channel')
      .addSelect('l.entryType', 'entryType')
      .addSelect('l.amountVnd', 'amountVnd');
    return (farmId ? query.andWhere.bind(query) : query.where.bind(query))(
      "l.createdAt >= :from AND l.createdAt <= :to AND l.entryType IN ('release_farm', 'commission')",
      window,
    ).getRawMany<{
      createdAt: Date;
      channel: RevenueChannel;
      entryType: string;
      amountVnd: string;
    }>();
  }

  /** Số đơn sỉ, đơn lẻ và vé tham quan tạo trong cửa sổ; dùng chung cho kỳ này và kỳ trước. */
  private transactionCounts(window: { from: Date; to: Date }) {
    const where = { createdAt: Between(window.from, window.to) };
    return Promise.all([
      this.db.getRepository(Order).countBy(where),
      this.db.getRepository(RetailOrder).countBy(where),
      this.db.getRepository(TourBooking).countBy(where),
    ]);
  }

  async farmAnalytics(accountId: string, rawPeriod?: string) {
    const period = parseAnalyticsPeriod(rawPeriod);
    const window = periodWindow(period, this.clock.now());
    const farm = await this.db.getRepository(ArtisanProfile).findOne({
      select: { id: true, name: true, slug: true },
      where: { accountId },
    });
    if (!farm) {
      throw notFound('Không tìm thấy hồ sơ nhà vườn.', 'FARM_NOT_FOUND');
    }

    const before = previousWindow(window);
    const [ledgerRows, previousLedger] = await Promise.all([
      this.channelTotals(window, farm.id),
      this.channelTotals(before, farm.id),
    ]);
    const previousTotal = previousLedger.reduce(
      (sum, row) => sum + BigInt(row.releasedVnd) + BigInt(row.commissionVnd),
      0n,
    );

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

    const inWindow = Between(window.from, window.to);
    const paidFilter = "pe.status = 'paid' AND pe.paidAt >= :from AND pe.paidAt <= :to";
    const noFinalEvent = this.db
      .createQueryBuilder()
      .subQuery()
      .select('1')
      .from(PayoutEvent, 'done')
      .where("done.payoutId = p.id AND done.status IN ('paid', 'rejected')")
      .getQuery();

    const [
      wallet,
      payoutPeriod,
      lifetimeLedger,
      submittedBids,
      chosenBids,
      responseRows,
      deliveries,
      metrics,
      revenueRows,
      topProducts,
      lowStockBatches,
    ] = await Promise.all([
      this.db.getRepository(FarmWallet).findOneBy({ artisanId: farm.id }),
      this.db
        .createQueryBuilder()
        .select(`COALESCE(SUM(CASE WHEN ${paidFilter} THEN p.amountVnd ELSE 0 END), 0)`, 'paidVnd')
        .addSelect(
          `COALESCE(SUM(CASE WHEN NOT EXISTS ${noFinalEvent} THEN p.amountVnd ELSE 0 END), 0)`,
          'pendingPayoutVnd',
        )
        .from(Payout, 'p')
        .leftJoin(PayoutEvent, 'pe', "pe.payoutId = p.id AND pe.status = 'paid'")
        .where('p.artisanId = :farm', { farm: farm.id, from: window.from, to: window.to })
        .getRawOne<{ paidVnd: string; pendingPayoutVnd: string }>(),
      this.ledger(farm.id)
        .select(RELEASED_SUM, 'releasedVnd')
        .addSelect(COD_CASH_SUM, 'codCashVnd')
        .getRawOne<{ releasedVnd: string; codCashVnd: string }>(),
      this.db
        .getRepository(Bid)
        .countBy({ artisanId: farm.id, submittedAt: inWindow, status: Not('withdrawn') }),
      this.db
        .getRepository(Bid)
        .countBy({ artisanId: farm.id, submittedAt: inWindow, status: 'chosen' }),
      this.db
        .createQueryBuilder(Bid, 'b')
        .innerJoin(QuotationRequest, 'qr', 'qr.id = b.requestId')
        .select('b.submittedAt', 'submittedAt')
        .addSelect('qr.sentAt', 'sentAt')
        .where('b.artisanId = :farm', { farm: farm.id })
        .andWhere('b.submittedAt >= :from AND b.submittedAt <= :to', window)
        .andWhere('qr.sentAt IS NOT NULL AND b.submittedAt >= qr.sentAt')
        .getRawMany<{ submittedAt: Date; sentAt: Date }>(),
      this.db
        .createQueryBuilder(Allocation, 'al')
        .select(['al.id', 'al.deliveredOn', 'al.committedOn', 'al.deliveredAt'])
        .where('al.artisanId = :farm', { farm: farm.id })
        .andWhere("al.status IN ('delivered', 'confirmed')")
        .andWhere(
          'COALESCE(al.deliveredAt, al.updatedAt) >= :from AND COALESCE(al.deliveredAt, al.updatedAt) <= :to',
          window,
        )
        .getMany(),
      this.db.getRepository(FarmMetrics).findOneBy({ artisanId: farm.id }),
      this.revenueEntries(window, farm.id),
      this.db
        .createQueryBuilder(RetailOrderItem, 'roi')
        .innerJoin(RetailOrder, 'ro', 'ro.id = roi.retailOrderId')
        .innerJoin(Product, 'p', 'p.id = roi.productId')
        .select('roi.productId', 'productId')
        .addSelect('p.name', 'productName')
        .addSelect('roi.unitSnapshot', 'unit')
        .addSelect('SUM(roi.quantity)', 'unitsSold')
        .addSelect('SUM(roi.lineTotalVnd)', 'revenueVnd')
        .where('ro.artisanId = :farm', { farm: farm.id })
        .andWhere("ro.status IN ('confirmed', 'preparing', 'in_transit', 'delivered', 'completed')")
        .andWhere('ro.createdAt >= :from AND ro.createdAt <= :to', window)
        .groupBy('roi.productId')
        .addGroupBy('p.name')
        .addGroupBy('roi.unitSnapshot')
        .orderBy('SUM(roi.lineTotalVnd)', 'DESC')
        .addOrderBy('roi.productId', 'ASC')
        .addOrderBy('roi.unitSnapshot', 'ASC')
        .limit(8)
        .getRawMany<{
          productId: string;
          productName: string;
          unit: string;
          unitsSold: string;
          revenueVnd: string;
        }>(),
      this.lowStockBatches(farm.id),
    ]);

    const deliveredCount = deliveries.length;
    const onTimeCount = deliveries.filter((delivery) => {
      const deliveredDay =
        delivery.deliveredOn ?? (delivery.deliveredAt ? vnDate(delivery.deliveredAt) : null);
      return deliveredDay !== null && deliveredDay <= delivery.committedOn;
    }).length;
    const walletPending = BigInt(wallet?.pendingEscrowVnd ?? '0');
    const walletAvailable = BigInt(wallet?.availableBalanceVnd ?? '0');
    const walletPendingPayouts = BigInt(payoutPeriod?.pendingPayoutVnd ?? '0');
    const walletWithdrawn = BigInt(wallet?.totalWithdrawnVnd ?? '0');
    const lifetimeReleased = BigInt(lifetimeLedger?.releasedVnd ?? '0');
    const walletMatchesLedger =
      walletAvailable + walletPendingPayouts + walletWithdrawn ===
      lifetimeReleased - BigInt(lifetimeLedger?.codCashVnd ?? '0');

    return {
      period,
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      previous: {
        from: before.from.toISOString(),
        to: before.to.toISOString(),
        gmvVnd: previousTotal.toString(),
      },
      farm: { id: farm.id, name: farm.name, slug: farm.slug },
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
          responseRows
            .map((r) => (r.submittedAt.getTime() - r.sentAt.getTime()) / 60_000)
            .filter((n) => Number.isFinite(n) && n >= 0),
        ),
        deliveriesCount: deliveredCount,
        onTimeDeliveriesCount: onTimeCount,
        onTimeRateBps: ratioBps(onTimeCount, deliveredCount),
        ratingAverage: Number((metrics?.averageRating ?? 0).toFixed(2)),
        ratingCount: metrics?.reviewCount ?? 0,
        completedOrdersCount: metrics?.completedOrdersCount ?? 0,
      },
      dailySeries: bucketByDay(revenueRows).map((d) => ({
        day: d.day,
        ...makeChannelBreakdown(BigInt(d.releasedVnd || '0'), BigInt(d.commissionVnd || '0')),
      })),
      topProducts: topProducts.map((row) => ({ ...row, unitsSold: Number(row.unitsSold) })),
      lowStockBatches,
    };
  }

  /** Lô đang bán sắp hết hàng: còn ≤ 50 hoặc ≤ 20% sản lượng; tối đa 10 lô, ít hàng nhất trước. */
  private async lowStockBatches(farmId: string) {
    const batches = await this.db.getRepository(Batch).find({
      where: { artisanId: farmId, status: 'published' },
    });
    const products = batches.length
      ? await this.db.getRepository(Product).find({
          select: { id: true, name: true, unit: true },
          where: { id: In([...new Set(batches.map((b) => b.productId))]) },
        })
      : [];
    const productById = new Map(products.map((p) => [p.id, p]));
    const today = vnDate(this.clock.now());
    return batches
      .flatMap((batch) => {
        if (!acceptsNewOrders(batch, today)) return [];
        const { harvestedQty, expectedQty, availableQty } = batchCapacity(batch);
        const capacityQty = harvestedQty ?? expectedQty;
        if (
          capacityQty === null ||
          availableQty === null ||
          (availableQty > 50 && availableQty * 5 > capacityQty)
        )
          return [];
        const product = productById.get(batch.productId)!;
        return [
          {
            id: batch.id,
            code: batch.code,
            batchName: batch.name,
            productName: product.name,
            capacityQty,
            availableQty,
            actual: harvestedQty !== null,
            unit: batch.expectedUnit ?? product.unit,
          },
        ];
      })
      .sort((x, y) => x.availableQty - y.availableQty || x.code.localeCompare(y.code))
      .slice(0, 10);
  }

  async farmAnalyticsCsv(accountId: string, rawPeriod?: string): Promise<string> {
    const report = await this.farmAnalytics(accountId, rawPeriod);
    const headers = [
      'Nhóm chỉ số',
      'Kênh / Mục',
      'Kỳ báo cáo',
      'Giá trị (VND)',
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
        'Theo ngày tất toán, gồm phí giao nếu có, đã trừ hoàn tiền',
      ],
      [
        'Doanh thu theo kênh',
        'Bán lẻ & hộp mẫu',
        report.period,
        report.channels.retail.gmvVnd,
        report.channels.retail.netEarningsVnd,
        report.channels.retail.commissionVnd,
        'Theo ngày tất toán, gồm phí giao nếu có, đã trừ hoàn tiền',
      ],
      [
        'Doanh thu theo kênh',
        'Tham quan vườn',
        report.period,
        report.channels.tourism.gmvVnd,
        report.channels.tourism.netEarningsVnd,
        report.channels.tourism.commissionVnd,
        'Theo ngày tất toán, gồm phí giao nếu có, đã trừ hoàn tiền',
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
        'Giá trị hoa đã đặt',
        prod.productName,
        report.period,
        prod.revenueVnd,
        '',
        '',
        `${prod.unitsSold} ${unitName(prod.unit)} theo ngày tạo đơn lẻ, chưa gồm giao hàng, trước hoàn một phần`,
      ]);
    }
    return buildCsv(
      [...headers, 'Từ ngày (VN)', 'Đến ngày (VN)'],
      rows.map((row) => [...row, vnDate(new Date(report.from)), vnDate(new Date(report.to))]),
    );
  }

  async adminAnalytics(role: Role, rawPeriod?: string) {
    const period = parseAnalyticsPeriod(rawPeriod);
    const now = this.clock.now();
    const window = periodWindow(period, now);
    const includeFinance = hasRole(role, FINANCE_ROLES);

    const inWindow = Between(window.from, window.to);
    const before = previousWindow(window);
    const db = this.db;
    const hasOrder = db
      .createQueryBuilder()
      .subQuery()
      .select('1')
      .from(Order, 'o')
      .where('o.requestId = qr.id')
      .getQuery();
    const [
      counts,
      disputesOpened,
      disputesResolved,
      rfqSent,
      rfqConverted,
      rfqUnfulfilled,
      lateAllocations,
      openDisputesOver24h,
      kycRows,
      categoryRows,
      [previousWholesale, previousRetail, previousTours],
      previousLedger,
    ] = await Promise.all([
      Promise.all([
        db
          .createQueryBuilder(ArtisanProfile, 'ap')
          .innerJoin(Account, 'a', 'a.id = ap.accountId')
          .where("ap.status = 'active' AND a.status = 'active'")
          .getCount(),
        db.getRepository(Account).countBy({ role: 'member', status: 'active' }),
        this.transactionCounts(window),
      ]),
      db.getRepository(Dispute).countBy({ createdAt: inWindow }),
      db
        .getRepository(Dispute)
        .countBy({ status: In(['resolved', 'closed']), createdAt: inWindow }),
      db.getRepository(QuotationRequest).countBy({ sentAt: inWindow }),
      db
        .createQueryBuilder(QuotationRequest, 'qr')
        .where('qr.sentAt >= :from AND qr.sentAt <= :to', window)
        .andWhere(`EXISTS ${hasOrder}`)
        .getCount(),
      db.getRepository(QuotationRequest).countBy({ sentAt: inWindow, status: 'unfulfilled' }),
      db.getRepository(Allocation).countBy({
        status: In(['pending', 'in_production', 'packed', 'in_transit']),
        committedOn: LessThan(vnDate(now)),
      }),
      db.getRepository(Dispute).countBy({
        status: In(['awaiting_vendor_response', 'under_mediation']),
        createdAt: LessThan(new Date(now.getTime() - 24 * 60 * 60 * 1000)),
      }),
      db
        .createQueryBuilder(ArtisanProfile, 'ap')
        .select('ap.status', 'status')
        .addSelect('COUNT(*)', 'total')
        .groupBy('ap.status')
        .getRawMany<{ status: string; total: string }>(),
      db
        .createQueryBuilder(FlowerCategory, 'fc')
        .leftJoin(Product, 'p', 'p.categoryId = fc.id')
        .leftJoin(RetailOrderItem, 'roi', 'roi.productId = p.id')
        .leftJoin(
          RetailOrder,
          'ro',
          "ro.id = roi.retailOrderId AND ro.status IN ('confirmed', 'preparing', 'in_transit', 'delivered', 'completed') AND ro.createdAt >= :from AND ro.createdAt <= :to",
          window,
        )
        .select('fc.name', 'categoryName')
        .addSelect(
          "COUNT(DISTINCT CASE WHEN p.status = 'visible' THEN p.id END)",
          'visibleProducts',
        )
        .addSelect(
          'COALESCE(SUM(CASE WHEN ro.id IS NOT NULL THEN roi.lineTotalVnd END), 0)',
          'retailGmvVnd',
        )
        .groupBy('fc.id')
        .addGroupBy('fc.name')
        .addGroupBy('fc.position')
        .orderBy('fc.position', 'ASC')
        .getRawMany<{ categoryName: string; visibleProducts: string; retailGmvVnd: string }>(),
      this.transactionCounts(before),
      includeFinance ? this.channelTotals(before) : null,
    ]);
    const [activeFarms, activeBuyers, [wholesaleOrders, retailOrders, tourBookings]] = counts;
    const kycCount = (status: string) =>
      Number(kycRows.find((row) => row.status === status)?.total ?? 0);
    const categoryBreakdown = categoryRows.map((row) => ({
      categoryName: row.categoryName,
      visibleProducts: Number(row.visibleProducts),
      retailGmvVnd: row.retailGmvVnd,
    }));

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
      dailyByChannel: ReturnType<typeof dailyChannelGmv>;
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
      // Số dư còn giữ = bút toán mới nhất (sequence lớn nhất) của từng giao dịch ký quỹ.
      const latestPerHold = this.db
        .createQueryBuilder()
        .subQuery()
        .select('MAX(h.sequence)')
        .from(EscrowLedgerEntry, 'h')
        .groupBy('COALESCE(h.allocationId, h.retailOrderId, h.tourBookingId)')
        .getQuery();
      const [ledgerRows, walletTotals, ledgerActive, revenueRows, leaderboard] = await Promise.all([
        this.channelTotals(window),
        this.db
          .createQueryBuilder(FarmWallet, 'w')
          .select('COALESCE(SUM(w.pendingEscrowVnd), 0)', 'pendingEscrowVnd')
          .addSelect('COALESCE(SUM(w.availableBalanceVnd), 0)', 'availableBalanceVnd')
          .addSelect('COALESCE(SUM(w.totalWithdrawnVnd), 0)', 'totalWithdrawnVnd')
          .getRawOne<{
            pendingEscrowVnd: string;
            availableBalanceVnd: string;
            totalWithdrawnVnd: string;
          }>(),
        this.ledger()
          .select('COALESCE(SUM(l.balanceAfterVnd), 0)', 'activeHoldTotal')
          .where(`l.sequence IN ${latestPerHold}`)
          .getRawOne<{ activeHoldTotal: string }>(),
        this.revenueEntries(window),
        this.farmLeaderboard(window),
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
        dailyByChannel: dailyChannelGmv(window, revenueRows),
        dailySeries: bucketByDay(revenueRows).map((d) => ({
          day: d.day,
          ...makeChannelBreakdown(BigInt(d.releasedVnd || '0'), BigInt(d.commissionVnd || '0')),
        })),
        farmLeaderboard: leaderboard.map((row) => ({
          artisanId: row.artisanId,
          farmName: row.farmName,
          slug: row.slug,
          ...makeChannelBreakdown(row.netEarningsVnd, row.commissionVnd),
          ratingAverage: Number((row.ratingAverage ?? 0).toFixed(2)),
          tourBookingsCount: row.tourBookingsCount,
        })),
      };
    }

    return {
      period,
      from: window.from.toISOString(),
      to: window.to.toISOString(),
      financeRestricted: !includeFinance,
      previous: {
        from: before.from.toISOString(),
        to: before.to.toISOString(),
        gmvVnd:
          previousLedger &&
          previousLedger
            .reduce((sum, row) => sum + BigInt(row.releasedVnd) + BigInt(row.commissionVnd), 0n)
            .toString(),
        wholesaleOrders: previousWholesale,
        retailOrders: previousRetail,
        tourBookings: previousTours,
      },
      overview: {
        activeFarms,
        activeBuyers,
        wholesaleOrders,
        retailOrders,
        tourBookings,
        disputesOpened,
        disputesResolved,
        disputeResolveRateBps: ratioBps(disputesResolved, disputesOpened),
      },
      operations: {
        rfqFunnel: {
          sent: rfqSent,
          converted: rfqConverted,
          unfulfilled: rfqUnfulfilled,
          conversionRateBps: ratioBps(rfqConverted, rfqSent),
          unfulfilledRateBps: ratioBps(rfqUnfulfilled, rfqSent),
        },
        slaAlerts: {
          lateAllocations,
          openDisputesOver24h,
        },
        kycFunnel: {
          pending: kycCount('pending'),
          active: kycCount('active'),
          rejected: kycCount('rejected'),
          suspended: kycCount('suspended'),
        },
      },
      categories: categoryBreakdown,
      finance,
    };
  }

  /**
   * 15 nhà vườn có doanh thu (thực nhận + phí sàn) cao nhất trong kỳ; nhà vườn chưa có bút toán vẫn xếp với 0.
   * Tên nhà vườn sắp theo CSDL rồi sắp ổn định theo doanh thu giảm dần, nên thứ tự hòa vẫn theo tên.
   */
  private async farmLeaderboard(window: { from: Date; to: Date }) {
    const [farms, ledger, tours, metrics] = await Promise.all([
      this.db
        .getRepository(ArtisanProfile)
        .find({ select: { id: true, name: true, slug: true }, order: { name: 'ASC', id: 'ASC' } }),
      this.ledger()
        .leftJoin(Allocation, 'a', 'a.id = l.allocationId')
        .leftJoin(RetailOrder, 'ro', 'ro.id = l.retailOrderId')
        .leftJoin(TourBooking, 'tb', 'tb.id = l.tourBookingId')
        .select('COALESCE(a.artisanId, ro.artisanId, tb.artisanId)', 'artisanId')
        .addSelect(RELEASED_SUM, 'netEarningsVnd')
        .addSelect(COMMISSION_SUM, 'commissionVnd')
        .where('l.createdAt >= :from AND l.createdAt <= :to', window)
        .groupBy('COALESCE(a.artisanId, ro.artisanId, tb.artisanId)')
        .getRawMany<{ artisanId: string | null; netEarningsVnd: string; commissionVnd: string }>(),
      this.db
        .createQueryBuilder(TourBooking, 'tb')
        .select('tb.artisanId', 'artisanId')
        .addSelect('COUNT(*)', 'total')
        .where('tb.createdAt >= :from AND tb.createdAt <= :to', window)
        .groupBy('tb.artisanId')
        .getRawMany<{ artisanId: string; total: string }>(),
      this.db.getRepository(FarmMetrics).find({ select: { artisanId: true, averageRating: true } }),
    ]);
    const ledgerByFarm = new Map(ledger.map((row) => [row.artisanId, row]));
    const toursByFarm = new Map(tours.map((row) => [row.artisanId, Number(row.total)]));
    const ratingByFarm = new Map(metrics.map((row) => [row.artisanId, row.averageRating]));
    return farms
      .map((farm) => {
        const row = ledgerByFarm.get(farm.id);
        return {
          artisanId: farm.id,
          farmName: farm.name,
          slug: farm.slug,
          netEarningsVnd: BigInt(row?.netEarningsVnd ?? '0'),
          commissionVnd: BigInt(row?.commissionVnd ?? '0'),
          ratingAverage: ratingByFarm.get(farm.id) ?? 0,
          tourBookingsCount: toursByFarm.get(farm.id) ?? 0,
        };
      })
      .sort((x, y) => {
        const total = y.netEarningsVnd + y.commissionVnd - (x.netEarningsVnd + x.commissionVnd);
        return total > 0n ? 1 : total < 0n ? -1 : 0;
      })
      .slice(0, 15);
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
    return buildCsv(
      [...headers, 'Từ ngày (VN)', 'Đến ngày (VN)'],
      rows.map((row) => [...row, vnDate(new Date(report.from)), vnDate(new Date(report.to))]),
    );
  }
}

export { ANALYTICS_PERIODS, type AnalyticsPeriod };
