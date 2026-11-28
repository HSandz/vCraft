import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CommercialRetail1795737000000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE artisan_profiles ADD COLUMN "codEnabled" boolean NOT NULL DEFAULT true;
      CREATE TABLE carts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "accountId" uuid UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
        "guestTokenHash" varchar(64) UNIQUE,
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CHECK (num_nonnulls("accountId","guestTokenHash") = 1)
      );
      CREATE TABLE cart_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "cartId" uuid NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
        "variantId" uuid NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
        "batchId" uuid REFERENCES batches(id) ON DELETE SET NULL,
        quantity int NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
        UNIQUE ("cartId","variantId")
      );
      CREATE TABLE retail_checkout_groups (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "buyerId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE retail_orders (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code varchar(24) NOT NULL UNIQUE DEFAULT ('BL-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,16))),
        "buyerId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE RESTRICT,
        "checkoutGroupId" uuid NOT NULL REFERENCES retail_checkout_groups(id) ON DELETE RESTRICT,
        status varchar(24) NOT NULL CHECK (status IN ('pending_payment','confirmed','preparing','in_transit','delivered','completed','disputed','refunded','cancelled')),
        "paymentMethod" varchar(8) NOT NULL CHECK ("paymentMethod" IN ('vietqr','vnpay','momo','cod')),
        "deliveryAddressSnapshot" jsonb NOT NULL,
        "timeSlot" varchar(11) NOT NULL CHECK ("timeSlot" IN ('04:00-07:00','08:00-11:00','14:00-17:00','18:00-21:00')),
        "subtotalVnd" bigint NOT NULL CHECK ("subtotalVnd" > 0),
        "shippingFeeVnd" bigint NOT NULL CHECK ("shippingFeeVnd" >= 0),
        "totalVnd" bigint NOT NULL CHECK ("totalVnd" = "subtotalVnd" + "shippingFeeVnd"),
        "commissionBps" int NOT NULL DEFAULT 500 CHECK ("commissionBps" BETWEEN 0 AND 10000),
        "isSampleOrder" boolean NOT NULL DEFAULT false,
        "paymentExpiresAt" timestamptz,
        "inspectionEndsAt" timestamptz,
        "deliveredAt" timestamptz,
        "completedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "otpHash" varchar(64),
        "otpEncrypted" text,
        "otpAttempts" int NOT NULL DEFAULT 0,
        "recipientName" varchar(120),
        version int NOT NULL DEFAULT 1 CHECK (version > 0),
        UNIQUE ("checkoutGroupId","artisanId")
      );
      CREATE INDEX retail_buyer_order ON retail_orders ("buyerId","createdAt" DESC);
      CREATE INDEX retail_farm_order ON retail_orders ("artisanId","createdAt" DESC);
      CREATE INDEX retail_unpaid ON retail_orders ("paymentExpiresAt") WHERE status = 'pending_payment';
      CREATE INDEX retail_inspection ON retail_orders ("inspectionEndsAt") WHERE status = 'delivered';
      CREATE TABLE retail_order_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "retailOrderId" uuid NOT NULL REFERENCES retail_orders(id) ON DELETE RESTRICT,
        "productId" uuid NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
        "variantId" uuid NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
        "batchId" uuid REFERENCES batches(id) ON DELETE RESTRICT,
        "titleSnapshot" varchar(270) NOT NULL,
        "unitSnapshot" varchar(8) NOT NULL,
        "unitPriceVnd" bigint NOT NULL CHECK ("unitPriceVnd" > 0),
        quantity int NOT NULL CHECK (quantity > 0),
        "lineTotalVnd" bigint NOT NULL CHECK ("lineTotalVnd" = "unitPriceVnd" * quantity),
        "isSample" boolean NOT NULL,
        UNIQUE ("retailOrderId","variantId")
      );
      ALTER TABLE payment_transactions ALTER COLUMN "orderId" DROP NOT NULL,
        ADD COLUMN "retailCheckoutGroupId" uuid REFERENCES retail_checkout_groups(id) ON DELETE RESTRICT,
        ADD CONSTRAINT payment_order_context CHECK (num_nonnulls("orderId","retailCheckoutGroupId") = 1);
      CREATE UNIQUE INDEX retail_one_payment_intent ON payment_transactions ("retailCheckoutGroupId")
        WHERE "retailCheckoutGroupId" IS NOT NULL AND status = 'initiated';
      CREATE INDEX retail_payment_group ON payment_transactions ("retailCheckoutGroupId");
      ALTER TABLE escrow_ledger ALTER COLUMN "orderId" DROP NOT NULL, ALTER COLUMN "allocationId" DROP NOT NULL,
        ADD COLUMN "retailOrderId" uuid REFERENCES retail_orders(id) ON DELETE RESTRICT,
        ADD CONSTRAINT escrow_order_context CHECK (
          ("orderId" IS NOT NULL AND "allocationId" IS NOT NULL AND "retailOrderId" IS NULL)
          OR ("orderId" IS NULL AND "allocationId" IS NULL AND "retailOrderId" IS NOT NULL));
      CREATE INDEX retail_escrow_order ON escrow_ledger ("retailOrderId",sequence DESC);
      ALTER TABLE reviews ADD COLUMN "retailOrderId" uuid REFERENCES retail_orders(id) ON DELETE RESTRICT,
        ADD CONSTRAINT review_order_context CHECK ("retailOrderId" IS NULL OR ("allocationId" IS NULL AND "orderId" IS NULL));
      CREATE UNIQUE INDEX review_retail_purchase_unique ON reviews ("retailOrderId") WHERE "retailOrderId" IS NOT NULL;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE reviews DROP COLUMN "retailOrderId";
      ALTER TABLE escrow_ledger DROP COLUMN "retailOrderId",
        ALTER COLUMN "orderId" SET NOT NULL, ALTER COLUMN "allocationId" SET NOT NULL;
      ALTER TABLE payment_transactions DROP COLUMN "retailCheckoutGroupId", ALTER COLUMN "orderId" SET NOT NULL;
      DROP TABLE retail_order_items, retail_orders, retail_checkout_groups, cart_items, carts;
      ALTER TABLE artisan_profiles DROP COLUMN "codEnabled";
    `);
  }
}
