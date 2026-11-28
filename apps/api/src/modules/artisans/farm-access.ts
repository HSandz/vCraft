import { IsNull } from 'typeorm';
import type { EntityManager } from 'typeorm';
import { forbidden } from '../../common/http.js';
import { Account } from '../auth/account.entity.js';
import type { AuthUser } from '../auth/auth.types.js';
import { ArtisanProfile } from './artisan-profile.entity.js';
import { FarmStaff } from './farm-staff.entity.js';

export interface ResolvedFarmAccess {
  profile: ArtisanProfile;
  isOwner: boolean;
}

/**
 * Xác định hồ sơ nhà vườn mà người gọi thuộc về (Chủ hộ hoặc Nhân viên vườn đang hoạt động).
 * Nếu là nhân viên vườn, kiểm tra cả bản ghi nhân viên chưa bị thu hồi và tài khoản chủ hộ còn Hoạt động.
 */
export async function resolveFarmProfile(
  manager: EntityManager,
  user: AuthUser,
): Promise<ResolvedFarmAccess> {
  if (user.role === 'artisan') {
    const profile = await manager.getRepository(ArtisanProfile).findOneBy({ accountId: user.id });
    if (!profile) throw forbidden();
    return { profile, isOwner: true };
  }
  if (user.role === 'artisan_staff') {
    const staff = await manager
      .getRepository(FarmStaff)
      .findOneBy({ accountId: user.id, revokedAt: IsNull() });
    if (!staff) throw forbidden();
    const profile = await manager.getRepository(ArtisanProfile).findOneBy({ id: staff.artisanId });
    if (!profile) throw forbidden();
    const owner = await manager.getRepository(Account).findOneBy({ id: profile.accountId });
    if (!owner || owner.status !== 'active') throw forbidden();
    return { profile, isOwner: false };
  }
  throw forbidden();
}
