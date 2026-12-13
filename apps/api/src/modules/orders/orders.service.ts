import { listRfqLines, listBidLines } from '../quotations/rfq-lines.js';
import { SelfSplitService, type AcceptedLine } from './self-split.service.js';
import type { AcceptSplitDto } from './self-split.dto.js';
import { allocationSubtotal } from '../payments/money.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { FulfillmentService } from './fulfillment.service.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { PaymentsService } from '../payments/payments.service.js';
import { SupplyPlanService } from './supply-plan.service.js';
import { ORDER_ADMIN_ROLES, hasRole } from '../auth/admin-roles.js';
import { transactionRepository } from '../operations/idempotency.js';
import { assertCompleteRequest } from '../quotations/quotation.entities.js';
import { Inject, Injectable } from '@nestjs/common';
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
import { assertTradingFarms, resolveFarmProfile } from '../artisans/farm-access.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { Review } from '../reviews/review.entities.js';
import { deliveryReferenceDate, isWithinReviewWindow } from '../reviews/review-rules.js';
import { Batch } from '../traceability/traceability.entities.js';
import { visitStatus } from '../village-map/visit-status.js';
import { Bid, Invitation, QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { acceptingBidsWhere } from '../quotations/bid-deadline.js';
import { nextStatus } from '../quotations/request-rules.js';
import { applyBatchLinks, recordBatchDelivery, releaseBatchLinks } from './batch-capacity.js';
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
import type { DeliverDto, LinkBatchesDto } from './orders.dto.js';
import { summarizeOrderFulfillment } from './fulfillment.js';
import { isLate } from './plan-rules.js';

/** Số mục tối đa mỗi nhóm trong "Việc cần làm" của nhà vườn. */
const WORK_LIMIT = 5;

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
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
    @InjectRepository(Review) private readonly reviews: Repository<Review>,
    private readonly locker: RequestLocker,
    private readonly supplyPlans: SupplyPlanService,
    private readonly selfSplit: SelfSplitService,
    private readonly payments: PaymentsService,
    private readonly fulfillment: FulfillmentService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly media: MediaService,
    private readonly complaints: ComplaintsService,
    private readonly reallocations: ReallocationsService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly clock: Clock,
  ) {}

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

  async acceptBid(
    buyer: AuthUser,
    requestId: string,
    bidId: string,
    bidVersion: number,
    payUpfront = false,
  ) {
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
      const requestLines = await listRfqLines(manager, request.id);
      const quoteLines = await listBidLines(manager, [bid.id]);
      if (requestLines.length > 1 || quoteLines.some((line) => line.batchId)) {
        const split = await this.selfSplit.prepare(manager, request, {
          allocations: requestLines.map((line) => ({
            bidId,
            bidVersion,
            rfqLineItemId: line.id,
            quantity: line.quantity,
          })),
        });
        return this.createOrder(manager, request, split, null, buyer.id, payUpfront);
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
        payUpfront,
      );
    });
    return this.orderDetail(buyer, orderId);
  }

  async acceptSplit(buyer: AuthUser, id: string, dto: AcceptSplitDto) {
    if (!buyer.emailVerifiedAt)
      throw forbidden(
        'Vui lòng xác minh email trước khi chấp nhận chào giá.',
        'EMAIL_NOT_VERIFIED',
      );
    const orderId = await this.locker.run(id, async (manager, request) => {
      await this.ownRequestForAccept(manager, buyer, request);
      const selections = await this.selfSplit.prepare(manager, request, dto);
      return this.createOrder(
        manager,
        request,
        selections,
        null,
        buyer.id,
        dto.payUpfront === true,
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
    payUpfront = false,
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
          await this.supplyPlans.planCurrent(plan),
        );
      }
      const lines = await manager.getRepository(PlanLine).findBy({ planId });
      const selections = await this.supplyPlans.commercialSelections(
        manager,
        request,
        lines,
        confirmPartial,
      );
      if (selections)
        return this.createOrder(manager, request, selections, plan, buyer.id, payUpfront);
      const bids = await manager.getRepository(Bid).findBy({ requestId });
      this.supplyPlans.assertLines(lines, bids, request);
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
      return this.createOrder(manager, request, accepted, plan, buyer.id, payUpfront);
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
    payUpfront: boolean,
  ): Promise<string> {
    const now = this.clock.now();
    await assertTradingFarms(
      manager,
      lines.map((l) => l.bid.artisanId),
    );
    const quantity = lines.reduce((s, l) => s + l.quantity, 0);
    const totalValue = Number(
      lines.reduce(
        (sum, line) =>
          sum + (line.valuationVnd ?? BigInt(line.quantity) * BigInt(line.bid.unitPrice)),
        0n,
      ),
    );
    const order = await manager.getRepository(Order).save(
      manager.getRepository(Order).create({
        requestId: request.id,
        planId: plan?.id ?? null,
        quantity,
        totalValue,
        status: 'awaiting_deposit',
        depositDueAt: new Date(now.getTime() + 24 * 60 * 60_000),
        depositBps: payUpfront ? 10000 : (this.config.defaultDepositBps ?? 3000),
        commissionBps: 300,
      }),
    );
    const farms = await manager.findBy(ArtisanProfile, {
      id: In(lines.map(({ bid }) => bid.artisanId)),
    });
    const product = request.referenceProductId
      ? await manager.findOneBy(Product, { id: request.referenceProductId })
      : null;
    const allocations = await manager.getRepository(Allocation).save(
      lines.map(({ bid, quantity: q, breakdown, valuationVnd }) =>
        manager.getRepository(Allocation).create({
          orderId: order.id,
          artisanId: bid.artisanId,
          bidId: bid.id,
          quantity: q,
          unitPrice: bid.unitPrice,
          valuationVnd: valuationVnd?.toString() ?? null,
          committedOn: bid.deliverableOn,
          status: 'pending',
          contractSnapshot: {
            farmName: farms.find((farm) => farm.id === bid.artisanId)!.name,
            productName: product?.name ?? null,
            bundleSize: product?.bundleSize ?? null,
            unit: breakdown && breakdown.length > 1 ? null : (breakdown?.[0]?.unit ?? request.unit),
            ...(breakdown ? { lines: breakdown } : {}),
          },
        }),
      ),
    );
    await this.selfSplit.reserve(manager, lines, allocations);
    await this.history.record(manager, {
      entityType: 'order',
      entityId: order.id,
      from: null,
      to: 'awaiting_deposit',
      actorId,
    });
    await this.payments.invoices.issue(
      manager,
      order,
      request,
      'pro_forma',
      BigInt(order.totalValue),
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
    await this.notifications.notifyAdmins(
      manager,
      {
        type: 'order.created',
        title: `Đơn hàng mới từ yêu cầu ${request.code}`,
        link: `/quan-tri/don-hang/${order.id}`,
      },
      COORDINATOR_ROLES,
    );
    return order.id;
  }

  // =====================================================================
  // Nhà vườn thực hiện phần phân bổ (CT-05, CT-06; TC-10)
  // =====================================================================

  private async ownAllocation(user: AuthUser, allocationId: string) {
    const { profile } = await resolveFarmProfile(
      transactionRepository(this.profiles).manager,
      user,
    );
    const allocation = await transactionRepository(this.allocations).findOneBy({
      id: allocationId,
    });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    if (allocation.artisanId !== profile.id) throw forbidden();
    const order = await transactionRepository(this.orders).findOneByOrFail({
      id: allocation.orderId,
    });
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
      const order = await manager.findOneByOrFail(Order, { id: current.orderId });
      if (order.status && !['in_production', 'disputed'].includes(order.status))
        throw conflict('Cần thanh toán đặt cọc trước khi bắt đầu.', 'DEPOSIT_REQUIRED');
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
      if (!['pending', 'in_production'].includes(current.status)) {
        throw conflict('Phần việc đã kết thúc nên không thêm ghi chú được.', 'CONFLICT', {
          status: current.status,
        });
      }
      await manager.getRepository(AllocationNote).insert({ allocationId, note });
    });
    return this.allocationForArtisan(user, allocationId);
  }

  async linkBatches(user: AuthUser, allocationId: string, dto: LinkBatchesDto) {
    const { profile, requestId } = await this.ownAllocation(user, allocationId);
    if (dto.items === undefined && dto.batchIds === undefined) {
      throw invalid({ batchIds: ['Vui lòng chọn lô hoa hoặc nhập số lượng giữ chỗ.'] });
    }
    if (dto.items) {
      const seen = new Set<string>();
      for (const item of dto.items) {
        if (seen.has(item.batchId)) {
          throw invalid({ items: ['Không chọn trùng một lô hoa nhiều lần.'] });
        }
        seen.add(item.batchId);
      }
    }
    await this.withAllocation(requestId, allocationId, async (manager, _request, current) => {
      if (!['pending', 'in_production'].includes(current.status)) {
        throw conflict('Phần việc đã kết thúc nên không đổi lô liên kết được.', 'CONFLICT', {
          status: current.status,
        });
      }
      let items = dto.items;
      if (!items) {
        const unique = [...new Set(dto.batchIds ?? [])];
        if (unique.length === 1) {
          const single = await manager.getRepository(Batch).findOneBy({ id: unique[0] });
          const tracked = single && (single.harvestedQty !== null || single.expectedQty !== null);
          items = [{ batchId: unique[0]!, allocatedQty: tracked ? current.quantity : 0 }];
        } else {
          items = unique.map((batchId) => ({ batchId, allocatedQty: 0 }));
        }
      }
      await applyBatchLinks(manager, current, profile.id, items);
    });
    return this.allocationForArtisan(user, allocationId);
  }

  async deliver(user: AuthUser, allocationId: string, dto: DeliverDto) {
    const { requestId } = await this.ownAllocation(user, allocationId);
    await this.withAllocation(requestId, allocationId, async (manager, request, current) => {
      const order = await manager.findOneByOrFail(Order, { id: current.orderId });
      if (order.status !== null)
        throw conflict('Hãy ghi nhận giao hàng qua chuyến giao.', 'SHIPMENT_REQUIRED');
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
      await recordBatchDelivery(
        manager,
        current.id,
        dto.deliveredQty,
        request.referenceProductId ?? null,
        current,
      );
      await this.farmMetrics.recalculateOperations(manager, current.artisanId);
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
    const allocation = await transactionRepository(this.allocations).findOneBy({
      id: allocationId,
    });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    const order = await transactionRepository(this.orders).findOneByOrFail({
      id: allocation.orderId,
    });
    if (order.status !== null) return this.fulfillment.confirm(buyer, order.id, allocationId);
    await this.locker.run(order.requestId, async (manager, request) => {
      if (request.buyerId !== buyer.id) throw forbidden();
      const current = await manager.findOneByOrFail(Allocation, { id: allocationId });
      if (!['delivered', 'confirmed'].includes(current.status)) {
        throw conflict('Phần việc này chưa được nhà vườn ghi nhận đã giao.', 'CONFLICT', {
          status: current.status,
        });
      }
      if (!current.receivedAt) {
        await manager.update(Allocation, allocationId, {
          receivedAt: this.clock.now(),
          status: 'confirmed',
        });
        await this.history.record(manager, {
          entityType: 'allocation',
          entityId: allocationId,
          from: 'delivered',
          to: 'confirmed',
          actorId: buyer.id,
        });
        await this.farmMetrics.recalculateOperations(manager, current.artisanId);
      }
    });
    return this.orderDetail(buyer, order.id);
  }

  // =====================================================================
  // BQL hủy đơn hoặc hủy một phần (CT-09, QT-PB-20)
  // =====================================================================

  async cancelOrder(admin: AuthUser, orderId: string, reason: string) {
    const order = await transactionRepository(this.orders).findOneBy({ id: orderId });
    if (!order) throw notFound('Không tìm thấy đơn hàng.');
    await this.locker.run(order.requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const lockedOrder = await manager.findOneByOrFail(Order, { id: orderId });
      if (lockedOrder.status === 'awaiting_deposit') {
        await this.fulfillment.cancelUnfunded(manager, lockedOrder, request, reason, admin);
        return;
      }
      if (nextStatus(request.status, 'cancel_after_accept', 'admin') === null) {
        throw conflict('Đơn hàng không còn ở trạng thái cho phép hủy.', 'CONFLICT', {
          status: request.status,
        });
      }
      const all = await manager.getRepository(Allocation).findBy({ orderId });
      if (
        all.some((a) => ['in_transit', 'delivered', 'disputed', 'confirmed'].includes(a.status))
      ) {
        throw conflict(
          'Đã có phần được giao nên không hủy cả đơn được. Hãy hủy riêng phần chưa giao.',
          'HAS_DELIVERED_PART',
        );
      }
      for (const a of all.toSorted((a, b) => a.artisanId.localeCompare(b.artisanId))) {
        if (a.status === 'cancelled' || a.status === 'reallocated') continue;
        await this.payments.escrow.refundCancelled(manager, a, admin.id);
        await manager.query(
          "UPDATE shipments SET status = 'cancelled' WHERE \"allocationId\" = $1 AND status = 'planned'",
          [a.id],
        );
        await this.history.record(manager, {
          entityType: 'allocation',
          entityId: a.id,
          from: a.status,
          to: 'cancelled',
          actorId: admin.id,
          reason,
        });
        a.status = 'cancelled';
        a.cancelReason = reason;
        await manager.getRepository(Allocation).save(a);
        await releaseBatchLinks(manager, a.id);
      }
      if (lockedOrder.status)
        await this.payments.orderStatus(manager, lockedOrder, 'cancelled', admin.id, reason);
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
    const allocation = await transactionRepository(this.allocations).findOneBy({
      id: allocationId,
    });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    const order = await transactionRepository(this.orders).findOneByOrFail({
      id: allocation.orderId,
    });
    await this.withAllocation(order.requestId, allocationId, async (manager, request, current) => {
      if (!['pending', 'in_production'].includes(current.status)) {
        throw conflict('Chỉ hủy được phần đang chờ bắt đầu hoặc đang sản xuất.', 'CONFLICT', {
          status: current.status,
        });
      }
      const others = await manager.getRepository(Allocation).findBy({ orderId: order.id });
      if (
        !others.some(
          (a) => a.id !== current.id && a.status !== 'cancelled' && a.status !== 'reallocated',
        )
      ) {
        throw conflict(
          'Đây là phần cuối cùng của đơn. Hãy dùng chức năng hủy đơn.',
          'LAST_ALLOCATION',
        );
      }
      const from = current.status;
      await this.payments.escrow.refundCancelled(manager, current, admin.id);
      current.status = 'cancelled';
      current.cancelReason = reason;
      await manager.getRepository(Allocation).save(current);
      await releaseBatchLinks(manager, current.id);
      await this.history.record(manager, {
        entityType: 'allocation',
        entityId: current.id,
        from,
        to: 'cancelled',
        actorId: admin.id,
        reason,
      });
      const lockedOrder = await manager.findOneByOrFail(Order, { id: order.id });
      if (lockedOrder.status) {
        lockedOrder.totalValue -= Number(allocationSubtotal(current));
        await manager.save(Order, lockedOrder);
      }
      await this.reallocations.expireForAllocation(manager, current.id, 'Phần nguồn đã bị hủy.');
      if (lockedOrder.status && lockedOrder.status !== 'awaiting_deposit') {
        await this.fulfillment.refreshOrder(manager, lockedOrder, request, admin.id);
      } else {
        await this.resync(manager, request);
      }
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
    const rows = await transactionRepository(this.profiles).findBy({ id: In(artisanIds) });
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
    const manager = transactionRepository(this.profiles).manager;
    const { profile, isOwner } = await resolveFarmProfile(manager, user);
    const now = this.clock.now();
    const today = vnDate(now);
    const [awaiting, parts, drafts, activeBatchRows, avatarMap, gardenMap, tourCountRows] =
      await Promise.all([
        transactionRepository(this.requests)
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
        transactionRepository(this.allocations)
          .createQueryBuilder('a')
          .where('a.artisanId = :aid', { aid: profile.id })
          .andWhere("a.status IN ('pending', 'in_production')")
          .orderBy('a.committedOn', 'ASC')
          .addOrderBy('a.createdAt', 'ASC')
          .take(WORK_LIMIT)
          .getManyAndCount(),
        transactionRepository(this.batches).findAndCount({
          where: { artisanId: profile.id, status: 'draft' },
          order: { createdAt: 'DESC' },
          take: WORK_LIMIT,
        }),
        transactionRepository(this.batches).find({
          where: { artisanId: profile.id, status: In(['published', 'draft']) },
          order: { status: 'DESC', contentUpdatedAt: 'DESC', createdAt: 'DESC' },
          take: WORK_LIMIT,
        }),
        this.media.forOwners('artisan-avatar', [profile.id]),
        this.media.forOwners('artisan-garden', [profile.id]),
        manager.query<{ cnt: number }[]>(
          `SELECT count(*)::int AS cnt
           FROM tour_bookings b
           JOIN tour_slots s ON s.id = b."slotId"
           WHERE b."artisanId" = $1
             AND b.status IN ('confirmed', 'checked_in')
             AND s."visitDate" = $2`,
          [profile.id, today],
        ),
      ]);
    const pendingReallocations = await this.reallocations.pendingForArtisan(user, WORK_LIMIT);
    const batchIds = activeBatchRows.map((b) => b.id);
    const productIds = [
      ...new Set([
        ...drafts[0].map((b) => b.productId),
        ...activeBatchRows.map((b) => b.productId),
      ]),
    ];
    const [orders, productRows, milestoneMeta] = await Promise.all([
      transactionRepository(this.orders).findBy({ id: In(parts[0].map((a) => a.orderId)) }),
      productIds.length > 0
        ? transactionRepository(this.products).findBy({ id: In(productIds) })
        : Promise.resolve([]),
      batchIds.length > 0
        ? manager.query<
            {
              batchId: string;
              count: number;
              latestId: string | null;
              latestStage: string | null;
              latestMilestoneOn: string | null;
            }[]
          >(
            `SELECT m."batchId" AS "batchId",
                    COUNT(*)::int AS count,
                    (ARRAY_AGG(m.id ORDER BY m."doneOn" DESC, m."createdAt" DESC))[1] AS "latestId",
                    (ARRAY_AGG(m.stage ORDER BY m."doneOn" DESC, m."createdAt" DESC))[1] AS "latestStage",
                    (ARRAY_AGG(m."doneOn"::text ORDER BY m."doneOn" DESC, m."createdAt" DESC))[1] AS "latestMilestoneOn"
             FROM milestones m
             WHERE m."batchId" = ANY($1::uuid[])
             GROUP BY m."batchId"`,
            [batchIds],
          )
        : Promise.resolve([]),
    ]);
    const latestMilestoneIds = milestoneMeta
      .map((row) => row.latestId)
      .filter((id): id is string => Boolean(id));
    const [requests, milestonePhotos] = await Promise.all([
      transactionRepository(this.requests).findBy({
        id: In(orders.map((o) => o.requestId)),
      }),
      latestMilestoneIds.length > 0
        ? this.media.forOwners('milestone', latestMilestoneIds)
        : Promise.resolve(new Map()),
    ]);
    const metaByBatch = new Map(milestoneMeta.map((row) => [row.batchId, row]));
    return {
      today,
      farm: {
        id: profile.id,
        slug: profile.slug,
        name: profile.name,
        publicReady: profile.publicReady,
        avatar: (avatarMap.get(profile.id) ?? [])[0] ?? null,
        coverPhoto: (gardenMap.get(profile.id) ?? [])[0] ?? null,
        visitStatus: visitStatus(profile, now),
        canToggleVisit: isOwner,
        visitSettings: isOwner
          ? {
              enabled: profile.visitEnabled,
              schedule: profile.visitSchedule ?? Array.from({ length: 7 }, () => null),
              activities: profile.visitActivities ?? [],
              fee: profile.visitFee,
              notes: profile.visitNotes,
              paused: profile.visitPaused,
              pausedReason: profile.visitPausedReason,
              reopenOn: profile.visitReopenOn,
            }
          : null,
      },
      todayToursCount: Number(tourCountRows[0]?.cnt ?? 0),
      activeBatches: activeBatchRows.map((b) => {
        const meta = metaByBatch.get(b.id);
        return {
          id: b.id,
          code: b.code,
          name: b.name,
          productName: productRows.find((p) => p.id === b.productId)?.name ?? '',
          status: b.status as 'draft' | 'published',
          startDate: b.startDate,
          expectedHarvestOn: b.expectedHarvestOn ?? null,
          milestoneCount: Number(meta?.count ?? 0),
          latestStage: meta?.latestStage ?? null,
          latestMilestoneOn: meta?.latestMilestoneOn ?? null,
          latestPhoto: meta?.latestId ? (milestonePhotos.get(meta.latestId)?.[0] ?? null) : null,
        };
      }),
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
            inspectionEndsAt: a.inspectionEndsAt,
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
    query: {
      status?: string;
      late?: boolean;
      as?: 'buyer' | 'farm';
      page: number;
      pageSize?: number;
    },
  ) {
    if (user.role !== 'member' && !hasRole(user.role, ORDER_ADMIN_ROLES)) throw forbidden();
    // Thành viên có thể vừa mua vừa là nhà vườn: góc nhìn chọn rõ theo `as`, không suy từ vai trò.
    const isBuyer = user.role === 'member' && query.as !== 'farm';
    const isFarm = user.role === 'member' && query.as === 'farm';
    const today = vnDate(this.clock.now());
    const qb = transactionRepository(this.orders)
      .createQueryBuilder('o')
      .innerJoin(QuotationRequest, 'r', 'r.id = o.requestId');
    if (query.late) {
      // TypeORM phân trang (`skip`/`take`) qua join dùng `SELECT DISTINCT distinctAlias.*`:
      // phải `addSelect('r.neededOn')` để giữ cột sắp xếp trong truy vấn bao ngoài.
      qb.addSelect('r.neededOn').orderBy('r.neededOn', 'ASC').addOrderBy('o.id', 'ASC');
    } else {
      qb.orderBy('o.createdAt', 'DESC').addOrderBy('o.id', 'DESC');
    }
    if (isBuyer) qb.andWhere('r.buyerId = :uid', { uid: user.id });
    const profile = isFarm
      ? (await resolveFarmProfile(transactionRepository(this.profiles).manager, user)).profile
      : null;
    if (profile && profile.status !== 'active') throw forbidden();
    if (isFarm) {
      qb.innerJoin(Allocation, 'a', 'a.orderId = o.id AND a.artisanId = :aid', {
        aid: profile?.id ?? '',
      });
    }
    if (query.status)
      qb.andWhere('COALESCE(o.status, r.status) = :status', { status: query.status });
    if (query.late) {
      qb.andWhere(
        (sub) => {
          const late = sub
            .subQuery()
            .select('x.orderId')
            .from(Allocation, 'x')
            .where("x.status IN ('pending', 'in_production', 'packed', 'in_transit')")
            .andWhere('x.committedOn < :today');
          if (isFarm) late.andWhere('x.artisanId = :lateArtisanId', { lateArtisanId: profile?.id });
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
      transactionRepository(this.requests).findBy({ id: In(rows.map((o) => o.requestId)) }),
      transactionRepository(this.allocations).findBy({ orderId: In(rows.map((o) => o.id)) }),
    ]);
    // Nhãn "Đến lượt bạn" cho khách mua: đơn có đề nghị điều phối lại đang chờ chính khách xác nhận (QT-PB-18).
    const waitingForBuyer = isBuyer
      ? await this.reallocations.awaitingBuyer(rows.map((o) => o.id))
      : new Set<string>();
    return {
      total,
      items: rows.map((o) => {
        const r = requests.find((x) => x.id === o.requestId)!;
        const parts = allAllocations.filter(
          (a) => a.orderId === o.id && a.status !== 'cancelled' && a.status !== 'reallocated',
        );
        const mine = isFarm
          ? allAllocations.filter((a) => a.orderId === o.id && a.artisanId === profile?.id)
          : parts;
        return {
          id: o.id,
          requestId: r.id,
          code: r.code,
          title: r.title,
          status: o.status ?? r.status,
          quantity: isFarm ? mine.reduce((sum, a) => sum + a.quantity, 0) : o.quantity,
          requestQuantity: r.quantity,
          unit: r.unit,
          ...(isFarm ? {} : { totalValue: o.totalValue }),
          neededOn: r.neededOn,
          partsTotal: mine.length,
          partsDelivered: mine.filter((a) =>
            ['delivered', 'confirmed', 'disputed'].includes(a.status),
          ).length,
          late: mine.some((a) => isLate(a, today)),
          ...(isBuyer ? { awaitingBuyer: waitingForBuyer.has(o.id) } : {}),
          createdAt: o.createdAt.toISOString(),
        };
      }),
    };
  }

  private async allocationRows(orderId: string) {
    const rows = await transactionRepository(this.allocations).find({
      where: { orderId },
      order: { createdAt: 'ASC' },
    });
    const [notes, links] = await Promise.all([
      transactionRepository(this.notes).find({
        where: { allocationId: In(rows.map((r) => r.id)) },
        order: { createdAt: 'ASC' },
      }),
      transactionRepository(this.allocationBatches).findBy({
        allocationId: In(rows.map((r) => r.id)),
      }),
    ]);
    const batches = await transactionRepository(this.batches).findBy({
      id: In(links.map((l) => l.batchId)),
    });
    const products = await transactionRepository(this.products).findBy({
      id: In(batches.map((b) => b.productId)),
    });
    return { rows, notes, links, batches, products };
  }

  private async allocationView(
    orderId: string,
    filter: (a: Allocation) => boolean,
    audience: 'buyer' | 'artisan' | 'admin',
  ) {
    const now = this.clock.now();
    const today = vnDate(now);
    const { rows, notes, links, batches, products } = await this.allocationRows(orderId);
    const shown = rows.filter(filter);
    const artisanIds = shown.map((a) => a.artisanId);
    const [cards, profiles, reviews] = await Promise.all([
      this.cards(artisanIds),
      transactionRepository(this.profiles).findBy({ id: In(artisanIds) }),
      audience === 'buyer' && shown.length > 0
        ? transactionRepository(this.reviews).findBy({
            allocationId: In(shown.map((a) => a.id)),
          })
        : Promise.resolve([]),
    ]);
    const accounts = await transactionRepository(this.accounts).findBy({
      id: In(profiles.map((p) => p.accountId)),
    });
    // QT-PB-17: phản ánh chỉ gửi tới khách mua và BQL; nhà vườn không nhận khóa `complaints` trong phản hồi.
    const complaints =
      audience === 'artisan' ? null : await this.complaints.byAllocation(shown.map((a) => a.id));
    return shown.map((a) => {
      const profile = profiles.find((p) => p.id === a.artisanId);
      const account = accounts.find((x) => x.id === profile?.accountId);
      const card = cards.get(a.artisanId);
      const review = reviews.find((r) => r.allocationId === a.id) ?? null;
      const canReview =
        audience === 'buyer' &&
        a.status === 'confirmed' &&
        !review &&
        isWithinReviewWindow(deliveryReferenceDate(a), now);
      return {
        id: a.id,
        artisanId: a.artisanId,
        artisan:
          card && a.contractSnapshot
            ? { ...card, name: a.contractSnapshot.farmName }
            : (card ?? null),
        contractSnapshot: a.contractSnapshot,
        // QT-BG-21, QĐ-24: khách mua của đơn thấy địa chỉ vườn và số điện thoại của nhà vườn có phần phân bổ.
        contact:
          audience === 'artisan'
            ? null
            : { address: profile?.address ?? '', phone: account?.phone ?? '' },
        quantity: a.quantity,
        unitPrice: a.unitPrice,
        total: Number(allocationSubtotal(a)),
        committedOn: a.committedOn,
        status: a.status,
        inspectionEndsAt: a.inspectionEndsAt,
        late: isLate(a, today),
        startedOn: a.startedOn,
        deliveredOn: a.deliveredOn,
        deliveredQty: a.deliveredQty,
        shortfallReason: a.shortfallReason,
        cancelReason: a.cancelReason,
        receivedAt: a.receivedAt?.toISOString() ?? null,
        ...(audience === 'buyer'
          ? {
              canReview,
              review: review
                ? {
                    id: review.id,
                    overallRating: review.overallRating,
                    createdAt: review.createdAt.toISOString(),
                  }
                : null,
            }
          : {}),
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
                  allocatedQty: l.allocatedQty,
                }
              : null;
          })
          .filter((x) => x !== null),
      };
    });
  }

  async orderDetail(user: AuthUser, orderId: string) {
    const order = await transactionRepository(this.orders).findOneBy({ id: orderId });
    if (!order) throw notFound('Không tìm thấy đơn hàng.');
    const request = await transactionRepository(this.requests).findOneByOrFail({
      id: order.requestId,
    });
    assertCompleteRequest(request);
    let audience: 'buyer' | 'artisan' | 'admin';
    let myArtisanId: string | null = null;
    if (hasRole(user.role, ORDER_ADMIN_ROLES)) audience = 'admin';
    else if (user.role === 'member' && request.buyerId === user.id) audience = 'buyer';
    else {
      const { profile } = await resolveFarmProfile(
        transactionRepository(this.profiles).manager,
        user,
      );
      if (profile.status !== 'active') throw forbidden();
      const mine = await transactionRepository(this.allocations).existsBy({
        orderId,
        artisanId: profile.id,
      });
      if (!mine) throw forbidden();
      audience = 'artisan';
      myArtisanId = profile.id;
    }
    // QT-PB-13: nhà vườn chỉ thấy phần của mình, không thấy đơn giá hay số lượng của nhà vườn khác.
    const allocations = await this.allocationView(
      orderId,
      (a) => audience !== 'artisan' || a.artisanId === myArtisanId,
      audience,
    );
    const all = await transactionRepository(this.allocations).findBy({ orderId });
    const summary = summarizeOrderFulfillment(all, request.status);
    const category = await transactionRepository(this.categories).findOneBy({
      id: request.categoryId,
    });
    const buyer = await transactionRepository(this.accounts).findOneByOrFail({
      id: request.buyerId,
    });
    const view = {
      id: order.id,
      requestId: request.id,
      code: request.code,
      title: request.title,
      status: order.status ?? request.status,
      commercial: order.status !== null,
      depositDueAt: order.depositDueAt,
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
    const allocation = await transactionRepository(this.allocations).findOneBy({
      id: allocationId,
    });
    if (!allocation) throw notFound('Không tìm thấy phần việc.');
    return this.orderDetail(user, allocation.orderId);
  }
}
