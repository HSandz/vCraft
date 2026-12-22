import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager, SelectQueryBuilder } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService, StatusHistory } from '../../common/history.js';
import { conflict, forbidden, notFound } from '../../common/http.js';
import { escapeLike } from '../../common/dto.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailOrder } from '../retail/retail.entities.js';
import { TourBooking } from '../tourism/tourism.entities.js';
import { EscrowService } from './escrow.service.js';
import { insertIfAbsent } from './insert-if-absent.js';
import {
  EscrowLedgerEntry,
  FarmWallet,
  Invoice,
  PaymentTransaction,
  Payout,
  PayoutEvent,
  type PaymentTransactionProvider,
  type PaymentTransactionStatus,
} from './payments.entities.js';
import { BANK_PROOF } from './payments.service.js';

type PayoutStatus = 'requested' | 'approved' | 'paid' | 'rejected';
interface PayoutRow {
  id: string;
  artisanId: string;
  amountVnd: string;
  status: PayoutStatus;
  approvedById: string | null;
  bankRefCode: string | null;
}

/**
 * Yêu cầu rút kèm sự kiện mới nhất của nó (trạng thái hiện tại) và lý do từ chối. Sự kiện mới nhất là sự kiện
 * có `id` (định danh tăng dần) lớn nhất của yêu cầu đó.
 */
export function payoutView(manager: EntityManager): SelectQueryBuilder<Payout> {
  const query = manager.createQueryBuilder(Payout, 'p');
  const latest = query
    .subQuery()
    .select('MAX(e2.id)')
    .from(PayoutEvent, 'e2')
    .where('e2.payoutId = p.id')
    .getQuery();
  const rejectReason = query
    .subQuery()
    .select('h.reason')
    .from(StatusHistory, 'h')
    .where("h.entityType = 'payout'")
    .andWhere('h.entityId = p.id')
    .andWhere("h.toStatus = 'rejected'")
    .limit(1)
    .getQuery();
  return query
    .innerJoin(PayoutEvent, 'e', `e.id = ${latest}`)
    .select('p.id', 'id')
    .addSelect('p.artisanId', 'artisanId')
    .addSelect('p.requestedById', 'requestedById')
    .addSelect('p.amountVnd', 'amountVnd')
    .addSelect('p.bankSnapshot', 'bankSnapshot')
    .addSelect('p.createdAt', 'createdAt')
    .addSelect('e.status', 'status')
    .addSelect('e.approvedById', 'approvedById')
    .addSelect('e.bankRefCode', 'bankRefCode')
    .addSelect('e.paidAt', 'paidAt')
    .addSelect(rejectReason, 'rejectReason');
}

interface Movement {
  id: string;
  kind: 'release' | 'withdraw' | 'withdraw_rejected';
  amountVnd: string;
  createdAt: Date;
  orderId: string | null;
  retailOrderId: string | null;
  tourBookingId: string | null;
  code: string | null;
  balanceVnd: string;
}

