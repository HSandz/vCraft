import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, type DataSource, type ObjectLiteral, type SelectQueryBuilder } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmChangeRequest } from '../artisans/farm-change-request.entity.js';
import type { Role } from '../auth/account.entity.js';
import { Account } from '../auth/account.entity.js';
import { COORDINATOR_ROLES, FINANCE_ROLES, MODERATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { MediaFile } from '../media/media.entity.js';
import { OrderComplaint } from '../orders/complaint.entity.js';
import { artisanQueueOrder } from '../artisans/artisan-moderation.service.js';
import { lateOrderOrder, lateOrderWhere } from '../orders/order-query.service.js';
import { Allocation, Order } from '../orders/order.entities.js';
import { PaymentTransaction } from '../payments/payments.entities.js';
import { BANK_PROOF } from '../payments/payments.service.js';
import { payoutView } from '../payments/payouts.service.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { coordinationOrder, coordinationWhere } from '../quotations/request-rules.js';
import { RetailOrder } from '../retail/retail.entities.js';

/** Số việc mỗi nhóm trả về; `total` vẫn đếm đủ. */
const TOP = 5;

/** `/api/admin/complaints` chỉ mở cho BQL (`@Roles('admin')`, gồm cả super_admin). */
const COMPLAINT_ROLES = ['admin', 'super_admin'] as const;

interface WorkItem {
  id: string;
  title: string;
  subtitle: string | null;
  at: string;
  dueOn: string | null;
}
interface WorkGroup {
  total: number;
  items: WorkItem[];
}

const item = (
  id: string,
  title: string,
  subtitle: string | null,
  at: Date,
  dueOn: string | null = null,
): WorkItem => ({ id, title, subtitle, at: at.toISOString(), dueOn });

const money = (amount: string) => `${BigInt(amount).toLocaleString('vi-VN')}\u00a0đ`;
const joined = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');

const CHANGE_LABELS: [string, string[]][] = [
  ['tên', ['name']],
  ['địa chỉ', ['address']],
  ['vị trí', ['lat', 'lng', 'outsideArea']],
  ['tài khoản ngân hàng', ['bankCode', 'bankAccountNumber', 'bankAccountHolder']],
];

/** Đếm cả nhóm và lấy vài việc chờ lâu nhất; các phép nối của `qb` phải là nhiều-một. */
async function top<T extends ObjectLiteral>(qb: SelectQueryBuilder<T>) {
  const [total, rows] = await Promise.all([qb.getCount(), qb.clone().limit(TOP).getMany()]);
  return { total, rows };
}

/**
 * Việc đang chờ BQL, chỉ đọc. Mỗi vai trò chỉ nhận các nhóm mình được xử lý; điều kiện của từng nhóm trùng
 * với màn hình xử lý tương ứng.
 */
@Injectable()
export class AdminWorkService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
  ) {}

  async get(role: Role) {
    const groups: [readonly Role[], string, () => Promise<WorkGroup>][] = [
      [MODERATOR_ROLES, 'pendingArtisans', () => this.pendingArtisans()],
      [MODERATOR_ROLES, 'changeRequests', () => this.changeRequests()],
      [COORDINATOR_ROLES, 'coordination', () => this.coordination()],
      [COORDINATOR_ROLES, 'lateOrders', () => this.lateOrders()],
      [COORDINATOR_ROLES, 'disputes', () => this.disputes('under_mediation')],
      [COORDINATOR_ROLES, 'retailDisputes', () => this.retailDisputes('under_mediation')],
      [COMPLAINT_ROLES, 'complaints', () => this.complaints()],
      [FINANCE_ROLES, 'receipts', () => this.receipts()],
      [FINANCE_ROLES, 'payouts', () => this.payouts()],
      [FINANCE_ROLES, 'settlements', () => this.disputes('resolved')],
      [FINANCE_ROLES, 'retailSettlements', () => this.retailDisputes('resolved')],
    ];
    return Object.fromEntries(
      await Promise.all(
        groups
          .filter(([roles]) => hasRole(role, roles))
          .map(async ([, key, load]) => [key, await load()] as const),
      ),
    ) as Record<string, WorkGroup>;
  }

  private get manager() {
    return this.database.manager;
  }

  private async accounts(ids: string[]) {
    const rows = await this.manager.findBy(Account, { id: In(ids) });
    return new Map(rows.map((row) => [row.id, row.fullName]));
  }

  private async farms(ids: string[]) {
    const rows = await this.manager.findBy(ArtisanProfile, { id: In(ids) });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  private async pendingArtisans(): Promise<WorkGroup> {
    const { total, rows } = await top(
      artisanQueueOrder(
        this.manager.createQueryBuilder(ArtisanProfile, 'f').where("f.status = 'pending'"),
        'f',
      ),
    );
    return { total, items: rows.map((f) => item(f.id, f.name, f.ownerName, f.updatedAt)) };
  }

  private async changeRequests(): Promise<WorkGroup> {
    const { total, rows } = await top(
      this.manager
        .createQueryBuilder(FarmChangeRequest, 'c')
        .where("c.status = 'pending'")
        .orderBy('c.createdAt', 'ASC')
        .addOrderBy('c.id', 'ASC'),
    );
    const farms = await this.farms(rows.map((row) => row.artisanId));
    return {
      total,
      items: rows.map((row) => {
        const changed = CHANGE_LABELS.filter(([, keys]) =>
          keys.some((key) => key in row.payloadJson),
        ).map(([label]) => label);
        return item(
          row.id,
          farms.get(row.artisanId) ?? '',
          changed.length ? `Đổi ${changed.join(', ')}` : null,
          row.createdAt,
        );
      }),
    };
  }

  private async coordination(): Promise<WorkGroup> {
    const qb = this.manager.createQueryBuilder(QuotationRequest, 'r');
    const { total, rows } = await top(
      coordinationOrder(qb.where(coordinationWhere(qb, 'r', 'bql')), 'r'),
    );
    const buyers = await this.accounts(rows.map((row) => row.buyerId));
    return {
      total,
      items: rows.map((r) =>
        item(
          r.id,
          r.title ?? r.code,
          joined(r.code, buyers.get(r.buyerId)),
          r.coordinationRequestedAt!,
          r.neededOn,
        ),
      ),
    };
  }

  private async lateOrders(): Promise<WorkGroup> {
    const qb = this.manager
      .createQueryBuilder(Order, 'o')
      .innerJoin(QuotationRequest, 'r', 'r.id = o.requestId');
    // Cùng điều kiện và thứ tự với `/api/orders?late=1`.
    const { total, rows } = await top(
      lateOrderOrder(qb.where(lateOrderWhere(qb, 'o', vnDate(this.clock.now()))), 'o', 'r'),
    );
    const requests = await this.manager.findBy(QuotationRequest, {
      id: In(rows.map((row) => row.requestId)),
    });
    const buyers = await this.accounts(requests.map((row) => row.buyerId));
    return {
      total,
      items: rows.map((o) => {
        const r = requests.find((x) => x.id === o.requestId)!;
        return item(
          o.id,
          r.title ?? r.code,
          joined(r.code, buyers.get(r.buyerId)),
          o.createdAt,
          r.neededOn,
        );
      }),
    };
  }

  private async disputes(status: 'under_mediation' | 'resolved'): Promise<WorkGroup> {
    const { total, rows } = await top(
      this.manager
        .createQueryBuilder(Dispute, 'd')
        .where('d.status = :status', { status })
        .andWhere('d.allocationId IS NOT NULL')
        .orderBy('d.createdAt', 'ASC')
        .addOrderBy('d.id', 'ASC'),
    );
    const parts = await this.manager.findBy(Allocation, {
      id: In(rows.map((row) => row.allocationId!)),
    });
    const orders = await this.manager.findBy(Order, { id: In(parts.map((part) => part.orderId)) });
    const [requests, buyers, farms] = await Promise.all([
      this.manager.findBy(QuotationRequest, { id: In(orders.map((order) => order.requestId)) }),
      this.accounts(rows.map((row) => row.buyerId)),
      this.farms(parts.map((part) => part.artisanId)),
    ]);
    return {
      total,
      items: rows.map((d) => {
        const part = parts.find((x) => x.id === d.allocationId);
        const order = orders.find((x) => x.id === part?.orderId);
        const request = requests.find((x) => x.id === order?.requestId);
        return item(
          d.id,
          request?.code ?? '',
          joined(
            buyers.get(d.buyerId),
            status === 'resolved'
              ? `hoàn ${money(d.refundVnd ?? '0')}`
              : farms.get(part?.artisanId ?? ''),
          ),
          d.createdAt,
        );
      }),
    };
  }

  private async retailDisputes(status: 'under_mediation' | 'resolved'): Promise<WorkGroup> {
    const { total, rows } = await top(
      this.manager
        .createQueryBuilder(Dispute, 'd')
        .where('d.status = :status', { status })
        .andWhere('d.retailOrderId IS NOT NULL')
        .orderBy('d.createdAt', 'ASC')
        .addOrderBy('d.id', 'ASC'),
    );
    const orders = await this.manager.findBy(RetailOrder, {
      id: In(rows.map((row) => row.retailOrderId!)),
    });
    const [buyers, farms] = await Promise.all([
      this.accounts(rows.map((row) => row.buyerId)),
      this.farms(orders.map((order) => order.artisanId)),
    ]);
    return {
      total,
      items: rows.map((d) => {
        const order = orders.find((x) => x.id === d.retailOrderId);
        return item(
          d.id,
          order?.code ?? '',
          joined(
            buyers.get(d.buyerId),
            status === 'resolved'
              ? `hoàn ${money(d.refundVnd ?? '0')}`
              : farms.get(order?.artisanId ?? ''),
          ),
          d.createdAt,
        );
      }),
    };
  }

  private async complaints(): Promise<WorkGroup> {
    const { total, rows } = await top(
      this.manager
        .createQueryBuilder(OrderComplaint, 'c')
        .where("c.status = 'open'")
        .orderBy('c.createdAt', 'ASC')
        .addOrderBy('c.id', 'ASC'),
    );
    const orders = await this.manager.findBy(Order, { id: In(rows.map((row) => row.orderId)) });
    const [requests, buyers] = await Promise.all([
      this.manager.findBy(QuotationRequest, { id: In(orders.map((order) => order.requestId)) }),
      this.accounts(rows.map((row) => row.buyerId)),
    ]);
    return {
      total,
      items: rows.map((c) => {
        const order = orders.find((x) => x.id === c.orderId);
        const request = requests.find((x) => x.id === order?.requestId);
        // Giao diện mở đơn để xử lý nên `id` là mã định danh đơn, không phải của phản ánh.
        return item(
          c.orderId,
          request?.code ?? '',
          joined(buyers.get(c.buyerId), c.content.slice(0, 80)),
          c.createdAt,
        );
      }),
    };
  }

  /** Chuyển khoản đã có biên lai và còn đối soát được: chưa đối soát, chưa hết hạn, đơn còn chờ tiền. */
  private async receipts(): Promise<WorkGroup> {
    const qb = this.manager
      .createQueryBuilder(PaymentTransaction, 'p')
      .innerJoin(Order, 'o', 'o.id = p.orderId');
    const settlement = qb
      .subQuery()
      .select('1')
      .from(PaymentTransaction, 's')
      .where('s.intentId = p.id')
      .getQuery();
    const proof = qb
      .subQuery()
      .select('1')
      .from(MediaFile, 'm')
      .where('m.ownerId = p.id')
      .andWhere('m.ownerType = :proofType')
      .andWhere("m.visibility = 'private'")
      .getQuery();
    const { total, rows } = await top(
      qb
        .where("p.provider = 'manual_bank'")
        .andWhere("p.status = 'initiated'")
        .andWhere('p.expiresAt > :now', { now: this.clock.now() })
        .andWhere("o.status IN ('awaiting_deposit', 'in_production', 'disputed')")
        .andWhere(`NOT EXISTS ${settlement}`)
        .andWhere(`EXISTS ${proof}`, { proofType: BANK_PROOF })
        .orderBy('p.createdAt', 'ASC')
        .addOrderBy('p.id', 'ASC'),
    );
    const orders = await this.manager.findBy(Order, { id: In(rows.map((row) => row.orderId!)) });
    const requests = await this.manager.findBy(QuotationRequest, {
      id: In(orders.map((order) => order.requestId)),
    });
    const buyers = await this.accounts(requests.map((row) => row.buyerId));
    return {
      total,
      items: rows.map((p) => {
        const order = orders.find((x) => x.id === p.orderId);
        const request = requests.find((x) => x.id === order?.requestId);
        return item(
          p.id,
          p.paymentRef,
          joined(buyers.get(request?.buyerId ?? ''), money(p.amountVnd)),
          p.createdAt,
        );
      }),
    };
  }

  private async payouts(): Promise<WorkGroup> {
    const qb = payoutView(this.manager).where("e.status IN ('requested', 'approved')");
    const [total, rows] = await Promise.all([
      qb.getCount(),
      qb.clone().orderBy('p.createdAt', 'ASC').addOrderBy('p.id', 'ASC').limit(TOP).getRawMany<{
        id: string;
        artisanId: string;
        amountVnd: string;
        status: string;
        createdAt: Date;
      }>(),
    ]);
    const farms = await this.farms(rows.map((row) => row.artisanId));
    return {
      total,
      items: rows.map((p) =>
        item(
          p.id,
          farms.get(p.artisanId) ?? '',
          joined(money(p.amountVnd), p.status === 'approved' ? 'chờ chi' : 'chờ duyệt'),
          p.createdAt,
        ),
      ),
    };
  }
}
