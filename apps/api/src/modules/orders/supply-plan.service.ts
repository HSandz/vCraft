import { requesterFarmIds } from './own-farm.js';
import { listRfqLines, listBidLines, type RfqLine } from '../quotations/rfq-lines.js';
import { SelfSplitService } from './self-split.service.js';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { COORDINATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { transactionRepository, writeManager } from '../operations/idempotency.js';
import { MediaService } from '../media/media.service.js';
import { assertCompleteRequest, Bid, QuotationRequest } from '../quotations/quotation.entities.js';
import { RequestLocker } from '../quotations/request-locker.js';
import { PlanLine, SupplyPlan } from './order.entities.js';
import type { PlanDto } from './orders.dto.js';
import { suggestPlan, validateLines, type LineInput } from './plan-rules.js';
import { averageUnitPrice, lineTotal, sumLineTotals } from './valuation.js';

@Injectable()
export class SupplyPlanService {
  constructor(
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(Bid) private readonly bids: Repository<Bid>,
    @InjectRepository(SupplyPlan) private readonly plans: Repository<SupplyPlan>,
    @InjectRepository(PlanLine) private readonly planLines: Repository<PlanLine>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    private readonly locker: RequestLocker,
    private readonly selfSplit: SelfSplitService,
    private readonly notifications: NotificationsService,
    private readonly history: HistoryService,
    private readonly media: MediaService,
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
    // QT-TK-11: không phân bổ cho nhà vườn của chính khách mua.
    const all = await manager.getRepository(Bid).findBy({ requestId: request.id });
    const own = await requesterFarmIds(manager, request.buyerId, [
      ...new Set(all.map((b) => b.artisanId)),
    ]);
    const bids = all.filter((b) => !own.has(b.artisanId));
    if (!bids.some((b) => b.status === 'submitted')) {
      throw conflict('Chưa có chào giá nào còn hiệu lực để lập phương án.', 'NO_LIVE_BID');
    }
    return bids;
  }

  async suggestion(requestId: string) {
    return this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const bids = await this.coordinationContext(manager, request);
      const requested = await listRfqLines(manager, request.id);
      if (requested.length > 1) {
        const live = bids.filter((bid) => bid.status === 'submitted');
        const offered = await listBidLines(
          manager,
          live.map((bid) => bid.id),
        );
        const lines = requested.flatMap((line) => {
          let remaining = line.quantity;
          return offered
            .filter((quote) => quote.rfqLineItemId === line.id)
            .sort(
              (a, b) => Number(a.unitPrice) - Number(b.unitPrice) || a.bidId.localeCompare(b.bidId),
            )
            .flatMap((quote) => {
              const quantity = Math.min(remaining, quote.maxQuantity);
              remaining -= quantity;
              return quantity > 0
                ? [
                    {
                      bidId: quote.bidId,
                      rfqLineItemId: line.id,
                      quantity,
                      bidVersion: live.find((bid) => bid.id === quote.bidId)!.version,
                    },
                  ]
                : [];
            });
        });
        const quantity = requested.reduce((sum, line) => sum + line.quantity, 0);
        return {
          lines,
          quantity,
          shortfall: quantity - lines.reduce((sum, line) => sum + line.quantity, 0),
        };
      }
      const { lines, shortfall } = suggestPlan(request, bids);
      return { lines, shortfall, quantity: request.quantity };
    });
  }

  private async savePlanLines(
    manager: EntityManager,
    plan: SupplyPlan,
    lines: PlanDto['lines'],
    bids: Bid[],
    request: QuotationRequest,
  ): Promise<void> {
    const selections = await this.commercialSelections(manager, request, lines);
    if (!selections) this.assertLines(lines, bids, request);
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
          rfqLineItemId: line.rfqLineItemId ?? null,
          bidVersion: line.bidVersion ?? null,
          unitPrice: selections
            ? Number(
                selections
                  .find((entry) => entry.bid.id === bid.id)!
                  .breakdown!.find((entry) => entry.rfqLineItemId === line.rfqLineItemId)!
                  .unitPriceVnd,
              )
            : bid.unitPrice,
          deliverableOn: bid.deliverableOn,
        };
      }),
    );
  }

  async createPlan(admin: AuthUser, requestId: string, dto: PlanDto) {
    const planId = await this.locker.run(requestId, async (manager, request) => {
      assertCompleteRequest(request);
      const bids = await this.coordinationContext(manager, request);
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
      await this.savePlanLines(manager, plan, dto.lines, bids, request);
      return plan.id;
    });
    return this.planView(planId);
  }

  assertLines(lines: LineInput[], bids: Bid[], request: QuotationRequest): void {
    assertCompleteRequest(request);
    const errors = validateLines(lines, bids, request);
    if (Object.keys(errors).length > 0) throw invalid(errors);
  }

  async commercialSelections(
    manager: EntityManager,
    request: QuotationRequest,
    lines: (LineInput & { rfqLineItemId?: string | null; bidVersion?: number | null })[],
    confirmPartial = true,
  ) {
    const requested = await listRfqLines(manager, request.id);
    if (requested.length <= 1 && lines.every((line) => !line.rfqLineItemId && !line.bidVersion))
      return null;
    if (lines.some((line) => !line.rfqLineItemId || !line.bidVersion || line.quantity < 1))
      throw invalid({ lines: ['Mỗi dòng cần có số lượng, dòng hoa và phiên bản chào giá.'] });
    return this.selfSplit.prepare(manager, request, {
      allocations: lines.map((line) => ({
        ...line,
        rfqLineItemId: line.rfqLineItemId!,
        bidVersion: line.bidVersion!,
      })),
      confirmPartial,
    });
  }

  private async loadPlan(planId: string): Promise<SupplyPlan> {
    const plan = await transactionRepository(this.plans).findOneBy({ id: planId });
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
      await this.savePlanLines(manager, plan, dto.lines, bids, request);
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

  async planCurrent(plan: SupplyPlan) {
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
      if (!(await this.commercialSelections(manager, request, lines)))
        this.assertLines(lines, bids, request);
      const total = lines.reduce((sum, l) => sum + l.quantity, 0);
      const requested = await listRfqLines(manager, request.id);
      const quantity = requested.reduce((sum, line) => sum + line.quantity, 0);
      if (total < (quantity || request.quantity) && !(plan.note && plan.note.trim().length >= 3)) {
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
    const request = await transactionRepository(this.requests).findOneBy({ id: requestId });
    if (!request) throw notFound('Không tìm thấy yêu cầu báo giá.');
    if (!hasRole(user.role, COORDINATOR_ROLES) && request.buyerId !== user.id) throw forbidden();
    const rows = await transactionRepository(this.plans).find({
      where: { requestId },
      order: { createdAt: 'DESC' },
    });
    // Khách mua không thấy bản nháp của BQL.
    const visible = hasRole(user.role, COORDINATOR_ROLES)
      ? rows
      : rows.filter((p) => p.sentAt !== null);
    if (visible.length === 0) return [];
    assertCompleteRequest(request);
    const lines = await transactionRepository(this.planLines).findBy({
      planId: In(visible.map((p) => p.id)),
    });
    const bidIds = [...new Set(lines.map((l) => l.bidId))];
    const artisanIds = [...new Set(lines.map((l) => l.artisanId))];
    const [bids, artisans] = await Promise.all([
      bidIds.length ? transactionRepository(this.bids).findBy({ id: In(bidIds) }) : [],
      artisanIds.length ? this.cards(artisanIds) : new Map(),
    ]);
    const requested = await listRfqLines(writeManager() ?? this.requests.manager, request.id);
    return visible.map((plan) =>
      this.formatPlanView(
        plan,
        request,
        lines.filter((l) => l.planId === plan.id),
        bids,
        artisans,
        requested,
      ),
    );
  }

  async getPlan(user: AuthUser, planId: string) {
    const plan = await this.loadPlan(planId);
    const request = await transactionRepository(this.requests).findOneByOrFail({
      id: plan.requestId,
    });
    assertCompleteRequest(request);
    if (!hasRole(user.role, COORDINATOR_ROLES)) {
      if (request.buyerId !== user.id || plan.sentAt === null) throw forbidden();
    }
    return this.planView(planId);
  }

  private async planView(planId: string) {
    const plan = await transactionRepository(this.plans).findOneByOrFail({ id: planId });
    const request = await transactionRepository(this.requests).findOneByOrFail({
      id: plan.requestId,
    });
    assertCompleteRequest(request);
    const lines = await transactionRepository(this.planLines).findBy({ planId });
    const bidIds = [...new Set(lines.map((l) => l.bidId))];
    const artisanIds = [...new Set(lines.map((l) => l.artisanId))];
    const [bids, artisans] = await Promise.all([
      bidIds.length ? transactionRepository(this.bids).findBy({ id: In(bidIds) }) : [],
      artisanIds.length ? this.cards(artisanIds) : new Map(),
    ]);
    return this.formatPlanView(
      plan,
      request,
      lines,
      bids,
      artisans,
      await listRfqLines(writeManager() ?? this.requests.manager, request.id),
    );
  }

  private formatPlanView(
    plan: SupplyPlan,
    request: Pick<QuotationRequest, 'quantity' | 'unit' | 'neededOn'>,
    lines: PlanLine[],
    bids: Bid[],
    artisans: Map<string, { slug: string; name: string; avatar: unknown }>,
    requested: RfqLine[],
  ) {
    const total = lines.reduce((s, l) => s + l.quantity, 0);
    const value = sumLineTotals(lines);
    const quantity = requested.reduce((sum, line) => sum + line.quantity, 0) || request.quantity!;
    return {
      id: plan.id,
      requestId: plan.requestId,
      status: plan.status,
      version: plan.version,
      note: plan.note,
      rejectReason: plan.rejectReason,
      sentAt: plan.sentAt?.toISOString() ?? null,
      partial: total < quantity,
      shortfall: Math.max(0, quantity - total),
      totalQuantity: total,
      totalValue: value,
      averageUnitPrice: averageUnitPrice(value, total),
      requestQuantity: quantity,
      unit: request.unit!,
      lines: lines.map((l) => ({
        id: l.id,
        bidId: l.bidId,
        rfqLineItemId: l.rfqLineItemId,
        title: requested.find((line) => line.id === l.rfqLineItemId)?.title,
        unit: requested.find((line) => line.id === l.rfqLineItemId)?.unit,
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
      await this.notifications.notifyAdmins(
        manager,
        {
          type: 'plan.rejected',
          title: `Khách từ chối phương án của "${request.title}"`,
          body: reason,
          link: `/quan-tri/dieu-phoi/${request.id}`,
        },
        COORDINATOR_ROLES,
      );
    });
    return this.planView(planId);
  }

  // =====================================================================
  // Chấp nhận và tạo đơn hàng (CT-04): TC-01, TC-02, TC-03, TC-04, TC-09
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
}
