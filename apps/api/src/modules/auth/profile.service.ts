import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { Account, type Role } from './account.entity.js';
import { MODERATOR_ROLES } from './admin-roles.js';
import { HOUR } from './rate-limit.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { Notification } from '../notifications/notification.entity.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { writeManager } from '../operations/idempotency.js';
import { AuthService, toPublicUser } from './auth.service.js';
import { SESSION_IDLE_MS, type AuthUser } from './auth.types.js';
import type {
  AddressDto,
  BusinessProfileDto,
  ContactRequestDto,
  ProfileDto,
} from './profile.dto.js';
import { BusinessProfile, SavedAddress } from './profile.entity.js';
import { Session } from './session.entity.js';

@Injectable()
export class ProfileService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly auth: AuthService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Chỉ chuyển yêu cầu gọi lại, không nhận địa chỉ, nội dung hoặc người nhận do trình duyệt chỉ định. */
  async contactRequest(user: AuthUser, topic: ContactRequestDto['topic']) {
    const manager = writeManager()!;
    const account = await manager.findOne(Account, {
      select: { id: true },
      where: { id: user.id, status: 'active', role: 'member' },
      lock: { mode: 'pessimistic_write' },
    });
    if (!account) throw forbidden();
    const garden = topic === 'suspended_farm';
    const profile = garden
      ? await manager.findOne(ArtisanProfile, {
          select: { id: true, status: true },
          where: { accountId: account.id },
          lock: { mode: 'pessimistic_read' },
        })
      : null;
    if (garden && !profile) throw forbidden();
    if (profile && profile.status !== 'suspended')
      throw conflict(
        'Vườn không còn ở trạng thái tạm ngưng. Kiểm tra lại hồ sơ.',
        'FARM_NOT_SUSPENDED',
      );
    const roles: Role[] = profile ? [...MODERATOR_ROLES] : ['admin', 'super_admin'];
    const recipients = await manager.find(Account, {
      select: { id: true },
      where: { role: In(roles), status: 'active' },
    });
    if (!recipients.length)
      throw conflict(
        'Chưa có người phụ trách có thể nhận yêu cầu. Vui lòng thử lại sau.',
        'CONTACT_UNAVAILABLE',
      );
    const link = profile
      ? `/quan-tri/duyet-nha-vuon/${profile.id}`
      : `/quan-tri/tai-khoan?ma=${account.id}`;
    const type = profile ? 'artisan.contact_requested' : 'account.privacy_contact';
    const recent = await manager.existsBy(Notification, {
      type,
      link,
      accountId: In(recipients.map((r) => r.id)),
      createdAt: MoreThanOrEqual(new Date(this.clock.now().getTime() - HOUR)),
    });
    if (!recent)
      await this.notifications.notify(
        manager,
        recipients.map((r) => r.id),
        {
          type,
          link,
          title: profile
            ? 'Chủ vườn tạm ngưng đề nghị liên hệ'
            : 'Thành viên đề nghị liên hệ về quyền riêng tư',
          body: profile
            ? 'Mở hồ sơ để xem lý do tạm ngưng và liên hệ với chủ vườn.'
            : 'Mở tài khoản để liên hệ qua email đăng ký. Không yêu cầu mật khẩu hoặc mã xác thực.',
        },
      );
    return { sent: true };
  }

  update(user: AuthUser, dto: ProfileDto) {
    return this.database.transaction(async (manager) => {
      await manager.update(Account, user.id, { ...dto, organization: dto.organization ?? null });
      const account = await manager.findOneByOrFail(Account, { id: user.id });
      return { user: toPublicUser(account, user.farm) };
    });
  }

  addresses(accountId: string) {
    return this.database.getRepository(SavedAddress).find({
      where: { accountId },
      order: { isDefault: 'DESC', label: 'ASC', id: 'ASC' },
    });
  }

  private async lockAddresses(manager: EntityManager, accountId: string) {
    await manager.findOneOrFail(Account, {
      where: { id: accountId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  saveAddress(accountId: string, dto: AddressDto, id?: string) {
    const province = dto.province?.trim() ?? '';
    const district = dto.district?.trim() ?? '';
    if (!province && !district) {
      throw invalid({ province: ['Vui lòng chọn Tỉnh / Thành phố.'] });
    }
    const lat = dto.lat ?? null;
    const lng = dto.lng ?? null;
    if ((lat === null) !== (lng === null)) {
      throw invalid({ lat: ['Vui lòng chọn đủ cả vĩ độ và kinh độ, hoặc để trống cả hai.'] });
    }
    return this.database.transaction(async (manager) => {
      await this.lockAddresses(manager, accountId);
      const repo = manager.getRepository(SavedAddress);
      if (id && !(await repo.existsBy({ id, accountId })))
        throw notFound('Không tìm thấy địa chỉ.');
      if (dto.isDefault) {
        await repo.update({ accountId, isDefault: true }, { isDefault: false });
      }
      const saved = await repo.save(
        repo.create({ ...dto, province, district, lat, lng, id, accountId }),
      );
      return repo.findOneByOrFail({ id: saved.id, accountId });
    });
  }

  async deleteAddress(accountId: string, id: string) {
    await this.database.transaction(async (manager) => {
      await this.lockAddresses(manager, accountId);
      const result = await manager.delete(SavedAddress, { id, accountId });
      if (!result.affected) throw notFound('Không tìm thấy địa chỉ.');
    });
  }

  business(accountId: string) {
    return this.database.getRepository(BusinessProfile).findOneBy({ accountId });
  }

  saveBusiness(accountId: string, dto: BusinessProfileDto) {
    return this.database.transaction(async (manager) => {
      await manager.upsert(
        BusinessProfile,
        { ...dto, invoiceEmail: dto.invoiceEmail.toLowerCase(), accountId },
        ['accountId'],
      );
      return manager.findOneByOrFail(BusinessProfile, { accountId });
    });
  }

  async deleteBusiness(accountId: string) {
    await this.database.transaction((manager) => manager.delete(BusinessProfile, { accountId }));
  }

  async sessions(user: AuthUser) {
    const sessions = await this.database.getRepository(Session).find({
      where: {
        accountId: user.id,
        lastActiveAt: MoreThanOrEqual(new Date(this.clock.now().getTime() - SESSION_IDLE_MS)),
      },
      select: { id: true, createdAt: true, lastActiveAt: true },
      order: { lastActiveAt: 'DESC', id: 'ASC' },
    });
    return sessions.map(({ id, createdAt, lastActiveAt }) => ({
      id,
      createdAt,
      lastActiveAt,
      current: id === user.sessionId,
    }));
  }

  revokeOthers(user: AuthUser) {
    return this.database.transaction((manager) =>
      this.auth.revokeSessions(manager, user.id, user.sessionId),
    );
  }
}
