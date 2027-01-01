import { transactionRepository } from '../operations/idempotency.js';
import { createHash, randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, LessThanOrEqual } from 'typeorm';
import type { EntityTarget, ObjectLiteral } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { invalid, notFound } from '../../common/http.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ImageProcessor, ImageRejected } from './image-processor.js';
import type { ProcessedImage } from './image-processor.js';
import type { ImageVariant } from './image-store.js';
import { IMAGE_VARIANTS, ImageStore } from './image-store.js';
import { MediaFile } from './media.entity.js';
import type { MediaVisibility } from './media.entity.js';
import { PendingUpload } from './pending-upload.entity.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Certificate } from '../artisans/certificate.entity.js';
import { Product } from '../catalog/catalog.entities.js';
import { NewsPost } from '../community/news.entity.js';
import { Dispute } from '../disputes/dispute.entities.js';
import { Message } from '../messaging/messaging.entities.js';
import { QuotationRequest } from '../quotations/quotation.entities.js';
import { RetailOrder } from '../retail/retail.entities.js';
import { Review } from '../reviews/review.entities.js';
import { Milestone } from '../traceability/traceability.entities.js';
import { VillageLandmark } from '../village-map/landmark.entity.js';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

interface PreparedUpload {
  id?: string;
  file: UploadedFile;
  image: ProcessedImage;
}

export interface MediaView {
  id: string;
  alt: string;
  width: number;
  height: number;
  thumb: string;
  medium: string;
  large: string;
}

export interface FailedUpload {
  name: string;
  reason: string;
}

/**
 * Mỗi loại đối tượng sở hữu ảnh đăng ký một chính sách: ai được tải/sửa, tối đa bao nhiêu ảnh,
 * và việc cần làm sau khi ảnh đổi (QT-ANH-07). Dịch vụ ảnh không biết gì về sản phẩm hay lô.
 */
export interface MediaOwnerPolicy {
  type: string;
  maxImages: number;
  visibility: MediaVisibility;
  /** Tải một ảnh mới thay ảnh cũ (ảnh đại diện, ảnh chứng nhận). */
  replace?: boolean;
  assertManage(user: AuthUser, ownerId: string): Promise<void>;
  /** Khóa và kiểm tra lại chủ sở hữu/trạng thái trong giao dịch ghi (nhật ký lô). */
  lock?(manager: EntityManager, user: AuthUser, ownerId: string): Promise<void>;
  assertView?(user: AuthUser | undefined, ownerId: string): Promise<void>;
  /** Ném lỗi để từ chối xóa ảnh, ví dụ mốc nhật ký không được hết ảnh. */
  beforeRemove?(ownerId: string, remainingAfter: number, manager: EntityManager): Promise<void>;
  afterChange?(ownerId: string): Promise<void>;
}

export const mediaUrls = (id: string) => ({
  thumb: `/api/media/${id}/thumb`,
  medium: `/api/media/${id}/medium`,
  large: `/api/media/${id}/large`,
});

export const toMediaView = (file: MediaFile): MediaView => ({
  id: file.id,
  alt: file.alt,
  width: file.width,
  height: file.height,
  ...mediaUrls(file.id),
});

