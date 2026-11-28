import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, invalid, notFound } from '../../common/http.js';
import { writeManager } from '../operations/idempotency.js';
import { Account } from './account.entity.js';
import type { AuthUser } from './auth.types.js';
import { hashPassword, verifyPassword } from './password.js';
import { TwoFactorService } from './two-factor.service.js';

@Injectable()
export class PrivacyService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly factor: TwoFactorService,
  ) {}

  async exportPersonalData(accountId: string) {
    const [account] = (await this.db.query(
      `SELECT id, email, "emailVerifiedAt", role, status, "fullName", phone, organization,
              "privacyConsentAt", "anonymizedAt", "createdAt", "updatedAt"
       FROM accounts WHERE id = $1`,
      [accountId],
    )) as Record<string, unknown>[];
    if (!account) {
      throw notFound('Không tìm thấy tài khoản.');
    }

    const [
      addresses,
      [businessProfile],
      [farmProfile],
      [notificationPreferences],
      wholesaleRequests,
      retailOrders,
      tourBookings,
      reviews,
    ] = await Promise.all([
      this.db.query(
        `SELECT id, label, "recipientName", "recipientPhone", address, ward, district, "isDefault"
         FROM saved_addresses WHERE "accountId" = $1`,
        [accountId],
      ),
      this.db.query(
        `SELECT "companyName", "taxCode", "billingAddress", "invoiceEmail"
         FROM business_profiles WHERE "accountId" = $1`,
        [accountId],
      ),
      this.db.query(
        `SELECT id, slug, "ownerName", name, address, "bankCode", "bankAccountNumber",
                "bankAccountHolder", story, "foundedYear", "visitNotes", "createdAt"
         FROM artisan_profiles WHERE "accountId" = $1`,
        [accountId],
      ),
      this.db.query(
        `SELECT "emailOrders", "emailDisputes", "emailPayouts", "emailMarketing",
                "zaloOrders", "zaloUrgent", "updatedAt"
         FROM notification_preferences WHERE "accountId" = $1`,
        [accountId],
      ),
      this.db.query(
        `SELECT id, code, title, status, "contactName", "contactPhone", "contactEmail",
                "deliveryAddress", "createdAt"
         FROM quotation_requests WHERE "buyerId" = $1 ORDER BY "createdAt" DESC LIMIT 100`,
        [accountId],
      ),
      this.db.query(
        `SELECT id, code, status, "paymentMethod", "subtotalVnd"::text, "shippingFeeVnd"::text,
                "totalVnd"::text, "deliveryAddressSnapshot", "createdAt"
         FROM retail_orders WHERE "buyerId" = $1 ORDER BY "createdAt" DESC LIMIT 100`,
        [accountId],
      ),
      this.db.query(
        `SELECT id, code, status, guests, "totalVnd"::text, "checkedInAt", "completedAt", "createdAt"
         FROM tour_bookings WHERE "buyerId" = $1 ORDER BY "createdAt" DESC LIMIT 100`,
        [accountId],
      ),
      this.db.query(
        `SELECT id, "overallRating", comment, "artisanId", "retailOrderId", "tourBookingId", "createdAt"
         FROM reviews WHERE "buyerId" = $1 ORDER BY "createdAt" DESC LIMIT 100`,
        [accountId],
      ),
    ]);

    return {
      exportedAt: this.clock.now().toISOString(),
      regulation: 'Nghị định 13/2023/NĐ-CP',
      account,
      addresses,
      businessProfile: businessProfile ?? null,
      farmProfile: farmProfile ?? null,
      notificationPreferences: notificationPreferences ?? null,
      wholesaleRequests,
      retailOrders,
      tourBookings,
      reviews,
    };
  }

  private async hasActiveObligations(manager: EntityManager, accountId: string): Promise<boolean> {
    const [row] = (await manager.query(
      `SELECT (
        EXISTS (
          SELECT 1 FROM quotation_requests
          WHERE "buyerId" = $1 AND status IN ('sent','bidding','accepted','in_production')
        ) OR EXISTS (
          SELECT 1 FROM orders o
          JOIN quotation_requests qr ON qr.id = o."requestId"
          WHERE qr."buyerId" = $1 AND o.status IN ('awaiting_deposit','in_production','delivered','disputed')
        ) OR EXISTS (
          SELECT 1 FROM disputes
          WHERE "buyerId" = $1 AND status <> 'closed'
        ) OR EXISTS (
          SELECT 1 FROM retail_orders
          WHERE "buyerId" = $1 AND status NOT IN ('completed','refunded','cancelled')
        ) OR EXISTS (
          SELECT 1 FROM tour_bookings
          WHERE "buyerId" = $1 AND status IN ('pending_payment','confirmed','checked_in')
        )
      ) AS "buyerActive"`,
      [accountId],
    )) as { buyerActive: boolean }[];
    if (row?.buyerActive) return true;

    const [farm] = await manager.query<{ id: string }[]>(
      `SELECT id FROM artisan_profiles WHERE "accountId" = $1`,
      [accountId],
    );
    if (!farm) return false;

    const [farmRow] = (await manager.query(
      `SELECT (
        EXISTS (
          SELECT 1 FROM farm_wallets
          WHERE "artisanId" = $1 AND ("pendingEscrowVnd" > 0 OR "availableBalanceVnd" > 0)
        ) OR EXISTS (
          SELECT 1 FROM payouts p
          WHERE p."artisanId" = $1
            AND NOT EXISTS (
              SELECT 1 FROM payout_events pe
              WHERE pe."payoutId" = p.id AND pe.status IN ('paid','rejected')
            )
        ) OR EXISTS (
          SELECT 1 FROM allocations
          WHERE "artisanId" = $1 AND status NOT IN ('confirmed','reallocated','cancelled')
        ) OR EXISTS (
          SELECT 1 FROM retail_orders
          WHERE "artisanId" = $1 AND status NOT IN ('completed','refunded','cancelled')
        ) OR EXISTS (
          SELECT 1 FROM tour_bookings
          WHERE "artisanId" = $1 AND status IN ('pending_payment','confirmed','checked_in')
        ) OR EXISTS (
          SELECT 1 FROM disputes d
          LEFT JOIN allocations a ON a.id = d."allocationId"
          LEFT JOIN retail_orders ro ON ro.id = d."retailOrderId"
          WHERE (a."artisanId" = $1 OR ro."artisanId" = $1)
            AND d.status <> 'closed'
        )
      ) AS "farmActive"`,
      [farm.id],
    )) as { farmActive: boolean }[];

    return Boolean(farmRow?.farmActive);
  }

  async anonymizeAccount(user: AuthUser, dto: { currentPassword: string; confirm: boolean }) {
    if (!dto.confirm) {
      throw invalid({ confirm: ['Vui lòng xác nhận yêu cầu ẩn danh tài khoản.'] });
    }
    const now = this.clock.now();
    const work = async (manager: EntityManager) => {
      const account = await manager.findOne(Account, {
        where: { id: user.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account) {
        throw notFound('Không tìm thấy tài khoản.');
      }
      if (account.anonymizedAt) {
        throw conflict('Tài khoản đã được ẩn danh trước đó.');
      }
      if (!(await verifyPassword(account.passwordHash, dto.currentPassword))) {
        throw invalid({ currentPassword: ['Mật khẩu hiện tại không đúng.'] });
      }
      const [factor] = await manager.query<{ enabledAt: Date | null }[]>(
        `SELECT "enabledAt" FROM account_factors WHERE "accountId" = $1`,
        [account.id],
      );
      if (factor?.enabledAt) {
        await this.factor.requireStepUp(user, manager, true);
      }

      if (await this.hasActiveObligations(manager, account.id)) {
        throw conflict(
          'Tài khoản còn đơn hàng, số dư ví, khiếu nại hoặc vé tham quan chưa hoàn tất.',
          'ACTIVE_OBLIGATIONS',
        );
      }

      const previousStatus = account.status;
      const unusablePasswordHash = await hashPassword(randomBytes(24).toString('hex'));
      const anonymizedEmail = `deleted-${account.id}@anonymized.vbloom.invalid`;

      await manager.query(
        `UPDATE accounts
         SET email = $2,
             phone = '0000000000',
             "fullName" = 'Người dùng đã ẩn danh',
             organization = NULL,
             status = 'suspended',
             "statusReason" = 'Ẩn danh theo yêu cầu quyền riêng tư (NĐ 13/2023/NĐ-CP)',
             "passwordHash" = $3,
             "anonymizedAt" = $4,
             "updatedAt" = $5
         WHERE id = $1`,
        [account.id, anonymizedEmail, unusablePasswordHash, now, now],
      );

      const [farms] = (await manager.query(
        `UPDATE artisan_profiles
         SET "ownerName" = 'Hộ trồng hoa đã ẩn danh',
             "bankCode" = NULL,
             "bankAccountNumber" = NULL,
             "bankAccountHolder" = NULL,
             "publicReady" = false,
             "updatedAt" = $2
         WHERE "accountId" = $1
         RETURNING id`,
        [account.id, now],
      )) as [{ id: string }[], number];
      const farm = farms?.[0];
      if (farm) {
        await manager.query(
          `UPDATE tour_experiences
           SET status = 'paused', version = version + 1, "updatedAt" = $2
           WHERE "artisanId" = $1 AND status = 'active'`,
          [farm.id, now],
        );
        await manager.query(
          `UPDATE farm_staff
           SET "revokedAt" = COALESCE("revokedAt", $2)
           WHERE "artisanId" = $1`,
          [farm.id, now],
        );
        await manager.query(
          `DELETE FROM sessions s
           USING farm_staff fs
           WHERE fs."artisanId" = $1 AND s."accountId" = fs."accountId"`,
          [farm.id],
        );
      }

      await manager.query(`DELETE FROM saved_addresses WHERE "accountId" = $1`, [account.id]);
      await manager.query(`DELETE FROM business_profiles WHERE "accountId" = $1`, [account.id]);
      await manager.query(`DELETE FROM sessions WHERE "accountId" = $1`, [account.id]);
      await manager.query(`DELETE FROM password_reset_tokens WHERE "accountId" = $1`, [account.id]);
      await manager.query(`DELETE FROM account_factors WHERE "accountId" = $1`, [account.id]);
      await manager.query(`DELETE FROM carts WHERE "accountId" = $1`, [account.id]);
      await manager.query(`DELETE FROM notification_preferences WHERE "accountId" = $1`, [
        account.id,
      ]);
      await manager.query(
        `DELETE FROM notification_outbox WHERE "accountId" = $1 AND status IN ('pending','failed')`,
        [account.id],
      );
      await manager.query(
        `UPDATE farm_staff SET "revokedAt" = COALESCE("revokedAt", $2) WHERE "accountId" = $1`,
        [account.id, now],
      );

      await this.history.record(manager, {
        entityType: 'account',
        entityId: account.id,
        from: previousStatus,
        to: 'suspended',
        actorId: user.id,
        actorRole: user.role,
        reason: 'decree_13_anonymize',
      });

      return {
        anonymized: true,
        anonymizedAt: now.toISOString(),
        email: anonymizedEmail,
      };
    };
    const active = writeManager();
    return active ? work(active) : this.db.transaction(work);
  }
}
