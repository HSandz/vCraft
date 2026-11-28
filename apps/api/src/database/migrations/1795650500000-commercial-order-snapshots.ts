import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommercialOrderSnapshots1795650500000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE allocations ADD COLUMN "contractSnapshot" jsonb;
      WITH metrics AS (
        SELECT p.id, COUNT(DISTINCT a."orderId") AS orders, COALESCE(SUM(COALESCE(a."deliveredQty", a.quantity)),0) AS qty,
          ROUND(100.0 * COUNT(*) FILTER (WHERE a."deliveredOn" <= a."committedOn") / NULLIF(COUNT(a.id),0), 2) AS on_time
        FROM artisan_profiles p LEFT JOIN allocations a ON a."artisanId" = p.id AND a.status = 'confirmed'
        GROUP BY p.id
      )
      UPDATE farm_metrics m SET "completedOrdersCount" = metrics.orders, "totalUnitsSold" = metrics.qty,
        "onTimeDeliveryRate" = metrics.on_time FROM metrics WHERE m."artisanId" = metrics.id;
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE allocations DROP COLUMN "contractSnapshot"');
  }
}
