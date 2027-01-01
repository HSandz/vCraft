import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { FlowerCategory } from '../catalog/catalog.entities.js';
import { MediaService } from '../media/media.service.js';
import type { MediaView } from '../media/media.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { visitPausedNow, visitStatus } from '../village-map/visit-status.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { OWNER, mineOrThrow } from './artisan-guards.js';
import { Certificate } from './certificate.entity.js';
import { FarmChangeRequest } from './farm-change-request.entity.js';
import { missingPublicFields } from './profile-rules.js';

/**
 * Dựng các hình dạng trả về của hồ sơ nhà vườn cho chính chủ và BQL: hồ sơ đầy đủ, lịch tham quan, chứng nhận,
 * yêu cầu thay đổi. Chỉ đọc; dùng chung cho dịch vụ hồ sơ, chứng nhận và kiểm duyệt.
 */
@Injectable()
export class ArtisanViewService {
  constructor(
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Certificate) private readonly certificates: Repository<Certificate>,
    @InjectRepository(FarmChangeRequest)
    private readonly changeRequests: Repository<FarmChangeRequest>,
    @InjectRepository(FlowerCategory) private readonly categories: Repository<FlowerCategory>,
    private readonly media: MediaService,
    private readonly clock: Clock,
  ) {}

  /** Hồ sơ đầy đủ của chính chủ (404 nếu chưa mở nhà vườn). */
  async getMine(user: AuthUser) {
    return this.ownerView(user, await mineOrThrow(this.profiles, user));
  }

  async ownerView(user: AuthUser, profile: ArtisanProfile) {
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
      updatedAt: profile.updatedAt.toISOString(),
      version: profile.version,
      /** Lúc hộ nộp hồ sơ lần đầu; nộp lại không đổi mốc này. */
      submittedAt: profile.createdAt.toISOString(),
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
      paused: visitPausedNow(profile, this.clock.now()),
      pausedReason: profile.visitPausedReason,
      reopenOn: profile.visitReopenOn,
      status: visitStatus(profile, this.clock.now()),
    };
  }

  certificateView(cert: Certificate, image: MediaView | null, today: string) {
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

  changeRequestView(req: FarmChangeRequest, profile?: ArtisanProfile) {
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
}
