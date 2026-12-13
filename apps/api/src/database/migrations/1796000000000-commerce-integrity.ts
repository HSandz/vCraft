import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommerceIntegrity1796000000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
 ALTER TABLE tour_bookings ADD COLUMN "freeCancelHours" integer;
 UPDATE tour_bookings b SET "freeCancelHours"=e."freeCancelHours" FROM tour_experiences e WHERE e.id=b."experienceId";
 ALTER TABLE tour_bookings ALTER COLUMN "freeCancelHours" SET NOT NULL;
 ALTER TABLE product_variants ADD COLUMN "isSample" boolean NOT NULL DEFAULT false;
 UPDATE product_variants v SET "isSample"=true FROM products p WHERE p.id=v."productId" AND p."isSampleBox" AND v.unit='hop';
 ALTER TABLE cart_items DROP CONSTRAINT "cart_items_cartId_variantId_key", ADD CONSTRAINT cart_variant_batch UNIQUE NULLS NOT DISTINCT ("cartId","variantId","batchId");
 ALTER TABLE retail_order_items DROP CONSTRAINT "retail_order_items_retailOrderId_variantId_key", ADD CONSTRAINT order_variant_batch UNIQUE NULLS NOT DISTINCT ("retailOrderId","variantId","batchId");
 `);
  }
  async down(db: QueryRunner) {
    // Không gộp hoặc xóa các dòng lô khác nhau khi hạ phiên bản.
    await db.query(`
 ALTER TABLE retail_order_items DROP CONSTRAINT order_variant_batch, ADD UNIQUE ("retailOrderId","variantId");
 ALTER TABLE cart_items DROP CONSTRAINT cart_variant_batch, ADD UNIQUE ("cartId","variantId");
 ALTER TABLE product_variants DROP COLUMN "isSample";
 ALTER TABLE tour_bookings DROP COLUMN "freeCancelHours";
 `);
  }
}
