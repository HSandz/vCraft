import { listRfqLines, listBidLines } from '../quotations/rfq-lines.js';
import { SelfSplitService, type AcceptedLine } from './self-split.service.js';
import type { AcceptSplitDto } from './self-split.dto.js';
import { COORDINATOR_ROLES } from '../auth/admin-roles.js';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { PaymentsService } from '../payments/payments.service.js';
import { SupplyPlanService } from './supply-plan.service.js';
import { assertCompleteRequest } from '../quotations/quotation.entities.js';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { assertTradingFarms } from '../artisans/farm-access.js';
import { Product } from '../catalog/catalog.entities.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Bid, QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { nextStatus } from '../quotations/request-rules.js';
import { Allocation, Order, PlanLine, SupplyPlan } from './order.entities.js';
import { OrderQueryService } from './order-query.service.js';

/**
 * Khách mua chốt đơn: chấp nhận một chào giá, tự chia nhiều chào giá hoặc chấp nhận phương án của BQL. Ba đường đều
 * tạo đơn, phần phân bổ và hợp đồng dưới khóa yêu cầu gốc (KT-07), đúng một lần dù bấm lặp.
 */
@Injectable()
export class OrderAcceptanceService {
  constructor(
    private readonly locker: RequestLocker,
    private readonly supplyPlans: SupplyPlanService,
    private readonly selfSplit: SelfSplitService,
    private readonly payments: PaymentsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
    private readonly query: OrderQueryService,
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
    this.assertVerified(buyer);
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
    return this.query.orderDetail(buyer, orderId);
  }

  private assertVerified(buyer: AuthUser) {
    if (!buyer.emailVerifiedAt)
      throw forbidden(
        'Vui lòng xác minh email trước khi chấp nhận chào giá.',
        'EMAIL_NOT_VERIFIED',
      );
  }

  async acceptSplit(buyer: AuthUser, id: string, dto: AcceptSplitDto) {
    this.assertVerified(buyer);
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
    return this.query.orderDetail(buyer, orderId);
  }

  async acceptPlan(
    buyer: AuthUser,
    requestId: string,
    planId: string,
    planVersion: number,
    confirmPartial: boolean,
    payUpfront = false,
  ) {
    this.assertVerified(buyer);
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
    return this.query.orderDetail(buyer, orderId);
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
}
