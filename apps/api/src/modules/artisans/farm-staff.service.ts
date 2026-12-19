import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { In, IsNull } from 'typeorm';
import type { DataSource, Repository } from 'typeorm';
import { Clock } from '../../common/clock.js';
import { conflict, forbidden, invalid, notFound } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { MAX_FARM_STAFF, mineOrThrow } from './artisan-guards.js';
import { FarmStaff } from './farm-staff.entity.js';
import type { CreateFarmStaffDto } from './artisans.dto.js';

/** Nhân viên nhà vườn (FR-AUTH-07): chủ thêm thành viên có sẵn tài khoản, thu hồi quyền, tối đa 10 người hoạt động. */
@Injectable()
export class FarmStaffService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(ArtisanProfile) private readonly profiles: Repository<ArtisanProfile>,
    @InjectRepository(FarmStaff) private readonly staffRepo: Repository<FarmStaff>,
    @InjectRepository(Account) private readonly accounts: Repository<Account>,
    private readonly clock: Clock,
  ) {}

  async listStaff(user: AuthUser) {
    const profile = await mineOrThrow(this.profiles, user);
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
}
