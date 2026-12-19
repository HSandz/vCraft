import { DATABASE_DIALECT, type DatabaseDialect } from '../../database/dialect/database-dialect.js';
import { getRetailOffers } from '../catalog/retail-offer.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { MODERATOR_ROLES, hasRole } from '../auth/admin-roles.js';
import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, IsNull } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { vnDate } from '../../common/dates.js';
import { Account } from '../auth/account.entity.js';
import { AccountEvents } from '../auth/account-events.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaFile } from '../media/media.entity.js';
import { MediaService } from '../media/media.service.js';
import type { MediaView, UploadedFile } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FlowerCategory, Product } from '../catalog/catalog.entities.js';
import { Batch, Milestone } from '../traceability/traceability.entities.js';
import { batchCapacity } from '../traceability/batch-rules.js';
import { EMPTY_FARM_METRICS, FarmMetricsService } from '../reviews/farm-metrics.service.js';
import { deriveFarmBadges } from '../reviews/review-rules.js';
import { visitStatus } from '../village-map/visit-status.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { Certificate } from './certificate.entity.js';
import { FarmChangeRequest } from './farm-change-request.entity.js';
import type { FarmChangePayload } from './farm-change-request.entity.js';
import { FarmStaff } from './farm-staff.entity.js';
import { activeFarmSql } from './farm-access.js';
import type {
  ApplyArtisanDto,
  CertificateDto,
  CreateFarmStaffDto,
  UpdateBankDto,
  UpdatePublicProfileDto,
  UpdateRegistrationDto,
} from './artisans.dto.js';
import { missingPublicFields, slugify } from './profile-rules.js';

const MAX_FARM_STAFF = 10;

export const OWNER = {
  evidence: 'artisan-evidence',
  avatar: 'artisan-avatar',
  garden: 'artisan-garden',
  certificate: 'certificate',
} as const;

