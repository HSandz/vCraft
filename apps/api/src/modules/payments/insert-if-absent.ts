import { randomUUID } from 'node:crypto';
import type { EntityManager, EntityTarget, ObjectLiteral } from 'typeorm';
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity.js';

/**
 * Chèn một dòng và bỏ qua nếu vi phạm ràng buộc duy nhất (`orIgnore()` của TypeORM: `ON CONFLICT DO NOTHING`
 * ở PostgreSQL, `INSERT IGNORE` ở MySQL). Trả về khóa chính của dòng mới, hoặc `null` khi dòng bị bỏ qua vì
 * trùng. Dùng cho các bút toán idempotent (đối soát webhook, sự kiện chi trả) cần biết lệnh có thực sự ghi không.
 *
 * Không suy ra "đã chèn" từ `generatedMaps`/`identifiers`: PostgreSQL chỉ trả dòng khi có chèn, nhưng MySQL cho
 * TypeORM tự sinh UUID phía ứng dụng nên dòng bị bỏ qua vẫn có `id` và sẽ bị coi là đã chèn (ghi nhận tiền hai lần).
 * Thay vào đó:
 * - Khóa chính UUID: ứng dụng tự sinh `id` (nếu bên gọi chưa đưa), chèn rồi đọc lại đúng `id` đó trong cùng
 *   giao dịch; dòng có mặt nghĩa là lệnh chèn đã ghi.
 * - Khóa chính tự tăng (bigint identity/serial): dùng số dòng bị ảnh hưởng do driver báo (`raw` là mảng dòng
 *   trả về ở PostgreSQL, là `affectedRows` ở MySQL).
 */
export async function insertIfAbsent<T extends ObjectLiteral>(
  manager: EntityManager,
  entity: EntityTarget<T>,
  values: QueryDeepPartialEntity<T>,
): Promise<string | null> {
  const metadata = manager.connection.getMetadata(entity);
  const primary = metadata.primaryColumns;
  const key = primary.length === 1 ? primary[0] : undefined;
  if (!key) throw new Error('insertIfAbsent chỉ hỗ trợ bảng có khóa chính một cột.');
  const name = key.propertyName;
  const record = values as Record<string, unknown>;

  if (key.isGenerated && key.generationStrategy === 'uuid') {
    const id = typeof record[name] === 'string' ? (record[name] as string) : randomUUID();
    await manager
      .createQueryBuilder()
      .insert()
      .into(entity)
      .values({ ...record, [name]: id } as QueryDeepPartialEntity<T>)
      .orIgnore()
      .execute();
    const present = await manager
      .createQueryBuilder(entity, 'row')
      .select('1')
      .where(`row.${name} = :id`, { id })
      .getRawOne();
    return present ? id : null;
  }

  const result = await manager
    .createQueryBuilder()
    .insert()
    .into(entity)
    .values(values)
    .orIgnore()
    .execute();
  const raw = result.raw as unknown;
  const written = Array.isArray(raw)
    ? raw.length
    : Number((raw as { affectedRows?: number } | null)?.affectedRows ?? 0);
  if (written === 0) return null;
  const id = (result.generatedMaps[0] as Record<string, unknown> | undefined)?.[name];
  return id === undefined || id === null ? String(written) : String(id);
}
