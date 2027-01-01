import { readQueries } from '../../common/queries.js';
import { allocationSubtotal, settlement } from '../payments/money.js';
import { deliveryRefund } from './short-delivery.js';

import { ORDER_ADMIN_ROLES, hasRole } from '../auth/admin-roles.js';
import { transactionRepository } from '../operations/idempotency.js';
import { assertCompleteRequest } from '../quotations/quotation.entities.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { escapeLike } from '../../common/dto.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';

import { forbidden, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';

import { Review } from '../reviews/review.entities.js';
import { deliveryReferenceDate, isWithinReviewWindow } from '../reviews/review-rules.js';
import { acceptsNewOrders, batchCapacity } from '../traceability/batch-rules.js';
import { Batch } from '../traceability/traceability.entities.js';

import { Dispute } from '../disputes/dispute.entities.js';
import { Shipment } from '../logistics/logistics.entities.js';
import { RfqLineItem } from '../quotations/quotation-lines.entities.js';
import { Invitation, QuotationRequest } from '../quotations/quotation.entities.js';

import { Allocation, AllocationBatch, AllocationNote, Order } from './order.entities.js';
import { ComplaintsService } from './complaints.service.js';
import { ReallocationsService } from './reallocations.service.js';
import { summarizeOrderFulfillment } from './fulfillment.js';
import { isLate } from './plan-rules.js';

/**
 * Đơn trễ (`late=1`, việc của BQL): còn phần chưa giao đã quá ngày cam kết. Trả điều kiện trên bí danh đơn
 * `alias`; `artisanId` giới hạn vào phần của một nhà vườn.
 */
export function lateOrderWhere<T extends object>(
  qb: SelectQueryBuilder<T>,
  alias: string,
  today: string,
  artisanId?: string,
): string {
  const late = qb
    .subQuery()
    .select('x.orderId')
    .from(Allocation, 'x')
    .where("x.status IN ('pending', 'in_production', 'packed', 'in_transit')")
    .andWhere('x.committedOn < :today');
  if (artisanId) late.andWhere('x.artisanId = :lateArtisanId');
  qb.setParameters({ today, ...(artisanId ? { lateArtisanId: artisanId } : {}) });
  return `${alias}.id IN ${late.getQuery()}`;
}

/**
 * Thứ tự đơn trễ: ngày cần giao sớm nhất trước, dùng chung cho danh sách `late=1` và bảng việc BQL.
 * `orders` và `requests` là bí danh của đơn và yêu cầu trong `qb`.
 */
export function lateOrderOrder<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  orders: string,
  requests: string,
): SelectQueryBuilder<T> {
  // Phân trang qua join dùng `SELECT DISTINCT`, nên cột sắp xếp phải được chọn.
  return qb
    .addSelect(`${requests}.neededOn`)
    .orderBy(`${requests}.neededOn`, 'ASC')
    .addOrderBy(`${orders}.id`, 'ASC');
}

/** Đọc đơn hàng: danh sách theo vai trò, chi tiết đơn cho khách/BQL/nhà vườn, chi tiết một phần phân bổ. Chỉ đọc. */
@Injectable()
export class OrderQueryService {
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
    private readonly media: MediaService,
    private readonly complaints: ComplaintsService,
    private readonly reallocations: ReallocationsService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {}

