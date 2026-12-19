import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { HistoryService } from '../../common/history.js';
import { forbidden, notFound } from '../../common/http.js';
import { MODERATOR_ROLES } from '../auth/admin-roles.js';
import type { AuthUser } from '../auth/auth.types.js';
import { TwoFactorService } from '../auth/two-factor.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { ArtisanRegistrationService } from './artisan-registration.service.js';
import { ArtisanViewService } from './artisan-views.service.js';
import { FarmChangeRequest } from './farm-change-request.entity.js';
import type { FarmChangePayload } from './farm-change-request.entity.js';
import type { UpdateBankDto, UpdatePublicProfileDto } from './artisans.dto.js';

/**
 * Nhà vườn xem và sửa hồ sơ của mình sau khi được duyệt: phần công khai (câu chuyện, ảnh, vị trí) ghi ngay; tên,
 * địa chỉ, vị trí và tài khoản ngân hàng đi qua yêu cầu thay đổi chờ BQL duyệt (FR-FARM-04), riêng ngân hàng cần
 * xác thực bước cao (step-up).
 */
@Injectable()
export class ArtisanProfileService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly factor: TwoFactorService,
    private readonly history: HistoryService,
    private readonly notifications: NotificationsService,
    private readonly registration: ArtisanRegistrationService,
    private readonly views: ArtisanViewService,
  ) {}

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

  async updatePublic(user: AuthUser, dto: UpdatePublicProfileDto) {
    await this.registration.requireCategory(dto.mainCategoryId);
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
    const mine = await this.views.getMine(user);
    await this.registration.refreshReadiness(mine.id);
    const refreshed = await this.views.getMine(user);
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
    const refreshed = await this.views.getMine(user);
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
    const refreshed = await this.views.getMine(user);
    return { ...refreshed, queuedChangeRequest: true };
  }
}
