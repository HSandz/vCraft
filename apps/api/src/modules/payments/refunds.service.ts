import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { HOUR, RateLimiter } from '../auth/rate-limit.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import { Order } from '../orders/order.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailCheckoutGroup, RetailOrder } from '../retail/retail.entities.js';
import { TourBooking } from '../tourism/tourism.entities.js';
import {
  PaymentTransaction,
  RefundAccount,
  RefundPayout,
  type RefundMethod,
} from './payments.entities.js';

/** Khách nhận tiền hoàn, theo các phép nối của `refundQuery`. */
export const REFUND_BUYER = 'COALESCE(q.buyerId, g.buyerId, tb.buyerId)';
const ACCOUNT_LINK = '/tai-khoan?muc=hoan-tien';

export interface RefundAccountInput {
  bankCode: string;
  accountNumber: string;
  accountHolder: string;
}
export interface RefundCompletion {
  method: RefundMethod;
  bankReference: string;
  note?: string | null;
  /** Số tài khoản người chi đã nhìn thấy; lệch với tài khoản hiện tại thì không ghi. */
  accountNumber?: string;
}

interface RefundRow {
  id: string;
  amountVnd: string;
  provider: string;
  paymentRef: string;
  orderId: string | null;
  retailCheckoutGroupId: string | null;
  tourBookingId: string | null;
  createdAt: Date;
  requestCode: string | null;
  tourCode: string | null;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string;
  bankCode: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  payoutId: string | null;
  method: RefundMethod | null;
  bankReference: string | null;
  note: string | null;
  paidAt: Date | null;
  paidBankCode: string | null;
  paidAccountNumber: string | null;
  paidAccountHolder: string | null;
}

/**
 * Mọi khoản hoàn ở ba kênh: giao dịch `refund_pending` (bút toán nghĩa vụ, append-only) kèm khoản đã chi nếu
 * có. Chưa có dòng `refund_payouts` là còn nợ khách.
 */
export function refundQuery(manager: EntityManager) {
  return manager
    .createQueryBuilder(PaymentTransaction, 'p')
    .leftJoin(RefundPayout, 'rp', 'rp.paymentId = p.id')
    .leftJoin(Order, 'o', 'o.id = p.orderId')
    .leftJoin(QuotationRequest, 'q', 'q.id = o.requestId')
    .leftJoin(RetailCheckoutGroup, 'g', 'g.id = p.retailCheckoutGroupId')
    .leftJoin(TourBooking, 'tb', 'tb.id = p.tourBookingId')
    .where("p.status = 'refund_pending'");
}

export const pendingRefundCount = (manager: EntityManager) =>
  refundQuery(manager).andWhere('rp.id IS NULL').getCount();

export const buyerPendingRefundCount = (manager: EntityManager, buyerId: string) =>
  refundQuery(manager)
    .andWhere('rp.id IS NULL')
    .andWhere(`${REFUND_BUYER} = :buyerId`, { buyerId })
    .getCount();

/** Khoản đã chi theo mã giao dịch hoàn, để phần thanh toán và sổ giao dịch hiện "Đã hoàn". */
export async function refundPayoutsByPayment(manager: EntityManager, paymentIds: string[]) {
  const rows = paymentIds.length
    ? await manager.findBy(RefundPayout, { paymentId: In(paymentIds) })
    : [];
  return new Map(rows.map((row) => [row.paymentId, row]));
}

const money = (amount: string) => BigInt(amount).toLocaleString('vi-VN');

