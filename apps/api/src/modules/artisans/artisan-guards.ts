import type { Repository } from 'typeorm';
import { notFound } from '../../common/http.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { ArtisanProfile } from './artisan-profile.entity.js';

/** Loại chủ sở hữu ảnh của hồ sơ nhà vườn (dùng cho `MediaService`). */
export const OWNER = {
  evidence: 'artisan-evidence',
  avatar: 'artisan-avatar',
  garden: 'artisan-garden',
  certificate: 'certificate',
} as const;

/** Số nhân viên đang hoạt động tối đa của một nhà vườn. */
export const MAX_FARM_STAFF = 10;

/** Hồ sơ nhà vườn do tài khoản này sở hữu; 404 nếu tài khoản chưa mở nhà vườn. */
export async function mineOrThrow(
  profiles: Repository<ArtisanProfile>,
  user: AuthUser,
): Promise<ArtisanProfile> {
  const profile = await profiles.findOneBy({ accountId: user.id });
  if (!profile) throw notFound('Không tìm thấy hồ sơ nhà vườn.');
  return profile;
}