const MAX_DIGEST_CACHE = 2000;
/** Số dòng mỗi lệnh ghi hàng loạt, để không vượt giới hạn tham số của driver. */
const PENDING_BATCH = 1000;

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly policies = new Map<string, MediaOwnerPolicy>();
  private readonly digests = new Map<string, string>();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(MediaFile) private readonly files: Repository<MediaFile>,
    private readonly processor: ImageProcessor,
    private readonly store: ImageStore,
    private readonly clock: Clock,
  ) {}

  private cacheDigest(id: string, digest: string): void {
    if (!this.digests.has(id) && this.digests.size >= MAX_DIGEST_CACHE) {
      const oldest = this.digests.keys().next().value;
      if (oldest) this.digests.delete(oldest);
    }
    this.digests.set(id, digest);
  }

  register(policy: MediaOwnerPolicy): void {
    this.policies.set(policy.type, policy);
  }

  policy(type: string): MediaOwnerPolicy {
    const policy = this.policies.get(type);
    if (!policy) throw notFound('Loại ảnh không hợp lệ.');
    return policy;
  }

  async thumbDigest(id: string): Promise<string | null> {
    const cached = this.digests.get(id);
    if (cached) return cached;
    const data = await this.store.read(id, 'thumb');
    if (!data) return null;
    const digest = createHash('sha256').update(data).digest('hex');
    this.cacheDigest(id, digest);
    return digest;
  }

  /** Xóa tệp vật lý sau khi giao dịch CSDL đã commit, tránh mất ảnh cũ nếu giao dịch hoàn tác. */
  async purgeFiles(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    for (const id of ids) this.digests.delete(id);
    for (const id of ids) {
      try {
        await this.store.remove(id);
        await this.dataSource.getRepository(PendingUpload).delete({ id });
      } catch {
        this.logger.warn(`Sẽ thử dọn lại tệp ảnh ${id} qua tác vụ nền.`);
      }
    }
  }

  /** Xử lý ảnh trước khi ghi bất cứ thứ gì, để đăng ký không tạo tài khoản khi có ảnh lỗi (NT-ADM-01-1). */
  async prepare(files: UploadedFile[]): Promise<{ ok: PreparedUpload[]; failed: FailedUpload[] }> {
    const results = await Promise.all(
      files.map(async (file) => {
        try {
          return { id: randomUUID(), file, image: await this.processor.process(file.buffer) };
        } catch (error) {
          const reason =
            error instanceof ImageRejected ? error.message : 'Không xử lý được tệp ảnh này.';
          return { file, failed: { name: file.originalname, reason } };
        }
      }),
    );
    const ok = results.flatMap((r) => (r.image ? [r] : []));
    if (ok.length) {
      await this.dataSource.getRepository(PendingUpload).insert(ok.map(({ id }) => ({ id: id! })));
    }
    return {
      ok,
      failed: results.flatMap((r) => ('failed' in r && r.failed ? [r.failed] : [])),
    };
  }

  /** Lưu các ảnh đã chuẩn bị cho một đối tượng. Nhận người gọi truyền giao dịch để ghi cùng nhau. */
  async attach(
    manager: EntityManager,
    owner: { type: string; id: string },
    prepared: PreparedUpload[],
    options: { visibility: MediaVisibility; uploaderId: string | null; alt?: string },
  ): Promise<MediaFile[]> {
    const repo = manager.getRepository(MediaFile);
    const last = await repo
      .createQueryBuilder('m')
      .select('MAX(m.position)', 'max')
      .where('m.ownerType = :type AND m.ownerId = :id', { type: owner.type, id: owner.id })
      .getRawOne<{ max: number | null }>();
    let position = (last?.max ?? -1) + 1;
    const saved: MediaFile[] = [];
    for (const { image, id: stagedId } of prepared) {
      const id = stagedId ?? randomUUID();
      // Xóa dấu pending trong cùng giao dịch với metadata. Rollback giữ lại dấu để worker dọn.
      if (stagedId) {
        const pending = await manager.delete(PendingUpload, { id });
        if (!pending.affected)
          throw invalid({ files: ['Ảnh tải lên đã hết hạn. Vui lòng tải lại.'] });
      }
      for (const variant of IMAGE_VARIANTS) await this.store.save(id, variant, image[variant]);
      this.cacheDigest(id, createHash('sha256').update(image.thumb).digest('hex'));
      saved.push(
        await repo.save(
          repo.create({
            id,
            ownerType: owner.type,
            ownerId: owner.id,
            visibility: options.visibility,
            alt: (options.alt ?? '').slice(0, 200),
            position: position++,
            width: image.width,
            height: image.height,
            uploaderId: options.uploaderId,
          }),
        ),
      );
    }
    return saved;
  }

  /** Tải nhiều ảnh theo chính sách của loại đối tượng; kết quả theo từng ảnh (QT-ANH-05). */
  async upload(
    user: AuthUser,
    ownerType: string,
    ownerId: string,
    files: UploadedFile[],
    alt?: string,
  ): Promise<{ saved: MediaView[]; failed: FailedUpload[] }> {
    const policy = this.policy(ownerType);
    await policy.assertManage(user, ownerId);
    if (files.length === 0) throw invalid({ files: ['Vui lòng chọn ít nhất một ảnh.'] });

    const { ok, failed } = await this.prepare(files);
    const { saved, removedIds } = await this.dataSource.transaction(async (manager) => {
      await policy.lock?.(manager, user, ownerId);
      const existing = policy.replace
        ? 0
        : await manager.getRepository(MediaFile).countBy({ ownerType, ownerId });
      const room = Math.max(0, policy.maxImages - existing);
      const accepted = ok.slice(0, room);
      for (const extra of ok.slice(room)) {
        failed.push({
          name: extra.file.originalname,
          reason: `Vượt quá số ảnh tối đa (${policy.maxImages}).`,
        });
      }
      if (accepted.length === 0) {
        throw invalid(
          { files: failed.map((f) => `${f.name}: ${f.reason}`) },
          'Không có ảnh nào được lưu.',
          { failed },
        );
      }
      const removedIds = policy.replace ? await this.removeAll(manager, ownerType, ownerId) : [];
      const saved = await this.attach(
        manager,
        { type: ownerType, id: ownerId },
        accepted.slice(0, policy.replace ? 1 : undefined),
        {
          visibility: policy.visibility,
          uploaderId: user.id,
          alt,
        },
      );
      return { saved, removedIds };
    });
    await this.purgeFiles(removedIds);
    await policy.afterChange?.(ownerId);
    return { saved: saved.map(toMediaView), failed };
  }

  async reorder(
    user: AuthUser,
    ownerType: string,
    ownerId: string,
    ids: string[],
  ): Promise<MediaView[]> {
    const policy = this.policy(ownerType);
    await policy.assertManage(user, ownerId);
    await this.dataSource.transaction(async (manager) => {
      await policy.lock?.(manager, user, ownerId);
      const current = await manager.getRepository(MediaFile).find({
        where: { ownerType, ownerId },
        order: { position: 'ASC' },
      });
      const known = new Set(current.map((f) => f.id));
      if (
        ids.length !== current.length ||
        ids.some((id) => !known.has(id)) ||
        new Set(ids).size !== ids.length
      ) {
        throw invalid({ ids: ['Danh sách ảnh không khớp với ảnh hiện có.'] });
      }
      for (const [index, id] of ids.entries()) {
        await manager.getRepository(MediaFile).update({ id }, { position: index });
      }
    });
    await policy.afterChange?.(ownerId);
    return (
      await transactionRepository(this.files).find({
        where: { ownerType, ownerId },
        order: { position: 'ASC' },
      })
    ).map(toMediaView);
  }

  async updateAlt(user: AuthUser, id: string, alt: string): Promise<MediaView> {
    const file = await transactionRepository(this.files).findOneBy({ id });
    if (!file) throw notFound('Không tìm thấy ảnh.');
    const policy = this.policy(file.ownerType);
    await policy.assertManage(user, file.ownerId);
    const saved = await this.dataSource.transaction(async (manager) => {
      await policy.lock?.(manager, user, file.ownerId);
      const current = await manager.getRepository(MediaFile).findOneBy({ id });
      if (!current) throw notFound('Không tìm thấy ảnh.');
      current.alt = alt;
      return manager.getRepository(MediaFile).save(current);
    });
    await policy.afterChange?.(file.ownerId);
    return toMediaView(saved);
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const file = await transactionRepository(this.files).findOneBy({ id });
    if (!file) throw notFound('Không tìm thấy ảnh.');
    const policy = this.policy(file.ownerType);
    await policy.assertManage(user, file.ownerId);
    await this.dataSource.transaction(async (manager) => {
      await policy.lock?.(manager, user, file.ownerId);
      const repo = manager.getRepository(MediaFile);
      if (!(await repo.existsBy({ id }))) throw notFound('Không tìm thấy ảnh.');
      const count = await repo.countBy({ ownerType: file.ownerType, ownerId: file.ownerId });
      await policy.beforeRemove?.(file.ownerId, count - 1, manager);
      await repo.delete({ id });
      await this.queueRemoval(manager, [id]);
    });
    await this.purgeFiles([id]);
    await policy.afterChange?.(file.ownerId);
  }

  /** Xóa bản ghi ảnh của một đối tượng trong giao dịch; trả danh sách ID để xóa tệp vật lý sau commit. */
  async removeAll(manager: EntityManager, ownerType: string, ownerId: string): Promise<string[]> {
    const repo = manager.getRepository(MediaFile);
    const existing = await repo.findBy({ ownerType, ownerId });
    if (existing.length === 0) return [];
    const ids = existing.map((f) => f.id);
    await repo.delete({ id: In(ids) });
    await this.queueRemoval(manager, ids);
    return ids;
  }

  private async queueRemoval(manager: EntityManager, ids: string[]): Promise<void> {
    await this.queuePending(manager, ids);
  }

  /** Ghi các id vào hàng chờ dọn (bỏ qua id đã có), theo từng đợt để không vượt giới hạn tham số của driver. */
  private async queuePending(
    manager: EntityManager,
    ids: string[],
    createdAt?: Date,
  ): Promise<void> {
    for (let i = 0; i < ids.length; i += PENDING_BATCH) {
      await manager
        .createQueryBuilder()
        .insert()
        .into(PendingUpload)
        .values(
          ids.slice(i, i + PENDING_BATCH).map((id) => ({ id, ...(createdAt && { createdAt }) })),
        )
        .orIgnore()
        .execute();
    }
  }

  async collectGarbage(): Promise<void> {
    const now = this.clock.now();
    const before = new Date(now.getTime() - 24 * 60 * 60_000);
    // Các loại owner đa hình không thể đặt FK trực tiếp. Chỉ dọn những loại đã biết.
    const owners: [EntityTarget<ObjectLiteral>, string[]][] = [
      [ArtisanProfile, ['artisan-avatar', 'artisan-garden', 'artisan-evidence']],
      [Certificate, ['certificate']],
      [Product, ['product']],
      [Milestone, ['milestone']],
      [QuotationRequest, ['quotation-request']],
      [NewsPost, ['news']],
      [VillageLandmark, ['village-landmark']],
      [Review, ['review']],
      [RetailOrder, ['retail-pod']],
      [Dispute, ['retail-dispute-buyer', 'retail-dispute-farm']],
      [Message, ['message-image']],
    ];
    await this.dataSource.transaction(async (manager) => {
      for (const [owner, types] of owners) {
        const orphans = await manager
          .createQueryBuilder(MediaFile, 'm')
          .select('m.id', 'id')
          .where('m.ownerType IN (:...types)', { types })
          .andWhere(
            (qb) =>
              `NOT EXISTS ${qb.subQuery().select('1').from(owner, 'o').where('o.id = m.ownerId').getQuery()}`,
          )
          .getRawMany<{ id: string }>();
        if (orphans.length === 0) continue;
        const ids = orphans.map((row) => row.id);
        for (let i = 0; i < ids.length; i += PENDING_BATCH) {
          await manager.delete(MediaFile, { id: In(ids.slice(i, i + PENDING_BATCH)) });
        }
        await this.queuePending(manager, ids, before);
      }
    });
    const candidates: string[] = [];
    for await (const id of this.store.legacyCandidates?.(before) ?? []) candidates.push(id);
    if (candidates.length) {
      await this.dataSource.transaction(async (manager) => {
        const known = new Set<string>();
        for (let i = 0; i < candidates.length; i += PENDING_BATCH) {
          const rows = await manager.find(MediaFile, {
            where: { id: In(candidates.slice(i, i + PENDING_BATCH)) },
            select: { id: true },
          });
          for (const row of rows) known.add(row.id);
        }
        await this.queuePending(
          manager,
          candidates.filter((id) => !known.has(id)),
          before,
        );
      });
    }
    for (;;) {
      const count = await this.dataSource.transaction(async (manager) => {
        const rows = await manager.find(PendingUpload, {
          where: { createdAt: LessThanOrEqual(before) },
          order: { createdAt: 'ASC', id: 'ASC' },
          take: 50,
          lock: { mode: 'pessimistic_write', onLocked: 'skip_locked' },
        });
        for (const { id } of rows) {
          if (!(await manager.existsBy(MediaFile, { id }))) {
            await this.store.remove(id);
            this.digests.delete(id);
          }
          await manager.delete(PendingUpload, { id });
        }
        return rows.length;
      });
      if (count < 50) return;
    }
  }

  async forOwners(
    ownerType: string,
    ownerIds: string[],
    selectPhotos?: (photos: MediaFile[]) => MediaFile[],
  ): Promise<Map<string, MediaView[]>> {
    const grouped = new Map<string, MediaFile[]>(ownerIds.map((id) => [id, []]));
    if (ownerIds.length === 0) return new Map();
    const rows = await transactionRepository(this.files).find({
      where: { ownerType, ownerId: In(ownerIds) },
      order: { position: 'ASC', createdAt: 'ASC' },
    });
    for (const row of rows) grouped.get(row.ownerId)?.push(row);
    return new Map(
      Array.from(grouped, ([id, photos]) => [
        id,
        (selectPhotos ? selectPhotos(photos) : photos).map(toMediaView),
      ]),
    );
  }

  async countFor(ownerType: string, ownerId: string, manager?: EntityManager): Promise<number> {
    const files = manager ? manager.getRepository(MediaFile) : transactionRepository(this.files);
    return files.countBy({ ownerType, ownerId });
  }

  /** Mở ảnh để phục vụ: công khai thì ai cũng xem; riêng tư (minh chứng) phải qua chính sách (NT-ART-01-5). */
  async resolveForRead(id: string, user: AuthUser | undefined): Promise<MediaFile> {
    const file = await transactionRepository(this.files).findOneBy({ id });
    if (!file) throw notFound('Không tìm thấy ảnh.');
    const policy = this.policies.get(file.ownerType);
    if (file.visibility === 'private' || policy?.visibility === 'private') {
      file.visibility = 'private';
      if (!user || !policy?.assertView) throw notFound('Không tìm thấy ảnh.');
      try {
        await policy.assertView(user, file.ownerId);
      } catch {
        // Không phân biệt "không có quyền" với "không tồn tại" để khỏi lộ ảnh riêng tư.
        throw notFound('Không tìm thấy ảnh.');
      }
    }
    return file;
  }

  async read(file: MediaFile, variant: ImageVariant): Promise<Buffer | undefined> {
    const image = await this.store.read(file.id, variant);
    return !image && variant === 'medium' ? this.generateMedium(file.id) : image;
  }

  private async generateMedium(id: string): Promise<Buffer | undefined> {
    const large = await this.store.read(id, 'large');
    if (!large) return undefined;
    const medium = await this.processor.medium(large);
    await this.store.save(id, 'medium', medium);
    return medium;
  }

  async backfillMedium(): Promise<{ added: number; missing: number }> {
    const files = await transactionRepository(this.files).find({ select: { id: true } });
    let added = 0;
    let missing = 0;
    for (let i = 0; i < files.length; i += 4) {
      const results = await Promise.all(
        files.slice(i, i + 4).map(async ({ id }) => {
          if (await this.store.read(id, 'medium')) return 'present';
          return (await this.generateMedium(id)) ? 'added' : 'missing';
        }),
      );
      added += results.filter((result) => result === 'added').length;
      missing += results.filter((result) => result === 'missing').length;
    }
    return { added, missing };
  }
}