@Injectable()
export class RefundsService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly factor: TwoFactorService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly limiter: RateLimiter,
  ) {}

  private tx<T>(fn: (manager: EntityManager) => Promise<T>) {
    const manager = writeManager();
    return manager ? fn(manager) : this.database.transaction(fn);
  }

  async account(user: AuthUser) {
    const account = await this.database.manager.findOneBy(RefundAccount, { accountId: user.id });
    return { account };
  }

  async saveAccount(user: AuthUser, input: RefundAccountInput) {
    return this.tx(async (manager) => {
      await manager.upsert(
        RefundAccount,
        {
          accountId: user.id,
          bankCode: input.bankCode,
          accountNumber: input.accountNumber,
          accountHolder: input.accountHolder,
          updatedAt: this.clock.now(),
        },
        ['accountId'],
      );
      return { account: await manager.findOneByOrFail(RefundAccount, { accountId: user.id }) };
    });
  }

  async mine(user: AuthUser, page: number, pageSize: number) {
    const manager = this.database.manager;
    const query = refundQuery(manager).andWhere(`${REFUND_BUYER} = :buyerId`, { buyerId: user.id });
    const total = await query.getCount();
    const rows = await this.rows(
      query
        .orderBy('CASE WHEN rp.id IS NULL THEN 0 ELSE 1 END', 'ASC')
        .addOrderBy('p.createdAt', 'DESC')
        .addOrderBy('p.id', 'ASC'),
      page,
      pageSize,
    );
    return {
      total,
      pendingTotal: await buyerPendingRefundCount(manager, user.id),
      hasAccount: await manager.existsBy(RefundAccount, { accountId: user.id }),
      items: (await this.items(manager, rows)).map((item) => ({
        id: item.id,
        amountVnd: item.amountVnd,
        channel: item.channel,
        code: item.code,
        orderId: item.orderId,
        retailOrderId: item.retailOrderId,
        createdAt: item.createdAt,
        status: item.payout ? 'paid' : 'pending',
        paidAt: item.payout?.paidAt ?? null,
        method: item.payout?.method ?? null,
        bankReference: item.payout?.bankReference ?? null,
      })),
    };
  }

  async list(status: 'pending' | 'paid', page: number, pageSize: number) {
    const manager = this.database.manager;
    const query = refundQuery(manager).andWhere(
      status === 'paid' ? 'rp.id IS NOT NULL' : 'rp.id IS NULL',
    );
    const total = await query.getCount();
    // Chờ hoàn: cũ nhất trước. Đã hoàn: mới chi trước.
    if (status === 'paid') query.orderBy('rp.paidAt', 'DESC');
    else query.orderBy('p.createdAt', 'ASC');
    const rows = await this.rows(query.addOrderBy('p.id', 'ASC'), page, pageSize);
    return { total, items: await this.items(manager, rows) };
  }

  private rows(query: ReturnType<typeof refundQuery>, page: number, pageSize: number) {
    return query
      .innerJoin(Account, 'acc', `acc.id = ${REFUND_BUYER}`)
      .leftJoin(RefundAccount, 'ra', 'ra.accountId = acc.id')
      .select('p.id', 'id')
      .addSelect('p.amountVnd', 'amountVnd')
      .addSelect('p.provider', 'provider')
      .addSelect('p.paymentRef', 'paymentRef')
      .addSelect('p.orderId', 'orderId')
      .addSelect('p.retailCheckoutGroupId', 'retailCheckoutGroupId')
      .addSelect('p.tourBookingId', 'tourBookingId')
      .addSelect('p.createdAt', 'createdAt')
      .addSelect('q.code', 'requestCode')
      .addSelect('tb.code', 'tourCode')
      .addSelect('acc.fullName', 'buyerName')
      .addSelect('acc.email', 'buyerEmail')
      .addSelect('acc.phone', 'buyerPhone')
      .addSelect('ra.bankCode', 'bankCode')
      .addSelect('ra.accountNumber', 'accountNumber')
      .addSelect('ra.accountHolder', 'accountHolder')
      .addSelect('rp.id', 'payoutId')
      .addSelect('rp.method', 'method')
      .addSelect('rp.bankReference', 'bankReference')
      .addSelect('rp.note', 'note')
      .addSelect('rp.paidAt', 'paidAt')
      .addSelect('rp.bankCode', 'paidBankCode')
      .addSelect('rp.accountNumber', 'paidAccountNumber')
      .addSelect('rp.accountHolder', 'paidAccountHolder')
      .offset((page - 1) * pageSize)
      .limit(pageSize)
      .getRawMany<RefundRow>();
  }

  private async items(manager: EntityManager, rows: RefundRow[]) {
    const groupIds = rows.flatMap((row) => row.retailCheckoutGroupId ?? []);
    const retail = groupIds.length
      ? await manager.find(RetailOrder, {
          select: { id: true, code: true, checkoutGroupId: true },
          where: { checkoutGroupId: In(groupIds) },
          order: { code: 'ASC' },
        })
      : [];
    // Khoản hoàn ký quỹ đơn sỉ ghi `manual_bank`; cổng khách đã trả lấy từ các giao dịch đã đối soát của đơn.
    const orderIds = rows.flatMap((row) => row.orderId ?? []);
    const settled = orderIds.length
      ? await manager.find(PaymentTransaction, {
          select: { orderId: true, provider: true },
          where: { orderId: In(orderIds), status: 'settled' },
        })
      : [];
    return rows.map((row) => {
      // Một đợt thanh toán có thể gồm nhiều vườn. Chỉ mở trực tiếp đơn khớp
      // tham chiếu do RetailSettlementService ghi cho khoản hoàn cụ thể.
      const group = retail.filter((order) => order.checkoutGroupId === row.retailCheckoutGroupId);
      const retailOrder = group.find((order) => row.paymentRef === `VBLOOM-${order.code}`);
      const retailCode = retailOrder?.code ?? (group.map((order) => order.code).join(', ') || null);
      const origins = row.orderId
        ? settled.filter((entry) => entry.orderId === row.orderId).map((entry) => entry.provider)
        : [];
      return {
        id: row.id,
        amountVnd: row.amountVnd,
        channel: row.orderId ? 'wholesale' : row.tourBookingId ? 'tour' : 'retail',
        code: row.requestCode ?? row.tourCode ?? retailCode ?? row.paymentRef,
        paymentRef: row.paymentRef,
        orderId: row.orderId,
        retailOrderId: retailOrder?.id ?? null,
        originProviders: origins.length ? [...new Set(origins)] : [row.provider],
        createdAt: row.createdAt,
        customer: { name: row.buyerName, email: row.buyerEmail, phone: row.buyerPhone },
        account: row.accountNumber
          ? {
              bankCode: row.bankCode!,
              accountNumber: row.accountNumber,
              accountHolder: row.accountHolder!,
            }
          : null,
        payout: row.payoutId
          ? {
              method: row.method!,
              bankReference: row.bankReference!,
              note: row.note,
              paidAt: row.paidAt!,
              bankCode: row.paidBankCode,
              accountNumber: row.paidAccountNumber,
              accountHolder: row.paidAccountHolder,
            }
          : null,
      };
    });
  }

  /** Khóa dòng giao dịch hoàn (không sửa nó) để hai lần chi cùng một khoản xếp hàng. */
  private async lockRefund(manager: EntityManager, id: string) {
    const payment = await manager.findOne(PaymentTransaction, {
      where: { id, status: 'refund_pending' },
      lock: { mode: 'pessimistic_write' },
    });
    if (!payment) throw notFound('Không tìm thấy khoản hoàn tiền.');
    return payment;
  }

  private async buyerId(manager: EntityManager, id: string) {
    const row = await refundQuery(manager)
      .andWhere('p.id = :id', { id })
      .select(REFUND_BUYER, 'buyerId')
      .getRawOne<{ buyerId: string }>();
    return row!.buyerId;
  }

  async complete(user: AuthUser, id: string, input: RefundCompletion) {
    return this.tx(async (manager) => {
      await this.factor.requireStepUp(user, manager, true);
      const payment = await this.lockRefund(manager, id);
      const past = await manager.findOneBy(RefundPayout, { paymentId: id });
      if (past) {
        if (past.method !== input.method || past.bankReference !== input.bankReference)
          throw conflict('Khoản này đã được ghi nhận hoàn.', 'REFUND_ALREADY_PAID');
        return past;
      }
      if (input.method === 'gateway' && payment.provider === 'cod')
        throw conflict(
          'Đơn thu hộ không qua cổng, hãy chuyển khoản cho khách.',
          'REFUND_METHOD_INVALID',
        );
      const buyerId = await this.buyerId(manager, id);
      let account: RefundAccount | null = null;
      if (input.method === 'bank_transfer') {
        account = await manager.findOne(RefundAccount, {
          where: { accountId: buyerId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!account)
          throw conflict('Khách chưa khai tài khoản nhận hoàn.', 'REFUND_ACCOUNT_MISSING');
        if (input.accountNumber && input.accountNumber !== account.accountNumber)
          throw conflict(
            'Khách vừa đổi tài khoản nhận hoàn. Tải lại trang để kiểm tra.',
            'REFUND_ACCOUNT_CHANGED',
          );
      }
      const saved = await manager.save(
        manager.create(RefundPayout, {
          paymentId: id,
          method: input.method,
          bankReference: input.bankReference,
          note: input.note?.trim() || null,
          bankCode: account?.bankCode ?? null,
          accountNumber: account?.accountNumber ?? null,
          accountHolder: account?.accountHolder ?? null,
          paidById: user.id,
          paidAt: this.clock.now(),
        }),
      );
      await this.history.record(manager, {
        entityType: 'payment',
        entityId: id,
        from: 'refund_pending',
        to: 'refunded',
        actorId: user.id,
        actorRole: user.role,
      });
      await this.notifications.notify(manager, [buyerId], {
        type: 'refund.paid',
        title: `Đã hoàn ${money(payment.amountVnd)} đ`,
        body: `Mã tham chiếu: ${input.bankReference}`,
        link: ACCOUNT_LINK,
      });
      return saved;
    });
  }

  /** Nhắc khách khai tài khoản; mỗi khách nhiều nhất một lần trong 24 giờ, dù còn nhiều khoản. */
  async requestAccount(id: string) {
    await this.tx(async (manager) => {
      const payment = await this.lockRefund(manager, id);
      if (await manager.existsBy(RefundPayout, { paymentId: id }))
        throw conflict('Khoản này đã được ghi nhận hoàn.', 'REFUND_ALREADY_PAID');
      const buyerId = await this.buyerId(manager, id);
      if (await manager.existsBy(RefundAccount, { accountId: buyerId }))
        throw conflict('Khách đã khai tài khoản nhận hoàn.', 'REFUND_ACCOUNT_EXISTS');
      await this.limiter.hit(manager, `refund-remind:${buyerId}`, 1, 24 * HOUR, this.clock.now());
      await this.notifications.notify(manager, [buyerId], {
        type: 'refund.account_requested',
        title: `Khai tài khoản để nhận hoàn ${money(payment.amountVnd)} đ`,
        body: 'Ban quản lý cần số tài khoản ngân hàng của bạn để chuyển tiền hoàn.',
        link: ACCOUNT_LINK,
      });
    });
  }
}
