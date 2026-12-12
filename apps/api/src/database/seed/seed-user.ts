import type { EntityManager } from 'typeorm';
import { loadFarmMembership } from '../../modules/artisans/farm-access.js';
import type { Account } from '../../modules/auth/account.entity.js';
import type { AuthUser } from '../../modules/auth/auth.types.js';

/** Dựng `AuthUser` như guard làm: kèm nhà vườn của tài khoản (chủ hoặc nhân viên) nếu có. */
export async function seedAuthUser(manager: EntityManager, account: Account): Promise<AuthUser> {
  return { ...account, sessionId: '', farm: await loadFarmMembership(manager, account.id) };
}