@Injectable()
export class PayoutsService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly escrow: EscrowService,
    private readonly factor: TwoFactorService,
    private readonly history: HistoryService,
    private readonly media: MediaService,
    private readonly clock: Clock,
    private readonly notifications: NotificationsService,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  private tx<T>(fn: (manager: EntityManager) => Promise<T>) {
    const manager = writeManager();
    return manager ? fn(manager) : this.database.transaction(fn);
  }

  async wallet(user: AuthUser) {
    const manager = this.database.manager;
    const { profile } = await resolveFarmProfile(manager, user);
    const wallet = await manager.findOne(FarmWallet, {
      select: {
        pendingEscrowVnd: true,
        availableBalanceVnd: true,
        totalWithdrawnVnd: true,
        version: true,
      },
      where: { artisanId: profile.id },
    });
    const payouts = await payoutView(manager)
      .where('p.artisanId = :artisanId', { artisanId: profile.id })
      .orderBy('p.createdAt', 'DESC')
      .limit(100)
      .getRawMany();
    const ledger = await manager
      .createQueryBuilder(EscrowLedgerEntry, 'l')
      .leftJoin(Allocation, 'a', 'a.id = l.allocationId')
      .leftJoin(RetailOrder, 'r', 'r.id = l.retailOrderId')
      .leftJoin(TourBooking, 'tb', 'tb.id = l.tourBookingId')
      .select('l.id', 'id')
      .addSelect('l.entryType', 'entryType')
      .addSelect('l.amountVnd', 'amountVnd')
      .addSelect('l.orderId', 'orderId')
      .addSelect('l.retailOrderId', 'retailOrderId')
      .addSelect('l.tourBookingId', 'tourBookingId')
      .addSelect('l.createdAt', 'createdAt')
      .where('COALESCE(a.artisanId, r.artisanId, tb.artisanId) = :artisanId', {
        artisanId: profile.id,
      })
      .orderBy('l.sequence', 'DESC')
      .limit(100)
      .getRawMany();
    const movements = await this.movements(manager, profile.id);
    // Chỉ trả 4 số cuối: đủ để nhà vườn nhận ra tài khoản đã được duyệt.
    const bank = await manager.findOne(ArtisanProfile, {
      select: { bankCode: true, bankAccountNumber: true, bankAccountHolder: true },
      where: { id: profile.id },
    });
    return {
      movements,
      bank:
        bank?.bankCode && bank.bankAccountNumber && bank.bankAccountHolder
          ? {
              code: bank.bankCode,
              accountLast4: bank.bankAccountNumber.slice(-4),
              holder: bank.bankAccountHolder,
            }
          : null,
      wallet: wallet ?? {
        pendingEscrowVnd: '0',
        availableBalanceVnd: '0',
        totalWithdrawnVnd: '0',
        version: 1,
      },
      payouts,
      ledger,
    };
  }

  /**
   * Số dư khả dụng chỉ đổi khi tiền hàng chuyển vào ví, khi tạo yêu cầu rút và khi yêu cầu bị từ chối.
   * Số dư sau từng dòng tính trên toàn bộ biến động (cộng dồn theo thứ tự thời điểm, loại, định danh) rồi mới
   * cắt 100 dòng mới nhất. Cộng dồn bằng BigInt ở đây để không phụ thuộc hàm cửa sổ của một hệ quản trị.
   */
  private async movements(manager: EntityManager, artisanId: string): Promise<Movement[]> {
    const releases = await manager
      .createQueryBuilder(EscrowLedgerEntry, 'l')
      .leftJoin(Allocation, 'a', 'a.id = l.allocationId')
      .leftJoin(RetailOrder, 'r', 'r.id = l.retailOrderId')
      .leftJoin(TourBooking, 'tb', 'tb.id = l.tourBookingId')
      .leftJoin(Order, 'o', 'o.id = l.orderId')
      .leftJoin(QuotationRequest, 'q', 'q.id = o.requestId')
      .select('l.id', 'id')
      .addSelect('l.amountVnd', 'amountVnd')
      .addSelect('l.createdAt', 'createdAt')
      .addSelect('l.sequence', 'tie')
      .addSelect('l.orderId', 'orderId')
      .addSelect('l.retailOrderId', 'retailOrderId')
      .addSelect('l.tourBookingId', 'tourBookingId')
      .addSelect('COALESCE(r.code, tb.code, q.code)', 'code')
      .where('COALESCE(a.artisanId, r.artisanId, tb.artisanId) = :artisanId', { artisanId })
      .andWhere("l.entryType = 'release_farm'")
      .andWhere('l.amountVnd > 0')
      .getRawMany<{
        id: string;
        amountVnd: string;
        createdAt: Date;
        tie: string;
        orderId: string | null;
        retailOrderId: string | null;
        tourBookingId: string | null;
        code: string | null;
      }>();
    const payoutEvents = await manager
      .createQueryBuilder(PayoutEvent, 'e')
      .innerJoin(Payout, 'p', 'p.id = e.payoutId')
      .select('e.id', 'id')
      .addSelect('e.status', 'status')
      .addSelect('e.createdAt', 'createdAt')
      .addSelect('p.amountVnd', 'amountVnd')
      .where('p.artisanId = :artisanId', { artisanId })
      .andWhere('e.status IN (:...statuses)', { statuses: ['requested', 'rejected'] })
      .getRawMany<{ id: string; status: string; createdAt: Date; amountVnd: string }>();
    const moves = [
      ...releases.map((row) => ({
        id: row.id,
        kind: 'release' as const,
        delta: BigInt(row.amountVnd),
        createdAt: row.createdAt,
        tie: BigInt(row.tie),
        orderId: row.orderId,
        retailOrderId: row.retailOrderId,
        tourBookingId: row.tourBookingId,
        code: row.code,
      })),
      ...payoutEvents.map((row) => ({
        id: `payout-${row.id}`,
        kind: row.status === 'requested' ? ('withdraw' as const) : ('withdraw_rejected' as const),
        delta: row.status === 'requested' ? -BigInt(row.amountVnd) : BigInt(row.amountVnd),
        createdAt: row.createdAt,
        tie: BigInt(row.id),
        orderId: null,
        retailOrderId: null,
        tourBookingId: null,
        code: null,
      })),
    ].sort(
      (x, y) =>
        x.createdAt.getTime() - y.createdAt.getTime() ||
        (x.kind < y.kind ? -1 : x.kind > y.kind ? 1 : 0) ||
        (x.tie < y.tie ? -1 : x.tie > y.tie ? 1 : 0),
    );
    let balance = 0n;
    return moves
      .map((move) => {
        balance += move.delta;
        return {
          id: move.id,
          kind: move.kind,
          amountVnd: move.delta.toString(),
          createdAt: move.createdAt,
          orderId: move.orderId,
          retailOrderId: move.retailOrderId,
          tourBookingId: move.tourBookingId,
          code: move.code,
          balanceVnd: balance.toString(),
        };
      })
      .reverse()
      .slice(0, 100);
  }

  async request(user: AuthUser, amount: string) {
    if (BigInt(amount) < 100_000n)
      throw conflict('Số tiền rút tối thiểu là 100.000 ₫.', 'PAYOUT_MINIMUM');
    return this.tx(async (manager) => {
      await this.factor.requireStepUp(user, manager);
      const { profile } = await resolveFarmProfile(manager, user);
      const farm = await manager.findOneOrFail(ArtisanProfile, {
        where: { id: profile.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!farm.bankCode || !farm.bankAccountNumber || !farm.bankAccountHolder)
        throw conflict('Nhà vườn cần tài khoản ngân hàng đã được BQL duyệt.');
      const wallet = await this.escrow.wallet(manager, profile.id);
      if (BigInt(wallet.availableBalanceVnd) < BigInt(amount))
        throw conflict('Số dư khả dụng không đủ.', 'INSUFFICIENT_WALLET_BALANCE');
      const bank = {
        bankCode: farm.bankCode,
        bankAccountNumber: farm.bankAccountNumber,
        bankAccountHolder: farm.bankAccountHolder,
      };
      const payout = await manager.save(
        manager.create(Payout, {
          artisanId: profile.id,
          requestedById: user.id,
          amountVnd: amount,
          bankSnapshot: bank,
        }),
      );
      await this.escrow.adjustWallet(manager, profile.id, { available: -BigInt(amount) });
      await this.event(manager, user, payout, 'requested');
      return { ...payout, status: 'requested' };
    });
  }

  private async event(
    manager: EntityManager,
    user: AuthUser,
    payout: Pick<PayoutRow, 'id'> & Partial<Pick<PayoutRow, 'approvedById' | 'status'>>,
    next: PayoutStatus,
    bankRef?: string,
    reason?: string,
  ) {
    const approvedBy = next === 'approved' ? user.id : (payout.approvedById ?? null);
    const paidAt = next === 'paid' ? this.clock.now() : null;
    const rowId = await insertIfAbsent(manager, PayoutEvent, {
      payoutId: payout.id,
      status: next,
      actorId: user.id,
      approvedById: approvedBy,
      bankRefCode: bankRef ?? null,
      paidAt,
    });
    if (!rowId)
      throw conflict('Mã giao dịch ngân hàng đã được sử dụng.', 'PAYOUT_BANK_REF_DUPLICATE');
    await this.history.record(manager, {
      entityType: 'payout',
      entityId: payout.id,
      from: payout.status ?? null,
      to: next,
      actorId: user.id,
      actorRole: user.role,
      reason,
    });
  }

  async transition(
    user: AuthUser,
    id: string,
    next: Exclude<PayoutStatus, 'requested'>,
    bankRef?: string,
    reason?: string,
  ) {
    return this.tx(async (manager) => {
      await this.factor.requireStepUp(user, manager, true);
      const stub = await manager.findOne(Payout, { select: { artisanId: true }, where: { id } });
      if (!stub) throw notFound('Không tìm thấy yêu cầu rút tiền.');
      await this.escrow.wallet(manager, stub.artisanId);
      const payout = await payoutView(manager).where('p.id = :id', { id }).getRawOne<PayoutRow>();
      if (!payout) throw notFound();
      if (payout.status === next) {
        if (next === 'paid' && payout.bankRefCode !== bankRef)
          throw conflict('Mã tham chiếu khác với giao dịch đã ghi nhận.');
        return payout;
      }
      if (
        (next === 'approved' && payout.status !== 'requested') ||
        (next === 'paid' && payout.status !== 'approved') ||
        (next === 'rejected' && !['requested', 'approved'].includes(payout.status))
      )
        throw conflict('Yêu cầu rút tiền đã đổi trạng thái.');
      if (next === 'paid' && !bankRef) throw forbidden('Cần mã giao dịch ngân hàng.');
      // Lý do chỉ có nghĩa khi từ chối; nhà vườn đọc lại trong ví.
      await this.event(
        manager,
        user,
        payout,
        next,
        bankRef,
        next === 'rejected' ? reason?.trim() || undefined : undefined,
      );
      if (next === 'paid') {
        await this.escrow.adjustWallet(manager, payout.artisanId, { withdrawn: payout.amountVnd });
        const farm = await manager.findOne(ArtisanProfile, {
          select: { accountId: true },
          where: { id: payout.artisanId },
        });
        if (farm) {
          await this.notifications.notify(manager, [farm.accountId], {
            type: 'payout.paid',
            title: `Đã giải ngân ${BigInt(payout.amountVnd).toLocaleString('vi-VN')} ₫ về tài khoản`,
            body: `Mã tham chiếu ngân hàng: ${bankRef}`,
            link: '/quan-ly/vi-tien',
          });
        }
      }
      if (next === 'rejected') {
        await this.escrow.adjustWallet(manager, payout.artisanId, { available: payout.amountVnd });
      }
      return (await payoutView(manager).where('p.id = :id', { id }).getRawOne<PayoutRow>())!;
    });
  }

  /**
   * Sổ giao dịch phân trang. Sổ là append-only: khi đối soát, ý định `initiated` được giữ nguyên và thêm một dòng
   * `settled` trỏ về nó (`intentId`). Ý định đã đối soát bị ẩn ở đây để một mã thanh toán không hiện hai lần với
   * hai trạng thái trái nhau.
   */
  async transactions(query: {
    status?: PaymentTransactionStatus;
    provider?: PaymentTransactionProvider;
    q?: string;
    page: number;
    pageSize: number;
  }) {
    const qb = this.database.manager.createQueryBuilder(PaymentTransaction, 'p');
    const settlement = qb
      .subQuery()
      .select('1')
      .from(PaymentTransaction, 's')
      .where('s.intentId = p.id')
      .getQuery();
    qb.where(`NOT EXISTS ${settlement}`);
    if (query.status) qb.andWhere('p.status = :status', { status: query.status });
    if (query.provider) qb.andWhere('p.provider = :provider', { provider: query.provider });
    if (query.q)
      qb.andWhere(this.dialect.accentInsensitiveLike('p.paymentRef', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    const [items, total] = await qb
      .orderBy('p.createdAt', 'DESC')
      .addOrderBy('p.id', 'DESC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    return { total, items };
  }

  async finance() {
    const manager = this.database.manager;
    const payments = await manager.find(PaymentTransaction, {
      order: { createdAt: 'DESC' },
      take: 100,
    });
    const manual = payments.filter((p) => p.provider === 'manual_bank' && p.status === 'initiated');
    const photos = await this.media.forOwners(
      BANK_PROOF,
      manual.map((item) => item.id),
    );
    // Việc đang chờ đứng trước để không bị đẩy khỏi 100 dòng bởi yêu cầu đã xử lý.
    const payouts = await payoutView(manager)
      .innerJoin(ArtisanProfile, 'f', 'f.id = p.artisanId')
      .addSelect('f.name', 'farmName')
      .orderBy("CASE WHEN e.status IN ('requested','approved') THEN 1 ELSE 0 END", 'DESC')
      .addOrderBy('p.createdAt', 'DESC')
      .limit(100)
      .getRawMany();
    const invoices = await manager.find(Invoice, {
      select: { id: true, invoiceNumber: true, amountVnd: true, orderId: true },
      where: { type: 'vat_request' },
      order: { invoiceNumber: 'DESC' },
      take: 100,
    });
    return {
      payments,
      manual: manual
        .filter((p) => !payments.some((entry) => entry.intentId === p.id))
        .map((item) => ({ ...item, proof: photos.get(item.id)?.[0] ?? null })),
      payouts,
      invoices,
    };
  }
}
