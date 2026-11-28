import type { MigrationInterface, QueryRunner } from 'typeorm';

const foreignKeys = [
  ['sessions', 'accountId', 'accounts', 'CASCADE'],
  ['password_reset_tokens', 'accountId', 'accounts', 'CASCADE'],
  ['artisan_profiles', 'accountId', 'accounts'],
  ['artisan_profiles', 'mainCategoryId', 'flower_categories'],
  ['artisan_profiles', 'reviewedBy', 'accounts'],
  ['certificates', 'artisanId', 'artisan_profiles', 'CASCADE'],
  ['products', 'artisanId', 'artisan_profiles'],
  ['products', 'categoryId', 'flower_categories'],
  ['batches', 'productId', 'products'],
  ['batches', 'artisanId', 'artisan_profiles'],
  ['milestones', 'batchId', 'batches', 'CASCADE'],
  ['milestones', 'authorId', 'accounts'],
  ['quotation_requests', 'buyerId', 'accounts'],
  ['quotation_requests', 'categoryId', 'flower_categories'],
  ['quotation_requests', 'referenceProductId', 'products', 'SET NULL'],
  ['quotation_requests', 'targetArtisanId', 'artisan_profiles'],
  ['quotation_requests', 'copiedFromId', 'quotation_requests', 'SET NULL'],
  ['quotation_invitations', 'requestId', 'quotation_requests'],
  ['quotation_invitations', 'artisanId', 'artisan_profiles'],
  ['bids', 'requestId', 'quotation_requests'],
  ['bids', 'artisanId', 'artisan_profiles'],
  ['supply_plans', 'requestId', 'quotation_requests'],
  ['supply_plans', 'createdById', 'accounts'],
  ['supply_plan_lines', 'planId', 'supply_plans', 'CASCADE'],
  ['supply_plan_lines', 'bidId', 'bids'],
  ['supply_plan_lines', 'artisanId', 'artisan_profiles'],
  ['orders', 'requestId', 'quotation_requests'],
  ['orders', 'planId', 'supply_plans'],
  ['allocations', 'orderId', 'orders'],
  ['allocations', 'artisanId', 'artisan_profiles'],
  ['allocations', 'bidId', 'bids'],
  ['allocation_notes', 'allocationId', 'allocations', 'CASCADE'],
  ['allocation_batches', 'allocationId', 'allocations', 'CASCADE'],
  ['allocation_batches', 'batchId', 'batches'],
  ['order_complaints', 'orderId', 'orders'],
  ['order_complaints', 'allocationId', 'allocations'],
  ['order_complaints', 'buyerId', 'accounts'],
  ['order_complaints', 'closedById', 'accounts'],
  ['reallocation_proposals', 'orderId', 'orders'],
  ['reallocation_proposals', 'requestId', 'quotation_requests'],
  ['reallocation_proposals', 'sourceAllocationId', 'allocations'],
  ['reallocation_proposals', 'receiverArtisanId', 'artisan_profiles'],
  ['reallocation_proposals', 'receiverBidId', 'bids'],
  ['reallocation_proposals', 'appliedAllocationId', 'allocations'],
  ['reallocation_proposals', 'createdById', 'accounts'],
  ['notifications', 'accountId', 'accounts', 'CASCADE'],
] as const;

const searchIndexes = [
  ['products', 'name'],
  ['flower_categories', 'name'],
  ['artisan_profiles', 'name'],
  ['news_posts', 'title'],
] as const;

export class CommercialIntegrity1795391200000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    for (const [table, column, parent, action = 'RESTRICT'] of foreignKeys) {
      const orphan = `"${column}" IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM "${parent}" AS parent WHERE parent.id = child."${column}"
      )`;
      if (action === 'SET NULL') {
        await runner.query(`UPDATE "${table}" AS child SET "${column}" = NULL WHERE ${orphan}`);
      }
      if (['sessions', 'password_reset_tokens', 'notifications'].includes(table)) {
        await runner.query(`DELETE FROM "${table}" AS child WHERE ${orphan}`);
      }
      // Giữ lịch sử nghiệp vụ nếu có dữ liệu hỏng: PostgreSQL dừng migration và chỉ ra ràng buộc.
      await runner.query(`ALTER TABLE "${table}" ADD CONSTRAINT "fk_${table}_${column}"
        FOREIGN KEY ("${column}") REFERENCES "${parent}"(id) ON DELETE ${action}`);
    }
    await runner.query(
      `UPDATE media_files SET visibility = 'private' WHERE "ownerType" = 'quotation-request'`,
    );
    await runner.query('CREATE EXTENSION IF NOT EXISTS unaccent');
    const [{ schema, dictionary }] = await runner.query(`
      SELECT quote_ident(n.nspname) AS schema,
        quote_literal(format('%I.unaccent', n.nspname)) AS dictionary
      FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
      WHERE e.extname = 'unaccent'
    `);
    // Dùng bộ quy tắc unaccent mặc định cố định để có thể lập chỉ mục biểu thức.
    await runner.query(`CREATE FUNCTION vbloom_search(text) RETURNS text
      LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog
      AS $$ SELECT lower(translate(${schema}.unaccent(${dictionary}::regdictionary, normalize($1)), 'đĐ', 'dD')) $$`);
    await runner.query(`DO $$ BEGIN
      CREATE EXTENSION IF NOT EXISTS pg_trgm;
    EXCEPTION WHEN feature_not_supported OR undefined_file OR insufficient_privilege THEN NULL;
    END $$`);
    const [trgm] = await runner.query(`
      SELECT quote_ident(n.nspname) AS schema FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
      WHERE e.extname = 'pg_trgm'
    `);
    if (trgm) {
      for (const [table, column] of searchIndexes) {
        await runner.query(`CREATE INDEX "search_${table}_${column}" ON "${table}"
          USING gin (vbloom_search("${column}") ${trgm.schema}.gin_trgm_ops)`);
      }
    }
  }

  async down(runner: QueryRunner): Promise<void> {
    for (const [table, column] of searchIndexes) {
      await runner.query(`DROP INDEX IF EXISTS "search_${table}_${column}"`);
    }
    await runner.query('DROP FUNCTION vbloom_search(text)');
    for (const [table, column] of [...foreignKeys].reverse()) {
      await runner.query(`ALTER TABLE "${table}" DROP CONSTRAINT "fk_${table}_${column}"`);
    }
    // Giữ ảnh riêng tư và giữ extension có thể được schema khác dùng chung.
  }
}
