import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, IsNull, MoreThan, Not } from 'typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, invalid, notFound } from '../../common/http.js';
import { writeManager } from '../operations/idempotency.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmStaff } from '../artisans/farm-staff.entity.js';
import { NotificationOutbox, NotificationPreference } from '../notifications/outbox.entities.js';
import { Order, Allocation } from '../orders/order.entities.js';
import { FarmWallet, Payout, PayoutEvent, RefundAccount } from '../payments/payments.entities.js';
import { buyerPendingRefundCount } from '../payments/refunds.service.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { Cart, RetailOrder } from '../retail/retail.entities.js';
import type { RetailOrderStatus } from '../retail/retail.entities.js';
import { Review } from '../reviews/review.entities.js';
import { TourBooking, TourExperience } from '../tourism/tourism.entities.js';
import type { TourBookingStatus } from '../tourism/tourism.entities.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Account } from './account.entity.js';
import { AccountFactor, EmailVerificationToken } from './auth-extras.entities.js';
import { PasswordResetToken } from './password-reset.entity.js';
import { BusinessProfile, SavedAddress } from './profile.entity.js';
import { Session } from './session.entity.js';
import type { AuthUser } from './auth.types.js';
import { hashPassword, verifyPassword } from './password.js';
import { TwoFactorService } from './two-factor.service.js';

const RETAIL_FINISHED: RetailOrderStatus[] = ['completed', 'refunded', 'cancelled'];
const TOUR_ACTIVE: TourBookingStatus[] = ['pending_payment', 'confirmed', 'checked_in'];

