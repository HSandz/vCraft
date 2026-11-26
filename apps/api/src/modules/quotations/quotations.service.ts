import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { escapeLike } from '../../common/dto.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import { AccountEvents } from '../auth/account-events.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import type { MediaView } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Order, SupplyPlan } from '../orders/order.entities.js';
import { Bid, Invitation, QuotationRequest } from './quotation.entities.js';
import type { RequestStatus } from './quotation.entities.js';
import { RequestLocker } from './request-locker.js';
import {
  OPEN_STATUSES,
  bidDeadlineError,
  biddingPhase,
  buyerTurnWhere,
  defaultBidDeadline,
  nextStatus,
  nextStep,
} from './request-rules.js';
import { RequestDto } from './quotations.dto.js';
import type { BidDto, DraftRequestDto } from './quotations.dto.js';
import { assertCompleteRequest } from './quotation.entities.js';
import { StatusHistory } from '../../common/history.js';
import { lineTotal } from '../orders/valuation.js';

export const REQUEST_OWNER = 'quotation-request';

@Injectable()
export class QuotationsService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(Invitation) private readonly invitations: Repository<Invitation>,
    @InjectRepository(Bid) private readonly bids: Repository<Bid>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(SupplyPlan) private readonly plans: Repository<SupplyPlan>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    private readonly locker: RequestLocker,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
    events: AccountEvents,
  ) {
    this.media.register({
      type: REQUEST_OWNER,
      maxImages: 5,
      visibility: 'public',
      assertManage: async (user, ownerId) => {
        const request = await this.requests.findOneBy({ id: ownerId });
        if (!request) throw notFound('Không tìm thấy yêu cầu báo giá.');
        if (request.buyerId !== user.id) throw forbidden();
        if (request.status !== 'draft') {
          throw conflict('Yêu cầu đã gửi nên không thêm hoặc xóa ảnh được.', 'REQUEST_LOCKED');
        }
      },
    });
    events.onSuspended((manager, account) => this.onAccountSuspended(manager, account));
  }

  // ---------- phản ứng khi tài khoản bị tạm khóa (SRS 7.5, Ngoại lệ) ----------

  private async onAccountSuspended(manager: EntityManager, account: Account): Promise<void> {
    if (account.role === 'buyer') {
      const open = await manager.getRepository(QuotationRequest).find({
        where: { buyerId: account.id, status: In(['draft', ...OPEN_STATUSES] as RequestStatus[]) },
        order: { id: 'ASC' },
      });
      for (const { id } of open) {
        const request = await manager
          .getRepository(QuotationRequest)
          .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
        if (request && ['draft', 'sent', 'bidding'].includes(request.status)) {
          await this.locker.end(manager, request, 'cancelled', {
            reason: 'Tài khoản khách mua bị tạm khóa',
            cancelledBy: 'admin',
          });
        }
      }
    } else if (account.role === 'artisan') {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneBy({ accountId: account.id });
      if (!profile) return;
      const affected = await manager.getRepository(Bid).find({
        where: { artisanId: profile.id, status: 'submitted' },
        order: { requestId: 'ASC' },
      });
      for (const bid of affected) {
        const request = await manager
          .getRepository(QuotationRequest)
          .findOne({ where: { id: bid.requestId }, lock: { mode: 'pessimistic_write' } });
        if (!request || !OPEN_STATUSES.includes(request.status)) continue;
        bid.status = 'expired';
        bid.version += 1;
        await manager.getRepository(Bid).save(bid);
        await this.locker.settle(manager, request);
      }
    }
  }

  // ---------- nhà vườn phù hợp (QT-BG-02) ----------

  private async suitableArtisanIds(manager: EntityManager, categoryId: string): Promise<string[]> {
    const rows = await manager
      .getRepository(Product)
      .createQueryBuilder('p')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = p.artisanId')
      .innerJoin(Account, 'ac', 'ac.id = ap.accountId')
      .select('DISTINCT p.artisanId', 'artisanId')
      .where("p.status = 'visible'")
      .andWhere('p.categoryId = :categoryId', { categoryId })
      .andWhere("ac.status = 'active'")
      .andWhere('ap.publicReady = :ready', { ready: true })
      .getRawMany<{ artisanId: string }>();
    return rows.map((r) => r.artisanId);
  }

  async suitableCount(categoryId: string): Promise<{ count: number }> {
    return { count: (await this.suitableArtisanIds(this.dataSource.manager, categoryId)).length };
  }

  // ---------- khách mua: nháp, gửi, hủy ----------

  private async newCode(): Promise<string> {
    const stamp = vnDate(this.clock.now()).slice(2, 7).replace('-', '');
    for (let i = 0; i < 20; i++) {
      const code = `YC-${stamp}-${String(randomInt(0, 10000)).padStart(4, '0')}`;
      if (!(await this.requests.existsBy({ code }))) return code;
    }
    throw new Error('Không sinh được mã yêu cầu.');
  }

  /** Kiểm tra quan hệ giữa các trường và các mốc thời gian (SRS 8.3). Gọi cả khi lưu nháp và khi gửi. */
  private resolveDeadline(dto: Pick<RequestDto, 'neededOn' | 'bidDeadline'>): Date {
    const now = this.clock.now();
    const today = vnDate(now);
    if (dto.neededOn <= today) {
      throw invalid({ neededOn: ['Ngày cần giao phải sau ngày hôm nay.'] });
    }
    const deadline = dto.bidDeadline
      ? new Date(dto.bidDeadline)
      : defaultBidDeadline(now, dto.neededOn);
    if (Number.isNaN(deadline.getTime()))
      throw invalid({ bidDeadline: ['Hạn nhận chào giá không hợp lệ.'] });
    const problem = bidDeadlineError(deadline, dto.neededOn, now);
    if (problem) throw invalid({ bidDeadline: [problem] });
    return deadline;
  }

  private async resolveTarget(
    slug: string | null | undefined,
    scope: string,
  ): Promise<string | null> {
    if (scope !== 'targeted') return null;
    const profile = slug ? await this.profiles.findOneBy({ slug }) : null;
    if (!profile) throw invalid({ targetArtisanSlug: ['Không tìm thấy nhà vườn này.'] });
    return profile.id;
  }

  private async fieldsFrom(dto: DraftRequestDto) {
    if (dto.categoryId && !(await this.categories.existsBy({ id: dto.categoryId }))) {
      throw invalid({ categoryId: ['Phân loại hoa không tồn tại.'] });
    }
    if (dto.referenceProductId && !(await this.products.existsBy({ id: dto.referenceProductId }))) {
      throw invalid({ referenceProductId: ['Sản phẩm tham chiếu không tồn tại.'] });
    }
    const bidDeadline = dto.neededOn
      ? this.resolveDeadline({ neededOn: dto.neededOn, bidDeadline: dto.bidDeadline })
      : dto.bidDeadline
        ? new Date(dto.bidDeadline)
        : null;
    if (bidDeadline && bidDeadline <= this.clock.now()) {
      throw invalid({ bidDeadline: ['Hạn nhận chào giá phải sau thời điểm hiện tại.'] });
    }
    const targetArtisanId = dto.targetArtisanSlug
      ? await this.resolveTarget(dto.targetArtisanSlug, 'targeted')
      : null;
    return {
      categoryId: dto.categoryId ?? null,
      referenceProductId: dto.referenceProductId ?? null,
      title: dto.title ?? null,
      specification: dto.specification ?? null,
      quantity: dto.quantity ?? null,
      unit: dto.unit ?? null,
      neededOn: dto.neededOn ?? null,
      bidDeadline,
      receiveMethod: dto.receiveMethod ?? null,
      deliveryAddress: dto.receiveMethod === 'pickup' ? null : (dto.deliveryAddress ?? null),
      desiredUnitPrice: dto.desiredUnitPrice ?? null,
      scope: dto.scope ?? null,
      targetArtisanId: dto.scope === 'general' ? null : targetArtisanId,
      contactName: dto.contactName ?? null,
      contactPhone: dto.contactPhone ?? null,
      contactEmail: dto.contactEmail?.toLowerCase() ?? null,
    };
  }

  private async draftInput(request: QuotationRequest): Promise<DraftRequestDto> {
    return {
      ...request,
      bidDeadline: request.bidDeadline?.toISOString() ?? null,
      targetArtisanSlug: request.targetArtisanId
        ? ((await this.profiles.findOneBy({ id: request.targetArtisanId }))?.slug ?? null)
        : null,
    };
  }

  async createDraft(user: AuthUser, dto: DraftRequestDto) {
    const fields = await this.fieldsFrom(dto);
    const created = await this.dataSource.transaction(async (manager) => {
      const request = await manager.getRepository(QuotationRequest).save(
        manager.getRepository(QuotationRequest).create({
          ...fields,
          code: await this.newCode(),
          buyerId: user.id,
          status: 'draft',
        }),
      );
      await this.history.record(manager, {
        entityType: 'request',
        entityId: request.id,
        from: null,
        to: 'draft',
        actorId: user.id,
      });
      return request;
    });
    return this.detailForOwner(user, created.id);
  }

  async updateDraft(user: AuthUser, id: string, dto: DraftRequestDto) {
    await this.locker.run(id, async (manager, request) => {
      this.assertOwner(user, request);
      // QT-BG-06: sau khi gửi, nội dung bị khóa; bên gọi trực tiếp API cũng bị chặn.
      if (request.status !== 'draft') {
        throw conflict(
          'Yêu cầu đã gửi nên không sửa được nội dung. Hãy hủy và sao chép thành yêu cầu mới.',
          'REQUEST_LOCKED',
          {
            status: request.status,
          },
        );
      }
      Object.assign(
        request,
        await this.fieldsFrom({
          ...(await this.draftInput(request)),
          ...Object.fromEntries(Object.entries(dto).filter(([, value]) => value !== undefined)),
        }),
      );
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
    });
    return this.detailForOwner(user, id);
  }

  async deleteDraft(user: AuthUser, id: string): Promise<void> {
    const removedIds = await this.locker.run(id, async (manager, request) => {
      this.assertOwner(user, request);
      if (request.status !== 'draft') {
        throw conflict('Chỉ xóa được yêu cầu còn là bản nháp.', 'REQUEST_LOCKED', {
          status: request.status,
        });
      }
      const ids = await this.media.removeAll(manager, REQUEST_OWNER, id);
      await manager.getRepository(QuotationRequest).delete({ id });
      return ids;
    });
    await this.media.purgeFiles(removedIds);
  }

  private assertOwner(user: AuthUser, request: QuotationRequest): void {
    if (request.buyerId !== user.id) throw forbidden();
  }

  /** CT-02: Draft → Sent to Artisans; chốt danh sách nhà vườn nhận (QT-BG-05). */
  async send(user: AuthUser, id: string) {
    await this.locker.run(id, async (manager, request) => {
      this.assertOwner(user, request);
      if (nextStatus(request.status, 'send', 'buyer') === null) {
        throw conflict('Yêu cầu không còn là bản nháp nên không gửi được.', 'CONFLICT', {
          status: request.status,
        });
      }
      // Kiểm tra lại toàn bộ khi gửi: ngày giờ có thể đã quá hạn kể từ lúc lưu nháp.
      const input = plainToInstance(RequestDto, await this.draftInput(request));
      const errors = await validate(input);
      if (errors.length)
        throw invalid(
          Object.fromEntries(errors.map((e) => [e.property, Object.values(e.constraints ?? {})])),
        );
      Object.assign(request, await this.fieldsFrom(input));
      assertCompleteRequest(request);
      let recipients: string[];
      if (request.scope === 'general') {
        recipients = await this.suitableArtisanIds(manager, request.categoryId);
        if (recipients.length === 0) {
          throw invalid({
            categoryId: [
              'Chưa có nhà vườn nào bán loại hoa này. Hãy đổi phân loại hoặc gửi chỉ định cho một nhà vườn.',
            ],
          });
        }
      } else {
        const target = await manager
          .getRepository(ArtisanProfile)
          .findOneBy({ id: request.targetArtisanId! });
        const account = target
          ? await manager.getRepository(Account).findOneBy({ id: target.accountId })
          : null;
        if (!target || !account || account.status !== 'active' || !target.publicReady) {
          throw invalid({
            targetArtisanSlug: ['Nhà vườn này hiện không nhận yêu cầu. Hãy chọn nhà vườn khác.'],
          });
        }
        recipients = [target.id];
      }
      await manager
        .getRepository(Invitation)
        .insert(recipients.map((artisanId) => ({ requestId: request.id, artisanId })));
      request.status = nextStatus(request.status, 'send', 'buyer')!;
      request.sentAt = this.clock.now();
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.history.record(manager, {
        entityType: 'request',
        entityId: request.id,
        from: 'draft',
        to: 'sent',
        actorId: user.id,
      });
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, recipients),
        {
          type: 'request.received',
          title: `Yêu cầu báo giá mới: ${request.title}`,
          body: `${request.quantity.toLocaleString('vi-VN')} ${unitName(request.unit)}, giao trước ${formatDay(request.neededOn)}`,
          link: `/quan-ly/yeu-cau-nhan-duoc/${request.id}`,
        },
      );
    });
    return this.detailForOwner(user, id);
  }

  /** CT-07: hủy trước khi có chấp nhận. Khách mua hủy của mình; BQL hủy kèm lý do. */
  async cancel(user: AuthUser, id: string, reason: string | null) {
    await this.locker.run(id, async (manager, request) => {
      const admin = user.role === 'admin';
      if (!admin) this.assertOwner(user, request);
      if (nextStatus(request.status, 'cancel_before_accept', admin ? 'admin' : 'buyer') === null) {
        throw conflict(
          request.status === 'accepted' || request.status === 'in_production'
            ? 'Yêu cầu đã được chấp nhận; chỉ BQL hủy được đơn hàng.'
            : 'Yêu cầu không còn ở trạng thái cho phép hủy.',
          'CONFLICT',
          { status: request.status },
        );
      }
      if (admin && (!reason || reason.trim().length < 3)) {
        throw invalid({ reason: ['BQL cần ghi lý do hủy.'] });
      }
      await this.locker.end(manager, request, 'cancelled', {
        reason: reason?.trim() || 'Khách mua hủy yêu cầu',
        actorId: user.id,
        cancelledBy: admin ? 'admin' : 'buyer',
      });
    });
    return user.role === 'admin' ? this.detailForAdmin(id) : this.detailForOwner(user, id);
  }

  async duplicate(user: AuthUser, id: string) {
    const source = await this.requests.findOneBy({ id });
    if (!source) throw notFound('Không tìm thấy yêu cầu báo giá.');
    this.assertOwner(user, source);
    const now = this.clock.now();
    const today = vnDate(now);
    const neededOn = source.neededOn
      ? source.neededOn > today
        ? source.neededOn
        : addDays(today, 30)
      : null;
    const copy = await this.dataSource.transaction(async (manager) => {
      const created = await manager.getRepository(QuotationRequest).save(
        manager.getRepository(QuotationRequest).create({
          ...pickCopyFields(source),
          neededOn,
          bidDeadline: neededOn ? defaultBidDeadline(now, neededOn) : null,
          code: await this.newCode(),
          buyerId: user.id,
          status: 'draft',
          copiedFromId: source.id,
        }),
      );
      await this.history.record(manager, {
        entityType: 'request',
        entityId: created.id,
        from: null,
        to: 'draft',
        actorId: user.id,
        reason: `Sao chép từ ${source.code}`,
      });
      return created;
    });
    return this.detailForOwner(user, copy.id);
  }

  /** QT-BG-13: đóng sớm việc nhận chào giá khi đã có ít nhất một chào giá còn hiệu lực. */
  async closeBidding(user: AuthUser, id: string) {
    await this.locker.run(id, async (manager, request) => {
      this.assertOwner(user, request);
      this.assertBidding(request);
      if (biddingPhase(request, this.clock.now()) !== 'receiving') {
        throw conflict('Đã hết thời gian nhận chào giá.', 'CONFLICT', { status: request.status });
      }
      await this.assertLiveBid(manager, request);
      request.bidsClosedAt = this.clock.now();
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
    });
    return this.detailForOwner(user, id);
  }

  /** "Nhờ BQL điều phối": không hoàn tác, đồng thời đóng nhận chào giá (QT-BG-13, QĐ-20). */
  async requestCoordination(user: AuthUser, id: string) {
    await this.locker.run(id, async (manager, request) => {
      this.assertOwner(user, request);
      if (request.scope !== 'general') {
        throw conflict(
          'Yêu cầu chỉ định gửi một nhà vườn nên không qua điều phối của BQL.',
          'COORDINATION_UNAVAILABLE',
        );
      }
      this.assertBidding(request);
      if (request.coordinationRequestedAt) {
        throw conflict('Bạn đã nhờ BQL điều phối yêu cầu này.', 'ALREADY_REQUESTED', {
          status: request.status,
        });
      }
      await this.assertLiveBid(manager, request);
      const now = this.clock.now();
      request.bidsClosedAt ??= now;
      request.coordinationRequestedAt = now;
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.history.record(manager, {
        entityType: 'request',
        entityId: request.id,
        from: request.status,
        to: request.status,
        actorId: user.id,
        reason: 'Nhờ BQL điều phối',
      });
      await this.notifications.notifyAdmins(manager, {
        type: 'request.coordination',
        title: `Yêu cầu cần điều phối: ${request.title}`,
        link: `/quan-tri/dieu-phoi/${request.id}`,
      });
    });
    return this.detailForOwner(user, id);
  }

  /**
   * QT-BG-20: khách mua gia hạn hạn nhận chào giá khi còn "Đang nhận". Chạy dưới khóa dòng yêu cầu (KT-07)
   * nên một chào giá phút chót và lần gia hạn tuần tự hóa: bên nào ghi trước thì thắng, bên sau đọc lại hạn
   * đã chốt. Giai đoạn kiểm tra bằng đúng `assertAcceptingBids` (lỗi 409 sẵn có); hạn mới đi qua cùng hàm
   * kiểm tra `bidDeadlineError` như lúc tạo và phải muộn hơn hạn hiện tại.
   */
  async extendBidding(user: AuthUser, id: string, deadlineIso: string) {
    await this.locker.run(id, async (manager, request) => {
      this.assertOwner(user, request);
      this.assertAcceptingBids(request);
      assertCompleteRequest(request);
      const next = new Date(deadlineIso);
      const problem = Number.isNaN(next.getTime())
        ? 'Hạn nhận chào giá không hợp lệ.'
        : bidDeadlineError(next, request.neededOn, this.clock.now());
      if (problem) throw invalid({ bidDeadline: [problem] });
      if (next.getTime() <= request.bidDeadline.getTime()) {
        throw invalid({
          bidDeadline: [
            `Hạn mới phải muộn hơn hạn hiện tại (${formatDeadline(request.bidDeadline)}).`,
          ],
        });
      }
      const previous = request.bidDeadline;
      request.originalBidDeadline ??= previous;
      request.bidDeadline = next;
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.history.record(manager, {
        entityType: 'request',
        entityId: request.id,
        from: request.status,
        to: request.status,
        actorId: user.id,
        reason: `Gia hạn nhận chào giá từ ${formatDeadline(previous)} đến ${formatDeadline(next)}`,
      });
      // Mọi nhà vườn được mời, kể cả người đã từ chối (QT-BG-12); ai có chào giá hết hiệu lực trước hạn mới
      // nhận thông báo riêng để cập nhật. Chào giá đã nộp giữ nguyên.
      const invitations = await manager.getRepository(Invitation).findBy({ requestId: id });
      const bids = await manager.getRepository(Bid).findBy({ requestId: id, status: 'submitted' });
      const newDay = vnDate(next);
      const stale = new Set(bids.filter((b) => b.validUntil < newDay).map((b) => b.artisanId));
      const link = `/quan-ly/yeu-cau-nhan-duoc/${id}`;
      const all = invitations.map((i) => i.artisanId);
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(
          manager,
          all.filter((a) => !stale.has(a)),
        ),
        {
          type: 'request.bid_extended',
          title: `Gia hạn nhận chào giá: ${request.title}`,
          body: `Hạn mới: ${formatDeadline(next)}.`,
          link,
        },
      );
      await this.notifications.notify(
        manager,
        await this.locker.accountIdsOf(manager, [...stale]),
        {
          type: 'request.bid_extended_stale',
          title: `Gia hạn nhận chào giá: ${request.title}`,
          body: `Hạn mới ${formatDeadline(next)}. Chào giá của bạn hết hiệu lực trước hạn mới; hãy cập nhật nếu còn muốn chào.`,
          link,
        },
      );
    });
    return this.detailForOwner(user, id);
  }

  private assertBidding(request: QuotationRequest): void {
    if (request.status !== 'bidding') {
      throw conflict(
        request.status === 'sent'
          ? 'Chưa có nhà vườn nào chào giá cho yêu cầu này.'
          : 'Yêu cầu không còn ở bước nhà vườn chào giá.',
        'CONFLICT',
        { status: request.status },
      );
    }
  }

  private async assertLiveBid(manager: EntityManager, request: QuotationRequest): Promise<void> {
    const live = await manager
      .getRepository(Bid)
      .countBy({ requestId: request.id, status: 'submitted' });
    if (live < 1)
      throw conflict('Chưa có chào giá nào còn hiệu lực.', 'NO_LIVE_BID', {
        status: request.status,
      });
  }

  // ---------- nhà vườn: nhận yêu cầu, chào giá (QUO-01) ----------

  private async artisanProfile(user: AuthUser): Promise<ArtisanProfile> {
    const profile = await this.profiles.findOneBy({ accountId: user.id });
    if (!profile) throw forbidden();
    return profile;
  }

  async listReceived(user: AuthUser, query: { status?: string; page: number }) {
    const profile = await this.artisanProfile(user);
    await this.locker.sweep({ artisanId: profile.id });
    const qb = this.requests
      .createQueryBuilder('r')
      .innerJoin(Invitation, 'i', 'i.requestId = r.id AND i.artisanId = :artisanId', {
        artisanId: profile.id,
      })
      .where("r.status <> 'draft'");
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    const [rows, total] = await qb
      .orderBy('r.sentAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip((query.page - 1) * 20)
      .take(20)
      .getManyAndCount();
    const [bids, invites, cats] = await Promise.all([
      this.bids.findBy({ artisanId: profile.id, requestId: In(rows.map((r) => r.id)) }),
      this.invitations.findBy({ artisanId: profile.id, requestId: In(rows.map((r) => r.id)) }),
      this.categories.findBy({ id: In(rows.flatMap((r) => (r.categoryId ? [r.categoryId] : []))) }),
    ]);
    const now = this.clock.now();
    return {
      total,
      items: rows.map((r) => ({
        id: r.id,
        code: r.code,
        title: r.title,
        status: r.status,
        phase: biddingPhase(r, now),
        quantity: r.quantity,
        unit: r.unit,
        neededOn: r.neededOn,
        bidDeadline: r.bidDeadline?.toISOString() ?? null,
        category: cats.find((c) => c.id === r.categoryId)?.name ?? '',
        scope: r.scope,
        myBidStatus: bids.find((b) => b.requestId === r.id)?.status ?? null,
        declined: invites.find((i) => i.requestId === r.id)?.declinedAt != null,
      })),
    };
  }

  /** Chi tiết yêu cầu cho nhà vườn được nhận; không lộ chào giá của nhà vườn khác (QT-BG-11). */
  async getReceived(user: AuthUser, id: string) {
    await this.locker.settleOne(id);
    const profile = await this.artisanProfile(user);
    const request = await this.requests.findOneBy({ id });
    const invitation = request
      ? await this.invitations.findOneBy({ requestId: id, artisanId: profile.id })
      : null;
    // Không phân biệt "không tồn tại" với "không được nhận" để khỏi lộ nội dung (SRS 7.5, Ngoại lệ).
    if (!request || request.status === 'draft' || !invitation) throw forbidden();
    const now = this.clock.now();
    const [bid, category, images, buyer, order, reference] = await Promise.all([
      this.bids.findOneBy({ requestId: id, artisanId: profile.id }),
      request.categoryId ? this.categories.findOneBy({ id: request.categoryId }) : null,
      this.media.forOwners(REQUEST_OWNER, [id]),
      this.accounts.findOneByOrFail({ id: request.buyerId }),
      this.orders.findOneBy({ requestId: id }),
      request.referenceProductId
        ? this.products.findOneBy({ id: request.referenceProductId })
        : null,
    ]);
    return {
      ...this.baseView(request, category?.name ?? '', images.get(id) ?? []),
      phase: biddingPhase(request, now),
      // Chỉ số cành mỗi bó của sản phẩm tham chiếu, để form chào giá gợi ý quy đổi bó ↔ cành (NT-TEC-03-3);
      // không lộ tên hay trạng thái của sản phẩm.
      referenceBundleSize: reference?.bundleSize ?? null,
      contact: {
        name: request.contactName,
        phone: request.contactPhone,
        email: request.contactEmail,
        organization: buyer.organization,
      },
      myBid: bid ? this.bidView(bid, request, null) : null,
      declined: invitation.declinedAt !== null,
      declineReason: invitation.declineReason,
      orderId: order?.id ?? null,
      today: vnDate(now),
    };
  }

  /**
   * Nộp hoặc sửa chào giá. Dưới khóa của yêu cầu nên TC-02, TC-05, TC-06, TC-07 tuần tự hóa:
   * mỗi nhà vườn có một dòng duy nhất, nộp lặp là sửa (QT-BG-09), và hạn nhận tính theo lúc máy chủ xử lý.
   */
  async submitBid(user: AuthUser, requestId: string, dto: BidDto) {
    const profile = await this.artisanProfile(user);
    await this.locker.run(requestId, async (manager, request) => {
      const invitation = await manager
        .getRepository(Invitation)
        .findOneBy({ requestId, artisanId: profile.id });
      if (!invitation || request.status === 'draft') throw forbidden();
      this.assertAcceptingBids(request);
      this.validateBid(dto, request);
      const repo = manager.getRepository(Bid);
      let bid = await repo.findOneBy({ requestId, artisanId: profile.id });
      if (bid) {
        if (dto.version === undefined || dto.version !== bid.version) {
          throw conflict(
            'Chào giá đã thay đổi ở nơi khác. Vui lòng xem lại dữ liệu mới.',
            'BID_CHANGED',
            this.bidView(bid, request, null),
          );
        }
        if (bid.status === 'chosen' || bid.status === 'not_chosen') {
          throw conflict('Yêu cầu đã được chốt nên không sửa chào giá được.', 'REQUEST_LOCKED');
        }
        Object.assign(bid, this.bidFields(dto), { status: 'submitted', version: bid.version + 1 });
      } else {
        bid = repo.create({
          requestId,
          artisanId: profile.id,
          ...this.bidFields(dto),
          status: 'submitted',
          version: 1,
          submittedAt: this.clock.now(),
        });
      }
      await repo.save(bid);
      invitation.declinedAt = null;
      invitation.declineReason = null;
      await manager.getRepository(Invitation).save(invitation);
      const next = nextStatus(request.status, 'first_bid', 'system');
      if (next) {
        // CT-03: chào giá hợp lệ đầu tiên đưa yêu cầu sang Artisans Bidding đúng một lần.
        const from = request.status;
        request.status = next;
        await this.history.record(manager, {
          entityType: 'request',
          entityId: request.id,
          from,
          to: next,
          actorId: user.id,
        });
      }
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'bid.submitted',
        title: `${profile.name} đã chào giá cho "${request.title}"`,
        link: `/yeu-cau-bao-gia/${request.id}`,
      });
    });
    return this.getReceived(user, requestId);
  }

  private bidFields(dto: BidDto) {
    return {
      unitPrice: dto.unitPrice,
      quantity: dto.quantity,
      deliverableOn: dto.deliverableOn,
      validUntil: dto.validUntil,
      note: dto.note ?? null,
    };
  }

  /** QT-BG-10: chỉ nộp, sửa, rút khi yêu cầu còn ở giai đoạn Đang nhận. */
  private assertAcceptingBids(request: QuotationRequest): void {
    if (!OPEN_STATUSES.includes(request.status)) {
      throw conflict(
        request.status === 'cancelled'
          ? 'Yêu cầu đã bị hủy nên không nhận chào giá nữa.'
          : 'Yêu cầu không còn nhận chào giá.',
        'REQUEST_CLOSED',
        { status: request.status },
      );
    }
    if (biddingPhase(request, this.clock.now()) !== 'receiving') {
      throw conflict('Yêu cầu đã hết hạn nhận chào giá.', 'BIDDING_CLOSED', {
        status: request.status,
      });
    }
  }

  private validateBid(dto: BidDto, request: QuotationRequest): void {
    assertCompleteRequest(request);
    const now = this.clock.now();
    const today = vnDate(now);
    if (dto.quantity > request.quantity) {
      throw invalid({
        quantity: [
          `Số lượng chào không được vượt quá số lượng yêu cầu (${request.quantity.toLocaleString('vi-VN')}).`,
        ],
      });
    }
    if (dto.deliverableOn < today)
      throw invalid({ deliverableOn: ['Ngày giao được không được trước hôm nay.'] });
    const deadlineDay = vnDate(request.bidDeadline);
    if (dto.validUntil < deadlineDay) {
      throw invalid({
        validUntil: [
          `Ngày hết hiệu lực không được trước hạn nhận chào giá (${formatDay(deadlineDay)}).`,
        ],
      });
    }
  }

  async withdrawBid(user: AuthUser, requestId: string) {
    const profile = await this.artisanProfile(user);
    await this.locker.run(requestId, async (manager, request) => {
      if (
        !(await manager.getRepository(Invitation).existsBy({ requestId, artisanId: profile.id }))
      ) {
        throw forbidden();
      }
      this.assertAcceptingBids(request);
      const bid = await manager.getRepository(Bid).findOneBy({ requestId, artisanId: profile.id });
      if (!bid || bid.status !== 'submitted') {
        throw conflict('Không có chào giá còn hiệu lực để rút.', 'CONFLICT');
      }
      bid.status = 'withdrawn';
      bid.version += 1;
      await manager.getRepository(Bid).save(bid);
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      await this.locker.settle(manager, request);
    });
    return this.getReceived(user, requestId);
  }

  async decline(user: AuthUser, requestId: string, reason: string | null) {
    const profile = await this.artisanProfile(user);
    await this.locker.run(requestId, async (manager, request) => {
      const invitation = await manager
        .getRepository(Invitation)
        .findOneBy({ requestId, artisanId: profile.id });
      if (!invitation || request.status === 'draft') throw forbidden();
      this.assertAcceptingBids(request);
      const live = await manager
        .getRepository(Bid)
        .countBy({ requestId, artisanId: profile.id, status: 'submitted' });
      if (live > 0) throw conflict('Hãy rút chào giá trước khi từ chối tham gia.', 'HAS_LIVE_BID');
      invitation.declinedAt = this.clock.now();
      invitation.declineReason = reason;
      await manager.getRepository(Invitation).save(invitation);
      await this.notifications.notify(manager, [request.buyerId], {
        type: 'bid.declined',
        title: `${profile.name} từ chối tham gia "${request.title}"`,
        body: reason ?? undefined,
        link: `/yeu-cau-bao-gia/${request.id}`,
      });
      // QT-BG-14: nhà vườn cuối cùng từ chối thì yêu cầu sang Không thành ngay, không chờ hết hạn.
      await this.locker.settle(manager, request);
    });
    return this.getReceived(user, requestId);
  }

  // ---------- danh sách và chi tiết cho khách mua, BQL ----------

  private async listItems(rows: QuotationRequest[]) {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [cats, counts, buyers, awaitingPlans] = await Promise.all([
      this.categories.findBy({ id: In(rows.flatMap((r) => (r.categoryId ? [r.categoryId] : []))) }),
      this.bids
        .createQueryBuilder('b')
        .select('b.requestId', 'requestId')
        .addSelect('COUNT(*)', 'count')
        .where("b.status = 'submitted'")
        .andWhere('b.requestId IN (:...ids)', { ids })
        .groupBy('b.requestId')
        .getRawMany<{ requestId: string; count: string }>(),
      this.accounts.findBy({ id: In(rows.map((r) => r.buyerId)) }),
      this.plans.findBy({ requestId: In(ids), status: 'awaiting_buyer' }),
    ]);
    const now = this.clock.now();
    return rows.map((r) => ({
      // Cùng quy tắc với màn hình chi tiết: danh sách khách mua dùng để gắn nhãn "Đến lượt bạn".
      nextStep: nextStep(
        r,
        now,
        awaitingPlans.some((plan) => plan.requestId === r.id),
      ),
      id: r.id,
      code: r.code,
      title: r.title,
      status: r.status,
      phase: biddingPhase(r, now),
      quantity: r.quantity,
      unit: r.unit,
      neededOn: r.neededOn,
      bidDeadline: r.bidDeadline?.toISOString() ?? null,
      scope: r.scope,
      category: cats.find((c) => c.id === r.categoryId)?.name ?? '',
      liveBids: Number(counts.find((c) => c.requestId === r.id)?.count ?? 0),
      coordinationRequestedAt: r.coordinationRequestedAt?.toISOString() ?? null,
      buyerName: buyers.find((b) => b.id === r.buyerId)?.fullName ?? '',
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async listOwn(
    user: AuthUser,
    query: { status?: string; q?: string; turn?: boolean; page: number; pageSize?: number },
  ) {
    await this.locker.sweep({ buyerId: user.id });
    const qb = this.requests.createQueryBuilder('r').where('r.buyerId = :id', { id: user.id });
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    // "Đến lượt bạn": lọc ở CSDL bằng cùng điều kiện với nextStep, nên tổng và phân trang đúng.
    if (query.turn) qb.andWhere(buyerTurnWhere('r'));
    if (query.q) {
      qb.andWhere("LOWER(r.title) LIKE :q ESCAPE '\\'", {
        q: `%${escapeLike(query.q.toLowerCase())}%`,
      });
    }
    const [rows, total] = await qb
      .orderBy('r.updatedAt', 'DESC')
      .addOrderBy('r.id', 'DESC')
      .skip((query.page - 1) * (query.pageSize ?? 20))
      .take(query.pageSize ?? 20)
      .getManyAndCount();
    return { total, items: await this.listItems(rows) };
  }

  async listForAdmin(query: {
    status?: string;
    coordination?: boolean;
    q?: string;
    page: number;
    pageSize?: number;
  }) {
    await this.locker.sweep();
    const qb = this.requests.createQueryBuilder('r').where("r.status <> 'draft'");
    if (query.coordination) {
      // "Yêu cầu cần điều phối": khách đã nhờ BQL và chưa có lựa chọn nào được chấp nhận (QT-BG-13).
      qb.andWhere('r.coordinationRequestedAt IS NOT NULL').andWhere("r.status = 'bidding'");
    }
    if (query.status) qb.andWhere('r.status = :status', { status: query.status });
    if (query.q) {
      qb.andWhere("(LOWER(r.title) LIKE :q ESCAPE '\\' OR LOWER(r.code) LIKE :q ESCAPE '\\')", {
        q: `%${escapeLike(query.q.toLowerCase())}%`,
      });
    }
    const dir = query.coordination ? 'ASC' : 'DESC';
    const [rows, total] = await qb
      .orderBy(query.coordination ? 'r.coordinationRequestedAt' : 'r.updatedAt', dir)
      .addOrderBy('r.id', dir)
      .skip((query.page - 1) * (query.pageSize ?? 20))
      .take(query.pageSize ?? 20)
      .getManyAndCount();
    return { total, items: await this.listItems(rows) };
  }

  private baseView(request: QuotationRequest, categoryName: string, images: MediaView[]) {
    return {
      id: request.id,
      code: request.code,
      title: request.title,
      status: request.status,
      version: request.version,
      specification: request.specification,
      quantity: request.quantity,
      unit: request.unit,
      neededOn: request.neededOn,
      bidDeadline: request.bidDeadline?.toISOString() ?? null,
      // Hạn ban đầu nếu yêu cầu từng được gia hạn (QT-BG-20); để hiện "Đã gia hạn từ …" cho cả hai phía.
      originalBidDeadline: request.originalBidDeadline?.toISOString() ?? null,
      bidsClosedAt: request.bidsClosedAt?.toISOString() ?? null,
      coordinationRequestedAt: request.coordinationRequestedAt?.toISOString() ?? null,
      receiveMethod: request.receiveMethod,
      deliveryAddress: request.deliveryAddress,
      desiredUnitPrice: request.desiredUnitPrice,
      scope: request.scope,
      categoryId: request.categoryId,
      categoryName,
      referenceProductId: request.referenceProductId,
      cancelReason: request.cancelReason,
      cancelledBy: request.cancelledBy,
      sentAt: request.sentAt?.toISOString() ?? null,
      createdAt: request.createdAt.toISOString(),
      images,
    };
  }

  private bidView(
    bid: Bid,
    request: QuotationRequest,
    artisan: { slug: string; name: string; avatar: MediaView | null } | null,
  ) {
    return {
      id: bid.id,
      artisan,
      unitPrice: bid.unitPrice,
      quantity: bid.quantity,
      total: lineTotal(bid.quantity, bid.unitPrice),
      deliverableOn: bid.deliverableOn,
      validUntil: bid.validUntil,
      note: bid.note,
      status: bid.status,
      version: bid.version,
      // QT-BG-08: chào giá giao sau ngày cần giao mang nhãn riêng.
      lateDelivery: request.neededOn !== null && bid.deliverableOn > request.neededOn,
      // QT-BG-20: sau gia hạn, chào giá còn hiệu lực nhưng ngày hết hiệu lực đã trước ngày của hạn mới.
      expiresBeforeDeadline:
        bid.status === 'submitted' &&
        request.bidDeadline !== null &&
        bid.validUntil < vnDate(request.bidDeadline),
      coversRequest: request.quantity !== null && bid.quantity >= request.quantity,
      submittedAt: bid.submittedAt.toISOString(),
      updatedAt: bid.updatedAt.toISOString(),
    };
  }

  private async detail(request: QuotationRequest, mode: 'buyer' | 'admin') {
    const now = this.clock.now();
    const [category, images, bids, invitations, plans, order, history, target, reference] =
      await Promise.all([
        request.categoryId ? this.categories.findOneBy({ id: request.categoryId }) : null,
        this.media.forOwners(REQUEST_OWNER, [request.id]),
        this.bids.find({
          where: { requestId: request.id },
          order: { unitPrice: 'ASC', submittedAt: 'ASC' },
        }),
        this.invitations.findBy({ requestId: request.id }),
        this.plans.find({ where: { requestId: request.id }, order: { createdAt: 'DESC' } }),
        this.orders.findOneBy({ requestId: request.id }),
        this.dataSource.manager.getRepository(StatusHistory).find({
          where: { entityType: 'request', entityId: request.id },
          order: { createdAt: 'ASC' },
        }),
        request.targetArtisanId ? this.profiles.findOneBy({ id: request.targetArtisanId }) : null,
        request.referenceProductId
          ? this.products.findOneBy({ id: request.referenceProductId })
          : null,
      ]);
    const artisanIds = [
      ...new Set([...bids.map((b) => b.artisanId), ...invitations.map((i) => i.artisanId)]),
    ];
    const cards = await this.cardsFor(artisanIds);
    const awaiting = plans.find((p) => p.status === 'awaiting_buyer');
    const buyer = await this.accounts.findOneByOrFail({ id: request.buyerId });
    return {
      ...this.baseView(request, category?.name ?? '', images.get(request.id) ?? []),
      phase: biddingPhase(request, now),
      buyer: { name: buyer.fullName, organization: buyer.organization },
      contact: {
        name: request.contactName,
        phone: request.contactPhone,
        email: request.contactEmail,
      },
      target: target ? { slug: target.slug, name: target.name } : null,
      referenceProduct: reference
        ? { slug: reference.slug, name: reference.name, bundleSize: reference.bundleSize }
        : null,
      invitedCount: invitations.length,
      declined: invitations
        .filter((i) => i.declinedAt)
        .map((i) => ({
          artisan: cards.get(i.artisanId) ?? null,
          reason: i.declineReason,
          at: i.declinedAt!.toISOString(),
        })),
      bids: bids
        .filter((b) => b.status !== 'withdrawn' || mode === 'admin')
        .map((b) => this.bidView(b, request, cards.get(b.artisanId) ?? null)),
      awaitingPlanId: awaiting?.id ?? null,
      planCount: plans.length,
      orderId: order?.id ?? null,
      nextStep: nextStep(request, now, awaiting !== undefined),
      history: history.map((h) => ({
        from: h.fromStatus,
        to: h.toStatus,
        reason: h.reason,
        at: h.createdAt.toISOString(),
      })),
    };
  }

  private async cardsFor(artisanIds: string[]) {
    const profiles = await this.profiles.findBy({ id: In(artisanIds) });
    const avatars = await this.media.forOwners('artisan-avatar', artisanIds);
    return new Map(
      profiles.map((p) => [
        p.id,
        { slug: p.slug, name: p.name, avatar: avatars.get(p.id)?.[0] ?? null },
      ]),
    );
  }

  async detailForOwner(user: AuthUser, id: string) {
    await this.locker.settleOne(id);
    const request = await this.requests.findOneBy({ id });
    if (!request) throw notFound('Không tìm thấy yêu cầu báo giá.');
    // NT-SEC-01-6: khách mua X mở yêu cầu của khách mua Y bị từ chối, không lộ nội dung.
    this.assertOwner(user, request);
    return this.detail(request, 'buyer');
  }

  async detailForAdmin(id: string) {
    await this.locker.settleOne(id);
    const request = await this.requests.findOneBy({ id });
    if (!request || request.status === 'draft') throw notFound('Không tìm thấy yêu cầu báo giá.');
    return this.detail(request, 'admin');
  }
}

function pickCopyFields(r: QuotationRequest) {
  return {
    categoryId: r.categoryId,
    referenceProductId: r.referenceProductId,
    title: r.title,
    specification: r.specification,
    quantity: r.quantity,
    unit: r.unit,
    receiveMethod: r.receiveMethod,
    deliveryAddress: r.deliveryAddress,
    desiredUnitPrice: r.desiredUnitPrice,
    scope: r.scope,
    targetArtisanId: r.targetArtisanId,
    contactName: r.contactName,
    contactPhone: r.contactPhone,
    contactEmail: r.contactEmail,
  };
}

export const unitName = (unit: string): string =>
  ({ canh: 'cành', bo: 'bó', chau: 'chậu', lang: 'lẵng' })[unit] ?? unit;

/** "HH:mm dd/mm/yyyy" theo giờ Việt Nam, dùng trong lịch sử và thông báo. */
export const formatDeadline = (at: Date): string => {
  const shifted = new Date(at.getTime() + 7 * 3600_000).toISOString();
  return `${shifted.slice(11, 16)} ${formatDay(shifted.slice(0, 10))}`;
};

export const formatDay = (day: string): string => day.split('-').reverse().join('/');
