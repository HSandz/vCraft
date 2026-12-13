import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict } from '../../common/http.js';
import { FINANCE_ROLES } from '../auth/admin-roles.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { EscrowService } from '../payments/escrow.service.js';
import type { GatewayEvent, GatewayProvider } from '../payments/gateways.js';
import { settlement } from '../payments/money.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { tourBookingTransitions, type TourBookingStatus } from './tourism-rules.js';

export interface TourBookingRow {
  freeCancelHours: number;
  id: string;
  code: string;
  experienceId: string;
  slotId: string;
  artisanId: string;
  buyerId: string;
  guests: number;
  unitPriceVnd: string;
  discountVnd: string;
  totalVnd: string;
  commissionBps: number;
  status: TourBookingStatus;
  paymentExpiresAt: Date;
  checkedInAt: Date | null;
  checkedInById: string | null;
  completedAt: Date | null;
  cancelReason: string | null;
  version: number;
  createdAt: Date;
}

export interface TourIntent {
  id: string;
  provider: GatewayProvider;
  paymentRef: string;
  tourBookingId: string;
  expiresAt: Date;
  amountVnd: string;
}

@Injectable()
export class TourismSettlementService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly escrow: EscrowService,
    private readonly notifications: NotificationsService,
    private readonly metrics: FarmMetricsService,
  ) {}

  async transition(
    manager: EntityManager,
    booking: TourBookingRow,
    to: TourBookingStatus,
    actorId: string | null,
    reason?: string,
  ) {
    if (!tourBookingTransitions[booking.status]?.includes(to)) {
      throw conflict('Không thể chuyển trạng thái vé tham quan.');
    }
    await manager.query(
      'UPDATE tour_bookings SET status = $2, version = version + 1 WHERE id = $1',
      [booking.id, to],
    );
    await this.history.record(manager, {
      entityType: 'tour_booking',
      entityId: booking.id,
      from: booking.status,
      to,
      actorId,
      reason,
    });
    booking.status = to;
  }

  private async entry(
    manager: EntityManager,
    bookingId: string,
    kind: 'hold' | 'commission' | 'release_farm' | 'refund_buyer',
    amount: bigint,
    balance: bigint,
    actorId: string | null,
    paymentId: string | null = null,
    keySuffix = '',
  ) {
    await manager.query(
      `INSERT INTO escrow_ledger ("tourBookingId","paymentId","entryType","amountVnd","balanceAfterVnd","actorId","idempotencyKey")
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        bookingId,
        paymentId,
        kind,
        amount.toString(),
        balance.toString(),
        actorId,
        `tour:${kind}:${bookingId}${keySuffix}`,
      ],
    );
  }

  async receive(provider: GatewayProvider, event: GatewayEvent, intent: TourIntent) {
    return this.database.transaction(async (manager) => {
      const [past] = await manager.query<
        { id: string; paymentRef: string; amountVnd: string; status: string }[]
      >(
        'SELECT id,"paymentRef","amountVnd",status FROM payment_transactions WHERE provider = $1 AND "externalEventId" = $2',
        [provider, event.externalEventId],
      );
      if (past) {
        if (past.paymentRef !== intent.paymentRef || past.amountVnd !== event.amountVnd) {
          throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
        }
        return { id: past.id, duplicate: true, refundPending: past.status === 'refund_pending' };
      }

      const [booking] = await manager.query<TourBookingRow[]>(
        'SELECT * FROM tour_bookings WHERE id = $1 FOR UPDATE',
        [intent.tourBookingId],
      );
      if (!booking) throw conflict('Không tìm thấy lịch đặt tham quan.');

      const refund =
        intent.amountVnd !== event.amountVnd ||
        intent.expiresAt <= this.clock.now() ||
        booking.status !== 'pending_payment';

      const [transaction] = await manager.query<{ id: string }[]>(
        `INSERT INTO payment_transactions ("tourBookingId","intentId",provider,type,status,"amountVnd","paymentRef","externalEventId")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id`,
        [
          booking.id,
          refund ? null : intent.id,
          provider,
          refund ? 'refund' : 'full',
          refund ? 'refund_pending' : 'settled',
          event.amountVnd,
          event.paymentRef,
          event.externalEventId,
        ],
      );
      if (!transaction) {
        throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
      }
      await this.history.record(manager, {
        entityType: 'payment',
        entityId: transaction.id,
        from: 'initiated',
        to: refund ? 'refund_pending' : 'settled',
        metadata: { intentId: intent.id, tourBookingId: booking.id },
      });
      if (refund) {
        await this.notifications.notifyAdmins(
          manager,
          {
            type: 'payment.tour_refund_pending',
            title: 'Thanh toán đặt lịch tham quan cần đối soát hoàn',
            link: '/quan-tri/tai-chinh',
          },
          FINANCE_ROLES,
        );
        return { id: transaction.id, duplicate: false, refundPending: true };
      }

      const amount = BigInt(booking.totalVnd);
      await this.escrow.wallet(manager, booking.artisanId);
      await manager.query(
        'UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" + $2, version = version + 1 WHERE "artisanId" = $1',
        [booking.artisanId, booking.totalVnd],
      );
      await this.entry(manager, booking.id, 'hold', amount, amount, null, transaction.id);
      await this.transition(manager, booking, 'confirmed', null);

      const [farm] = await manager.query<{ accountId: string }[]>(
        'SELECT "accountId" FROM artisan_profiles WHERE id = $1',
        [booking.artisanId],
      );
      await this.notifications.notify(manager, [booking.buyerId], {
        type: 'tour.confirmed',
        title: `Vé tham quan ${booking.code} đã sẵn sàng`,
        link: `/ve-tham-quan/${booking.code}`,
      });
      if (farm) {
        await this.notifications.notify(manager, [farm.accountId], {
          type: 'tour.confirmed',
          title: `Có khách đặt tham quan mới (${booking.code})`,
          link: '/quan-ly/tham-quan',
        });
      }
      return { id: transaction.id, duplicate: false, refundPending: false };
    });
  }

  async refundCancelled(manager: EntityManager, booking: TourBookingRow, actorId: string | null) {
    const gross = BigInt(booking.totalVnd);
    const [held] = await manager.query<{ balanceAfterVnd: string }[]>(
      'SELECT "balanceAfterVnd" FROM escrow_ledger WHERE "tourBookingId" = $1 ORDER BY sequence DESC LIMIT 1',
      [booking.id],
    );
    if (!held || BigInt(held.balanceAfterVnd) !== gross) {
      throw conflict('Ký quỹ vé tham quan chưa đủ để hoàn.', 'ESCROW_MISMATCH');
    }
    await this.escrow.wallet(manager, booking.artisanId);
    await manager.query(
      'UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" - $2, version = version + 1 WHERE "artisanId" = $1',
      [booking.artisanId, booking.totalVnd],
    );
    const [intent] = await manager.query<{ provider: GatewayProvider }[]>(
      `SELECT provider FROM payment_transactions WHERE "tourBookingId" = $1 AND status = 'settled' LIMIT 1`,
      [booking.id],
    );
    const [payment] = await manager.query<{ id: string }[]>(
      `INSERT INTO payment_transactions ("tourBookingId",provider,type,status,"amountVnd","paymentRef","actorId")
       VALUES ($1,$2,'refund','refund_pending',$3,$4,$5) RETURNING id`,
      [
        booking.id,
        intent?.provider ?? 'vietqr',
        booking.totalVnd,
        `REFUND-${booking.code}`,
        actorId,
      ],
    );
    await this.entry(manager, booking.id, 'refund_buyer', gross, 0n, actorId, payment!.id);
  }

  async complete(manager: EntityManager, booking: TourBookingRow, actorId: string | null) {
    const gross = BigInt(booking.totalVnd);
    const [held] = await manager.query<{ balanceAfterVnd: string }[]>(
      'SELECT "balanceAfterVnd" FROM escrow_ledger WHERE "tourBookingId" = $1 ORDER BY sequence DESC LIMIT 1',
      [booking.id],
    );
    if (!held || BigInt(held.balanceAfterVnd) !== gross) {
      throw conflict('Ký quỹ vé tham quan chưa đủ.', 'ESCROW_MISMATCH');
    }
    const split = settlement(gross, 0n, booking.commissionBps);
    await this.escrow.wallet(manager, booking.artisanId);
    await manager.query(
      `UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" - $2,
        "availableBalanceVnd" = "availableBalanceVnd" + $3, version = version + 1 WHERE "artisanId" = $1`,
      [booking.artisanId, booking.totalVnd, split.net.toString()],
    );
    await this.entry(manager, booking.id, 'commission', split.commission, split.net, actorId);
    await this.entry(manager, booking.id, 'release_farm', split.net, 0n, actorId);
    const now = this.clock.now();
    await manager.query('UPDATE tour_bookings SET "completedAt" = $2 WHERE id = $1', [
      booking.id,
      now,
    ]);
    await this.transition(manager, booking, 'completed', actorId);
    await this.metrics.recalculateOperations(manager, booking.artisanId);
    await this.notifications.notify(manager, [booking.buyerId], {
      type: 'tour.completed',
      title: `Chuyến tham quan ${booking.code} đã hoàn tất, mời bạn đánh giá vườn`,
      link: `/ve-tham-quan/${booking.code}`,
    });
  }

  async settleNoShow(manager: EntityManager, booking: TourBookingRow) {
    const gross = BigInt(booking.totalVnd);
    const [held] = await manager.query<{ balanceAfterVnd: string }[]>(
      'SELECT "balanceAfterVnd" FROM escrow_ledger WHERE "tourBookingId" = $1 ORDER BY sequence DESC LIMIT 1',
      [booking.id],
    );
    if (!held || BigInt(held.balanceAfterVnd) !== gross) {
      throw conflict('Ký quỹ vé tham quan chưa đủ.', 'ESCROW_MISMATCH');
    }
    const split = settlement(gross, 0n, booking.commissionBps);
    await this.escrow.wallet(manager, booking.artisanId);
    await manager.query(
      `UPDATE farm_wallets SET "pendingEscrowVnd" = "pendingEscrowVnd" - $2,
        "availableBalanceVnd" = "availableBalanceVnd" + $3, version = version + 1 WHERE "artisanId" = $1`,
      [booking.artisanId, booking.totalVnd, split.net.toString()],
    );
    await this.entry(manager, booking.id, 'commission', split.commission, split.net, null);
    await this.entry(manager, booking.id, 'release_farm', split.net, 0n, null);
    await this.transition(
      manager,
      booking,
      'no_show',
      null,
      'Quá giờ tham quan nhưng khách chưa check-in.',
    );
    await this.notifications.notify(manager, [booking.buyerId], {
      type: 'tour.no_show',
      title: `Vé ${booking.code} đã quá giờ tham quan`,
      link: `/ve-tham-quan/${booking.code}`,
    });
  }
}
