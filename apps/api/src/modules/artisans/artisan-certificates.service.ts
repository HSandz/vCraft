import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import type { DataSource, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { vnDate } from '../../common/dates.js';
import { forbidden, invalid, notFound } from '../../common/http.js';
import type { AuthUser } from '../auth/auth.types.js';
import { MediaService } from '../media/media.service.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { OWNER, mineOrThrow } from './artisan-guards.js';
import { ArtisanViewService } from './artisan-views.service.js';
import { Certificate } from './certificate.entity.js';
import type { CertificateDto } from './artisans.dto.js';

/** Chứng nhận của nhà vườn (VietGAP, OCOP...): thêm, sửa (hủy xác thực), xóa. BQL xác thực ở `ArtisanModerationService`. */
@Injectable()
export class ArtisanCertificatesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(Certificate) private readonly certificates: Repository<Certificate>,
    private readonly media: MediaService,
    private readonly views: ArtisanViewService,
    private readonly clock: Clock,
  ) {}

  private validateCertificateDates(dto: CertificateDto, today: string): void {
    if (dto.issuedOn > today) throw invalid({ issuedOn: ['Ngày cấp không được ở tương lai.'] });
    if (dto.expiresOn && dto.expiresOn < dto.issuedOn) {
      throw invalid({ expiresOn: ['Ngày hết hạn không được trước ngày cấp.'] });
    }
  }

  async addCertificate(user: AuthUser, dto: CertificateDto) {
    const profile = await mineOrThrow(this.profiles, user);
    const today = vnDate(this.clock.now());
    this.validateCertificateDates(dto, today);
    const cert = await this.certificates.save(
      this.certificates.create({ ...dto, expiresOn: dto.expiresOn ?? null, artisanId: profile.id }),
    );
    return this.views.certificateView(cert, null, today);
  }

  private async ownCertificate(user: AuthUser, id: string): Promise<Certificate> {
    const profile = await mineOrThrow(this.profiles, user);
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
    return this.views.certificateView(cert, image, today);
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
}
