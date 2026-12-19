import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Thêm nhà cung cấp `sepay` vào hai ràng buộc CHECK liệt kê phương thức thanh toán. */
export class SepayProvider1796100000000 implements MigrationInterface {
  async up(db: QueryRunner) {
    await db.query(`
      ALTER TABLE payment_transactions DROP CONSTRAINT IF EXISTS payment_transactions_provider_check;
      ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_provider_check
        CHECK (provider IN ('vietqr','vnpay','momo','sepay','manual_bank','cod'));
      ALTER TABLE retail_orders DROP CONSTRAINT IF EXISTS "retail_orders_paymentMethod_check";
      ALTER TABLE retail_orders ADD CONSTRAINT "retail_orders_paymentMethod_check"
        CHECK ("paymentMethod" IN ('vietqr','vnpay','momo','sepay','cod'));
    `);
  }

  async down(db: QueryRunner) {
    // NOT VALID: giữ nguyên các dòng `sepay` đã ghi, chỉ chặn dòng mới dùng phương thức này.
    await db.query(`
      ALTER TABLE retail_orders DROP CONSTRAINT IF EXISTS "retail_orders_paymentMethod_check";
      ALTER TABLE retail_orders ADD CONSTRAINT "retail_orders_paymentMethod_check"
        CHECK ("paymentMethod" IN ('vietqr','vnpay','momo','cod')) NOT VALID;
      ALTER TABLE payment_transactions DROP CONSTRAINT IF EXISTS payment_transactions_provider_check;
      ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_provider_check
        CHECK (provider IN ('vietqr','vnpay','momo','manual_bank','cod')) NOT VALID;
    `);
  }
}