@Injectable()
export class PrivacyService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly clock: Clock,
    private readonly history: HistoryService,
    private readonly factor: TwoFactorService,
  ) {}

  async exportPersonalData(accountId: string) {
    const account = await this.db.getRepository(Account).findOne({
      where: { id: accountId },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
        role: true,
        status: true,
        fullName: true,
        phone: true,
        organization: true,
        privacyConsentAt: true,
        anonymizedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    if (!account) {
      throw notFound('Không tìm thấy tài khoản.');
    }

    const [
      addresses,
      businessProfile,
      farmProfile,
      notificationPreferences,
      wholesaleRequests,
      retailOrders,
      tourBookings,
      reviews,
      refundAccount,
    ] = await Promise.all([
      this.db.getRepository(SavedAddress).find({
        where: { accountId },
        select: {
          id: true,
          label: true,
          recipientName: true,
          recipientPhone: true,
          address: true,
          ward: true,
          district: true,
          province: true,
          lat: true,
          lng: true,
          isDefault: true,
        },
      }),
      this.db.getRepository(BusinessProfile).findOne({
        where: { accountId },
        select: { companyName: true, taxCode: true, billingAddress: true, invoiceEmail: true },
      }),
      this.db.getRepository(ArtisanProfile).findOne({
        where: { accountId },
        select: {
          id: true,
          slug: true,
          ownerName: true,
          name: true,
          address: true,
          bankCode: true,
          bankAccountNumber: true,
          bankAccountHolder: true,
          story: true,
          foundedYear: true,
          visitNotes: true,
          createdAt: true,
        },
      }),
      this.db.getRepository(NotificationPreference).findOne({
        where: { accountId },
        select: {
          emailOrders: true,
          emailDisputes: true,
          emailPayouts: true,
          emailMarketing: true,
          zaloOrders: true,
          zaloUrgent: true,
          updatedAt: true,
        },
      }),
      this.db.getRepository(QuotationRequest).find({
        where: { buyerId: accountId },
        select: {
          id: true,
          code: true,
          title: true,
          status: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          deliveryAddress: true,
          createdAt: true,
        },
        order: { createdAt: 'DESC' },
        take: 100,
      }),
      this.db.getRepository(RetailOrder).find({
        where: { buyerId: accountId },
        select: {
          id: true,
          code: true,
          status: true,
          paymentMethod: true,
          subtotalVnd: true,
          shippingFeeVnd: true,
          totalVnd: true,
          deliveryAddressSnapshot: true,
          createdAt: true,
        },
        order: { createdAt: 'DESC' },
        take: 100,
      }),
      this.db.getRepository(TourBooking).find({
        where: { buyerId: accountId },
        select: {
          id: true,
          code: true,
          status: true,
          guests: true,
          totalVnd: true,
          checkedInAt: true,
          completedAt: true,
          reportedAt: true,
          reportReason: true,
          reportResolution: true,
          createdAt: true,
        },
        order: { createdAt: 'DESC' },
        take: 100,
      }),
      this.db.getRepository(Review).find({
        where: { buyerId: accountId },
        select: {
          id: true,
          overallRating: true,
          comment: true,
          artisanId: true,
          retailOrderId: true,
          tourBookingId: true,
          createdAt: true,
        },
        order: { createdAt: 'DESC' },
        take: 100,
      }),
      this.db.getRepository(RefundAccount).findOneBy({ accountId }),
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
      refundAccount,
    };
  }

  private async hasActiveObligations(manager: EntityManager, accountId: string): Promise<boolean> {
    const buyerActive =
      (await manager.exists(QuotationRequest, {
        where: { buyerId: accountId, status: In(['sent', 'bidding', 'accepted', 'in_production']) },
      })) ||
      (await manager
        .createQueryBuilder(Order, 'o')
        .innerJoin(QuotationRequest, 'qr', 'qr.id = o.requestId')
        .where('qr.buyerId = :accountId', { accountId })
        .andWhere('o.status IN (:...statuses)', {
          statuses: ['awaiting_deposit', 'in_production', 'delivered', 'disputed'],
        })
        .getExists()) ||
      (await manager.exists(Dispute, { where: { buyerId: accountId, status: Not('closed') } })) ||
      (await manager.exists(RetailOrder, {
        where: { buyerId: accountId, status: Not(In(RETAIL_FINISHED)) },
      })) ||
      (await manager.exists(TourBooking, {
        where: { buyerId: accountId, status: In(TOUR_ACTIVE) },
      })) ||
      (await buyerPendingRefundCount(manager, accountId)) > 0;
    if (buyerActive) return true;

    const farm = await manager.findOne(ArtisanProfile, {
      where: { accountId },
      select: { id: true },
    });
    if (!farm) return false;
    const artisanId = farm.id;

    return (
      (await manager.exists(FarmWallet, {
        where: [
          { artisanId, pendingEscrowVnd: MoreThan('0') },
          // Số âm là phí sàn còn nợ, cũng phải tất toán trước khi ẩn danh.
          { artisanId, availableBalanceVnd: Not('0') },
        ],
      })) ||
      (await manager
        .createQueryBuilder(Payout, 'p')
        .where('p.artisanId = :artisanId', { artisanId })
        .andWhere((qb) => {
          const settled = qb
            .subQuery()
            .select('1')
            .from(PayoutEvent, 'pe')
            .where('pe.payoutId = p.id')
            .andWhere('pe.status IN (:...settled)')
            .getQuery();
          return `NOT EXISTS ${settled}`;
        })
        .setParameter('settled', ['paid', 'rejected'])
        .getExists()) ||
      (await manager.exists(Allocation, {
        where: { artisanId, status: Not(In(['confirmed', 'reallocated', 'cancelled'])) },
      })) ||
      (await manager.exists(RetailOrder, {
        where: { artisanId, status: Not(In(RETAIL_FINISHED)) },
      })) ||
      (await manager.exists(TourBooking, { where: { artisanId, status: In(TOUR_ACTIVE) } })) ||
      (await manager
        .createQueryBuilder(Dispute, 'd')
        .leftJoin(Allocation, 'a', 'a.id = d.allocationId')
        .leftJoin(RetailOrder, 'ro', 'ro.id = d.retailOrderId')
        .where('(a.artisanId = :artisanId OR ro.artisanId = :artisanId)', { artisanId })
        .andWhere("d.status <> 'closed'")
        .getExists())
    );
  }

  /**
   * Yêu cầu báo giá không thành đơn không phải chứng từ kế toán: thay thông tin liên hệ và địa chỉ bằng giá
   * trị trung tính (ràng buộc yêu cầu đã gửi không cho để trống). Yêu cầu đã thành đơn giữ nguyên.
   */
  private async scrubUnorderedRequests(manager: EntityManager, buyerId: string, email: string) {
    const requests = await manager.find(QuotationRequest, {
      select: { id: true },
      where: { buyerId },
    });
    if (!requests.length) return;
    const ordered = new Set(
      (
        await manager.find(Order, {
          select: { requestId: true },
          where: { requestId: In(requests.map((request) => request.id)) },
        })
      ).map((order) => order.requestId),
    );
    const ids = requests.map((request) => request.id).filter((id) => !ordered.has(id));
    if (!ids.length) return;
    await manager.update(
      QuotationRequest,
      { id: In(ids) },
      { contactName: 'Đã ẩn danh', contactPhone: '0000000000', contactEmail: email },
    );
    await manager.update(
      QuotationRequest,
      { id: In(ids), deliveryAddress: Not(IsNull()) },
      { deliveryAddress: 'Đã ẩn danh' },
    );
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
      const factor = await manager.findOne(AccountFactor, {
        where: { accountId: account.id },
        select: { accountId: true, enabledAt: true },
      });
      if (factor?.enabledAt) {
        await this.factor.requireStepUp(user, manager, true);
      }

      if (await this.hasActiveObligations(manager, account.id)) {
        throw conflict(
          'Tài khoản còn đơn hàng, số dư ví, khoản hoàn tiền, khiếu nại hoặc vé tham quan chưa hoàn tất.',
          'ACTIVE_OBLIGATIONS',
        );
      }

      const previousStatus = account.status;
      const unusablePasswordHash = await hashPassword(randomBytes(24).toString('hex'));
      const anonymizedEmail = `deleted-${account.id}@anonymized.vbloom.invalid`;

      await manager.update(
        Account,
        { id: account.id },
        {
          email: anonymizedEmail,
          phone: '0000000000',
          fullName: 'Người dùng đã ẩn danh',
          organization: null,
          status: 'suspended',
          statusReason: 'Ẩn danh theo yêu cầu quyền riêng tư (NĐ 13/2023/NĐ-CP)',
          passwordHash: unusablePasswordHash,
          anonymizedAt: now,
          updatedAt: now,
        },
      );

      const farm = await manager.findOne(ArtisanProfile, {
        where: { accountId: account.id },
        select: { id: true },
      });
      if (farm) {
        await manager.update(
          ArtisanProfile,
          { accountId: account.id },
          {
            ownerName: 'Hộ trồng hoa đã ẩn danh',
            bankCode: null,
            bankAccountNumber: null,
            bankAccountHolder: null,
            publicReady: false,
            updatedAt: now,
          },
        );
        await manager.update(
          TourExperience,
          { artisanId: farm.id, status: 'active' },
          { status: 'paused', version: () => 'version + 1', updatedAt: now },
        );
        await manager.update(
          FarmStaff,
          { artisanId: farm.id, revokedAt: IsNull() },
          { revokedAt: now },
        );
        const staffAccountIds = (
          await manager
            .getRepository(FarmStaff)
            .find({ where: { artisanId: farm.id }, select: { id: true, accountId: true } })
        ).map((staff) => staff.accountId);
        if (staffAccountIds.length > 0) {
          await manager.delete(Session, { accountId: In(staffAccountIds) });
        }
      }

      await manager.delete(SavedAddress, { accountId: account.id });
      await manager.delete(BusinessProfile, { accountId: account.id });
      await manager.delete(Session, { accountId: account.id });
      await manager.delete(PasswordResetToken, { accountId: account.id });
      await manager.delete(AccountFactor, { accountId: account.id });
      await manager.delete(EmailVerificationToken, { accountId: account.id });
      await manager.delete(RefundAccount, { accountId: account.id });
      await this.scrubUnorderedRequests(manager, account.id, anonymizedEmail);
      await manager.delete(Cart, { accountId: account.id });
      await manager.delete(NotificationPreference, { accountId: account.id });
      await manager.delete(NotificationOutbox, {
        accountId: account.id,
        status: In(['pending', 'failed']),
      });
      await manager.update(
        FarmStaff,
        { accountId: account.id, revokedAt: IsNull() },
        { revokedAt: now },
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
