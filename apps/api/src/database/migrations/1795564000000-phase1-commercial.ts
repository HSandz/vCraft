import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Phase1Commercial1795564000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // 1. Live Batch Capacity Ledger
    await runner.query(`
      ALTER TABLE batches
        ADD COLUMN "harvestedQty" int,
        ADD COLUMN "reservedQty" int NOT NULL DEFAULT 0,
        ADD COLUMN "deliveredQty" int NOT NULL DEFAULT 0,
        ADD CONSTRAINT chk_batches_reserved_nonneg CHECK ("reservedQty" >= 0),
        ADD CONSTRAINT chk_batches_delivered_nonneg CHECK ("deliveredQty" >= 0),
        ADD CONSTRAINT chk_batches_harvested_nonneg CHECK ("harvestedQty" IS NULL OR "harvestedQty" >= 0),
        ADD CONSTRAINT chk_batches_capacity CHECK (
          COALESCE("harvestedQty", "expectedQty") IS NULL
          OR "reservedQty" <= COALESCE("harvestedQty", "expectedQty")
        )
    `);
    await runner.query(`
      ALTER TABLE allocation_batches
        ADD COLUMN "allocatedQty" int NOT NULL DEFAULT 0,
        ADD CONSTRAINT chk_allocation_batches_qty CHECK ("allocatedQty" >= 0)
    `);

    // 2. Dual-channel Catalog & Product Variants
    await runner.query(`
      ALTER TABLE products
        ADD COLUMN "wholesaleEnabled" boolean NOT NULL DEFAULT true,
        ADD COLUMN "retailEnabled" boolean NOT NULL DEFAULT false,
        ADD COLUMN "retailPrice" bigint,
        ADD COLUMN "isSampleBox" boolean NOT NULL DEFAULT false,
        ADD COLUMN "wholesaleTiers" jsonb,
        ADD COLUMN "totalSold" int NOT NULL DEFAULT 0,
        ADD CONSTRAINT chk_products_retail_price CHECK ("retailPrice" IS NULL OR "retailPrice" > 0),
        ADD CONSTRAINT chk_products_total_sold CHECK ("totalSold" >= 0)
    `);
    await runner.query(`
      CREATE TABLE product_variants (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "productId" uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
        sku varchar(64) NOT NULL,
        label varchar(140) NOT NULL,
        unit varchar(8) NOT NULL,
        "bundleSize" int,
        "wholesalePrice" bigint CHECK ("wholesalePrice" IS NULL OR "wholesalePrice" > 0),
        "retailPrice" bigint CHECK ("retailPrice" IS NULL OR "retailPrice" > 0),
        "stockQty" int NOT NULL DEFAULT 0 CHECK ("stockQty" >= 0),
        "isActive" boolean NOT NULL DEFAULT true,
        position int NOT NULL DEFAULT 0,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT uq_product_variants_sku UNIQUE ("productId", sku)
      )
    `);
    await runner.query(
      'CREATE INDEX idx_product_variants_product ON product_variants ("productId", position)',
    );

    // 3. Verified Reviews & Farm Metrics
    await runner.query(`
      CREATE TABLE farm_metrics (
        "artisanId" uuid PRIMARY KEY REFERENCES artisan_profiles(id) ON DELETE CASCADE,
        "averageRating" numeric(3,2) NOT NULL DEFAULT 0,
        "reviewCount" int NOT NULL DEFAULT 0 CHECK ("reviewCount" >= 0),
        "completedOrdersCount" int NOT NULL DEFAULT 0 CHECK ("completedOrdersCount" >= 0),
        "totalUnitsSold" bigint NOT NULL DEFAULT 0 CHECK ("totalUnitsSold" >= 0),
        "onTimeDeliveryRate" numeric(5,2),
        "medianResponseMinutes" int,
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    // Backfill farm_metrics for existing artisan profiles cleanly
    await runner.query(`
      INSERT INTO farm_metrics (
        "artisanId", "completedOrdersCount", "totalUnitsSold", "onTimeDeliveryRate", "medianResponseMinutes", "updatedAt"
      )
      SELECT
        ap.id,
        COALESCE(ops.completed_orders, 0),
        COALESCE(ops.units_sold, 0),
        ops.on_time_rate,
        resp.median_minutes,
        now()
      FROM artisan_profiles ap
      LEFT JOIN (
        SELECT
          a."artisanId",
          COUNT(*) FILTER (WHERE a.status = 'delivered')::int AS completed_orders,
          COALESCE(SUM(COALESCE(a."deliveredQty", a.quantity)) FILTER (WHERE a.status = 'delivered'), 0)::bigint AS units_sold,
          CASE
            WHEN COUNT(*) FILTER (WHERE a.status = 'delivered') > 0 THEN
              ROUND(
                100.0 * COUNT(*) FILTER (WHERE a.status = 'delivered' AND a."deliveredOn" <= a."committedOn")
                / COUNT(*) FILTER (WHERE a.status = 'delivered'),
                2
              )
            ELSE NULL
          END AS on_time_rate
        FROM allocations a
        GROUP BY a."artisanId"
      ) ops ON ops."artisanId" = ap.id
      LEFT JOIN (
        SELECT
          b."artisanId",
          ROUND(
            PERCENTILE_CONT(0.5) WITHIN GROUP (
              ORDER BY GREATEST(0, EXTRACT(EPOCH FROM (b."submittedAt" - qr."sentAt")) / 60.0)
            )
          )::int AS median_minutes
        FROM bids b
        INNER JOIN quotation_requests qr ON qr.id = b."requestId"
        WHERE b."submittedAt" IS NOT NULL AND qr."sentAt" IS NOT NULL
        GROUP BY b."artisanId"
      ) resp ON resp."artisanId" = ap.id
      ON CONFLICT ("artisanId") DO NOTHING
    `);

    await runner.query(`
      CREATE TABLE reviews (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE RESTRICT,
        "buyerId" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "orderId" uuid REFERENCES orders(id) ON DELETE RESTRICT,
        "allocationId" uuid REFERENCES allocations(id) ON DELETE RESTRICT,
        "overallRating" smallint NOT NULL CHECK ("overallRating" BETWEEN 1 AND 5),
        "freshnessRating" smallint NOT NULL CHECK ("freshnessRating" BETWEEN 1 AND 5),
        "packagingRating" smallint NOT NULL CHECK ("packagingRating" BETWEEN 1 AND 5),
        "timelinessRating" smallint NOT NULL CHECK ("timelinessRating" BETWEEN 1 AND 5),
        comment text,
        "contextLabel" varchar(160),
        "vendorReply" text,
        "vendorRepliedAt" timestamptz,
        status varchar(16) NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
        "moderationReason" text,
        "moderatedById" uuid REFERENCES accounts(id) ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await runner.query(
      'CREATE UNIQUE INDEX uq_reviews_allocation ON reviews ("allocationId") WHERE "allocationId" IS NOT NULL',
    );
    await runner.query(
      'CREATE INDEX idx_reviews_artisan_status ON reviews ("artisanId", status, "createdAt" DESC)',
    );
    await runner.query('CREATE INDEX idx_reviews_buyer ON reviews ("buyerId")');

    // 4. Bank KYC, Post-Approval Sensitive Edit Queue & Farm Staff
    await runner.query(`
      ALTER TABLE artisan_profiles
        ADD COLUMN "bankCode" varchar(32),
        ADD COLUMN "bankAccountNumber" varchar(40),
        ADD COLUMN "bankAccountHolder" varchar(120)
    `);
    await runner.query(`
      CREATE TABLE farm_change_requests (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE CASCADE,
        "submittedById" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "payloadJson" jsonb NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
        version int NOT NULL DEFAULT 1,
        "reviewReason" text,
        "reviewedById" uuid REFERENCES accounts(id) ON DELETE SET NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "reviewedAt" timestamptz
      )
    `);
    await runner.query(
      'CREATE INDEX idx_farm_change_requests_status ON farm_change_requests (status, "createdAt" ASC)',
    );
    await runner.query(
      'CREATE INDEX idx_farm_change_requests_artisan ON farm_change_requests ("artisanId", status)',
    );
    await runner.query(`
      CREATE TABLE farm_staff (
        id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "accountId" uuid NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
        "artisanId" uuid NOT NULL REFERENCES artisan_profiles(id) ON DELETE CASCADE,
        title varchar(80),
        "invitedById" uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
        "revokedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);
    await runner.query('CREATE INDEX idx_farm_staff_artisan ON farm_staff ("artisanId")');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE farm_staff');
    await runner.query('DROP TABLE farm_change_requests');
    await runner.query(`
      ALTER TABLE artisan_profiles
        DROP COLUMN "bankAccountHolder",
        DROP COLUMN "bankAccountNumber",
        DROP COLUMN "bankCode"
    `);
    await runner.query('DROP TABLE reviews');
    await runner.query('DROP TABLE farm_metrics');
    await runner.query('DROP TABLE product_variants');
    await runner.query(`
      ALTER TABLE products
        DROP CONSTRAINT chk_products_total_sold,
        DROP CONSTRAINT chk_products_retail_price,
        DROP COLUMN "totalSold",
        DROP COLUMN "wholesaleTiers",
        DROP COLUMN "isSampleBox",
        DROP COLUMN "retailPrice",
        DROP COLUMN "retailEnabled",
        DROP COLUMN "wholesaleEnabled"
    `);
    await runner.query(`
      ALTER TABLE allocation_batches
        DROP CONSTRAINT chk_allocation_batches_qty,
        DROP COLUMN "allocatedQty"
    `);
    await runner.query(`
      ALTER TABLE batches
        DROP CONSTRAINT chk_batches_capacity,
        DROP CONSTRAINT chk_batches_harvested_nonneg,
        DROP CONSTRAINT chk_batches_delivered_nonneg,
        DROP CONSTRAINT chk_batches_reserved_nonneg,
        DROP COLUMN "deliveredQty",
        DROP COLUMN "reservedQty",
        DROP COLUMN "harvestedQty"
    `);
  }
}
