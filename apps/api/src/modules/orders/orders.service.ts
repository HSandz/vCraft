import { assertCompleteRequest } from '../quotations/quotation.entities.js';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Batch } from '../traceability/traceability.entities.js';
import { Bid, Invitation, QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { acceptingBidsWhere } from '../quotations/bid-deadline.js';
import { nextStatus } from '../quotations/request-rules.js';
import {
  Allocation,
  AllocationBatch,
  AllocationNote,
  Order,
  PlanLine,
  SupplyPlan,
} from './order.entities.js';
import { ComplaintsService } from './complaints.service.js';
import { ReallocationsService } from './reallocations.service.js';
import type { PlanDto, DeliverDto } from './orders.dto.js';
import { summarizeOrderFulfillment } from './fulfillment.js';
import { isLate, suggestPlan, validateLines } from './plan-rules.js';
import type { LineInput } from './plan-rules.js';
import { averageUnitPrice, lineTotal, sumLineTotals } from './valuation.js';

interface AcceptedLine {
  bid: Bid;
  quantity: number;
}

/** Số mục tối đa mỗi nhóm trong "Việc cần làm" của nhà vườn. */
const WORK_LIMIT = 5;

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(Bid) private readonly bids: Repository<Bid>,
    @InjectRepository(SupplyPlan) private readonly plans: Repository<SupplyPlan>,
    @InjectRepository(PlanLine) private readonly planLines: Repository<PlanLine>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(Allocation) private readonly allocations: Repository<Allocation>,
    @InjectRepository(AllocationNote) private readonly notes: Repository<AllocationNote>,
    @InjectRepository(AllocationBatch)
    private readonly allocationBatches: Repository<AllocationBatch>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly locker: RequestLocker,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly media: MediaService,
    private readonly complaints: ComplaintsService,
    private readonly reallocations: ReallocationsService,
    private readonly clock: Clock,
  ) {}

  // =====================================================================
  // Phương án cung ứng do BQL lập (QĐ-01, QĐ-20)
  // =====================================================================

  private async coordinationContext(manager: EntityManager, request: QuotationRequest) {
    assertCompleteRequest(request);
    // QT-PB-01: chỉ lập được khi yêu cầu chung đang ở Artisans Bidding và khách đã nhờ điều phối.
    if (
      request.scope !== 'general' ||
      request.status !== 'bidding' ||
      !request.coordinationRequestedAt
    ) {
      throw conflict(
        'Khách mua chưa nhờ BQL điều phối yêu cầu này nên chưa lập được phương án.',
        'COORDINATION_NOT_REQUESTED',
        { status: request.status },
      );
    }
    const bids = await manager.getRepository(Bid).findBy({ requestId: request.id });
    if (!bids.some((b) => b.status === 'submitted')) {
      throw conflict('Chưa có chào giá nào còn hiệu lực để lập phương án.', 'NO_LIVE_BID');
    }
    return bids;
  }

  async suggestion(requestId: string) {
    return this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const bids = await this.coordinationContext(manager, request);
      const { lines, shortfall } = suggestPlan(request, bids);
      return { lines, shortfall, quantity: request.quantity };
    });
  }

  private async savePlanLines(
    manager: EntityManager,
    plan: SupplyPlan,
    lines: LineInput[],
    bids: Bid[],
  ): Promise<void> {
    await manager.getRepository(PlanLine).delete({ planId: plan.id });
    await manager.getRepository(PlanLine).insert(
      lines.map((line) => {
        const bid = bids.find((b) => b.id === line.bidId)!;
        // Đơn giá và ngày giao là bản chụp từ chào giá; BQL không sửa hai giá trị này (QT-PB-03).
        return {
          planId: plan.id,
          bidId: bid.id,
          artisanId: bid.artisanId,
          quantity: line.quantity,
          unitPrice: bid.unitPrice,
          deliverableOn: bid.deliverableOn,
        };
      }),
    );
  }

  async createPlan(admin: AuthUser, requestId: string, dto: PlanDto) {
    const planId = await this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const bids = await this.coordinationContext(manager, request);
      this.assertLines(dto.lines, bids, request);
      // Mỗi yêu cầu chỉ giữ một bản nháp: lập bản mới thay bản nháp cũ.
      await manager
        .getRepository(SupplyPlan)
        .update({ requestId, status: 'draft' }, { status: 'superseded' });
      const plan = await manager.getRepository(SupplyPlan).save(
        manager.getRepository(SupplyPlan).create({
          requestId,
          status: 'draft',
          note: dto.note ?? null,
          createdById: admin.id,
        }),
      );
      await this.savePlanLines(manager, plan, dto.lines, bids);
      return plan.id;
    });
    return this.planView(planId);
  }

  private assertLines(lines: LineInput[], bids: Bid[], request: QuotationRequest): void {
    assertCompleteRequest(request);
    const errors = validateLines(lines, bids, request);
    if (Object.keys(errors).length > 0) throw invalid(errors);
  }

  private async loadPlan(planId: string): Promise<SupplyPlan> {
    const plan = await this.plans.findOneBy({ id: planId });
    if (!plan) throw notFound('Không tìm thấy phương án cung ứng.');
    return plan;
  }

  async updatePlan(admin: AuthUser, planId: string, dto: PlanDto) {
    const { requestId } = await this.loadPlan(planId);
    await this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const plan = await manager.getRepository(SupplyPlan).findOneByOrFail({ id: planId });
      this.assertPlanVersion(plan, dto.version);
      if (plan.status !== 'draft') {
        throw conflict(
          'Phương án đã gửi hoặc đã đóng nên không sửa được.',
          'PLAN_LOCKED',
          await this.planCurrent(plan),
        );
      }
      const bids = await this.coordinationContext(manager, request);
      this.assertLines(dto.lines, bids, request);
      await this.savePlanLines(manager, plan, dto.lines, bids);
      plan.note = dto.note ?? null;
      plan.version += 1;
      await manager.getRepository(SupplyPlan).save(plan);
      void admin;
    });
    return this.planView(planId);
  }

  /** QT-DT-03: thao tác dựa trên phiên bản cũ bị từ chối kèm dữ liệu mới nhất, không ghi đè âm thầm. */
  private assertPlanVersion(plan: SupplyPlan, version: number | undefined): void {
    if (version === undefined || version !== plan.version) {
      throw conflict('Phương án đã thay đổi. Vui lòng xem lại bản mới nhất.', 'PLAN_CHANGED', {
        id: plan.id,
        status: plan.status,
        version: plan.version,
      });
    }
  }

  private async planCurrent(plan: SupplyPlan) {
    return { id: plan.id, status: plan.status, version: plan.version };
  }

  async sendPlan(admin: AuthUser, planId: string, version: number) {
    const { requestId } = await this.loadPlan(planId);
    await this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const plan = await manager.getRepository(SupplyPlan).findOneByOrFail({ id: planId });
      this.assertPlanVersion(plan, version);
      if (plan.status !== 'draft') {
        throw conflict(
          'Chỉ gửi được phương án đang là bản nháp.',
          'PLAN_LOCKED',
          await this.planCurrent(plan),
        );
      }
      const bids = await this.coordinationContext(manager, request);
      const lines = await manager.getRepository(PlanLine).findBy({ planId });
      this.assertLines(lines, bids, request);
      const total = lines.reduce((sum, l) => sum + l.quantity, 0);
      if (total < request.quantity && !(plan.note && plan.note.trim().length >= 3)) {
        throw invalid({ note: ['Phương án cung ứng một phần cần ghi chú lý do thiếu số lượng.'] });
      }
      // QT-PB-06: tối đa một phương án Chờ khách duyệt; bản mới làm bản cũ thành Bị thay thế.
      await manager
        .getRepository(SupplyPlan)
        .update({ requestId, status: 'awaiting_buyer' }, { status: 'superseded' });
      plan.status = 'awaiting_buyer';
      plan.sentAt = this.clock.now();
      plan.version += 1;
      await manager.getRepository(SupplyPlan).save(plan);
      await this.history.record(manager, {
        entityType: 'plan',
        entityId: plan.id,
        from: 'draft',
        to: 'awaiting_buyer',
        actorId: admin.id,
      });
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'plan.sent',
        title: `BQL gửi phương án cung ứng cho "${request.title}"`,
        link: `/yeu-cau-bao-gia/${request.id}`,
      });
    });
    return this.planView(planId);
  }

  async listPlans(user: AuthUser, requestId: string) {
    const request = await this.requests.findOneBy({ id: requestId });
    if (!request) throw notFound('Không tìm thấy yêu cầu báo giá.');
    if (user.role === 'buyer' && request.buyerId !== user.id) throw forbidden();
    if (user.role !== 'buyer' && user.role !== 'admin') throw forbidden();
    const rows = await this.plans.find({ where: { requestId }, order: { createdAt: 'DESC' } });
    // Khách mua không thấy bản nháp của BQL.
    const visible = user.role === 'admin' ? rows : rows.filter((p) => p.sentAt !== null);
    if (visible.length === 0) return [];
    assertCompleteRequest(request);
    const lines = await this.planLines.findBy({ planId: In(visible.map((p) => p.id)) });
    const bidIds = [...new Set(lines.map((l) => l.bidId))];
    const artisanIds = [...new Set(lines.map((l) => l.artisanId))];
    const [bids, artisans] = await Promise.all([
      bidIds.length ? this.bids.findBy({ id: In(bidIds) }) : [],
      artisanIds.length ? this.cards(artisanIds) : new Map(),
    ]);
    return visible.map((plan) =>
      this.formatPlanView(
        plan,
        request,
        lines.filter((l) => l.planId === plan.id),
        bids,
        artisans,
      ),
    );
  }

  async getPlan(user: AuthUser, planId: string) {
    const plan = await this.loadPlan(planId);
    const request = await this.requests.findOneByOrFail({ id: plan.requestId });
    assertCompleteRequest(request);
    if (user.role === 'buyer') {
      if (request.buyerId !== user.id || plan.sentAt === null) throw forbidden();
    } else if (user.role !== 'admin') throw forbidden();
    return this.planView(planId);
  }

  private async planView(planId: string) {
    const plan = await this.plans.findOneByOrFail({ id: planId });
    const request = await this.requests.findOneByOrFail({ id: plan.requestId });
    assertCompleteRequest(request);
    const lines = await this.planLines.findBy({ planId });
    const bidIds = [...new Set(lines.map((l) => l.bidId))];
    const artisanIds = [...new Set(lines.map((l) => l.artisanId))];
    const [bids, artisans] = await Promise.all([
      bidIds.length ? this.bids.findBy({ id: In(bidIds) }) : [],
      artisanIds.length ? this.cards(artisanIds) : new Map(),
    ]);
    return this.formatPlanView(plan, request, lines, bids, artisans);
  }

  private formatPlanView(
    plan: SupplyPlan,
    request: Pick<QuotationRequest, 'quantity' | 'unit' | 'neededOn'>,
    lines: PlanLine[],
    bids: Bid[],
    artisans: Map<string, { slug: string; name: string; avatar: unknown }>,
  ) {
    const total = lines.reduce((s, l) => s + l.quantity, 0);
    const value = sumLineTotals(lines);
    return {
      id: plan.id,
      requestId: plan.requestId,
      status: plan.status,
      version: plan.version,
      note: plan.note,
      rejectReason: plan.rejectReason,
      sentAt: plan.sentAt?.toISOString() ?? null,
      partial: total < request.quantity!,
      shortfall: Math.max(0, request.quantity! - total),
      totalQuantity: total,
      totalValue: value,
      averageUnitPrice: averageUnitPrice(value, total),
      requestQuantity: request.quantity!,
      unit: request.unit!,
      lines: lines.map((l) => ({
        id: l.id,
        bidId: l.bidId,
        artisan: artisans.get(l.artisanId) ?? null,
        quantity: l.quantity,
        bidQuantity: bids.find((b) => b.id === l.bidId)?.quantity ?? 0,
        unitPrice: l.unitPrice,
        total: lineTotal(l.quantity, l.unitPrice),
        deliverableOn: l.deliverableOn,
        late: l.deliverableOn > request.neededOn!,
      })),
    };
  }

  async rejectPlan(buyer: AuthUser, planId: string, version: number, reason: string) {
    const { requestId } = await this.loadPlan(planId);
    await this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      if (request.buyerId !== buyer.id) throw forbidden();
      const plan = await manager.getRepository(SupplyPlan).findOneByOrFail({ id: planId });
      this.assertPlanVersion(plan, version);
      if (plan.status !== 'awaiting_buyer' || request.status !== 'bidding') {
        throw conflict(
          'Phương án này không còn chờ bạn duyệt.',
          'PLAN_LOCKED',
          await this.planCurrent(plan),
        );
      }
      plan.status = 'rejected';
      plan.rejectReason = reason;
      plan.decidedAt = this.clock.now();
      plan.version += 1;
      await manager.getRepository(SupplyPlan).save(plan);
      await this.history.record(manager, {
        entityType: 'plan',
        entityId: plan.id,
        from: 'awaiting_buyer',
        to: 'rejected',
        actorId: buyer.id,
        reason,
      });
      await this.notifications.notifyAdmins(manager, {
        type: 'plan.rejected',
        title: `Khách từ chối phương án của "${request.title}"`,
        body: reason,
        link: `/quan-tri/dieu-phoi/${request.id}`,
      });
    });
    return this.planView(planId);
  }

  // =====================================================================
  // Chấp nhận và tạo đơn hàng (CT-04): TC-01, TC-02, TC-03, TC-04, TC-09
  // =====================================================================

  private async ownRequestForAccept(
    manager: EntityManager,
    buyer: AuthUser,
    request: QuotationRequest,
  ): Promise<void> {
    if (request.buyerId !== buyer.id) throw forbidden();
    if (request.status !== 'bidding') {
      const order = await manager.getRepository(Order).findOneBy({ requestId: request.id });
      throw conflict(
        order
          ? 'Yêu cầu này đã được chấp nhận trước đó. Đơn hàng đã được tạo.'
          : 'Yêu cầu không còn ở bước chấp nhận chào giá.',
        order ? 'ALREADY_ACCEPTED' : 'CONFLICT',
        { status: request.status, orderId: order?.id ?? null },
      );
    }
  }

  async acceptBid(buyer: AuthUser, requestId: string, bidId: string, bidVersion: number) {
    const orderId = await this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      await this.ownRequestForAccept(manager, buyer, request);
      const bid = await manager.getRepository(Bid).findOneBy({ id: bidId, requestId });
      if (!bid) throw notFound('Không tìm thấy chào giá.');
      if (bid.status !== 'submitted' || bid.version !== bidVersion) {
        // Chào giá vừa bị sửa, rút hoặc hết hiệu lực: không bao giờ chấp nhận nhầm giá cũ (TC-02).
        throw conflict(
          'Chào giá đã thay đổi hoặc không còn hiệu lực. Vui lòng xem lại danh sách chào giá.',
          'BID_CHANGED',
          {
            id: bid.id,
            status: bid.status,
            version: bid.version,
            unitPrice: bid.unitPrice,
            quantity: bid.quantity,
          },
        );
      }
      if (bid.quantity < request.quantity) {
        throw conflict(
          request.scope === 'general'
            ? 'Chào giá này chưa đủ số lượng. Hãy nhờ BQL điều phối để ghép nhiều nhà vườn.'
            : 'Chào giá này chưa đủ số lượng. Hãy hủy và sao chép thành yêu cầu chung.',
          'BID_NOT_ENOUGH',
        );
      }
      return this.createOrder(
        manager,
        request,
        [{ bid, quantity: request.quantity }],
        null,
        buyer.id,
      );
    });
    return this.orderDetail(buyer, orderId);
  }

  async acceptPlan(
    buyer: AuthUser,
    requestId: string,
    planId: string,
    planVersion: number,
    confirmPartial: boolean,
  ) {
    const orderId = await this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      await this.ownRequestForAccept(manager, buyer, request);
      const plan = await manager.getRepository(SupplyPlan).findOneBy({ id: planId, requestId });
      if (!plan) throw notFound('Không tìm thấy phương án cung ứng.');
      // TC-09: khách không bao giờ chấp nhận nhầm phương án đã bị thay.
      if (plan.status !== 'awaiting_buyer' || plan.version !== planVersion) {
        throw conflict(
          'Phương án đã bị thay đổi hoặc không còn chờ duyệt. Vui lòng xem lại phương án mới nhất.',
          'PLAN_CHANGED',
          await this.planCurrent(plan),
        );
      }
      const lines = await manager.getRepository(PlanLine).findBy({ planId });
      const bids = await manager.getRepository(Bid).findBy({ requestId });
      this.assertLines(lines, bids, request);
      const total = lines.reduce((s, l) => s + l.quantity, 0);
      if (total < request.quantity && !confirmPartial) {
        throw invalid({
          confirmPartial: [
            `Phương án chỉ cung ứng ${total.toLocaleString('vi-VN')}/${request.quantity.toLocaleString('vi-VN')}. Hãy xác nhận bạn chấp nhận thiếu ${(request.quantity - total).toLocaleString('vi-VN')}.`,
          ],
        });
      }
      const accepted = lines.map((l) => ({
        bid: bids.find((b) => b.id === l.bidId)!,
        quantity: l.quantity,
      }));
      return this.createOrder(manager, request, accepted, plan, buyer.id);
    });
    return this.orderDetail(buyer, orderId);
  }

  /**
   * Tạo đơn hàng và các phần phân bổ trong cùng giao dịch với việc đổi trạng thái (QT-DT-01): hoặc tất cả
   * cùng được ghi, hoặc không gì cả. Ràng buộc duy nhất `orders.requestId` là chốt chặn cuối cho QT-DT-04.
   */
  private async createOrder(
    manager: EntityManager,
    request: QuotationRequest,
    lines: AcceptedLine[],
    plan: SupplyPlan | null,
    actorId: string,
  ): Promise<string> {
    const now = this.clock.now();
    const quantity = lines.reduce((s, l) => s + l.quantity, 0);
    const totalValue = sumLineTotals(
      lines.map((l) => ({ quantity: l.quantity, unitPrice: l.bid.unitPrice })),
    );
    const order = await manager
      .getRepository(Order)
      .save(
        manager
          .getRepository(Order)
          .create({ requestId: request.id, planId: plan?.id ?? null, quantity, totalValue }),
      );
    const allocations = await manager.getRepository(Allocation).save(
      lines.map(({ bid, quantity: q }) =>
        manager.getRepository(Allocation).create({
          orderId: order.id,
          artisanId: bid.artisanId,
          bidId: bid.id,
          quantity: q,
          unitPrice: bid.unitPrice,
          committedOn: bid.deliverableOn,
          status: 'pending',
        }),
      ),
    );
    const chosen = new Set(lines.map((l) => l.bid.id));
    const bidRepo = manager.getRepository(Bid);
    const allBids = await bidRepo.findBy({ requestId: request.id });
    for (const bid of allBids) {
      if (chosen.has(bid.id)) bid.status = 'chosen';
      else if (bid.status === 'submitted') bid.status = 'not_chosen';
      else continue;
      bid.version += 1;
      await bidRepo.save(bid);
    }
    const planRepo = manager.getRepository(SupplyPlan);
    await planRepo.update(
      { requestId: request.id, status: In(['draft', 'awaiting_buyer']) },
      { status: 'superseded' },
    );
    if (plan) {
      plan.status = 'accepted';
      plan.decidedAt = now;
      plan.version += 1;
      await planRepo.save(plan);
    }
    const from = request.status;
    request.status = nextStatus(from, 'accept', 'buyer')!;
    request.acceptedAt = now;
    request.bidsClosedAt ??= now;
    request.version += 1;
    await manager.getRepository(QuotationRequest).save(request);
    await this.history.record(manager, {
      entityType: 'request',
      entityId: request.id,
      from,
      to: request.status,
      actorId,
      reason: plan ? 'Chấp nhận phương án cung ứng' : 'Chấp nhận chào giá',
    });
    // QT-BG-18: mỗi nhà vườn được báo kết quả của mình.
    const chosenAccounts = await this.locker.accountIdsOf(manager, [
      ...new Set(allocations.map((a) => a.artisanId)),
    ]);
    const lostAccounts = await this.locker.accountIdsOf(manager, [
      ...new Set(allBids.filter((b) => b.status === 'not_chosen').map((b) => b.artisanId)),
    ]);
    await this.notifications.notify(manager, chosenAccounts, {
      type: 'bid.chosen',
      title: `Chào giá của bạn được chọn: "${request.title}"`,
      link: `/quan-ly/phan-viec/${order.id}`,
    });
    await this.notifications.notify(manager, lostAccounts, {
      type: 'bid.not_chosen',
      title: `Yêu cầu "${request.title}" đã chọn chào giá khác`,
      link: `/quan-ly/yeu-cau-nhan-duoc/${request.id}`,
    });
    await this.notifications.notifyAdmins(manager, {
      type: 'order.created',
      title: `Đơn hàng mới từ yêu cầu ${request.code}`,
      link: `/quan-tri/don-hang/${order.id}`,
    });
    return order.id;
  }

  // =====================================================================
  // Nhà vườn thực hiện phần phân bổ (CT-05, CT-06; TC-10)
  // =====================================================================

  private async ownAllocation(user: AuthUser, allocationId: string) {
    const profile = await this.profiles.findOneBy({ accountId: user.id });
    const allocation = await this.allocations.findOneBy({ id: allocationId });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    if (!profile || allocation.artisanId !== profile.id) throw forbidden();
    const order = await this.orders.findOneByOrFail({ id: allocation.orderId });
    return { profile, allocation, requestId: order.requestId };
  }

  /** Chạy một lệnh trên phần phân bổ dưới khóa của yêu cầu gốc, đọc lại phần phân bổ ngay trong khóa. */
  private async withAllocation<T>(
    requestId: string,
    allocationId: string,
    command: (
      manager: EntityManager,
      request: QuotationRequest,
      allocation: Allocation,
    ) => Promise<T>,
  ): Promise<T> {
    return this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const allocation = await manager
        .getRepository(Allocation)
        .findOneByOrFail({ id: allocationId });
      if (!['accepted', 'in_production'].includes(request.status)) {
        throw conflict('Đơn hàng không còn đang thực hiện.', 'ORDER_CLOSED', {
          status: request.status,
        });
      }
      return command(manager, request, allocation);
    });
  }

  /** Tổng hợp trạng thái đơn sau khi một phần đổi (QT-PB-11); logic nằm ở khóa yêu cầu để dùng chung. */
  private resync(manager: EntityManager, request: QuotationRequest): Promise<void> {
    return this.locker.resyncOrder(manager, request);
  }

  async startAllocation(user: AuthUser, allocationId: string) {
    const { allocation, requestId } = await this.ownAllocation(user, allocationId);
    await this.withAllocation(requestId, allocationId, async (manager, request, current) => {
      if (current.status !== 'pending') {
        throw conflict('Phần việc này đã được bắt đầu hoặc không còn chờ bắt đầu.', 'CONFLICT', {
          status: current.status,
        });
      }
      current.status = 'in_production';
      current.startedOn = vnDate(this.clock.now());
      await manager.getRepository(Allocation).save(current);
      await this.history.record(manager, {
        entityType: 'allocation',
        entityId: current.id,
        from: 'pending',
        to: 'in_production',
        actorId: user.id,
      });
      await this.resync(manager, request);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'allocation.started',
        title: `Một nhà vườn đã bắt đầu thực hiện đơn "${request.title}"`,
        link: `/don-hang/${current.orderId}`,
      });
    });
    void allocation;
    return this.allocationForArtisan(user, allocationId);
  }

  async addProgress(user: AuthUser, allocationId: string, note: string) {
    const { requestId } = await this.ownAllocation(user, allocationId);
    await this.withAllocation(requestId, allocationId, async (manager, _request, current) => {
      if (current.status === 'delivered' || current.status === 'cancelled') {
        throw conflict('Phần việc đã kết thúc nên không thêm ghi chú được.', 'CONFLICT', {
          status: current.status,
        });
      }
      await manager.getRepository(AllocationNote).insert({ allocationId, note });
    });
    return this.allocationForArtisan(user, allocationId);
  }

  async linkBatches(user: AuthUser, allocationId: string, batchIds: string[]) {
    const { profile, requestId } = await this.ownAllocation(user, allocationId);
    const unique = [...new Set(batchIds)];
    await this.withAllocation(requestId, allocationId, async (manager, _request, current) => {
      if (current.status === 'delivered' || current.status === 'cancelled') {
        throw conflict('Phần việc đã kết thúc nên không đổi lô liên kết được.', 'CONFLICT', {
          status: current.status,
        });
      }
      const batches = unique.length
        ? await manager
            .getRepository(Batch)
            .findBy({ id: In(unique), artisanId: profile.id, status: In(['published', 'closed']) })
        : [];
      if (batches.length !== unique.length) {
        throw invalid({ batchIds: ['Chỉ liên kết được lô đã công bố của chính bạn.'] });
      }
      await manager.getRepository(AllocationBatch).delete({ allocationId });
      if (unique.length) {
        await manager
          .getRepository(AllocationBatch)
          .insert(unique.map((batchId) => ({ allocationId, batchId })));
      }
    });
    return this.allocationForArtisan(user, allocationId);
  }

  async deliver(user: AuthUser, allocationId: string, dto: DeliverDto) {
    const { requestId } = await this.ownAllocation(user, allocationId);
    await this.withAllocation(requestId, allocationId, async (manager, request, current) => {
      // Dưới khóa: lần ghi thứ hai thấy phần đã giao và bị từ chối, nên đơn sang Delivered tối đa một lần (TC-10).
      if (current.status !== 'in_production') {
        throw conflict(
          current.status === 'pending'
            ? 'Hãy xác nhận bắt đầu phần việc trước khi ghi nhận đã giao.'
            : 'Phần việc này đã được ghi nhận giao hoặc đã bị hủy.',
          'CONFLICT',
          { status: current.status },
        );
      }
      const today = vnDate(this.clock.now());
      if (dto.deliveredOn > today)
        throw invalid({ deliveredOn: ['Ngày giao thực tế không được ở tương lai.'] });
      if (current.startedOn && dto.deliveredOn < current.startedOn) {
        throw invalid({
          deliveredOn: ['Ngày giao thực tế không được trước ngày bắt đầu phần việc.'],
        });
      }
      if (dto.deliveredQty > current.quantity) {
        throw invalid({
          deliveredQty: [
            `Số lượng thực giao không được vượt số lượng phân bổ (${current.quantity.toLocaleString('vi-VN')}).`,
          ],
        });
      }
      if (
        dto.deliveredQty < current.quantity &&
        !(dto.shortfallReason && dto.shortfallReason.trim().length >= 3)
      ) {
        throw invalid({ shortfallReason: ['Giao ít hơn số lượng phân bổ thì cần ghi lý do.'] });
      }
      current.status = 'delivered';
      current.deliveredOn = dto.deliveredOn;
      current.deliveredQty = dto.deliveredQty;
      current.shortfallReason =
        dto.deliveredQty < current.quantity ? (dto.shortfallReason ?? null) : null;
      await manager.getRepository(Allocation).save(current);
      await this.history.record(manager, {
        entityType: 'allocation',
        entityId: current.id,
        from: 'in_production',
        to: 'delivered',
        actorId: user.id,
      });
      // QT-PB-18: đề nghị điều phối lại đang chờ của phần đã giao hết hiệu lực ngay trong khóa này.
      await this.reallocations.expireForAllocation(manager, current.id, 'Phần nguồn đã được giao.');
      await this.resync(manager, request);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'allocation.delivered',
        title: `Một phần đơn "${request.title}" đã được giao`,
        link: `/don-hang/${current.orderId}`,
      });
    });
    return this.allocationForArtisan(user, allocationId);
  }

  /** QT-PB-17: khách xác nhận đã nhận hàng; không chặn trạng thái Delivered. */
  async confirmReceived(buyer: AuthUser, allocationId: string) {
    const allocation = await this.allocations.findOneBy({ id: allocationId });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    const order = await this.orders.findOneByOrFail({ id: allocation.orderId });
    const request = await this.requests.findOneByOrFail({ id: order.requestId });
    assertCompleteRequest(request);
    if (request.buyerId !== buyer.id) throw forbidden();
    if (allocation.status !== 'delivered') {
      throw conflict('Phần việc này chưa được nhà vườn ghi nhận đã giao.', 'CONFLICT', {
        status: allocation.status,
      });
    }
    if (!allocation.receivedAt) {
      allocation.receivedAt = this.clock.now();
      await this.allocations.save(allocation);
    }
    return this.orderDetail(buyer, order.id);
  }

  // =====================================================================
  // BQL hủy đơn hoặc hủy một phần (CT-09, QT-PB-20)
  // =====================================================================

  async cancelOrder(admin: AuthUser, orderId: string, reason: string) {
    const order = await this.orders.findOneBy({ id: orderId });
    if (!order) throw notFound('Không tìm thấy đơn hàng.');
    await this.locker.run(order.requestId, async (manager, request) => {
      assertCompleteRequest(request);
      if (nextStatus(request.status, 'cancel_after_accept', 'admin') === null) {
        throw conflict('Đơn hàng không còn ở trạng thái cho phép hủy.', 'CONFLICT', {
          status: request.status,
        });
      }
      const all = await manager.getRepository(Allocation).findBy({ orderId });
      if (all.some((a) => a.status === 'delivered')) {
        throw conflict(
          'Đã có phần được giao nên không hủy cả đơn được. Hãy hủy riêng phần chưa giao.',
          'HAS_DELIVERED_PART',
        );
      }
      for (const a of all) {
        if (a.status === 'cancelled') continue;
        a.status = 'cancelled';
        a.cancelReason = reason;
        await manager.getRepository(Allocation).save(a);
      }
      await this.reallocations.expireForOrder(manager, orderId, request.buyerId);
      await this.locker.end(manager, request, 'cancelled', {
        reason,
        actorId: admin.id,
        cancelledBy: 'admin',
      });
    });
    return this.orderDetail(admin, orderId);
  }

  async cancelAllocation(admin: AuthUser, allocationId: string, reason: string) {
    const allocation = await this.allocations.findOneBy({ id: allocationId });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    const order = await this.orders.findOneByOrFail({ id: allocation.orderId });
    await this.withAllocation(order.requestId, allocationId, async (manager, request, current) => {
      if (!['pending', 'in_production'].includes(current.status)) {
        throw conflict('Chỉ hủy được phần đang chờ bắt đầu hoặc đang sản xuất.', 'CONFLICT', {
          status: current.status,
        });
      }
      const others = await manager.getRepository(Allocation).findBy({ orderId: order.id });
      if (!others.some((a) => a.id !== current.id && a.status !== 'cancelled')) {
        throw conflict(
          'Đây là phần cuối cùng của đơn. Hãy dùng chức năng hủy đơn.',
          'LAST_ALLOCATION',
        );
      }
      const from = current.status;
      current.status = 'cancelled';
      current.cancelReason = reason;
      await manager.getRepository(Allocation).save(current);
      await this.history.record(manager, {
        entityType: 'allocation',
        entityId: current.id,
        from,
        to: 'cancelled',
        actorId: admin.id,
        reason,
      });
      await this.reallocations.expireForAllocation(manager, current.id, 'Phần nguồn đã bị hủy.');
      await this.resync(manager, request);
      const artisanAccounts = await this.locker.accountIdsOf(manager, [current.artisanId]);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'allocation.cancelled',
        title: `BQL đã hủy một phần của đơn "${request.title}"`,
        body: reason,
        link: `/don-hang/${order.id}`,
      });
      await this.notifications.notify(manager, artisanAccounts, {
        type: 'allocation.cancelled',
        title: `BQL đã hủy một phần của đơn "${request.title}"`,
        body: reason,
        link: `/quan-ly/phan-viec/${order.id}`,
      });
    });
    return this.orderDetail(admin, order.id);
  }

  // =====================================================================
  // Danh sách và chi tiết đơn hàng (QT-PB-12, QT-PB-13, QT-PB-15)
  // =====================================================================

  private async cards(artisanIds: string[]) {
    const rows = await this.profiles.findBy({ id: In(artisanIds) });
    const avatars = await this.media.forOwners('artisan-avatar', artisanIds);
    return new Map(
      rows.map((p) => [
        p.id,
        { slug: p.slug, name: p.name, avatar: avatars.get(p.id)?.[0] ?? null },
      ]),
    );
  }

  /**
   * "Việc cần làm" của nhà vườn đang đăng nhập (tổng quan nhà vườn): yêu cầu chưa có chào giá còn hiệu lực
   * và còn nhận chào giá, phần việc chờ bắt đầu hoặc đang làm (sắp theo ngày cam kết), lô còn nháp. Mỗi nhóm
   * trả tổng số và tối đa `WORK_LIMIT` mục gần hạn nhất. Chỉ đọc dữ liệu của chính nhà vườn này (theo hồ sơ
   * gắn với tài khoản); không nhận tham số định danh nên không thể xem việc của người khác.
   */
  async artisanWork(user: AuthUser) {
    const profile = await this.profiles.findOneBy({ accountId: user.id });
    if (!profile) throw forbidden();
    await this.locker.sweep({ artisanId: profile.id });
    const now = this.clock.now();
    const today = vnDate(now);
    const [awaiting, parts, drafts] = await Promise.all([
      this.requests
        .createQueryBuilder('r')
        .innerJoin(
          Invitation,
          'i',
          'i.requestId = r.id AND i.artisanId = :aid AND i.declinedAt IS NULL',
          { aid: profile.id },
        )
        .where("r.status IN ('sent', 'bidding')")
        .andWhere(acceptingBidsWhere('r', 'now'), { now })
        .andWhere((sub) => {
          const live = sub
            .subQuery()
            .select('1')
            .from(Bid, 'b')
            .where('b.requestId = r.id')
            .andWhere('b.artisanId = :aid')
            .andWhere("b.status = 'submitted'")
            .getQuery();
          return `NOT EXISTS ${live}`;
        })
        .orderBy('r.bidDeadline', 'ASC')
        .take(WORK_LIMIT)
        .getManyAndCount(),
      this.allocations
        .createQueryBuilder('a')
        .where('a.artisanId = :aid', { aid: profile.id })
        .andWhere("a.status IN ('pending', 'in_production')")
        .orderBy('a.committedOn', 'ASC')
        .addOrderBy('a.createdAt', 'ASC')
        .take(WORK_LIMIT)
        .getManyAndCount(),
      this.batches.findAndCount({
        where: { artisanId: profile.id, status: 'draft' },
        order: { createdAt: 'DESC' },
        take: WORK_LIMIT,
      }),
    ]);
    const pendingReallocations = await this.reallocations.pendingForArtisan(user, WORK_LIMIT);
    const [orders, productRows] = await Promise.all([
      this.orders.findBy({ id: In(parts[0].map((a) => a.orderId)) }),
      this.products.findBy({ id: In(drafts[0].map((b) => b.productId)) }),
    ]);
    const requests = await this.requests.findBy({ id: In(orders.map((o) => o.requestId)) });
    return {
      today,
      awaitingBid: {
        total: awaiting[1],
        items: awaiting[0].map((r) => ({
          id: r.id,
          code: r.code,
          title: r.title,
          quantity: r.quantity,
          unit: r.unit,
          neededOn: r.neededOn,
          bidDeadline: r.bidDeadline?.toISOString() ?? null,
        })),
      },
      allocations: {
        total: parts[1],
        items: parts[0].map((a) => {
          const order = orders.find((o) => o.id === a.orderId);
          const request = requests.find((r) => r.id === order?.requestId);
          return {
            id: a.id,
            orderId: a.orderId,
            code: request?.code ?? '',
            title: request?.title ?? '',
            status: a.status,
            quantity: a.quantity,
            unit: request?.unit ?? null,
            committedOn: a.committedOn,
            late: isLate(a, today),
          };
        }),
      },
      // QT-PB-18: đề nghị nhận thêm số lượng đang chờ chính nhà vườn này xác nhận.
      reallocations: pendingReallocations,
      draftBatches: {
        total: drafts[1],
        items: drafts[0].map((b) => ({
          id: b.id,
          code: b.code,
          name: b.name,
          productName: productRows.find((p) => p.id === b.productId)?.name ?? '',
          startDate: b.startDate,
        })),
      },
    };
  }

  async list(
    user: AuthUser,
    query: { status?: string; late?: boolean; page: number; pageSize?: number },
  ) {
    const today = vnDate(this.clock.now());
    const qb = this.orders
      .createQueryBuilder('o')
      .innerJoin(QuotationRequest, 'r', 'r.id = o.requestId');
    if (query.late) {
      // TypeORM phân trang (`skip`/`take`) qua join dùng `SELECT DISTINCT distinctAlias.*`:
      // phải `addSelect('r.neededOn')` để giữ cột sắp xếp trong truy vấn bao ngoài.
      qb.addSelect('r.neededOn').orderBy('r.neededOn', 'ASC').addOrderBy('o.id', 'ASC');
    } else {
      qb.orderBy('o.createdAt', 'DESC').addOrderBy('o.id', 'DESC');
    }
    if (user.role === 'buyer') qb.andWhere('r.buyerId = :uid', { uid: user.id });
    const profile =
      user.role === 'artisan' ? await this.profiles.findOneBy({ accountId: user.id }) : null;
    if (user.role === 'artisan') {
      qb.innerJoin(Allocation, 'a', 'a.orderId = o.id AND a.artisanId = :aid', {
        aid: profile?.id ?? '',
      });
    }
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.late) {
      qb.andWhere(
        (sub) => {
          const late = sub
            .subQuery()
            .select('x.orderId')
            .from(Allocation, 'x')
            .where("x.status IN ('pending', 'in_production')")
            .andWhere('x.committedOn < :today');
          if (user.role === 'artisan')
            late.andWhere('x.artisanId = :lateArtisanId', { lateArtisanId: profile?.id });
          const lateQuery = late.getQuery();
          return `o.id IN ${lateQuery}`;
        },
        { today },
      );
    }
    const pageSize = query.pageSize ?? 20;
    const [rows, total] = await qb
      .skip((query.page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();
    const [requests, allAllocations] = await Promise.all([
      this.requests.findBy({ id: In(rows.map((o) => o.requestId)) }),
      this.allocations.findBy({ orderId: In(rows.map((o) => o.id)) }),
    ]);
    // Nhãn "Đến lượt bạn" cho khách mua: đơn có đề nghị điều phối lại đang chờ chính khách xác nhận (QT-PB-18).
    const waitingForBuyer =
      user.role === 'buyer'
        ? await this.reallocations.awaitingBuyer(rows.map((o) => o.id))
        : new Set<string>();
    return {
      total,
      items: rows.map((o) => {
        const r = requests.find((x) => x.id === o.requestId)!;
        const parts = allAllocations.filter((a) => a.orderId === o.id && a.status !== 'cancelled');
        const mine =
          user.role === 'artisan'
            ? allAllocations.filter((a) => a.orderId === o.id && a.artisanId === profile?.id)
            : parts;
        return {
          id: o.id,
          requestId: r.id,
          code: r.code,
          title: r.title,
          status: r.status,
          quantity:
            user.role === 'artisan' ? mine.reduce((sum, a) => sum + a.quantity, 0) : o.quantity,
          requestQuantity: r.quantity,
          unit: r.unit,
          ...(user.role === 'artisan' ? {} : { totalValue: o.totalValue }),
          neededOn: r.neededOn,
          partsTotal: mine.length,
          partsDelivered: mine.filter((a) => a.status === 'delivered').length,
          late: mine.some((a) => isLate(a, today)),
          ...(user.role === 'buyer' ? { awaitingBuyer: waitingForBuyer.has(o.id) } : {}),
          createdAt: o.createdAt.toISOString(),
        };
      }),
    };
  }

  private async allocationRows(orderId: string) {
    const rows = await this.allocations.find({ where: { orderId }, order: { createdAt: 'ASC' } });
    const [notes, links] = await Promise.all([
      this.notes.find({
        where: { allocationId: In(rows.map((r) => r.id)) },
        order: { createdAt: 'ASC' },
      }),
      this.allocationBatches.findBy({ allocationId: In(rows.map((r) => r.id)) }),
    ]);
    const batches = await this.batches.findBy({ id: In(links.map((l) => l.batchId)) });
    const products = await this.products.findBy({ id: In(batches.map((b) => b.productId)) });
    return { rows, notes, links, batches, products };
  }

  private async allocationView(
    orderId: string,
    filter: (a: Allocation) => boolean,
    audience: 'buyer' | 'artisan' | 'admin',
  ) {
    const today = vnDate(this.clock.now());
    const { rows, notes, links, batches, products } = await this.allocationRows(orderId);
    const shown = rows.filter(filter);
    const artisanIds = shown.map((a) => a.artisanId);
    const [cards, profiles] = await Promise.all([
      this.cards(artisanIds),
      this.profiles.findBy({ id: In(artisanIds) }),
    ]);
    const accounts = await this.accounts.findBy({ id: In(profiles.map((p) => p.accountId)) });
    // QT-PB-17: phản ánh chỉ gửi tới khách mua và BQL; nhà vườn không nhận khóa `complaints` trong phản hồi.
    const complaints =
      audience === 'artisan' ? null : await this.complaints.byAllocation(shown.map((a) => a.id));
    return shown.map((a) => {
      const profile = profiles.find((p) => p.id === a.artisanId);
      const account = accounts.find((x) => x.id === profile?.accountId);
      return {
        id: a.id,
        artisan: cards.get(a.artisanId) ?? null,
        // QT-BG-21, QĐ-24: khách mua của đơn thấy địa chỉ vườn và số điện thoại của nhà vườn có phần phân bổ.
        contact:
          audience === 'artisan'
            ? null
            : { address: profile?.address ?? '', phone: account?.phone ?? '' },
        quantity: a.quantity,
        unitPrice: a.unitPrice,
        total: lineTotal(a.quantity, a.unitPrice),
        committedOn: a.committedOn,
        status: a.status,
        late: isLate(a, today),
        startedOn: a.startedOn,
        deliveredOn: a.deliveredOn,
        deliveredQty: a.deliveredQty,
        shortfallReason: a.shortfallReason,
        cancelReason: a.cancelReason,
        receivedAt: a.receivedAt?.toISOString() ?? null,
        ...(complaints ? { complaints: complaints.get(a.id) ?? [] } : {}),
        notes: notes
          .filter((n) => n.allocationId === a.id)
          .map((n) => ({ id: n.id, note: n.note, at: n.createdAt.toISOString() })),
        batches: links
          .filter((l) => l.allocationId === a.id)
          .map((l) => {
            const b = batches.find((x) => x.id === l.batchId);
            return b
              ? {
                  id: b.id,
                  code: b.code,
                  name: b.name,
                  productName: products.find((p) => p.id === b.productId)?.name ?? '',
                }
              : null;
          })
          .filter((x) => x !== null),
      };
    });
  }

  async orderDetail(user: AuthUser, orderId: string) {
    const order = await this.orders.findOneBy({ id: orderId });
    if (!order) throw notFound('Không tìm thấy đơn hàng.');
    const request = await this.requests.findOneByOrFail({ id: order.requestId });
    assertCompleteRequest(request);
    let audience: 'buyer' | 'artisan' | 'admin';
    let myArtisanId: string | null = null;
    if (user.role === 'admin') audience = 'admin';
    else if (user.role === 'buyer') {
      if (request.buyerId !== user.id) throw forbidden();
      audience = 'buyer';
    } else {
      const profile = await this.profiles.findOneBy({ accountId: user.id });
      const mine = profile
        ? await this.allocations.existsBy({ orderId, artisanId: profile.id })
        : false;
      if (!profile || !mine) throw forbidden();
      audience = 'artisan';
      myArtisanId = profile.id;
    }
    // QT-PB-13: nhà vườn chỉ thấy phần của mình, không thấy đơn giá hay số lượng của nhà vườn khác.
    const allocations = await this.allocationView(
      orderId,
      (a) => audience !== 'artisan' || a.artisanId === myArtisanId,
      audience,
    );
    const all = await this.allocations.findBy({ orderId });
    const summary = summarizeOrderFulfillment(all, request.status);
    const category = await this.categories.findOneBy({ id: request.categoryId });
    const buyer = await this.accounts.findOneByOrFail({ id: request.buyerId });
    const view = {
      id: order.id,
      requestId: request.id,
      code: request.code,
      title: request.title,
      status: request.status,
      categoryName: category?.name ?? '',
      specification: request.specification,
      unit: request.unit,
      requestQuantity: request.quantity,
      orderQuantity: order.quantity,
      neededOn: request.neededOn,
      receiveMethod: request.receiveMethod,
      deliveryAddress: request.deliveryAddress,
      acceptedAt: request.acceptedAt?.toISOString() ?? null,
      cancelReason: request.cancelReason,
      createdAt: order.createdAt.toISOString(),
      buyer: {
        name: request.contactName,
        phone: request.contactPhone,
        email: request.contactEmail,
        organization: buyer.organization,
      },
      allocations,
    };
    if (audience === 'artisan') return view;
    return {
      ...view,
      // QT-PB-18: lịch sử điều phối lại kèm lý do và việc cần khách xác nhận; nhà vườn không nhận khóa này.
      reallocations: await this.reallocations.forOrder(orderId, audience),
      totalValue: order.totalValue,
      fromPlan: order.planId !== null,
      partsTotal: summary.partsTotal,
      partsDelivered: summary.partsDelivered,
      deliveredQty: summary.deliveredQty,
      // QT-PB-12: số lượng thiếu = phần bị hủy + phần giao thiếu.
      missingQty: summary.missingQty,
      cancelledParts: summary.cancelledParts,
      late: all.some((a) => isLate(a, vnDate(this.clock.now()))),
    };
  }

  async allocationForArtisan(user: AuthUser, allocationId: string) {
    const allocation = await this.allocations.findOneBy({ id: allocationId });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    return this.orderDetail(user, allocation.orderId);
  }
}
