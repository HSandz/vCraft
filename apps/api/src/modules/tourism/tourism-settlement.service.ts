import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FINANCE_ROLES } from '../auth/admin-roles.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { EscrowService } from '../payments/escrow.service.js';
import type { GatewayEvent, GatewayProvider } from '../payments/gateways.js';
import { insertIfAbsent } from '../payments/insert-if-absent.js';
import { settlement } from '../payments/money.js';
import {
  EscrowLedgerEntry,
  FarmWallet,
  PaymentTransaction,
} from '../payments/payments.entities.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { TourBooking, TourExperience, TourSlot } from './tourism.entities.js';
import {
  fitsVisit,
  hasSlotEnded,
  tourBookingTransitions,
  type TourBookingStatus,
} from './tourism-rules.js';

export type TourBookingRow = TourBooking;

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
    await manager
      .getRepository(TourBooking)
      .update(booking.id, { status: to, version: () => 'version + 1' });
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
    await manager.getRepository(EscrowLedgerEntry).insert({
      tourBookingId: bookingId,
      paymentId,
      entryType: kind,
      amountVnd: amount.toString(),
      balanceAfterVnd: balance.toString(),
      actorId,
      idempotencyKey: `tour:${kind}:${bookingId}${keySuffix}`,
    });
  }

  /** Số dư ký quỹ sau bút toán mới nhất của vé; `null` nếu chưa có bút toán. */
  private async heldBalance(manager: EntityManager, bookingId: string): Promise<bigint | null> {
    const held = await manager.getRepository(EscrowLedgerEntry).findOne({
      select: { balanceAfterVnd: true },
      where: { tourBookingId: bookingId },
      order: { sequence: 'DESC' },
    });
    return held ? BigInt(held.balanceAfterVnd) : null;
  }

  /** Cộng/trừ ký quỹ và số dư khả dụng trên ví đã được khóa dòng (`EscrowService.wallet`). */
  private async moveWallet(
    manager: EntityManager,
    artisanId: string,
    escrowDelta: bigint,
    availableDelta = 0n,
  ) {
    const wallet = await this.escrow.wallet(manager, artisanId);
    await manager.getRepository(FarmWallet).update(artisanId, {
      pendingEscrowVnd: (BigInt(wallet.pendingEscrowVnd) + escrowDelta).toString(),
      ...(availableDelta === 0n
        ? {}
        : {
            availableBalanceVnd: (BigInt(wallet.availableBalanceVnd) + availableDelta).toString(),
          }),
      version: wallet.version + 1,
    });
  }

  async receive(provider: GatewayProvider, event: GatewayEvent, intent: TourIntent) {
    return this.database.transaction(async (manager) => {
      const payments = manager.getRepository(PaymentTransaction);
      // Cùng thứ tự khóa với hủy/thu hồi chỗ. Kiểm tra sự kiện sau khi lấy khóa để nhận lặp đồng thời cũng an toàn.
      const bookings = manager.getRepository(TourBooking);
      const stub = await bookings.findOne({
        select: { slotId: true },
        where: { id: intent.tourBookingId },
      });
      if (!stub) throw conflict('Không tìm thấy lịch đặt tham quan.');
      const slot = await manager.getRepository(TourSlot).findOne({
        where: { id: stub.slotId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!slot) throw conflict('Không tìm thấy khung giờ tham quan.');
      const past = await payments.findOne({
        select: { id: true, paymentRef: true, amountVnd: true, status: true },
        where: { provider, externalEventId: event.externalEventId },
      });
      if (past) {
        if (past.paymentRef !== intent.paymentRef || past.amountVnd !== event.amountVnd) {
          throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
        }
        return { id: past.id, duplicate: true, refundPending: past.status === 'refund_pending' };
      }

      const booking = await manager
        .getRepository(TourBooking)
        .findOne({ where: { id: intent.tourBookingId }, lock: { mode: 'pessimistic_write' } });
      if (!booking) throw conflict('Không tìm thấy lịch đặt tham quan.');

      const experience = await manager.findOneOrFail(TourExperience, {
        select: { durationMinutes: true },
        where: { id: slot.experienceId },
      });
      const now = this.clock.now();
      const tooShort = !fitsVisit(slot, experience.durationMinutes);
      const late =
        intent.expiresAt <= now ||
        booking.paymentExpiresAt <= now ||
        hasSlotEnded(slot.visitDate, slot.endTime, now);
      const refund =
        intent.amountVnd !== event.amountVnd ||
        late ||
        tooShort ||
        booking.status !== 'pending_payment';

      const transactionId = await insertIfAbsent(manager, PaymentTransaction, {
        tourBookingId: booking.id,
        intentId: refund ? null : intent.id,
        provider,
        type: refund ? 'refund' : 'full',
        status: refund ? 'refund_pending' : 'settled',
        amountVnd: event.amountVnd,
        paymentRef: event.paymentRef,
        externalEventId: event.externalEventId,
      });
      if (!transactionId) {
        throw conflict('Mã sự kiện đã gắn với giao dịch khác.', 'PAYMENT_EVENT_MISMATCH');
      }
      const transaction = { id: transactionId };
      await this.history.record(manager, {
        entityType: 'payment',
        entityId: transaction.id,
        from: 'initiated',
        to: refund ? 'refund_pending' : 'settled',
        metadata: { intentId: intent.id, tourBookingId: booking.id },
      });
      if (refund) {
        if ((late || tooShort) && booking.status === 'pending_payment') {
          const reason = late
            ? 'Thanh toán đến sau hạn giữ chỗ hoặc sau giờ đón khách. Tiền đang chờ đối soát hoàn.'
            : 'Khung giờ không đủ thời lượng trải nghiệm. Tiền đang chờ đối soát hoàn.';
          await manager.getRepository(TourSlot).update(slot.id, {
            bookedGuests: slot.bookedGuests - booking.guests,
            version: slot.version + 1,
          });
          await bookings.update(booking.id, { cancelReason: reason });
          await this.transition(manager, booking, 'cancelled', null, reason);
          const farm = await manager.getRepository(ArtisanProfile).findOne({
            select: { accountId: true },
            where: { id: booking.artisanId },
          });
          if (farm)
            await this.notifications.notify(manager, [farm.accountId], {
              type: 'tour.hold_expired',
              title: `Đã trả ${booking.guests} chỗ của vé ${booking.code}`,
              body: reason,
              link: '/quan-ly/tham-quan?buoi=all&tim=' + encodeURIComponent(booking.code),
            });
        }
        await this.notifications.notify(manager, [booking.buyerId], {
          type: 'tour.refund_pending',
          title: `Khoản thanh toán vé ${booking.code} đang chờ đối soát hoàn`,
          link: `/ve-tham-quan/${booking.code}`,
        });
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
      await this.moveWallet(manager, booking.artisanId, amount);
      await this.entry(manager, booking.id, 'hold', amount, amount, null, transaction.id);
      await this.transition(manager, booking, 'confirmed', null);

      const farm = await manager
        .getRepository(ArtisanProfile)
        .findOne({ select: { accountId: true }, where: { id: booking.artisanId } });
      await this.notifications.notify(manager, [booking.buyerId], {
        type: 'tour.confirmed',
        title: `Vé tham quan ${booking.code} đã sẵn sàng`,
        link: `/ve-tham-quan/${booking.code}`,
      });
      if (farm) {
        await this.notifications.notify(manager, [farm.accountId], {
          type: 'tour.confirmed',
          title: `Có khách đặt tham quan mới (${booking.code})`,
          link: '/quan-ly/tham-quan?buoi=all&tim=' + encodeURIComponent(booking.code),
        });
      }
      return { id: transaction.id, duplicate: false, refundPending: false };
    });
  }

  async refundCancelled(manager: EntityManager, booking: TourBookingRow, actorId: string | null) {
    const gross = BigInt(booking.totalVnd);
    const held = await this.heldBalance(manager, booking.id);
    if (held === null || held !== gross) {
      throw conflict('Ký quỹ vé tham quan chưa đủ để hoàn.', 'ESCROW_MISMATCH');
    }
    await this.moveWallet(manager, booking.artisanId, -gross);
    const payments = manager.getRepository(PaymentTransaction);
    const intent = await payments.findOne({
      select: { provider: true },
      where: { tourBookingId: booking.id, status: 'settled' },
    });
    const inserted = await payments.insert({
      tourBookingId: booking.id,
      provider: intent?.provider ?? 'vietqr',
      type: 'refund',
      status: 'refund_pending',
      amountVnd: booking.totalVnd,
      paymentRef: `REFUND-${booking.code}`,
      actorId,
    });
    await this.entry(
      manager,
      booking.id,
      'refund_buyer',
      gross,
      0n,
      actorId,
      inserted.identifiers[0]!.id as string,
    );
  }

  async complete(manager: EntityManager, booking: TourBookingRow, actorId: string | null) {
    const gross = BigInt(booking.totalVnd);
    const held = await this.heldBalance(manager, booking.id);
    if (held === null || held !== gross) {
      throw conflict('Ký quỹ vé tham quan chưa đủ.', 'ESCROW_MISMATCH');
    }
    const split = settlement(gross, 0n, booking.commissionBps);
    await this.moveWallet(manager, booking.artisanId, -gross, split.net);
    await this.entry(manager, booking.id, 'commission', split.commission, split.net, actorId);
    await this.entry(manager, booking.id, 'release_farm', split.net, 0n, actorId);
    const now = this.clock.now();
    await manager.getRepository(TourBooking).update(booking.id, { completedAt: now });
    await this.transition(manager, booking, 'completed', actorId);
    await this.metrics.recalculateOperations(manager, booking.artisanId);
    await this.notifications.notify(manager, [booking.buyerId], {
      type: 'tour.completed',
      title: `Chuyến tham quan ${booking.code} đã hoàn tất, mời bạn đánh giá vườn`,
      link: `/ve-tham-quan/${booking.code}`,
    });
  }

  /** Chi tiền cho vườn như khách không đến: sau hạn ân hạn, hoặc điều phối viên bác báo cáo. */
  async settleNoShow(
    manager: EntityManager,
    booking: TourBookingRow,
    decision?: { actorId: string; reason: string },
  ) {
    const actorId = decision?.actorId ?? null;
    const gross = BigInt(booking.totalVnd);
    const held = await this.heldBalance(manager, booking.id);
    if (held === null || held !== gross) {
      throw conflict('Ký quỹ vé tham quan chưa đủ.', 'ESCROW_MISMATCH');
    }
    const split = settlement(gross, 0n, booking.commissionBps);
    await this.moveWallet(manager, booking.artisanId, -gross, split.net);
    await this.entry(manager, booking.id, 'commission', split.commission, split.net, actorId);
    await this.entry(manager, booking.id, 'release_farm', split.net, 0n, actorId);
    await this.transition(
      manager,
      booking,
      'no_show',
      actorId,
      decision?.reason ?? 'Quá hạn báo mà khách chưa check-in.',
    );
    // Phán quyết có thông báo riêng kèm ghi chú.
    if (decision) return;
    await this.notifications.notify(manager, [booking.buyerId], {
      type: 'tour.no_show',
      title: `Vé ${booking.code} đã quá giờ tham quan`,
      link: `/ve-tham-quan/${booking.code}`,
    });
  }
}
