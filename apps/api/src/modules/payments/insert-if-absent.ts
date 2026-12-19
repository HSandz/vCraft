import type { EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';

/**
 * Chèn một dòng và bỏ qua nếu vi phạm ràng buộc duy nhất (`orIgnore()` của TypeORM: `ON CONFLICT DO NOTHING`
 * ở PostgreSQL, `INSERT IGNORE` ở MySQL). Trả về khóa chính đã sinh của dòng mới, hoặc `null` khi dòng bị bỏ qua
 * vì trùng. Dùng cho các bút toán idempotent (đối soát webhook, sự kiện chi trả) cần biết lệnh có thực sự ghi không.
 */
export async function insertIfAbsent<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<T>,
  values: QueryDeepPartialEntity<T>,
): Promise<string | null> {
  const result = await manager
    .createQueryBuilder()
    .insert()
    .into(entity)
    .values(values)
    .orIgnore()
    .execute();
  const id = (result.generatedMaps[0] as { id?: string | number } | undefined)?.id;
  return id === undefined || id === null ? null : String(id);
}
