import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { IsNull } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid } from '../../common/http.js';
import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { Account } from '../auth/account.entity.js';
import { MODERATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { FlowerCategory } from '../catalog/catalog.entities.js';
import { MediaFile } from '../media/media.entity.js';
import { MediaService } from '../media/media.service.js';
import type { UploadedFile } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { OWNER } from './artisan-guards.js';
import { ArtisanViewService } from './artisan-views.service.js';
import { Certificate } from './certificate.entity.js';
import { FarmStaff } from './farm-staff.entity.js';
import type { ApplyArtisanDto, UpdateRegistrationDto } from './artisans.dto.js';
import { missingPublicFields, slugify } from './profile-rules.js';

/**
 * Mở nhà vườn và hồ sơ đăng ký (plans/003): nộp hồ sơ kèm ảnh minh chứng, sửa phần đăng ký khi còn Chờ duyệt hoặc
 * bị từ chối, nộp lại; cùng chính sách ảnh của hồ sơ (QT-ANH-07) và điều kiện hồ sơ công khai (QT-HS-01).
 */
@Injectable()
export class ArtisanRegistrationService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Certificate) private readonly certificates: Repository<Certificate>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(MediaFile) private readonly files: Repository<MediaFile>,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly views: ArtisanViewService,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {
    this.registerMediaPolicies();
  }

  private async ownedProfile(
    user: AuthUser,
    ownerId: string,
    mine: boolean,
  ): Promise<ArtisanProfile> {
    const profile = await this.profiles.findOneBy(mine ? { accountId: user.id } : { id: ownerId });
    if (
      !profile ||
      user.role !== 'member' ||
      !user.farm?.isOwner ||
      profile.accountId !== user.id
    ) {
      throw forbidden();
    }
    return profile;
  }

  private registerMediaPolicies(): void {
    const activeOwner = async (user: AuthUser, ownerId: string) => {
      if (user.farm?.status !== 'active') throw forbidden(undefined, 'FARM_NOT_ACTIVE');
      await this.ownedProfile(user, ownerId, false);
    };
    this.media.register({
      type: OWNER.evidence,
      maxImages: 5,
      visibility: 'private',
      assertManage: async (user, ownerId) => {
        if (!['pending', 'rejected'].includes(user.farm?.status ?? '')) throw forbidden();
        await this.ownedProfile(user, ownerId, false);
      },
      lock: async (manager, user, ownerId) => {
        const profile = await manager.getRepository(ArtisanProfile).findOne({
          where: { id: ownerId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!profile || user.role !== 'member' || profile.accountId !== user.id) {
          throw forbidden();
        }
        if (!['pending', 'rejected'].includes(profile.status)) throw forbidden();
        profile.version += 1;
        await manager.getRepository(ArtisanProfile).save(profile);
      },
      assertView: async (user, ownerId) => {
        if (!user) throw forbidden();
        if (hasRole(user.role, MODERATOR_ROLES)) return;
        await this.ownedProfile(user, ownerId, false);
      },
      beforeRemove: async (_ownerId, remaining) => {
        if (remaining < 1) {
          throw invalid({ files: ['Cần giữ ít nhất 1 ảnh minh chứng.'] });
        }
      },
    });
    this.media.register({
      type: OWNER.avatar,
      maxImages: 1,
      visibility: 'public',
      replace: true,
      assertManage: activeOwner,
      afterChange: async (ownerId) => {
        await this.refreshReadiness(ownerId);
      },
    });
    this.media.register({
      type: OWNER.garden,
      maxImages: 10,
      visibility: 'public',
      assertManage: activeOwner,
      afterChange: async (ownerId) => {
        await this.refreshReadiness(ownerId);
      },
    });
    this.media.register({
      type: OWNER.certificate,
      maxImages: 1,
      visibility: 'public',
      replace: true,
      assertManage: async (user, ownerId) => {
        if (user.role !== 'member' || !user.farm?.isOwner || user.farm.status !== 'active') {
          throw forbidden();
        }
        const cert = await this.certificates.findOneBy({ id: ownerId });
        const profile = await this.profiles.findOneBy({ accountId: user.id });
        if (!cert || !profile || cert.artisanId !== profile.id) throw forbidden();
      },
    });
  }

  async refreshReadiness(profileId: string): Promise<string[]> {
    const profile = await this.profiles.findOneByOrFail({ id: profileId });
    const [avatars, gardens] = await Promise.all([
      this.files.countBy({ ownerType: OWNER.avatar, ownerId: profileId }),
      this.files.countBy({ ownerType: OWNER.garden, ownerId: profileId }),
    ]);
    const missing = missingPublicFields({ profile, hasAvatar: avatars > 0, gardenPhotos: gardens });
    if (profile.publicReady !== (missing.length === 0)) {
      await this.profiles.update({ id: profileId }, { publicReady: missing.length === 0 });
    }
    return missing;
  }

  private async uniqueSlug(manager: EntityManager, name: string): Promise<string> {
    const base = slugify(name) || 'nha-vuon';
    const repo = manager.getRepository(ArtisanProfile);
    for (let n = 1; n < 50; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (!(await repo.existsBy({ slug }))) return slug;
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  async requireCategory(id: string): Promise<FlowerCategory> {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw invalid({ mainCategoryId: ['Loại hoa không tồn tại.'] });
    return category;
  }

  /**
   * Thành viên mở nhà vườn (plans/003): cần email đã xác minh, chưa là chủ/nhân viên của nhà vườn nào.
   * Khóa dòng tài khoản để hai lần nộp song song không tạo hai nhà vườn.
   */
  async apply(user: AuthUser, dto: ApplyArtisanDto, files: UploadedFile[]) {
    if (user.role !== 'member') throw forbidden();
    if (files.length < 1 || files.length > 5) {
      throw invalid({ files: ['Vui lòng tải lên từ 1 đến 5 ảnh minh chứng.'] });
    }
    await this.requireCategory(dto.mainCategoryId);
    // Xử lý ảnh trước khi ghi CSDL: một ảnh lỗi thì không tạo hồ sơ nào (SRS 7.2, Ngoại lệ).
    const { ok, failed } = await this.media.prepare(files);
    if (failed.length > 0) {
      throw invalid(
        { files: failed.map((f) => `${f.name}: ${f.reason}`) },
        'Có ảnh minh chứng không hợp lệ.',
        { failed },
      );
    }
    const profile = await this.dataSource
      .transaction(async (manager) => {
        const account = await manager.getRepository(Account).findOne({
          where: { id: user.id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!account || account.role !== 'member' || account.status !== 'active') throw forbidden();
        if (!account.emailVerifiedAt) {
          throw forbidden(
            'Hãy xác minh email trước khi nộp hồ sơ mở nhà vườn.',
            'EMAIL_NOT_VERIFIED',
          );
        }
        const exists =
          (await manager.getRepository(ArtisanProfile).existsBy({ accountId: user.id })) ||
          (await manager
            .getRepository(FarmStaff)
            .existsBy({ accountId: user.id, revokedAt: IsNull() }));
        if (exists) {
          throw conflict('Tài khoản này đã thuộc một nhà vườn.', 'FARM_EXISTS');
        }
        await manager.getRepository(Account).update({ id: account.id }, { phone: dto.phone });
        const profile = await manager.getRepository(ArtisanProfile).save(
          manager.getRepository(ArtisanProfile).create({
            accountId: account.id,
            slug: await this.uniqueSlug(manager, dto.name),
            status: 'pending',
            statusReason: null,
            ownerName: dto.ownerName,
            name: dto.name,
            address: dto.address,
            mainCategoryId: dto.mainCategoryId,
            note: dto.note ?? null,
            bankCode: dto.bankCode ?? null,
            bankAccountNumber: dto.bankAccountNumber ?? null,
            bankAccountHolder: dto.bankAccountHolder ?? null,
          }),
        );
        await this.farmMetrics.ensureRow(manager, profile.id);
        await this.media.attach(manager, { type: OWNER.evidence, id: profile.id }, ok, {
          visibility: 'private',
          uploaderId: account.id,
          alt: `Minh chứng của ${dto.name}`,
        });
        await this.history.record(manager, {
          entityType: 'artisan',
          entityId: profile.id,
          from: null,
          to: 'pending',
          actorId: account.id,
        });
        await this.notifications.notifyAdmins(
          manager,
          {
            type: 'artisan.submitted',
            title: `Hồ sơ nhà vườn mới: ${dto.name}`,
            link: `/quan-tri/duyet-nha-vuon/${profile.id}`,
          },
          MODERATOR_ROLES,
        );
        return profile;
      })
      .catch((error: unknown) => {
        if (this.dialect.isUniqueViolation(error)) {
          throw conflict('Tài khoản này đã thuộc một nhà vườn.', 'FARM_EXISTS');
        }
        throw error;
      });
    return { accountId: user.id, profileId: profile.id };
  }

  async updateRegistration(user: AuthUser, dto: UpdateRegistrationDto) {
    await this.requireCategory(dto.mainCategoryId);
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneOrFail({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      if (!['pending', 'rejected'].includes(profile.status)) {
        throw conflict('Hồ sơ đã được duyệt nên không sửa phần đăng ký được.', 'FARM_NOT_ACTIVE');
      }
      Object.assign(profile, {
        ...(dto.ownerName ? { ownerName: dto.ownerName } : {}),
        name: dto.name,
        address: dto.address,
        mainCategoryId: dto.mainCategoryId,
        note: dto.note ?? null,
        ...(dto.bankCode !== undefined ? { bankCode: dto.bankCode } : {}),
        ...(dto.bankAccountNumber !== undefined
          ? { bankAccountNumber: dto.bankAccountNumber }
          : {}),
        ...(dto.bankAccountHolder !== undefined
          ? { bankAccountHolder: dto.bankAccountHolder }
          : {}),
        version: profile.version + 1,
      });
      await manager.getRepository(ArtisanProfile).save(profile);
      if (dto.phone)
        await manager.getRepository(Account).update({ id: user.id }, { phone: dto.phone });
    });
    return this.views.getMine(dto.phone ? { ...user, phone: dto.phone } : user);
  }

  /** Bị từ chối → Chờ duyệt (QT-HS: hộ sửa và nộp lại). */
  async resubmit(user: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneOrFail({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      if (profile.status !== 'rejected') {
        throw conflict('Hồ sơ không ở trạng thái bị từ chối nên không nộp lại được.');
      }
      profile.status = 'pending';
      profile.statusReason = null;
      profile.version += 1;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'rejected',
        to: 'pending',
        actorId: user.id,
      });
      await this.notifications.notifyAdmins(
        manager,
        {
          type: 'artisan.resubmitted',
          title: `Hồ sơ nộp lại: ${profile.name}`,
          link: `/quan-tri/duyet-nha-vuon/${profile.id}`,
        },
        MODERATOR_ROLES,
      );
    });
    return this.views.getMine(user);
  }
}
