import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { addDays, vnDate } from '../../common/dates.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmStaff } from '../artisans/farm-staff.entity.js';
import { activeFarmSql } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { transactionRepository, writeManager } from '../operations/idempotency.js';
import { isRequesterFarm } from '../orders/own-farm.js';
import { Invitation, QuotationRequest, assertCompleteRequest } from './quotation.entities.js';
import { REQUEST_OWNER, formatDay, pickCopyFields, unitName } from './request-format.js';
import { assertOwner } from './request-guards.js';
import { RequestLocker } from './request-locker.js';
import { RequestQueryService } from './request-query.service.js';
import { bidDeadlineError, defaultBidDeadline, nextStatus } from './request-rules.js';
import { listTargetFarms, saveTargets } from './request-targets.js';
import { RequestDto } from './quotations.dto.js';
import type { DraftRequestDto } from './quotations.dto.js';
import { RfqTargetFarm } from './quotation-lines.entities.js';
import { legacyRequestSummary, listRfqLines, storeRfqLines } from './rfq-lines.js';

/**
 * Soạn và gửi yêu cầu báo giá của khách mua: tạo, sửa, xóa nháp, sao chép, gửi (CT-02) và đếm nhà vườn phù hợp
 * (QT-BG-02). Nội dung bị khóa sau khi gửi (QT-BG-06). Mọi ghi chạy dưới khóa dòng yêu cầu của `RequestLocker`.
 */
