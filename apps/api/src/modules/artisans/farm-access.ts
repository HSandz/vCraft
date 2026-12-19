import type { EntityManager } from 'typeorm';
import { conflict, forbidden } from '../../common/http.js';
import type { AuthUser, FarmMembership } from '../auth/auth.types.js';
import { Account } from '../auth/account.entity.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { FarmStaff } from './farm-staff.entity.js';

export interface ResolvedFarmAccess {
  profile: ArtisanProfile;
  isOwner: boolean;
}

/**
 * Nhà vườn của tài khoản: nhà vườn mình sở hữu, hoặc nhà vườn có bản ghi nhân viên chưa thu hồi
 * mà tài khoản chủ còn `active` (chủ không `active` thì nhân viên không có nhà vườn).
 */
export async function loadFarmMembership(
  manager: EntityManager,
  accountId: string,
): Promise<FarmMembership | null> {
  const owned = await manager.getRepository(ArtisanProfile).findOne({
    select: { id: true, slug: true, name: true, status: true },
    where: { accountId },
  });
  if (owned) return { ...owned, isOwner: true };
  const staffed = await manager
    .getRepository(ArtisanProfile)
    .createQueryBuilder('p')
    .innerJoin(FarmStaff, 'fs', 'fs.artisanId = p.id')
    .innerJoin(Account, 'o', 'o.id = p.accountId')
    .select(['p.id', 'p.slug', 'p.name', 'p.status'])
    .where('fs.accountId = :accountId', { accountId })
    .andWhere('fs.revokedAt IS NULL')
    .andWhere("o.status = 'active'")
    .getOne();
  return staffed ? { ...staffed, isOwner: false } : null;
}

/**
 * Hồ sơ nhà vườn mà người gọi thuộc về (chủ hoặc nhân viên), dựa trên `user.farm` do guard nạp.
 * Mọi thao tác phía nhà vườn cần nhà vườn `active`. Endpoint dùng chung cho cả phía mua và phía
 * nhà vườn (`@Roles('member')`) không qua `@FarmAccess`, nên kiểm tra lại ở đây; hồ sơ đăng ký của
 * nhà vườn chưa hoạt động dùng `ArtisansService`, không đi qua hàm này.
 */
export async function resolveFarmProfile(
  manager: EntityManager,
  user: AuthUser,
): Promise<ResolvedFarmAccess> {
  if (user.role !== 'member') throw forbidden();
  if (!user.farm) throw forbidden('Bạn chưa có nhà vườn. Hãy mở nhà vườn trước.', 'FARM_REQUIRED');
  if (user.farm.status !== 'active')
    throw forbidden('Nhà vườn chưa hoạt động nên chưa dùng được chức năng này.', 'FARM_NOT_ACTIVE');
  const profile = await manager.getRepository(ArtisanProfile).findOneBy({ id: user.farm.id });
  if (!profile) throw forbidden();
  return { profile, isOwner: user.farm.isOwner };
}

/** SQL điều kiện nhà vườn đang công khai: nhà vườn `active` và tài khoản chủ `active`. */
export const activeFarmSql = (farmAlias: string, ownerAlias: string): string =>
  `${farmAlias}.status = 'active' AND ${ownerAlias}.status = 'active'`;

/** Người dùng là chủ hoặc nhân viên của nhà vườn `artisanId`. */
export const isOwnFarm = (user: Pick<AuthUser, 'farm'> | undefined | null, artisanId: string) =>
  !!user?.farm && user.farm.id === artisanId;

/** Chặn tự giao dịch với nhà vườn của mình (plans/003). */
export function assertNotOwnFarm(
  user: Pick<AuthUser, 'farm'> | undefined | null,
  artisanId: string,
  message = 'Bạn không thể thực hiện thao tác này với nhà vườn của chính mình.',
): void {
  if (isOwnFarm(user, artisanId)) throw forbidden(message, 'OWN_FARM');
}

/** BR-FARM-01. Chỉ đọc thông tin đã duyệt, không dùng bản thay đổi đang chờ. */
export async function assertTradingFarms(manager: EntityManager, ids: string[]) {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const eligible = await manager
    .getRepository(ArtisanProfile)
    .createQueryBuilder('f')
    .innerJoin(Account, 'a', 'a.id = f.accountId')
    .select('f.id', 'id')
    .where('f.id IN (:...ids)', { ids: unique })
    .andWhere(activeFarmSql('f', 'a'))
    .andWhere('f.publicReady = true')
    .andWhere("TRIM(f.bankCode) <> ''")
    .andWhere("TRIM(f.bankAccountNumber) <> ''")
    .andWhere("TRIM(f.bankAccountHolder) <> ''")
    .orderBy('f.id', 'ASC')
    .setLock('pessimistic_read', undefined, ['f', 'a'])
    .getRawMany<{ id: string }>();
  if (eligible.length !== unique.length)
    throw conflict(
      'Nhà vườn cần hoạt động, có hồ sơ công khai và tài khoản ngân hàng đã duyệt để giao dịch.',
      'FARM_NOT_ELIGIBLE',
    );
}
