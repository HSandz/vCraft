import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In } from 'typeorm';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { escapeLike } from '../../common/dto.js';
import { HistoryService } from '../../common/history.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { vnDate } from '../../common/dates.js';
import { Account } from '../auth/account.entity.js';
import { AuthService } from '../auth/auth.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaFile } from '../media/media.entity.js';
import { MediaService } from '../media/media.service.js';
import type { MediaView, UploadedFile } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { FlowerCategory } from '../catalog/catalog.entities.js';
import { visitStatus } from '../village-map/visit-status.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { Certificate } from './certificate.entity.js';
import type {
  CertificateDto,
  RegisterArtisanDto,
  UpdatePublicProfileDto,
  UpdateRegistrationDto,
} from './artisans.dto.js';
import { missingPublicFields, slugify } from './profile-rules.js';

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
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    @InjectRepository(MediaFile) private readonly files: Repository<MediaFile>,
    private readonly auth: AuthService,
    private readonly media: MediaService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly clock: Clock,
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
    if (!profile || user.role !== 'artisan' || profile.accountId !== user.id) throw forbidden();
    return profile;
  }

  private registerMediaPolicies(): void {
    const activeOwner = async (user: AuthUser, ownerId: string) => {
      if (user.status !== 'active') throw forbidden(undefined, 'ACCOUNT_NOT_ACTIVE');
      await this.ownedProfile(user, ownerId, false);
    };
    this.media.register({
      type: OWNER.evidence,
      maxImages: 5,
      visibility: 'private',
      assertManage: async (user, ownerId) => {
        if (!['pending', 'rejected'].includes(user.status)) throw forbidden();
        await this.ownedProfile(user, ownerId, false);
      },
      lock: async (manager, user, ownerId) => {
        const profile = await manager.getRepository(ArtisanProfile).findOne({
          where: { id: ownerId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!profile || user.role !== 'artisan' || profile.accountId !== user.id) {
          throw forbidden();
        }
        const account = await manager.getRepository(Account).findOneBy({ id: user.id });
        if (!account || !['pending', 'rejected'].includes(account.status)) {
          throw forbidden();
        }
        profile.version += 1;
        await manager.getRepository(ArtisanProfile).save(profile);
      },
      assertView: async (user, ownerId) => {
        if (!user) throw forbidden();
        if (user.role === 'admin') return;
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
        if (user.status !== 'active' || user.role !== 'artisan') throw forbidden();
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

  async register(dto: RegisterArtisanDto, files: UploadedFile[]) {
    if (files.length < 1 || files.length > 5) {
      throw invalid({ files: ['Vui lòng tải lên từ 1 đến 5 ảnh minh chứng.'] });
    }
    await this.requireCategory(dto.mainCategoryId);
    // Xử lý ảnh trước khi ghi CSDL: một ảnh lỗi thì không tạo tài khoản nào (SRS 7.2, Ngoại lệ).
    const { ok, failed } = await this.media.prepare(files);
    if (failed.length > 0) {
      throw invalid(
        { files: failed.map((f) => `${f.name}: ${f.reason}`) },
        'Có ảnh minh chứng không hợp lệ.',
        { failed },
      );
    }
    const { account, profile } = await this.dataSource.transaction(async (manager) => {
      const account = await this.auth.createAccount(manager, {
        email: dto.email,
        password: dto.password,
        role: 'artisan',
        status: 'pending',
        fullName: dto.ownerName,
        phone: dto.phone,
      });
      const profile = await manager.getRepository(ArtisanProfile).save(
        manager.getRepository(ArtisanProfile).create({
          accountId: account.id,
          slug: await this.uniqueSlug(manager, dto.name),
          ownerName: dto.ownerName,
          name: dto.name,
          address: dto.address,
          mainCategoryId: dto.mainCategoryId,
          note: dto.note ?? null,
        }),
      );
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
      await this.notifications.notifyAdmins(manager, {
        type: 'artisan.submitted',
        title: `Hồ sơ nhà vườn mới: ${dto.name}`,
        link: `/quan-tri/duyet-nha-vuon/${profile.id}`,
      });
      return { account, profile };
    });
    return { accountId: account.id, profileId: profile.id };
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
    const [evidence, avatar, garden, certs, category] = await Promise.all([
      this.media.forOwners(OWNER.evidence, ids),
      this.media.forOwners(OWNER.avatar, ids),
      this.media.forOwners(OWNER.garden, ids),
      this.certificates.find({ where: { artisanId: profile.id }, order: { issuedOn: 'DESC' } }),
      this.categories.findOneBy({ id: profile.mainCategoryId }),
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
    return {
      id: profile.id,
      slug: profile.slug,
      accountStatus: user.status,
      statusReason: user.statusReason,
      version: profile.version,
      registration: {
        ownerName: profile.ownerName,
        phone: user.phone,
        name: profile.name,
        address: profile.address,
        mainCategoryId: profile.mainCategoryId,
        note: profile.note,
      },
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
      publicReady: profile.publicReady && user.status === 'active',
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

  async updateRegistration(user: AuthUser, dto: UpdateRegistrationDto) {
    await this.requireCategory(dto.mainCategoryId);
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneOrFail({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      Object.assign(profile, {
        ownerName: dto.ownerName,
        name: dto.name,
        address: dto.address,
        mainCategoryId: dto.mainCategoryId,
        note: dto.note ?? null,
        version: profile.version + 1,
      });
      await manager.getRepository(ArtisanProfile).save(profile);
      await manager
        .getRepository(Account)
        .update({ id: user.id }, { phone: dto.phone, fullName: dto.ownerName });
    });
    const fresh = await this.accounts.findOneByOrFail({ id: user.id });
    return this.getMine({ ...user, phone: fresh.phone, fullName: fresh.fullName });
  }

  /** Bị từ chối → Chờ duyệt (QT-HS: hộ sửa và nộp lại). */
  async resubmit(user: AuthUser) {
    await this.dataSource.transaction(async (manager) => {
      const profile = await manager
        .getRepository(ArtisanProfile)
        .findOneOrFail({ where: { accountId: user.id }, lock: { mode: 'pessimistic_write' } });
      const account = await manager
        .getRepository(Account)
        .findOneOrFail({ where: { id: user.id }, lock: { mode: 'pessimistic_write' } });
      if (account.status !== 'rejected') {
        throw conflict('Hồ sơ không ở trạng thái bị từ chối nên không nộp lại được.');
      }
      account.status = 'pending';
      account.statusReason = null;
      await manager.getRepository(Account).save(account);
      profile.version += 1;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'rejected',
        to: 'pending',
        actorId: user.id,
      });
      await this.notifications.notifyAdmins(manager, {
        type: 'artisan.resubmitted',
        title: `Hồ sơ nộp lại: ${profile.name}`,
        link: `/quan-tri/duyet-nha-vuon/${profile.id}`,
      });
    });
    const account = await this.accounts.findOneByOrFail({ id: user.id });
    return this.getMine({ ...user, status: account.status, statusReason: account.statusReason });
  }

  async updatePublic(user: AuthUser, dto: UpdatePublicProfileDto) {
    await this.requireCategory(dto.mainCategoryId);
    const profile = await this.mineOrThrow(user);
    Object.assign(profile, {
      name: dto.name,
      address: dto.address,
      mainCategoryId: dto.mainCategoryId,
      story: dto.story ?? null,
      foundedYear: dto.foundedYear ?? null,
      generations: dto.generations ?? null,
      showPhone: dto.showPhone,
    });
    await this.profiles.save(profile);
    await this.refreshReadiness(profile.id);
    return this.getMine(user);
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
      .where("a.status = 'active'")
      .andWhere('p.publicReady = :ready', { ready: true });
  }

  async listPublic(query: { q?: string; category?: string; page: number; pageSize: number }) {
    const qb = this.publicQuery();
    if (query.q) {
      qb.andWhere("LOWER(p.name) LIKE :q ESCAPE '\\'", {
        q: `%${escapeLike(query.q.toLowerCase())}%`,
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
    const [avatars, gardens, cats] = await Promise.all([
      this.media.forOwners(OWNER.avatar, ids),
      this.media.forOwners(OWNER.garden, ids),
      this.categories.findBy({ id: In(rows.map((r) => r.mainCategoryId)) }),
    ]);
    const now = this.clock.now();
    return {
      total,
      items: rows.map((p) => ({
        slug: p.slug,
        name: p.name,
        address: p.address,
        avatar: avatars.get(p.id)?.[0] ?? null,
        cover: gardens.get(p.id)?.[0] ?? avatars.get(p.id)?.[0] ?? null,
        mainCategory: cats.find((c) => c.id === p.mainCategoryId)?.name ?? null,
        generations: p.generations,
        foundedYear: p.foundedYear,
        visit: visitStatus(p, now),
      })),
    };
  }

  async detailPublic(slug: string) {
    const profile = await this.publicQuery().andWhere('p.slug = :slug', { slug }).getOne();
    if (!profile) throw notFound('Không tìm thấy nhà vườn.', 'ARTISAN_NOT_FOUND');
    const [account, avatar, garden, certs, category] = await Promise.all([
      this.accounts.findOneByOrFail({ id: profile.accountId }),
      this.media.forOwners(OWNER.avatar, [profile.id]),
      this.media.forOwners(OWNER.garden, [profile.id]),
      this.certificates.find({ where: { artisanId: profile.id }, order: { issuedOn: 'DESC' } }),
      this.categories.findOneBy({ id: profile.mainCategoryId }),
    ]);
    const certImages = await this.media.forOwners(
      OWNER.certificate,
      certs.map((c) => c.id),
    );
    const today = vnDate(this.clock.now());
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
    };
  }

  // ---------- BQL kiểm duyệt (ADM-01) ----------

  async listForAdmin(query: { status?: string; q?: string; page: number; pageSize: number }) {
    const qb = this.profiles
      .createQueryBuilder('p')
      .innerJoin(Account, 'a', 'a.id = p.accountId')
      .addSelect('a.status', 'accountStatus')
      .addSelect('a.email', 'accountEmail');
    if (query.status) qb.andWhere('a.status = :status', { status: query.status });
    if (query.q) {
      qb.andWhere("(LOWER(p.name) LIKE :q ESCAPE '\\' OR LOWER(p.ownerName) LIKE :q ESCAPE '\\')", {
        q: `%${escapeLike(query.q.toLowerCase())}%`,
      });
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
          status: account.status,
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
        fullName: account.fullName,
        phone: account.phone,
        organization: account.organization,
        statusReason: account.statusReason,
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
      const account = await manager
        .getRepository(Account)
        .findOneOrFail({ where: { id: profile.accountId }, lock: { mode: 'pessimistic_write' } });
      if (account.status !== 'pending') {
        throw conflict(
          'Hồ sơ này đã được xử lý hoặc không còn ở trạng thái Chờ duyệt.',
          'ALREADY_DECIDED',
          { status: account.status, version: profile.version },
        );
      }
      if (profile.version !== version) {
        throw conflict(
          'Hộ vừa cập nhật hồ sơ. Vui lòng xem lại bản mới nhất trước khi quyết định.',
          'PROFILE_CHANGED',
          { status: account.status, version: profile.version },
        );
      }
      const approve = 'approve' in decision;
      account.status = approve ? 'active' : 'rejected';
      account.statusReason = approve ? null : decision.reason;
      await manager.getRepository(Account).save(account);
      profile.reviewedBy = adminId;
      profile.reviewedAt = this.clock.now();
      profile.reviewReason = approve ? null : decision.reason;
      await manager.getRepository(ArtisanProfile).save(profile);
      await this.history.record(manager, {
        entityType: 'artisan',
        entityId: profile.id,
        from: 'pending',
        to: account.status,
        actorId: adminId,
        reason: approve ? null : decision.reason,
      });
      await this.notifications.notify(manager, [account.id], {
        type: approve ? 'artisan.approved' : 'artisan.rejected',
        title: approve ? 'Hồ sơ nhà vườn đã được duyệt' : 'Hồ sơ nhà vườn chưa được duyệt',
        body: approve ? 'Hãy hoàn thiện hồ sơ công khai để lên bản đồ.' : decision.reason,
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