@Injectable()
export class ArtisansService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Certificate) private readonly certificates: Repository<Certificate>,
    @InjectRepository(FarmChangeRequest)
    private readonly changeRequests: Repository<FarmChangeRequest>,
    @InjectRepository(FarmStaff) private readonly staffRepo: Repository<FarmStaff>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(Product) private readonly products: Repository<Product>,
    @InjectRepository(Batch) private readonly batches: Repository<Batch>,
    @InjectRepository(Milestone) private readonly milestones: Repository<Milestone>,
    @InjectRepository(MediaFile) private readonly files: Repository<MediaFile>,
    private readonly events: AccountEvents,
    private readonly factor: TwoFactorService,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly farmMetrics: FarmMetricsService,
    private readonly clock: Clock,
    @Inject(DATABASE_DIALECT) private readonly dialect: DatabaseDialect,
  ) {
    this.registerMediaPolicies();
  }

  // ---------- chính sách ảnh (QT-ANH-07) ----------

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

  // ---------- điều kiện công khai (QT-HS-01) ----------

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

  private async requireCategory(id: string): Promise<FlowerCategory> {
    const category = await this.categories.findOneBy({ id });
    if (!category) throw invalid({ mainCategoryId: ['Loại hoa không tồn tại.'] });
    return category;
  }

  // ---------- đăng ký ----------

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

  // ---------- nhà vườn xem và sửa hồ sơ của mình ----------

  private async mineOrThrow(user: AuthUser): Promise<ArtisanProfile> {
    const profile = await this.profiles.findOneBy({ accountId: user.id });
    if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
    return profile;
  }

  async getMine(user: AuthUser) {
    const profile = await this.mineOrThrow(user);
    return this.ownerView(user, profile);
  }

  private async ownerView(user: AuthUser, profile: ArtisanProfile) {
    const ids = [profile.id];
    const [evidence, avatar, garden, certs, category, changes] = await Promise.all([
      this.media.forOwners(OWNER.evidence, ids),
      this.media.forOwners(OWNER.avatar, ids),
      this.media.forOwners(OWNER.garden, ids),
      this.certificates.find({ where: { artisanId: profile.id }, order: { issuedOn: 'DESC' } }),
      this.categories.findOneBy({ id: profile.mainCategoryId }),
      this.changeRequests.find({
        where: { artisanId: profile.id },
        order: { createdAt: 'DESC' },
        take: 5,
      }),
    ]);
    const certImages = await this.media.forOwners(
      OWNER.certificate,
      certs.map((c) => c.id),
    );
    const missing = missingPublicFields({
      profile,
      hasAvatar: (avatar.get(profile.id) ?? []).length > 0,
      gardenPhotos: (garden.get(profile.id) ?? []).length,
    });
    const today = vnDate(this.clock.now());
    const pendingChange = changes.find((c) => c.status === 'pending') ?? null;
    return {
      id: profile.id,
      slug: profile.slug,
      status: profile.status,
      /** Trùng `status`; giữ tên cũ cho giao diện chưa chuyển. */
      accountStatus: profile.status,
      statusReason: profile.statusReason,
      version: profile.version,
      registration: {
        ownerName: profile.ownerName,
        phone: user.phone,
        name: profile.name,
        address: profile.address,
        mainCategoryId: profile.mainCategoryId,
        note: profile.note,
      },
      bank: {
        bankCode: profile.bankCode,
        bankAccountNumber: profile.bankAccountNumber,
        bankAccountHolder: profile.bankAccountHolder,
      },
      pendingChangeRequest: pendingChange ? this.changeRequestView(pendingChange, profile) : null,
      changeRequests: changes.map((c) => this.changeRequestView(c, profile)),
      evidence: evidence.get(profile.id) ?? [],
      review: {
        reason: profile.reviewReason,
        reviewedAt: profile.reviewedAt?.toISOString() ?? null,
      },
      public: {
        story: profile.story,
        foundedYear: profile.foundedYear,
        generations: profile.generations,
        showPhone: profile.showPhone,
        avatar: (avatar.get(profile.id) ?? [])[0] ?? null,
        gardenPhotos: garden.get(profile.id) ?? [],
        certificates: certs.map((c) =>
          this.certificateView(c, certImages.get(c.id)?.[0] ?? null, today),
        ),
        lat: profile.lat,
        lng: profile.lng,
        outsideArea: profile.outsideArea,
        mainCategory: category
          ? { id: category.id, slug: category.slug, name: category.name }
          : null,
      },
      visit: this.visitView(profile),
      publicReady: profile.publicReady && profile.status === 'active',
      missingFields: missing,
    };
  }

  visitView(profile: ArtisanProfile) {
    return {
      enabled: profile.visitEnabled,
      schedule: profile.visitSchedule ?? Array.from({ length: 7 }, () => null),
      activities: profile.visitActivities ?? [],
      fee: profile.visitFee,
      notes: profile.visitNotes,
      paused: profile.visitPaused,
      pausedReason: profile.visitPausedReason,
      reopenOn: profile.visitReopenOn,
      status: visitStatus(profile, this.clock.now()),
    };
  }

  private certificateView(cert: Certificate, image: MediaView | null, today: string) {
    return {
      id: cert.id,
      name: cert.name,
      issuer: cert.issuer,
      issuedOn: cert.issuedOn,
      expiresOn: cert.expiresOn,
      // QT-HS-05: chứng nhận quá hạn mang nhãn "Đã hết hạn".
      expired: cert.expiresOn !== null && cert.expiresOn < today,
      verified: cert.verified,
      image,
    };
  }

  private changeRequestView(req: FarmChangeRequest, profile?: ArtisanProfile) {
    return {
      id: req.id,
      artisanId: req.artisanId,
      artisanName: profile?.name ?? null,
      artisanSlug: profile?.slug ?? null,
      status: req.status,
      version: req.version,
      payload: req.payloadJson,
      current: profile
        ? {
            name: profile.name,
            address: profile.address,
            lat: profile.lat,
            lng: profile.lng,
            outsideArea: profile.outsideArea,
            bankCode: profile.bankCode,
            bankAccountNumber: profile.bankAccountNumber,
            bankAccountHolder: profile.bankAccountHolder,
          }
        : null,
      reviewReason: req.reviewReason,
      createdAt: req.createdAt.toISOString(),
      reviewedAt: req.reviewedAt?.toISOString() ?? null,
    };
  }

  private async queueSensitiveChange(
    manager: EntityManager,
    profile: ArtisanProfile,
    actorId: string,
    patch: FarmChangePayload,
  ): Promise<FarmChangeRequest> {
    const repo = manager.getRepository(FarmChangeRequest);
    let pending = await repo.findOne({
      where: { artisanId: profile.id, status: 'pending' },
      order: { createdAt: 'DESC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (pending) {
      pending.payloadJson = { ...pending.payloadJson, ...patch };
      pending.version += 1;
      pending = await repo.save(pending);
    } else {
      pending = await repo.save(
        repo.create({
          artisanId: profile.id,
          submittedById: actorId,
          payloadJson: patch,
          status: 'pending',
          version: 1,
        }),
      );
      await this.history.record(manager, {
        entityType: 'farm_change_request',
        entityId: pending.id,
        from: null,
        to: 'pending',
        actorId,
      });
    }
    await this.notifications.notifyAdmins(
      manager,
      {
        type: 'artisan.change_requested',
        title: `${profile.name} đề nghị cập nhật thông tin định danh / thanh toán`,
        link: `/quan-tri/duyet-nha-vuon/${profile.id}`,
      },
      MODERATOR_ROLES,
    );
    return pending;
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
    return this.getMine(dto.phone ? { ...user, phone: dto.phone } : user);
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
    return this.getMine(user);
  }

  async updatePublic(user: AuthUser, dto: UpdatePublicProfileDto) {
    await this.requireCategory(dto.mainCategoryId);
    const queued = await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      Object.assign(profile, {
        mainCategoryId: dto.mainCategoryId,
        story: dto.story ?? null,
        foundedYear: dto.foundedYear ?? null,
        generations: dto.generations ?? null,
        showPhone: dto.showPhone,
      });
      await manager.getRepository(ArtisanProfile).save(profile);

      // FR-FARM-04: trường định danh/thanh toán trên nhà vườn Hoạt động phải chờ BQL duyệt mới cập nhật bản công khai.
      const patch: FarmChangePayload = {};
      if (dto.name !== profile.name) patch.name = dto.name;
      if (dto.address !== profile.address) patch.address = dto.address;
      if (
        dto.bankCode !== undefined ||
        dto.bankAccountNumber !== undefined ||
        dto.bankAccountHolder !== undefined
      ) {
        await this.factor.requireStepUp(user, manager);
      }
      if (dto.bankCode !== undefined && dto.bankCode !== profile.bankCode) {
        patch.bankCode = dto.bankCode;
      }
      if (
        dto.bankAccountNumber !== undefined &&
        dto.bankAccountNumber !== profile.bankAccountNumber
      ) {
        patch.bankAccountNumber = dto.bankAccountNumber;
      }
      if (
        dto.bankAccountHolder !== undefined &&
        dto.bankAccountHolder !== profile.bankAccountHolder
      ) {
        patch.bankAccountHolder = dto.bankAccountHolder;
      }
      if (Object.keys(patch).length > 0) {
        return this.queueSensitiveChange(manager, profile, user.id, patch);
      }
      return null;
    });
    const mine = await this.getMine(user);
    await this.refreshReadiness(mine.id);
    const refreshed = await this.getMine(user);
    return {
      ...refreshed,
      queuedChangeRequest: queued !== null,
    };
  }

  async updateBank(user: AuthUser, dto: UpdateBankDto) {
    const queued = await this.dataSource.transaction(async (manager) => {
      await this.factor.requireStepUp(user, manager);
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      if (
        profile.bankCode === dto.bankCode &&
        profile.bankAccountNumber === dto.bankAccountNumber &&
        profile.bankAccountHolder === dto.bankAccountHolder
      ) {
        return false;
      }
      await this.queueSensitiveChange(manager, profile, user.id, {
        bankCode: dto.bankCode,
        bankAccountNumber: dto.bankAccountNumber,
        bankAccountHolder: dto.bankAccountHolder,
      });
      return true;
    });
    const refreshed = await this.getMine(user);
    return { ...refreshed, queuedChangeRequest: queued };
  }

  async queueLocationChange(user: AuthUser, lat: number, lng: number, outsideArea: boolean) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw forbidden();
      if (profile.lat === lat && profile.lng === lng) return;
      await this.queueSensitiveChange(manager, profile, user.id, { lat, lng, outsideArea });
    });
    const refreshed = await this.getMine(user);
    return { ...refreshed, queuedChangeRequest: true };
  }

  // ---------- nhân viên nhà vườn (FR-AUTH-07) ----------

  async listStaff(user: AuthUser) {
    const profile = await this.mineOrThrow(user);
    const rows = await this.staffRepo.find({
      where: { artisanId: profile.id },
      order: { createdAt: 'DESC' },
    });
    if (rows.length === 0) return [];
    const accounts = await this.accounts.findBy({ id: In(rows.map((r) => r.accountId)) });
    return rows.map((s) => {
      const acc = accounts.find((a) => a.id === s.accountId);
      return {
        id: s.id,
        accountId: s.accountId,
        fullName: acc?.fullName ?? '',
        email: acc?.email ?? '',
        phone: acc?.phone ?? null,
        title: s.title,
        active: s.revokedAt === null && acc?.status === 'active',
        revokedAt: s.revokedAt?.toISOString() ?? null,
        createdAt: s.createdAt.toISOString(),
      };
    });
  }

  /**
   * Thêm thành viên đã có tài khoản làm nhân viên (không tạo tài khoản hộ). Một tài khoản chỉ thuộc
   * một nhà vườn: khóa tài khoản đích để hai chủ vườn không thêm cùng một người.
   */
  async addStaff(user: AuthUser, dto: CreateFarmStaffDto) {
    const created = await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw forbidden();
      const email = dto.email.trim().toLowerCase();
      const account = await manager.getRepository(Account).findOne({
        where: { email, role: 'member', status: 'active' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!account || account.anonymizedAt) {
        throw notFound('Không tìm thấy tài khoản thành viên với email này.', 'ACCOUNT_NOT_FOUND');
      }
      if (account.id === user.id) {
        throw invalid({ email: ['Bạn là chủ nhà vườn, không cần thêm chính mình.'] });
      }
      const staffRepo = manager.getRepository(FarmStaff);
      const previous = await staffRepo.findOneBy({ accountId: account.id });
      if (
        (previous && !previous.revokedAt) ||
        (await manager.getRepository(ArtisanProfile).existsBy({ accountId: account.id }))
      ) {
        throw conflict('Tài khoản này đã thuộc một nhà vườn.', 'ALREADY_FARM_MEMBER');
      }
      const activeCount = await staffRepo.countBy({ artisanId: profile.id, revokedAt: IsNull() });
      if (activeCount >= MAX_FARM_STAFF) {
        throw conflict(
          `Mỗi nhà vườn chỉ được có tối đa ${MAX_FARM_STAFF} nhân viên đang hoạt động.`,
          'STAFF_LIMIT_REACHED',
        );
      }
      // accountId là duy nhất kể cả bản ghi đã thu hồi: thêm lại thì dùng lại bản ghi cũ.
      const staff = previous
        ? Object.assign(previous, {
            artisanId: profile.id,
            title: dto.title ?? null,
            invitedById: user.id,
            revokedAt: null,
          })
        : staffRepo.create({
            accountId: account.id,
            artisanId: profile.id,
            title: dto.title ?? null,
            invitedById: user.id,
          });
      return { staff: await staffRepo.save(staff), account };
    });
    return {
      id: created.staff.id,
      accountId: created.account.id,
      fullName: created.account.fullName,
      email: created.account.email,
      phone: created.account.phone,
      title: created.staff.title,
      active: true,
      revokedAt: null,
      createdAt: created.staff.createdAt.toISOString(),
    };
  }

  /** Thu hồi quyền nhân viên; người đó vẫn là thành viên bình thường (guard nạp lại nhà vườn mỗi yêu cầu). */
  async revokeStaff(user: AuthUser, staffId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw forbidden();
      const staff = await manager.getRepository(FarmStaff).findOne({
        where: { id: staffId, artisanId: profile.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!staff) throw notFound('Không tìm thấy nhân viên.');
      if (!staff.revokedAt) {
        staff.revokedAt = this.clock.now();
        await manager.getRepository(FarmStaff).save(staff);
      }
    });
  }

  // ---------- chứng nhận ----------

  private validateCertificateDates(dto: CertificateDto, today: string): void {
    if (dto.issuedOn > today) throw invalid({ issuedOn: ['Ngày cấp không được ở tương lai.'] });
    if (dto.expiresOn && dto.expiresOn < dto.issuedOn) {
      throw invalid({ expiresOn: ['Ngày hết hạn không được trước ngày cấp.'] });
    }
  }

  async addCertificate(user: AuthUser, dto: CertificateDto) {
    const profile = await this.mineOrThrow(user);
    const today = vnDate(this.clock.now());
    this.validateCertificateDates(dto, today);
    const cert = await this.certificates.save(
      this.certificates.create({ ...dto, expiresOn: dto.expiresOn ?? null, artisanId: profile.id }),
    );
    return this.certificateView(cert, null, today);
  }

  private async ownCertificate(user: AuthUser, id: string): Promise<Certificate> {
    const profile = await this.mineOrThrow(user);
    const cert = await this.certificates.findOneBy({ id });
    if (!cert) throw notFound('Không tìm thấy chứng nhận.');
    if (cert.artisanId !== profile.id) throw forbidden();
    return cert;
  }

  async updateCertificate(user: AuthUser, id: string, dto: CertificateDto) {
    const cert = await this.ownCertificate(user, id);
    const today = vnDate(this.clock.now());
    this.validateCertificateDates(dto, today);
    Object.assign(cert, { ...dto, expiresOn: dto.expiresOn ?? null, verified: false });
    await this.certificates.save(cert);
    const image = (await this.media.forOwners(OWNER.certificate, [id])).get(id)?.[0] ?? null;
    return this.certificateView(cert, image, today);
  }

  async removeCertificate(user: AuthUser, id: string): Promise<void> {
    const cert = await this.ownCertificate(user, id);
    const removedIds = await this.dataSource.transaction(async (manager) => {
      const ids = await this.media.removeAll(manager, OWNER.certificate, id);
      await manager.getRepository(Certificate).delete({ id: cert.id });
      return ids;
    });
    await this.media.purgeFiles(removedIds);
  }

  // ---------- công khai ----------

  private publicQuery() {
    return this.profiles
      .createQueryBuilder('p')
      .innerJoin(Account, 'a', 'a.id = p.accountId')
      .where(activeFarmSql('p', 'a'))
      .andWhere('p.publicReady = :ready', { ready: true });
  }

  async options(q?: string): Promise<{ slug: string; name: string }[]> {
    const qb = this.publicQuery().select(['p.slug AS slug', 'p.name AS name']);
    if (q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('p.name', 'q'), {
        q: `%${escapeLike(q)}%`,
      });
    }
    return qb.orderBy('p.name', 'ASC').addOrderBy('p.id', 'ASC').limit(20).getRawMany();
  }

  async listPublic(query: { q?: string; category?: string; page: number; pageSize: number }) {
    const qb = this.publicQuery();
    if (query.q) {
      qb.andWhere(this.dialect.accentInsensitiveLike('p.name', 'q'), {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    if (query.category) {
      qb.innerJoin(FlowerCategory, 'c', 'c.id = p.mainCategoryId').andWhere('c.slug = :category', {
        category: query.category,
      });
    }
    const [rows, total] = await qb
      .orderBy('p.name', 'ASC')
      .addOrderBy('p.id', 'ASC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize)
      .getManyAndCount();
    const ids = rows.map((r) => r.id);
    const [avatars, gardens, cats, metricsMap] = await Promise.all([
      this.media.forOwners(OWNER.avatar, ids),
      this.media.forOwners(OWNER.garden, ids, gardenPreview),
      this.categories.findBy({ id: In(rows.map((r) => r.mainCategoryId)) }),
      this.farmMetrics.forArtisans(ids),
    ]);
    const now = this.clock.now();
    return {
      total,
      items: rows.map((p) => {
        const m = metricsMap.get(p.id) ?? EMPTY_FARM_METRICS;
        return {
          slug: p.slug,
          name: p.name,
          address: p.address,
          avatar: avatars.get(p.id)?.[0] ?? null,
          cover: gardens.get(p.id)?.[0] ?? avatars.get(p.id)?.[0] ?? null,
          mainCategory: cats.find((c) => c.id === p.mainCategoryId)?.name ?? null,
          generations: p.generations,
          foundedYear: p.foundedYear,
          visit: visitStatus(p, now),
          metrics: {
            averageRating: m.averageRating,
            reviewCount: m.reviewCount,
            completedOrdersCount: m.completedOrdersCount,
          },
        };
      }),
    };
  }

  async detailPublic(slug: string) {
    const profile = await this.publicQuery().andWhere('p.slug = :slug', { slug }).getOne();
    if (!profile) throw notFound('Không tìm thấy nhà vườn.', 'ARTISAN_NOT_FOUND');
    const [account, avatar, garden, certs, category, metricsMap, featuredRows, activeBatchRows] =
      await Promise.all([
        this.accounts.findOneByOrFail({ id: profile.accountId }),
        this.media.forOwners(OWNER.avatar, [profile.id]),
        this.media.forOwners(OWNER.garden, [profile.id]),
        this.certificates.find({ where: { artisanId: profile.id }, order: { issuedOn: 'DESC' } }),
        this.categories.findOneBy({ id: profile.mainCategoryId }),
        this.farmMetrics.forArtisans([profile.id]),
        this.products.find({
          where: { artisanId: profile.id, status: 'visible', featured: true },
          order: { totalSold: 'DESC', createdAt: 'DESC', id: 'ASC' },
          take: 6,
        }),
        this.batches.find({
          where: { artisanId: profile.id, status: 'published' },
          order: { publishedAt: 'DESC', createdAt: 'DESC' },
          take: 6,
        }),
      ]);
    const featuredIds = featuredRows.map((p) => p.id);
    const batchIds = activeBatchRows.map((b) => b.id);
    const batchProductIds = [...new Set(activeBatchRows.map((b) => b.productId))];
    const [
      certImages,
      productImages,
      productCats,
      batchProducts,
      batchMilestones,
      experiences,
      offers,
    ] = await Promise.all([
      this.media.forOwners(
        OWNER.certificate,
        certs.map((c) => c.id),
      ),
      this.media.forOwners('product', [...new Set([...featuredIds, ...batchProductIds])]),
      featuredRows.length
        ? this.categories.findBy({ id: In([...new Set(featuredRows.map((p) => p.categoryId))]) })
        : Promise.resolve([]),
      batchProductIds.length
        ? this.products.findBy({ id: In(batchProductIds) })
        : Promise.resolve([]),
      batchIds.length
        ? this.milestones.find({
            where: { batchId: In(batchIds) },
            order: { doneOn: 'DESC', createdAt: 'DESC', id: 'DESC' },
          })
        : Promise.resolve([]),
      this.profiles.query<
        {
          id: string;
          slug: string;
          title: string;
          type: string;
          durationMinutes: number;
          pricePerGuestVnd: string;
        }[]
      >(
        `SELECT id, slug, title, type, "durationMinutes", "pricePerGuestVnd"
           FROM tour_experiences
           WHERE "artisanId" = $1 AND status = 'active'
           ORDER BY "createdAt" DESC, id LIMIT 6`,
        [profile.id],
      ),
      getRetailOffers(this.products, featuredIds),
    ]);
    const milestoneImages = batchMilestones.length
      ? await this.media.forOwners(
          'milestone',
          batchMilestones.map((m) => m.id),
        )
      : new Map<string, MediaView[]>();
    const batchCovers = new Map<string, MediaView>();
    for (const m of batchMilestones) {
      const imgs = milestoneImages.get(m.id);
      if (imgs?.length && !batchCovers.has(m.batchId)) batchCovers.set(m.batchId, imgs[0]!);
    }
    const today = vnDate(this.clock.now());
    const metrics = metricsMap.get(profile.id) ?? EMPTY_FARM_METRICS;
    return {
      id: profile.id,
      slug: profile.slug,
      name: profile.name,
      address: profile.address,
      story: profile.story,
      foundedYear: profile.foundedYear,
      generations: profile.generations,
      phone:
        profile.showPhone && account.phone
          ? account.email.endsWith('@demo.vbloom.example')
            ? `09xx xxx ${account.phone.slice(-3)}`
            : account.phone
          : null,
      mainCategory: category ? { slug: category.slug, name: category.name } : null,
      avatar: avatar.get(profile.id)?.[0] ?? null,
      gardenPhotos: garden.get(profile.id) ?? [],
      certificates: certs.map((c) =>
        this.certificateView(c, certImages.get(c.id)?.[0] ?? null, today),
      ),
      location: { lat: profile.lat, lng: profile.lng },
      visit: this.visitView(profile),
      metrics,
      badges: deriveFarmBadges(metrics),
      featuredProducts: featuredRows.map((p) => {
        const cat = productCats.find((c) => c.id === p.categoryId);
        return {
          id: p.id,
          slug: p.slug,
          name: p.name,
          form: p.form,
          unit: p.unit,
          referencePrice: p.referencePrice,
          priceUpdatedAt: p.priceUpdatedAt.toISOString(),
          wholesaleEnabled: p.wholesaleEnabled,
          retailEnabled: p.retailEnabled,
          retailOffer: offers.find((row) => row.productId === p.id)?.offer ?? null,
          retailPrice: p.retailPrice,
          isSampleBox: p.isSampleBox,
          totalSold: p.totalSold,
          seasonMonths: p.seasonMonths ?? [],
          cover: productImages.get(p.id)?.[0] ?? null,
          artisan: {
            slug: profile.slug,
            name: profile.name,
            averageRating: metrics.averageRating,
            reviewCount: metrics.reviewCount,
          },
          category: cat ? { slug: cat.slug, name: cat.name } : null,
        };
      }),
      activeBatches: activeBatchRows.map((b) => ({
        code: b.code,
        name: b.name,
        status: b.status,
        startDate: b.startDate,
        expectedHarvestOn: b.expectedHarvestOn,
        expectedUnit: b.expectedUnit,
        ...batchCapacity(b),
        productName: batchProducts.find((p) => p.id === b.productId)?.name ?? '',
        cover: batchCovers.get(b.id) ?? productImages.get(b.productId)?.[0] ?? null,
      })),
      experiences,
    };
  }

  // ---------- BQL kiểm duyệt (ADM-01) ----------

  async listForAdmin(query: { status?: string; q?: string; page: number; pageSize: number }) {
    const qb = this.profiles
      .createQueryBuilder('p')
      .innerJoin(Account, 'a', 'a.id = p.accountId')
      .addSelect('p.status', 'farmStatus')
      .addSelect('a.email', 'accountEmail');
    if (query.status) qb.andWhere('p.status = :status', { status: query.status });
    if (query.q) {
      qb.andWhere(
        `(${this.dialect.accentInsensitiveLike('p.name', 'q')} OR ${this.dialect.accentInsensitiveLike('p.ownerName', 'q')})`,
        {
          q: `%${escapeLike(query.q)}%`,
        },
      );
    }
    // Hồ sơ chờ duyệt lâu nhất lên đầu để xử lý theo thứ tự.
    qb.orderBy('p.updatedAt', 'ASC')
      .addOrderBy('p.id', 'ASC')
      .skip((query.page - 1) * query.pageSize)
      .take(query.pageSize);
    const [rows, total] = await qb.getManyAndCount();
    const accounts = await this.accounts.findBy({ id: In(rows.map((r) => r.accountId)) });
    return {
      total,
      items: rows.map((p) => {
        const account = accounts.find((a) => a.id === p.accountId)!;
        return {
          id: p.id,
          name: p.name,
          ownerName: p.ownerName,
          email: account.email,
          status: p.status,
          statusReason: p.statusReason,
          accountStatus: account.status,
          version: p.version,
          submittedAt: p.createdAt.toISOString(),
          updatedAt: p.updatedAt.toISOString(),
          outsideArea: p.outsideArea,
        };
      }),
    };
  }

  async detailForAdmin(id: string) {
    const profile = await this.profiles.findOneBy({ id });
    if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
    const account = await this.accounts.findOneByOrFail({ id: profile.accountId });
    const view = await this.ownerView(
      {
        id: account.id,
        role: account.role,
        status: account.status,
        email: account.email,
        emailVerifiedAt: account.emailVerifiedAt,
        fullName: account.fullName,
        phone: account.phone,
        organization: account.organization,
        statusReason: account.statusReason,
        farm: null,
        sessionId: '',
      },
      profile,
    );
    return {
      ...view,
      email: account.email,
      accountId: account.id,
      history: (await this.history.list(this.dataSource.manager, 'artisan', profile.id)).map(
        (h) => ({
          from: h.fromStatus,
          to: h.toStatus,
          reason: h.reason,
          at: h.createdAt.toISOString(),
        }),
      ),
    };
  }

  /**
   * Duyệt hoặc từ chối trong một giao dịch, dưới khóa dòng hồ sơ (KT-07, QT-HS-04).
   * Quyết định chỉ có hiệu lực khi hồ sơ vẫn Chờ duyệt và còn đúng phiên bản BQL đã xem.
   */
  async decide(
    id: string,
    adminId: string,
    version: number,
    decision: { approve: true } | { reason: string },
  ) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      if (profile.status !== 'pending') {
        throw conflict(
          'Hồ sơ này đã được xử lý hoặc không còn ở trạng thái Chờ duyệt.',
          'ALREADY_DECIDED',
          { status: profile.status, version: profile.version },
        );
      }
      if (profile.version !== version) {
        throw conflict(
          'Hộ vừa cập nhật hồ sơ. Vui lòng xem lại bản mới nhất trước khi quyết định.',
          'PROFILE_CHANGED',
          { status: profile.status, version: profile.version },
        );
      }
      const approve = 'approve' in decision;
      profile.status = approve ? 'active' : 'rejected';
      profile.statusReason = approve ? null : decision.reason;
      profile.reviewedBy = adminId;
      profile.reviewedAt = this.clock.now();
      profile.reviewReason = approve ? null : decision.reason;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'pending',
        to: profile.status,
        actorId: adminId,
        reason: approve ? null : decision.reason,
      });
      await this.notifications.notify(manager, [profile.accountId], {
        type: approve ? 'artisan.approved' : 'artisan.rejected',
        title: approve ? 'Hồ sơ nhà vườn đã được duyệt' : 'Hồ sơ nhà vườn chưa được duyệt',
        body: approve ? 'Hãy hoàn thiện hồ sơ công khai để lên bản đồ.' : decision.reason,
        link: '/quan-ly/ho-so',
      });
    });
    return this.detailForAdmin(id);
  }

  /**
   * BQL tạm ngưng nhà vườn: chỉ đổi trạng thái nhà vườn, chủ vẫn đăng nhập và mua hàng. Phát sự kiện để
   * module báo giá cho hết hiệu lực các chào giá đang nộp.
   */
  async suspendFarm(id: string, adminId: string, reason: string) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      if (profile.status !== 'active') {
        throw conflict('Chỉ tạm ngưng được nhà vườn đang Hoạt động.', 'CONFLICT', {
          status: profile.status,
        });
      }
      profile.status = 'suspended';
      profile.statusReason = reason;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'active',
        to: 'suspended',
        actorId: adminId,
        reason,
      });
      await this.events.emitFarmSuspended(manager, profile, reason);
      await this.notifications.notify(manager, [profile.accountId], {
        type: 'artisan.suspended',
        title: 'Nhà vườn của bạn bị tạm ngưng',
        body: reason,
        link: '/quan-ly/ho-so',
      });
    });
    return this.detailForAdmin(id);
  }

  async unsuspendFarm(id: string, adminId: string) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
      if (profile.status !== 'suspended') {
        throw conflict('Nhà vườn không ở trạng thái tạm ngưng.', 'CONFLICT', {
          status: profile.status,
        });
      }
      profile.status = 'active';
      profile.statusReason = null;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'suspended',
        to: 'active',
        actorId: adminId,
      });
      await this.notifications.notify(manager, [profile.accountId], {
        type: 'artisan.unsuspended',
        title: 'Nhà vườn của bạn đã được mở lại',
        link: '/quan-ly/ho-so',
      });
    });
    return this.detailForAdmin(id);
  }

  async verifyCertificate(id: string, verified: boolean) {
    const cert = await this.certificates.findOneBy({ id });
    if (!cert) throw notFound('Không tìm thấy chứng nhận.');
    cert.verified = verified;
    await this.certificates.save(cert);
    return { id: cert.id, verified };
  }

  async listChangeRequests(query: { status: 'pending' | 'approved' | 'rejected'; page: number }) {
    const [rows, total] = await this.changeRequests.findAndCount({
      where: { status: query.status },
      order: { createdAt: query.status === 'pending' ? 'ASC' : 'DESC', id: 'ASC' },
      skip: (query.page - 1) * 20,
      take: 20,
    });
    const profiles = rows.length
      ? await this.profiles.findBy({ id: In([...new Set(rows.map((r) => r.artisanId))]) })
      : [];
    return {
      total,
      items: rows.map((r) =>
        this.changeRequestView(
          r,
          profiles.find((p) => p.id === r.artisanId),
        ),
      ),
    };
  }

  async decideChangeRequest(
    id: string,
    adminId: string,
    version: number,
    decision: { approve: true } | { reason: string },
  ) {
    const artisanId = await this.dataSource.transaction(async (manager) => {
      const req = await manager
        .getRepository(FarmChangeRequest)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!req) throw notFound('Không tìm thấy yêu cầu thay đổi.');
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneOrFail({ where: { id: req.artisanId }, lock: { mode: 'pessimistic_write' } });
      if (req.status !== 'pending') {
        throw conflict(
          'Yêu cầu thay đổi này đã được xử lý.',
          'ALREADY_DECIDED',
          this.changeRequestView(req, profile),
        );
      }
      if (req.version !== version) {
        throw conflict(
          'Nhà vườn vừa cập nhật yêu cầu thay đổi. Vui lòng xem lại bản mới nhất.',
          'CHANGE_REQUEST_CHANGED',
          this.changeRequestView(req, profile),
        );
      }
      const approve = 'approve' in decision;
      const now = this.clock.now();
      req.status = approve ? 'approved' : 'rejected';
      req.reviewedById = adminId;
      req.reviewedAt = now;
      req.reviewReason = approve ? null : decision.reason;
      req.version += 1;
      await manager.getRepository(FarmChangeRequest).save(req);

      if (approve) {
        const p = req.payloadJson;
        if (p.name !== undefined) profile.name = p.name;
        if (p.address !== undefined) profile.address = p.address;
        if (p.lat !== undefined) profile.lat = p.lat;
        if (p.lng !== undefined) profile.lng = p.lng;
        if (p.outsideArea !== undefined) profile.outsideArea = p.outsideArea;
        if (p.bankCode !== undefined) profile.bankCode = p.bankCode;
        if (p.bankAccountNumber !== undefined) profile.bankAccountNumber = p.bankAccountNumber;
        if (p.bankAccountHolder !== undefined) profile.bankAccountHolder = p.bankAccountHolder;
        profile.version += 1;
        await manager.getRepository(ArtisanProfile).save(profile);
      }

      await this.history.record(manager, {
        entityType: 'farm_change_request',
        entityId: req.id,
        from: 'pending',
        to: req.status,
        actorId: adminId,
        reason: approve ? null : decision.reason,
      });
      await this.notifications.notify(manager, [profile.accountId], {
        type: approve ? 'artisan.change_approved' : 'artisan.change_rejected',
        title: approve
          ? 'Yêu cầu cập nhật thông tin nhà vườn đã được duyệt'
          : 'Yêu cầu cập nhật thông tin nhà vườn chưa được duyệt',
        body: approve ? 'Thông tin mới đã được áp dụng lên hồ sơ.' : decision.reason,
        link: '/quan-ly/ho-so',
      });
      return profile.id;
    });
    await this.refreshReadiness(artisanId);
    const updated = await this.changeRequests.findOneByOrFail({ id });
    const profile = await this.profiles.findOneByOrFail({ id: artisanId });
    return this.changeRequestView(updated, profile);
  }

  /** Tên và định danh công khai của các nhà vườn, dùng ghép vào danh sách ở module khác. */
  async publicCards(ids: string[]) {
    if (ids.length === 0)
      return new Map<string, { slug: string; name: string; avatar: MediaView | null }>();
    const rows = await this.profiles.findBy({ id: In(ids) });
    const avatars = await this.media.forOwners(OWNER.avatar, ids);
    return new Map(
      rows.map((p) => [
        p.id,
        { slug: p.slug, name: p.name, avatar: avatars.get(p.id)?.[0] ?? null },
      ]),
    );
  }
}

const gardenPreviewSubjects = new Map([
  ['Hồng Sớm Cô Liên', 'Lán bó hoa'],
  ['Vườn ly Cô Thu', 'Lán bó hoa'],
  ['Thược dược Chú Bảy', 'Chi tiết'],
  ['Cúc họa mi Tây Tựu Xanh', 'Chi tiết'],
  ['Lay ơn Gia Bảo', 'Lán bó hoa'],
]);

// Xen ảnh lán bó hoa và cận cảnh của chính vườn trong các nhóm có bố cục ruộng tương tự.
function gardenPreview<T extends { alt: string; uploaderId: string | null }>(photos: T[]) {
  const cover = photos[0];
  if (!cover || cover.uploaderId !== null || !cover.alt.startsWith('Toàn cảnh ')) return photos;
  const farm = cover.alt.slice('Toàn cảnh '.length);
  const preferred = gardenPreviewSubjects.get(farm);
  const preview =
    preferred &&
    photos.find(
      (p) =>
        p.uploaderId === null &&
        p.alt.startsWith(preferred + ' ') &&
        p.alt.endsWith(' tại ' + farm),
    );
  return preview ? [preview] : photos;
}
