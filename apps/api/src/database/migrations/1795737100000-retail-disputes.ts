import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RetailDisputes1795737100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE disputes ALTER COLUMN "allocationId" DROP NOT NULL,
        ADD COLUMN "retailOrderId" uuid REFERENCES retail_orders(id) ON DELETE RESTRICT,
        ADD CONSTRAINT dispute_order_context CHECK (num_nonnulls("allocationId","retailOrderId") = 1);
      CREATE UNIQUE INDEX retail_dispute_live ON disputes ("retailOrderId") WHERE "retailOrderId" IS NOT NULL AND status <> 'closed';
    `);
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE disputes DROP COLUMN "retailOrderId", ALTER COLUMN "allocationId" SET NOT NULL',
    );
  }
}
