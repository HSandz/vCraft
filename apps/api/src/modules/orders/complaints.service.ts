import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { transactionRepository } from '../operations/idempotency.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { Allocation, Order } from './order.entities.js';
import { OrderComplaint } from './complaint.entity.js';

export interface ComplaintView {
  id: string;
  orderId: string;
  allocationId: string;
  content: string;
  status: 'open' | 'closed';
  version: number;
  reply: string | null;
  createdAt: string;
  closedAt: string | null;
}

const PAGE_SIZE = 20;

export const complaintView = (c: OrderComplaint): ComplaintView => ({
  id: c.id,
  orderId: c.orderId,
  allocationId: c.allocationId,
  content: c.content,
  status: c.status,
  version: c.version,
  reply: c.reply,
  createdAt: c.createdAt.toISOString(),
  closedAt: c.closedAt?.toISOString() ?? null,
});

/**
 * Phản ánh của khách mua gửi BQL (QT-PB-17). Không đổi trạng thái đơn hay phần phân bổ, không chặn
 * Delivered (QĐ-03). Nhà vườn không có đường nào đọc dữ liệu này: không có trường nào trong chi tiết
 * đơn dành cho nhà vườn, và các endpoint ở đây chỉ mở cho khách mua và BQL.
 */
@Injectable()
export class ComplaintsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(OrderComplaint) private readonly complaints: Repository<OrderComplaint>,
    @InjectRepository(Allocation) private readonly allocations: Repository<Allocation>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    private readonly locker: RequestLocker,
    private readonly notifications: NotificationsService,
    private readonly history: HistoryService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  /**
   * Khách mua gửi phản ánh về một phần phân bổ của đơn mình. Chạy dưới khóa của yêu cầu gốc nên hai lần
   * gửi đồng thời cho cùng phần tuần tự hóa: lần sau thấy phản ánh đang mở và nhận 409.
   */
  async create(buyer: AuthUser, allocationId: string, content: string): Promise<ComplaintView> {
    const allocation = await this.allocations.findOneBy({ id: allocationId });
    if (!allocation) throw notFound('Không tìm thấy phần phân bổ.');
    const order = await this.orders.findOneByOrFail({ id: allocation.orderId });
    try {
      return await this.locker.run(order.requestId, async (manager, request) => {
        // Chủ sở hữu kiểm tra lại dưới khóa; người khác nhận 403 như mọi thao tác của đơn.
        if (request.buyerId !== buyer.id) throw forbidden();
        const current = await manager
          .getRepository(Allocation)
          .findOneByOrFail({ id: allocationId });
        // Đơn thương mại: khiếu nại chỉ mở sau khi giao, nên hàng đang trên đường mà không tới thì phản ánh ở đây.
        if (order.status && current.status !== 'in_transit')
          throw conflict('Đơn thương mại dùng khiếu nại theo phần hàng.', 'DISPUTE_REQUIRED');
        if (request.status === 'cancelled' || current.status === 'cancelled') {
          throw conflict(
            'Đơn hàng hoặc phần phân bổ này đã bị hủy nên không gửi phản ánh được.',
            'COMPLAINT_NOT_ALLOWED',
            { status: request.status, allocationStatus: current.status },
          );
        }
        const open = await manager
          .getRepository(OrderComplaint)
          .findOneBy({ allocationId, status: 'open' });
        if (open) {
          throw conflict(
            'Phần này đã có một phản ánh đang chờ BQL xử lý. Hãy chờ BQL phản hồi rồi gửi tiếp nếu cần.',
            'COMPLAINT_OPEN',
            complaintView(open),
          );
        }
        const created = await manager.getRepository(OrderComplaint).save(
          manager.getRepository(OrderComplaint).create({
            orderId: order.id,
            allocationId,
            buyerId: buyer.id,
            content,
            status: 'open',
          }),
        );
        await this.history.record(manager, {
          entityType: 'complaint',
          entityId: created.id,
          from: null,
          to: 'open',
          actorId: buyer.id,
        });
        await this.notifications.notifyAdmins(manager, {
          type: 'complaint.created',
          title: `Phản ánh mới về đơn ${request.code}`,
          body: content.length > 200 ? `${content.slice(0, 197)}…` : content,
          link: '/quan-tri/phan-anh-khach',
        });
        return complaintView(created);
      });
    } catch (error) {
      // Chỉ mục duy nhất từng phần là chốt chặn cuối nếu hai giao dịch vượt qua kiểm tra cùng lúc.
      if (this.dialect.isUniqueViolation(error)) {
        throw conflict('Phần này đã có một phản ánh đang chờ BQL xử lý.', 'COMPLAINT_OPEN');
      }
      throw error;
    }
  }

  /** BQL đóng phản ánh kèm phản hồi bắt buộc. Khóa dòng phản ánh và kiểm tra phiên bản: hai BQL, một thắng. */
  async close(
    admin: AuthUser,
    complaintId: string,
    version: number,
    reply: string,
  ): Promise<ComplaintView> {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(OrderComplaint);
      const complaint = await repo.findOne({
        where: { id: complaintId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!complaint) throw notFound('Không tìm thấy phản ánh.');
      if (complaint.status !== 'open' || complaint.version !== version) {
        throw conflict(
          complaint.status === 'closed'
            ? 'Phản ánh này đã được xử lý.'
            : 'Phản ánh đã thay đổi. Vui lòng tải lại.',
          'COMPLAINT_CHANGED',
          complaintView(complaint),
        );
      }
      complaint.status = 'closed';
      complaint.reply = reply;
      complaint.closedById = admin.id;
      complaint.closedAt = this.clock.now();
      complaint.version += 1;
      await repo.save(complaint);
      await this.history.record(manager, {
        entityType: 'complaint',
        entityId: complaint.id,
        from: 'open',
        to: 'closed',
        actorId: admin.id,
        reason: reply,
      });
      await this.notifications.notify(manager, [complaint.buyerId], {
        type: 'complaint.closed',
        title: 'BQL đã phản hồi phản ánh của bạn',
        body: reply.length > 200 ? `${reply.slice(0, 197)}…` : reply,
        link: `/don-hang/${complaint.orderId}`,
      });
      return complaintView(complaint);
    });
  }

  /** Phản ánh của các phần phân bổ cho chi tiết đơn của khách mua (đơn của mình) và BQL. */
  async byAllocation(allocationIds: string[]): Promise<Map<string, ComplaintView[]>> {
    const rows = allocationIds.length
      ? await transactionRepository(this.complaints).find({
          where: { allocationId: In(allocationIds) },
          order: { createdAt: 'DESC' },
        })
      : [];
    const grouped = new Map<string, ComplaintView[]>();
    for (const row of rows) {
      grouped.set(row.allocationId, [...(grouped.get(row.allocationId) ?? []), complaintView(row)]);
    }
    return grouped;
  }

  /** Danh sách cho BQL: đang mở (cũ nhất trước) hoặc đã xử lý (mới đóng trước); mỗi dòng dẫn tới đơn. */
  async listAdmin(query: { status: 'open' | 'closed'; page: number; pageSize?: number }) {
    const pageSize = query.pageSize ?? PAGE_SIZE;
    const qb = transactionRepository(this.complaints)
      .createQueryBuilder('c')
      .where('c.status = :status', { status: query.status });
    if (query.status === 'open') qb.orderBy('c.createdAt', 'ASC').addOrderBy('c.id', 'ASC');
    else qb.orderBy('c.closedAt', 'DESC').addOrderBy('c.id', 'DESC');
    const [rows, total] = await qb
      .skip((query.page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    const [orders, allocations, buyers] = await Promise.all([
      this.orders.findBy({ id: In(rows.map((r) => r.orderId)) }),
      this.allocations.findBy({ id: In(rows.map((r) => r.allocationId)) }),
      this.accounts.findBy({ id: In(rows.map((r) => r.buyerId)) }),
    ]);
    const [requests, profiles] = await Promise.all([
      this.requests.findBy({ id: In(orders.map((o) => o.requestId)) }),
      this.profiles.findBy({ id: In(allocations.map((a) => a.artisanId)) }),
    ]);
    return {
      total,
      items: rows.map((row) => {
        const order = orders.find((o) => o.id === row.orderId);
        const request = requests.find((r) => r.id === order?.requestId);
        const allocation = allocations.find((a) => a.id === row.allocationId);
        const buyer = buyers.find((b) => b.id === row.buyerId);
        return {
          ...complaintView(row),
          orderCode: request?.code ?? '',
          orderTitle: request?.title ?? '',
          unit: request?.unit ?? null,
          buyerName: buyer?.fullName ?? '',
          buyerPhone: buyer?.phone ?? '',
          artisanName: profiles.find((p) => p.id === allocation?.artisanId)?.name ?? '',
          allocationQuantity: allocation?.quantity ?? 0,
          allocationStatus: allocation?.status ?? null,
        };
      }),
    };
  }
}
