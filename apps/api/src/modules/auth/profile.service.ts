import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { MoreThanOrEqual, type DataSource, type EntityManager } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { invalid, notFound } from '../../common/http.js';
import { Account } from './account.entity.js';
import { AuthService, toPublicUser } from './auth.service.js';
import { SESSION_IDLE_MS, type AuthUser } from './auth.types.js';
import type { AddressDto, BusinessProfileDto, ProfileDto } from './profile.dto.js';
import { BusinessProfile, SavedAddress } from './profile.entity.js';
import { Session } from './session.entity.js';

@Injectable()
export class ProfileService {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    private readonly clock: Clock,
    private readonly auth: AuthService,
  ) {}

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
