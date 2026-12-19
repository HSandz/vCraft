import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanCertificatesService } from './artisan-certificates.service.js';
import { ArtisanModerationService } from './artisan-moderation.service.js';
import { ArtisanProfileService } from './artisan-profile.service.js';
import { ArtisanPublicService } from './artisan-public.service.js';
import { ArtisanRegistrationService } from './artisan-registration.service.js';
import { ArtisanViewService } from './artisan-views.service.js';
import { FarmStaffService } from './farm-staff.service.js';

export { OWNER } from './artisan-guards.js';

/**
 * Cửa vào của nghiệp vụ nhà vườn cho controller, module khác và seed. Không chứa logic: mỗi phương thức chuyển cho
 * dịch vụ đúng nhóm use case.
 *
 * - `ArtisanRegistrationService`: mở nhà vườn, hồ sơ đăng ký, chính sách ảnh, điều kiện công khai.
 * - `ArtisanProfileService`: sửa hồ sơ công khai, ngân hàng, vị trí (đi qua yêu cầu thay đổi khi cần).
 * - `ArtisanCertificatesService`, `FarmStaffService`: chứng nhận và nhân viên của nhà vườn.
 * - `ArtisanPublicService`: danh sách, chi tiết, thẻ công khai.
 * - `ArtisanModerationService`: BQL duyệt, tạm ngưng, xác thực chứng nhận, duyệt yêu cầu thay đổi.
 * - `ArtisanViewService`: dựng hình dạng hồ sơ trả về, dùng chung.
 */
@Injectable()
export class ArtisansService {
  constructor(
    private readonly registration: ArtisanRegistrationService,
    private readonly profile: ArtisanProfileService,
    private readonly staff: FarmStaffService,
    private readonly certificates: ArtisanCertificatesService,
    private readonly pub: ArtisanPublicService,
    private readonly moderation: ArtisanModerationService,
    private readonly views: ArtisanViewService,
  ) {}

  getMine(user: AuthUser) {
    return this.views.getMine(user);
  }

  refreshReadiness(...args: Parameters<ArtisanRegistrationService['refreshReadiness']>) {
    return this.registration.refreshReadiness(...args);
  }

  apply(...args: Parameters<ArtisanRegistrationService['apply']>) {
    return this.registration.apply(...args);
  }

  updateRegistration(...args: Parameters<ArtisanRegistrationService['updateRegistration']>) {
    return this.registration.updateRegistration(...args);
  }

  resubmit(...args: Parameters<ArtisanRegistrationService['resubmit']>) {
    return this.registration.resubmit(...args);
  }

  updatePublic(...args: Parameters<ArtisanProfileService['updatePublic']>) {
    return this.profile.updatePublic(...args);
  }

  updateBank(...args: Parameters<ArtisanProfileService['updateBank']>) {
    return this.profile.updateBank(...args);
  }

  queueLocationChange(...args: Parameters<ArtisanProfileService['queueLocationChange']>) {
    return this.profile.queueLocationChange(...args);
  }

  listStaff(...args: Parameters<FarmStaffService['listStaff']>) {
    return this.staff.listStaff(...args);
  }

  addStaff(...args: Parameters<FarmStaffService['addStaff']>) {
    return this.staff.addStaff(...args);
  }

  revokeStaff(...args: Parameters<FarmStaffService['revokeStaff']>) {
    return this.staff.revokeStaff(...args);
  }

  addCertificate(...args: Parameters<ArtisanCertificatesService['addCertificate']>) {
    return this.certificates.addCertificate(...args);
  }

  updateCertificate(...args: Parameters<ArtisanCertificatesService['updateCertificate']>) {
    return this.certificates.updateCertificate(...args);
  }

  removeCertificate(...args: Parameters<ArtisanCertificatesService['removeCertificate']>) {
    return this.certificates.removeCertificate(...args);
  }

  options(...args: Parameters<ArtisanPublicService['options']>) {
    return this.pub.options(...args);
  }

  listPublic(...args: Parameters<ArtisanPublicService['listPublic']>) {
    return this.pub.listPublic(...args);
  }

  detailPublic(...args: Parameters<ArtisanPublicService['detailPublic']>) {
    return this.pub.detailPublic(...args);
  }

  publicCards(...args: Parameters<ArtisanPublicService['publicCards']>) {
    return this.pub.publicCards(...args);
  }

  listForAdmin(...args: Parameters<ArtisanModerationService['listForAdmin']>) {
    return this.moderation.listForAdmin(...args);
  }

  detailForAdmin(...args: Parameters<ArtisanModerationService['detailForAdmin']>) {
    return this.moderation.detailForAdmin(...args);
  }

  decide(...args: Parameters<ArtisanModerationService['decide']>) {
    return this.moderation.decide(...args);
  }

  suspendFarm(...args: Parameters<ArtisanModerationService['suspendFarm']>) {
    return this.moderation.suspendFarm(...args);
  }

  unsuspendFarm(...args: Parameters<ArtisanModerationService['unsuspendFarm']>) {
    return this.moderation.unsuspendFarm(...args);
  }

  verifyCertificate(...args: Parameters<ArtisanModerationService['verifyCertificate']>) {
    return this.moderation.verifyCertificate(...args);
  }

  listChangeRequests(...args: Parameters<ArtisanModerationService['listChangeRequests']>) {
    return this.moderation.listChangeRequests(...args);
  }

  decideChangeRequest(...args: Parameters<ArtisanModerationService['decideChangeRequest']>) {
    return this.moderation.decideChangeRequest(...args);
  }
}
