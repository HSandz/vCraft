import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase3Integrity1795737200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE supply_plan_lines ADD COLUMN "rfqLineItemId" uuid REFERENCES rfq_line_items(id) ON DELETE RESTRICT,
        ADD COLUMN "bidVersion" int CHECK ("bidVersion" > 0),
        ADD CONSTRAINT plan_line_quote_context CHECK (num_nonnulls("rfqLineItemId","bidVersion") IN (0,2));
      CREATE UNIQUE INDEX plan_quote_line_unique ON supply_plan_lines ("planId","bidId","rfqLineItemId")
        WHERE "rfqLineItemId" IS NOT NULL;
      CREATE TABLE rfq_target_farms (
        "requestId" uuid NOT NULL REFERENCES quotation_requests(id) ON DELETE CASCADE,
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE RESTRICT,
        position int NOT NULL CHECK (position BETWEEN 0 AND 4),
        PRIMARY KEY ("requestId","artisanId"),
        UNIQUE ("requestId",position)
      );
      INSERT INTO rfq_target_farms ("requestId","artisanId",position)
        SELECT id,"targetArtisanId",0 FROM quotation_requests WHERE scope = 'targeted' AND "targetArtisanId" IS NOT NULL;
      ALTER TABLE payment_transactions ADD COLUMN "checkoutJson" jsonb;
      ALTER TABLE conversations DROP COLUMN "orderId",
        ADD COLUMN "retailOrder" boolean NOT NULL DEFAULT false,
        ADD COLUMN "orderId" uuid GENERATED ALWAYS AS
          (CASE WHEN "contextType" = 'order_thread' AND NOT "retailOrder" THEN "contextId" END) STORED REFERENCES orders(id),
        ADD COLUMN "retailOrderId" uuid GENERATED ALWAYS AS
          (CASE WHEN "contextType" = 'order_thread' AND "retailOrder" THEN "contextId" END) STORED REFERENCES retail_orders(id),
        ADD CONSTRAINT conversation_retail_order_context CHECK (NOT "retailOrder" OR "contextType" = 'order_thread');
      CREATE TRIGGER message_revision_append_only BEFORE UPDATE OR DELETE ON message_revisions
        FOR EACH ROW EXECUTE FUNCTION reject_financial_mutation();
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      DROP TRIGGER message_revision_append_only ON message_revisions;
      ALTER TABLE payment_transactions DROP COLUMN "checkoutJson";
      ALTER TABLE conversations DROP COLUMN "retailOrderId", DROP COLUMN "orderId", DROP COLUMN "retailOrder";
      ALTER TABLE conversations ADD COLUMN "orderId" uuid GENERATED ALWAYS AS
        (CASE WHEN "contextType" = 'order_thread' THEN "contextId" END) STORED REFERENCES orders(id);
      DROP TABLE rfq_target_farms;
      ALTER TABLE supply_plan_lines DROP COLUMN "rfqLineItemId", DROP COLUMN "bidVersion";
    `);
  }
}
