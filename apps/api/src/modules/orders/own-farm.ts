import type { EntityManager } from 'typeorm';

/**
 * QT-TK-11: nhà vườn của người yêu cầu là nhà vườn họ sở hữu hoặc nơi họ là nhân viên chưa thu hồi.
 * Tính trong SQL để dùng được cả ngoài ngữ cảnh một yêu cầu HTTP (tác vụ nền).
 */
export async function isRequesterFarm(
  manager: EntityManager,
  buyerId: string,
  artisanId: string,
): Promise<boolean> {
  const rows = await manager.query<unknown[]>(
    `SELECT 1 FROM artisan_profiles p WHERE p.id = $2 AND (p."accountId" = $1 OR EXISTS (
       SELECT 1 FROM farm_staff fs WHERE fs."artisanId" = p.id AND fs."accountId" = $1
          AND fs."revokedAt" IS NULL))`,
    [buyerId, artisanId],
  );
  return rows.length > 0;
}

/** Tập mã nhà vườn của người yêu cầu trong danh sách đã cho (để loại khỏi ứng viên nhận phần). */
export async function requesterFarmIds(
  manager: EntityManager,
  buyerId: string,
  artisanIds: string[],
): Promise<Set<string>> {
  if (!artisanIds.length) return new Set();
  const rows = await manager.query<{ id: string }[]>(
    `SELECT p.id FROM artisan_profiles p WHERE p.id = ANY($2::uuid[]) AND (p."accountId" = $1 OR EXISTS (
       SELECT 1 FROM farm_staff fs WHERE fs."artisanId" = p.id AND fs."accountId" = $1
          AND fs."revokedAt" IS NULL))`,
    [buyerId, artisanIds],
  );
  return new Set(rows.map((r) => r.id));
}
