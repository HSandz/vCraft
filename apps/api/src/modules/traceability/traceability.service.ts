import { summarizeBatchMilestones } from './milestone-summary.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { randomInt } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import QRCode from 'qrcode';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { escapeLike } from '../../common/dto.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { Inject } from '@nestjs/common';
import { APP_CONFIG } from '../../common/tokens.js';
import type { AppConfig } from '../../config.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Certificate } from '../artisans/certificate.entity.js';
import { resolveFarmProfile } from '../artisans/farm-access.js';
import { CatalogService, PRODUCT_OWNER } from '../catalog/catalog.service.js';
import { Product } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import type { UploadedFile } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { EMPTY_FARM_METRICS, FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { Batch, Milestone } from './traceability.entities.js';
import type { BatchStatus } from './traceability.entities.js';
import type {
  BatchDto,
  CreateBatchDto,
  CreateMilestoneDto,
  MilestoneDto,
} from './traceability.dto.js';
import {
  batchCapacity,
  canTransition,
  classifyBatchStage,
  emptyStageCounts,
} from './batch-rules.js';

export const MILESTONE_OWNER = 'milestone';

@Injectable()
export class TraceabilityService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    @InjectRepository(Milestone) private readonly milestones: Repository<Milestone>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Certificate) private readonly certificates: Repository<Certificate>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly media: MediaService,
    private readonly catalog: CatalogService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {
    this.media.register({
      type: MILESTONE_OWNER,
      maxImages: 10,
      visibility: 'public',
      lock: async (manager, user, ownerId) => {
        const milestone = await manager.getRepository(Milestone).findOneBy({ id: ownerId });
        if (!milestone) throw notFound('Không tìm thấy mốc nhật ký.');
        await this.lockEditableBatch(manager, user, milestone.batchId);
        if (!(await manager.getRepository(Milestone).existsBy({ id: ownerId }))) {
          throw notFound('Không tìm thấy mốc nhật ký.');
        }
      },
      assertManage: async (user, ownerId) => {
        const milestone = await this.milestones.findOneBy({ id: ownerId });
        if (!milestone) throw notFound('Không tìm thấy mốc nhật ký.');
        const batch = await this.ownBatch(user, milestone.batchId);
        this.assertEditable(batch);
      },
      beforeRemove: async (_ownerId, remaining) => {
        // QT-TX-02: mỗi mốc luôn có ít nhất một ảnh chứng minh.
        if (remaining < 1) throw invalid({ images: ['Mỗi mốc cần giữ ít nhất 1 ảnh chứng minh.'] });
      },
      afterChange: async (ownerId) => {
        const milestone = await this.milestones.findOneBy({ id: ownerId });
        if (milestone) await this.touch(milestone.batchId);
      },
    });
  }

  // ---------- tiện ích ----------

  traceUrl(code: string): string {
    return `${this.config.publicBaseUrl}/lo/${code}`;
  }

  private async touch(batchId: string): Promise<void> {
    await this.batches.update({ id: batchId }, { contentUpdatedAt: this.clock.now() });
  }

  private async artisanProfile(user: AuthUser, manager?: EntityManager): Promise<ArtisanProfile> {
    const { profile } = await resolveFarmProfile(manager ?? this.dataSource.manager, user);
    return profile;
  }

  async ownBatch(user: AuthUser, id: string): Promise<Batch> {
    const profile = await this.artisanProfile(user);
    const batch = await this.batches.findOneBy({ id });
    if (!batch) throw notFound('Không tìm thấy lô hoa.');
    if (batch.artisanId !== profile.id) throw forbidden();
    return batch;
  }

  /** Mọi lệnh sửa nội dung dùng cùng khóa với đóng/thu hồi lô, rồi đọc lại trạng thái. */
  private async lockEditableBatch(
    manager: EntityManager,
    user: AuthUser,
    id: string,
  ): Promise<Batch> {
    const profile = await this.artisanProfile(user, manager);
    const batch = await manager.getRepository(Batch).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!batch) throw notFound('Không tìm thấy lô hoa.');
    if (batch.artisanId !== profile.id) throw forbidden();
    this.assertEditable(batch);
    return batch;
  }

  /** Đóng hoặc thu hồi thì nhật ký chỉ đọc (QT-TX, bảng trạng thái lô). */
  private assertEditable(batch: Batch): void {
    if (batch.status === 'closed') {
      throw conflict(
        'Lô đã đóng nên nhật ký chỉ đọc, không thêm hoặc sửa mốc được.',
        'BATCH_READ_ONLY',
      );
    }
    if (batch.status === 'revoked') {
      throw conflict('Lô đã bị BQL thu hồi nên chỉ đọc.', 'BATCH_READ_ONLY');
    }
  }

  private async newCode(): Promise<string> {
    const stamp = vnDate(this.clock.now()).slice(2, 7).replace('-', '');
    for (let attempt = 0; attempt < 20; attempt++) {
      const code = `TT-${stamp}-${String(randomInt(0, 10000)).padStart(4, '0')}`;
      if (!(await this.batches.existsBy({ code }))) return code;
    }
    throw new Error('Không sinh được mã lô duy nhất.');
  }

  private validateBatchDates(dto: BatchDto, today: string): void {
    if (dto.startDate > today) {
      throw invalid({ startDate: ['Ngày bắt đầu không được ở tương lai.'] });
    }
    if (dto.expectedHarvestOn && dto.expectedHarvestOn < dto.startDate) {
      throw invalid({
        expectedHarvestOn: ['Ngày thu hoạch dự kiến không được trước ngày bắt đầu.'],
      });
    }
    if ((dto.expectedQty || dto.harvestedQty != null) && !dto.expectedUnit) {
      throw invalid({ expectedUnit: ['Vui lòng chọn đơn vị cho sản lượng lô hoa.'] });
    }
  }

  // ---------- nhà vườn quản lý lô ----------

  /** Số thẻ lô tối đa trả về trong một lượt mở bảng giai đoạn để tránh payload quá lớn. */
  static readonly BOARD_MAX_ITEMS = 200;

  /** Kích thước mỗi lô đọc tối giản khi đếm toàn vườn (vượt mốc 500 vẫn đếm chính xác 100%). */
  static readonly BOARD_COUNT_CHUNK = 500;

  /** Chỉ đọc đúng các cột cần cho danh sách và bảng giai đoạn, tránh tải cột text lớn như `story`. */
  private static readonly SUMMARY_SELECT = {
    id: true,
    code: true,
    name: true,
    status: true,
    productId: true,
    startDate: true,
    expectedHarvestOn: true,
    expectedUnit: true,
    expectedQty: true,
    harvestedQty: true,
    reservedQty: true,
    deliveredQty: true,
    contentUpdatedAt: true,
  } as const;

  private async batchSummaries(rows: Batch[]) {
    if (rows.length === 0) return [];
    const batchIds = rows.map((r) => r.id);
    const [products, milestoneMeta] = await Promise.all([
      this.products.find({
        select: { id: true, name: true },
        where: { id: In([...new Set(rows.map((r) => r.productId))]) },
      }),
      summarizeBatchMilestones(this.dataSource.manager, batchIds),
    ]);
    const latestIds = milestoneMeta
      .map((row) => row.latestId)
      .filter((id): id is string => Boolean(id));
    const latestPhotos =
      latestIds.length > 0 ? await this.media.forOwners(MILESTONE_OWNER, latestIds) : new Map();
    const productNameById = new Map(products.map((p) => [p.id, p.name]));
    const metaByBatch = new Map(milestoneMeta.map((row) => [row.batchId, row]));
    return rows.map((b) => {
      const meta = metaByBatch.get(b.id);
      return {
        id: b.id,
        code: b.code,
        name: b.name,
        status: b.status,
        productId: b.productId,
        productName: productNameById.get(b.productId) ?? '',
        startDate: b.startDate,
        expectedHarvestOn: b.expectedHarvestOn ?? null,
        expectedUnit: b.expectedUnit,
        ...batchCapacity(b),
        milestoneCount: Number(meta?.count ?? 0),
        latestStage: meta?.latestStage ?? null,
        latestMilestoneOn: meta?.latestMilestoneOn ?? null,
        latestPhoto: meta?.latestId ? (latestPhotos.get(meta.latestId)?.[0] ?? null) : null,
        updatedAt: b.contentUpdatedAt.toISOString(),
      };
    });
  }

  async listMine(user: AuthUser, query: { productId?: string; status?: string; page: number }) {
    const profile = await this.artisanProfile(user);
    const where: Record<string, unknown> = { artisanId: profile.id };
    if (query.productId) where.productId = query.productId;
    if (query.status === 'public') where.status = In(['published', 'closed']);
    else if (query.status) where.status = query.status;
    const [rows, total] = await this.batches.findAndCount({
      select: TraceabilityService.SUMMARY_SELECT,
      where,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (query.page - 1) * 20,
      take: 20,
    });
    return { total, items: await this.batchSummaries(rows) };
  }

  /**
   * Tổng hợp bảng giai đoạn toàn vườn (FARM-04):
   * - `items`: tải tối đa `BOARD_MAX_ITEMS` thẻ gần nhất (không N+1, không đọc cột text lớn `story`).
   * - `stageCounts`: luôn đếm đủ 100% toàn vườn khớp bộ lọc, kể cả khi vườn có hơn 500 lô, bằng cách
   *   quét theo từng khối tối giản (`id`, `status`, `deliveredQty`) và chỉ đọc mốc cho lô chưa chốt
   *   (`draft` hoặc `published` có `deliveredQty = 0`).
   */
  async boardMine(user: AuthUser, query: { productId?: string; status?: string }) {
    const profile = await this.artisanProfile(user);
    const where: Record<string, unknown> = { artisanId: profile.id };
    if (query.productId) where.productId = query.productId;
    if (query.status === 'public') where.status = In(['published', 'closed']);
    else if (query.status) where.status = query.status;

    const [rows, total] = await this.batches.findAndCount({
      select: TraceabilityService.SUMMARY_SELECT,
      where,
      order: { createdAt: 'DESC', id: 'DESC' },
      take: TraceabilityService.BOARD_MAX_ITEMS,
    });
    const items = await this.batchSummaries(rows);
    const stageCounts = emptyStageCounts();
    for (const item of items) {
      stageCounts[classifyBatchStage(item)] += 1;
    }

    // Nếu toàn vườn có nhiều hơn số thẻ đã tải, quét tiếp từng trang tối giản để tổng từng cột vẫn chính xác 100%.
    if (total > items.length) {
      for (let skip = items.length; skip < total; skip += TraceabilityService.BOARD_COUNT_CHUNK) {
        const chunk = await this.batches.find({
          select: { id: true, status: true, deliveredQty: true },
          where,
          order: { createdAt: 'DESC', id: 'DESC' },
          skip,
          take: TraceabilityService.BOARD_COUNT_CHUNK,
        });
        if (chunk.length === 0) break;
        const needStageIds = chunk
          .filter(
            (row) =>
              row.status === 'draft' || (row.status === 'published' && row.deliveredQty === 0),
          )
          .map((row) => row.id);
        const milestoneMeta =
          needStageIds.length > 0
            ? await summarizeBatchMilestones(this.dataSource.manager, needStageIds)
            : [];
        const latestById = new Map(milestoneMeta.map((m) => [m.batchId, m.latestStage]));
        for (const row of chunk) {
          stageCounts[
            classifyBatchStage({
              status: row.status,
              deliveredQty: row.deliveredQty,
              latestStage: latestById.get(row.id) ?? null,
            })
          ] += 1;
        }
      }
    }

    return { total, truncated: total > items.length, stageCounts, items };
  }

  private async milestoneViews(batchId: string) {
    const rows = await this.milestones.find({
      where: { batchId },
      order: { doneOn: 'ASC', createdAt: 'ASC' },
    });
    const images = await this.media.forOwners(
      MILESTONE_OWNER,
      rows.map((m) => m.id),
    );
    return rows.map((m) => ({
      id: m.id,
      stage: m.stage,
      doneOn: m.doneOn,
      description: m.description,
      createdAt: m.createdAt.toISOString(),
      images: images.get(m.id) ?? [],
    }));
  }

  async getMine(user: AuthUser, id: string) {
    const batch = await this.ownBatch(user, id);
    const [summary] = await this.batchSummaries([batch]);
    return {
      ...summary,
      variety: batch.variety,
      area: batch.area,
      expectedQty: batch.expectedQty,
      expectedUnit: batch.expectedUnit,
      expectedHarvestOn: batch.expectedHarvestOn,
      story: batch.story,
      revokeReason: batch.revokeReason,
      publishedAt: batch.publishedAt?.toISOString() ?? null,
      closedAt: batch.closedAt?.toISOString() ?? null,
      traceUrl: this.traceUrl(batch.code),
      qrUrl: `/api/my/batches/${batch.id}/qr.png`,
      milestones: await this.milestoneViews(batch.id),
    };
  }

  async create(user: AuthUser, dto: CreateBatchDto) {
    const profile = await this.artisanProfile(user);
    const product = await this.products.findOneBy({ id: dto.productId });
    if (!product || product.artisanId !== profile.id) {
      throw invalid({ productId: ['Chỉ chọn được sản phẩm của chính bạn.'] });
    }
    this.validateBatchDates(dto, vnDate(this.clock.now()));
    // Mã lô và mã QR được sinh tự động khi tạo lô (QT-TX-04, QT-TX-05).
    const batch = await this.dataSource.transaction(async (manager) => {
      const created = await manager.getRepository(Batch).save(
        manager.getRepository(Batch).create({
          code: await this.newCode(),
          productId: product.id,
          artisanId: profile.id,
          name: dto.name,
          variety: dto.variety ?? null,
          area: dto.area ?? null,
          startDate: dto.startDate,
          expectedQty: dto.expectedQty ?? null,
          harvestedQty: dto.harvestedQty ?? null,
          expectedUnit:
            dto.expectedQty || dto.harvestedQty != null ? (dto.expectedUnit ?? null) : null,
          expectedHarvestOn: dto.expectedHarvestOn ?? null,
          story: dto.story ?? null,
          status: 'draft',
          contentUpdatedAt: this.clock.now(),
        }),
      );
      await this.history.record(manager, {
        entityType: 'batch',
        entityId: created.id,
        from: null,
        to: 'draft',
        actorId: user.id,
      });
      return created;
    });
    return this.getMine(user, batch.id);
  }

  async update(user: AuthUser, id: string, dto: BatchDto) {
    await this.dataSource.transaction(async (manager) => {
      const batch = await this.lockEditableBatch(manager, user, id);
      this.validateBatchDates(dto, vnDate(this.clock.now()));
      const earliest = await manager
        .getRepository(Milestone)
        .createQueryBuilder('m')
        .select('MIN(m.doneOn)', 'min')
        .where('m.batchId = :id', { id })
        .getRawOne<{ min: string | null }>();
      if (earliest?.min && dto.startDate > earliest.min) {
        throw invalid({
          startDate: [`Ngày bắt đầu không được sau mốc sớm nhất (${earliest.min}).`],
        });
      }
      const nextExpected = dto.expectedQty ?? null;
      const nextHarvested = dto.harvestedQty === undefined ? batch.harvestedQty : dto.harvestedQty;
      const nextCapacity = nextHarvested ?? nextExpected;
      if (
        batch.reservedQty > 0 &&
        dto.expectedUnit &&
        batch.expectedUnit &&
        dto.expectedUnit !== batch.expectedUnit
      )
        throw conflict('Không đổi đơn vị khi lô đã có hàng giữ chỗ.', 'BATCH_UNIT_RESERVED');
      if (batch.reservedQty > 0 && (nextCapacity === null || nextCapacity < batch.reservedQty)) {
        throw conflict(
          `Không thể giảm sản lượng lô xuống dưới số lượng đang giữ chỗ (${batch.reservedQty.toLocaleString('vi-VN')}).`,
          'BATCH_CAPACITY_BELOW_RESERVED',
          batchCapacity(batch),
        );
      }
      Object.assign(batch, {
        name: dto.name,
        variety: dto.variety ?? null,
        area: dto.area ?? null,
        startDate: dto.startDate,
        expectedQty: nextExpected,
        harvestedQty: nextHarvested,
        expectedUnit:
          nextExpected || nextHarvested != null ? (dto.expectedUnit ?? batch.expectedUnit) : null,
        expectedHarvestOn: dto.expectedHarvestOn ?? null,
        story: dto.story ?? null,
        contentUpdatedAt: this.clock.now(),
      });
      await manager.getRepository(Batch).save(batch);
    });
    return this.getMine(user, id);
  }

  async publish(user: AuthUser, id: string) {
    await this.transition(user, id, 'published', async (batch) => {
      const missing: string[] = [];
      if (!batch.story || batch.story.trim().length < 20)
        missing.push('câu chuyện của lô (tối thiểu 20 ký tự)');
      if ((await this.milestones.countBy({ batchId: id })) < 1)
        missing.push('ít nhất một mốc nhật ký có ảnh');
      if (missing.length > 0) {
        throw conflict(
          `Chưa công bố được lô. Còn thiếu: ${missing.join('; ')}.`,
          'BATCH_NOT_READY',
          { missing },
        );
      }
      batch.publishedAt = this.clock.now();
    });
    return this.getMine(user, id);
  }

  async close(user: AuthUser, id: string) {
    await this.transition(user, id, 'closed', (batch) => {
      batch.closedAt = this.clock.now();
    });
    return this.getMine(user, id);
  }

  private async transition(
    user: AuthUser,
    id: string,
    to: BatchStatus,
    apply: (batch: Batch) => void | Promise<void>,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const profile = await this.artisanProfile(user, manager);
      const batch = await manager
        .getRepository(Batch)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!batch) throw notFound('Không tìm thấy lô hoa.');
      if (batch.artisanId !== profile.id) throw forbidden();
      if (!canTransition(batch.status, to, 'artisan')) {
        throw conflict('Trạng thái hiện tại của lô không cho phép thao tác này.', 'CONFLICT', {
          status: batch.status,
        });
      }
      const from = batch.status;
      await apply(batch);
      batch.status = to;
      batch.contentUpdatedAt = this.clock.now();
      await manager.getRepository(Batch).save(batch);
      await this.history.record(manager, {
        entityType: 'batch',
        entityId: id,
        from,
        to,
        actorId: user.id,
      });
    });
  }

  /** QT-TX-11: lô đã công bố không xóa được vì tem có thể đã in. */
  async remove(user: AuthUser, id: string): Promise<void> {
    const removedIds = await this.dataSource.transaction(async (manager) => {
      const batch = await this.lockEditableBatch(manager, user, id);
      if (batch.status !== 'draft') {
        throw conflict(
          'Lô đã công bố nên không xóa được vì tem QR có thể đã được in.',
          'BATCH_NOT_DELETABLE',
        );
      }
      const mids = await manager.getRepository(Milestone).findBy({ batchId: id });
      const ids: string[] = [];
      for (const m of mids)
        ids.push(...(await this.media.removeAll(manager, MILESTONE_OWNER, m.id)));
      await manager.getRepository(Milestone).delete({ batchId: id });
      await manager.getRepository(Batch).delete({ id });
      return ids;
    });
    await this.media.purgeFiles(removedIds);
  }

  // ---------- mốc nhật ký (TRC-01) ----------

  private validateMilestoneDate(batch: Batch, doneOn: string): void {
    const today = vnDate(this.clock.now());
    if (doneOn > today) throw invalid({ doneOn: ['Ngày thực hiện không được ở tương lai.'] });
    if (doneOn < batch.startDate) {
      throw invalid({
        doneOn: [`Ngày thực hiện không được trước ngày bắt đầu lô (${batch.startDate}).`],
      });
    }
  }

  async addMilestone(
    user: AuthUser,
    batchId: string,
    dto: CreateMilestoneDto,
    files: UploadedFile[],
  ) {
    const batch = await this.ownBatch(user, batchId);
    this.assertEditable(batch);
    this.validateMilestoneDate(batch, dto.doneOn);
    if (dto.requestKey) {
      // Gửi lại do mất mạng không tạo mốc trùng: trả mốc đã có (SRS 7.4, Ngoại lệ).
      const existing = await this.milestones.findOneBy({ batchId, requestKey: dto.requestKey });
      if (existing) return this.milestoneView(existing.id);
    }
    if (files.length < 1) throw invalid({ files: ['Mỗi mốc cần ít nhất 1 ảnh chứng minh.'] });
    if (files.length > 10) throw invalid({ files: ['Mỗi mốc tối đa 10 ảnh.'] });
    const { ok, failed } = await this.media.prepare(files);
    if (failed.length > 0) {
      throw invalid(
        { files: failed.map((f) => `${f.name}: ${f.reason}`) },
        'Có ảnh không hợp lệ.',
        { failed },
      );
    }
    const created = await this.dataSource.transaction(async (manager) => {
      const current = await this.lockEditableBatch(manager, user, batchId);
      this.validateMilestoneDate(current, dto.doneOn);
      if (dto.requestKey) {
        const existing = await manager
          .getRepository(Milestone)
          .findOneBy({ batchId, requestKey: dto.requestKey });
        if (existing) return existing;
      }
      const milestone = await manager.getRepository(Milestone).save(
        manager.getRepository(Milestone).create({
          batchId,
          stage: dto.stage,
          doneOn: dto.doneOn,
          description: dto.description ?? null,
          requestKey: dto.requestKey ?? null,
          authorId: user.id,
        }),
      );
      await this.media.attach(manager, { type: MILESTONE_OWNER, id: milestone.id }, ok, {
        visibility: 'public',
        uploaderId: user.id,
        alt: `${dto.stage} — ${batch.name}`,
      });
      await manager
        .getRepository(Batch)
        .update({ id: batchId }, { contentUpdatedAt: this.clock.now() });
      return milestone;
    });
    return this.milestoneView(created.id);
  }

  private async milestoneView(id: string) {
    const m = await this.milestones.findOneByOrFail({ id });
    return (await this.milestoneViews(m.batchId)).find((x) => x.id === id)!;
  }

  async updateMilestone(user: AuthUser, batchId: string, id: string, dto: MilestoneDto) {
    await this.dataSource.transaction(async (manager) => {
      const batch = await this.lockEditableBatch(manager, user, batchId);
      const milestone = await manager.getRepository(Milestone).findOneBy({ id, batchId });
      if (!milestone) throw notFound('Không tìm thấy mốc nhật ký.');
      this.validateMilestoneDate(batch, dto.doneOn);
      Object.assign(milestone, {
        stage: dto.stage,
        doneOn: dto.doneOn,
        description: dto.description ?? null,
      });
      await manager.getRepository(Milestone).save(milestone);
      await manager
        .getRepository(Batch)
        .update({ id: batchId }, { contentUpdatedAt: this.clock.now() });
    });
    return this.milestoneView(id);
  }

  async removeMilestone(user: AuthUser, batchId: string, id: string): Promise<void> {
    const removedIds = await this.dataSource.transaction(async (manager) => {
      const batch = await this.lockEditableBatch(manager, user, batchId);
      if (!(await manager.getRepository(Milestone).existsBy({ id, batchId }))) {
        throw notFound('Không tìm thấy mốc nhật ký.');
      }
      if (
        batch.status === 'published' &&
        (await manager.getRepository(Milestone).countBy({ batchId })) <= 1
      ) {
        throw conflict('Lô đã công bố cần giữ ít nhất một mốc nhật ký.', 'BATCH_NEEDS_MILESTONE');
      }
      const ids = await this.media.removeAll(manager, MILESTONE_OWNER, id);
      await manager.getRepository(Milestone).delete({ id });
      await manager
        .getRepository(Batch)
        .update({ id: batchId }, { contentUpdatedAt: this.clock.now() });
      return ids;
    });
    await this.media.purgeFiles(removedIds);
  }

  // ---------- QR (TRC-02) ----------

  async qrFor(user: AuthUser, id: string, size = 512): Promise<{ png: Buffer; code: string }> {
    const batch = await this.ownBatch(user, id);
    if (!batch) throw notFound('Không tìm thấy lô hoa.');
    // QR là hàm của địa chỉ trang truy xuất nên sinh theo yêu cầu, không lưu tệp (KT-11).
    const png = await QRCode.toBuffer(this.traceUrl(batch.code), {
      width: size,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
    return { png, code: batch.code };
  }

  // ---------- trang truy xuất công khai ----------

  async publicTrace(code: string) {
    const batch = await this.batches.findOneBy({ code: code.toUpperCase() });
    if (!batch) {
      throw notFound(
        'Không tìm thấy lô hoa với mã này. Hãy kiểm tra lại mã trên tem.',
        'BATCH_NOT_FOUND',
      );
    }
    if (batch.status === 'draft') {
      throw notFound('Lô hoa này chưa được nhà vườn công bố.', 'BATCH_NOT_PUBLISHED');
    }
    if (batch.status === 'revoked') {
      throw notFound('Lô hoa đã bị gỡ theo quyết định của Ban quản lý làng hoa.', 'BATCH_REVOKED');
    }
    const [product, artisan] = await Promise.all([
      this.products.findOneByOrFail({ id: batch.productId }),
      this.profiles.findOneByOrFail({ id: batch.artisanId }),
    ]);
    const account = await this.accounts.findOneByOrFail({ id: artisan.accountId });
    const [productImages, avatars, certs, metricsMap] = await Promise.all([
      this.media.forOwners(PRODUCT_OWNER, [product.id]),
      this.media.forOwners('artisan-avatar', [artisan.id]),
      this.certificates.find({ where: { artisanId: artisan.id }, order: { issuedOn: 'DESC' } }),
      this.farmMetrics.forArtisans([artisan.id]),
    ]);
    const today = vnDate(this.clock.now());
    const suspended = artisan.status !== 'active' || account.status !== 'active';
    const metrics = metricsMap.get(artisan.id) ?? EMPTY_FARM_METRICS;
    return {
      id: batch.id,
      code: batch.code,
      status: batch.status,
      name: batch.name,
      variety: batch.variety,
      area: batch.area,
      startDate: batch.startDate,
      expectedHarvestOn: batch.expectedHarvestOn,
      ...batchCapacity(batch),
      expectedUnit: batch.expectedUnit,
      story: batch.story,
      publishedAt: batch.publishedAt?.toISOString() ?? null,
      closedAt: batch.closedAt?.toISOString() ?? null,
      updatedAt: batch.contentUpdatedAt.toISOString(),
      product: {
        name: product.name,
        unit: product.unit,
        retailEnabled: product.retailEnabled,
        retailPrice: product.retailPrice,
        isSampleBox: product.isSampleBox,
        image: productImages.get(product.id)?.[0] ?? null,
        // Chỉ liên kết khi trang sản phẩm thực sự mở được.
        slug:
          product.status === 'visible' && !suspended && artisan.publicReady ? product.slug : null,
      },
      artisan: {
        name: artisan.name,
        address: artisan.address,
        slug: !suspended && artisan.publicReady ? artisan.slug : null,
        avatar: avatars.get(artisan.id)?.[0] ?? null,
        suspended,
        averageRating: metrics.averageRating,
        reviewCount: metrics.reviewCount,
      },
      certificates: certs.map((c) => ({
        id: c.id,
        name: c.name,
        issuer: c.issuer,
        issuedOn: c.issuedOn,
        expiresOn: c.expiresOn,
        expired: c.expiresOn !== null && c.expiresOn < today,
        verified: c.verified,
      })),
      milestones: await this.milestoneViews(batch.id),
    };
  }

  // ---------- BQL thu hồi lô (QT-TX, QĐ-13) ----------

  async listForAdmin(query: { status?: string; q?: string; page: number }) {
    const qb = this.batches
      .createQueryBuilder('b')
      .orderBy('b.contentUpdatedAt', 'DESC')
      .addOrderBy('b.id', 'DESC');
    if (query.status) qb.andWhere('b.status = :status', { status: query.status });
    if (query.q)
      qb.andWhere(
        `(${this.dialect.accentInsensitiveLike('b.code', 'q')} OR ${this.dialect.accentInsensitiveLike('b.name', 'q')})`,
        {
          q: `%${escapeLike(query.q)}%`,
        },
      );
    const [rows, total] = await qb
      .skip((query.page - 1) * 20)
      .take(20)
      .getManyAndCount();
    const summaries = await this.batchSummaries(rows);
    const artisans = await this.profiles.findBy({ id: In(rows.map((r) => r.artisanId)) });
    return {
      total,
      items: summaries.map((s, i) => ({
        ...s,
        artisanName: artisans.find((a) => a.id === rows[i]!.artisanId)?.name ?? '',
        revokeReason: rows[i]!.revokeReason,
      })),
    };
  }

  async revoke(id: string, adminId: string, reason: string) {
    await this.dataSource.transaction(async (manager) => {
      const batch = await manager
        .getRepository(Batch)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!batch) throw notFound('Không tìm thấy lô hoa.');
      if (!canTransition(batch.status, 'revoked', 'admin')) {
        throw conflict('Chỉ thu hồi được lô đã công bố hoặc đã đóng.', 'CONFLICT', {
          status: batch.status,
        });
      }
      const from = batch.status;
      batch.statusBeforeRevoke = from;
      batch.status = 'revoked';
      batch.revokeReason = reason;
      await manager.getRepository(Batch).save(batch);
      await this.history.record(manager, {
        entityType: 'batch',
        entityId: id,
        from,
        to: 'revoked',
        actorId: adminId,
        reason,
      });
      const hidden = await this.catalog.hideIfNoPublicBatch(manager, batch.productId);
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneByOrFail({ id: batch.artisanId });
      await this.notifications.notify(manager, [profile.accountId], {
        type: 'batch.revoked',
        title: `BQL đã thu hồi lô ${batch.code}`,
        body: hidden ? `${reason}. Sản phẩm "${hidden.name}" được chuyển sang Tạm ẩn.` : reason,
        link: `/quan-ly/lo/${batch.id}`,
      });
    });
    return { id, status: 'revoked' as const };
  }

  async restore(id: string, adminId: string) {
    await this.dataSource.transaction(async (manager) => {
      const batch = await manager
        .getRepository(Batch)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!batch) throw notFound('Không tìm thấy lô hoa.');
      if (batch.status !== 'revoked' || !batch.statusBeforeRevoke) {
        throw conflict('Lô không ở trạng thái bị thu hồi.', 'CONFLICT', { status: batch.status });
      }
      batch.status = batch.statusBeforeRevoke;
      batch.statusBeforeRevoke = null;
      batch.revokeReason = null;
      await manager.getRepository(Batch).save(batch);
      await this.history.record(manager, {
        entityType: 'batch',
        entityId: id,
        from: 'revoked',
        to: batch.status,
        actorId: adminId,
      });
    });
    return { id };
  }

  /** Ngày hiện tại dùng để gợi ý tối đa cho giao diện. */
  today(): string {
    return vnDate(this.clock.now());
  }
}
