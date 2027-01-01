import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Không đoán ngày hẹn, dòng giao hoặc lô của các chuyến cũ. */
export class DeliveryDetails1796400000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query('ALTER TABLE "allocations" ADD "lineSources" jsonb, ADD "deliveredItems" jsonb');
    await db.query(
      'ALTER TABLE "shipments" ADD "scheduledOn" date, ADD "items" jsonb, ADD "changeNote" varchar(300), ADD "agreedAddress" varchar(300)',
    );
    await db.query('ALTER TABLE "retail_order_items" ADD "bundleSizeSnapshot" integer');
    await db.query('ALTER TABLE "batches" ADD "saleEndsOn" date');
    await db.query(
      'ALTER TABLE "retail_orders" ADD "reportedMissingAt" timestamptz, ADD "missingAcknowledgedAt" timestamptz, ADD "missingRemindedAt" timestamptz',
    );
  }
  async down(db: QueryRunner) {
    await db.query(
      'ALTER TABLE "retail_orders" DROP COLUMN "missingRemindedAt", DROP COLUMN "missingAcknowledgedAt", DROP COLUMN "reportedMissingAt"',
    );
    await db.query('ALTER TABLE "retail_order_items" DROP COLUMN "bundleSizeSnapshot"');
    await db.query('ALTER TABLE "batches" DROP COLUMN "saleEndsOn"');
    await db.query(
      'ALTER TABLE "shipments" DROP COLUMN "agreedAddress", DROP COLUMN "changeNote", DROP COLUMN "items", DROP COLUMN "scheduledOn"',
    );
    await db.query(
      'ALTER TABLE "allocations" DROP COLUMN "lineSources", DROP COLUMN "deliveredItems"',
    );
  }
}