  async list(
    user: AuthUser,
    query: {
      status?: string;
      late?: boolean;
      q?: string;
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
    if (query.late) lateOrderOrder(qb, 'o', 'r');
    else qb.orderBy('o.createdAt', 'DESC').addOrderBy('o.id', 'DESC');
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
    if (query.late) qb.andWhere(lateOrderWhere(qb, 'o', today, isFarm ? profile?.id : undefined));
    if (query.q) {
      // Lọc thêm bên trong phạm vi đã giới hạn ở trên, không mở rộng phạm vi nhìn thấy.
      const like = (column: string) => this.dialect.accentInsensitiveLike(column, 'q');
      qb.innerJoin(Account, 'bu', 'bu.id = r.buyerId').andWhere(
        `(${like('r.code')} OR ${like('r.title')} OR ${like('r.contactName')} OR ${like('bu.fullName')})`,
        { q: `%${escapeLike(query.q)}%` },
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
    // Tên người mua chỉ trả cho BQL; khách mua và nhà vườn không nhận khóa này.
    const buyers =
      isBuyer || isFarm
        ? null
        : new Map(
            (
              await transactionRepository(this.accounts).findBy({
                id: In(requests.map((r) => r.buyerId)),
              })
            ).map((account) => [account.id, account.fullName]),
          );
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
        const active = mine
          .filter((a) => ['pending', 'in_production', 'packed', 'in_transit'].includes(a.status))
          .sort((a, b) => a.committedOn.localeCompare(b.committedOn));
        const units = Array.from(
          new Set(mine.flatMap((a) => a.contractSnapshot?.lines?.map((l) => l.unit) ?? [r.unit])),
        );
        return {
          id: o.id,
          units,
          unitTotals: units.map((unit) => ({
            unit,
            quantity: mine.reduce(
              (total, part) =>
                total +
                (part.contractSnapshot?.lines
                  ?.filter((l) => l.unit === unit)
                  .reduce((n, l) => n + l.quantity, 0) ?? (unit === r.unit ? part.quantity : 0)),
              0,
            ),
          })),
          committedOn: active[0]?.committedOn ?? null,
          lateParts: active.filter((a) => isLate(a, today)).length,
          ...(isFarm ? { workStatus: active[0]?.status ?? mine[0]?.status } : {}),
          requestId: r.id,
          code: r.code,
          title: r.title,
          ...(buyers ? { buyerName: buyers.get(r.buyerId) ?? '' } : {}),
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
    const [notes, links] = await readQueries(
      transactionRepository(this.notes).manager,
      () =>
        transactionRepository(this.notes).find({
          where: { allocationId: In(rows.map((r) => r.id)) },
          order: { createdAt: 'ASC' },
        }),
      () =>
        transactionRepository(this.allocationBatches).findBy({
          allocationId: In(rows.map((r) => r.id)),
        }),
    );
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
    commissionBps: number,
    filter: (a: Allocation) => boolean,
    audience: 'buyer' | 'artisan' | 'admin',
    canReadDispute: boolean,
  ) {
    const now = this.clock.now();
    const today = vnDate(now);
    const { rows, notes, links, batches, products } = await this.allocationRows(orderId);
    const shown = rows.filter(filter);
    const artisanIds = shown.map((a) => a.artisanId);
    const manager = transactionRepository(this.allocations).manager;
    const lineIds = shown.flatMap(
      (a) => a.contractSnapshot?.lines?.map((l) => l.rfqLineItemId) ?? [],
    );
    const categories = lineIds.length
      ? await manager.find(RfqLineItem, {
          select: { id: true, categoryId: true },
          where: { id: In(lineIds) },
        })
      : [];
    const disputes = await manager.find(Dispute, {
      select: {
        id: true,
        allocationId: true,
        status: true,
        vendorResponseDueAt: true,
        replacementDueAt: true,
      },
      where: {
        allocationId: In(shown.map((a) => a.id)),
        status: In(['awaiting_vendor_response', 'under_mediation', 'resolved', 'closed']),
      },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const openTrips = await manager.find(Shipment, {
      select: { allocationId: true, id: true, replacementDisputeId: true },
      where: { allocationId: In(shown.map((a) => a.id)), status: In(['planned', 'in_transit']) },
    });
    const [avatars, profiles, reviews] = await readQueries(
      manager,
      () => this.media.forOwners('artisan-avatar', artisanIds),
      () => transactionRepository(this.profiles).findBy({ id: In(artisanIds) }),
      () =>
        audience === 'buyer' && shown.length > 0
          ? transactionRepository(this.reviews).findBy({
              allocationId: In(shown.map((a) => a.id)),
            })
          : Promise.resolve([]),
    );
    const accounts = await transactionRepository(this.accounts).findBy({
      id: In(profiles.map((p) => p.accountId)),
    });
    // QT-PB-17: phản ánh chỉ gửi tới khách mua và BQL; nhà vườn không nhận khóa `complaints` trong phản hồi.
    const complaints =
      audience === 'artisan' ? null : await this.complaints.byAllocation(shown.map((a) => a.id));
    return shown.map((a) => {
      const refund = deliveryRefund(allocationSubtotal(a), a);
      // Quyết định giao bù đóng hồ sơ trước khi chuyến kết thúc. Không lấy nhầm lần khiếu nại trước.
      const claims = disputes.filter((d) => d.allocationId === a.id);
      const replacement = openTrips.find((t) => t.allocationId === a.id && t.replacementDisputeId);
      const claim =
        claims.find((d) => d.status !== 'closed') ??
        claims.find((d) => d.id === replacement?.replacementDisputeId) ??
        claims[0];
      const replacing =
        claim?.status === 'closed' && claim.id === replacement?.replacementDisputeId;
      const profile = profiles.find((p) => p.id === a.artisanId);
      const account = accounts.find((x) => x.id === profile?.accountId);
      const card = profile
        ? { slug: profile.slug, name: profile.name, avatar: avatars.get(profile.id)?.[0] ?? null }
        : null;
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
        lineCategories: Object.fromEntries(
          (a.contractSnapshot?.lines ?? []).map((l) => [
            l.rfqLineItemId,
            categories.find((c) => c.id === l.rfqLineItemId)?.categoryId,
          ]),
        ),
        disputeId: canReadDispute ? (claim?.id ?? null) : null,
        disputeStatus: replacing ? 'replacement' : (claim?.status ?? null),
        disputeDueAt: replacing
          ? claim.replacementDueAt
          : claim?.status === 'awaiting_vendor_response'
            ? claim.vendorResponseDueAt
            : null,
        replacementShipmentId: replacing ? replacement.id : null,
        hasOpenShipment: openTrips.some((t) => t.allocationId === a.id),
        ...(audience === 'admin' && a.status === 'in_transit' && a.deliveredQty
          ? {
              shortRefundPreviewVnd:
                !a.deliveredItems &&
                !a.contractSnapshot?.lines?.length &&
                links.filter((l) => l.allocationId === a.id && l.allocatedQty > 0).length > 1
                  ? null
                  : (refund?.toString() ?? null),
            }
          : {}),
        lineSources: a.lineSources,
        deliveredItems: a.deliveredItems,
        // QT-BG-21, QĐ-24: khách mua của đơn thấy địa chỉ vườn và số điện thoại của nhà vườn có phần phân bổ.
        contact:
          audience === 'artisan'
            ? null
            : { address: profile?.address ?? '', phone: account?.phone ?? '' },
        quantity: a.quantity,
        unitPrice: a.unitPrice,
        total: Number(allocationSubtotal(a)),
        ...(a.status === 'delivered' && audience === 'buyer' && refund !== null
          ? {
              netAfterFeesVnd: settlement(
                allocationSubtotal(a),
                refund,
                commissionBps,
              ).net.toString(),
            }
          : {}),
        committedOn: a.committedOn,
        status: a.status,
        inspectionEndsAt: a.inspectionEndsAt,
        late: isLate(a, today),
        startedOn: a.startedOn,
        deliveredOn: a.deliveredOn,
        deliveredQty: a.deliveredQty,
        shortfallReason: a.shortfallReason,
        // Đơn thương mại chốt giao thiếu: số tiền được hoàn cho phần chưa giao khi quyết toán.
        ...(a.shortfallReason && audience !== 'artisan'
          ? {
              shortRefundVnd: refund === null ? null : Number(refund),
            }
          : {}),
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
                  unit: b.expectedUnit ?? products.find((p) => p.id === b.productId)?.unit,
                  status: b.status,
                  tracked: (b.harvestedQty ?? b.expectedQty) !== null,
                  ...(audience === 'artisan'
                    ? {
                        availableQty: batchCapacity(b).availableQty,
                        saleEndsOn: b.saleEndsOn,
                        acceptsNewOrders: acceptsNewOrders(b, today),
                      }
                    : {}),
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
      order.commissionBps,
      (a) => audience !== 'artisan' || a.artisanId === myArtisanId,
      audience,
      audience !== 'artisan' || user.farm?.isOwner === true,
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
      categoryId: request.categoryId,
      deliveryTimeSlot: request.deliveryTimeSlot,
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
    if (audience === 'artisan')
      return {
        ...view,
        canViewRequest: await transactionRepository(this.requests).manager.existsBy(Invitation, {
          requestId: request.id,
          artisanId: myArtisanId!,
        }),
      };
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
