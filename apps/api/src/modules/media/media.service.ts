import { createHash, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { invalid, notFound } from '../../common/http.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ImageProcessor, ImageRejected } from './image-processor.js';
import type { ProcessedImage } from './image-processor.js';
import type { ImageVariant } from './image-store.js';
import { IMAGE_VARIANTS, ImageStore } from './image-store.js';
import { MediaFile } from './media.entity.js';
import type { MediaVisibility } from './media.entity.js';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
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
  beforeRemove?(ownerId: string, remainingAfter: number): Promise<void>;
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

@Injectable()
export class MediaService {
  private readonly policies = new Map<string, MediaOwnerPolicy>();
  private readonly digests = new Map<string, string>();

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(MediaFile) private readonly files: Repository<MediaFile>,
    private readonly processor: ImageProcessor,
    private readonly store: ImageStore,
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
    await Promise.all(ids.map((id) => this.store.remove(id)));
  }

  /** Xử lý ảnh trước khi ghi bất cứ thứ gì, để đăng ký không tạo tài khoản khi có ảnh lỗi (NT-ADM-01-1). */
  async prepare(
    files: UploadedFile[],
  ): Promise<{ ok: { file: UploadedFile; image: ProcessedImage }[]; failed: FailedUpload[] }> {
    const results = await Promise.all(
      files.map(async (file) => {
        try {
          return { file, image: await this.processor.process(file.buffer) };
        } catch (error) {
          const reason =
            error instanceof ImageRejected ? error.message : 'Không xử lý được tệp ảnh này.';
          return { file, failed: { name: file.originalname, reason } };
        }
      }),
    );
    return {
      ok: results.flatMap((r) =>
        'image' in r && r.image ? [{ file: r.file, image: r.image }] : [],
      ),
      failed: results.flatMap((r) => ('failed' in r && r.failed ? [r.failed] : [])),
    };
  }

  /** Lưu các ảnh đã chuẩn bị cho một đối tượng. Nhận người gọi truyền giao dịch để ghi cùng nhau. */
  async attach(
    manager: EntityManager,
    owner: { type: string; id: string },
    prepared: { file: UploadedFile; image: ProcessedImage }[],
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
    for (const { image } of prepared) {
      const id = randomUUID();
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
      await this.files.find({ where: { ownerType, ownerId }, order: { position: 'ASC' } })
    ).map(toMediaView);
  }

  async updateAlt(user: AuthUser, id: string, alt: string): Promise<MediaView> {
    const file = await this.files.findOneBy({ id });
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
    const file = await this.files.findOneBy({ id });
    if (!file) throw notFound('Không tìm thấy ảnh.');
    const policy = this.policy(file.ownerType);
    await policy.assertManage(user, file.ownerId);
    await this.dataSource.transaction(async (manager) => {
      await policy.lock?.(manager, user, file.ownerId);
      const repo = manager.getRepository(MediaFile);
      if (!(await repo.existsBy({ id }))) throw notFound('Không tìm thấy ảnh.');
      const count = await repo.countBy({ ownerType: file.ownerType, ownerId: file.ownerId });
      await policy.beforeRemove?.(file.ownerId, count - 1);
      await repo.delete({ id });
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
    return ids;
  }

  async forOwners(ownerType: string, ownerIds: string[]): Promise<Map<string, MediaView[]>> {
    const result = new Map<string, MediaView[]>(ownerIds.map((id) => [id, []]));
    if (ownerIds.length === 0) return result;
    const rows = await this.files.find({
      where: { ownerType, ownerId: In(ownerIds) },
      order: { position: 'ASC', createdAt: 'ASC' },
    });
    for (const row of rows) result.get(row.ownerId)?.push(toMediaView(row));
    return result;
  }

  async countFor(ownerType: string, ownerId: string): Promise<number> {
    return this.files.countBy({ ownerType, ownerId });
  }

  /** Mở ảnh để phục vụ: công khai thì ai cũng xem; riêng tư (minh chứng) phải qua chính sách (NT-ART-01-5). */
  async resolveForRead(id: string, user: AuthUser | undefined): Promise<MediaFile> {
    const file = await this.files.findOneBy({ id });
    if (!file) throw notFound('Không tìm thấy ảnh.');
    if (file.visibility === 'private') {
      const policy = this.policy(file.ownerType);
      if (!user || !policy.assertView) throw notFound('Không tìm thấy ảnh.');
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
    const files = await this.files.find({ select: { id: true } });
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
