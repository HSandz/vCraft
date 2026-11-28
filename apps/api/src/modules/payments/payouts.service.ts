import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, notFound } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import { EscrowService } from './escrow.service.js';
import { BANK_PROOF } from './payments.service.js';

type PayoutStatus = 'requested' | 'approved' | 'paid' | 'rejected';
interface Payout {
  id: string;
  artisanId: string;
  amountVnd: string;
  status: PayoutStatus;
  approvedById: string | null;
  bankRefCode: string | null;
}

const payoutView = `SELECT p.*, e.status, e."approvedById", e."bankRefCode", e."paidAt" FROM payouts p
 JOIN LATERAL (SELECT * FROM payout_events WHERE "payoutId" = p.id ORDER BY id DESC LIMIT 1) e ON true`;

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
  ) {}

  private tx<T>(fn: (manager: EntityManager) => Promise<T>) {
    const manager = writeManager();
    return manager ? fn(manager) : this.database.transaction(fn);
  }

  async wallet(user: AuthUser) {
    const manager = this.database.manager;
    const { profile } = await resolveFarmProfile(manager, user);
    const [wallet] = await manager.query(
      'SELECT "pendingEscrowVnd","availableBalanceVnd","totalWithdrawnVnd",version FROM farm_wallets WHERE "artisanId" = $1',
      [profile.id],
    );
    const payouts = await manager.query(
      `${payoutView} WHERE p."artisanId" = $1 ORDER BY p."createdAt" DESC LIMIT 100`,
      [profile.id],
    );
    const ledger = await manager.query(
      `SELECT l.id,l."entryType",l."amountVnd",l."orderId",l."retailOrderId",l."tourBookingId",l."createdAt" FROM escrow_ledger l
       LEFT JOIN allocations a ON a.id = l."allocationId"
       LEFT JOIN retail_orders r ON r.id = l."retailOrderId"
       LEFT JOIN tour_bookings tb ON tb.id = l."tourBookingId"
       WHERE COALESCE(a."artisanId",r."artisanId",tb."artisanId") = $1 ORDER BY l.sequence DESC LIMIT 100`,
      [profile.id],
    );
    return {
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
      const [payout] = await manager.query<Payout[]>(
        'INSERT INTO payouts ("artisanId","requestedById","amountVnd","bankSnapshot") VALUES ($1,$2,$3,$4) RETURNING *',
        [profile.id, user.id, amount, bank],
      );
      await manager.query(
        'UPDATE farm_wallets SET "availableBalanceVnd" = "availableBalanceVnd" - $2, version = version + 1 WHERE "artisanId" = $1',
        [profile.id, amount],
      );
      await this.event(manager, user, payout!, 'requested');
      return { ...payout, status: 'requested' };
    });
  }

  private async event(
    manager: EntityManager,
    user: AuthUser,
    payout: Payout,
    next: PayoutStatus,
    bankRef?: string,
  ) {
    const approvedBy = next === 'approved' ? user.id : (payout.approvedById ?? null);
    const paidAt = next === 'paid' ? this.clock.now() : null;
    const [row] = await manager.query<{ id: string }[]>(
      `INSERT INTO payout_events ("payoutId",status,"actorId","approvedById","bankRefCode","paidAt")
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
      [payout.id, next, user.id, approvedBy, bankRef ?? null, paidAt],
    );
    if (!row)
      throw conflict('Mã giao dịch ngân hàng đã được sử dụng.', 'PAYOUT_BANK_REF_DUPLICATE');
    await this.history.record(manager, {
      entityType: 'payout',
      entityId: payout.id,
      from: payout.status ?? null,
      to: next,
      actorId: user.id,
      actorRole: user.role,
    });
  }

  async transition(
    user: AuthUser,
    id: string,
    next: Exclude<PayoutStatus, 'requested'>,
    bankRef?: string,
  ) {
    return this.tx(async (manager) => {
      await this.factor.requireStepUp(user, manager, true);
      const [stub] = await manager.query<{ artisanId: string }[]>(
        'SELECT "artisanId" FROM payouts WHERE id = $1',
        [id],
      );
      if (!stub) throw notFound('Không tìm thấy yêu cầu rút tiền.');
      await this.escrow.wallet(manager, stub.artisanId);
      const [payout] = await manager.query<Payout[]>(`${payoutView} WHERE p.id = $1`, [id]);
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
      await this.event(manager, user, payout, next, bankRef);
      if (next === 'paid') {
        await manager.query(
          'UPDATE farm_wallets SET "totalWithdrawnVnd" = "totalWithdrawnVnd" + $2, version = version + 1 WHERE "artisanId" = $1',
          [payout.artisanId, payout.amountVnd],
        );
        const [farm] = await manager.query<{ accountId: string }[]>(
          'SELECT "accountId" FROM artisan_profiles WHERE id = $1',
          [payout.artisanId],
        );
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
        await manager.query(
          'UPDATE farm_wallets SET "availableBalanceVnd" = "availableBalanceVnd" + $2, version = version + 1 WHERE "artisanId" = $1',
          [payout.artisanId, payout.amountVnd],
        );
      }
      const [updated] = await manager.query<Payout[]>(`${payoutView} WHERE p.id = $1`, [id]);
      return updated!;
    });
  }

  async finance() {
    const payments = await this.database.query<
      { id: string; provider: string; status: string; intentId: string | null }[]
    >('SELECT * FROM payment_transactions ORDER BY "createdAt" DESC LIMIT 100');
    const manual = payments.filter((p) => p.provider === 'manual_bank' && p.status === 'initiated');
    const photos = await this.media.forOwners(
      BANK_PROOF,
      manual.map((item) => item.id),
    );
    const payouts = await this.database.query(
      `${payoutView} ORDER BY p."createdAt" DESC LIMIT 100`,
    );
    const invoices = await this.database.query(
      `SELECT id,"invoiceNumber","amountVnd","orderId" FROM invoices WHERE type = 'vat_request' ORDER BY "invoiceNumber" DESC LIMIT 100`,
    );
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
