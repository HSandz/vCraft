import type { EntityManager, SelectQueryBuilder } from 'typeorm';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { FarmStaff } from '../artisans/farm-staff.entity.js';

/**
 * Nhà vườn `p` thuộc người yêu cầu `buyerId`: họ là chủ hoặc nhân viên chưa thu hồi (QT-TK-11).
 * Dùng điều kiện có `EXISTS` thay vì nối để không nhân dòng.
 */
function ownedByRequester(
  qb: SelectQueryBuilder<ArtisanProfile>,
  buyerId: string,
): SelectQueryBuilder<ArtisanProfile> {
  return qb.andWhere(
    (outer) => {
      const staff = outer
        .subQuery()
        .select('1')
        .from(FarmStaff, 'fs')
        .where('fs.artisanId = p.id')
        .andWhere('fs.accountId = :requesterId')
        .andWhere('fs.revokedAt IS NULL')
        .getQuery();
      return `(p.accountId = :requesterId OR EXISTS ${staff})`;
    },
    { requesterId: buyerId },
  );
}

/**
 * QT-TK-11: nhà vườn của người yêu cầu là nhà vườn họ sở hữu hoặc nơi họ là nhân viên chưa thu hồi.
 * Tính trong CSDL để dùng được cả ngoài ngữ cảnh một yêu cầu HTTP (tác vụ nền).
 */
export async function isRequesterFarm(
  manager: EntityManager,
  buyerId: string,
  artisanId: string,
): Promise<boolean> {
  const qb = manager
    .getRepository(ArtisanProfile)
    .createQueryBuilder('p')
    .select('p.id', 'id')
    .where('p.id = :artisanId', { artisanId });
  return (await ownedByRequester(qb, buyerId).getRawOne()) !== undefined;
}

/** Tập mã nhà vườn của người yêu cầu trong danh sách đã cho (để loại khỏi ứng viên nhận phần). */
export async function requesterFarmIds(
  manager: EntityManager,
  buyerId: string,
  artisanIds: string[],
): Promise<Set<string>> {
  if (!artisanIds.length) return new Set();
  const qb = manager
    .getRepository(ArtisanProfile)
    .createQueryBuilder('p')
    .select('p.id', 'id')
    .where('p.id IN (:...artisanIds)', { artisanIds });
  const rows = await ownedByRequester(qb, buyerId).getRawMany<{ id: string }>();
  return new Set(rows.map((r) => r.id));
}
