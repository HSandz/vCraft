import type { EntityManager } from 'typeorm';
import { forbidden, invalid } from '../../common/http.js';
import { ArtisanProfile } from '../artisans/artisan-profile.entity.js';
import { activeFarmSql } from '../artisans/farm-access.js';
import { Account } from '../auth/account.entity.js';
import { isRequesterFarm } from '../orders/own-farm.js';
import { RfqTargetFarm } from './quotation-lines.entities.js';
import type { QuotationRequest } from './quotation.entities.js';
import type { DraftRequestDto } from './quotations.dto.js';

/** Ghi lại danh sách nhà vườn được chỉ định của yêu cầu (có thứ tự), chặn chọn trùng và nhà vườn của chính mình. */
export async function saveTargets(
  manager: EntityManager,
  request: QuotationRequest,
  dto: DraftRequestDto,
) {
  if (
    request.scope === 'targeted' &&
    dto.targetArtisanSlugs === undefined &&
    dto.targetArtisanSlug === undefined
  )
    return;
  const slugs =
    request.scope === 'targeted'
      ? (dto.targetArtisanSlugs ?? (dto.targetArtisanSlug ? [dto.targetArtisanSlug] : []))
      : [];
  const unique = [...new Set(slugs)];
  if (unique.length !== slugs.length)
    throw invalid({ targetArtisanSlugs: ['Mỗi nhà vườn chỉ được chọn một lần.'] });
  await manager.delete(RfqTargetFarm, { requestId: request.id });
  for (const [position, slug] of unique.entries()) {
    const profile = await manager.findOneBy(ArtisanProfile, { slug });
    if (!profile) throw invalid({ targetArtisanSlugs: ['Không tìm thấy nhà vườn được chọn.'] });
    if (await isRequesterFarm(manager, request.buyerId, profile.id)) {
      throw forbidden(
        'Bạn không thể gửi yêu cầu chỉ định cho nhà vườn của chính mình.',
        'OWN_FARM',
      );
    }
    await manager.insert(RfqTargetFarm, {
      requestId: request.id,
      artisanId: profile.id,
      position,
    });
  }
}

/** Nhà vườn được chỉ định của yêu cầu kèm trạng thái hoạt động hiện tại, theo thứ tự đã chọn. */
export function listTargetFarms(manager: EntityManager, id: string) {
  return manager
    .getRepository(RfqTargetFarm)
    .createQueryBuilder('t')
    .innerJoin(ArtisanProfile, 'f', 'f.id = t.artisanId')
    .innerJoin(Account, 'a', 'a.id = f.accountId')
    .select('f.id', 'id')
    .addSelect('f.slug', 'slug')
    .addSelect('f.name', 'name')
    .addSelect('f.publicReady', 'publicReady')
    .addSelect(`CASE WHEN ${activeFarmSql('f', 'a')} THEN 'active' ELSE 'inactive' END`, 'status')
    .where('t.requestId = :id', { id })
    .orderBy('t.position', 'ASC')
    .getRawMany<{
      id: string;
      name: string;
      slug: string;
      publicReady: boolean;
      status: string;
    }>();
}