@Injectable()
export class RequestDraftingService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(QuotationRequest) private readonly requests: Repository<QuotationRequest>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    private readonly locker: RequestLocker,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly query: RequestQueryService,
    private readonly clock: Clock,
  ) {}

  /** QT-BG-02 + QT-TK-11: nhà vườn công khai, không phải nhà vườn của chính người yêu cầu (chủ hoặc nhân viên). */
  private async suitableArtisanIds(
    manager: EntityManager,
    categoryId: string,
    buyerId: string,
  ): Promise<string[]> {
    const rows = await manager
      .getRepository(Product)
      .createQueryBuilder('p')
      .innerJoin(ArtisanProfile, 'ap', 'ap.id = p.artisanId')
      .innerJoin(Account, 'ac', 'ac.id = ap.accountId')
      .select('DISTINCT p.artisanId', 'artisanId')
      .where("p.status = 'visible'")
      .andWhere('p.categoryId = :categoryId', { categoryId })
      .andWhere(activeFarmSql('ap', 'ac'))
      .andWhere('ap.publicReady = :ready', { ready: true })
      .andWhere('ap.accountId <> :buyerId', { buyerId })
      .andWhere((outer) => {
        const staff = outer
          .subQuery()
          .select('1')
          .from(FarmStaff, 'fs')
          .where('fs.artisanId = ap.id')
          .andWhere('fs.accountId = :buyerId')
          .andWhere('fs.revokedAt IS NULL')
          .getQuery();
        return `NOT EXISTS ${staff}`;
      })
      .getRawMany<{ artisanId: string }>();
    return rows.map((r) => r.artisanId);
  }

  async suitableCount(user: AuthUser, categoryId: string): Promise<{ count: number }> {
    return {
      count: (await this.suitableArtisanIds(this.dataSource.manager, categoryId, user.id)).length,
    };
  }

  private async newCode(): Promise<string> {
    const stamp = vnDate(this.clock.now()).slice(2, 7).replace('-', '');
    for (let i = 0; i < 20; i++) {
      const code = `YC-${stamp}-${String(randomInt(0, 10000)).padStart(4, '0')}`;
      if (!(await transactionRepository(this.requests).existsBy({ code }))) return code;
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
    const profile = slug ? await transactionRepository(this.profiles).findOneBy({ slug }) : null;
    if (!profile) throw invalid({ targetArtisanSlug: ['Không tìm thấy nhà vườn này.'] });
    return profile.id;
  }

  private async fieldsFrom(dto: DraftRequestDto) {
    if (
      dto.categoryId &&
      !(await transactionRepository(this.categories).existsBy({ id: dto.categoryId }))
    ) {
      throw invalid({ categoryId: ['Phân loại hoa không tồn tại.'] });
    }
    if (
      dto.referenceProductId &&
      !(await transactionRepository(this.products).existsBy({ id: dto.referenceProductId }))
    ) {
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
    const firstTarget = dto.targetArtisanSlugs?.[0] ?? dto.targetArtisanSlug;
    const targetArtisanId = firstTarget ? await this.resolveTarget(firstTarget, 'targeted') : null;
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
      deliveryTimeSlot: dto.deliveryTimeSlot ?? null,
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
        ? ((await transactionRepository(this.profiles).findOneBy({ id: request.targetArtisanId }))
            ?.slug ?? null)
        : null,
    };
  }

  async createDraft(user: AuthUser, dto: DraftRequestDto) {
    const fields = await this.fieldsFrom(legacyRequestSummary(dto));
    const write = async (manager: EntityManager) => {
      const request = await manager.getRepository(QuotationRequest).save(
        manager.getRepository(QuotationRequest).create({
          ...fields,
          code: await this.newCode(),
          buyerId: user.id,
          status: 'draft',
        }),
      );
      if (dto.lineItems) await storeRfqLines(manager, request.id, dto.lineItems);
      await saveTargets(manager, request, dto);
      await this.history.record(manager, {
        entityType: 'request',
        entityId: request.id,
        from: null,
        to: 'draft',
        actorId: user.id,
      });
      return request;
    };
    const manager = writeManager();
    const created = manager ? await write(manager) : await this.dataSource.transaction(write);
    return this.query.detailForOwner(user, created.id);
  }

  async updateDraft(user: AuthUser, id: string, dto: DraftRequestDto) {
    await this.locker.run(id, async (manager, request) => {
      assertOwner(user, request);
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
          ...Object.fromEntries(
            Object.entries(legacyRequestSummary(dto)).filter(([, value]) => value !== undefined),
          ),
        }),
      );
      request.version += 1;
      await manager.getRepository(QuotationRequest).save(request);
      if (dto.lineItems) await storeRfqLines(manager, id, dto.lineItems);
      await saveTargets(manager, request, dto);
    });
    return this.query.detailForOwner(user, id);
  }

  async deleteDraft(user: AuthUser, id: string): Promise<void> {
    const removedIds = await this.locker.run(id, async (manager, request) => {
      assertOwner(user, request);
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

  /** CT-02: Draft → Sent to Artisans; chốt danh sách nhà vườn nhận (QT-BG-05). */
  async send(user: AuthUser, id: string) {
    await this.locker.run(id, async (manager, request) => {
      assertOwner(user, request);
      if (!user.emailVerifiedAt) {
        throw forbidden(
          'Vui lòng xác minh email trước khi gửi yêu cầu báo giá.',
          'EMAIL_NOT_VERIFIED',
        );
      }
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
      const lines = await listRfqLines(manager, id);
      let recipients: string[];
      if (request.scope === 'general') {
        recipients = [
          ...new Set(
            (
              await Promise.all(
                [...new Set([request.categoryId, ...lines.map((line) => line.categoryId)])].map(
                  (id) => this.suitableArtisanIds(manager, id, request.buyerId),
                ),
              )
            ).flat(),
          ),
        ];
        if (recipients.length === 0) {
          throw invalid({
            categoryId: [
              'Chưa có nhà vườn nào bán loại hoa này. Hãy đổi phân loại hoặc gửi chỉ định cho một nhà vườn.',
            ],
          });
        }
      } else {
        const targets = await listTargetFarms(manager, id);
        if (!targets.length && request.targetArtisanId) {
          const target = await manager.findOneBy(ArtisanProfile, { id: request.targetArtisanId });
          const account = target
            ? await manager.findOneBy(Account, { id: target.accountId })
            : null;
          if (target && account) {
            targets.push({
              ...target,
              status:
                target.status === 'active' && account.status === 'active' ? 'active' : 'inactive',
            });
          }
        }
        if (
          !targets.length ||
          targets.some((target) => target.status !== 'active' || !target.publicReady)
        )
          throw invalid({
            targetArtisanSlug: ['Một nhà vườn hiện không nhận yêu cầu. Hãy chọn lại.'],
          });
        for (const target of targets) {
          if (await isRequesterFarm(manager, request.buyerId, target.id)) {
            throw forbidden(
              'Bạn không thể gửi yêu cầu chỉ định cho nhà vườn của chính mình.',
              'OWN_FARM',
            );
          }
        }
        recipients = targets.map((target) => target.id);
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
    return this.query.detailForOwner(user, id);
  }

  async duplicate(user: AuthUser, id: string) {
    const source = await transactionRepository(this.requests).findOneBy({ id });
    if (!source) throw notFound('Không tìm thấy yêu cầu báo giá.');
    assertOwner(user, source);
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
      const lines = await listRfqLines(manager, source.id);
      if (lines.length) await storeRfqLines(manager, created.id, lines);
      const sourceTargets = await manager.find(RfqTargetFarm, { where: { requestId: source.id } });
      if (sourceTargets.length)
        await manager.insert(
          RfqTargetFarm,
          sourceTargets.map((t) => ({
            requestId: created.id,
            artisanId: t.artisanId,
            position: t.position,
          })),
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
    return this.query.detailForOwner(user, copy.id);
  }
}
